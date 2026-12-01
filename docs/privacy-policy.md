# Chính sách quyền riêng tư — Valo Shop Tracker

_Cập nhật lần cuối: 01/12/2026_

Valo Shop Tracker ("ứng dụng") giúp bạn xem cửa hàng VALORANT hằng ngày, Chợ Đêm, ví và kho skin của chính tài khoản Riot của bạn. Ứng dụng **không có máy chủ riêng**: mọi dữ liệu đi thẳng giữa thiết bị của bạn và máy chủ của Riot Games / valorant-api.com.

## 1. Dữ liệu ứng dụng xử lý

| Dữ liệu | Lấy từ đâu | Lưu ở đâu | Mục đích |
|---|---|---|---|
| Mật khẩu Riot | Bạn nhập trên trang đăng nhập chính thức của Riot (auth.riotgames.com) | **Không lưu.** Ứng dụng không đọc được mật khẩu | Đăng nhập |
| Token phiên Riot (access token, entitlements token, cookie phiên `ssid`) | Riot trả về sau khi đăng nhập | iOS Keychain / Android Keystore, chỉ trên thiết bị này, không sao lưu | Gọi API của Riot thay bạn |
| Riot ID, PUUID, khu vực | Riot | Bộ nhớ ứng dụng, **mã hóa AES-256** | Hiển thị tài khoản, chọn máy chủ đúng khu vực |
| Cửa hàng, ví, kho skin, trang bị, rank, lịch sử đấu | Riot | Bộ nhớ ứng dụng (mã hóa) và bộ nhớ đệm tạm | Hiển thị trong ứng dụng, lịch sử shop |
| Danh sách yêu thích, cài đặt | Bạn | Bộ nhớ ứng dụng (mã hóa) | Thông báo khi skin yêu thích xuất hiện |
| Hình ảnh, tên skin | valorant-api.com (dữ liệu công khai) | Bộ nhớ đệm | Hiển thị hình ảnh |

## 2. Những gì ứng dụng KHÔNG làm

- Không thu thập dữ liệu về máy chủ của nhà phát triển (không có máy chủ).
- Không có công cụ phân tích (analytics), không theo dõi (tracking) bạn giữa các ứng dụng.
- Không bán dữ liệu của bạn; không gửi dữ liệu tài khoản Riot cho bên quảng cáo.
- Không đọc mật khẩu Riot của bạn.

## 2a. Quảng cáo

Ứng dụng hiển thị banner quảng cáo của **Google AdMob** ở cuối màn Cửa hàng và Kho skin.

