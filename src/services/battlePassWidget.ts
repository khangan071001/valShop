import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { useLanguageStore } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { getBattlePassSnapshot } from '@/services/battlePass';
import { useProStore } from '@/services/pro';
import { buildBattlePassWidgetProps, hasAndroidWidget, updateBattlePassWidget } from '@/services/widgetSync';
import { formatRiotId, useAuthStore } from '@/store/useAuthStore';

/**
 * Keep the Android Battle Pass widget fresh: each time the app opens / returns to foreground, IF a widget is on
 * the home screen, fetch contracts (sharing the cache with the Battle Pass screen) and redraw the widget.
 * No widget → no API calls.
 */
export function useBattlePassWidgetSync() {
  const queryClient = useQueryClient();
  const { data: index } = useAssetIndex();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));
  const isPro = useProStore((s) => s.isPro);
  const lang = useLanguageStore((s) => s.lang);

  useEffect(() => {
    if (Platform.OS !== 'android' || !index || !isAuthenticated || !puuid || !account) return;
    let cancelled = false;
    const sync = async () => {
      if (!(await hasAndroidWidget('BattlePassWidget')) || cancelled) return;
      if (!isPro) {
        updateBattlePassWidget(buildBattlePassWidgetProps(null, '', true));
        return;
      }
      const data = await queryClient.fetchQuery({
        queryKey: riotQueryKeys.contracts(puuid, shard),
        queryFn: () => riotEndpoints.getContracts(puuid),
        staleTime: 2 * 60 * 1000,
      });
      if (cancelled) return;
      updateBattlePassWidget(buildBattlePassWidgetProps(getBattlePassSnapshot(index, data), formatRiotId(account), false));
    };
    sync().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync().catch(() => undefined);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [queryClient, index, isAuthenticated, puuid, shard, account, isPro, lang]);
}
