"""Tests for the questionnaire ↔ GRI master bank sync.

* numerical thresholds given only as labels ("≥90%", "60–89%", "<30%")
* multi-select scoring (layer cap, answers saved before a question became
  multi-select)
* integrity of data/fixtures/questionnaire_v5.json
* the reconcile_questionnaire_fixture deploy command
"""
import io
import json
import os
import re
import tempfile
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from questionnaire.api_views import SurveyViewSet
from questionnaire.management.commands.reconcile_questionnaire_fixture import FIRST_ADMIN_PK, LEGACY_SURVEY_PKS
from questionnaire.models import Answer, Category, Choice, Question, QuestionnaireAttempt, Survey
from questionnaire.thresholds import (
    bands_from_labels, normalise_thresholds, parse_band_label, score_numerical,
)

FIXTURE = os.path.join(settings.BASE_DIR, 'data', 'fixtures', 'questionnaire_v5.json')


class ThresholdLabelTest(SimpleTestCase):
    PERCENT = [('≥90%', 6), ('60–89%', 4), ('30–59%', 2), ('<30%', 0)]

    def test_parse_labels(self):
        self.assertEqual(parse_band_label('≥ 4 toplantı'), ('>=', 4.0, 4.0))
        self.assertEqual(parse_band_label('60–89%'), ('range', 60.0, 89.0))
        self.assertEqual(parse_band_label('3–4.9%'), ('range', 3.0, 4.9))
        self.assertEqual(parse_band_label('<%25 veya değerlendirme yok'), ('<', 25.0, 25.0))
        self.assertEqual(parse_band_label('İzlenmiyor'), (None, None, None))

    def test_more_is_better(self):
        bands = bands_from_labels(self.PERCENT)
        for value, expected in [(100, 6), (90, 6), (89.5, 4), (60, 4), (59, 2), (30, 2), (29.9, 0), (0, 0)]:
            self.assertEqual(score_numerical(bands, value), expected, value)

    def test_less_is_better(self):
        bands = bands_from_labels([('<2%', 6), ('2–4%', 4), ('4–6%', 2), ('>6% veya izlenmiyor', 0)])
        for value, expected in [(0, 6), (1.99, 6), (2, 4), (4, 4), (5, 2), (6, 2), (6.5, 0)]:
            self.assertEqual(score_numerical(bands, value), expected, value)

    def test_counts_starting_at_zero(self):
        bands = bands_from_labels([('0 — ihlal yok', 8), ('1 — giderildi', 4), ('2–3 ihlal', 1), ('≥4', 0)])
        for value, expected in [(0, 8), (1, 4), (2, 1), (3, 1), (4, 0), (10, 0)]:
            self.assertEqual(score_numerical(bands, value), expected, value)

    def test_range_only_rows_no_longer_score_top_band(self):
        """Old rows had only a label; every value used to match the first band."""
        legacy = [{'range': r, 'score': s} for r, s in self.PERCENT]
        self.assertTrue(all(b.get('min') is not None or b.get('max') is not None
                            for b in normalise_thresholds(legacy)[:-1]))
        self.assertEqual(score_numerical(legacy, 10), 0)
        self.assertEqual(score_numerical(legacy, 75), 4)
        self.assertEqual(score_numerical(legacy, 95), 6)

    def test_explicit_bounds_kept(self):
        bands = [{'min': 4, 'max': None, 'score': 6}, {'min': 0, 'max': 3, 'score': 2}]
        self.assertEqual(normalise_thresholds(bands), bands)
        self.assertEqual(score_numerical(bands, 3.5), 0)   # gap stays a gap
        self.assertEqual(score_numerical(None, 3), 0)
        self.assertEqual(score_numerical(bands, None), 0)


