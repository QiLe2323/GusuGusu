/* Personal media stays in this browser. No upload or automatic transmission. */
window.GusuFieldRecord = (() => {
  let dispose = () => {};
  function database() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('gusu-field-media-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('records');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function store(key, value, remove = false) {
    const db = await database();
    try { return await new Promise((resolve, reject) => {
      const tx = db.transaction('records', value !== undefined || remove ? 'readwrite' : 'readonly');
      const request = remove ? tx.objectStore('records').delete(key) : value !== undefined ? tx.objectStore('records').put(value, key) : tx.objectStore('records').get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('存储失败'));
    }); } finally { db.close(); }
  }
  function markup() {
    return `<section class="field-record" aria-label="记录我的发现"><h3>留下你的发现</h3><p>你找到哪一处保留或变化？你是根据什么判断的？</p><p class="trail-note">声音、照片、文字任选一种，也可以暂时跳过。仅保存在当前浏览器。</p><div class="trail-actions" role="group" aria-label="选择记录方式"><button type="button" class="trail-btn" data-record-kind="text" aria-pressed="true">写文字</button><button type="button" class="trail-btn" data-record-kind="audio" aria-pressed="false">留声音</button><button type="button" class="trail-btn" data-record-kind="photo" aria-pressed="false">存照片</button></div><div data-record-panel="text"><label for="trail-note-input">我的发现</label><textarea id="trail-note-input" rows="3" maxlength="500" placeholder="我看到……；与旧照相比……；我的依据是……"></textarea></div><div data-record-panel="audio" hidden><p>先停在安全位置，再录下你的发现。最长 60 秒。</p><button type="button" class="trail-btn" data-record-start>开始录音</button> <button type="button" class="trail-btn" data-record-stop disabled>结束录音</button><span data-record-time role="timer"></span><audio data-record-audio controls hidden></audio></div><div data-record-panel="photo" hidden><label class="trail-btn field-file">选择今天拍摄的照片<input data-record-file type="file" accept="image/*"></label><p class="trail-note">照片由你提供，页面不验证拍摄时间。最多 12 MB。</p><img data-record-photo class="field-record-photo" alt="我的现场发现" hidden><label for="field-photo-caption">这张照片中，你发现了什么？</label><textarea id="field-photo-caption" rows="2" maxlength="500" placeholder="例如：画面右边的水岸线与旧照仍能对应……"></textarea></div><button type="button" class="trail-text-btn" data-record-clear>清空本次记录</button><p data-record-status role="status" aria-live="polite"></p></section>`;
  }
  function mount(root) {
    dispose();
    let kind = 'text', blob = null, recorder = null, stream = null, timer = null, stopTimer = null, url = null, alive = true, pending = false;
    const q = s => root.querySelector(s);
    const status = message => { if (alive) q('[data-record-status]').textContent = message; };
    function release() { clearInterval(timer); clearTimeout(stopTimer); stream?.getTracks().forEach(t => t.stop()); stream = null; }
    function preview() {
      if (url) URL.revokeObjectURL(url);
      url = blob ? URL.createObjectURL(blob) : null;
      const audio = q('[data-record-audio]'), photo = q('[data-record-photo]');
      audio.pause(); audio.removeAttribute('src'); photo.removeAttribute('src');
      audio.hidden = kind !== 'audio' || !blob; photo.hidden = kind !== 'photo' || !blob;
      if (url) (kind === 'audio' ? audio : photo).src = url;
    }
    function switchKind(next) {
      if (next === kind) return;
      if (pending || recorder?.state === 'recording') { status('请先结束录音。'); return; }
      kind = next; blob = null; preview();
      root.querySelectorAll('[data-record-panel]').forEach(e => e.hidden = e.dataset.recordPanel !== kind);
      root.querySelectorAll('[data-record-kind]').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.recordKind === kind)));
      status('');
    }
    root.querySelectorAll('[data-record-kind]').forEach(b => b.onclick = () => switchKind(b.dataset.recordKind));
    q('[data-record-start]').onclick = async () => {
      if (pending || recorder?.state === 'recording') return;
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { status('当前浏览器无法录音，请改用文字或照片。'); return; }
      pending = true; q('[data-record-start]').disabled = true;
      try {
        const acquired = await navigator.mediaDevices.getUserMedia({audio:true});
        if (!alive) { acquired.getTracks().forEach(t => t.stop()); return; }
        stream = acquired; const chunks = []; recorder = new MediaRecorder(stream);
        recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          release(); if (!alive) return;
          blob = new Blob(chunks, {type:recorder.mimeType || 'audio/webm'}); preview();
          q('[data-record-stop]').disabled = true; q('[data-record-start]').disabled = false;
          status('录音已就绪，可以试听或重新录制。');
        };
        recorder.onerror = () => { release(); status('录音失败，请重试或使用文字。'); q('[data-record-start]').disabled = false; };
        recorder.start(); q('[data-record-stop]').disabled = false;
        const start = Date.now(); q('[data-record-time]').textContent = ' 0 / 60 秒';
        timer = setInterval(() => { q('[data-record-time]').textContent = ` ${Math.min(60, Math.floor((Date.now()-start)/1000))} / 60 秒`; }, 500);
        stopTimer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 60000);
        status('正在录音，完成后点“结束录音”。');
      } catch { release(); status('麦克风未能开启。请检查权限，或选择照片、文字。'); if (alive) q('[data-record-start]').disabled = false; }
      finally { pending = false; }
    };
    q('[data-record-stop]').onclick = () => { if (recorder?.state === 'recording') { pending = true; recorder.addEventListener('stop', () => pending = false, {once:true}); recorder.stop(); } };
    q('[data-record-file]').onchange = async e => {
      const file = e.target.files?.[0]; if (!file) return;
      if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) { status('请选择 12 MB 以内的图片。'); e.target.value = ''; return; }
      pending = true;
      try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas'), ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.round(bitmap.width * ratio); canvas.height = Math.round(bitmap.height * ratio);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
        const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .86));
        if (!result) throw new Error();
        if (alive) { blob = result; preview(); status('照片已就绪，保存发现卡后可在足迹中回看。'); }
      } catch { status('无法读取这张图片，请换一张。'); }
      finally { pending = false; }
    };
    q('[data-record-clear]').onclick = () => { if (pending || recorder?.state === 'recording') { status('请先结束录音或等待照片处理。'); return; } blob = null; q('#trail-note-input').value = ''; q('#field-photo-caption').value = ''; q('[data-record-file]').value = ''; preview(); status('本次记录已清空。'); };
    dispose = () => { alive = false; if (recorder?.state === 'recording') recorder.stop(); release(); q('[data-record-audio]').pause(); if (url) URL.revokeObjectURL(url); };
    root.querySelectorAll('[data-record-panel]').forEach(e => e.hidden = e.dataset.recordPanel !== 'text');
    root.querySelectorAll('[data-record-kind]').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.recordKind === 'text')));
    q('[data-record-start]').disabled = false;
    q('[data-record-stop]').disabled = true;
    q('[data-record-time]').textContent = '';
    preview();
    return {
      async save(key) {
        if (pending || recorder?.state === 'recording') throw new Error('请先结束录音，或等待照片处理完成。');
        const note = q(kind === 'photo' ? '#field-photo-caption' : '#trail-note-input').value.trim();
        if (kind !== 'text' && !blob) throw new Error('请先录音或选择照片，也可以切换文字，或跳过记录。');
        if (blob) await store(key, {blob, kind, note, date:new Date().toISOString()});
        return {note:kind === 'audio' ? '' : note, recordKind:kind, mediaKey:blob ? key : null};
      }
    };
  }
  async function show(root, key) {
    dispose(); let alive = true, url;
    dispose = () => { alive = false; root.querySelector('audio')?.pause(); if (url) URL.revokeObjectURL(url); };
    root.textContent = '正在读取个人记录…';
    try {
      const record = await store(key); if (!alive) return;
      root.textContent = ''; if (!record) { root.textContent = '此浏览器中未找到媒体记录。'; return; }
      url = URL.createObjectURL(record.blob);
      const media = document.createElement(record.kind === 'audio' ? 'audio' : 'img'); media.src = url;
      if (record.kind === 'audio') media.controls = true; else { media.alt = '我提交的现场照片'; media.className = 'field-record-photo'; }
      const download = document.createElement('a'); download.className = 'trail-btn'; download.textContent = '导出个人记录'; download.href = url;
      download.download = `gusu-discovery.${record.kind === 'photo' ? 'jpg' : record.blob.type.includes('mp4') ? 'm4a' : record.blob.type.includes('ogg') ? 'ogg' : 'webm'}`;
      root.append(media, download);
    } catch { if (alive) root.textContent = '无法读取媒体，请检查浏览器存储设置。'; }
  }
  return {markup, mount, show, remove:key => store(key, undefined, true), dispose:() => dispose()};
})();
