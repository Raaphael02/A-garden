import { Component, type ReactNode } from 'react';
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
  override state: GardenErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): GardenErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown): void {
    // Nur Diagnose in der Konsole; die Nutzeransicht bleibt ruhig und
    // ohne technische Details.
    console.error('A Garden for You: unerwarteter Fehler', error);
  }

  private handleRetry = (): void => {
    this.props.onRetry?.();
    this.setState({ hasError: false });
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
        />
      </div>
    );
  }
}
