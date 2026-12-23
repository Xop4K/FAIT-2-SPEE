import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogueView } from '../src/components/CatalogueView';
import { ExerciseMedia, buildOrderedMediaCandidates } from '../src/components/ExerciseMedia';
import { ExercisePickerModal } from '../src/components/ExercisePickerModal';
import {
  CATALOGUE_MEDIA_BASE_URL,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  HAS_LOCAL_CATALOGUE_MEDIA,
  resolveCatalogueMediaUrls,
} from '../src/data/catalog';
import catalogueFullRaw from '../src/data/catalogue_full.json';
import {
  isAllowedImageContentType,
  matchCachedMediaUrl,
  precacheProgrammeMedia,
} from '../src/services/mediaCache';
import { I18nProvider } from '../src/i18n';
import { detectLocalCatalogueMedia } from '../scripts/catalogueMediaDetector.mjs';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCREENSHOT_EXERCISES = [
  {
    id: 10001,
    nom: '3/4 Sit-Up',
    im: 'images/0001-2gPfomN.jpg',
    gf: 'videos/0001-2gPfomN.gif',
  },
  {
    id: 10002,
    nom: '45° Side Bend',
    im: 'images/0002-Hy9D21L.jpg',
    gf: 'videos/0002-Hy9D21L.gif',
  },
  {
    id: 10003,
    nom: 'Air Bike',
    im: 'images/0003-1ZFqTDN.jpg',
    gf: 'videos/0003-1ZFqTDN.gif',
  },
  {
    id: 11512,
    nom: 'All Fours Squad Stretch',
    im: 'images/1512-qBcKorM.jpg',
    gf: 'videos/1512-qBcKorM.gif',
  },
  {
    id: 10006,
    nom: 'Alternate Heel Touchers',
    im: 'images/0006-qaZVsGk.jpg',
    gf: 'videos/0006-qaZVsGk.gif',
  },
  {
    id: 10007,
    nom: 'Alternate Lateral Pulldown',
    im: 'images/0007-4IKbhHV.jpg',
    gf: 'videos/0007-4IKbhHV.gif',
  },
] as const;

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountElement(element: ReturnType<typeof createElement>): HTMLDivElement {
  mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  act(() => {
    mountedRoot!.render(element);
  });
  return mountedContainer;
}

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer && mountedContainer.parentNode) {
    mountedContainer.parentNode.removeChild(mountedContainer);
    mountedContainer = null;
  }
  vi.restoreAllMocks();
});

