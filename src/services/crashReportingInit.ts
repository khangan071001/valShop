// Side-effect import: initializes crash reporting as early as possible (index.ts imports this file first).
import { initCrashReporting } from '@/services/crashReporting';

initCrashReporting();
