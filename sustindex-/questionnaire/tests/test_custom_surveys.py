"""Surveys made in the admin: open to companies, but never part of the GRI score."""
import json
import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey
from questionnaire.phases import (
    LEGACY_SURVEY_PKS, SHIPPED_SURVEY_PKS, is_custom_survey, phase_of, phase_of_survey,
)

FIXTURE = os.path.join(settings.BASE_DIR, 'data', 'fixtures', 'questionnaire_v5.json')
OWN = 1_000_001   # where ids of admin-made rows start


class WhichSurveysAreCustomTest(SimpleTestCase):
    def test_the_fixture_defines_exactly_the_shipped_surveys(self):
        """A survey added to the fixture must be added to SHIPPED_SURVEY_PKS,
        otherwise the site would treat it as admin-made."""
        with open(FIXTURE, encoding='utf-8') as fh:
            pks = {r['pk'] for r in json.load(fh) if r['model'] == 'questionnaire.survey'}
        self.assertEqual(pks, set(SHIPPED_SURVEY_PKS))
        self.assertFalse(pks & set(LEGACY_SURVEY_PKS))

    def test_shipped_questions_have_one_order(self):
        """The site shows the questions in the API's order, category by category.
        For the shipped surveys that is the same as `order` alone."""
        with open(FIXTURE, encoding='utf-8') as fh:
            rows = json.load(fh)
        category_order = {r['pk']: r['fields']['order'] for r in rows if r['model'] == 'questionnaire.category'}
        questions = [(r['pk'], r['fields']) for r in rows if r['model'] == 'questionnaire.question']
        for survey in SHIPPED_SURVEY_PKS:
            mine = [(f['order'], category_order[f['category']], f['category']) for _, f in questions if f['survey'] == survey]
            self.assertEqual(len({order for order, _, _ in mine}), len(mine), f'survey {survey}: order used twice')
            self.assertEqual(sorted(mine), sorted(mine, key=lambda q: (q[1], q[2], q[0])), f'survey {survey}')

    def test_only_other_ids_are_custom(self):
        self.assertEqual([pk for pk in (None, 1, 17, 18, 29, 30, OWN) if is_custom_survey(pk)], [30, OWN])

    def test_a_copy_of_a_phase_is_not_that_phase(self):
        name = 'Bolum 4: Ekonomik Performans (Copy)'
        self.assertEqual(phase_of(name), 4)
        self.assertEqual(phase_of_survey(Survey(pk=21, name=name)), 4)
        self.assertEqual(phase_of_survey(Survey(pk=OWN, name=name)), 0)
        self.assertEqual(phase_of_survey(None), 0)


class CustomSurveyTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='company', password='pw')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def survey(self, pk, name, categories=('Infrastructure',), **weights):
        """A survey with one 0-4 question in each category."""
        survey = Survey.objects.create(pk=pk, name=name)
        for number, category in enumerate(categories):
            cat = Category.objects.create(survey=survey, name=category, order=number, **weights)
            question = Question(survey=survey, category=cat, text=f'{category}?', question_type='single', order=0)
            question.save(skip_validation=True)
            for score in (0, 4):
                Choice.objects.create(question=question, text=str(score), score=score, order=score)
        return survey

    def start(self, survey):
        return self.client.post('/api/v1/attempts/', {'survey': survey.pk}, format='json', secure=True)

    def complete(self, survey, score):
        attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=survey, is_completed=True,
                                                      completed_at=timezone.now())
        for question in survey.questions.all():
            Answer.objects.create(attempt=attempt, question=question, choice=question.choices.get(score=score))
        attempt.calculate_scores()
        return attempt

    def get(self, path, **params):
        response = self.client.get(f'/api/v1/{path}', params, secure=True)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def rows(self, path):
        data = self.get(path)
        return data if isinstance(data, list) else data['results']

    # ── listing ──
    def test_lists_say_which_surveys_are_custom(self):
        shipped, own = self.survey(18, 'Bölüm 1: Yönetişim ve Strateji'), self.survey(OWN, 'TISAX')
        self.complete(shipped, 4)
        done = self.complete(own, 4)
        self.assertEqual({r['name']: r['is_custom'] for r in self.rows('surveys/')}, {shipped.name: False, 'TISAX': True})
        self.assertEqual({r['survey_name']: r['is_custom'] for r in self.rows('attempts/my_attempts/')},
                         {shipped.name: False, 'TISAX': True})
        self.assertIs(self.get(f'attempts/{done.pk}/')['is_custom'], True)

    def add_questions(self, survey, *rows):
        for category, text, order in rows:
            question = Question(survey=survey, category=survey.categories.get(name=category), text=text,
                                question_type='single', order=order)
            question.save(skip_validation=True)

    def question_texts(self, survey):
        return [q['text'] for q in self.get(f'surveys/{survey.pk}/questions/')]

    def test_questions_come_category_by_category(self):
        """Numbering that starts again in each category must not mix the categories."""
        own = self.survey(OWN, 'TISAX', ['Zoning', 'Access'])
        self.add_questions(own, ('Access', 'a1', 1), ('Zoning', 'z1', 1), ('Zoning', 'z2', 2), ('Access', 'a2', 2))
        self.assertEqual(self.question_texts(own), ['Zoning?', 'z1', 'z2', 'Access?', 'a1', 'a2'])

    def test_question_order_when_the_admin_left_the_order_fields_empty(self):
        own = self.survey(OWN, 'TISAX', ['Zoning', 'Access'])
        own.categories.update(order=0)
        self.add_questions(own, ('Zoning', 'b', 0), ('Access', 'x', 0), ('Zoning', 'a', 0))
        self.assertEqual(self.question_texts(own), ['Zoning?', 'b', 'a', 'Access?', 'x'])
        # numbered through the whole survey, categories not numbered
        own.questions.filter(category__name='Zoning').update(order=200)
        own.questions.filter(category__name='Access').update(order=100)
        self.assertEqual(self.question_texts(own), ['Access?', 'x', 'Zoning?', 'b', 'a'])

    # ── phase order ──
    def test_a_copy_of_the_sector_survey_can_be_started_at_once(self):
        shipped = self.survey(22, 'GRI Sector: Technology & IT')
        copy = self.survey(OWN, 'GRI Sector: Technology & IT (Copy)')
        self.assertEqual(self.start(shipped).status_code, 400)
        self.assertEqual(self.start(copy).status_code, 201)

    def test_completing_a_copy_does_not_unlock_the_next_phase(self):
        economic, sector = self.survey(21, 'Bolum 4: Ekonomik Performans'), self.survey(22, 'GRI Sector: Technology & IT')
        self.complete(self.survey(OWN, 'Bolum 4: Ekonomik Performans (Copy)'), 4)
        self.assertEqual(self.start(sector).status_code, 400)
        self.complete(economic, 4)
        self.assertEqual(self.start(sector).status_code, 201)

    # ── score ──
    def test_custom_surveys_stay_out_of_the_combined_report(self):
        shipped = self.survey(20, 'Bolum 3: Sosyal Performans', ['S1'])
        attempt = self.complete(shipped, 4)
        before = self.get('attempts/combined_report/')
        self.assertEqual((before['combined_score'], before['phases_completed']), (100, 1))
        # newer than the real phase, and with its name
        self.complete(self.survey(OWN, 'Bolum 3: Sosyal Performans (Copy)', ['S1']), 0)
        self.complete(self.survey(OWN + 1, 'TISAX'), 0)
        after = self.get('attempts/combined_report/')
        self.assertEqual((after['combined_score'], after['phases_completed']), (100, 1))
        self.assertEqual([p['attempt']['id'] for p in after['phases'] if p['attempt']], [attempt.pk])

    def test_a_custom_survey_gets_its_own_score(self):
        own = self.survey(OWN, 'TISAX', ['Infrastructure', 'Training'])
        attempt_id = self.start(own).json()['id']
        first, second = own.questions.order_by('pk')
        for question, score in ((first, 4), (second, 0)):
            response = self.client.post('/api/v1/answers/', {
                'attempt': attempt_id, 'question': question.pk, 'choice': question.choices.get(score=score).pk}, format='json', secure=True)
            self.assertIn(response.status_code, (200, 201), response.content)
        self.assertEqual(self.client.post(f'/api/v1/attempts/{attempt_id}/complete/', secure=True).status_code, 200)
        result = self.get(f'attempts/{attempt_id}/')
        self.assertEqual(result['total_score'], 50)
        self.assertEqual([(c['name'], c['percentage']) for c in result['category_scores']], [('Infrastructure', 100), ('Training', 0)])

    # ── texts on the result ──
    def result_of(self, survey, score=0, lang='en'):
        return self.get(f'attempts/{self.complete(survey, score).pk}/', lang=lang)

    def test_an_unrelated_survey_gets_no_esg_advice(self):
        own = self.survey(OWN, 'TISAX', ['Infrastructure', 'Security training'])
        for lang in ('en', 'tr'):
            result = self.result_of(own, lang=lang)
            self.assertEqual(result['recommendations'], [])
            self.assertNotIn('ESG', result['maturity']['narrative'])
            self.assertIn('0', result['maturity']['narrative'])
            QuestionnaireAttempt.objects.all().delete()
        self.assertEqual(self.complete(own, 0).get_recommendations(), [])

    def test_a_copy_of_a_phase_and_a_weighted_survey_keep_the_esg_advice(self):
        copy = self.survey(OWN, 'Bolum 3: Sosyal Performans (Copy)', ['S1'])
        weighted = self.survey(OWN + 1, 'Supplier ESG', ['Supplier practices'], social_weight=1.0)
        for survey in (copy, weighted):
            result = self.result_of(survey)
            self.assertTrue(result['recommendations'], survey.name)
            self.assertIn('ESG', result['maturity']['narrative'])

    def test_shipped_surveys_keep_their_texts(self):
        result = self.result_of(self.survey(20, 'Bolum 3: Sosyal Performans', ['Unusual name']))
        self.assertTrue(result['recommendations'])
        self.assertIn('ESG', result['maturity']['narrative'])
