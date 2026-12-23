import catalogueI18nRaw from '../data/catalogue_i18n.json';
import { EXERCICES_BY_ID } from '../data/catalog';
import type { ExerciceCatalogItem } from '../types/workout';
import {
  getLocalizedCategory,
  getLocalizedEquipment,
  getLocalizedMuscle,
} from './taxonomy';
import type { AppLanguage } from './types';

interface CatalogueI18nBundle {
  v: number;
  namesFr: Record<string, string>;
  stepsEn: string[];
  stepMap: Record<string, number[]>;
}

const CATALOGUE_I18N = catalogueI18nRaw as CatalogueI18nBundle;

export interface ExerciseNameCarrier {
  id: number;
  nom: string;
  instructionsFr?: string[];
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolveExercise(
  exOrId: number | ExerciseNameCarrier | ExerciceCatalogItem | undefined | null,
): ExerciseNameCarrier | undefined {
  if (exOrId === null || exOrId === undefined) return undefined;
  if (typeof exOrId === 'number') {
    return EXERCICES_BY_ID.get(exOrId);
  }
  return exOrId;
}

/**
 * Returns the localized display name of an exercise without ever mutating
 * its canonical English `nom` field or numeric ID.
 */
export function getLocalizedExerciseName(
  exOrId: number | ExerciseNameCarrier | ExerciceCatalogItem | undefined | null,
  lang: AppLanguage,
): string {
  const ex = resolveExercise(exOrId);
  if (!ex) return '';
  if (lang === 'en') return ex.nom;
  const fr = CATALOGUE_I18N.namesFr[String(ex.id)];
  return fr && fr.trim().length > 0 ? fr : ex.nom;
}

/**
 * Returns the localized execution instructions for an exercise.
 * Canonical French steps live on `ex.instructionsFr`; English steps come
 * from the deduplicated offline bundle indexed strictly by exercise ID.
 */
export function getLocalizedExerciseInstructions(
  exOrId: number | ExerciseNameCarrier | ExerciceCatalogItem | undefined | null,
  lang: AppLanguage,
): string[] {
  const ex = resolveExercise(exOrId);
  if (!ex) return [];
  const fallbackFr =
    ex.instructionsFr ?? EXERCICES_BY_ID.get(ex.id)?.instructionsFr ?? [];
  if (lang === 'fr') return fallbackFr;

  const indices = CATALOGUE_I18N.stepMap[String(ex.id)];
  if (!indices || indices.length === 0) return fallbackFr;

  const enSteps = indices
    .map((idx) => CATALOGUE_I18N.stepsEn[idx])
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
  return enSteps.length > 0 ? enSteps : fallbackFr;
}

/**
 * Returns the French name directly from the translation bundle by ID (used by
 * tests and bilingual search).
 */
export function getFrenchExerciseNameById(id: number): string | undefined {
  return CATALOGUE_I18N.namesFr[String(id)];
}

/**
 * Bilingual search helper: searches BOTH English and French exercise names,
 * plus localized and canonical category, equipment, and muscle labels.
 * Accents and casing are ignored so users can type seamlessly in either language.
 */
export function matchesExerciseSearch(
  ex: ExerciceCatalogItem,
  rawQuery: string,
  _lang?: AppLanguage,
): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const frName = CATALOGUE_I18N.namesFr[String(ex.id)] ?? '';
  const muscleNames = (ex.muscles ?? []).map((m) => m.muscle);
  const frSteps = (ex.instructionsFr ?? []).join(' ');
  const enStepIndices = CATALOGUE_I18N.stepMap[String(ex.id)] ?? [];
  const enSteps = enStepIndices
    .map((idx) => CATALOGUE_I18N.stepsEn[idx] ?? '')
    .join(' ');
  const haystackParts: string[] = [
    ex.nom,
    frName,
    ex.categorie ?? '',
    ex.categorie ? getLocalizedCategory(ex.categorie, 'en') : '',
    ex.materiel,
    getLocalizedEquipment(ex.materiel, 'en'),
    ...muscleNames,
    ...muscleNames.map((m) => getLocalizedMuscle(m, 'en')),
    frSteps,
    enSteps,
  ];

  const haystack = normalizeSearchText(haystackParts.join(' '));
  return tokens.every((tok) => haystack.includes(tok));
}

export function getCatalogueI18nStats(): {
  namesCount: number;
  uniqueStepsEnCount: number;
  stepMapsCount: number;
} {
  return {
    namesCount: Object.keys(CATALOGUE_I18N.namesFr).length,
    uniqueStepsEnCount: CATALOGUE_I18N.stepsEn.length,
    stepMapsCount: Object.keys(CATALOGUE_I18N.stepMap).length,
  };
}
