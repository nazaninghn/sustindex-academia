import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.db.models import BigIntegerField
from rest_framework import serializers
from .thresholds import normalise_number_input, within_limits
from .models import (
    Survey, SurveySession, Category, Question, Choice,
    QuestionnaireAttempt, Answer, UserDocument, ActionTask,
)
from .phases import is_custom_survey
from .visibility import shown_question_ids


# ── Fix M-2: LocalisedRepresentationMixin ──────────────────────────────────
class LocalisedRepresentationMixin:
    """
    DRY helper that eliminates the 5× duplicated language-detection + field-
    override logic that was spread across ChoiceSerializer, QuestionSerializer,
    CategorySerializer, SurveyListSerializer, and SurveySerializer.

    Usage — in each serializer that needs localisation call:

        def to_representation(self, instance):
            rep  = super().to_representation(instance)
            lang = self._get_lang(self.context.get('request'))
            return self._localise(rep, instance, lang, {
                'name':        ('name_tr',        'name_en'),
                'description': ('description_tr', 'description_en'),
            })

    `mapping` keys are the canonical serialized field names; values are
    (tr_attr, en_attr) pairs resolved from the model instance.  The canonical
    field is only overridden when the language-specific attribute is non-empty.
    """

    @staticmethod
    def _get_lang(request) -> str:
        """Detect the preferred language from ?lang= param or Accept-Language header.
        Returns 'tr', 'en', or '' — never an arbitrary user-supplied string (Fix API-6).
        """
        if not request:
            return ''
        raw = (
            request.query_params.get('lang')
            or request.headers.get('Accept-Language', '').split(',')[0].split('-')[0].lower()
        )
        # Fix API-6: normalise to the supported set; reject arbitrary values so a
        # crafted ?lang=../../etc/passwd never reaches downstream code.
        return raw if raw in ('tr', 'en') else ''

    # English half of a legacy two-language answer such as "Evet / Yes".
    _EN_ANSWER_RE = re.compile(
        r'^(yes|no|partially|partly|unknown|not applicable|n/a|none|planned|in progress)\b', re.I)

    @staticmethod
    def _split_bilingual(text: str, lang: str) -> str:
        """
        Split a legacy "Turkish / English" pair ("Evet / Yes", "Hayır / No").

        Only such pairs are split.  A " / " inside one language
        ("Hayır / Uygulanamaz", "Müşteriler / son kullanıcılar",
        "Yes / We have a policy") is part of the text: splitting it showed
        users only the first word.  Mirrors splitBilingual in
        frontend/lib/questionnaire-answers.ts.
        Returns the language-appropriate half, or the original string unchanged.
        """
        if not text:
            return text
        parts = text.split(' / ')
        if len(parts) != 2:
            return text
        tr_part, en_part = parts[0].strip(), parts[1].strip()
        en_re = LocalisedRepresentationMixin._EN_ANSWER_RE
        if not tr_part or not en_part or not en_re.match(en_part) or en_re.match(tr_part):
            return text
        return tr_part if lang == 'tr' else en_part

    @staticmethod
    def _localise(representation: dict, instance, lang: str, mapping: dict) -> dict:
        """
        Mutate *representation* in-place for each entry in *mapping*.
        mapping = { canonical_field: (tr_attr, en_attr) }

        Priority:
          1. Dedicated lang-specific DB field (text_tr / text_en) — set by
             the translation pipeline for v4 data.
          2. Split combined "TR / EN" text — used by the v5 importer which
             stores bilingual choices as e.g. "Evet / Yes" in a single field.
          3. Leave the canonical field unchanged (already set by super()).
        """
        for field, (tr_attr, en_attr) in mapping.items():
            if lang in ('tr', 'en'):
                attr = tr_attr if lang == 'tr' else en_attr
                val = getattr(instance, attr, None) or ''
                if val:
                    # Priority 1: dedicated field present.
                    # Also apply bilingual split in case the dedicated field itself
                    # stores the combined "TR / EN" string (happens when the import
                    # pipeline copied the combined text into both text_tr and text_en).
                    representation[field] = LocalisedRepresentationMixin._split_bilingual(val, lang)
                else:
                    # Priority 2: try to split the combined "TR / EN" value
                    raw = representation.get(field) or ''
                    split = LocalisedRepresentationMixin._split_bilingual(raw, lang)
                    if split != raw:
                        representation[field] = split
        return representation


