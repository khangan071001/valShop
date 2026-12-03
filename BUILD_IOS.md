# Hướng dẫn build & nộp Valo Shop Tracker lên App Store

Tài liệu cho người build trên máy khác. Có 2 cách: **A. EAS Build** (không cần Mac, khuyên dùng) hoặc **B. Máy Mac + Xcode**.

Thông tin app:

| Mục | Giá trị |
|---|---|
| Tên hiển thị | Valo Shop Tracker |
| Bundle ID | `com.valoshoptracker.app` |
| Phiên bản | `expo.version` trong `app.json` (hiện `1.0.0`) |
| Số build | EAS tự tăng (`appVersionSource: remote`, `autoIncrement: true` trong `eas.json`) |
| Widget iOS | `ShopWidget` (expo-widgets), App Group `group.com.valoshoptracker.app`, plugin tự thêm entitlement |
| Expo SDK | 58 (React Native 0.88, New Architecture) |

> Thư mục `ios/` và `android/` **không có trong repo** (Continuous Native Generation). Expo sinh lại từ `app.json` mỗi lần build. Không sửa tay trong `ios/`.

---

## 0. Chuẩn bị (một lần)

1. **Apple Developer Program** (99 USD/năm): https://developer.apple.com/programs/
2. **App Store Connect** → My Apps → **+ New App**:
   - Platform: iOS · Name: `Valo Shop Tracker` (tên phải chưa ai dùng) · Primary language: Vietnamese
   - Bundle ID: `com.valoshoptracker.app` (tạo ở bước 3 nếu chưa có trong danh sách) · SKU: `valoshoptracker`
3. Nếu chưa có Bundle ID: Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → `com.valoshoptracker.app`, bật **App Groups**. (Dùng EAS thì bước này có thể để EAS tự làm.)
4. **Chính sách quyền riêng tư** phải có URL công khai: đăng nội dung `docs/privacy-policy.md` (điền email hỗ trợ trước) lên một trang công khai bất kỳ, ví dụ GitHub Pages (repo công khai), Notion, Google Sites.
5. Cài **Node.js LTS** và **Git**.

```bash
git clone https://github.com/khangan071001/valShop
cd valShop
npm ci
npx tsc --noEmit && npx expo lint   # phải sạch, không lỗi
```

---

## A. Build bằng EAS (không cần Mac)

```bash
npm i -g eas-cli
eas login                      # tài khoản expo.dev (tạo miễn phí)
eas init                       # lần đầu: gắn project vào tài khoản Expo (ghi projectId vào app.json, commit lại)
eas build -p ios --profile production
```

Lần build đầu EAS sẽ hỏi:
- **Đăng nhập Apple ID** của tài khoản Developer: chủ tài khoản tự nhập.
- **Tạo Distribution Certificate / Provisioning Profile**: chọn **Yes**, để EAS quản lý.
- **App Group cho widget**: chọn đồng ý để EAS đồng bộ capability.

Build chạy trên máy chủ Expo (~15–30 phút). Xong sẽ có link file `.ipa`.

**Nộp lên App Store Connect / TestFlight:**

```bash
eas submit -p ios --latest
```

EAS hỏi Apple ID và App Store Connect App ID (`ascAppId`, xem ở App Store Connect → App Information → Apple ID). Có thể ghi sẵn vào `eas.json`:

```json
"submit": { "production": { "ios": { "ascAppId": "1234567890" } } }
```

---

## B. Build trên máy Mac + Xcode

```bash
npm ci
npx expo prebuild -p ios --clean      # sinh thư mục ios/ từ app.json
cd ios && pod install && cd ..
open ios/*.xcworkspace
```

Trong Xcode:
1. Chọn target app **và** target widget → Signing & Capabilities → Team = tài khoản Developer, bật *Automatically manage signing*.
2. Kiểm tra cả 2 target đều có cùng **App Group** `group.com.valoshoptracker.app` (plugin expo-widgets tự đặt theo Bundle ID).
3. Chọn thiết bị **Any iOS Device (arm64)** → **Product → Archive**.
4. Organizer → **Distribute App → App Store Connect → Upload**.

Mỗi lần upload phải tăng **Build** (CFBundleVersion). Với cách B, tăng tay trong Xcode hoặc thêm `"buildNumber"` vào `expo.ios` trong `app.json`.

---

## Gói Pro (In-App Purchase) — bắt buộc làm trước khi phát hành

App bán **một sản phẩm Non-Consumable** (mua một lần, dùng trọn đời) qua thư viện `expo-iap` (StoreKit 2 / Google Play Billing).

| Mục | Giá trị |
|---|---|
| Product ID | `com.valoshoptracker.app.pro` (khai trong `src/services/pro.ts` → `PRO_PRODUCT_ID`) |
| Loại | Non-Consumable |
| Giá | **100.000 ₫** (Việt Nam). Trong App Store Connect › Price Schedule chọn quốc gia gốc **Vietnam**, giá **100.000 ₫** (nếu không có đúng mức này thì chọn mức gần nhất, vd. 99.000 ₫); Apple tự quy đổi cho các nước khác. App tự hiện giá theo quốc gia, không ghi cứng trong code |

