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
 * Giữ widget Battle Pass (Android) luôn mới: mỗi lần mở app / quay lại app, NẾU đang có widget trên
 * màn hình chính thì tải hợp đồng (dùng chung cache với màn Battle Pass) rồi vẽ lại widget.
 * Không có widget → không gọi API.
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
