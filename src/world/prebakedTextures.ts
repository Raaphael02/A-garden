import { getGraphicsCapabilities } from '../core/graphics';
import {
  BUILD_ID,
  perfStats,
  recordTexturePrebakeSet,
} from '../perf/perfMode';
import {
  hasBuildingTextureSet,
  installPrebakedBuildingTextureSet,
  resolveBuildingTextureSize,
  type BuildingSurfaceKind,
} from './buildingMaterials';
import {
  hasProceduralTextureSet,
  installPrebakedProceduralTextureSet,
  resolveProceduralTextureSize,
  type DecodedTextureImage,
  type PrebakedTextureImages,
  type ProceduralSurfaceKind,
} from './proceduralTextures';

/**
 * Runtime-Loader für Build-Zeit-Texturen (Perf-Pass 5, Paket A).
 *
 * Architektur: Die Prepare-Phase (areaPrepare.ts) lädt die Sets
 * der Ziel-Area hier async (fetch + createImageBitmap, parallel
 * mit begrenzter Konkurrenz, Reihenfolge = Priorität: Boden-Kind
 * zuerst) und installiert sie in die bestehenden Caches. Danach
 * bleibt der synchrone Zugriff über getProceduralTextureSet /
 * getBuildingTextureSet unverändert. Fehlt ein Set (Dev ohne
 * Prebake, Offline, 404, Dekodierfehler), meldet der Loader das
 * nur im Ergebnis — die Prepare-Phase generiert dann wie bisher
 * synchron gesliced. Kein Platzhalter, kein Weißbild, kein Crash.
 *
 * Persistenz: Cache API (fetch-basiert, kein Service Worker
 * nötig). Dateinamen enthalten einen Content-Hash
 * (scripts/prebake-textures.mjs), deshalb invalidiert sich jede
 * Datei selbst: Unveränderte Texturen bleiben über Deploys hinweg
 * Cache-Hits, geänderte bekommen einen neuen Namen. Nach dem
 * Manifest-Laden werden Einträge gelöscht, die nicht mehr im
 * Manifest stehen (alte Hashes). Der Spielstand wird nicht
 * berührt. Quota-/Cache-Fehler sind nie fatal: Dann wird einfach
 * ohne Persistenz geladen.
 */

export type PrebakedFamily = 'procedural' | 'building';

export interface PrebakedTextureFile {
  /** Pfad relativ zum textures-prebaked-Verzeichnis. */
  path: string;
  bytes: number;
  /** Content-Hash (sha256, gekürzt), auch Teil des Dateinamens. */
  hash: string;
}

export interface PrebakedSetEntry {
  family: PrebakedFamily;
  kind: string;
  size: number;
  albedo: PrebakedTextureFile;
  normal: PrebakedTextureFile;
  orm: PrebakedTextureFile;
}

export interface PrebakedManifest {
  version: 1;
  /** Hash über alle Einträge (Build-/Manifest-Invalidierung). */
  contentHash: string;
  sets: Record<string, PrebakedSetEntry>;
}

export interface PrebakedSetRequest {
  family: PrebakedFamily;
  kind: string;
  size: number;
}

export type PrebakedSetStatus =
  | 'loaded'
  | 'cache'
  | 'already'
  | 'missing'
  | 'error'
  | 'cancelled'
  | 'unavailable';

export interface PrebakedSetResult {
  request: PrebakedSetRequest;
  status: PrebakedSetStatus;
  filesDownloaded: number;
  filesFromCache: number;
  bytesDownloaded: number;
  loadMs: number;
}

export function prebakedSetKey(
  family: PrebakedFamily,
  kind: string,
  size: number,
): string {
  return `${family}:${kind}:${size}`;
}

function isSafeRelativePath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.startsWith('/') &&
    !path.includes('..') &&
    !path.includes('://') &&
    !path.includes('\\')
  );
}

function parseFile(value: unknown): PrebakedTextureFile | null {
  if (typeof value !== 'object' || value === null) return null;
  const file = value as Record<string, unknown>;
  if (
    typeof file.path !== 'string' ||
    !isSafeRelativePath(file.path) ||
    typeof file.bytes !== 'number' ||
    !(file.bytes > 0) ||
    typeof file.hash !== 'string' ||
    file.hash.length === 0
  ) {
    return null;
  }
  return { path: file.path, bytes: file.bytes, hash: file.hash };
}

