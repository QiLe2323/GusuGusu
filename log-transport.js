/* Optional central collection. Local records remain available if delivery fails. */
(() => {
 const config = window.GusuLogConfig || {};
 const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.projectUrl || '') && Boolean(config.publishableKey);
 const key = 'gusu-research-pending-v1';
 const node = document.getElementById('research-log-sync-status');
 const fields = ['action','place','mode','correct','choice','reversed','preview','surface','value','visible','elapsedMs'];
 let pending = [], timer = null, busy = false, delay = 4000;
 try { const value = JSON.parse(localStorage.getItem(key) || '[]'); if (Array.isArray(value)) pending = value.slice(-5000); } catch {}
 const status = text => { if (node) node.textContent = text; };
 function save() { try { localStorage.setItem(key, JSON.stringify(pending)); } catch { status('待发送日志暂存于内存，请保持页面打开。'); } }
 function schedule() { if (configured && pending.length && !timer) timer = setTimeout(() => {timer = null;flush();},delay); }
 function enqueue(event) {
  if (!configured) return;
  const detail = {};
  for (const name of fields) {
   const value = event[name];
   if (typeof value === 'string') detail[name] = value.slice(0,200);
   else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) detail[name] = value;
  }
  pending.push({event_id:event.session+':'+event.sequence, session:event.session, sequence:event.sequence, timestamp:event.timestamp, elapsed_ms:event.elapsedMs, event:event.event.slice(0,80), detail});
  if (pending.length > 5000) {pending = pending.slice(-5000); status('待发送日志已达上限，最早的未发送记录已移除。');}
  save();schedule();
 }
 async function flush() {
  if (!configured || busy || !pending.length) return;
  busy = true;
  const batch = pending.slice(0,30), controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),15000);
  try {
   const response = await fetch(config.projectUrl.replace(/\/$/,'')+'/rest/v1/rpc/ingest_gusu_events', {
    method:'POST', headers:{apikey:config.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({batch}), signal:controller.signal, keepalive:true, credentials:'omit'
   });
   if (!response.ok) throw Error('Upload rejected');
   const result = await response.json();
   if (!Array.isArray(result.acknowledged) || batch.some(e=>!result.acknowledged.includes(e.event_id))) throw Error('Acknowledgement missing');
   const sent = new Set(batch.map(e=>e.event_id));pending = pending.filter(e=>!sent.has(e.event_id));save();delay=4000;
   status(pending.length ? '日志正在自动汇总。' : '日志已汇总。');
  } catch {delay=Math.min(delay*2,60000);status('日志暂未汇总，将自动重试；本机记录仍保留。');}
  finally {clearTimeout(timeout);busy=false;schedule();}
 }
 window.GusuLogTransport = {enqueue,flush};
 status(configured ? '日志将自动汇总；清空本机日志不会删除已汇总记录。' : '日志当前仅保存在本机，尚未连接汇总服务。');
 addEventListener('online',()=>flush());
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();});
 addEventListener('pagehide',()=>flush());
 schedule();
})();
