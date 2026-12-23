# -*- coding: utf-8 -*-
"""Numerical-threshold helpers for ``question_type='numerical'`` questions.

A threshold table is a list of bands evaluated top-to-bottom; the first band
that matches the entered value wins::

    [{"range": "≥90%",   "min": 90,   "max": None, "score": 6},
     {"range": "60–89%", "min": 60,   "max": None, "score": 4},
     {"range": "<30%",   "min": None, "max": None, "score": 0}]

``min`` / ``max`` are inclusive unless ``min_inclusive`` / ``max_inclusive``
is ``False``.  ``range`` is the human-readable label from the GRI master
question bank and is what the questionnaire shows next to the input.

Older rows only carry the ``range`` label (no ``min`` / ``max``).  Treating a
band without bounds as "matches everything" made every answer score the top
band, so :func:`normalise_thresholds` derives the bounds from the labels.

This module has no Django imports so build scripts can use it directly.
"""

import re

_NUM = r'(\d+(?:[.,]\d+)?)'
_RANGE_RE = re.compile(_NUM + r'\s*[–—-]\s*' + _NUM)
_FIRST_NUM_RE = re.compile(_NUM)


def _to_float(text):
    return float(text.replace(',', '.'))


def parse_band_label(label):
    """Return ``(op, lo, hi)`` for a band label such as ``'≥ 4 toplantı'``.

    ``op`` is one of ``'>='``, ``'>'``, ``'<='``, ``'<'``, ``'range'``,
    ``'eq'`` or ``None`` (no number in the label, e.g. ``'İzlenmiyor'``).
    """
    s = (label or '').strip()
    rng = _RANGE_RE.search(s)
    head = s[:1]
    num = _FIRST_NUM_RE.search(s)
    if head in ('≥', '>', '≤', '<') and num:
        value = _to_float(num.group(1))
        op = {'≥': '>=', '>': '>', '≤': '<=', '<': '<'}[head]
        return op, value, value
    if rng:
        return 'range', _to_float(rng.group(1)), _to_float(rng.group(2))
    if num:
        value = _to_float(num.group(1))
        return 'eq', value, value
    return None, None, None


def _direction(parsed):
    """``'desc'`` when the first band is the highest value (more is better)."""
    first = parsed[0]
    if first[0] in ('>=', '>'):
        return 'desc'
    if first[0] in ('<=', '<'):
        return 'asc'
    values = [p[1] for p in parsed if p[1] is not None]
    if len(values) >= 2 and values[0] > values[1]:
        return 'desc'
    return 'asc'


def bands_from_labels(labels_and_scores):
    """Build contiguous bands from ``[(label, score), ...]``.

    Bands are made contiguous so values between two printed ranges (e.g.
    9.5 between "10–19%" and "1–9%") still land in the lower band instead of
    falling through to 0.  The last band is a catch-all ("<30% veya
    izlenmiyor", "Azalma yok veya artış", ...).
    """
    parsed = [parse_band_label(label) for label, _ in labels_and_scores]
    direction = _direction(parsed) if parsed else 'desc'
    out = []
    last = len(labels_and_scores) - 1
    for i, ((label, score), (op, lo, hi)) in enumerate(zip(labels_and_scores, parsed)):
        band = {'range': label, 'min': None, 'max': None, 'score': int(score)}
        if i != last and op is not None:
            if direction == 'desc':
                band['min'] = lo
                if op == '>':
                    band['min_inclusive'] = False
            else:
                band['max'] = hi
                if op == '<':
                    band['max_inclusive'] = False
        out.append(band)
    return out


def normalise_thresholds(thresholds):
    """Return thresholds where every band has usable ``min``/``max`` bounds.

    Bands that already carry ``min`` or ``max`` are kept as they are.  If no
    band has bounds but they have ``range`` labels, the bounds are derived
    from the labels with :func:`bands_from_labels`.
    """
    thresholds = list(thresholds or [])
    if not thresholds:
        return []
    has_bounds = any(
        t.get('min') is not None or t.get('max') is not None for t in thresholds
    )
    if has_bounds or not any(t.get('range') for t in thresholds):
        return thresholds
    return bands_from_labels([(t.get('range', ''), t.get('score', 0)) for t in thresholds])


def band_matches(band, value):
    mn, mx = band.get('min'), band.get('max')
    if mn is not None:
        mn = float(mn)
        if value < mn or (value == mn and band.get('min_inclusive') is False):
            return False
    if mx is not None:
        mx = float(mx)
        if value > mx or (value == mx and band.get('max_inclusive') is False):
            return False
    return True


def score_numerical(thresholds, value):
    """Score ``value`` against a threshold table (first match wins, else 0)."""
    if value is None:
        return 0
    value = float(value)
    for band in normalise_thresholds(thresholds):
        if band_matches(band, value):
            return int(band.get('score', 0) or 0)
    return 0


def within_limits(value, minimum, maximum):
    """Whether ``value`` is possible for a question that takes ``minimum`` … ``maximum`` (None = no limit).

    Mirrors ``withinLimits`` in frontend/lib/questionnaire-answers.ts.
    """
    return (minimum is None or value >= minimum) and (maximum is None or value <= maximum)


def max_numerical_score(thresholds):
    return max((int(t.get('score', 0) or 0) for t in thresholds or []), default=0)


_TYPED_NUMBER_RE = re.compile(r'^[-+]?(\d+(\.\d*)?|\.\d+)$')


def normalise_number_input(raw):
    """Read a number typed by a user and return it as a dot-decimal string.

    Accepts a decimal comma ("12,5"), Turkish / English thousands separators
    ("1.234,5", "1,234.5"), spaces and a leading or trailing "%".  Returns
    ``None`` for an empty value and the input unchanged when it is not a
    number, so the caller's own validation reports it.  Mirrors
    ``parseNumberInput`` in frontend/lib/questionnaire-answers.ts.
    """
    if raw is None:
        return None
    s = re.sub(r'[\s\u00a0\u202f]', '', str(raw))
    s = re.sub(r'^%|%$', '', s)
    if not s:
        return None
    last_comma, last_dot = s.rfind(','), s.rfind('.')
    if last_comma != -1 and last_dot != -1:
        decimal = ',' if last_comma > last_dot else '.'
        thousands = '.' if decimal == ',' else ','
        s = s.replace(thousands, '').replace(decimal, '.')
    elif last_comma != -1:
        s = s.replace(',', '') if s.count(',') > 1 else s.replace(',', '.')
    elif s.count('.') > 1:
        s = s.replace('.', '')
    return s if _TYPED_NUMBER_RE.match(s) else str(raw)
