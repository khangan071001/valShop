// Giả lập các module native để test chạy trên Node: MMKV, Keychain, thông báo, tác vụ nền, widget.

class MockMemoryMMKV {
  private map = new Map<string, string | number | boolean>();
  set(key: string, value: string | number | boolean) {
    this.map.set(key, value);
  }
  getString(key: string) {
    const v = this.map.get(key);
    return typeof v === 'string' ? v : undefined;
  }
  getNumber(key: string) {
    const v = this.map.get(key);
    return typeof v === 'number' ? v : undefined;
  }
  getBoolean(key: string) {
    const v = this.map.get(key);
    return typeof v === 'boolean' ? v : undefined;
  }
  contains(key: string) {
    return this.map.has(key);
  }
  remove(key: string) {
    return this.map.delete(key);
  }
  getAllKeys() {
    return [...this.map.keys()];
  }
  clearAll() {
    this.map.clear();
  }
  encrypt() {}
  addOnValueChangedListener() {
    return { remove() {} };
  }
}
const mockStores = new Map<string, MockMemoryMMKV>();
jest.mock('react-native-mmkv', () => ({
  createMMKV: ({ id }: { id: string } = { id: 'default' }) => {
    if (!mockStores.has(id)) mockStores.set(id, new MockMemoryMMKV());
    return mockStores.get(id);
  },
  existsMMKV: (id: string) => mockStores.has(id),
  deleteMMKV: (id: string) => mockStores.delete(id),
  useMMKVString: () => [undefined, () => undefined],
}));

const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItem: (k: string) => mockKeychain.get(k) ?? null,
  setItem: (k: string, v: string) => void mockKeychain.set(k, v),
  getItemAsync: async (k: string) => mockKeychain.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockKeychain.set(k, v),
  deleteItemAsync: async (k: string) => void mockKeychain.delete(k),
}));

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256),
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: () => null,
}));
jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskRegisteredAsync: jest.fn(async () => false),
}));
jest.mock('expo-background-task', () => ({
  registerTaskAsync: jest.fn(),
  unregisterTaskAsync: jest.fn(),
  getStatusAsync: jest.fn(async () => 1),
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  BackgroundTaskStatus: { Available: 1, Restricted: 2 },
}));
jest.mock('react-native-android-widget', () => ({
  requestWidgetUpdate: jest.fn(async () => undefined),
  getWidgetInfo: jest.fn(async () => []),
  FlexWidget: 'FlexWidget',
  TextWidget: 'TextWidget',
  ImageWidget: 'ImageWidget',
}));
jest.mock('@/services/cookies', () => ({
  clearWebViewCookies: jest.fn(async () => undefined),
  readSsidCookie: jest.fn(async () => 'ssid-cookie'),
}));

export { mockKeychain, mockStores };

// Không gọi mạng thật trong test: test nào cần thì tự giả lập fetch.
globalThis.fetch = jest.fn(async () => {
  throw new Error('network disabled in tests');
}) as unknown as typeof fetch;
