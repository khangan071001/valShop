import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { ProBadge } from '@/components/ProUpsell';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import {
  APP_DEFAULT,
  buildCrosshairCode,
  MAX_SAVED,
  parseCrosshairCode,
  useCrosshairLibrary,
  type Crosshair,
} from '@/services/crosshair';
import { useProStore } from '@/services/pro';

/** Rotation per mouse "count" (degrees) — a per-game constant, used to convert sensitivity exactly. */
const YAW = { valorant: 0.07, cs2: 0.022, apex: 0.022, overwatch: 0.0066 } as const;
type Game = keyof typeof YAW;
const GAME_LABEL: Record<Game, string> = { valorant: 'VALORANT', cs2: 'CS2', apex: 'Apex', overwatch: 'Overwatch 2' };

/** Built-in crosshair colors in the game (index used in the crosshair code). */
const CROSSHAIR_COLORS = [
  { index: 0, hex: '#FFFFFF', label: 'Trắng' },
  { index: 1, hex: '#00FF00', label: 'Xanh lá' },
  { index: 2, hex: '#7FFF00', label: 'Xanh vàng' },
  { index: 3, hex: '#DFFF00', label: 'Vàng xanh' },
  { index: 4, hex: '#FFFF00', label: 'Vàng' },
  { index: 5, hex: '#00FFFF', label: 'Xanh ngọc' },
  { index: 6, hex: '#FF00FF', label: 'Hồng' },
  { index: 7, hex: '#FF0000', label: 'Đỏ' },
];

function toNumber(text: string): number {
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Labeled number input. */
function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        style={styles.input}
        placeholderTextColor={Colors.textDim}
        selectTextOnFocus
      />
    </View>
  );
}

