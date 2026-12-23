import { EXERCICES_BY_ID } from '../data/catalog';
import type {
  ExerciceMuscle,
  Seance,
  UserProfile,
  WeekdayCode,
  WorkoutDatabase,
} from '../types/workout';
import { extractDateKey } from './storage';

export const CATCH_UP_HORIZON_DAYS = 14;

const WEEKDAY_FROM_JS_DAY: WeekdayCode[] = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const EXCLUDED_HEAVY_MUSCLES = new Set(['Abdominaux', 'Mollets', 'Avant-bras', 'Cardio']);

export interface MuscleLoadSummary {
  primary: Map<string, number>;
  secondary: Map<string, number>;
}

export type CatchUpDateStatus = 'recommended' | 'caution' | 'avoid';

export interface CatchUpConflictDetail {
  otherSeanceId: number | null;
  nomProgramme: string;
  dateKey: string;
  gapDays: number;
  severity: 'caution' | 'avoid';
  primaryMuscles: string[];
  secondaryMuscles: string[];
  isProjected: boolean;
  canOfferMove: boolean;
}

export interface CatchUpMoveSuggestion {
  seanceId: number;
  nomProgramme: string;
  fromDateKey: string;
  toDateKey: string;
  reasonMuscles: string[];
  gapDays: number;
  isSameDay: boolean;
}

export interface CatchUpDateOption {
  dateKey: string;
  offsetDays: number;
  isToday: boolean;
  isRestDay: boolean;
  status: CatchUpDateStatus;
  benchmarkHours: number;
  conflicts: CatchUpConflictDetail[];
  moveSuggestion: CatchUpMoveSuggestion | null;
  score: number;
}

export interface CatchUpPlanEvaluation {
  seance: Seance;
  benchmarkHours: number;
  horizonDays: number;
  options: CatchUpDateOption[];
  recommendedOptions: CatchUpDateOption[];
}

export interface ApplyCatchUpParams {
  seanceId: number;
  targetDateKey: string;
  confirmedMoveSuggestion?: CatchUpMoveSuggestion | null;
  now?: Date;
}

export interface ApplyCatchUpResult {
  db: WorkoutDatabase;
  seance: Seance;
  movedSeance: Seance | null;
}

