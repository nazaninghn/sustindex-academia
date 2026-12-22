#!/usr/bin/env bash
# ============================================================
# Render Build Script — sustindex backend
# ============================================================
# This script runs on every Render deploy. It:
# 1. Installs dependencies
# 2. Collects static files
# 3. Runs migrations
# 4. Creates superuser (if not exists)
# 5. Syncs questionnaire structure from v5 fixture WITHOUT
#    wiping user data (attempts + answers are preserved).
#    Surveys made in the admin (copies too) are left as they are.
# 6. Loads questionnaire fixture (data/fixtures/questionnaire_v5.json)
#    — 420 Q (417 active), 1291 choices, matched to the GRI master
#      question bank (GRI_Master_Soru_Bankasi.docx)
#    — to regenerate from the master document:
#      python scripts/sync_questionnaire_with_master.py <master.docx>
#      (review data/fixtures/questionnaire_v5_sync_report.md)
# 7. Removes choices the fixture no longer defines and moves saved answers
#    to the selection mode (single / multi) each question now uses
# 8. Switches off the project's old surveys (ids 1-17) and gives rows made
#    in the admin ids from 1,000,001, clear of the fixture's ids
#    (7 and 8: manage.py reconcile_questionnaire_fixture)
# 9. Brings the stored scores of completed attempts up to date with the
#    questionnaire; every changed score is listed in the deploy log
# ============================================================

set -o errexit

# Disable auto-translation signals (prevents deep-translator crash on Render)
export SKIP_AUTO_TRANSLATE=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== Python version ==="
python --version

echo ""
echo "=== Installing dependencies ==="
pip install --upgrade pip
pip install -r requirements.txt

echo ""
echo "=== Collecting static files ==="
python manage.py collectstatic --no-input --clear

echo ""
echo "=== Running migrations ==="
python manage.py migrate --noinput

echo ""
echo "=== Creating superuser ==="
python -c "
import os, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'sustindex.settings')
django.setup()
from django.contrib.auth import get_user_model
User = get_user_model()
if not User.objects.filter(username='admin').exists():
    pw = os.environ.get('DJANGO_SUPERUSER_PASSWORD', '')
    if pw:
        User.objects.create_superuser('admin', 'admin@example.com', pw)
        print('Admin user created')
    else:
        print('WARNING: DJANGO_SUPERUSER_PASSWORD not set')
else:
    print('Admin user already exists')
"

echo ""
echo "=== Loading questionnaire fixture (upserts v5 structure) ==="
python manage.py loaddata "$SCRIPT_DIR/data/fixtures/questionnaire_v5.json"

echo ""
echo "=== Reconciling questionnaire with fixture (choices, answers, old surveys, ids) ==="
python manage.py reconcile_questionnaire_fixture "$SCRIPT_DIR/data/fixtures/questionnaire_v5.json"

echo ""
echo "=== Bringing the scores of completed attempts up to date ==="
python manage.py recalculate_scores --apply

echo ""
echo "=== FINAL VALIDATION ==="
python -c "
import os, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'sustindex.settings')
django.setup()
from questionnaire.models import Survey, Question, Choice, QuestionnaireAttempt, Answer
print(f'Active surveys:  {Survey.objects.filter(is_active=True).count()}')
print(f'Questions:       {Question.objects.count()}')
print(f'Choices:         {Choice.objects.count()}')
print(f'Gates:           {Question.objects.filter(is_gate=True).count()}')
print(f'User attempts:   {QuestionnaireAttempt.objects.count()}')
print(f'User answers:    {Answer.objects.count()}')
q1 = Question.objects.filter(criterion_code=\"G1\", layer=\"GATE\").first()
if q1:
    print(f'Q1 text: {q1.text[:80]}...')
"

echo ""
echo "=========================================="
echo "  BUILD COMPLETED SUCCESSFULLY"
echo "=========================================="
