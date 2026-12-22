"""
Keeps uploaded files in the database.

Render empties a service's own filesystem on every deploy and restart, so a file
saved there is lost. The database is permanent and is backed up with the rest.
"""
import logging
from functools import partial
from tempfile import SpooledTemporaryFile
from urllib.parse import urljoin

from django.conf import settings
from django.core.files.base import File
from django.core.files.storage import Storage
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils.encoding import filepath_to_uri
from rest_framework.exceptions import APIException

from .models import StoredChunk, StoredFile

logger = logging.getLogger(__name__)

MB = 1024 * 1024
CHUNK_SIZE = MB


class StorageFull(APIException):
    """No room for the file. The API answers with the text; see also the middleware."""
    status_code = 507
    default_code = 'storage_full'


class DatabaseStorage(Storage):
    def _open(self, name, mode='rb'):
        if mode != 'rb':
            raise ValueError('A stored file can only be read. Save a new file instead.')
        stored = StoredFile.objects.filter(name=name).first()
        if stored is None:
            raise FileNotFoundError(name)
        file = SpooledTemporaryFile(max_size=2 * CHUNK_SIZE)
        for data in stored.chunks.values_list('data', flat=True).iterator(chunk_size=1):
            file.write(data)
        file.seek(0)
        return File(file, name)

    def _save(self, name, content):
        self._require_room(content.size)
        while True:
            try:
                with transaction.atomic():
                    stored = StoredFile.objects.create(name=name, size=content.size)
                    content.seek(0)
                    for position, data in enumerate(iter(partial(content.read, CHUNK_SIZE), b'')):
                        StoredChunk.objects.create(file=stored, position=position, data=data)
                return name
            except IntegrityError:
                # Another upload took the name since it was checked.
                if not self.exists(name):
                    raise
                name = self.get_available_name(name)

    def _require_room(self, size):
        if size > settings.UPLOADS_FILE_LIMIT_MB * MB:
            raise StorageFull(f'File too large. Maximum size is {settings.UPLOADS_FILE_LIMIT_MB} MB.')
        used = StoredFile.objects.aggregate(total=Sum('size'))['total'] or 0
        if used + size > settings.UPLOADS_LIMIT_MB * MB:
            logger.error('Upload refused: %d of %d MB of file storage in use', used // MB, settings.UPLOADS_LIMIT_MB)
            raise StorageFull('The file storage is full. Please contact the site administrator.')

    def exists(self, name):
        return StoredFile.objects.filter(name=name).exists()

    def delete(self, name):
        StoredFile.objects.filter(name=name).delete()

    def size(self, name):
        return self._get(name).size

    def get_created_time(self, name):
        return self._get(name).created_at

    get_modified_time = get_created_time

    def url(self, name):
        # Same address as before. It is not served in production: files are
        # downloaded through the API, which checks who is asking.
        return urljoin(settings.MEDIA_URL, filepath_to_uri(name))

    def _get(self, name):
        try:
            return StoredFile.objects.get(name=name)
        except StoredFile.DoesNotExist:
            raise FileNotFoundError(name) from None
