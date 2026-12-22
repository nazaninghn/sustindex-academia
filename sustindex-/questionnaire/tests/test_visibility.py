"""Which questions a respondent was shown, and the progress counted from them."""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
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

    def test_a_minimum_value_compares_the_number_itself(self):
        """Source, S1: the follow-up is asked for "LTIR > 0", the answers that score less."""
        Question.objects.filter(pk=self.number.pk).update(
            numerical_thresholds=[{'max': 0, 'score': 6}, {'max': 0.5, 'score': 4}, {'min': None, 'max': None, 'score': 0}])
        Question.objects.filter(pk=self.follow_up.pk).update(conditional_on_min_value='0.01')
        for value, shown in ((0, 3), ('0.01', 4), (9, 4)):
            self.answer(self.number, value)
            self.assertEqual(self.counts(), (1, shown, 4), value)
        self.answer(self.number, 9, not_applicable=True)
        self.assertEqual(self.counts(), (1, 3, 4))

    def test_a_minimum_score_of_zero_always_asks(self):
        Question.objects.filter(pk=self.follow_up.pk).update(conditional_on_min_score=0)
        self.assertEqual(self.counts(), (0, 4, 4))
        self.answer(self.number, None, not_applicable=True)
        self.assertEqual(self.counts(), (1, 4, 4))

    def test_only_the_options_that_open_it_show_a_follow_up(self):
        parent = self.question('Tools', question_type='multi', allow_multiple=True)
        Choice.objects.create(question=parent, text='Other', score=4, order=2, opens_follow_up=False)
        self.question('Which one', layer='CONDITIONAL', conditional_on_question=parent)
        answer = Answer.objects.create(attempt=self.attempt, question=parent)
        for picked, shown in ((['Other'], 4), (['No', 'Other'], 4), (['Yes', 'Other'], 5)):
            answer.choices.set(parent.choices.filter(text__in=picked))
            self.assertEqual(self.counts(), (1, shown, 6), picked)

    def test_follow_up_points_go_on_top_of_the_maximum(self):
        """Source: a criterion is worth 20 pt, its follow-up gives "+1 bonus"."""
        self.answer(self.gate, 'No')
        for value, answered, expected in ((12, None, (0, 6)), (30, None, (2, 6)), (30, 'No', (2, 6)), (30, 'Yes', (6, 6)), (12, 'Yes', (0, 6))):
            self.answer(self.number, value)
            if answered:
                self.answer(self.follow_up, answered)
            result = self.attempt.get_category_breakdown()
            self.assertEqual((result['total_score'], result['total_possible']), expected, (value, answered))

    def test_follow_up_points_never_lift_a_category_past_its_maximum(self):
        for question in (self.gate, self.behind_gate):
            Question.objects.filter(pk=question.pk).update(is_active=False)
        self.answer(self.number, 95)
        self.answer(self.follow_up, 'Yes')
        category = self.attempt.get_category_breakdown()['categories'][0]
        self.assertEqual((category['score'], category['max_score'], category['percentage']), (6, 6, 100))
        self.assertEqual(self.number.category.get_category_score(self.attempt), 100)

    def test_a_question_that_depends_on_a_gate_is_not_extra_credit(self):
        """G11's P/I/M/R questions depend on its gate but belong to the 20 pt."""
        self.behind_gate.conditional_on_question = self.gate
        self.assertEqual([q.is_follow_up for q in (self.number, self.follow_up, self.gate, self.behind_gate)],
                         [False, True, False, False])

    def gate_scores(self, effect):
        """{answer to the gate: (score, maximum)}, with 4 of 4 points given behind it."""
        Question.objects.filter(pk=self.gate.pk).update(gate_no_effect=effect)
        Question.objects.filter(pk=self.number.pk).update(is_active=False)
        self.answer(self.behind_gate, 'Yes')
        scores = {}
        for name, value, fields in (('unanswered', None, {}), ('yes', 'Yes', {}), ('no', 'No', {}),
                                    ('n/a', None, {'not_applicable': True, 'choice': None})):
            if name != 'unanswered':
                self.answer(self.gate, value, **{'not_applicable': False, **fields})
            result = QuestionnaireAttempt.objects.get(pk=self.attempt.pk).get_category_breakdown()
            scores[name] = (result['total_score'], result['total_possible'])
        return scores

    def test_no_at_a_gate_can_leave_the_criterion_out(self):
        """Source, G7: "Hayır → G7 N/A, 0 puan"."""
        self.assertEqual(self.gate_scores('skip'), {'unanswered': (0, 0), 'yes': (4, 4), 'no': (0, 0), 'n/a': (0, 0)})

    def test_no_at_a_gate_can_score_zero(self):
        """Source, G1: "Hayır → G1 tüm layer'lar 0 puan"."""
        self.assertEqual(self.gate_scores('zero'), {'unanswered': (4, 4), 'yes': (4, 4), 'no': (0, 4), 'n/a': (0, 0)})

    def test_no_at_a_gate_can_give_all_points(self):
        """Source, S8: "Hayır → S8 tam puan (20 pt) verilir"."""
        Answer.objects.filter(attempt=self.attempt, question=self.behind_gate).delete()
        self.assertEqual(self.gate_scores('full'), {'unanswered': (4, 4), 'yes': (4, 4), 'no': (4, 4), 'n/a': (0, 0)})
        self.answer(self.behind_gate, 'No')
        self.answer(self.gate, 'No', not_applicable=False)
        self.assertEqual(self.attempt.get_category_breakdown()['total_score'], 4)

    def test_a_gate_decides_for_another_criterion_too(self):
        """Source, G10: "Hayır → G10 ve G11 tüm layer'lar 0 puan"."""
        Question.objects.filter(pk=self.gate.pk).update(gate_no_effect='zero')
        Question.objects.filter(pk=self.number.pk).update(is_active=False)
        self.question('Next criterion', criterion_code='G3', conditional_on_question=self.gate)
        def total():
            result = self.attempt.get_category_breakdown()
            return result['total_score'], result['total_possible']
        self.assertEqual(total(), (0, 8))      # gate not answered yet: not shown, but not left out
        self.answer(self.gate, 'No')
        self.assertEqual(total(), (0, 8))
        self.answer(self.gate, None, choice=None, not_applicable=True)
        self.assertEqual(total(), (0, 0))

    def test_a_gate_marked_not_applicable_closes_its_criterion(self):
        self.assertEqual(self.counts(), (0, 3, 4))
        self.answer(self.gate, None, not_applicable=True)
        self.assertEqual(self.counts(), (1, 2, 4))

    def test_not_applicable_is_no_way_around_a_gate_that_scores_zero(self):
        def save(question, **fields):
            return self.client.post('/api/v1/answers/', {'attempt': self.attempt.pk, 'question': question.pk, **fields},
                                    format='json')
        def offered():
            rows = self.client.get(f'/api/v1/surveys/{self.survey.pk}/questions/').data
            return {r['id']: r['allow_not_applicable'] for r in rows}
        self.assertEqual(set(offered().values()), {True})
        Question.objects.filter(pk=self.gate.pk).update(gate_no_effect='zero')
        self.assertEqual([pk for pk, allowed in offered().items() if not allowed], [self.gate.pk])

        refused = save(self.gate, not_applicable=True)
        self.assertEqual((refused.status_code, list(refused.data)), (400, ['not_applicable']))
        self.assertFalse(self.attempt.answers.exists())
        saved = save(self.gate, choice=self.gate.choices.get(text='No').pk)
        self.assertEqual(saved.status_code, 201)
        changed = self.client.patch(f'/api/v1/answers/{saved.data["id"]}/', {'not_applicable': True}, format='json')
        self.assertEqual(changed.status_code, 400)
        self.assertEqual(save(self.behind_gate, not_applicable=True).status_code, 201)
        Question.objects.filter(pk=self.gate.pk).update(gate_no_effect='skip')
        self.assertEqual(save(self.gate, not_applicable=True).status_code, 201)

    def test_more_gates_do_not_cost_more_queries(self):
        def queries():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get('/api/v1/attempts/my_attempts/').status_code, 200)
            return len(ctx)
        before = queries()
        for code in ('X1', 'X2', 'X3'):
            for gate in (True, False):
                Question.objects.create(survey=self.survey, category=self.gate.category, text=code, is_gate=gate,
                                        question_type='binary', criterion_code=code)
        self.assertEqual(queries(), before)

    def test_a_category_that_does_not_apply_is_not_zero_percent(self):
        """It is left out of the pillar scores and gets no recommendations."""
        other = Category.objects.create(survey=self.survey, name='G2', order=1)
        Category.objects.update(governance_weight=1)
        Question.objects.filter(criterion_code='G2').update(category=other)
        Question.objects.filter(pk=self.number.pk).update(is_active=False)
        extra = self.question('Extra', criterion_code='')
        self.answer(extra, 'Yes')
        self.answer(self.gate, 'No')
        self.attempt.is_completed = True
        self.attempt.calculate_scores()
        self.attempt.save()
        self.assertEqual((self.attempt.total_score, self.attempt.governance_score), (100, 100))
        with patch('questionnaire.gri_recommendations.applies_to', return_value=True):
            report = self.client.get(f'/api/v1/attempts/{self.attempt.pk}/').data
            self.assertEqual(self.attempt.get_recommendations(), [])
        self.assertEqual([(c['key'], c['score'], c['max_score']) for c in report['category_scores']],
                         [('G1', 4, 4), ('G2', 0, 0)])
        self.assertEqual((report['pillar_scores']['governance'], report['recommendations']), (100, []))

    def test_the_note_of_a_condition_follows_the_language(self):
        Question.objects.filter(pk=self.follow_up.pk).update(condition_note_tr='Varsa', condition_note_en='If any')
        for language, note in (('tr', 'Varsa'), ('en', 'If any')):
            rows = self.client.get(f'/api/v1/surveys/{self.survey.pk}/questions/', {'attempt': self.attempt.pk},
                                   HTTP_ACCEPT_LANGUAGE=language).data
            self.assertEqual([r['condition_note'] for r in rows], ['', note, '', ''])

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
