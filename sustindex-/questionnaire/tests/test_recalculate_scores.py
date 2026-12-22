from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey


class RecalculateScoresCommandTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('firma', 'firma@example.com', 'pw')
        survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=survey, name='C', governance_weight=1)
        self.question = Question.objects.create(survey=survey, category=category, text='Q', question_type='single')
        self.low, self.high = (Choice.objects.create(question=self.question, text=str(n), score=n, order=n) for n in (1, 4))
        self.attempt = self.attempt_with(self.low, is_completed=True, completed_at=timezone.now())

    def attempt_with(self, choice, **fields):
        attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.question.survey, **fields)
        Answer.objects.create(attempt=attempt, question=self.question, choice=choice)
        attempt.calculate_scores()
        return attempt

    def run_command(self, *args):
        out = StringIO()
        call_command('recalculate_scores', *args, stdout=out, stderr=out)
        return out.getvalue()

    def stored(self, attempt=None):
        a = QuestionnaireAttempt.objects.get(pk=(attempt or self.attempt).pk)
        return a.total_score, a.governance_score, a.overall_grade

    def test_apply_saves_the_new_scores(self):
        self.assertEqual(self.stored()[0], 25)
        Choice.objects.filter(pk=self.low.pk).update(score=3)   # the questionnaire's points change
        self.assertIn('Would update:      1', self.run_command())
        self.assertEqual(self.stored()[0], 25)                  # a dry run saves nothing

        self.assertIn('total_score 25 -> 75', self.run_command('--apply'))
        self.assertEqual(self.stored()[:2], (75, 75.0))
        self.assertIn('Updated and saved: 0', self.run_command('--apply'))

    def test_a_change_in_a_pillar_score_alone_is_saved(self):
        QuestionnaireAttempt.objects.filter(pk=self.attempt.pk).update(governance_score=99)
        self.run_command('--apply')
        self.assertEqual(self.stored()[:2], (25, 25.0))

    def test_lists_old_not_applicable_answers_at_a_gate_that_needs_yes_or_no(self):
        self.assertNotIn('needs Yes or No', self.run_command('--apply'))
        gate = Question.objects.create(survey=self.question.survey, category=self.question.category, text='Gate',
                                       question_type='binary', is_gate=True, criterion_code='G1', gate_no_effect='zero')
        Answer.objects.create(attempt=self.attempt, question=gate, not_applicable=True)
        output = self.run_command('--apply')
        self.assertIn(f'1 attempt(s): #{self.attempt.pk}', output)
        self.assertIn('Updated and saved: 0', output)

    def test_answers_and_open_attempts_are_left_alone(self):
        open_attempt = self.attempt_with(self.high)
        QuestionnaireAttempt.objects.filter(pk=open_attempt.pk).update(total_score=7)
        self.run_command('--apply')
        self.assertEqual(self.stored(open_attempt)[0], 7)
        self.assertEqual(Answer.objects.get(attempt=self.attempt).choice, self.low)

    def test_one_failing_attempt_does_not_stop_the_deploy(self):
        original = QuestionnaireAttempt.calculate_scores
        broken = self.attempt_with(self.low, is_completed=True)
        Choice.objects.filter(pk=self.low.pk).update(score=3)

        def calculate(attempt, save=True):
            if attempt.pk == broken.pk:
                raise ValueError('boom')
            return original(attempt, save=save)
        QuestionnaireAttempt.calculate_scores = calculate
        self.addCleanup(setattr, QuestionnaireAttempt, 'calculate_scores', original)
        self.assertIn(f'ERROR on attempt #{broken.pk}: boom', self.run_command('--apply'))
        self.assertEqual(self.stored()[0], 75)
