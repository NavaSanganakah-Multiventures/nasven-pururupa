'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { formatFirestoreUserMessage, getQuotaUpgradeUrl, isQuotaExceededError } from '@/lib/firestore-errors';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  showUpgradeLink: boolean;
}

export class FirestoreErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '', showUpgradeLink: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: formatFirestoreUserMessage(error),
      showUpgradeLink: isQuotaExceededError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Pururupa UI ErrorBoundary:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] dark:bg-[#0f1218] p-6">
          <div className="max-w-md w-full rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  कुछ अप्रत्याशित त्रुटि आई है
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {this.state.message}
                </p>
              </div>
            </div>
            {this.state.showUpgradeLink && (
              <a
                href={getQuotaUpgradeUrl()}
                target="_blank"
                rel="noreferrer"
                className="block text-xs text-[#1e3a5f] dark:text-sky-400 underline"
              >
                Firebase कंसोल में कोटा विवरण देखें
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '', showUpgradeLink: false });
                if (typeof window !== 'undefined') window.location.reload();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              पृष्ठ पुनः लोड करें
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
