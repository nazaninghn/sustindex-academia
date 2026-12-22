/** Helpers for files that are downloaded through the API (see downloadFile in lib/api.ts). */

/** File name from a Content-Disposition header, or '' when it has none.
 *  Django sends names with non-ASCII letters (e.g. Turkish) only in the `filename*` form. */
export function fileNameFrom(header: string | null | undefined): string {
  const encoded = /filename\*=utf-8''([^;]+)/i.exec(header || '');
  if (encoded) {
    try { return decodeURIComponent(encoded[1].trim()); } catch { /* malformed: try the plain form */ }
  }
  return /filename="([^"]+)"/i.exec(header || '')?.[1] ?? '';
}

export function downloadErrorText(status: number | undefined, lang: string): string {
  if (status === 404) {
    return lang === 'tr' ? 'Bu dosya sunucuda bulunamadı.' : 'This file could not be found on the server.';
  }
  return lang === 'tr' ? 'Dosya indirilemedi. Lütfen tekrar deneyin.' : 'The file could not be downloaded. Please try again.';
}
