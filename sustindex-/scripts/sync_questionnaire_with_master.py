# -*- coding: utf-8 -*-
"""Bring data/fixtures/questionnaire_v5.json in line with the GRI master bank.

The master document (``GRI_Master_Soru_Bankasi.docx``, FINAL v4) is the
source of truth for every question text, answer option, score and
numerical threshold.  This script reads it and rewrites the fixture so the
questionnaire shows exactly the source wording:

* question and option texts are copied in full from the source (no
  placeholders such as "Option 1", no bare "Evet"/"Hayır" where the source
  qualifies the answer);
* question types follow the source and ``allow_multiple`` is set for every
  multi-select question;
* numerical thresholds keep the source labels and gain ``min``/``max``
  bounds so they can be scored;
* follow-up (conditional) questions are ordered right after their parent and
  are asked under the condition the source prints above them;
* Yes/No branches that the data model cannot express are merged into one
  single-choice question whose options cover both paths;
* rows that do not exist in the source are deactivated, never deleted.

Existing primary keys are reused wherever a row maps to the source, so
saved answers keep pointing at the same question.  New rows get primary
keys from a reserved range.  Choices that drop out of the fixture are
removed on deploy by ``manage.py reconcile_questionnaire_fixture`` (see
build.sh), which keeps the answers that pointed at them.

Usage (needs ``pip install python-docx``)::

    python scripts/sync_questionnaire_with_master.py /path/to/GRI_Master_Soru_Bankasi.docx
    python scripts/sync_questionnaire_with_master.py master.docx --check   # report only

Writes the fixture in place and a review report next to it
(``data/fixtures/questionnaire_v5_sync_report.md``).
"""
import argparse
import collections
import copy
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, 'questionnaire'))  # thresholds.py has no Django deps

import gri_master_reader  # noqa: E402
from thresholds import bands_from_labels  # noqa: E402

FIXTURE = os.path.join(ROOT, 'data', 'fixtures', 'questionnaire_v5.json')
# Turkish text → English text for every active question and answer option.
# A row whose Turkish text has no entry here (or in EN_BY_TR) stops the run:
# add the English to this file and run again.
TRANSLATIONS = os.path.join(ROOT, 'data', 'fixtures', 'questionnaire_v5_en.json')
REPORT = os.path.join(ROOT, 'data', 'fixtures', 'questionnaire_v5_sync_report.md')

# Where the ids of rows this script adds start.  Rows made in the admin start at
# 1,000,001 (reconcile_questionnaire_fixture), so the two never meet.  Older
# rows may sit right after 9002 / 90019, the ids this script used up to then.
# A survey or category added to the fixture by hand needs an id from 20001 too.
NEW_QUESTION_PK = 20001
NEW_CHOICE_PK = 200001

LAYER_MAX = {'P': 4, 'I': 6, 'M': 6, 'R': 4}

# ── Context for questions that only make sense next to the previous one ──
# The source prints these right under a heading; on their own screen they
# need the subject spelled out.  (TR, EN or None)
CONTEXT_TEXT = {
    ('G9', 'I'): ('Şikâyet / ihbar mekanizması nasıl işletiliyor?',
                  'How is the grievance / whistleblowing mechanism operated?'),
    ('G10', 'I'): ('Sürdürülebilirlik verilerine uygulanan güvence türü hangisidir?',
                   'What type of assurance is applied to sustainability data?'),
    ('G11', 'I'): ('Sürdürülebilirlik raporlaması nasıl gerçekleştiriliyor?',
                   'How is sustainability reporting carried out?'),
    ('G14', 'I'): ('Üretilen ve dağıtılan ekonomik değer (EVG&D) nasıl açıklanıyor?',
                   'How is economic value generated and distributed (EVG&D) disclosed?'),
    ('E5', 'P'): ('İçsel karbon fiyatlandırması (ICP) politikası yayımlanmış mı?', None),
    ('E5', 'COND:I:0'): ('İçsel karbon fiyatı (ICP) hangi kararlara uygulanıyor?', None),
    ('S6', 'M'): ('CEO / çalışan ücret oranı nasıl açıklanıyor?', None),
    ('S8', 'M'): ('Operasyonel değişiklik bildirim süreci nasıl raporlanıyor?', None),
    ('S11', 'P'): ('Çeşitlilik, eşitlik ve kapsayıcılık (DEI) stratejisi yayımlanmış mı?', None),
    ('S11', 'M'): ('Çeşitlilik, eşitlik ve kapsayıcılık (DEI) performansı nasıl ölçülüyor?', None),
    ('S13', 'P'): ('İnsan hakları durum tespiti (HRDD) politikası hangi kapsamı içeriyor?', None),
    ('S13', 'M'): ('İnsan hakları durum tespiti (HRDD) bulguları nasıl açıklanıyor?', None),
    ('S17', 'I'): ('Yerli halklar için özgür, önceden ve bilgilendirilmiş onay (FPIC) süreci nasıl uygulanıyor?', None),
    ('FIN-07', 'COND:SEC:0'): ('Veri ihlallerinin ortalama çözüm süresi kaç gündü?', None),
}

