import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Sliders,
  Palette,
  BookOpen,
  CloudCheck,
  KeyRound,
  LogIn,
  LogOut,
  CloudUpload,
  RefreshCw,
  Download,
  Upload,
  FileJson,
  FileSpreadsheet,
  Lock,
  Unlock,
  Volume2,
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Info
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppSettings } from '../types';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';
import { CHANGELOG, APP_VERSION } from '../data/changelog';
import { WARM_ACCENTS, resolveWarmAccent } from '../utils/accent';
import { tts, speakWithSettings, FormattedVoiceOption } from '../services/tts';
import { Switch, Badge, WashiTape, BrushUnderline, BotanicalSprig, DailyMarginalia } from './ui';
import { getLocalDateString } from '../services/storage';
import { getDailyPageDecor } from '../utils/dailyTheme';
import { ConfirmModal } from './ConfirmModal';

type SettingsTab = 'general' | 'learning' | 'sync' | 'keys';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (settings: Partial<AppSettings>) => void;
  dailyGoalTarget?: number;
  onUpdateDailyGoal?: (target: number) => void;
  user: User | null;
  onLogin: () => void;
  onLogout: () => void;
  onSyncCloud: () => void;
  onPullCloud?: () => void;
  onLinkGoogle?: () => void;
  onRestoreDefaultArticles?: () => void;
  missingDefaultArticlesCount?: number;
  onExportJSON?: () => void;
  onExportCSV?: () => void;
  onImportJSON?: (file: File) => void;
  wordsCount?: number;
  isSyncing?: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  dailyGoalTarget,
  onUpdateDailyGoal,
  user,
  onLogin,
  onLogout,
  onSyncCloud,
  onPullCloud,
  onLinkGoogle,
  onRestoreDefaultArticles,
  missingDefaultArticlesCount = 0,
  onExportJSON,
  onExportCSV,
  onImportJSON,
  wordsCount,
  isSyncing
}) => {
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'settings'), []);
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [draftNickname, setDraftNickname] = useState(settings.appNickname ?? 'VocabMin');
  const [isEditingGemini, setIsEditingGemini] = useState(false);
  const [draftGemini, setDraftGemini] = useState(settings.geminiApiKey || '');
  const [isEditingMw, setIsEditingMw] = useState(false);
  const [draftMw, setDraftMw] = useState(settings.merriamWebsterApiKey || '');
  const [clearKeyTarget, setClearKeyTarget] = useState<'gemini' | 'mw' | null>(null);
  const [voices, setVoices] = useState<FormattedVoiceOption[]>([]);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showOlderZhChangelog, setShowOlderZhChangelog] = useState(false);

  const nicknameTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(isOpen, onClose, dialogRef);

  useEffect(() => {
    setVoices(tts.getFormattedEnglishVoices(lang));
    return tts.subscribeVoices(() => {
      setVoices(tts.getFormattedEnglishVoices(lang));
    });
  }, [lang]);

  useEffect(() => {
    if (!isOpen) {
      setIsEditingGemini(false);
      setIsEditingMw(false);
      setClearKeyTarget(null);
      if (nicknameTimerRef.current) {
        window.clearTimeout(nicknameTimerRef.current);
        nicknameTimerRef.current = null;
      }
    }
    setDraftNickname(settings.appNickname ?? 'VocabMin');
    setDraftGemini(settings.geminiApiKey || '');
    setDraftMw(settings.merriamWebsterApiKey || '');
  }, [isOpen, settings.appNickname, settings.geminiApiKey, settings.merriamWebsterApiKey]);

  if (!isOpen) return null;

  const activeAccent = resolveWarmAccent(settings.accentColor);

  const handleNicknameChange = (val: string) => {
    setDraftNickname(val);
    if (nicknameTimerRef.current) window.clearTimeout(nicknameTimerRef.current);
    nicknameTimerRef.current = window.setTimeout(() => {
      onUpdateSettings({ appNickname: val.trim() || 'VocabMin' });
    }, 400);
  };

  const maskSecret = (val?: string) => {
    if (!val) return '';
    if (val.length <= 10) return '••••••••';
    return `${val.slice(0, 6)}${'•'.repeat(Math.min(14, val.length - 10))}${val.slice(-4)}`;
  };

  const tabs: { id: SettingsTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { id: 'general', label: t('settings.tab_general'), shortLabel: t('settings.tab_general_short'), icon: <Palette className="w-4 h-4 shrink-0" /> },
    { id: 'learning', label: t('settings.tab_learning'), shortLabel: t('settings.tab_learning_short'), icon: <Sliders className="w-4 h-4 shrink-0" /> },
    { id: 'sync', label: t('settings.tab_sync'), shortLabel: t('settings.tab_sync_short'), icon: <CloudCheck className="w-4 h-4 shrink-0" /> },
    { id: 'keys', label: t('settings.tab_keys'), shortLabel: t('settings.tab_keys_short'), icon: <KeyRound className="w-4 h-4 shrink-0" /> }
  ];

  const TYPE_BADGE_TONE: Record<string, 'accent' | 'danger' | 'success' | 'warn'> = {
    feat: 'accent',
    fix: 'danger',
    improve: 'success',
    breaking: 'warn'
  };

  const TYPE_LABEL = (type: string) => {
    if (type === 'fix') return t('settings.changelog_fix');
    if (type === 'improve') return t('settings.changelog_improve');
    if (type === 'breaking') return t('settings.changelog_breaking');
    return t('settings.changelog_feat');
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 animate-enter"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t('settings.title')}
          onClick={(e) => e.stopPropagation()}
          className="relative max-w-3xl w-full h-[90dvh] sm:h-[620px] sm:max-h-[90dvh] focus:outline-none"
        >
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 ${dailyDecor.washiRotateClass} z-20`}
          />
          <div className="vm-modal-surface w-full h-full flex flex-col sm:flex-row overflow-hidden rounded-b-none rounded-t-2xl sm:rounded-xl pb-safe sm:pb-0">
          {/* Sidebar (Desktop) / Top Tab Strip (Mobile) */}
          <aside className="sm:w-52 shrink-0 bg-surface-subtle border-b sm:border-b-0 sm:border-r border-border-subtle flex flex-col">
            <div className="flex items-center justify-between px-4 py-3.5 sm:py-4">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <h2 className="relative inline-block font-serif text-lg font-medium text-ink pb-0.5">
                  <span>{t('settings.title')}</span>
                  <BrushUnderline className="absolute left-0 -bottom-0.5 w-full h-2.5" />
                </h2>
                <BotanicalSprig
                  variant="small"
                  className="w-7 h-5 -mt-0.5 shrink-0 opacity-90"
                />
              </div>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={onClose}
                className="vm-btn-ghost sm:hidden min-w-[44px] min-h-[44px] -mr-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="grid grid-cols-4 sm:flex sm:flex-col sm:gap-1 px-1 sm:px-2.5 sm:pb-3">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2.5 px-1 sm:px-3 min-h-[54px] sm:min-h-[36px] border-b-2 sm:border-b-0 sm:rounded-lg text-[11px] sm:text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                      isActive
                        ? 'border-accent text-accent-text sm:bg-surface-hover sm:text-ink'
                        : 'border-transparent text-ink-secondary hover:text-ink sm:hover:bg-surface-hover/60'
                    }`}
                  >
                    <span className={isActive ? 'text-accent-text' : 'text-ink-muted'}>{tab.icon}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="hidden sm:flex flex-col items-center gap-1 mt-auto px-4 pb-5 pt-3 text-center pointer-events-none select-none">
              <DailyMarginalia id={dailyDecor.doodleId} className="w-12 h-10 opacity-85" />
              <span className="font-hand text-[16px] text-ink-muted leading-snug">
                {t('settings.sidebar_note')}
              </span>
            </div>
          </aside>

          {/* Main Content Pane */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-surface">
            <div className="hidden sm:flex items-center justify-between px-6 py-4 border-b border-border-subtle shrink-0">
              <h3 className="font-serif text-lg font-medium text-ink">
                {tabs.find((x) => x.id === activeTab)?.label}
              </h3>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={onClose}
                className="vm-btn-ghost min-w-[32px] min-h-[32px] -mr-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto vm-scrollbar px-5 sm:px-6 py-5 space-y-6">
              {/* ── TAB 1: General & Appearance ── */}
              {activeTab === 'general' && (
                <div className="space-y-6">
                  {/* Single-line Account / Sign-out bar (accessible right on Tab 1 for mobile) */}
                  <div className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] py-2 rounded-xl bg-surface-subtle border border-border-subtle">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          user ? (user.isAnonymous ? 'bg-warn' : 'bg-success-solid') : 'bg-border-strong'
                        }`}
                      />
                      <span className="text-xs sm:text-sm font-medium text-ink truncate">
                        {user
                          ? user.isAnonymous
                            ? t('nav.guest_badge')
                            : (user.displayName || user.email || 'User')
                          : t('common.guest')}
                      </span>
                    </div>
                    {user ? (
                      <button
                        type="button"
                        onClick={onLogout}
                        className="vm-btn-secondary min-h-[34px] sm:min-h-[30px] px-2.5 text-xs shrink-0"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t('nav.logout')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onLogin}
                        className="vm-btn-primary min-h-[34px] sm:min-h-[30px] px-2.5 text-xs shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{t('nav.login')}</span>
                      </button>
                    )}
                  </div>

                  {/* Appearance section header with handwritten note */}
                  <div className="flex items-center justify-between gap-2">
                    <SectionHeader
                      icon={<Palette className="w-3.5 h-3.5" />}
                      title={t('settings.sec_appearance')}
                      note={t('settings.note_general')}
                    />
                    <DailyMarginalia
                      id={dailyDecor.doodleId}
                      className="sm:hidden w-9 h-8 shrink-0 opacity-85"
                    />
                  </div>

                  {/* Dark Mode */}
                  <SettingRow
                    title={t('settings.dark_mode')}
                    desc={t('settings.dark_mode_desc')}
                  >
                    <Switch
                      checked={settings.darkMode}
                      ariaLabel={t('settings.dark_mode')}
                      onChange={(checked) => onUpdateSettings({ darkMode: checked })}
                    />
                  </SettingRow>

                  {/* Language */}
                  <SettingRow
                    title={t('settings.language')}
                    desc={t('settings.language_desc')}
                  >
                    <SegmentedControl
                      value={settings.lang}
                      options={[
                        { value: 'zh', label: t('settings.lang_zh') },
                        { value: 'en', label: t('settings.lang_en') }
                      ]}
                      onChange={(v) => onUpdateSettings({ lang: v as 'zh' | 'en' })}
                    />
                  </SettingRow>

                  {/* Accent (3 restrained Notion palettes mapped to firestore whitelist) */}
                  <div className="pt-4 border-t border-border-subtle space-y-3">
                    <div>
                      <div className="text-sm font-medium text-ink">{t('settings.accent')}</div>
                      <div className="text-xs text-ink-muted mt-0.5">{t('settings.accent_desc')}</div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {WARM_ACCENTS.map((item) => {
                        const selected = activeAccent === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => onUpdateSettings({ accentColor: item.key })}
                            className={`flex items-center gap-2.5 px-3 min-h-[44px] sm:min-h-[42px] rounded-lg border text-left transition cursor-pointer ${
                              selected
                                ? 'bg-accent-soft border-accent text-ink'
                                : 'bg-surface border-border-subtle hover:bg-surface-hover text-ink-secondary'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center"
                              style={{
                                backgroundColor: settings.darkMode ? item.swatchDark : item.swatchLight
                              }}
                            >
                              {selected && (
                                <Check
                                  className="w-2.5 h-2.5"
                                  style={{ color: settings.darkMode ? item.contrastDark : item.contrastLight }}
                                />
                              )}
                            </span>
                            <span className="text-xs font-medium whitespace-nowrap">
                              {lang === 'en' ? item.labelEn : item.labelZh}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Scale */}
                  <SettingRow
                    title={t('settings.font_size')}
                    desc={t('settings.font_size_desc')}
                    bordered
                  >
                    <SegmentedControl
                      value={settings.fontSize || 'normal'}
                      options={[
                        { value: 'normal', label: t('settings.font_normal') },
                        { value: 'medium', label: t('settings.font_medium') },
                        { value: 'large', label: t('settings.font_large') }
                      ]}
                      onChange={(v) => onUpdateSettings({ fontSize: v as 'normal' | 'medium' | 'large' })}
                    />
                  </SettingRow>

                  {/* Workspace Nickname */}
                  <div className="pt-4 border-t border-border-subtle space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-ink">{t('settings.nickname')}</div>
                        <div className="text-xs text-ink-muted mt-0.5">{t('settings.nickname_desc')}</div>
                      </div>
                      {draftNickname !== 'VocabMin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNickname('VocabMin');
                            onUpdateSettings({ appNickname: 'VocabMin' });
                          }}
                          className="vm-btn-ghost text-xs px-2 min-h-[32px]"
                        >
                          {t('common.reset_default')}
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      maxLength={18}
                      value={draftNickname}
                      onChange={(e) => handleNicknameChange(e.target.value)}
                      placeholder={t('settings.nickname_placeholder')}
                      className="vm-input w-full px-3 min-h-[44px] sm:min-h-[38px] text-sm"
                    />
                  </div>
                </div>
              )}

              {/* ── TAB 2: Learning & Speech ── */}
              {activeTab === 'learning' && (
                <div className="space-y-6">
                  {/* Review & Quiz */}
                  <section className="space-y-4">
                    <SectionHeader icon={<Sliders className="w-3.5 h-3.5" />} title={t('settings.sec_review')} note={t('settings.note_learning')} />

                    <SettingRow
                      title={t('settings.review_limit')}
                      desc={t('settings.review_limit_desc')}
                    >
                      <select
                        value={settings.reviewLimit}
                        onChange={(e) => onUpdateSettings({ reviewLimit: parseInt(e.target.value, 10) })}
                        className="vm-input px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium cursor-pointer"
                      >
                        {[10, 20, 30, 50, 100].map((n) => (
                          <option key={n} value={n}>{t('settings.limit_count', { count: n })}</option>
                        ))}
                        <option value={9999}>{t('settings.limit_unlimited')}</option>
                      </select>
                    </SettingRow>

                    {onUpdateDailyGoal && typeof dailyGoalTarget === 'number' && (
                      <SettingRow
                        title={t('settings.daily_goal')}
                        desc={t('settings.daily_goal_desc')}
                        bordered
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdateDailyGoal(Math.max(5, dailyGoalTarget - 5))}
                            className="vm-btn-secondary min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] text-sm"
                          >
                            −
                          </button>
                          <span className="w-12 text-center text-sm font-semibold tabular-nums text-ink">
                            {dailyGoalTarget}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateDailyGoal(Math.min(500, dailyGoalTarget + 5))}
                            className="vm-btn-secondary min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] text-sm"
                          >
                            +
                          </button>
                        </div>
                      </SettingRow>
                    )}

                    <SettingRow
                      title={t('settings.show_timer')}
                      desc={t('settings.show_timer_desc')}
                      bordered
                    >
                      <Switch
                        checked={settings.showTimerInReview ?? true}
                        ariaLabel={t('settings.show_timer')}
                        onChange={(checked) => onUpdateSettings({ showTimerInReview: checked })}
                      />
                    </SettingRow>

                    <SettingRow
                      title={t('settings.show_feedback')}
                      desc={t('settings.show_feedback_desc')}
                      bordered
                    >
                      <Switch
                        checked={settings.showFeedbackInReview ?? true}
                        ariaLabel={t('settings.show_feedback')}
                        onChange={(checked) => onUpdateSettings({ showFeedbackInReview: checked })}
                      />
                    </SettingRow>

                    <div className="p-3 rounded-lg bg-surface-subtle border border-border-subtle text-xs text-ink-muted leading-relaxed">
                      <span className="font-medium text-ink-secondary">{t('settings.srs_note_title')}{lang === 'en' ? ': ' : '：'}</span>
                      {t('settings.srs_note_desc')}
                    </div>
                  </section>

                  {/* Reading & Dictionaries */}
                  <section className="pt-4 border-t border-border-subtle space-y-4">
                    <SectionHeader icon={<BookOpen className="w-3.5 h-3.5" />} title={t('settings.sec_reading')} />

                    <SettingRow
                      title={t('settings.auto_ai_lookup')}
                      desc={
                        settings.autoAILookup
                          ? t('settings.auto_ai_lookup_desc_auto')
                          : t('settings.auto_ai_lookup_desc_manual')
                      }
                    >
                      <SegmentedControl
                        value={settings.autoAILookup ? 'auto' : 'manual'}
                        options={[
                          { value: 'manual', label: t('settings.auto_ai_lookup_manual') },
                          { value: 'auto', label: t('settings.auto_ai_lookup_auto') }
                        ]}
                        onChange={(v) => onUpdateSettings({ autoAILookup: v === 'auto' })}
                      />
                    </SettingRow>

                    <SettingRow
                      title={t('settings.cambridge_lang')}
                      desc={
                        (settings.cambridgeLang ?? 'en') === 'zh-tw'
                          ? t('settings.cambridge_desc_zh')
                          : t('settings.cambridge_desc_en')
                      }
                      bordered
                    >
                      <SegmentedControl
                        value={settings.cambridgeLang ?? 'en'}
                        options={[
                          { value: 'en', label: t('settings.cambridge_en') },
                          { value: 'zh-tw', label: t('settings.cambridge_zh') }
                        ]}
                        onChange={(v) => onUpdateSettings({ cambridgeLang: v as 'en' | 'zh-tw' })}
                      />
                    </SettingRow>

                    {onRestoreDefaultArticles && (
                      <SettingRow
                        title={t('settings.restore_samples')}
                        desc={t('settings.restore_samples_desc')}
                        bordered
                      >
                        <button
                          type="button"
                          disabled={missingDefaultArticlesCount === 0}
                          onClick={onRestoreDefaultArticles}
                          className="vm-btn-secondary min-h-[44px] sm:min-h-[34px] px-3 text-xs whitespace-nowrap"
                        >
                          {missingDefaultArticlesCount > 0
                            ? t('settings.restore_samples_btn', { count: missingDefaultArticlesCount })
                            : t('settings.restore_samples_all_present')}
                        </button>
                      </SettingRow>
                    )}
                  </section>

                  {/* Speech (TTS) */}
                  <section className="pt-4 border-t border-border-subtle space-y-4">
                    <SectionHeader icon={<Volume2 className="w-3.5 h-3.5" />} title={t('settings.sec_speech')} />

                    <SettingRow
                      title={t('settings.speech_rate')}
                      desc={t('settings.speech_rate_desc')}
                    >
                      <SegmentedControl
                        value={String(settings.speechRate ?? 1.0)}
                        options={[
                          { value: '0.75', label: '0.75x' },
                          { value: '1', label: '1.0x' },
                          { value: '1.25', label: '1.25x' },
                          { value: '1.5', label: '1.5x' }
                        ]}
                        onChange={(v) => onUpdateSettings({ speechRate: parseFloat(v) })}
                      />
                    </SettingRow>

                    <div className="pt-3 border-t border-border-subtle space-y-2">
                      <div className="text-sm font-medium text-ink">{t('settings.speech_voice')}</div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={settings.voiceURI || ''}
                          onChange={(e) => onUpdateSettings({ voiceURI: e.target.value || undefined })}
                          className="vm-input flex-1 px-3 min-h-[44px] sm:min-h-[36px] text-xs cursor-pointer"
                        >
                          <option value="">{t('settings.speech_voice_auto')}</option>
                          {voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => speakWithSettings(t('settings.speech_test_phrase'), settings)}
                          className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-3.5 text-xs shrink-0"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{t('settings.speech_test')}</span>
                        </button>
                      </div>
                      {voices.length === 0 && (
                        <p className="text-xs text-ink-muted">{t('settings.speech_no_voices')}</p>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* ── TAB 3: Sync & Backup ── */}
              {activeTab === 'sync' && (
                <div className="space-y-6">
                  {/* Account */}
                  <section className="space-y-3">
                    <SectionHeader icon={<CloudCheck className="w-3.5 h-3.5" />} title={t('settings.sec_account')} note={t('settings.note_sync')} />
                    <div className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-3">
                      {user ? (
                        user.isAnonymous ? (
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-sm font-medium text-ink">{t('settings.anon_title')}</div>
                                <div className="text-xs text-ink-muted mt-0.5">{t('settings.anon_desc')}</div>
                              </div>
                              <button
                                type="button"
                                onClick={onLogout}
                                className="vm-btn-secondary min-h-[40px] sm:min-h-[34px] px-3 text-xs shrink-0"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>{t('nav.logout')}</span>
                              </button>
                            </div>
                            {onLinkGoogle && (
                              <button
                                type="button"
                                onClick={onLinkGoogle}
                                className="vm-btn-primary w-full min-h-[44px] sm:min-h-[38px] text-xs"
                              >
                                <LogIn className="w-3.5 h-3.5" />
                                <span>{t('settings.link_google')}</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-ink truncate">
                                {user.displayName || user.email}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted mt-0.5">
                                <span className="inline-flex items-center gap-1 text-success">
                                  <span className="w-1.5 h-1.5 rounded-full bg-success" />
                                  {t('settings.sync_enabled')}
                                </span>
                                {wordsCount !== undefined && (
                                  <span>· {t('settings.local_words_count', { count: wordsCount })}</span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={onLogout}
                              className="vm-btn-secondary min-h-[40px] sm:min-h-[34px] px-3 text-xs shrink-0"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>{t('nav.logout')}</span>
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-ink">{t('settings.guest_title')}</div>
                            <div className="text-xs text-ink-muted mt-0.5">{t('settings.guest_desc')}</div>
                          </div>
                          <button
                            type="button"
                            onClick={onLogin}
                            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-3.5 text-xs shrink-0"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>{t('nav.login')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Manual Cloud Sync */}
                    <div className="p-4 rounded-xl bg-surface border border-border-subtle space-y-2.5">
                      <div className="text-sm font-medium text-ink">{t('settings.manual_sync_title')}</div>
                      <p className="text-xs text-ink-muted leading-relaxed">{t('settings.manual_sync_desc')}</p>
                      {user && !user.isAnonymous ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={onSyncCloud}
                            disabled={isSyncing}
                            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-xs"
                          >
                            <CloudUpload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                            <span>{isSyncing ? t('settings.syncing_cloud') : t('settings.push_cloud')}</span>
                          </button>
                          {onPullCloud && (
                            <button
                              type="button"
                              onClick={onPullCloud}
                              disabled={isSyncing}
                              className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-xs"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                              <span>{t('settings.pull_cloud')}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-warn bg-warn-soft px-3 py-2 rounded-lg">
                          {t('settings.need_google_sync')}
                        </p>
                      )}
                    </div>
                  </section>

                  {/* Backup */}
                  {(onExportJSON || onExportCSV || onImportJSON) && (
                    <section className="pt-4 border-t border-border-subtle space-y-3">
                      <SectionHeader icon={<Download className="w-3.5 h-3.5" />} title={t('settings.sec_backup')} />
                      <p className="text-xs text-ink-muted">{t('settings.backup_desc')}</p>
                      <div className="flex flex-wrap gap-2">
                        {onExportJSON && (
                          <button
                            type="button"
                            onClick={onExportJSON}
                            className="vm-btn-secondary min-h-[44px] sm:min-h-[38px] px-3 text-xs whitespace-nowrap"
                          >
                            <FileJson className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('settings.export_json')}</span>
                          </button>
                        )}
                        {onExportCSV && (
                          <button
                            type="button"
                            onClick={onExportCSV}
                            className="vm-btn-secondary min-h-[44px] sm:min-h-[38px] px-3 text-xs whitespace-nowrap"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('settings.export_csv')}</span>
                          </button>
                        )}
                        {onImportJSON && (
                          <label className="vm-btn-primary min-h-[44px] sm:min-h-[38px] px-3 text-xs whitespace-nowrap cursor-pointer">
                            <Upload className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('settings.import_json')}</span>
                            <input
                              type="file"
                              accept=".json,application/json"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) onImportJSON(file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </section>
                  )}

                  {/* About & Changelog */}
                  <section className="pt-4 border-t border-border-subtle space-y-3">
                    <SectionHeader icon={<Info className="w-3.5 h-3.5" />} title={t('settings.sec_about')} />
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-ink">VocabMin</span>
                          <Badge tone="neutral">v{APP_VERSION}</Badge>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5">{t('settings.about_desc')}</p>
                      </div>
                      <a
                        href="https://github.com/daydofarhhayman/vocabmin"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs shrink-0"
                      >
                        GitHub
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowChangelog((v) => !v)}
                      className="vm-btn-secondary w-full justify-between px-3 min-h-[40px] sm:min-h-[36px] text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-ink-muted" />
                        {t('settings.changelog')}
                      </span>
                      {showChangelog ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showChangelog && (
                      <div className="space-y-2">
                        {(lang === 'en'
                          ? CHANGELOG.filter((e) => Array.isArray(e.changesEn) && e.changesEn.length > 0)
                          : CHANGELOG
                        ).map((entry) => {
                          const lines =
                            lang === 'en' && entry.changesEn?.length ? entry.changesEn : entry.changes;
                          return (
                            <div
                              key={entry.version}
                              className="p-3 rounded-lg bg-surface-subtle border border-border-subtle text-xs space-y-1.5"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-ink tabular-nums">v{entry.version}</span>
                                <Badge tone={TYPE_BADGE_TONE[entry.type] || 'neutral'}>
                                  {TYPE_LABEL(entry.type)}
                                </Badge>
                                <span className="text-ink-muted tabular-nums ml-auto">{entry.date}</span>
                              </div>
                              <ul className="space-y-0.5 text-ink-secondary leading-relaxed">
                                {lines.map((c, idx) => (
                                  <li key={idx}>{c}</li>
                                ))}
                              </ul>
                            </div>
                          );
                        })}

                        {lang === 'en' && CHANGELOG.some((e) => !e.changesEn?.length) && (
                          <div className="space-y-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setShowOlderZhChangelog((v) => !v)}
                              className="vm-btn-ghost w-full justify-between px-3 min-h-[36px] text-xs text-ink-muted"
                            >
                              <span>
                                {showOlderZhChangelog
                                  ? t('settings.changelog_hide_older')
                                  : t('settings.changelog_older_zh')}
                              </span>
                              {showOlderZhChangelog ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {showOlderZhChangelog &&
                              CHANGELOG.filter((e) => !e.changesEn?.length).map((entry) => (
                                <div
                                  key={entry.version}
                                  className="p-3 rounded-lg bg-surface-subtle/70 border border-border-subtle text-xs space-y-1.5"
                                >
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-ink tabular-nums">v{entry.version}</span>
                                    <Badge tone={TYPE_BADGE_TONE[entry.type] || 'neutral'}>
                                      {TYPE_LABEL(entry.type)}
                                    </Badge>
                                    <span className="text-ink-muted tabular-nums ml-auto">{entry.date}</span>
                                  </div>
                                  <ul className="space-y-0.5 text-ink-secondary leading-relaxed">
                                    {entry.changes.map((c, idx) => (
                                      <li key={idx}>{c}</li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ── TAB 4: Local API Keys ── */}
              {activeTab === 'keys' && (
                <div className="space-y-5">
                  <SectionHeader
                    icon={<KeyRound className="w-3.5 h-3.5" />}
                    title={t('settings.sec_keys')}
                    note={t('settings.note_keys')}
                  />
                  <div className="p-3 rounded-lg bg-surface-subtle border border-border-subtle text-xs text-ink-secondary leading-relaxed">
                    {t('settings.keys_privacy_note')}
                  </div>

                  {/* Gemini */}
                  <div className="p-4 rounded-xl bg-surface border border-border-subtle space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{t('settings.gemini_title')}</span>
                      <Badge tone={settings.geminiApiKey ? 'success' : 'neutral'}>
                        {settings.geminiApiKey ? t('settings.gemini_status_on') : t('settings.gemini_status_off')}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">{t('settings.gemini_desc')}</p>

                    {!isEditingGemini ? (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-subtle border border-border-subtle">
                        <div className="flex items-center gap-2 min-w-0">
                          <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          <span className="text-xs font-mono text-ink-secondary truncate">
                            {settings.geminiApiKey ? maskSecret(settings.geminiApiKey) : t('settings.gemini_unset')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftGemini(settings.geminiApiKey || '');
                            setIsEditingGemini(true);
                          }}
                          className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs shrink-0"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{t('settings.key_unlock')}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="password"
                          autoComplete="off"
                          value={draftGemini}
                          onChange={(e) => setDraftGemini(e.target.value)}
                          placeholder={t('settings.gemini_placeholder')}
                          className="vm-input w-full px-3 min-h-[44px] sm:min-h-[38px] text-xs font-mono"
                        />
                        <div className="flex items-center justify-end gap-2">
                          {settings.geminiApiKey && (
                            <button
                              type="button"
                              onClick={() => setClearKeyTarget('gemini')}
                              className="vm-btn-danger min-h-[40px] sm:min-h-[32px] px-3 text-xs mr-auto"
                            >
                              {t('settings.key_clear')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDraftGemini(settings.geminiApiKey || '');
                              setIsEditingGemini(false);
                            }}
                            className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ geminiApiKey: draftGemini.trim() });
                              setIsEditingGemini(false);
                            }}
                            className="vm-btn-primary min-h-[40px] sm:min-h-[32px] px-3.5 text-xs"
                          >
                            {t('settings.key_save_lock')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Merriam-Webster */}
                  <div className="p-4 rounded-xl bg-surface border border-border-subtle space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{t('settings.mw_title')}</span>
                      <Badge tone={settings.merriamWebsterApiKey ? 'success' : 'neutral'}>
                        {settings.merriamWebsterApiKey ? t('settings.mw_status_on') : t('settings.mw_status_off')}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {t('settings.mw_desc')}{' '}
                      <a
                        href="https://dictionaryapi.com/register/index"
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-accent-text hover:underline font-medium"
                      >
                        {t('settings.mw_apply')}
                      </a>
                    </p>

                    {!isEditingMw ? (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-subtle border border-border-subtle">
                        <div className="flex items-center gap-2 min-w-0">
                          <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          <span className="text-xs font-mono text-ink-secondary truncate">
                            {settings.merriamWebsterApiKey ? maskSecret(settings.merriamWebsterApiKey) : t('settings.mw_unset')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftMw(settings.merriamWebsterApiKey || '');
                            setIsEditingMw(true);
                          }}
                          className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs shrink-0"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{t('settings.key_unlock')}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="password"
                          autoComplete="off"
                          value={draftMw}
                          onChange={(e) => setDraftMw(e.target.value)}
                          placeholder={t('settings.mw_placeholder')}
                          className="vm-input w-full px-3 min-h-[44px] sm:min-h-[38px] text-xs font-mono"
                        />
                        <div className="flex items-center justify-end gap-2">
                          {settings.merriamWebsterApiKey && (
                            <button
                              type="button"
                              onClick={() => setClearKeyTarget('mw')}
                              className="vm-btn-danger min-h-[40px] sm:min-h-[32px] px-3 text-xs mr-auto"
                            >
                              {t('settings.key_clear')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDraftMw(settings.merriamWebsterApiKey || '');
                              setIsEditingMw(false);
                            }}
                            className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ merriamWebsterApiKey: draftMw.trim() });
                              setIsEditingMw(false);
                            }}
                            className="vm-btn-primary min-h-[40px] sm:min-h-[32px] px-3.5 text-xs"
                          >
                            {t('settings.key_save_lock')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={clearKeyTarget !== null}
        title={t('settings.key_clear_confirm_title')}
        message={
          clearKeyTarget === 'gemini'
            ? t('settings.key_clear_gemini_msg')
            : t('settings.key_clear_mw_msg')
        }
        type="danger"
        onCancel={() => setClearKeyTarget(null)}
        onConfirm={() => {
          if (clearKeyTarget === 'gemini') {
            onUpdateSettings({ geminiApiKey: '' });
            setDraftGemini('');
            setIsEditingGemini(false);
          } else if (clearKeyTarget === 'mw') {
            onUpdateSettings({ merriamWebsterApiKey: '' });
            setDraftMw('');
            setIsEditingMw(false);
          }
          setClearKeyTarget(null);
        }}
      />
    </>
  );
};

const SectionHeader: React.FC<{ icon: React.ReactNode; title: string; note?: string }> = ({
  icon,
  title,
  note
}) => (
  <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5 shrink-0">
      {icon}
      <span>{title}</span>
    </h4>
    {note && (
      <span className="font-hand text-[16px] text-ink-muted leading-none truncate">
        {note}
      </span>
    )}
  </div>
);

const SettingRow: React.FC<{
  title: string;
  desc?: string;
  bordered?: boolean;
  children: React.ReactNode;
}> = ({ title, desc, bordered = false, children }) => (
  <div
    className={`flex items-center justify-between gap-4 ${
      bordered ? 'pt-4 border-t border-border-subtle' : ''
    }`}
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-ink">{title}</div>
      {desc && <div className="text-xs text-ink-muted leading-relaxed mt-0.5">{desc}</div>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const SegmentedControl: React.FC<{
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}> = ({ value, options, onChange }) => (
  <div className="inline-flex p-0.5 rounded-lg bg-surface-subtle border border-border-subtle">
    {options.map((opt) => {
      const active = value === opt.value;
      return (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`px-2.5 min-h-[36px] sm:min-h-[30px] rounded-[6px] text-xs font-medium whitespace-nowrap transition cursor-pointer ${
            active
              ? 'bg-surface text-ink border border-border-subtle shadow-xs'
              : 'text-ink-muted hover:text-ink border border-transparent'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);
