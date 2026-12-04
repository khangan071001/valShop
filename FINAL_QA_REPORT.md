# FINAL QA REPORT — Valo Shop Tracker

Ngày: 04/12/2026 · Kèm theo: `AUDIT_REPORT.md`, `TEST_PLAN.md`, bộ test trong `tests/` · Chạy lại: `npm test`

## 1. Tóm tắt thực thi

| Chỉ số | Trước khi sửa | Sau khi sửa |
|--------|------------------|----------------|
| Test suite | 5 | 5 |
| Test case | 56 | 56 |
| Pass | 47 (83,9%) | **56 (100%)** |
| Fail | 9 | **0** |
| Typecheck (`tsc --noEmit`) | sạch | sạch |
| Lint (`eslint src tests`) | sạch | sạch |

9 lần fail ở lượt chạy đầu gồm:
- **3 lỗi thật trong code** → đã sửa source (mục 2).
- **6 lỗi do bản thân bộ test**, không phải lỗi app:
  - 5 lỗi do shop giả lập đặt giờ đổi shop sai (08:00 UTC thay vì 00:00 UTC như Riot thật);
  - 1 lỗi do test so cả khóa `auth` của store đăng nhập.

  Mỗi lỗi được sửa sau 1 lần thử. 

Môi trường test: Jest 30 + jest-expo 58. Mọi phản hồi Riot API được giả lập: Keychain, MMKV, thông báo và widget là bản giả; máy chủ Riot là một adapter axios giả. Không gọi mạng, không cần tài khoản thật.

## 2. Lỗi đã sửa thành công

| # | Lỗi | File | Nguyên nhân | Cách giải quyết | Test |
|---|-----|------|-------------|-----------------|------|
| 1 | **Crash khi Riot trả dữ liệu trận thiếu danh sách người chơi** (Cao) | `src/services/matches.ts`, `src/services/deepAnalysis.ts` | Gọi `details.players.find()` trực tiếp. Trận bị hủy / đang xử lý có thể thiếu `players`, làm crash Lịch sử đấu và Phân tích. | Dùng `players ?? []`; thiếu người chơi hoặc `matchInfo` thì trả `null` (bỏ qua trận). | U22 |
| 2 | **HTTP 503 / 5xx (Riot bảo trì) hiện "Lỗi Riot 503"** (Trung bình) | `src/api/riotClient.ts` | `describeRiotError` chưa xử lý mã 5xx. | Thêm thông báo "Máy chủ Riot đang bảo trì hoặc quá tải, thử lại sau." (Việt / Anh). | I8 |
| 3 | **HTTP 403 (tài khoản bị hạn chế) hiện "Lỗi Riot 403"** (Trung bình) | `src/api/riotClient.ts` | Chưa có thông báo cho 403. | Thêm "Riot từ chối truy cập — tài khoản có thể đang bị hạn chế hoặc cần đăng nhập lại." | I9 |
| 4 | **Timeout báo chung là "Không kết nối được"** (Thấp) | `src/api/riotClient.ts` | Không phân biệt `ECONNABORTED` với mất mạng. | Thêm "Máy chủ Riot phản hồi quá lâu, thử lại sau." | I11 |

Thay đổi phụ để test được:
- Hàm tóm tắt trận được export (`summarizeMatch`).
- Thêm script `npm test`, `jest.config.js` và `tests/jest-env.d.ts`.

Bốn vòng audit trước đã sửa khoảng 95 lỗi khác, gồm bảo mật token, thông báo trùng, kẹt shop sau giờ đổi, crash do dữ liệu hỏng, ErrorBoundary… Chi tiết nằm trong lịch sử git từ commit `c0f604c` đến `5e313aa`. Bộ test này giờ khóa lại nhiều bản sửa trong số đó (I3, I5, I14, I15, I19, I23, I25, I26, U13, U20, U24, U25, U26) để chúng không bị hỏng lại.

## 3. Rủi ro còn lại (cần xử lý thủ công)

### 3.1. Mua, khôi phục và hoàn tiền Pro chưa test với cửa hàng thật
- **Mức độ:** Cao (ảnh hưởng doanh thu).
- **Lý do chưa kiểm chứng được:** cần tài khoản nhà phát triển, sản phẩm IAP đã tạo trên App Store Connect / Play Console, và tài khoản tester. Máy ảo không có sản phẩm thật.
- **Cách tự xử lý:**
  1. Tạo sản phẩm *non-consumable* có ID trùng `PRO_PRODUCT_ID` trong `src/services/pro.ts` trên cả hai cửa hàng.
  2. Android: Play Console › Kiểm thử › *License testing*, thêm Gmail tester; tải bản build lên kênh *Internal testing*.
  3. iOS: tạo *Sandbox tester* trong App Store Connect; cài bản TestFlight.
  4. Thử lần lượt:
     - mua → tắt app ngay → mở lại (Pro vẫn còn);
     - gỡ app, cài lại → "Khôi phục giao dịch";
     - hoàn tiền (Play Console › Đơn hàng › Hoàn tiền) → mở app 2 lần → Pro mất.

