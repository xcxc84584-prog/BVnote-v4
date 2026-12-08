#!/usr/bin/env bash
set -euo pipefail
node test-support/workspace-browser-smoke.mjs
node test-support/table-directory-browser-smoke.mjs
node test-support/document-editor-browser-smoke.mjs
