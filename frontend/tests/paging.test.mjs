// The document library showed only the 20 newest documents, so an older one could not be deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allPages } from '../lib/paging.ts';

const pagesOf = (rows, size, asked) => async (page) => {
  asked.push(page);
  return {
    count: rows.length,
    next: page * size < rows.length ? `http://x/?page=${page + 1}` : null,
    results: rows.slice((page - 1) * size, page * size),
  };
};

test('every page of a list is read, in order, and none is asked for in vain', async () => {
  const rows = Array.from({ length: 45 }, (_, n) => n);
  for (const [count, pages] of [[45, [1, 2, 3]], [40, [1, 2]], [3, [1]], [0, [1]]]) {
    const asked = [];
    assert.deepEqual(await allPages(pagesOf(rows.slice(0, count), 20, asked)), rows.slice(0, count));
    assert.deepEqual(asked, pages);
  }
});

test('an endpoint without pages is read once', async () => {
  assert.deepEqual(await allPages(async () => [1, 2]), [1, 2]);
});

test('a failed page fails the list: a partial one would look complete', async () => {
  const getPage = async (page) => { if (page === 2) throw new Error('500'); return { results: [1], next: 'x' }; };
  await assert.rejects(allPages(getPage), /500/);
});
