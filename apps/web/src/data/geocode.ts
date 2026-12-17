/** OpenStreetMap's Nominatim search. Their policy allows light use: search on demand only. */
export const DEFAULT_GEOCODER_URL = 'https://nominatim.openstreetmap.org/search';

export interface Place {
  name: string;
  /** `[west, south, east, north]`. */
  bbox: [number, number, number, number];
}

interface NominatimResult {
  display_name?: string;
  boundingbox?: [string, string, string, string];
}

/** Parse Nominatim results; its bounding box order is south, north, west, east. */
export function parsePlaces(results: unknown): Place[] {
  if (!Array.isArray(results)) return [];
  return (results as NominatimResult[]).flatMap((r) => {
    const box = r.boundingbox?.map(Number);
    if (!r.display_name || !box || box.length !== 4 || box.some((v) => !Number.isFinite(v))) {
      return [];
    }
    const [south, north, west, east] = box as [number, number, number, number];
    return [{ name: r.display_name, bbox: [west, south, east, north] as Place['bbox'] }];
  });
}

export async function searchPlaces(
  query: string,
  options: { endpoint?: string; fetchImpl?: typeof fetch; limit?: number } = {},
): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL(options.endpoint ?? DEFAULT_GEOCODER_URL);
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', String(options.limit ?? 5));
  const response = await (options.fetchImpl ?? fetch)(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Place search failed (HTTP ${response.status})`);
  return parsePlaces(await response.json());
}
