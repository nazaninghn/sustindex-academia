from django.db.models import BigIntegerField
from rest_framework.exceptions import ValidationError


def number_param(request, name):
    """The id given as ?name=…, or None without one. Anything but a number is the sender's mistake (400)."""
    value = request.query_params.get(name)
    if not value:
        return None
    try:
        number = int(value)
    except ValueError:
        number = None
    if number is None or abs(number) > BigIntegerField.MAX_BIGINT:   # the database cannot look for a larger one
        raise ValidationError({name: 'A valid number is required.'})
    return number
