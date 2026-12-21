import type {
  ExerciceCatalogItem,
  FitnessGoal,
  FitnessLevel,
  UserProfile,
} from '../types/workout';
import type { MuscleVolumeSummary } from './volumeCalculator';

export type MuscleSizeCategory = 'grand' | 'petit' | 'specialise';

export type VolumeEvaluationStatus =
  | 'inatteignable_materiel'
  | 'deficit_critique'
  | 'couvert_indirectement'
  | 'sous_cible'
  | 'dans_cible'
  | 'au_dessus_cible'
  | 'surcharge_directe'
  | 'surcharge_effective';

export interface NormalizedPriorityEntry {
  muscle: string;
  rank: 1 | 2 | 3;
  source: string;
}

export interface MuscleTargetRange {
  muscle: string;
  categorieTaille: MuscleSizeCategory;
  estGroupePrincipalSuivi: boolean;
  minDirect: number;
  cibleMin: number;
  cibleRecommandee: number;
  cibleMax: number;
  maxDirect: number;
  maxEffectif: number;
  prioriteRang: 0 | 1 | 2 | 3;
  amortiParEnveloppe: boolean;
  atteignableMateriel: boolean;
  raisonContrainte?: string;
}

export interface WeeklyVolumeTargetsPlan {
  niveau: FitnessLevel;
  objectifPrincipal: FitnessGoal;
  objectifSecondaire: FitnessGoal | null;
  frequence: number;
  dureeMaxSeanceMin: number;
  prioritesBrutes: string[];
  prioritesNormalisees: NormalizedPriorityEntry[];
  amortisseurActif: boolean;
  amortisseurRaisons: string[];
  ciblesParMuscle: Record<string, MuscleTargetRange>;
  volumeTotalCibleMin: number;
  volumeTotalCibleRecommande: number;
  volumeTotalCibleMax: number;
}

export interface MuscleVolumeEvaluation {
  muscle: string;
  categorieTaille: MuscleSizeCategory;
  estGroupePrincipalSuivi: boolean;
  seriesDirectes: number;
  seriesIndirectes: number;
  seriesIndirectesPonderees: number;
  volumeEffectif: number;
  cible: MuscleTargetRange;
  statut: VolumeEvaluationStatus;
  atteignableMateriel: boolean;
  ecartCibleMin: number;
  ecartCibleMax: number;
  raisonContrainte?: string;
}

export interface MuscleVolumeProgress {
  muscle: string;
  seriesDirectes: number;
  seriesIndirectes: number;
  seriesIndirectesPonderees: number;
  volumeEffectif: number;
  cibleOperationnelle: number;
  manqueMinDirect: number;
  manqueCibleMin: number;
  manqueOperationnel: number;
  margeDirecte: number;
  margeEffective: number;
  atteignableMateriel: boolean;
}

interface BaseMuscleTarget {
  categorieTaille: MuscleSizeCategory;
  estGroupePrincipalSuivi: boolean;
  min: number;
  cibleMin: number;
  cibleMax: number;
  max: number;
  prioMax: number;
  maxEffectif: number;
}

/**
 * Référentiel de base calibré pour un profil intermédiaire, objectif prise de masse,
 * 4 séances/semaine, sans priorité musculaire.
 *
 * Conventions internes de programmation (repères d'orientation et garde-fous,
 * non présentés comme des constantes biologiques universelles).
 */
