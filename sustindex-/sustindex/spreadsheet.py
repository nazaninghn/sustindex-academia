"""
Exports that are safe to open.

Names, notes and answers are typed by users. In a spreadsheet a text such as =HYPERLINK(...) becomes a formula, and in a
web page <script> runs, on the computer of the staff member who opens the file.
"""
import re
from html import escape

import tablib
from import_export.formats import base_formats

_FORMULA_START = ('=', '+', '-', '@', '\t', '\r', '\n')
_NEGATIVE_NUMBER = re.compile(r'-\d+(\.\d+)?')


def safe_cell(value):
    """The value as a spreadsheet may have it: a text that looks like a formula gets an apostrophe in front."""
    if isinstance(value, str) and value.startswith(_FORMULA_START) and not _NEGATIVE_NUMBER.fullmatch(value):
        return "'" + value
    return value


def _safe_html(value):
    # Spreadsheets open web pages too.
    return escape(safe_cell(value)) if isinstance(value, str) else value


def _with_cells(file_format, clean):
    class SafeFormat(file_format):
        def export_data(self, dataset, **kwargs):
            rows = [[clean(cell) for cell in row] for row in dataset]
            return super().export_data(tablib.Dataset(*rows, headers=dataset.headers), **kwargs)

    SafeFormat.__name__ = SafeFormat.__qualname__ = file_format.__name__
    return SafeFormat


_CLEAN = {
    **{f: safe_cell for f in (base_formats.CSV, base_formats.TSV, base_formats.XLS, base_formats.XLSX, base_formats.ODS)},
    base_formats.HTML: _safe_html,
}

# What the Django admin offers under "Export" (EXPORT_FORMATS in the settings). JSON and YAML are read by programs and
# keep every text exactly as it is, so they are the ones to use for moving data to another installation.
EXPORT_FORMATS = [_with_cells(f, _CLEAN[f]) if f in _CLEAN else f for f in base_formats.DEFAULT_FORMATS]
