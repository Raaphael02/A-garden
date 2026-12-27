import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Eye, Footprints, Hand } from 'lucide-react';
import {
  triggerNearestCharacterInteraction,
  useNearbyInteractiveTarget,
} from '../character/characterInteractivity';
import { characterVirtualInput } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';

const JOYSTICK_MAX_RADIUS = 38;
const JOYSTICK_DEADZONE = 5;

function detectInitialTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouchPoints = (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || hasTouchPoints;
}

export function TouchControlsOverlay({
  houseMenuCollapsed = false,
}: {
  houseMenuCollapsed?: boolean;
}) {
  const [touchActive, setTouchActive] = useState<boolean>(detectInitialTouchDevice);
  const knobRef = useRef<HTMLSpanElement | null>(null);
  const setKnobOffset = (offset: { x: number; y: number }) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
    }
  };
  const [joystickEngaged, setJoystickEngaged] = useState(false);

  const hudVisible = useGameStore((state) => state.hudVisible);
  const journalOpen = useGameStore((state) => state.journalOpen);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const slowWalkEnabled = useGameStore((state) => state.slowWalkEnabled);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const activeCustomMomentId = useGameStore(
    (state) => state.activeCustomMomentId,
  );
  const activeSurpriseId = useGameStore((state) => state.activeSurpriseId);
  const houseCustomizerOpen = useGameStore((state) => state.houseCustomizerOpen);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const characterPose = useGameStore((state) => state.characterPose);
  const selectedPlantId = useGameStore((state) => state.selectedPlantId);
  const selectedDecorationId = useGameStore(
    (state) => state.selectedDecorationId,
  );
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const toggleSlowWalk = useGameStore((state) => state.toggleSlowWalk);

  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Activate automatically on first touch pointer event (helps hybrid tablets/phones)
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        setTouchActive(true);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  // Reset virtual inputs if controls hide (e.g. modal opened or camera switched)
  const shouldRender =
    touchActive &&
    hudVisible &&
    !journalOpen &&
    !photoModeActive &&
    cameraMode === 'character' &&
    !activeMemoryId &&
    !activeCustomMomentId &&
    !activeSurpriseId;

  const nearbyTarget = useNearbyInteractiveTarget(shouldRender);

  const hasActiveInteractionCard = Boolean(
    selectedPlantId ||
      selectedDecorationId ||
      activeMemoryId ||
      activeCustomMomentId ||
      activeSurpriseId ||
      houseCustomizerOpen ||
      characterPose !== 'stand',
  );

  useEffect(() => {
    if (!shouldRender) {
      joyPointerIdRef.current = null;
      lookPointerIdRef.current = null;
      characterVirtualInput.moveX = 0;
      characterVirtualInput.moveY = 0;
      characterVirtualInput.sprint = false;
      characterVirtualInput.lookDeltaX = 0;
      characterVirtualInput.lookDeltaY = 0;
      // Reset joystick visuals when the overlay is hidden.
      setKnobOffset({ x: 0, y: 0 });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setJoystickEngaged(false);
    }
  }, [shouldRender]);

  if (!shouldRender) {
    return null;
  }

  const updateJoystickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - joyOriginRef.current.x;
    const dy = clientY - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);

    if (dist < JOYSTICK_DEADZONE) {
      characterVirtualInput.moveX = 0;
      characterVirtualInput.moveY = 0;
      characterVirtualInput.sprint = false;
      setKnobOffset({ x: dx * 0.5, y: dy * 0.5 });
      return;
    }

    const clamped = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const nx = dx / dist;
    const ny = dy / dist;
    const strength = (clamped - JOYSTICK_DEADZONE) / (JOYSTICK_MAX_RADIUS - JOYSTICK_DEADZONE);

    characterVirtualInput.moveX = nx * strength;
    characterVirtualInput.moveY = -ny * strength;
    characterVirtualInput.sprint = strength > 0.92 && !slowWalkEnabled;

    setKnobOffset({
      x: nx * clamped,
      y: ny * clamped,
    });
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    characterVirtualInput.moveX = 0;
    characterVirtualInput.moveY = 0;
    characterVirtualInput.sprint = false;
    setKnobOffset({ x: 0, y: 0 });
    setJoystickEngaged(false);
  };

  // Daumen-Zonen an den Rändern, Safe-Area inklusive. Im Hochformat
  // sitzen Joystick/Aktionen über dem Dock (Werkzeuge + Kontextleiste
  // ≈ 132 px, siehe responsiveLayout.bottomReservePx), damit sie weder
  // Menüs verdecken noch von ihnen verdeckt werden; quer rücken sie in
  // die unteren Ecken, weil das Dock dort schmal in der Mitte liegt.
  // Eingeklapptes Wohnhaus-Menü: kein Dock, Steuerung in die Ecken.
  // Ausgeklappt im Haus ist der untere Stapel höher (Haus-Leiste +
  // Kontextleiste + Werkzeuge ≈ 12 rem), sonst überlappten Joystick
  // und Aktionen die Menüs im Hochformat.
  // Vollständige Klassen-Literale (Tailwind-Scan), keine Interpolation.
  const leftJoystickPosition = houseMenuCollapsed
    ? 'bottom-[calc(var(--safe-bottom)+0.75rem)] left-[calc(var(--safe-left)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:left-[calc(var(--safe-left)+1rem)]'
    : playerInsideGardenHouse
      ? 'bottom-[calc(var(--safe-bottom)+12rem)] left-[calc(var(--safe-left)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:left-[calc(var(--safe-left)+1rem)]'
      : 'bottom-[calc(var(--safe-bottom)+8.75rem)] left-[calc(var(--safe-left)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:left-[calc(var(--safe-left)+1rem)]';

  const rightControlsPosition = houseMenuCollapsed
    ? 'bottom-[calc(var(--safe-bottom)+0.75rem)] right-[calc(var(--safe-right)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:right-[calc(var(--safe-right)+1rem)]'
    : hasActiveInteractionCard
      ? 'bottom-[calc(var(--safe-bottom)+15rem)] right-[calc(var(--safe-right)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:right-[calc(var(--safe-right)+1rem)]'
      : playerInsideGardenHouse
        ? 'bottom-[calc(var(--safe-bottom)+12rem)] right-[calc(var(--safe-right)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:right-[calc(var(--safe-right)+1rem)]'
        : 'bottom-[calc(var(--safe-bottom)+8.75rem)] right-[calc(var(--safe-right)+0.625rem)] landscape:bottom-[calc(var(--safe-bottom)+0.75rem)] landscape:right-[calc(var(--safe-right)+1rem)]';

  return (
    <>
      {/* Left Virtual Movement Joystick */}
      <div
        role="application"
        aria-label="Bewegungs-Joystick"
        className={`pointer-events-auto fixed ${leftJoystickPosition} z-20 flex h-[88px] w-[88px] sm:h-24 sm:w-24 landscape:h-[88px] landscape:w-[88px] touch-none select-none items-center justify-center rounded-full border border-[#26332b]/18 bg-[#f6f4ee]/75 shadow-sm transition-opacity`}
        onPointerDown={(e) => {
          if (joyPointerIdRef.current !== null) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          joyPointerIdRef.current = e.pointerId;
          const rect = e.currentTarget.getBoundingClientRect();
          joyOriginRef.current = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
          setJoystickEngaged(true);
          updateJoystickFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (joyPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          updateJoystickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (joyPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          resetJoystick();
        }}
        onPointerCancel={(e) => {
          if (joyPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          resetJoystick();
        }}
      >
        {/* Subtle cross-hair reference */}
        <span
          ref={knobRef}
          aria-hidden="true"
          className="h-14 w-14 rounded-full border border-[#26332b]/12"
        />
        {/* Thumb knob */}
        <span
          aria-hidden="true"
          className={`absolute h-11 w-11 rounded-full border border-[#26332b]/20 shadow-sm transition-colors ${
            joystickEngaged ? 'bg-[#3b6b4c]' : 'bg-[#fbfaf6]'
          }`}
        />
      </div>

      {/* Right Camera Swipe Pad & Quick Thumb Action Buttons */}
      <div
        className={`pointer-events-auto fixed ${rightControlsPosition} z-20 flex flex-col items-end gap-1.5 landscape:gap-1 touch-none select-none`}
      >
        {/* Right-side dedicated camera swipe pad for simultaneous dual-thumb play */}
        <div
          role="application"
          aria-label="Kamera drehen"
          title="Wischen zum Kamera drehen"
          className="flex h-12 w-[76px] landscape:h-11 landscape:w-[72px] touch-none items-center justify-center rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/70 text-[#36473c] shadow-sm active:bg-[#e8efe5]/85"
          onPointerDown={(e) => {
            if (lookPointerIdRef.current !== null) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            lookPointerIdRef.current = e.pointerId;
            lookLastRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (lookPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            const dx = e.clientX - lookLastRef.current.x;
            const dy = e.clientY - lookLastRef.current.y;
            lookLastRef.current = { x: e.clientX, y: e.clientY };
            characterVirtualInput.lookDeltaX += dx;
            characterVirtualInput.lookDeltaY += dy;
          }}
          onPointerUp={(e) => {
            if (lookPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            lookPointerIdRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (lookPointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            lookPointerIdRef.current = null;
          }}
        >
          <Eye className="h-4 w-4 opacity-70" aria-hidden="true" />
        </div>

        {/* Contextual Touch Interaction Button when near flower, memory, or decoration */}
        {nearbyTarget && !hasActiveInteractionCard && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerNearestCharacterInteraction();
            }}
            aria-label={`${nearbyTarget.actionLabel}: ${nearbyTarget.title}`}
            className="flex min-h-[46px] max-w-[min(224px,56dvw)] items-center gap-2 rounded-2xl border border-[#3b6b4c]/35 bg-[#3b6b4c] px-3.5 py-2 text-left text-xs font-medium text-white shadow-md active:scale-95"
          >
            <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-tight">{nearbyTarget.actionLabel}</span>
          </button>
        )}

        {/* Ergonomic Jump + Walk Speed Toggle Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleSlowWalk();
            }}
            aria-label={slowWalkEnabled ? 'Ruhiges Gehen aus' : 'Ruhiges Gehen an'}
            title={slowWalkEnabled ? 'Schlendern aktiv' : 'Gehen / Laufen'}
            className={`flex h-11 min-w-[44px] items-center justify-center rounded-2xl border border-[#26332b]/15 px-3 text-xs font-medium shadow-sm transition-colors active:scale-95 ${
              slowWalkEnabled
                ? 'bg-[#3b6b4c] text-white'
                : 'bg-[#f6f4ee]/92 text-[#26332b]'
            }`}
          >
            <Footprints className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              characterVirtualInput.jumpQueued = true;
            }}
            aria-label="Hüpfen"
            title="Hüpfen"
            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 text-[#26332b] shadow-sm active:scale-95 active:bg-[#e6ece4]"
          >
            <ArrowUp className="h-5 w-5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
}
