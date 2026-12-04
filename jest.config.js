/** Jest cho Valo Shop Tracker: chạy độc lập, không cần tài khoản Riot thật (mọi API đều được giả lập). */
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/tests'],
  setupFiles: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
};
