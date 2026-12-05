import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { CATEGORY_LABEL, CATEGORY_ORDER } from '@/components/ArsenalFilterSheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { getTierMeta, isDefaultSkin } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useLoadout } from '@/services/riotQueries';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';

/** Current loadout: player card, title and the skin equipped on each weapon. */
export function LoadoutGrid() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const assetsFailed = useAssetLoadFailed();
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
        isDefault: isDefaultSkin(g.SkinID, weapon?.defaultSkinUuid, skin?.themeUuid),
        levelUuid,
        // Skin missing from valorant-api data (just released by Riot) → say so, don't use the weapon name as the skin name.
        skinName: skin?.displayName ?? (levelUuid ? weapon?.displayName : translate('Skin mới — chưa có dữ liệu')) ?? '?',
        image: chroma?.fullRender ?? chroma?.displayIcon ?? skin?.displayIcon ?? weapon?.displayIcon ?? null,
        tierColor: getTierMeta(skin?.contentTierUuid)?.color,
        buddyIcon: buddy?.displayIcon ?? null,
      };
    }).sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        a.weaponName.localeCompare(b.weaponName),
    );

    // Split by weapon group for readability (the list is already sorted by group above).
    // Only show weapons with a skin equipped; "Default" weapons and groups with no skins are hidden to keep it tidy.
    const groups = CATEGORY_ORDER.map((category) => {
      const all = guns.filter((g) => g.category === category);
      return { category, total: all.length, guns: all.filter((g) => !g.isDefault) };
    }).filter((group) => group.guns.length > 0);

    return {
      groups,
      card: index.playerCards[Identity.PlayerCardID],
      title: index.playerTitles[Identity.PlayerTitleID],
      level: Identity.AccountLevel,
      guns,
    };
  }, [index, loadout.data]);

  if (!index && assetsFailed) return <AssetLoadError />;
  if (loadout.isPending || !index) {
    return (
      <View style={styles.grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={92} width="48.5%" radius={Radius.sm} />
        ))}
      </View>
    );
  }
  if (loadout.isError && !loadout.data) return <Text style={styles.error}>{describeRiotError(loadout.error)}</Text>;
  if (!view) return null;

  return (
    <View style={styles.container}>
      {/* Player card, title and level are already shown at the top of the Profile page (ProfileHeader). */}
      {view.groups.length === 0 && <Text style={styles.empty}>{t('Chưa trang bị skin nào — đang dùng toàn bộ súng mặc định.')}</Text>}
      {view.groups.map(({ category, guns, total }) => {
        return (
          <View key={category} style={styles.group}>
            <View style={styles.groupHeader}>
              <Text style={styles.groupTitle}>{t(CATEGORY_LABEL[category] ?? category)}</Text>
              <Text style={styles.groupCount}>
                {guns.length}/{total}
              </Text>
            </View>
            <View style={styles.grid}>
              {guns.map((g) => {
                const levelUuid = g.levelUuid;
                return (
                  <Pressable
                    key={g.id}
                    disabled={g.isDefault || !levelUuid}
                    onPress={() => levelUuid && router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
                    style={({ pressed }) => [
                      styles.gun,
                      g.tierColor ? { borderColor: g.tierColor + '66' } : null,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.gunHeader}>
                      <Text style={styles.weapon}>{g.weaponName}</Text>
                      {g.buddyIcon ? <Image source={g.buddyIcon} style={styles.buddy} cachePolicy="memory-disk" /> : null}
                    </View>
                    {g.image ? (
                      <Image source={g.image} style={styles.gunImage} contentFit="contain" cachePolicy="memory-disk" />
                    ) : null}
                    <Text style={[styles.skinName, g.isDefault && styles.defaultName]} numberOfLines={1}>
                      {g.isDefault ? t('Mặc định') : g.skinName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.lg },
  group: { gap: Spacing.sm },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderLeftWidth: 3,
    borderLeftColor: Colors.accent,
    paddingLeft: Spacing.sm,
  },
  groupTitle: { ...Type.body, fontSize: 14, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  groupCount: { ...Type.caption, fontSize: 12, fontVariant: ['tabular-nums'] },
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
  pressed: { opacity: 0.8 },
  gunHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  weapon: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  buddy: { width: 18, height: 18 },
  gunImage: { width: '100%', height: 40 },
  skinName: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  defaultName: { color: Colors.textDim },
  error: { color: Colors.accent },
  empty: { ...Type.caption, textAlign: 'center' },
});