### 3.2. Rủi ro từ API Riot không chính thức
- **Mức độ:** Cao, nằm ngoài code.
- **Lý do:** Riot có thể đổi endpoint, ClientVersion hay luồng đăng nhập bất kỳ lúc nào; dùng API này có thể vi phạm điều khoản của Riot. Đây là rủi ro pháp lý / chính sách, không giải quyết được bằng code.
- **Cách tự xử lý:**
  - Giữ dòng miễn trừ trách nhiệm (đã có trong Cài đặt và trang chính sách).
  - Theo dõi các dự án cộng đồng (valorant-api, techchrism/valorant-api-docs) sau mỗi patch.
  - Khi Riot đổi luồng đăng nhập: sửa `src/constants/riotHeaders.ts` (`RIOT_AUTH`) và `src/api/riotAuth.ts`.

### 3.3. Tác vụ nền và giờ gửi thông báo
- **Mức độ:** Trung bình.
- **Lý do:** iOS / Android tự quyết khi nào chạy tác vụ nền. Chỉ đo được trên máy thật sau vài ngày dùng.
- **Cách tự xử lý:** cài bản build thử lên máy thật, thêm 1 skin đang có trong shop vào Yêu thích, rồi để máy qua đêm. Sáng hôm sau ghi lại giờ nhận thông báo. Nếu Android hoãn quá lâu: Cài đặt › Ứng dụng › Valo Shop Tracker › Pin › "Không hạn chế".

### 3.4. Tính năng iOS chưa build / test
- **Mức độ:** Trung bình.
- **Phạm vi:** widget iOS, Face ID, đổi icon app, xin quyền Face ID tiếng Việt / Anh.
- **Lý do:** cần máy Mac + Xcode hoặc EAS Build với tài khoản Apple Developer.
- **Cách tự xử lý:** làm theo `HANDOFF.md` / `BUILD_IOS.md`: `npx eas-cli@latest build -p ios --profile preview`, cài qua TestFlight, rồi thử 4 tính năng trên.

### 3.5. Chưa có E2E tự động trên thiết bị
- **Mức độ:** Thấp.
- **Lý do:** cần thiết bị / máy ảo chạy liên tục cùng tài khoản Riot thật (đăng nhập qua trang Riot có captcha / 2FA, không tự động hóa được).
- **Cách tự xử lý (tùy chọn):** cài Maestro, viết các flow trong `.maestro/` cho phần không cần đăng nhập (màn chào, Cài đặt, Công cụ tâm ngắm). Đăng nhập thủ công một lần rồi chạy các flow còn lại.

### 3.6. Lỗi 429 chưa đọc header `Retry-After`
- **Mức độ:** Thấp.
- **Lý do:** chưa biết chắc Riot có gửi header này trên các endpoint `pd` hay không. Không có phản hồi thật để kiểm chứng, nên chưa đưa vào.
- **Cách tự xử lý:** khi gặp 429 trên máy thật, xem header phản hồi (proxy như Charles / mitmproxy). Nếu có `Retry-After`, chỉnh `retryDelay` trong `src/app/_layout.tsx` để đọc giá trị này.

## 4. Đề xuất tối ưu hóa

**Bảo mật**
1. Bật **Play Integrity / App Attest** nếu sau này có máy chủ riêng (hiện app không có backend nên chưa cần).
2. Thêm **xác minh giao dịch phía máy chủ** (Apple App Store Server API / Google Play Developer API) nếu Pro bắt đầu có doanh thu đáng kể. Hiện app tin kết quả của StoreKit 2 / Play Billing trên máy.
3. Định kỳ chạy `npm audit` và `npx expo-doctor` trước mỗi lần phát hành.

**Hiệu năng**
1. Chuyển phần tính thống kê lịch sử (366 ngày × nhiều tài khoản) sang một worklet / tác vụ nền nếu người dùng có từ 5 tài khoản trở lên.
2. Giảm kích thước bộ dữ liệu skin (~5 MB) bằng cách chỉ lưu các trường app dùng.
3. Thêm **Sentry** (hoặc tương đương, đã ẩn token) để biết crash ngoài thực tế. ErrorBoundary hiện chỉ hiện màn lỗi chứ không báo về.

**Chất lượng**
1. Chạy `npm test` + `tsc` + lint trong **GitHub Actions** cho mỗi lần push.
2. Mở rộng test cho các màn React bằng `@testing-library/react-native` (Shop, Chợ Đêm, Cài đặt).
