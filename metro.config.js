// Metro cho Expo + Sentry: gắn "debug ID" vào bundle để stack trace trong báo lỗi khớp được với source map.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