class ChoiceSerializer(LocalisedRepresentationMixin, serializers.ModelSerializer):
    # Expose binary 0/1 score to all users so the frontend gate-skip and
    # conditional-skip logic (isQuestionVisible / computeNextIdx) works for
    # regular non-staff users.  Staff see the full raw score.
    # Binary encoding: score==0 stays 0 (gate/conditional fail); score>0 → 1.
    # Exact point values remain hidden from regular users — they cannot
    # distinguish a 2-point from a 4-point choice.
    score = serializers.SerializerMethodField()

    class Meta:
        model = Choice
        fields = ['id', 'text', 'text_tr', 'text_en', 'score', 'order', 'opens_follow_up']

    def get_score(self, obj):
        request = self.context.get('request')
        if request and request.user and request.user.is_staff:
            return obj.score
        # Return binary 0/1 so gate and conditional questions work correctly
        return 0 if obj.score == 0 else 1

    def to_representation(self, instance):
        rep  = super().to_representation(instance)
        lang = self._get_lang(self.context.get('request'))
        return self._localise(rep, instance, lang, {
            'text': ('text_tr', 'text_en'),
        })


class QuestionSerializer(LocalisedRepresentationMixin, serializers.ModelSerializer):
    choices = ChoiceSerializer(many=True, read_only=True)
    category_name    = serializers.CharField(source='category.name',    read_only=True)
    category_name_en = serializers.CharField(source='category.name_en', read_only=True)
    category_name_tr = serializers.CharField(source='category.name_tr', read_only=True)

    class Meta:
        model = Question
        fields = ['id', 'survey', 'category', 'category_name', 'category_name_en', 'category_name_tr',
                  'text', 'text_tr', 'text_en',
                  'question_type', 'order', 'is_active', 'allow_multiple', 'attachment',
                  'sector', 'choices',
                  'is_gate', 'gate_no_effect', 'allow_not_applicable', 'criterion_code', 'layer',
                  'numerical_thresholds', 'numerical_min', 'numerical_max',
                  'conditional_on_question', 'conditional_on_min_score', 'conditional_on_min_value',
                  'condition_note', 'bonus_points',
                  'document_bonus_points', 'document_bonus_label',
                  'document_bonus_label_tr', 'document_bonus_label_en']

    # Expected supporting document for the "📎 Belge (+N pt)" bonus, in the
    # requested language (Turkish when no English label is set).
    document_bonus_label = serializers.SerializerMethodField()

    # Who should answer a follow-up whose condition no other answer can tell.
    condition_note = serializers.SerializerMethodField()

    def get_condition_note(self, obj):
        lang = self._get_lang(self.context.get('request'))
        if lang == 'en' and obj.condition_note_en:
            return obj.condition_note_en
        return obj.condition_note_tr

    def get_document_bonus_label(self, obj):
        lang = self._get_lang(self.context.get('request'))
        if lang == 'en' and obj.document_bonus_label_en:
            return obj.document_bonus_label_en
        return obj.document_bonus_label_tr

    def to_representation(self, instance):
        # Fix P: super() already serializes `choices` via the field definition AND
        # DRF automatically propagates context to nested serializers — the explicit
        # re-instantiation of ChoiceSerializer issued a new DB query every time,
        # bypassing any prefetch cache.  Removed.
        rep  = super().to_representation(instance)
        lang = self._get_lang(self.context.get('request'))

        # Fix I18N-Q: question texts MUST NOT go through _split_bilingual.
        # Unlike choices (stored as "Evet / Yes"), question texts contain " / " as
        # punctuation inside Turkish (e.g. "Sürdürülebilirlik / ESG charter") —
        # not as a TR/EN separator.  Using _split_bilingual on them returns the
        # wrong Turkish substring as "English".
        # Rule: use text_tr / text_en dedicated fields only; if the target-language
        # field is empty, keep rep['text'] as-is (Turkish fallback).
        if lang == 'tr' and instance.text_tr:
            rep['text'] = instance.text_tr
        elif lang == 'en' and instance.text_en:
            rep['text'] = instance.text_en
        # else: leave rep['text'] unchanged (already set by super() from the DB text field)

        # Fix H-07: guard against category being null — accessing .name_tr on None
        # raises AttributeError and crashes the serializer for every question in
        # the survey when any question has no category assigned.
        cat = instance.category
        if cat:
            rep = self._localise(rep, cat, lang, {
                'category_name': ('name_tr', 'name_en'),
            })

        return rep


