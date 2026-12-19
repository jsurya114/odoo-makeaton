// Proves the map search client without the network: it keeps only Indian villages, hamlets and towns,
// caches answers, spaces its calls out, and turns every failure into one error the caller can fall back from.

import { describe, expect, it, vi } from 'vitest';
import {
  CACHE_TTL_MS,
  MAX_WAIT_MS,
  MIN_GAP_MS,
  PlaceSearchError,
  createPlaceSearch,
} from './place-search.ts';

function feature(properties: Record<string, unknown>, coordinates = [75.737, 22.796]) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: {
      osm_type: 'N',
      osm_id: 1,
      osm_key: 'place',
      osm_value: 'village',
      countrycode: 'IN',
      name: 'Hatod',
      county: 'Indore',
      state: 'Madhya Pradesh',
      ...properties,
    },
  };
}

const ok = (features: unknown[]) => new Response(JSON.stringify({ features }), { status: 200 });

function build(answer: () => Promise<Response>, clockMovesWhileWaiting = true) {
  let clock = 1_000_000;
  const fetchFn = vi.fn(answer);
  const sleep = vi.fn(async (ms: number) => {
    if (clockMovesWhileWaiting) clock += ms;
  });
  const search = createPlaceSearch({
    url: 'https://photon.example/api/',
    userAgent: 'Test/1.0',
    fetch: fetchFn as unknown as typeof fetch,
    now: () => clock,
    sleep,
  });
  return { search, fetchFn, sleep, advance: (ms: number) => (clock += ms) };
}

describe('createPlaceSearch', () => {
  it('asks for places in India and names our app', async () => {
    const { search, fetchFn } = build(async () => ok([feature({})]));
    await search(' Hatod ');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('q')).toBe('hatod');
    expect(url.searchParams.get('osm_tag')).toBe('place');
    expect(url.searchParams.get('bbox')).toBe('68,6,97.5,37.5');
    expect((init.headers as Record<string, string>)['User-Agent']).toBe('Test/1.0');
  });

  it('keeps villages, hamlets and towns in India, with the areas around them', async () => {
    const { search } = build(async () =>
      ok([
        feature({ osm_id: 1 }),
        feature({ osm_id: 2, osm_value: 'hamlet', name: 'Kheda', county: undefined, district: 'Dewas' }),
        feature({ osm_id: 3, osm_value: 'city', name: 'Indore' }),
        feature({ osm_id: 4, countrycode: 'NP', name: 'Hatod Nepal' }),
        feature({ osm_id: 5, osm_key: 'highway', name: 'Hatod Road' }),
        feature({ osm_id: 6, name: undefined }),
        { broken: true },
      ]),
    );
    expect(await search('hatod')).toEqual([
      {
        key: 'N1',
        name: 'Hatod',
        areaNames: ['Indore'],
        stateName: 'Madhya Pradesh',
        latitude: 22.796,
        longitude: 75.737,
      },
      {
        key: 'N2',
        name: 'Kheda',
        areaNames: ['Dewas'],
        stateName: 'Madhya Pradesh',
        latitude: 22.796,
        longitude: 75.737,
      },
    ]);
  });

  it('answers the same search from its cache until the answer is a day old', async () => {
    const { search, fetchFn, advance } = build(async () => ok([feature({})]));
    await search('Hatod');
    await search('hatod');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    advance(CACHE_TTL_MS + 1);
    await search('hatod');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('leaves at least a second between two calls', async () => {
    const { search, sleep } = build(async () => ok([]));
    await search('hatod');
    await search('rau');
    expect(sleep).toHaveBeenCalledWith(MIN_GAP_MS);
  });

  it('refuses rather than keeping a caller waiting too long', async () => {
    // Calls that arrive together get slots one second apart, until the next slot is too far away.
    const { search } = build(async () => ok([]), false);
    const calls = Array.from({ length: MAX_WAIT_MS / MIN_GAP_MS + 2 }, (_, i) => search(`village ${i}`));
    const results = await Promise.allSettled(calls);
    expect(results.at(-1)).toMatchObject({ status: 'rejected', reason: expect.any(PlaceSearchError) });
  });

  it.each([
    ['the service is down', async () => Promise.reject(new TypeError('fetch failed'))],
    ['the service answers with an error', async () => new Response('busy', { status: 503 })],
    ['the answer is not JSON', async () => new Response('<html>', { status: 200 })],
    ['the answer has no features', async () => new Response('{}', { status: 200 })],
  ])('throws a PlaceSearchError when %s', async (_case, answer) => {
    const { search } = build(answer);
    await expect(search('hatod')).rejects.toBeInstanceOf(PlaceSearchError);
  });
});
