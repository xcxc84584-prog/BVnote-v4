#!/usr/bin/env bash
set -euo pipefail
node --test test/document-color.test.js test/document-preview-fix.test.js test/markdown-math.test.js test/markdown-viewer.test.js test/pdf-fit.test.js test/pdf-gestures.test.js test/pdf-palette.test.js test/pdf-viewer.test.js test/text-piece-document.test.js test/text-row-window.test.js
node test-support/document-editor-browser-smoke.mjs
node test-support/workspace-browser-smoke.mjs
