"""Finish a questionnaire fixture deploy: what ``loaddata`` cannot do.

``loaddata`` only inserts and updates rows.  Four things are left to do:

1. **Stale choices.**  When the fixture drops a choice (for example a
   placeholder such as "Option 4"), the old row stays and is still shown.
   For every question the fixture defines, choices the fixture does not
   define are deleted.  Answers that pointed at them are kept: the
   reference is cleared first (``Answer.choice`` would otherwise
   cascade-delete the whole answer) and the choice is dropped from
   multi-select answers.

2. **Answers saved under the other selection mode.**  A question that
   becomes multi-select may have answers stored in ``Answer.choice``; a
   question that becomes single-choice may have answers stored only in
   ``Answer.choices``.  They are moved to the field the question now uses,
   so the saved selection is still shown and scored.

3. **The project's old surveys** (``LEGACY_SURVEY_PKS``) are switched off;
   their attempts are kept.  Any other survey the fixture does not define was
   made in the admin and is left exactly as it is.

4. **Ids for rows made in the admin.**  They start at ``FIRST_ADMIN_PK``, far
   above every id the fixture uses, so a row added to the fixture later can
   never overwrite one of them.

Run after ``loaddata``::

    python manage.py reconcile_questionnaire_fixture data/fixtures/questionnaire_v5.json
    python manage.py reconcile_questionnaire_fixture data/fixtures/questionnaire_v5.json --dry-run
"""
import json

from django.core.management.base import BaseCommand
from django.db import connection, transaction
from django.db.models import Q

from questionnaire.models import Answer, Category, Choice, Question, Survey

# Surveys the project shipped before the v5 questionnaire (18-29).  When a
# survey is dropped from the fixture, add its id here to retire it.
LEGACY_SURVEY_PKS = range(1, 18)

FIRST_ADMIN_PK = 1_000_001


class Command(BaseCommand):
    help = ('Remove choices the fixture no longer defines, move answers to the selection mode each question '
            'now uses, retire old surveys and keep admin-made rows out of the fixture\'s id range.')

    def add_arguments(self, parser):
        parser.add_argument('fixture', help='Path to the questionnaire fixture JSON')
        parser.add_argument('--dry-run', action='store_true', help='Report only; change nothing')

    def handle(self, *args, fixture, dry_run=False, **options):
        with open(fixture, encoding='utf-8') as fh:
            data = json.load(fh)
        survey_pks = {o['pk'] for o in data if o['model'] == 'questionnaire.survey'}
        question_pks = {o['pk'] for o in data if o['model'] == 'questionnaire.question'}
        keep_choice_pks = {o['pk'] for o in data if o['model'] == 'questionnaire.choice'}

        with transaction.atomic():
            self._prune_choices(question_pks, keep_choice_pks, dry_run)
            self._move_selections(question_pks, dry_run)
            self._retire_legacy_surveys(survey_pks, dry_run)
            self._separate_admin_ids(dry_run)
            if dry_run:
                transaction.set_rollback(True)

    def _prune_choices(self, question_pks, keep_choice_pks, dry_run):
        stale = Choice.objects.filter(question_id__in=question_pks).exclude(pk__in=keep_choice_pks)
        stale_pks = list(stale.values_list('pk', flat=True))
        if not stale_pks:
            self.stdout.write('Stale choices: none.')
            return
        single_refs = Answer.objects.filter(choice_id__in=stale_pks)
        multi_refs = Answer.choices.through.objects.filter(choice_id__in=stale_pks)
        self.stdout.write(
            f'Stale choices: {len(stale_pks)}; {single_refs.count()} single-choice answer(s) and '
            f'{multi_refs.count()} multi-select selection(s) refer to them.'
        )
        if dry_run:
            for c in stale.order_by('question_id', 'order'):
                self.stdout.write(f'  would delete choice {c.pk} (question {c.question_id}): {c.text}')
            return
        cleared = single_refs.update(choice=None)
        unlinked, _ = multi_refs.delete()
        Choice.objects.filter(pk__in=stale_pks).delete()
        self.stdout.write(self.style.SUCCESS(
            f'  deleted {len(stale_pks)} choice(s); cleared {cleared} answer reference(s); '
            f'removed {unlinked} multi-select link(s). Answers are kept.'
        ))

    def _move_selections(self, question_pks, dry_run):
        multi_q = Question.objects.filter(pk__in=question_pks).filter(
            Q(allow_multiple=True) | Q(question_type='multi'))
        single_q = Question.objects.filter(pk__in=question_pks, question_type__in=('single', 'binary'),
                                           allow_multiple=False)

        # multi-select questions: Answer.choice → Answer.choices
        to_multi = Answer.objects.filter(question__in=multi_q, choice__isnull=False)
        moved_multi = 0
        for ans in to_multi:
            if not dry_run:
                ans.choices.add(ans.choice_id)
                ans.choice = None
                ans.save(update_fields=['choice'])
            moved_multi += 1

        # single-choice questions: Answer.choices → Answer.choice (highest score wins)
        to_single = (Answer.objects.filter(question__in=single_q, choice__isnull=True, choices__isnull=False)
                     .distinct().prefetch_related('choices'))
        moved_single = 0
        for ans in to_single:
            best = max(ans.choices.all(), key=lambda c: (c.score, -c.order))
            if not dry_run:
                ans.choice = best
                ans.save(update_fields=['choice'])
                ans.choices.clear()
            moved_single += 1

        verb = 'would move' if dry_run else 'moved'
        self.stdout.write(
            f'Selection mode: {verb} {moved_multi} answer(s) to multi-select and '
            f'{moved_single} answer(s) to single-choice.'
        )

    def _retire_legacy_surveys(self, survey_pks, dry_run):
        legacy = Survey.objects.filter(pk__in=set(LEGACY_SURVEY_PKS) - survey_pks, is_active=True)
        count = legacy.count() if dry_run else legacy.update(is_active=False)
        own = Survey.objects.exclude(pk__in=survey_pks | set(LEGACY_SURVEY_PKS))
        self.stdout.write(
            f'Old surveys: {"would switch" if dry_run else "switched"} off {count}. '
            f'Admin-made surveys left as they are: {own.count()} ({own.filter(is_active=True).count()} active).'
        )

    def _separate_admin_ids(self, dry_run):
        if dry_run:  # a PostgreSQL sequence does not roll back
            self.stdout.write(f'Ids: rows made in the admin would start at {FIRST_ADMIN_PK}.')
            return
        with connection.cursor() as cursor:
            for model in (Survey, Category, Question, Choice):
                table = model._meta.db_table
                if connection.vendor == 'postgresql':
                    cursor.execute(
                        f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                        f'GREATEST((SELECT MAX(id) FROM {table}), %s))', [FIRST_ADMIN_PK - 1])
                elif connection.vendor == 'sqlite':
                    cursor.execute('UPDATE sqlite_sequence SET seq = MAX(seq, %s) WHERE name = %s',
                                   [FIRST_ADMIN_PK - 1, table])
        self.stdout.write(f'Ids: rows made in the admin start at {FIRST_ADMIN_PK}.')