class CategorySerializer(LocalisedRepresentationMixin, serializers.ModelSerializer):
    questions = QuestionSerializer(many=True, read_only=True)

    class Meta:
        model = Category
        fields = ['id', 'survey', 'name', 'name_tr', 'name_en', 'description', 'description_tr', 'description_en', 'order',
                  'environmental_weight', 'social_weight', 'governance_weight',
                  'max_score', 'questions']

    def to_representation(self, instance):
        rep  = super().to_representation(instance)
        lang = self._get_lang(self.context.get('request'))
        return self._localise(rep, instance, lang, {
            'name':        ('name_tr',        'name_en'),
            'description': ('description_tr', 'description_en'),
        })

    def validate(self, data):
        # H2: mirror Category.clean() so the weight-sum rule is enforced when
        # the API creates/updates a category (DRF does not call model.clean()).
        e_w = data.get('environmental_weight',
                       getattr(self.instance, 'environmental_weight', 0.0) or 0.0)
        s_w = data.get('social_weight',
                       getattr(self.instance, 'social_weight', 0.0) or 0.0)
        g_w = data.get('governance_weight',
                       getattr(self.instance, 'governance_weight', 0.0) or 0.0)
        total = e_w + s_w + g_w
        if total > 0 and not (0.99 <= total <= 1.01):
            raise serializers.ValidationError(
                f'The sum of environmental, social and governance weights must equal 1.0 '
                f'(got {total:.2f}).'
            )
        return data


class SurveySessionSerializer(serializers.ModelSerializer):
    status  = serializers.CharField(source='get_status_label', read_only=True)  # Fix BUG-21
    is_open = serializers.SerializerMethodField()  # Fix BUG-22: was BooleanField — model method, not property
    
    class Meta:
        model = SurveySession
        fields = ['id', 'survey', 'name', 'description', 'start_date', 
                  'end_date', 'is_active', 'status', 'is_open', 'created_at']


    def get_is_open(self, obj):  # Fix BUG-22
        return obj.is_open()


def _effective_question_count(survey):
    """
    Return the per-company effective question count for a survey.
    For combined surveys (any sector-tagged questions): universal + 8 (one sector).
    For plain surveys: total active questions.
    """
    total_active = survey.questions.filter(is_active=True).count()
    sector_total = survey.questions.filter(is_active=True).exclude(sector='').count()
    if sector_total > 0:
        distinct_sectors = (
            survey.questions.filter(is_active=True)
            .exclude(sector='')
            .values_list('sector', flat=True)
            .distinct()
            .count()
        )
        per_sector = sector_total // distinct_sectors if distinct_sectors > 0 else 0
        return total_active - sector_total + per_sector
    return total_active


# Fix MED-06: GRI defines exactly 8 sector standards in this system.
# Used to compute per-company question count from annotated sector totals.
_NUM_GRI_SECTORS = 8


class SurveyListSerializer(LocalisedRepresentationMixin, serializers.ModelSerializer):
    """
    Lightweight serializer for GET /api/v1/surveys/ (list).
    Does NOT embed questions or choices — avoids loading 1000+ rows per request.
    Returns `question_count` that reflects the per-company effective count:
      • For combined surveys (any sector-tagged questions): universal + 8 (one sector).
      • For plain surveys: total active questions.

    Fix MED-06: when SurveyViewSet annotates the queryset with _active_total and
    _sector_total (done for the list action), get_question_count() reads those
    pre-computed integers from the instance instead of issuing 2-3 extra queries
    per survey (N×3 queries → 1 query for the whole list).
    """
    question_count = serializers.SerializerMethodField()
    # Made in the admin: listed apart from the five GRI phases (see phases.py).
    is_custom = serializers.SerializerMethodField()

    class Meta:
        model = Survey
        fields = [
            'id', 'name', 'name_tr', 'name_en',
            'description', 'description_tr', 'description_en',
            'is_active', 'allow_multiple_attempts', 'question_count', 'is_custom',
        ]

    def get_is_custom(self, obj):
        return is_custom_survey(obj.pk)

    def get_question_count(self, obj):
        active_total = getattr(obj, '_active_total', None)
        sector_total = getattr(obj, '_sector_total', None)
        if active_total is not None and sector_total is not None:
            if sector_total > 0:
                per_sector = sector_total // _NUM_GRI_SECTORS
                return active_total - sector_total + per_sector
            return active_total
        # Fallback for calls outside the list action (e.g. tests, management commands)
        return _effective_question_count(obj)

    def to_representation(self, instance):
        rep  = super().to_representation(instance)
        lang = self._get_lang(self.context.get('request'))
        return self._localise(rep, instance, lang, {
            'name':        ('name_tr',        'name_en'),
            'description': ('description_tr', 'description_en'),
        })


