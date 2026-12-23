'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { userAPI } from '@/lib/api';
import { expireSession } from '@/lib/session';
import AppNav from '@/components/AppNav';
import ConfirmDelete from '@/components/ConfirmDelete';
import { useLang } from '@/lib/i18n';
import { serverMessage } from '@/lib/server-messages';
import { Icon } from '@/components/shared';
import { emitDataChange } from '@/lib/events';
import logger from '@/lib/logger';
import { NAME_FIELD } from '@/lib/utils';

export default function ProfilePage() {
  const router = useRouter();
  const { user, isLoading: authLoading, logout, refreshUser } = useAuth();
  const { t, lang } = useLang();
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');

  // ── Profile form ──
  const [isEditing, setIsEditing] = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [saveError,   setSaveError]   = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    company_name: '',
    phone: '',
  });

  // ── Password change form ──
  const [pwForm, setPwForm] = useState({ old_password: '', new_password: '', confirm: '' });
  const [pwSaving,  setPwSaving]  = useState(false);
  const [pwError,   setPwError]   = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);

  // ── Account deletion ──
  const [deleting,     setDeleting]     = useState(false);
  const [confirmation, setConfirmation] = useState('');   // the password, or the username of an account without one

  // ── Timer refs — cleared on unmount to prevent setState-on-unmounted-component ──
  const pwSuccessTimer   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSuccessTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pwSuccessTimer.current)   clearTimeout(pwSuccessTimer.current);
    if (saveSuccessTimer.current) clearTimeout(saveSuccessTimer.current);
  }, []);

  // Fix HIGH #24: split into two effects — auth guard and form hydration are independent concerns.
  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [authLoading, user, router]);

  // Hydrate form whenever the user object changes (e.g. after refreshUser())
  useEffect(() => {
    if (user) {
      setFormData({
        first_name:   user.first_name   || '',
        last_name:    user.last_name    || '',
        email:        user.email        || '',
        company_name: user.company_name || '',
        phone:        user.phone        || '',
      });
    }
  }, [user]);

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: 'var(--ink-3)', letterSpacing: '0.1em' }}>
          {/* Fix R8-A: use shared i18n key — consistent with login, register, surveys, courses */}
          {t('t_loading_auth')}
        </span>
      </div>
    );
  }

  if (!user) return null;

  const handleLogout = () => {
    logout();
    router.push('/login');  // Fix HIGH: use Next.js router, not hard navigation
  };

  const hasPassword = user.has_password !== false;
  const deleteAccount = async () => {
    await userAPI.deleteAccount(hasPassword ? { password: confirmation } : { username: confirmation });
    expireSession('deleted');   // signs out the other tabs too and goes to the login page, which says it is done
  };
  const deleteError = (status?: number) => {
    if (status === 429) return lang === 'tr' ? 'Çok fazla deneme yapıldı. Bir dakika sonra tekrar deneyin.' : 'Too many attempts. Please try again in a minute.';
    if (status !== 400) return '';
    if (hasPassword) return lang === 'tr' ? 'Şifre yanlış.' : 'The password is incorrect.';
    return lang === 'tr' ? 'Kullanıcı adı eşleşmiyor.' : 'The username does not match.';
  };

  const handlePasswordChange = async () => {
    setPwError('');
    setPwSuccess(false);
    if (!pwForm.old_password || !pwForm.new_password) {
      setPwError(lang === 'tr' ? 'Tüm alanlar zorunludur.' : 'All fields are required.');
      return;
    }
    if (pwForm.new_password !== pwForm.confirm) {
      setPwError(lang === 'tr' ? 'Yeni şifreler eşleşmiyor.' : 'New passwords do not match.');
      return;
    }
    if (pwForm.new_password.length < 8) {
      setPwError(lang === 'tr' ? 'Şifre en az 8 karakter olmalıdır.' : 'Password must be at least 8 characters.');
      return;
    }
    setPwSaving(true);
    try {
      await userAPI.changePassword(pwForm.old_password, pwForm.new_password);
      setPwForm({ old_password: '', new_password: '', confirm: '' });
      setPwSuccess(true);
      if (pwSuccessTimer.current) clearTimeout(pwSuccessTimer.current);
      pwSuccessTimer.current = setTimeout(() => setPwSuccess(false), 4000);
    } catch (err: unknown) {
      // L1: narrow err from unknown before property access.
      const e = err as { response?: { data?: { detail?: string | string[] } } };
      setPwError(
        serverMessage(e.response?.data?.detail, lang) ||
        (lang === 'tr' ? 'Şifre değiştirilemedi. Mevcut şifrenizi kontrol edin.' : 'Could not change password. Check your current password.')
      );
    } finally {
      setPwSaving(false);
    }
  };

  const handleCancel = () => {
    if (user) {
      setFormData({
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        email: user.email || '',
        company_name: user.company_name || '',
        phone: user.phone || '',
      });
    }
    setIsEditing(false);
  };

  const handleSave = async () => {
    setSaveError('');
    setSaveSuccess(false);

    // Fix R4-L-04: validate email format client-side before hitting the API.
    // The server validates too, but catching it here gives instant feedback.
    const emailVal = formData.email?.trim() ?? '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailVal && !emailRegex.test(emailVal)) {
      setSaveError(t('profile_email_invalid'));
      return;
    }

    setSaving(true);
    try {
      await userAPI.updateProfile(formData);
      setIsEditing(false);
      setSaveSuccess(true);
      emitDataChange({ source: 'profile' });   // ← live-refresh dashboard greeting
      await refreshUser();
      if (saveSuccessTimer.current) clearTimeout(saveSuccessTimer.current);
      saveSuccessTimer.current = setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      // Fix R4-H-04: environment-gated logger — silent in production
      logger.error('Failed to update profile:', error);
      // Fix R6-06: surface structured API error messages (e.g. {'email': [...]})
      // instead of always showing a generic fallback.
      const errData = (error as { response?: { data?: Record<string, unknown> } }).response?.data;
      const firstMsg = errData && typeof errData === 'object'
        ? Object.values(errData).flat().find((v): v is string => typeof v === 'string')
        : null;
      setSaveError(
        serverMessage(firstMsg, lang) ||
        (lang === 'tr'
          ? 'Profil güncellenemedi. Lütfen tekrar deneyin.'
          : 'Failed to update profile. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const membershipLabel = user.membership_type
    ? user.membership_type.charAt(0).toUpperCase() + user.membership_type.slice(1)
    : 'Standard';

  return (
    <div style={{ background: 'var(--cream)', minHeight: '100vh' }}>
      <AppNav />

      <main className="wrap" style={{ padding: '36px 32px 80px' }}>

        {/* Page header */}
        <div style={{ marginBottom: 40 }}>
          <Link href="/dashboard" style={{ textDecoration: 'none' }}>
            <span style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 11, color: 'var(--ink-4)', letterSpacing: '0.08em',
              display: 'inline-flex', alignItems: 'center', gap: 6,
              cursor: 'pointer',
            }}>
              ← {lang === 'tr' ? 'Panele Dön' : 'Back to Dashboard'}
            </span>
          </Link>
          <h1 style={{ fontSize: 36, fontWeight: 400, letterSpacing: '-0.025em', lineHeight: 1.05, marginTop: 14, marginBottom: 6 }}>
            {lang === 'tr' ? 'Hesap ' : 'Account '}
            <em style={{ fontStyle: 'italic', color: 'var(--olive-deep)', fontWeight: 500 }}>
              {lang === 'tr' ? 'Ayarları' : 'Settings'}
            </em>
          </h1>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.6 }}>
            {lang === 'tr'
              ? 'Profil bilgilerinizi ve güvenlik tercihlerinizi yönetin.'
              : 'Manage your profile information and security preferences.'}
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 32, alignItems: 'start' }}>

          {/* Sidebar tabs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {(['profile', 'security'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  textAlign: 'left',
                  padding: '10px 14px',
                  border: 'none',
                  background: activeTab === tab ? 'var(--ink)' : 'transparent',
                  color: activeTab === tab ? 'var(--cream)' : 'var(--ink-3)',
                  fontFamily: "'IBM Plex Sans', sans-serif",
                  fontWeight: 500,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  letterSpacing: '0.01em',
                  transition: 'background 0.15s',
                }}
              >
                {tab === 'profile'
                  ? (lang === 'tr' ? 'Profil Bilgileri' : 'Profile Information')
                  : (lang === 'tr' ? 'Güvenlik' : 'Security')}
              </button>
            ))}

            {/* User card */}
            <div style={{
              marginTop: 24,
              padding: 16,
              background: 'var(--paper)',
              border: '1px solid var(--line)',
            }}>
              <div style={{
                width: 40, height: 40,
                background: 'var(--olive-pale)',
                border: '1px solid var(--line)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                marginBottom: 10,
                fontFamily: "'IBM Plex Sans', sans-serif",
                fontWeight: 600,
                fontSize: 16,
                color: 'var(--olive-deep)',
              }}>
                {(user.first_name?.[0] || user.username?.[0] || '?').toUpperCase()}
              </div>
              <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 2, overflowWrap: 'anywhere' }}>
                {user.first_name && user.last_name
                  ? `${user.first_name} ${user.last_name}`
                  : user.username}
              </p>
              <p style={{ fontSize: 11, color: 'var(--ink-4)', marginBottom: 10, overflowWrap: 'anywhere' }}>{user.email}</p>
              <span style={{
                display: 'inline-block',
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 9, letterSpacing: '0.1em',
                textTransform: 'uppercase',
                padding: '3px 8px',
                background: 'var(--olive-pale)',
                color: 'var(--olive-deep)',
                border: '1px solid var(--olive)',
              }}>
                {membershipLabel}
              </span>
            </div>
          </div>

          {/* Main panel */}
          <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: 32 }}>

            {activeTab === 'profile' ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28, paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
                  <h2 style={{ fontSize: 17, fontWeight: 500, letterSpacing: '-0.01em' }}>
                    {lang === 'tr' ? 'Profil Bilgileri' : 'Profile Information'}
                  </h2>
                  {!isEditing && (
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => setIsEditing(true)}
                    >
                      {lang === 'tr' ? 'Düzenle' : 'Edit'}
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>

                  {/* Username — read-only */}
                  <div className="field">
                    <label style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Kullanıcı Adı' : 'Username'}
                    </label>
                    <div style={{
                      padding: '10px 14px',
                      background: 'var(--cream-deep)',
                      border: '1px solid var(--line)',
                      fontSize: 13.5,
                      color: 'var(--ink-3)',
                      fontFamily: "'IBM Plex Mono', monospace", overflowWrap: 'anywhere',
                    }}>
                      {user.username}
                      <span style={{ fontSize: 10, marginLeft: 8, color: 'var(--ink-4)' }}>
                        ({lang === 'tr' ? 'değiştirilemez' : 'cannot change'})
                      </span>
                    </div>
                  </div>

                  {/* Email */}
                  <div className="field">
                    <label htmlFor="prof-email" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'E-posta' : 'Email'}
                    </label>
                    {isEditing ? (
                      <input id="prof-email" className="input" type="email" name="email" value={formData.email} onChange={handleChange} autoComplete="email" />
                    ) : (
                      <div className="input" style={{ background: 'var(--cream-deep)', color: 'var(--ink-2)' }}>{user.email}</div>
                    )}
                  </div>

                  {/* First name */}
                  <div className="field">
                    <label htmlFor="prof-first" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Ad' : 'First Name'}
                    </label>
                    {isEditing ? (
                      <input id="prof-first" className="input" type="text" name="first_name" value={formData.first_name} onChange={handleChange} autoComplete="given-name" />
                    ) : (
                      <div className="input" style={{ background: 'var(--cream-deep)', color: 'var(--ink-2)' }}>{user.first_name || '—'}</div>
                    )}
                  </div>

                  {/* Last name */}
                  <div className="field">
                    <label htmlFor="prof-last" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Soyad' : 'Last Name'}
                    </label>
                    {isEditing ? (
                      <input id="prof-last" className="input" type="text" name="last_name" value={formData.last_name} onChange={handleChange} autoComplete="family-name" />
                    ) : (
                      <div className="input" style={{ background: 'var(--cream-deep)', color: 'var(--ink-2)' }}>{user.last_name || '—'}</div>
                    )}
                  </div>

                  {/* Company */}
                  <div className="field">
                    <label htmlFor="prof-company" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Şirket' : 'Company'}
                    </label>
                    {isEditing ? (
                      <input id="prof-company" className="input" type="text" name="company_name" value={formData.company_name} onChange={handleChange} autoComplete="organization" />
                    ) : (
                      <div className="input" style={{ background: 'var(--cream-deep)', color: 'var(--ink-2)' }}>{user.company_name || '—'}</div>
                    )}
                  </div>

                  {/* Phone */}
                  <div className="field">
                    <label htmlFor="prof-phone" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Telefon' : 'Phone'}
                    </label>
                    {isEditing ? (
                      <input id="prof-phone" className="input" type="tel" name="phone" value={formData.phone} onChange={handleChange} autoComplete="tel" />
                    ) : (
                      <div className="input" style={{ background: 'var(--cream-deep)', color: 'var(--ink-2)' }}>{user.phone || '—'}</div>
                    )}
                  </div>

                  {/* Membership */}
                  <div className="field" style={{ gridColumn: '1 / -1' }}>
                    <label style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                      {lang === 'tr' ? 'Üyelik Tipi' : 'Membership Type'}
                    </label>
                    <div style={{
                      display: 'inline-flex', alignItems: 'center', gap: 8,
                      padding: '8px 14px',
                      background: 'var(--olive-pale)',
                      border: '1px solid var(--olive)',
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: 11, letterSpacing: '0.08em',
                      color: 'var(--olive-deep)',
                      textTransform: 'uppercase',
                    }}>
                      <Icon.check /> {membershipLabel}
                    </div>
                  </div>
                </div>

                {/* Feedback banners */}
                {saveSuccess && (
                  <div style={{ marginTop: 20, padding: '10px 16px', background: 'var(--olive-wash)', border: '1px solid var(--olive)', fontSize: 12.5, color: 'var(--olive-deep)' }}>
                    {lang === 'tr' ? '✓  Profil başarıyla güncellendi.' : '✓  Profile updated successfully.'}
                  </div>
                )}
                {saveError && (
                  <div style={{ marginTop: 20, padding: '10px 16px', background: '#FFF5F3', border: '1px solid var(--danger)', fontSize: 12.5, color: 'var(--danger)' }}>
                    {saveError}
                  </div>
                )}

                {/* Action buttons */}
                {isEditing && (
                  <div style={{ display: 'flex', gap: 10, marginTop: 28, paddingTop: 20, borderTop: '1px solid var(--line)' }}>
                    <button
                      className="btn btn-primary"
                      onClick={handleSave}
                      disabled={saving}
                    >
                      {saving
                        ? (lang === 'tr' ? 'Kaydediliyor…' : 'Saving…')
                        : (lang === 'tr' ? 'Değişiklikleri Kaydet' : 'Save Changes')}
                    </button>
                    <button
                      className="btn btn-outline"
                      onClick={handleCancel}
                      disabled={saving}
                    >
                      {lang === 'tr' ? 'İptal' : 'Cancel'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={{ marginBottom: 28, paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
                  <h2 style={{ fontSize: 17, fontWeight: 500, letterSpacing: '-0.01em' }}>
                    {lang === 'tr' ? 'Güvenlik' : 'Security'}
                  </h2>
                </div>

                {/* ── Password change form ── */}
                <div style={{ marginBottom: 36 }}>
                  <p style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 18 }}>
                    {lang === 'tr' ? 'Şifre Değiştir' : 'Change Password'}
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 400 }}>
                    {/* Old password */}
                    <div className="field">
                      <label htmlFor="sec-pw-old" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                        {lang === 'tr' ? 'Mevcut Şifre' : 'Current Password'}
                      </label>
                      <input
                        id="sec-pw-old"
                        className="input"
                        type="password"
                        placeholder="••••••••"
                        value={pwForm.old_password}
                        onChange={(e) => setPwForm({ ...pwForm, old_password: e.target.value })}
                        autoComplete="current-password"
                      />
                    </div>
                    {/* New password */}
                    <div className="field">
                      <label htmlFor="sec-pw-new" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                        {lang === 'tr' ? 'Yeni Şifre' : 'New Password'}
                      </label>
                      <input
                        id="sec-pw-new"
                        className="input"
                        type="password"
                        placeholder="••••••••"
                        value={pwForm.new_password}
                        onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                        autoComplete="new-password"
                      />
                    </div>
                    {/* Confirm */}
                    <div className="field">
                      <label htmlFor="sec-pw-confirm" style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6, display: 'block' }}>
                        {lang === 'tr' ? 'Şifreyi Onayla' : 'Confirm New Password'}
                      </label>
                      <input
                        id="sec-pw-confirm"
                        className="input"
                        type="password"
                        placeholder="••••••••"
                        value={pwForm.confirm}
                        onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
                        autoComplete="new-password"
                      />
                    </div>
                  </div>

                  {/* Feedback */}
                  {pwError && (
                    <div style={{ marginTop: 14, padding: '10px 14px', background: '#FFF5F3', border: '1px solid var(--danger)', fontSize: 12.5, color: 'var(--danger)', maxWidth: 400 }}>
                      {pwError}
                    </div>
                  )}
                  {pwSuccess && (
                    <div style={{ marginTop: 14, padding: '10px 14px', background: 'var(--olive-wash)', border: '1px solid var(--olive)', fontSize: 12.5, color: 'var(--olive-deep)', maxWidth: 400 }}>
                      {lang === 'tr' ? '✓  Şifre başarıyla değiştirildi.' : '✓  Password changed successfully.'}
                    </div>
                  )}

                  <button
                    className="btn btn-primary"
                    onClick={handlePasswordChange}
                    disabled={pwSaving}
                    style={{ marginTop: 20, opacity: pwSaving ? 0.6 : 1 }}
                  >
                    {pwSaving
                      ? (lang === 'tr' ? 'Değiştiriliyor…' : 'Changing…')
                      : (lang === 'tr' ? 'Şifreyi Değiştir' : 'Change Password')}
                  </button>
                </div>

                {/* Divider */}
                <div style={{ borderTop: '1px solid var(--line)', paddingTop: 28 }}>
                  <p style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                    {lang === 'tr' ? 'Hesap İşlemleri' : 'Account Actions'}
                  </p>
                  <button
                    onClick={handleLogout}
                    style={{
                      padding: '10px 20px',
                      border: '1px solid var(--danger)',
                      background: 'transparent',
                      color: 'var(--danger)',
                      fontFamily: "'IBM Plex Sans', sans-serif",
                      fontWeight: 500,
                      fontSize: 12.5,
                      cursor: 'pointer',
                      letterSpacing: '0.01em',
                      display: 'inline-flex', alignItems: 'center', gap: 8,
                      transition: 'background 0.15s, color 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--danger)';
                      e.currentTarget.style.color = 'var(--cream)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = 'var(--danger)';
                    }}
                  >
                    {/* Fix L-07: relabelled from "Logout from All Devices" — there is no
                        server-side "revoke all sessions" endpoint, so the old label was
                        misleading.  This only blacklists the current refresh token and
                        clears local storage on this device. */}
                    {lang === 'tr' ? 'Bu Cihazdan Çıkış Yap' : 'Log Out of This Device'}
                  </button>
                </div>

                {/* ── Delete account ── */}
                <div style={{ borderTop: '1px solid var(--line)', marginTop: 28, paddingTop: 28 }}>
                  <p style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>
                    {lang === 'tr' ? 'Hesabı Sil' : 'Delete Account'}
                  </p>
                  <p style={{ maxWidth: 520, marginBottom: 16, fontSize: 13, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                    {user.is_staff
                      ? (lang === 'tr'
                        ? 'Ekip hesapları buradan silinemez. Yönetim panelinden silinir.'
                        : 'Staff accounts cannot be deleted here. They are deleted in the admin panel.')
                      : (lang === 'tr'
                        ? 'Hesabınız ve içindeki her şey kalıcı olarak silinir.'
                        : 'Your account and everything in it is deleted permanently.')}
                  </p>
                  {!user.is_staff && (
                    <button type="button" className="btn btn-remove" onClick={() => { setConfirmation(''); setDeleting(true); }}>
                      {lang === 'tr' ? 'Hesabımı Sil' : 'Delete My Account'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {deleting && (
        <ConfirmDelete
          title={lang === 'tr' ? 'Hesabınız silinsin mi?' : 'Delete your account?'}
          item={[user.username, user.email].filter(Boolean).join(' · ')}
          field={(
            <label className="cd-field">
              {hasPassword
                ? (lang === 'tr' ? 'Onaylamak için şifrenizi yazın' : 'Type your password to confirm')
                : (lang === 'tr' ? `Onaylamak için kullanıcı adınızı yazın: ${user.username}` : `Type your username to confirm: ${user.username}`)}
              <input
                type={hasPassword ? 'password' : 'text'}
                autoComplete={hasPassword ? 'current-password' : 'off'}
                {...NAME_FIELD}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </label>
          )}
          ready={confirmation !== ''}
          errorText={deleteError}
          onConfirm={deleteAccount}
          onClose={() => setDeleting(false)}
        >
          <p>
            {lang === 'tr'
              ? 'Hesap ve şirket bilgileriniz, değerlendirmeleriniz, yüklediğiniz belgeler, eylem planınız ve eğitim kayıtlarınız kalıcı olarak silinir. Bu işlem geri alınamaz.'
              : 'Your account and company details, assessments, uploaded documents, action plan and training records are deleted permanently. This cannot be undone.'}
          </p>
          <p>
            {lang === 'tr'
              ? 'Raporlarınızı saklamak istiyorsanız önce indirin.'
              : 'If you want to keep your reports, download them first.'}
          </p>
        </ConfirmDelete>
      )}
    </div>
  );
}
