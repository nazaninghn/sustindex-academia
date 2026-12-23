"""People delete their own account, with everything in it."""
import os
import tempfile

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from accounts.models import CompanyProfile, GoogleIdentity, MembershipHistory
from accounts.session_tokens import issue_session_tokens
from elearning.models import Course, Lesson, LessonProgress
from questionnaire.models import (
    ActionTask, Answer, Category, Question, QuestionnaireAttempt, Survey, UserDocument,
)

User = get_user_model()
URL = '/api/v1/users/delete_me/'
PASSWORD = 'Guclu-Parola-1'


class DeleteAccountTest(TestCase):
    def setUp(self):
        cache.clear()                    # attempts are counted there
        self.addCleanup(cache.clear)
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = media.name
        settings = override_settings(MEDIA_ROOT=media.name)
        settings.enable()
        self.addCleanup(settings.disable)

        self.survey = Survey.objects.create(name='S')
        category = Category.objects.create(survey=self.survey, name='C')
        self.question = Question.objects.create(survey=self.survey, category=category, text='Q', question_type='text')
        self.lesson = Lesson.objects.create(course=Course.objects.create(title='K'), title='D')
        self.user = self.account('firma')

    def account(self, name, password=PASSWORD, **fields):
        """An account with one record of every kind."""
        user = User.objects.create_user(name, f'{name}@example.com', password, **fields)
        profile = CompanyProfile.objects.create(user=user, company_name=name)
        profile.logo.save(f'{name}.png', ContentFile(b'logo'))
        MembershipHistory.objects.create(user=user, membership_type='free')
        GoogleIdentity.objects.create(user=user, sub=f'sub-{name}', email=user.email)
        attempt = QuestionnaireAttempt.objects.create(user=user, survey=self.survey)
        document = UserDocument(answer=Answer.objects.create(attempt=attempt, question=self.question), title='Belge')
        document.file.save(f'{name}.pdf', ContentFile(b'document'))
        ActionTask.objects.create(user=user, attempt=attempt, title='G')
        LessonProgress.objects.create(user=user, lesson=self.lesson)
        return user

    def client_for(self, user):
        """Signed in with a real token, as the site does."""
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {issue_session_tokens(user).access_token}')
        return client

    def delete(self, client, **body):
        with self.captureOnCommitCallbacks(execute=True):
            return client.post(URL, body, format='json')

    def files(self):
        return sorted(name for _, _, names in os.walk(self.media) for name in names)

    def linked(self, pk):
        """Tables that hold a record of this account."""
        return {r.related_model.__name__ for r in User._meta.related_objects
                if r.related_model.objects.filter(**{r.field.name: pk}).exists()}

    def test_everything_in_the_account_goes_and_other_accounts_stay(self):
        other = self.account('baska')
        client, pk = self.client_for(self.user), self.user.pk
        self.client_for(other)
        every_kind = {'ActionTask', 'CompanyProfile', 'GoogleIdentity', 'LessonProgress', 'MembershipHistory',
                      'OutstandingToken', 'QuestionnaireAttempt'}
        self.assertEqual(self.linked(pk), every_kind)

        self.assertEqual(self.delete(client, password=PASSWORD).status_code, 204)
        self.assertEqual(self.linked(pk), set())
        self.assertEqual(list(User.objects.all()), [other])
        self.assertEqual(self.linked(other.pk), every_kind)
        self.assertEqual((Answer.objects.count(), UserDocument.objects.count(), OutstandingToken.objects.count()), (1, 1, 1))
        self.assertEqual(self.files(), ['baska.pdf', 'baska.png'])

    def test_old_tokens_do_not_work_and_the_name_is_free_again(self):
        refresh = issue_session_tokens(self.user)
        client = self.client_for(self.user)
        self.assertEqual(self.delete(client, password=PASSWORD).status_code, 204)
        self.assertEqual(client.get('/api/v1/users/me/').status_code, 401)
        anonymous = APIClient()
        renewed = anonymous.post('/api/v1/auth/token/refresh/', {'refresh': str(refresh)}, format='json')
        self.assertEqual(renewed.status_code, 401)
        # Another device that is still open signs out as usual.
        ended = anonymous.post('/api/v1/auth/token/blacklist/', {'refresh': str(refresh)}, format='json')
        self.assertEqual(ended.status_code, 200)
        self.assertEqual(BlacklistedToken.objects.count(), 1)

        login = {'username': 'firma', 'password': PASSWORD}
        self.assertEqual(anonymous.post('/api/v1/auth/token/', login, format='json').status_code, 401)
        again = anonymous.post('/api/v1/users/register/', {
            **login, 'password_confirm': PASSWORD, 'email': 'firma@example.com'}, format='json')
        self.assertEqual(again.status_code, 201, again.data)
        self.assertEqual(self.linked(again.data['user']['id']), {'OutstandingToken'})

    def test_the_password_is_needed(self):
        client = self.client_for(self.user)
        self.assertIs(client.get('/api/v1/users/me/').data['has_password'], True)
        for body in ({}, {'password': ''}, {'password': 'yanlis'}, {'password': [PASSWORD]}, {'username': 'firma'}):
            cache.clear()
            with self.subTest(body=body):
                response = self.delete(client, **body)
                self.assertEqual((response.status_code, response.data['code']), (400, 'invalid_password'))
        self.assertEqual(client.post(URL, [PASSWORD], format='json').status_code, 400)
        self.assertTrue(User.objects.filter(pk=self.user.pk).exists())
        self.assertEqual(len(self.files()), 2)

    def test_an_account_without_a_password_is_confirmed_with_the_username(self):
        google = self.account('google', password=None)
        client = self.client_for(google)
        self.assertIs(client.get('/api/v1/users/me/').data['has_password'], False)
        for body in ({}, {'password': ''}, {'username': 'firma'}):
            with self.subTest(body=body):
                response = self.delete(client, **body)
                self.assertEqual((response.status_code, response.data['code']), (400, 'invalid_username'))
        self.assertEqual(self.delete(client, username='google').status_code, 204)
        self.assertEqual(list(User.objects.all()), [self.user])

    def test_guessing_the_password_is_limited(self):
        client = self.client_for(self.user)
        for _ in range(5):
            self.assertEqual(self.delete(client, password='yanlis').status_code, 400)
        self.assertEqual(self.delete(client, password=PASSWORD).status_code, 429)
        self.assertTrue(User.objects.filter(pk=self.user.pk).exists())

    def test_staff_accounts_are_deleted_in_the_admin_panel_only(self):
        staff = self.account('ekip', is_staff=True)
        client = self.client_for(staff)
        self.assertEqual(self.delete(client, password=PASSWORD).status_code, 403)
        for user in (staff, self.user):
            self.assertEqual(client.delete(f'/api/v1/users/{user.pk}/').status_code, 403)
        self.assertEqual(User.objects.count(), 2)

    def test_a_login_is_needed(self):
        self.assertEqual(self.delete(APIClient(), password=PASSWORD).status_code, 401)
