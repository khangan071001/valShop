import { useCallback } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EN } from '@/i18n/en';
import { mmkvStateStorage } from '@/services/storage';

export type Lang = 'vi' | 'en';

export const LANG_LABEL: Record<Lang, string> = { vi: 'Tiếng Việt', en: 'English' };

/** Language code for valorant-api.com (skin, map, mission names...). */
export const API_LANGUAGE: Record<Lang, string> = { vi: 'vi-VN', en: 'en-US' };

/** Number / date formatting locale per language. */
export const LOCALE: Record<Lang, string> = { vi: 'vi-VN', en: 'en-US' };

interface LanguageState {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      lang: 'vi',
      setLang: (lang) => set({ lang }),
    }),
    { name: 'language', version: 1, storage: createJSONStorage(() => mmkvStateStorage) },
  ),
);

export const getLang = () => useLanguageStore.getState().lang;

type Params = Record<string, string | number>;

function interpolate(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

/**
 * gettext-style translation: the Vietnamese string IS the key.
 * English comes from the EN table; a missing entry keeps the Vietnamese text.
 * Params use {name}: t('Còn {n} ngày', { n: 3 }).
 */
export function translate(text: string, params?: Params, lang: Lang = getLang()): string {
  const base = lang === 'en' ? (EN[text] ?? text) : text;
  return interpolate(base, params);
}

/** Hook for components: re-renders when the language changes. */
export function useT() {
  const lang = useLanguageStore((s) => s.lang);
  return useCallback((text: string, params?: Params) => translate(text, params, lang), [lang]);
}

export function useLocale() {
  return LOCALE[useLanguageStore((s) => s.lang)];
}

/** Format a number for the current language (outside React or in helpers). */
export function formatNumber(n: number): string {
  return n.toLocaleString(LOCALE[getLang()]);
}
