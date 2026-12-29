/* FramePick core: pure logic, shared by browser app and node tests. */
(function (root) {
  'use strict';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  }
  function fmtClock(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  /* Evenly spaced sample times inside [from,to], avoiding exact ends. */
  function sampleTimes(duration, count, from, to) {
    duration = Math.max(0, +duration || 0);
    count = clamp(Math.round(count) || 1, 1, 120);
    let a = from == null ? 0 : clamp(+from || 0, 0, duration);
    let b = to == null ? duration : clamp(+to || 0, 0, duration);
    if (b < a) [a, b] = [b, a];
    if (duration === 0 || b - a < 0.01) return [a];
    const pad = Math.min(0.05, (b - a) * 0.01);
    const lo = a + pad, hi = b - pad, out = [];
    for (let i = 0; i < count; i++) out.push(count === 1 ? (lo + hi) / 2 : lo + (hi - lo) * i / (count - 1));
    return out;
  }

  /* Largest rect of `ratio` (w/h) inside vw x vh, centred on focus (0..1), zoom>=1 shrinks. */
  function cropRect(vw, vh, ratio, focusX, focusY, zoom) {
    vw = Math.max(1, vw); vh = Math.max(1, vh);
    ratio = clamp(+ratio || 16 / 9, 0.2, 5);
    zoom = clamp(+zoom || 1, 1, 4);
    let w = vw, h = vw / ratio;
    if (h > vh) { h = vh; w = vh * ratio; }
    w /= zoom; h /= zoom;
    const cx = clamp(focusX == null ? 0.5 : +focusX, 0, 1) * vw;
    const cy = clamp(focusY == null ? 0.5 : +focusY, 0, 1) * vh;
    const x = clamp(cx - w / 2, 0, vw - w), y = clamp(cy - h / 2, 0, vh - h);
    return { x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }

  /* Laplacian-variance sharpness of a grayscale buffer (higher = sharper). */
  function sharpnessScore(gray, w, h) {
    if (!gray || w < 3 || h < 3 || gray.length < w * h) return 0;
    let sum = 0, sum2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const lap = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
        sum += lap; sum2 += lap * lap; n++;
      }
    }
    if (!n) return 0;
    const mean = sum / n;
    return Math.max(0, sum2 / n - mean * mean);
  }

  function exposureStats(gray) {
    if (!gray || !gray.length) return { mean: 0, darkRatio: 0, brightRatio: 0 };
    let sum = 0, dark = 0, bright = 0;
    for (let i = 0; i < gray.length; i++) {
      sum += gray[i];
      if (gray[i] < 24) dark++;
      if (gray[i] > 232) bright++;
    }
    return { mean: sum / gray.length, darkRatio: dark / gray.length, brightRatio: bright / gray.length };
  }

  /* Rank frames: log sharpness dominates; badly exposed frames are penalised.
     Input items need {sharp, mean, darkRatio, brightRatio}; returns new array
     with .score (0..100, relative) and .rank, best first. Input not mutated. */
  function rankFrames(frames) {
    const list = (frames || []).map((f, i) => ({ ...f, _i: i }));
    if (!list.length) return list;
    const logs = list.map(f => Math.log1p(Math.max(0, +f.sharp || 0)));
    const maxLog = Math.max(...logs, 0.0001);
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      let s = 78 * logs[i] / maxLog;
      const mean = +f.mean || 0;
      if (mean < 40) s -= (40 - mean) * 0.45;          // too dark
      if (mean > 215) s -= (mean - 215) * 0.45;        // blown out
      s -= clamp(+f.darkRatio || 0, 0, 1) * 14;
      s -= clamp(+f.brightRatio || 0, 0, 1) * 10;
      f.score = Math.round(clamp(s, 0, 100) * 10) / 10;
    }
    list.sort((a, b) => b.score - a.score || a._i - b._i);
    list.forEach((f, i) => { f.rank = i + 1; delete f._i; });
    return list;
  }

  /* Wrap a title into at most maxLines lines of maxChars (CJK-aware: wide chars count 2). */
  function charWidth(ch) { return /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1; }
  function wrapTitle(text, maxChars, maxLines) {
    maxChars = Math.max(4, maxChars || 16); maxLines = Math.max(1, maxLines || 3);
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const lines = []; let cur = '', width = 0, truncated = false;
    for (const ch of clean) {
      const w = charWidth(ch);
      if (width + w > maxChars * 2 && cur) {
        lines.push(cur.trim()); cur = ''; width = 0;
        if (lines.length >= maxLines) { truncated = true; break; }
      }
      if (cur === '' && ch === ' ') continue;
      cur += ch; width += w;
    }
    if (!truncated && cur.trim() && lines.length < maxLines) lines.push(cur.trim());
    else if ((truncated || cur.trim()) && lines.length === maxLines) {
      lines[maxLines - 1] = lines[maxLines - 1].replace(/…?$/, '…');
    }
    return lines;
  }

  const RATIOS = [
    { id: '16:9', label: '16:9 横版', ratio: 16 / 9, out: [1920, 1080] },
    { id: '4:3', label: '4:3', ratio: 4 / 3, out: [1440, 1080] },
    { id: '3:4', label: '3:4 竖版', ratio: 3 / 4, out: [1080, 1440] },
    { id: '1:1', label: '1:1 方图', ratio: 1, out: [1080, 1080] },
    { id: '9:16', label: '9:16 全屏竖版', ratio: 9 / 16, out: [1080, 1920] },
  ];

  /* Output size: preset scaled by factor, never upscale beyond 2x source crop. */
  function exportSize(ratioId, scale, cropW, cropH) {
    const r = RATIOS.find(x => x.id === ratioId) || RATIOS[0];
    scale = clamp(+scale || 1, 0.25, 2);
    let w = Math.round(r.out[0] * scale), h = Math.round(r.out[1] * scale);
    if (cropW && cropH) {
      const cap = Math.min(2, Math.max(cropW / w, cropH / h) * 2);
      if (cap < 1) { w = Math.round(w * cap); h = Math.round(h * cap); }
    }
    return { w: Math.max(2, w - (w % 2)), h: Math.max(2, h - (h % 2)) };
  }

  /* Title safe area: keep text inside central band, away from platform UI edges. */
  function safeArea(w, h) {
    return { x: Math.round(w * 0.06), y: Math.round(h * 0.08), w: Math.round(w * 0.88), h: Math.round(h * 0.84) };
  }

  function coverFileName(base, timeSec, ratioId, ext) {
    const clean = String(base || 'cover').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'cover';
    const t = fmtTime(timeSec).replace(':', 'm').replace('.', 's');
    return clean + '_封面_' + t + '_' + String(ratioId).replace(':', 'x') + '.' + (ext || 'png');
  }

  const api = { clamp, fmtTime, fmtClock, sampleTimes, cropRect, sharpnessScore, exposureStats, rankFrames, wrapTitle, RATIOS, exportSize, safeArea, coverFileName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FrameCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
