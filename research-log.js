/* Browser-local research events. No automatic network transmission. */
(() => {
  const key = 'gusu-research-log-v1', consentKey = key + '-enabled';
  const toggle = document.getElementById('research-log-enabled');
  const status = document.getElementById('research-log-status');
  let enabled = false, events = [], sequence = 0;
  const session = globalThis.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try { enabled = localStorage.getItem(consentKey) === 'true'; const stored = JSON.parse(localStorage.getItem(key) || '[]'); events = Array.isArray(stored) ? stored.slice(-5000) : []; } catch {}
  function record(event, detail = {}) {
    if (!enabled) return;
    const safe = {};
    for (const name of ['action', 'place', 'mode', 'correct', 'choice', 'reversed', 'preview', 'surface', 'value', 'visible', 'elapsedMs']) {
      if (['string', 'number', 'boolean'].includes(typeof detail[name])) safe[name] = detail[name];
    }
    events.push({schema: 1, session, sequence: ++sequence, timestamp: new Date().toISOString(), elapsedMs: Math.round(performance.now()), event, ...safe});
    events = events.slice(-5000);
    try { localStorage.setItem(key, JSON.stringify(events)); status.textContent = `已在本机保存 ${events.length} 条记录（最多保留 5000 条）。`; }
    catch { status.textContent = '浏览器存储不可用，当前记录仅保留在内存中，请及时导出。'; }
  }
  window.GusuLog = {record};
  toggle.checked = enabled;
  toggle.addEventListener('change', () => {
    if (!toggle.checked) record('recording_stopped');
    enabled = toggle.checked;
    try { localStorage.setItem(consentKey, String(enabled)); } catch {}
    if (enabled) record('recording_started');
    else status.textContent = '已停止记录，已有日志仍可导出或清空。';
  });
  document.getElementById('research-log-export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({schema:1, exportedAt:new Date().toISOString(), events}, null, 2)], {type:'application/json'}));
    const link = document.createElement('a'); link.href = url; link.download = 'gusu-web-log.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById('research-log-clear').addEventListener('click', () => {
    events = []; try { localStorage.removeItem(key); status.textContent = '日志已清空。'; } catch { status.textContent = '内存日志已清空，浏览器阻止了本地存储清理。'; }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-place-comparison], #compare-slider')) record('comparison_adjust', {value:Number(event.target.value)});
  });
  document.addEventListener('visibilitychange', () => record('visibility_changed', {visible: !document.hidden}));
  addEventListener('pagehide', () => record('page_leave'));
  record('page_view');
})();
