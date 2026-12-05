import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { CATEGORY_ORDER } from '@/components/ArsenalFilterSheet';
import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { CONTENT_TIER, getTierMeta, isDefaultSkin } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { computeCollectionValue } from '@/services/collectionValue';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { useLoadout } from '@/services/riotQueries';
import { formatRiotId, useAuthStore } from '@/store/useAuthStore';
import { describeRiotError } from '@/api/riotClient';
import { ErrorState } from '@/components/ui/StateView';

type Mode = 'loadout' | 'collection';

/** Poster color templates: background, accent, secondary text color. Colors only, no Riot images/logos. */
const TEMPLATES = [
  { id: 'night', name: 'Đêm', bg: '#0F1923', panel: '#1A2733', accent: '#FF4655', muted: '#8B978F' },
  { id: 'violet', name: 'Tím', bg: '#16112A', panel: '#231B40', accent: '#B18CFF', muted: '#9C93B8' },
  { id: 'gold', name: 'Vàng', bg: '#14110A', panel: '#231E12', accent: '#F5C451', muted: '#A89C80' },
  { id: 'teal', name: 'Ngọc', bg: '#0A1716', panel: '#122624', accent: '#3FE0C5', muted: '#7FA39D' },
] as const;
type Template = (typeof TEMPLATES)[number];

const TIERS_DESC = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);

interface Tile {
  key: string;
  label: string;
  image: string | null;
  color: string;
}

