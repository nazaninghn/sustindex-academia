"""What a signed-in user can change with requests the website itself never sends."""
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from questionnaire.models import ActionTask, Answer, Category, Choice, Question, QuestionnaireAttempt, Survey, UserDocument

API = '/api/v1/'
HUGE = '9' * 20   # more than a database id can hold


class WriteAccessTestCase(TestCase):
    def setUp(self):
        self.user, self.other = (get_user_model().objects.create_user(n, f'{n}@example.com', 'pw') for n in ('firma', 'baska'))
        self.client, self.their_client = self.client_for(self.user), self.client_for(self.other)
        self.question, self.low, self.high = self.make_question('S')
        self.survey = self.question.survey
        self.attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)
        self.answer = Answer.objects.create(attempt=self.attempt, question=self.question, choice=self.low)

    def client_for(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def make_question(self, survey_name):
        survey = Survey.objects.create(name=survey_name)
        category = Category.objects.create(survey=survey, name='C')
        question = Question.objects.create(survey=survey, category=category, text='Q', question_type='single')
        return question, *(Choice.objects.create(question=question, text=str(n), score=n, order=n) for n in (1, 4))

    def complete(self):
        self.assertEqual(self.client.post(f'{API}attempts/{self.attempt.pk}/complete/').status_code, 200)
        self.attempt.refresh_from_db()


class AssessmentTest(WriteAccessTestCase):
    def test_an_assessment_cannot_be_given_to_another_user(self):
        self.complete()
        for send in (self.client.patch, self.client.put):
            self.assertEqual(send(f'{API}attempts/{self.attempt.pk}/', {'user': self.other.pk}, format='json').status_code, 405)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.user, self.user)
        self.assertEqual(self.their_client.get(f'{API}attempts/my_attempts/').data, [])

    def test_only_complete_finishes_an_assessment_and_nothing_opens_it_again(self):
        url = f'{API}attempts/{self.attempt.pk}/'
        self.client.patch(url, {'is_completed': True}, format='json')
        self.attempt.refresh_from_db()
        self.assertFalse(self.attempt.is_completed)
        self.complete()
        self.client.patch(url, {'is_completed': False}, format='json')
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.is_completed)

    def test_bookmarks_can_still_be_saved(self):
        saved = self.client.patch(f'{API}attempts/{self.attempt.pk}/bookmarks/',
                                  {'bookmarked_questions': [self.question.pk]}, format='json')
        self.assertEqual((saved.status_code, saved.data), (200, {'bookmarked_questions': [self.question.pk]}))


class AnswerTest(WriteAccessTestCase):
    def setUp(self):
        super().setUp()
        self.url = f'{API}answers/{self.answer.pk}/'
        self.foreign_question, _, self.foreign_choice = self.make_question('S2')

    def post(self, **fields):
        return self.client.post(f'{API}answers/', {'attempt': self.attempt.pk, **fields}, format='json')

    def test_answers_of_a_finished_assessment_stay(self):
        self.complete()
        self.assertEqual(self.client.delete(self.url).status_code, 403)
        self.assertEqual(self.client.patch(self.url, {'choice': self.high.pk}, format='json').status_code, 403)
        self.assertEqual(self.post(question=self.question.pk, choice=self.high.pk).status_code, 400)
        self.assertEqual(self.attempt.answers.get().choice, self.low)

    def test_answers_of_an_open_assessment_can_be_changed_and_deleted(self):
        self.assertEqual(self.client.patch(self.url, {'choice': self.high.pk}, format='json').status_code, 200)
        self.assertEqual(self.attempt.answers.get().choice, self.high)
        self.assertEqual(self.client.delete(self.url).status_code, 204)

    def test_staff_do_not_change_the_answers_of_a_customer(self):
        self.other.is_staff = True
        self.other.save()
        self.assertEqual(self.their_client.get(self.url).status_code, 200)
        self.assertEqual(self.their_client.patch(self.url, {'choice': self.high.pk}, format='json').status_code, 403)
        self.assertEqual(self.their_client.delete(self.url).status_code, 403)
        self.assertEqual(self.attempt.answers.get().choice, self.low)

    def test_an_option_of_another_question_is_refused(self):
        for fields in ({'choice': self.foreign_choice.pk}, {'choices': [self.high.pk, self.foreign_choice.pk]}):
            refused = self.client.patch(self.url, fields, format='json')
            self.assertEqual((refused.status_code, list(refused.data)), (400, list(fields)))
        self.answer.refresh_from_db()
        self.assertEqual((self.answer.choice, self.answer.choices.count()), (self.low, 0))

    def test_an_answer_stays_with_its_question(self):
        second = Question.objects.create(survey=self.survey, category=self.question.category, text='Q2', question_type='text')
        Answer.objects.create(attempt=self.attempt, question=second)
        for question in (second, self.foreign_question):
            self.assertEqual(self.client.patch(self.url, {'question': question.pk}, format='json').status_code, 200)
            self.answer.refresh_from_db()
            self.assertEqual(self.answer.question, self.question)

    def test_a_question_of_another_survey_is_refused(self):
        refused = self.post(question=self.foreign_question.pk, choice=self.foreign_choice.pk)
        self.assertEqual((refused.status_code, list(refused.data)), (400, ['question']))
        self.assertEqual(self.attempt.answers.count(), 1)


