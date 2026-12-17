# -*- coding: utf-8 -*-
"""Reader for the GRI master question bank (GRI_Master_Soru_Bankasi.docx).

Turns the Word document into plain dicts:

* ``criteria`` – the 63 core criteria (G1–G16, E1–E14, S1–S24, EC1–EC9),
  each with its GATE / P / I / M / R questions.  A question carries its
  type, text, options (text + score), numerical threshold bands, nested
  conditional questions and Yes/No branches.
* ``sectors`` – the 96 sector-module questions (AG-01 … RET-12).

Used by ``sync_questionnaire_with_master.py``; needs ``python-docx``.
"""
import re

import docx
from docx.oxml.ns import qn

TYPE_MAP = {'Gate soru': 'binary', 'Tek seçim': 'single', 'Çok seçim': 'multi',
            'Sayısal': 'numerical', 'İkili': 'binary'}
TYPE_RE = re.compile(r'^(Gate soru|Tek seçim|Çok seçim|Sayısal|İkili)\s*(?:—|→)\s*(.*)$')
OPT_LETTER_RE = re.compile(r'^•?\s*([A-F])\.\s*(.*?)\s*(?:→\s*([+-]?\d+)?\s*(?:pt)?\s*|\s+(\+\d+|-\d+|\d+(?=\s*pt))\s*(?:pt)?\s*)$')
OPT_ARROW_RE = re.compile(r'^•?\s*(.*?)\s*→\s*([+-]?\d+)?\s*(?:pt)?\s*$')
OPT_BULLET_PT_RE = re.compile(r'^•\s*(.*?)\s+(\+\d+|-\d+|\d+(?=\s*pt))\s*(?:pt)?\s*$')

def ptext(p):
    return ''.join(x.text or '' for x in p.iter(qn('w:t')))

def norm(s):
    return re.sub(r'\s+', ' ', s.replace('\u00a0', ' ')).strip()

def cell_items(tc):
    """Yield ('p', text) / ('tbl', element) in order for a table cell."""
    for el in tc.iterchildren():
        if el.tag == qn('w:p'):
            t = norm(ptext(el))
            if t:
                yield ('p', t)
        elif el.tag == qn('w:tbl'):
            yield ('tbl', el)

def rows(tbl):
    return [tr.findall(qn('w:tc')) for tr in tbl.findall(qn('w:tr'))]

def cell_text_lines(tc):
    return [t for k, t in cell_items(tc) if k == 'p']

def parse_option(line):
    """Return (text, score) or None."""
    m = OPT_LETTER_RE.match(line)
    if m:
        sc = m.group(3) if m.group(3) is not None else m.group(4)
        return (norm(m.group(2)), int(sc) if sc else 0, m.group(1))
    m = OPT_BULLET_PT_RE.match(line)
    if m:
        return (norm(m.group(1)), int(m.group(2)), None)
    if '→' in line:
        m = OPT_ARROW_RE.match(line)
        if m:
            return (norm(m.group(1)), int(m.group(2)) if m.group(2) else 0, None)
    return None

def parse_threshold_table(tbl):
    out = []
    for r in rows(tbl)[1:]:
        cells = [' '.join(cell_text_lines(tc)) for tc in r]
        if len(cells) >= 2 and cells[0]:
            try:
                out.append({'range': cells[0], 'score': int(cells[1] or 0)})
            except ValueError:
                out.append({'range': cells[0], 'score_raw': cells[1]})
    return out

def parse_question_lines(items):
    """Parse a sequence of ('p',text)/('tbl',el) describing one question."""
    q = {'type': None, 'text': None, 'options': [], 'thresholds': [], 'notes': [],
         'conditionals': [], 'branches': [], 'binary_options': None}
    expect_thresholds = False
    expect_branch = False
    for kind, val in items:
        if kind == 'p':
            line = val
            if q['text'] is None:
                m = TYPE_RE.match(line)
                if m:
                    q['type'] = TYPE_MAP[m.group(1)]
                    q['raw_type'] = m.group(1)
                    q['text'] = norm(m.group(2))
                    continue
            if line.startswith('Seçenekler:'):
                parts = [norm(x) for x in line[len('Seçenekler:'):].split('|')]
                q['binary_options'] = parts
                continue
            if line.startswith('Puanlama eşikleri'):
                expect_thresholds = True; continue
            if line.startswith('Dallanma mantığı'):
                expect_branch = True; continue
            if re.match(r'^(Giriş birimi|Birim|Toplam max|Not:|📎)', line):
                q['notes'].append(line); continue
            opt = parse_option(line)
            if opt and q['text'] is not None:
                q['options'].append({'text': opt[0], 'score': opt[1], 'letter': opt[2]})
                continue
            if line.startswith('•') and q['text'] is not None:
                q['options'].append({'text': norm(line.lstrip('•')), 'score': None, 'letter': None})
                continue
            q['notes'].append(line)
        else:  # nested table
            r = rows(val)
            first = cell_text_lines(r[0][0]) if r and r[0] else []
            if first and first[0] == '↳':
                q['conditionals'].append(parse_conditional(val))
            elif first and first[0].startswith('Cevap'):
                q['branches'] = parse_branch_table(val)
            elif first and (first[0].startswith('Aralık') or expect_thresholds):
                q['thresholds'] = parse_threshold_table(val)
            else:
                q['notes'].append('[table] ' + ' | '.join(' '.join(cell_text_lines(tc)) for row in r for tc in row))
            expect_thresholds = expect_branch = False
    return q

