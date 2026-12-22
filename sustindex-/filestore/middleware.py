from django.contrib import messages
from django.shortcuts import redirect

from .storage import StorageFull


class StorageFullMiddleware:
    """In the Django admin, show a refused upload as a message instead of an error page."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_exception(self, request, exception):
        if isinstance(exception, StorageFull):
            messages.error(request, exception.detail)
            return redirect(request.get_full_path())
