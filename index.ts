/**
 * Điểm vào của app. Nạp module tác vụ nền TRƯỚC expo-router để `TaskManager.defineTask` luôn được
 * đăng ký — kể cả khi hệ điều hành đánh thức app ở chế độ nền không có giao diện (Android WorkManager),
 * lúc đó expo-router không nạp các route/layout.
 */
// Báo lỗi ẩn danh: khởi tạo TRƯỚC mọi module khác (kể cả khi chạy nền không có giao diện).
import './src/services/crashReportingInit';
import './src/services/wishlistAlert';
// Android: đăng ký tác vụ vẽ widget màn hình chính (chạy cả khi app đang tắt).
import './src/widgets/androidWidgetTask';
import 'expo-router/entry';
