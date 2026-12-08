/* 安全根因工作台核心：接口封装与外壳交互 */
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const fmtTime = (ts) => { try { return new Date(ts).toLocaleString('zh-CN', { hour12: false }); } catch { return '—'; } };

const state = {
  incidentId: null,
  incidents: [],
  hypotheses: [],
  parsing: false,
};

let toastTimer = null;
function toast(msg, type) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'show' + (type ? ' ' + type : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 2800);
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  let json = null;
  try { json = await res.json(); } catch { /* 非 JSON */ }
  if (!res.ok || (json && json.success === false)) {
    throw new Error((json && (json.message || json.error)) || (res.status + ' ' + res.statusText));
  }
  return json ? json.data : null;
}

function switchTab(name) {
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
  if (name === 'ai' && typeof initAi === 'function') initAi();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('nav.tabs button[data-tab]');
  if (!btn || btn.disabled) return;
  switchTab(btn.dataset.tab);
});
