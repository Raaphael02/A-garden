/* global process, console, Buffer */
/**
 * Build-Zeit-Prebake der prozeduralen Texturen (Perf-Pass 5, Paket A).
 *
 * Generiert alle deterministischen Basis-Sets (25 prozedurale Kinds
 * + 26 Building-Kinds, je Tier-Größe) als WebP nach
 * public/textures-prebaked/ (gitignored, Build-Artefakt; Vite
 * kopiert public/ nach dist/). Repeat-Varianten werden NICHT
 * prebaked — sie bleiben Laufzeit-Klone des Basis-Sets wie bisher
 * (97 gecachte Sets im Handy-Export waren größtenteils Repeats).
 *
 * Die Pixel kommen aus denselben RGBA-Buildern wie die Runtime-
 * Generierung (buildProceduralTextureRgba / buildBuildingTextureRgba),
 * geladen über Vites SSR-Transform (kein zweiter Generator, kein
 * Drift). Height wird nicht prebaked: Kein Material bindet je
 * displacementMap/bumpMap (Prüfung 28.12.2026).
 *
 * Nicht enthalten, begründet:
 * - Creature-Texturen (18 Kinds, 128–384 px): Buffer-API vorhanden,
 *   aber creatureTextures.ts liegt außerhalb dieses Pakets und die
 *   Kinds stehen in keiner Area-Prepare-Liste (lazy im Mount,
 *   kleine Größen). Folgepaket kann sie mit demselben Manifest-
 *   Format ergänzen (family 'creature').
 * - Botanical-Leaf-Spray (6 Arten): Canvas-2D-Zeichnung ohne
 *   Buffer-API, ~84 Ellipsen je Art = Millisekunden; ein Node-
 *   Rasterizer dafür wäre ein zweiter, driftgefährdeter Generator.
 * - PropMaterials-Eigenarten (weave/ceramic/parchment, 256 px):
 *   Datei außerhalb dieses Pakets, drei kleine Sets.
 *
 * Kodierung: WebP q82; Normal/ORM zusätzlich smartSubsample
 * (Daten-Maps: weniger Kanal-Übersprechen durch Chroma-
 * Subsampling, ~+15 % Größe, ~-25 % Byte-Fehler, gemessen
 * 28.12.2026 an meadow/stone/bark). Dateinamen enthalten einen
 * Content-Hash (sha256/10) — unveränderte Texturen bleiben über
 * Deploys hinweg Cache-API-Hits, geänderte invalidieren sich
 * selbst. Das Manifest ist deterministisch (kein Zeitstempel).
 *
 * Aufruf: npm run build (eingehängt) oder npm run prebake:textures.
 * Dev ohne Prebake: Manifest fehlt -> Runtime generiert wie bisher.
 * PREBAKE_SHARP_PATH erlaubt einen alternativen sharp-Import
 * (lokale Verifikation ohne node_modules-Installation).
 */
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'textures-prebaked');

const WEBP_QUALITY = 82;

async function loadSharp() {
  const override = process.env.PREBAKE_SHARP_PATH;
  const mod = override ? await import(override) : await import('sharp');
  return mod.default ?? mod;
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function encodeWebp(sharp, rgba, size, isDataMap) {
  return sharp(
    Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength),
    { raw: { width: size, height: size, channels: 4 } },
  )
    .removeAlpha()
    .webp({
      quality: WEBP_QUALITY,
      ...(isDataMap ? { smartSubsample: true } : {}),
    })
    .toBuffer();
}

async function writeSet(sharp, sets, family, kind, size, rgba) {
  const files = {};
  await mkdir(path.join(outDir, family), { recursive: true });
  await Promise.all(
    [
      ['albedo', false],
      ['normal', true],
      ['orm', true],
    ].map(async ([channel, isDataMap]) => {
      const encoded = await encodeWebp(sharp, rgba[channel], size, isDataMap);
      const hash = sha256Hex(encoded).slice(0, 10);
      const relativePath = `${family}/${kind}-${size}-${channel}.${hash}.webp`;
      await writeFile(path.join(outDir, relativePath), encoded);
      files[channel] = { path: relativePath, bytes: encoded.length, hash };
    }),
  );
  sets[`${family}:${kind}:${size}`] = {
    family,
    kind,
    size,
    albedo: files.albedo,
    normal: files.normal,
    orm: files.orm,
  };
  return files.albedo.bytes + files.normal.bytes + files.orm.bytes;
}

