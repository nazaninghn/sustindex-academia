"""The "History" page of the questionnaire's records in the Django admin."""
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from questionnaire.models import (
    Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, SurveySession, UserDocument,
)


# Plain storage: the manifest storage used in production needs collectstatic output.
@override_settings(STORAGES={
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})
class AdminHistoryTest(TestCase):
    def setUp(self):
        self.boss = get_user_model().objects.create_superuser('boss', 'boss@example.com', 'pw')
        self.client.force_login(self.boss)

    def history(self, obj):
        url = reverse(f'admin:questionnaire_{obj._meta.model_name}_history', args=[obj.pk])
        return self.client.get(url, secure=True)

    def test_every_questionnaire_record_has_a_history_page(self):
        survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=survey, name='C')
        question = Question.objects.create(survey=survey, category=category, text='Q', question_type='single')
        attempt = QuestionnaireAttempt.objects.create(user=self.boss, survey=survey)
        answer = Answer.objects.create(attempt=attempt, question=question)
        records = [
            survey, category, question, attempt, answer,
            SurveySession.objects.create(survey=survey, name='1', start_date=timezone.now(), end_date=timezone.now()),
            Choice.objects.create(question=question, text='A', score=1),
            UserDocument.objects.create(answer=answer, title='D', file='d.pdf'),
        ]
        registered = {m for m in admin.site._registry if m._meta.app_label == 'questionnaire'}
        self.assertEqual({type(r) for r in records}, registered)
        for record in records:
            with self.subTest(record._meta.model_name):
                self.assertEqual(self.history(record).status_code, 200)

    def test_a_change_made_in_the_admin_is_listed_with_its_author(self):
        category = Category.objects.create(survey=Survey.objects.create(name='S'), name='C')
        url = reverse('admin:questionnaire_category_change', args=[category.pk])
        form = self.client.get(url, secure=True).context['adminform'].form
        data = {name: value for name, value in form.initial.items() if value is not None}
        saved = self.client.post(url, {**data, 'name': 'New name'}, secure=True)
        self.assertEqual(saved.status_code, 302, getattr(saved, 'context', None) and saved.context['errors'])
        page = self.history(category)
        self.assertContains(page, 'Changed Name')
        self.assertContains(page, 'boss')
