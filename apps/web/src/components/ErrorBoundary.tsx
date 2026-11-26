import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      console.error('render failed', error.message, info.componentStack);
    } catch {
      return;
    }
  }

  private reload = (): void => {
    try {
      window.location.reload();
    } catch (err: any) {
      console.error('reload failed', err?.message);
    }
  };

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <main className="page">
        <section className="panel">
          <h2>Something went wrong</h2>
          <p className="error">{this.state.error.message}</p>
          <button type="button" onClick={this.reload}>Reload</button>
        </section>
      </main>
    );
  }
}
