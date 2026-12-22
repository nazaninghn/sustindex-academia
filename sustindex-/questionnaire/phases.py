"""The five assessment phases, and the surveys that are not part of them.

The project ships its own surveys: the five GRI phases.  A phase is recognised
by the survey name, with the same order and keys as PHASES in
frontend/lib/dashboard-data.ts.  Keys are matched against the untranslated
`Survey.name`.

Every other survey was made in the admin ("TISAX", or a copy of a phase).  It
can be answered like any survey, but it is never one of the phases and never
counts in the GRI score, whatever its name: a copy keeps the name of the phase
it was made from ("Bolum 4: Ekonomik Performans (Copy)").  So these surveys are
told apart by id, not by name.
"""

ASSESSMENT_PHASES = (
    # (number, key in Survey.name, label)
    (1, 'Strateji',    'Governance & Strategy'),
    (2, 'Cevre',       'Environmental Performance'),
    (3, 'Sosyal',      'Social Performance'),
    (4, 'Ekonomik',    'Economic Performance'),
    (5, 'GRI Sector:', 'Sector Standard'),
)

# Surveys the project shipped before the v5 questionnaire.  When a survey is
# dropped from the fixture, move its id here to retire it.
LEGACY_SURVEY_PKS = range(1, 18)

# Surveys of data/fixtures/questionnaire_v5.json.
SHIPPED_SURVEY_PKS = range(18, 30)

PROJECT_SURVEY_PKS = frozenset(LEGACY_SURVEY_PKS) | frozenset(SHIPPED_SURVEY_PKS)


def phase_of(survey_name) -> int:
    """Phase number that a survey name stands for, or 0 for none of the five."""
    name = survey_name or ''
    return next((num for num, key, _ in ASSESSMENT_PHASES if key in name), 0)


def is_custom_survey(survey_id) -> bool:
    """True for a survey made in the admin (not shipped with the project)."""
    return survey_id is not None and survey_id not in PROJECT_SURVEY_PKS


def phase_of_survey(survey) -> int:
    """Phase number of a survey, or 0 when it is not one of the five phases."""
    if survey is None or is_custom_survey(survey.pk):
        return 0
    return phase_of(survey.name)
