/**
 * Điểm vào của app. Nạp module tác vụ nền TRƯỚC expo-router để `TaskManager.defineTask` luôn được
 * đăng ký — kể cả khi hệ điều hành đánh thức app ở chế độ nền không có giao diện (Android WorkManager),
 * lúc đó expo-router không nạp các route/layout.
 */
import './src/services/wishlistAlert';
import 'expo-router/entry';
