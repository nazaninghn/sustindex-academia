import logging
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from .throttles import LoginRateThrottle
from rest_framework.permissions import IsAuthenticated, AllowAny, IsAdminUser
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.session_tokens import issue_session_tokens
from django.contrib.auth import get_user_model, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.utils.encoding import force_bytes, force_str

logger = logging.getLogger(__name__)

# Fields a user is allowed to edit through update_me — explicit whitelist prevents
# membership_type, is_staff, is_superuser and other sensitive fields from being changed.
_USER_EDITABLE_FIELDS = {'first_name', 'last_name', 'email', 'company_name', 'phone'}
from .models import CompanyProfile, MembershipHistory
from .serializers import (
    UserSerializer, UserRegistrationSerializer,
    CompanyProfileSerializer, MembershipHistorySerializer
)
from .throttles import DeleteAccountThrottle, RegisterRateThrottle, PasswordResetThrottle

User = get_user_model()


class UserViewSet(viewsets.ModelViewSet):
    # M2: .none() prevents full-table exposure during schema generation /
    # router introspection — actual data is served by get_queryset().
    queryset = User.objects.none()
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    # Fix R (Round 4): non-staff users must not be able to create users via
    # POST /api/v1/users/ (registration goes through the `register` action).
    # Nobody deletes an account with DELETE /users/{id}/: people delete their own
    # with `delete_me`, which asks for the password; staff use the admin panel.
    def get_queryset(self):
        if self.request.user.is_staff:
            return User.objects.all().prefetch_related('profile')   # Fix N
        return User.objects.filter(id=self.request.user.id)

    def create(self, request, *args, **kwargs):
        # Fix R: block direct POST /api/v1/users/ for non-staff.
        if not request.user.is_staff:
            raise PermissionDenied('Use /api/v1/users/register/ to create an account.')
        # Fix #30: use UserRegistrationSerializer for proper validation + password hashing.
        serializer = UserRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        raise PermissionDenied('Use /api/v1/users/delete_me/ for your own account, or the admin panel.')

    @action(detail=False, methods=['get'], permission_classes=[IsAuthenticated])
    def me(self, request):
        serializer = self.get_serializer(request.user)
        # is_staff is exposed for the caller's OWN account only (never through the
        # shared UserSerializer), so the frontend can show the admin console link.
        # It grants nothing: every admin endpoint enforces IsAdminUser server-side.
        # has_password is false for people who only sign in with Google.
        return Response({
            **serializer.data,
            'is_staff': request.user.is_staff,
            'has_password': request.user.has_usable_password(),
        })

    @action(detail=False, methods=['patch'], permission_classes=[IsAuthenticated],
            url_path='update_me')
    def update_me(self, request):
        """Partially update the authenticated user's own profile.

        Only fields in _USER_EDITABLE_FIELDS are accepted — this prevents a user from
        elevating their membership_type, is_staff, or is_superuser via this endpoint.
        Fix R5-M-03: if company_name is being updated, mirror the value to the
        linked CompanyProfile record so both are kept in sync.
        """
        data = {k: v for k, v in request.data.items() if k in _USER_EDITABLE_FIELDS}
        serializer = self.get_serializer(request.user, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        # Sync company_name to CompanyProfile if it was updated and a profile exists.
        # Fix R6-01: use related_name='profile' (not the old default 'companyprofile').
        # Fix R8-D: use a single UPDATE query instead of SELECT + UPDATE.
        # The old pattern (request.user.profile → .save()) fired an extra SELECT
        # for the profile record; .filter().update() collapses that to one query
        # and is also safe when no profile exists (0 rows updated → no-op).
        new_company_name = data.get('company_name')
        if new_company_name is not None:
            CompanyProfile.objects.filter(user=request.user).update(
                company_name=new_company_name
            )

        return Response(serializer.data)

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated],
            url_path='change_password')
    def change_password(self, request):
        """Change the authenticated user's password (requires current password)."""
        # Fix H-03: only strip for the presence check — do NOT strip the value
        # passed to check_password.  Users with passwords that have leading /
        # trailing spaces would otherwise be permanently locked out.
        old_password_raw = request.data.get('old_password', '')
        new_password_raw = request.data.get('new_password', '')

        old_password = old_password_raw  # preserve for check_password
        # Fix R7-03: do NOT strip() new_password before hashing — if a user
        # intentionally includes leading/trailing spaces, stripping them here
        # creates a mismatch with login (which passes the raw value to
        # authenticate()).  Check presence by stripping, but hash the raw value.
        new_password = new_password_raw

        if not old_password_raw.strip() or not new_password.strip():
            return Response(
                {'detail': 'Both old_password and new_password are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not request.user.check_password(old_password):
            return Response(
                {'detail': 'Current password is incorrect.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, request.user)
        except DjangoValidationError as exc:
            return Response(
                {'detail': list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        request.user.set_password(new_password)
        request.user.save(update_fields=['password'])

        # Fix H-4: update the session auth hash so a session-authenticated user
        # is not immediately logged out after changing their own password.
        # (JWT users are unaffected — their tokens are blacklisted below.)
        update_session_auth_hash(request, request.user)

        # Fix H-12: blacklist all existing refresh tokens so a stolen token
        # can't be used to generate new access tokens after a password change.
        # Fix MED-07: use bulk_create(ignore_conflicts=True) instead of a
        # get_or_create loop — reduces N×(SELECT+INSERT) to 1 SELECT + 1 INSERT.
        try:
            from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
            tokens = list(OutstandingToken.objects.filter(user=request.user))
            BlacklistedToken.objects.bulk_create(
                [BlacklistedToken(token=t) for t in tokens],
                ignore_conflicts=True,
            )
        except Exception:
            pass  # token_blacklist app not installed — skip silently

        return Response({'detail': 'Password changed successfully.'})

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated],
            throttle_classes=[DeleteAccountThrottle], url_path='delete_me')
    def delete_me(self, request):
        """
        Delete the authenticated user's own account for good, with everything in it:
        company profile, assessments, documents and their files, action plan, course
        progress, Google link and sign-in tokens.

        Body: {"password": "..."}; {"username": "..."} for an account without a password.
        A wrong one is a 400, not a 401, which the site would take for an ended session.
        """
        if request.user.is_staff or request.user.is_superuser:
            raise PermissionDenied('Staff accounts are deleted in the admin panel.')

        body = request.data if isinstance(request.data, dict) else {}
        if request.user.has_usable_password():
            password = body.get('password')
            if not isinstance(password, str) or not request.user.check_password(password):
                return Response({'detail': 'The password is incorrect.', 'code': 'invalid_password'},
                                status=status.HTTP_400_BAD_REQUEST)
        elif body.get('username') != request.user.username:
            return Response({'detail': 'The username does not match.', 'code': 'invalid_username'},
                            status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            # The lock keeps another tab from saving something new for the account meanwhile.
            user = get_object_or_404(User.objects.select_for_update(), pk=request.user.pk)
            # These rows only lose their link to the user, and each token names the account.
            OutstandingToken.objects.filter(user=user).delete()
            user.delete()
        logger.info('account deleted by its owner: uid=%s', request.user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=['post'], permission_classes=[AllowAny],
            throttle_classes=[PasswordResetThrottle])
    def forgot_password(self, request):
        """
        Step 1 of password reset.
        Send a reset link to the user's email address.

        Always returns HTTP 200 — even when the email is not found — to prevent
        user-enumeration attacks.  The actual email is only sent when a matching
        account exists.
        """
        email = (request.data.get('email') or '').strip().lower()
        if email:
            try:
                user = User.objects.get(email__iexact=email)
            except User.DoesNotExist:
                pass  # Intentional: never reveal whether the email exists
            else:
                uid   = urlsafe_base64_encode(force_bytes(user.pk))
                token = default_token_generator.make_token(user)
                frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')
                reset_link   = f'{frontend_url}/reset-password?uid={uid}&token={token}'

                # Fix H-06: strip newlines from username before embedding it in email
                # to prevent header injection via a crafted username.
                safe_username = user.username.replace('\n', ' ').replace('\r', ' ')
                try:
                    send_mail(
                        subject='Reset your Sustindex password',
                        message=(
                            f'Hello {safe_username},\n\n'
                            f'Click the link below to set a new password.\n'
                            f'This link is valid for 3 days.\n\n'
                            f'{reset_link}\n\n'
                            f'If you did not request this, you can safely ignore this email.'
                        ),
                        from_email=settings.DEFAULT_FROM_EMAIL,
                        recipient_list=[user.email],
                        fail_silently=False,
                    )
                except Exception:
                    # Fix #33: escalate to error so it reaches alerting tools (Sentry etc).
                    # HTTP response stays 200 to prevent user enumeration.
                    logger.error(
                        'forgot_password: failed to send reset email to uid=%s', user.pk,
                        exc_info=True,
                    )

        return Response({'detail': 'If that email is registered, a reset link has been sent.'})

    @action(detail=False, methods=['post'], permission_classes=[AllowAny],
            throttle_classes=[PasswordResetThrottle])
    def reset_password(self, request):
        """
        Step 2 of password reset.
        Validate the uid + token from the email link, then set the new password.
        """
        uid          = (request.data.get('uid')          or '').strip()
        token        = (request.data.get('token')        or '').strip()
        # Fix R7-03: preserve raw value for set_password — consistent with how
        # Django's authenticate() uses the submitted password without stripping.
        new_password = (request.data.get('new_password') or '')

        if not uid or not token or not new_password.strip():
            return Response(
                {'detail': 'uid, token and new_password are all required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Decode uid → user pk
        try:
            pk   = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=pk)
        except (User.DoesNotExist, ValueError, TypeError, OverflowError):
            return Response(
                {'detail': 'Reset link is invalid or has expired.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate the token (time-limited, single-use after password change)
        if not default_token_generator.check_token(user, token):
            return Response(
                {'detail': 'Reset link is invalid or has expired.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate the new password against Django's AUTH_PASSWORD_VALIDATORS
        try:
            validate_password(new_password, user)
        except DjangoValidationError as exc:
            return Response(
                {'detail': list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=['password'])

        # Fix H-05: blacklist all existing refresh tokens so stolen tokens
        # remain invalid even within their 7-day lifetime after a reset.
        # Fix MED-07: use bulk_create(ignore_conflicts=True) instead of a
        # get_or_create loop — reduces N×(SELECT+INSERT) to 1 SELECT + 1 INSERT.
        try:
            from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
            tokens = list(OutstandingToken.objects.filter(user=user))
            BlacklistedToken.objects.bulk_create(
                [BlacklistedToken(token=t) for t in tokens],
                ignore_conflicts=True,
            )
        except Exception:
            pass  # token_blacklist app not installed — skip silently

        return Response({'detail': 'Password has been reset successfully.'})

    @action(detail=False, methods=['post'], permission_classes=[AllowAny],
            throttle_classes=[RegisterRateThrottle])
    def register(self, request):
        serializer = UserRegistrationSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            refresh = issue_session_tokens(user)
            return Response({
                'user': UserSerializer(user).data,
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class GoogleLoginView(APIView):
    """
    POST /api/v1/auth/google/   body: {"code": "<authorization code from Google popup>"}

    Exchanges the code server-side, then signs the user in (creating or linking the
    SustIndex account as needed) and returns the same JWT pair as the password login.
    """
    # No cookie/session auth on this endpoint: it is JWT-based and takes no ambient
    # credentials, so classic cookie CSRF does not apply (login-CSRF is handled by the
    # OAuth `state` check in the browser).  An expired Bearer token must not break sign-in.
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]   # same 5/min per-IP bucket as password login

    def post(self, request):
        from . import google_auth
        body = request.data if isinstance(request.data, dict) else {}
        code = body.get('code')
        if not code or not isinstance(code, str):
            return Response({'detail': 'Missing authorization code.', 'code': 'missing_code'},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            claims = google_auth.exchange_code(code)
            user, created = google_auth.get_or_create_user(claims)
        except google_auth.GoogleAuthError as e:
            # `extra` carries only the user's own Google email + a signed link token
            # for the 409 "link_required" case; nothing else is ever exposed.
            return Response({'detail': e.message, 'code': e.code, **e.extra}, status=e.http_status)

        refresh = issue_session_tokens(user)
        return Response({
            'user': UserSerializer(user).data,
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'created': created,
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class GoogleLinkView(APIView):
    """
    POST /api/v1/auth/google/link/
    body: {"link_token": "...", "password": "<existing SustIndex password>", "confirm": true}

    Completes a "link_required" sign-in: the user proves they own the existing
    SustIndex account with its password and explicitly confirms the link.
    Wrong passwords return HTTP 400 (not 401) so the SPA's 401 refresh/redirect
    interceptor is not triggered.
    """
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]   # shared bucket: this is a password-guessing surface too

    def post(self, request):
        from . import google_auth
        body = request.data if isinstance(request.data, dict) else {}
        try:
            user = google_auth.link_with_password(
                body.get('link_token'), body.get('password'), body.get('confirm'))
        except google_auth.GoogleAuthError as e:
            return Response({'detail': e.message, 'code': e.code}, status=e.http_status)

        refresh = issue_session_tokens(user)
        return Response({
            'user': UserSerializer(user).data,
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'linked': True,
        }, status=status.HTTP_200_OK)


class CompanyProfileViewSet(viewsets.ModelViewSet):
    # M2: .none() prevents full-table exposure during schema generation.
    queryset = CompanyProfile.objects.none()
    serializer_class = CompanyProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_staff:
            return CompanyProfile.objects.select_related('user').all()   # Fix N
        return CompanyProfile.objects.select_related('user').filter(user=self.request.user)

    def perform_create(self, serializer):
        # Fix R5-H-01: CompanyProfile has a OneToOneField to User — a second
        # POST would crash with IntegrityError 500.  Return HTTP 400 instead.
        from django.db import IntegrityError
        try:
            serializer.save(user=self.request.user)
        except IntegrityError:
            from rest_framework.exceptions import ValidationError as DRFVal
            raise DRFVal({'detail': 'A company profile already exists for this user.'})


class MembershipHistoryViewSet(viewsets.ReadOnlyModelViewSet):
    # M2: .none() prevents full-table exposure during schema generation.
    queryset = MembershipHistory.objects.none()
    serializer_class = MembershipHistorySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_staff:
            return MembershipHistory.objects.select_related('user').all()   # Fix N
        return MembershipHistory.objects.select_related('user').filter(user=self.request.user)
