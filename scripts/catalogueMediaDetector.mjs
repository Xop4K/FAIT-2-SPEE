import fs from 'node:fs';
import path from 'node:path';

export const EXPECTED_CATALOGUE_MEDIA_COUNT = 1324;
export const IMAGE_MEDIA_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
export const VIDEO_MEDIA_EXT_REGEX = /\.gif$/i;

export function countRealMediaFiles(dirPath, extRegex) {
  if (!dirPath || !fs.existsSync(dirPath)) return 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    let count = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const name = entry.name;
      if (name.startsWith('.') || name.toLowerCase() === 'readme.md') continue;
      if (!extRegex.test(name)) continue;
      const stat = fs.statSync(path.join(dirPath, name));
      if (stat.size > 0) {
        count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

export function detectLocalCatalogueMedia(rootDir = process.cwd()) {
  const baseDir = path.join(rootDir, 'public', 'assets', 'catalogue');
  const imagesDir = path.join(baseDir, 'images');
  const videosDir = path.join(baseDir, 'videos');
  const imageCount = countRealMediaFiles(imagesDir, IMAGE_MEDIA_EXT_REGEX);
  const videoCount = countRealMediaFiles(videosDir, VIDEO_MEDIA_EXT_REGEX);
  const hasLocalMedia = imageCount > 0 && videoCount > 0;
  const isComplete =
    imageCount >= EXPECTED_CATALOGUE_MEDIA_COUNT &&
    videoCount >= EXPECTED_CATALOGUE_MEDIA_COUNT;

  return {
    hasLocalMedia,
    isComplete,
    imageCount,
    videoCount,
    imagesDir,
    videosDir,
  };
}