class FixtureIntegrityTest(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        with open(FIXTURE, encoding='utf-8') as fh:
            data = json.load(fh)
        cls.questions = {o['pk']: o['fields'] for o in data if o['model'] == 'questionnaire.question'}
        cls.choices = [o for o in data if o['model'] == 'questionnaire.choice']
        cls.categories = [o for o in data if o['model'] == 'questionnaire.category']
        cls.surveys = {o['pk']: o['fields'] for o in data if o['model'] == 'questionnaire.survey'}

    def active(self):
        return {pk: f for pk, f in self.questions.items() if f['is_active']}

    def test_multi_questions_allow_multiple(self):
        for pk, f in self.questions.items():
            self.assertEqual(f['question_type'] == 'multi', f['allow_multiple'], f'question {pk}')

    def test_no_placeholder_options(self):
        for c in self.choices:
            f = c['fields']
            for text in (f['text'], f['text_tr'], f['text_en']):
                self.assertIsNone(re.match(r'^Option \d+$', text or ''), f'choice {c["pk"]}: {text!r}')

    def test_choice_questions_have_options(self):
        with_choices = {c['fields']['question'] for c in self.choices}
        for pk, f in self.active().items():
            if f['question_type'] in ('single', 'multi', 'binary'):
                self.assertIn(pk, with_choices, f'question {pk} ({f["criterion_code"]} {f["layer"]})')

    def test_numerical_thresholds_are_scorable(self):
        for pk, f in self.active().items():
            bands = f['numerical_thresholds']
            if f['question_type'] != 'numerical' or not bands:
                continue
            self.assertTrue(all('range' in b for b in bands), pk)
            self.assertTrue(any(b.get('min') is not None or b.get('max') is not None for b in bands), pk)
            top = max(b['score'] for b in bands)
            self.assertTrue(any(score_numerical(bands, v) == top for v in (0, 100, 1000)),
                            f'question {pk}: top score unreachable')

    def test_questions_scored_by_number_of_selections(self):
        """Source, G2 I: "Toplam max 6 pt. 4+ fonksiyon=6, 2–3=4, 1=2, 0=0".
        Source, follow-up of G4: "3+ paydaş grubu dahil edilmişse +1 puan bonus"."""
        banded = {pk: q for pk, q in self.questions.items() if q.get('selection_bands')}
        self.assertEqual([(q['criterion_code'], q['layer']) for q in banded.values()], [('G2', 'I'), ('G4', 'CONDITIONAL')])
        points = [[score_numerical(q['selection_bands'], n) for n in range(7)] for q in banded.values()]
        self.assertEqual(points, [[0, 2, 4, 4, 6, 6, 6], [0, 0, 0, 1, 1, 1, 1]])

    def test_follow_ups_are_asked_under_the_condition_in_the_source(self):
        """The line above each follow-up: "Koşullu soru — koşul: …"."""
        def code(pk):
            return self.questions[pk]['criterion_code']
        follow_ups = {pk: f for pk, f in self.active().items() if f['layer'] == 'CONDITIONAL'}
        self.assertEqual(len(follow_ups), 45)   # 43 with a condition, 2 after "Evet" (AG-11, RET-09)

        values = {code(pk): float(f['conditional_on_min_value'])
                  for pk, f in follow_ups.items() if 'conditional_on_min_value' in f}
        self.assertEqual(values, {
            'G1': 1, 'G3': 1, 'G8': 30, 'G12': 20,
            'E2': 4, 'E5': 0.01, 'E6': 10, 'E8': 25, 'E11': 20, 'E13': 25,
            'S1': 0.01, 'S2': 60, 'S4': 5, 'S5': 0.01, 'S9': 20, 'S14': 20, 'S19': 10, 'S22': 1, 'S24': 10,
            'EC2': 60, 'EC3': 1, 'EC8': 25, 'FIN-07': 1,
        })
        always = {code(pk) for pk, f in follow_ups.items() if f['conditional_on_min_score'] == 0}
        noted = {code(pk) for pk, f in follow_ups.items() if f.get('condition_note_tr') and f.get('condition_note_en')}
        self.assertEqual(noted, {'E7', 'S8', 'EC7', 'EC9'})
        self.assertEqual(always - noted, {'S3', 'S10', 'S12', 'EC5', 'HC-03', 'RET-02'})

        opening = {}
        for c in self.choices:
            if not c['fields'].get('opens_follow_up', True):
                opening.setdefault(c['fields']['question'], []).append(c['fields']['order'])
        closed = {code(q): sorted(orders) for q, orders in opening.items()}
        self.assertEqual(closed, {c: [2, 3] for c in (
            'G4', 'G10', 'E1', 'E4', 'E9', 'E12', 'EC1', 'AG-02', 'FIN-01', 'FIN-03')})

    def test_no_at_a_gate_counts_as_in_the_source(self):
        """The line beside each gate: "Hayır → G1 tüm layer'lar 0 puan, G2'ye geç"."""
        effects = {}
        for f in self.active().values():
            if f['is_gate']:
                effects.setdefault(f.get('gate_no_effect', 'skip'), set()).add(f['criterion_code'])
            else:
                self.assertNotIn('gate_no_effect', f)
        self.assertEqual(effects, {
            'zero': {'G1', 'G3', 'G10', 'E2', 'E3', 'E5', 'S7', 'S19', 'S21', 'EC6', 'EC7'},
            'skip': {'G7', 'E9', 'E10', 'E12', 'E14', 'S15', 'S17', 'S18', 'S20', 'S22', 'S23', 'S24'},
            'full': {'S8'},
        })

    def test_follow_ups_come_after_their_parent(self):
        for pk, f in self.active().items():
            parent = f['conditional_on_question']
            if f['layer'] == 'CONDITIONAL' and parent in self.questions:
                self.assertGreater(f['order'], self.questions[parent]['order'], f'question {pk}')

    def test_question_texts_are_complete(self):
        for pk, f in self.active().items():
            self.assertGreaterEqual(len(f['text_tr'].split()), 4, f'question {pk}: {f["text_tr"]!r}')

    def test_every_active_row_has_english(self):
        turkish_letters = re.compile('[ğĞşŞıİçÇöÖüÜ]')
        active = self.active()
        rows = [(f'question {pk}', f) for pk, f in active.items()]
        rows += [(f'choice {c["pk"]}', c['fields']) for c in self.choices if c['fields']['question'] in active]
        for label, f in rows:
            self.assertTrue(f['text_en'].strip(), f'{label} has no English: {f["text_tr"]!r}')
            self.assertIsNone(turkish_letters.search(f['text_en']), f'{label} English looks Turkish: {f["text_en"]!r}')

    def test_categories_have_turkish_and_english_names(self):
        for c in self.categories:
            f = c['fields']
            self.assertTrue(f['name_tr'].strip(), f'category {c["pk"]} ({f["name"]}) has no Turkish name')
            self.assertTrue(f['name_en'].strip(), f'category {c["pk"]} ({f["name"]}) has no English name')
            # The questionnaire finds the sector phase by "Sector" in the English name.
            if self.surveys[f['survey']]['name'].startswith('GRI Sector:'):
                self.assertIn('Sector', f['name_en'], f'category {c["pk"]}')

    def test_sector_surveys_have_turkish_names(self):
        """`name` and `name_en` are matching keys and stay English; only `name_tr` is translated."""
        with open(FIXTURE, encoding='utf-8') as fh:
            rows = json.load(fh)
        surveys = {r['pk']: r['fields'] for r in rows if r['model'] == 'questionnaire.survey'}
        sector = {pk: f for pk, f in surveys.items() if f['name'].startswith('GRI Sector:')}
        self.assertEqual(len(sector), 8)
        for pk, f in sector.items():
            self.assertEqual(f['name_en'], f['name'])
            self.assertTrue(f['name_tr'].startswith('GRI Sektörü: '), f"survey {pk}: {f['name_tr']}")
        # A survey and its category carry the same names.
        for r in rows:
            if r['model'] == 'questionnaire.category' and r['fields']['survey'] in sector:
                self.assertEqual(r['fields']['name_tr'], sector[r['fields']['survey']]['name_tr'])

    def test_document_bonuses(self):
        """The 57 "📎 Belge: … (+N pt)" notes of the master bank's sector questions."""
        turkish_letters = re.compile('[ğĞşŞıİçÇöÖüÜ]')
        with_bonus = {pk: f for pk, f in self.questions.items() if f.get('document_bonus_points')}
        self.assertEqual(len(with_bonus), 57)
        for pk, f in with_bonus.items():
            where = f'{f["criterion_code"]} (q{pk})'
            self.assertTrue(f['is_active'], where)
            self.assertEqual(f['layer'], '', f'{where}: a bonus belongs to the main sector question')
            self.assertTrue(self.surveys[f['survey']]['name'].startswith('GRI Sector:'), where)
            self.assertTrue(f['document_bonus_label_tr'].strip(), f'{where} has no Turkish document label')
            self.assertTrue(f['document_bonus_label_en'].strip(), f'{where} has no English document label')
            self.assertIsNone(turkish_letters.search(f['document_bonus_label_en']), where)

    def test_bonus_points_only_on_scored_follow_ups(self):
        # Question.get_max_possible_score uses bonus_points only for a choice-type follow-up.
        for pk, f in self.active().items():
            if f['bonus_points']:
                self.assertEqual(f['layer'], 'CONDITIONAL', f'q{pk}')
                self.assertNotEqual(f['question_type'], 'numerical', f'q{pk}')


def _q(survey, cat, **fields):
    q = Question(survey=survey, category=cat, text=fields.pop('text', 'Q'), **fields)
    q.save(skip_validation=True)
    return q


class MultiSelectScoringTest(TestCase):
    def setUp(self):
        self.survey = Survey.objects.create(name='S')
        self.cat = Category.objects.create(survey=self.survey, name='C', order=0)
        user = get_user_model().objects.create_user(username='u', password='pw')
        self.attempt = QuestionnaireAttempt.objects.create(user=user, survey=self.survey)

    def test_layer_cap(self):
        q = _q(self.survey, self.cat, question_type='multi', allow_multiple=True, layer='P', criterion_code='G11')
        opts = [Choice.objects.create(question=q, text=f'F{i}', score=s, order=i)
                for i, s in enumerate([2, 1, 2, 1, 1, 1])]
        self.assertEqual(q.get_max_possible_score(), 4)
        ans = Answer.objects.create(attempt=self.attempt, question=q)
        ans.choices.set(opts)
        self.assertEqual(ans.get_total_score(), 4)
        ans.choices.set(opts[:2])
        self.assertEqual(ans.get_total_score(), 3)

    def test_sector_question_not_capped(self):
        q = _q(self.survey, self.cat, question_type='multi', allow_multiple=True, layer='', criterion_code='AG-03')
        opts = [Choice.objects.create(question=q, text=f'O{i}', score=s, order=i)
                for i, s in enumerate([4, 3, 3, 0])]
        self.assertEqual(q.get_max_possible_score(), 10)
        ans = Answer.objects.create(attempt=self.attempt, question=q)
        ans.choices.set(opts[:3])
        self.assertEqual(ans.get_total_score(), 10)

    def test_scored_by_number_of_selections(self):
        q = _q(self.survey, self.cat, question_type='multi', allow_multiple=True, layer='I',
               selection_bands=bands_from_labels([('4+ fonksiyon', 6), ('2–3', 4), ('1', 2), ('0', 0)]))
        options = [Choice.objects.create(question=q, text=f'F{i}', score=1, order=i) for i in range(6)]
        none = Choice.objects.create(question=q, text='Hiçbiri', score=0, order=9)
        self.assertEqual(q.get_max_possible_score(), 6)
        ans = Answer.objects.create(attempt=self.attempt, question=q)
        for n, points in enumerate([0, 2, 4, 4, 6, 6, 6]):
            ans.choices.set(options[:n])
            self.assertEqual(Answer.objects.get(pk=ans.pk).get_total_score(), points, f'{n} selected')
        ans.choices.set([none])
        self.assertEqual(Answer.objects.get(pk=ans.pk).get_total_score(), 0)

    def test_answer_saved_as_single_choice_still_scores(self):
        q = _q(self.survey, self.cat, question_type='multi', allow_multiple=True, layer='I')
        a = Choice.objects.create(question=q, text='A', score=2, order=0)
        ans = Answer.objects.create(attempt=self.attempt, question=q, choice=a)
        self.assertEqual(ans.get_total_score(), 2)

    def test_numerical_label_only_thresholds(self):
        q = _q(self.survey, self.cat, question_type='numerical', layer='I',
               numerical_thresholds=[{'range': '≥90%', 'score': 6}, {'range': '60–89%', 'score': 4},
                                     {'range': '30–59%', 'score': 2}, {'range': '<30%', 'score': 0}])
        ans = Answer.objects.create(attempt=self.attempt, question=q, numerical_value=Decimal('45'))
        self.assertEqual(ans.get_total_score(), 2)
        self.assertEqual(q.get_max_possible_score(), 6)


class ReconcileCommandTest(TestCase):
    def setUp(self):
        self.survey = Survey.objects.create(name='S')
        self.cat = Category.objects.create(survey=self.survey, name='C', order=0)
        user = get_user_model().objects.create_user(username='u', password='pw')
        self.attempt = QuestionnaireAttempt.objects.create(user=user, survey=self.survey)

        self.single = _q(self.survey, self.cat, question_type='single', layer='P')
        self.keep = Choice.objects.create(question=self.single, text='Keep', score=4, order=0)
        self.stale = Choice.objects.create(question=self.single, text='Option 4', score=0, order=1)
        self.multi = _q(self.survey, self.cat, question_type='multi', allow_multiple=True, layer='I')
        self.m1 = Choice.objects.create(question=self.multi, text='M1', score=2, order=0)
        self.m2 = Choice.objects.create(question=self.multi, text='M2', score=1, order=1)
        self.unrelated = _q(self.survey, self.cat, question_type='single')
        self.other = Choice.objects.create(question=self.unrelated, text='Admin-made', score=1, order=0)

        self.ans_stale = Answer.objects.create(attempt=self.attempt, question=self.single, choice=self.stale)
        self.ans_multi = Answer.objects.create(attempt=self.attempt, question=self.multi, choice=self.m1)

        fixture = [
            {'model': 'questionnaire.question', 'pk': self.single.pk, 'fields': {}},
            {'model': 'questionnaire.question', 'pk': self.multi.pk, 'fields': {}},
            {'model': 'questionnaire.choice', 'pk': self.keep.pk, 'fields': {}},
            {'model': 'questionnaire.choice', 'pk': self.m1.pk, 'fields': {}},
            {'model': 'questionnaire.choice', 'pk': self.m2.pk, 'fields': {}},
        ]
        fd, self.path = tempfile.mkstemp(suffix='.json')
        with os.fdopen(fd, 'w') as fh:
            json.dump(fixture, fh)
        self.addCleanup(os.remove, self.path)

    def test_dry_run_changes_nothing(self):
        call_command('reconcile_questionnaire_fixture', self.path, '--dry-run', stdout=open(os.devnull, 'w'))
        self.assertTrue(Choice.objects.filter(pk=self.stale.pk).exists())
        self.ans_multi.refresh_from_db()
        self.assertEqual(self.ans_multi.choice_id, self.m1.pk)

    def test_prunes_stale_choices_and_keeps_answers(self):
        call_command('reconcile_questionnaire_fixture', self.path, stdout=open(os.devnull, 'w'))
        self.assertFalse(Choice.objects.filter(pk=self.stale.pk).exists())
        self.assertTrue(Choice.objects.filter(pk=self.other.pk).exists())   # question not in fixture
        self.ans_stale.refresh_from_db()                                     # answer survives
        self.assertIsNone(self.ans_stale.choice_id)

        self.ans_multi.refresh_from_db()
        self.assertIsNone(self.ans_multi.choice_id)
        self.assertEqual(list(self.ans_multi.choices.values_list('pk', flat=True)), [self.m1.pk])
        self.assertEqual(self.ans_multi.get_total_score(), 2)


class DeployKeepsAdminSurveysTest(TestCase):
    """Surveys made in the admin (copies included) survive a deploy as they are."""

    def setUp(self):
        self.legacy = Survey.objects.create(pk=5, name='Old project survey')
        self.shipped = Survey.objects.create(pk=18, name='Shipped')
        self.copy = Survey.objects.create(pk=30, name='Shipped (Copy)')
        self.hidden = Survey.objects.create(pk=31, name='Draft', is_active=False)
        fd, self.path = tempfile.mkstemp(suffix='.json')
        with os.fdopen(fd, 'w') as fh:
            json.dump([{'model': 'questionnaire.survey', 'pk': 18, 'fields': {}}], fh)
        self.addCleanup(os.remove, self.path)

    def deploy(self, *options):
        out = io.StringIO()
        call_command('reconcile_questionnaire_fixture', self.path, *options, stdout=out)
        return out.getvalue()

    def active(self):
        return set(Survey.objects.filter(is_active=True).values_list('pk', flat=True))

    def test_only_the_projects_old_surveys_are_switched_off(self):
        self.deploy()
        self.assertEqual(self.active(), {18, 30})

    def test_dry_run_reports_only(self):
        out = self.deploy('--dry-run')
        self.assertIn('would switch off 1', out)
        self.assertEqual(self.active(), {5, 18, 30})
        self.assertEqual(Survey.objects.create(name='New').pk, 32)

    def test_new_rows_get_ids_clear_of_the_fixture(self):
        cat = Category.objects.create(survey=self.shipped, name='C')
        question = _q(self.shipped, cat, question_type='single')
        Choice.objects.create(question=question, text='A')
        self.deploy()
        survey = Survey.objects.create(name='Mine')
        cat = Category.objects.create(survey=survey, name='C')
        question = _q(survey, cat, question_type='single')
        choice = Choice.objects.create(question=question, text='A')
        self.assertEqual([o.pk for o in (survey, cat, question, choice)], [FIRST_ADMIN_PK] * 4)
        self.deploy()   # the next deploy continues after the rows that exist
        self.assertEqual(Survey.objects.create(name='Mine too').pk, FIRST_ADMIN_PK + 1)

    def test_shipped_survey_is_listed_before_its_copy(self):
        """The site opens the first survey that matches a phase name."""
        Survey.objects.filter(pk=18).update(created_at=timezone.now())   # newer than the copy
        self.client.force_login(get_user_model().objects.create_user(username='u', password='pw'))
        rows = self.client.get('/api/v1/surveys/', secure=True).json()
        self.assertEqual([r['id'] for r in (rows if isinstance(rows, list) else rows['results']) if 'Shipped' in r['name']], [18, 30])
        view = SurveyViewSet()
        view.action = 'list'
        self.assertTrue(view.get_queryset().ordered)

    def test_fixture_ids_stay_below_the_admin_range(self):
        with open(FIXTURE, encoding='utf-8') as fh:
            data = json.load(fh)
        self.assertLess(max(o['pk'] for o in data), FIRST_ADMIN_PK)
        surveys = {o['pk'] for o in data if o['model'] == 'questionnaire.survey'}
        self.assertFalse(surveys & set(LEGACY_SURVEY_PKS))


class TypedNumberTest(SimpleTestCase):
    def test_normalise_number_input(self):
        from questionnaire.thresholds import normalise_number_input
        cases = {'45': '45', '12,5': '12.5', ' 30 % ': '30', '1.234,5': '1234.5', '1,234.5': '1234.5',
                 '-3,25': '-3.25', '': None, '   ': None, None: None, 'abc': 'abc'}
        for raw, expected in cases.items():
            self.assertEqual(normalise_number_input(raw), expected, raw)


class BilingualSplitTest(SimpleTestCase):
    def test_only_legacy_pairs_are_split(self):
        from questionnaire.serializers import LocalisedRepresentationMixin as M
        self.assertEqual(M._split_bilingual('Evet / Yes', 'tr'), 'Evet')
        self.assertEqual(M._split_bilingual('Evet / Yes', 'en'), 'Yes')
        for text in ('Hayır / Uygulanamaz', 'Evet / belirsiz', 'Müşteriler / son kullanıcılar',
                     'CSRD / ESRS', 'Yes / We have a policy'):
            self.assertEqual(M._split_bilingual(text, 'tr'), text)
            self.assertEqual(M._split_bilingual(text, 'en'), text)


class NumericalAnswerApiTest(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        self.survey = Survey.objects.create(name='S')
        cat = Category.objects.create(survey=self.survey, name='C', order=0)
        self.user = get_user_model().objects.create_user(username='num', password='pw')
        self.attempt = QuestionnaireAttempt.objects.create(user=self.user, survey=self.survey)
        self.q = _q(self.survey, cat, question_type='numerical', layer='I',
                    numerical_thresholds=bands_from_labels([('≥10%', 6), ('5–9%', 4), ('1–4%', 2), ('<1%', 0)]))
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _post(self, value):
        return self.client.post('/api/v1/answers/', {
            'attempt': self.attempt.pk, 'question': self.q.pk, 'numerical_value': value,
        }, format='json', secure=True)   # settings redirect plain HTTP

    def test_decimal_comma_is_saved_and_scored(self):
        res = self._post('7,5')
        self.assertIn(res.status_code, (200, 201), res.content)
        ans = Answer.objects.get(attempt=self.attempt, question=self.q)
        self.assertEqual(ans.numerical_value, Decimal('7.50'))
        self.assertEqual(ans.get_total_score(), 4)

    def test_extra_decimals_are_rounded(self):
        res = self._post('12,345')
        self.assertIn(res.status_code, (200, 201), res.content)
        self.assertEqual(Answer.objects.get(attempt=self.attempt, question=self.q).numerical_value,
                         Decimal('12.35'))

    def test_text_is_rejected_with_a_field_error(self):
        res = self._post('yok')
        self.assertEqual(res.status_code, 400)
        self.assertIn('numerical_value', res.json())
