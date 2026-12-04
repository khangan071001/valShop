# AUDIT REPORT — Valo Shop Tracker

Ngày: 04/12/2026 · Phạm vi: toàn bộ `src/` (110+ file, ~18.000 dòng), `app.json`, cấu hình build.
Đây là vòng audit thứ 5. Bốn vòng trước (commit `c0f604c`, `6c4e03d`, `49eea87`, `25a7952`, `5e313aa`) đã sửa ~95 lỗi;
báo cáo này ghi lại hiện trạng sau các vòng đó và các phát hiện mới của vòng này.

Mức độ: **Cao** (crash / lộ dữ liệu / mất tiền) · **Trung bình** (sai chức năng) · **Thấp** (trải nghiệm, trường hợp hiếm).

## 1. Bảo mật & Riot Auth

| # | Hạng mục | Kết quả | Trạng thái |
|---|----------|---------|-----------|
| A1 | Lưu token / cookie | Token phiên (access, id, entitlements, ssid) chỉ nằm trong Keychain/Keystore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) và trong RAM. Dữ liệu khác trong MMKV mã hóa AES-256, khóa nằm trong Keychain. Không có token dạng plain-text trên đĩa. | ✅ Đạt (có test) |
| A2 | Lộ token ra log | Không có `console.*` trong `src/`. `describeRiotError` không bao giờ đưa token / nội dung phản hồi vào thông báo. | ✅ Đạt (có test) |
| A3 | Đăng nhập & 2FA | Đăng nhập qua trang chính thức của Riot trong WebView (Riot tự xử lý 2FA / captcha), app chỉ đọc token từ URL chuyển hướng + kiểm tra `nonce` trong `id_token`. Danh sách domain được phép đã escape dấu chấm. App không bao giờ thấy mật khẩu. | ✅ Đạt |
| A4 | Làm mới token | 401 → làm mới bằng ssid đúng 1 lần, rồi gửi lại; ssid hết hạn → gỡ tài khoản + báo người dùng (thông báo nếu đang chạy nền). Làm mới phiên có timeout 20 giây. | ✅ Đạt (có test) |
| A5 | Đăng xuất giữa chừng | Request / làm mới phiên đang chạy không ghi token, cache, lịch sử trở lại sau khi đăng xuất. | ✅ Đạt (có test) |
| A6 | Sao lưu / khôi phục | File sao lưu không chứa token, danh sách tài khoản, khóa mã hóa; dữ liệu khôi phục được kiểm tra cấu trúc. | ✅ Đạt |
| A7 | Tài khoản bị khóa / hạn chế (403) | Trước vòng này: hiện "Lỗi Riot 403" khó hiểu. | 🔧 **Đã sửa** — thông báo rõ ràng (Trung bình) |

## 2. Riot API & Parsing

| # | Hạng mục | Kết quả | Trạng thái |
|---|----------|---------|-----------|
| B1 | HTTP 429 (giới hạn) | Không tự thử lại lỗi 4xx/429 (tránh dồn request, dễ bị gắn cờ tài khoản); chi tiết trận tối đa 4 request cùng lúc; thông báo thân thiện. | ✅ Đạt (có test) |
| B2 | HTTP 503 / 5xx (bảo trì) | Trước vòng này: hiện "Lỗi Riot 503". React Query tự thử lại 5xx tối đa 2 lần, giãn cách tăng dần. | 🔧 **Đã sửa** — "Máy chủ Riot đang bảo trì hoặc quá tải" (Trung bình) |
| B3 | Timeout | Trước vòng này: timeout báo chung là "Không kết nối được". | 🔧 **Đã sửa** — báo riêng "phản hồi quá lâu" (Thấp) |
| B4 | 400 (ClientVersion cũ sau patch) | Tự lấy phiên bản mới rồi gửi lại 1 lần; ưu tiên bản mới hơn giữa bản đã lưu và dữ liệu game. | ✅ Đạt (có test) |
| B5 | Thiếu dữ liệu JSON trong chi tiết trận | `players` thiếu (trận bị hủy / đang xử lý) làm **crash** phần tóm tắt trận và phân tích sâu. | 🔧 **Đã sửa** (Cao — crash) |
| B6 | Daily Store / Night Market / Bundle / Accessories | Thiếu giá VP → 0 / "—"; skin chưa có trên valorant-api → thẻ "Skin mới" + tự tải lại dữ liệu 1 lần; Chợ Đêm đóng → trạng thái đóng; bundle mới chưa có dữ liệu → tên/ảnh dự phòng. | ✅ Đạt |
| B7 | Mã trận từ deep link | Chỉ nhận UUID, mã được mã hóa khi ghép URL. | ✅ Đạt |

