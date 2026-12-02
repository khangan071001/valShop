/**
 * Icon app thay thế (Pro). Tên phải khớp app.json (plugin expo-alternate-app-icons) và
 * scripts/make_icon.py (VARIANTS). `null` = icon mặc định.
 */
export const ALT_ICONS: { id: string | null; name: string; thumb: number }[] = [
  { id: null, name: 'Mặc định', thumb: require('../../assets/images/alt-icons/default-thumb.png') },
  { id: 'Blue', name: 'Xanh dương', thumb: require('../../assets/images/alt-icons/blue-thumb.png') },
  { id: 'Purple', name: 'Tím', thumb: require('../../assets/images/alt-icons/purple-thumb.png') },
  { id: 'Gold', name: 'Vàng', thumb: require('../../assets/images/alt-icons/gold-thumb.png') },
  { id: 'Pink', name: 'Hồng', thumb: require('../../assets/images/alt-icons/pink-thumb.png') },
  { id: 'Inverse', name: 'Nền đỏ', thumb: require('../../assets/images/alt-icons/inverse-thumb.png') },
];

type Lib = typeof import('expo-alternate-app-icons');

/** Nạp lười: bản web hoặc bản build chưa có module native thì coi như không hỗ trợ. */
function lib(): Lib | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-alternate-app-icons') as Lib;
    return mod.supportsAlternateIcons ? mod : null;
  } catch {
    return null;
  }
}

export const supportsAppIcons = () => lib() !== null;

export function getAppIcon(): string | null {
  try {
    return lib()?.getAppIconName() ?? null;
  } catch {
    return null;
  }
}

export async function setAppIcon(id: string | null): Promise<void> {
  const l = lib();
  if (!l) throw new Error('unsupported');
  await l.setAlternateAppIcon(id);
}

/** Mất quyền Pro → về icon mặc định (bỏ qua lỗi). */
export function resetAppIconQuietly(): void {
  const l = lib();
  if (!l || l.getAppIconName() === null) return;
  l.resetAppIcon().catch(() => undefined);
}
