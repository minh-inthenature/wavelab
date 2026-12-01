import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('WaveLab UI ErrorBoundary caught error:', error, info);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-2xl rounded-md border border-red-500/30 bg-[#0E0E11] p-6 text-[#F4F4F5]">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold tracking-[-0.02em] text-red-200">
                  Workspace Render Interrupted
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                  {this.state.errorMessage}
                </p>
              </div>
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#2E2E36] hover:bg-[#1A1A20]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reload View
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