class SurveySerializer(LocalisedRepresentationMixin, serializers.ModelSerializer):
    questions = QuestionSerializer(many=True, read_only=True)
    sessions = SurveySessionSerializer(many=True, read_only=True)
    total_questions = serializers.IntegerField(source='get_total_questions', read_only=True)
    # Also expose the per-user effective count on the detail endpoint
    question_count  = serializers.SerializerMethodField()

    class Meta:
        model = Survey
        fields = ['id', 'name', 'name_tr', 'name_en', 'description', 'description_tr', 'description_en',
                  'is_active', 'created_at', 'updated_at', 'allow_multiple_attempts',
                  'show_results_immediately', 'total_questions', 'question_count', 'questions', 'sessions']

    def get_question_count(self, obj):
        """Delegate to SurveyListSerializer logic (shared via module-level helper)."""
        return _effective_question_count(obj)

    def to_representation(self, instance):
        rep  = super().to_representation(instance)
        lang = self._get_lang(self.context.get('request'))
        # Fix P: removed the re-instantiation of QuestionSerializer — it issued a
        # fresh DB query that bypassed the prefetch cache on `questions__choices`.
        # DRF already serializes `questions` via the field definition with full
        # context propagation, so the override was only causing N+1.
        return self._localise(rep, instance, lang, {
            'name':        ('name_tr',        'name_en'),
            'description': ('description_tr', 'description_en'),
        })


# ── Shared mixin ────────────────────────────────────────────────────────────
class SurveyNamesMixin(serializers.Serializer):
    """
    Survey name of a row that belongs to a survey (attempt, document).

    `survey_name` is the untranslated name: the clients match phases against it
    ("GRI Sector:", "Ekonomik", …), so it stays the same in every language.
    `survey_name_tr` / `survey_name_en` are the names to show.
    `is_custom` marks a survey made in the admin, which is never a phase
    whatever its name.
    """
    survey_name    = serializers.SerializerMethodField()
    survey_name_tr = serializers.SerializerMethodField()
    survey_name_en = serializers.SerializerMethodField()
    is_custom      = serializers.SerializerMethodField()

    def get_is_custom(self, obj):
        survey = self._survey_of(obj)
        return is_custom_survey(survey.pk if survey else None)

    def _survey_of(self, obj):
        # Fix #10: the FK may be null.
        return obj.survey if obj.survey_id else None

    def get_survey_name(self, obj):
        survey = self._survey_of(obj)
        return survey.name if survey else None

    def get_survey_name_tr(self, obj):
        survey = self._survey_of(obj)
        return (survey.name_tr or survey.name) if survey else None

    def get_survey_name_en(self, obj):
        survey = self._survey_of(obj)
        return (survey.name_en or survey.name) if survey else None


class AttemptBreakdownMixin:
    """
    Caches the expensive get_category_breakdown() result per attempt instance
    on the serializer so that get_total_score, get_overall_grade, and
    get_category_scores all share one result dict without repeated DB queries.
    Previously this method was copy-pasted in both QuestionnaireAttemptSerializer
    and QuestionnaireAttemptListSerializer.
    """

    def _breakdown(self, obj) -> dict:
        cache_attr = f'_cached_breakdown_{obj.id}'
        if hasattr(self, cache_attr):
            return getattr(self, cache_attr)
        if not obj.is_completed:
            empty: dict = {
                'categories': [], 'total_score': 0,
                'total_possible': 0, 'total_percentage': 0,
            }
            setattr(self, cache_attr, empty)
            return empty
        result = obj.get_category_breakdown(self._questions_of(obj))
        setattr(self, cache_attr, result)
        return result

    def _answer_counts(self, obj) -> tuple:
        """(answered, shown): the questions this respondent was shown, and how many
        of them have an answer (or are marked N/A)."""
        counts = self.__dict__.setdefault('_cached_answer_counts', {})
        if obj.pk not in counts:
            questions = self._questions_of(obj)
            answers = list(obj.answers.all())   # prefetched by the viewset
            if questions is not None:
                shown = shown_question_ids(questions, answers)
            else:   # the survey was deleted: only the answers are left
                shown = {a.question_id for a in answers}
            counts[obj.pk] = (sum(1 for a in answers if a.question_id in shown), len(shown))
        return counts[obj.pk]

    def _questions_of(self, obj):
        """The active questions of the attempt's survey for its sector, with their choices;
        None without a survey. Loaded once per survey: a list holds many attempts of the
        same few surveys."""
        if not obj.survey_id:
            return None
        surveys = self.__dict__.setdefault('_cached_questions', {})
        if obj.survey_id not in surveys:
            surveys[obj.survey_id] = list(
                Question.objects.filter(survey_id=obj.survey_id, is_active=True).prefetch_related('choices')
            )
        return [q for q in surveys[obj.survey_id] if q.sector in ('', obj.selected_sector or '')]

    def get_answered_count(self, obj):
        return self._answer_counts(obj)[0]

    def get_shown_questions(self, obj):
        """Follow-ups that did not apply and criteria closed by their gate question
        are left out; `total_questions` counts them too."""
        return self._answer_counts(obj)[1]

    def _category_label(self, cat: dict) -> str:
        """Name of a breakdown category in the request's language (English by
        default).  `key` stays the untranslated name, for matching."""
        language = LocalisedRepresentationMixin._get_lang(self.context.get('request')) or 'en'
        return cat.get(f'name_{language}') or cat['name']