- Chỉ hiển thị **quảng cáo không cá nhân hóa**: ứng dụng không xin quyền theo dõi (App Tracking Transparency) và không dùng mã quảng cáo (IDFA) để nhắm mục tiêu.
- Để phân phát quảng cáo, đo lường và chống gian lận, Google có thể thu thập dữ liệu kỹ thuật như địa chỉ IP (vị trí gần đúng), thông tin thiết bị, tương tác với quảng cáo và dữ liệu chẩn đoán. Việc này tuân theo [Chính sách quyền riêng tư của Google](https://policies.google.com/privacy) và [cách Google sử dụng thông tin từ ứng dụng của đối tác](https://policies.google.com/technologies/partner-sites).
- Người dùng ở khu vực có luật bảo vệ dữ liệu (EU/EEA, Vương quốc Anh, Thụy Sĩ) sẽ được hỏi đồng ý trước khi tải quảng cáo.
- Dữ liệu tài khoản Riot (token, Riot ID, cửa hàng, ví…) **không** được gửi cho Google.

## 3. Kết nối mạng

Ứng dụng chỉ kết nối tới:

- `auth.riotgames.com`, `entitlements.auth.riotgames.com`, `riot-geo.pas.si.riotgames.com`, `pd.<khu vực>.a.pvp.net`: máy chủ của Riot Games, để đăng nhập và lấy dữ liệu tài khoản của bạn.
- `valorant-api.com`, `media.valorant-api.com`: dữ liệu công khai về skin, hình ảnh, phiên bản game.

Việc Riot Games xử lý dữ liệu của bạn tuân theo [Chính sách quyền riêng tư của Riot Games](https://www.riotgames.com/en/privacy-notice).

## 4. Thông báo và tác vụ nền

Nếu bạn bật thông báo, ứng dụng kiểm tra cửa hàng trong nền và tạo **thông báo cục bộ** trên thiết bị khi skin yêu thích xuất hiện. Ứng dụng không dùng dịch vụ gửi thông báo từ máy chủ (push server).

## 5. Ảnh chụp cửa hàng

Tính năng "Chụp shop" chỉ tạo ảnh khi bạn bấm nút và chỉ chia sẻ tới nơi bạn chọn. Ảnh không chứa số dư ví hay tên tài khoản.

## 6. Xóa dữ liệu

- **Đăng xuất** một tài khoản: xóa token khỏi Keychain/Keystore và xóa dữ liệu cục bộ gắn với tài khoản đó.
- **Gỡ ứng dụng**: xóa toàn bộ dữ liệu của ứng dụng trên thiết bị.
- Dữ liệu tài khoản trên máy chủ Riot do Riot quản lý; liên hệ Riot Games để yêu cầu xóa.

## 7. Trẻ em

Ứng dụng không dành cho trẻ em dưới 13 tuổi và không cố ý thu thập dữ liệu của trẻ em.

## 8. Liên hệ

Email hỗ trợ: **[ĐIỀN EMAIL HỖ TRỢ]**

---

Valo Shop Tracker không được Riot Games xác nhận và không phản ánh quan điểm của Riot Games hay bất kỳ ai tham gia sản xuất, quản lý các sản phẩm của Riot Games. Riot Games và mọi tài sản liên quan là thương hiệu hoặc thương hiệu đã đăng ký của Riot Games, Inc.

---

# Privacy Policy — Valo Shop Tracker (English)

_Last updated: December 1, 2026_

Valo Shop Tracker ("the app") shows the VALORANT daily store, Night Market, wallet and collection of **your own** Riot account. The app has **no backend server**: all data travels directly between your device and Riot Games / valorant-api.com servers.

**Data handled**
- **Riot password:** entered only on Riot's official sign-in page (auth.riotgames.com). Never stored or readable by the app.
- **Riot session tokens** (access token, entitlements token, `ssid` session cookie): stored only in the iOS Keychain / Android Keystore on this device, excluded from backups. Used to call Riot APIs on your behalf.
- **Riot ID, PUUID, region, store/wallet/collection/loadout/rank/match data, wishlist and settings:** stored on-device in AES-256 encrypted storage, used only to display information in the app.
- **Skin names and images:** public data from valorant-api.com.

**What the app does not do:** it does not collect data on any developer server, has no analytics or cross-app tracking, and never sells your data or shares Riot account data with advertisers.

**Advertising:** the app shows **Google AdMob** banner ads at the end of the Store and Collection screens. Only **non-personalized ads** are requested (no App Tracking Transparency prompt, no IDFA targeting). To serve and measure ads and prevent fraud, Google may collect technical data such as IP address (approximate location), device information, ad interactions and diagnostics, under the [Google Privacy Policy](https://policies.google.com/privacy). Users in the EEA, UK and Switzerland are asked for consent before ads load. Riot account data is never sent to Google.

**Network:** the app only contacts Riot Games servers (`auth.riotgames.com`, `entitlements.auth.riotgames.com`, `riot-geo.pas.si.riotgames.com`, `pd.<region>.a.pvp.net`) and `valorant-api.com` / `media.valorant-api.com`. Riot's handling of your data is governed by the [Riot Games Privacy Notice](https://www.riotgames.com/en/privacy-notice).

**Notifications:** if enabled, the app checks the store in the background and posts **local** notifications. No push server is used.

**Store capture:** images are created only when you tap "Capture shop", shared only where you choose, and exclude wallet balance and account name.

**Deleting data:** signing out removes that account's tokens and local data; uninstalling removes all app data. Account data held by Riot is managed by Riot Games.

**Children:** not directed to children under 13.

**Contact:** **[SUPPORT EMAIL]**

Valo Shop Tracker isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