export const BASE_WEEKLY_TARGETS_4D_MASS_INTER: Record<string, BaseMuscleTarget> = {
  Dos: {
    categorieTaille: 'grand',
    estGroupePrincipalSuivi: true,
    min: 8,
    cibleMin: 12,
    cibleMax: 16,
    max: 20,
    prioMax: 22,
    maxEffectif: 24,
  },
  Pectoraux: {
    categorieTaille: 'grand',
    estGroupePrincipalSuivi: true,
    min: 6,
    cibleMin: 10,
    cibleMax: 14,
    max: 18,
    prioMax: 20,
    maxEffectif: 22,
  },
  Quadriceps: {
    categorieTaille: 'grand',
    estGroupePrincipalSuivi: true,
    min: 6,
    cibleMin: 10,
    cibleMax: 14,
    max: 18,
    prioMax: 20,
    maxEffectif: 22,
  },
  'Ischio-jambiers': {
    categorieTaille: 'grand',
    estGroupePrincipalSuivi: true,
    min: 6,
    cibleMin: 8,
    cibleMax: 12,
    max: 16,
    prioMax: 18,
    maxEffectif: 20,
  },
  Fessiers: {
    categorieTaille: 'grand',
    estGroupePrincipalSuivi: true,
    min: 4,
    cibleMin: 6,
    cibleMax: 10,
    max: 16,
    prioMax: 18,
    maxEffectif: 22,
  },
  Épaules: {
    categorieTaille: 'petit',
    estGroupePrincipalSuivi: true,
    min: 6,
    cibleMin: 8,
    cibleMax: 12,
    max: 16,
    prioMax: 18,
    maxEffectif: 20,
  },
  Biceps: {
    categorieTaille: 'petit',
    estGroupePrincipalSuivi: true,
    min: 4,
    cibleMin: 6,
    cibleMax: 10,
    max: 14,
    prioMax: 16,
    maxEffectif: 20,
  },
  Triceps: {
    categorieTaille: 'petit',
    estGroupePrincipalSuivi: true,
    min: 4,
    cibleMin: 6,
    cibleMax: 10,
    max: 14,
    prioMax: 16,
    maxEffectif: 20,
  },
  Abdominaux: {
    categorieTaille: 'petit',
    estGroupePrincipalSuivi: true,
    min: 4,
    cibleMin: 6,
    cibleMax: 9,
    max: 14,
    prioMax: 16,
    maxEffectif: 16,
  },
  Mollets: {
    categorieTaille: 'petit',
    estGroupePrincipalSuivi: true,
    min: 4,
    cibleMin: 6,
    cibleMax: 8,
    max: 14,
    prioMax: 16,
    maxEffectif: 16,
  },
  Trapèzes: {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 4,
    max: 8,
    prioMax: 12,
    maxEffectif: 12,
  },
  'Avant-bras': {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 4,
    max: 8,
    prioMax: 12,
    maxEffectif: 12,
  },
  Lombaires: {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 3,
    max: 6,
    prioMax: 8,
    maxEffectif: 10,
  },
  Adducteurs: {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 3,
    max: 6,
    prioMax: 8,
    maxEffectif: 10,
  },
  Rhomboïdes: {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 3,
    max: 6,
    prioMax: 8,
    maxEffectif: 10,
  },
  'Grand dentelé': {
    categorieTaille: 'specialise',
    estGroupePrincipalSuivi: false,
    min: 0,
    cibleMin: 0,
    cibleMax: 3,
    max: 6,
    prioMax: 8,
    maxEffectif: 10,
  },
};

export const TRACKED_PRIMARY_MUSCLES: ReadonlyArray<string> = Object.entries(
  BASE_WEEKLY_TARGETS_4D_MASS_INTER,
)
  .filter(([, cfg]) => cfg.estGroupePrincipalSuivi)
  .map(([muscle]) => muscle);

const LEVEL_MULTIPLIER: Record<FitnessLevel, number> = {
  debutant: 0.65,
  intermediaire: 1.0,
  avance: 1.25,
};

const GOAL_MULTIPLIER_BY_SIZE: Record<
  FitnessGoal,
  { grand: number; petit: number; specialise: number; maxCap: number }
> = {
  prise_masse: { grand: 1.0, petit: 1.0, specialise: 1.0, maxCap: 1.0 },
  force: { grand: 0.75, petit: 0.55, specialise: 0.7, maxCap: 0.8 },
  perte_graisse: { grand: 0.8, petit: 0.75, specialise: 0.8, maxCap: 0.85 },
  remise_en_forme: { grand: 0.65, petit: 0.65, specialise: 0.7, maxCap: 0.75 },
  endurance: { grand: 0.85, petit: 0.85, specialise: 0.85, maxCap: 0.9 },
};

/**
 * Rôle du multiplicateur de fréquence (1 à 7 séances) :
 * - À basse fréquence (1–3 séances), réduit la cible hebdomadaire pour respecter
 *   la capacité productive d'une séance (éviter d'entasser > 6 séries/muscle sur 2 jours).
 * - À haute fréquence (4–7 séances), plafonne volontairement autour de 1.00–1.05 afin de ne PAS
 *   imposer mécaniquement une inflation du volume juste parce que le nombre de jours augmente :
 *   s'entraîner 5 ou 7 fois sert d'abord à mieux répartir l'effort et la récupération.
 */
