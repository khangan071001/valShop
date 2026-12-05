# Valo Shop Tracker

Ứng dụng xem cửa hàng VALORANT (shop hằng ngày, Chợ Đêm, gói nổi bật, ví, kho skin, hồ sơ) cho tài khoản Riot của chính người dùng. Expo SDK 58 · React Native 0.88 · TypeScript.

## Chạy khi phát triển

```bash
npm ci
npx expo run:android      # hoặc: npx expo run:ios (cần Mac)
npx expo start --dev-client
```

Kiểm tra trước khi commit:

```bash
npx tsc --noEmit && npx expo lint
```

## Tài liệu

| File | Nội dung |
|---|---|
| [HANDOFF.md](HANDOFF.md) | **Bàn giao cho người build/đăng app** (iOS + Android, tài khoản, checklist) |
| [BUILD_IOS.md](BUILD_IOS.md) | Build & nộp App Store (EAS hoặc Mac + Xcode) |
| [docs/app-store-listing.md](docs/app-store-listing.md) | Tên, mô tả, từ khóa, ảnh chụp, ghi chú cho người duyệt |
| [docs/site/](docs/site/) | Trang Hỗ trợ + Chính sách quyền riêng tư (đăng công khai lấy URL) |
| [docs/store-screenshots/](docs/store-screenshots/) | Ảnh chụp màn hình App Store / Google Play |
| [SECURITY_AUDIT.md](SECURITY_AUDIT.md) | Kiểm tra bảo mật và trạng thái sửa |

Valo Shop Tracker không được Riot Games xác nhận và không phản ánh quan điểm của Riot Games hay bất kỳ ai tham gia sản xuất, quản lý các sản phẩm của Riot Games. Riot Games và mọi tài sản liên quan là thương hiệu hoặc thương hiệu đã đăng ký của Riot Games, Inc.

## Giấy phép

Bản quyền © 2026 khangan071001. **Bảo lưu mọi quyền** — mã nguồn công khai chỉ để tham khảo; không được sao chép, chỉnh sửa, phát hành lại hay build / đăng ứng dụng khi chưa được cho phép. Xem [LICENSE](LICENSE).
