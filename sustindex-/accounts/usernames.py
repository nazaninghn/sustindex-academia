"""One name, one account: "Elif" and "elif" are the same person.

Phones write the first letter of a field in capitals, so somebody who registered as "elif" came back as
"Elif" and was told the password was wrong; and both names could be registered by two different people.
"""
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend


def accounts_named(username: str):
    """Accounts with this name in any letter case. A Turkish keyboard makes the capital of "i" an "İ"."""
    return get_user_model().objects.filter(username__iexact=username.replace('İ', 'i'))


class AnyCaseUsernameBackend(ModelBackend):
    """Password sign-in that does not depend on the letter case of the name.

    The exact name always wins: accounts made before this rule can differ only in the case, and each
    of them still opens with its own name."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        user_model = get_user_model()
        if username is None:
            username = kwargs.pop(user_model.USERNAME_FIELD, None)
        if username and not user_model.objects.filter(username=username).exists():
            names = accounts_named(username).values_list('username', flat=True)[:2]
            if len(names) == 1:
                username = names[0]
        return super().authenticate(request, username=username, password=password, **kwargs)
