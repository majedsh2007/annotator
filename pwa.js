// تسجيل عامل الخدمة ليعمل التطبيق دون إنترنت بعد أول فتح
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // عند تفعيل نسخة جديدة من التطبيق نحدّث الصفحة مرة واحدة ليظهر التحديث دون تدخّل
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !navigator.serviceWorker.controller) return;
    reloaded = true; location.reload();
  });
}
