import { useSyncExternalStore } from 'react';
import {
  Bird,
  Droplets,
  Footprints,
  Hand,
  MousePointerClick,
  Music,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  AUDIO_CATEGORIES,
  audioMixer,
  type AudioCategoryId,
} from '../audio/audioMixer';

const CATEGORY_ICONS: Record<AudioCategoryId, typeof Music> = {
  music: Music,
  ambience: Wind,
  water: Droplets,
  animals: Bird,
  interactions: Hand,
  footsteps: Footprints,
  ui: MousePointerClick,
  effects: Sparkles,
};

interface VolumeRowProps {
  label: string;
  description: string;
  Icon: typeof Music;
  volume: number;
  muted: boolean;
  emphasized?: boolean;
  onVolumeChange: (percent: number) => void;
  onToggleMuted: () => void;
}

function VolumeRow({
  label,
  description,
  Icon,
  volume,
  muted,
  emphasized = false,
  onVolumeChange,
  onToggleMuted,
}: VolumeRowProps) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl px-3 py-2 ${
        emphasized
          ? 'border border-[#3b6b4c]/25 bg-[#eef3ec]'
          : 'bg-white/60'
      }`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${muted ? 'text-[#9aa79d]' : 'text-[#3b6b4c]'}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={`audio-volume-${label}`}
            className={`truncate text-xs ${emphasized ? 'font-semibold' : 'font-medium'} text-[#1f2e24]`}
          >
            {label}
          </label>
          <span className="shrink-0 text-[11px] font-medium text-[#4a5d51] tabular-nums">
            {muted ? 'Stumm' : `${volume} %`}
          </span>
        </div>
        <p className="truncate text-[11px] text-[#6d7c71]">{description}</p>
        <input
          id={`audio-volume-${label}`}
          type="range"
          min={0}
          max={100}
          step={1}
          value={volume}
          disabled={muted}
          aria-label={`${label} Lautstärke in Prozent`}
          onChange={(event) => onVolumeChange(Number(event.target.value))}
          className="mt-1 h-1.5 w-full cursor-pointer accent-[#3b6b4c] disabled:cursor-not-allowed disabled:opacity-40"
        />
      </div>
      <button
        type="button"
        onClick={onToggleMuted}
        aria-label={muted ? `${label} wieder hörbar machen` : `${label} stummschalten`}
        aria-pressed={muted}
        className={`flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg transition-colors ${
          muted
            ? 'bg-[#e8e2d8] text-[#8a6d3b]'
            : 'text-[#475b4e] hover:bg-[#e6ece4]'
        }`}
      >
        {muted ? (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

/**
 * Audio-Einstellungsmenü: Gesamtregler plus Regler je Kategorie
 * (0–100 %, einzeln stummschaltbar). Änderungen wirken sofort über
 * den Mixer und werden von ihm persistiert (eigener localStorage-
 * Key, unabhängig vom Spielstand) – nach Neustart wiederhergestellt.
 */
export function AudioSettingsPanel() {
  const settings = useSyncExternalStore(
    audioMixer.subscribe,
    audioMixer.getSnapshot,
  );

  return (
    <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#1f2e24]">
            Klang & Lautstärke
          </p>
          <p className="mt-0.5 text-[11px] text-[#4a5d51]">
            Jede Klangart einzeln regeln oder stummschalten – wirkt
            sofort und bleibt gespeichert.
          </p>
        </div>
        <button
          type="button"
          onClick={() => audioMixer.resetToDefaults()}
          className="flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#26332b]/15 bg-white px-2.5 py-1 text-[11px] font-medium text-[#36473c] transition-colors hover:bg-[#e6ece4]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Standard</span>
        </button>
      </div>

      <VolumeRow
        label="Gesamtlautstärke"
        description="Skaliert alle Klangarten gemeinsam"
        Icon={Volume2}
        volume={settings.masterVolume}
        muted={settings.masterMuted}
        emphasized
        onVolumeChange={(percent) => audioMixer.setVolume('master', percent)}
        onToggleMuted={() => audioMixer.toggleMuted('master')}
      />

      <div className="space-y-1">
        {AUDIO_CATEGORIES.map((category) => (
          <VolumeRow
            key={category.id}
            label={category.label}
            description={category.description}
            Icon={CATEGORY_ICONS[category.id]}
            volume={settings.volumes[category.id]}
            muted={settings.muted[category.id]}
            onVolumeChange={(percent) =>
              audioMixer.setVolume(category.id, percent)
            }
            onToggleMuted={() => audioMixer.toggleMuted(category.id)}
          />
        ))}
      </div>
    </div>
  );
}
