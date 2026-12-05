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
  it('Riot ID nhiều ngôn ngữ bị ẩn, chữ thường có dấu # thì giữ nguyên', () => {
    // Tên Riot được phép có dấu cách nên vài chữ đứng trước có thể bị ẩn theo — chấp nhận (ẩn thừa an toàn hơn lộ).
    for (const id of ['Foo#123', 'Tên Dài Lắm#VN1', 'ส้มส้ม#TH1', 'Name#한국어']) {
      const out = scrubString(`lỗi: ${id} failed`);
      expect(out).not.toContain(id);
      expect(out).toBe('lỗi: [riot-id] failed');
    }
    expect(scrubString('Invalid color #fff in style')).toBe('Invalid color #fff in style');
    expect(scrubString('at index.android.bundle#L12')).toBe('at index.android.bundle#L12');
  });
  it('dữ liệu lồng quá sâu được thay bằng nhãn, không gửi nguyên', () => {
    let deep: Record<string, unknown> = { token: `Bearer ${JWT}` };
    for (let i = 0; i < 12; i++) deep = { child: deep };
    expect(JSON.stringify(scrubValue(deep))).not.toContain(JWT);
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
