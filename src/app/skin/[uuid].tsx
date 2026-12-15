import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { Stack, useIsFocused, useLocalSearchParams, router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { GoalButton } from '@/components/GoalCard';
import { WishlistButton } from '@/components/WishlistButton';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useShopHistory } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';
import { ProBadge } from '@/components/ProUpsell';
import { useProStore } from '@/services/pro';

const LEVEL_ITEM_LABEL: Record<string, string> = {
  VFX: 'Hiệu ứng hình ảnh',
  Animation: 'Hoạt ảnh',
  Finisher: 'Đòn kết liễu',
  SoundEffects: 'Âm thanh',
  KillEffect: 'Hiệu ứng hạ gục',
  KillCounter: 'Bộ đếm hạ gục',
  KillBanner: 'Băng rôn hạ gục',
  Transformation: 'Biến hình',
  HeartbeatAndMapSensor: 'Cảm biến nhịp tim & bản đồ',
  FishAnimation: 'Hoạt ảnh cá',
  InspectAndKill: 'Kiểm tra & hạ gục',
  TopFrag: 'Top Frag',
  SongShuffle: 'Đổi nhạc',
  AttackerDefenderSwap: 'Đổi phe Công/Thủ',
  Randomizer: 'Ngẫu nhiên',
  Voiceover: 'Lồng tiếng',
};

function levelItemLabel(levelItem: string | null) {
  if (!levelItem) return 'Cơ bản';
  const key = levelItem.replace('EEquippableSkinLevelItem::', '');
  return LEVEL_ITEM_LABEL[key] ?? key;
}

/**
 * Effect video player (AVPlayer / ExoPlayer).
 * - ONE player for the whole screen; switching level/variant only calls `replaceAsync` with the new source → no
 *   destroying/recreating the native player + surface on every tap (which used to cause black flashes and waste buffered data).
 * - Create an empty player, then load the source asynchronously: doesn't block the UI thread while the screen slides in.
 * - A poster image + spinner cover the black frame until the first frame appears (Riot videos are ~30MB,
 *   ~30% of files aren't "faststart", so they need an extra fetch before they can play).
 * - Buffer limit: Android buffers 20s by default ≈ almost an entire 1080p clip (~25MB RAM).
 */
