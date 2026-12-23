"""Tells from the content of an uploaded file, not from its name, whether it is a document the site accepts."""
import zipfile

# python-magic needs the libmagic library of the system; without it only the type the browser names is checked.
try:
    import magic as _magic
except ImportError:
    _magic = None

WORD = 'application/msword'
WORD_XML = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
EXCEL = 'application/vnd.ms-excel'
EXCEL_XML = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
ALLOWED_CONTENT_TYPES = {
    'application/pdf', WORD, WORD_XML, EXCEL, EXCEL_XML,
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
}

_OLE_START = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'
_ZIP_START = b'PK\x03\x04'


def _office_type(file):
    """
    The type of a Word or Excel file, or None.

    Both are containers, and what is in them is listed anywhere in the file: libmagic calls every .doc and .xls, and an
    .xlsx written by a program, just "OLE storage" or "zip" when it sees only the beginning.
    """
    file.seek(0)
    start = file.read(len(_OLE_START))
    file.seek(0)
    if start.startswith(_ZIP_START):
        try:
            names = zipfile.ZipFile(file).namelist()
        except (zipfile.BadZipFile, ValueError, NotImplementedError):
            return None
        return WORD_XML if 'word/document.xml' in names else EXCEL_XML if 'xl/workbook.xml' in names else None
    if start == _OLE_START:
        content = file.read()
        for stream, content_type in (('WordDocument', WORD), ('Workbook', EXCEL), ('Book', EXCEL)):
            if f'{stream}\0'.encode('utf-16-le') in content:
                return content_type
    return None


def is_allowed(file):
    """Whether an uploaded file is a PDF, Word, Excel or image file."""
    detected = file.content_type
    if _magic is not None:
        try:
            file.seek(0)
            detected = _magic.from_buffer(file.read(2048), mime=True)
        except Exception:
            # The package is there but the system library is not: keep the type the browser names.
            pass
    try:
        return detected in ALLOWED_CONTENT_TYPES or _office_type(file) is not None
    finally:
        file.seek(0)
