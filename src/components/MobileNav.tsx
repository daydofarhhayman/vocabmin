import React from 'react';
import { Home, GraduationCap, BookOpen, List, Sparkles } from 'lucide-react';
import { ViewTab } from '../types';

interface MobileNavProps {
  currentTab: ViewTab;
  setTab: (tab: ViewTab) => void;
  dueCount: number;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentTab, setTab, dueCount }) => {
  const tabs = [
    { id: 'home' as ViewTab, label: '首頁', icon: Home },
    { id: 'review' as ViewTab, label: '複習測驗', icon: GraduationCap, badge: dueCount },
    { id: 'reader' as ViewTab, label: '文章閱讀', icon: BookOpen },
    { id: 'list' as ViewTab, label: '單字庫', icon: List },
    { id: 'ai' as ViewTab, label: 'AI 助手', icon: Sparkles }
  ];

  return (
    <nav
      aria-label="主導覽列"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 vm-bottom-nav px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] flex items-center justify-around"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive =
          currentTab === tab.id ||
          (tab.id === 'review' && currentTab === 'quiz');

        return (
          <button
            key={tab.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => setTab(tab.id)}
            className={`group flex flex-col items-center justify-center min-w-[60px] min-h-[50px] py-1 px-2 rounded-2xl transition-all duration-150 active:scale-95 relative cursor-pointer ${
              isActive
                ? 'text-[var(--vm-primary)] font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'
            }`}
          >
            <div
              className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-all duration-200 ${
                isActive
                  ? 'bg-indigo-100/90 dark:bg-indigo-500/20 shadow-xs'
                  : 'group-hover:bg-slate-100/80 dark:group-hover:bg-slate-800/70'
              }`}
            >
              <Icon className={`w-[19px] h-[19px] transition-transform duration-150 ${isActive ? 'scale-105 stroke-[2.4]' : 'stroke-[1.9]'}`} />
              {tab.badge && tab.badge > 0 ? (
                <span className="absolute -top-1 -right-0.5 px-1 min-w-[16px] h-[16px] bg-gradient-to-br from-rose-500 to-orange-500 text-white text-[9px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              ) : null}
            </div>
            <span className="text-[11px] mt-0.5 tracking-tight leading-none">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
