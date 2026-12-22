"""Which questions a respondent was shown, and the progress counted from them."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey

BANDS = [
    {'range': '≥90%', 'min': 90, 'max': None, 'score': 6},
    {'range': '30–89%', 'min': 30, 'max': None, 'score': 2},
    {'range': '<30%', 'min': None, 'max': None, 'score': 0},
]


class ShownQuestionsTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='shown', password='pw')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.survey = Survey.objects.create(name='Survey')
        self.category = Category.objects.create(survey=self.survey, name='G1', order=0)
        self.number = self.question('Number', question_type='numerical', layer='I', numerical_thresholds=BANDS)
        self.follow_up = self.question('Follow-up', layer='CONDITIONAL', conditional_on_question=self.number)
        self.gate = self.question('Gate', criterion_code='G2', layer='GATE', is_gate=True)
        self.behind_gate = self.question('Behind the gate', criterion_code='G2', layer='P')
        self.attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)

    def question(self, text, criterion_code='G1', question_type='single', **fields):
        question = Question(survey=self.survey, category=self.category, text=text, criterion_code=criterion_code,
                            question_type=question_type, order=Question.objects.count(), **fields)
        question.save(skip_validation=True)
        if question_type != 'numerical':
            Choice.objects.create(question=question, text='No', score=0, order=0)
            Choice.objects.create(question=question, text='Yes', score=4, order=1)
        return question

    def answer(self, question, value=None, **fields):
        if question.question_type == 'numerical':
            fields['numerical_value'] = value
        elif value is not None:
            fields['choice'] = question.choices.get(text=value)
        Answer.objects.update_or_create(attempt=self.attempt, question=question, defaults=fields)

    def counts(self):
        """(answered, shown, total): the same in the list and in the report."""
        report = self.client.get(f'/api/v1/attempts/{self.attempt.pk}/').data
        row = self.client.get('/api/v1/attempts/my_attempts/').data[0]
        fields = ('answered_count', 'shown_questions', 'total_questions')
        self.assertEqual([report[f] for f in fields], [row[f] for f in fields])
        return tuple(report[f] for f in fields)

    def test_a_follow_up_counts_once_the_number_scores(self):
        self.assertEqual(self.counts(), (0, 3, 4))
        self.answer(self.number, 12)
        self.assertEqual(self.counts(), (1, 3, 4))
        self.answer(self.number, 30)
        self.assertEqual(self.counts(), (1, 4, 4))
        self.answer(self.number, 30, not_applicable=True)
        self.assertEqual(self.counts(), (1, 3, 4))

    def test_answering_everything_shown_is_complete(self):
        self.answer(self.number, 0)
        self.answer(self.gate, 'No')
        self.assertEqual(self.counts(), (2, 2, 4))
        self.attempt.is_completed = True
        self.attempt.save()
        self.assertEqual(self.counts(), (2, 2, 4))

    def test_an_answer_that_is_hidden_again_is_not_counted(self):
        self.answer(self.gate, 'Yes')
        self.answer(self.behind_gate, 'Yes')
        self.assertEqual(self.counts(), (2, 3, 4))
        self.answer(self.gate, 'No')
        self.assertEqual(self.counts(), (1, 2, 4))

    def test_questions_of_another_sector_and_inactive_ones_are_left_out(self):
        self.question('Bank only', criterion_code='', sector='finance')
        self.question('Farm only', criterion_code='', sector='agriculture')
        self.question('Old', criterion_code='', is_active=False)
        self.assertEqual(self.client.get(f'/api/v1/attempts/{self.attempt.pk}/').data['shown_questions'], 3)
        QuestionnaireAttempt.objects.update(selected_sector='finance')
        self.assertEqual(self.client.get(f'/api/v1/attempts/{self.attempt.pk}/').data['shown_questions'], 4)
