"""People delete their own assessments and documents."""
import os
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from questionnaire.models import (
    ActionTask, Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, UserDocument,
)


class DeleteTestCase(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = media.name
        settings = override_settings(MEDIA_ROOT=media.name)
        settings.enable()
        self.addCleanup(settings.disable)

        User = get_user_model()
        self.owner, self.other = (User.objects.create_user(n, f'{n}@example.com', 'pw') for n in ('firma', 'baska'))
        self.staff = User.objects.create_user('ekip', 'ekip@example.com', 'pw', is_staff=True)
        self.survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=self.survey, name='C')
        self.question = Question.objects.create(
            survey=self.survey, category=category, text='Q', question_type='single', document_bonus_points=2)
        self.low, self.high = (Choice.objects.create(question=self.question, text=str(n), score=n, order=n) for n in (4, 10))

    def client_for(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def attempt(self, user=None, choice=None, documents=1, **fields):
        attempt = QuestionnaireAttempt.objects.create(user=user or self.owner, survey=self.survey, **fields)
        answer = Answer.objects.create(attempt=attempt, question=self.question, choice=choice or self.low, notes='not')
        for n in range(documents):
            document = UserDocument(answer=answer, title=f'Belge {n}')
            document.file.save(f'belge_{attempt.pk}_{n}.pdf', ContentFile(b'document'))
        return attempt

    def delete(self, path, user=None):
        client = self.client_for(user) if user else APIClient()
        with self.captureOnCommitCallbacks(execute=True):
            return client.delete(f'/api/v1/{path}/').status_code

    def files(self):
        return sorted(os.listdir(os.path.join(self.media, 'user_documents')))


class DeleteAssessmentTest(DeleteTestCase):
    def test_everything_in_it_goes_and_the_rest_stays(self):
        gone, kept = self.attempt(documents=2, is_completed=True), self.attempt()
        task = ActionTask.objects.create(user=self.owner, attempt=gone, title='Politika yaz')

        self.assertEqual(self.delete(f'attempts/{gone.pk}', self.owner), 204)
        self.assertEqual(list(QuestionnaireAttempt.objects.all()), [kept])
        self.assertEqual([a.attempt_id for a in Answer.objects.all()], [kept.pk])
        self.assertEqual([d.answer.attempt_id for d in UserDocument.objects.all()], [kept.pk])
        self.assertEqual(self.files(), [f'belge_{kept.pk}_0.pdf'])
        task.refresh_from_db()
        self.assertIsNone(task.attempt_id)
        self.assertEqual(self.delete(f'attempts/{gone.pk}', self.owner), 404)

    def test_only_the_owner_deletes_it(self):
        attempt = self.attempt()
        for user, expected in ((None, 401), (self.other, 404), (self.staff, 404)):
            with self.subTest(user=user):
                self.assertEqual(self.delete(f'attempts/{attempt.pk}', user), expected)
        self.assertTrue(QuestionnaireAttempt.objects.filter(pk=attempt.pk).exists())
        self.assertEqual(len(self.files()), 1)
        self.assertEqual(self.delete('attempts/abc', self.owner), 404)

    def test_staff_delete_their_own(self):
        attempt = self.attempt(self.staff)
        self.assertEqual(self.delete(f'attempts/{attempt.pk}', self.staff), 204)


class DeleteDocumentTest(DeleteTestCase):
    def complete(self, attempt):
        self.assertEqual(self.client_for(self.owner).post(f'/api/v1/attempts/{attempt.pk}/complete/').status_code, 200)

    def score(self, attempt):
        attempt.refresh_from_db()
        listed = self.client_for(self.owner).get('/api/v1/attempts/my_attempts/').data
        shown = next(round(row['total_score']) for row in listed if row['id'] == attempt.pk)
        self.assertEqual(attempt.total_score, shown)
        return attempt.total_score

    def test_the_file_goes_and_the_answer_stays(self):
        attempt = self.attempt(documents=2)
        document = UserDocument.objects.get(title='Belge 0')
        self.assertEqual(self.delete(f'documents/{document.pk}', self.owner), 204)
        self.assertEqual(self.files(), [f'belge_{attempt.pk}_1.pdf'])
        self.assertEqual([d.title for d in UserDocument.objects.all()], ['Belge 1'])
        self.assertEqual(Answer.objects.get(attempt=attempt).notes, 'not')

    def test_a_completed_assessment_loses_the_document_points_with_its_last_document(self):
        attempt = self.attempt(documents=2)
        self.complete(attempt)
        self.assertEqual(self.score(attempt), 60)      # 4 + 2 for the document, of 10
        first, last = UserDocument.objects.order_by('title')
        self.assertEqual(self.delete(f'documents/{first.pk}', self.owner), 204)
        self.assertEqual(self.score(attempt), 60)
        self.assertEqual(self.delete(f'documents/{last.pk}', self.owner), 204)
        self.assertEqual(self.score(attempt), 40)
        self.assertTrue(attempt.is_completed)
        self.assertEqual(attempt.overall_grade, QuestionnaireAttempt._grade_for_score(40))

    def test_an_unfinished_assessment_gets_no_score(self):
        attempt = self.attempt()
        self.assertEqual(self.delete(f'documents/{UserDocument.objects.get().pk}', self.owner), 204)
        attempt.refresh_from_db()
        self.assertEqual((attempt.is_completed, attempt.total_score, attempt.overall_grade), (False, 0, ''))

    def test_only_the_owner_deletes_it(self):
        self.attempt()
        document = UserDocument.objects.get()
        for user, expected in ((None, 401), (self.other, 404), (self.staff, 404)):
            with self.subTest(user=user):
                self.assertEqual(self.delete(f'documents/{document.pk}', user), expected)
        self.assertEqual(len(self.files()), 1)

    def test_the_list_says_whose_document_it_is(self):
        self.attempt()
        row = self.client_for(self.staff).get('/api/v1/documents/').data['results'][0]
        self.assertEqual(row['user'], self.owner.pk)
