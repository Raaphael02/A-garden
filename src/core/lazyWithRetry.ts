import {
  Component,
  lazy,
  type ComponentType,
  type ErrorInfo,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';

const RELOAD_STORAGE_KEY = 'a-garden:dynamic-reload';
const RELOAD_COOLDOWN_MS = 30_000;

function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Loading chunk') ||
    message.includes('Outdated Optimize Dep') ||
    message.includes('Unable to preload CSS')
  );
}

function trySingleReload(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { key?: string; at?: number };
      if (
        typeof parsed.at === 'number' &&
        Date.now() - parsed.at < RELOAD_COOLDOWN_MS
      ) {
        return false;
      }
    }
    window.sessionStorage.setItem(
      RELOAD_STORAGE_KEY,
      JSON.stringify({ key, at: Date.now() }),
    );
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Wraps React.lazy with short backoff retries for transient dev-server / proxy
 * fetch errors and a guarded one-shot page reload if an outdated chunk or
 * Vite optimize-dep hash forces a hard refresh.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  reloadKey: string,
): LazyExoticComponent<T> {
  return lazy(async () => {
    const retryDelays = [250, 750];
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        return await loader();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err) || attempt === retryDelays.length) {
          break;
        }
        await waitMs(retryDelays[attempt]);
      }
    }

    if (isDynamicImportError(lastError) && trySingleReload(reloadKey)) {
      return new Promise<{ default: T }>(() => {
        // Reload is already underway; keep Suspense pending until navigation completes.
      });
    }

    throw lastError;
  });
}

export function installDynamicImportRecovery(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    if (trySingleReload('vite-preload')) {
      event.preventDefault();
    }
  });
}

interface DynamicImportBoundaryProps {
  fallback?: ReactNode;
  children: ReactNode;
}

interface DynamicImportBoundaryState {
  hasError: boolean;
}

export class DynamicImportBoundary extends Component<
  DynamicImportBoundaryProps,
  DynamicImportBoundaryState
> {
  override state: DynamicImportBoundaryState = { hasError: false };

  static getDerivedStateFromError(): DynamicImportBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fallback suppresses unhandled dynamic-import crashes inside R3F/overlays.
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
