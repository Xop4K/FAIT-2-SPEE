import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const targetDir = path.join(rootDir, 'public', 'assets', 'catalogue');
const targetImages = path.join(targetDir, 'images');
const targetVideos = path.join(targetDir, 'videos');

fs.mkdirSync(targetImages, { recursive: true });
fs.mkdirSync(targetVideos, { recursive: true });

const countMediaFiles = (dir) =>
  fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith('.') && name.toLowerCase() !== 'readme.md').length;

const imgCount = countMediaFiles(targetImages);
const vidCount = countMediaFiles(targetVideos);

if (imgCount === 0 && vidCount === 0) {
  console.log(
    'Dossiers prêts : public/assets/catalogue/images/ et public/assets/catalogue/videos/ (aucun média déposé pour le moment).',
  );
} else {
  console.log(
    `Médias locaux détectés dans public/assets/catalogue/ : ${imgCount} image(s), ${vidCount} vidéo(s)/GIF(s).`,
  );
}
