import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useLoadout } from '@/services/riotQueries';

const CATEGORY_ORDER = ['Sidearm', 'SMG', 'Shotgun', 'Rifle', 'Sniper', 'Heavy', 'Melee'];

/** Trang bị hiện tại: thẻ người chơi, danh hiệu và skin đang dùng cho từng súng. */
export function LoadoutGrid() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const loadout = useLoadout();

  const view = useMemo(() => {
    if (!index || !loadout.data) return null;
    const { Identity, Guns } = loadout.data;
    const weaponById = new Map(index.weapons.map((w) => [w.uuid, w]));

    const guns = Guns.map((g) => {
      const weapon = weaponById.get(g.ID);
      const levelUuid = index.levelUuidBySkinUuid[g.SkinID];
      const skin = levelUuid ? index.skinsByLevel[levelUuid] : undefined;
      const chroma = skin?.chromas.find((c) => c.uuid === g.ChromaID);
      const buddy = g.CharmLevelID ? index.buddiesByLevel[g.CharmLevelID] : undefined;
      return {
        id: g.ID,
        weaponName: weapon?.displayName ?? '?',
        category: weapon?.category ?? '',
        isDefault: weapon?.defaultSkinUuid === g.SkinID,
        levelUuid,
        skinName: skin?.displayName ?? weapon?.displayName ?? '?',
        image: chroma?.fullRender ?? chroma?.displayIcon ?? skin?.displayIcon ?? weapon?.displayIcon ?? null,
        tierColor: getTierMeta(skin?.contentTierUuid)?.color,
        buddyIcon: buddy?.displayIcon ?? null,
      };
    }).sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        a.weaponName.localeCompare(b.weaponName),
    );

    return {
      card: index.playerCards[Identity.PlayerCardID],
      title: index.playerTitles[Identity.PlayerTitleID],
      level: Identity.AccountLevel,
      guns,
    };
  }, [index, loadout.data]);

  if (loadout.isPending || !index) return <ActivityIndicator color={Colors.accent} />;
  if (loadout.isError) return <Text style={styles.error}>{describeRiotError(loadout.error)}</Text>;
  if (!view) return null;

  return (
    <View style={styles.container}>
      {view.card?.wideArt ? (
        <View style={styles.banner}>
          <Image source={view.card.wideArt} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={styles.bannerOverlay} />
          <View style={styles.bannerText}>
            {view.title?.titleText ? <Text style={styles.title}>{view.title.titleText}</Text> : null}
            <Text style={styles.level}>{t('Cấp {n}', { n: view.level })}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.grid}>
        {view.guns.map((g) => {
          const levelUuid = g.levelUuid;
          return (
            <Pressable
              key={g.id}
              disabled={g.isDefault || !levelUuid}
              onPress={() => levelUuid && router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
              style={[styles.gun, g.tierColor ? { borderColor: g.tierColor + '66' } : null]}>
              <View style={styles.gunHeader}>
                <Text style={styles.weapon}>{g.weaponName}</Text>
                {g.buddyIcon ? <Image source={g.buddyIcon} style={styles.buddy} /> : null}
              </View>
              {g.image ? <Image source={g.image} style={styles.gunImage} contentFit="contain" /> : null}
              <Text style={styles.skinName} numberOfLines={1}>
                {g.isDefault ? t('Mặc định') : g.skinName}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.md },
  banner: { height: 90, borderRadius: Radius.md, overflow: 'hidden', justifyContent: 'flex-end' },
  bannerOverlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0F192366' },
  bannerText: { padding: Spacing.md },
  title: { color: Colors.white, fontWeight: '900', fontSize: 16 },
  level: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  gun: {
    width: '48.5%',
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 4,
  },
  gunHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  weapon: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  buddy: { width: 18, height: 18 },
  gunImage: { width: '100%', height: 40 },
  skinName: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  error: { color: Colors.accent },
});
