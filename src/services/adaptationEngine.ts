import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  getSalleEffectiveMateriels,
} from '../data/catalog';
import type {
  AdaptationProposal,
  AppliedAdaptationRecord,
  ExerciceCatalogItem,
  Programme,
  ProgrammeExercice,
  Seance,
  SeanceExercice,
  WeekdayCode,
  WorkoutDatabase,
} from '../types/workout';
import {
  classifyMovementPattern,
  getPushPullRole,
  getSimilarExerciseReplacements,
} from './programGenerator';
import { assessExerciseSafety, getValidatedCautionSet } from './safetyFilter';
import {
  computeSeanceVolume,
  extractDateKey,
  generatePlanning,
  saveDatabase,
} from './storage';

export type SeanceCompletionStatus = 'complete' | 'partielle' | 'interrompue';

export interface WeeklyAnalysisSummary {
  semaineCle: string;
  seancesTerminees: number;
  seancesCompletes: number;
  seancesPartielles: number;
  seancesInterrompues: number;
  seancesManquees: number;
  seancesAdaptees: number;
  objectifHebdo: number;
  volumeSemaineKg: number;
  volumeSemainePrecedenteKg: number;
  progressionVolumePct: number | null;
  rpeMoyen: number | null;
  fatigueMoyenne: number | null;
  dureeMoyenneMin: number | null;
  exercicesEnProgres: number;
  resumeTexte: string;
}

const NON_KG_LOAD_MATERIALS = new Set([
  'Élastique',
  'Cardio',
  'Ergomètre bras',
  'SkiErg',
  'Vélo stationnaire',
  'Vélo elliptique',
  'Escalier / Stepmill',
  'Corde',
  'Rouleau',
  'Bosu',
  'Roue abdominale',
  'Swiss ball',
  'Machine assistée',
]);

const BODYWEIGHT_MATERIALS = new Set(['Poids du corps', 'Lesté']);

const BARBELL_MATERIALS = new Set([
  'Barre',
  'Barre EZ',
  'Barre olympique',
  'Trap bar',
  'Smith machine',
]);

const CABLE_MACHINE_MATERIALS = new Set(['Poulie', 'Machine guidée']);

