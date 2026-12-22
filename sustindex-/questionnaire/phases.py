"""The five assessment phases, recognised by the survey name.

Same order and keys as PHASES in frontend/lib/dashboard-data.ts.  Keys are
matched against the untranslated `Survey.name`.
"""

ASSESSMENT_PHASES = (
    # (number, key in Survey.name, label)
    (1, 'Strateji',    'Governance & Strategy'),
    (2, 'Cevre',       'Environmental Performance'),
    (3, 'Sosyal',      'Social Performance'),
    (4, 'Ekonomik',    'Economic Performance'),
    (5, 'GRI Sector:', 'Sector Standard'),
)


def phase_of(survey_name) -> int:
    """Phase number of a survey, or 0 when it is not one of the five phases."""
    name = survey_name or ''
    return next((num for num, key, _ in ASSESSMENT_PHASES if key in name), 0)
