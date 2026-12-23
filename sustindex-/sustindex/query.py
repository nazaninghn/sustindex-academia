from rest_framework.exceptions import ValidationError


def number_param(request, name):
    """The id given as ?name=…, or None without one. Anything but a number is the sender's mistake (400)."""
    value = request.query_params.get(name)
    if not value:
        return None
    try:
        return int(value)
    except ValueError:
        raise ValidationError({name: 'A valid number is required.'})
