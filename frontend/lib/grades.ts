/** Letter grade of a score (0-100). Mirrors QuestionnaireAttempt._grade_for_score in sustindex-/questionnaire/models.py. */
export function gradeOf(score: number): string {
  if (score >= 80) return 'A+';
  if (score >= 70) return 'A';
  if (score >= 60) return 'B+';
  if (score >= 50) return 'B';
  if (score >= 40) return 'C+';
  if (score >= 30) return 'C';
  return 'D';
}