interface TimelineEntry {
  seanceId: number | null;
  programmeId: number;
  nomProgramme: string;
  dateKey: string;
  statut: Seance['statut'] | 'projected';
  estRattrapage: boolean;
  isProjected: boolean;
  load: MuscleLoadSummary;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKeyNoon(dateKey: string): Date {
  const clean = extractDateKey(dateKey);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToDateKey(dateKey: string, offsetDays: number): string {
  const dt = parseDateKeyNoon(dateKey);
  dt.setDate(dt.getDate() + offsetDays);
  return toLocalDateKey(dt);
}

export function diffDaysBetweenKeys(keyA: string, keyB: string): number {
  const a = parseDateKeyNoon(keyA).getTime();
  const b = parseDateKeyNoon(keyB).getTime();
  return Math.round(Math.abs(a - b) / (24 * 60 * 60 * 1000));
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseDateKeyNoon(value);
  return !Number.isNaN(parsed.getTime()) && toLocalDateKey(parsed) === value;
}

/**
 * Mirrors the recovery benchmark used by programGenerator.auditRecoveryAcrossWeek
 * without modifying generator code or rules.
 */
export function getCatchUpRecoveryBenchmarkHours(profile?: UserProfile): number {
  if (!profile) return 48;
  if (profile.niveau === 'debutant' || profile.objectifPrincipal === 'force') return 48;
  if (profile.niveau === 'avance') return 36;
  return 48;
}

/**
 * Strictly excludes abandoned sessions (which carry partial logged history).
 */
export function isEligibleForCatchUp(seance: Seance): boolean {
  return seance.statut === 'manquee' && !seance.abandonnee;
}

export function getMissedCatchUpCandidates(db: WorkoutDatabase): Seance[] {
  return db.seances
    .filter(isEligibleForCatchUp)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

export function extractMuscleLoad(
  exercices: Array<{ exerciceId?: number; nombreSeries: number; muscles: ExerciceMuscle[] }>,
): MuscleLoadSummary {
  const primary = new Map<string, number>();
  const secondary = new Map<string, number>();

  for (const ex of exercices) {
    const sets = Math.max(0, ex.nombreSeries || 0);
    if (sets === 0) continue;
    const muscles =
      ex.muscles && ex.muscles.length > 0
        ? ex.muscles
        : ex.exerciceId
          ? EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? []
          : [];

    for (const m of muscles) {
      if (EXCLUDED_HEAVY_MUSCLES.has(m.muscle)) continue;
      if (m.role === 'principal') {
        primary.set(m.muscle, (primary.get(m.muscle) ?? 0) + sets);
      } else {
        secondary.set(m.muscle, (secondary.get(m.muscle) ?? 0) + sets);
      }
    }
  }

  return { primary, secondary };
}

function buildTimelineEntries(
  db: WorkoutDatabase,
  todayKey: string,
  excludeSeanceId: number,
  rangeStartOffset = -2,
  rangeEndOffset = CATCH_UP_HORIZON_DAYS + 2,
): TimelineEntry[] {
  const minKey = addDaysToDateKey(todayKey, rangeStartOffset);
  const maxKey = addDaysToDateKey(todayKey, rangeEndOffset);
  const entries: TimelineEntry[] = [];
  const coveredProgDates = new Set<string>();

  for (const s of db.seances) {
    if (s.id === excludeSeanceId) continue;
    const dateKey = extractDateKey(s.date);
    coveredProgDates.add(`${s.programmeId}::${dateKey}`);
    if (s.dateInitialePrevue) {
      coveredProgDates.add(`${s.programmeId}::${extractDateKey(s.dateInitialePrevue)}`);
    }

    // Ignore missed (unperformed) sessions for muscle fatigue, except abandoned sessions with real work
    if (s.statut === 'manquee' && !s.abandonnee) continue;
    if (dateKey < minKey || dateKey > maxKey) continue;

    entries.push({
      seanceId: s.id,
      programmeId: s.programmeId,
      nomProgramme: s.nomProgramme,
      dateKey,
      statut: s.statut,
      estRattrapage: Boolean(s.estRattrapage),
      isProjected: false,
      load: extractMuscleLoad(s.exercices),
    });
  }

  // Project recurring active programmes beyond auto-planned 7-day window so 14-day checks stay accurate
  for (const prog of db.programmes) {
    if (!prog.actif || !prog.joursPlanifies || prog.joursPlanifies.length === 0) continue;
    const progLoad = extractMuscleLoad(
      prog.exercices.map((pe) => ({
        exerciceId: pe.exerciceId,
        nombreSeries: pe.nombreSeries,
        muscles: EXERCICES_BY_ID.get(pe.exerciceId)?.muscles ?? [],
      })),
    );

    for (let offset = 0; offset <= rangeEndOffset; offset++) {
      const dateKey = addDaysToDateKey(todayKey, offset);
      const weekday = WEEKDAY_FROM_JS_DAY[parseDateKeyNoon(dateKey).getDay()];
      if (!prog.joursPlanifies.includes(weekday)) continue;
      const pairKey = `${prog.id}::${dateKey}`;
      if (coveredProgDates.has(pairKey)) continue;
      coveredProgDates.add(pairKey);

      entries.push({
        seanceId: null,
        programmeId: prog.id,
        nomProgramme: prog.nom,
        dateKey,
        statut: 'projected',
        estRattrapage: false,
        isProjected: true,
        load: progLoad,
      });
    }
  }

  return entries;
}

function evaluatePairOverlap(
  loadA: MuscleLoadSummary,
  loadB: MuscleLoadSummary,
  gapDays: number,
  benchmarkHours: number,
): { severity: 'none' | 'caution' | 'avoid'; primaryMuscles: string[]; secondaryMuscles: string[] } {
  const heavyPrimary: string[] = [];
  const moderatePrimary: string[] = [];
  const secondaryOverlap = new Set<string>();

  for (const [muscle, setsA] of loadA.primary.entries()) {
    const setsB = loadB.primary.get(muscle) ?? 0;
    if (setsB > 0) {
      if (setsA >= 3 && setsB >= 3) {
        heavyPrimary.push(muscle);
      } else {
        moderatePrimary.push(muscle);
      }
    }
    const secB = loadB.secondary.get(muscle) ?? 0;
    if (setsA >= 3 && secB >= 2) {
      secondaryOverlap.add(muscle);
    }
  }

  for (const [muscle, setsB] of loadB.primary.entries()) {
    const secA = loadA.secondary.get(muscle) ?? 0;
    if (setsB >= 3 && secA >= 2 && !heavyPrimary.includes(muscle)) {
      secondaryOverlap.add(muscle);
    }
  }

  if (gapDays === 0) {
    return {
      severity: 'avoid',
      primaryMuscles: Array.from(new Set([...heavyPrimary, ...moderatePrimary])),
      secondaryMuscles: Array.from(secondaryOverlap),
    };
  }

  const gapHours = gapDays * 24;
  if (gapHours >= benchmarkHours) {
    return { severity: 'none', primaryMuscles: [], secondaryMuscles: [] };
  }

  if (heavyPrimary.length > 0) {
    return {
      severity: 'avoid',
      primaryMuscles: heavyPrimary,
      secondaryMuscles: Array.from(secondaryOverlap).filter((m) => !heavyPrimary.includes(m)),
    };
  }

  if (moderatePrimary.length > 0 || secondaryOverlap.size > 0) {
    return {
      severity: 'caution',
      primaryMuscles: moderatePrimary,
      secondaryMuscles: Array.from(secondaryOverlap).filter((m) => !moderatePrimary.includes(m)),
    };
  }

  return { severity: 'none', primaryMuscles: [], secondaryMuscles: [] };
}

function getConflictsForPlacement(
  targetLoad: MuscleLoadSummary,
  targetDateKey: string,
  entries: TimelineEntry[],
  benchmarkHours: number,
  todayKey: string,
): CatchUpConflictDetail[] {
  const conflicts: CatchUpConflictDetail[] = [];

  for (const entry of entries) {
    const gapDays = diffDaysBetweenKeys(targetDateKey, entry.dateKey);
    if (gapDays > 2) continue;

    const overlap = evaluatePairOverlap(targetLoad, entry.load, gapDays, benchmarkHours);
    if (overlap.severity === 'none') continue;

    const canOfferMove =
      !entry.isProjected &&
      entry.seanceId !== null &&
      entry.statut === 'prevue' &&
      !entry.estRattrapage &&
      entry.dateKey >= todayKey;

    conflicts.push({
      otherSeanceId: entry.seanceId,
      nomProgramme: entry.nomProgramme,
      dateKey: entry.dateKey,
      gapDays,
      severity: overlap.severity,
      primaryMuscles: overlap.primaryMuscles,
      secondaryMuscles: overlap.secondaryMuscles,
      isProjected: entry.isProjected,
      canOfferMove,
    });
  }

  return conflicts.sort(
    (a, b) =>
      (a.severity === 'avoid' ? 0 : 1) - (b.severity === 'avoid' ? 0 : 1) ||
      a.gapDays - b.gapDays ||
      a.dateKey.localeCompare(b.dateKey),
  );
}

function findSingleMoveSuggestion(
  catchUpLoad: MuscleLoadSummary,
  targetDateKey: string,
  conflicts: CatchUpConflictDetail[],
  allEntries: TimelineEntry[],
  benchmarkHours: number,
  todayKey: string,
): CatchUpMoveSuggestion | null {
  // Only propose moving a single session when there is strictly ONE movable conflicting future session
  // and no immovable 'avoid' conflict on the target date.
  const avoidConflicts = conflicts.filter((c) => c.severity === 'avoid');
  if (avoidConflicts.length !== 1) return null;
  const soleAvoid = avoidConflicts[0];
  if (!soleAvoid.canOfferMove || soleAvoid.otherSeanceId === null) return null;

  const entryToMove = allEntries.find((e) => e.seanceId === soleAvoid.otherSeanceId);
  if (!entryToMove) return null;

  // Build entries assuming catchUp sits at targetDateKey and entryToMove is removed from its old slot
  const simulatedEntries: TimelineEntry[] = [
    ...allEntries.filter((e) => e.seanceId !== entryToMove.seanceId),
    {
      seanceId: -1,
      programmeId: -1,
      nomProgramme: 'Rattrapage',
      dateKey: targetDateKey,
      statut: 'prevue',
      estRattrapage: true,
      isProjected: false,
      load: catchUpLoad,
    },
  ];

  // Search nearest safe rest day within the 14-day horizon (preferring close to its original date)
  let bestCandidate: { dateKey: string; dist: number; cautionCount: number } | null = null;

  for (let offset = 0; offset < CATCH_UP_HORIZON_DAYS; offset++) {
    const candidateKey = addDaysToDateKey(todayKey, offset);
    if (candidateKey === targetDateKey || candidateKey === entryToMove.dateKey) continue;

    const occupied = simulatedEntries.some((e) => e.dateKey === candidateKey);
    if (occupied) continue;

    const moveConflicts = getConflictsForPlacement(
      entryToMove.load,
      candidateKey,
      simulatedEntries,
      benchmarkHours,
      todayKey,
    );
    if (moveConflicts.some((c) => c.severity === 'avoid')) continue;

    const dist = diffDaysBetweenKeys(candidateKey, entryToMove.dateKey);
    const cautionCount = moveConflicts.length;

    if (
      !bestCandidate ||
      cautionCount < bestCandidate.cautionCount ||
      (cautionCount === bestCandidate.cautionCount && dist < bestCandidate.dist) ||
      (cautionCount === bestCandidate.cautionCount &&
        dist === bestCandidate.dist &&
        candidateKey < bestCandidate.dateKey)
    ) {
      bestCandidate = { dateKey: candidateKey, dist, cautionCount };
    }
  }

  if (!bestCandidate) return null;

  // Prefer strictly safe rest days (no caution overlap) when suggesting an explicit move
  if (bestCandidate.cautionCount > 0) return null;

  return {
    seanceId: entryToMove.seanceId!,
    nomProgramme: entryToMove.nomProgramme,
    fromDateKey: entryToMove.dateKey,
    toDateKey: bestCandidate.dateKey,
    reasonMuscles:
      soleAvoid.primaryMuscles.length > 0
        ? soleAvoid.primaryMuscles
        : soleAvoid.secondaryMuscles,
    gapDays: soleAvoid.gapDays,
    isSameDay: soleAvoid.gapDays === 0,
  };
}

export function evaluateCatchUpOptions(
  db: WorkoutDatabase,
  seanceId: number,
  now = new Date(),
): CatchUpPlanEvaluation {
  const seance = db.seances.find((s) => s.id === seanceId);
  if (!seance) {
    throw new Error('Séance introuvable.');
  }
  if (!isEligibleForCatchUp(seance)) {
    throw new Error('Cette séance n’est pas éligible au rattrapage.');
  }

  const todayKey = toLocalDateKey(now);
  const benchmarkHours = getCatchUpRecoveryBenchmarkHours(db.profile);
  const targetLoad = extractMuscleLoad(seance.exercices);
  const timeline = buildTimelineEntries(db, todayKey, seance.id);

  const options: CatchUpDateOption[] = [];

  for (let offset = 0; offset < CATCH_UP_HORIZON_DAYS; offset++) {
    const dateKey = addDaysToDateKey(todayKey, offset);
    const isToday = offset === 0;
    const isRestDay = !timeline.some((e) => e.dateKey === dateKey);
    const conflicts = getConflictsForPlacement(
      targetLoad,
      dateKey,
      timeline,
      benchmarkHours,
      todayKey,
    );

    const hasAvoid = conflicts.some((c) => c.severity === 'avoid');
    const hasCaution = conflicts.some((c) => c.severity === 'caution');
    const status: CatchUpDateStatus = hasAvoid
      ? 'avoid'
      : hasCaution
        ? 'caution'
        : 'recommended';

    const moveSuggestion = hasAvoid
      ? findSingleMoveSuggestion(
          targetLoad,
          dateKey,
          conflicts,
          timeline,
          benchmarkHours,
          todayKey,
        )
      : null;

    // Higher score = better choice (avoid dates can never rank above caution/recommended)
    const baseScore = status === 'recommended' ? 1000 : status === 'caution' ? 500 : 100;
    const restBonus = isRestDay ? 120 : 0;
    const proximityBonus = (CATCH_UP_HORIZON_DAYS - offset) * 5;
    const resolvableBonus = moveSuggestion ? 40 : 0;

    options.push({
      dateKey,
      offsetDays: offset,
      isToday,
      isRestDay,
      status,
      benchmarkHours,
      conflicts,
      moveSuggestion,
      score: baseScore + restBonus + proximityBonus + resolvableBonus,
    });
  }

  const recommendedOptions = options
    .filter((o) => o.status === 'recommended')
    .sort((a, b) => b.score - a.score);

  return {
    seance,
    benchmarkHours,
    horizonDays: CATCH_UP_HORIZON_DAYS,
    options,
    recommendedOptions,
  };
}

/**
 * Reschedules the missed session IN PLACE (preserving its id, programmeId, name, exercises,
 * sets, reps, and original planned date). Never moves any other session unless the user
 * explicitly passes a confirmedMoveSuggestion.
 */
export function applyCatchUpPlan(
  db: WorkoutDatabase,
  params: ApplyCatchUpParams,
): ApplyCatchUpResult {
  const { seanceId, targetDateKey, confirmedMoveSuggestion = null, now = new Date() } = params;
  const todayKey = toLocalDateKey(now);
  const maxKey = addDaysToDateKey(todayKey, CATCH_UP_HORIZON_DAYS - 1);

  if (!isValidDateKey(targetDateKey)) {
    throw new Error('Date de rattrapage invalide.');
  }
  if (targetDateKey < todayKey || targetDateKey > maxKey) {
    throw new Error(`La date de rattrapage doit être comprise dans les ${CATCH_UP_HORIZON_DAYS} prochains jours.`);
  }

  const target = db.seances.find((s) => s.id === seanceId);
  if (!target) {
    throw new Error('Séance introuvable.');
  }
  if (!isEligibleForCatchUp(target)) {
    throw new Error('Cette séance n’est pas éligible au rattrapage.');
  }

  const nowIso = now.toISOString();
  const updatedSeance: Seance = {
    ...target,
    date: targetDateKey,
    statut: 'prevue',
    dateInitialePrevue: target.dateInitialePrevue ?? extractDateKey(target.date),
    estRattrapage: true,
    rattrapageLe: nowIso,
  };

  let movedSeance: Seance | null = null;
  if (confirmedMoveSuggestion) {
    if (confirmedMoveSuggestion.seanceId === seanceId) {
      throw new Error('Impossible de déplacer la séance rattrapée sur elle-même.');
    }
    if (
      !isValidDateKey(confirmedMoveSuggestion.toDateKey) ||
      confirmedMoveSuggestion.toDateKey < todayKey ||
      confirmedMoveSuggestion.toDateKey > maxKey ||
      confirmedMoveSuggestion.toDateKey === targetDateKey
    ) {
      throw new Error('Nouvelle date de déplacement invalide.');
    }
    const candidate = db.seances.find((s) => s.id === confirmedMoveSuggestion.seanceId);
    if (!candidate || candidate.statut !== 'prevue' || candidate.estRattrapage) {
      throw new Error('La séance voisine à déplacer n’est plus modifiable.');
    }
    movedSeance = {
      ...candidate,
      date: confirmedMoveSuggestion.toDateKey,
      dateInitialePrevue: candidate.dateInitialePrevue ?? extractDateKey(candidate.date),
      estDeplacee: true,
      rattrapageLe: nowIso,
    };
  }

  const nextSeances = db.seances.map((s) => {
    if (s.id === updatedSeance.id) return updatedSeance;
    if (movedSeance && s.id === movedSeance.id) return movedSeance;
    return s;
  });

  return {
    db: {
      ...db,
      seances: nextSeances,
    },
    seance: updatedSeance,
    movedSeance,
  };
}