export const FREQUENCY_VOLUME_MULTIPLIER: Record<number, { target: number; maxCap: number }> = {
  1: { target: 0.5, maxCap: 0.45 },
  2: { target: 0.7, maxCap: 0.65 },
  3: { target: 0.85, maxCap: 0.82 },
  4: { target: 1.0, maxCap: 1.0 },
  5: { target: 1.0, maxCap: 1.0 },
  6: { target: 1.05, maxCap: 1.05 },
  7: { target: 1.0, maxCap: 1.0 },
};

const PRIORITY_RANK_MULTIPLIER: Record<1 | 2 | 3, number> = {
  1: 1.25,
  2: 1.15,
  3: 1.1,
};

const NON_STRENGTH_FOR_DIRECT_REACH_REGEX =
  /\b(stretch|étirement|etirement|foam roll|rouleau|mobility|échauffement|boxing|boxe|punch|yoga pose|toe touch|ankle circles|wrist circles|with towel|throw down|prone hamstring)\b/i;

const CANONICAL_MUSCLE_LOOKUP = new Map<string, string>(
  Object.keys(BASE_WEEKLY_TARGETS_4D_MASS_INTER).map((name) => [
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim(),
    name,
  ]),
);

function normalizeTextKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function expandPriorityToken(raw: string): string[] {
  const key = normalizeTextKey(raw);
  if (key === 'bras') return ['Biceps', 'Triceps'];
  if (key === 'cuisses & fessiers' || key === 'cuisses et fessiers' || key === 'jambes') {
    return ['Quadriceps', 'Ischio-jambiers', 'Fessiers'];
  }
  const canonical = CANONICAL_MUSCLE_LOOKUP.get(key);
  return canonical ? [canonical] : [];
}

/**
 * Normalise et déduplique les priorités musculaires (max 3 priorités source) :
 * - Supporte les catégories UI ('Bras', 'Cuisses & Fessiers', etc.) ET les muscles individuels
 *   ('Quadriceps', 'Ischio-jambiers', 'Fessiers', 'Biceps', 'Triceps', etc.).
 * - Garantit qu'aucun muscle n'est compté ou boosté deux fois (ex. ['Bras', 'Biceps'] conserve
 *   Biceps et Triceps au rang 1 sans dupliquer Biceps au rang 2).
 */
