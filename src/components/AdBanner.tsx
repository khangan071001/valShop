import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { Colors, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { AD_REQUEST_OPTIONS, bannerUnitId, useAdsStore } from '@/services/ads';

/**
 * Banner quảng cáo đặt ở cuối nội dung (không dính đáy màn hình, không che thao tác).
 * Không hiện gì khi: chưa khởi tạo SDK, chưa có mã quảng cáo, hoặc không có quảng cáo để trả về.
 */
export function AdBanner() {
  const t = useT();
  const ready = useAdsStore((s) => s.ready);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (!ready || !bannerUnitId || failed) return null;

  return (
    <View style={[styles.wrap, !loaded && styles.waiting]}>
      {loaded && <Text style={styles.label}>{t('Quảng cáo')}</Text>}
      <BannerAd
        unitId={bannerUnitId}
        size={BannerAdSize.INLINE_ADAPTIVE_BANNER}
        maxHeight={100}
        requestOptions={AD_REQUEST_OPTIONS}
        onAdLoaded={() => setLoaded(true)}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.sm },
  // Chưa có quảng cáo: không chừa khoảng trống (BannerAd tự cao 0 tới khi tải xong).
  waiting: { paddingVertical: 0 },
  label: { ...Type.caption, fontSize: 10, color: Colors.textDim, letterSpacing: 1 },
});
