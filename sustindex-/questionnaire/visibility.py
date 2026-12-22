"""Which questions of a survey a respondent is shown.

The questionnaire page hides questions while it is being filled in; this is the
same rule for finished and saved attempts, so "70 of 70 answered" counts what
the respondent really saw.  Keep it in step with
frontend/lib/questionnaire-visibility.ts.
"""


def shown_question_ids(questions, answers):
    """Ids of the ``questions`` shown to someone who gave ``answers``.

    A question is hidden when

    * it depends on another question (a follow-up, or G11 on the G10 gate)
      that scores less than ``conditional_on_min_score``, or
    * the gate question of its criterion was answered with a 0-point option.
    """
    by_id = {q.pk: q for q in questions}
    answer_of = {a.question_id: a for a in answers}
    gate_of = {}
    for q in questions:
        if q.criterion_code and _is_gate(q):
            gate_of.setdefault(q.criterion_code, q.pk)

    def score(question_id):
        answer = answer_of.get(question_id)
        return answer.get_total_score() if answer else 0

    def gate_closed(question_id):
        answer = answer_of.get(question_id)
        return bool(answer and answer.choice_id and not answer.not_applicable and answer.choice.score == 0)

    shown = set()
    for q in questions:
        if q.conditional_on_question_id in by_id and score(q.conditional_on_question_id) < q.conditional_on_min_score:
            continue
        gate = gate_of.get(q.criterion_code) if q.criterion_code and not _is_gate(q) else None
        if gate and gate_closed(gate):
            continue
        shown.add(q.pk)
    return shown


def _is_gate(question):
    return question.is_gate or question.layer == 'GATE'