## 3. Thời gian, Countdown & Thông báo

| # | Hạng mục | Kết quả | Trạng thái |
|---|----------|---------|-----------|
| C1 | Ngày shop | Tính theo 00:00 UTC (không theo giờ máy), đúng qua năm mới / năm nhuận. | ✅ Đạt (có test) |
| C2 | Riot xoay shop trễ | Shop cũ (còn ≤ 0 giây) vẫn được tính là ngày hôm trước; thông báo Wishlist chờ tới khi có shop mới. | ✅ Đạt (có test) |
| C3 | Countdown về 0 | Tự làm mới sau 5 giây; Riot trả shop cũ thì thử lại mỗi 30 giây, tối đa 10 lần; đồng hồ dừng ở 0. | ✅ Đạt |
| C4 | Giờ hiển thị theo múi giờ | Giờ đổi shop hiển thị theo giờ máy, tính đúng giờ mùa hè. | ✅ Đạt (có test) |
| C5 | Thông báo trùng | Các lần kiểm tra (mở app, tác vụ nền, "Kiểm tra ngay") chạy nối tiếp → không trùng. | ✅ Đạt (có test) |
| C6 | Chợ Đêm | Lần đầu chỉ ghi nhớ; skin yêu thích trong Chợ Đêm báo 1 lần / đợt. | ✅ Đạt (có test) |

## 4. Xử lý ngoại lệ

| # | Hạng mục | Kết quả | Trạng thái |
|---|----------|---------|-----------|
| D1 | Mất mạng | Hiện dữ liệu đã lưu + dải "dữ liệu cũ"; chưa có dữ liệu → màn lỗi + "Thử lại". | ✅ Đạt |
| D2 | Lỗi khi vẽ màn hình | ErrorBoundary cho toàn app + màn chi tiết trận/skin. | ✅ Đạt |
| D3 | Dữ liệu lưu bị hỏng | Lịch sử shop / chuỗi ngày / thẻ Chợ Đêm hỏng → bỏ qua bản ghi lỗi. | ✅ Đạt (có test) |
| D4 | Lỗi tác vụ nền | Lỗi một tài khoản không làm hỏng các tài khoản khác; lỗi mạng không chặn lần kiểm tra sau. | ✅ Đạt (có test) |

## 5. Rủi ro còn lại (không sửa được bằng code / cần môi trường thật)

Xem chi tiết và hướng dẫn trong `FINAL_QA_REPORT.md` mục 3.

| # | Rủi ro | Mức độ |
|---|--------|--------|
| R1 | API Riot không chính thức: Riot có thể đổi / chặn bất kỳ lúc nào; dùng có thể vi phạm điều khoản. | Cao (nằm ngoài code) |
| R2 | Mua / khôi phục / hoàn tiền Pro chưa test được với cửa hàng thật. | Cao |
| R3 | Tác vụ nền: iOS / Android tự quyết giờ chạy, chưa đo trên máy thật. | Trung bình |
| R4 | Toàn bộ tính năng iOS (widget, Face ID, đổi icon) chưa build/test. | Trung bình |
| R5 | `Retry-After` của 429 chưa được đọc (dùng backoff cố định). | Thấp |
| R6 | Chưa có E2E tự động trên thiết bị (Maestro/Detox). | Thấp |