/**
 * Manifest validieren (reine Funktion). Ungültig = null, der
 * Aufrufer fällt auf Generierung zurück statt zu crashen.
 */
export function parsePrebakedManifest(
  value: unknown,
): PrebakedManifest | null {
  if (typeof value !== 'object' || value === null) return null;
  const manifest = value as Record<string, unknown>;
  if (manifest.version !== 1) return null;
  if (typeof manifest.contentHash !== 'string') return null;
  if (typeof manifest.sets !== 'object' || manifest.sets === null) {
    return null;
  }
  const sets: Record<string, PrebakedSetEntry> = {};
  for (const [key, rawEntry] of Object.entries(
    manifest.sets as Record<string, unknown>,
  )) {
    if (typeof rawEntry !== 'object' || rawEntry === null) return null;
    const entry = rawEntry as Record<string, unknown>;
    if (entry.family !== 'procedural' && entry.family !== 'building') {
      return null;
    }
    if (typeof entry.kind !== 'string' || entry.kind.length === 0) {
      return null;
    }
    if (
      typeof entry.size !== 'number' ||
      !Number.isInteger(entry.size) ||
      entry.size <= 0
    ) {
      return null;
    }
    const albedo = parseFile(entry.albedo);
    const normal = parseFile(entry.normal);
    const orm = parseFile(entry.orm);
    if (!albedo || !normal || !orm) return null;
    if (
      key !==
      prebakedSetKey(entry.family, entry.kind, entry.size)
    ) {
      return null;
    }
    sets[key] = {
      family: entry.family,
      kind: entry.kind,
      size: entry.size,
      albedo,
      normal,
      orm,
    };
  }
  return { version: 1, contentHash: manifest.contentHash, sets };
}

/** Anfragen in Manifest-Treffer und fehlende Sets teilen (rein). */
export function planPrebakedLoads(
  manifest: PrebakedManifest,
  requests: readonly PrebakedSetRequest[],
): {
  found: Array<{ request: PrebakedSetRequest; entry: PrebakedSetEntry }>;
  missing: PrebakedSetRequest[];
} {
  const found: Array<{
    request: PrebakedSetRequest;
    entry: PrebakedSetEntry;
  }> = [];
  const missing: PrebakedSetRequest[] = [];
  const seen = new Set<string>();
  for (const request of requests) {
    const key = prebakedSetKey(request.family, request.kind, request.size);
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = manifest.sets[key];
    if (entry) found.push({ request, entry });
    else missing.push(request);
  }
  return { found, missing };
}

/**
 * Anfragen für Kinds in Geräteauflösung bauen (Reihenfolge =
 * Priorität: Aufrufer übergibt Boden-Kind zuerst). Bereits
 * gecachte Kinds filtert der Aufrufer über has* heraus.
 */
export function buildPrebakedRequests(
  proceduralKinds: readonly ProceduralSurfaceKind[],
  buildingKinds: readonly BuildingSurfaceKind[],
  capabilities: {
    isMobile: boolean;
    isSoftwareGl: boolean;
    deviceTier?: 'low' | 'high';
  },
): PrebakedSetRequest[] {
  return [
    ...proceduralKinds.map((kind) => ({
      family: 'procedural' as const,
      kind,
      size: resolveProceduralTextureSize(kind, capabilities),
    })),
    ...buildingKinds.map((kind) => ({
      family: 'building' as const,
      kind,
      size: resolveBuildingTextureSize(kind, capabilities),
    })),
  ];
}

/** Dekodiertes Bild mit Maßen und optionalem Close (ImageBitmap). */
export interface LoadedTextureImage extends DecodedTextureImage {
  width: number;
  height: number;
  close?: () => void;
}

/** Minimaler Cache-API-Ausschnitt (injizierbar für Tests). */
export interface PrebakedCacheLike {
  match: (url: string) => Promise<Response | undefined>;
  put: (url: string, response: Response) => Promise<void>;
  keys: () => Promise<ReadonlyArray<{ url: string }>>;
  delete: (url: string) => Promise<boolean>;
}

