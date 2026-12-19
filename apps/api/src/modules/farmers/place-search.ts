// Finds villages on OpenStreetMap through Photon, a search-as-you-type service over OSM data. Nominatim's
// usage policy forbids autocomplete, so it is not used. Answers are cached and calls are spaced out to keep
// to Photon's fair-use terms, and a slow or broken answer is an error the caller can fall back from.

import { z } from 'zod';

/** A settlement found on the map, with the names of the areas around it as OpenStreetMap gives them. */
export interface Place {
  key: string;
  name: string;
  /** Candidate district names, most likely first: India maps districts to different OSM fields. */
  areaNames: string[];
  stateName: string | null;
  latitude: number;
  longitude: number;
}

export type PlaceSearch = (q: string) => Promise<Place[]>;

export interface PlaceSearchOptions {
  url: string;
  /** Names our app to the service, as its terms ask. No personal details. */
  userAgent: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Only these OpenStreetMap places can be a farmer's village. Cities and districts are left out. */
export const SETTLEMENT_TYPES = ['village', 'hamlet', 'town'] as const;
export const MIN_GAP_MS = 1000;
export const MAX_WAIT_MS = 3000;
export const TIMEOUT_MS = 4000;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const CACHE_MAX_ENTRIES = 500;
const REQUEST_LIMIT = 20;
const INDIA_BBOX = '68,6,97.5,37.5';

export class PlaceSearchError extends Error {}

const featureSchema = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
  properties: z.object({
    osm_type: z.string(),
    osm_id: z.number(),
    osm_key: z.string(),
    osm_value: z.string(),
    name: z.string().optional(),
    countrycode: z.string().optional(),
    county: z.string().optional(),
    district: z.string().optional(),
    state: z.string().optional(),
  }),
});
const responseSchema = z.object({ features: z.array(z.unknown()) });

function isSettlement(value: string): boolean {
  return (SETTLEMENT_TYPES as readonly string[]).includes(value);
}

// Features that are not settlements in India, or that we can't read, are skipped one by one.
function toPlaces(body: unknown): Place[] {
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new PlaceSearchError('The map search sent an answer we could not read');
  const places: Place[] = [];
  for (const raw of parsed.data.features) {
    const feature = featureSchema.safeParse(raw);
    if (!feature.success) continue;
    const { properties: p, geometry } = feature.data;
    if (p.osm_key !== 'place' || !isSettlement(p.osm_value) || p.countrycode !== 'IN' || !p.name) continue;
    const [longitude, latitude] = geometry.coordinates;
    places.push({
      key: `${p.osm_type}${p.osm_id}`,
      name: p.name,
      areaNames: [p.county, p.district].filter((name): name is string => Boolean(name)),
      stateName: p.state ?? null,
      latitude,
      longitude,
    });
  }
  return places;
}

export function createPlaceSearch(options: PlaceSearchOptions): PlaceSearch {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const cache = new Map<string, { expiresAt: number; places: Place[] }>();
  let nextSlotAt = 0;

  function remember(key: string, places: Place[]): void {
    // A Map keeps insertion order, so the first key is the oldest answer.
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(key, { expiresAt: now() + CACHE_TTL_MS, places });
  }

  // Calls leave at least MIN_GAP_MS apart. A caller that would wait too long gets an error instead,
  // so a busy front desk sees our own villages at once rather than a frozen list.
  async function waitForSlot(): Promise<void> {
    const at = Math.max(now(), nextSlotAt);
    if (at - now() > MAX_WAIT_MS) throw new PlaceSearchError('The map search is busy');
    nextSlotAt = at + MIN_GAP_MS;
    if (at > now()) await sleep(at - now());
  }

  return async function search(q) {
    const key = q.trim().toLowerCase();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now()) return cached.places;

    await waitForSlot();
    const url = new URL(options.url);
    url.search = new URLSearchParams([
      ['q', key],
      ['limit', String(REQUEST_LIMIT)],
      ['lang', 'en'],
      ['bbox', INDIA_BBOX],
      ['osm_tag', 'place'],
    ]).toString();
    let response: Response;
    try {
      response = await doFetch(url, {
        headers: { 'User-Agent': options.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new PlaceSearchError(`The map search did not answer: ${String(error)}`);
    }
    if (!response.ok) throw new PlaceSearchError(`The map search answered ${response.status}`);
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      throw new PlaceSearchError(`The map search sent an answer we could not read: ${String(error)}`);
    }
    const places = toPlaces(body);
    remember(key, places);
    return places;
  };
}
