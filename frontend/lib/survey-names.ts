/* Survey names on attempts and documents.
 *
 * `survey_name` is the same in every language: phases are matched against it
 * ("GRI Sector:", "Ekonomik", …), so never translate or show it directly.
 * Show surveyLabel() instead. Covered by tests/survey-names.test.mjs.
 */

export interface SurveyNamed {
  survey_name?: string | null;
  survey_name_tr?: string | null;
  survey_name_en?: string | null;
}

/** Survey name to show in the UI language, or '' when the row has no survey. */
export function surveyLabel(row: SurveyNamed | null | undefined, lang: string): string {
  if (!row) return '';
  return (lang === 'tr' ? row.survey_name_tr : row.survey_name_en) || row.survey_name || '';
}
