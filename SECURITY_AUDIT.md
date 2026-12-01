# Báo cáo audit bảo mật — Valo Shop Tracker

> Phương pháp: OWASP MASVS v2 / MASTG (mobile). Đọc trực tiếp mã nguồn `src/`, `app.json`, và
> project Android đã sinh (`C:\vst\android`, bản build test ngày 01/12/2026). Chưa chạy công cụ động
> (Frida, MobSF, proxy) và chưa build bản iOS.

## Bối cảnh (điền lại từ code thực tế)

| Mục | Giá trị |
|---|---|
| Loại app | Mobile iOS (chính) + Android |
| Tech stack | Expo SDK 58, React Native 0.88 (New Arch, Hermes), TypeScript; MMKV, expo-secure-store, react-native-webview, Riot API không chính thức |
| Backend riêng | **Không có.** App gọi thẳng API của Riot bằng token của chính người dùng |
| Mô hình kiếm tiền | **Không có** (không thanh toán, không premium, không license, không quảng cáo) |
| Tài sản cần bảo vệ | (1) token Riot: `access_token`, `id_token`, `entitlements_token` và đặc biệt cookie **`ssid`** (tương đương mật khẩu, sống nhiều tuần); (2) dữ liệu cá nhân: Riot ID, PUUID, lịch sử shop/trận, số dư ví; (3) tài khoản Riot của người dùng không bị khóa vì lạm dụng API |
| Kẻ tấn công thực tế | App giả mạo/repackage để đánh cắp `ssid`; người có quyền truy cập máy (máy dùng chung, máy bị root); trang web lạ lọt vào WebView đăng nhập |

**Các mục trong mẫu không áp dụng** (không có code tương ứng để audit): bỏ qua thanh toán/mở khóa premium/sửa license,
gian lận tiền ảo, IDOR/thiếu xác thực/rate-limit phía server của bạn, dùng lại backend của bạn. Mọi dữ liệu đều do server
Riot kiểm soát; client chỉ đọc. Hook/root/emulator chỉ giúp attacker xem **token của chính họ** → không có lợi ích.

## 1. Tóm tắt

**Rủi ro tổng thể: Thấp–Trung bình.** Không có bí mật hardcode, token nằm trong Keychain/Keystore, không có log token.
Ba vấn đề đáng sửa nhất:

1. **[High] Bản release Android ký bằng debug keystore công khai** → nếu phát hành APK tự build, kẻ xấu có thể phát hành
   "bản cập nhật" giả cùng chữ ký, cài đè và đọc được `ssid` của người dùng.
2. **[Medium] React Query tự thử lại mọi lỗi (kể cả 429/4xx)** → khuếch đại request tới API không chính thức của Riot,
   tăng nguy cơ tài khoản người dùng bị Riot gắn cờ.
3. **[Medium] WebView đăng nhập cho phép điều hướng tới mọi domain** → trang lạ hiển thị bên trong khung "Đăng nhập Riot"
   tin cậy của app (phishing trong app), và mở đường cho login-CSRF (gắn tài khoản của attacker vào app).

## 2. Bảng phát hiện

