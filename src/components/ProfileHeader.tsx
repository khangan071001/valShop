import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { Skeleton } from '@/components/ui/Skeleton';
import { SHARD_LABEL } from '@/constants/riotHeaders';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useLoadout } from '@/services/riotQueries';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * Profile header: player card as background image, large Riot ID, title, level, region.
 * Reuses the existing Loadout query (no extra API calls).
 */
export function ProfileHeader() {
  const t = useT();
  const gameName = useAuthStore((s) => s.gameName);
  const tagLine = useAuthStore((s) => s.tagLine);
  const shard = useAuthStore((s) => s.shard);
  const { data: index } = useAssetIndex();
  const loadout = useLoadout();

  const identity = loadout.data?.Identity;
  const card = identity ? index?.playerCards[identity.PlayerCardID] : undefined;
  const title = identity ? index?.playerTitles[identity.PlayerTitleID] : undefined;
  // No player card image (Loadout error / not available) → compact frame with an accent color strip instead of empty space.
  const hasArt = !!card?.wideArt;
  const compact = !hasArt && !loadout.isPending;

  return (
    <View style={[styles.header, compact && styles.compact]}>
      {card?.wideArt ? (
        <Image source={card.wideArt} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
      ) : loadout.isPending ? (
        <Skeleton height="100%" radius={0} style={StyleSheet.absoluteFill} />
      ) : null}
      {hasArt && <View style={styles.shade} />}
      <View style={styles.content}>
        {/* Loadout v3 may return AccountLevel = 0 (no real level anymore) → hide instead of showing "Level 0". */}
        {identity && !identity.HideAccountLevel && identity.AccountLevel > 0 ? (
          <View style={styles.level}>
            <Text style={styles.levelText}>{t('Cấp {n}', { n: identity.AccountLevel })}</Text>
          </View>
        ) : null}
        <View style={styles.bottom}>
          {title?.titleText ? (
            <Text style={styles.title} numberOfLines={1}>
              {title.titleText}
            </Text>
          ) : null}
          <Text style={styles.riotId} numberOfLines={1} adjustsFontSizeToFit>
            {gameName ?? t('Người chơi')}
            <Text style={styles.tag}> #{tagLine ?? '----'}</Text>
          </Text>
          <Text style={styles.region}>{t(SHARD_LABEL[shard])}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 168,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  compact: { height: 'auto', borderLeftWidth: 4, borderLeftColor: Colors.accent, borderRadius: 0, backgroundColor: Colors.surface },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background + '99' },
  content: { flex: 1, padding: Spacing.lg, justifyContent: 'space-between' },
  level: {
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderColor: Colors.text,
    backgroundColor: Colors.background + 'B3',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  levelText: { ...Type.number, fontSize: 13 },
  bottom: { gap: 2 },
  title: { color: Colors.accent, fontSize: 13, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  riotId: { ...Type.title, fontSize: 26 },
  tag: { color: Colors.textMuted, fontWeight: '700' },
  region: { ...Type.caption, fontSize: 12, color: Colors.text },
});
