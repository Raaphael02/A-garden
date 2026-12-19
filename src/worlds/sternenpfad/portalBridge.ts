import { create } from 'zustand';

interface SternenpfadPortalState {
  active: boolean;
  enter: () => void;
  exit: () => void;
}

function readInitialPortalState(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('world') === 'sternenpfad';
  } catch {
    return false;
  }
}

export const useSternenpfadPortalStore = create<SternenpfadPortalState>(
  (set) => ({
    active: readInitialPortalState(),
    enter: () => set({ active: true }),
    exit: () => set({ active: false }),
  }),
);
