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

## Quảng cáo (Google AdMob) — bắt buộc làm trước khi phát hành

Code đang dùng **mã thử nghiệm của Google**. Bản phát hành **không hiện quảng cáo** cho tới khi thay mã thật:

1. Tạo tài khoản https://admob.google.com (của chủ app), thêm app iOS (và Android nếu có), tạo **Ad unit → Banner**.
2. `app.json` → plugin `react-native-google-mobile-ads`: thay `iosAppId` / `androidAppId` bằng **App ID** thật (dạng `ca-app-pub-xxxx~yyyy`).
3. `src/services/ads.ts` → `BANNER_UNIT_ID`: điền **Ad unit ID** banner thật (dạng `ca-app-pub-xxxx/zzzz`).
4. AdMob → **Privacy & messaging → GDPR**: tạo và xuất bản thông báo đồng ý (UMP) cho EU/UK.
5. Đặt file **app-ads.txt** (AdMob cung cấp nội dung) ở gốc website nhà phát triển khai trên App Store.
6. App Store Connect → App Privacy: khai dữ liệu theo hướng dẫn AdMob (xem `docs/app-store-listing.md`).
7. Khai thuế/ngân hàng trong AdMob để nhận tiền.

Không thử bấm vào quảng cáo thật của chính mình (AdMob có thể khóa tài khoản). Khi test trên máy thật, thêm máy vào *Test devices* trong AdMob.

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
- [ ] Đã thay mã AdMob thật (App ID trong `app.json`, Ad unit trong `src/services/ads.ts`) và có app-ads.txt.
- [ ] App Privacy (App Store Connect): khai dữ liệu của SDK Google AdMob (xem `docs/app-store-listing.md`), Tracking = No.
- [ ] Export compliance: ứng dụng chỉ dùng mã hóa của hệ điều hành/HTTPS và mã hóa dữ liệu cục bộ → `ITSAppUsesNonExemptEncryption = false` (đã đặt trong `app.json`).
- [ ] Ảnh chụp màn hình, mô tả, từ khóa: xem `docs/app-store-listing.md`.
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
