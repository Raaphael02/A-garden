import {
  completedMilestoneCount,
  currentMilestone,
  isLoadingComplete,
  loadingPercent,
  useLoadingStore,
  type LoadingFlow,
} from '../state/loadingStore';

/**
 * Märchenhafter Ladebildschirm für Erststart, Weltwechsel und Teleport.
 *
 * Die Kulisse ist ein reines Inline-SVG (Dämmerungshimmel, Hügel,
 * Gartenhaus mit warmen Fenstern, Teich, Bäume, Glühwürmchen) – keine
 * Bild-Assets, keine Layout-/Paint-lastigen Animationen: Bewegt werden
 * nur transform/opacity weniger Elemente (Wolken, Glühwürmchen,
 * Laterne), und prefers-reduced-motion schaltet sie ab (index.css).
 *
 * Der Balken zeigt ausschließlich echte Meilensteine (siehe
 * loadingStore): Prozent = abgeschlossene / alle Schritte, dazu
 * Schrittzähler und Phasenbeschriftung, damit der Wert nachvollziehbar
 * ist statt erfunden zu wirken.
 */

function GardenBackdrop() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      <defs>
        <linearGradient id="garden-loading-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#17352b" />
          <stop offset="38%" stopColor="#2e5d4b" />
          <stop offset="68%" stopColor="#7fae8b" />
          <stop offset="88%" stopColor="#e8d9ae" />
          <stop offset="100%" stopColor="#f6ecd7" />
        </linearGradient>
        <radialGradient id="garden-loading-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff3cf" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#f2c879" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f2c879" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="garden-loading-pond" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#bfe0d2" />
          <stop offset="100%" stopColor="#5d8f7b" />
        </linearGradient>
      </defs>

      <rect width="1440" height="900" fill="url(#garden-loading-sky)" />
      <circle cx="1080" cy="330" r="260" fill="url(#garden-loading-sun)" />
      <circle cx="1080" cy="330" r="52" fill="#fff3cf" opacity="0.9" />

      {/* Sterne im oberen Himmel */}
      <g fill="#f6ecd7">
        <circle cx="180" cy="90" r="2.4" opacity="0.8" />
        <circle cx="420" cy="60" r="1.8" opacity="0.6" />
        <circle cx="660" cy="110" r="2.2" opacity="0.7" />
        <circle cx="880" cy="70" r="1.6" opacity="0.5" />
        <circle cx="1240" cy="100" r="2.2" opacity="0.7" />
        <circle cx="1350" cy="180" r="1.7" opacity="0.5" />
        <circle cx="90" cy="210" r="1.7" opacity="0.5" />
        <circle cx="540" cy="170" r="1.5" opacity="0.45" />
      </g>

      {/* Langsam ziehende Wolken (nur transform) */}
      <g fill="#f6ecd7" opacity="0.5" className="garden-loading-cloud">
        <ellipse cx="300" cy="200" rx="150" ry="34" />
        <ellipse cx="390" cy="182" rx="100" ry="28" />
      </g>
      <g
        fill="#f6ecd7"
        opacity="0.38"
        className="garden-loading-cloud garden-loading-cloud-slow"
      >
        <ellipse cx="1020" cy="150" rx="180" ry="36" />
        <ellipse cx="1130" cy="132" rx="110" ry="28" />
      </g>

      {/* Ferne Hügel und Baumreihe */}
      <path
        d="M0 520 Q 240 430 520 500 T 1040 480 T 1440 510 V900 H0 Z"
        fill="#3d6b52"
        opacity="0.85"
      />
      <g fill="#2e5d4b">
        <path d="M120 520 l26 -86 l26 86 Z" />
        <path d="M190 530 l22 -70 l22 70 Z" />
        <path d="M1240 525 l26 -88 l26 88 Z" />
        <path d="M1320 535 l22 -72 l22 72 Z" />
        <circle cx="640" cy="470" r="42" />
        <circle cx="700" cy="485" r="34" />
      </g>

      {/* Mittlere Wiese */}
      <path
        d="M0 620 Q 360 540 760 600 T 1440 590 V900 H0 Z"
        fill="#4c7a57"
      />

      {/* Gartenhaus mit warm erleuchteten Fenstern */}
      <g>
        <rect x="235" y="560" width="170" height="118" rx="8" fill="#5d4632" />
        <path d="M215 568 L320 492 L425 568 Z" fill="#3c2d20" />
        <rect x="262" y="592" width="38" height="44" rx="5" fill="#f2c879" />
        <rect x="340" y="592" width="38" height="44" rx="5" fill="#f7d99a" />
        <rect x="306" y="606" width="30" height="72" rx="6" fill="#463322" />
        <circle cx="320" cy="530" r="13" fill="#f2c879" opacity="0.9" />
      </g>

      {/* Großer Wiesenbaum rechts */}
      <g>
        <path
          d="M1178 700 q6 -120 -14 -196 l26 -4 q16 84 14 200 Z"
          fill="#4a3826"
        />
        <circle cx="1180" cy="440" r="104" fill="#35634a" />
        <circle cx="1096" cy="492" r="70" fill="#3d7052" />
        <circle cx="1266" cy="492" r="72" fill="#2e5d4b" />
        <circle cx="1186" cy="398" r="66" fill="#477c5b" />
        {/* Hängende Laterne, sanft schwingend */}
        <g className="garden-loading-lantern">
          <line x1="1108" y1="512" x2="1108" y2="556" stroke="#3c2d20" strokeWidth="3" />
          <rect x="1094" y="556" width="28" height="36" rx="7" fill="#f2c879" />
          <rect x="1094" y="556" width="28" height="8" rx="4" fill="#5d4632" />
        </g>
      </g>

      {/* Vordergrund-Wiese mit Weg und Teich */}
      <path
        d="M0 740 Q 420 670 900 720 T 1440 710 V900 H0 Z"
        fill="#5d8a5e"
      />
      <path
        d="M330 900 q26 -96 6 -196 l44 0 q16 104 30 196 Z"
        fill="#d9c49a"
        opacity="0.85"
      />
      <ellipse cx="880" cy="800" rx="270" ry="58" fill="url(#garden-loading-pond)" />
      <ellipse
        cx="880"
        cy="788"
        rx="190"
        ry="34"
        fill="#eaf3df"
        opacity="0.35"
        className="garden-loading-pond-shimmer"
      />
      <g fill="#7fb069">
        <ellipse cx="790" cy="806" rx="30" ry="9" />
        <ellipse cx="950" cy="822" rx="36" ry="10" />
        <ellipse cx="880" cy="786" rx="24" ry="8" />
      </g>
      <circle cx="796" cy="800" r="7" fill="#e8a2bf" />
      <circle cx="946" cy="816" r="8" fill="#f6ecd7" />

      {/* Blumenpunkte auf der Wiese */}
      <g>
        <circle cx="150" cy="790" r="6" fill="#e8a2bf" />
        <circle cx="230" cy="830" r="5" fill="#f2c879" />
        <circle cx="520" cy="800" r="6" fill="#f6ecd7" />
        <circle cx="620" cy="850" r="5" fill="#e8a2bf" />
        <circle cx="1240" cy="800" r="6" fill="#f2c879" />
        <circle cx="1340" cy="845" r="5" fill="#e8a2bf" />
        <circle cx="90" cy="855" r="5" fill="#f6ecd7" />
      </g>

      {/* Glühwürmchen (nur opacity/transform, wenige Elemente) */}
      <g fill="#ffe9a8">
        <circle cx="480" cy="640" r="4" className="garden-loading-firefly" />
        <circle
          cx="700"
          cy="600"
          r="3.4"
          className="garden-loading-firefly garden-loading-firefly-delay-1"
        />
        <circle
          cx="1020"
          cy="650"
          r="4"
          className="garden-loading-firefly garden-loading-firefly-delay-2"
        />
        <circle
          cx="180"
          cy="700"
          r="3.2"
          className="garden-loading-firefly garden-loading-firefly-delay-3"
        />
        <circle
          cx="1300"
          cy="690"
          r="3.6"
          className="garden-loading-firefly garden-loading-firefly-delay-1"
        />
      </g>
    </svg>
  );
}