const WEEKDAY_ORDER: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function getIsoWeekKey(date: Date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function dateOffsetKey(daysAgo: number): string {
  const d = new Date();
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Distinguishes genuinely completed workouts from partial or abandoned/interrupted ones
 * so partial sessions never falsely trigger progressive overload.
 */
export function classifySeanceCompletion(seance: Seance): SeanceCompletionStatus {
  if (seance.abandonnee || seance.statut !== 'terminee') {
    return 'interrompue';
  }
  const totalExercises = seance.exercices.length;
  if (totalExercises === 0) return 'interrompue';

  let exercisesWithValidSet = 0;
  let totalPlannedSets = 0;
  let totalValidatedSets = 0;

  for (const ex of seance.exercices) {
    const plannedSets = Math.max(1, ex.nombreSeries || ex.series.length || 1);
    totalPlannedSets += plannedSets;
    const validSets = ex.series.filter(
      (sr) => sr.statut === 'validee' && sr.repetitions !== null && sr.repetitions > 0,
    ).length;
    totalValidatedSets += validSets;
    if (validSets > 0) {
      exercisesWithValidSet++;
    }
  }

  if (exercisesWithValidSet === 0 || totalValidatedSets === 0) {
    return 'interrompue';
  }

  const exerciseRatio = exercisesWithValidSet / totalExercises;
  const setRatio = totalPlannedSets > 0 ? totalValidatedSets / totalPlannedSets : 0;

  if (exerciseRatio < 0.8 || setRatio < 0.85) {
    return 'partielle';
  }
  return 'complete';
}

export function computeProgrammePushPullVolume(programme: Programme): {
  pushSets: number;
  pullSets: number;
  lowerSets: number;
  otherSets: number;
  ratio: number | null;
} {
  let pushSets = 0;
  let pullSets = 0;
  let lowerSets = 0;
  let otherSets = 0;

  for (const pe of programme.exercices) {
    const cat = EXERCICES_BY_ID.get(pe.exerciceId);
    if (!cat) {
      otherSets += pe.nombreSeries;
      continue;
    }
    const pattern = classifyMovementPattern(cat);
    const role = getPushPullRole(pattern);
    if (role === 'push') pushSets += pe.nombreSeries;
    else if (role === 'pull') pullSets += pe.nombreSeries;
    else if (role === 'lower') lowerSets += pe.nombreSeries;
    else otherSets += pe.nombreSeries;
  }

  return {
    pushSets,
    pullSets,
    lowerSets,
    otherSets,
    ratio: pullSets > 0 ? Math.round((pushSets / pullSets) * 100) / 100 : null,
  };
}

function getExercisePrimaryMuscle(cat: ExerciceCatalogItem): string {
  return (
    cat.muscles.find((m) => m.role === 'principal')?.muscle ??
    cat.muscles[0]?.muscle ??
    cat.categorie ??
    'Autre'
  );
}

/**
 * Returns realistic equipment-specific load increment in kg, or null when progression
 * must happen through reps/sets (pure bodyweight without external load, bands, cardio).
 */
export function getEquipmentLoadIncrement(
  cat: ExerciceCatalogItem,
  currentLoadKg: number,
  options?: { isWeightedBodyweight?: boolean },
): number | null {
  if (NON_KG_LOAD_MATERIALS.has(cat.materiel)) {
    return null;
  }

  if (cat.materiel === 'Poids du corps') {
    if (!options?.isWeightedBodyweight || currentLoadKg <= 0) {
      return null;
    }
    return currentLoadKg < 15 ? 1 : 2.5;
  }

  if (cat.materiel === 'Lesté') {
    if (currentLoadKg <= 0) return null;
    return currentLoadKg < 15 ? 1 : 2.5;
  }

  if (!Number.isFinite(currentLoadKg) || currentLoadKg <= 0) {
    return null;
  }

  if (cat.materiel === 'Haltères') {
    return currentLoadKg < 12 ? 1 : 2;
  }

  if (cat.materiel === 'Kettlebell') {
    return currentLoadKg < 16 ? 2 : 4;
  }

  if (cat.materiel === 'Medecine ball') {
    return currentLoadKg < 8 ? 1 : 2;
  }

  if (BARBELL_MATERIALS.has(cat.materiel)) {
    const pattern = classifyMovementPattern(cat);
    const isHeavyLower = pattern === 'quad_dominant' || pattern === 'hinge_posterior';
    return isHeavyLower && currentLoadKg >= 60 ? 5 : 2.5;
  }

  if (cat.materiel === 'Presse / Traîneau') {
    return currentLoadKg >= 60 ? 5 : 2.5;
  }

  if (CABLE_MACHINE_MATERIALS.has(cat.materiel)) {
    return currentLoadKg >= 50 ? 5 : 2.5;
  }

  return currentLoadKg >= 20 ? 2.5 : 1.5;
}

interface AnalyzedExerciseSession {
  seance: Seance;
  completion: SeanceCompletionStatus;
  exRecord: SeanceExercice;
  validSetsCount: number;
  allPlannedSetsValidated: boolean;
  hasValidLoads: boolean;
  isWeightedBodyweight: boolean;
  referenceLoadKg: number;
  minReps: number;
  firstReps: number;
  lastReps: number;
  hasEndOfSessionDrop: boolean;
  hasLoadDrop: boolean;
  allHitMin: boolean;
  allHitMax: boolean;
  allExceededMax: boolean;
  belowMinCount: number;
  hasNegativeFeedback: boolean;
  hasExplicitGoodFeedback: boolean;
  hasExplicitLowRpeForVolume: boolean;
}

function analyzeExerciseInSeance(
  seance: Seance,
  exRecord: SeanceExercice,
  plannedEx: ProgrammeExercice,
  cat: ExerciceCatalogItem,
): AnalyzedExerciseSession {
  const completion = classifySeanceCompletion(seance);
  const validSets = exRecord.series
    .filter((sr) => sr.statut === 'validee' && sr.repetitions !== null && sr.repetitions > 0)
    .sort((a, b) => a.numero - b.numero);

  const requiredSets = Math.max(1, plannedEx.nombreSeries);
  const allPlannedSetsValidated = validSets.length >= requiredSets;

  const isBodyweightOrNonKg =
    NON_KG_LOAD_MATERIALS.has(cat.materiel) || BODYWEIGHT_MATERIALS.has(cat.materiel);
  const allHavePositiveLoad =
    validSets.length > 0 &&
    validSets.every(
      (sr) => sr.charge !== null && Number.isFinite(sr.charge) && sr.charge > 0,
    );

  const hasValidLoads = isBodyweightOrNonKg ? true : allHavePositiveLoad;
  const isWeightedBodyweight =
    BODYWEIGHT_MATERIALS.has(cat.materiel) && allHavePositiveLoad;

  const loads = validSets.map((sr) => (sr.charge !== null && sr.charge > 0 ? sr.charge : 0));
  const maxLoad = loads.length > 0 ? Math.max(...loads) : 0;
  const lastLoad = loads.length > 0 ? loads[loads.length - 1] : 0;
  const hasLoadDrop = maxLoad > 0 && lastLoad < maxLoad * 0.85;
  const referenceLoadKg =
    loads.length > 0 && !hasLoadDrop ? Math.min(...loads.filter((l) => l > 0), maxLoad) : lastLoad;

  const repsList = validSets.map((sr) => sr.repetitions ?? 0);
  const firstReps = repsList[0] ?? 0;
  const lastReps = repsList[repsList.length - 1] ?? 0;
  const minReps = repsList.length > 0 ? Math.min(...repsList) : 0;

  // Detect end-of-session performance collapse (>= 28% drop from first set to last/min set)
  const hasEndOfSessionDrop =
    validSets.length >= 2 &&
    firstReps > 0 &&
    (lastReps < Math.ceil(firstReps * 0.72) || minReps < Math.ceil(firstReps * 0.7));

  const allHitMin =
    allPlannedSetsValidated && repsList.every((r) => r >= plannedEx.repetitionsMin);
  const allHitMax =
    allPlannedSetsValidated && repsList.every((r) => r >= plannedEx.repetitionsMax);
  const allExceededMax =
    allPlannedSetsValidated && repsList.every((r) => r >= plannedEx.repetitionsMax + 1);
  const belowMinCount = repsList.filter((r) => r < plannedEx.repetitionsMin).length;

  const hasNegativeFeedback =
    (seance.rpeGlobal !== undefined && seance.rpeGlobal > 8) ||
    (seance.fatigueRessentie !== undefined && seance.fatigueRessentie >= 4);

  // Never treat missing RPE as automatic success
  const hasExplicitGoodFeedback =
    seance.rpeGlobal !== undefined &&
    seance.rpeGlobal <= 8 &&
    (seance.fatigueRessentie === undefined || seance.fatigueRessentie <= 3);

  const hasExplicitLowRpeForVolume =
    seance.rpeGlobal !== undefined &&
    seance.rpeGlobal <= 7.5 &&
    (seance.fatigueRessentie === undefined || seance.fatigueRessentie <= 2.5);

  return {
    seance,
    completion,
    exRecord,
    validSetsCount: validSets.length,
    allPlannedSetsValidated,
    hasValidLoads,
    isWeightedBodyweight,
    referenceLoadKg: Number.isFinite(referenceLoadKg) ? Math.round(referenceLoadKg * 100) / 100 : 0,
    minReps,
    firstReps,
    lastReps,
    hasEndOfSessionDrop,
    hasLoadDrop,
    allHitMin,
    allHitMax,
    allExceededMax,
    belowMinCount,
    hasNegativeFeedback,
    hasExplicitGoodFeedback,
    hasExplicitLowRpeForVolume,
  };
}

export function computeWeeklyAnalysis(db: WorkoutDatabase): WeeklyAnalysisSummary {
  const todayKey = dateOffsetKey(0);
  const weekStartKey = dateOffsetKey(6);
  const prevWeekStartKey = dateOffsetKey(13);
  const prevWeekEndKey = dateOffsetKey(7);

  const inCurrentWindow = db.seances.filter((s) => {
    const k = extractDateKey(s.date);
    return k >= weekStartKey && k <= todayKey;
  });

  const inPrevWindow = db.seances.filter((s) => {
    const k = extractDateKey(s.date);
    return k >= prevWeekStartKey && k <= prevWeekEndKey;
  });

  const finishedCurr = inCurrentWindow.filter((s) => s.statut === 'terminee' && !s.abandonnee);
  const seancesCompletes = finishedCurr.filter(
    (s) => classifySeanceCompletion(s) === 'complete',
  ).length;
  const seancesPartielles = finishedCurr.filter(
    (s) => classifySeanceCompletion(s) === 'partielle',
  ).length;
  const seancesInterrompues = inCurrentWindow.filter(
    (s) =>
      s.abandonnee ||
      (s.statut === 'terminee' && classifySeanceCompletion(s) === 'interrompue'),
  ).length;

  const missedCurr = inCurrentWindow.filter((s) => s.statut === 'manquee');
  const adaptedCurr = finishedCurr.filter((s) => Boolean(s.adaptation));

  const volumeSemaineKg =
    Math.round(finishedCurr.reduce((sum, s) => sum + computeSeanceVolume(s), 0) * 10) / 10;

  const finishedPrev = inPrevWindow.filter((s) => s.statut === 'terminee' && !s.abandonnee);
  const volumeSemainePrecedenteKg =
    Math.round(finishedPrev.reduce((sum, s) => sum + computeSeanceVolume(s), 0) * 10) / 10;

  const progressionVolumePct =
    volumeSemainePrecedenteKg > 0
      ? Math.round(
          ((volumeSemaineKg - volumeSemainePrecedenteKg) / volumeSemainePrecedenteKg) *
            1000,
        ) / 10
      : null;

  const rpes = finishedCurr
    .map((s) => s.rpeGlobal)
    .filter((v): v is number => typeof v === 'number');
  const rpeMoyen =
    rpes.length > 0
      ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10
      : null;

  const fatigues = finishedCurr
    .map((s) => s.fatigueRessentie)
    .filter((v): v is number => typeof v === 'number');
  const fatigueMoyenne =
    fatigues.length > 0
      ? Math.round((fatigues.reduce((a, b) => a + b, 0) / fatigues.length) * 10) / 10
      : null;

  const durationsMin = finishedCurr
    .map((s) => (s.dureeSecondes ? Math.round(s.dureeSecondes / 60) : null))
    .filter((v): v is number => v !== null && v >= 5);
  const dureeMoyenneMin =
    durationsMin.length > 0
      ? Math.round(durationsMin.reduce((a, b) => a + b, 0) / durationsMin.length)
      : null;

  const sortedComplete = db.seances
    .filter((s) => classifySeanceCompletion(s) === 'complete')
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  const improvedExerciseIds = new Set<number>();
  for (const s of finishedCurr) {
    if (classifySeanceCompletion(s) !== 'complete') continue;
    for (const ex of s.exercices) {
      const validNow = ex.series.filter(
        (sr) => sr.statut === 'validee' && sr.repetitions !== null && sr.repetitions > 0,
      );
      if (validNow.length === 0) continue;
      const maxLoadNow = Math.max(...validNow.map((sr) => sr.charge ?? 0));
      const totalRepsNow = validNow.reduce((acc, sr) => acc + (sr.repetitions ?? 0), 0);

      const prevMatch = sortedComplete.find(
        (older) =>
          older.id !== s.id &&
          older.date < s.date &&
          older.exercices.some(
            (oe) =>
              oe.exerciceId === ex.exerciceId &&
              oe.series.some((sr) => sr.statut === 'validee' && sr.repetitions !== null),
          ),
      );
      if (!prevMatch) continue;
      const prevEx = prevMatch.exercices.find((oe) => oe.exerciceId === ex.exerciceId);
      if (!prevEx) continue;
      const validPrev = prevEx.series.filter(
        (sr) => sr.statut === 'validee' && sr.repetitions !== null && sr.repetitions > 0,
      );
      const maxLoadPrev = Math.max(...validPrev.map((sr) => sr.charge ?? 0));
      const totalRepsPrev = validPrev.reduce((acc, sr) => acc + (sr.repetitions ?? 0), 0);

      if (maxLoadNow > maxLoadPrev || (maxLoadNow >= maxLoadPrev && totalRepsNow > totalRepsPrev)) {
        improvedExerciseIds.add(ex.exerciceId);
      }
    }
  }

  const objectifHebdo =
    db.preferences.objectifHebdo > 0
      ? db.preferences.objectifHebdo
      : db.profile?.seancesParSemaine ?? 0;

  let resumeTexte = 'Effectue tes séances cette semaine pour débloquer ton bilan adaptatif.';
  if (finishedCurr.length > 0) {
    if (fatigueMoyenne !== null && fatigueMoyenne >= 4) {
      resumeTexte =
        'Semaine chargée avec une fatigue élevée : surveille ta récupération avant d’augmenter les charges.';
    } else if (improvedExerciseIds.size > 0) {
      resumeTexte = `Bonne dynamique : progression constatée sur ${improvedExerciseIds.size} exercice(s) complet(s) sur les 7 derniers jours.`;
    } else if (missedCurr.length >= 2) {
      resumeTexte =
        'Plusieurs séances manquées récemment : un ajustement de planning ou de durée peut t’aider à garder le rythme.';
    } else if (seancesPartielles > seancesCompletes) {
      resumeTexte = `${finishedCurr.length} séance(s) enregistrée(s), dont ${seancesPartielles} partielle(s) : consolide les séances complètes avant d’augmenter la difficulté.`;
    } else {
      resumeTexte = `${finishedCurr.length} séance(s) terminée(s) sur les 7 derniers jours avec un volume de ${volumeSemaineKg} kg.`;
    }
  }

  return {
    semaineCle: getIsoWeekKey(),
    seancesTerminees: finishedCurr.length,
    seancesCompletes,
    seancesPartielles,
    seancesInterrompues,
    seancesManquees: missedCurr.length,
    seancesAdaptees: adaptedCurr.length,
    objectifHebdo,
    volumeSemaineKg,
    volumeSemainePrecedenteKg,
    progressionVolumePct,
    rpeMoyen,
    fatigueMoyenne,
    dureeMoyenneMin,
    exercicesEnProgres: improvedExerciseIds.size,
    resumeTexte,
  };
}

function isExerciseAllowedForProfileAndGym(
  cat: ExerciceCatalogItem,
  programme: Programme,
  db: WorkoutDatabase,
): boolean {
  const salleId = programme.salleId ?? db.profile?.sallePrefereeId ?? null;
  const salle =
    salleId !== null ? (db.salles ?? []).find((s) => s.id === salleId) ?? null : null;
  const allowedSet = salle ? new Set(getSalleEffectiveMateriels(salle)) : null;
  const avoided = new Set(db.profile?.exercicesEvitesIds ?? []);
  const limitations = db.profile?.limitations ?? [];
  const validatedCaution = getValidatedCautionSet(db.profile);

  if (avoided.has(cat.id)) return false;
  if (allowedSet && !canPerformExerciseInSalle(cat, allowedSet)) return false;

  const safety = assessExerciseSafety(cat, limitations);
  if (safety.verdict === 'incompatible') return false;
  if (safety.verdict === 'prudence' && !validatedCaution.has(cat.id)) return false;
  return true;
}

function findSafeReplacement(
  oldExId: number,
  programme: Programme,
  db: WorkoutDatabase,
): { id: number; nom: string } | null {
  const salleId = programme.salleId ?? db.profile?.sallePrefereeId ?? null;
  const salle =
    salleId !== null ? (db.salles ?? []).find((s) => s.id === salleId) ?? null : null;
  const excludeIds = new Set<number>([
    ...programme.exercices.map((e) => e.exerciceId),
    ...(db.profile?.exercicesEvitesIds ?? []),
  ]);

  const candidates = getSimilarExerciseReplacements(
    oldExId,
    {
      excludeIds,
      salle,
      limitations: db.profile?.limitations ?? [],
      validatedCautionIds: getValidatedCautionSet(db.profile),
      materielsPreferes: db.profile?.materielsPreferes,
      materielsEvites: db.profile?.materielsEvites,
    },
    5,
  );

  for (const candidate of candidates) {
    if (isExerciseAllowedForProfileAndGym(candidate, programme, db)) {
      return { id: candidate.id, nom: candidate.nom };
    }
  }
  return null;
}

function evaluateSystemicFatigue(
  db: WorkoutDatabase,
  activeProgrammes: Programme[],
): {
  isSystemic: boolean;
  avgFatigue: number | null;
  avgRpe: number | null;
  sampleCount: number;
  targetProgramme: Programme | null;
} {
  const windowStartKey = dateOffsetKey(10);
  const todayKey = dateOffsetKey(0);

  const recentNonAbandoned = db.seances
    .filter((s) => {
      if (s.statut !== 'terminee' || s.abandonnee) return false;
      const k = extractDateKey(s.date);
      if (k < windowStartKey || k > todayKey) return false;
      const completion = classifySeanceCompletion(s);
      return completion === 'complete' || completion === 'partielle';
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  if (recentNonAbandoned.length < 3) {
    return {
      isSystemic: false,
      avgFatigue: null,
      avgRpe: null,
      sampleCount: recentNonAbandoned.length,
      targetProgramme: null,
    };
  }

  const recentRpes = recentNonAbandoned
    .map((s) => s.rpeGlobal)
    .filter((v): v is number => typeof v === 'number');
  const recentFatigues = recentNonAbandoned
    .map((s) => s.fatigueRessentie)
    .filter((v): v is number => typeof v === 'number');

  const avgRpe =
    recentRpes.length > 0
      ? Math.round((recentRpes.reduce((a, b) => a + b, 0) / recentRpes.length) * 10) / 10
      : null;
  const avgFatigue =
    recentFatigues.length > 0
      ? Math.round((recentFatigues.reduce((a, b) => a + b, 0) / recentFatigues.length) * 10) / 10
      : null;

  const distinctProgrammes = new Set(recentNonAbandoned.map((s) => s.programmeId));
  const distinctMuscleCategories = new Set<string>();
  for (const s of recentNonAbandoned) {
    for (const ex of s.exercices) {
      if (ex.series.some((sr) => sr.statut === 'validee')) {
        const cat = EXERCICES_BY_ID.get(ex.exerciceId);
        if (cat) distinctMuscleCategories.add(getExercisePrimaryMuscle(cat));
      }
    }
  }

  const multiContextConfirmed =
    (activeProgrammes.length >= 2 ? distinctProgrammes.size >= 2 : true) &&
    distinctMuscleCategories.size >= 2;

  const highFatigueAndRpe =
    avgFatigue !== null &&
    avgRpe !== null &&
    recentFatigues.length >= 2 &&
    recentRpes.length >= 2 &&
    avgFatigue >= 4.0 &&
    avgRpe >= 8.5;

  const extremeFatigue =
    avgFatigue !== null && recentFatigues.length >= 3 && avgFatigue >= 4.3;

  const extremeRpe =
    avgRpe !== null && recentRpes.length >= 3 && avgRpe >= 9.2;

  const isSystemic =
    multiContextConfirmed && (highFatigueAndRpe || extremeFatigue || extremeRpe);

  if (!isSystemic) {
    return {
      isSystemic: false,
      avgFatigue,
      avgRpe,
      sampleCount: recentNonAbandoned.length,
      targetProgramme: null,
    };
  }

  // Pick the active programme with the most total sets among recent strained sessions
  const programmeLoadScore = new Map<number, number>();
  for (const s of recentNonAbandoned) {
    if (
      (s.fatigueRessentie !== undefined && s.fatigueRessentie >= 4) ||
      (s.rpeGlobal !== undefined && s.rpeGlobal >= 9)
    ) {
      programmeLoadScore.set(s.programmeId, (programmeLoadScore.get(s.programmeId) ?? 0) + 1);
    }
  }

  const candidateProgrammes = activeProgrammes.filter((p) =>
    p.exercices.some((e) => e.nombreSeries >= 3),
  );
  candidateProgrammes.sort((a, b) => {
    const scoreDiff = (programmeLoadScore.get(b.id) ?? 0) - (programmeLoadScore.get(a.id) ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const setsA = a.exercices.reduce((s, e) => s + e.nombreSeries, 0);
    const setsB = b.exercices.reduce((s, e) => s + e.nombreSeries, 0);
    return setsB - setsA;
  });

  return {
    isSystemic: true,
    avgFatigue,
    avgRpe,
    sampleCount: recentNonAbandoned.length,
    targetProgramme: candidateProgrammes[0] ?? null,
  };
}

function estimateMuscleWeeklySetsAcrossActiveProgrammes(
  activeProgrammes: Programme[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const prog of activeProgrammes) {
    const sessionsPerWeek = Math.max(1, prog.joursPlanifies?.length ?? 1);
    for (const pe of prog.exercices) {
      const cat = EXERCICES_BY_ID.get(pe.exerciceId);
      if (!cat) continue;
      const primary = getExercisePrimaryMuscle(cat);
      map.set(primary, (map.get(primary) ?? 0) + pe.nombreSeries * sessionsPerWeek);
    }
  }
  return map;
}

function isMuscleStrainedElsewhere(
  primaryMuscle: string,
  currentProgrammeId: number,
  recentSeances: Seance[],
): boolean {
  const cutoffKey = dateOffsetKey(3);
  for (const s of recentSeances) {
    if (s.programmeId === currentProgrammeId) continue;
    if (extractDateKey(s.date) < cutoffKey) continue;
    const strainedSession =
      (s.fatigueRessentie !== undefined && s.fatigueRessentie >= 4) ||
      (s.rpeGlobal !== undefined && s.rpeGlobal >= 9);
    if (!strainedSession) continue;

    for (const ex of s.exercices) {
      if (!ex.series.some((sr) => sr.statut === 'validee')) continue;
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      if (cat && getExercisePrimaryMuscle(cat) === primaryMuscle) {
        return true;
      }
    }
  }
  return false;
}

function canIncreaseVolumePreservingBalance(
  programme: Programme,
  targetExercise: ProgrammeExercice,
  cat: ExerciceCatalogItem,
): boolean {
  if (targetExercise.nombreSeries >= 5) return false;
  const pattern = classifyMovementPattern(cat);
  const role = getPushPullRole(pattern);
  const { pushSets, pullSets } = computeProgrammePushPullVolume(programme);

  if (role === 'push') {
    const nextPush = pushSets + 1;
    if (pullSets === 0) return nextPush <= 6;
    return nextPush / pullSets <= 1.25;
  }

  if (role === 'pull' && pushSets > 0) {
    const nextPull = pullSets + 1;
    return nextPull / pushSets <= 1.35;
  }

  return true;
}

export function generateAdaptationProposals(db: WorkoutDatabase): AdaptationProposal[] {
  const weekKey = getIsoWeekKey();
  const existing = db.adaptationProposals ?? [];
  const existingKeys = new Set(
    existing.map(
      (p) => `${p.semaineCle}::${p.type}::${p.programmeId}::${p.exerciceId ?? 0}`,
    ),
  );

  const newProposals: AdaptationProposal[] = [];
  const nowIso = new Date().toISOString();
  const activeProgrammes = db.programmes.filter((p) => p.actif);
  if (activeProgrammes.length === 0) return existing;

  const summary = computeWeeklyAnalysis(db);
  const finishedNonAbandoned: Seance[] = db.seances
    .filter((s) => s.statut === 'terminee' && !s.abandonnee)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  const addIfUnique = (proposal: AdaptationProposal) => {
    const key = `${proposal.semaineCle}::${proposal.type}::${proposal.programmeId}::${proposal.exerciceId ?? 0}`;
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    newProposals.push(proposal);
  };

  // 1. General systemic fatigue check (strictly requires >= 3 sessions & multi-context evidence)
  const systemicCheck = evaluateSystemicFatigue(db, activeProgrammes);
  if (systemicCheck.isSystemic && systemicCheck.targetProgramme) {
    const targetProg = systemicCheck.targetProgramme;
    addIfUnique({
      id: `${weekKey}-deload-${targetProg.id}`,
      semaineCle: weekKey,
      type: 'deload_week',
      adaptationScope: 'generale',
      titre: `Alléger temporairement « ${targetProg.nom} »`,
      raison: `Fatigue générale confirmée sur ${systemicCheck.sampleCount} séances récentes (fatigue moyenne ${systemicCheck.avgFatigue ?? '—'}/5, RPE moyen ${systemicCheck.avgRpe ?? '—'}/10).`,
      consequence: `Réduit d’1 série les exercices à 3 séries ou plus uniquement sur « ${targetProg.nom} » tout en conservant tous tes jours et ton historique.`,
      programmeId: targetProg.id,
      nomProgramme: targetProg.nom,
      statut: 'en_attente',
      createdAt: nowIso,
    });
  }

  const weeklySetsByMuscle = estimateMuscleWeeklySetsAcrossActiveProgrammes(activeProgrammes);
  const priorityMuscles = new Set(
    (db.profile?.prioritesMusculaires ?? []).map((m) => m.toLowerCase()),
  );
  const mainGoal = db.profile?.objectifPrincipal;

  // 2. Per-programme exercise compatibility, progression, local fatigue & duration checks
  for (const prog of activeProgrammes) {
    const salleId = prog.salleId ?? db.profile?.sallePrefereeId ?? null;
    const salle =
      salleId !== null ? (db.salles ?? []).find((s) => s.id === salleId) ?? null : null;
    const allowedSet = salle ? new Set(getSalleEffectiveMateriels(salle)) : null;
    const limitations = db.profile?.limitations ?? [];
    const avoided = new Set(db.profile?.exercicesEvitesIds ?? []);
    const validatedCaution = getValidatedCautionSet(db.profile);

    for (const pe of prog.exercices) {
      const cat = EXERCICES_BY_ID.get(pe.exerciceId);
      if (!cat) continue;

      // 2a. Step 2 strict security & gym compatibility check
      const incompatibleGym = Boolean(allowedSet && !canPerformExerciseInSalle(cat, allowedSet));
      const safetyReport = assessExerciseSafety(cat, limitations);
      const conflictsLim =
        safetyReport.verdict === 'incompatible' ||
        (safetyReport.verdict === 'prudence' && !validatedCaution.has(cat.id));
      const isAvoided = avoided.has(cat.id);

      if (incompatibleGym || conflictsLim || isAvoided) {
        const rep = findSafeReplacement(cat.id, prog, db);
        if (rep) {
          const reason = incompatibleGym
            ? `Le matériel requis pour « ${cat.nom} » (${cat.materiel}) n’est pas disponible dans la salle active.`
            : conflictsLim
              ? safetyReport.summaryReason ||
                `« ${cat.nom} » peut solliciter une zone sensible déclarée dans ton profil.`
              : `« ${cat.nom} » figure dans tes exercices à éviter.`;
          addIfUnique({
            id: `${weekKey}-replace-${prog.id}-${pe.exerciceId}`,
            semaineCle: weekKey,
            type: 'replace_exercise',
            adaptationScope: 'locale',
            titre: `Remplacer ${cat.nom}`,
            raison: `${reason} Alternative compatible : « ${rep.nom} ».`,
            consequence: `Remplace uniquement « ${cat.nom} » par « ${rep.nom} » dans « ${prog.nom} » et les prochaines séances non commencées. Les séances passées ne changent pas.`,
            programmeId: prog.id,
            nomProgramme: prog.nom,
            exerciceId: pe.exerciceId,
            nomExercice: cat.nom,
            remplacementExerciceId: rep.id,
            remplacementNom: rep.nom,
            statut: 'en_attente',
            createdAt: nowIso,
          });
        }
        // Never suggest progression on an unsafe/unavailable exercise
        continue;
      }

      // Gather programme-scoped exercise history (strictly excludes abandoned/interrupted)
      const progHistoryAnalyses: AnalyzedExerciseSession[] = [];
      for (const s of finishedNonAbandoned) {
        if (s.programmeId !== prog.id) continue;
        const exRecord = s.exercices.find((ex) => ex.exerciceId === pe.exerciceId);
        if (!exRecord) continue;
        const analyzed = analyzeExerciseInSeance(s, exRecord, pe, cat);
        if (analyzed.completion === 'interrompue' || analyzed.validSetsCount === 0) continue;
        progHistoryAnalyses.push(analyzed);
      }

      if (progHistoryAnalyses.length === 0) continue;

      // 2b. Local muscle fatigue check (only when systemic deload is NOT already active)
      if (!systemicCheck.isSystemic && pe.nombreSeries >= 3 && progHistoryAnalyses.length >= 2) {
        const [latest, prev] = progHistoryAnalyses;
        const hasRepeatedLocalStruggle =
          (latest.hasEndOfSessionDrop ||
            latest.belowMinCount > 0 ||
            !latest.allPlannedSetsValidated ||
            latest.hasLoadDrop) &&
          (prev.hasEndOfSessionDrop ||
            prev.belowMinCount > 0 ||
            !prev.allPlannedSetsValidated ||
            prev.hasLoadDrop);

        const isIsolatedHighStrain =
          latest.seance.rpeGlobal !== undefined &&
          latest.seance.rpeGlobal >= 9 &&
          (latest.hasEndOfSessionDrop || latest.belowMinCount > 0) &&
          (summary.fatigueMoyenne === null || summary.fatigueMoyenne < 4.0);

        if (hasRepeatedLocalStruggle || isIsolatedHighStrain) {
          const nextSets = Math.max(2, pe.nombreSeries - 1);
          const primaryMuscle = getExercisePrimaryMuscle(cat);
          addIfUnique({
            id: `${weekKey}-sets-down-${prog.id}-${pe.exerciceId}`,
            semaineCle: weekKey,
            type: 'adjust_sets',
            adaptationScope: 'locale',
            titre: `Alléger localement ${cat.nom} (-1 série)`,
            raison: `Baisse de performance ou fatigue locale détectée sur « ${cat.nom} » (${primaryMuscle}) sur les dernières séances, sans fatigue générale sur tes autres groupes musculaires.`,
            consequence: `Passe « ${cat.nom} » de ${pe.nombreSeries} à ${nextSets} séries dans « ${prog.nom} » uniquement. Les autres exercices et jours restent inchangés.`,
            programmeId: prog.id,
            nomProgramme: prog.nom,
            exerciceId: pe.exerciceId,
            nomExercice: cat.nom,
            nouveauSeries: nextSets,
            statut: 'en_attente',
            createdAt: nowIso,
          });
          continue;
        }
      }

      // If systemic fatigue is active, block overload/volume increases
      if (systemicCheck.isSystemic) continue;

      // Progression strictly requires >= 2 COMPLETE sessions (never partial/interrupted/single)
      const completeAnalyses = progHistoryAnalyses.filter(
        (a) => a.completion === 'complete',
      );
      if (completeAnalyses.length < 2) continue;

      const [latest, prev] = completeAnalyses;

      // Never progress if recent complete sessions had high RPE/fatigue, collapse, load drop, or missing loads
      const cleanTwoSessions =
        latest.allPlannedSetsValidated &&
        prev.allPlannedSetsValidated &&
        latest.hasValidLoads &&
        prev.hasValidLoads &&
        !latest.hasEndOfSessionDrop &&
        !prev.hasEndOfSessionDrop &&
        !latest.hasLoadDrop &&
        !prev.hasLoadDrop &&
        !latest.hasNegativeFeedback &&
        !prev.hasNegativeFeedback;

      if (!cleanTwoSessions) continue;

      // Missing RPE/fatigue protection: do NOT assume missing feedback = easy session
      const hasRpeOrClearTrend =
        latest.hasExplicitGoodFeedback ||
        (latest.allExceededMax && prev.allExceededMax) ||
        (completeAnalyses.length >= 3 &&
          completeAnalyses[2].allPlannedSetsValidated &&
          !completeAnalyses[2].hasEndOfSessionDrop &&
          !completeAnalyses[2].hasNegativeFeedback &&
          completeAnalyses[2].allHitMax);

      const loadConsistentAcrossSessions =
        latest.referenceLoadKg >= prev.referenceLoadKg;

      const baselineLoad = Math.max(
        latest.referenceLoadKg,
        pe.chargeCibleKg ?? 0,
      );
      const increment = getEquipmentLoadIncrement(cat, baselineLoad, {
        isWeightedBodyweight:
          latest.isWeightedBodyweight && prev.isWeightedBodyweight,
      });

      // 2c. Load progression across >= 2 coherent complete sessions
      if (
        increment !== null &&
        latest.allHitMax &&
        prev.allHitMax &&
        loadConsistentAcrossSessions &&
        hasRpeOrClearTrend
      ) {
        const nextCharge = Math.round((baselineLoad + increment) * 10) / 10;
        const rpeText =
          latest.seance.rpeGlobal !== undefined
            ? ` (RPE ${latest.seance.rpeGlobal}/10)`
            : '';
        addIfUnique({
          id: `${weekKey}-load-${prog.id}-${pe.exerciceId}`,
          semaineCle: weekKey,
          type: 'increase_load',
          adaptationScope: 'locale',
          titre: `Monter la charge sur ${cat.nom}`,
          raison: `${completeAnalyses.length >= 3 && !latest.hasExplicitGoodFeedback ? '3' : '2'} séances complètes d’affilée validées à ${pe.repetitionsMax} rép. minimum sur toutes les séries à ${baselineLoad} kg${rpeText} (+${increment} kg adaptés au matériel ${cat.materiel}).`,
          consequence: `Fixe la charge cible de « ${cat.nom} » à ${nextCharge} kg dans « ${prog.nom} » pour les prochaines séances. Ton historique passé reste inchangé.`,
          programmeId: prog.id,
          nomProgramme: prog.nom,
          exerciceId: pe.exerciceId,
          nomExercice: cat.nom,
          chargeSuggereeKg: nextCharge,
          statut: 'en_attente',
          createdAt: nowIso,
        });
        continue;
      }

      // 2d. Rep progression (especially bodyweight, elastic bands, or consolidating rep range)
      const repsHasRpeOrThreeSessions =
        latest.hasExplicitGoodFeedback ||
        (completeAnalyses.length >= 3 &&
          completeAnalyses[2].allPlannedSetsValidated &&
          !completeAnalyses[2].hasEndOfSessionDrop &&
          !completeAnalyses[2].hasNegativeFeedback &&
          completeAnalyses[2].allHitMin);

      const maxRepCap = increment === null ? 20 : 16;
      const readyForRepProgression =
        latest.allHitMin &&
        prev.allHitMin &&
        repsHasRpeOrThreeSessions &&
        pe.repetitionsMax < maxRepCap &&
        (increment === null || !latest.allHitMax || !prev.allHitMax);

      if (readyForRepProgression) {
        const nextMin = pe.repetitionsMin + 1;
        const nextMax = Math.min(maxRepCap, pe.repetitionsMax + 2);
        addIfUnique({
          id: `${weekKey}-reps-${prog.id}-${pe.exerciceId}`,
          semaineCle: weekKey,
          type: 'increase_reps',
          adaptationScope: 'locale',
          titre: `Viser ${nextMin}–${nextMax} rép. sur ${cat.nom}`,
          raison: `Toutes tes séries sur les 2 dernières séances complètes valident au moins ${pe.repetitionsMin} rép. sans baisse en fin de séance.`,
          consequence: `Met à jour la fourchette cible de « ${cat.nom} » à ${nextMin}–${nextMax} répétitions dans « ${prog.nom} » et les séances à venir.`,
          programmeId: prog.id,
          nomProgramme: prog.nom,
          exerciceId: pe.exerciceId,
          nomExercice: cat.nom,
          nouveauRepsMin: nextMin,
          nouveauRepsMax: nextMax,
          statut: 'en_attente',
          createdAt: nowIso,
        });
        continue;
      }

      // 2e. Progressive volume addition (+1 set) with Push/Pull & recovery safeguards
      if (completeAnalyses.length >= 3 && pe.nombreSeries < 5) {
        const third = completeAnalyses[2];
        const threeCleanSessions =
          third.allPlannedSetsValidated &&
          !third.hasEndOfSessionDrop &&
          !third.hasNegativeFeedback &&
          latest.allHitMin &&
          prev.allHitMin &&
          third.allHitMin &&
          latest.hasExplicitLowRpeForVolume &&
          (prev.hasExplicitLowRpeForVolume || prev.hasExplicitGoodFeedback);

        if (threeCleanSessions) {
          const primaryMuscle = getExercisePrimaryMuscle(cat);
          const isPriorityGoal =
            priorityMuscles.has(primaryMuscle.toLowerCase()) ||
            mainGoal === 'prise_masse' ||
            mainGoal === 'endurance' ||
            priorityMuscles.size === 0;
          const currentWeeklySets = weeklySetsByMuscle.get(primaryMuscle) ?? 0;
          const strainedElsewhere = isMuscleStrainedElsewhere(
            primaryMuscle,
            prog.id,
            finishedNonAbandoned,
          );

          if (
            isPriorityGoal &&
            currentWeeklySets + 1 <= 16 &&
            !strainedElsewhere &&
            canIncreaseVolumePreservingBalance(prog, pe, cat)
          ) {
            const nextSets = pe.nombreSeries + 1;
            addIfUnique({
              id: `${weekKey}-sets-up-${prog.id}-${pe.exerciceId}`,
              semaineCle: weekKey,
              type: 'adjust_sets',
              adaptationScope: 'locale',
              titre: `Ajouter 1 série sur ${cat.nom}`,
              raison: `3 séances complètes maîtrisées sur « ${cat.nom} » avec un effort modéré (RPE ${latest.seance.rpeGlobal}/10), tout en préservant l’équilibre poussée/tirage et la récupération (${primaryMuscle}).`,
              consequence: `Passe « ${cat.nom} » de ${pe.nombreSeries} à ${nextSets} séries dans « ${prog.nom} » uniquement.`,
              programmeId: prog.id,
              nomProgramme: prog.nom,
              exerciceId: pe.exerciceId,
              nomExercice: cat.nom,
              nouveauSeries: nextSets,
              statut: 'en_attente',
              createdAt: nowIso,
            });
          }
        }
      }
    }

    // 3. Duration overrun vs profile max duration
    if (db.profile?.dureeMaxSeanceMin) {
      const progCompleted = finishedNonAbandoned
        .filter(
          (s) =>
            s.programmeId === prog.id &&
            s.dureeSecondes &&
            !s.adaptation &&
            classifySeanceCompletion(s) === 'complete',
        )
        .slice(0, 3);
      if (progCompleted.length >= 2) {
        const avgMin =
          progCompleted.reduce(
            (acc, s) => acc + Math.round((s.dureeSecondes ?? 0) / 60),
            0,
          ) / progCompleted.length;
        if (
          avgMin > db.profile.dureeMaxSeanceMin + 12 &&
          db.preferences.dureeReposDefaut > 75
        ) {
          const nextRest = Math.max(60, db.preferences.dureeReposDefaut - 15);
          addIfUnique({
            id: `${weekKey}-rest-${prog.id}`,
            semaineCle: weekKey,
            type: 'adjust_rest',
            adaptationScope: 'locale',
            titre: `Ajuster le repos à ${nextRest}s`,
            raison: `Tes séances « ${prog.nom} » durent en moyenne ~${Math.round(avgMin)} min pour une limite souhaitée de ${db.profile.dureeMaxSeanceMin} min.`,
            consequence: `Règle le temps de repos par défaut sur ${nextRest}s afin de raccourcir la séance sans retirer d’exercice.`,
            programmeId: prog.id,
            nomProgramme: prog.nom,
            nouveauReposSec: nextRest,
            statut: 'en_attente',
            createdAt: nowIso,
          });
        }
      }
    }
  }

  // 4. Schedule reorganization when >= 2 missed workouts occur (never collapse multi-day schedule)
  if (summary.seancesManquees >= 2 && db.profile?.joursDisponibles.length) {
    const recentMissedWindowKey = dateOffsetKey(6);
    const missedByProgramme = new Map<number, number>();
    for (const s of db.seances) {
      if (s.statut === 'manquee' && extractDateKey(s.date) >= recentMissedWindowKey) {
        missedByProgramme.set(
          s.programmeId,
          (missedByProgramme.get(s.programmeId) ?? 0) + 1,
        );
      }
    }

    const scheduledProg =
      activeProgrammes
        .filter((p) => (p.joursPlanifies?.length ?? 0) > 0)
        .sort(
          (a, b) =>
            (missedByProgramme.get(b.id) ?? 0) - (missedByProgramme.get(a.id) ?? 0),
        )[0] ?? null;

    if (scheduledProg && scheduledProg.joursPlanifies?.length) {
      const avail = db.profile.joursDisponibles;
      const occupiedByOtherActive = new Set<WeekdayCode>();
      for (const other of activeProgrammes) {
        if (other.id === scheduledProg.id) continue;
        for (const d of other.joursPlanifies ?? []) {
          occupiedByOtherActive.add(d);
        }
      }

      const currentDays = scheduledProg.joursPlanifies;
      const suggestedDay: WeekdayCode | undefined =
        avail.find(
          (d) => !currentDays.includes(d) && !occupiedByOtherActive.has(d),
        ) ?? avail.find((d) => !currentDays.includes(d));

      if (suggestedDay) {
        const nextDays = [...currentDays.slice(0, -1), suggestedDay].sort(
          (a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b),
        );
        const replacedDay = currentDays[currentDays.length - 1];
        addIfUnique({
          id: `${weekKey}-schedule-${scheduledProg.id}`,
          semaineCle: weekKey,
          type: 'reorganize_schedule',
          adaptationScope: 'locale',
          titre: `Décaler « ${scheduledProg.nom} » (${replacedDay} → ${suggestedDay})`,
          raison: `${summary.seancesManquees} séance(s) manquée(s) sur les 7 derniers jours. Déplacer ce créneau vers un autre jour disponible (${suggestedDay}) facilite la régularité.`,
          consequence: `Remplace le jour ${replacedDay} par ${suggestedDay} sur « ${scheduledProg.nom} » (${nextDays.join(', ')}) sans fusionner ni supprimer tes autres jours.`,
          programmeId: scheduledProg.id,
          nomProgramme: scheduledProg.nom,
          nouveauJours: nextDays,
          statut: 'en_attente',
          createdAt: nowIso,
        });
      }
    }
  }

  if (newProposals.length === 0) return existing;
  return [...newProposals, ...existing].slice(0, 60);
}

export function applyAdaptationProposal(
  db: WorkoutDatabase,
  proposalId: string,
): WorkoutDatabase {
  const target = (db.adaptationProposals ?? []).find((p) => p.id === proposalId);
  if (!target || target.statut !== 'en_attente') return db;

  const targetProgramme = db.programmes.find((p) => p.id === target.programmeId);
  if (!targetProgramme && target.type !== 'adjust_rest') return db;

  const nowIso = new Date().toISOString();
  let nextProgrammes = db.programmes;
  let nextPreferences = db.preferences;
  let needsPlanningRegen = false;
  let appliedSuccessfully = false;

  if (
    target.type === 'increase_load' &&
    target.exerciceId &&
    typeof target.chargeSuggereeKg === 'number' &&
    Number.isFinite(target.chargeSuggereeKg) &&
    target.chargeSuggereeKg > 0 &&
    targetProgramme
  ) {
    const cat = EXERCICES_BY_ID.get(target.exerciceId);
    if (!cat || !isExerciseAllowedForProfileAndGym(cat, targetProgramme, db)) {
      return db;
    }
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : {
            ...p,
            exercices: p.exercices.map((pe) =>
              pe.exerciceId === target.exerciceId
                ? {
                    ...pe,
                    chargeCibleKg: Math.round(target.chargeSuggereeKg! * 100) / 100,
                  }
                : pe,
            ),
          },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (
    target.type === 'increase_reps' &&
    target.exerciceId &&
    targetProgramme
  ) {
    const cat = EXERCICES_BY_ID.get(target.exerciceId);
    if (!cat || !isExerciseAllowedForProfileAndGym(cat, targetProgramme, db)) {
      return db;
    }
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : {
            ...p,
            exercices: p.exercices.map((pe) =>
              pe.exerciceId === target.exerciceId
                ? {
                    ...pe,
                    repetitionsMin: target.nouveauRepsMin ?? pe.repetitionsMin + 1,
                    repetitionsMax: target.nouveauRepsMax ?? pe.repetitionsMax + 2,
                  }
                : pe,
            ),
          },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (
    target.type === 'adjust_sets' &&
    target.exerciceId &&
    targetProgramme
  ) {
    const cat = EXERCICES_BY_ID.get(target.exerciceId);
    const existingEx = targetProgramme.exercices.find(
      (pe) => pe.exerciceId === target.exerciceId,
    );
    if (!cat || !existingEx) return db;
    const nextSeries = Math.max(
      2,
      Math.min(6, target.nouveauSeries ?? Math.max(2, existingEx.nombreSeries - 1)),
    );
    if (nextSeries > existingEx.nombreSeries) {
      if (!isExerciseAllowedForProfileAndGym(cat, targetProgramme, db)) {
        return db;
      }
      if (!canIncreaseVolumePreservingBalance(targetProgramme, existingEx, cat)) {
        return db;
      }
    }
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : {
            ...p,
            exercices: p.exercices.map((pe) =>
              pe.exerciceId === target.exerciceId
                ? { ...pe, nombreSeries: nextSeries }
                : pe,
            ),
          },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (target.type === 'deload_week' && targetProgramme) {
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : {
            ...p,
            exercices: p.exercices.map((pe) => ({
              ...pe,
              nombreSeries: Math.max(2, pe.nombreSeries - 1),
            })),
          },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (
    target.type === 'replace_exercise' &&
    target.exerciceId &&
    target.remplacementExerciceId &&
    targetProgramme
  ) {
    const repCat = EXERCICES_BY_ID.get(target.remplacementExerciceId);
    if (!repCat || !isExerciseAllowedForProfileAndGym(repCat, targetProgramme, db)) {
      return db;
    }
    if (
      targetProgramme.exercices.some(
        (pe) => pe.exerciceId === target.remplacementExerciceId,
      )
    ) {
      return db;
    }
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : {
            ...p,
            exercices: p.exercices.map((pe) =>
              pe.exerciceId === target.exerciceId
                ? {
                    ...pe,
                    exerciceId: target.remplacementExerciceId!,
                    chargeCibleKg: undefined,
                  }
                : pe,
            ),
          },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (
    target.type === 'reorganize_schedule' &&
    target.nouveauJours &&
    target.nouveauJours.length > 0 &&
    targetProgramme
  ) {
    nextProgrammes = db.programmes.map((p) =>
      p.id !== target.programmeId
        ? p
        : { ...p, joursPlanifies: target.nouveauJours },
    );
    appliedSuccessfully = true;
    needsPlanningRegen = true;
  } else if (target.type === 'adjust_rest' && target.nouveauReposSec) {
    nextPreferences = {
      ...db.preferences,
      dureeReposDefaut: Math.max(30, Math.min(300, target.nouveauReposSec)),
    };
    appliedSuccessfully = true;
  }

  if (!appliedSuccessfully) return db;

  const nextProposals = (db.adaptationProposals ?? []).map((p) =>
    p.id === proposalId
      ? { ...p, statut: 'acceptee' as const, appliedAt: nowIso }
      : p,
  );

  const historyRecord: AppliedAdaptationRecord = {
    id: `hist-${proposalId}-${Date.now()}`,
    proposalId: target.id,
    type: target.type,
    programmeId: target.programmeId,
    nomProgramme: target.nomProgramme,
    ...(target.exerciceId !== undefined ? { exerciceId: target.exerciceId } : {}),
    ...(target.nomExercice ? { nomExercice: target.nomExercice } : {}),
    resume: target.titre,
    ...(target.consequence ? { consequence: target.consequence } : {}),
    appliedAt: nowIso,
  };

  let nextDb: WorkoutDatabase = {
    ...db,
    programmes: nextProgrammes,
    preferences: nextPreferences,
    adaptationProposals: nextProposals,
    adaptationHistory: [historyRecord, ...(db.adaptationHistory ?? [])].slice(0, 100),
  };

  if (needsPlanningRegen) {
    nextDb = generatePlanning(nextDb, {
      syncUnstartedFutureSeancesForProgrammeIds: new Set([target.programmeId]),
    });
  }
  saveDatabase(nextDb);
  return nextDb;
}

export function rejectAdaptationProposal(
  db: WorkoutDatabase,
  proposalId: string,
): WorkoutDatabase {
  const nextDb: WorkoutDatabase = {
    ...db,
    adaptationProposals: (db.adaptationProposals ?? []).map((p) =>
      p.id === proposalId ? { ...p, statut: 'refusee' as const } : p,
    ),
  };
  saveDatabase(nextDb);
  return nextDb;
}