export interface PrebakedLoaderDeps {
  /** Absolutes Verzeichnis-URL mit trailing slash. */
  baseUrl: string;
  manifestUrl: string;
  fetchFn: (url: string) => Promise<Response>;
  /** null = keine Cache API (insecure context, alter Browser). */
  openCache: () => Promise<PrebakedCacheLike | null>;
  decode: (blob: Blob) => Promise<LoadedTextureImage>;
  install: (
    request: PrebakedSetRequest,
    images: PrebakedTextureImages,
    source: 'network' | 'cache',
  ) => boolean;
  now: () => number;
  onManifestState?: (
    state: 'loaded' | 'missing' | 'error' | 'unavailable',
    manifestSets: number,
  ) => void;
  onSetResult?: (result: PrebakedSetResult) => void;
  onCacheWriteError?: () => void;
}

export interface PrebakedLoadOptions {
  /** Parallele Sets (je 3 Dateien). Default 4. */
  concurrency?: number;
  isCancelled?: () => boolean;
  onProgress?: (done: number, total: number) => void;
}

const DEFAULT_CONCURRENCY = 4;

/**
 * Veraltete Cache-Einträge löschen (Dateien, die nicht mehr im
 * Manifest stehen — alte Content-Hashes nach einem Deploy).
 * Fehler werden geschluckt: Pruning ist Hygiene, kein Muss.
 */
export async function pruneStaleCacheEntries(
  manifest: PrebakedManifest,
  cache: PrebakedCacheLike,
  baseUrl: string,
): Promise<number> {
  const keep = new Set<string>();
  for (const entry of Object.values(manifest.sets)) {
    for (const file of [entry.albedo, entry.normal, entry.orm]) {
      keep.add(new URL(file.path, baseUrl).href);
    }
  }
  let deleted = 0;
  try {
    for (const key of await cache.keys()) {
      if (!keep.has(key.url)) {
        if (await cache.delete(key.url)) deleted += 1;
      }
    }
  } catch {
    // Cache-API-Fehler beim Pruning ignorieren.
  }
  return deleted;
}

export interface PrebakedTextureLoader {
  loadSets: (
    requests: readonly PrebakedSetRequest[],
    options?: PrebakedLoadOptions,
  ) => Promise<PrebakedSetResult[]>;
}

