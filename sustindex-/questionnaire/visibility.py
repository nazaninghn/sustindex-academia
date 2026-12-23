"""Which questions of a survey a respondent is shown.

The questionnaire page hides questions while it is being filled in; this is the
same rule for finished and saved attempts, so "70 of 70 answered" counts what
the respondent really saw and a follow-up that was not asked costs no points.
Keep it in step with frontend/lib/questionnaire-visibility.ts.
"""


# What a "No" at the gate question means for the points of its criterion
# (Question.gate_no_effect), in the words of the GRI master bank:
GATE_NO_SKIP = 'skip'   # "N/A, 0 puan": the criterion is left out of the score
GATE_NO_ZERO = 'zero'   # "tüm layer'lar 0 puan": it scores 0 of its maximum
GATE_NO_FULL = 'full'   # "tam puan verilir": it gets its maximum


def shown_question_ids(questions, answers):
    """Ids of the ``questions`` shown to someone who gave ``answers``.

    A question is hidden when

    * it depends on another question (a follow-up, or G11 on its gate) whose
      answer does not call for it, see ``_applies``, or
    * the gate question of its criterion was answered "No" or "not applicable".
    """
    return questions_and_gates(questions, answers)[0]


def questions_and_gates(questions, answers):
    """``(shown ids, {question id: GATE_NO_…})``.

    The second part has the questions whose points a gate decides, whatever was
    answered to them. Like any other question, an unanswered gate is not better
    than a "No": its criterion counts with the answers given, unless "No" would
    leave it out too.
    """
    by_id = {q.pk: q for q in questions}
    answer_of = {a.question_id: a for a in answers}
    for a in answers:   # its question is needed to score it: one of these, not a query for each answer
        if a.question_id in by_id and not type(a).question.is_cached(a):
            a.question = by_id[a.question_id]
    gate_of = {}
    for q in questions:
        if q.criterion_code and is_gate(q):
            gate_of.setdefault(q.criterion_code, q)

    shown, decided = set(), {}
    for q in questions:
        parent = by_id.get(q.conditional_on_question_id)
        hidden = parent is not None and not _applies(q, answer_of.get(parent.pk))
        gates = [parent] if parent is not None and is_gate(parent) else []
        if q.criterion_code in gate_of and not is_gate(q):
            gates.append(gate_of[q.criterion_code])
        for gate in gates:
            state = _gate_state(answer_of.get(gate.pk))
            if state == 'open':
                continue
            if state == 'unanswered':
                if gate.gate_no_effect == GATE_NO_SKIP:
                    decided[q.pk] = GATE_NO_SKIP
                elif gate is parent:
                    decided[q.pk] = GATE_NO_ZERO   # not shown before the gate is answered
                continue
            hidden = True
            decided[q.pk] = GATE_NO_SKIP if state == 'not applicable' else gate.gate_no_effect
            break
        if not hidden:
            shown.add(q.pk)
    return shown, decided


def _gate_state(answer):
    if answer is None:
        return 'unanswered'
    if answer.not_applicable:
        return 'not applicable'
    if answer.choice_id and answer.choice.score == 0:
        return 'no'
    return 'open' if answer.get_total_score() > 0 else 'unanswered'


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
        return answer.valid_number is not None and answer.valid_number >= min_value
    if answer.question.question_type == 'numerical':
        score = answer.get_total_score()
    else:
        score = max((c.score for c in answer.selected_choices() if c.opens_follow_up), default=0)
    return score >= question.conditional_on_min_score


def is_gate(question):
    return question.is_gate or question.layer == 'GATE'