describe('Détection réelle des médias locaux & chargement hybride Web / APK Android', () => {
  it('ne considère jamais des dossiers contenant uniquement .gitkeep / README / fichiers vides comme des médias locaux', () => {
    // Workspace réel (public/assets/catalogue ne contient que .gitkeep)
    const workspaceStatus = detectLocalCatalogueMedia(process.cwd());
    expect(workspaceStatus.hasLocalMedia).toBe(false);
    expect(workspaceStatus.isComplete).toBe(false);
    expect(workspaceStatus.imageCount).toBe(0);
    expect(workspaceStatus.videoCount).toBe(0);
    expect(HAS_LOCAL_CATALOGUE_MEDIA).toBe(false);

    // Répertoire temporaire avec .gitkeep, README.md et stubs vides (0 octet)
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fait2spee-media-detect-'));
    try {
      const imgs = path.join(tmpRoot, 'public', 'assets', 'catalogue', 'images');
      const vids = path.join(tmpRoot, 'public', 'assets', 'catalogue', 'videos');
      fs.mkdirSync(imgs, { recursive: true });
      fs.mkdirSync(vids, { recursive: true });
      fs.writeFileSync(path.join(imgs, '.gitkeep'), '');
      fs.writeFileSync(path.join(imgs, 'README.md'), 'info');
      fs.writeFileSync(path.join(imgs, 'empty.jpg'), '');
      fs.writeFileSync(path.join(vids, '.gitkeep'), '');
      fs.writeFileSync(path.join(vids, 'empty.gif'), '');

      const emptyStubStatus = detectLocalCatalogueMedia(tmpRoot);
      expect(emptyStubStatus.hasLocalMedia).toBe(false);
      expect(emptyStubStatus.imageCount).toBe(0);
      expect(emptyStubStatus.videoCount).toBe(0);

      // Ajout d'un vrai JPG + vrai GIF non vides -> hasLocalMedia = true
      fs.writeFileSync(path.join(imgs, '0001-2gPfomN.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
      fs.writeFileSync(path.join(vids, '0001-2gPfomN.gif'), Buffer.from('GIF89a'));

      const realMediaStatus = detectLocalCatalogueMedia(tmpRoot);
      expect(realMediaStatus.hasLocalMedia).toBe(true);
      expect(realMediaStatus.isComplete).toBe(false);
      expect(realMediaStatus.imageCount).toBe(1);
      expect(realMediaStatus.videoCount).toBe(1);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('résout les URLs en mode Web (distant direct sans requête locale cassée) et en mode APK Android (local prioritaire + secours distant)', () => {
    const sample = SCREENSHOT_EXERCISES[0];

    const webMedia = resolveCatalogueMediaUrls(sample.im, sample.gf, false, './');
    expect(webMedia.previewImage).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${sample.im}`);
    expect(webMedia.illustration).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${sample.gf}`);
    expect(webMedia.previewFallbacks).toEqual([`${CATALOGUE_MEDIA_BASE_URL}/${sample.gf}`]);
    expect(webMedia.illustrationFallbacks).toEqual([`${CATALOGUE_MEDIA_BASE_URL}/${sample.im}`]);

    const apkMedia = resolveCatalogueMediaUrls(sample.im, sample.gf, true, './');
    expect(apkMedia.previewImage).toBe(`./assets/catalogue/${sample.im}`);
    expect(apkMedia.fallbackPreviewImage).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${sample.im}`);
    expect(apkMedia.previewFallbacks).toEqual([
      `${CATALOGUE_MEDIA_BASE_URL}/${sample.im}`,
      `./assets/catalogue/${sample.gf}`,
      `${CATALOGUE_MEDIA_BASE_URL}/${sample.gf}`,
    ]);
    expect(apkMedia.illustration).toBe(`./assets/catalogue/${sample.gf}`);
    expect(apkMedia.fallbackIllustration).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${sample.gf}`);
    expect(apkMedia.illustrationFallbacks).toEqual([
      `${CATALOGUE_MEDIA_BASE_URL}/${sample.gf}`,
      `./assets/catalogue/${sample.im}`,
      `${CATALOGUE_MEDIA_BASE_URL}/${sample.im}`,
    ]);
  });

  it('vérifie les 6 exercices visibles sur la capture et l’intégrité exacte des 1 324 IDs du catalogue', () => {
    const rawList = catalogueFullRaw as Array<{ id: number; n: string; im: string; gf: string }>;
    expect(rawList).toHaveLength(1324);
    expect(EXERCICES_CATALOG).toHaveLength(1324);
    expect(EXERCICES_CATALOG.map((e) => e.id)).toEqual(rawList.map((e) => e.id));

    for (const target of SCREENSHOT_EXERCISES) {
      const item = EXERCICES_BY_ID.get(target.id);
      expect(item).toBeDefined();
      expect(item!.nom).toBe(target.nom);
      expect(item!.previewImage).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${target.im}`);
      expect(item!.illustration).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${target.gf}`);
    }
  });
});

describe('ExerciseMedia & UI : vignettes JPG, GIF animés et cascade de secours multi-sources', () => {
  it('construit une liste de candidats dédupliquée et sécurisée', () => {
    const list = buildOrderedMediaCandidates(
      './assets/catalogue/images/0001-2gPfomN.jpg',
      [
        'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/images/0001-2gPfomN.jpg',
        'javascript:alert(1)',
        'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/images/0001-2gPfomN.jpg',
        './assets/catalogue/videos/0001-2gPfomN.gif',
      ],
      'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/videos/0001-2gPfomN.gif',
    );
    expect(list).toEqual([
      './assets/catalogue/images/0001-2gPfomN.jpg',
      'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/images/0001-2gPfomN.jpg',
      './assets/catalogue/videos/0001-2gPfomN.gif',
      'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/videos/0001-2gPfomN.gif',
    ]);
  });

  it('passe en cascade sur chaque source de secours en cas d’erreur avant d’afficher l’icône haltère', () => {
    const container = mountElement(
      createElement(ExerciseMedia, {
        src: './assets/catalogue/images/missing.jpg',
        fallbackSources: [
          'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/images/0001-2gPfomN.jpg',
          'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/videos/0001-2gPfomN.gif',
        ],
        alt: '3/4 Sit-Up',
      }),
    );

    const img1 = container.querySelector('img');
    expect(img1).not.toBeNull();
    expect(img1!.getAttribute('src')).toBe('./assets/catalogue/images/missing.jpg');
    expect(img1!.getAttribute('loading')).toBe('eager');

    act(() => {
      img1!.dispatchEvent(new Event('error'));
    });

    const img2 = container.querySelector('img');
    expect(img2).not.toBeNull();
    expect(img2!.getAttribute('src')).toBe(
      'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/images/0001-2gPfomN.jpg',
    );

    act(() => {
      img2!.dispatchEvent(new Event('error'));
    });

    const img3 = container.querySelector('img');
    expect(img3).not.toBeNull();
    expect(img3!.getAttribute('src')).toBe(
      'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/videos/0001-2gPfomN.gif',
    );

    act(() => {
      img3!.dispatchEvent(new Event('error'));
    });

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.textContent).toContain('3/4 Sit-Up');
  });

  it('affiche les vignettes JPG dans « Choisir un exercice » et les GIF animés dans la fiche détail du Catalogue', () => {
    const pickerRoot = mountElement(
      createElement(I18nProvider, {
        lang: 'en',
        onChangeLanguage: () => undefined,
        children: createElement(ExercisePickerModal, {
          onSelect: () => undefined,
          onClose: () => undefined,
        }),
      }),
    );

    for (const target of SCREENSHOT_EXERCISES) {
      const img = pickerRoot.querySelector(`img[alt="${target.nom}"]`);
      expect(img, `Vignette manquante dans Choisir un exercice pour ${target.nom}`).not.toBeNull();
      expect(img!.getAttribute('src')).toBe(`${CATALOGUE_MEDIA_BASE_URL}/${target.im}`);
    }

    // Ré-affiche CatalogueView et ouvre la fiche détail de 3/4 Sit-Up -> doit afficher le GIF animé
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;

    const catalogueRoot = mountElement(
      createElement(I18nProvider, {
        lang: 'en',
        onChangeLanguage: () => undefined,
        children: createElement(CatalogueView, {
          programmes: [],
          onAddExerciseToProgramme: () => undefined,
        }),
      }),
    );

    const firstCardImg = catalogueRoot.querySelector('img[alt="3/4 Sit-Up"]');
    expect(firstCardImg).not.toBeNull();
    expect(firstCardImg!.getAttribute('src')).toBe(
      `${CATALOGUE_MEDIA_BASE_URL}/${SCREENSHOT_EXERCISES[0].im}`,
    );

    const cardButton = firstCardImg!.closest('button');
    expect(cardButton).not.toBeNull();
    act(() => {
      cardButton!.click();
    });

    const detailDialog = catalogueRoot.querySelector('[role="dialog"][aria-label="3/4 Sit-Up"]');
    expect(detailDialog).not.toBeNull();
    const detailGif = detailDialog!.querySelector('img[alt="3/4 Sit-Up"]');
    expect(detailGif).not.toBeNull();
    expect(detailGif!.getAttribute('src')).toBe(
      `${CATALOGUE_MEDIA_BASE_URL}/${SCREENSHOT_EXERCISES[0].gf}`,
    );
  });
});

describe('Service Worker, mediaCache anti-HTML et workflow APK Android', () => {
  it('rejette les réponses HTML SPA fallback dans mediaCache et supprime les entrées empoisonnées', async () => {
    expect(isAllowedImageContentType('image/jpeg')).toBe(true);
    expect(isAllowedImageContentType('image/gif')).toBe(true);
    expect(isAllowedImageContentType('text/html; charset=utf-8')).toBe(false);

    const store = new Map<string, Response>();
    const fakeCache = {
      match: async (req: RequestInfo | URL) => store.get(String(req)) ?? undefined,
      put: async (req: RequestInfo | URL, res: Response) => {
        store.set(String(req), res);
      },
      delete: async (req: RequestInfo | URL) => store.delete(String(req)),
    };

    const originalCaches = window.caches;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalFetch = globalThis.fetch;

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: async () => fakeCache,
        delete: async () => true,
      },
    });
    URL.createObjectURL = () => 'blob:mock-media';

    try {
      // Cache corrompu contenant du HTML -> doit être purgé automatiquement
      store.set(
        './assets/catalogue/videos/0001-2gPfomN.gif',
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      );
      const poisonedHit = await matchCachedMediaUrl('./assets/catalogue/videos/0001-2gPfomN.gif');
      expect(poisonedHit).toBeNull();
      expect(store.has('./assets/catalogue/videos/0001-2gPfomN.gif')).toBe(false);

      // precacheProgrammeMedia : primaire renvoie HTML 200, secours renvoie image/gif valide
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('./assets/')) {
          return new Response('<!doctype html><html>fallback</html>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          });
        }
        return new Response(new Uint8Array([71, 73, 70, 56, 57, 97]), {
          status: 200,
          headers: { 'content-type': 'image/gif' },
        });
      }) as typeof fetch;

      const res = await precacheProgrammeMedia([
        {
          primary: './assets/catalogue/videos/0001-2gPfomN.gif',
          fallbacks: [
            'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main/videos/0001-2gPfomN.gif',
          ],
        },
      ]);

      expect(res).toEqual({ succeeded: 1, failed: 0, total: 1 });
      const cachedUrl = await matchCachedMediaUrl('./assets/catalogue/videos/0001-2gPfomN.gif');
      expect(cachedUrl).toBe('blob:mock-media');
    } finally {
      Object.defineProperty(window, 'caches', { configurable: true, value: originalCaches });
      URL.createObjectURL = originalCreateObjectURL;
      globalThis.fetch = originalFetch;
    }
  });

  it('vérifie la configuration du Service Worker (v2, Network-First, blocage HTML média), main.tsx et android-apk.yml', () => {
    const root = process.cwd();
    const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
    expect(sw).toContain("const APP_CACHE_NAME = 'fait2spee-app-v3'");
    expect(sw).toContain('isCatalogueMediaPath');
    expect(sw).toContain('isHtmlResponse');
    expect(sw).toContain('isImageResponse');
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain('Catalogue media unavailable');

    const mainTsx = fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8');
    expect(mainTsx).toContain('import.meta.env.PROD && !isCapacitorNative');
    expect(mainTsx).toContain('getRegistrations()');
    expect(mainTsx).toContain("fait2spee-app-");

    const androidWorkflow = fs.readFileSync(
      path.join(root, '.github/workflows/android-apk.yml'),
      'utf8',
    );
    expect(androidWorkflow).toContain('Xop4K/FAIT-2-SPEE_CATALOGUE');
    expect(androidWorkflow).toContain('npm run sync:catalogue -- --require-media');
    expect(androidWorkflow).toContain('npm run build');
    expect(androidWorkflow).toContain('npx cap sync android');
  });
});