class RequestLanguageMixin:
    """Texts of related questions and choices in the language of the request."""

    def _text(self, row):
        if row is None:
            return None
        lang = LocalisedRepresentationMixin._get_lang(self.context.get('request'))
        return getattr(row, f'text_{lang}', '') or row.text

    def _choice_text(self, choice):
        """Like ChoiceSerializer: old rows hold both languages in one text ("Evet / Yes")."""
        lang = LocalisedRepresentationMixin._get_lang(self.context.get('request'))
        text = self._text(choice)
        return LocalisedRepresentationMixin._split_bilingual(text, lang) if lang else text


class UserDocumentSerializer(RequestLanguageMixin, SurveyNamesMixin, serializers.ModelSerializer):
    file_size_display = serializers.CharField(source='get_file_size_display', read_only=True)
    # Contextual fields for the document library view
    answer_id         = serializers.IntegerField(source='answer.id', read_only=True)
    question_text     = serializers.SerializerMethodField()
    criterion_code    = serializers.CharField(source='answer.question.criterion_code', read_only=True)
    attempt_id        = serializers.IntegerField(source='answer.attempt.id', read_only=True)
    # Owner: staff see everyone's documents but can delete only their own
    user              = serializers.IntegerField(source='answer.attempt.user_id', read_only=True)

    class Meta:
        model = UserDocument
        fields = [
            'id', 'title', 'description', 'file', 'uploaded_at',
            'file_size', 'file_size_display',
            'answer_id', 'question_text', 'criterion_code',
            'survey_name', 'survey_name_tr', 'survey_name_en', 'attempt_id', 'user',
        ]

    def get_question_text(self, obj):
        return self._text(obj.answer.question)

    def _survey_of(self, obj):
        try:
            return obj.answer.attempt.survey
        except AttributeError:
            return None


def reject_not_applicable(question, not_applicable):
    if not_applicable and question and not question.allow_not_applicable:
        raise serializers.ValidationError(
            {'not_applicable': 'This question cannot be marked as not applicable; answer Yes or No.'}
        )


def reject_impossible_number(question, data):
    """A share of 500% or -5 data breaches is a typing mistake, not an answer."""
    value = data.get('numerical_value')
    if question is None or value is None or data.get('not_applicable'):
        return
    low, high = question.numerical_min, question.numerical_max
    if not within_limits(value, low, high):
        limits = ' and '.join(filter(None, (
            None if low is None else f'at least {low.normalize():f}',
            None if high is None else f'at most {high.normalize():f}',
        )))
        raise serializers.ValidationError({'numerical_value': f'The number must be {limits}.'})


class AnswerSerializer(RequestLanguageMixin, serializers.ModelSerializer):
    question_text = serializers.SerializerMethodField()
    choice_text = serializers.SerializerMethodField()
    choices_display = serializers.SerializerMethodField()
    documents = UserDocumentSerializer(many=True, read_only=True)
    total_score = serializers.IntegerField(source='get_total_score', read_only=True)
    # "📎 Belge (+N pt)" points this answer earns with its attached documents
    document_bonus = serializers.IntegerField(source='get_document_bonus', read_only=True)
    
    class Meta:
        model = Answer
        fields = ['id', 'question', 'question_text', 'choice', 'choice_text',
                  'choices', 'choices_display', 'text_answer', 'notes', 'not_applicable',
                  'numerical_value', 'answered_at', 'total_score', 'document_bonus', 'documents']
        # Used to read and to change an answer (AnswerCreateSerializer makes one):
        # it stays the answer to its question.
        read_only_fields = ['question']
    
    def validate(self, data):
        question = self.instance.question
        for field, chosen in (('choice', [data.get('choice')]), ('choices', data.get('choices') or [])):
            if any(choice and choice.question_id != question.pk for choice in chosen):
                raise serializers.ValidationError(
                    {field: 'The selected choice does not belong to this question.'}
                )
        reject_not_applicable(question, data.get('not_applicable'))
        reject_impossible_number(question, data)
        return data

    def get_question_text(self, obj):
        return self._text(obj.question)

    def get_choice_text(self, obj):
        return self._choice_text(obj.choice)

    def get_choices_display(self, obj):
        return obj.get_selected_choices_display(self._choice_text)