# ── Yes/No branches merged into one single-choice question ──────────────
# ``from`` is the position of the existing fixture choice that is reused
# (its primary key is kept); ``None`` adds a new choice.
FLATTEN = {
    ('G8', 'M'): {
        'text': ('Anonim ihbar hattı işletiliyor mu? İşletiliyorsa, ihbar hattı istatistikleri '
                 '(başvuru sayısı, çözüm oranı, süre) kamuya açıklanıyor mu?'),
        'text_en': ('Is an anonymous whistleblowing hotline operated? If so, are hotline statistics '
                    '(number of reports, resolution rate, time to close) publicly disclosed?'),
        'choices': [
            (0, 'Evet — ihbar hattı istatistikleri yıllık raporda detaylı olarak yer alıyor', 6,
             'Yes — hotline statistics are disclosed in detail in the annual report'),
            (1, 'Evet — toplam başvuru sayısı açıklanıyor', 4,
             'Yes — the total number of reports is disclosed'),
            (2, 'Evet — yalnızca iç raporlama yapılıyor', 2,
             'Yes — internal reporting only'),
            (None, 'Hayır — anonim ihbar hattı işletilmiyor', 0,
             'No — no anonymous whistleblowing hotline is operated'),
        ],
    },
    ('G8', 'R'): {
        'text': 'Son 3 yılda onaylanmış yolsuzluk vakası yaşandı mı? Yaşandıysa, bu vakalar nasıl sonuçlandı?',
        'text_en': 'Were there any confirmed cases of corruption in the past 3 years? If so, how were they resolved?',
        'choices': [
            (None, 'Hayır — son 3 yılda onaylanmış yolsuzluk vakası yaşanmadı', 4,
             'No — there were no confirmed corruption cases in the past 3 years'),
            (0, 'Evet — tüm vakalar soruşturuldu; sonuçlar kamuya açıklandı', 3,
             'Yes — all cases were investigated and the outcomes publicly disclosed'),
            (1, 'Evet — vakalar soruşturuldu; yalnızca iç raporlama yapıldı', 2,
             'Yes — cases were investigated; internal reporting only'),
            (2, 'Evet — soruşturma tamamlanmadı veya devam ediyor', 0,
             'Yes — the investigation is not completed or still ongoing'),
        ],
    },
    ('FIN-10', 'SEC'): {
        'text': ('Şirket sigorta taahhütleri (underwriting) yapıyor mu? Yapıyorsa, BM PSI (Sürdürülebilir '
                 'Sigortacılık İlkeleri) benimsendi mi ve ticari sigortacılıkta ESG kriterleri uygulanıyor mu?'),
        'choices': [
            (0, 'Evet — PSI ilkeleri benimsendi; kömür ve tartışmalı silahlar dışlandı; ESG tüm ticari hatlar için zorunlu', 10, None),
            (1, 'Evet — ESG yüksek riskli sektörlere uygulanıyor; kısmi dışlamalar', 6, None),
            (2, 'Evet — ESG rehberde belirtiliyor; sistematik değil', 2, None),
            (None, 'Hayır / Uygulanamaz — şirket sigorta taahhüdü (underwriting) yapmıyor', 0, None),
        ],
    },
    ('EN-11', 'SEC'): {
        'text': ('Şirket nükleer güç operasyonları yürütüyor mu? Yürütüyorsa, WANO akran değerlendirmesi '
                 've IAEA OSART değerlendirmesi yapıldı mı?'),
        'choices': [
            (0, 'Evet — WANO akran + IAEA OSART tamamlandı; güvenlik göstergeleri kamuya açık; son 3 yıl Level 2+ INES olayı sıfır', 10, None),
            (1, 'Evet — WANO üyesi; güvenlik göstergeleri izleniyor; OSART yapılmadı', 6, None),
            (2, 'Evet — yalnızca ulusal düzenleyici denetim', 2, None),
            (None, 'Hayır / Uygulanamaz — nükleer güç operasyonu yürütülmüyor', 0, None),
        ],
    },
    ('CON-12', 'SEC'): {
        'text': ('Geliştirmeler tescilli veya tarihi miras alanlarına yakın konumda mı? Yakın konumdaysa, '
                 'miras etki değerlendirmesi yapıldı ve önleyici tedbirler alındı mı?'),
        'choices': [
            (0, 'Evet — etki değerlendirmesi yapıldı; tedbirler belgelendi; koruma taahhütleri yayımlandı', 8, None),
            (1, 'Evet — değerlendirme yapıldı; tam tedbirler alınmadı', 4, None),
            (2, 'Evet — yalnızca yasal danışma', 2, None),
            (None, 'Hayır / Uygulanamaz — miras alanlarına yakın geliştirme yok', 0, None),
        ],
    },
}

# Options the source states in a note instead of the option list.
EXTRA_OPTIONS = {
    # "İkisi de mevcut ve kamuya açıklanıyor → 3 pt (ekstra)"
    ('TECH-01', 'SEC'): [(2, 'PUE ve yenilenebilir enerji hedeflerinin ikisi de mevcut ve kamuya açıklanıyor')],
}

