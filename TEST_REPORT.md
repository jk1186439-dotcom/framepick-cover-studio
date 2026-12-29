# Test Report — FramePick 1.0.0 (2026-12-29)
- Core logic: `node tests/core.test.js` — 631 assertions passed (time format, sampling, crop geometry + 300-case fuzz, sharpness on synthetic buffers, exposure, ranking incl. dark-frame penalty and no-mutation, CJK title wrap/truncation, export sizes, filename sanitising).
- Syntax: `node --check app.js core.js` passed. DOM contract: every `$('id')` in app.js exists in index.html.
- Local HTTP: index/styles/app/core/manifest/sw/icon/preview all 200. Zero external requests (only a GitHub footer link).
- Not verified (no headless browser in this environment): real video decoding/seek capture, multi-width screenshots, touch drag, clipboard write, PWA install, Lighthouse. Demo frames are program-generated fictional scenes, labelled as such; preview.png is an illustration, not a screenshot.
