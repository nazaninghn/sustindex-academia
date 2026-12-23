"""Question and answer next to a document or note are in the language of the request."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from questionnaire.models import (
    Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, UserDocument,
)


class EvidenceLanguageTest(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user(username='evidence', password='pw')
        survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=survey, name='C', order=0)
        question = Question.objects.create(survey=survey, category=category, text='Hangi araçlar?', text_tr='Hangi araçlar?',
                                           text_en='Which tools?', question_type='multi', allow_multiple=True)
        self.old = Question.objects.create(survey=survey, category=category, text='Yalnızca Türkçe', question_type='single')
        self.attempt = QuestionnaireAttempt.objects.create(user=user, survey=survey)
        answer = Answer.objects.create(attempt=self.attempt, question=question, text_answer='')
        answer.choices.set([
            Choice.objects.create(question=question, text='Anket', text_tr='Anket', text_en='Survey', score=1, order=0),
            Choice.objects.create(question=question, text='Denetim', text_tr='Denetim', text_en='Audit', score=1, order=1),
        ])
        Answer.objects.create(attempt=self.attempt, question=self.old,
                              choice=Choice.objects.create(question=self.old, text='Evet / Yes', score=1))
        UserDocument.objects.create(answer=answer, title='kanit.pdf', file='user_documents/kanit.pdf')
        self.client = APIClient()
        self.client.force_authenticate(user)

    def get(self, url, lang):
        data = self.client.get(url, {'lang': lang} if lang else {}, secure=True).json()
        return data['results'] if isinstance(data, dict) and 'results' in data else data

    def test_documents(self):
        for lang, text in (('tr', 'Hangi araçlar?'), ('en', 'Which tools?'), ('', 'Hangi araçlar?')):
            self.assertEqual(self.get('/api/v1/documents/', lang)[0]['question_text'], text)

    def test_answers(self):
        for lang, expected in (
            ('tr', [('Hangi araçlar?', 'Anket, Denetim', None), ('Yalnızca Türkçe', 'Evet', 'Evet')]),
            ('en', [('Which tools?', 'Survey, Audit', None), ('Yalnızca Türkçe', 'Yes', 'Yes')]),
        ):
            answers = self.get(f'/api/v1/attempts/{self.attempt.pk}/', lang)['answers']
            rows = [(a['question_text'], a['choices_display'], a['choice_text']) for a in sorted(answers, key=lambda a: a['id'])]
            self.assertEqual(rows, expected)

    def test_the_admin_still_shows_the_stored_text(self):
        self.assertEqual(self.attempt.answers.get(question=self.old).get_selected_choices_display(), 'Evet / Yes')