# English for Turkish strings that changed on rows which already had English
# (G criteria and gate answers).  Everything else is in TRANSLATIONS.
EN_BY_TR = {
    # gate answers
    'Hayır — tek sahipli / yönetici ortaklık yapısı': 'No — sole proprietorship / owner-managed structure',
    'Hayır — sabit ücret yapısı': 'No — fixed pay structure only',
    'Hayır — yasal düzenleme yok': 'No — no legal framework applies',
    'Evet / Planlıyoruz': 'Yes / We plan to',
    'Hayır — ölçüm gündemde değil': 'No — measurement is not on the agenda',
    'Hayır — hedef yok': 'No — no target',
    'Evet / Planlanıyor': 'Yes / Planned',
    'Evet veya belirsiz': 'Yes or uncertain',
    'Hayır — kesinlikle değil': 'No — definitely not',
    'Hayır — sadece ofis operasyonları': 'No — office operations only',
    'Hayır — bu emtialar yok': 'No — none of these commodities',
    'Hayır — yalnızca yasal asgari': 'No — statutory minimum only',
    'Hayır — böyle bir değişiklik olmadı': 'No — no such change occurred',
    'Evet / belirsiz': 'Yes / uncertain',
    'Hayır — yalnızca tam zamanlı yerel işgücü': 'No — full-time local workforce only',
    'Hayır — etki alanı yok': 'No — no area of impact',
    'Hayır — doğrudan üretici/hizmet sağlayıcı': 'No — direct producer / service provider',
    'Evet / Politikamız var': 'Yes / We have a policy',
    'Hayır — tedarikçi ücretleri izlenmiyor': 'No — supplier wages are not monitored',
    'Hayır — bu tür yatırım yapılmıyor': 'No — no such investment is made',
    'Evet / Taahhüt edildi': 'Yes / Committed',
    'Evet — plan ve zaman çizelgesi kamuya açık': 'Yes — plan and timeline are public',
    'Hayır — B2B veya altyapı': 'No — B2B or infrastructure only',
    # G1 gate
    'Şirketinizin en üst yönetim organı (YK / İcra Kurulu) resmi olarak var mı?':
        'Does your company have a formally constituted highest governance body (Board of Directors / Executive Committee)?',
    # G16 — Anti-Competitive Practices & Market Conduct
    'Rekabet hukuku uyum politikası var mı?': 'Is there a competition-law compliance policy?',
    'Bağımsız bölüm olarak yayımlanmış; kartel davranışına sıfır tolerans; YK onaylı':
        'Published as a standalone section; zero tolerance for cartel behaviour; board-approved',
    'Daha geniş bir etik kodun içinde yayımlanmış': 'Published within a broader code of ethics',
    'İç politika var; yayımlanmamış': 'Internal policy exists; not published',
    'Rekabet uyum politikası yok': 'No competition-compliance policy',
    'Son raporlama yılında ticari rollerdeki çalışanların yüzde kaçı rekabet hukuku eğitimi aldı?':
        'In the last reporting year, what percentage of employees in commercial roles received competition-law training?',
    'Rekabet hukuku ihlalleri ve para cezaları kamuya açıklanıyor mu?':
        'Are competition-law violations and fines publicly disclosed?',
    'İhlaller, soruşturma sonuçları ve para cezaları 3 yıllık trend ile açıklanıyor':
        'Violations, investigation outcomes and fines are disclosed with a 3-year trend',
    'İhlaller ve para cezaları yıllık raporda yer alıyor': 'Violations and fines are included in the annual report',
    'Yalnızca önemli davalar açıklanıyor': 'Only significant cases are disclosed',
    'Açıklanmıyor': 'Not disclosed',
    'Son 3 yılda onaylanmış rekabet hukuku ihlali yaşandı mı?':
        'Were there any confirmed competition-law violations in the past 3 years?',
    'Onaylanmış ihlal yok; sistematik uyum programı aktif': 'No confirmed violations; a systematic compliance programme is active',
    'Onaylanmış ihlal yok; sistematik program da yok': 'No confirmed violations; but no systematic programme either',
    'Kapanmış / uzlaşıya varılmış dava mevcut': 'A closed / settled case exists',
    'Devam eden dava veya soruşturma var': 'An ongoing case or investigation exists',
    # G3 conditional
    'Evet — üçüncü taraf doğrulaması': 'Yes — third-party verification',
    'Hayır — yalnızca iç değerlendirme': 'No — internal assessment only',
}


# ─────────────────────────────────────────────────────────────────────────


def slot_key(code, slot):
    return f'{code}/{slot}'


def build_source_index(criteria, sectors):
    """Map (code, slot) → source question dict.

    Slots: GATE/P/I/M/R for core layers, SEC for a sector question and
    COND:<parent slot>:<n> for the n-th conditional under a parent.
    """
    idx = {}
    for c in criteria:
        for q in c['questions']:
            idx[(c['code'], q['layer'])] = q
            for n, cq in enumerate(q['conditionals']):
                idx[(c['code'], f"COND:{q['layer']}:{n}")] = cq
    for q in sectors:
        idx[(q['code'], 'SEC')] = q
        for n, cq in enumerate(q['conditionals']):
            idx[(q['code'], f'COND:SEC:{n}')] = cq
    return idx


DOCUMENT_BONUS_RE = re.compile(r'^📎\s*Belge:\s*(.+?)\s*\(\+(\d+)\s*pt\)\s*$')


def document_bonus(sq):
    """(points, Turkish label) from a sector question's "📎 Belge: X (+N pt)" note, or None."""
    for note in sq.get('notes') or []:
        m = DOCUMENT_BONUS_RE.match(note.strip())
        if m:
            return int(m.group(2)), m.group(1)
    return None


SUM_RULE_RE = re.compile(r'^Toplam max \d+ pt\.\s*')
# Under G4's follow-up: "3+ paydaş grubu dahil edilmişse +1 puan bonus"
COUNT_BONUS_RE = re.compile(r'^(\d+)\+ .+ \+(\d+) puan bonus$')


def selection_bands(sq):
    """Bands from a multi-select question scored by the number of selections, or None.

    The note under such a question reads "Toplam max 6 pt. 4+ fonksiyon=6, 2–3=4,
    1=2, 0=0"; under every other one it says that the option scores are added up.
    A follow-up may give a bonus from a number of selections on (COUNT_BONUS_RE).
    """
    for note in sq.get('notes') or []:
        m = COUNT_BONUS_RE.match(note)
        if m:
            least = int(m.group(1))
            return bands_from_labels([(f'≥{least}', int(m.group(2))), (f'<{least}', 0)])
        if not SUM_RULE_RE.match(note):
            continue
        parts = [re.match(r'^(.+?)\s*=\s*(\d+)$', p.strip()) for p in SUM_RULE_RE.sub('', note).split(',')]
        if len(parts) > 1 and all(parts):
            return bands_from_labels([(m.group(1), int(m.group(2))) for m in parts])
    return None


# Conditions that name options of the parent question, by a part of their text.
OPTION_CONDITIONS = {
    'GHG Protokolü veya ISO 14064 seçildiyse': ('GHG Protokolü', 'ISO 14064'),
    'Sertifika veya uydu izleme varsa': ('Uydu izleme', 'sertifika'),
}
# Conditions that no other answer can tell. The question is always shown, with a
# note that says who should answer it.  (TR, EN)
NOTE_CONDITIONS = {
    'Su stresli bölgelerde faaliyet varsa': (
        'Yalnızca su stresli bölgelerde faaliyetiniz varsa yanıtlayın; yoksa "Bu soru geçerli değil (N/A)" seçin.',
        'Answer only if you operate in water-stressed areas; otherwise select "Not applicable".'),
    'Bildirim yapıldıysa': (
        'Yalnızca çalışanlara önceden bildirim yaptıysanız yanıtlayın; yapmadıysanız "Bu soru geçerli değil (N/A)" seçin.',
        'Answer only if employees were notified in advance; otherwise select "Not applicable".'),
    'Yeşil tahvil/SLL ihraç edildiyse': (
        'Yalnızca yeşil tahvil veya SLL ihraç ettiyseniz yanıtlayın; etmediyseniz "Bu soru geçerli değil (N/A)" seçin.',
        'Answer only if you issued a green bond or SLL; otherwise select "Not applicable".'),
    'Devlet yardımı alınıyorsa': (
        'Yalnızca devlet yardımı alıyorsanız yanıtlayın; almıyorsanız "Bu soru geçerli değil (N/A)" seçin.',
        'Answer only if you receive government support; otherwise select "Not applicable".'),
}
CONDITION_RE = re.compile(r'^Koşullu soru\s*(?:—\s*koşul:\s*(?P<a>.+)|\(koşul:\s*(?P<b>.+)\))$')


