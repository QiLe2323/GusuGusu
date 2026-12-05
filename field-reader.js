/* User-initiated, language-aware short audio guides. No quiz answers are read. */
(() => {
 const scripts = new Map();
 const supported = Boolean(window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function');
 let active = null, generation = 0, utterance = null;
 const tr = text => window.GusuI18n?.t(text) ?? text;
 function setStatus(root, text) { const node = root?.querySelector('[data-reader-status]'); if (node) node.textContent = text; }
 function reset(root) {
  const button = root?.querySelector('[data-reader-play]');
  if (button) { button.textContent = tr('▶ 朗读'); button.setAttribute('aria-pressed','false'); }
 }
 function stop(message = '') {
  generation++;
  const previous = active; active = null; utterance = null;
  if (supported) window.speechSynthesis.cancel();
  reset(previous); setStatus(previous, message);
 }
 function markup(id, paragraphs, {observation = false} = {}) {
  scripts.set(id, {paragraphs, observation});
  return `<section class="field-reader" data-reader="${id}" aria-label="语音引导"><div class="field-reader-controls"><button type="button" class="trail-btn field-reader-play" data-reader-play aria-pressed="false" ${supported ? '' : 'disabled'}>▶ 朗读</button><label class="field-reader-rate">语速 <select data-reader-rate aria-label="朗读语速" ${supported ? '' : 'disabled'}><option value="0.8">0.8×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option></select></label></div><p class="field-reader-hint">${supported ? (observation ? '听完提示，抬头看看现场。' : '听一听这段故事。') : '此浏览器暂不支持朗读，可继续阅读文字。'}</p><p data-reader-status class="field-reader-status" role="status" aria-live="polite"></p></section>`;
 }
 function play(root) {
  if (!supported) return;
  if (active === root) { stop(tr('朗读已停止。')); return; }
  stop();
  const script = scripts.get(root.dataset.reader);
  if (!script) return;
  const lang = window.GusuI18n?.language === 'zh' ? 'zh-CN' : 'en-GB';
  const text = script.paragraphs.map(tr).join(' ');
  // Short utterances avoid long speech jobs and leave a natural pause between sentences.
  const sentences = text.match(/[^。！？.!?]+[。！？.!?]*\s*/g) || [text];
  const chunks = sentences.flatMap(sentence => {
   const result = []; let rest = sentence.trim();
   while (rest.length > 220) {
    const space = rest.lastIndexOf(' ',220), end = space > 100 ? space : 220;
    result.push(rest.slice(0,end)); rest = rest.slice(end).trim();
   }
   if (rest) result.push(rest);
   return result;
  });
  active = root;
  const version = generation;
  const button = root.querySelector('[data-reader-play]');
  button.textContent = tr('■ 停止朗读'); button.setAttribute('aria-pressed','true');
  const rate = Number(root.querySelector('[data-reader-rate]').value);
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(v => v.lang.toLowerCase() === lang.toLowerCase()) || voices.find(v => v.lang.toLowerCase().startsWith(lang.slice(0,2)));
  function next(index) {
   if (version !== generation || active !== root) return;
   if (index >= chunks.length) { active = null; utterance = null; reset(root); setStatus(root,tr(script.observation ? '提示已读完，留一点时间观察；准备好后再回答。' : '朗读结束，可随时再听。')); return; }
   utterance = new SpeechSynthesisUtterance(chunks[index]);
   utterance.lang = lang; utterance.rate = rate;
   if (voice) utterance.voice = voice;
   utterance.onstart = () => { if (version === generation) setStatus(root,tr('正在朗读…')); };
   utterance.onend = () => next(index+1);
   utterance.onerror = () => { if (version === generation) stop(tr('朗读未能继续，请重试或阅读文字。')); };
   try { window.speechSynthesis.speak(utterance); }
   catch { stop(tr('朗读未能继续，请重试或阅读文字。')); }
  }
  setStatus(root,tr('正在准备朗读…')); next(0);
 }
 document.addEventListener('click',event => {
  const playButton = event.target.closest('[data-reader-play]');
  if (playButton) play(playButton.closest('[data-reader]'));
  if (event.target.closest('[data-record-start],[data-action="scan-postcard"],[data-action="camera"],[data-action="spatial-ar"]')) stop();
 },true);
 document.addEventListener('change',event => { if (event.target.matches('[data-reader-rate]') && active === event.target.closest('[data-reader]')) stop(tr('语速已调整，点击朗读重新开始。')); });
 document.addEventListener('gusu-languagechange',() => stop());
 document.addEventListener('close',event => { if (active && event.target.contains(active)) stop(); },true);
 window.addEventListener('pagehide',() => stop());
 new MutationObserver(() => { if (active && (!active.isConnected || active.closest('[hidden]'))) stop(); }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 window.GusuReader = {markup, stop};
})();
