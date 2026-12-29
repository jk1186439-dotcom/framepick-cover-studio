'use strict';
const C = window.FrameCore;
const $ = id => document.getElementById(id);
const state = { videoName: '', duration: 0, frames: [], sel: -1, ratioId: '16:9', focusX: .5, focusY: .5, sortByScore: true, busy: false };

/* theme: system -> light -> dark */
const themeBtn = $('themeBtn'); let themeMode = localStorage.getItem('framepick-theme') || 'system';
function applyTheme() {
  if (themeMode === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = themeMode;
  themeBtn.textContent = themeMode === 'system' ? '跟随系统' : themeMode === 'light' ? '浅色' : '深色';
  localStorage.setItem('framepick-theme', themeMode);
}
themeBtn.onclick = () => { themeMode = themeMode === 'system' ? 'light' : themeMode === 'light' ? 'dark' : 'system'; applyTheme(); };
applyTheme();

/* ratio segment */
const seg = $('ratioSeg');
C.RATIOS.forEach(r => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = r.label; b.dataset.id = r.id;
  if (r.id === state.ratioId) b.classList.add('on');
  b.onclick = () => { state.ratioId = r.id; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderPreview(); };
  seg.appendChild(b);
});

function grayOf(canvas) {
  const w = 160, h = Math.max(2, Math.round(160 * canvas.height / canvas.width));
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  const ctx = t.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) | 0;
  return { gray, w, h };
}
function analyse(canvas, time) {
  const { gray, w, h } = grayOf(canvas);
  const ex = C.exposureStats(gray);
  return { time, source: canvas, sharp: C.sharpnessScore(gray, w, h), mean: ex.mean, darkRatio: ex.darkRatio, brightRatio: ex.brightRatio };
}

const video = $('video');
function seekTo(t) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('seek timeout')), 8000);
    video.addEventListener('seeked', function h() { clearTimeout(to); video.removeEventListener('seeked', h); resolve(); });
    video.currentTime = t;
  });
}
function captureFrame() {
  const scale = Math.min(1, 1920 / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * scale); c.height = Math.round(video.videoHeight * scale);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c;
}

async function extract(times, label) {
  if (state.busy) return; state.busy = true;
  $('framesPanel').hidden = false; $('progress').hidden = false;
  const out = [];
  for (let i = 0; i < times.length; i++) {
    $('frameStatus').textContent = label + ' ' + (i + 1) + ' / ' + times.length;
    $('progressBar').style.width = ((i + 1) / times.length * 100) + '%';
    try { await seekTo(times[i]); out.push(analyse(captureFrame(), times[i])); }
    catch (e) { /* skip unreadable moment */ }
  }
  $('progress').hidden = true; state.busy = false;
  if (!out.length) { $('frameStatus').textContent = '没能抽出帧：这个视频浏览器可能解不了，换 MP4 试试。'; return; }
  setFrames(out);
}
function setFrames(frames) {
  state.frames = C.rankFrames(frames);
  state.sel = 0; state.focusX = .5; state.focusY = .5;
  $('frameStatus').textContent = '共 ' + frames.length + ' 帧，已按清晰度排名，第一名就是推荐封面帧。';
  renderStrip(); $('coverPanel').hidden = false; renderPreview();
}
function renderStrip() {
  const strip = $('filmstrip'); strip.innerHTML = '';
  const order = state.frames.map((f, i) => i);
  if (!state.sortByScore) order.sort((a, b) => state.frames[a].time - state.frames[b].time);
  order.forEach(i => {
    const f = state.frames[i];
    const b = document.createElement('button'); b.type = 'button'; b.className = 'frame' + (i === state.sel ? ' sel' : '');
    b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === state.sel);
    const img = document.createElement('img'); img.alt = '候选帧 ' + C.fmtTime(f.time);
    if (!f.thumb) { const t = document.createElement('canvas'); t.width = 320; t.height = Math.round(320 * f.source.height / f.source.width); t.getContext('2d').drawImage(f.source, 0, 0, t.width, t.height); f.thumb = t.toDataURL('image/jpeg', .72); }
    img.src = f.thumb;
    const badge = document.createElement('span'); badge.className = 'badge' + (f.rank === 1 ? ' best' : '');
    badge.textContent = f.rank === 1 ? '★ 推荐' : '第 ' + f.rank + ' 名';
    const meta = document.createElement('span'); meta.className = 'meta';
    meta.innerHTML = '<span>' + C.fmtTime(f.time) + '</span><span class="score">' + f.score + ' 分</span>';
    b.append(img, badge, meta);
    b.onclick = () => { state.sel = i; renderStrip(); renderPreview(); };
    strip.appendChild(b);
  });
  const f = state.frames[state.sel];
  if (f) $('selMeta').textContent = '已选 ' + C.fmtTime(f.time) + ' · ' + f.score + ' 分 · 原帧 ' + f.source.width + '×' + f.source.height;
}

