/* Messages the backend writes itself, in English only.
 *
 * Django's own messages (weak password, user name taken) already come in the
 * language of the request; these do not. Covered by tests/server-messages.test.mjs,
 * which also checks that the backend still uses exactly these sentences.
 */

const TR: Record<string, string> = {
  'Current password is incorrect.':            'Mevcut şifre yanlış.',
  'A user with this email already exists.':    'Bu e-posta adresiyle kayıtlı bir hesap zaten var.',
  'Email is required.':                        'E-posta adresi zorunludur.',
  'Passwords do not match.':                   'Şifreler eşleşmiyor.',
  'Reset link is invalid or has expired.':     'Sıfırlama bağlantısı geçersiz veya süresi dolmuş.',
  'This is not a PDF, Word, Excel or image file.':   'Bu bir PDF, Word, Excel veya resim dosyası değil.',
  'File too large. Maximum size is 10 MB.':          'Dosya 10 MB sınırını aşıyor.',
  'The file storage is full. Please contact the site administrator.': 'Dosya alanı dolu. Lütfen site yöneticisine bildirin.',
  'Cannot attach documents to a completed attempt.': 'Tamamlanmış bir değerlendirmeye belge eklenemez.',
};

export const TRANSLATED_MESSAGES = Object.keys(TR);

/** A message (or a list of them) from the API in the UI language; '' when there is none. */
export function serverMessage(message: unknown, lang: string): string {
  const list = (Array.isArray(message) ? message : [message]).filter((m): m is string => typeof m === 'string' && m !== '');
  return list.map((m) => (lang === 'tr' && TR[m]) || m).join(' ');
}