/** − / + buttons to adjust one crosshair setting within the allowed range. */
function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  const round = (v: number) => Math.round(v * 100) / 100;
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepControls}>
        <Pressable
          onPress={() => onChange(Math.max(min, round(value - step)))}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          hitSlop={6}>
          <Text style={styles.stepBtnText}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>{value}</Text>
        <Pressable
          onPress={() => onChange(Math.min(max, round(value + step)))}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          hitSlop={6}>
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function SensitivityCard() {
  const t = useT();
  const locale = useLocale();
  const [dpi, setDpi] = useState('800');
  const [sens, setSens] = useState('0.35');
  const [from, setFrom] = useState<Game>('valorant');

  const result = useMemo(() => {
    const d = toNumber(dpi);
    const s = toNumber(sens);
    if (!d || !s) return null;
    // Convert by rotation angle: the same mouse swipe must rotate the same angle in both games.
    const valSens = (s * YAW[from]) / YAW.valorant;
    const cm360 = (360 / (d * valSens * YAW.valorant)) * 2.54;
    return { valSens, edpi: d * valSens, cm360 };
  }, [dpi, sens, from]);

  const fmt = (n: number, digits: number) => n.toLocaleString(locale, { maximumFractionDigits: digits });

  return (
    <View style={styles.card}>
      <SectionHeader label={t('ĐỘ NHẠY CHUỘT')} />
      <View style={styles.chips}>
        {(Object.keys(YAW) as Game[]).map((g) => (
          <Pressable key={g} onPress={() => setFrom(g)} style={[styles.chip, from === g && styles.chipActive]}>
            <Text style={[styles.chipText, from === g && styles.chipTextActive]}>{GAME_LABEL[g]}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.fields}>
        <NumberField label="DPI" value={dpi} onChange={setDpi} />
        <NumberField label={t('Độ nhạy {game}', { game: GAME_LABEL[from] })} value={sens} onChange={setSens} />
      </View>

      {result ? (
        <View style={styles.results}>
          {from !== 'valorant' && (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>{t('Độ nhạy VALORANT tương đương')}</Text>
              <Text style={[styles.resultValue, styles.accent]}>{fmt(result.valSens, 3)}</Text>
            </View>
          )}
          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>eDPI</Text>
            <Text style={styles.resultValue}>{fmt(result.edpi, 0)}</Text>
          </View>
          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>{t('cm / 360°')}</Text>
            <Text style={styles.resultValue}>{fmt(result.cm360, 1)} cm</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.muted}>{t('Nhập DPI và độ nhạy lớn hơn 0.')}</Text>
      )}
      <Text style={styles.muted}>
        {t('cm/360 = quãng đường kéo chuột để quay đủ một vòng. Quy đổi dựa trên góc quay mỗi bước chuột của từng game.')}
      </Text>
    </View>
  );
}

/** Crosshair preview: each in-game unit ≈ 1 pixel at 1080p, scaled by `k`. */
function CrosshairPreview({ ch, k = 3, height = 150 }: { ch: Crosshair; k?: number; height?: number }) {
  const hex = CROSSHAIR_COLORS.find((c) => c.index === ch.color)?.hex ?? '#FFFFFF';
  const lineStyle = (horizontal: boolean, length: number, thickness: number, offset: number, side: 1 | -1, opacity = 1) => {
    const len = length * k;
    const th = thickness * k;
    const off = offset * k;
    const base = {
      position: 'absolute' as const,
      backgroundColor: hex,
      opacity,
      borderWidth: ch.outline ? Math.max(0.5, k / 3) : 0,
      borderColor: '#000',
    };
    return horizontal
      ? { ...base, width: len, height: th, top: -th / 2, left: side === 1 ? off : -off - len }
      : { ...base, width: th, height: len, left: -th / 2, top: side === 1 ? off : -off - len };
  };
  return (
    <View style={[styles.preview, { height }]}>
      <View style={styles.origin}>
        {ch.innerLength > 0 &&
          ([true, false] as const).flatMap((h) =>
            ([1, -1] as const).map((side) => (
              <View key={`i${h}${side}`} style={lineStyle(h, ch.innerLength, ch.innerThickness, ch.innerOffset, side)} />
            )),
          )}
        {ch.outer &&
          ([true, false] as const).flatMap((h) =>
            ([1, -1] as const).map((side) => <View key={`o${h}${side}`} style={lineStyle(h, 2, 2, 10, side, 0.35)} />),
          )}
        {ch.dot && <View style={[lineStyle(true, 2, 2, -1, 1), { left: -k, top: -k }]} />}
      </View>
    </View>
  );
}

/** Crosshair library (Pro): import existing codes, save multiple presets, reopen to edit or share. */
function CrosshairLibrary({ current, onLoad }: { current: Crosshair; onLoad: (ch: Crosshair) => void }) {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const items = useCrosshairLibrary((s) => s.items);
  const save = useCrosshairLibrary((s) => s.save);
  const remove = useCrosshairLibrary((s) => s.remove);
  const [importText, setImportText] = useState('');
  const [name, setName] = useState('');

  const doImport = () => {
    const r = parseCrosshairCode(importText);
    if (!r.ok) {
      Alert.alert(t('Mã không hợp lệ'), t('Hãy dán mã tâm ngắm của VALORANT, bắt đầu bằng "0;P;…".'));
      return;
    }
    onLoad(r.crosshair);
    setImportText('');
    if (r.customColor) Alert.alert(t('Màu tùy chỉnh'), t('Mã dùng màu tùy chỉnh — app hiển thị tạm bằng màu trắng.'));
  };

  const doSave = () => {
    if (!isPro) return router.push('/pro');
    if (!save(name || t('Tâm ngắm {n}', { n: items.length + 1 }), current)) {
      Alert.alert(t('Thư viện đã đầy'), t('Tối đa {n} tâm ngắm. Xóa bớt rồi thử lại.', { n: MAX_SAVED }));
      return;
    }
    setName('');
  };

  return (
    <View style={styles.card}>
      <SectionHeader label={t('NHẬP MÃ TÂM NGẮM')} />
      <View style={styles.row}>
        <TextInput
          value={importText}
          onChangeText={setImportText}
          placeholder="0;P;c;1;h;0;0l;4;0o;2…"
          placeholderTextColor={Colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.inputSmall, styles.flex]}
        />
        <Pressable
          onPress={doImport}
          disabled={!importText.trim()}
          style={({ pressed }) => [styles.smallBtn, !importText.trim() && styles.disabled, pressed && styles.pressed]}>
          <Text style={styles.smallBtnText}>{t('Nhập')}</Text>
        </Pressable>
      </View>
      <Text style={styles.muted}>{t('Dán mã từ game, của bạn bè hoặc tuyển thủ — tâm ngắm sẽ hiện ở trình chỉnh phía trên.')}</Text>

      <View style={styles.libHead}>
        <SectionHeader label={t('THƯ VIỆN ({n}/{max})', { n: items.length, max: MAX_SAVED })} />
        {!isPro && <ProBadge />}
      </View>
      <View style={styles.row}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('Tên (ví dụ: Tâm Vandal)')}
          placeholderTextColor={Colors.textDim}
          style={[styles.inputSmall, styles.flex]}
        />
        <Pressable onPress={doSave} style={({ pressed }) => [styles.smallBtn, pressed && styles.pressed]}>
          <Text style={styles.smallBtnText}>{t('Lưu tâm hiện tại')}</Text>
        </Pressable>
      </View>
      {isPro && items.length === 0 && <Text style={styles.muted}>{t('Chưa lưu tâm ngắm nào.')}</Text>}
      {isPro &&
        items.map((it) => (
          <View key={it.id} style={styles.libItem}>
            <Pressable onPress={() => onLoad(it.crosshair)} style={({ pressed }) => [styles.libMain, pressed && styles.pressed]}>
              <View style={styles.libThumb}>
                <CrosshairPreview ch={it.crosshair} k={1.5} height={56} />
              </View>
              <Text style={[styles.libName, styles.flex]} numberOfLines={1}>
                {it.name}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => Share.share({ message: buildCrosshairCode(it.crosshair) }).catch(() => undefined)}
              hitSlop={8}
              accessibilityLabel={t('Chia sẻ')}>
              <Text style={styles.libAction}>⇪</Text>
            </Pressable>
            <Pressable onPress={() => remove(it.id)} hitSlop={8} accessibilityLabel={t('Xóa')}>
              <Text style={styles.libAction}>✕</Text>
            </Pressable>
          </View>
        ))}
    </View>
  );
}

