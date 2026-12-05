# Chính sách quyền riêng tư — Valo Shop Tracker

Bản chính thức (song ngữ Việt/Anh, dùng làm **Privacy Policy URL** khi nộp App Store / Google Play) nằm ở
[`docs/site/privacy.html`](site/privacy.html). Trang hỗ trợ (**Support URL**): [`docs/site/index.html`](site/index.html).

Cập nhật lần cuối: 03/12/2026. Khi app thêm/bớt dữ liệu xử lý, sửa `privacy.html` (cả hai ngôn ngữ) và ngày cập nhật.

Tóm tắt nội dung:
- Không có máy chủ riêng; dữ liệu đi thẳng giữa thiết bị và Riot Games / valorant-api.com, lưu trên thiết bị.
- Đọc trang tin công khai playvalorant.com (tối đa 2 lần/ngày) để biết ngày Riot công bố Chợ Đêm; không gửi dữ liệu người dùng.
- Không đọc/lưu mật khẩu Riot; token phiên trong Keychain/Keystore, chỉ trên máy, không sao lưu.
- Dữ liệu tài khoản, lịch sử shop (tối đa 366 ngày), yêu thích, mục tiêu, chuỗi ngày: lưu mã hóa AES-256.
- Widget lưu tên skin, giá, giờ đổi shop, Riot ID ở vùng widget (không mã hóa, để widget đọc được).
- Không quảng cáo, không analytics, không tracking, không chia sẻ dữ liệu.
- Báo cáo lỗi ẩn danh qua Sentry khi app crash (đã lọc Riot ID, PUUID, token, cookie, email, IP; không ảnh chụp màn hình); tắt được trong Cài đặt › Bảo mật.
- Thông báo là thông báo cục bộ; không có push server.
- Mua Pro qua Apple / Google; app không nhận thông tin thanh toán.
- Face ID / vân tay do hệ điều hành xác thực; app không nhận dữ liệu sinh trắc học.
- File sao lưu do người dùng tạo: không chứa mật khẩu, token hay khóa mã hóa (có PUUID và lịch sử).
