import { Component, type ReactNode } from 'react';
import { resetGraphicsCapabilitiesCache } from '../core/graphics';
import {
  createLoadingFlow,
  failLoadingFlow,
  completeMilestone,
} from '../state/loadingStore';
import { GardenLoadingScreenView } from './GardenLoadingScreen';

interface GardenErrorBoundaryProps {
  children: ReactNode;
  /**
   * Wird bei „Erneut versuchen" aufgerufen, bevor die Kinder neu
   * gemountet werden (z. B. Lade-Flow für den Canvas-Remount
   * zurücksetzen).
   */
  onRetry?: () => void;
}

interface GardenErrorBoundaryState {
  hasError: boolean;
  errorDetail: string | null;
}

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    const raw = `${error.name}: ${error.message}`.trim();
    return raw.slice(0, 160);
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error.trim().slice(0, 160);
  }
  return 'Unbekannter Laufzeitfehler';
}

/**
 * Fängt Render-/Chunk-Fehler der App ab, statt einen weißen bzw.
 * leeren Bildschirm zu hinterlassen (React würde sonst den ganzen
 * Baum abräumen). Die Fehleransicht nutzt dieselbe Gartenkulisse wie
 * der Ladebildschirm und bietet Retry (Subtree-Remount) sowie einen
 * Seiten-Reload an.
 */
export class GardenErrorBoundary extends Component<
  GardenErrorBoundaryProps,
  GardenErrorBoundaryState
> {
  override state: GardenErrorBoundaryState = {
    hasError: false,
    errorDetail: null,
  };

  static getDerivedStateFromError(error: unknown): GardenErrorBoundaryState {
    return {
      hasError: true,
      errorDetail: formatErrorDetail(error),
    };
  }

  override componentDidCatch(error: unknown): void {
    console.error('A Garden for You: unerwarteter Fehler', error);
  }

  private handleRetry = (): void => {
    resetGraphicsCapabilitiesCache();
    this.props.onRetry?.();
    this.setState({ hasError: false, errorDetail: null });
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    // Synthetischer Flow nur für die Ansicht: Shell und Spielstand
    // waren bereits da, der Fehler kam danach.
    let flow = createLoadingFlow('initial', null);
    flow = completeMilestone(flow, 'shell') ?? flow;
    flow = completeMilestone(flow, 'save') ?? flow;
    flow =
      failLoadingFlow(
        flow,
        'Beim Aufbau des Gartens ist etwas schiefgelaufen. Du kannst es erneut versuchen oder die Seite neu laden.',
      ) ?? flow;
    return (
      <div className="relative z-[100]">
        <GardenLoadingScreenView
          flow={flow}
          canRetry
          onRetry={this.handleRetry}
          errorDetail={this.state.errorDetail}
        />
      </div>
    );
  }
}
