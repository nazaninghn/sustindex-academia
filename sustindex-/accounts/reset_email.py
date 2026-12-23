"""The e-mail with the link to set a new password, in the language of the site the user asked from."""
from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from django.utils.translation import get_language

# These backends deliver nothing: they print the message or drop it.
_NOT_SENT = ('console', 'dummy', 'filebased')

_TEXTS = {
    'en': (
        'Reset your Sustindex password',
        'Hello,\n\n'
        'Click the link below to set a new password for your Sustindex account "{username}".\n'
        'The link is valid for {days} days.\n\n'
        '{link}\n\n'
        'If you did not request this, you can safely ignore this email.',
    ),
    'tr': (
        'Sustindex şifrenizi sıfırlayın',
        'Merhaba,\n\n'
        '"{username}" kullanıcı adlı Sustindex hesabınıza yeni bir şifre belirlemek için aşağıdaki bağlantıya tıklayın.\n'
        'Bağlantı {days} gün geçerlidir.\n\n'
        '{link}\n\n'
        'Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın.',
    ),
}


def can_send_email() -> bool:
    """False on a live server on which nobody has set up e-mail, or only half of it (see .env.example)."""
    if settings.DEBUG:
        return True
    if '.smtp.' in settings.EMAIL_BACKEND:
        return bool(settings.EMAIL_HOST_USER and settings.EMAIL_HOST_PASSWORD)
    return not any(f'.{name}.' in settings.EMAIL_BACKEND for name in _NOT_SENT)


def send_reset_email(user) -> None:
    subject, body = _TEXTS['tr' if (get_language() or '').startswith('tr') else 'en']
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    send_mail(
        subject=subject,
        message=body.format(
            username=' '.join(user.username.split()),   # Fix H-06: a name never adds lines of its own
            days=settings.PASSWORD_RESET_TIMEOUT // 86400,
            link=f'{settings.FRONTEND_URL}/reset-password?uid={uid}&token={token}',
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )
