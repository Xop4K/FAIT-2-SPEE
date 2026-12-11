import path from 'path';
import { defineConfig } from 'vitest/config';
import { detectLocalCatalogueMedia } from './scripts/catalogueMediaDetector.mjs';

const localMedia = detectLocalCatalogueMedia(import.meta.dirname);
process.env.VITE_HAS_LOCAL_CATALOGUE_MEDIA = localMedia.hasLocalMedia ? 'true' : 'false';

export default defineConfig({
  define: {
    __HAS_LOCAL_CATALOGUE_MEDIA__: JSON.stringify(localMedia.hasLocalMedia),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
});