function SkinVideo({ url, poster }: { url: string; poster: string | null }) {
  const t = useT();
  const player = useVideoPlayer(null, (p) => {
    p.loop = true;
    p.bufferOptions = {
      preferredForwardBufferDuration: 4,
      minBufferForPlayback: 0.5,
      maxBufferBytes: 12 * 1024 * 1024,
    };
  });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');

  // Source changed: show the poster again until the new video's first frame is rendered.
  if (loadedUrl !== url && (ready || failed)) {
    setReady(false);
    setFailed(false);
  }

  // Fallback: if the platform doesn't report "first frame" after a source change, hide the poster once the video starts playing.
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying && loadedUrl === url) setReady(true);
  });

  // Network/CDN failure: stop spinning and let the user retry instead of showing an infinite spinner.
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') setFailed(true);
  });

  // Pause immediately when the app goes to background or another screen covers this one.
  const focused = useIsFocused();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setAppActive(next === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let cancelled = false;
    player
      // Native disk cache avoids re-downloading ~30MB clips when switching levels/chromas or re-opening the skin.
      .replaceAsync({ uri: url, useCaching: true })
      .then(() => {
        if (cancelled) return;
        setFailed(false);
        setLoadedUrl(url); // the effect below plays it while the screen is visible
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [player, url, retryKey]);

  useEffect(() => {
    if (!loadedUrl || failed) return;
    if (focused && appActive) player.play();
    else player.pause();
  }, [focused, appActive, loadedUrl, failed, player]);

  return (
    <View style={styles.video}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        fullscreenOptions={{ enable: true }}
        allowsPictureInPicture={false}
        onFirstFrameRender={() => setReady(true)}
      />
      {failed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setFailed(false);
            setReady(false);
            setRetryKey((k) => k + 1);
          }}
          style={[StyleSheet.absoluteFill, styles.videoPoster]}>
          {poster ? <Image source={poster} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
          <View style={styles.playPill}>
            <Text style={styles.playLabel}>{t('Không tải được video. Chạm để thử lại.')}</Text>
          </View>
        </Pressable>
      ) : !ready ? (
        <View style={[StyleSheet.absoluteFill, styles.videoPoster]} pointerEvents="none">
          {poster ? <Image source={poster} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
          <ActivityIndicator color={Colors.accent} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * How many times this skin has appeared in your shop, when it last did and at what price
 * (from the app's saved shop history; Riot no longer has a price-list API, so this is the only price source).
 */
function ShopAppearance({ levelUuid }: { levelUuid: string }) {
  const t = useT();
  const locale = useLocale();
  const puuid = useAuthStore((s) => s.puuid);
  const snapshots = useShopHistory(puuid);

  const seen = useMemo(() => {
    let count = 0;
    let last: { date: string; price: number; night: boolean } | null = null;
    // snapshots: newest first → the first match is the most recent one.
    for (const snap of snapshots) {
      const daily = snap.offers.find((o) => o.levelUuid === levelUuid);
      const night = snap.nightMarket?.find((o) => o.levelUuid === levelUuid);
      if (!daily && !night) continue;
      count++;
      if (!last) last = { date: snap.date, price: (daily ?? night)!.price, night: !daily };
    }
    return { count, last };
  }, [snapshots, levelUuid]);

  if (!puuid || snapshots.length === 0) return null;
  if (!seen.last) {
    return (
      <Text style={styles.appearance}>{t('Chưa xuất hiện trong shop của bạn ({n} ngày đã lưu)', { n: snapshots.length })}</Text>
    );
  }
  const [y, m, d] = seen.last.date.split('-');
  return (
    <Text style={styles.appearance}>
      {t('Xuất hiện {count} lần trong shop của bạn · gần nhất {date} · {price} VP', {
        count: seen.count,
        date: `${d}/${m}/${y}`,
        price: seen.last.price.toLocaleString(locale),
      })}
      {seen.last.night ? t(' (Chợ Đêm)') : ''}
    </Text>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';

export default function SkinInspectorScreen() {
  const t = useT();
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { data: index } = useAssetIndex();
  const { ready: ownedReady, ownedLevels, ownedChromas } = useOwnedItems();

  const resolved = useMemo(() => {
    if (!index || !uuid) return undefined;
    const levelUuid = index.levelUuidBySkinUuid[uuid] ?? uuid;
    const skin = index.skinsByLevel[levelUuid];
    return skin ? { levelUuid, skin } : undefined;
  }, [index, uuid]);

  const [chromaIndex, setChromaIndex] = useState(0);
  const [levelIndex, setLevelIndex] = useState(0);
  // Don't auto-create the native VideoView / MediaCodec when opening the screen — only mount it when the user
  // taps an upgrade level or explicitly taps the play button (keeps push & pop transitions instant).
  const [playVideo, setPlayVideo] = useState(false);
  const assetsFailed = useAssetLoadFailed();

  if (!index) {
    return (
      <View style={[styles.screen, styles.center]}>
        {assetsFailed ? <AssetLoadError /> : <ActivityIndicator color={Colors.accent} />}
      </View>
    );
  }

  if (!resolved) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.muted}>{t('Không tìm thấy skin.')}</Text>
      </View>
    );
  }

  const { skin, levelUuid } = resolved;
  const owned = ownedReady && ownedLevels.has(levelUuid);
  const ownedLevelCount = owned ? skin.levels.filter((l) => ownedLevels.has(l.uuid)).length : 0;
  // Level 1 and the base variant always come with an owned skin.
  const isLevelOwned = (i: number) => owned && (i === 0 || ownedLevels.has(skin.levels[i]?.uuid ?? ''));
  const isChromaOwned = (i: number) => owned && (i === 0 || ownedChromas.has(skin.chromas[i]?.uuid ?? ''));
  const tier = getTierMeta(skin.contentTierUuid);
  const tierColor = tier?.color ?? Colors.border;
  const maxLevel = skin.levels.length - 1;
  const chroma = skin.chromas[chromaIndex] ?? skin.chromas[0];
  const level = skin.levels[levelIndex] ?? skin.levels[0];

  // Color variants (chroma > 0) unlock at the top level and have their own video.
  const videoUrl =
    (chromaIndex > 0 ? chroma?.streamedVideo : null) ?? level?.streamedVideo ?? null;
  const image = chroma?.fullRender ?? chroma?.displayIcon ?? skin.displayIcon;

  const selectChroma = (i: number) => {
    setChromaIndex(i);
    if (i > 0) setLevelIndex(maxLevel);
  };
  const selectLevel = (i: number) => {
    setLevelIndex(i);
    if (i < maxLevel) setChromaIndex(0);
    setPlayVideo(true);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: skin.weaponName,
          headerRight: () =>
            owned ? (
              <Text style={styles.ownedHeader}>{t('✓ ĐÃ CÓ')}</Text>
            ) : (
              <WishlistButton skinLevelUuid={levelUuid} size={26} />
            ),
        }}
      />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={[styles.heroMedia, { borderColor: tierColor + '55', backgroundColor: tierColor + '12' }]}>
          {videoUrl && playVideo ? (
            <SkinVideo url={videoUrl} poster={image ?? level?.displayIcon ?? null} />
          ) : (
            <Pressable
              disabled={!videoUrl}
              accessibilityRole={videoUrl ? 'button' : undefined}
              accessibilityLabel={videoUrl ? t('Phát video hiệu ứng') : undefined}
              onPress={() => setPlayVideo(true)}
              style={({ pressed }) => [styles.heroInner, videoUrl && pressed && styles.playPressed]}>
              <Image
                source={image ?? undefined}
                style={styles.heroImage}
                contentFit="contain"
                transition={200}
                cachePolicy="memory-disk"
              />
              {videoUrl && (
                <View style={styles.playPill}>
                  <Text style={styles.playTriangle}>▶</Text>
                  <Text style={styles.playLabel}>{t('Phát video hiệu ứng')}</Text>
                </View>
              )}
            </Pressable>
          )}
        </View>

        <View style={styles.titleBlock}>
          {tier && (
            <View style={[styles.tierBadge, { borderColor: tierColor }]}>
              {index.contentTiers[tier.uuid]?.displayIcon ? (
                <Image source={index.contentTiers[tier.uuid]?.displayIcon} style={styles.tierIcon} />
              ) : null}
              <Text style={[styles.tierText, { color: tierColor }]}>{tier.name}</Text>
            </View>
          )}
          <Text style={styles.name}>{chroma?.displayName.replace(/\n/g, ' ') ?? skin.displayName}</Text>
          {owned && (
            <Text style={styles.ownedLine}>
              {t('✓ Đã sở hữu')}
              {skin.levels.length > 1
                ? t(' · đã nâng cấp {owned}/{total} cấp', { owned: ownedLevelCount, total: skin.levels.length })
                : ''}
            </Text>
          )}
          <ShopAppearance levelUuid={levelUuid} />
          <CompareButton levelUuid={levelUuid} />
          {!owned && <GoalButton levelUuid={levelUuid} />}
        </View>

        {skin.chromas.length > 1 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('BIẾN THỂ MÀU')}</Text>
            <View style={styles.swatches}>
              {skin.chromas.map((c, i) => (
                <Pressable
                  key={c.uuid}
                  onPress={() => selectChroma(i)}
                  style={[styles.swatch, i === chromaIndex && { borderColor: Colors.accent }]}>
                  {isChromaOwned(i) && <Text style={styles.check}>✓</Text>}
                  {c.swatch ? (
                    <Image source={c.swatch} style={styles.swatchImage} />
                  ) : (
                    <Text style={styles.swatchFallback}>{i + 1}</Text>
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {skin.levels.length > 1 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('CẤP ĐỘ NÂNG CẤP')}</Text>
            <View style={styles.levels}>
              {skin.levels.map((l, i) => {
                const active = i === levelIndex;
                return (
                  <Pressable
                    key={l.uuid}
                    onPress={() => selectLevel(i)}
                    style={[styles.level, active && styles.levelActive]}>
                    {isLevelOwned(i) && <Text style={styles.check}>✓</Text>}
                    <Text style={[styles.levelNumber, active && styles.levelNumberActive]}>{i + 1}</Text>
                    <Text style={styles.levelLabel} numberOfLines={2}>
                      {t(levelItemLabel(l.levelItem))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </>
  );
}

/** "Compare with another skin" button: a wide card with an icon + description so it's easy to spot and tap. */
function CompareButton({ levelUuid }: { levelUuid: string }) {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isPro ? t('So sánh với skin khác') : `${t('So sánh với skin khác')} (Pro)`}
      onPress={() => router.push({ pathname: '/compare', params: { a: levelUuid } })}
      style={({ pressed }) => [styles.compareBtn, pressed && styles.compareBtnPressed]}>
      <View style={styles.compareIcon}>
        <Text style={styles.compareIconText}>⇄</Text>
      </View>
      <View style={styles.compareBody}>
        <View style={styles.compareTitleRow}>
          <Text style={styles.compareTitle}>{t('So sánh với skin khác')}</Text>
          {!isPro && <ProBadge />}
        </View>
        <Text style={styles.compareSub} numberOfLines={2}>
          {t('Đặt cạnh nhau: giá, bậc, cấp nâng cấp, biến thể, video')}
        </Text>
      </View>
      <Text style={styles.compareChevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  compareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.accentMuted,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  compareBtnPressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  compareIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareIconText: { color: Colors.white, fontSize: 20, fontWeight: '900' },
  compareBody: { flex: 1, gap: 2 },
  compareTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  compareTitle: { color: Colors.text, fontWeight: '900', fontSize: 15, flexShrink: 1 },
  compareSub: { color: Colors.textMuted, fontSize: 12 },
  compareChevron: { color: Colors.accent, fontSize: 26, fontWeight: '700' },
  screen: { flex: 1, backgroundColor: Colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.lg, gap: Spacing.xl, paddingBottom: Spacing.xxl * 2 },
  muted: { color: Colors.textMuted, fontSize: 14 },
  heroMedia: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  heroInner: { flex: 1, padding: Spacing.xl },
  heroImage: { flex: 1 },
  titleBlock: { gap: Spacing.sm },
  tierBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
  },
  tierIcon: { width: 16, height: 16 },
  tierText: { fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  name: { color: Colors.text, fontSize: 26, fontWeight: '900' },
  ownedLine: { color: Colors.owned, fontSize: 13, fontWeight: '700' },
  appearance: { color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
  ownedHeader: { color: Colors.owned, fontSize: 13, fontWeight: '900' },
  check: {
    position: 'absolute',
    top: 1,
    right: 3,
    color: Colors.owned,
    fontSize: 11,
    fontWeight: '900',
    zIndex: 1,
  },
  section: { gap: Spacing.md },
  sectionTitle: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  swatches: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },
  swatch: {
    width: 52,
    height: 52,
    borderRadius: Radius.sm,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchImage: { width: '100%', height: '100%' },
  swatchFallback: { color: Colors.text, fontWeight: '700' },
  levels: { flexDirection: 'row', gap: Spacing.sm },
  level: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  levelActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  levelNumber: { color: Colors.textMuted, fontSize: 18, fontWeight: '900' },
  levelNumberActive: { color: Colors.accent },
  levelLabel: { color: Colors.textMuted, fontSize: 10, textAlign: 'center' },
  videoPoster: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surface, padding: Spacing.xl },
  playPressed: { opacity: 0.85 },
  playPill: {
    position: 'absolute',
    right: Spacing.md,
    bottom: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 25, 35, 0.82)',
    borderWidth: 1,
    borderColor: Colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: 999,
  },
  playTriangle: { color: Colors.accent, fontSize: 12, fontWeight: '900' },
  playLabel: { color: Colors.text, fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  video: {
    width: '100%',
    height: '100%',
    backgroundColor: Colors.surface,
  },
});