async function loadVideo(file) {
  if (!file || !file.type.startsWith('video/')) { $('videoMeta').textContent = '这不是视频文件，选 MP4/WebM/MOV 试试。'; return; }
  state.videoName = file.name;
  video.src = URL.createObjectURL(file);
  await new Promise((res, rej) => { video.onloadedmetadata = res; video.onerror = rej; }).catch(() => null);
  if (!video.duration || !video.videoWidth) { $('videoMeta').textContent = '浏览器打不开这个视频（编码不支持），转成 MP4 再试。'; return; }
  state.duration = video.duration;
  $('videoMeta').textContent = file.name + ' · ' + C.fmtClock(video.duration) + ' · ' + video.videoWidth + '×' + video.videoHeight;
  const from = parseFloat($('fromInput').value), to = parseFloat($('toInput').value);
  extract(C.sampleTimes(state.duration, +$('countSel').value, isNaN(from) ? null : from, isNaN(to) ? null : to), '抽帧中');
}

/* demo: fictional generated scenes, some blurred/dark so ranking is visible */
function demoFrames() {
  state.videoName = '虚构示例'; state.duration = 24;
  $('videoMeta').textContent = '虚构示例（程序生成的场景，含故意做糊/调暗的帧，好看排名效果）';
  const frames = [];
  for (let i = 0; i < 12; i++) {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 720);
    g.addColorStop(0, ['#f7c873', '#8ecae6', '#ffb4a2', '#b7e4c7'][i % 4]); g.addColorStop(1, '#fff3e0');
    x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
    x.fillStyle = '#ffdf6b'; x.beginPath(); x.arc(200 + i * 80, 170, 62, 0, 7); x.fill();
    x.fillStyle = '#5a7d4f';
    x.beginPath(); x.moveTo(0, 720); x.lineTo(340, 380 + (i % 3) * 30); x.lineTo(680, 720); x.fill();
    x.fillStyle = '#47663e';
    x.beginPath(); x.moveTo(520, 720); x.lineTo(900, 330 + (i % 4) * 24); x.lineTo(1280, 720); x.fill();
    x.fillStyle = 'rgba(40,30,20,.85)'; x.font = '700 54px system-ui'; x.fillText('示例场景 ' + (i + 1), 70, 640);
    let src = c;
    if (i % 4 === 2) { const s = document.createElement('canvas'); s.width = 160; s.height = 90; s.getContext('2d').drawImage(c, 0, 0, 160, 90); const b = document.createElement('canvas'); b.width = 1280; b.height = 720; const bx = b.getContext('2d'); bx.imageSmoothingEnabled = true; bx.drawImage(s, 0, 0, 1280, 720); src = b; }
    if (i % 5 === 4) { x.fillStyle = 'rgba(0,0,0,.78)'; x.fillRect(0, 0, 1280, 720); }
    frames.push(analyse(src, i * 2 + .5));
  }
  $('framesPanel').hidden = false; setFrames(frames);
}

