const assert = require('assert');
const C = require('../core.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// fmtTime / fmtClock
assert.strictEqual(C.fmtTime(0), '00:00.0'); n++;
assert.strictEqual(C.fmtTime(65.25), '01:05.3'); n++;
assert.strictEqual(C.fmtClock(3661), '1:01:01'); n++;
assert.strictEqual(C.fmtClock(-5), '00:00'); n++;

// sampleTimes
let t = C.sampleTimes(100, 5);
ok(t.length === 5 && t[0] > 0 && t[4] < 100 && t[2] > 49 && t[2] < 51, 'even samples');
t = C.sampleTimes(100, 3, 80, 20); ok(t[0] < t[2] && t[0] >= 20 && t[2] <= 80, 'reversed range');
assert.deepStrictEqual(C.sampleTimes(0, 5), [0]); n++;
ok(C.sampleTimes(10, 999).length === 120, 'count capped');

// cropRect
let r = C.cropRect(1920, 1080, 1, 0.5, 0.5, 1);
ok(r.w === 1080 && r.h === 1080 && r.x === 420 && r.y === 0, 'square crop centred');
r = C.cropRect(1920, 1080, 9 / 16, 0, 0.5, 1);
ok(r.x === 0 && Math.abs(r.w / r.h - 9 / 16) < 0.01, 'vertical crop at left focus');
r = C.cropRect(1920, 1080, 16 / 9, 0.5, 0.5, 2);
ok(r.w === 960 && r.h === 540, 'zoom halves crop');
r = C.cropRect(100, 100, 16 / 9, 1, 1, 1);
ok(r.x + r.w <= 100 && r.y + r.h <= 100, 'crop stays inside');

// sharpness: checkerboard >> flat >> smooth gradient
const W = 32, H = 32;
const flat = new Uint8Array(W * H).fill(128);
const checker = new Uint8Array(W * H), grad = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  checker[y * W + x] = (x + y) % 2 ? 255 : 0;
  grad[y * W + x] = Math.round(x / W * 255);
}
ok(C.sharpnessScore(flat, W, H) === 0, 'flat sharpness 0');
ok(C.sharpnessScore(checker, W, H) > C.sharpnessScore(grad, W, H) * 50, 'checker much sharper');
ok(C.sharpnessScore(null, 0, 0) === 0, 'empty safe');

// exposure
const ex = C.exposureStats(new Uint8Array([0, 10, 128, 250]));
ok(Math.abs(ex.mean - 97) < 0.01 && ex.darkRatio === 0.5 && ex.brightRatio === 0.25, 'exposure stats');

// rankFrames: sharp+well-exposed wins; dark sharp frame penalised; no mutation
const frames = [
  { id: 'blurry', sharp: 10, mean: 120, darkRatio: 0, brightRatio: 0 },
  { id: 'sharp', sharp: 900, mean: 125, darkRatio: 0.05, brightRatio: 0 },
  { id: 'dark', sharp: 900, mean: 12, darkRatio: 0.8, brightRatio: 0 },
];
const ranked = C.rankFrames(frames);
ok(ranked[0].id === 'sharp' && ranked[0].rank === 1, 'sharp well-exposed first');
ok(ranked.find(f => f.id === 'dark').score < ranked[0].score, 'dark penalised');
ok(frames[0].score === undefined, 'input not mutated');
ok(C.rankFrames([]).length === 0, 'empty rank');

// wrapTitle CJK width + truncation
ok(C.wrapTitle('大学物理实验报告怎么写才不扣分', 8, 3).length >= 2, 'cjk wraps');
ok(C.wrapTitle('hello world this is a long title here', 10, 2).length === 2, 'latin wraps to max lines');
assert.deepStrictEqual(C.wrapTitle('  ', 10, 2), []); n++;
ok(C.wrapTitle('一二三四五六七八九十甲乙丙丁戊己庚辛', 4, 1)[0].endsWith('…'), 'truncation ellipsis');

// exportSize
let s = C.exportSize('16:9', 1, 1920, 1080); ok(s.w === 1920 && s.h === 1080, 'preset size');
s = C.exportSize('9:16', 1, 1920, 1080); ok(s.h > s.w, 'vertical preset');
s = C.exportSize('16:9', 1, 320, 180); ok(s.w <= 640 && s.h <= 360, 'no crazy upscale from small crop');
ok(C.exportSize('bogus', 1).w > 0, 'unknown ratio falls back');

// safeArea + filename
const sa = C.safeArea(1000, 500); ok(sa.x === 60 && sa.w === 880, 'safe area margins');
ok(C.coverFileName('我的视频.mp4', 65.2, '16:9', 'jpg') === '我的视频_封面_01m05s2_16x9.jpg', 'filename');
ok(!/[\\/:*?"<>|]/.test(C.coverFileName('a/b:c', 0, '1:1', 'png')), 'illegal chars stripped');

// fuzz: crop always inside, ratio approx
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let i = 0; i < 300; i++) {
  const vw = 100 + rnd() * 3800, vh = 100 + rnd() * 3800, ratio = 0.3 + rnd() * 3;
  const c = C.cropRect(vw, vh, ratio, rnd(), rnd(), 1 + rnd() * 3);
  assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= vw + 1 && c.y + c.h <= vh + 1, 'fuzz crop inside');
  assert.ok(Math.abs(c.w / c.h - ratio) / ratio < 0.02 || Math.min(c.w, c.h) < 80, 'fuzz crop ratio');
  n += 2;
}
console.log('core tests passed:', n, 'assertions');
