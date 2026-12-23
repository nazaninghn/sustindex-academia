"""Texts typed by users are texts, not formulas or scripts, in the files staff export."""
import io

import openpyxl
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from import_export.formats import base_formats

from questionnaire.models import QuestionnaireAttempt, Survey
from sustindex.spreadsheet import EXPORT_FORMATS, safe_cell

FORMULA = '=HYPERLINK("http://x.example","Rapor")'
SCRIPT = '<script>alert(1)</script>'


class SafeCellTest(TestCase):
    def test_only_what_looks_like_a_formula_is_changed(self):
        for text in (FORMULA, '==1', '+1+1', '-1+1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '+90 555 000 00 00', '-'):
            self.assertEqual(safe_cell(text), "'" + text)
        for value in ('2026 Raporu', 'a=b', "'=1", '', '-5', '-12.50', -5, 1.5, None, True):
            self.assertIs(safe_cell(value), value)


@override_settings(STORAGES={
    'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})
class AdminExportTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_superuser('mudur', 'mudur@example.com', 'pw')
        survey = Survey.objects.create(name='S')
        for name in (FORMULA, SCRIPT, '2026 Çevre'):
            QuestionnaireAttempt.objects.create(user=cls.staff, survey=survey, cycle_name=name)

    def export(self, title):
        self.client.force_login(self.staff)
        number = [f().get_title() for f in EXPORT_FORMATS].index(title)
        response = self.client.post(reverse('admin:questionnaire_questionnaireattempt_export'),
                                    {'file_format': number}, secure=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn(f'.{title}"', response['Content-Disposition'])
        return response.content

    def test_every_format_is_still_offered(self):
        self.assertEqual([f().get_title() for f in EXPORT_FORMATS],
                         [f().get_title() for f in base_formats.DEFAULT_FORMATS])

    def test_excel(self):
        cells = [cell for row in openpyxl.load_workbook(io.BytesIO(self.export('xlsx'))).active for cell in row]
        self.assertNotIn('f', [cell.data_type for cell in cells])
        values = [cell.value for cell in cells]
        for text in ("'" + FORMULA, SCRIPT, '2026 Çevre'):
            self.assertIn(text, values)

    def test_text_tables(self):
        for title in ('csv', 'tsv'):
            with self.subTest(title):
                text = self.export(title).decode()
                self.assertIn("'=HYPERLINK", text)
                self.assertNotRegex(text, r'(^|[,\t"])=HYPERLINK')
                self.assertIn('2026 Çevre', text)

    def test_web_page(self):
        page = self.export('html').decode()
        self.assertNotIn('<script', page)
        self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt;', page)
        self.assertNotIn('>=HYPERLINK', page)
        self.assertIn('2026 Çevre', page)

    def test_formats_for_programs_keep_the_text(self):
        self.assertIn(FORMULA.replace('"', '\\"'), self.export('json').decode())