export interface GardenLoadingScreenViewProps {
  flow: LoadingFlow;
  canRetry: boolean;
  onRetry: () => void;
  errorDetail?: string | null;
}

/**
 * Reine Ansicht (ohne Store-Zugriff), damit sie auch als
 * Error-Boundary-Fallback mit synthetischem Flow dienen kann.
 */
export function GardenLoadingScreenView({
  flow,
  canRetry,
  onRetry,
  errorDetail,
}: GardenLoadingScreenViewProps) {
  const percent = loadingPercent(flow);
  const complete = isLoadingComplete(flow);
  const phase = currentMilestone(flow);
  const doneCount = completedMilestoneCount(flow);
  const totalCount = flow.milestones.length;

  const headline =
    flow.kind === 'initial'
      ? 'Dein Garten wird vorbereitet …'
      : `${flow.targetLabel ?? 'Dein Garten'} wird vorbereitet …`;

  return (
    <div
      role={flow.error ? 'alert' : 'status'}
      aria-live="polite"
      aria-label={headline}
      className={`fixed inset-0 z-[90] overflow-hidden transition-opacity duration-500 ${
        complete
          ? 'pointer-events-none opacity-0'
          : 'pointer-events-auto opacity-100'
      }`}
      style={{ backgroundColor: '#1d3b30' }}
    >
      <GardenBackdrop />
      <div className="relative flex h-full flex-col items-center justify-end px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:justify-center">
        <div className="w-full max-w-md rounded-3xl border border-[#f6ecd7]/25 bg-[#14291f]/94 px-6 py-5 text-center text-[#f6ecd7] shadow-2xl">
          <p className="font-display text-sm tracking-[0.22em] text-[#f2c879] uppercase">
            A Garden for You
          </p>
          <h1 className="font-display mt-1.5 text-2xl leading-snug font-semibold">
            {headline}
          </h1>

          {flow.error ? (
            <>
              <p className="mt-3 text-sm leading-relaxed text-[#f6ecd7]/90">
                {flow.error}
              </p>
              <p className="mt-1.5 text-xs text-[#f6ecd7]/70">
                Dein Spielstand ist davon nicht betroffen.
              </p>
              {errorDetail && (
                <p className="mt-2 rounded-xl bg-black/25 px-3 py-1.5 font-mono text-[11px] leading-snug break-words text-[#f6ecd7]/75">
                  {errorDetail}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {canRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="min-h-[44px] rounded-full bg-[#f2c879] px-5 py-2.5 text-sm font-semibold text-[#26332b] shadow transition hover:bg-[#f7d99a] active:scale-95"
                  >
                    Erneut versuchen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="min-h-[44px] rounded-full border border-[#f6ecd7]/35 px-5 py-2.5 text-sm font-medium text-[#f6ecd7] transition hover:bg-[#f6ecd7]/10 active:scale-95"
                >
                  Seite neu laden
                </button>
              </div>
            </>
          ) : (
            <>
              <div
                role="progressbar"
                aria-label="Ladefortschritt"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-valuetext={`${percent} Prozent, Schritt ${Math.min(doneCount + 1, totalCount)} von ${totalCount}: ${phase?.label ?? 'Fertig'}`}
                className="relative mt-5 h-3 overflow-hidden rounded-full bg-[#f6ecd7]/18"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7fb069] via-[#a7c957] to-[#f2c879] transition-[width] duration-500 ease-out"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="text-left text-[#f6ecd7]/85">
                  {phase ? `${phase.label} …` : 'Bereit'}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {percent}&nbsp;%
                </span>
              </div>
              <p className="mt-1 text-left text-xs text-[#f6ecd7]/60">
                Schritt {Math.min(doneCount + 1, totalCount)} von {totalCount}
                {flow.phaseDetail ? ` · ${flow.phaseDetail}` : ''}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Veil über der gesamten App: sichtbar, solange ein Lade-Flow läuft,
 * blendet bei 100 % sanft aus und wird danach vom Controller
 * abgemeldet (clearFlow). Ersetzt den früheren fast weißen
 * Teleport-Übergang.
 */
export function GardenLoadingScreen() {
  const flow = useLoadingStore((state) => state.flow);
  const canRetry = useLoadingStore((state) => state.canRetry);
  const retry = useLoadingStore((state) => state.retry);

  if (!flow) return null;
  return (
    <GardenLoadingScreenView flow={flow} canRetry={canRetry} onRetry={retry} />
  );
}
