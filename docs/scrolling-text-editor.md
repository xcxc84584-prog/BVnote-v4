# Scrolling TXT/MD editor
Reference: [VS Code piece tree](https://github.com/microsoft/vscode/tree/main/src/vs/editor/common/model/pieceTreeTextBuffer) (original-source slices plus replacement pieces, not imported wholesale).
- Shared editor mounts inside the existing viewer shell. No added persistent information bar. Save is available even without changes; successful save restores viewing and reading position.
- Initial bounded UTF-8 scan builds byte/line metadata; scrolling loads only the visible pieces and small overscan. Untouched bytes are reused on output; edited ranges preserve unaffected newline bytes and BOM. Dirty text is capped to prevent runaway memory use. Very long physical lines can span separate visual pieces. Native selections are bounded to each mounted textarea; cross-piece selection/undo is not yet unified. UTF-16 and invalid UTF-8 editing fail closed.
- Chat conversion preserves message identity, timestamp, role, pin, ordering and scroll anchor; original text becomes the bytes of a Markdown attachment.
- TSAC existing attachment and message mutations are gated until the server supports version-reconciled updates. Local storage writes use the existing file-handle/metadata APIs; HTTP events remain owned by existing cloud transport.
- GB-scale source reads are bounded but actual 1 GB editing, provider quota, atomic replacement durability and device performance require real-device testing.

- Markdown attachments larger than the configured rendering threshold use the existing bounded text viewer instead of materializing full rendered Markdown. Existing TSAC cloud mode hides unsupported in-place mutations rather than bypassing its transaction gate.

- Source scan reads each byte once (apart from BOM detection), with streaming UTF-8 validation; Fenwick sums provide logarithmic line/row prefix queries and updates. Browser smoke covers fixed footer, no-change save, editing after scroll and reading position restoration on both mobile and desktop.