/* cover rendering */
function drawCover(ctx, W, H, forExport) {
  const f = state.frames[state.sel]; if (!f) return;
  const ratio = (C.RATIOS.find(r => r.id === state.ratioId) || C.RATIOS[0]).ratio;
  const crop = C.cropRect(f.source.width, f.source.height, ratio, state.focusX, state.focusY, +$('zoomRange').value);
  const enh = +$('enhRange').value / 100;
  ctx.filter = enh ? `brightness(${1 + enh * .12}) contrast(${1 + enh * .18}) saturate(${1 + enh * .35})` : 'none';
  ctx.drawImage(f.source, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
  ctx.filter = 'none';
  const style = $('styleSel').value, title = $('titleInput').value.trim(), sub = $('subInput').value.trim();
  if (style !== 'none' && (title || sub)) {
    const pos = $('posSel').value;
    const lines = C.wrapTitle(title, Math.max(8, Math.round(W / (H * .115))), 3);
    const fs = Math.round(H * (lines.length > 2 ? .085 : .105));
    const lh = fs * 1.22, subFs = Math.round(fs * .42);
    const blockH = lines.length * lh + (sub ? subFs * 1.7 : 0);
    let top = pos === 'top' ? H * .07 : pos === 'center' ? (H - blockH) / 2 : H - blockH - H * .07;
    if (style === 'gradient') {
      const g = ctx.createLinearGradient(0, pos === 'top' ? 0 : H * .45, 0, pos === 'top' ? H * .55 : H);
      g.addColorStop(0, 'rgba(15,10,5,0)'); g.addColorStop(1, 'rgba(15,10,5,.72)');
      if (pos === 'top') { g.addColorStop(0, 'rgba(15,10,5,.72)'); g.addColorStop(1, 'rgba(15,10,5,0)'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    lines.forEach((line, i) => {
      const y = top + i * lh;
      ctx.font = '800 ' + fs + 'px system-ui,"PingFang SC","Microsoft YaHei",sans-serif';
      if (style === 'block') {
        const tw = ctx.measureText(line).width;
        ctx.fillStyle = '#d97a16';
        const bx = (W - tw) / 2 - fs * .35, bw = tw + fs * .7, bh = lh * .96;
        ctx.beginPath(); ctx.roundRect(bx, y, bw, bh, fs * .22); ctx.fill();
        ctx.fillStyle = '#fff';
      } else if (style === 'stroke') {
        ctx.lineWidth = fs * .16; ctx.strokeStyle = 'rgba(20,12,4,.9)'; ctx.lineJoin = 'round';
        ctx.strokeText(line, W / 2, y); ctx.fillStyle = '#fff';
      } else { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = fs * .18; ctx.fillStyle = '#fff'; }
      ctx.fillText(line, W / 2, y); ctx.shadowBlur = 0;
    });
    if (sub) {
      ctx.font = '600 ' + subFs + 'px system-ui,"PingFang SC",sans-serif';
      ctx.fillStyle = style === 'block' ? '#fff' : '#ffe3ba';
      if (style !== 'block') { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = subFs * .3; }
      ctx.fillText(sub, W / 2, top + lines.length * lh + subFs * .35); ctx.shadowBlur = 0;
    }
  }
  if (!forExport) {
    const sa = C.safeArea(W, H);
    ctx.save(); ctx.setLineDash([8, 7]); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2;
    ctx.strokeRect(sa.x, sa.y, sa.w, sa.h); ctx.restore();
  }
  return crop;
}
function renderPreview() {
  const f = state.frames[state.sel]; if (!f) return;
  const ratio = (C.RATIOS.find(r => r.id === state.ratioId) || C.RATIOS[0]).ratio;
  const cv = $('preview');
  cv.width = ratio >= 1 ? 960 : Math.round(760 * ratio);
  cv.height = Math.round(cv.width / ratio);
  const crop = drawCover(cv.getContext('2d'), cv.width, cv.height, false);
  const out = C.exportSize(state.ratioId, +$('scaleSel').value, crop.w, crop.h);
  $('outMeta').textContent = '导出 ' + out.w + '×' + out.h;
}

/* drag to move focus */
let dragging = false;
const preview = $('preview');
preview.addEventListener('pointerdown', e => { dragging = true; preview.setPointerCapture(e.pointerId); moveFocus(e); });
preview.addEventListener('pointermove', e => { if (dragging) moveFocus(e); });
preview.addEventListener('pointerup', () => dragging = false);
function moveFocus(e) {
  const r = preview.getBoundingClientRect();
  state.focusX = C.clamp((e.clientX - r.left) / r.width, 0, 1);
  state.focusY = C.clamp((e.clientY - r.top) / r.height, 0, 1);
  renderPreview();
}

/* export */
function exportCanvas() {
  const f = state.frames[state.sel];
  const ratio = (C.RATIOS.find(r => r.id === state.ratioId) || C.RATIOS[0]).ratio;
  const crop = C.cropRect(f.source.width, f.source.height, ratio, state.focusX, state.focusY, +$('zoomRange').value);
  const out = C.exportSize(state.ratioId, +$('scaleSel').value, crop.w, crop.h);
  const c = document.createElement('canvas'); c.width = out.w; c.height = out.h;
  drawCover(c.getContext('2d'), out.w, out.h, true);
  return c;
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function doExport(type) {
  const f = state.frames[state.sel]; if (!f) return;
  exportCanvas().toBlob(b => {
    if (!b) { $('exportStatus').textContent = '导出失败，换个尺寸再试。'; return; }
    download(b, C.coverFileName(state.videoName, f.time, state.ratioId, type === 'image/png' ? 'png' : 'jpg'));
    $('exportStatus').textContent = '已导出 ' + (type === 'image/png' ? 'PNG' : 'JPG') + ' 封面（' + Math.round(b.size / 1024) + ' KB）。';
  }, type, .92);
}
$('exportPng').onclick = () => doExport('image/png');
$('exportJpg').onclick = () => doExport('image/jpeg');
$('frameOnlyBtn').onclick = () => {
  const f = state.frames[state.sel]; if (!f) return;
  f.source.toBlob(b => { download(b, C.coverFileName(state.videoName, f.time, '原帧', 'png')); $('exportStatus').textContent = '已导出原帧 PNG。'; }, 'image/png');
};
$('copyBtn').onclick = async () => {
  try {
    const blob = await new Promise(r => exportCanvas().toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    $('exportStatus').textContent = '已复制到剪贴板，可直接粘贴到发布页。';
  } catch (e) { $('exportStatus').textContent = '这个浏览器不让复制图片，用导出 PNG 代替。'; }
};

/* wiring */
const drop = $('drop'), fileInput = $('fileInput');
drop.onclick = () => fileInput.click();
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } };
fileInput.onchange = () => loadVideo(fileInput.files[0]);
['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => loadVideo(e.dataTransfer.files[0]));
document.addEventListener('paste', e => {
  const f = [...(e.clipboardData || {}).files || []].find(x => x.type.startsWith('video/'));
  if (f) loadVideo(f);
});
$('demoBtn').onclick = demoFrames;
$('resampleBtn').onclick = () => {
  if (!state.duration || !video.src) { demoFrames(); return; }
  const from = parseFloat($('fromInput').value), to = parseFloat($('toInput').value);
  extract(C.sampleTimes(state.duration, +$('countSel').value, isNaN(from) ? null : from, isNaN(to) ? null : to), '抽帧中');
};
$('sortBtn').onclick = () => { state.sortByScore = !state.sortByScore; $('sortBtn').textContent = state.sortByScore ? '按时间排序' : '按分数排序'; renderStrip(); };
$('fineBtn').onclick = () => {
  const f = state.frames[state.sel];
  if (!f || !video.src) { $('frameStatus').textContent = '精挑需要真实视频，示例模式下不可用。'; return; }
  extract(C.sampleTimes(state.duration, 12, Math.max(0, f.time - 2), Math.min(state.duration, f.time + 2)), '精挑抽帧中');
};
['titleInput', 'subInput', 'styleSel', 'posSel', 'zoomRange', 'enhRange', 'scaleSel'].forEach(id =>
  $(id).addEventListener('input', renderPreview));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