function CrosshairCard() {
  const t = useT();
  const [ch, setCh] = useState<Crosshair>(APP_DEFAULT);
  const set = <K extends keyof Crosshair>(key: K) => (value: Crosshair[K]) => setCh((c) => ({ ...c, [key]: value }));
  const code = useMemo(() => buildCrosshairCode(ch), [ch]);

  return (
    <>
      <View style={styles.card}>
        <SectionHeader label={t('TÂM NGẮM')} />
        <CrosshairPreview ch={ch} />

        <View style={styles.chips}>
          {CROSSHAIR_COLORS.map((c) => (
            <Pressable
              key={c.index}
              onPress={() => set('color')(c.index)}
              accessibilityLabel={t(c.label)}
              style={[styles.swatch, { backgroundColor: c.hex }, ch.color === c.index && styles.swatchActive]}
            />
          ))}
        </View>

        <View style={styles.toggleRow}>
          <Text style={styles.stepLabel}>{t('Viền đen')}</Text>
          <Switch value={ch.outline} onValueChange={set('outline')} trackColor={{ true: Colors.accent, false: Colors.border }} />
        </View>
        <View style={styles.toggleRow}>
          <Text style={styles.stepLabel}>{t('Chấm giữa')}</Text>
          <Switch value={ch.dot} onValueChange={set('dot')} trackColor={{ true: Colors.accent, false: Colors.border }} />
        </View>
        <Stepper label={t('Độ dài vạch')} value={ch.innerLength} min={0} max={20} onChange={set('innerLength')} />
        <Stepper label={t('Độ dày vạch')} value={ch.innerThickness} min={1} max={10} onChange={set('innerThickness')} />
        <Stepper label={t('Khoảng cách tâm')} value={ch.innerOffset} min={0} max={20} onChange={set('innerOffset')} />
        <View style={styles.toggleRow}>
          <Text style={styles.stepLabel}>{t('Vạch ngoài')}</Text>
          <Switch value={ch.outer} onValueChange={set('outer')} trackColor={{ true: Colors.accent, false: Colors.border }} />
        </View>

        <View style={styles.codeBox}>
          <Text style={styles.code} selectable>
            {code}
          </Text>
        </View>
        <Pressable
          onPress={() => Share.share({ message: code }).catch(() => undefined)}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText}>{t('CHIA SẺ / SAO CHÉP MÃ')}</Text>
        </Pressable>
        <Text style={styles.muted}>
          {t('Trong game: Cài đặt › Tâm ngắm › biểu tượng Nhập hồ sơ, rồi dán mã. Hãy kiểm tra lại trong game vì Riot có thể đổi định dạng mã.')}
        </Text>
      </View>
      <CrosshairLibrary current={ch} onLoad={setCh} />
    </>
  );
}

export default function ToolsScreen() {
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SensitivityCard />
      <CrosshairCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: Colors.accent },
  fields: { flexDirection: 'row', gap: Spacing.md },
  field: { flex: 1, gap: 4 },
  fieldLabel: { ...Type.caption, fontSize: 12 },
  input: {
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  results: { backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, padding: Spacing.md, gap: Spacing.sm },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  resultLabel: { ...Type.body, fontSize: 14, flexShrink: 1 },
  resultValue: { ...Type.number, fontSize: 20, color: Colors.text },
  accent: { color: Colors.accent },
  muted: { ...Type.caption, fontSize: 12, lineHeight: 18 },
  preview: {
    borderRadius: Radius.sm,
    backgroundColor: '#5B6E7A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  origin: { width: 0, height: 0 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: Colors.border },
  swatchActive: { borderColor: Colors.white, borderWidth: 3 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepLabel: { ...Type.body, fontSize: 14 },
  stepControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: Colors.text, fontSize: 20, fontWeight: '800' },
  stepValue: { ...Type.number, fontSize: 16, color: Colors.text, minWidth: 24, textAlign: 'center' },
  pressed: { opacity: 0.7 },
  codeBox: { backgroundColor: Colors.background, borderRadius: Radius.sm, padding: Spacing.md },
  code: { color: Colors.text, fontFamily: 'monospace', fontSize: 12 },
  button: { backgroundColor: Colors.accent, alignItems: 'center', paddingVertical: Spacing.md, borderRadius: Radius.sm },
  buttonText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  inputSmall: {
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    fontSize: 13,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  smallBtn: { backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  smallBtnText: { color: Colors.white, fontWeight: '800', fontSize: 13 },
  disabled: { opacity: 0.4 },
  libHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  libItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  libMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  libThumb: { width: 72, borderRadius: Radius.sm, overflow: 'hidden' },
  libName: { color: Colors.text, fontWeight: '700', fontSize: 14 },
  libAction: { color: Colors.textMuted, fontSize: 18, fontWeight: '800', paddingHorizontal: 4 },
});
