import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import type { WeaponSummary } from '@/types/valorant';

export type OwnedFilter = 'all' | 'owned' | 'missing';
/** Filter by a specific weapon, or a whole weapon group (e.g. all rifles). */
export type WeaponFilter = { kind: 'weapon'; uuid: string } | { kind: 'category'; category: string } | null;

export interface ArsenalFilters {
  owned: OwnedFilter;
  tierUuid: string | null;
  weapon: WeaponFilter;
}

export const EMPTY_FILTERS: ArsenalFilters = { owned: 'all', tierUuid: null, weapon: null };

export const CATEGORY_ORDER = ['Sidearm', 'SMG', 'Shotgun', 'Rifle', 'Sniper', 'Heavy', 'Melee'];

/** Weapon group names (Vietnamese text is the translation key). */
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

/** White silhouette icon of the weapon (transparent PNG ~3KB) — tinted by chip state. */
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
  /** false when not logged in / no ownership data yet. */
  ownedAvailable: boolean;
  /** Sorted by group. */
  weapons: WeaponSummary[];
  /** Count skins matching a filter (cheap: only filters an array, doesn't redraw the grid). */
  countResults: (filters: ArsenalFilters) => number;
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

/** Arsenal filter sheet sliding up from the bottom (React Native's built-in Modal, no extra library). */
/**
 * The sheet holds a DRAFT of the filters: tapping a chip only redraws the sheet; the skin grid behind updates only once when
 * the sheet is closed / "View" is tapped. Previously every chip tap made the FlashList behind rebuild all cells → janky, laggy.
 *
 * Doesn't use <Modal>: on Android every Modal open creates a new Dialog window and rebuilds all content.
 * This sheet is built ONCE (on first open) and kept in the screen; open/close is just a Reanimated animation
 * running on the UI thread (slide + dim background), no views are rebuilt.
 */
export function ArsenalFilterSheet({ visible, onClose, filters, onChange, ownedAvailable, weapons, countResults }: Props) {
  const t = useT();
  const locale = useLocale();

  const [draft, setDraft] = useState(filters);
  // Only build the sheet from the first open; each open takes the applied filters as the draft (updated during render).
  const [hasOpened, setHasOpened] = useState(visible);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft(filters);
      if (!hasOpened) setHasOpened(true);
    }
  }

  // Open/close animation on the UI thread.
  const progress = useSharedValue(0);
  const sheetHeight = useSharedValue(900);
  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 260 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    });
  }, [visible, hasOpened, progress]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.value, [0, 1], [sheetHeight.value + 40, 0]) }],
  }));

  const set = (patch: Partial<ArsenalFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const resultCount = useMemo(() => countResults(draft), [countResults, draft]);
  /** Closing the sheet any way (✕, dimmed background, Back button, "View") applies the selection. */
  const apply = () => {
    onChange(draft);
    onClose();
  };

  // Android's Back button closes the sheet (and applies) instead of leaving the screen.
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      applyRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    weapons: weapons.filter((w) => w.category === category),
  })).filter((g) => g.weapons.length > 0);

  const isCategory = (c: string) => draft.weapon?.kind === 'category' && draft.weapon.category === c;
  const isWeapon = (uuid: string) => draft.weapon?.kind === 'weapon' && draft.weapon.uuid === uuid;

  if (!hasOpened) return null;

  return (
    <View style={styles.root} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={apply} accessibilityLabel={t('Đóng')} />
      </Animated.View>
      <Animated.View
        style={[styles.sheet, sheetStyle]}
        onLayout={(e) => {
          sheetHeight.value = e.nativeEvent.layout.height;
        }}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('BỘ LỌC')}</Text>
            <Pressable onPress={apply} hitSlop={12}>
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
                  const active = draft.owned === key;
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
              <Chip label={t('Mọi bậc')} active={draft.tierUuid === null} onPress={() => set({ tierUuid: null })} />
              {TIERS.map((tier) => (
                <Chip
                  key={tier.uuid}
                  label={tier.name}
                  color={tier.color}
                  dot
                  active={draft.tierUuid === tier.uuid}
                  onPress={() => set({ tierUuid: draft.tierUuid === tier.uuid ? null : tier.uuid })}
                />
              ))}
            </View>

            <View style={styles.sectionRow}>
              <Text style={styles.section}>{t('LOẠI SÚNG')}</Text>
              <Chip label={t('Mọi súng')} active={draft.weapon === null} onPress={() => set({ weapon: null })} />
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
              onPress={() => setDraft(EMPTY_FILTERS)}>
              <Text style={styles.resetText}>{t('Xóa bộ lọc')}</Text>
            </Pressable>
            <Pressable style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]} onPress={apply}>
              <Text style={styles.applyText}>{t('XEM {n} SKIN', { n: resultCount.toLocaleString(locale) })}</Text>
            </Pressable>
          </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 10 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#000000AA' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.lg + 4,
    borderTopRightRadius: Radius.lg + 4,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: Colors.border,
    paddingBottom: Spacing.md,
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
