"""Which questions of a survey a respondent is shown.

The questionnaire page hides questions while it is being filled in; this is the
same rule for finished and saved attempts, so "70 of 70 answered" counts what
the respondent really saw and a follow-up that was not asked costs no points.
Keep it in step with frontend/lib/questionnaire-visibility.ts.
"""


def shown_question_ids(questions, answers):
    """Ids of the ``questions`` shown to someone who gave ``answers``.

    A question is hidden when

    * it depends on another question (a follow-up, or G11 on its gate) whose
      answer does not call for it, see ``_applies``, or
    * the gate question of its criterion was answered with a 0-point option.
    """
    asked = {q.pk for q in questions}
    answer_of = {a.question_id: a for a in answers}
    gate_of = {}
    for q in questions:
        if q.criterion_code and _is_gate(q):
            gate_of.setdefault(q.criterion_code, q.pk)

    def gate_closed(question_id):
        answer = answer_of.get(question_id)
        return bool(answer and answer.choice_id and not answer.not_applicable and answer.choice.score == 0)

    shown = set()
    for q in questions:
        parent = q.conditional_on_question_id
        if parent in asked and not _applies(q, answer_of.get(parent)):
            continue
        gate = gate_of.get(q.criterion_code) if q.criterion_code and not _is_gate(q) else None
        if gate and gate_closed(gate):
            continue
        shown.add(q.pk)
    return shown


def _applies(question, answer):
    """Whether ``answer``, given to the parent, calls for the follow-up ``question``.

    ``conditional_on_min_value`` compares the number that was entered. Otherwise
    the score counts: that of the number, or that of the best selected option
    that opens follow-ups. A minimum score of 0 means "in every case".
    """
    min_value = question.conditional_on_min_value
    if min_value is None and question.conditional_on_min_score == 0:
        return True
    if answer is None or answer.not_applicable:
        return False
    if min_value is not None:
        return answer.numerical_value is not None and answer.numerical_value >= min_value
    if answer.question.question_type == 'numerical':
        score = answer.get_total_score()
    else:
        score = max((c.score for c in answer.selected_choices() if c.opens_follow_up), default=0)
    return score >= question.conditional_on_min_score


def _is_gate(question):
    return question.is_gate or question.layer == 'GATE'
