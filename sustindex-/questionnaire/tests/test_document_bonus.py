"""Document bonus: the GRI master bank's "📎 Belge: <document> (+N pt)".

The points go on top of the maximum (which counts the best options only), once
per question, when a file is attached to an answer that scores. A category
never goes past 100%.
"""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from questionnaire.models import (
    Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, UserDocument,
)


def _q(survey, cat, **fields):
    q = Question(survey=survey, category=cat, text=fields.pop('text', 'Q'), **fields)
    q.save(skip_validation=True)
    return q


def _attach(answer, name='evidence.pdf'):
    # No file is written: the row is all the scoring looks at.
    return UserDocument.objects.create(answer=answer, title=name, file=f'user_documents/{name}')


class DocumentBonusScoringTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='doc', password='pw')
        self.survey = Survey.objects.create(name='GRI Sector: Test')
        self.cat = Category.objects.create(survey=self.survey, name='GRI Sector: Test', order=0)
        self.q1 = _q(self.survey, self.cat, question_type='single', order=1,
                     document_bonus_points=3,
                     document_bonus_label_tr='ISO 27001 sertifikası',
                     document_bonus_label_en='ISO 27001 certificate')
        self.none = Choice.objects.create(question=self.q1, text='Yok', score=0, order=0)
        self.part = Choice.objects.create(question=self.q1, text='Kısmen', score=2, order=1)
        self.full = Choice.objects.create(question=self.q1, text='Tam', score=4, order=2)
        self.q2 = _q(self.survey, self.cat, question_type='single', order=2)
        self.q2_zero = Choice.objects.create(question=self.q2, text='Hayır', score=0, order=0)
        self.q2_full = Choice.objects.create(question=self.q2, text='Evet', score=4, order=1)
        self.attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)

    def answer(self, question, choice, **extra):
        return Answer.objects.create(attempt=self.attempt, question=question, choice=choice, **extra)

    def category(self):
        result = self.attempt.get_category_breakdown()
        return result, result['categories'][0]

    def test_bonus_needs_a_document(self):
        a = self.answer(self.q1, self.part)
        self.answer(self.q2, self.q2_zero)
        _, cat = self.category()
        self.assertEqual((cat['score'], cat['max_score'], cat['document_bonus']), (2, 8, 0))

        _attach(a)
        result, cat = self.category()
        self.assertEqual((cat['score'], cat['max_score'], cat['document_bonus']), (5, 8, 3))
        self.assertEqual(cat['percentage'], 62.5)
        self.assertEqual(result['total_document_bonus'], 3)

    def test_given_once_per_question(self):
        a = self.answer(self.q1, self.part)
        _attach(a, 'one.pdf')
        _attach(a, 'two.pdf')
        self.assertEqual(a.get_document_bonus(), 3)
        _, cat = self.category()
        self.assertEqual(cat['score'], 5)

    def test_no_bonus_when_the_answer_scores_nothing(self):
        a = self.answer(self.q1, self.none)
        _attach(a)
        self.assertEqual(a.get_document_bonus(), 0)
        _, cat = self.category()
        self.assertEqual((cat['score'], cat['document_bonus']), (0, 0))

    def test_no_bonus_for_not_applicable(self):
        a = self.answer(self.q1, None, not_applicable=True)
        _attach(a)
        self.assertEqual(a.get_document_bonus(), 0)
        _, cat = self.category()
        self.assertEqual((cat['score'], cat['max_score']), (0, 4))   # q1 left out, q2 unanswered

    def test_category_never_passes_its_maximum(self):
        a = self.answer(self.q1, self.part)
        self.answer(self.q2, self.q2_full)
        _attach(a)
        result, cat = self.category()
        # 2 + 4 + 3 = 9 > 8: only 2 of the 3 bonus points fit
        self.assertEqual((cat['score'], cat['max_score'], cat['document_bonus']), (8, 8, 2))
        self.assertEqual(cat['percentage'], 100)
        self.assertEqual(result['total_score'], 8)

    def test_bonus_stays_out_of_the_maximum_and_answer_score(self):
        a = self.answer(self.q1, self.full)
        _attach(a)
        self.assertEqual(self.q1.get_max_possible_score(), 4)
        # gate and follow-up logic read the answer alone
        self.assertEqual(a.get_total_score(), 4)
        self.assertEqual(a.get_document_bonus(), 3)

    def test_question_without_bonus(self):
        a = self.answer(self.q2, self.q2_full)
        _attach(a)
        self.assertEqual(a.get_document_bonus(), 0)

    def test_saved_total_score_includes_the_bonus(self):
        a = self.answer(self.q1, self.part)
        self.answer(self.q2, self.q2_zero)
        _attach(a)
        self.attempt.calculate_scores(save=True)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.total_score, round(5 / 8 * 100))


class DocumentBonusApiTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='docapi', password='pw')
        self.survey = Survey.objects.create(name='GRI Sector: Test')
        cat = Category.objects.create(survey=self.survey, name='GRI Sector: Test', order=0)
        self.q = _q(self.survey, cat, question_type='single',
                    document_bonus_points=4,
                    document_bonus_label_tr='Tedarikçi denetim raporu',
                    document_bonus_label_en='Supplier audit report')
        self.choice = Choice.objects.create(question=self.q, text='Evet', score=6, order=0)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def questions(self, lang):
        res = self.client.get(f'/api/v1/surveys/{self.survey.pk}/questions/?lang={lang}', secure=True)
        self.assertEqual(res.status_code, 200, res.content)
        body = res.json()
        return body.get('results', body) if isinstance(body, dict) else body

    def test_label_follows_the_language(self):
        tr = self.questions('tr')[0]
        en = self.questions('en')[0]
        self.assertEqual(tr['document_bonus_points'], 4)
        self.assertEqual(tr['document_bonus_label'], 'Tedarikçi denetim raporu')
        self.assertEqual(en['document_bonus_label'], 'Supplier audit report')

    def test_answer_reports_its_bonus(self):
        attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)
        answer = Answer.objects.create(attempt=attempt, question=self.q, choice=self.choice)
        _attach(answer)
        res = self.client.get(f'/api/v1/attempts/{attempt.pk}/', secure=True)
        self.assertEqual(res.status_code, 200, res.content)
        saved = next(a for a in res.json()['answers'] if a['question'] == self.q.pk)
        self.assertEqual(saved['document_bonus'], 4)
