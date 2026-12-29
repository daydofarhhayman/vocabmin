import React, { createContext, useContext, useMemo } from 'react';
import { coreZh, coreEn } from './core';
import { listZh, listEn } from './list';
import { homeZh, homeEn } from './home';
import { readerZh, readerEn } from './reader';
import { aiZh, aiEn } from './ai';
import { progressZh, progressEn } from './progress';
import { aiStudioZh, aiStudioEn } from './aiStudio';

export const ZH_DICT = {
  ...coreZh,
  ...listZh,
  ...homeZh,
  ...readerZh,
  ...aiZh,
  ...progressZh,
  ...aiStudioZh
} as const;

export type TranslationKey = keyof typeof ZH_DICT;

export const EN_DICT: Record<TranslationKey, string> = {
  ...coreEn,
  ...listEn,
  ...homeEn,
  ...readerEn,
  ...aiEn,
  ...progressEn,
  ...aiStudioEn
};

export const DICTS: Record<'zh' | 'en', Record<TranslationKey, string>> = {
  zh: ZH_DICT,
  en: EN_DICT
};

export type TranslationParams = Record<string, string | number>;

export function translate(
  lang: 'zh' | 'en',
  key: TranslationKey,
  params?: TranslationParams
): string {
  const dict = DICTS[lang] || ZH_DICT;
  let text = dict[key];
  if (text === undefined) {
    text = ZH_DICT[key] ?? EN_DICT[key] ?? String(key);
    if (typeof console !== 'undefined' && (import.meta as any)?.env?.DEV) {
      console.warn(`[i18n] Missing key "${String(key)}" for lang "${lang}"`);
    }
  }
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    });
  }
  return text;
}

export function formatLocaleDate(date: Date, lang: 'zh' | 'en', options?: Intl.DateTimeFormatOptions): string {
  const locale = lang === 'en' ? 'en-US' : 'zh-TW';
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export interface I18nContextValue {
  lang: 'zh' | 'en';
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatDate: (date: Date, options?: Intl.DateTimeFormatOptions) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'zh',
  t: (key, params) => translate('zh', key, params),
  formatDate: (date, options) => formatLocaleDate(date, 'zh', options)
});

export const I18nProvider: React.FC<{ lang: 'zh' | 'en'; children: React.ReactNode }> = ({
  lang,
  children
}) => {
  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      t: (key, params) => translate(lang, key, params),
      formatDate: (date, options) => formatLocaleDate(date, lang, options)
    }),
    [lang]
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export { loadDeviceUiPrefs, saveDeviceUiPrefs, detectBrowserLang, DEVICE_UI_PREFS_KEY } from './prefs';
export type { DeviceUiPrefs } from './prefs';
