import React from 'react';
import { Home, GraduationCap, BookOpen, List, Sparkles } from 'lucide-react';
import { ViewTab } from '../types';
import { useI18n } from '../i18n';

interface MobileNavProps {
  currentTab: ViewTab;
  setTab: (tab: ViewTab) => void;
  dueCount: number;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentTab, setTab, dueCount }) => {
  const { t } = useI18n();

  const items: { id: ViewTab; label: string; icon: React.ReactNode; active: boolean; badge?: number }[] = [
    { id: 'home', label: t('nav.home'), icon: <Home className="w-5 h-5" />, active: currentTab === 'home' },
    {
      id: 'review',
      label: t('nav.study_short'),
      icon: <GraduationCap className="w-5 h-5" />,
      active: currentTab === 'review' || currentTab === 'quiz',
      badge: dueCount > 0 ? dueCount : undefined
    },
    { id: 'reader', label: t('nav.reader_short'), icon: <BookOpen className="w-5 h-5" />, active: currentTab === 'reader' },
    { id: 'list', label: t('nav.list_short'), icon: <List className="w-5 h-5" />, active: currentTab === 'list' },
    { id: 'ai', label: t('nav.ai_short'), icon: <Sparkles className="w-5 h-5" />, active: currentTab === 'ai' }
  ];

  return (
    <nav
      aria-label={t('nav.aria')}
      className="vm-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe"
    >
      <div className="grid grid-cols-5 h-[56px]">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-1 transition cursor-pointer ${
              item.active ? 'text-accent-text font-semibold' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <div className="relative">
              {item.icon}
              {item.badge !== undefined && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-accent text-accent-contrast text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </div>
            <span className="text-[11px] leading-tight truncate max-w-full">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};
