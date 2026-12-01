import { Platform } from 'react-native';
import mobileAds, { AdsConsent, TestIds } from 'react-native-google-mobile-ads';
import { create } from 'zustand';

/**
 * Mã đơn vị quảng cáo banner THẬT của bạn trên AdMob (Apps → Ad units → Banner).
 * Để trống = bản phát hành KHÔNG hiện quảng cáo (không dùng quảng cáo thử nghiệm ở bản thật).
 * Nhớ thay cả App ID trong app.json (plugin "react-native-google-mobile-ads").
 */
const BANNER_UNIT_ID: { ios: string; android: string } = {
  ios: '',
  android: '',
};

/** Bản dev dùng mã thử nghiệm chính thức của Google; bản phát hành dùng mã thật ở trên (nếu có). */
export const bannerUnitId: string | null = __DEV__
  ? TestIds.ADAPTIVE_BANNER
  : (Platform.select({ ios: BANNER_UNIT_ID.ios, android: BANNER_UNIT_ID.android }) || null);

/**
 * Chỉ quảng cáo KHÔNG cá nhân hóa: không theo dõi người dùng giữa các app → không cần hộp thoại
 * App Tracking Transparency của iOS, nhãn quyền riêng tư đơn giản hơn.
 */
export const AD_REQUEST_OPTIONS = { requestNonPersonalizedAdsOnly: true } as const;

/** Trạng thái SDK quảng cáo: banner chỉ được tải sau khi đã xin đồng ý (nếu cần) và khởi tạo xong. */
export const useAdsStore = create<{ ready: boolean }>(() => ({ ready: false }));

let started = false;

/**
 * Xin đồng ý theo GDPR (UMP của Google — chỉ hiện ở khu vực bắt buộc như EU/UK) rồi khởi tạo SDK.
 * Gọi trễ sau khi app đã hiện màn hình đầu tiên để không làm chậm lúc mở app.
 */
export async function startAds(): Promise<void> {
  if (started || !bannerUnitId) return;
  started = true;
  try {
    const consent = await AdsConsent.gatherConsent();
    if (!consent.canRequestAds) return;
    await mobileAds().initialize();
    useAdsStore.setState({ ready: true });
  } catch {
    // Lỗi mạng / SDK: app vẫn chạy bình thường, chỉ là không có quảng cáo.
    started = false;
  }
}