export function createPrebakedTextureLoader(
  deps: PrebakedLoaderDeps,
): PrebakedTextureLoader {
  let manifestPromise: Promise<PrebakedManifest | null> | null = null;
  let cachePromise: Promise<PrebakedCacheLike | null> | null = null;
  let pruned = false;
  const inFlight = new Map<string, Promise<PrebakedSetResult>>();

  const openCache = (): Promise<PrebakedCacheLike | null> => {
    cachePromise ??= deps.openCache().catch(() => null);
    return cachePromise;
  };

  const loadManifest = (): Promise<PrebakedManifest | null> => {
    manifestPromise ??= (async () => {
      try {
        const response = await deps.fetchFn(deps.manifestUrl);
        if (!response.ok) {
          deps.onManifestState?.(
            response.status === 404 ? 'missing' : 'error',
            0,
          );
          // 404 = Dev ohne Prebake: für die Sitzung merken, nicht
          // bei jedem Weltwechsel erneut anfragen. Andere Fehler
          // dürfen beim nächsten Prepare erneut versucht werden.
          if (response.status !== 404) manifestPromise = null;
          return null;
        }
        const manifest = parsePrebakedManifest(await response.json());
        if (!manifest) {
          deps.onManifestState?.('error', 0);
          manifestPromise = null;
          return null;
        }
        deps.onManifestState?.(
          'loaded',
          Object.keys(manifest.sets).length,
        );
        if (!pruned) {
          pruned = true;
          void openCache().then((cache) => {
            if (cache) {
              void pruneStaleCacheEntries(manifest, cache, deps.baseUrl);
            }
          });
        }
        return manifest;
      } catch {
        deps.onManifestState?.('error', 0);
        manifestPromise = null;
        return null;
      }
    })();
    return manifestPromise;
  };

  interface LoadedFile {
    image: LoadedTextureImage;
    fromCache: boolean;
    bytes: number;
  }

  const loadFile = async (
    file: PrebakedTextureFile,
    expectedSize: number,
  ): Promise<LoadedFile> => {
    const url = new URL(file.path, deps.baseUrl).href;
    const cache = await openCache();
    if (cache) {
      try {
        const hit = await cache.match(url);
        if (hit) {
          const blob = await hit.blob();
          try {
            const image = await deps.decode(blob);
            if (image.width !== expectedSize || image.height !== expectedSize) {
              image.close?.();
              throw new Error('prebaked size mismatch');
            }
            return { image, fromCache: true, bytes: 0 };
          } catch {
            // Korrupter/veralteter Cache-Eintrag: löschen und
            // einmalig aus dem Netz laden statt zu generieren.
            await cache.delete(url).catch(() => false);
          }
        }
      } catch {
        // Cache-Lesefehler: wie Cache-Miss behandeln.
      }
    }
    const response = await deps.fetchFn(url);
    if (!response.ok) {
      const error = new Error(`prebaked fetch ${response.status}`);
      (error as { status?: number }).status = response.status;
      throw error;
    }
    const cacheCopy = cache ? response.clone() : null;
    const blob = await response.blob();
    if (cache && cacheCopy) {
      try {
        await cache.put(url, cacheCopy);
      } catch {
        // Quota o. ä.: Laden läuft ohne Persistenz weiter.
        deps.onCacheWriteError?.();
      }
    }
    const image = await deps.decode(blob);
    if (image.width !== expectedSize || image.height !== expectedSize) {
      image.close?.();
      throw new Error('prebaked size mismatch');
    }
    return { image, fromCache: false, bytes: blob.size };
  };

  const loadSet = async (
    request: PrebakedSetRequest,
    entry: PrebakedSetEntry,
  ): Promise<PrebakedSetResult> => {
    const startedAt = deps.now();
    const base: PrebakedSetResult = {
      request,
      status: 'error',
      filesDownloaded: 0,
      filesFromCache: 0,
      bytesDownloaded: 0,
      loadMs: 0,
    };
    const settled = await Promise.allSettled([
      loadFile(entry.albedo, entry.size),
      loadFile(entry.normal, entry.size),
      loadFile(entry.orm, entry.size),
    ]);
    const failed = settled.find(
      (result): result is PromiseRejectedResult =>
        result.status === 'rejected',
    );
    if (failed) {
      for (const result of settled) {
        if (result.status === 'fulfilled') result.value.image.close?.();
      }
      base.status =
        (failed.reason as { status?: number }).status === 404
          ? 'missing'
          : 'error';
      base.loadMs = deps.now() - startedAt;
      return base;
    }
    const files = settled.map(
      (result) => (result as PromiseFulfilledResult<LoadedFile>).value,
    );
    base.filesDownloaded = files.filter((f) => !f.fromCache).length;
    base.filesFromCache = files.filter((f) => f.fromCache).length;
    base.bytesDownloaded = files.reduce((sum, f) => sum + f.bytes, 0);
    const source = base.filesDownloaded === 0 ? 'cache' : 'network';
    let installed: boolean;
    try {
      installed = deps.install(
        request,
        {
          albedo: files[0].image,
          normal: files[1].image,
          orm: files[2].image,
        },
        source,
      );
    } catch {
      installed = false;
    }
    if (!installed) {
      for (const file of files) file.image.close?.();
      base.status = 'already';
    } else {
      base.status = source === 'cache' ? 'cache' : 'loaded';
    }
    base.loadMs = deps.now() - startedAt;
    deps.onSetResult?.(base);
    return base;
  };

  const loadSets = async (
    requests: readonly PrebakedSetRequest[],
    options: PrebakedLoadOptions = {},
  ): Promise<PrebakedSetResult[]> => {
    const isCancelled = options.isCancelled ?? (() => false);
    const unique: PrebakedSetRequest[] = [];
    const seen = new Set<string>();
    for (const request of requests) {
      const key = prebakedSetKey(request.family, request.kind, request.size);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(request);
    }
    if (unique.length === 0) return [];

    const manifest = await loadManifest();
    if (!manifest) {
      return unique.map((request) => ({
        request,
        status: 'unavailable' as const,
        filesDownloaded: 0,
        filesFromCache: 0,
        bytesDownloaded: 0,
        loadMs: 0,
      }));
    }

    const { found, missing } = planPrebakedLoads(manifest, unique);
    const results = new Map<string, PrebakedSetResult>();
    for (const request of missing) {
      results.set(prebakedSetKey(request.family, request.kind, request.size), {
        request,
        status: 'missing',
        filesDownloaded: 0,
        filesFromCache: 0,
        bytesDownloaded: 0,
        loadMs: 0,
      });
    }
    let done = missing.length;
    options.onProgress?.(done, unique.length);

    const concurrency = Math.max(
      1,
      Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY),
    );
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (nextIndex < found.length) {
        if (isCancelled()) return;
        const { request, entry } = found[nextIndex];
        nextIndex += 1;
        const key = prebakedSetKey(
          request.family,
          request.kind,
          request.size,
        );
        // In-Flight-Dedupe über Aufrufe hinweg (Prepare + Preload):
        // Ein Set wird nie doppelt geladen/installiert. Laufende
        // Loads werden bei Abbruch nicht verworfen — das Set landet
        // im Cache und hilft dem nächsten Besuch.
        let pending = inFlight.get(key);
        if (!pending) {
          pending = loadSet(request, entry).finally(() => {
            inFlight.delete(key);
          });
          inFlight.set(key, pending);
        }
        const result = await pending;
        results.set(key, result);
        done += 1;
        options.onProgress?.(done, unique.length);
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(concurrency, found.length) },
        () => worker(),
      ),
    );
    // Nicht gestartete Sets (Abbruch) ehrlich als cancelled melden.
    for (const { request } of found) {
      const key = prebakedSetKey(request.family, request.kind, request.size);
      if (!results.has(key)) {
        results.set(key, {
          request,
          status: 'cancelled',
          filesDownloaded: 0,
          filesFromCache: 0,
          bytesDownloaded: 0,
          loadMs: 0,
        });
      }
    }
    return unique.map(
      (request) =>
        results.get(
          prebakedSetKey(request.family, request.kind, request.size),
        ) as PrebakedSetResult,
    );
  };

  return { loadSets };
}

