import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import catalogueFullRaw from '../src/data/catalogue_full.json';
import catalogueI18nRaw from '../src/data/catalogue_i18n.json';
import { EXERCICES_BY_ID, EXERCICES_CATALOG } from '../src/data/catalog';
import { NON_MEDICAL_SAFETY_DISCLAIMER } from '../src/services/safetyFilter';
import { validateAndSanitizeDatabase } from '../src/services/storage';
import { fr } from '../src/i18n/fr';
import { en } from '../src/i18n/en';
import {
  getCatalogueI18nStats,
  getFrenchExerciseNameById,
  getLocalizedExerciseInstructions,
  getLocalizedExerciseName,
  matchesExerciseSearch,
} from '../src/i18n/exercise';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  resolveInitialLanguage,
} from '../src/i18n';
import { localizeServiceMessage } from '../src/i18n/serviceMessages';

interface RawCatalogueEntry {
  id: number;
  n: string;
  c: string;
  eq: string;
  ms: unknown;
  im?: string;
  gf?: string;
  st?: string[];
}

interface CatalogueI18nBundle {
  v: number;
  namesFr: Record<string, string>;
  stepsEn: string[];
  stepMap: Record<string, number[]>;
}

const catalogueFull = catalogueFullRaw as RawCatalogueEntry[];
const catalogueI18n = catalogueI18nRaw as CatalogueI18nBundle;

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, val] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of collectLeafKeys(val as Record<string, unknown>, path)) {
        out.set(k, v);
      }
    } else if (typeof val === 'string') {
      out.set(path, val);
    }
  }
  return out;
}

describe('i18n dictionary parity', () => {
  it('has exact 1:1 leaf key parity between fr.ts and en.ts with no empty strings', () => {
    const frLeaves = collectLeafKeys(fr as unknown as Record<string, unknown>);
    const enLeaves = collectLeafKeys(en as unknown as Record<string, unknown>);

    const missingInEn = [...frLeaves.keys()].filter((k) => !enLeaves.has(k));
    const missingInFr = [...enLeaves.keys()].filter((k) => !frLeaves.has(k));
    const emptyInFr = [...frLeaves.entries()].filter(([, v]) => v.trim().length === 0).map(([k]) => k);
    const emptyInEn = [...enLeaves.entries()].filter(([, v]) => v.trim().length === 0).map(([k]) => k);

    expect(missingInEn).toEqual([]);
    expect(missingInFr).toEqual([]);
    expect(emptyInFr).toEqual([]);
    expect(emptyInEn).toEqual([]);
  });
});

describe('catalogue_i18n coverage & integrity', () => {
  it('covers all 1,324 canonical exercises with unique IDs and non-empty FR/EN names & steps', () => {
    expect(catalogueFull.length).toBe(1324);
    expect(EXERCICES_CATALOG.length).toBe(1324);

    const seenIds = new Set<number>();
    for (const raw of catalogueFull) {
      expect(seenIds.has(raw.id)).toBe(false);
      seenIds.add(raw.id);

      // Canonical fields untouched & valid
      expect(raw.n.trim().length).toBeGreaterThan(0);
      expect(raw.c.trim().length).toBeGreaterThan(0);
      expect(raw.eq.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(raw.st)).toBe(true);
      expect((raw.st ?? []).length).toBeGreaterThan(0);

      // Independent translation lookup by ID
      const frName = getFrenchExerciseNameById(raw.id);
      expect(frName && frName.trim().length > 0).toBe(true);

      const enName = getLocalizedExerciseName(raw.id, 'en');
      expect(enName).toBe(raw.n);
      expect(getLocalizedExerciseName(raw.id, 'fr')).toBe(frName);

      const frSteps = getLocalizedExerciseInstructions(raw.id, 'fr');
      const enSteps = getLocalizedExerciseInstructions(raw.id, 'en');
      expect(frSteps.length).toBeGreaterThan(0);
      expect(enSteps.length).toBe(frSteps.length);
      for (const s of enSteps) {
        expect(s.trim().length).toBeGreaterThan(0);
      }
    }

    const stats = getCatalogueI18nStats();
    expect(stats.namesCount).toBe(1324);
    expect(stats.stepMapsCount).toBe(1324);
    expect(stats.uniqueStepsEnCount).toBeGreaterThan(4000);
  });

  it('has valid stepMap indices and no leftover French accents or elisions in stepsEn', () => {
    const frenchAccentsRx = /[àâäçéèêëîïôöùûüÿœæ]/i;
    const frenchElisionRx = /(?<![\p{L}])[ldjnmstcq]'[a-zàâäçéèêëîïôöùûü]/iu;

    const badAccents: string[] = [];
    const badElisions: string[] = [];

    for (let i = 0; i < catalogueI18n.stepsEn.length; i++) {
      const step = catalogueI18n.stepsEn[i];
      if (frenchAccentsRx.test(step)) badAccents.push(`[${i}] ${step}`);
      if (frenchElisionRx.test(step)) badElisions.push(`[${i}] ${step}`);
    }

    expect(badAccents).toEqual([]);
    expect(badElisions).toEqual([]);

    for (const [idStr, indices] of Object.entries(catalogueI18n.stepMap)) {
      expect(EXERCICES_BY_ID.has(Number(idStr))).toBe(true);
      expect(indices.length).toBeGreaterThan(0);
      for (const idx of indices) {
        expect(Number.isInteger(idx)).toBe(true);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(catalogueI18n.stepsEn.length);
      }
    }
  });
});

