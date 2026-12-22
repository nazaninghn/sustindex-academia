import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { downloadErrorText, fileNameFrom } from '../lib/download.ts';

test('the file name comes from the header, Turkish letters included', () => {
  assert.equal(fileNameFrom('attachment; filename="politika.pdf"'), 'politika.pdf');
  assert.equal(fileNameFrom("attachment; filename*=utf-8''%C3%87evre_Politikas%C4%B1.pdf"), 'Çevre_Politikası.pdf');
  assert.equal(fileNameFrom("attachment; filename=\"a.pdf\"; filename*=UTF-8''%C5%9F.pdf"), 'ş.pdf');
});

test('a missing or broken header gives no name', () => {
  for (const header of [undefined, null, '', 'attachment']) assert.equal(fileNameFrom(header), '');
  assert.equal(fileNameFrom("attachment; filename=\"a.pdf\"; filename*=utf-8''%E0%A4%A"), 'a.pdf');
});

test('a lost file is told apart from a failed request', () => {
  assert.match(downloadErrorText(404, 'en'), /could not be found/);
  assert.match(downloadErrorText(404, 'tr'), /bulunamadı/);
  assert.match(downloadErrorText(500, 'en'), /try again/);
  assert.match(downloadErrorText(undefined, 'tr'), /tekrar deneyin/);
});

test('no page links straight to the API: such a link carries no login', () => {
  const root = join(import.meta.dirname, '..');
  const sources = ['app', 'components'].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true }).filter((f) => f.endsWith('.tsx')).map((f) => join(root, dir, f)));
  assert.ok(sources.length > 30);
  const linked = sources.filter((f) => /href=\{[^}\n]*(\/api\/v1|download_url|[dD]ownloadPath|AttachmentPath|\.file\b)/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(linked, []);
});
