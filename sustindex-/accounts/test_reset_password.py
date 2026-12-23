"""Forgotten password: the e-mail, a server that cannot send one, and the letter case of names."""
import re
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

User = get_user_model()
FORGOT = '/api/v1/users/forgot_password/'
RESET = '/api/v1/users/reset_password/'
TOKEN = '/api/v1/auth/token/'
REGISTER = '/api/v1/users/register/'
CONSOLE = 'django.core.mail.backends.console.EmailBackend'
SMTP = 'django.core.mail.backends.smtp.EmailBackend'


class Base(TestCase):
    def setUp(self):
        cache.clear()   # these endpoints are limited per IP; count each test on its own
        self.client = APIClient()
        self.user = User.objects.create_user('elif', 'elif@example.com', 'Eski-Sifre-12')

    def post(self, url, data, lang='tr'):
        cache.clear()
        return self.client.post(url, data, format='json', headers={'accept-language': lang})


@override_settings(FRONTEND_URL='https://site.example')
class ForgotPasswordTests(Base):
    def test_the_message_is_in_the_language_of_the_site(self):
        for lang, subject, words in (
            ('tr', 'Sustindex şifrenizi sıfırlayın', ('Merhaba', '3 gün geçerlidir', '"elif"')),
            ('en', 'Reset your Sustindex password', ('Hello', 'valid for 3 days', '"elif"')),
        ):
            mail.outbox.clear()
            self.assertEqual(self.post(FORGOT, {'email': ' Elif@Example.com '}, lang).status_code, 200)
            [message] = mail.outbox
            self.assertEqual(message.subject, subject)
            self.assertEqual(message.to, ['elif@example.com'])
            for word in words:
                self.assertIn(word, message.body)

    def test_the_link_sets_a_new_password_once(self):
        self.post(FORGOT, {'email': 'elif@example.com'})
        uid, token = re.search(r'https://site\.example/reset-password\?uid=([^&\s]+)&token=(\S+)', mail.outbox[0].body).groups()
        new = {'uid': uid, 'token': token, 'new_password': 'Yeni-Sifre-34'}
        self.assertEqual(self.post(RESET, new).status_code, 200)
        self.assertEqual(self.post(TOKEN, {'username': 'elif', 'password': 'Yeni-Sifre-34'}).status_code, 200)
        self.assertEqual(self.post(RESET, new).status_code, 400)

    def test_an_unknown_address_gets_the_same_answer_and_no_mail(self):
        known = self.post(FORGOT, {'email': 'elif@example.com'})
        mail.outbox.clear()
        unknown = self.post(FORGOT, {'email': 'nobody@example.com'})
        self.assertEqual((unknown.status_code, unknown.json()), (known.status_code, known.json()))
        self.assertEqual(mail.outbox, [])

    def test_every_account_of_a_shared_address_gets_its_own_link(self):
        User.objects.create_user('elif.demir', 'ELIF@example.com', 'Eski-Sifre-12')
        User.objects.create_user('closed', 'elif@example.com', 'Eski-Sifre-12', is_active=False)
        self.assertEqual(self.post(FORGOT, {'email': 'elif@example.com'}).status_code, 200)
        self.assertEqual([re.search('"(.+?)"', m.body).group(1) for m in mail.outbox], ['elif', 'elif.demir'])

    def test_a_server_without_mail_says_so_for_every_address(self):
        for settings in ({'EMAIL_BACKEND': CONSOLE},
                         {'EMAIL_BACKEND': SMTP, 'EMAIL_HOST_USER': '', 'EMAIL_HOST_PASSWORD': ''}):
            with override_settings(**settings), self.assertLogs('accounts.api_views', 'ERROR'):
                for address in ('elif@example.com', 'nobody@example.com', ''):
                    answer = self.post(FORGOT, {'email': address})
                    self.assertEqual((answer.status_code, answer.json()['code']), (503, 'email_unavailable'), settings)

    def test_a_mail_server_that_fails_is_logged_and_tells_nothing_about_the_address(self):
        with mock.patch('accounts.reset_email.send_mail', side_effect=OSError('no route')), \
                self.assertLogs('accounts.api_views', 'ERROR') as log:
            self.assertEqual(self.post(FORGOT, {'email': 'elif@example.com'}).status_code, 200)
        self.assertNotIn('elif@example.com', log.output[0])


