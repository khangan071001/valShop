# Bàn giao: build & đăng Valo Shop Tracker

Tài liệu cho người nhận build và đăng app lên **App Store** và **Google Play**. Code đã hoàn chỉnh; không cần sửa code để phát hành.

---

## 1. Quan trọng: app đứng tên ai?

**Ai sở hữu tài khoản Apple Developer / Google Play Console thì người đó sở hữu app và nhận tiền gói Pro.**

Khuyến nghị: đăng dưới tài khoản **của chủ app**. Chủ app mời người build vào tài khoản:

| Cửa hàng | Chủ app làm | Quyền cấp cho người build |
|---|---|---|
| Apple | App Store Connect › Users and Access › **+** | **App Manager** (hoặc Developer) |
| Google | Play Console › Users and permissions › Invite new users | Quyền quản lý app / phát hành |

Các việc **chỉ chủ tài khoản** làm được (người build không thay được):
- Đăng ký Apple Developer Program (99 USD/năm) và Google Play Console (25 USD, một lần).
- Ký **Paid Apps Agreement**, khai **ngân hàng** và **thuế** (Apple: Business; Google: Payments profile). Thiếu bước này thì không bán được gói Pro.

Nếu người build đăng bằng tài khoản **của họ**: app và tiền Pro thuộc về họ; muốn chuyển về sau phải làm thủ tục chuyển app (App Transfer), mất thời gian.

---

## 2. Chủ app cung cấp cho người build

- [ ] Quyền đọc repo GitHub (repo đang **private**; chủ app thêm người build ở Settings › Collaborators).
- [ ] Quyền vào App Store Connect và Google Play Console (mục 1).
- [ ] **Tài khoản Riot dùng để duyệt** (tạo riêng, tắt xác minh 2 bước nếu được). Điền vào `docs/app-store-listing.md`, phần ghi chú cho người duyệt. Không dùng tài khoản chính.
- [ ] Tên đứng bản quyền (© 2026 …).

Đã có sẵn: email hỗ trợ `annn071001@gmail.com`, trang Hỗ trợ + Chính sách (`docs/site/`), mô tả và từ khóa (`docs/app-store-listing.md`), ảnh chụp màn hình (`docs/store-screenshots/`), icon.

---

## 3. Các bước cho người build

### 3.1 Chuẩn bị
```bash
git clone https://github.com/khangan071001/valShop
cd valShop
npm ci
npx tsc --noEmit && npx expo lint && npm test   # phải sạch / đạt hết
npm i -g eas-cli && eas login          # tài khoản Expo (miễn phí)
eas init                               # tạo project EAS, ghi projectId vào app.json — commit lại
```

### 3.1b Báo lỗi Sentry (khuyến nghị, miễn phí)
App gửi báo cáo lỗi ẩn danh (đã lọc Riot ID, PUUID, token…) khi bản phát hành có DSN. Không đặt DSN → app không gửi gì.
1. Tạo tài khoản tại sentry.io (gói Developer miễn phí) → **Create Project** → nền tảng **React Native** → đặt tên `valo-shop-tracker`.
2. Copy **DSN** (dạng `https://xxx@oNNN.ingest.sentry.io/NNN`). DSN không phải bí mật nhưng không cần đưa vào git.
3. Khai báo cho EAS (áp dụng cho mọi bản build):
   ```bash
   eas env:create --name EXPO_PUBLIC_SENTRY_DSN --value "<DSN>" --environment production --environment preview --visibility plaintext
   ```
   Chạy thử trên máy: tạo file `.env` (đã bị gitignore) theo mẫu `.env.example`.
4. (Tùy chọn) Stack trace dễ đọc: thêm `"organization"` và `"project"` vào plugin `@sentry/react-native` trong `app.json`,
   xóa `"disableAutoUpload": true` và dòng `SENTRY_DISABLE_AUTO_UPLOAD` trong `eas.json`, rồi
   `eas env:create --name SENTRY_AUTH_TOKEN --value "<token>" --visibility secret` (token tạo ở Sentry › Settings › Auth Tokens). **Không commit token.**
