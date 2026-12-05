/** Tips rotating daily at the bottom of the Store tab. Only state things that are true for the app / game. */
export const DAILY_TIPS = [
  'Shop hằng ngày đổi lúc 00:00 giờ UTC (7:00 sáng giờ Việt Nam).',
  'Kéo xuống để làm mới shop bất cứ lúc nào.',
  'Gói 13.250 VP (2.000.000đ) có giá mỗi VP rẻ nhất khi nạp qua ZaloPay.',
  'Chợ Đêm không mở theo lịch cố định — bật thông báo trong Cài đặt để không bỏ lỡ.',
  'Thêm widget "Shop hôm nay" ra màn hình chính để xem shop không cần mở app.',
  'Nhãn 🆕 trên thẻ skin nghĩa là lần đầu skin đó xuất hiện trong shop của bạn.',
  'Đặt mục tiêu mua skin ở trang chi tiết skin để theo dõi số VP còn thiếu.',
  'Chụp shop để khoe bạn bè — app tự ẩn số dư ví và tên tài khoản khỏi ảnh.',
  'Thêm skin vào Yêu thích để được báo ngay khi nó lên shop.',
] as const;

/** Tip of the day (by day of year) — same all day, a different tip each day. */
export function tipOfTheDay(now = new Date()): string {
  const start = new Date(now.getFullYear(), 0, 0).getTime();
  const day = Math.floor((now.getTime() - start) / 86_400_000);
  return DAILY_TIPS[day % DAILY_TIPS.length];
}
