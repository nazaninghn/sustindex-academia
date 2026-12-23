// Which evidence files can be added, and what the user reads when one is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCEPTED_FILES, aboutFile, fileProblem, uploadProblem } from '../lib/upload-files.ts';

const MB = 1024 * 1024;
const refused = (status, data) => ({ response: { status, data } });

test('the promised kinds of file can be added, up to 10 MB', () => {
  for (const name of ['a.pdf', 'A.PDF', 'rapor.v2.docx', 'eski.doc', 'eski.xls', 'yeni.xlsx', 'r.png', 'r.JPG', 'r.jpeg']) {
    assert.equal(fileProblem({ name, size: 10 * MB }, 'tr'), '', name);
    assert.ok(ACCEPTED_FILES.split(',').includes(name.slice(name.lastIndexOf('.')).toLowerCase()), name);
  }
  assert.equal(fileProblem({ name: `${'ş'.repeat(251)}.pdf`, size: 1 }, 'tr'), '');
});

test('others are refused at once, with the reason', () => {
  for (const name of ['program.exe', 'rapor.pdf.exe', 'pdf', 'klasör', '.']) {
    assert.match(fileProblem({ name, size: 5 }, 'tr'), /PDF, Word, Excel veya resim dosyası değil/, name);
    assert.match(fileProblem({ name, size: 5 }, 'en'), /not a PDF, Word, Excel or image file/, name);
  }
  assert.equal(fileProblem({ name: 'a.pdf', size: 0 }, 'tr'), 'Dosya boş.');
  assert.equal(fileProblem({ name: 'a.pdf', size: 10 * MB + 1 }, 'tr'), 'Dosya 10 MB sınırını aşıyor.');
  assert.equal(fileProblem({ name: 'a.pdf', size: 10 * MB + 1 }, 'en'), 'File too large. Maximum size is 10 MB.');
});

test('the reason the server gives is shown in the language of the page', () => {
  const notADocument = 'This is not a PDF, Word, Excel or image file.';
  assert.equal(uploadProblem(refused(400, { file: notADocument }), 'tr'), 'Bu bir PDF, Word, Excel veya resim dosyası değil.');
  assert.equal(uploadProblem(refused(400, { file: [notADocument] }), 'en'), notADocument);
  assert.equal(uploadProblem(refused(507, { detail: 'The file storage is full. Please contact the site administrator.' }), 'tr'),
    'Dosya alanı dolu. Lütfen site yöneticisine bildirin.');
  assert.equal(uploadProblem(refused(400, { file: ['Gönderilen dosya boş.'] }), 'tr'), 'Gönderilen dosya boş.');
});

test('there is a reason when the server gives none, too', () => {
  for (const error of [refused(502, '<html>Bad gateway</html>'), refused(500, undefined), refused(500, {})]) {
    assert.match(uploadProblem(error, 'tr'), /^Sunucu dosyayı kaydedemedi \(hata 50[02]\)\.$/);
  }
  for (const error of [new Error('Network Error'), undefined, null]) {
    assert.match(uploadProblem(error, 'tr'), /^Sunucuya ulaşılamadı\./);
    assert.match(uploadProblem(error, 'en'), /could not be reached/);
  }
  assert.equal(aboutFile('a.pdf', 'Dosya boş.'), '“a.pdf”: Dosya boş.');
});