export function normalizePriorityMusclesForTargets(
  priorites: ReadonlyArray<string>,
): NormalizedPriorityEntry[] {
  const result: NormalizedPriorityEntry[] = [];
  const seenMuscles = new Set<string>();
  let sourceRank = 0;

  for (const raw of priorites) {
    const expanded = expandPriorityToken(raw);
    if (expanded.length === 0) continue;

    const freshMuscles = expanded.filter((m) => !seenMuscles.has(m));
    if (freshMuscles.length === 0) continue;

    sourceRank++;
    if (sourceRank > 3) break;
    const rank = sourceRank as 1 | 2 | 3;

    for (const m of freshMuscles) {
      seenMuscles.add(m);
      result.push({
        muscle: m,
        rank,
        source: raw,
      });
    }
  }

  return result;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

function isDirectStrengthExerciseForTargets(ex: ExerciceCatalogItem): boolean {
  if (ex.materiel === 'Rouleau') return false;
  if (NON_STRENGTH_FOR_DIRECT_REACH_REGEX.test(ex.nom)) return false;
  return true;
}

function resolveMuscleReachability(
  muscle: string,
  availablePool?: ReadonlyArray<ExerciceCatalogItem>,
): { atteignableMateriel: boolean; raisonContrainte?: string } {
  if (!availablePool) {
    return { atteignableMateriel: true };
  }
  const directCount = availablePool.filter(
    (ex) =>
      isDirectStrengthExerciseForTargets(ex) &&
      ex.muscles.some((m) => m.role === 'principal' && m.muscle === muscle),
  ).length;

  if (directCount > 0) {
    return { atteignableMateriel: true };
  }
  return {
    atteignableMateriel: false,
    raisonContrainte: `Aucun exercice de renforcement compatible n'a « ${muscle} » comme muscle principal avec le matériel et les contraintes actuels.`,
  };
}

export function computeWeeklyVolumeTargets(
  profile: Pick<
    UserProfile,
    | 'niveau'
    | 'objectifPrincipal'
    | 'objectifs'
    | 'seancesParSemaine'
    | 'prioritesMusculaires'
    | 'dureeMaxSeanceMin'
  >,
  availablePool?: ReadonlyArray<ExerciceCatalogItem>,
): WeeklyVolumeTargetsPlan {
  const frequence = Math.max(1, Math.min(7, Math.round(profile.seancesParSemaine || 4)));
  const dureeMaxSeanceMin = Math.max(
    15,
    Math.min(180, Math.round(profile.dureeMaxSeanceMin || 60)),
  );
  const niveau = profile.niveau;
  const objectifPrincipal = profile.objectifPrincipal;
  const objectifSecondaire =
    profile.objectifs.find((g) => g !== objectifPrincipal) ?? null;

  const prioritesNormalisees = normalizePriorityMusclesForTargets(
    profile.prioritesMusculaires ?? [],
  );
  const rankByMuscle = new Map<string, 1 | 2 | 3>(
    prioritesNormalisees.map((entry) => [entry.muscle, entry.rank]),
  );

  // Nombre de priorités sources distinctes réellement actives (après déduplication)
  const distinctSourcePriorityCount = new Set(
    prioritesNormalisees.map((p) => p.rank),
  ).size;

  const amortisseurRaisons: string[] = [];
  if (distinctSourcePriorityCount >= 2) {
    amortisseurRaisons.push(
      `${distinctSourcePriorityCount} priorités musculaires actives : les groupes non prioritaires visent le bas de leur zone cible.`,
    );
  }
  if (dureeMaxSeanceMin <= 45) {
    amortisseurRaisons.push(
      `Durée maximale courte (${dureeMaxSeanceMin} min <= 45 min) : enveloppe contenue sur les groupes non prioritaires.`,
    );
  }
  const amortisseurActif = amortisseurRaisons.length > 0;

  const freqCfg = FREQUENCY_VOLUME_MULTIPLIER[frequence] ?? FREQUENCY_VOLUME_MULTIPLIER[4];
  const levelMult = LEVEL_MULTIPLIER[niveau];
  const goalCfg = GOAL_MULTIPLIER_BY_SIZE[objectifPrincipal];

  const ciblesParMuscle: Record<string, MuscleTargetRange> = {};
  let volumeTotalCibleMin = 0;
  let volumeTotalCibleRecommande = 0;
  let volumeTotalCibleMax = 0;

  for (const [muscle, base] of Object.entries(BASE_WEEKLY_TARGETS_4D_MASS_INTER)) {
    const rawRank = rankByMuscle.get(muscle);
    const prioriteRang: 0 | 1 | 2 | 3 = rawRank ?? 0;
    const priorityMult = rawRank ? PRIORITY_RANK_MULTIPLIER[rawRank] : 1.0;

    const goalTargetMult =
      base.categorieTaille === 'grand'
        ? goalCfg.grand
        : base.categorieTaille === 'petit'
          ? goalCfg.petit
          : goalCfg.specialise;

    const targetMult = levelMult * goalTargetMult * freqCfg.target * priorityMult;

    const minFloor = !base.estGroupePrincipalSuivi
      ? 0
      : base.categorieTaille === 'grand'
        ? 4
        : objectifPrincipal === 'force'
          ? 2
          : 3;

    // 1. Borne basse : minDirect
    const minDirect = base.estGroupePrincipalSuivi
      ? Math.max(minFloor, Math.round(base.min * targetMult))
      : Math.max(0, Math.round(base.min * targetMult));

    // 2. Plafond direct : maxDirect (calculé indépendamment de maxEffectif)
    const rawCapBase = prioriteRang > 0 ? base.prioMax : base.max;
    const maxScale = Math.min(
      1.15,
      Math.max(0.5, levelMult * goalCfg.maxCap * freqCfg.maxCap),
    );
    const rawMaxDirect = Math.round(rawCapBase * maxScale);

    // 3. Zone cible : cibleMin .. cibleMax
    const cibleMin = Math.max(minDirect, Math.round(base.cibleMin * targetMult));
    const maxDirect = Math.max(cibleMin, rawMaxDirect);

    const unclampedCibleMax = Math.max(
      cibleMin,
      Math.round(base.cibleMax * targetMult),
    );
    let cibleMax = Math.min(maxDirect, unclampedCibleMax);

    // Amortisseur global : avec >= 2 priorités ou séance <= 45 min, les muscles non prioritaires
    // visent le bas de leur zone cible sans jamais passer sous minDirect/cibleMin.
    const amortiParEnveloppe = amortisseurActif && prioriteRang === 0;
    let cibleRecommandee: number;

    if (amortiParEnveloppe && base.estGroupePrincipalSuivi) {
      cibleMax = Math.max(
        cibleMin,
        Math.round(cibleMin + (cibleMax - cibleMin) * 0.45),
      );
      cibleRecommandee = cibleMin;
    } else if (base.estGroupePrincipalSuivi) {
      cibleRecommandee = Math.round((cibleMin + cibleMax) / 2);
    } else {
      cibleRecommandee = prioriteRang > 0 ? Math.max(cibleMin, Math.round(cibleMax * 0.75)) : 0;
    }

    // Garantie stricte de l'invariant mathématique : 0 <= minDirect <= cibleMin <= cibleMax <= maxDirect
    const safeMinDirect = Math.max(0, minDirect);
    const safeCibleMin = Math.max(safeMinDirect, cibleMin);
    const safeMaxDirect = Math.max(safeCibleMin, maxDirect);
    const safeCibleMax = Math.min(safeMaxDirect, Math.max(safeCibleMin, cibleMax));
    const safeCibleRecommandee = Math.min(
      safeCibleMax,
      Math.max(safeCibleMin, cibleRecommandee),
    );

    // 4. Plafond effectif (séries directes + indirectes pondérées), indépendant de maxDirect
    const effScale = Math.min(
      1.15,
      Math.max(0.55, levelMult * goalCfg.maxCap * freqCfg.maxCap),
    );
    const maxEffectif = Math.max(1, Math.round(base.maxEffectif * effScale));

    const reachability = resolveMuscleReachability(muscle, availablePool);

    ciblesParMuscle[muscle] = {
      muscle,
      categorieTaille: base.categorieTaille,
      estGroupePrincipalSuivi: base.estGroupePrincipalSuivi,
      minDirect: safeMinDirect,
      cibleMin: safeCibleMin,
      cibleRecommandee: safeCibleRecommandee,
      cibleMax: safeCibleMax,
      maxDirect: safeMaxDirect,
      maxEffectif,
      prioriteRang,
      amortiParEnveloppe,
      atteignableMateriel: reachability.atteignableMateriel,
      ...(reachability.raisonContrainte
        ? { raisonContrainte: reachability.raisonContrainte }
        : {}),
    };

    if (base.estGroupePrincipalSuivi) {
      volumeTotalCibleMin += safeCibleMin;
      volumeTotalCibleRecommande += safeCibleRecommandee;
      volumeTotalCibleMax += safeCibleMax;
    }
  }

  return {
    niveau,
    objectifPrincipal,
    objectifSecondaire,
    frequence,
    dureeMaxSeanceMin,
    prioritesBrutes: [...(profile.prioritesMusculaires ?? [])],
    prioritesNormalisees,
    amortisseurActif,
    amortisseurRaisons,
    ciblesParMuscle,
    volumeTotalCibleMin,
    volumeTotalCibleRecommande,
    volumeTotalCibleMax,
  };
}

/**
 * Compare les volumes hebdomadaires calculés par P2.1 (volumeCalculator.ts)
 * au référentiel de cibles P2.2, sans jamais mélanger séries indirectes brutes
 * et séries directes, et en conservant visibles les groupes inaccessibles au matériel.
 */
export function evaluateWeeklyMuscleVolumes(
  summaries: ReadonlyArray<MuscleVolumeSummary>,
  targets: WeeklyVolumeTargetsPlan,
): MuscleVolumeEvaluation[] {
  const summaryByMuscle = new Map<string, MuscleVolumeSummary>();
  for (const s of summaries) {
    summaryByMuscle.set(s.muscle, s);
  }

  const orderedMuscles = new Set<string>([
    ...TRACKED_PRIMARY_MUSCLES,
    ...summaries.map((s) => s.muscle),
    ...Object.keys(targets.ciblesParMuscle),
  ]);

  const evaluations: MuscleVolumeEvaluation[] = [];

  for (const muscle of orderedMuscles) {
    const cible = targets.ciblesParMuscle[muscle];
    const summary = summaryByMuscle.get(muscle);

    // Ignorer les groupes spécialisés non sollicités (ex. Cou, Cardio) sauf contrainte explicite
    if (!cible) continue;
    if (!cible.estGroupePrincipalSuivi && !summary && cible.prioriteRang === 0) {
      continue;
    }

    const seriesDirectes = summary?.seriesDirectes ?? 0;
    const seriesIndirectes = summary?.seriesIndirectes ?? 0;
    const seriesIndirectesPonderees = summary?.seriesIndirectesPonderees ?? 0;
    const volumeEffectif = round2(seriesDirectes + seriesIndirectesPonderees);

    let statut: VolumeEvaluationStatus;
    if (volumeEffectif > cible.maxEffectif && seriesDirectes <= cible.maxDirect) {
      statut = 'surcharge_effective';
    } else if (seriesDirectes > cible.maxDirect) {
      statut = 'surcharge_directe';
    } else if (seriesDirectes < cible.minDirect) {
      if (!cible.atteignableMateriel) {
        statut = 'inatteignable_materiel';
      } else {
        statut =
          volumeEffectif >= cible.minDirect
            ? 'couvert_indirectement'
            : 'deficit_critique';
      }
    } else if (seriesDirectes < cible.cibleMin) {
      statut = 'sous_cible';
    } else if (seriesDirectes <= cible.cibleMax) {
      statut = 'dans_cible';
    } else {
      statut = 'au_dessus_cible';
    }

    evaluations.push({
      muscle,
      categorieTaille: cible.categorieTaille,
      estGroupePrincipalSuivi: cible.estGroupePrincipalSuivi,
      seriesDirectes,
      seriesIndirectes,
      seriesIndirectesPonderees,
      volumeEffectif,
      cible,
      statut,
      atteignableMateriel: cible.atteignableMateriel,
      ecartCibleMin: seriesDirectes - cible.cibleMin,
      ecartCibleMax: seriesDirectes - cible.cibleMax,
      ...(cible.raisonContrainte ? { raisonContrainte: cible.raisonContrainte } : {}),
    });
  }

  return evaluations;
}

export function getOperationalTargetSets(
  cible: MuscleTargetRange,
  options?: {
    preferPriorityBoost?: boolean;
    secondaryGoal?: FitnessGoal | null;
  },
): number {
  if (!cible.estGroupePrincipalSuivi) {
    return cible.prioriteRang > 0 ? cible.cibleRecommandee : 0;
  }

  let baseTarget = cible.cibleRecommandee;
  if (options?.preferPriorityBoost && cible.prioriteRang === 1) {
    baseTarget = Math.min(
      cible.maxDirect,
      Math.round((cible.cibleRecommandee + cible.cibleMax) / 2),
    );
  } else if (cible.amortiParEnveloppe && cible.prioriteRang === 0) {
    baseTarget = cible.cibleMin;
  }

  if (options?.secondaryGoal === 'prise_masse' && !cible.amortiParEnveloppe) {
    baseTarget = Math.min(cible.cibleMax, baseTarget + 1);
  }

  return Math.min(cible.maxDirect, Math.max(cible.minDirect, baseTarget));
}

export function getMuscleVolumeProgress(
  summary: MuscleVolumeSummary | undefined,
  cible: MuscleTargetRange,
  options?: {
    preferPriorityBoost?: boolean;
    secondaryGoal?: FitnessGoal | null;
  },
): MuscleVolumeProgress {
  const seriesDirectes = summary?.seriesDirectes ?? 0;
  const seriesIndirectes = summary?.seriesIndirectes ?? 0;
  const seriesIndirectesPonderees = summary?.seriesIndirectesPonderees ?? 0;
  const volumeEffectif = round2(seriesDirectes + seriesIndirectesPonderees);
  const cibleOperationnelle = getOperationalTargetSets(cible, options);

  return {
    muscle: cible.muscle,
    seriesDirectes,
    seriesIndirectes,
    seriesIndirectesPonderees,
    volumeEffectif,
    cibleOperationnelle,
    manqueMinDirect: Math.max(0, cible.minDirect - seriesDirectes),
    manqueCibleMin: Math.max(0, cible.cibleMin - seriesDirectes),
    manqueOperationnel: Math.max(0, cibleOperationnelle - seriesDirectes),
    margeDirecte: Math.max(0, cible.maxDirect - seriesDirectes),
    margeEffective: round2(Math.max(0, cible.maxEffectif - volumeEffectif)),
    atteignableMateriel: cible.atteignableMateriel,
  };
}

