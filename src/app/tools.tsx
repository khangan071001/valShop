import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';

/** Góc quay mỗi "count" chuột (độ) — hằng số của từng game, dùng để quy đổi độ nhạy chính xác. */
const YAW = { valorant: 0.07, cs2: 0.022, apex: 0.022, overwatch: 0.0066 } as const;
type Game = keyof typeof YAW;
const GAME_LABEL: Record<Game, string> = { valorant: 'VALORANT', cs2: 'CS2', apex: 'Apex', overwatch: 'Overwatch 2' };

/** Màu tâm ngắm có sẵn trong game (chỉ số dùng trong mã crosshair). */
const CROSSHAIR_COLORS = [
  { index: 0, hex: '#FFFFFF', label: 'Trắng' },
  { index: 1, hex: '#00FF00', label: 'Xanh lá' },
  { index: 4, hex: '#FFFF00', label: 'Vàng' },
  { index: 5, hex: '#00FFFF', label: 'Xanh ngọc' },
  { index: 6, hex: '#FF00FF', label: 'Hồng' },
  { index: 7, hex: '#FF0000', label: 'Đỏ' },
];

function toNumber(text: string): number {
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Ô nhập số có nhãn. */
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

/** Nút − / + chỉnh một thông số tâm ngắm trong khoảng cho phép. */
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
    // Quy đổi theo góc quay: cùng một cú kéo chuột phải quay cùng một góc ở cả hai game.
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

function CrosshairCard() {
  const t = useT();
  const [color, setColor] = useState(1);
  const [outline, setOutline] = useState(true);
  const [dot, setDot] = useState(false);
  const [innerLength, setInnerLength] = useState(4);
  const [innerThickness, setInnerThickness] = useState(2);
  const [innerOffset, setInnerOffset] = useState(2);
  const [outer, setOuter] = useState(false);

  const hex = CROSSHAIR_COLORS.find((c) => c.index === color)?.hex ?? '#FFFFFF';

  // Mã crosshair của VALORANT (Cài đặt › Tâm ngắm › Nhập hồ sơ). Ghi rõ mọi thông số để không phụ thuộc giá trị mặc định.
  const code = [
    '0;P',
    `c;${color}`,
    `h;${outline ? 1 : 0}`,
    't;1',
    'o;0.5',
    `d;${dot ? 1 : 0}`,
    'z;2',
    'a;1',
    'f;0',
    `0t;${innerThickness}`,
    `0l;${innerLength}`,
    `0o;${innerOffset}`,
    '0a;1',
    '0m;0',
    '0f;0',
    `1b;${outer ? 1 : 0}`,
    '1t;2',
    '1l;2',
    '1o;10',
    '1a;0.35',
    '1m;0',
    '1f;0',
  ].join(';');

  // Xem trước: mỗi đơn vị trong game ≈ 1 điểm ảnh ở 1080p → phóng to ×3 cho dễ nhìn.
  const k = 3;
  const lineStyle = (horizontal: boolean, length: number, thickness: number, offset: number, side: 1 | -1, opacity = 1) => {
    const len = length * k;
    const th = thickness * k;
    const off = offset * k;
    const base = {
      position: 'absolute' as const,
      backgroundColor: hex,
      opacity,
      borderWidth: outline ? 1 : 0,
      borderColor: '#000',
    };
    return horizontal
      ? { ...base, width: len, height: th, top: -th / 2, left: side === 1 ? off : -off - len }
      : { ...base, width: th, height: len, left: -th / 2, top: side === 1 ? off : -off - len };
  };

  return (
    <View style={styles.card}>
      <SectionHeader label={t('TÂM NGẮM')} />
      <View style={styles.preview}>
        <View style={styles.origin}>
          {innerLength > 0 &&
            ([true, false] as const).flatMap((h) =>
              ([1, -1] as const).map((side) => (
                <View key={`i${h}${side}`} style={lineStyle(h, innerLength, innerThickness, innerOffset, side)} />
              )),
            )}
          {outer &&
            ([true, false] as const).flatMap((h) =>
              ([1, -1] as const).map((side) => (
                <View key={`o${h}${side}`} style={lineStyle(h, 2, 2, 10, side, 0.35)} />
              )),
            )}
          {dot && <View style={[lineStyle(true, 2, 2, -1, 1), { left: -k, top: -k }]} />}
        </View>
      </View>

      <View style={styles.chips}>
        {CROSSHAIR_COLORS.map((c) => (
          <Pressable
            key={c.index}
            onPress={() => setColor(c.index)}
            accessibilityLabel={t(c.label)}
            style={[styles.swatch, { backgroundColor: c.hex }, color === c.index && styles.swatchActive]}
          />
        ))}
      </View>

      <View style={styles.toggleRow}>
        <Text style={styles.stepLabel}>{t('Viền đen')}</Text>
        <Switch value={outline} onValueChange={setOutline} trackColor={{ true: Colors.accent, false: Colors.border }} />
      </View>
      <View style={styles.toggleRow}>
        <Text style={styles.stepLabel}>{t('Chấm giữa')}</Text>
        <Switch value={dot} onValueChange={setDot} trackColor={{ true: Colors.accent, false: Colors.border }} />
      </View>
      <Stepper label={t('Độ dài vạch')} value={innerLength} min={0} max={20} onChange={setInnerLength} />
      <Stepper label={t('Độ dày vạch')} value={innerThickness} min={1} max={10} onChange={setInnerThickness} />
      <Stepper label={t('Khoảng cách tâm')} value={innerOffset} min={0} max={20} onChange={setInnerOffset} />
      <View style={styles.toggleRow}>
        <Text style={styles.stepLabel}>{t('Vạch ngoài')}</Text>
        <Switch value={outer} onValueChange={setOuter} trackColor={{ true: Colors.accent, false: Colors.border }} />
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
    height: 150,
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
});
