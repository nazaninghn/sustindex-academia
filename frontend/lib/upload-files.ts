/* Evidence files: which ones can be added, and why one was refused. Covered by tests/upload-files.test.mjs. */
import { serverMessage } from './server-messages.ts';

const EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg', 'gif', 'webp'];
const MAX_BYTES = 10 * 1024 * 1024;

/** For the file picker. */
export const ACCEPTED_FILES = EXTENSIONS.map((e) => `.${e}`).join(',');

/** Why a file cannot be added, '' when it can. The server looks into the file as well. */
export function fileProblem(file: { name: string; size: number }, lang: string): string {
  const extension = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] ?? '';
  if (!EXTENSIONS.includes(extension)) return serverMessage('This is not a PDF, Word, Excel or image file.', lang);
  if (file.size === 0) return lang === 'tr' ? 'Dosya boş.' : 'The file is empty.';
  if (file.size > MAX_BYTES) return serverMessage('File too large. Maximum size is 10 MB.', lang);
  return '';
}

/** Why an upload failed, from the error of the request. */
export function uploadProblem(error: unknown, lang: string): string {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  if (!response) {
    return lang === 'tr'
      ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.'
      : 'The server could not be reached. Check your connection and try again.';
  }
  const data = (response.data && typeof response.data === 'object' ? response.data : {}) as Record<string, unknown>;
  return serverMessage(data.file ?? data.detail ?? data.answer ?? data.title, lang)
    || (lang === 'tr' ? `Sunucu dosyayı kaydedemedi (hata ${response.status}).`
                      : `The server could not save the file (error ${response.status}).`);
}

/** One sentence for a list of files: “rapor.xls”: Dosya boş. */
export const aboutFile = (name: string, problem: string) => `“${name}”: ${problem}`;
