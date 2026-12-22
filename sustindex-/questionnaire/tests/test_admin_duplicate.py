"""The admin's "Duplicate" actions for surveys and questions."""
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.messages import get_messages
from django.test import TestCase
from django.urls import reverse

from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey

BANDS = [{'range': '≥2', 'min': 2, 'max': None, 'score': 6}, {'range': '<2', 'min': None, 'max': None, 'score': 2}]


def columns(obj, *but):
    """Every stored value of a row except its key, its timestamps and `but`."""
    skip = {'id', 'created_at', 'updated_at', *but}
    return {f.attname: f.value_from_object(obj) for f in obj._meta.concrete_fields if f.attname not in skip}


class DuplicateActionTest(TestCase):
    def setUp(self):
        self.client.force_login(get_user_model().objects.create_superuser('boss', 'boss@example.com', 'pw'))
        self.survey = Survey.objects.create(
            name='GRI 2: Governance', name_tr='Yönetişim', name_en='Governance', description='d',
            description_tr='dt', description_en='de', allow_multiple_attempts=False, show_results_immediately=False)
        self.cat = Category.objects.create(
            survey=self.survey, name='G2', name_tr='G2 tr', name_en='G2 en', order=4, max_score=20,
            environmental_weight=0.2, social_weight=0.3, governance_weight=0.5)
        self.gate = self.question('Gate', question_type='binary', layer='GATE', is_gate=True, order=1)
        self.multi = self.question('Multi', question_type='multi', allow_multiple=True, layer='I', order=2,
                                   selection_bands=BANDS, sector='agri', attachment='question_attachments/a.pdf',
                                   document_bonus_points=3, document_bonus_label_tr='Belge', document_bonus_label_en='Doc')
        self.number = self.question('Number', question_type='numerical', layer='M', order=3, numerical_thresholds=BANDS)
        self.follow_up = self.question('Follow-up', question_type='single', layer='CONDITIONAL', order=4, bonus_points=2,
                                       conditional_on_question=self.gate, conditional_on_min_score=2)
        self.retired = self.question('Retired', question_type='single', order=5, is_active=False)
        for q in (self.gate, self.multi, self.follow_up):
            for n in range(3):
                Choice.objects.create(question=q, text=f'{n}', text_tr=f'{n} tr', text_en=f'{n} en', score=n, order=n)

    def question(self, text, **fields):
        return Question.objects.create(survey=self.survey, category=self.cat, criterion_code='G2', text=text,
                                       text_tr=f'{text} tr', text_en=f'{text} en', **fields)

    def run_action(self, model, action, *objects):
        response = self.client.post(
            reverse(f'admin:questionnaire_{model}_changelist'),
            {'action': action, '_selected_action': [o.pk for o in objects]}, secure=True)
        self.assertEqual(response.status_code, 302)
        return [(m.level_tag, str(m)) for m in get_messages(response.wsgi_request)]

    def duplicate_survey(self):
        messages = self.run_action('survey', 'duplicate_survey', self.survey)
        return Survey.objects.exclude(pk=self.survey.pk).get(), messages

    def assert_same_choices(self, original, copy):
        self.assertEqual([columns(c, 'question_id') for c in copy.choices.all()],
                         [columns(c, 'question_id') for c in original.choices.all()])

    def test_survey_copy_keeps_every_field(self):
        before = [columns(q) for q in self.survey.questions.order_by('pk')]
        copy, messages = self.duplicate_survey()
        self.assertEqual([level for level, _ in messages], ['info'])

        self.assertEqual(copy.name, 'GRI 2: Governance (Copy)')
        self.assertFalse(copy.is_active)
        # The site prefers name_tr / name_en, so a copy that kept them could not be renamed with `name` alone.
        self.assertEqual((copy.name_tr, copy.name_en), ('', ''))
        renamed = ('name', 'name_tr', 'name_en', 'is_active')
        self.assertEqual(columns(copy, *renamed), columns(self.survey, *renamed))
        new_cat = copy.categories.get()
        self.assertNotEqual(new_cat.pk, self.cat.pk)
        self.assertEqual(columns(new_cat, 'survey_id'), columns(self.cat, 'survey_id'))

        originals, copies = list(self.survey.questions.order_by('order')), list(copy.questions.order_by('order'))
        self.assertEqual(len(copies), 5)
        moved = ('survey_id', 'category_id', 'conditional_on_question_id')
        for original, new in zip(originals, copies):
            with self.subTest(question=original.text):
                self.assertEqual(columns(new, *moved), columns(original, *moved))
                self.assertEqual(new.category_id, new_cat.pk)
                self.assertEqual(new.get_max_possible_score(), original.get_max_possible_score())
                self.assert_same_choices(original, new)
        self.assertEqual([columns(q) for q in self.survey.questions.order_by('pk')], before)

    def test_follow_up_points_at_the_copied_parent(self):
        copy, _ = self.duplicate_survey()
        follow_up = copy.questions.get(layer='CONDITIONAL')
        self.assertEqual(follow_up.conditional_on_question, copy.questions.get(is_gate=True))

    def test_copied_survey_scores_like_the_original(self):
        copy, _ = self.duplicate_survey()
        totals = []
        for survey in (self.survey, copy):
            attempt = QuestionnaireAttempt.objects.create(
                user=get_user_model().objects.get(), survey=survey, selected_sector='agri')
            gate, multi, number = survey.questions.filter(order__lte=3).order_by('order')
            Answer.objects.create(attempt=attempt, question=gate, choice=gate.choices.last())
            Answer.objects.create(attempt=attempt, question=multi).choices.set(multi.choices.all())
            Answer.objects.create(attempt=attempt, question=number, numerical_value=1)
            breakdown = attempt.get_category_breakdown()
            totals.append((breakdown['total_percentage'],
                           [(c['score'], c['max_score']) for c in breakdown['categories']]))
        self.assertEqual(totals[0], totals[1])
        self.assertGreater(totals[0][0], 0)

    def test_answers_stay_with_the_original(self):
        attempt = QuestionnaireAttempt.objects.create(user=get_user_model().objects.get(), survey=self.survey)
        Answer.objects.create(attempt=attempt, question=self.gate, choice=self.gate.choices.first())
        copy, _ = self.duplicate_survey()
        self.assertEqual((self.survey.attempts.count(), copy.attempts.count()), (1, 0))
        self.assertEqual(Answer.objects.count(), 1)

    def test_description_that_repeats_the_name_is_not_copied(self):
        Survey.objects.filter(pk=self.survey.pk).update(description='GRI 2: Governance', description_tr='Yönetişim')
        copy, _ = self.duplicate_survey()
        self.assertEqual((copy.description, copy.description_tr, copy.description_en), ('', '', 'de'))

    def test_admin_is_told_when_the_site_still_shows_the_old_name(self):
        """For copies made before the names were left blank."""
        shipped = Survey.objects.create(pk=20, name='Bolum 3: Sosyal Performans', name_tr='Sosyal', name_en='Social')
        own = Survey.objects.create(pk=1_000_001, name='TISAX', name_en='Social', description=shipped.name, is_active=False)
        level, text = self.run_action('survey', 'activate_surveys', shipped, own)[1]
        self.assertEqual(level, 'warning')
        self.assertIn('"TISAX"', text)
        self.assertTrue(text.endswith('Survey Name (English), Description.'), text)

        form = {'name': 'TISAX', 'name_en': 'TISAX', 'is_active': 'on',
                **{f'categories-{k}': v for k, v in (('TOTAL_FORMS', 0), ('INITIAL_FORMS', 0))}}

        def save(**changes):
            self.client.cookies.pop('messages', None)   # those of the earlier requests
            response = self.client.post(reverse('admin:questionnaire_survey_change', args=[own.pk]), {**form, **changes}, secure=True)
            self.assertEqual(response.status_code, 302)
            return [m.level_tag for m in get_messages(response.wsgi_request)]
        self.assertIn('warning', save(name_en='Social'))
        self.assertNotIn('warning', save())

    def test_long_name_is_shortened(self):
        Survey.objects.filter(pk=self.survey.pk).update(name='x' * 200)
        copy, _ = self.duplicate_survey()
        self.assertEqual(copy.name, 'x' * 193 + ' (Copy)')

    def test_questions_with_a_category_outside_the_survey(self):
        shared = Category.objects.create(survey=None, name='Global')
        foreign = Category.objects.create(survey=Survey.objects.create(name='Other'), name='Foreign')
        Question.objects.filter(pk=self.number.pk).update(category=shared)
        Question.objects.filter(pk=self.retired.pk).update(category=foreign)
        messages = self.run_action('survey', 'duplicate_survey', self.survey)
        copy = Survey.objects.get(name__endswith='(Copy)')
        self.assertEqual(copy.questions.get(text='Number').category, shared)
        self.assertFalse(copy.questions.filter(text='Retired').exists())
        self.assertEqual(sorted(level for level, _ in messages), ['info', 'warning'])

    def test_failed_copy_leaves_nothing_behind(self):
        with mock.patch.object(Choice, 'save', side_effect=RuntimeError('boom')), self.assertLogs('questionnaire.admin'):
            messages = self.run_action('survey', 'duplicate_survey', self.survey)
        self.assertEqual([level for level, _ in messages], ['error'])
        self.assertEqual((Survey.objects.count(), Category.objects.count(), Question.objects.count()), (1, 1, 5))

    def test_question_copies_keep_every_field_and_start_inactive(self):
        known = set(Question.objects.values_list('pk', flat=True))
        messages = self.run_action('question', 'duplicate_questions', self.multi, self.number)
        self.assertEqual([level for level, _ in messages], ['info'])
        copies = Question.objects.exclude(pk__in=known).order_by('order')
        self.assertEqual([q.text for q in copies], ['Multi (Copy)', 'Number (Copy)'])
        for original, new in zip((self.multi, self.number), copies):
            self.assertFalse(new.is_active)
            self.assertEqual(columns(new, 'text', 'is_active'), columns(original, 'text', 'is_active'))
            self.assert_same_choices(original, new)

    def test_question_copy_follow_up_parent(self):
        """Copied alone it keeps its parent; copied with the parent it follows the copy."""
        known = set(Question.objects.values_list('pk', flat=True))
        self.run_action('question', 'duplicate_questions', self.follow_up)
        alone = Question.objects.exclude(pk__in=known).get()
        self.assertEqual(alone.conditional_on_question, self.gate)
        known.add(alone.pk)
        self.run_action('question', 'duplicate_questions', self.follow_up, self.gate)
        both = Question.objects.exclude(pk__in=known)
        self.assertEqual(both.get(layer='CONDITIONAL').conditional_on_question, both.get(is_gate=True))