| # | Mức độ | Hạng mục (MASVS) | Vị trí | Mô tả |
|---|---|---|---|---|
| F1 | High | RESILIENCE / CODE | `android/app/build.gradle:115` (sinh từ template Expo) | Build `release` dùng `signingConfigs.debug` (mật khẩu `android`, khóa debug phổ biến) |
| F2 | Medium | NETWORK / PRIVACY (an toàn tài khoản) | `src/app/_layout.tsx:84` | `retry: 2` áp dụng cho mọi lỗi, kể cả 401/403/404/429 |
| F3 | Medium | PLATFORM | `src/app/(auth)/login.tsx:47-56`, `:93-104` | `onShouldStartLoadWithRequest` cho phép mọi URL; không giới hạn domain |
| F4 | Low | AUTH | `src/constants/riotHeaders.ts:25-27`, `src/api/riotAuth.ts:26-27, 81-83` | `nonce=1` cố định, không có `state`; chỉ kiểm tra tiền tố URL, không đối chiếu `nonce` trong `id_token` |
| F5 | Low | STORAGE / PRIVACY | `src/api/riotAuth.ts:195-201` | Đăng xuất chỉ xóa token; `history:{puuid}`, `owned:{puuid}`, `match:{puuid}:*` vẫn còn trong MMKV |
| F6 | Low | STORAGE | `src/services/storage.ts:5-8` | MMKV không mã hóa (Riot ID, PUUID, lịch sử). Không có bí mật, nhưng là dữ liệu cá nhân |
| F7 | Low | PRIVACY | `src/app/(tabs)/index.tsx:38-44, 95-96` | Ảnh "Chia sẻ shop" chụp cả số dư VP/RP/KC và (nếu nhiều acc) tên Riot ID |
| F8 | Low | PRIVACY | `src/services/wishlistAlert.ts` (tiêu đề thông báo khi nhiều tài khoản) | Riot ID hiện trên màn hình khóa |
| F9 | Low | NETWORK | toàn app | Không certificate pinning (Riot không công bố pin; pin sẽ dễ vỡ) — chấp nhận rủi ro |
| F10 | Info | STORAGE | `src/services/secureSession.ts:34` | `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: cần cho tác vụ nền 7h sáng; token đọc được khi máy khóa sau lần mở khóa đầu |
| F11 | Info | CODE | `package.json` (npm audit) | 3 lỗi `moderate` đều ở `minimatch` ← `@expo/fingerprint` (công cụ build, không vào app) |
| F12 | Info | Tuân thủ | `src/constants/riotHeaders.ts:7`, `src/api/*` | Dùng API nội bộ của Riot + giả `X-Riot-ClientPlatform` PC: rủi ro điều khoản dịch vụ, không phải lỗ hổng kỹ thuật |

**Đã kiểm tra và đạt** (không phải lỗi):
- Không có API key/secret hardcode (`grep` toàn bộ `src/`).
- Không `console.*` trong code.
- Token chỉ nằm trong SecureStore (`secureSession.ts`), không ghi vào MMKV.
- Thông báo lỗi không chứa token (`riotClient.ts:96-110`).
- Android Auto Backup chỉ gồm `sharedpref` và loại trừ `SecureStore` (rules của expo-secure-store), nên MMKV và token không bị sao lưu.
- Cleartext HTTP chỉ bật ở manifest `debug`.
- R8 bật cho release (`gradle.properties: android.enableMinifyInReleaseBuilds=true`).
- Repo GitHub đang ở chế độ riêng tư (API trả 404 khi truy cập ẩn danh).

## 3. Chi tiết

### F1 — Release ký bằng debug keystore (High)
- **Khai thác:** Debug keystore của template Expo/React Native là công khai (mật khẩu `android`). Nếu bạn tự build
  `assembleRelease` rồi phát APK, attacker build một APK cùng package `com.valoshoptracker.app`, ký bằng cùng khóa,
  rồi gửi kèm "bản cập nhật mới" qua Facebook/Discord. Android cho cài đè vì chữ ký trùng, và app giả kế thừa
  sandbox: đọc được SecureStore (Keystore gắn với UID app), lấy `ssid`, rồi đăng nhập tài khoản Riot của nạn nhân
  trong nhiều tuần. Độ khó: thấp. Chỉ cần Android Studio và lừa người dùng cài.
- **Tác động:** Chiếm phiên tài khoản Riot (xem/đổi loadout, mua hàng bằng VP nếu Riot không hỏi lại mật khẩu).
- **Cách sửa:** Không phát hành bản tự build bằng debug key. Dùng **EAS Build** (EAS tự tạo và giữ keystore riêng),
  hoặc phát qua **Google Play** (Play App Signing). Nếu buộc phải tự build, tạo keystore riêng và **không commit**:
  ```properties
  # ~/.gradle/gradle.properties (ngoài repo)
  VST_UPLOAD_STORE_FILE=C:/keys/vst-release.jks
  VST_UPLOAD_KEY_ALIAS=vst
  VST_UPLOAD_STORE_PASSWORD=***
  VST_UPLOAD_KEY_PASSWORD=***
  ```
  Vì `android/` là CNG (không commit), cấu hình này nên đặt qua EAS hoặc một config plugin, không sửa tay.

### F2 — Tự thử lại mọi lỗi (Medium)
- **Khai thác/kịch bản:** Không cần attacker. Khi Riot trả `429` (giới hạn tốc độ) hoặc `403`, React Query vẫn gọi lại
  2 lần × mọi query đang mở (shop, ví, MMR, loadout, sở hữu, 15 chi tiết trận...). Kết hợp interceptor 401, một sự cố
  có thể sinh hàng chục request trong vài giây tới API không chính thức.
- **Tác động:** Tăng nguy cơ Riot gắn cờ hoặc giới hạn tài khoản người dùng, và tốn pin/mạng.
- **Sửa:**
  ```ts
  // Trước: src/app/_layout.tsx
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
  // Sau: chỉ thử lại lỗi mạng / 5xx, có backoff
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, error) => {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status && status < 500) return false; // 4xx: thử lại không giúp gì
        return count < 2;
      },
      retryDelay: (n) => Math.min(30_000, 1_000 * 2 ** n),
    },
  },
  ```

### F3 — WebView đăng nhập không giới hạn domain (Medium)
- **Khai thác:** Trang Riot có link ra ngoài (điều khoản, hỗ trợ, đăng nhập Google/Apple/Facebook...). Trang ngoài đó hoặc
  một redirect mở bên trong khung có tiêu đề "Đăng nhập Riot" của app. Người dùng tin đó là Riot và nhập mật khẩu vào
  trang giả. Độ khó: trung bình, cần một chuỗi redirect từ trang Riot ra ngoài.
- **Sửa:** Chỉ cho phép top-frame thuộc các domain tin cậy; domain khác mở bằng trình duyệt hệ thống.
  ```ts
  // Sau: src/app/(auth)/login.tsx
  const TRUSTED = [/(^|\.)riotgames\.com$/, /(^|\.)playvalorant\.com$/, /(^|\.)riotcdn\.net$/];
  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    if (isRedirectUrl(req.url)) { handleRedirect(req.url); return false; }
    if (req.isTopFrame === false) return true;           // iframe captcha/2FA
    const host = new URL(req.url).hostname;
    if (TRUSTED.some((r) => r.test(host))) return true;
    Linking.openURL(req.url);                            // ra trình duyệt hệ thống
    return false;
  }, [handleRedirect]);
  ```
  Lưu ý: đăng nhập bằng Google/Apple sẽ mở ra ngoài app. Đây là hành vi đúng: Google vốn chặn OAuth trong WebView nhúng.

### F4 — Không có `state`/`nonce` ngẫu nhiên (Low)
- **Khai thác (login CSRF):** Nếu WebView bị dẫn tới `https://playvalorant.com/opt_in#access_token=<token của attacker>`,
  app sẽ lưu phiên **của attacker** và người dùng thấy shop/ví của người khác. Tác động thấp. Phải kết hợp với F3 mới
  khai thác được.
- **Sửa:** Sinh `nonce` ngẫu nhiên mỗi lần mở WebView, giải mã payload `id_token` (JWT) và so khớp claim `nonce`.
  Sửa F3 cũng chặn được đường khai thác này.

### F5 — Dữ liệu còn lại sau đăng xuất (Low)
- **Kịch bản:** Máy dùng chung. Người sau mở app vẫn thấy lịch sử shop, skin sở hữu và trận đấu của người trước.
- **Sửa:** Trong `logout(puuid)`, xóa thêm `history:${puuid}`, `owned:${puuid}`, các khóa `match:${puuid}:*`,
  `wishlistAlert.lastCheckedDate.${puuid}` bằng `appStorage.getAllKeys()`.

### F6 — MMKV không mã hóa (Low)
- **Kịch bản:** Máy đã root hoặc đã jailbreak đọc được `files/mmkv` → lộ Riot ID, PUUID, lịch sử. Không lộ token.
- **Sửa (tùy chọn):** `createMMKV({ id: 'valo-app', encryptionKey })` với khóa ngẫu nhiên 16 byte lưu trong SecureStore.
  Chi phí: phải tạo khóa bất đồng bộ trước khi đọc store. Lợi ích nhỏ vì chỉ bảo vệ trước người đã root được máy.

### F7, F8 — Quyền riêng tư khi chia sẻ / thông báo (Low)
- **Sửa F7:** Ẩn `WalletHeader` và `AccountSwitcher` trong ảnh chụp (render một view riêng chỉ có bundle + 4 skin), hoặc
  thêm tùy chọn "Ẩn số dư khi chia sẻ".
- **Sửa F8:** Dùng tên rút gọn (chỉ `gameName`) hoặc cho tắt tên tài khoản trong thông báo.

### F9 — Không pinning (Low, chấp nhận)
Android 7+ mặc định không tin CA do người dùng cài, nên MITM cần root. iOS cần người dùng tự cài và tin profile.
Pin chứng chỉ của Riot dễ làm app chết khi Riot xoay chứng chỉ, nên **không khuyến nghị**.

## 4. Lộ trình chống copy / reverse (theo hiệu quả ÷ chi phí)

App không có thứ gì đáng để "crack": không bí mật, không premium, không backend riêng. Mục tiêu thực tế là
**chống app giả đánh cắp token của người dùng** chứ không phải chống copy logic.

1. **Phát hành qua kênh chính thức và giữ khóa ký riêng** (EAS / Play App Signing / App Store). Chi phí thấp, hiệu quả cao nhất (sửa F1).
2. **Giữ repo GitHub ở chế độ riêng tư** (hiện đang riêng tư) và không commit `android/`, `ios/`, `.env`, keystore (đã có trong `.gitignore`).
3. **R8/ProGuard cho phần Java/Kotlin** (đã bật) + **Hermes bytecode** cho JS (đã bật). Đủ cho app không có bí mật.
   Obfuscation JS nặng hơn (javascript-obfuscator) **không đáng**: làm chậm app và không bảo vệ gì thêm.
4. **Không cần** Play Integrity / App Attest / phát hiện root–Frida: chúng chỉ có ý nghĩa khi có server của bạn cần
   tin client. Chỉ cân nhắc nếu sau này thêm backend (đồng bộ cloud, premium...), và khi đó phải kiểm tra phía server.
5. Nếu sau này có monetization: mọi quyền lợi premium phải do **server** cấp và xác minh (receipt validation),
   không bao giờ dựa vào cờ trong MMKV hay code client.

## 5. Checklist tự kiểm tra sau khi sửa

- [ ] Bản phát hành Android **không** ký bằng `debug.keystore` (`apksigner verify --print-certs app.apk` → không phải `CN=Android Debug`).
- [ ] Tắt mạng / giả lập 429: log Metro không thấy request lặp lại liên tục.
- [ ] Trong WebView đăng nhập, bấm một link ngoài Riot → mở bằng trình duyệt hệ thống, không mở trong app.
- [ ] Đăng xuất 1 tài khoản → `appStorage.getAllKeys()` không còn khóa chứa PUUID đó.
- [ ] `grep -rn "console\." src` → rỗng; `grep -rniE "secret|api[_-]?key" src` → rỗng.
- [ ] Ảnh "Chia sẻ shop" không chứa số dư (nếu đã sửa F7).
- [ ] Build release: `android/app/src/main/AndroidManifest.xml` không có `usesCleartextTraffic="true"`.
- [ ] `npm audit --omit=dev` chỉ còn các lỗi của công cụ build.
- [ ] Repo GitHub vẫn ở chế độ riêng tư; không có keystore/`.env` trong `git ls-files`.

## 6. Trạng thái sửa (cập nhật 01/12/2026)

| # | Trạng thái | Ghi chú |
|---|---|---|
| F1 | Chưa sửa | Cần tài khoản Expo của chủ app: phát hành bằng `eas build --profile production` (EAS tự giữ keystore riêng). Bản tự build `assembleRelease` vẫn ký debug → chỉ dùng để test. |
| F2 | Đã sửa | Không thử lại lỗi 4xx, backoff cho lỗi mạng/5xx. |
| F3 | Đã sửa | WebView chỉ hiển thị domain Riot; link ngoài mở bằng trình duyệt hệ thống. |
| F4 | Đã sửa | Nonce ngẫu nhiên (CSPRNG, `expo-crypto`) cho mỗi lần đăng nhập/gia hạn; `id_token` phải mang đúng nonce, sai thì từ chối. Đã kiểm chứng Riot trả lại nonce khi gia hạn phiên. |
| F5 | Đã sửa | Đăng xuất xóa mọi khóa MMKV chứa PUUID. |
| F6 | Đã sửa | `appStorage` mã hóa AES-256, khóa 128-bit ngẫu nhiên trong Keychain/Keystore (`THIS_DEVICE_ONLY`). Dữ liệu cũ được mã hóa tại chỗ khi cập nhật. Cache asset công khai không mã hóa. |
| F7 | Đã sửa | Ảnh "Chia sẻ shop" ẩn số dư ví, tên tài khoản và các nút. |
| F8 | Chưa sửa | Riot ID chỉ hiện trong thông báo khi có từ 2 tài khoản; rủi ro thấp. |
| Mới | Đã thêm | Màn đăng nhập chặn chụp/quay màn hình (`expo-screen-capture`: Android `FLAG_SECURE`). |
