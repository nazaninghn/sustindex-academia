"""Impossible numbers are refused and never score.

The bands alone gave the top score to a share of 500% ("≥60%") and to -5 data
breaches ("0 — ihlal yok").
"""
import json
import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from questionnaire.models import Answer, Category, Question, QuestionnaireAttempt, Survey
from questionnaire.thresholds import score_numerical, within_limits

FIXTURE = os.path.join(settings.BASE_DIR, 'data', 'fixtures', 'questionnaire_v5.json')
SHARE = [{'range': '≥60%', 'min': 60, 'max': None, 'score': 6}, {'range': '<60%', 'min': None, 'max': None, 'score': 0}]
COUNT = [{'range': '0', 'min': None, 'max': 0, 'score': 6}, {'range': '≥1', 'min': None, 'max': None, 'score': 0}]


class NumberLimitsTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='numbers', password='pw')
        self.survey = Survey.objects.create(name='S')
        self.category = Category.objects.create(survey=self.survey, name='C', order=0)
        self.share = self.question(numerical_thresholds=SHARE, numerical_min=0, numerical_max=100)
        self.count = self.question(numerical_thresholds=COUNT, numerical_min=0)
        self.free = self.question(numerical_thresholds=SHARE)
        self.attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def question(self, **fields):
        return Question.objects.create(survey=self.survey, category=self.category, text='Q', **{'question_type': 'numerical', **fields})

    def send(self, question, value, **extra):
        return self.client.post('/api/v1/answers/', {
            'attempt': self.attempt.pk, 'question': question.pk, 'numerical_value': value, **extra,
        }, format='json', secure=True)

    def test_a_number_outside_the_limits_is_refused(self):
        for question, value, limit in (
            (self.share, '-1', 'at least 0 and at most 100'), (self.share, '100,01', 'at least 0 and at most 100'),
            (self.share, 500, 'at least 0 and at most 100'), (self.count, '-5', 'at least 0'),
        ):
            res = self.send(question, value)
            self.assertEqual(res.status_code, 400, value)
            self.assertEqual(res.json()['numerical_value'], [f'The number must be {limit}.'])
        self.assertFalse(Answer.objects.exists())

    def test_the_limits_themselves_and_questions_without_limits_are_fine(self):
        for question, value in ((self.share, '0'), (self.share, '%100'), (self.count, '5000'), (self.free, '-40'), (self.free, '500')):
            self.assertEqual(self.send(question, value).status_code, 201, value)

    def test_a_saved_answer_cannot_be_changed_to_an_impossible_number(self):
        answer_id = self.send(self.share, '70').json()['id']
        self.assertEqual(self.send(self.share, '700').status_code, 400)
        res = self.client.patch(f'/api/v1/answers/{answer_id}/', {'numerical_value': '700'}, format='json', secure=True)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Answer.objects.get().numerical_value, 70)

    def test_not_applicable_does_not_need_a_possible_number(self):
        self.assertEqual(self.send(self.share, '700', not_applicable=True).status_code, 201)

    def test_an_impossible_number_saved_earlier_does_not_score(self):
        follow_up = self.question(question_type='text', layer='CONDITIONAL', conditional_on_question=self.share,
                                  conditional_on_min_value=60)
        for question, value in ((self.share, 500), (self.count, -5)):
            Answer.objects.create(attempt=self.attempt, question=question, numerical_value=value)
        self.assertEqual(self.attempt.get_category_breakdown()['total_score'], 0)
        shown = self.client.get(f'/api/v1/attempts/{self.attempt.pk}/', secure=True).json()['shown_questions']
        self.assertEqual(shown, 3)          # the follow-up is not asked
        Answer.objects.filter(question=self.share).update(numerical_value=80)
        Answer.objects.filter(question=self.count).update(numerical_value=0)
        attempt = QuestionnaireAttempt.objects.get()
        self.assertEqual(attempt.get_category_breakdown()['total_score'], 12)
        self.assertEqual(self.client.get(f'/api/v1/attempts/{attempt.pk}/', secure=True).json()['shown_questions'], 4)
        self.assertEqual(follow_up.numerical_min, None)

    def test_the_questionnaire_gets_the_limits(self):
        questions = self.client.get(f'/api/v1/surveys/{self.survey.pk}/', secure=True).json()['questions']
        limits = {q['id']: (q['numerical_min'], q['numerical_max']) for q in questions}
        self.assertEqual(limits, {self.share.pk: ('0.00', '100.00'), self.count.pk: ('0.00', None), self.free.pk: (None, None)})

    def test_limits_in_the_wrong_order_are_refused_in_the_admin(self):
        with self.assertRaises(ValidationError):
            self.question(numerical_min=100, numerical_max=0)


class FixtureNumberLimitsTest(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        with open(FIXTURE, encoding='utf-8') as fh:
            rows = json.load(fh)
        cls.questions = {r['pk']: r['fields'] for r in rows if r['model'] == 'questionnaire.question'
                         and r['fields']['is_active'] and r['fields']['question_type'] == 'numerical'}

    @staticmethod
    def limits(f):
        return tuple(None if f.get(k) is None else float(f[k]) for k in ('numerical_min', 'numerical_max'))

    def test_every_numerical_question_has_a_limit(self):
        self.assertEqual(len(self.questions), 75)
        self.assertEqual([pk for pk, f in self.questions.items() if self.limits(f) == (None, None)], [])

    def test_kinds_of_numbers(self):
        expected = {
            1870: (0, 100),        # share of employees
            1993: (0, None),       # LTIR
            2007: (0, None),       # turnover can pass 100%
            2013: (-100, 100),     # pay gap
            2017: (0, None),       # CEO pay as a multiple
            2097: (0, None),       # number of data breaches
            1917: (0, None),       # tonnes of CO2e
            1922: (0, 15),         # Scope 3 categories
            1918: (None, 100),     # reduction against the base year
            2201: (None, 100),     # improvement of energy intensity
            1956: (-100, 100),     # percentage points a year
        }
        self.assertEqual({pk: self.limits(self.questions[pk]) for pk in expected}, expected)

    def test_every_band_can_still_be_reached(self):
        for pk, f in self.questions.items():
            low, high = self.limits(f)
            numbers = [n / 100 for n in range(-10000, 20001)]
            reached = {score_numerical(f['numerical_thresholds'], n) for n in numbers if within_limits(n, low, high)}
            self.assertEqual(reached, {b['score'] for b in f['numerical_thresholds'] or [{'score': 0}]}, f'q{pk}')

    def test_no_impossible_number_scores(self):
        """Only a change against the base year and the pay gap can be negative."""
        negative = {pk for pk, f in self.questions.items()
                    if within_limits(-5, *self.limits(f)) and score_numerical(f['numerical_thresholds'], -5)}
        self.assertEqual(negative, {2013})
        above_100 = {pk for pk, f in self.questions.items() if '%' in str(f['numerical_thresholds'])
                     and within_limits(500, *self.limits(f)) and score_numerical(f['numerical_thresholds'], 500)}
        self.assertEqual(above_100, set())
