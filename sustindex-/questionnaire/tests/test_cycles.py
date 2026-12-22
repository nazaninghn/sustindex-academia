"""Results of several assessment cycles of the same questionnaire."""
import importlib
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.apps import apps
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey


class CycleTestCase(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('firma', 'firma@example.com', 'pw')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=self.survey, name='C')
        self.question = Question.objects.create(survey=self.survey, category=category, text='Q', question_type='single')
        self.low, self.high = (Choice.objects.create(question=self.question, text=str(n), score=n, order=n) for n in (1, 4))

    def attempt(self, cycle, choice=None, **fields):
        attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey, cycle_name=cycle, **fields)
        Answer.objects.create(attempt=attempt, question=self.question, choice=choice or self.high)
        return attempt

    def listed(self):
        rows = self.client.get('/api/v1/attempts/my_attempts/').data
        return {r['id']: (r['is_completed'], round(r['total_score'])) for r in rows}


class CompleteInCyclesTest(CycleTestCase):
    def complete(self, attempt):
        response = self.client.post(f'/api/v1/attempts/{attempt.pk}/complete/')
        self.assertEqual(response.status_code, 200)

    def test_a_new_cycle_keeps_the_result_of_the_earlier_one(self):
        first, second = self.attempt('2025', self.low), self.attempt('2026')
        self.complete(first)
        self.complete(second)
        self.assertEqual(self.listed(), {first.pk: (True, 25), second.pk: (True, 100)})
        changed = self.client.post('/api/v1/answers/', {
            'attempt': first.pk, 'question': self.question.pk, 'choice': self.high.pk}, format='json')
        self.assertEqual(changed.status_code, 400)

    def test_completing_again_in_the_same_cycle_replaces_the_result(self):
        other, first, again = self.attempt('2025'), self.attempt('2026', self.low), self.attempt('2026')
        for attempt in (other, first, again):
            self.complete(attempt)
        self.assertEqual({pk: done for pk, (done, _) in self.listed().items()},
                         {other.pk: True, first.pk: False, again.pk: True})

    def test_an_assessment_that_does_not_exist_is_not_found(self):
        stranger = get_user_model().objects.create_user('baska', 'baska@example.com', 'pw')
        theirs = QuestionnaireAttempt.objects.create(user=stranger, survey=self.survey)
        for pk in (999999, 'abc', theirs.pk):
            self.assertEqual(self.client.post(f'/api/v1/attempts/{pk}/complete/').status_code, 404, pk)
            bookmarks = self.client.patch(f'/api/v1/attempts/{pk}/bookmarks/', {'bookmarked_questions': []}, format='json')
            self.assertEqual(bookmarks.status_code, 404, pk)


class RestoreMigrationTest(CycleTestCase):
    def finished(self, cycle, day, is_completed=False):
        attempt = self.attempt(cycle, is_completed=is_completed, completed_at=timezone.now() + timedelta(days=day))
        return attempt.pk

    def restore(self):
        module = importlib.import_module('questionnaire.migrations.0031_restore_results_of_other_cycles')
        with patch('sys.stdout', new_callable=StringIO) as out:
            module.restore(apps, None)
        return out.getvalue()

    def completed(self):
        return set(QuestionnaireAttempt.objects.filter(is_completed=True).values_list('pk', flat=True))

    def test_the_last_result_of_each_earlier_cycle_comes_back(self):
        self.finished('2024', 1)
        last_2024, y2025 = self.finished('2024', 2), self.finished('2025', 3)
        y2026 = self.finished('2026', 4, is_completed=True)
        output = self.restore()
        self.assertEqual(self.completed(), {last_2024, y2025, y2026})
        self.assertIn(f'restored: 2 attempt(s): #{last_2024}, #{y2025}', output)
        self.assertEqual(self.restore(), '')

    def test_other_unfinished_assessments_are_left_alone(self):
        self.finished('2026', 1)                              # replaced in its own cycle
        newest = self.finished('2026', 2, is_completed=True)
        self.attempt('2025')                                  # never completed
        other = Survey.objects.create(name='Other')
        QuestionnaireAttempt.objects.create(user=self.user, survey=other, cycle_name='2025', completed_at=timezone.now())
        self.assertEqual(self.restore(), '')
        self.assertEqual(self.completed(), {newest})

    def test_one_that_is_being_answered_again_stays_open(self):
        edited = self.finished('2025', -1)                    # its answer is newer than its completion
        newest = self.finished('2026', 1, is_completed=True)
        self.assertIn(f'answered again since: 1 attempt(s): #{edited}', self.restore())
        self.assertEqual(self.completed(), {newest})


class CompleteErrorTest(CycleTestCase):
    def test_a_server_error_does_not_show_its_text(self):
        attempt = self.attempt('2026')
        with patch('questionnaire.api_views.QuestionnaireAttemptViewSet._complete_attempt',
                   side_effect=RuntimeError('relation "secret" is missing')), self.assertLogs('questionnaire.api_views', 'ERROR'):
            response = self.client.post(f'/api/v1/attempts/{attempt.pk}/complete/')
        self.assertEqual(response.status_code, 500)
        self.assertNotIn('secret', response.content.decode())
