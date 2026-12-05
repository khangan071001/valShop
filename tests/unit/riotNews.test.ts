/** Đọc tin Riot công bố Chợ Đêm từ trang playvalorant.com (HTML giả lập — không gọi mạng). */
import {
  daysUntil,
  extractDates,
  findNightMarketAnnouncement,
  formatNewsDate,
  parseNewsHtml,
  readStoredAnnouncement,
  refreshNightMarketNews,
  safeNewsUrl,
  type NewsArticle,
} from '@/services/riotNews';
import { appStorage } from '@/services/storage';

const DAY = 86_400_000;
const page = (items: object[]) =>
  `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { page: { blades: [{ type: 'articleCardGrid', items }] } } },
  })}</script></body></html>`;
const item = (title: string, publishedAt: string, body = '', url = '/en-us/news/x') => ({
  title,
  publishedAt,
  description: { type: 'html', body },
  action: { type: 'weblink', payload: { url } },
});

describe('Đọc trang tin', () => {
  it('lấy tiêu đề, mô tả (bỏ HTML), ngày đăng, link đầy đủ', () => {
    const arts = parseNewsHtml(page([item('Night Market Returns', '2026-12-04T17:00:00.000Z', '<p>From <b>December 11</b></p>')]));
    expect(arts).toEqual([
      { title: 'Night Market Returns', description: 'From December 11', publishedAt: Date.parse('2026-12-04T17:00:00.000Z'), url: 'https://playvalorant.com/en-us/news/x' },
    ]);
  });
  it('trang đổi cấu trúc / không phải JSON → [] (không crash)', () => {
    expect(parseNewsHtml('<html>nothing</html>')).toEqual([]);
    expect(parseNewsHtml('<script id="__NEXT_DATA__" type="application/json">{broken</script>')).toEqual([]);
  });
});

describe('Lấy ngày trong bài', () => {
  it('các kiểu viết ngày tiếng Anh và ngày/tháng', () => {
    expect(extractDates('Night Market returns December 11 – January 7')).toEqual([{ month: 11, day: 11 }, { month: 0, day: 7 }]);
    expect(extractDates('from Dec. 11th to Jan 6')).toEqual([{ month: 11, day: 11 }, { month: 0, day: 6 }]);
    expect(extractDates('starting 11 December')).toEqual([{ month: 11, day: 11 }]);
    expect(extractDates('Chợ Đêm từ 11/12 đến 7/1')).toEqual([{ month: 11, day: 11 }, { month: 0, day: 7 }]);
    expect(extractDates('Patch Notes 13.11')).toEqual([]);
  });
});

describe('Nhận diện bài công bố Chợ Đêm', () => {
  const now = Date.UTC(2026, 11, 5, 12);
  const art = (title: string, daysAgo: number, description = ''): NewsArticle => ({
    title,
    description,
    publishedAt: now - daysAgo * DAY,
    url: 'https://playvalorant.com/en-us/news/nm',
  });

  it('lấy ngày mở / đóng, đóng sang năm sau', () => {
    const a = findNightMarketAnnouncement([art('VALORANT Night Market returns December 11 – January 7', 1)], now)!;
    expect(a.startsAt).toBe(Date.UTC(2026, 11, 11));
    expect(a.endsAt).toBe(Date.UTC(2027, 0, 7));
  });
  it('bài công bố không ghi ngày → vẫn nhận, ngày = null', () => {
    const a = findNightMarketAnnouncement([art('The Night Market is coming back', 0)], now)!;
    expect(a).toMatchObject({ startsAt: null, endsAt: null });
  });
  it('patch notes chỉ nhắc "night market" trong mô tả, không có ngày → bỏ qua', () => {
    expect(findNightMarketAnnouncement([art('VALORANT Patch Notes 13.11', 2, 'Fixed a Night Market display bug')], now)).toBeNull();
  });
  it('bài cũ hơn 45 ngày → bỏ qua; lấy bài mới nhất', () => {
    expect(findNightMarketAnnouncement([art('Night Market returns May 7', 120)], now)).toBeNull();
    const a = findNightMarketAnnouncement([art('Night Market returns May 7', 120), art('Night Market returns December 11', 1)], now)!;
    expect(a.startsAt).toBe(Date.UTC(2026, 11, 11));
  });
  it('không có tin nào → null', () => {
    expect(findNightMarketAnnouncement([art('VCT Kickoff Draws', 1)], now)).toBeNull();
  });
});

describe('Hiển thị ngày', () => {
  it('định dạng theo ngôn ngữ, không lệch theo múi giờ máy', () => {
    expect(formatNewsDate(Date.UTC(2026, 11, 11), 'vi')).toBe('11/12');
    expect(formatNewsDate(Date.UTC(2026, 11, 11), 'en')).toBe('Dec 11');
  });
  it('đếm số ngày từ hôm nay', () => {
    expect(daysUntil(Date.UTC(2026, 11, 11), '2026-12-05')).toBe(6);
    expect(daysUntil(Date.UTC(2026, 11, 5), '2026-12-05')).toBe(0);
    expect(daysUntil(Date.UTC(2026, 11, 1), '2026-12-05')).toBe(-4);
  });
});

describe('Tải trang tin', () => {
  const fetchMock = globalThis.fetch as jest.Mock;
  const now = Date.UTC(2026, 11, 5, 12);
  beforeEach(() => {
    appStorage.clearAll();
    fetchMock.mockReset();
  });

  it('tải, lưu bài công bố; trong 12 giờ không tải lại', async () => {
    fetchMock.mockResolvedValue({ ok: true, text: async () => page([item('Night Market returns December 11', '2026-12-04T17:00:00.000Z')]) });
    const a = await refreshNightMarketNews(now);
    expect(a?.startsAt).toBe(Date.UTC(2026, 11, 11));
    expect(readStoredAnnouncement()?.title).toBe('Night Market returns December 11');
    await refreshNightMarketNews(now + 3600_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('lỗi mạng / Riot lỗi → giữ bài đã lưu', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, text: async () => page([item('Night Market returns December 11', '2026-12-04T17:00:00.000Z')]) });
    await refreshNightMarketNews(now);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const again = await refreshNightMarketNews(now + 13 * 3600_000);
    expect(again?.title).toBe('Night Market returns December 11');
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, text: async () => '' });
    expect((await refreshNightMarketNews(now + 26 * 3600_000))?.title).toBe('Night Market returns December 11');
  });
});

describe('Link bài viết (mở bằng trình duyệt)', () => {
  it('chỉ nhận https trên domain của Riot, nâng http lên https', () => {
    expect(safeNewsUrl('/en-us/news/x')).toBe('https://playvalorant.com/en-us/news/x');
    expect(safeNewsUrl('http://flashback.playvalorant.com/')).toBe('https://flashback.playvalorant.com/');
    expect(safeNewsUrl('https://auth.riotgames.com/x')).toBe('https://auth.riotgames.com/x');
  });
  it('chặn domain lạ và scheme nguy hiểm', () => {
    for (const bad of ['https://evil.com/x', 'https://playvalorant.com.evil.com/', 'intent://scan#Intent;end', 'market://details?id=x', 'javascript:alert(1)', 'not a url']) {
      expect(safeNewsUrl(bad)).toBeNull();
    }
  });
});
