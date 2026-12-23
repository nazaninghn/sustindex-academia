"""GET /attempts/combined_report/: one report over the five assessment phases."""
import json
import os
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from questionnaire.gri_recommendations import _cat_type
from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey
from questionnaire.phases import phase_of

FIXTURE = os.path.join(settings.BASE_DIR, 'data', 'fixtures', 'questionnaire_v5.json')


class PhaseTest(SimpleTestCase):
    def test_every_survey_of_the_questionnaire_has_a_phase(self):
        with open(FIXTURE, encoding='utf-8') as fh:
            rows = json.load(fh)
        phases = {r['pk']: phase_of(r['fields']['name']) for r in rows if r['model'] == 'questionnaire.survey'}
        self.assertEqual(phases, {18: 1, 19: 2, 20: 3, 21: 4, **{pk: 5 for pk in range(22, 30)}})
        self.assertEqual([phase_of('GRI 1: Foundation'), phase_of(None)], [0, 0])

    def test_criterion_codes_pick_their_own_recommendations(self):
        self.assertEqual([_cat_type(c) for c in ('G1', 'E14', 'S24', 'EC9')],
                         ['governance', 'environmental', 'social', 'governance'])
        self.assertEqual(_cat_type('GRI Sector: Retail & Trade'), 'sector_retail')


class ReportTestCase(TestCase):
    # survey name, category, number of questions, score of each answer (out of 4)
    SURVEYS = [
        ('Bölüm 1: Yönetişim ve Strateji', 'G1', 3, 4),
        ('Bolum 2: Cevre Performansi', 'E1', 2, 2),
        ('Bolum 3: Sosyal Performans', 'S1', 2, 3),
        ('Bolum 4: Ekonomik Performans', 'EC1', 1, 0),
        ('GRI Sector: Technology & IT', 'GRI Sector: Technology & IT', 1, 4),
    ]

    def setUp(self):
        self.user = get_user_model().objects.create_user(username='combined', password='pw')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def complete(self, name, category, count, score, days_ago=0, cycle=''):
        survey, _ = Survey.objects.get_or_create(name=name)
        cat, _ = Category.objects.get_or_create(survey=survey, name=category, defaults={'order': 0})
        attempt = QuestionnaireAttempt.objects.create(
            user=self.user, survey=survey, cycle_name=cycle, is_completed=True,
            completed_at=timezone.now() - timedelta(days=days_ago))
        for order in range(count):
            question = Question.objects.filter(survey=survey, order=order).first()
            if not question:
                question = Question(survey=survey, category=cat, text='Q', question_type='single', order=order)
                question.save(skip_validation=True)
                for value in range(5):
                    Choice.objects.create(question=question, text=str(value), score=value, order=value)
            Answer.objects.create(attempt=attempt, question=question, choice=question.choices.get(score=score))
        return attempt

    def report(self, **params):
        res = self.client.get('/api/v1/attempts/combined_report/', params, secure=True)   # settings redirect plain HTTP
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()


class CombinedReportTest(ReportTestCase):
    def test_all_five_phases_are_in_the_report(self):
        attempts = [self.complete(*row) for row in self.SURVEYS]
        data = self.report()
        self.assertEqual([(p['phase'], p['attempt']['id']) for p in data['phases']],
                         [(i, a.pk) for i, a in enumerate(attempts, 1)])
        self.assertEqual([p['attempt']['total_score'] for p in data['phases']], [100, 50, 75, 0, 100])
        self.assertEqual(data['phases_completed'], 5)
        # weighted by questions: (100*3 + 50*2 + 75*2 + 0*1 + 100*1) / 9
        self.assertEqual(data['combined_score'], 72)
        self.assertEqual(data['combined_grade'], QuestionnaireAttempt._grade_for_score(72))

    def test_missing_phases_are_pending_and_the_latest_attempt_wins(self):
        self.complete(*self.SURVEYS[1][:3], 0, days_ago=30)
        latest = self.complete(*self.SURVEYS[1][:3], 4)
        self.complete('GRI 1: Foundation', 'Old', 1, 4)      # retired survey: not part of the report
        data = self.report()
        self.assertEqual([p['attempt'] and p['attempt']['id'] for p in data['phases']],
                         [None, latest.pk, None, None, None])
        self.assertEqual((data['phases_completed'], data['combined_score']), (1, 100))

    def test_half_points_round_up_as_in_the_dashboard(self):
        self.complete('Bolum 2: Cevre Performansi', 'E1', 1, 1)       # 25
        self.complete('Bolum 3: Sosyal Performans', 'S1', 1, 4)       # 100
        self.assertEqual(self.report()['combined_score'], 63)         # 62.5

    def test_nothing_completed(self):
        data = self.report()
        self.assertEqual([p['attempt'] for p in data['phases']], [None] * 5)
        self.assertEqual((data['phases_completed'], data['combined_score']), (0, 0))
        self.assertEqual((data['cycle'], data['cycles']), ('', []))


class CycleOfTheReportTest(ReportTestCase):
    """Results of different assessment cycles are never mixed in one report."""

    def setUp(self):
        super().setUp()
        self.first = [self.complete(*row, days_ago=30 - i, cycle='2026') for i, row in enumerate(self.SURVEYS)]
        self.second = self.complete(*self.SURVEYS[0][:3], 0, days_ago=1, cycle='2027')

    def ids(self, data):
        return [p['attempt'] and p['attempt']['id'] for p in data['phases']]

    def test_the_most_recent_cycle_stands_alone(self):
        data = self.report()
        self.assertEqual(data['cycle'], '2027')
        self.assertEqual(self.ids(data), [self.second.pk, None, None, None, None])
        self.assertEqual((data['phases_completed'], data['combined_score']), (1, 0))

    def test_an_earlier_cycle_can_be_chosen(self):
        data = self.report(cycle='2026')
        self.assertEqual(data['cycle'], '2026')
        self.assertEqual(self.ids(data), [a.pk for a in self.first])
        self.assertEqual((data['phases_completed'], data['combined_score']), (5, 72))

    def test_the_cycles_to_choose_from(self):
        self.complete('GRI 1: Foundation', 'Old', 1, 4, cycle='only a retired survey')
        QuestionnaireAttempt.objects.create(user=self.user, survey=self.first[0].survey, cycle_name='just started')
        self.assertEqual(self.report()['cycles'], [
            {'name': '2027', 'phases_completed': 1}, {'name': '2026', 'phases_completed': 5}])

    def test_a_cycle_without_results_gives_the_most_recent_one(self):
        for name in ('2030', ''):
            self.assertEqual(self.report(cycle=name)['cycle'], '2027')

    def test_attempts_without_a_cycle_name_are_a_cycle_of_their_own(self):
        unnamed = self.complete(*self.SURVEYS[1], days_ago=60)
        self.assertEqual(self.ids(self.report(cycle='')), [None, unnamed.pk, None, None, None])

    def test_another_users_cycle_stays_out(self):
        other = get_user_model().objects.create_user(username='other', password='pw')
        QuestionnaireAttempt.objects.create(user=other, survey=self.first[0].survey, cycle_name='secret',
                                            is_completed=True, completed_at=timezone.now())
        data = self.report(cycle='secret')
        self.assertEqual([c['name'] for c in data['cycles']], ['2027', '2026'])
        self.assertEqual(data['cycle'], '2027')
