// The addresses search engines get: one per language for the public pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { addressIn, hasTwoLanguages, isTurkishAddress, plainPath, PUBLIC_PAGES, TWO_LANGUAGE_PAGES } from '../lib/site-paths.ts';
import { isProtectedPath } from '../lib/auth-paths.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the address of a page in the other language', () => {
  for (const [en, tr] of [
    ['/', '/tr'], ['/about', '/tr/about'], ['/#methodology', '/tr#methodology'],
    ['/?utm_source=mail', '/tr?utm_source=mail'], ['/about?a=/x#story', '/tr/about?a=/x#story'],
  ]) {
    for (const from of [en, tr]) {
      assert.equal(addressIn('tr', from), tr);
      assert.equal(addressIn('en', from), en);
    }
  }
});

test('a page with one address keeps it in both languages', () => {
  for (const path of ['/login', '/register?x=1', '/dashboard', '/results/12', '/tr/login', '/trees', '/tr/xyz', '/about/x', '', '#top']) {
    assert.equal(addressIn('tr', path), path);
    assert.equal(addressIn('en', path), path);
    assert.equal(hasTwoLanguages(path), false, path);
    assert.equal(isTurkishAddress(path), false, path);
  }
});

test('the language of an address', () => {
  assert.deepEqual(['/', '/about', '/tr', '/tr/about'].map(isTurkishAddress), [false, false, true, true]);
  assert.deepEqual(['/', '/about', '/tr', '/tr/about'].map(plainPath), ['/', '/about', '/', '/about']);
});

test('every Turkish address has a page, and every page under app/tr is known', () => {
  const pages = readdirSync(new URL('../app/tr', import.meta.url), { recursive: true }).map(String)
    .filter((file) => file.endsWith('page.tsx')).map((file) => plainPath('/tr/' + file.replace(/\/?page\.tsx$/, '').replace(/^$/, '')).replace(/^\/tr\/$/, '/'));
  assert.deepEqual(pages.sort(), [...TWO_LANGUAGE_PAGES].sort());
  for (const page of TWO_LANGUAGE_PAGES) {
    const file = (page === '/' ? '' : page) + '/page.tsx';
    assert.match(read('app/tr' + file), new RegExp(`pageMetadata\\('${page}', 'tr'\\)`));
    assert.ok(existsSync(new URL('../app' + file, import.meta.url)), file);
  }
});

test('search engines are only sent to pages that open without an account', () => {
  for (const page of PUBLIC_PAGES) assert.equal(isProtectedPath(page), false, page);
  // The menus must not send a Turkish reader back to the English address.
  for (const file of ['components/SiteNav.tsx', 'components/SiteFooter.tsx', 'app/LandingPage.tsx', 'app/about/page.tsx']) {
    assert.doesNotMatch(read(file), /href="\/(about|#[a-z]+)?"|href: '\/(about|#[a-z]+)?'|, +'\/(#[a-z]+)?'\]/, file);
  }
});

test('the form of the login and register pages is not in the page the server sends', () => {
  // Submitted before the page works, a form would put the password into the address.
  for (const file of ['app/login/page.tsx', 'app/register/page.tsx']) {
    assert.match(read(file), /\{authLoading \? <FormLoading [^>]+\/> : \(/, file);
  }
});
