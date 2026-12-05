/** Báo lỗi Sentry: dữ liệu riêng tư phải bị lọc trước khi gửi; tắt trong Cài đặt thì không gửi gì. */
import {
  isCrashReportingEnabled,
  scrubBreadcrumb,
  scrubString,
  scrubValue,
  setCrashReportingEnabled,
} from '@/services/crashReporting';

// babel-jest tự đưa jest.mock lên trước các import.
jest.mock('@sentry/react-native', () => ({ init: jest.fn(), captureException: jest.fn() }));


const JWT = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJhYmMifQ.c2lnbmF0dXJl';
const PUUID = 'aaaaaaaa-0000-4000-8000-000000000001';

describe('Lọc dữ liệu trước khi gửi báo lỗi', () => {
  it('ẩn token JWT và header Bearer', () => {
    const s = scrubString(`Authorization: Bearer ${JWT} failed`);
    expect(s).not.toContain(JWT);
    expect(s).not.toMatch(/eyJ/);
  });
  it('ẩn token / cookie trong URL', () => {
    const s = scrubString('https://x/redirect#access_token=abc123&id_token=def&ssid=zzz');
    expect(s).not.toMatch(/abc123|def|zzz/);
  });
  it('ẩn PUUID trong đường dẫn API Riot', () => {
    expect(scrubString(`/store/v3/storefront/${PUUID}`)).toBe('/store/v3/storefront/[id]');
  });
  it('ẩn Riot ID và email', () => {
    expect(scrubString('Lỗi tải shop của AnNNN#0727')).not.toContain('AnNNN#0727');
    expect(scrubString('liên hệ someone@example.com')).not.toContain('someone@example.com');
  });
  it('bỏ hẳn header, cookie, user, IP trong sự kiện (kể cả lồng sâu)', () => {
    const event = scrubValue({
      message: `boom ${PUUID}`,
      user: { id: PUUID, ip_address: '1.2.3.4' },
      request: { url: `https://pd.ap.a.pvp.net/x/${PUUID}`, headers: { Authorization: `Bearer ${JWT}` }, cookies: 'ssid=1' },
      exception: { values: [{ value: `Bearer ${JWT}` }] },
    });
    const json = JSON.stringify(event);
    expect(json).not.toMatch(/eyJ|1\.2\.3\.4|ssid=1/);
    expect(json).not.toContain(PUUID);
    expect(event).not.toHaveProperty('user');
    expect(event.request).not.toHaveProperty('headers');
  });
  it('bỏ breadcrumb console, lọc URL breadcrumb mạng', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    const crumb = scrubBreadcrumb({ category: 'xhr', data: { url: `https://pd.ap.a.pvp.net/store/v3/storefront/${PUUID}` } });
    expect(JSON.stringify(crumb)).not.toContain(PUUID);
  });
  it('không làm hỏng dữ liệu không nhạy cảm', () => {
    expect(scrubString('TypeError: undefined is not a function')).toBe('TypeError: undefined is not a function');
    expect(scrubValue({ n: 1, ok: true, list: [null] })).toEqual({ n: 1, ok: true, list: [null] });
  });
});

describe('Công tắc báo lỗi trong Cài đặt', () => {
  it('mặc định bật, tắt / bật lại được', () => {
    expect(isCrashReportingEnabled()).toBe(true);
    setCrashReportingEnabled(false);
    expect(isCrashReportingEnabled()).toBe(false);
    setCrashReportingEnabled(true);
    expect(isCrashReportingEnabled()).toBe(true);
  });
});