class DocumentTest(WriteAccessTestCase):
    def test_a_document_cannot_be_exchanged_for_another_file(self):
        created = self.client.post(f'{API}documents/', {
            'answer': self.answer.pk, 'title': 'x', 'file': SimpleUploadedFile('x.pdf', b'%PDF-1.4 x')}, format='multipart')
        self.assertEqual(created.status_code, 201)
        url = f'{API}documents/{created.data["id"]}/'
        for send in (self.client.patch, self.client.put):
            refused = send(url, {'title': 'x', 'file': SimpleUploadedFile('x.html', b'<script></script>')}, format='multipart')
            self.assertEqual(refused.status_code, 405)
        self.assertTrue(UserDocument.objects.get().file.name.endswith('.pdf'))
        self.assertEqual(self.client.delete(url).status_code, 204)


class ActionTaskTest(WriteAccessTestCase):
    url = f'{API}action-tasks/'

    def test_a_task_belongs_to_an_assessment_the_user_can_see(self):
        theirs = QuestionnaireAttempt.objects.create(user=self.other, survey=self.survey)
        missing = self.client.post(self.url, {'title': 't', 'attempt': 999999}, format='json')
        refused = self.client.post(self.url, {'title': 't', 'attempt': theirs.pk}, format='json')
        self.assertEqual((missing.status_code, refused.status_code), (400, 400))
        # The same answer for both: it does not tell which ids exist.
        self.assertEqual(str(refused.data).replace(str(theirs.pk), '999999'), str(missing.data))

        own = self.client.post(self.url, {'title': 't', 'attempt': self.attempt.pk}, format='json')
        self.assertEqual(own.status_code, 201)
        task = f'{self.url}{own.data["id"]}/'
        self.assertEqual(self.client.patch(task, {'attempt': theirs.pk}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(task, {'status': 'done'}, format='json').status_code, 200)
        self.assertEqual(ActionTask.objects.get().attempt, self.attempt)
        for fields in ({}, {'attempt': None}):
            self.assertEqual(self.client.post(self.url, {'title': 't', **fields}, format='json').status_code, 201)

    def test_staff_plan_tasks_for_the_results_they_look_at(self):
        self.other.is_staff = True
        self.other.save()
        self.assertEqual(self.their_client.post(self.url, {'title': 't', 'attempt': self.attempt.pk}, format='json').status_code, 201)

    def test_the_tasks_of_one_assessment(self):
        ActionTask.objects.create(user=self.user, title='a', attempt=self.attempt)
        ActionTask.objects.create(user=self.user, title='b')
        self.assertEqual([t['title'] for t in self.client.get(self.url, {'attempt': self.attempt.pk}).data['results']], ['a'])
        for value in (HUGE, 'abc'):
            self.assertEqual(self.client.get(self.url, {'attempt': value}).status_code, 400)


class NumbersTooLargeForAnIdTest(WriteAccessTestCase):
    def test_no_address_fails_on_them(self):
        staff = get_user_model().objects.create_user('yonetim', 'yonetim@example.com', 'pw', is_staff=True)
        for client, path in (
            (self.client, 'questions/?survey='), (self.client, 'questions/?category='), (self.client, 'questions/?attempt='),
            (self.client, f'surveys/{self.survey.pk}/questions/?attempt='), (self.client, 'lessons/?course='),
            (self.client_for(staff), 'admin/assessments/?survey='), (self.client_for(staff), 'admin/assessments/?user='),
        ):
            for value in (HUGE, '-' + HUGE, '²'):
                self.assertLess(client.get(f'{API}{path}{value}').status_code, 500, path + value)

    def test_no_request_fails_on_them(self):
        for path, fields in (
            ('answers/', {'attempt': self.attempt.pk, 'question': self.question.pk, 'choices_ids': [int(HUGE)]}),
            ('answers/', {'attempt': self.attempt.pk, 'question': self.question.pk, 'choice': int(HUGE)}),
            ('answers/', {'attempt': int(HUGE), 'question': int(HUGE)}), ('attempts/', {'survey': int(HUGE)}),
            ('action-tasks/', {'title': 't', 'attempt': int(HUGE)}), ('documents/', {'answer': HUGE}),
        ):
            self.assertLess(self.client.post(f'{API}{path}', fields, format='json').status_code, 500, path)