// ---------------------------------------------------------------------------
// Browser-Default-Loader (Singleton)
// ---------------------------------------------------------------------------

const CACHE_NAME = 'a-garden-textures-v1';

let flipYProbe: Promise<boolean> | null = null;

/**
 * Prüft einmalig, ob createImageBitmap die imageOrientation-
 * Option 'flipY' wirklich anwendet (ältere Safari-Versionen
 * ignorieren sie still — die Textur stünde kopf und der
 * Normal-Grünkanal wäre invertiert). Probe: 1×2-Bild rot oben /
 * blau unten; nach Flip muss oben blau sein. Ohne Flip-Support
 * geht der Loader den Canvas-Weg (flipY=true wie generiert).
 */
function probeImageBitmapFlipY(): Promise<boolean> {
  flipYProbe ??= (async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = '#0000ff';
      ctx.fillRect(0, 1, 1, 1);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (!blob) return false;
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
      });
      const out = document.createElement('canvas');
      out.width = 1;
      out.height = 2;
      const outCtx = out.getContext('2d');
      if (!outCtx) {
        bitmap.close();
        return false;
      }
      outCtx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const top = outCtx.getImageData(0, 0, 1, 1).data;
      return top[2] > 200 && top[0] < 60;
    } catch {
      return false;
    }
  })();
  return flipYProbe;
}

async function decodeTextureBlob(
  blob: Blob,
): Promise<LoadedTextureImage> {
  if (await probeImageBitmapFlipY()) {
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: 'flipY',
    });
    return {
      image: bitmap,
      // Bitmap ist bereits geflippt; UNPACK_FLIP_Y wird für
      // ImageBitmap-Quellen ignoriert, also flipY=false setzen,
      // damit Klone (shareTextureSource kopiert flipY) stimmen.
      flipY: false,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('prebaked canvas unavailable');
  }
  ctx.drawImage(bitmap, 0, 0);
  const { width, height } = bitmap;
  bitmap.close();
  return { image: canvas, flipY: true, width, height };
}

function installIntoCaches(
  request: PrebakedSetRequest,
  images: PrebakedTextureImages,
  source: 'network' | 'cache',
): boolean {
  if (request.family === 'procedural') {
    return installPrebakedProceduralTextureSet(
      request.kind as ProceduralSurfaceKind,
      request.size,
      images,
      source,
    );
  }
  return installPrebakedBuildingTextureSet(
    request.kind as BuildingSurfaceKind,
    request.size,
    images,
    source,
  );
}

let defaultLoader: PrebakedTextureLoader | null = null;

