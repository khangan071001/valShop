import { initProTrial, PRO_TRIAL_DAYS, refreshTrialStatus, setDevPro, useProStore } from '@/services/pro';
import { appStorage } from '@/services/storage';

import { mockKeychain } from '../setup';

const DAY_MS = 86_400_000;
const BASE_TIME = Date.UTC(2026, 11, 1, 0, 0, 0);

beforeEach(() => {
  appStorage.clearAll();
  mockKeychain.clear();
  useProStore.setState({ isPro: false, isPaidPro: false, isTrial: false, trialEndsAt: null, trialDaysLeft: 0 });
});

describe('Dùng thử Pro 7 ngày đầu', () => {
  it('tự động kích hoạt 7 ngày Pro khi người dùng mở app lần đầu và lưu mốc vào Keychain', async () => {
    await initProTrial(BASE_TIME);
    const s = useProStore.getState();
    expect(s.isPro).toBe(true);
    expect(s.isTrial).toBe(true);
    expect(s.isPaidPro).toBe(false);
    expect(s.trialDaysLeft).toBe(PRO_TRIAL_DAYS);
    expect(mockKeychain.get('pro.trialStartedAt')).toBe(String(BASE_TIME));
  });

  it('tự động hết hạn và trở về bản Miễn phí sau 7 ngày', async () => {
    await initProTrial(BASE_TIME);
    refreshTrialStatus(BASE_TIME + 3 * DAY_MS);
    expect(useProStore.getState().isTrial).toBe(true);
    expect(useProStore.getState().trialDaysLeft).toBe(4);

    refreshTrialStatus(BASE_TIME + PRO_TRIAL_DAYS * DAY_MS);
    const expired = useProStore.getState();
    expect(expired.isPro).toBe(false);
    expect(expired.isTrial).toBe(false);
    expect(expired.trialDaysLeft).toBe(0);
  });

  it('xóa app cài lại (mất MMKV) nhưng Keychain còn mốc cũ quá 7 ngày → không cấp lại 7 ngày miễn phí', async () => {
    mockKeychain.set('pro.trialStartedAt', String(BASE_TIME - 10 * DAY_MS));
    await initProTrial(BASE_TIME);
    const s = useProStore.getState();
    expect(s.isPro).toBe(false);
    expect(s.isTrial).toBe(false);
    expect(s.trialDaysLeft).toBe(0);
  });

  it('lùi đồng hồ thiết bị về quá khứ không kéo dài được hạn dùng thử', async () => {
    await initProTrial(BASE_TIME);
    refreshTrialStatus(BASE_TIME + 5 * DAY_MS);
    expect(useProStore.getState().trialDaysLeft).toBe(2);

    // Người dùng lùi đồng hồ về ngày đầu tiên → vẫn chỉ còn 2 ngày
    refreshTrialStatus(BASE_TIME);
    expect(useProStore.getState().trialDaysLeft).toBe(2);
  });

  it('đã mua Pro trọn đời → không hiện trạng thái dùng thử và vẫn giữ Pro sau 7 ngày', async () => {
    await initProTrial(BASE_TIME);
    setDevPro(true);
    refreshTrialStatus(BASE_TIME + 30 * DAY_MS);
    const s = useProStore.getState();
    expect(s.isPro).toBe(true);
    expect(s.isPaidPro).toBe(true);
    expect(s.isTrial).toBe(false);
    expect(s.trialDaysLeft).toBe(0);
  });
});
