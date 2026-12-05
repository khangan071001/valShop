// Import có tác dụng phụ: khởi tạo báo lỗi càng sớm càng tốt (index.ts import file này đầu tiên).
import { initCrashReporting } from '@/services/crashReporting';

initCrashReporting();
