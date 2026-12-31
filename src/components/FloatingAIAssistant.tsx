import React, { useState, useRef, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { Word, Article, ViewTab, AppSettings, DailyStats } from '../types';
import type { ActiveStudyQuestion } from './StudyHubView';
import { AITutorPanel } from './AITutorPanel';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';

interface FloatingAIAssistantProps {
  userUid?: string | null;
  currentTab: ViewTab;
  words: Word[];
  articles: Article[];
  dueWordsCount: number;
  dailyStats: DailyStats;
  activeReaderArticleId?: string | null;
  activeStudyQuestion?: ActiveStudyQuestion | null;
  activeInspectedWord?: string | null;
  onAddWords: (newWords: Partial<Word>[]) => any;
  onNavigateToTab: (tab: ViewTab) => void;
  onOpenAdd?: () => void;
  hideDesktopDockedTrigger?: boolean;
  settings?: AppSettings;
}

export const FloatingAIAssistant: React.FC<FloatingAIAssistantProps> = ({
  userUid,
  currentTab,
  words,
  articles,
  dueWordsCount,
  dailyStats,
  activeReaderArticleId,
  activeStudyQuestion,
  activeInspectedWord,
  onAddWords,
  onNavigateToTab,
  onOpenAdd,
  hideDesktopDockedTrigger = false,
  settings
}) => {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y(isOpen && currentTab !== 'ai', () => setIsOpen(false), dialogRef);

  // Scroll-aware dim/shrink on mobile so FAB interferes less with scrolled content
  useEffect(() => {
    if (isOpen) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handleScroll = () => {
      setIsScrolling(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setIsScrolling(false), 700);
    };
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      if (timer) clearTimeout(timer);
    };
  }, [isOpen]);

  // Hide Floating Orb when user is already inside the full-page AI Studio
  if (currentTab === 'ai') {
    return null;
  }

  return (
    <>
      {/* Floating Trigger Button — Warm Paper 48x48; hidden during active quiz/review and when desktop docked panel is visible */}
      {!isOpen && !(activeStudyQuestion && (currentTab === 'review' || currentTab === 'quiz')) && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-40 ${
            currentTab === 'review' || currentTab === 'quiz' ? 'hidden lg:flex' : 'flex'
          } items-center justify-center w-12 h-12 rounded-full bg-surface-elevated border border-border-strong text-ink hover:bg-surface-hover transition cursor-pointer ${
            hideDesktopDockedTrigger ? 'xl:hidden' : ''
          } ${isScrolling ? 'opacity-55 lg:opacity-100' : 'opacity-100'}`}
          style={{ boxShadow: 'var(--vm-shadow-md)' }}
          title={t('ai.fab_aria')}
          aria-label={t('ai.fab_aria')}
        >
          <Sparkles className="w-5 h-5 text-accent-text" />
        </button>
      )}

      {/* Right Slide-Out Warm Paper AI Drawer */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-[59] bg-black/25 animate-enter"
            onClick={() => setIsOpen(false)}
          />
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('ai.title')}
            className="fixed inset-y-0 right-0 z-[60] w-full sm:w-[400px] vm-modal-surface vm-drawer-right border-l border-border-strong flex flex-col overflow-hidden animate-enter focus:outline-none pb-safe"
          >
            <AITutorPanel
              mode="drawer"
              userUid={userUid}
              currentTab={currentTab}
              words={words}
              articles={articles}
              dueWordsCount={dueWordsCount}
              dailyStats={dailyStats}
              activeReaderArticleId={activeReaderArticleId}
              activeStudyQuestion={activeStudyQuestion}
              activeInspectedWord={activeInspectedWord}
              onAddWords={onAddWords}
              onNavigateToTab={onNavigateToTab}
              onOpenAdd={onOpenAdd}
              onCloseDrawer={() => setIsOpen(false)}
              settings={settings}
            />
          </div>
        </>
      )}
    </>
  );
};
