"""Uploaded files that are kept in the database instead of on the server's disk."""
import os
import tempfile
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from questionnaire.admin import _copy_questions
from questionnaire.models import Answer, Category, Question, QuestionnaireAttempt, Survey, UserDocument
from questionnaire.tests import test_downloads

from .models import StoredChunk, StoredFile
from .storage import CHUNK_SIZE, DatabaseStorage, StorageFull

in_database = override_settings(STORAGES={
    'default': {'BACKEND': 'filestore.storage.DatabaseStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})


@in_database
class DownloadFromDatabaseTest(test_downloads.DownloadTest):
    """Who may download what is the same wherever the file is."""

    def test_the_files_really_are_in_the_database(self):
        self.assertEqual(StoredFile.objects.count(), 2)


@in_database
class DocumentInDatabaseTest(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = media.name
        changed = override_settings(MEDIA_ROOT=media.name)
        changed.enable()
        self.addCleanup(changed.disable)

        self.user = get_user_model().objects.create_user('firma', 'firma@example.com', 'pw')
        self.survey = Survey.objects.create(name='S')
        self.question = Question.objects.create(
            survey=self.survey, category=Category.objects.create(survey=self.survey, name='C'),
            text='Q', question_type='text')
        attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)
        self.answer = Answer.objects.create(attempt=attempt, question=self.question)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def upload(self, content=b'%PDF-1.4 test', name='Çevre Politikası.pdf'):
        file = SimpleUploadedFile(name, content, content_type='application/pdf')
        return self.client.post('/api/v1/documents/', {'answer': self.answer.pk, 'title': 'Belge', 'file': file},
                                format='multipart', secure=True)

    def download(self, pk):
        return self.client.get(f'/api/v1/documents/{pk}/download/', secure=True)

    def test_upload_download_and_delete(self):
        content = b'%PDF-1.4 ' + os.urandom(2 * CHUNK_SIZE + 5)
        created = self.upload(content)
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(StoredChunk.objects.count(), 3)
        self.assertEqual(os.listdir(self.media), [])

        response = self.download(created.data['id'])
        self.assertEqual(b''.join(response.streaming_content), content)
        self.assertEqual(int(response['Content-Length']), len(content))

        with self.captureOnCommitCallbacks(execute=True):
            self.client.delete(f"/api/v1/documents/{created.data['id']}/", secure=True)
        self.assertFalse(StoredFile.objects.exists())
        self.assertFalse(StoredChunk.objects.exists())

    def test_two_files_with_one_name_stay_apart(self):
        first, second = (self.upload(b'%PDF-1.4 ' + part).data['id'] for part in (b'one', b'two'))
        self.assertEqual(b''.join(self.download(first).streaming_content), b'%PDF-1.4 one')
        self.assertEqual(b''.join(self.download(second).streaming_content), b'%PDF-1.4 two')

    def test_name_taken_by_a_simultaneous_upload(self):
        storage = DatabaseStorage()
        storage.save('a.pdf', ContentFile(b'one'))
        with mock.patch.object(storage, 'get_available_name', side_effect=['a.pdf', 'a_2.pdf']):
            self.assertEqual(storage.save('a.pdf', ContentFile(b'two')), 'a_2.pdf')
        self.assertEqual(storage.open('a.pdf').read(), b'one')
        self.assertEqual(storage.open('a_2.pdf').read(), b'two')

    def test_upload_is_refused_when_there_is_no_room(self):
        with override_settings(UPLOADS_LIMIT_MB=1), self.assertLogs('filestore.storage', 'ERROR'):
            self.assertEqual(self.upload(b'%PDF-1.4 ' + bytes(CHUNK_SIZE // 2)).status_code, 201)
            with transaction.atomic():
                refused = self.upload(b'%PDF-1.4 ' + bytes(CHUNK_SIZE // 2))
        self.assertEqual(refused.status_code, 507)
        self.assertIn('storage is full', str(refused.data['detail']))
        self.assertEqual((UserDocument.objects.count(), StoredFile.objects.count()), (1, 1))
        with override_settings(UPLOADS_FILE_LIMIT_MB=0), self.assertRaises(StorageFull):
            DatabaseStorage().save('a.pdf', ContentFile(b'one'))

    def test_admin_shows_a_refused_upload_as_a_message(self):
        admin = get_user_model().objects.create_superuser('yonetici', 'y@example.com', 'pw')
        self.client.logout()
        self.client.force_login(admin)
        url = reverse('admin:questionnaire_userdocument_add')
        data = {'answer': self.answer.pk, 'title': 'Belge', 'file_size': 0, 'description': '',
                'file': SimpleUploadedFile('a.pdf', b'%PDF-1.4')}
        with override_settings(UPLOADS_FILE_LIMIT_MB=0):
            response = self.client.post(url, data, format='multipart', secure=True, follow=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn('Maximum size is 0 MB', [str(m) for m in response.context['messages']][0])
        self.assertFalse(UserDocument.objects.exists())

    def test_a_duplicate_keeps_the_file_it_shares(self):
        self.question.attachment.save('kilavuz.pdf', ContentFile(b'guide'))
        _copy_questions([self.question], lambda q: {'text': 'copy'})
        copy = Question.objects.get(text='copy')
        self.assertEqual(copy.attachment.name, self.question.attachment.name)
        with self.captureOnCommitCallbacks(execute=True):
            self.question.delete()
        self.assertEqual(copy.attachment.open().read(), b'guide')
        with self.captureOnCommitCallbacks(execute=True):
            copy.delete()
        self.assertFalse(StoredFile.objects.exists())

    def test_files_go_with_the_assessment(self):
        self.upload()
        with self.captureOnCommitCallbacks(execute=True):
            self.answer.attempt.delete()
        self.assertFalse(StoredFile.objects.exists())
