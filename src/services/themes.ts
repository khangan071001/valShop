import { useQuery } from '@tanstack/react-query';

import { valorantApi } from '@/api/valorantApi';
import { API_LANGUAGE, useLanguageStore } from '@/i18n';
import { assetStorage, readJSON, writeJSON } from '@/services/storage';

/** themeUuid → tên chủ đề. Cache riêng (nhỏ) theo ngôn ngữ, không đụng tới bộ dữ liệu skin chính. */
export type ThemeNames = Record<string, string>;

const key = (lang: string) => `themes:${lang}`;

async function fetchThemes(lang: string): Promise<ThemeNames> {
  const list = await valorantApi.getThemes();
  const names: ThemeNames = {};
  for (const t of list) if (t.displayName) names[t.uuid] = t.displayName;
  writeJSON(assetStorage, key(lang), names);
  assetStorage.set(`${key(lang)}:t`, String(Date.now()));
  return names;
}

export function useThemeNames() {
  const lang = API_LANGUAGE[useLanguageStore((s) => s.lang)];
  return useQuery({
    queryKey: ['themes', lang],
    queryFn: () => fetchThemes(lang),
    initialData: () => readJSON<ThemeNames>(assetStorage, key(lang)),
    // Thời điểm tải cache thật (không có → coi như cũ) để dòng skin mới vẫn được cập nhật sau 24 giờ.
    initialDataUpdatedAt: () => Number(assetStorage.getString(`${key(lang)}:t`) ?? 0),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: Infinity,
  });
}
