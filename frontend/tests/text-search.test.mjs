// Search boxes in "Belgeler" and "Geçmiş": Turkish letters must be found in upper and lower case (lib/text-search.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesSearch, searchKey } from '../lib/text-search.ts';

test('dotted and dotless i are found whichever case is typed', () => {
  for (const [typed, title] of [
    ['iklim', 'İklim Politikası.pdf'], ['İKLİM', 'iklim.pdf'], ['IKLIM', 'İklim Politikası.pdf'],
    ['ısı', 'Isı Raporu.pdf'], ['ISI', 'ısı.pdf'], ['ısı', 'ISI RAPORU.pdf'],
    ['etik', 'ETİK KURALLARI.pdf'], ['ilk', 'İlk Dönem'], ['YÖNETİŞİM', 'Yönetişim'],
  ]) assert.equal(matchesSearch(typed, [title]), true, `${typed} → ${title}`);
});

test('letters typed without accents, and file names in the decomposed form of a Mac, are found', () => {
  assert.equal(matchesSearch('yonetisim', ['Yönetişim Raporu.pdf']), true);
  assert.equal(matchesSearch('yıllık', ['yillik_rapor.pdf']), true);
  assert.equal(matchesSearch('Yönetişim', ['Yönetişim Raporu.pdf'.normalize('NFD')]), true);
  assert.equal(matchesSearch('Yönetişim'.normalize('NFD'), ['YÖNETİŞİM RAPORU.pdf']), true);
});

test('any of the texts may match, other words do not, and an empty search shows everything', () => {
  assert.equal(matchesSearch('g13', ['Belge.pdf', undefined, null, 'G13']), true);
  assert.equal(matchesSearch('su', ['Enerji.pdf'], ['Atık']), false);
  assert.equal(matchesSearch('  ', ['Enerji.pdf']), true);
  assert.equal(matchesSearch(' enerji ', ['Enerji.pdf']), true);
  assert.equal(searchKey(undefined), '');
});

test('in the texts of the site a typed "ı" is not taken for the ending "-isi"', () => {
  const question = 'Çalışan temsilcisi yönetim kurulunda yer alıyor mu?';
  assert.equal(matchesSearch('ısı', ['Belge.pdf'], [question]), false);
  assert.equal(matchesSearch('ısı', ['Belge.pdf'], ['Atık ısı geri kazanımı', null]), true);
  assert.equal(matchesSearch('ısı', ['Belge.pdf'], ['ISI GERİ KAZANIMI']), true);
  assert.equal(matchesSearch('çalışan', ['Belge.pdf'], [question]), true);
  assert.equal(matchesSearch('calisan', ['Belge.pdf'], [question]), true);
  assert.equal(matchesSearch('TEMSİLCİSİ', ['Belge.pdf'], [question]), true);
});
