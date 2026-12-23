// What chats, social networks and search engines get: the address of the site and the preview picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { siteUrl } from '../lib/site-url.ts';

test('the address of the site', () => {
  const vercel = { VERCEL_PROJECT_PRODUCTION_URL: 'example.com' };
  assert.equal(siteUrl(vercel), 'https://example.com');
  assert.equal(siteUrl({ ...vercel, NEXT_PUBLIC_SITE_URL: 'https://www.example.org/' }), 'https://www.example.org');
  // A value for development or a wrong one is not used and does not stop the build.
  for (const wrong of ['http://localhost:3000', 'www.example.org', 'https://', '', undefined]) {
    assert.equal(siteUrl({ ...vercel, NEXT_PUBLIC_SITE_URL: wrong }), 'https://example.com', String(wrong));
    assert.equal(siteUrl({ NEXT_PUBLIC_SITE_URL: wrong }), 'https://sustindex-academia.vercel.app', String(wrong));
  }
});

test('the picture has the size the networks ask for and is small enough for WhatsApp', () => {
  const picture = readFileSync(new URL('../app/opengraph-image.jpg', import.meta.url));
  assert.ok(picture.length < 300 * 1024, `${picture.length} bytes`);
  // The size is in the first SOF segment of a JPEG.
  let at = 2;
  while (picture[at + 1] < 0xc0 || picture[at + 1] > 0xc2) at += 2 + picture.readUInt16BE(at + 2);
  assert.deepEqual([picture.readUInt16BE(at + 7), picture.readUInt16BE(at + 5)], [1200, 630]);
  assert.ok(readFileSync(new URL('../app/opengraph-image.alt.txt', import.meta.url), 'utf8').trim());
});
