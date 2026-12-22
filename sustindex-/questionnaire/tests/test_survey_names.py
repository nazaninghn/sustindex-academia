"""Translated survey and category names.

`survey_name` on attempts and documents is a matching key (dashboard phases,
start rules), so it is the same in every language; `survey_name_tr` and
`survey_name_en` are the names to show.
"""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from questionnaire.models import (
    Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, UserDocument,
)

EN = 'GRI Sector: Technology & IT'
TR = 'GRI Sektörü: Teknoloji & BT'


class SurveyNamesApiTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='names', password='pw')
        self.sector = Survey.objects.create(name=EN, name_tr=TR, name_en=EN)
        self.economic = Survey.objects.create(name='Bolum 4: Ekonomik Performans')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def attempt(self, survey, **extra):
        return QuestionnaireAttempt.objects.create(user=self.user, survey=survey, **extra)

    def get(self, url, lang):
        res = self.client.get(url, {'lang': lang}, secure=True)   # settings redirect plain HTTP
        self.assertEqual(res.status_code, 200, res.content)
        data = res.json()
        return data['results'] if isinstance(data, dict) and 'results' in data else data

    def assertNames(self, row, key, tr, en):
        self.assertEqual((row['survey_name'], row['survey_name_tr'], row['survey_name_en']), (key, tr, en))

    def test_survey_name_follows_the_language(self):
        url = f'/api/v1/surveys/{self.sector.pk}/'
        tr, en = self.get(url, 'tr'), self.get(url, 'en')
        self.assertEqual((tr['name'], en['name']), (TR, EN))
        self.assertEqual(tr['name_en'], EN)     # the key the clients match on

    def test_attempts_keep_the_key_and_carry_both_names(self):
        attempt = self.attempt(self.sector)
        for lang in ('tr', 'en'):
            self.assertNames(self.get(f'/api/v1/attempts/{attempt.pk}/', lang), EN, TR, EN)
            self.assertNames(self.get('/api/v1/attempts/my_attempts/', lang)[0], EN, TR, EN)

    def test_category_names_follow_the_language(self):
        category = Category.objects.create(survey=self.sector, name=EN, name_tr=TR, name_en=EN, order=0)
        question = Question(survey=self.sector, category=category, text='Q', question_type='single', order=1)
        question.save(skip_validation=True)
        low = Choice.objects.create(question=question, text='A', score=0, order=0)
        Choice.objects.create(question=question, text='B', score=4, order=1)
        attempt = self.attempt(self.sector, is_completed=True)
        Answer.objects.create(attempt=attempt, question=question, choice=low)
        titles = {}
        for lang, label in (('tr', TR), ('en', EN)):
            detail = self.get(f'/api/v1/attempts/{attempt.pk}/', lang)
            listed = self.get('/api/v1/attempts/my_attempts/', lang)[0]
            for row in (detail, listed):
                self.assertEqual([(c['key'], c['name']) for c in row['category_scores']], [(EN, label)])
            self.assertTrue(detail['recommendations'])
            self.assertEqual({r['category'] for r in detail['recommendations']}, {label})
            self.assertEqual([r['title'] for r in detail['recommendations']],
                             [r['title_' + lang] for r in detail['recommendations']])
            titles[lang] = [r['title_en'] for r in detail['recommendations']]
        self.assertEqual(titles['tr'], titles['en'])    # the language does not change which rules apply

    def test_untranslated_or_missing_survey(self):
        name = self.economic.name
        Survey.objects.filter(pk=self.economic.pk).update(name_tr='', name_en='')
        self.assertNames(self.get(f'/api/v1/attempts/{self.attempt(self.economic).pk}/', 'tr'), name, name, name)
        self.assertNames(self.get(f'/api/v1/attempts/{self.attempt(None).pk}/', 'tr'), None, None, None)

    def test_documents_carry_both_names(self):
        category = Category.objects.create(survey=self.sector, name=EN, order=0)
        question = Question(survey=self.sector, category=category, text='Q', question_type='single', order=1)
        question.save(skip_validation=True)
        choice = Choice.objects.create(question=question, text='A', score=1, order=0)
        answer = Answer.objects.create(attempt=self.attempt(self.sector), question=question, choice=choice)
        UserDocument.objects.create(answer=answer, title='e.pdf', file='user_documents/e.pdf')
        self.assertNames(self.get('/api/v1/documents/', 'tr')[0], EN, TR, EN)

    def test_sector_start_rule_still_applies(self):
        def start():
            body = {'survey': self.sector.pk, 'selected_sector': 'tech'}
            return self.client.post('/api/v1/attempts/', body, format='json',
                                    HTTP_ACCEPT_LANGUAGE='tr', secure=True)

        refused = start()
        self.assertEqual(refused.status_code, 400)
        self.assertEqual(refused.json()['prerequisite'], 'Economic Performance')
        self.attempt(self.economic, is_completed=True)
        self.assertEqual(start().status_code, 201)
