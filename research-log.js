/* Local research events, with optional configured central delivery. */
(() => {
  const key = 'gusu-research-log-v1';
  const status = document.getElementById('research-log-status');
  const setStatus = text => { if (status) status.textContent = text; };
  let events = [], sequence = 0;
  const session = globalThis.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try { const stored = JSON.parse(localStorage.getItem(key) || '[]'); events = Array.isArray(stored) ? stored.slice(-5000) : []; } catch {}
  function record(event, detail = {}) {
    const safe = {};
    for (const name of ['action', 'place', 'mode', 'correct', 'choice', 'reversed', 'preview', 'surface', 'value', 'visible', 'elapsedMs']) {
      if (['string', 'number', 'boolean'].includes(typeof detail[name])) safe[name] = detail[name];
    }
    events.push({schema: 1, session, sequence: ++sequence, timestamp: new Date().toISOString(), elapsedMs: Math.round(performance.now()), event, ...safe});
    window.GusuLogTransport?.enqueue(events[events.length - 1]);
    events = events.slice(-5000);
    try { localStorage.setItem(key, JSON.stringify(events)); setStatus(`已在本机保存 ${events.length} 条记录（最多保留 5000 条）。`); }
    catch { setStatus('浏览器存储不可用，当前记录仅保留在内存中，请及时导出。'); }
  }
  window.GusuLog = {record};
  document.getElementById('research-log-export')?.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({schema:1, exportedAt:new Date().toISOString(), events}, null, 2)], {type:'application/json'}));
    const link = document.createElement('a'); link.href = url; link.download = 'gusu-web-log.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById('research-log-clear')?.addEventListener('click', () => {
    events = []; try { localStorage.removeItem(key); setStatus('日志已清空。'); } catch { setStatus('内存日志已清空，浏览器阻止了本地存储清理。'); }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-place-comparison], #compare-slider')) record('comparison_adjust', {value:Number(event.target.value)});
  });
  document.addEventListener('visibilitychange', () => record('visibility_changed', {visible: !document.hidden}));
  addEventListener('pagehide', () => record('page_leave'));
  record('page_view');
})();