async function main() {
  const startedAt = Date.now();
  const sharp = await loadSharp();

  // Guard: Nur das eigene Artefakt-Verzeichnis wird geleert.
  if (!outDir.endsWith(path.join('public', 'textures-prebaked'))) {
    throw new Error(`Unerwartetes Ausgabe-Verzeichnis: ${outDir}`);
  }
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const server = await createServer({
    configFile: false,
    root,
    appType: 'custom',
    logLevel: 'warn',
    server: { middlewareMode: true, watch: null },
  });

  const sets = {};
  // Tier-Summen: Was ein Gerät der Stufe für ALLE Kinds laden
  // würde (pro Area nur die Listen-Kinds, also deutlich weniger).
  const tierBytes = {
    proceduralDesktop: 0,
    proceduralMobile: 0,
    proceduralLow: 0,
    buildingDesktop: 0,
    buildingMobile: 0,
  };
  const tierSets = {
    proceduralDesktop: 0,
    proceduralMobile: 0,
    proceduralLow: 0,
    buildingDesktop: 0,
    buildingMobile: 0,
  };

  try {
    const procedural = await server.ssrLoadModule(
      '/src/world/proceduralTextures.ts',
    );
    const building = await server.ssrLoadModule(
      '/src/world/buildingMaterials.ts',
    );

    const tierCapabilities = {
      proceduralDesktop: { isMobile: false, isSoftwareGl: false, deviceTier: 'high' },
      proceduralMobile: { isMobile: true, isSoftwareGl: false, deviceTier: 'high' },
      proceduralLow: { isMobile: true, isSoftwareGl: false, deviceTier: 'low' },
    };

    // Jobs sammeln (identische Größen je Kind nur einmal), dann
    // mit begrenzter Konkurrenz abarbeiten: JS-Generierung ist
    // single-threaded, sharp kodiert in eigenen Threads — der
    // Pool überlappt beides statt seriell zu warten.
    const jobs = [];
    const tierSizeByKind = new Map();
    for (const kind of procedural.ALL_PROCEDURAL_SURFACE_KINDS) {
      const sizeByTier = {};
      for (const [tier, capabilities] of Object.entries(tierCapabilities)) {
        sizeByTier[tier] = procedural.resolveProceduralTextureSize(
          kind,
          capabilities,
        );
      }
      tierSizeByKind.set(`procedural:${kind}`, sizeByTier);
      for (const size of new Set(Object.values(sizeByTier))) {
        jobs.push({
          family: 'procedural',
          kind,
          size,
          makeRgba: () =>
            procedural.buildProceduralTextureRgba(
              procedural.generateSurfaceBuffers(kind, size),
            ),
        });
      }
    }
    for (const kind of building.ALL_BUILDING_SURFACE_KINDS) {
      const spec = building.SURFACE_SPECS[kind];
      const sizeByTier = {
        buildingDesktop: spec.textureSize,
        buildingMobile: spec.mobileTextureSize,
      };
      tierSizeByKind.set(`building:${kind}`, sizeByTier);
      for (const size of new Set(Object.values(sizeByTier))) {
        jobs.push({
          family: 'building',
          kind,
          size,
          makeRgba: () =>
            building.buildBuildingTextureRgba(
              kind,
              building.generateBuildingSurfaceBuffers(kind, size),
            ),
        });
      }
    }

    const bytesBySetKey = new Map();
    let nextJob = 0;
    const worker = async () => {
      while (nextJob < jobs.length) {
        const job = jobs[nextJob];
        nextJob += 1;
        const bytes = await writeSet(
          sharp,
          sets,
          job.family,
          job.kind,
          job.size,
          job.makeRgba(),
        );
        bytesBySetKey.set(`${job.family}:${job.kind}:${job.size}`, bytes);
      }
    };
    await Promise.all([worker(), worker(), worker()]);

    for (const [kindKey, sizeByTier] of tierSizeByKind) {
      for (const [tier, size] of Object.entries(sizeByTier)) {
        tierBytes[tier] += bytesBySetKey.get(`${kindKey}:${size}`);
        tierSets[tier] += 1;
      }
    }
  } finally {
    await server.close();
  }

  const sortedSets = Object.fromEntries(
    Object.entries(sets).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  const contentHash = sha256Hex(
    Buffer.from(JSON.stringify(sortedSets)),
  ).slice(0, 16);
  const manifest = { version: 1, contentHash, sets: sortedSets };
  await writeFile(
    path.join(outDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  const totalFiles = Object.keys(sortedSets).length * 3;
  const totalBytes = Object.values(sortedSets).reduce(
    (sum, set) => sum + set.albedo.bytes + set.normal.bytes + set.orm.bytes,
    0,
  );
  const mb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  console.log(
    `[prebake] ${Object.keys(sortedSets).length} Sets, ${totalFiles} Dateien, ` +
      `${mb(totalBytes)} gesamt (alle Tiers), contentHash ${contentHash}, ` +
      `${((Date.now() - startedAt) / 1000).toFixed(1)} s`,
  );
  for (const tier of Object.keys(tierBytes)) {
    console.log(
      `[prebake] ${tier}: ${tierSets[tier]} Sets, ${mb(tierBytes[tier])}`,
    );
  }
}

main().catch((error) => {
  console.error('[prebake] Fehlgeschlagen:', error);
  process.exit(1);
});
