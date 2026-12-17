import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { createStaggerGate } from './staggerGate';

/**
 * Mountet Kinder erst `delayFrames` Render-Frames nach dem eigenen
 * Mount (siehe staggerGate.ts). Per `key={currentArea}` in
 * GardenCanvas zurückgesetzt, sodass die Staffelung bei jedem
 * Weltwechsel greift.
 *
 * Fallback-Timer: Falls der Render-Loop steht (Tab im Hintergrund,
 * Kontextverlust-Pause), mounten die Kinder spätestens nach einer
 * Sekunde trotzdem – nie dauerhaft fehlende Szenerie.
 */
export function StaggeredMount({
  delayFrames,
  children,
}: {
  delayFrames: number;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(delayFrames <= 0);
  const gateRef = useRef(createStaggerGate(delayFrames));

  useFrame(() => {
    if (!mounted && gateRef.current.tick()) {
      setMounted(true);
    }
  });

  useEffect(() => {
    if (mounted) return;
    const timer = window.setTimeout(() => setMounted(true), 1000);
    return () => window.clearTimeout(timer);
  }, [mounted]);

  return mounted ? <>{children}</> : null;
}
