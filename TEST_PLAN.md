# TEST PLAN — Valo Shop Tracker

Chạy: `npm test` (Jest + jest-expo). Mọi phản hồi Riot API đều được giả lập (`tests/fixtures/riot.ts`,
adapter axios giả, Keychain / MMKV / thông báo giả trong `tests/setup.ts`) — **không cần tài khoản Riot thật, không gọi mạng**.

Ký hiệu loại: **H** = Happy path · **E** = Edge case · **X** = Error case.

## 1. Unit — `tests/unit/pricing.test.ts`

| ID | Loại | Test case |
|----|------|-----------|
| U1 | E | Gói nạp VP: cần ≤ 0 VP → không cần nạp |
| U2 | H | Gói nạp VP: 11 mức (1 → 712.345 VP) luôn đủ VP, tổng tiền/VP khớp các gói |
| U3 | H | Gói nạp VP: đúng mệnh giá một gói → không đắt hơn gói đó |
| U4 | E | Gói nạp VP: ~1 triệu VP tính xong < 500 ms |
| U5 | H | Battle Pass: trừ XP nhiệm vụ tuần, chia số ngày còn lại |
| U6 | E | Battle Pass: Act đã hết → 0 ngày, không chia cho 0 |
| U7 | E | Battle Pass: không biết ngày kết thúc |
| U8 | E | Điểm shop: chưa đủ 7 ngày lịch sử → không có phần trăm, điểm trong [0, 10] |
| U9 | H | Điểm shop: shop tốt nhất → đúng 10 điểm |
| U10 | X | Điểm shop: dữ liệu rỗng → không NaN |

## 2. Unit — `tests/unit/logic.test.ts`

| ID | Loại | Test case |
|----|------|-----------|
| U11 | H | Ngày shop đổi đúng 00:00 UTC |
| U12 | E | Ngày shop qua năm mới, 29/02 năm nhuận |
| U13 | E | Riot chưa xoay shop (còn −30 giây) → vẫn là shop hôm trước |
| U14 | H | Giờ đổi shop theo giờ máy, định dạng HH:MM, tính theo hôm nay (DST) |
| U15 | H | Chuỗi ngày: 3 ngày liên tiếp; đứt khi bỏ ngày |
| U16 | E | Chuỗi ngày: lịch sử rỗng |
| U17 | H | Mã tâm ngắm: tạo → đọc lại giữ nguyên |
| U18 | E | Mã tâm ngắm: đủ 8 màu trong game |
| U19 | X | Mã tâm ngắm: mã rác không crash |
| U20 | E | Kết quả trận: đầu hàng khi tỉ số hòa → theo cờ thắng của Riot |
| U21 | E | Kết quả trận: mình không có trong trận → null |
| U22 | X | Kết quả trận: thiếu danh sách người chơi không crash |
| U23 | H | Clutch: đồng đội chết hết, mình còn sống → 1 lần 1v5 |
| U24 | E | Clutch: đồng đội AFK không chặn việc đếm |
| U25 | E | Clutch: molly của người đã chết không "hồi sinh" họ |
| U26 | E | Thống kê: 1 đợt Chợ Đêm 14 ngày = 1 lần |
| U27 | E | Thống kê: lịch sử rỗng |

## 3. Integration — `tests/integration/riotClient.test.ts` (máy chủ Riot giả lập)

| ID | Loại | Test case |
|----|------|-----------|
| I1 | H | Gắn token + khu vực của đúng tài khoản được ghim (đa tài khoản) |
| I2 | X | 401 → làm mới phiên 1 lần → gửi lại với token mới |
| I3 | X | 401 lặp lại → không thử mãi |
| I4 | X | ssid hết hạn → `SessionExpiredError` |
| I5 | X | 400 (ClientVersion cũ) → lấy phiên bản mới, gửi lại |
| I6 | X | 429 → không tự thử lại |
| I7 | X | Thông báo 429 "bị giới hạn" |
| I8 | X | Thông báo 503 / 502 "bảo trì / quá tải" |
| I9 | X | Thông báo 403 "tài khoản bị hạn chế" |
| I10 | X | Thông báo 404 gợi ý kiểm tra khu vực |
| I11 | X | Mất mạng / timeout |
| I12 | X | Thông báo lỗi không bao giờ chứa token |

## 4. Integration — `tests/integration/wishlistAlert.test.ts` (shop giả lập)

| ID | Loại | Test case |
|----|------|-----------|
| I13 | H | Shop có skin yêu thích → báo đúng 1 lần / ngày |
| I14 | E | 3 lần kiểm tra chồng nhau → chỉ 1 thông báo |
| I15 | E | Riot chưa xoay shop → chưa báo, lần sau báo |
| I16 | E | Không có tài khoản → bỏ qua, không gọi API |
| I17 | X | Lỗi 503 lần đầu → lần sau vẫn chạy bình thường |
| I18 | E | Chợ Đêm: lần đầu chỉ ghi nhớ, đợt sau mới báo |
| I19 | E | Skin yêu thích trong Chợ Đêm: 1 lần / đợt |
| I20 | E | Bản miễn phí không có thông báo Chợ Đêm (Pro) |

## 5. Integration — `tests/integration/session-storage.test.ts`

| ID | Loại | Test case |
|----|------|-----------|
| I21 | H | Phiên lưu trong Keychain đọc lại được; token không nằm trong MMKV |
| I22 | H | Đăng xuất xóa sạch token |
| I23 | X | Đăng xuất trong lúc đang ghi phiên → token không quay lại |
| I24 | H | Ghi lịch sử shop cho tài khoản đang đăng nhập |
| I25 | X | Không ghi lịch sử cho tài khoản đã đăng xuất |
| I26 | X | Lịch sử hỏng → không crash, bỏ qua bản ghi lỗi |
| I27 | X | Không ghi cache cho tài khoản đã đăng xuất |
| I28 | H | Cache theo tài khoản + khu vực |
| I29 | E | Dọn cache trận: xóa trận > 7 tháng và dữ liệu hỏng, giữ lịch sử shop |

## 6. E2E (thủ công trên máy ảo Android `Pixel_ValoTest`)

Chưa tự động hóa (cần thiết bị + tài khoản Riot thật). Đã kiểm tra thủ công qua các vòng audit:
mở app → Shop → Chi tiết skin (video dừng khi rời màn) → So sánh → Chợ Đêm → Yêu thích → Hồ sơ → Bộ sưu tập →
Tổng kết tháng → Cài đặt → Phân tích → Lịch sử đấu → Chi tiết trận; link sai (`match/xyz`, `skin/garbage`);
3 widget Android (Shop, Rank, Battle Pass); bật/tắt Pro (bản dev).
