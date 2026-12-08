/* 安全根因工作台初始化 */
(async function boot() {
  try {
    if (typeof initSafety === 'function') await initSafety();
  } catch (err) {
    toast('安全应用初始化失败：' + err.message, 'err');
  }
})();
