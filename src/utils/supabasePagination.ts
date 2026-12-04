export interface PaginatedResult<T> {
  data: T[] | null;
  error: unknown;
  count?: number | null;
}

export type PageFetcher<T> = (from: number, to: number) => Promise<PaginatedResult<T>>;

export interface FetchAllPaginatedOptions {
  pageSize?: number;
  maxTotalRows?: number;
}

/**
 * Fetches every row from a Supabase/PostgREST query regardless of server-side
 * max_rows caps (whether 150, 500, or 1000). Uses exact total counts when
 * available, and probes until an empty page when count is unavailable.
 */
export async function fetchAllPaginated<T>(
  fetchPage: PageFetcher<T>,
  options: FetchAllPaginatedOptions = {},
): Promise<T[]> {
  const pageSize = Math.max(1, options.pageSize ?? 1000);
  const maxTotalRows = Math.max(pageSize, options.maxTotalRows ?? 250_000);

  const allRows: T[] = [];
  const seenIds = new Set<string>();
  let from = 0;

  while (allRows.length < maxTotalRows) {
    const to = from + pageSize - 1;
    const { data, error, count } = await fetchPage(from, to);
    if (error) {
      throw error;
    }

    const rows = Array.isArray(data) ? data : [];
    if (rows.length === 0) {
      break;
    }

    let addedThisPage = 0;
    for (const row of rows) {
      const recordId =
        row && typeof row === "object" && "id" in row && row.id != null
          ? String((row as { id: unknown }).id)
          : "";
      if (recordId) {
        if (seenIds.has(recordId)) continue;
        seenIds.add(recordId);
      }
      allRows.push(row);
      addedThisPage += 1;
    }

    if (addedThisPage === 0) {
      break;
    }

    from += rows.length;

    if (typeof count === "number" && Number.isFinite(count)) {
      if (allRows.length >= count) {
        break;
      }
      continue;
    }

    // Without an exact count header, PostgREST may still cap pageSize down to a
    // configured max_rows (for instance 150 or 500). Probe again until empty
    // unless we clearly received less than typical server page caps.
    if (rows.length < Math.min(pageSize, 50)) {
      break;
    }
  }

  return allRows;
}

/**
 * Splits large arrays into sequential upload chunks so unbounded imports
 * never exceed single HTTP payload or RPC limits.
 */
export function chunkArray<T>(items: readonly T[], chunkSize = 250): T[][] {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  const size = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