function TileGrid({ tiles, tpl }: { tiles: Tile[]; tpl: Template }) {
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <View key={tile.key} style={[styles.tile, { backgroundColor: tpl.panel, borderColor: tile.color + 'AA' }]}>
          {tile.image ? <Image source={tile.image} style={styles.tileImage} contentFit="contain" cachePolicy="memory-disk" /> : <View style={styles.tileImage} />}
          <Text style={styles.tileLabel} numberOfLines={1}>
            {tile.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function PosterContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const loadout = useLoadout();
  const owned = useOwnedItems();
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));
  const [mode, setMode] = useState<Mode>('loadout');
  const [tplIndex, setTplIndex] = useState(0);
  const [showId, setShowId] = useState(false);
  const [showValue, setShowValue] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const posterRef = useRef<ComponentRef<typeof View>>(null);
  const tpl = TEMPLATES[tplIndex];

  // Loadout: weapons with a skin equipped (default skins skipped), ordered by weapon group as in game.
  const loadoutView = useMemo(() => {
    if (!index || !loadout.data) return null;
    const weaponById = new Map(index.weapons.map((w) => [w.uuid, w]));
    const tiles: (Tile & { order: number })[] = [];
    for (const g of loadout.data.Guns) {
      const weapon = weaponById.get(g.ID);
      const levelUuid = index.levelUuidBySkinUuid[g.SkinID];
      const skin = levelUuid ? index.skinsByLevel[levelUuid] : undefined;
      if (!weapon || isDefaultSkin(g.SkinID, weapon.defaultSkinUuid, skin?.themeUuid)) continue;
      const chroma = skin?.chromas.find((c) => c.uuid === g.ChromaID);
      tiles.push({
        key: g.ID,
        label: skin?.displayName ?? t('Skin mới — chưa có dữ liệu'),
        image: chroma?.fullRender ?? chroma?.displayIcon ?? skin?.displayIcon ?? weapon.displayIcon,
        color: getTierMeta(skin?.contentTierUuid)?.color ?? '#5D6B74',
        order: CATEGORY_ORDER.indexOf(weapon.category) * 100 + weapon.displayName.charCodeAt(0),
      });
    }
    tiles.sort((a, b) => a.order - b.order);
    const card = index.playerCards[loadout.data.Identity.PlayerCardID];
    const title = index.playerTitles[loadout.data.Identity.PlayerTitleID];
    return { tiles: tiles.slice(0, 12), card: card?.wideArt ?? null, title: title?.titleText ?? null };
  }, [index, loadout.data, t]);

  const collectionView = useMemo(() => {
    if (!index || !owned.ready) return null;
    const v = computeCollectionValue(index, owned.ownedLevels);
    const tiles: Tile[] = v.items.slice(0, 9).map((s) => ({
      key: s.levelUuid,
      label: s.name,
      image: s.image,
      color: getTierMeta(s.tierUuid)?.color ?? '#5D6B74',
    }));
    return { ...v, tiles };
  }, [index, owned.ready, owned.ownedLevels]);

  const share = async () => {
    if (!posterRef.current || capturing) return;
    setCapturing(true);
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const uri = await captureRef(posterRef as unknown as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Poster VALORANT của tôi') });
    } catch {
      Alert.alert(t('Không chia sẻ được'), t('Vui lòng thử lại sau.'));
    } finally {
      setCapturing(false);
    }
  };

  const ready = mode === 'loadout' ? !!loadoutView : !!collectionView;
  // Load error (offline, 429, session expired) with no data yet → show the error + retry instead of spinning forever.
  const source = mode === 'loadout' ? loadout : owned;
  const failed = !ready && source.isError && !source.data;
  const empty = mode === 'loadout' ? loadoutView?.tiles.length === 0 : collectionView?.count === 0;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.segment}>
        {(['loadout', 'collection'] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={[styles.segBtn, mode === m && styles.segActive]}>
            <Text style={[styles.segText, mode === m && styles.segTextActive]}>
              {m === 'loadout' ? t('Trang bị') : t('Kho skin')}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Poster — the part captured as an image */}
      <View ref={posterRef} collapsable={false} style={[styles.poster, { backgroundColor: tpl.bg, borderColor: tpl.accent + '55' }]}>
        {failed ? (
          <ErrorState message={describeRiotError(source.error)} onRetry={() => source.refetch()} />
        ) : !ready ? (
          <ActivityIndicator color={tpl.accent} style={styles.loader} />
        ) : mode === 'loadout' && loadoutView ? (
          <>
            {loadoutView.card ? (
              <Image source={loadoutView.card} style={styles.banner} contentFit="cover" cachePolicy="memory-disk" />
            ) : null}
            <Text style={[styles.kicker, { color: tpl.accent }]}>{t('TRANG BỊ CỦA TÔI')}</Text>
            {showId && account ? <Text style={styles.player}>{formatRiotId(account)}</Text> : null}
            {loadoutView.title ? <Text style={[styles.subtitle, { color: tpl.muted }]}>“{loadoutView.title}”</Text> : null}
            {empty ? (
              <Text style={[styles.subtitle, { color: tpl.muted }]}>{t('Bạn đang dùng toàn skin mặc định.')}</Text>
            ) : (
              <TileGrid tiles={loadoutView.tiles} tpl={tpl} />
            )}
          </>
        ) : collectionView ? (
          <>
            <Text style={[styles.kicker, { color: tpl.accent }]}>{t('KHO SKIN CỦA TÔI')}</Text>
            {showId && account ? <Text style={styles.player}>{formatRiotId(account)}</Text> : null}
            <View style={styles.statsRow}>
              <View style={[styles.stat, { backgroundColor: tpl.panel }]}>
                <Text style={styles.statValue}>{collectionView.count}</Text>
                <Text style={[styles.statLabel, { color: tpl.muted }]}>{t('skin')}</Text>
              </View>
              {showValue && (
                <View style={[styles.stat, { backgroundColor: tpl.panel }]}>
                  <Text style={[styles.statValue, { color: tpl.accent }]}>{collectionView.total.toLocaleString('vi-VN')}</Text>
                  <Text style={[styles.statLabel, { color: tpl.muted }]}>{t('VP (ước tính)')}</Text>
                </View>
              )}
            </View>
            <View style={styles.tierRow}>
              {TIERS_DESC.map((tier) => {
                const n = collectionView.byTier.get(tier.uuid)?.count ?? 0;
                if (!n) return null;
                return (
                  <Text key={tier.uuid} style={[styles.tierText, { color: tier.color }]}>
                    {tier.name} ×{n}
                  </Text>
                );
              })}
            </View>
            {empty ? (
              <Text style={[styles.subtitle, { color: tpl.muted }]}>{t('Chưa có skin trả phí nào.')}</Text>
            ) : (
              <TileGrid tiles={collectionView.tiles} tpl={tpl} />
            )}
          </>
        ) : null}
        <Text style={[styles.watermark, { color: tpl.muted }]}>VALO SHOP TRACKER</Text>
      </View>

      <Text style={styles.section}>{t('MẪU MÀU')}</Text>
      <View style={styles.templates}>
        {TEMPLATES.map((tp, i) => (
          <Pressable
            key={tp.id}
            onPress={() => setTplIndex(i)}
            style={[styles.tplItem, { backgroundColor: tp.bg, borderColor: i === tplIndex ? tp.accent : Colors.border }]}>
            <View style={[styles.tplDot, { backgroundColor: tp.accent }]} />
            <Text style={styles.tplName}>{t(tp.name)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.optRow}>
        <Text style={styles.optLabel}>{t('Hiện Riot ID trên ảnh')}</Text>
        <Switch value={showId} onValueChange={setShowId} trackColor={{ true: Colors.accent, false: Colors.border }} />
      </View>
      {mode === 'collection' && (
        <View style={styles.optRow}>
          <Text style={styles.optLabel}>{t('Hiện tổng giá trị VP')}</Text>
          <Switch value={showValue} onValueChange={setShowValue} trackColor={{ true: Colors.accent, false: Colors.border }} />
        </View>
      )}
      <Text style={styles.note}>{t('Ảnh không bao giờ chứa số dư ví. Riot ID mặc định được ẩn.')}</Text>

      <Pressable
        onPress={share}
        disabled={!ready || capturing}
        style={({ pressed }) => [styles.shareBtn, (!ready || capturing) && styles.disabled, pressed && styles.pressed]}>
        {capturing ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.shareText}>{t('📷 CHIA SẺ POSTER')}</Text>}
      </Pressable>
    </ScrollView>
  );
}

export default function PosterScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <LoginGate title={t('Poster khoe skin')}>
      {isPro ? (
        <PosterContent />
      ) : (
        <View style={styles.center}>
          <ProUpsell
            title={t('Poster khoe skin')}
            body={t('Tạo ảnh đẹp khoe trang bị hoặc kho skin, chọn mẫu màu, tùy chọn ẩn Riot ID — có trong gói Pro.')}
          />
        </View>
      )}
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  segment: { flexDirection: 'row', gap: Spacing.sm },
  segBtn: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingVertical: Spacing.sm },
  segActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  segText: { color: Colors.textMuted, fontWeight: '800' },
  segTextActive: { color: Colors.accent },
  poster: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm, overflow: 'hidden', minHeight: 300 },
  loader: { marginTop: Spacing.xxl },
  banner: { height: 96, marginHorizontal: -Spacing.lg, marginTop: -Spacing.lg, marginBottom: Spacing.xs, opacity: 0.85 },
  kicker: { fontSize: 13, fontWeight: '900', letterSpacing: 3 },
  player: { color: '#ECE8E1', fontSize: 20, fontWeight: '900' },
  subtitle: { fontSize: 13, fontStyle: 'italic' },
  statsRow: { flexDirection: 'row', gap: Spacing.sm },
  stat: { flex: 1, borderRadius: Radius.sm, paddingVertical: Spacing.sm, alignItems: 'center' },
  statValue: { color: '#ECE8E1', fontSize: 24, fontWeight: '900' },
  statLabel: { fontSize: 11, fontWeight: '700' },
  tierRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.md },
  tierText: { fontSize: 12, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: '32%', borderWidth: 1, borderRadius: Radius.sm, padding: 6, gap: 2 },
  tileImage: { width: '100%', height: 40 },
  tileLabel: { color: '#ECE8E1', fontSize: 9, fontWeight: '700' },
  watermark: { fontSize: 10, fontWeight: '900', letterSpacing: 3, textAlign: 'right', marginTop: Spacing.xs },
  section: { ...Type.label, marginTop: Spacing.sm },
  templates: { flexDirection: 'row', gap: Spacing.sm },
  tplItem: { flex: 1, alignItems: 'center', gap: 4, borderWidth: 2, borderRadius: Radius.sm, paddingVertical: Spacing.sm },
  tplDot: { width: 18, height: 18, borderRadius: 9 },
  tplName: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  optRow: { flexDirection: 'row', alignItems: 'center' },
  optLabel: { color: Colors.text, fontWeight: '700', fontSize: 14, flex: 1 },
  note: { ...Type.caption, fontSize: 11 },
  shareBtn: { backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: Spacing.md, alignItems: 'center' },
  shareText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
});
