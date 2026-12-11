import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectLocalCatalogueMedia,
  EXPECTED_CATALOGUE_MEDIA_COUNT,
} from './catalogueMediaDetector.mjs';

const CATALOGUE_REPO_URL = 'https://github.com/Xop4K/FAIT-2-SPEE_CATALOGUE.git';

const rootDir = process.cwd();
const targetDir = path.join(rootDir, 'public', 'assets', 'catalogue');
const targetImages = path.join(targetDir, 'images');
const targetVideos = path.join(targetDir, 'videos');

const args = new Set(process.argv.slice(2));
const shouldFetch = args.has('--fetch');
const requireMedia = args.has('--require-media');

fs.mkdirSync(targetImages, { recursive: true });
fs.mkdirSync(targetVideos, { recursive: true });

if (shouldFetch) {
  const tempDir = path.join(rootDir, '.catalogue-tmp');
  fs.rmSync(tempDir, { recursive: true, force: true });
  try {
    console.log(`Clonage léger depuis ${CATALOGUE_REPO_URL}...`);
    execFileSync('git', ['clone', '--depth', '1', CATALOGUE_REPO_URL, tempDir], {
      stdio: 'inherit',
    });
    const srcImages = path.join(tempDir, 'images');
    const srcVideos = path.join(tempDir, 'videos');
    if (fs.existsSync(srcImages)) {
      fs.cpSync(srcImages, targetImages, { recursive: true, force: true });
    }
    if (fs.existsSync(srcVideos)) {
      fs.cpSync(srcVideos, targetVideos, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const { imageCount, videoCount, isComplete } = detectLocalCatalogueMedia(rootDir);

if (imageCount === 0 && videoCount === 0) {
  console.log(
    'Dossiers prêts : public/assets/catalogue/images/ et public/assets/catalogue/videos/ (aucun média réel détecté — mode distant actif).',
  );
} else {
  console.log(
    `Médias locaux réels détectés dans public/assets/catalogue/ : ${imageCount} image(s), ${videoCount} GIF(s).`,
  );
}

if (requireMedia && !isComplete) {
  console.error(
    `Médias catalogue incomplets : attendu ${EXPECTED_CATALOGUE_MEDIA_COUNT} images et ${EXPECTED_CATALOGUE_MEDIA_COUNT} GIFs (reçu ${imageCount} images, ${videoCount} GIFs).`,
  );
  process.exit(1);
}
