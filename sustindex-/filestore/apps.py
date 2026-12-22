from functools import partial

from django.apps import AppConfig, apps
from django.db import transaction
from django.db.models import FileField
from django.db.models.signals import post_delete


def file_fields(model):
    return [field for field in model._meta.concrete_fields if isinstance(field, FileField)]


def delete_if_unused(model, field, name):
    # A duplicated questionnaire uses the same file as its original.
    if not model._base_manager.filter(**{field.name: name}).exists():
        field.storage.delete(name)


def delete_files(sender, instance, **kwargs):
    """Django leaves the file behind when a record goes; it would stay for good."""
    for field in file_fields(sender):
        file = getattr(instance, field.name)
        if file:
            transaction.on_commit(partial(delete_if_unused, sender, field, file.name), robust=True)


class FilestoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'filestore'

    def ready(self):
        for model in apps.get_models():
            if file_fields(model):
                post_delete.connect(delete_files, sender=model, dispatch_uid='filestore_delete_files')
