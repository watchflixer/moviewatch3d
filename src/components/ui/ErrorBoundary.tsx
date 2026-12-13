import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0B0F] text-white p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#14151C] border border-white/10 p-8 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold">Something interrupted playback</h2>
            <p className="text-sm text-[#9AA1B2]">
              An unexpected error occurred while rendering this view. Reload to recover cleanly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812] transition-colors"
            >
              Reload AllFlix
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
