import { useEffect } from 'react';
import { sternenpfadAudio } from './audio';
import { SternenpfadCanvas } from './SternenpfadCanvas';
import { SternenpfadOverlay } from './SternenpfadOverlay';
import { useSternenpfadStore } from './store';

interface SternenpfadWorldProps {
  onExit: () => void;
}

export function SternenpfadWorld({ onExit }: SternenpfadWorldProps) {
  const hydrate = useSternenpfadStore((s) => s.hydrate);
  const clearTransientEffects = useSternenpfadStore(
    (s) => s.clearTransientEffects,
  );

  useEffect(() => {
    void hydrate();
    return () => {
      sternenpfadAudio.dispose();
      clearTransientEffects();
    };
  }, [hydrate, clearTransientEffects]);

  return (
    <section
      aria-label="Sternenpfad der Erinnerungen"
      className="relative h-dvh w-full overflow-hidden bg-[#100d29]"
    >
      <SternenpfadCanvas />
      <SternenpfadOverlay onExit={onExit} />
    </section>
  );
}