class WrongInputTests(Base):
    """A value of the wrong kind is the sender's mistake: never a 500."""
    WRONG = (None, 5, 1.5, True, [], ['x'], {'a': 1}, 'x\x00')

    def test_fields_of_the_password_endpoints(self):
        for value in self.WRONG:
            self.assertEqual(self.post(FORGOT, {'email': value}).status_code, 200, value)
            for field in ('uid', 'token', 'new_password'):
                body = {'uid': 'MQ', 'token': 'x', 'new_password': 'Yeni-Sifre-34', field: value}
                self.assertEqual(self.post(RESET, body).status_code, 400, body)
        self.client.force_authenticate(self.user)
        for value in self.WRONG:
            for field in ('old_password', 'new_password'):
                body = {'old_password': 'Eski-Sifre-12', 'new_password': 'Yeni-Sifre-34', field: value}
                self.assertEqual(self.post('/api/v1/users/change_password/', body).status_code, 400, body)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('Eski-Sifre-12'))

    def test_a_body_without_named_fields(self):
        self.client.force_authenticate(self.user)
        for url in (FORGOT, RESET, REGISTER, '/api/v1/users/change_password/', '/api/v1/attempts/'):
            for body in ('[]', '5', 'null', '"x"'):
                cache.clear()
                answer = self.client.post(url, body, content_type='application/json')
                self.assertEqual(answer.status_code, 400, (url, body))
        answer = self.client.patch('/api/v1/users/update_me/', '[]', content_type='application/json')
        self.assertEqual(answer.status_code, 400)

    def test_filters_that_need_a_number(self):
        self.client.force_authenticate(self.user)
        for url in ('questions/?survey=x', 'questions/?category=x', 'lessons/?course=x'):
            self.assertEqual(self.client.get(f'/api/v1/{url}').status_code, 400, url)

    def test_an_address_with_a_nul_byte(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get('/api/v1/action-tasks/?status=%00').status_code, 400)
        self.assertEqual(self.client.get('/api/v1/action-tasks/?status=%2500').status_code, 200)


class LetterCaseOfNamesTests(Base):
    def sign_in(self, username, password='Eski-Sifre-12'):
        return self.post(TOKEN, {'username': username, 'password': password}).status_code

    def test_a_name_opens_the_account_in_any_letter_case(self):
        for name in ('elif', 'Elif', 'ELIF', 'Elİf'):
            self.assertEqual(self.sign_in(name), 200, name)
        self.assertEqual(self.sign_in('Elif', 'eski-sifre-12'), 401)   # the password stays exact
        self.assertEqual(self.sign_in('Elif2'), 401)

    def test_a_disabled_account_stays_closed(self):
        User.objects.filter(pk=self.user.pk).update(is_active=False)
        self.assertEqual(self.sign_in('Elif'), 401)

    def test_old_accounts_that_differ_only_in_the_case_each_keep_their_own_name(self):
        User.objects.create_user('Elif', 'other@example.com', 'Baska-Sifre-12')
        self.assertEqual(self.sign_in('elif'), 200)
        self.assertEqual(self.sign_in('Elif', 'Baska-Sifre-12'), 200)
        self.assertEqual(self.sign_in('Elif'), 401)
        self.assertEqual(self.sign_in('ELIF'), 401)   # nobody's name: no guessing

    def test_nobody_registers_the_name_of_another_person_in_other_letters(self):
        for name in ('Elif', 'ELIF', 'ELİF', 'elif'):
            answer = self.post(REGISTER, {'username': name, 'email': 'new@example.com',
                                          'password': 'Yeni-Sifre-34', 'password_confirm': 'Yeni-Sifre-34'})
            self.assertEqual(answer.status_code, 400, name)
            self.assertEqual(list(answer.json()), ['username'])
        self.assertEqual(User.objects.count(), 1)
