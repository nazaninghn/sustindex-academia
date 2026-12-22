"""Give back results that a later cycle had replaced.

Completing a questionnaire used to un-complete the user's earlier result of the same
questionnaire in every cycle, so finishing 2026 took 2025 out of the history. The
answers were kept. Only the last result of a cycle comes back; one that was replaced
within its own cycle stays replaced. build.sh recalculates the scores afterwards.
"""
from django.db import migrations


def restore(apps, schema_editor):
    Attempt = apps.get_model('questionnaire', 'QuestionnaireAttempt')
    finished = Attempt.objects.filter(completed_at__isnull=False, survey__isnull=False)
    has_result = set(finished.filter(is_completed=True).values_list('user_id', 'survey_id', 'cycle_name'))

    restored, being_edited = [], []
    for attempt in finished.filter(is_completed=False).order_by('-completed_at', '-pk'):
        cycle = (attempt.user_id, attempt.survey_id, attempt.cycle_name)
        if cycle in has_result:
            continue
        has_result.add(cycle)
        replaced_by_other_cycle = finished.filter(
            user_id=attempt.user_id, survey_id=attempt.survey_id, completed_at__gt=attempt.completed_at,
        ).exclude(cycle_name=attempt.cycle_name).exists()
        if not replaced_by_other_cycle:
            continue
        if attempt.answers.filter(answered_at__gt=attempt.completed_at).exists():
            being_edited.append(attempt.pk)   # the user is answering it again: do not close it
            continue
        Attempt.objects.filter(pk=attempt.pk).update(is_completed=True)
        restored.append(attempt.pk)

    if restored:
        print(f'\n  Results of earlier cycles restored: {len(restored)} attempt(s): '
              + ', '.join(f'#{pk}' for pk in sorted(restored)))
    if being_edited:
        print(f'\n  Not restored, answered again since: {len(being_edited)} attempt(s): '
              + ', '.join(f'#{pk}' for pk in sorted(being_edited)))


class Migration(migrations.Migration):

    dependencies = [
        ('questionnaire', '0030_gate_no_effect'),
    ]

    operations = [
        migrations.RunPython(restore, migrations.RunPython.noop),
    ]