function getDefaultLoader(): PrebakedTextureLoader | null {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof fetch === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    perfStats.texturePrebake.manifestState = 'unavailable';
    return null;
  }
  if (!defaultLoader) {
    const baseUrl = new URL(
      'textures-prebaked/',
      document.baseURI,
    ).href;
    defaultLoader = createPrebakedTextureLoader({
      baseUrl,
      // Build-ID als Cache-Buster: Neues Deploy = neue Manifest-URL,
      // kein stale Manifest aus dem HTTP-Cache (GitHub Pages
      // max-age). Die Dateien selbst sind content-gehasht.
      manifestUrl: `${baseUrl}manifest.json?v=${encodeURIComponent(BUILD_ID)}`,
      fetchFn: (url) =>
        fetch(url, {
          credentials: 'same-origin',
          cache: url.includes('manifest.json') ? 'no-cache' : 'default',
        }),
      openCache: async () => {
        if (!('caches' in window)) return null;
        const cache = await window.caches.open(CACHE_NAME);
        return {
          match: (url) => cache.match(url),
          put: (url, response) => cache.put(url, response),
          keys: () => cache.keys(),
          delete: (url) => cache.delete(url),
        };
      },
      decode: decodeTextureBlob,
      install: installIntoCaches,
      now: () => performance.now(),
      onManifestState: (state, manifestSets) => {
        perfStats.texturePrebake.manifestState = state;
        perfStats.texturePrebake.manifestSets = manifestSets;
      },
      onSetResult: (result) => {
        recordTexturePrebakeSet(perfStats.texturePrebake, result);
      },
      onCacheWriteError: () => {
        perfStats.texturePrebake.cacheWriteErrors += 1;
      },
    });
  }
  return defaultLoader;
}

export interface PrebakedKindsLoadOutcome {
  loadedProcedural: string[];
  loadedBuilding: string[];
  /** Sets komplett aus der Cache API. */
  cacheHitSets: number;
  /** Wandzeit des Ladeaufrufs in ms. */
  loadMs: number;
  results: PrebakedSetResult[];
}

/**
 * Fehlende Kinds (Geräteauflösung) aus dem Prebake laden und in
 * die Caches installieren. Reihenfolge = Priorität. Wirft nie;
 * nicht geladene Kinds generiert der Aufrufer wie bisher.
 */
export async function loadPrebakedTextureKinds(
  proceduralKinds: readonly ProceduralSurfaceKind[],
  buildingKinds: readonly BuildingSurfaceKind[],
  options: PrebakedLoadOptions = {},
): Promise<PrebakedKindsLoadOutcome> {
  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : 0;
  const missingProcedural = proceduralKinds.filter(
    (kind) => !hasProceduralTextureSet(kind),
  );
  const missingBuilding = buildingKinds.filter(
    (kind) => !hasBuildingTextureSet(kind),
  );
  const requests = buildPrebakedRequests(
    missingProcedural,
    missingBuilding,
    getGraphicsCapabilities(),
  );
  const loader = getDefaultLoader();
  if (!loader || requests.length === 0) {
    return {
      loadedProcedural: [],
      loadedBuilding: [],
      cacheHitSets: 0,
      loadMs: 0,
      results: requests.map((request) => ({
        request,
        status: 'unavailable' as const,
        filesDownloaded: 0,
        filesFromCache: 0,
        bytesDownloaded: 0,
        loadMs: 0,
      })),
    };
  }
  const results = await loader.loadSets(requests, options);
  const loadedProcedural: string[] = [];
  const loadedBuilding: string[] = [];
  let cacheHitSets = 0;
  for (const result of results) {
    if (result.status === 'cache') cacheHitSets += 1;
    if (result.status !== 'loaded' && result.status !== 'cache') continue;
    if (result.request.family === 'procedural') {
      loadedProcedural.push(result.request.kind);
    } else {
      loadedBuilding.push(result.request.kind);
    }
  }
  return {
    loadedProcedural,
    loadedBuilding,
    cacheHitSets,
    loadMs: startedAt > 0 ? performance.now() - startedAt : 0,
    results,
  };
}

/**
 * Nur prozedurale Kinds laden (Idle-Preload in
 * proceduralTextures.ts). Gibt die Anzahl installierter Sets
 * zurück; der Rest wird dort wie bisher idle generiert.
 */
export async function loadPrebakedProceduralKinds(
  kinds: readonly ProceduralSurfaceKind[],
  isCancelled: () => boolean = () => false,
): Promise<number> {
  const outcome = await loadPrebakedTextureKinds(kinds, [], {
    isCancelled,
  });
  return outcome.loadedProcedural.length;
}
