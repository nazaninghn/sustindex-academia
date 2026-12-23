// The language a visitor sees first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { currentLang, startLang } from '../lib/ui-lang.ts';

test('the language chosen on the site wins', () => {
  assert.equal(startLang('en', ['tr-TR', 'tr']), 'en');
  assert.equal(startLang('tr', ['en-US']), 'tr');
});

test('a new visitor gets the first browser language the site has', () => {
  for (const chosen of [null, undefined, '', 'de']) {
    assert.equal(startLang(chosen, ['tr-TR', 'tr', 'en-US', 'en']), 'tr');
    assert.equal(startLang(chosen, ['TR']), 'tr');
    assert.equal(startLang(chosen, ['en-GB', 'tr']), 'en');
    assert.equal(startLang(chosen, ['de-DE', 'tr-TR', 'en']), 'tr');
    assert.equal(startLang(chosen, ['de-DE', 'fr']), 'en');
    assert.equal(startLang(chosen, ['trv', 'enm']), 'en');   // other languages, not Turkish or English
    assert.equal(startLang(chosen, []), 'en');
  }
});

test('English on the server', () => assert.equal(currentLang(), 'en'));
