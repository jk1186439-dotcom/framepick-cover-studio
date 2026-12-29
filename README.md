# FramePick · 封面帧工坊

**Stop scrubbing frame by frame. FramePick extracts candidate frames from your video locally, ranks them by sharpness + exposure, and lets you design a cover in any platform ratio — no upload, no signup, works offline.**

![FramePick illustration (fictional demo data, not a screenshot)](assets/preview.png)

▶ **Try it:** https://jk1186439-dotcom.github.io/framepick-cover-studio/

## Features
- **Auto frame ranking** — evenly sampled frames scored by Laplacian-variance sharpness with dark/blown-out penalties; blurry and transition-black frames sink to the back
- **Fine pick** — re-sample 12 frames within ±2s of the selected moment
- **Cover ratios** — 16:9 / 4:3 / 3:4 / 1:1 / 9:16 with drag-to-focus, zoom, and a title safe-area guide
- **Title layout** — CJK-aware wrapping, gradient / stroke / block styles, top/center/bottom, subtitle
- **Enhance & export** — brightness/contrast/saturation boost, PNG/JPG export, copy-to-clipboard, or the raw full frame
- **Private by design** — everything runs in your browser; refresh clears it. PWA offline support. Zero dependencies
- Built-in fictional demo so you can try the ranking without a video at hand

## Run locally
```bash
python3 -m http.server 8000   # then open http://localhost:8000
node tests/core.test.js       # core logic tests
```

## Notes & limits
- Only formats your browser can play (MP4/WebM usually; MOV depends on browser). Frames are captured up to 1920px wide.
- Sharpness score is relative within one batch — it finds the best frame of *this* video, not an absolute quality grade.
- 中文说明见 [README.zh-CN.md](README.zh-CN.md)

MIT License. Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