def follow_up_condition(sq, parent_sq):
    """The condition printed above a follow-up question, as fixture values.

    Returns ``{'min_score', 'min_value', 'note', 'opens'}``; ``opens`` holds the
    texts of the parent's options that lead to the follow-up (None = all that score).
    """
    m = CONDITION_RE.match(sq.get('condition') or '')
    if not m:
        raise ValueError(f'No condition above the follow-up "{sq["text"]}": {sq.get("condition")!r}')
    text = (m.group('a') or m.group('b')).strip()
    rule = {'min_score': 1, 'min_value': None, 'note': None, 'opens': None}
    options = [t for t, _score in source_options(parent_sq)]
    number = re.match(r'^≥\s*(\d+)', text)
    if text == 'Her durumda':
        rule['min_score'] = 0
    elif text in NOTE_CONDITIONS:
        rule.update(min_score=0, note=NOTE_CONDITIONS[text])
    elif text in OPTION_CONDITIONS:
        rule['opens'] = [t for t in options if any(part.lower() in t.lower() for part in OPTION_CONDITIONS[text])]
    elif text.startswith('A veya B'):
        rule['opens'] = options[:2]
    elif number:
        rule['min_value'] = int(number.group(1))
    elif '> 0' in text or text == 'Herhangi bir boşluk varsa':
        rule['min_value'] = 0.01   # answers are kept with two decimals
    else:
        raise ValueError(f'Unknown condition above the follow-up "{sq["text"]}": {text!r}')
    if (rule['min_value'] is not None) != (parent_sq['type'] == 'numerical') and rule['min_score']:
        raise ValueError(f'Condition {text!r} does not fit a {parent_sq["type"]} question')
    if rule['opens'] is not None and not 0 < len(rule['opens']) < len(options):
        raise ValueError(f'Condition {text!r} does not match the options {options}')
    return rule


# Numbers a respondent can really enter; anything else is refused as a typing
# mistake (the bands alone give -5 data breaches or a share of 500% the top score).
# The document prints no limits, so they follow from what is asked: a share is
# 0–100, everything else is counted or measured and starts at 0, and a change
# against a base year can be negative but not better than 100%.
SHARE_RE = re.compile(r'yüzde|%|oranı|payı', re.I)
CHANGE_RE = re.compile(r'azalma yüzdesi|iyileşme yüzdesi|ne kadar iyileşti|yüzde kaçı azaltıldı')
NUMBER_LIMITS = {   # (criterion, text it contains): (min, max)
    ('S1', 'Oranı (LTIR)'): (0, None),             # accidents per 200,000 hours
    ('S1', 'Oranı (TRIR)'): (0, None),
    ('S4', 'devir oranı'): (0, None),              # turnover can pass 100% in a year
    ('S6', 'medyan çalışan ücreti'): (0, None),    # "20 katı": a multiple, not a share
    ('FIN-11', 'medyan çalışan ücreti'): (0, None),
    ('S5', 'ücret boşluğu'): (-100, 100),          # negative when women earn more
    ('E8', 'yüzde puanı'): (-100, 100),            # change in percentage points
    ('E2', 'Kapsam 3 kategori'): (0, 15),          # the GHG Protocol has 15 categories
}


def number_limits(code, text):
    """(min, max) of the numbers that are possible for a numerical question; None = no limit."""
    for (c, part), limits in NUMBER_LIMITS.items():
        if c == code and part in text:
            return limits
    if CHANGE_RE.search(text):
        return None, 100
    return 0, (100 if SHARE_RE.search(text) else None)


# Beside each gate: "Hayır → Hayır → G1 tüm layer'lar 0 puan, G2'ye geç"
GATE_NO_RE = re.compile(r"^Hayır → (?:Hayır → )?(?P<codes>[A-Z]+\d+(?: ve [A-Z]+\d+)*) "
                        r"(?:(?P<zero>tüm layer'lar 0 puan)|(?P<skip>N/A, 0 puan)|(?P<full>tam puan \(\d+ pt\) verilir))")


def gate_no_effect(sq):
    """(effect, criteria, line) of the answer "Hayır" to a gate question; see Question.gate_no_effect."""
    line = sq.get('routing') or ''
    m = GATE_NO_RE.match(line)
    if not m:
        raise ValueError(f'No rule for "Hayır" beside the gate "{sq["text"]}": {line!r}')
    effect = next(k for k in ('zero', 'skip', 'full') if m.group(k))
    return effect, m.group('codes').split(' ve '), line


