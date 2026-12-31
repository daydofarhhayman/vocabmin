import React from 'react';
import { Sun, Moon, ArrowRight, AlertCircle, X, Layers, BookOpen, Sparkles, Languages } from 'lucide-react';
import { APP_VERSION } from '../data/changelog';
import { useI18n } from '../i18n';
import { WashiTape } from './ui';

interface LoginViewProps {
  onGoogleLogin: () => Promise<void>;
  onAnonymousLogin: () => Promise<void>;
  isLoggingIn: boolean;
  loginError: string | null;
  onClearError: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  lang: 'zh' | 'en';
  onToggleLang: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onGoogleLogin,
  onAnonymousLogin,
  isLoggingIn,
  loginError,
  onClearError,
  isDarkMode,
  onToggleDarkMode,
  lang,
  onToggleLang
}) => {
  const { t } = useI18n();

  return (
    <div className="min-h-screen flex flex-col justify-between bg-canvas text-ink">
      {/* Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/vocabmin-icon.svg"
            alt={t('nav.brand_alt')}
            width={28}
            height={28}
            className="w-7 h-7 rounded-lg"
          />
          <span className="font-serif text-lg font-semibold tracking-[-0.015em] text-ink">VocabMin</span>
          <span className="text-xs font-mono text-ink-muted px-1.5 py-0.5 rounded bg-surface-subtle border border-border-subtle">
            v{APP_VERSION}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLang}
            aria-label={t('auth.lang_switch')}
            className="vm-btn-ghost min-h-[44px] sm:min-h-[34px] px-2.5 text-xs"
          >
            <Languages className="w-4 h-4" />
            <span>{lang === 'en' ? '繁中' : 'EN'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={isDarkMode ? t('nav.light_mode') : t('nav.dark_mode')}
            className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px]"
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative w-full max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-14 flex-1 flex flex-col lg:flex-row items-center gap-10 lg:gap-16 overflow-hidden">
        {/* Desktop-only delicate sage botanical line ornament (Decision #3 = A) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 180 220"
          fill="none"
          className="hidden lg:block pointer-events-none select-none absolute -bottom-2 -left-10 w-44 h-52 text-success opacity-[0.22]"
        >
          <path d="M90 214C86 156 96 98 118 22" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M93 176C68 164 52 146 42 126C64 132 82 148 93 176Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M98 134C122 122 138 104 148 84C126 90 108 106 98 134Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M106 92C82 82 68 66 58 46C80 52 96 66 106 92Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M114 54C130 44 142 32 148 18C132 24 120 36 114 54Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>

        {/* Left: Warm Paper Copy & Minimal Features */}
        <div className="relative flex-1 space-y-6 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-surface-subtle border border-border-subtle text-xs font-medium text-ink-secondary">
            <span>{t('auth.badge')}</span>
          </div>

          <h1
            className={`font-serif text-3xl sm:text-4xl font-semibold text-ink ${
              lang === 'en' ? 'tracking-[-0.015em] leading-[1.2]' : 'leading-[1.4]'
            }`}
          >
            {t('auth.headline')}
          </h1>

          <p className="text-sm sm:text-base text-ink-secondary max-w-lg mx-auto lg:mx-0 leading-relaxed">
            {t('auth.subheadline')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-left">
            <FeatureItem
              icon={<Layers className="w-4 h-4" />}
              title={t('auth.feature_1_title')}
              desc={t('auth.feature_1_desc')}
            />
            <FeatureItem
              icon={<BookOpen className="w-4 h-4" />}
              title={t('auth.feature_2_title')}
              desc={t('auth.feature_2_desc')}
            />
            <FeatureItem
              icon={<Sparkles className="w-4 h-4" />}
              title={t('auth.feature_3_title')}
              desc={t('auth.feature_3_desc')}
            />
          </div>
        </div>

        {/* Right: Sign-in Card */}
        <div className="w-full max-w-sm shrink-0">
          <div className="vm-journal-card relative p-6 sm:p-7 space-y-5">
            <WashiTape
              variant="sage"
              className="hidden sm:block absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 h-5 -rotate-2"
            />
            <div className="text-center space-y-1">
              <img
                src="/vocabmin-icon.svg"
                alt={t('nav.brand_alt')}
                width={44}
                height={44}
                className="w-11 h-11 rounded-xl mx-auto mb-3"
              />
              <h2 className="font-serif text-2xl font-medium tracking-[-0.015em] text-ink">VocabMin</h2>
              <p className="font-hand text-base text-ink-secondary leading-tight">
                {t('nav.tagline')}
              </p>
              <p className="text-xs text-ink-muted pt-1">{t('auth.guest_note')}</p>
            </div>

            {loginError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-danger-soft text-danger text-xs leading-relaxed break-words"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="flex-1 whitespace-pre-line min-w-0 break-words">{loginError}</p>
                <button
                  type="button"
                  onClick={onClearError}
                  aria-label={t('auth.close_error')}
                  className="vm-hit-44 min-w-[32px] min-h-[32px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded hover:bg-danger/15 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={onGoogleLogin}
                className="vm-btn-primary w-full min-h-[48px] px-4 text-sm"
              >
                <span>{t('auth.google_login')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-border-subtle" />
                <span className="absolute px-2.5 bg-surface-elevated text-xs text-ink-muted">
                  {t('auth.or')}
                </span>
              </div>

              <button
                type="button"
                disabled={isLoggingIn}
                onClick={onAnonymousLogin}
                className="vm-btn-secondary w-full min-h-[48px] px-4 text-sm"
              >
                <span>{t('auth.guest_login')}</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-4 border-t border-border-subtle flex items-center justify-between text-xs text-ink-muted">
        <span>VocabMin</span>
        <span className="font-mono tabular-nums">v{APP_VERSION}</span>
      </footer>
    </div>
  );
};

const FeatureItem: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({
  icon,
  title,
  desc
}) => (
  <div className="p-3.5 rounded-xl bg-surface-subtle border border-border-subtle space-y-1.5">
    <div className="text-ink-secondary">{icon}</div>
    <div className="text-xs font-semibold text-ink">{title}</div>
    <p className="text-xs text-ink-muted leading-relaxed">{desc}</p>
  </div>
);
