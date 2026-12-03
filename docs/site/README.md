# Trang Hỗ trợ & Chính sách quyền riêng tư

Trang tĩnh, không script, không tải tài nguyên bên ngoài: `index.html` (Hỗ trợ + FAQ), `privacy.html` (Chính sách), `style.css`, `icon.png`.

## 1. Điền email hỗ trợ
Thay **tất cả** chữ `SUPPORT_EMAIL` trong `index.html` và `privacy.html` bằng email thật (có trong cả `href="mailto:..."` lẫn chữ hiển thị).

## 2. Đăng lên mạng (miễn phí)
Repo `valShop` đang **private** → GitHub Pages miễn phí chỉ chạy với repo **public**. Cách đơn giản:
1. Tạo repo public mới, ví dụ `valo-shop-tracker-site`.
2. Chép 4 file trong thư mục này vào repo đó (ở thư mục gốc), commit.
3. Repo › Settings › Pages › Source: *Deploy from a branch* › Branch `main` / `(root)` › Save.
4. Sau ~1 phút có địa chỉ:
   - Support URL: `https://<tên-github>.github.io/valo-shop-tracker-site/`
   - Privacy Policy URL: `https://<tên-github>.github.io/valo-shop-tracker-site/privacy.html`

Cách khác: Netlify Drop / Cloudflare Pages (kéo-thả thư mục này), hoặc nâng GitHub Pro để bật Pages cho repo private.

## 3. Điền vào cửa hàng
- App Store Connect › App Information: **Privacy Policy URL**, **Support URL**.
- Google Play Console › App content › Privacy policy; Store listing › Contact details › Website + Email.
