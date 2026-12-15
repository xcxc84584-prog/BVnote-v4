// User-facing export names only; never change stored or synchronized file names.
export const DOWNLOAD_ORIGIN_SUFFIX = "（FromClusterNote）";

export function downloadFilename(name) {
  const filename = String(name || "download");
  const compound = filename.match(/\.tar\.(?:gz|bz2|xz|zst)$/i);
  const dot = compound && compound.index > 0 ? compound.index : filename.lastIndexOf(".");
  const split = dot > 0 && dot < filename.length - 1 ? dot : filename.length;
  const stem = filename.slice(0, split);
  return stem.endsWith(DOWNLOAD_ORIGIN_SUFFIX)
    ? filename
    : stem + DOWNLOAD_ORIGIN_SUFFIX + filename.slice(split);
}
