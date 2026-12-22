"""
recalculate_scores.py
─────────────────────
Recalculates and saves total_score / environmental_score / social_score /
governance_score / overall_grade for every completed QuestionnaireAttempt.

Scores are stored when an attempt is completed, so they go stale when the
questionnaire's points or rules change later.  build.sh runs this on every deploy,
after loading the questionnaire; attempts that are up to date are not written.

Usage:
    python manage.py recalculate_scores           # dry-run (shows changes, saves nothing)
    python manage.py recalculate_scores --apply   # persist updated scores to database
"""

from django.core.management.base import BaseCommand
from questionnaire.models import Answer, QuestionnaireAttempt
from questionnaire.visibility import GATE_NO_ZERO

SCORE_FIELDS = ('total_score', 'environmental_score', 'social_score', 'governance_score', 'overall_grade')


class Command(BaseCommand):
    help = 'Bring the stored scores of all completed attempts up to date with the questionnaire'

    def add_arguments(self, parser):
        parser.add_argument(
            '--apply',
            action='store_true',
            default=False,
            help='Actually save recalculated scores to the database (default: dry-run)',
        )

    def handle(self, *args, **options):
        apply = options['apply']
        mode = 'APPLY' if apply else 'DRY-RUN'
        self.stdout.write(f'\n=== recalculate_scores [{mode}] ===\n')

        attempts = (
            QuestionnaireAttempt.objects
            .filter(is_completed=True)
            .select_related('survey')
            .prefetch_related(
                'answers',
                'answers__choice',
                'answers__choices',
                'answers__question__choices',
                'survey__categories',
            )
        )

        total        = attempts.count()
        changed      = 0
        unchanged    = 0
        errors       = 0

        self.stdout.write(f'Processing {total} completed attempts...\n')

        for attempt in attempts.iterator(chunk_size=100):
            try:
                old = {field: getattr(attempt, field) for field in SCORE_FIELDS}
                attempt.calculate_scores(save=False)   # sets the new values on `attempt`
                changes = [
                    f'{field} {old[field]} -> {getattr(attempt, field)}'
                    for field in SCORE_FIELDS if getattr(attempt, field) != old[field]
                ]
                if not changes:
                    unchanged += 1
                    continue
                if apply:
                    # Not calculate_scores(save=True): it compares with the values set
                    # above, finds no difference and writes nothing.
                    attempt.save(update_fields=SCORE_FIELDS)
                changed += 1
                survey_label = attempt.survey.name if attempt.survey else '?'
                self.stdout.write(f'  Attempt #{attempt.id}  {survey_label}: {", ".join(changes)}')

            except Exception as exc:
                errors += 1
                self.stderr.write(
                    self.style.ERROR(f'  ERROR on attempt #{attempt.id}: {exc}')
                )

        # Marked before these gates stopped offering N/A. Their criterion stays out of
        # the score; listed here so that someone can decide about them.
        old_na = sorted(set(
            Answer.objects
            .filter(attempt__is_completed=True, not_applicable=True,
                    question__is_gate=True, question__gate_no_effect=GATE_NO_ZERO)
            .values_list('attempt_id', flat=True)
        ))
        if old_na:
            self.stdout.write(
                f'\n  N/A at a gate that needs Yes or No, score not changed for it: {len(old_na)} attempt(s): '
                + ', '.join(f'#{pk}' for pk in old_na)
            )

        self.stdout.write('\n' + '-' * 60)
        self.stdout.write(f'  Total attempts:    {total}')
        self.stdout.write(self.style.SUCCESS(f'  Unchanged:         {unchanged}'))

        if apply:
            self.stdout.write(self.style.SUCCESS(f'  Updated and saved: {changed}'))
            if errors:
                self.stdout.write(self.style.ERROR(f'  Errors:            {errors}'))
            self.stdout.write(
                self.style.SUCCESS(f'\nDone. {changed} attempt scores recalculated and saved.\n')
            )
        else:
            self.stdout.write(self.style.WARNING(f'  Would update:      {changed}'))
            if errors:
                self.stdout.write(self.style.ERROR(f'  Errors:            {errors}'))
            self.stdout.write(
                self.style.WARNING(
                    '\nDry-run complete - no changes saved.\n'
                    'Run with --apply to save recalculated scores:\n'
                    '    python manage.py recalculate_scores --apply\n'
                )
            )
