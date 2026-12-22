"""Recommendation texts: complete in Turkish and English."""
import re

from django.test import SimpleTestCase

from questionnaire.gri_recommendations import _RECS, get_recommendations_for_category

ENTRIES = [r for bands in _RECS.values() for recs in bands.values() for r in recs]


class RecommendationTextTest(SimpleTestCase):
    def test_every_text_has_a_turkish_version(self):
        for rec in ENTRIES:
            for field in ('title', 'description', 'quick_win'):
                with self.subTest(title=rec['title'], field=field):
                    self.assertTrue(rec[field].strip())
                    self.assertTrue(rec[field + '_tr'].strip())
                    self.assertNotEqual(rec[field], rec[field + '_tr'])

    def test_numbers_are_the_same_in_both_languages(self):
        # deadlines, counts, scopes and standards (ISO 45001, SA8000, 1.5°C) must survive the translation
        def numbers(text):
            text = text.replace('first-tier', 'tier-1')     # "Tier 1" in Turkish, as in the question bank
            return sorted(re.findall(r'\d+(?:\.\d+)?', re.sub(r'(\d),(\d)', r'\1.\2', text)))
        for rec in ENTRIES:
            for field in ('title', 'description', 'quick_win'):
                with self.subTest(title=rec['title'], field=field):
                    self.assertEqual(numbers(rec[field]), numbers(rec[field + '_tr']))

    def test_titles_stay_distinct(self):
        # clients group and recognise actions by title
        pairs = {(r['title'], r['title_tr']) for r in ENTRIES}
        self.assertEqual(len({en for en, _ in pairs}), len(pairs))
        self.assertEqual(len({tr for _, tr in pairs}), len(pairs))

    def test_language_only_changes_the_texts(self):
        for code, pct in (('G1', 10), ('E6', 30), ('S1', 50), ('EC1', 70), ('GRI Sector: Retail & Trade', 30)):
            tr = get_recommendations_for_category(code, pct, 'tr')
            en = get_recommendations_for_category(code, pct)
            self.assertTrue(en)
            texts = ('title', 'description', 'quick_win')
            self.assertEqual([{k: v for k, v in r.items() if k not in texts} for r in tr],
                             [{k: v for k, v in r.items() if k not in texts} for r in en])
            self.assertEqual([r['title'] for r in tr], [r['title_tr'] for r in en])
