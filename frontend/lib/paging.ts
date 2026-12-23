/** One answer of a list endpoint: a page of rows, or all rows at once when the endpoint has no pages. */
type ListPage<T> = T[] | { results: T[]; next?: string | null };

/** Every row of a list. The API sends lists 20 rows at a time; reading only the first answer hides the rest. */
export async function allPages<T>(getPage: (page: number) => Promise<ListPage<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page += 1) {
    const data = await getPage(page);
    if (Array.isArray(data)) return data;
    rows.push(...data.results);
    if (!data.next) return rows;
  }
}
