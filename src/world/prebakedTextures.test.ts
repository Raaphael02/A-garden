import { describe, expect, it } from 'vitest';
import {
  buildPrebakedRequests,
  createPrebakedTextureLoader,
  parsePrebakedManifest,
  planPrebakedLoads,
  pruneStaleCacheEntries,
  type LoadedTextureImage,
  type PrebakedCacheLike,
  type PrebakedLoaderDeps,
  type PrebakedManifest,
  type PrebakedSetRequest,
} from './prebakedTextures';

/**
 * Prebake-Loader mit injizierten Deps (Perf-Pass 5, Paket A):
 * Manifest-Validierung, Planung, Laden vs. Cache-Hit, Fehler-
 * Fallbacks, Konkurrenz/Priorität, Pruning — ohne Netz/Canvas.
 */

const BASE = 'https://example.test/textures-prebaked/';

function makeManifest(): PrebakedManifest {
  const file = (path: string) => ({ path, bytes: 100, hash: 'abc123' });
  return {
    version: 1,
    contentHash: 'deadbeef',
    sets: {
      'procedural:meadow:512': {
        family: 'procedural',
        kind: 'meadow',
        size: 512,
        albedo: file('procedural/meadow-512-albedo.abc.webp'),
        normal: file('procedural/meadow-512-normal.abc.webp'),
        orm: file('procedural/meadow-512-orm.abc.webp'),
      },
      'procedural:stone:384': {
        family: 'procedural',
        kind: 'stone',
        size: 384,
        albedo: file('procedural/stone-384-albedo.abc.webp'),
        normal: file('procedural/stone-384-normal.abc.webp'),
        orm: file('procedural/stone-384-orm.abc.webp'),
      },
      'building:brick:256': {
        family: 'building',
        kind: 'brick',
        size: 256,
        albedo: file('building/brick-256-albedo.abc.webp'),
        normal: file('building/brick-256-normal.abc.webp'),
        orm: file('building/brick-256-orm.abc.webp'),
      },
    },
  };
}

class FakeCache implements PrebakedCacheLike {
  store = new Map<string, Response>();
  putErrors = false;

  async match(url: string): Promise<Response | undefined> {
    return this.store.get(url)?.clone();
  }
  async put(url: string, response: Response): Promise<void> {
    if (this.putErrors) throw new Error('QuotaExceeded');
    this.store.set(url, response);
  }
  async keys(): Promise<Array<{ url: string }>> {
    return [...this.store.keys()].map((url) => ({ url }));
  }
  async delete(url: string): Promise<boolean> {
    return this.store.delete(url);
  }
}

function fakeImage(size: number): LoadedTextureImage {
  return {
    image: {} as CanvasImageSource,
    flipY: false,
    width: size,
    height: size,
    close: () => undefined,
  };
}

interface Harness {
  deps: PrebakedLoaderDeps;
  cache: FakeCache;
  fetched: string[];
  installed: Array<{ request: PrebakedSetRequest; source: string }>;
  manifestStates: string[];
  cacheWriteErrors: number;
}

function makeHarness(
  overrides: Partial<PrebakedLoaderDeps> = {},
  manifest: PrebakedManifest | null = makeManifest(),
): Harness {
  const cache = new FakeCache();
  const fetched: string[] = [];
  const installed: Harness['installed'] = [];
  const manifestStates: string[] = [];
  const harness: Harness = {
    cache,
    fetched,
    installed,
    manifestStates,
    cacheWriteErrors: 0,
    deps: {
      baseUrl: BASE,
      manifestUrl: `${BASE}manifest.json?v=test`,
      fetchFn: async (url) => {
        fetched.push(url);
        if (url.includes('manifest.json')) {
          if (!manifest) return new Response('nope', { status: 404 });
          return Response.json(manifest);
        }
        return new Response(new Blob([new Uint8Array(100)]), {
          status: 200,
        });
      },
      openCache: async () => cache,
      decode: async (blob) => {
        // Größe aus dem Blob-Inhalt ableiten ist hier nicht nötig:
        // Tests setzen sie über die URL-unabhängige Heuristik unten.
        void blob;
        return fakeImage(currentDecodeSize);
      },
      install: (request, _images, source) => {
        installed.push({ request, source });
        return true;
      },
      now: () => 0,
      onManifestState: (state) => manifestStates.push(state),
      onCacheWriteError: () => {
        harness.cacheWriteErrors += 1;
      },
      ...overrides,
    },
  };
  return harness;
}

