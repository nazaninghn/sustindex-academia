// Messages the backend writes in English only (lib/server-messages.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serverMessage, TRANSLATED_MESSAGES } from '../lib/server-messages.ts';

test('shown in Turkish on the Turkish site, unchanged on the English one', () => {
  assert.equal(serverMessage('Current password is incorrect.', 'tr'), 'Mevcut şifre yanlış.');
  assert.equal(serverMessage('Current password is incorrect.', 'en'), 'Current password is incorrect.');
  assert.equal(serverMessage(['A user with this email already exists.'], 'tr'), 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.');
});

test('other messages stay as they are, and nothing gives an empty string', () => {
  assert.equal(serverMessage(['Bu parola çok kısa.', 'Bu parola çok yaygın.'], 'tr'), 'Bu parola çok kısa. Bu parola çok yaygın.');
  for (const nothing of [undefined, null, '', [], { a: 1 }]) assert.equal(serverMessage(nothing, 'tr'), '');
});

test('the backend still sends exactly these sentences', () => {
  const source = ['accounts/api_views.py', 'accounts/serializers.py', 'questionnaire/api_views.py', 'filestore/storage.py']
    .map((f) => readFileSync(new URL(`../../sustindex-/${f}`, import.meta.url), 'utf8')).join('');
  for (const message of TRANSLATED_MESSAGES) assert.ok(source.includes(message), message);
});