class AnswerCreateSerializer(serializers.ModelSerializer):
    choices_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=BigIntegerField.MAX_BIGINT),
        write_only=True,
        required=False,
    )
    # Fix BUG-17: declare `attempt` explicitly so the field is validated and
    # documented rather than being injected silently via serializer.save().
    attempt = serializers.PrimaryKeyRelatedField(
        queryset=QuestionnaireAttempt.objects.all(),
        write_only=True,
        required=True,
    )

    class Meta:
        model = Answer
        fields = ['id', 'attempt', 'question', 'choice', 'choices_ids', 'text_answer', 'notes', 'not_applicable', 'numerical_value']
        read_only_fields = ['id']
        # Fix UPSERT-01: disable the auto-generated UniqueTogetherValidator for
        # (attempt, question).  Without this, DRF rejects a second POST for the
        # same (attempt, question) pair with HTTP 400 before perform_create even
        # runs — which means the upsert logic in perform_create (select_for_update
        # + update existing) is never reached, and users cannot update an answer
        # they have previously saved (e.g. a note-only answer, then later adding
        # a choice selection).  perform_create handles uniqueness atomically at
        # the application layer; the DB unique_together constraint remains as the
        # final safety net.
        validators = []
    
    def to_internal_value(self, data):
        # Accept numbers as users type them ("12,5" with a Turkish decimal
        # comma, "45 %"): DecimalField alone rejects them.
        raw = data.get('numerical_value') if hasattr(data, 'get') else None
        if isinstance(raw, str):
            data = data.copy()
            value = normalise_number_input(raw)
            if value is None:
                data.pop('numerical_value', None)
            else:
                try:
                    # the column keeps 2 decimals
                    value = str(Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
                except InvalidOperation:
                    pass
                data['numerical_value'] = value
        return super().to_internal_value(data)

    def validate(self, data):
        # Fix R4-M-01: verify the single `choice` FK belongs to the `question`
        # being answered.  Without this check a client could submit any choice ID
        # from any question and the answer would silently reference the wrong choice.
        question = data.get('question')
        choice   = data.get('choice')
        if question and choice and choice.question_id != question.id:
            raise serializers.ValidationError(
                {'choice': 'The selected choice does not belong to this question.'}
            )
        reject_not_applicable(question, data.get('not_applicable'))
        reject_impossible_number(question, data)
        # N/A answers must not carry any choice selection — clear them so the
        # DB is consistent and scoring logic can rely solely on not_applicable=True.
        if data.get('not_applicable'):
            data['choice']      = None
            data['choices_ids'] = []
        return data

    def create(self, validated_data):
        choices_ids = validated_data.pop('choices_ids', [])
        answer = Answer.objects.create(**validated_data)

        if choices_ids:
            # Fix BUG-29: filter by question so invalid choice IDs are silently
            # dropped rather than polluting the M2M with choices from other questions.
            answer.choices.set(
                Choice.objects.filter(id__in=choices_ids, question=answer.question)
            )

        return answer


class QuestionnaireAttemptSerializer(LocalisedRepresentationMixin, AttemptBreakdownMixin, SurveyNamesMixin, serializers.ModelSerializer):
    answers = AnswerSerializer(many=True, read_only=True)
    user_name = serializers.CharField(source='user.username', read_only=True)
    # Fix #10: CharField(source='x.name') crashes when FK is null.
    # Use SerializerMethodField so we can guard against None gracefully.
    session_name = serializers.SerializerMethodField()
    recommendations = serializers.SerializerMethodField()
    category_scores = serializers.SerializerMethodField()
    total_score = serializers.SerializerMethodField()
    overall_grade = serializers.SerializerMethodField()
    pillar_scores = serializers.SerializerMethodField()
    maturity = serializers.SerializerMethodField()
    answered_count = serializers.SerializerMethodField()
    shown_questions = serializers.SerializerMethodField()
    total_questions = serializers.SerializerMethodField()

    class Meta:
        model = QuestionnaireAttempt
        fields = [
            'id', 'user', 'user_name', 'survey', 'survey_name',
            'survey_name_tr', 'survey_name_en', 'is_custom',
            'session', 'session_name', 'started_at', 'completed_at',
            'is_completed', 'total_score', 'overall_grade',
            'selected_sector', 'cycle_name', 'bookmarked_questions',
            'pillar_scores', 'maturity', 'answered_count', 'shown_questions', 'total_questions',
            'answers', 'recommendations', 'category_scores',
        ]

    # ---- helpers ----
    # Fix BM-2: removed duplicate _get_language() — replaced with inherited
    # LocalisedRepresentationMixin._get_lang() which is identical but also
    # sanitises the value to 'tr' | 'en' | '' (Fix API-6).

    # ---- Fix #10: null-safe FK fields ----

    def get_session_name(self, obj):
        return obj.session.name if obj.session_id and obj.session else None

    # ---- fields ----

    def get_total_score(self, obj):
        return self._breakdown(obj)['total_percentage']

    def get_overall_grade(self, obj):
        if not obj.is_completed:
            return None
        score = self._breakdown(obj)['total_percentage']
        return QuestionnaireAttempt._grade_for_score(score)

    def get_recommendations(self, obj):
        # Fix #4: use _breakdown() so the cached result is shared with
        # get_total_score / get_category_scores — avoids a second DB round-trip.
        if not obj.is_completed:
            return []
        from .gri_recommendations import applies_to, get_recommendations_for_category
        breakdown = self._breakdown(obj)
        language = self._get_lang(self.context.get('request')) or 'en'
        recs = []
        for cat in breakdown.get('categories', []):
            if cat['max_score'] > 0 and cat['percentage'] < 80 and applies_to(cat, obj.survey_id):
                # Rules are picked by the untranslated name; only the label is translated.
                label = self._category_label(cat)
                recs.extend({**rec, 'category': label}
                            for rec in get_recommendations_for_category(cat['name'], cat['percentage'], language))
        priority_order = {'High': 0, 'Medium': 1, 'Low': 2}
        recs.sort(key=lambda r: (
            priority_order.get(r.get('priority', 'Low'), 2),
            r.get('score_pct', 50),
        ))
        return recs

    def get_pillar_scores(self, obj):
        # Fix #7/#9: return None for incomplete attempts; compute live pillar
        # scores from the cached breakdown instead of potentially-stale DB columns.
        if not obj.is_completed:
            return None
        cats = [c for c in self._breakdown(obj).get('categories', []) if c['max_score'] > 0]
        env_n = env_d = soc_n = soc_d = gov_n = gov_d = 0.0
        for c in cats:
            pct = c['percentage']
            e_w = c.get('environmental_weight', 0.0)
            s_w = c.get('social_weight', 0.0)
            g_w = c.get('governance_weight', 0.0)
            env_n += e_w * pct;  env_d += e_w
            soc_n += s_w * pct;  soc_d += s_w
            gov_n += g_w * pct;  gov_d += g_w
        # Non-ESG surveys (e.g. TISAX) leave every category's weight at 0 — in that
        # case there is no real E/S/G breakdown to report, so return None instead of
        # fabricating three identical "pillar" scores from the plain average.
        if env_d == 0 and soc_d == 0 and gov_d == 0:
            return None
        avg = round(sum(c['percentage'] for c in cats) / len(cats), 1) if cats else 0.0
        return {
            'environmental': round(env_n / env_d, 1) if env_d else avg,
            'social':        round(soc_n / soc_d, 1) if soc_d else avg,
            'governance':    round(gov_n / gov_d, 1) if gov_d else avg,
        }

    def get_maturity(self, obj):
        """Return maturity label + narrative for the overall score."""
        if not obj.is_completed:
            return None
        from .gri_recommendations import applies_to, maturity_label, maturity_narrative
        language = self._get_lang(self.context.get('request')) or 'en'
        breakdown = self._breakdown(obj)
        score = breakdown['total_percentage']
        esg = not is_custom_survey(obj.survey_id) or any(applies_to(c, obj.survey_id) for c in breakdown['categories'])
        return {
            'label':     maturity_label(score, language),
            'narrative': maturity_narrative(score, language, esg),
        }

    def get_total_questions(self, obj):
        # Fix R4-H-01: use the prefetch cache from survey__categories / questions
        # instead of issuing a fresh .count() query for every attempt in the list.
        # The viewset prefetches 'survey__categories'; here we hit the questions
        # prefetch cache set up on the survey object itself via questions__choices.
        if not obj.survey:
            return 0
        # If the questions relation is already cached by prefetch_related, len()
        # uses the cache; otherwise fall back to a filtered queryset (no N+1 on
        # single-object detail views where prefetch may not be set).
        # Fix H-1: never probe _result_cache — that private attribute was
        # restructured in Django 5 and is unreliable across versions.
        # prefetch_related populates the QuerySet cache; calling list() on the
        # relation re-uses that cache without an extra SQL round-trip.
        # If the relation was NOT prefetched, filter+count() is the correct fallback.
        try:
            qs = obj.survey.questions.all()
            # If already prefetched, _prefetch_cache holds the results under the
            # accessor name.  Check via the public API: iterate and count in Python.
            # list(qs) either hits the prefetch cache or issues exactly one query.
            return sum(1 for q in list(qs) if q.is_active)
        except (AttributeError, TypeError):
            # survey.questions accessor missing (should not happen in practice)
            # or list() on a non-iterable — fall back to a filtered count.
            pass
        return obj.survey.questions.filter(is_active=True).count()

    def get_category_scores(self, obj):
        breakdown = self._breakdown(obj)
        categories = breakdown.get('categories', [])
        localized = []
        for item in categories:
            localized.append({
                'id':        item['id'],
                'key':       item['key'],
                'name':      self._category_label(item),
                'score':     item['score'],
                'max_score': item['max_score'],
                'percentage':item['percentage'],
            })

        return localized


class QuestionnaireAttemptListSerializer(AttemptBreakdownMixin, SurveyNamesMixin, serializers.ModelSerializer):
    """Lightweight serializer for listing attempts — delegates to model."""
    user_name    = serializers.CharField(source='user.username', read_only=True)
    # Fix #10: guard against null FK (survey/session may be null)
    session_name = serializers.SerializerMethodField()
    category_scores  = serializers.SerializerMethodField()
    total_score      = serializers.SerializerMethodField()
    overall_grade    = serializers.SerializerMethodField()
    answered_count   = serializers.SerializerMethodField()
    shown_questions  = serializers.SerializerMethodField()
    total_questions  = serializers.SerializerMethodField()
    # Count + details of flagged/bookmarked questions for history & dashboard
    bookmarked_count           = serializers.SerializerMethodField()
    bookmarked_question_details = serializers.SerializerMethodField()

    class Meta:
        model = QuestionnaireAttempt
        fields = [
            'id', 'user', 'user_name', 'survey', 'survey_name',
            'survey_name_tr', 'survey_name_en', 'is_custom',
            'session', 'session_name', 'started_at', 'completed_at',
            'is_completed', 'total_score', 'overall_grade',
            'selected_sector', 'cycle_name',
            'answered_count', 'shown_questions', 'total_questions',
            'bookmarked_count', 'bookmarked_question_details',
            'category_scores',
        ]

    def get_bookmarked_count(self, obj):
        bq = obj.bookmarked_questions
        return len(bq) if isinstance(bq, list) else 0

    def get_bookmarked_question_details(self, obj):
        """Return lightweight info for each flagged question, sorted by survey order."""
        bq = obj.bookmarked_questions
        if not isinstance(bq, list) or not bq:
            return []
        qs = (
            Question.objects
            .filter(id__in=bq)
            .only('id', 'text', 'text_tr', 'text_en', 'criterion_code', 'order')
            .order_by('order')
        )
        return [
            {
                'id':             q.id,
                'text':           q.text        or '',
                'text_tr':        q.text_tr     or q.text or '',
                'text_en':        q.text_en     or q.text or '',
                'criterion_code': q.criterion_code or '',
                'order':          q.order,
            }
            for q in qs
        ]

    # Fix #10: null-safe FK accessors for list serializer
    def get_session_name(self, obj):
        return obj.session.name if obj.session_id and obj.session else None

    def get_total_score(self, obj):
        return self._breakdown(obj)['total_percentage']

    def get_overall_grade(self, obj):
        if not obj.is_completed:
            return None
        # H1: delegate to model's single source of truth for grade thresholds.
        score = self._breakdown(obj)['total_percentage']
        return QuestionnaireAttempt._grade_for_score(score)

    def get_category_scores(self, obj):
        return [{**cat, 'name': self._category_label(cat)} for cat in self._breakdown(obj)['categories']]

    def get_total_questions(self, obj):
        """Effective question count for this attempt's survey (sector-aware)."""
        if not obj.survey_id or not obj.survey:
            return 0
        # Count once per survey, not once per attempt: a list holds many
        # attempts of the same few surveys (N+1 otherwise).
        counts = self.__dict__.setdefault('_question_counts', {})
        if obj.survey_id not in counts:
            counts[obj.survey_id] = _effective_question_count(obj.survey)
        return counts[obj.survey_id]


class QuestionnaireAttemptCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuestionnaireAttempt
        # selected_sector is optional: blank / omitted = universal (no sector filtering).
        fields = ['id', 'survey', 'session', 'selected_sector', 'cycle_name']
        read_only_fields = ['id']


class VisibleAttemptField(serializers.PrimaryKeyRelatedField):
    """An assessment the user can open: their own, any for staff. The rest do not exist for them."""

    def get_queryset(self):
        user = self.context['request'].user
        attempts = QuestionnaireAttempt.objects.all()
        return attempts if user.is_staff else attempts.filter(user_id=user.pk)


class ActionTaskSerializer(serializers.ModelSerializer):
    """CRUD serializer for user action plan tasks."""
    user = serializers.HiddenField(default=serializers.CurrentUserDefault())
    attempt = VisibleAttemptField(required=False, allow_null=True)

    class Meta:
        model  = ActionTask
        fields = [
            'id', 'user', 'attempt',
            'title', 'description', 'category', 'priority',
            'status', 'due_date', 'notes',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
