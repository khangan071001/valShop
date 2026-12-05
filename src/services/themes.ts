import { useQuery } from '@tanstack/react-query';

import { valorantApi } from '@/api/valorantApi';
import { API_LANGUAGE, useLanguageStore } from '@/i18n';
import { assetStorage, readJSON, writeJSON } from '@/services/storage';

/** themeUuid → theme name. Separate (small) cache per language, doesn't touch the main skin dataset. */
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
    // Actual cache fetch time (missing → treat as stale) so new skin lines still get updated after 24 hours.
    initialDataUpdatedAt: () => Number(assetStorage.getString(`${key(lang)}:t`) ?? 0),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: Infinity,
  });
}