def parse_conditional(tbl):
    r = rows(tbl)
    items = list(cell_items(r[0][1]))
    cond = None
    if items and items[0][0] == 'p' and items[0][1].startswith('Koşullu soru'):
        cond = items[0][1]
        items = items[1:]
    q = parse_question_lines(items)
    q['condition'] = cond
    return q

def parse_branch_table(tbl):
    out = []
    for r in rows(tbl)[1:]:
        ans = ' '.join(cell_text_lines(r[0])).strip('"')
        items = list(cell_items(r[1]))
        sub = parse_question_lines(items)
        out.append({'answer': ans, 'question': sub,
                    'raw': [t for k, t in items if k == 'p']})
    return out

def parse(path):
    d = docx.Document(path)
    body = list(d.element.body.iterchildren())
    criteria = []
    sectors = []
    cur = None
    cur_sector_name = None
    last_sector_q = None
    for el in body:
        if el.tag == qn('w:p'):
            t = norm(ptext(el))
            if not t:
                continue
            m = re.match(r'^Sektör Modülü — (.+)$', t)
            if m:
                cur_sector_name = m.group(1); cur = None; last_sector_q = None
                continue
            if last_sector_q is not None:
                # sector option / note paragraphs
                last_sector_q['_items'].append(('p', t))
            continue
        if el.tag != qn('w:tbl'):
            continue
        r = rows(el)
        if not r:
            continue
        c0 = cell_text_lines(r[0][0])
        ncell = len(r[0])
        # Core criterion header: [code][title, gri][mandatory][pts]
        if len(r) == 1 and ncell in (4, 5) and c0 and re.match(r'^(G|E|S|EC)\d+$', c0[0]):
            t1 = cell_text_lines(r[0][1])
            off = ncell - 4
            cur = {'code': c0[0], 'title': t1[0] if t1 else '', 'gri': ' '.join(t1[1:]),
                   'cluster': ' '.join(cell_text_lines(r[0][2])) if off else '',
                   'mandatory': ' '.join(cell_text_lines(r[0][2 + off])),
                   'pts': ' '.join(cell_text_lines(r[0][3 + off])), 'questions': []}
            criteria.append(cur); last_sector_q = None
            continue
        # Core layer table
        if cur is not None and c0 and c0[0] in ('GATE', 'P', 'I', 'M', 'R') and ncell in (2, 3):
            q = parse_question_lines(list(cell_items(r[0][1])))
            q['layer'] = c0[0]
            q['layer_meta'] = c0[1:]
            if ncell == 3:
                q['routing'] = ' '.join(cell_text_lines(r[0][2]))
            cur['questions'].append(q)
            continue
        # Sector question header: [n][code][text, topic][type][mandatory][pts]
        if cur_sector_name and ncell == 6 and len(cell_text_lines(r[0][1])) and re.match(r'^[A-Z]+-\d+$', cell_text_lines(r[0][1])[0]):
            t2 = cell_text_lines(r[0][2])
            q = {'sector': cur_sector_name, 'num': c0[0], 'code': cell_text_lines(r[0][1])[0],
                 'text_full': t2[0], 'topic': ' '.join(t2[1:]),
                 'raw_type': ' '.join(cell_text_lines(r[0][3])),
                 'mandatory': ' '.join(cell_text_lines(r[0][4])),
                 'pts': ' '.join(cell_text_lines(r[0][5])), '_items': []}
            sectors.append(q); last_sector_q = q
            continue
        if last_sector_q is not None:
            last_sector_q['_items'].append(('tbl', el))
            continue
    # finalize sectors
    stype = {'Tek seçim': 'single', 'Çok seçim': 'multi', 'Sayısal': 'numerical', 'İkili': 'binary'}
    for q in sectors:
        items = q.pop('_items')
        typ = stype.get(q['raw_type'], q['raw_type'])
        parsed = parse_question_lines([('p', f"{q['raw_type']} — {q['text_full']}")] + items)
        parsed['type'] = typ
        q.update({k: v for k, v in parsed.items() if k not in ('text',)})
        q['text'] = q.pop('text_full')
    return criteria, sectors
