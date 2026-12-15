import test from "node:test";
import assert from "node:assert/strict";
import {downloadFilename} from "../download-filename.js";

test("Cluster Note download filenames preserve extensions and avoid duplicate origin marks", () => {
  const cases = [
    ["筆記.md", "筆記（FromClusterNote）.md"],
    ["report.pdf", "report（FromClusterNote）.pdf"],
    ["photo.JPG", "photo（FromClusterNote）.JPG"],
    ["chat.zip", "chat（FromClusterNote）.zip"],
    ["report.v2.txt", "report.v2（FromClusterNote）.txt"],
    ["archive.tar.gz", "archive（FromClusterNote）.tar.gz"],
    ["README", "README（FromClusterNote）"],
    [".env", ".env（FromClusterNote）"],
    ["", "download（FromClusterNote）"],
    ["file（FromClusterNote）.md", "file（FromClusterNote）.md"],
    ["README（FromClusterNote）", "README（FromClusterNote）"],
  ];
  for (const [input, expected] of cases) {
    assert.equal(downloadFilename(input), expected);
    assert.equal(downloadFilename(expected), expected);
  }
});
