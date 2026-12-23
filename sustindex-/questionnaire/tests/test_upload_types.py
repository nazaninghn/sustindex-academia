"""Which files are accepted as evidence, and under which names."""
import io
import zipfile
from unittest import mock

import openpyxl
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from questionnaire import file_types
from questionnaire.models import Answer, Category, Question, QuestionnaireAttempt, Survey, UserDocument


def archive(*names):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        z.writestr('docProps/app.xml', 'x' * 5000)
        for name in names:
            z.writestr(name, '<x/>')
    return out.getvalue()


def ole(stream):
    """The beginning of an old Office file, and further on its list of streams."""
    return b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + b'\0' * 9000 + f'Root Entry\0{stream}\0'.encode('utf-16-le')


def workbook():
    out = io.BytesIO()
    openpyxl.Workbook().save(out)
    return out.getvalue()


ACCEPTED = {
    'rapor.pdf': b'%PDF-1.4 test',
    'eski.doc': ole('WordDocument'),
    'eski.xls': ole('Workbook'),
    'cok_eski.xls': ole('Book'),
    'yeni.docx': archive('word/document.xml'),
    'yeni.xlsx': archive('xl/workbook.xml'),
    'programdan.xlsx': workbook(),
    'resim.png': b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01\x08\x02\0\0\0',
}
REFUSED = {
    'program.pdf': b'MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff\0\0',
    'sayfa.pdf': b'<html><script>alert(1)</script></html>',
    'arsiv.docx': archive('program.exe'),
    'bozuk.xlsx': b'PK\x03\x04' + b'x' * 100,
    'kurulum.xls': ole('Installer'),
    'cizim.svg': b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
}


@override_settings(STORAGES={
    'default': {'BACKEND': 'filestore.storage.DatabaseStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})
class UploadTypeTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user('firma', 'firma@example.com', 'pw')
        survey = Survey.objects.create(name='S')
        question = Question.objects.create(survey=survey, category=Category.objects.create(survey=survey, name='C'),
                                           text='Q', question_type='text')
        attempt = QuestionnaireAttempt.objects.create(user=cls.user, survey=survey)
        cls.answer = Answer.objects.create(attempt=attempt, question=question)

    def upload(self, name, content, content_type='application/octet-stream'):
        client = APIClient()
        client.force_authenticate(self.user)
        return client.post('/api/v1/documents/', {
            'answer': self.answer.pk, 'title': name, 'file': SimpleUploadedFile(name, content, content_type),
        }, format='multipart', secure=True)

    def test_what_the_page_promises_is_accepted_unchanged(self):
        for name, content in ACCEPTED.items():
            with self.subTest(name):
                response = self.upload(name, content)
                self.assertEqual(response.status_code, 201, response.data)
                with UserDocument.objects.get(pk=response.data['id']).file.open() as stored:
                    self.assertEqual(stored.read(), content)

    def test_other_content_is_refused_whatever_the_name(self):
        for name, content in REFUSED.items():
            with self.subTest(name):
                response = self.upload(name, content)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data['file'], 'This is not a PDF, Word, Excel or image file.')
        self.assertFalse(UserDocument.objects.exists())

    def test_without_libmagic_the_named_type_or_the_office_content_counts(self):
        with mock.patch.object(file_types, '_magic', None):
            self.assertEqual(self.upload('a.pdf', b'%PDF-1.4', 'application/pdf').status_code, 201)
            self.assertEqual(self.upload('a.xls', ole('Workbook')).status_code, 201)
            self.assertEqual(self.upload('a.exe', b'MZ\x90', 'application/x-dosexec').status_code, 400)

    def test_a_name_as_long_as_a_computer_allows(self):
        for length in (101, 180, 255):
            with self.subTest(length):
                name = 'Sürdürülebilirlik Raporu ' + 'ş' * (length - 29) + '.pdf'
                self.assertEqual(len(name), length)
                response = self.upload(name, b'%PDF-1.4 test')
                self.assertEqual(response.status_code, 201, response.data)
                document = UserDocument.objects.get(pk=response.data['id'])
                self.assertEqual(document.title, name)
                self.assertTrue(document.file.name.endswith('.pdf'))
                self.assertLessEqual(len(document.file.name), 255)
                with document.file.open() as stored:
                    self.assertEqual(stored.read(), b'%PDF-1.4 test')
