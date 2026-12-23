"""
Search in texts the way people type: without caring about case, accents or the Turkish "ı" and "İ".

``icontains`` does not know that "İ" and "i" are the same letter, so "iklim" did not find the company "İklim A.Ş.",
and "cevre" did not find "Çevre". The ``has_text`` lookup compares simplified texts instead. It is the counterpart of
frontend/lib/text-search.ts:

    User.objects.filter(company_name__has_text='iklim')
    User.objects.filter(match_text('iklim', 'username', 'company_name'))   # in any of the fields
    search_fields = text_fields('username', 'company_name')                # in a ModelAdmin
"""
import unicodedata

from django.db.backends.signals import connection_created
from django.db.models import CharField, Func, Lookup, Q, TextField, Value
from django.db.models.functions import Lower
from django.db.models.lookups import Contains
from django.dispatch import receiver

# After NORMALIZE(…, NFD) an accent is a character of its own; these are the ones of the Latin letters. "I" is in the
# list because some databases lower it to "ı"; "İ" is an "I" with a dot.
_MARKS = '\u0300\u0301\u0302\u0303\u0304\u0306\u0307\u0308\u030a\u030b\u030c\u0327\u0328'
_FROM, _TO = 'Iı' + _MARKS, 'ii'        # like TRANSLATE() in PostgreSQL: what has no counterpart is removed
_TABLE = str.maketrans('Iı', 'ii', _MARKS)


def search_key(text):
    """The simplified form of a text. SearchKey does the same inside the database."""
    return None if text is None else unicodedata.normalize('NFD', str(text)).translate(_TABLE).lower()


class SearchKey(Func):
    function = 'SUSTINDEX_SEARCH_KEY'       # only exists in SQLite, see below
    arity = 1
    output_field = TextField()

    def as_postgresql(self, compiler, connection):
        plain = Func(*self.get_source_expressions(), template='NORMALIZE(%(expressions)s, NFD)', output_field=TextField())
        return compiler.compile(Lower(
            Func(plain, Value(_FROM), Value(_TO), function='TRANSLATE', output_field=TextField())))


@receiver(connection_created)
def _add_search_key_to_sqlite(connection, **kwargs):
    if connection.vendor == 'sqlite':
        connection.connection.create_function(SearchKey.function, 1, search_key, deterministic=True)


@CharField.register_lookup
@TextField.register_lookup
class HasText(Lookup):
    lookup_name = 'has_text'

    def as_sql(self, compiler, connection):
        return compiler.compile(Contains(SearchKey(self.lhs), search_key(self.rhs)))


def text_fields(*names):
    """``search_fields`` of a ModelAdmin."""
    return [f'{name}__has_text' for name in names]


def match_text(query, *names):
    """Condition: the text is in at least one of the fields."""
    condition = Q()
    for name in text_fields(*names):
        condition |= Q((name, query))
    return condition
