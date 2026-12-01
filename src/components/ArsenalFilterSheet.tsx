import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import type { WeaponSummary } from '@/types/valorant';

export type OwnedFilter = 'all' | 'owned' | 'missing';
/** Lọc theo một khẩu súng cụ thể, hoặc cả một nhóm súng (vd. mọi súng trường). */
export type WeaponFilter = { kind: 'weapon'; uuid: string } | { kind: 'category'; category: string } | null;

export interface ArsenalFilters {
  owned: OwnedFilter;
  tierUuid: string | null;
  weapon: WeaponFilter;
}

export const EMPTY_FILTERS: ArsenalFilters = { owned: 'all', tierUuid: null, weapon: null };

export const CATEGORY_ORDER = ['Sidearm', 'SMG', 'Shotgun', 'Rifle', 'Sniper', 'Heavy', 'Melee'];

/** Tên nhóm súng (tiếng Việt là khóa dịch). */
export const CATEGORY_LABEL: Record<string, string> = {
  Sidearm: 'Súng lục',
  SMG: 'Tiểu liên',
  Shotgun: 'Shotgun',
  Rifle: 'Súng trường',
  Sniper: 'Bắn tỉa',
  Heavy: 'Súng máy',
  Melee: 'Cận chiến',
};

export const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);

/** Icon bóng trắng của súng (PNG trong suốt ~3KB) — tô màu theo trạng thái chip. */
export const weaponIconUrl = (weaponUuid: string) =>
  `https://media.valorant-api.com/weapons/${weaponUuid}/killstreamicon.png`;

export function countActiveFilters(f: ArsenalFilters): number {
  return (f.owned !== 'all' ? 1 : 0) + (f.tierUuid ? 1 : 0) + (f.weapon ? 1 : 0);
}

interface Props {
  visible: boolean;
  onClose: () => void;
  filters: ArsenalFilters;
  onChange: (next: ArsenalFilters) => void;
  /** false khi chưa đăng nhập / chưa có dữ liệu sở hữu. */
  ownedAvailable: boolean;
  /** Đã sắp xếp theo nhóm. */
  weapons: WeaponSummary[];
  resultCount: number;
}

function Chip({
  label,
  active,
  onPress,
  color,
  dot,
  icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  color?: string;
  dot?: boolean;
  icon?: string;
}) {
  const tint = color ?? Colors.accent;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active && { backgroundColor: tint + '26', borderColor: tint },
        pressed && styles.pressed,
      ]}>
      {dot ? <View style={[styles.dot, { backgroundColor: tint }]} /> : null}
      {icon ? (
        <Image
          source={icon}
          style={styles.weaponIcon}
          contentFit="contain"
          tintColor={active ? tint : Colors.textMuted}
          cachePolicy="memory-disk"
        />
      ) : null}
      <Text style={[styles.chipText, active && { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

/** Bảng bộ lọc Kho skin trượt từ dưới lên (Modal có sẵn của React Native, không thêm thư viện). */
export function ArsenalFilterSheet({ visible, onClose, filters, onChange, ownedAvailable, weapons, resultCount }: Props) {
  const t = useT();
  const locale = useLocale();
  const insets = useSafeAreaInsets();

  const set = (patch: Partial<ArsenalFilters>) => onChange({ ...filters, ...patch });
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    weapons: weapons.filter((w) => w.category === category),
  })).filter((g) => g.weapons.length > 0);

  const isCategory = (c: string) => filters.weapon?.kind === 'category' && filters.weapon.category === c;
  const isWeapon = (uuid: string) => filters.weapon?.kind === 'weapon' && filters.weapon.uuid === uuid;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('Đóng')} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('BỘ LỌC')}</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.section}>{t('SỞ HỮU')}</Text>
            {ownedAvailable ? (
              <View style={styles.segment}>
                {(
                  [
                    ['all', t('Tất cả')],
                    ['owned', t('✓ Đã có')],
                    ['missing', t('Chưa có')],
                  ] as const
                ).map(([key, label]) => {
                  const active = filters.owned === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => set({ owned: key })}
                      style={[styles.segmentItem, active && styles.segmentActive]}>
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.note}>{t('Đăng nhập Riot để lọc theo skin đã có.')}</Text>
            )}

            <Text style={styles.section}>{t('BẬC HIẾM')}</Text>
            <View style={styles.wrap}>
              <Chip label={t('Mọi bậc')} active={filters.tierUuid === null} onPress={() => set({ tierUuid: null })} />
              {TIERS.map((tier) => (
                <Chip
                  key={tier.uuid}
                  label={tier.name}
                  color={tier.color}
                  dot
                  active={filters.tierUuid === tier.uuid}
                  onPress={() => set({ tierUuid: filters.tierUuid === tier.uuid ? null : tier.uuid })}
                />
              ))}
            </View>

            <View style={styles.sectionRow}>
              <Text style={styles.section}>{t('LOẠI SÚNG')}</Text>
              <Chip label={t('Mọi súng')} active={filters.weapon === null} onPress={() => set({ weapon: null })} />
            </View>
            {groups.map(({ category, weapons: list }) => (
              <View key={category} style={styles.group}>
                <Text style={styles.groupTitle}>{t(CATEGORY_LABEL[category] ?? category)}</Text>
                <View style={styles.wrap}>
                  {list.length > 1 && (
                    <Chip
                      label={t('Tất cả')}
                      active={isCategory(category)}
                      onPress={() => set({ weapon: isCategory(category) ? null : { kind: 'category', category } })}
                    />
                  )}
                  {list.map((w) => (
                    <Chip
                      key={w.uuid}
                      label={w.displayName}
                      icon={weaponIconUrl(w.uuid)}
                      active={isWeapon(w.uuid)}
                      onPress={() => set({ weapon: isWeapon(w.uuid) ? null : { kind: 'weapon', uuid: w.uuid } })}
                    />
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}
              onPress={() => onChange(EMPTY_FILTERS)}>
              <Text style={styles.resetText}>{t('Xóa bộ lọc')}</Text>
            </Pressable>
            <Pressable style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]} onPress={onClose}>
              <Text style={styles.applyText}>{t('XEM {n} SKIN', { n: resultCount.toLocaleString(locale) })}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#000000AA' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.lg + 4,
    borderTopRightRadius: Radius.lg + 4,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: Colors.border,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    marginTop: Spacing.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  sheetTitle: { color: Colors.text, fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  close: { color: Colors.textMuted, fontSize: 20 },
  body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.md },
  section: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  note: { color: Colors.textDim, fontSize: 13 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  group: { gap: 6 },
  groupTitle: { color: Colors.text, fontSize: 13, fontWeight: '800' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
  },
  chipText: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  weaponIcon: { width: 40, height: 14 },
  pressed: { opacity: 0.7 },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm + 2 },
  segmentActive: { backgroundColor: Colors.accentMuted },
  segmentText: { color: Colors.textMuted, fontWeight: '700', fontSize: 13 },
  segmentTextActive: { color: Colors.accent },
  footer: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  resetButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: Spacing.md,
  },
  resetText: { color: Colors.text, fontWeight: '700' },
  applyButton: { flex: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accent, paddingVertical: Spacing.md },
  applyText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
});