5. Đã khai báo trong chính sách quyền riêng tư và hướng dẫn mục App Privacy / Data safety (`docs/app-store-listing.md`).

### 3.2 Đăng trang Hỗ trợ & Chính sách
Làm theo `docs/site/README.md` (GitHub Pages với repo public, hoặc Netlify/Cloudflare Pages). Lấy 2 URL: **Support URL** và **Privacy Policy URL**.

### 3.3 iOS — App Store
Làm theo **[BUILD_IOS.md](BUILD_IOS.md)** (EAS, không cần Mac). Tóm tắt:
1. Tạo app trong App Store Connect, Bundle ID `com.valoshoptracker.app`.
2. Tạo In-App Purchase **Non-Consumable**: Product ID `com.valoshoptracker.app.pro`, giá **100.000 ₫**.
3. `eas build -p ios --profile production` → `eas submit -p ios`.
4. Điền mô tả, ảnh (`docs/store-screenshots/ios`), 2 URL, App Privacy = **Data Not Collected**, gắn sản phẩm Pro vào phiên bản, gửi duyệt.
5. Thử mua Pro bằng tài khoản **Sandbox** qua TestFlight trước khi phát hành.

### 3.4 Android — Google Play
1. Play Console › **Create app**: tên `Valo Shop Tracker`, Free, ngôn ngữ Tiếng Việt.
2. Build: `eas build -p android --profile production` → file **.aab**.
3. **Testing › Internal testing** › tạo bản phát hành, tải file .aab lên (lần đầu bắt buộc upload thủ công; sau đó dùng được `eas submit -p android`).
4. **Monetize › Products › In-app products** › tạo `com.valoshoptracker.app.pro`, giá **100.000 ₫**, Activate. (Phải có ít nhất một bản build đã tải lên mới tạo được sản phẩm.)
5. **App content** (khai báo bắt buộc):
   - Privacy policy: URL trang chính sách.
   - **Data safety**: *No data collected* và *No data shared*. App không có máy chủ; mọi dữ liệu nằm trên máy người dùng hoặc đi thẳng tới Riot.
   - Ads: **No**. Target audience: **13+**. Content rating: điền bảng hỏi (app tiện ích, không có nội dung bạo lực, không chat).
   - App access: chọn "All or some functionality is restricted" và điền tài khoản Riot dùng để duyệt.
6. **Store listing**: mô tả (dùng lại `docs/app-store-listing.md`), icon 512×512 (tạo từ `assets/images/icon.png`), ảnh `docs/store-screenshots/play`, feature graphic 1024×500.
7. Thử mua Pro bằng **License testing** (Settings › License testing) trên bản Internal testing, rồi đẩy lên Production.

---

## 4. Không được đổi

| Mục | Giá trị | Lý do |
|---|---|---|
| Bundle ID / package | `com.valoshoptracker.app` | Đổi là thành app khác |
| Product ID gói Pro | `com.valoshoptracker.app.pro` | Code dùng đúng mã này để mua và khôi phục |
| Scheme deep link | `valoshoptracker` | Thông báo và widget mở đúng màn hình |

---

## 5. Lưu ý khi duyệt

- Tên có chữ "Valo" gợi tới thương hiệu Riot. Nếu bị từ chối vì tên, đổi tên hiển thị (ví dụ "Skin Shop Tracker"); không cần đổi Bundle ID.
- App dùng API của Riot Games (không chính thức). Trong app và mô tả đã có dòng miễn trừ "không được Riot Games xác nhận".
- Người duyệt cần đăng nhập được: tài khoản Riot dùng để duyệt phải dùng được ngay, không bị đòi mã xác minh.

## 6. Sau khi phát hành

Chủ app giữ quyền **Admin** trên cả hai tài khoản. Bản cập nhật sau: tăng `version` trong `app.json`, rồi `eas build` + `eas submit` như trên (số build tự tăng).
