"""Uploaded files are served only through the API, to the people who may see them."""
import tempfile
from urllib.parse import unquote

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from questionnaire.models import Answer, Category, Question, QuestionnaireAttempt, Survey, UserDocument

NAME = 'Çevre_Politikası.pdf'
ORIGIN = 'https://sustindex.com'


class DownloadTest(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        settings = override_settings(MEDIA_ROOT=media.name)
        settings.enable()
        self.addCleanup(settings.disable)

        User = get_user_model()
        self.owner, self.other = (User.objects.create_user(n, f'{n}@example.com', 'pw') for n in ('firma', 'baska'))
        self.staff = User.objects.create_user('ekip', 'ekip@example.com', 'pw', is_staff=True)
        survey = Survey.objects.create(name='S')
        self.question = Question.objects.create(
            survey=survey, category=Category.objects.create(survey=survey, name='C'), text='Q', question_type='text')
        self.question.attachment.save(NAME, ContentFile(b'attachment'))
        attempt = QuestionnaireAttempt.objects.create(user=self.owner, survey=survey)
        self.document = UserDocument(answer=Answer.objects.create(attempt=attempt, question=self.question), title='Belge')
        self.document.file.save(NAME, ContentFile(b'document'))

    def fetch(self, path, user=None):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client.get(f'/api/v1/{path}', secure=True, HTTP_ORIGIN=ORIGIN)

    def test_owner_and_staff_get_the_document_under_its_own_name(self):
        for user in (self.owner, self.staff):
            with self.subTest(user=user.username):
                response = self.fetch(f'documents/{self.document.pk}/download/', user)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(b''.join(response.streaming_content), b'document')
                self.assertIn(NAME, unquote(response['Content-Disposition']))

    def test_the_site_may_read_the_file_name(self):
        response = self.fetch(f'documents/{self.document.pk}/download/', self.owner)
        self.assertEqual(response['Access-Control-Allow-Origin'], ORIGIN)
        self.assertIn('Content-Disposition', response['Access-Control-Expose-Headers'])
        response.close()

    def test_nobody_else_gets_the_document(self):
        self.assertEqual(self.fetch(f'documents/{self.document.pk}/download/').status_code, 401)
        self.assertEqual(self.fetch(f'documents/{self.document.pk}/download/', self.other).status_code, 404)

    def test_question_attachment_needs_a_login(self):
        path = f'questions/{self.question.pk}/attachment/'
        self.assertEqual(self.fetch(path).status_code, 401)
        response = self.fetch(path, self.other)
        self.assertEqual(b''.join(response.streaming_content), b'attachment')

    def test_a_file_that_is_gone_from_the_disk_is_a_404(self):
        self.document.file.storage.delete(self.document.file.name)
        self.assertEqual(self.fetch(f'documents/{self.document.pk}/download/', self.owner).status_code, 404)