// Der Fake-Decoder braucht die erwartete Größe je Datei; die
// Tests laden jeweils Sets gleicher Größe oder setzen sie um.
let currentDecodeSize = 512;

const MEADOW: PrebakedSetRequest = {
  family: 'procedural',
  kind: 'meadow',
  size: 512,
};
const STONE: PrebakedSetRequest = {
  family: 'procedural',
  kind: 'stone',
  size: 384,
};

describe('parsePrebakedManifest', () => {
  it('akzeptiert ein gültiges Manifest', () => {
    expect(parsePrebakedManifest(makeManifest())).not.toBeNull();
  });

  it('lehnt falsche Version, kaputte Einträge und Pfad-Traversal ab', () => {
    expect(parsePrebakedManifest({ version: 2 })).toBeNull();
    expect(parsePrebakedManifest(null)).toBeNull();
    const traversal = makeManifest();
    traversal.sets['procedural:meadow:512'].albedo.path =
      '../secret.webp';
    expect(parsePrebakedManifest(traversal)).toBeNull();
    const wrongKey = makeManifest();
    wrongKey.sets['procedural:meadow:999'] =
      wrongKey.sets['procedural:meadow:512'];
    delete wrongKey.sets['procedural:meadow:512'];
    expect(parsePrebakedManifest(wrongKey)).toBeNull();
  });
});

describe('planPrebakedLoads / buildPrebakedRequests', () => {
  it('teilt Treffer und fehlende Sets, dedupliziert Anfragen', () => {
    const plan = planPrebakedLoads(makeManifest(), [
      MEADOW,
      MEADOW,
      { family: 'procedural', kind: 'sand', size: 512 },
    ]);
    expect(plan.found).toHaveLength(1);
    expect(plan.missing).toEqual([
      { family: 'procedural', kind: 'sand', size: 512 },
    ]);
  });

  it('baut Anfragen in Geräteauflösung, Boden-Reihenfolge bleibt', () => {
    const low = buildPrebakedRequests(['meadow', 'stone'], ['brick'], {
      isMobile: true,
      isSoftwareGl: false,
      deviceTier: 'low',
    });
    expect(low).toEqual([
      { family: 'procedural', kind: 'meadow', size: 512 },
      { family: 'procedural', kind: 'stone', size: 384 },
      { family: 'building', kind: 'brick', size: 256 },
    ]);
    const desktop = buildPrebakedRequests(['meadow'], [], {
      isMobile: false,
      isSoftwareGl: false,
      deviceTier: 'high',
    });
    expect(desktop[0].size).toBe(1024);
  });
});