def source_options(sq):
    """Return [(text, score or None)] for a source question."""
    if sq['options']:
        return [(o['text'], o['score']) for o in sq['options']]
    if sq.get('binary_options'):
        return [(t, None) for t in sq['binary_options']]
    return []


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('docx')
    ap.add_argument('--check', action='store_true', help='report differences only; do not write')
    args = ap.parse_args()

    criteria, sectors = gri_master_reader.parse(args.docx)
    src = build_source_index(criteria, sectors)
    sector_codes = {q['code'] for q in sectors}

    with open(FIXTURE, encoding='utf-8') as fh:
        data = json.load(fh)
    with open(TRANSLATIONS, encoding='utf-8') as fh:
        translations = json.load(fh)

    def english(tr):
        return EN_BY_TR.get(tr) or translations.get(tr, '')
    original = copy.deepcopy(data)

    questions = {o['pk']: o for o in data if o['model'] == 'questionnaire.question'}
    choices_by_q = collections.defaultdict(list)
    for o in data:
        if o['model'] == 'questionnaire.choice':
            choices_by_q[o['fields']['question']].append(o)
    for lst in choices_by_q.values():
        lst.sort(key=lambda o: (o['fields']['order'], o['pk']))

    by_code = collections.defaultdict(list)
    for pk, o in questions.items():
        by_code[o['fields']['criterion_code']].append(pk)
    for lst in by_code.values():
        lst.sort(key=lambda pk: questions[pk]['fields']['order'])

    def fixture_slot(pk):
        f = questions[pk]['fields']
        code, layer = f['criterion_code'], f['layer']
        if layer != 'CONDITIONAL':
            return layer or 'SEC'
        parent = f['conditional_on_question']
        if parent is None or parent not in questions:
            return None
        p_layer = questions[parent]['fields']['layer'] or 'SEC'
        siblings = [p for p in by_code[code]
                    if questions[p]['fields']['layer'] == 'CONDITIONAL'
                    and questions[p]['fields']['conditional_on_question'] == parent]
        return f'COND:{p_layer}:{siblings.index(pk)}'

    def branch_follow_up(code, f):
        """True for a numerical follow-up this script added after a "Evet" branch."""
        par = f['conditional_on_question']
        if f['layer'] != 'CONDITIONAL' or par not in questions:
            return False
        p_slot = fixture_slot(par)
        psq = src.get((code, p_slot))
        return bool(psq) and any(
            br['answer'].lower() == 'yes' and br['question'].get('type') == 'numerical'
            and br['question']['text'] == f['text_tr'] for br in psq.get('branches') or [])

    report = collections.defaultdict(list)   # section → lines
    missing_en = []
    next_q_pk = max([NEW_QUESTION_PK - 1] + [pk for pk in questions if pk >= NEW_QUESTION_PK]) + 1
    all_choice_pks = [o['pk'] for o in data if o['model'] == 'questionnaire.choice']
    next_c_pk = max([NEW_CHOICE_PK - 1] + [pk for pk in all_choice_pks if pk >= NEW_CHOICE_PK]) + 1
    new_objects = []
    dropped_choice_pks = set()
    mapped_slots = set()

    def en_for(tr_new, tr_old, en_old, explicit=None, where=''):
        """English text for a row whose Turkish text is now ``tr_new``."""
        if explicit is not None:
            return explicit
        if tr_new == tr_old and en_old:
            return en_old
        en = english(tr_new)
        if not en:
            missing_en.append(f'{where}: {tr_new}')
        return en or en_old

    for pk in sorted(questions, key=lambda p: (questions[p]['fields']['survey'], questions[p]['fields']['order'])):
        qo = questions[pk]
        f = qo['fields']
        code = f['criterion_code']
        slot = fixture_slot(pk)
        sq = src.get((code, slot)) if slot else None
        where = f'{code} {slot or f["layer"]} (q{pk})'
        is_sector = code in sector_codes

        if sq is None and branch_follow_up(code, f):
            continue   # added by an earlier run (see "follow-up questions" below)
        if sq is None:
            if f['is_active']:
                f['is_active'] = False
                report['Deactivated (not in the master bank)'].append(
                    f'- **{where}** — "{f["text_tr"]}" was a copy of another criterion\'s question; set `is_active=false`.')
            continue
        mapped_slots.add((code, slot))

        flat = FLATTEN.get((code, slot))
        ctx = CONTEXT_TEXT.get((code, slot))

        # ── question text ──
        old_tr, old_en = f['text_tr'], f['text_en']
        if flat:
            new_tr = flat['text']
            new_en = en_for(new_tr, old_tr, old_en, flat.get('text_en'), where)
        elif ctx:
            new_tr = ctx[0]
            new_en = en_for(new_tr, old_tr, old_en, ctx[1], where)
        else:
            new_tr = sq['text']
            new_en = en_for(new_tr, old_tr, old_en, where=where)
        if new_tr != old_tr:
            tag = 'context added' if ctx else ('branch merged' if flat else 'source wording')
            report['Question text'].append(f'- **{where}** ({tag})\n  - before: {old_tr or "—"}\n  - after:  {new_tr}')
        f['text'] = f['text_tr'] = new_tr
        f['text_en'] = new_en

        # ── type ──
        new_type = 'single' if flat else sq['type']
        if new_type != f['question_type']:
            report['Question type'].append(f'- **{where}**: {f["question_type"]} → {new_type}')
        f['question_type'] = new_type
        new_multi = new_type == 'multi'
        if new_multi != f['allow_multiple']:
            report['Multi-select flag'].append(f'- **{where}**: allow_multiple {f["allow_multiple"]} → {new_multi}')
        f['allow_multiple'] = new_multi

        # ── document bonus: "📎 Belge: <document> (+N pt)" under a sector question ──
        doc = document_bonus(sq) if slot == 'SEC' else None
        doc_pts, doc_tr = doc if doc else (0, '')
        doc_en = english(doc_tr) if doc_tr else ''
        if doc_tr and not doc_en:
            missing_en.append(f'{where} document: {doc_tr}')
        if (doc_pts, doc_tr) != (f.get('document_bonus_points', 0), f.get('document_bonus_label_tr', '')):
            report['Document bonus'].append(
                f'- **{where}**: +{doc_pts} pt for "{doc_tr}"' if doc_pts else f'- **{where}**: removed')
        f['document_bonus_points'] = doc_pts
        f['document_bonus_label_tr'] = doc_tr
        f['document_bonus_label_en'] = doc_en
        # bonus_points only scores on a choice-type follow-up (Question.get_max_possible_score);
        # the old import had put the document bonuses here, where they did nothing.
        if f['bonus_points'] and not (f['layer'] == 'CONDITIONAL' and new_type != 'numerical'):
            report['Unused bonus_points cleared'].append(
                f'- **{where}**: bonus_points {f["bonus_points"]} → 0 '
                f'(not used in scoring; the master bank gives these points as a document bonus)')
            f['bonus_points'] = 0

        # ── numerical thresholds ──
        if new_type == 'numerical':
            if sq['thresholds']:
                bands = bands_from_labels([(t['range'], t['score']) for t in sq['thresholds']])
            else:
                bands = None   # informational input, not scored
            if bands != f['numerical_thresholds']:
                if not f['numerical_thresholds'] or bands is None or \
                        [t.get('range') for t in f['numerical_thresholds']] != [t['range'] for t in bands]:
                    report['Numerical thresholds'].append(
                        f'- **{where}**: {json.dumps(f["numerical_thresholds"], ensure_ascii=False)}\n'
                        f'  → {json.dumps(bands, ensure_ascii=False)}')
                else:
                    report['Numerical thresholds (bounds added)'].append(f'- {where}')
            f['numerical_thresholds'] = bands
        elif f['numerical_thresholds']:
            f['numerical_thresholds'] = None

        # ── multi-select scored by the number of selections ──
        bands = selection_bands(sq) if new_type == 'multi' else None
        if bands != f.get('selection_bands'):
            report['Selection count bands'].append(
                f'- **{where}**: '
                + (', '.join(f'{b["range"]} → {b["score"]} pt' for b in bands) if bands else 'removed'))
        if bands:
            f['selection_bands'] = bands
        else:
            f.pop('selection_bands', None)

        # ── choices ──
        existing = choices_by_q.get(pk, [])
        if new_type == 'numerical':
            wanted = []
        elif flat:
            wanted = [(frm, tr, score, en) for frm, tr, score, en in flat['choices']]
        else:
            opts = source_options(sq)
            extra = dict(EXTRA_OPTIONS.get((code, slot), []))
            wanted = []
            src_iter = iter(opts)
            for pos in range(len(opts) + len(extra)):
                if pos in extra:
                    wanted.append((pos, extra[pos], None, None))
                else:
                    tr, score = next(src_iter)
                    wanted.append((pos, tr, score, None))

        # Re-running on our own output must change nothing: an option whose
        # text already matches keeps its row; otherwise the row at the source
        # position is reused (texts were shortened or placeholders).
        by_text = {c['fields']['text_tr']: c for c in existing}
        wanted_texts = {w[1] for w in wanted}
        taken = set()
        resolved = []
        for frm, tr, score, en_explicit in wanted:
            co = by_text.get(tr)
            if co is None and frm is not None and frm < len(existing):
                cand = existing[frm]
                if cand['fields']['text_tr'] not in wanted_texts:
                    co = cand
            if co is not None and co['pk'] in taken:
                co = None
            if co is not None:
                taken.add(co['pk'])
            resolved.append((co, tr, score, en_explicit))

        keep_pks = set()
        for order, (co, tr, score, en_explicit) in enumerate(resolved):
            if co is not None:
                cf = co['fields']
                old_ctr, old_cen, old_score = cf['text_tr'], cf['text_en'], cf['score']
                # Sector multi-select scores were scaled so each question reaches
                # its documented maximum (see seed_gri_master); keep them.
                if score is None and bands:
                    new_score = 1   # no points of its own: it counts as one selection
                elif score is None or (is_sector and new_type == 'multi'):
                    new_score = old_score
                else:
                    new_score = score
                # "Option N" placeholders are not translations.
                if old_cen.startswith('Option '):
                    old_cen = ''
                new_cen = en_for(tr, old_ctr, old_cen, en_explicit, f'{where} choice c{co["pk"]}')
                if tr != old_ctr:
                    report['Answer options'].append(f'- **{where}** c{co["pk"]}: "{old_ctr}" → "{tr}"')
                if new_score != old_score:
                    report['Scores'].append(f'- **{where}** c{co["pk"]} "{tr}": {old_score} → {new_score}')
                cf['text'] = cf['text_tr'] = tr
                cf['text_en'] = new_cen
                cf['score'] = new_score
                cf['order'] = order
                keep_pks.add(co['pk'])
            else:
                en_new = en_explicit or english(tr)
                if not en_new:
                    missing_en.append(f'{where} new choice: {tr}')
                obj = {'model': 'questionnaire.choice', 'pk': next_c_pk, 'fields': {
                    'question': pk, 'text': tr, 'text_tr': tr, 'text_en': en_new,
                    'score': score or 0, 'order': order}}
                next_c_pk += 1
                new_objects.append(obj)
                report['Answer options added'].append(f'- **{where}** c{obj["pk"]}: "{tr}" ({obj["fields"]["score"]} pt)')
        for co in existing:
            if co['pk'] not in keep_pks:
                dropped_choice_pks.add(co['pk'])
                report['Answer options removed'].append(f'- **{where}** c{co["pk"]}: "{co["fields"]["text_tr"]}"')

    # ── follow-up questions that the fixture never had (Yes → numerical) ──
    for code_slot, sq in src.items():
        code, slot = code_slot
        if not sq.get('branches'):
            continue
        for br in sq['branches']:
            sub = br['question']
            if br['answer'].lower() != 'yes' or sub.get('type') != 'numerical':
                continue
            new_slot = f'{slot}:YES'
            parent_pk = next((pk for pk in by_code[code] if fixture_slot(pk) == slot), None)
            if parent_pk is None:
                continue
            pf = questions[parent_pk]['fields']
            already = [pk for pk in by_code[code] if questions[pk]['fields']['conditional_on_question'] == parent_pk
                       and questions[pk]['fields']['text_tr'] == sub['text']]
            if already:
                continue
            obj = {'model': 'questionnaire.question', 'pk': next_q_pk, 'fields': {
                'survey': pf['survey'], 'category': pf['category'],
                'text': sub['text'], 'text_tr': sub['text'], 'text_en': english(sub['text']),
                'question_type': 'numerical', 'order': pf['order'] + 5, 'is_active': True,
                'allow_multiple': False, 'created_at': '2026-12-17T00:00:00Z', 'attachment': '',
                'sector': pf['sector'], 'criterion_code': code, 'layer': 'CONDITIONAL',
                'is_gate': False, 'numerical_thresholds': None,
                'conditional_on_question': parent_pk, 'conditional_on_min_score': 1,
                'bonus_points': 0, 'document_bonus_points': 0,
                'document_bonus_label_tr': '', 'document_bonus_label_en': ''}}
            next_q_pk += 1
            new_objects.append(obj)
            report['Questions added'].append(
                f'- **{code} {new_slot}** q{obj["pk"]}: "{sub["text"]}" (shown after answering "Evet"; not scored)')

    # ── when follow-ups are asked: "Koşullu soru — koşul: …" ──
    for pk, qo in questions.items():
        f = qo['fields']
        slot = fixture_slot(pk)
        sq = src.get((f['criterion_code'], slot)) if f['layer'] == 'CONDITIONAL' else None
        if sq is None:
            continue
        parent_slot = slot.split(':')[1]
        rule = follow_up_condition(sq, src[(f['criterion_code'], parent_slot)])
        note_tr, note_en = rule['note'] or ('', '')
        before = (f['conditional_on_min_score'], f.get('conditional_on_min_value'), f.get('condition_note_tr', ''))
        f['conditional_on_min_score'] = rule['min_score']
        # Written only when used, like selection_bands; absent = the model default.
        for key, value in (('conditional_on_min_value', None if rule['min_value'] is None else f'{rule["min_value"]:.2f}'),
                           ('condition_note_tr', note_tr), ('condition_note_en', note_en)):
            if value:
                f[key] = value
            else:
                f.pop(key, None)
        changed = before != (f['conditional_on_min_score'], f.get('conditional_on_min_value'), note_tr)
        for co in choices_by_q[f['conditional_on_question']]:
            opens = rule['opens'] is None or co['fields']['text_tr'] in rule['opens']
            changed |= opens != co['fields'].get('opens_follow_up', True)
            if opens:
                co['fields'].pop('opens_follow_up', None)
            else:
                co['fields']['opens_follow_up'] = False
        if changed:
            report['Follow-up conditions'].append(f'- **{f["criterion_code"]} {slot}** (q{pk}): {sq["condition"]}')

    # ── numbers that are possible at all ──
    for obj in [*questions.values(), *new_objects]:
        if obj['model'] != 'questionnaire.question':
            continue
        f = obj['fields']
        numerical = f['question_type'] == 'numerical'
        limits = number_limits(f['criterion_code'], f['text_tr']) if numerical else (None, None)
        # Written only when used; absent = no limit.
        wanted = {key: f'{value:.2f}' for key, value in zip(('numerical_min', 'numerical_max'), limits)
                  if value is not None}
        before = {key: f.pop(key) for key in ('numerical_min', 'numerical_max') if key in f}
        f.update(wanted)
        if wanted != before:
            low, high = ('no limit' if value is None else value for value in limits)
            report['Number limits'].append(f'- **{f["criterion_code"]}** (q{obj["pk"]}): {low} … {high} — "{f["text_tr"]}"')

    # ── what "Hayır" at a gate means for the points of its criterion ──
    for pk, qo in questions.items():
        f = qo['fields']
        if not f['is_gate']:
            continue
        code = f['criterion_code']
        effect, codes, line = gate_no_effect(src[(code, 'GATE')])
        behind = {code} | {q['fields']['criterion_code'] for q in questions.values()
                           if q['fields']['conditional_on_question'] == pk and q['fields']['is_active']}
        if set(codes) != behind:
            raise ValueError(f'The gate of {code} closes {sorted(behind)}, in the source {codes}')
        if effect != f.get('gate_no_effect', 'skip'):
            report['Effect of "Hayır" at a gate'].append(f'- **{code} GATE** (q{pk}): {effect}. Source: "{line}"')
        # Written only when used; absent = the model default ("skip").
        f.pop('gate_no_effect', None)
        if effect != 'skip':
            f['gate_no_effect'] = effect

    # ── order follow-ups right after their parent ──
    for pk, qo in questions.items():
        f = qo['fields']
        par = f['conditional_on_question']
        if f['layer'] != 'CONDITIONAL' or par not in questions:
            continue
        p_order = questions[par]['fields']['order']
        siblings = sorted((p for p in by_code[f['criterion_code']]
                           if questions[p]['fields']['conditional_on_question'] == par),
                          key=lambda p: questions[p]['fields']['order'])
        want = p_order + 5 + siblings.index(pk)
        if f['order'] != want:
            report['Question order'].append(
                f'- **{f["criterion_code"]}** q{pk}: order {f["order"]} → {want} (follow-up now comes after its parent q{par})')
            f['order'] = want

    unmapped = [k for k in src if k not in mapped_slots and not k[1].endswith(':YES')]
    for code, slot in unmapped:
        report['In the master bank but not in the fixture'].append(f'- {code} {slot}: {src[(code, slot)]["text"]}')

    # Follow-ups added by an earlier run are skipped above; give them English too.
    for pk, qo in questions.items():
        f = qo['fields']
        if f['is_active'] and not f['text_en'] and branch_follow_up(f['criterion_code'], f):
            f['text_en'] = english(f['text_tr'])
            if not f['text_en']:
                missing_en.append(f'{f["criterion_code"]} follow-up (q{pk}): {f["text_tr"]}')

    if missing_en:
        print(f'Missing English text; add these Turkish strings to {os.path.relpath(TRANSLATIONS, ROOT)}:',
              file=sys.stderr)
        for m in missing_en:
            print('  ', m, file=sys.stderr)
        sys.exit(1)

    data = [o for o in data if not (o['model'] == 'questionnaire.choice' and o['pk'] in dropped_choice_pks)]
    data.extend(new_objects)
    order_key = {'questionnaire.survey': 0, 'questionnaire.category': 1,
                 'questionnaire.question': 2, 'questionnaire.choice': 3}
    data.sort(key=lambda o: (order_key[o['model']], o['pk']))

    write_report(report, original, data)
    if args.check:
        print('check only — fixture not written')
    else:
        with open(FIXTURE, 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write('\n')
        print(f'wrote {FIXTURE}')
    print(f'wrote {REPORT}')
    for section, lines in report.items():
        print(f'  {section}: {len(lines)}')


def write_report(report, original, data):
    def counts(objs):
        c = collections.Counter(o['model'].split('.')[1] for o in objs)
        active = sum(1 for o in objs if o['model'] == 'questionnaire.question' and o['fields']['is_active'])
        return c, active
    (c0, a0), (c1, a1) = counts(original), counts(data)
    order = ['Question text', 'Answer options', 'Answer options added', 'Answer options removed', 'Scores',
             'Question type', 'Multi-select flag', 'Numerical thresholds', 'Numerical thresholds (bounds added)',
             'Number limits', 'Selection count bands', 'Follow-up conditions', 'Effect of "Hayır" at a gate', 'Question order', 'Questions added', 'Deactivated (not in the master bank)',
             'Document bonus', 'Unused bonus_points cleared',
             'In the master bank but not in the fixture']
    lines = [
        '# Questionnaire fixture ↔ GRI master question bank',
        '',
        'Generated by `scripts/sync_questionnaire_with_master.py` from',
        '`GRI_Master_Soru_Bankasi.docx` (FINAL v4). Every change below makes the',
        'fixture match the master document; review it before deploying.',
        '',
        f'- Questions: {c0["question"]} → {c1["question"]} (active {a0} → {a1})',
        f'- Choices: {c0["choice"]} → {c1["choice"]}',
        '',
        '## Decisions to review',
        '',
        '- **Source of truth.** Question texts, option texts, option scores, question types and',
        '  numerical bands come from the master document. Exceptions are listed here.',
        '- **Sector multi-select scores** keep the fixture values: they were scaled so each',
        '  question reaches the maximum the master document gives it (e.g. AG-03 = 10 pt).',
        '- **Context added** where the master document relies on the heading printed above the',
        '  question (G9 I, G10 I, G11 I, G14 I, E5 P/COND, S6 M, S8 M, S11 P/M, S13 P/M, S17 I, FIN-07',
        '  follow-up). See "Question text" below, tagged *context added*.',
        '- **Yes/No branches** that the data model cannot express (a sub-question shown only after',
        '  "Evet") were merged into one single-choice question whose options cover both paths:',
        '  G8 M, G8 R, FIN-10, EN-11, CON-12. Scores follow the source branch tables.',
        '- **Numerical follow-ups** after "Evet" were added as unscored conditional questions:',
        '  AG-11 ("Hacmin yüzde kaçı sertifikalı?") and RET-09 ("Kendi marka ürünlerin yüzde kaçı',
        '  cruelty-free sertifikalı?").',
        '- **TECH-01** gets the third option from the source note ("İkisi de mevcut ve kamuya',
        '  açıklanıyor").',
        '- **Deactivated, not deleted**: three follow-up questions copied from other criteria',
        '  (E14, S24 and EC9 conditionals). Their saved answers stay in the database.',
        '- **Multi-select scores** of core P/I/M/R questions are capped at the layer maximum',
        '  (P 4, I 6, M 6, R 4) when scored; G11 P options add up to 8.',
        '- **Selection count bands**: the source scores two questions by the number of selected',
        '  options, not by adding up option scores: G2 I ("4+ fonksiyon=6, 2–3=4, 1=2, 0=0") and',
        '  the follow-up of G4 ("3+ paydaş grubu dahil edilmişse +1 puan bonus").',
        '  The source has no "Hiçbiri" option there, so the 0 band only applies to an empty answer.',
        '- **Number limits** are not printed in the source. They follow from what is asked: a share',
        '  is 0–100, a count or a measurement starts at 0, a change against a base year is at most',
        '  100 and may be negative. Exceptions are listed in `NUMBER_LIMITS` in the script.',
        '- **Follow-up conditions** come from the line above each follow-up: a number ("≥60%",',
        '  "LTIR > 0") is compared with the number entered, "A veya B" opens it for those two',
        '  options only and "Her durumda" always asks it. Four conditions cannot be told from',
        '  another answer (E7, S8, EC7, EC9); those questions are always shown, with a note that',
        '  others should mark them N/A.',
        '- **Follow-up points** go on top of the maximum, like the document bonus: a criterion is',
        '  worth 20 pt (P 4 + I 6 + M 6 + R 4) and its follow-up "+1 bonus". A category never goes',
        '  past 100%.',
        '- **Gates**: the gate question gives no points of its own; the 20 pt of a criterion are',
        '  those of P/I/M/R. "Hayır" follows the line beside each gate: "tüm layer\'lar 0 puan"',
        '  scores 0 of 20, "N/A, 0 puan" leaves the criterion out of the score, and S8 ("tam puan',
        '  verilir") gets the full 20. G10\'s gate decides for G11 too. A gate that scores 0',
        '  cannot be marked N/A.',
        '- **English texts** come from `questionnaire_v5_en.json` (Turkish → English) for every',
        '  active question and answer option.',
        '- **Survey names** (`name`, `name_en`) are phase keys for the dashboard and the start',
        '  rules, so they stay as they are; the sector surveys are translated in `name_tr` only.',
        '- **Document bonus** ("📎 Belge: … (+N pt)", sector questions): the points go on top of',
        '  the maximum, which counts the best options only. They are given once per question when',
        '  a file is attached and the answer itself scores (not "None", not N/A); a category never',
        '  goes past 100%. The old `bonus_points` values on these questions were the same numbers',
        '  in a field that scoring ignores there, so they are cleared.',
        '',
    ]
    for section in order + [s for s in report if s not in order]:
        if section not in report:
            continue
        lines.append(f'## {section} ({len(report[section])})')
        lines.append('')
        lines.extend(report[section])
        lines.append('')
    with open(REPORT, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines))


if __name__ == '__main__':
    main()
