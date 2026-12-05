import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Captured cleanly by boundary UI without crashing the Seeker WebView
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-black px-6 text-center text-[#FAFAFA]">
          <div className="w-full max-w-[360px] rounded-2xl border border-white/[0.08] bg-[#0E0E10] p-6">
            <h2 className="text-base font-semibold tracking-tight">Something went wrong</h2>
            <p className="mt-2 text-xs text-[#8E8E93]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-5 w-full rounded-full bg-[#FAFAFA] py-2.5 text-xs font-semibold text-black active:scale-[0.98]"
            >
              Reload SONDE
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
