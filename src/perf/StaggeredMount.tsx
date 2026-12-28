import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { createStaggerGate } from './staggerGate';
import { staggerMountFinished, staggerMountStarted } from './areaSwitch';

/**
 * Mountet Kinder erst `delayFrames` Render-Frames nach dem eigenen
 * Mount (siehe staggerGate.ts). Per `key={currentArea}` in
 * GardenCanvas zurückgesetzt, sodass die Staffelung bei jedem
 * Weltwechsel greift.
 *
 * Registry-Kopplung (Perf-Pass 5, Paket B): Ausstehende Layer
 * zählen in der areaSwitch-Registry; das Batch-/Enthüllungs-Gate
 * wartet auf echte ausstehende Layer statt auf eine Frame-Karenz
 * (die bei Compile-Stall-Frames oder Fallback-Timer-Mounts zu
 * früh öffnen konnte). Der Eltern-Effekt läuft nach den
 * Layout-Effekten der Kinder, ihre Batches sind beim
 * Fertig-Signal also bereits registriert.
 *
 * Fallback-Timer: Falls der Render-Loop steht (Tab im Hintergrund,
 * Kontextverlust-Pause), mounten die Kinder trotzdem — gestaffelt
 * nach delayFrames, damit nicht alle Layer im selben Task mounten
 * (vorher: alle nach 1 s gleichzeitig, ein Mount-Block).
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
  const registeredRef = useRef(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (delayFrames <= 0 || finishedRef.current) return;
    if (!registeredRef.current) {
      registeredRef.current = true;
      staggerMountStarted();
    }
    if (mounted && !finishedRef.current) {
      finishedRef.current = true;
      staggerMountFinished();
    }
  }, [delayFrames, mounted]);

  useEffect(
    () => () => {
      // Unmount vor dem Mount (Wechsel/Tier-Remount): Registry
      // ausgleichen, sonst wartet das Gate auf einen toten Layer.
      if (registeredRef.current && !finishedRef.current) {
        staggerMountFinished();
      }
      // Zurücksetzen für StrictMode-Remount derselben Instanz:
      // Der Effekt registriert dann erneut (und meldet ggf.
      // sofort fertig, wenn schon gemountet).
      registeredRef.current = false;
      finishedRef.current = false;
    },
    [],
  );

  useFrame(() => {
    if (!mounted && gateRef.current.tick()) {
      setMounted(true);
    }
  });

  useEffect(() => {
    if (mounted) return;
    const timer = window.setTimeout(
      () => setMounted(true),
      600 + delayFrames * 250,
    );
    return () => window.clearTimeout(timer);
  }, [mounted, delayFrames]);

  return mounted ? <>{children}</> : null;
}
