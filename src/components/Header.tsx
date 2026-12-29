import React from 'react';
import {
  BookOpen,
  Home,
  GraduationCap,
  Sparkles,
  List,
  Settings,
  Sun,
  Moon,
  LogIn,
  LogOut,
  Plus
} from 'lucide-react';
import { User } from 'firebase/auth';
import { ViewTab, AppSettings } from '../types';
import { useI18n } from '../i18n';

interface HeaderProps {
  currentTab: ViewTab;
  setTab: (tab: ViewTab) => void;
  settings: AppSettings;
  onUpdateSettings: (settings: Partial<AppSettings>) => void;
  onOpenSettings: () => void;
  onOpenAdd?: () => void;
  user: User | null;
  onLogin: () => void;
  onLogout: () => void;
  dueCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setTab,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onOpenAdd,
  user,
  onLogin,
  onLogout,
  dueCount
}) => {
  const { t } = useI18n();
  const brandName = settings.appNickname?.trim() || 'VocabMin';

  const navItems: {
    id: ViewTab;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    badge?: number;
  }[] = [
    { id: 'home', label: t('nav.home'), icon: <Home className="w-3.5 h-3.5" />, active: currentTab === 'home' },
    {
      id: 'review',
      label: t('nav.study'),
      icon: <GraduationCap className="w-3.5 h-3.5" />,
      active: currentTab === 'review' || currentTab === 'quiz',
      badge: dueCount > 0 ? dueCount : undefined
    },
    { id: 'reader', label: t('nav.reader'), icon: <BookOpen className="w-3.5 h-3.5" />, active: currentTab === 'reader' },
    { id: 'list', label: t('nav.list'), icon: <List className="w-3.5 h-3.5" />, active: currentTab === 'list' },
    { id: 'ai', label: t('nav.ai'), icon: <Sparkles className="w-3.5 h-3.5" />, active: currentTab === 'ai' }
  ];

  return (
    <header className="vm-nav-surface bg-sidebar sticky top-0 z-40 shrink-0">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setTab('home')}
          className="flex items-center gap-2 min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg px-1 -ml-1 hover:bg-surface-hover/60 transition cursor-pointer"
        >
          <img
            src="/vocabmin-icon.svg"
            alt={t('nav.brand_alt')}
            width={28}
            height={28}
            decoding="async"
            className="w-7 h-7 rounded-md shrink-0"
          />
          <span className="font-serif text-base sm:text-lg font-semibold tracking-[-0.015em] text-ink truncate">
            {brandName}
          </span>
        </button>

        {/* Desktop Navigation */}
        <nav aria-label={t('nav.aria')} className="hidden lg:flex items-center gap-0.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 min-h-[34px] rounded-lg text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                item.active
                  ? 'bg-surface-hover text-ink font-semibold'
                  : 'text-ink-secondary hover:bg-surface-hover/60 hover:text-ink'
              }`}
            >
              <span className={item.active ? 'text-accent-text' : 'text-ink-muted'}>{item.icon}</span>
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-accent-soft text-accent-text text-[11px] font-semibold tabular-nums leading-none">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Right Actions — mobile keeps 3 clearly labeled controls; Sign out lives in Settings Tab 1 */}
        <div className="flex items-center gap-1 shrink-0">
          {onOpenAdd && (
            <button
              type="button"
              onClick={onOpenAdd}
              aria-label={t('nav.add_word')}
              title={`${t('nav.add_word')} (Ctrl/Cmd+K)`}
              className="vm-btn-primary min-h-[40px] sm:min-h-[34px] px-2.5 sm:px-3 text-xs whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">{t('nav.add_short')}</span>
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={onLogout}
              aria-label={t('nav.logout')}
              title={user.isAnonymous ? `${t('nav.guest_badge')} · ${t('nav.logout')}` : t('nav.logout')}
              className="hidden sm:inline-flex vm-btn-ghost min-h-[34px] px-2 text-xs"
            >
              <span
                className={`hidden md:inline-block w-1.5 h-1.5 rounded-full ${
                  user.isAnonymous ? 'bg-warn' : 'bg-success'
                }`}
              />
              <span className="hidden xl:inline max-w-[100px] truncate">
                {user.isAnonymous ? t('nav.guest_badge') : (user.displayName || user.email?.split('@')[0] || 'User')}
              </span>
              <LogOut className="w-3.5 h-3.5 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className="hidden sm:inline-flex vm-btn-secondary min-h-[34px] px-2.5 text-xs"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t('nav.login')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateSettings({ darkMode: !settings.darkMode })}
            aria-label={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
            title={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
            className="vm-btn-ghost flex-col sm:flex-row gap-0.5 sm:gap-0 min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] px-1.5"
          >
            {settings.darkMode ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            <span className="sm:hidden text-[10px] leading-none font-medium whitespace-nowrap">
              {settings.darkMode ? t('nav.light_short') : t('nav.dark_short')}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t('nav.settings')}
            title={t('nav.settings')}
            className="vm-btn-ghost flex-col sm:flex-row gap-0.5 sm:gap-0 min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] px-1.5"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="sm:hidden text-[10px] leading-none font-medium whitespace-nowrap">
              {t('nav.settings_short')}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
