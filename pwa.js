// تسجيل عامل الخدمة ليعمل التطبيق دون إنترنت بعد أول فتح
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
