import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export interface ShopWidgetProps {
  /** Active account's Riot ID, e.g. "Name#VN1". Empty = not signed in. */
  account: string;
  items: { name: string; price: number; color: string }[];
  /** Unix ms when the shop resets (00:00 UTC = 07:00 VN). */
  resetAt: number;
  /** Pre-translated display strings (the widget can't import i18n). */
  labels: { empty: string; refresh: string; reset?: string };
}

/**
 * "Today's shop" widget. Runs in the Widget Extension's own runtime:
 * no hooks, no imports besides @expo/ui, no constants outside the function — everything is declared inside.
 */
function ShopWidget(props: ShopWidgetProps, environment: WidgetEnvironment) {
  'widget';
  const BG = '#0F1923';
  const ACCENT = '#FF4655';
  const MUTED = '#8B978F';
  const TEXT = '#ECE8E1';
  const small = environment.widgetFamily === 'systemSmall';

  if (!props.account || props.items.length === 0) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[containerBackground(BG, 'widget')]}>
        <Text modifiers={[font({ size: 13, weight: 'heavy' }), foregroundStyle(ACCENT)]}>VALO SHOP</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(TEXT)]}>{props.labels?.empty}</Text>
      </VStack>
    );
  }

  const shown = small ? props.items.slice(0, 4) : props.items;
  const reset = new Date(props.resetAt);

  return (
    <VStack alignment="leading" spacing={small ? 3 : 5} modifiers={[containerBackground(BG, 'widget')]}>
      <HStack spacing={4}>
        <Text modifiers={[font({ size: 12, weight: 'heavy' }), foregroundStyle(ACCENT)]}>SHOP</Text>
        <Spacer />
        {reset.getTime() > (environment.date ? environment.date.getTime() : Date.now()) ? (
          <Text
            date={reset}
            dateStyle="timer"
            modifiers={[font({ size: 11, weight: 'semibold', design: 'monospaced' }), foregroundStyle(MUTED)]}
          />
        ) : (
          <Text modifiers={[font({ size: 11 }), foregroundStyle(MUTED)]}>{props.labels?.refresh}</Text>
        )}
      </HStack>
      {shown.map((item, i) => (
        <HStack key={i} spacing={6}>
          <Text modifiers={[font({ size: 9 }), foregroundStyle(item.color)]}>●</Text>
          <Text modifiers={[font({ size: small ? 11 : 13, weight: 'semibold' }), foregroundStyle(TEXT)]}>
            {item.name}
          </Text>
          {small ? null : <Spacer />}
          {small ? null : (
            <Text modifiers={[font({ size: 12, weight: 'bold', design: 'rounded' }), foregroundStyle(MUTED)]}>
              {`${item.price} VP`}
            </Text>
          )}
        </HStack>
      ))}
      {small ? null : (
        <Text modifiers={[font({ size: 10 }), foregroundStyle(MUTED), padding({ top: 2 })]}>{props.account}</Text>
      )}
    </VStack>
  );
}

export default createWidget<ShopWidgetProps>('ShopWidget', ShopWidget, {
  account: '',
  items: [],
  resetAt: 0,
  labels: { empty: 'Mở app để tải shop hôm nay', refresh: 'Mở app để làm mới' },
});
