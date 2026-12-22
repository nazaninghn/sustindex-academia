import os

from django.http import FileResponse, Http404


def file_download(file):
    """Send the file of a FileField under its own name, wherever it is stored."""
    if not file:
        raise Http404
    try:
        content = file.storage.open(file.name, 'rb')
    except OSError:
        raise Http404
    return FileResponse(content, as_attachment=True, filename=os.path.basename(file.name))