describe('bilingual exercise search', () => {
  it('finds exercises by both English and French names, muscles, equipment, and categories', () => {
    const bench = EXERCICES_CATALOG.find((ex) =>
      ex.nom.toLowerCase().includes('bench press'),
    );
    expect(bench).toBeDefined();
    expect(matchesExerciseSearch(bench!, 'bench press', 'fr')).toBe(true);
    expect(matchesExerciseSearch(bench!, 'bench press', 'en')).toBe(true);

    const frName = getFrenchExerciseNameById(bench!.id)!;
    const frToken = frName.split(/\s+/).find((w) => w.length >= 5) ?? frName;
    expect(matchesExerciseSearch(bench!, frToken, 'en')).toBe(true);
    expect(matchesExerciseSearch(bench!, 'chest', 'fr')).toBe(true);
    expect(matchesExerciseSearch(bench!, 'pectoraux', 'en')).toBe(true);
  });
});

describe('language persistence, backward compatibility & priority', () => {
  const originalLocalStorage = globalThis.localStorage;
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: originalLocalStorage,
    });
  });

  it('defaults to fr for legacy saves without langue and sanitizes invalid langue values', () => {
    const legacy = validateAndSanitizeDatabase({
      preferences: { dureeReposDefaut: 90, sonFinRepos: true, objectifHebdo: 3 },
      programmes: [],
      seances: [],
    });
    expect(legacy.preferences.langue).toBeUndefined();

    const invalid = validateAndSanitizeDatabase({
      preferences: { dureeReposDefaut: 90, sonFinRepos: true, objectifHebdo: 3, langue: 'de' },
      programmes: [],
      seances: [],
    });
    expect(invalid.preferences.langue).toBeUndefined();

    const validEn = validateAndSanitizeDatabase({
      preferences: { dureeReposDefaut: 90, sonFinRepos: true, objectifHebdo: 3, langue: 'en' },
      programmes: [],
      seances: [],
    });
    expect(validEn.preferences.langue).toBe('en');
  });

  it('enforces priority: db.preferences.langue > localStorage > default fr', () => {
    expect(DEFAULT_LANGUAGE).toBe('fr');
    expect(resolveInitialLanguage(undefined)).toBe('fr');

    store.set(LANGUAGE_STORAGE_KEY, 'en');
    expect(resolveInitialLanguage(undefined)).toBe('en');
    expect(resolveInitialLanguage('fr')).toBe('fr');

    store.set(LANGUAGE_STORAGE_KEY, 'fr');
    expect(resolveInitialLanguage('en')).toBe('en');
  });
});

describe('localizeServiceMessage', () => {
  it('is a strict no-op in French and translates key service messages in English', () => {
    const sampleFr = 'Effectue tes séances cette semaine pour débloquer ton bilan adaptatif.';
    expect(localizeServiceMessage(sampleFr, 'fr')).toBe(sampleFr);
    expect(localizeServiceMessage(sampleFr, 'en')).toBe(
      'Complete your workouts this week to unlock your adaptive review.',
    );

    expect(localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, 'fr')).toBe(
      NON_MEDICAL_SAFETY_DISCLAIMER,
    );
    expect(localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, 'en')).toContain(
      'Fitness guidance only',
    );

    expect(
      localizeServiceMessage('Jour 1 — Pectoraux & Épaules', 'en'),
    ).toBe('Day 1 — Chest & Shoulders');

    expect(
      localizeServiceMessage('Exclu automatiquement (Épaules) : Déconseillé avec Épaules sensibles', 'en'),
    ).toContain('Automatically excluded (Shoulders)');
  });
});
