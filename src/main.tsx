import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle } from 'lucide-react';
import App from './App.tsx';
import { loadDeviceUiPrefs, translate } from './i18n';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const lang = loadDeviceUiPrefs().lang;
    return {
      hasError: true,
      errorMessage: error?.message || translate(lang, 'error.unknown')
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('VocabMin ErrorBoundary caught runtime error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const lang = loadDeviceUiPrefs().lang;
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-canvas text-ink">
          <div className="max-w-md w-full p-6 rounded-xl bg-surface border border-border-subtle space-y-4 text-center">
            <div className="w-11 h-11 mx-auto rounded-xl bg-warn-soft text-warn flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold">{translate(lang, 'error.boundary_title')}</h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              {translate(lang, 'error.boundary_desc')}
            </p>
            {this.state.errorMessage && (
              <p className="text-xs font-mono text-danger bg-danger-soft rounded-lg p-2.5 break-words">
                {this.state.errorMessage.slice(0, 200)}
              </p>
            )}
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
              >
                {translate(lang, 'error.boundary_recover')}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
              >
                {translate(lang, 'error.boundary_reload')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
