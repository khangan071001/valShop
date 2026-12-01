import { useCallback } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EN } from '@/i18n/en';
import { mmkvStateStorage } from '@/services/storage';

export type Lang = 'vi' | 'en';

export const LANG_LABEL: Record<Lang, string> = { vi: 'Tiếng Việt', en: 'English' };

/** Mã ngôn ngữ cho valorant-api.com (tên skin, bản đồ, nhiệm vụ...). */
export const API_LANGUAGE: Record<Lang, string> = { vi: 'vi-VN', en: 'en-US' };

/** Định dạng số / ngày theo ngôn ngữ. */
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
 * Dịch theo kiểu gettext: chuỗi tiếng Việt CHÍNH LÀ khóa.
 * Tiếng Anh lấy từ bảng EN; nếu thiếu thì giữ nguyên tiếng Việt.
 * Tham số dạng {name}: t('Còn {n} ngày', { n: 3 }).
 */
export function translate(text: string, params?: Params, lang: Lang = getLang()): string {
  const base = lang === 'en' ? (EN[text] ?? text) : text;
  return interpolate(base, params);
}

/** Hook cho component: tự render lại khi đổi ngôn ngữ. */
export function useT() {
  const lang = useLanguageStore((s) => s.lang);
  return useCallback((text: string, params?: Params) => translate(text, params, lang), [lang]);
}

export function useLocale() {
  return LOCALE[useLanguageStore((s) => s.lang)];
}

/** Định dạng số theo ngôn ngữ hiện tại (dùng ngoài React hoặc trong helper). */
export function formatNumber(n: number): string {
  return n.toLocaleString(LOCALE[getLang()]);
}
