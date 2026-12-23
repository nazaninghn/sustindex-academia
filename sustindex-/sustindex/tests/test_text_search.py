"""has_text: search that does not stumble over accents, "ı" and "İ". Run on PostgreSQL too when it is changed."""
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db.models import Value
from django.test import TestCase, override_settings

from elearning.models import Course
from sustindex.text_search import HasText, SearchKey, match_text, search_key

User = get_user_model()


class SearchKeyTests(TestCase):
    def test_turkish_letters_case_and_accents(self):
        for text in ('İKLİM', 'iklim', 'ıklım', 'IKLIM', 'I\u0307KLI\u0307M'):
            self.assertEqual(search_key(text), 'iklim', text)
        self.assertEqual(search_key('ÇĞÖŞÜ çğöşü âîû É'), 'cgosu cgosu aiu e')
        self.assertEqual(search_key('C\u0327evre s\u0327irket'), 'cevre sirket')     # typed on a Mac
        self.assertIsNone(search_key(None))

    def test_the_database_agrees_with_python(self):
        user = User.objects.create_user('x', 'x@example.com', 'x')
        letters = ''.join(map(chr, range(0x21, 0x180)))
        for text in (letters, 'I\u0307s\u0327 A\u0302', '100%_\\ \'"', ''):
            stored = User.objects.annotate(key=SearchKey(Value(text))).get(pk=user.pk).key
            # only the letters both sides promise to change: databases differ in lowering the others
            self.assertEqual(stored.lower(), search_key(text))


class HasTextTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.climate = User.objects.create_user('a', 'a@example.com', 'x', company_name='İklim ve IŞIK A.Ş.')
        cls.percent = User.objects.create_user('b', 'b@example.com', 'x', company_name='50% Çevre_Ltd')

    def found(self, query):
        return set(User.objects.filter(company_name__has_text=query))

    def test_finds_what_people_type(self):
        for query in ('iklim', 'İKLİM', 'IKLIM', 'ışık', 'isik', 'IŞIK', 'a.ş', 'I\u0307klim'):
            self.assertEqual(self.found(query), {self.climate}, query)
        for query in ('çevre', 'CEVRE', 'Çevre'):
            self.assertEqual(self.found(query), {self.percent}, query)
        self.assertEqual(self.found('yok'), set())

    def test_wildcards_are_ordinary_characters(self):
        self.assertEqual(self.found('0%'), {self.percent})
        self.assertEqual(self.found('e_l'), {self.percent})
        self.assertEqual(self.found('%'), {self.percent})
        self.assertEqual(self.found('\\'), set())

    def test_match_text_looks_in_every_field(self):
        self.assertEqual(set(User.objects.filter(match_text('B@EX', 'email', 'company_name'))), {self.percent})


@override_settings(STORAGES={
    'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
})
class DjangoAdminSearchTests(TestCase):
    def test_every_list_can_be_searched(self):
        self.client.force_login(User.objects.create_superuser('root', 'root@example.com', 'x', company_name='Işık'))
        Course.objects.create(title='İklim Değişikliği')
        searchable = [model for model, a in admin.site._registry.items() if a.search_fields]
        self.assertGreater(len(searchable), 14)
        for model in searchable:
            opts = model._meta
            for query, model_found in (('ısik', User), ('iklim degis', Course)):
                response = self.client.get(f'/en/admin/{opts.app_label}/{opts.model_name}/', {'q': query})
                self.assertEqual(response.status_code, 200, model)
                if model is model_found:
                    self.assertEqual(response.context['cl'].result_count, 1, model)

    def test_our_lists_use_has_text(self):
        for model, model_admin in admin.site._registry.items():
            if model._meta.app_label in ('accounts', 'questionnaire', 'elearning', 'reports'):
                for name in model_admin.search_fields:
                    self.assertTrue(name.endswith(f'__{HasText.lookup_name}'), (model, name))