describe('createPrebakedTextureLoader', () => {
  it('lädt ein Set aus dem Netz und schreibt es in die Cache API', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    const loader = createPrebakedTextureLoader(harness.deps);
    const [result] = await loader.loadSets([MEADOW]);
    expect(result.status).toBe('loaded');
    expect(result.filesDownloaded).toBe(3);
    expect(result.filesFromCache).toBe(0);
    expect(result.bytesDownloaded).toBe(300);
    expect(harness.installed).toEqual([
      { request: MEADOW, source: 'network' },
    ]);
    expect(harness.cache.store.size).toBe(3);
    expect(harness.manifestStates).toEqual(['loaded']);
  });

  it('zweiter Loader (neuer Start) trifft nur den Cache, kein Download', async () => {
    currentDecodeSize = 512;
    const first = makeHarness();
    await createPrebakedTextureLoader(first.deps).loadSets([MEADOW]);

    const second = makeHarness();
    second.cache.store = first.cache.store;
    const [result] = await createPrebakedTextureLoader(
      second.deps,
    ).loadSets([MEADOW]);
    expect(result.status).toBe('cache');
    expect(result.filesDownloaded).toBe(0);
    expect(result.filesFromCache).toBe(3);
    // Nur das Manifest wird geholt, keine Texturdatei.
    expect(second.fetched).toHaveLength(1);
    expect(second.fetched[0]).toContain('manifest.json');
    expect(second.installed[0].source).toBe('cache');
  });

  it('fehlendes Manifest (Dev ohne Prebake) = unavailable, kein Crash', async () => {
    const harness = makeHarness({}, null);
    const loader = createPrebakedTextureLoader(harness.deps);
    const results = await loader.loadSets([MEADOW, STONE]);
    expect(results.map((r) => r.status)).toEqual([
      'unavailable',
      'unavailable',
    ]);
    expect(harness.installed).toEqual([]);
    expect(harness.manifestStates).toEqual(['missing']);
    // 404 wird für die Sitzung gemerkt: kein zweiter Manifest-Fetch.
    await loader.loadSets([MEADOW]);
    expect(
      harness.fetched.filter((url) => url.includes('manifest')),
    ).toHaveLength(1);
  });

  it('Set nicht im Manifest = missing, andere Sets laden weiter', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    const loader = createPrebakedTextureLoader(harness.deps);
    const results = await loader.loadSets([
      { family: 'procedural', kind: 'sand', size: 512 },
      MEADOW,
    ]);
    expect(results.map((r) => r.status)).toEqual(['missing', 'loaded']);
  });

  it('Quota-Fehler beim Cache-Schreiben ist nicht fatal', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    harness.cache.putErrors = true;
    const [result] = await createPrebakedTextureLoader(
      harness.deps,
    ).loadSets([MEADOW]);
    expect(result.status).toBe('loaded');
    expect(harness.cacheWriteErrors).toBe(3);
  });

  it('korrupter Cache-Eintrag wird gelöscht und aus dem Netz geladen', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    const url = `${BASE}procedural/meadow-512-albedo.abc.webp`;
    harness.cache.store.set(
      url,
      new Response(new Blob([new Uint8Array(5)])),
    );
    let decodeCalls = 0;
    harness.deps.decode = async () => {
      decodeCalls += 1;
      if (decodeCalls === 1) throw new Error('corrupt');
      return fakeImage(512);
    };
    const [result] = await createPrebakedTextureLoader(
      harness.deps,
    ).loadSets([MEADOW]);
    expect(result.status).toBe('loaded');
    expect(result.filesDownloaded).toBe(3);
  });

  it('Abbruch startet keine weiteren Sets, laufende landen im Cache', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    let cancelled = false;
    harness.deps.install = (request, _images, source) => {
      harness.installed.push({ request, source });
      cancelled = true;
      return true;
    };
    const loader = createPrebakedTextureLoader(harness.deps);
    const results = await loader.loadSets([MEADOW, STONE], {
      concurrency: 1,
      isCancelled: () => cancelled,
    });
    expect(results.map((r) => r.status)).toEqual([
      'loaded',
      'cancelled',
    ]);
  });

  it('dedupliziert parallele Aufrufe für dasselbe Set', async () => {
    currentDecodeSize = 512;
    const harness = makeHarness();
    const loader = createPrebakedTextureLoader(harness.deps);
    const [a, b] = await Promise.all([
      loader.loadSets([MEADOW]),
      loader.loadSets([MEADOW]),
    ]);
    expect(a[0].status).toBe('loaded');
    expect(b[0].status).toBe('loaded');
    expect(harness.installed).toHaveLength(1);
    expect(
      harness.fetched.filter((url) => url.endsWith('.webp')),
    ).toHaveLength(3);
  });
});

describe('pruneStaleCacheEntries', () => {
  it('löscht nur Einträge, die nicht mehr im Manifest stehen', async () => {
    const cache = new FakeCache();
    const keep = `${BASE}procedural/meadow-512-albedo.abc.webp`;
    const stale = `${BASE}procedural/meadow-512-albedo.old.webp`;
    cache.store.set(keep, new Response('x'));
    cache.store.set(stale, new Response('x'));
    const deleted = await pruneStaleCacheEntries(
      makeManifest(),
      cache,
      BASE,
    );
    expect(deleted).toBe(1);
    expect([...cache.store.keys()]).toEqual([keep]);
  });
});