1. App Store Connect → **Business (Agreements, Tax, and Banking)**: ký **Paid Apps Agreement**, khai ngân hàng + thuế. Chưa ký thì sản phẩm không bán được.
2. App Store Connect → app → **Monetization › In-App Purchases** → **+** → *Non-Consumable*:
   Reference Name `Pro`, Product ID `com.valoshoptracker.app.pro`, giá **100.000 ₫** (quốc gia gốc Vietnam), thêm tên hiển thị + mô tả (Việt/Anh), ảnh chụp màn Pro (cho người duyệt).
3. Lần nộp đầu: ở trang phiên bản app, mục **In-App Purchases** → chọn sản phẩm Pro để duyệt cùng bản build.
4. **Thử mua không mất tiền (Sandbox)**: App Store Connect → Users and Access → **Sandbox Testers** → tạo tài khoản test.
   Trên iPhone: Cài đặt › App Store › Sandbox Account → đăng nhập tài khoản test → mở bản TestFlight → mua Pro.
5. Android (nếu phát hành): Google Play Console → Monetize › Products › In-app products → tạo cùng Product ID, giá 100.000 ₫, thêm License testers.

**Tính năng Pro** (khóa trong code, kiểm tra bằng giao dịch StoreKit 2 đã được Apple xác minh mỗi lần mở app):
tài khoản thứ 3 trở đi, thông báo Chợ Đêm/Bundle mới, nhắc nhở thông minh, lịch sử shop > 30 ngày + tab Thống kê, chi tiết trận, biểu đồ RR, phân tích map & đặc vụ, mục tiêu mua skin, sao lưu & khôi phục.
Bản dev có công tắc "Pro giả" trong màn Pro để thử giao diện — **không có** ở bản phát hành.

## Phát hành bản mới

1. Tăng `expo.version` trong `app.json` (ví dụ `1.0.1`) nếu là phiên bản mới cho người dùng.
2. `eas build -p ios --profile production` → `eas submit -p ios --latest`.
3. App Store Connect → tạo phiên bản mới, chọn build, điền "Có gì mới", gửi duyệt.

**Thử nội bộ trước khi nộp:** sau khi submit, build xuất hiện trong **TestFlight** (~10–30 phút xử lý). Thêm tester nội bộ (tối đa 100) hoặc bên ngoài (tối đa 10.000, cần Apple duyệt nhẹ).

---

## Checklist trước khi gửi duyệt

- [ ] `npx tsc --noEmit` và `npx expo lint` sạch.
- [ ] Đã thử trên TestFlight: đăng nhập Riot, Shop, Chợ Đêm, Kho skin, Hồ sơ, thông báo, widget.
- [ ] URL chính sách quyền riêng tư đã công khai và đã điền email hỗ trợ.
- [ ] App Privacy (App Store Connect): **Data Not Collected** (ứng dụng không có máy chủ, xem `docs/privacy-policy.md`).
- [ ] Export compliance: ứng dụng chỉ dùng mã hóa của hệ điều hành/HTTPS và mã hóa dữ liệu cục bộ → `ITSAppUsesNonExemptEncryption = false` (đã đặt trong `app.json`).
- [ ] Ảnh chụp màn hình, mô tả, từ khóa: xem `docs/app-store-listing.md`.
- [ ] Đăng trang Hỗ trợ + Chính sách quyền riêng tư (`docs/site/`, hướng dẫn trong `docs/site/README.md`), điền email hỗ trợ, rồi điền 2 URL vào App Store Connect.
- [ ] Đã ký Paid Apps Agreement; sản phẩm `com.valoshoptracker.app.pro` ở trạng thái *Ready to Submit* và được chọn kèm bản build.
- [ ] Đã thử mua + **Khôi phục giao dịch** bằng tài khoản Sandbox trên TestFlight.
- [ ] **Review notes** có tài khoản Riot dùng để duyệt (tạo tài khoản riêng, không dùng tài khoản cá nhân).
- [ ] Trang Cài đặt có dòng miễn trừ "không được Riot Games xác nhận" (đã có).

---

## Lưu ý rủi ro khi duyệt

- Ứng dụng dùng tên, hình ảnh VALORANT và **API nội bộ của Riot** (không qua Riot Sign-On chính thức). Apple có thể từ chối theo mục 5.2 (sở hữu trí tuệ) hoặc 4.x; Riot có thể chặn API bất kỳ lúc nào.
- Nếu bị từ chối: vẫn phân phối được qua **TestFlight** (tối đa 10.000 người, mỗi build dùng 90 ngày) hoặc build nội bộ `eas build -p ios --profile preview` (cài qua link, cần đăng ký UDID thiết bị).

## Xử lý lỗi thường gặp

| Lỗi | Cách xử lý |
|---|---|
| `Provisioning profile doesn't include the App Groups capability` | Bật App Groups cho Bundle ID (và cho widget), chạy lại `eas build` và chọn đồng bộ capabilities |
| `No bundle URL present` khi mở bản build | Đang build cấu hình Debug; dùng profile `production`/`preview` hoặc Archive (Release) |
| `pod install` lỗi | `cd ios && pod repo update && pod install`; hoặc `npx expo prebuild -p ios --clean` |
| Build trùng số | Tăng build number (EAS tự tăng với `autoIncrement`) |
