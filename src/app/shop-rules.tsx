import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { ProUpsell } from '@/components/ProUpsell';
import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppearanceStats } from '@/services/appearanceStats';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { MAX_RULES, ruleMatches, useShopRulesStore, type ShopRule } from '@/store/useShopRulesStore';
import type { AssetIndex } from '@/services/assetMapper';
import { shopResetLocalTime } from '@/services/shopHistory';

const TIERS = Object.values(CONTENT_TIER).sort((a, b) => a.rank - b.rank);

function describe(rule: Omit<ShopRule, 'id'>, index: AssetIndex | undefined, t: ReturnType<typeof useT>): string {
  const weapon = rule.weaponUuid ? index?.weapons.find((w) => w.uuid === rule.weaponUuid)?.displayName : null;
  const parts = [weapon ?? t('Mọi súng')];
  const tier = rule.minTierRank !== null ? TIERS.find((x) => x.rank === rule.minTierRank) : null;
  if (tier) parts.push(tier.rank === 4 ? tier.name : t('từ {tier} trở lên', { tier: tier.name }));
  if (rule.onlyUnowned) parts.push(t('chưa sở hữu'));
  return parts.join(' · ');
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function RulesContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const owned = useOwnedItems();
  const stats = useAppearanceStats();
  const rules = useShopRulesStore((s) => s.rules);
  const addRule = useShopRulesStore((s) => s.addRule);
  const removeRule = useShopRulesStore((s) => s.removeRule);

  const [weaponUuid, setWeaponUuid] = useState<string | null>(null);
  const [minTierRank, setMinTierRank] = useState<number | null>(null);
  const [onlyUnowned, setOnlyUnowned] = useState(true);
  const draft = { weaponUuid, minTierRank, onlyUnowned };

  // Súng: Cận chiến lên đầu (hay được săn nhất), còn lại theo tên.
  const weapons = useMemo(
    () =>
      [...(index?.weapons ?? [])].sort(
        (a, b) => Number(b.category === 'Melee') - Number(a.category === 'Melee') || a.displayName.localeCompare(b.displayName),
      ),
    [index],
  );

  // Xem trước: luật nháp khớp bao nhiêu skin, và bao nhiêu skin trong số đó từng lên shop của bạn.
  const preview = useMemo(() => {
    if (!index) return null;
    const ownedSet = owned.ready ? owned.ownedLevels : null;
    let skins = 0;
    let seen = 0;
    for (const [levelUuid, skin] of Object.entries(index.skinsByLevel)) {
      if (!ruleMatches(draft as ShopRule, skin, levelUuid, ownedSet)) continue;
      skins++;
      if (stats.bySkin.has(levelUuid)) seen++;
    }
    return { skins, seen };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, owned.ready, owned.ownedLevels, stats, weaponUuid, minTierRank, onlyUnowned]);

  const add = () => {
    if (!addRule(draft)) {
      Alert.alert(t('Đã đủ luật'), t('Bạn có tối đa {n} luật. Xóa bớt một luật rồi thử lại.', { n: MAX_RULES }));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        {t('Báo lúc {time} khi shop có skin khớp luật — không cần thêm từng skin vào Yêu thích. Dùng chung công tắc "Báo khi shop có skin yêu thích" trong Cài đặt.', { time: shopResetLocalTime(5) })}
      </Text>

      <Text style={styles.section}>{t('LUẬT CỦA BẠN ({n}/{max})', { n: rules.length, max: MAX_RULES })}</Text>
      {rules.length === 0 ? (
        <Text style={styles.muted}>{t('Chưa có luật nào.')}</Text>
      ) : (
        rules.map((r) => (
          <View key={r.id} style={styles.rule}>
            <Text style={styles.ruleText}>📣 {describe(r, index, t)}</Text>
            <Pressable onPress={() => removeRule(r.id)} hitSlop={10} accessibilityLabel={t('Xóa')}>
              <Text style={styles.remove}>✕</Text>
            </Pressable>
          </View>
        ))
      )}

      <Text style={styles.section}>{t('TẠO LUẬT MỚI')}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>{t('Súng')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label={t('Mọi súng')} active={weaponUuid === null} onPress={() => setWeaponUuid(null)} />
          {weapons.map((w) => (
            <Chip key={w.uuid} label={w.displayName} active={weaponUuid === w.uuid} onPress={() => setWeaponUuid(w.uuid)} />
          ))}
        </ScrollView>

        <Text style={styles.label}>{t('Bậc tối thiểu')}</Text>
        <View style={styles.wrap}>
          <Chip label={t('Mọi bậc')} active={minTierRank === null} onPress={() => setMinTierRank(null)} />
          {TIERS.map((tier) => (
            <Chip
              key={tier.uuid}
              label={tier.rank === 4 ? tier.name : `${tier.name}+`}
              active={minTierRank === tier.rank}
              onPress={() => setMinTierRank(tier.rank)}
            />
          ))}
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.label, styles.flex]}>{t('Chỉ skin chưa sở hữu')}</Text>
          <Switch value={onlyUnowned} onValueChange={setOnlyUnowned} trackColor={{ true: Colors.accent, false: Colors.border }} />
        </View>

        <View style={styles.previewBox}>
          <Text style={styles.previewTitle}>{describe(draft, index, t)}</Text>
          {preview && (
            <Text style={styles.muted}>
              {t('Khớp {n} skin · {seen} skin trong số đó từng lên shop của bạn', { n: preview.skins, seen: preview.seen })}
            </Text>
          )}
        </View>

        <Pressable
          onPress={add}
          disabled={preview?.skins === 0}
          style={({ pressed }) => [styles.addBtn, preview?.skins === 0 && styles.disabled, pressed && styles.pressed]}>
          <Text style={styles.addText}>{t('＋ THÊM LUẬT')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export default function ShopRulesScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  if (isPro) return <RulesContent />;
  return (
    <View style={styles.center}>
      <ProUpsell
        title={t('Luật báo shop tùy chỉnh')}
        body={t('Báo khi shop có "mọi skin dao", "Vandal từ Exclusive trở lên"… mà không cần thêm từng skin vào Yêu thích — có trong gói Pro.')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  intro: { ...Type.caption, lineHeight: 19 },
  section: { ...Type.label, marginTop: Spacing.sm },
  muted: { ...Type.caption, fontSize: 12 },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  ruleText: { color: Colors.text, fontWeight: '700', fontSize: 14, flex: 1 },
  remove: { color: Colors.textMuted, fontSize: 16, fontWeight: '800' },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  label: { color: Colors.text, fontWeight: '700', fontSize: 13 },
  flex: { flex: 1 },
  chips: { gap: Spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontWeight: '700', fontSize: 12 },
  chipTextActive: { color: Colors.accent },
  switchRow: { flexDirection: 'row', alignItems: 'center' },
  previewBox: { backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, padding: Spacing.sm, gap: 2 },
  previewTitle: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  addBtn: { backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: Spacing.md, alignItems: 'center' },
  addText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
