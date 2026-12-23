import { EXERCICES_BY_ID, EXERCICES_CATALOG } from '../data/catalog';
import type {
  AdaptationProposal,
  AppliedAdaptationRecord,
  CustomEquipment,
  DurationLearningComponents,
  DurationLearningState,
  EquipmentPreferenceCategory,
  ExerciceEvolutionPoint,
  FitnessGoal,
  FitnessLevel,
  OrganisationPreference,
  PhysicalLimitation,
  Programme,
  ProgrammeEvolutionPoint,
  ProgrammeExercice,
  ProgrammeStrategie,
  Salle,
  SalleType,
  Seance,
  SeanceAdaptation,
  SeanceExercice,
  SerieRecord,
  TransitionSettings,
  UserPreferences,
  UserProfile,
  WeekdayCode,
  WorkoutDatabase,
} from '../types/workout';
import {
  type BackupSnapshotKind,
  clearQuarantineRecords,
  getBackupSnapshotAsync,
  getBackupSnapshotSync,
  getQuarantineRecordSync,
  LEGACY_STORAGE_KEYS,
  PRIMARY_STORAGE_KEY,
  publishStorageStatus,
  readIdbRecord,
  readLocalStorageRaw,
  saveBackupSnapshotSync,
  saveQuarantineRecordSync,
  type StorageWriteResult,
  writeIdbRecord,
  writeLocalStorageRaw,
} from './localPersistence';
import {
  DEFAULT_DURATION_LEARNING_COMPONENTS,
  DEFAULT_TRANSITION_SETTINGS,
  getEffectiveTransitionSettings,
  learnDurationFromSeance,
  type AdaptedWorkoutPlan,
} from './workoutAdapter';

const CURRENT_DB_VERSION = 5;
const STORAGE_KEY = PRIMARY_STORAGE_KEY;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB cap for JSON import
const MAX_CHARGE_KG = 2000;
const MAX_REPS = 500;

const VALID_WEEKDAYS: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const WEEKDAY_FROM_JS_DAY: WeekdayCode[] = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

export const DEFAULT_DURATION_LEARNING: DurationLearningState = {
  facteurRythme: 1,
  nbSeancesApprises: 0,
  derniersEcarts: [],
  composantes: { ...DEFAULT_DURATION_LEARNING_COMPONENTS },
};

export function createDefaultUserProfile(): UserProfile {
  return {
    age: null,
    tailleCm: null,
    poidsKg: null,
    niveau: 'intermediaire',
    ancienneteMois: 6,
    objectifs: ['prise_masse'],
    objectifPrincipal: 'prise_masse',
    prioritesMusculaires: [],
    seancesParSemaine: 3,
    joursDisponibles: ['Lun', 'Mer', 'Ven'],
    dureeMaxSeanceMin: 60,
    sallePrefereeId: null,
    materielsPreferes: [],
    materielsEvites: [],
    exercicesFavorisIds: [],
    exercicesEvitesIds: [],
    limitations: [],
    validatedCautionExerciseIds: [],
    organisationPreferee: 'equilibre',
    questionnaireComplete: false,
  };
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function extractDateKey(dateStr: string): string {
  return dateStr.slice(0, 10);
}

export function formatReadableDate(dateStr: string): string {
  const key = extractDateKey(dateStr);
  const parts = key.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateStr;
  }
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  const jours = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const mois = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'août', 'sep', 'oct', 'nov', 'déc'];
  return `${jours[dateObj.getDay()]} ${String(d).padStart(2, '0')} ${mois[m - 1] ?? ''} ${y}`;
}

export function createInitialDatabase(): WorkoutDatabase {
  return {
    version: CURRENT_DB_VERSION,
    nextIds: {
      programme: 1,
      seance: 1,
      seanceExercice: 1,
      serie: 1,
    },
    programmes: [],
    seances: [],
    salles: [],
    preferences: {
      dureeReposDefaut: 90,
      sonFinRepos: true,
      objectifHebdo: 0,
    },
    durationLearning: {
      ...DEFAULT_DURATION_LEARNING,
      derniersEcarts: [],
      composantes: { ...DEFAULT_DURATION_LEARNING_COMPONENTS },
    },
    adaptationProposals: [],
    adaptationHistory: [],
  };
}

function buildSeanceExercicesFromProgramme(
  programme: Programme,
  nextIds: WorkoutDatabase['nextIds'],
): SeanceExercice[] {
  const sorted = [...programme.exercices].sort((a, b) => a.ordre - b.ordre);
  return sorted.map((pe) => {
    const catalogItem = EXERCICES_BY_ID.get(pe.exerciceId);
    const seId = nextIds.seanceExercice++;
    const series: SerieRecord[] = [];
    for (let i = 1; i <= pe.nombreSeries; i++) {
      series.push({
        id: nextIds.serie++,
        numero: i,
        charge: null,
        repetitions: null,
        statut: 'en_attente',
      });
    }
    return {
      id: seId,
      exerciceId: pe.exerciceId,
      nom: catalogItem?.nom ?? `Exercice #${pe.exerciceId}`,
      materiel: catalogItem?.materiel ?? '',
      ordre: pe.ordre,
      nombreSeries: pe.nombreSeries,
      repetitionsMin: pe.repetitionsMin,
      repetitionsMax: pe.repetitionsMax,
      statut: 'en_attente',
      muscles: catalogItem ? catalogItem.muscles.map((m) => ({ ...m })) : [],
      series,
    };
  });
}

export function generatePlanning(
  db: WorkoutDatabase,
  options?: { syncUnstartedFutureSeancesForProgrammeIds?: ReadonlySet<number> },
): WorkoutDatabase {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toDateKey(today);
  const syncSet = options?.syncUnstartedFutureSeancesForProgrammeIds;

  const nextIds = { ...db.nextIds };

  const activeProgIdsWithSchedule = new Set(
    db.programmes
      .filter((p) => p.actif && (p.joursPlanifies?.length ?? 0) > 0)
      .map((p) => p.id),
  );

  // Mark past planned workouts missed, and remove future auto-planned ones for deactivated/rescheduled programmes
  const cleanedSeances: Seance[] = db.seances
    .filter((s) => {
      if (s.statut !== 'prevue') return true;
      const dateKey = extractDateKey(s.date);
      if (dateKey < todayKey) return true;
      const prog = db.programmes.find((p) => p.id === s.programmeId);
      if (!prog || !prog.actif) return false;
      // Preserve explicitly rescheduled catch-up or single-moved sessions even on rest days
      if (s.estRattrapage || s.estDeplacee) return true;
      if (activeProgIdsWithSchedule.has(prog.id)) {
        const dt = new Date(`${dateKey}T12:00:00`);
        const weekday = WEEKDAY_FROM_JS_DAY[dt.getDay()];
        return prog.joursPlanifies?.includes(weekday) ?? true;
      }
      return true;
    })
    .map((s) => {
      const dateKey = extractDateKey(s.date);
      if (s.statut === 'prevue' && dateKey < todayKey) {
        return { ...s, statut: 'manquee' };
      }
      if (
        syncSet &&
        syncSet.has(s.programmeId) &&
        s.statut === 'prevue' &&
        !s.abandonnee &&
        !s.estRattrapage &&
        dateKey >= todayKey &&
        !s.exercices.some((ex) => ex.series.some((sr) => sr.statut === 'validee'))
      ) {
        const prog = db.programmes.find((p) => p.id === s.programmeId);
        if (prog) {
          return {
            ...s,
            nomProgramme: prog.nom,
            exercices: buildSeanceExercicesFromProgramme(prog, nextIds),
          };
        }
      }
      return s;
    });

  // Auto-schedule next 7 days for active programmes that define joursPlanifies
  // Track both current date and original scheduled date so moved/catch-up sessions never duplicate
  const existingPairs = new Set<string>();
  for (const s of cleanedSeances) {
    existingPairs.add(`${s.programmeId}::${extractDateKey(s.date)}`);
    if (s.dateInitialePrevue) {
      existingPairs.add(`${s.programmeId}::${extractDateKey(s.dateInitialePrevue)}`);
    }
  }

  const additions: Seance[] = [];
  for (const prog of db.programmes) {
    if (!prog.actif || !prog.joursPlanifies || prog.joursPlanifies.length === 0) {
      continue;
    }
    for (let offset = 0; offset < 7; offset++) {
      const targetDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const weekday = WEEKDAY_FROM_JS_DAY[targetDate.getDay()];
      if (!prog.joursPlanifies.includes(weekday)) continue;
      const dateKey = toDateKey(targetDate);
      const pairKey = `${prog.id}::${dateKey}`;
      if (existingPairs.has(pairKey)) continue;
      existingPairs.add(pairKey);

      additions.push({
        id: nextIds.seance++,
        programmeId: prog.id,
        nomProgramme: prog.nom,
        date: dateKey,
        statut: 'prevue',
        abandonnee: false,
        exercices: buildSeanceExercicesFromProgramme(prog, nextIds),
      });
    }
  }

  return {
    ...db,
    nextIds,
    seances: [...cleanedSeances, ...additions],
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeString(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizePositiveInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const rounded = Math.round(v);
  if (rounded < min || rounded > max) return fallback;
  return rounded;
}

function sanitizeTransitionSettings(raw: unknown): TransitionSettings | undefined {
  if (!isPlainObject(raw)) return undefined;
  const changementExerciceSec =
    typeof raw.changementExerciceSec === 'number' && Number.isFinite(raw.changementExerciceSec)
      ? sanitizePositiveInt(raw.changementExerciceSec, 0, 600, DEFAULT_TRANSITION_SETTINGS.changementExerciceSec ?? 20)
      : undefined;
  const deplacementSec =
    typeof raw.deplacementSec === 'number' && Number.isFinite(raw.deplacementSec)
      ? sanitizePositiveInt(raw.deplacementSec, 0, 600, DEFAULT_TRANSITION_SETTINGS.deplacementSec ?? 20)
      : undefined;
  const demontagePourcent =
    typeof raw.demontagePourcent === 'number' && Number.isFinite(raw.demontagePourcent)
      ? sanitizePositiveInt(raw.demontagePourcent, 0, 100, DEFAULT_TRANSITION_SETTINGS.demontagePourcent ?? 20)
      : undefined;
  const executionSerieSec =
    typeof raw.executionSerieSec === 'number' && Number.isFinite(raw.executionSerieSec)
      ? sanitizePositiveInt(raw.executionSerieSec, 15, 180, 40)
      : undefined;

  const elastiquesSec =
    typeof raw.elastiquesSec === 'number' && Number.isFinite(raw.elastiquesSec)
      ? sanitizePositiveInt(raw.elastiquesSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.elastiquesSec ?? 25)
      : undefined;

  return {
    pouliesSec: sanitizePositiveInt(raw.pouliesSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.pouliesSec),
    barresSec: sanitizePositiveInt(raw.barresSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.barresSec),
    halteresSec: sanitizePositiveInt(raw.halteresSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.halteresSec),
    machinesSec: sanitizePositiveInt(raw.machinesSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.machinesSec),
    ...(elastiquesSec !== undefined ? { elastiquesSec } : {}),
    corpsSec: sanitizePositiveInt(raw.corpsSec, 0, 1200, DEFAULT_TRANSITION_SETTINGS.corpsSec),
    memeMaterielPourcent: sanitizePositiveInt(
      raw.memeMaterielPourcent,
      0,
      100,
      DEFAULT_TRANSITION_SETTINGS.memeMaterielPourcent,
    ),
    ...(changementExerciceSec !== undefined ? { changementExerciceSec } : {}),
    ...(deplacementSec !== undefined ? { deplacementSec } : {}),
    ...(demontagePourcent !== undefined ? { demontagePourcent } : {}),
    ...(executionSerieSec !== undefined ? { executionSerieSec } : {}),
  };
}

function sanitizeAdaptation(raw: unknown): SeanceAdaptation | undefined {
  if (!isPlainObject(raw)) return undefined;
  const tempsDisponibleMin = sanitizePositiveInt(raw.tempsDisponibleMin, 5, 300, 0);
  if (tempsDisponibleMin <= 0) return undefined;

  const dureeEstimeeInitialeMin = sanitizePositiveInt(
    raw.dureeEstimeeInitialeMin,
    1,
    600,
    tempsDisponibleMin,
  );
  const dureeEstimeeAdapteeMin = sanitizePositiveInt(
    raw.dureeEstimeeAdapteeMin,
    1,
    600,
    tempsDisponibleMin,
  );
  const dureeMaterielMin =
    typeof raw.dureeMaterielMin === 'number' && Number.isFinite(raw.dureeMaterielMin)
      ? sanitizePositiveInt(raw.dureeMaterielMin, 0, 600, 0)
      : undefined;
  const dureeReposSec = sanitizePositiveInt(raw.dureeReposSec, 15, 600, 90);
  const dureeReposInitialeSec = sanitizePositiveInt(raw.dureeReposInitialeSec, 15, 600, 90);
  const exercicesInitiauxCount = sanitizePositiveInt(raw.exercicesInitiauxCount, 0, 100, 0);
  const seriesInitialesCount = sanitizePositiveInt(raw.seriesInitialesCount, 0, 500, 0);

  const exercicesSupprimes = Array.isArray(raw.exercicesSupprimes)
    ? raw.exercicesSupprimes
        .slice(0, 50)
        .map((item) => sanitizeString(item, 80))
        .filter(Boolean)
    : [];

  const seriesReduites = Array.isArray(raw.seriesReduites)
    ? raw.seriesReduites.slice(0, 50).flatMap((item) => {
        if (!isPlainObject(item)) return [];
        const nom = sanitizeString(item.nom, 80);
        if (!nom) return [];
        const avant = sanitizePositiveInt(item.avant, 1, 30, 3);
        const apres = sanitizePositiveInt(item.apres, 1, 30, 2);
        return [{ nom, avant, apres }];
      })
    : [];

  const musclesConserves = Array.isArray(raw.musclesConserves)
    ? Array.from(
        new Set(
          raw.musclesConserves
            .slice(0, 30)
            .map((item) => sanitizeString(item, 60))
            .filter(Boolean),
        ),
      )
    : [];

  return {
    tempsDisponibleMin,
    dureeEstimeeInitialeMin,
    dureeEstimeeAdapteeMin,
    ...(dureeMaterielMin !== undefined ? { dureeMaterielMin } : {}),
    dureeReposSec,
    dureeReposInitialeSec,
    exercicesInitiauxCount,
    seriesInitialesCount,
    exercicesSupprimes,
    seriesReduites,
    musclesConserves,
  };
}

function sanitizeCustomEquipments(raw: unknown): CustomEquipment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: CustomEquipment[] = raw.slice(0, 30).flatMap((item, idx) => {
    if (!isPlainObject(item)) return [];
    const id = sanitizePositiveInt(item.id, 1, 1_000_000, idx + 1);
    const nom = sanitizeString(item.nom, 60);
    const categorieReference = sanitizeString(item.categorieReference, 60);
    if (!nom || !categorieReference) return [];
    const tempsInstallationSec = sanitizePositiveInt(item.tempsInstallationSec, 0, 1200, 180);
    return [{ id, nom, categorieReference, tempsInstallationSec }];
  });
  return list.length > 0 ? list : undefined;
}

function sanitizeProfile(raw: unknown): UserProfile | undefined {
  if (!isPlainObject(raw)) return undefined;

  const validLevels = new Set<FitnessLevel>(['debutant', 'intermediaire', 'avance']);
  const validGoals = new Set<FitnessGoal>([
    'prise_masse',
    'force',
    'perte_graisse',
    'remise_en_forme',
    'endurance',
  ]);
  const validLimitations = new Set<PhysicalLimitation>([
    'epaules',
    'bas_du_dos',
    'genoux',
    'poignets_coudes',
    'cervicales',
  ]);
  const validOrgs = new Set<OrganisationPreference>(['equilibre', 'rapide', 'intensif']);
  const validWeekdays = new Set<WeekdayCode>(VALID_WEEKDAYS);

  const niveauRaw = sanitizeString(raw.niveau, 30) as FitnessLevel;
  const niveau: FitnessLevel = validLevels.has(niveauRaw) ? niveauRaw : 'intermediaire';

  const objectifsRaw = Array.isArray(raw.objectifs)
    ? raw.objectifs
        .map((g) => sanitizeString(g, 30) as FitnessGoal)
        .filter((g) => validGoals.has(g))
    : [];
  const objectifs: FitnessGoal[] =
    objectifsRaw.length > 0 ? Array.from(new Set(objectifsRaw)) : ['prise_masse'];

  const objPrincipalRaw = sanitizeString(raw.objectifPrincipal, 30) as FitnessGoal;
  const objectifPrincipal: FitnessGoal = validGoals.has(objPrincipalRaw)
    ? objPrincipalRaw
    : objectifs[0];
  if (!objectifs.includes(objectifPrincipal)) {
    objectifs.unshift(objectifPrincipal);
  }

  const joursDisponiblesRaw = Array.isArray(raw.joursDisponibles)
    ? raw.joursDisponibles
        .map((d) => sanitizeString(d, 10) as WeekdayCode)
        .filter((d) => validWeekdays.has(d))
    : [];
  const joursDisponibles = Array.from(new Set(joursDisponiblesRaw));

  const limitations = Array.isArray(raw.limitations)
    ? Array.from(
        new Set(
          raw.limitations
            .map((l) => sanitizeString(l, 30) as PhysicalLimitation)
            .filter((l) => validLimitations.has(l)),
        ),
      )
    : [];

  const prioritesMusculaires = Array.isArray(raw.prioritesMusculaires)
    ? Array.from(
        new Set(
          raw.prioritesMusculaires
            .slice(0, 12)
            .map((m) => sanitizeString(m, 40))
            .filter(Boolean),
        ),
      )
    : [];

  const sanitizeIdList = (arr: unknown) =>
    Array.isArray(arr)
      ? Array.from(
          new Set(
            arr
              .slice(0, 100)
              .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
              .map((v) => Math.round(v)),
          ),
        )
      : [];

  const orgRaw = sanitizeString(raw.organisationPreferee, 20) as OrganisationPreference;
  const organisationPreferee: OrganisationPreference = validOrgs.has(orgRaw)
    ? orgRaw
    : 'equilibre';

  const validEquipPrefs = new Set<EquipmentPreferenceCategory>([
    'poids_du_corps',
    'halteres',
    'poulies',
    'barres',
    'machines',
    'kettlebell_elastiques',
  ]);
  const materielsPreferes = Array.isArray(raw.materielsPreferes)
    ? Array.from(
        new Set(
          raw.materielsPreferes.filter((x): x is EquipmentPreferenceCategory =>
            validEquipPrefs.has(x as EquipmentPreferenceCategory),
          ),
        ),
      )
    : [];
  const materielsPreferesSet = new Set(materielsPreferes);
  const materielsEvites = Array.isArray(raw.materielsEvites)
    ? Array.from(
        new Set(
          raw.materielsEvites.filter(
            (x): x is EquipmentPreferenceCategory =>
              validEquipPrefs.has(x as EquipmentPreferenceCategory) && !materielsPreferesSet.has(x),
          ),
        ),
      )
    : [];

  return {
    age:
      typeof raw.age === 'number' && Number.isFinite(raw.age) && raw.age >= 12 && raw.age <= 100
        ? Math.round(raw.age)
        : null,
    tailleCm:
      typeof raw.tailleCm === 'number' &&
      Number.isFinite(raw.tailleCm) &&
      raw.tailleCm >= 100 &&
      raw.tailleCm <= 250
        ? Math.round(raw.tailleCm)
        : null,
    poidsKg:
      typeof raw.poidsKg === 'number' &&
      Number.isFinite(raw.poidsKg) &&
      raw.poidsKg >= 30 &&
      raw.poidsKg <= 300
        ? Math.round(raw.poidsKg * 10) / 10
        : null,
    niveau,
    ancienneteMois: sanitizePositiveInt(raw.ancienneteMois, 0, 600, 6),
    objectifs,
    objectifPrincipal,
    prioritesMusculaires,
    seancesParSemaine: sanitizePositiveInt(raw.seancesParSemaine, 1, 7, 3),
    joursDisponibles,
    dureeMaxSeanceMin: sanitizePositiveInt(raw.dureeMaxSeanceMin, 20, 180, 60),
    sallePrefereeId:
      typeof raw.sallePrefereeId === 'number' &&
      Number.isFinite(raw.sallePrefereeId) &&
      raw.sallePrefereeId > 0
        ? Math.round(raw.sallePrefereeId)
        : null,
    materielsPreferes,
    materielsEvites,
    exercicesFavorisIds: sanitizeIdList(raw.exercicesFavorisIds),
    exercicesEvitesIds: sanitizeIdList(raw.exercicesEvitesIds),
    limitations,
    ...(Array.isArray(raw.validatedCautionExerciseIds)
      ? { validatedCautionExerciseIds: sanitizeIdList(raw.validatedCautionExerciseIds) }
      : {}),
    organisationPreferee,
    questionnaireComplete: Boolean(raw.questionnaireComplete),
    ...(raw.questionnaireIgnore ? { questionnaireIgnore: true } : {}),
    ...(() => {
      const updatedAt = sanitizeString(raw.updatedAt, 40);
      return /^\d{4}-\d{2}-\d{2}/.test(updatedAt) ? { updatedAt } : {};
    })(),
  };
}

function sanitizeSignedInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const rounded = Math.round(raw);
  return Math.max(min, Math.min(max, rounded));
}

function sanitizeDurationLearning(raw: unknown): DurationLearningState {
  if (!isPlainObject(raw)) {
    return {
      ...DEFAULT_DURATION_LEARNING,
      derniersEcarts: [],
      composantes: { ...DEFAULT_DURATION_LEARNING_COMPONENTS },
    };
  }
  const facteurRaw =
    typeof raw.facteurRythme === 'number' && Number.isFinite(raw.facteurRythme)
      ? Math.max(0.65, Math.min(1.8, Math.round(raw.facteurRythme * 1000) / 1000))
      : 1;
  const nbSeancesApprises = sanitizePositiveInt(raw.nbSeancesApprises, 0, 5000, 0);
  const derniersEcarts = Array.isArray(raw.derniersEcarts)
    ? raw.derniersEcarts.slice(-20).flatMap((item) => {
        if (!isPlainObject(item)) return [];
        const date = sanitizeString(item.date, 40);
        if (!date) return [];
        const estimeMin = sanitizePositiveInt(item.estimeMin, 1, 300, 45);
        const reelMin = sanitizePositiveInt(item.reelMin, 1, 360, 45);
        const estimeTravailMin =
          typeof item.estimeTravailMin === 'number' && Number.isFinite(item.estimeTravailMin)
            ? sanitizePositiveInt(item.estimeTravailMin, 0, 300, 0)
            : undefined;
        const estimeReposMin =
          typeof item.estimeReposMin === 'number' && Number.isFinite(item.estimeReposMin)
            ? sanitizePositiveInt(item.estimeReposMin, 0, 300, 0)
            : undefined;
        const estimeMaterielMin =
          typeof item.estimeMaterielMin === 'number' && Number.isFinite(item.estimeMaterielMin)
            ? sanitizePositiveInt(item.estimeMaterielMin, 0, 300, 0)
            : undefined;
        return [
          {
            date,
            estimeMin,
            reelMin,
            ...(estimeTravailMin !== undefined ? { estimeTravailMin } : {}),
            ...(estimeReposMin !== undefined ? { estimeReposMin } : {}),
            ...(estimeMaterielMin !== undefined ? { estimeMaterielMin } : {}),
          },
        ];
      })
    : [];

  const rawComp = isPlainObject(raw.composantes) ? raw.composantes : null;
  const composantes: DurationLearningComponents = rawComp
    ? {
        pouliesSecDelta: sanitizeSignedInt(rawComp.pouliesSecDelta, -120, 360, 0),
        barresSecDelta: sanitizeSignedInt(rawComp.barresSecDelta, -120, 360, 0),
        halteresSecDelta: sanitizeSignedInt(rawComp.halteresSecDelta, -90, 240, 0),
        machinesSecDelta: sanitizeSignedInt(rawComp.machinesSecDelta, -60, 180, 0),
        ...(typeof rawComp.elastiquesSecDelta === 'number' &&
        Number.isFinite(rawComp.elastiquesSecDelta)
          ? {
              elastiquesSecDelta: sanitizeSignedInt(
                rawComp.elastiquesSecDelta,
                -60,
                180,
                0,
              ),
            }
          : {}),
        corpsSecDelta: sanitizeSignedInt(rawComp.corpsSecDelta, -60, 180, 0),
        transitionDeltaSec: sanitizeSignedInt(rawComp.transitionDeltaSec, -20, 60, 0),
        executionFacteur:
          typeof rawComp.executionFacteur === 'number' && Number.isFinite(rawComp.executionFacteur)
            ? Math.max(0.75, Math.min(1.45, Math.round(rawComp.executionFacteur * 1000) / 1000))
            : 1,
      }
    : { ...DEFAULT_DURATION_LEARNING_COMPONENTS };

  return {
    facteurRythme: facteurRaw,
    nbSeancesApprises,
    derniersEcarts,
    composantes,
  };
}

function sanitizeAdaptationProposals(raw: unknown): AdaptationProposal[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set([
    'increase_load',
    'increase_reps',
    'adjust_sets',
    'adjust_rest',
    'deload_week',
    'replace_exercise',
    'reorganize_schedule',
  ]);
  const validStatuses = new Set(['en_attente', 'acceptee', 'refusee']);
  const validDays = new Set<WeekdayCode>(VALID_WEEKDAYS);

  return raw.slice(0, 100).flatMap((item) => {
    if (!isPlainObject(item)) return [];
    const id = sanitizeString(item.id, 80);
    const semaineCle = sanitizeString(item.semaineCle, 20);
    const type = sanitizeString(item.type, 30) as AdaptationProposal['type'];
    const titre = sanitizeString(item.titre, 120);
    const raison = sanitizeString(item.raison, 400);
    if (!id || !semaineCle || !validTypes.has(type) || !titre || !raison) return [];
    const programmeId = sanitizePositiveInt(item.programmeId, 1, 1_000_000, 1);
    const nomProgramme = sanitizeString(item.nomProgramme, 80) || 'Programme';
    const statutRaw = sanitizeString(item.statut, 20) as AdaptationProposal['statut'];
    const statut = validStatuses.has(statutRaw) ? statutRaw : 'en_attente';
    const createdAt = sanitizeString(item.createdAt, 40) || new Date().toISOString();

    const proposal: AdaptationProposal = {
      id,
      semaineCle,
      type,
      titre,
      raison,
      programmeId,
      nomProgramme,
      statut,
      createdAt,
    };

    if (typeof item.exerciceId === 'number' && item.exerciceId > 0) {
      proposal.exerciceId = Math.round(item.exerciceId);
    }
    if (typeof item.nomExercice === 'string' && item.nomExercice.trim()) {
      proposal.nomExercice = sanitizeString(item.nomExercice, 80);
    }
    if (typeof item.remplacementExerciceId === 'number' && item.remplacementExerciceId > 0) {
      proposal.remplacementExerciceId = Math.round(item.remplacementExerciceId);
    }
    if (typeof item.remplacementNom === 'string' && item.remplacementNom.trim()) {
      proposal.remplacementNom = sanitizeString(item.remplacementNom, 80);
    }
    if (typeof item.nouveauSeries === 'number' && Number.isFinite(item.nouveauSeries)) {
      proposal.nouveauSeries = sanitizePositiveInt(item.nouveauSeries, 1, 15, 3);
    }
    if (typeof item.nouveauRepsMin === 'number' && Number.isFinite(item.nouveauRepsMin)) {
      proposal.nouveauRepsMin = sanitizePositiveInt(item.nouveauRepsMin, 1, 100, 8);
    }
    if (typeof item.nouveauRepsMax === 'number' && Number.isFinite(item.nouveauRepsMax)) {
      proposal.nouveauRepsMax = sanitizePositiveInt(item.nouveauRepsMax, 1, 150, 12);
    }
    if (typeof item.nouveauReposSec === 'number' && Number.isFinite(item.nouveauReposSec)) {
      proposal.nouveauReposSec = sanitizePositiveInt(item.nouveauReposSec, 30, 300, 90);
    }
    if (typeof item.chargeSuggereeKg === 'number' && Number.isFinite(item.chargeSuggereeKg)) {
      proposal.chargeSuggereeKg = Math.max(0, Math.round(item.chargeSuggereeKg * 10) / 10);
    }
    if (Array.isArray(item.nouveauJours)) {
      proposal.nouveauJours = item.nouveauJours
        .map((d) => sanitizeString(d, 10) as WeekdayCode)
        .filter((d) => validDays.has(d));
    }
    if (typeof item.consequence === 'string' && item.consequence.trim()) {
      proposal.consequence = sanitizeString(item.consequence, 240);
    }
    if (item.adaptationScope === 'locale' || item.adaptationScope === 'generale') {
      proposal.adaptationScope = item.adaptationScope;
    }
    if (typeof item.appliedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.appliedAt)) {
      proposal.appliedAt = sanitizeString(item.appliedAt, 40);
    }

    return [proposal];
  });
}

function sanitizeAdaptationHistory(raw: unknown): AppliedAdaptationRecord[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set([
    'increase_load',
    'increase_reps',
    'adjust_sets',
    'adjust_rest',
    'deload_week',
    'replace_exercise',
    'reorganize_schedule',
  ]);
  return raw.slice(0, 120).flatMap((item) => {
    if (!isPlainObject(item)) return [];
    const id = sanitizeString(item.id, 80);
    const proposalId = sanitizeString(item.proposalId, 80);
    const type = sanitizeString(item.type, 30) as AppliedAdaptationRecord['type'];
    const resume = sanitizeString(item.resume, 240);
    const appliedAt = sanitizeString(item.appliedAt, 40);
    if (!id || !proposalId || !validTypes.has(type) || !resume || !appliedAt) return [];
    const record: AppliedAdaptationRecord = {
      id,
      proposalId,
      type,
      programmeId: sanitizePositiveInt(item.programmeId, 1, 1_000_000, 1),
      nomProgramme: sanitizeString(item.nomProgramme, 80) || 'Programme',
      resume,
      appliedAt,
    };
    if (typeof item.exerciceId === 'number' && item.exerciceId > 0) {
      record.exerciceId = Math.round(item.exerciceId);
    }
    if (typeof item.nomExercice === 'string' && item.nomExercice.trim()) {
      record.nomExercice = sanitizeString(item.nomExercice, 80);
    }
    if (typeof item.consequence === 'string' && item.consequence.trim()) {
      record.consequence = sanitizeString(item.consequence, 240);
    }
    return [record];
  });
}

export interface SanitizeOptions {
  recoverPartial?: boolean;
  warnings?: string[];
}

export function validateAndSanitizeDatabase(
  raw: unknown,
  options: SanitizeOptions = {},
): WorkoutDatabase {
  const recoverPartial = Boolean(options.recoverPartial);
  const warnings = options.warnings;

  if (!isPlainObject(raw)) {
    throw new Error('Format de sauvegarde invalide (objet attendu).');
  }
  if (!Array.isArray(raw.programmes) || !Array.isArray(raw.seances)) {
    throw new Error('Structure de sauvegarde invalide (programmes ou séances manquants).');
  }

  let maxProgId = 1;
  let maxSeanceId = 1;
  let maxSeanceExId = 1;
  let maxSerieId = 1;

  const validStrategies = new Set<ProgrammeStrategie>([
    'equilibre',
    'optimise',
    'objectif',
    'manuel',
  ]);
  const validWeekdaysSet = new Set<WeekdayCode>(VALID_WEEKDAYS);

  const programmes: Programme[] = [];
  for (let idx = 0; idx < Math.min(raw.programmes.length, 200); idx++) {
    const item = raw.programmes[idx];
    try {
      if (!isPlainObject(item)) throw new Error(`Programme #${idx + 1} invalide.`);
      const id = sanitizePositiveInt(item.id, 1, 1_000_000, idx + 1);
      maxProgId = Math.max(maxProgId, id + 1);
      const nom = sanitizeString(item.nom, 80);
      if (!nom) throw new Error(`Nom de programme manquant (#${idx + 1}).`);
      const actif = typeof item.actif === 'boolean' ? item.actif : true;
      const salleId =
        typeof item.salleId === 'number' && Number.isFinite(item.salleId) && item.salleId > 0
          ? Math.round(item.salleId)
          : null;
      const strategieRaw = sanitizeString(item.strategie, 20) as ProgrammeStrategie;
      const strategie = validStrategies.has(strategieRaw) ? strategieRaw : undefined;
      const joursPlanifies = Array.isArray(item.joursPlanifies)
        ? Array.from(
            new Set(
              item.joursPlanifies
                .map((d) => sanitizeString(d, 10) as WeekdayCode)
                .filter((d) => validWeekdaysSet.has(d)),
            ),
          )
        : undefined;
      const rationale = sanitizeString(item.rationale, 240) || undefined;
      const planGroupId = sanitizeString(item.planGroupId, 60) || undefined;

      const rawExs = Array.isArray(item.exercices) ? item.exercices : [];
      const fallbackExId = EXERCICES_CATALOG[0]?.id ?? 10001;
      const exercices: ProgrammeExercice[] = [];
      for (let peIdx = 0; peIdx < Math.min(rawExs.length, 200); peIdx++) {
        const pe = rawExs[peIdx];
        if (!isPlainObject(pe)) {
          if (recoverPartial) {
            warnings?.push(`Exercice corrompu ignoré dans le programme « ${nom} ».`);
            continue;
          }
          throw new Error(`Exercice invalide dans ${nom}.`);
        }
        const exerciceId = sanitizePositiveInt(pe.exerciceId, 1, 100_000, fallbackExId);
        const ordre = sanitizePositiveInt(pe.ordre, 1, 200, peIdx + 1);
        const nombreSeries = sanitizePositiveInt(pe.nombreSeries, 1, 20, 3);
        const repetitionsMin = sanitizePositiveInt(pe.repetitionsMin, 1, 200, 8);
        const repetitionsMax = sanitizePositiveInt(
          pe.repetitionsMax,
          repetitionsMin,
          300,
          Math.max(repetitionsMin, 12),
        );
        const chargeCibleKg =
          typeof pe.chargeCibleKg === 'number' &&
          Number.isFinite(pe.chargeCibleKg) &&
          pe.chargeCibleKg >= 0 &&
          pe.chargeCibleKg <= MAX_CHARGE_KG
            ? Math.round(pe.chargeCibleKg * 100) / 100
            : undefined;
        exercices.push({
          exerciceId,
          ordre,
          nombreSeries,
          repetitionsMin,
          repetitionsMax,
          ...(chargeCibleKg !== undefined ? { chargeCibleKg } : {}),
        });
      }
      programmes.push({
        id,
        nom,
        actif,
        salleId,
        ...(strategie ? { strategie } : {}),
        ...(joursPlanifies && joursPlanifies.length > 0 ? { joursPlanifies } : {}),
        ...(rationale ? { rationale } : {}),
        ...(planGroupId ? { planGroupId } : {}),
        exercices,
      });
    } catch (err) {
      if (!recoverPartial) throw err;
      warnings?.push(err instanceof Error ? err.message : `Programme #${idx + 1} ignoré.`);
    }
  }

  const validSeanceStatuts = new Set(['prevue', 'en_cours', 'terminee', 'manquee']);
  const validExStatuts = new Set(['en_attente', 'en_cours', 'termine', 'non_effectue']);
  const validSerieStatuts = new Set(['en_attente', 'validee', 'non_effectuee']);

  const seances: Seance[] = [];
  for (let sIdx = 0; sIdx < Math.min(raw.seances.length, 20_000); sIdx++) {
    const s = raw.seances[sIdx];
    try {
      if (!isPlainObject(s)) throw new Error(`Séance #${sIdx + 1} invalide.`);
      const id = sanitizePositiveInt(s.id, 1, 10_000_000, sIdx + 1);
      maxSeanceId = Math.max(maxSeanceId, id + 1);
      const programmeId = sanitizePositiveInt(s.programmeId, 1, 1_000_000, 1);
      const nomProgramme = sanitizeString(s.nomProgramme, 80) || 'Séance';
      const date = sanitizeString(s.date, 40);
      if (!/^\d{4}-\d{2}-\d{2}/.test(date)) {
        throw new Error(`Date invalide dans la séance "${nomProgramme}".`);
      }
      const statutRaw = sanitizeString(s.statut, 20);
      const statut = (validSeanceStatuts.has(statutRaw) ? statutRaw : 'prevue') as Seance['statut'];
      const abandonnee = Boolean(s.abandonnee);
      const startedAtMs =
        typeof s.startedAtMs === 'number' &&
        Number.isFinite(s.startedAtMs) &&
        s.startedAtMs > 0 &&
        s.startedAtMs <= 8_640_000_000_000_000
          ? Math.round(s.startedAtMs)
          : undefined;
      const restEndTimeMs =
        statut === 'en_cours' &&
        typeof s.restEndTimeMs === 'number' &&
        Number.isFinite(s.restEndTimeMs) &&
        s.restEndTimeMs > 0 &&
        s.restEndTimeMs <= 8_640_000_000_000_000
          ? Math.round(s.restEndTimeMs)
          : undefined;
      const dureeSecondes =
        typeof s.dureeSecondes === 'number' &&
        Number.isFinite(s.dureeSecondes) &&
        s.dureeSecondes >= 0 &&
        s.dureeSecondes <= 86400
          ? Math.round(s.dureeSecondes)
          : undefined;

      const rawExs = Array.isArray(s.exercices) ? s.exercices : [];
      const exercices: SeanceExercice[] = [];
      for (let eIdx = 0; eIdx < Math.min(rawExs.length, 200); eIdx++) {
        const ex = rawExs[eIdx];
        if (!isPlainObject(ex)) {
          if (recoverPartial) {
            warnings?.push(`Exercice invalide ignoré dans « ${nomProgramme} ».`);
            continue;
          }
          throw new Error(`Exercice invalide dans la séance "${nomProgramme}".`);
        }
        const exRowId = sanitizePositiveInt(ex.id, 1, 10_000_000, maxSeanceExId);
        maxSeanceExId = Math.max(maxSeanceExId, exRowId + 1);
        // Preserve 0 for legacy CSV-imported exercises not found in catalog
        const exerciceId =
          typeof ex.exerciceId === 'number' && Number.isFinite(ex.exerciceId) && ex.exerciceId >= 0
            ? Math.min(100_000, Math.round(ex.exerciceId))
            : 0;
        const catalog = exerciceId > 0 ? EXERCICES_BY_ID.get(exerciceId) : undefined;
        const nom = sanitizeString(ex.nom, 80) || catalog?.nom || 'Exercice';
        const materiel = sanitizeString(ex.materiel, 80) || catalog?.materiel || '';
        const ordre = sanitizePositiveInt(ex.ordre, 1, 200, eIdx + 1);
        const nombreSeries = sanitizePositiveInt(ex.nombreSeries, 1, 20, 3);
        const repetitionsMin = sanitizePositiveInt(ex.repetitionsMin, 1, 200, 8);
        const repetitionsMax = sanitizePositiveInt(
          ex.repetitionsMax,
          repetitionsMin,
          300,
          Math.max(repetitionsMin, 12),
        );
        const exStatutRaw = sanitizeString(ex.statut, 20);
        const exStatut = (
          validExStatuts.has(exStatutRaw) ? exStatutRaw : 'en_attente'
        ) as SeanceExercice['statut'];

        const muscles = catalog
          ? catalog.muscles.map((m) => ({ ...m }))
          : Array.isArray(ex.muscles)
            ? ex.muscles
                .filter(
                  (m): m is { muscle: string; role: 'principal' | 'secondaire' } =>
                    isPlainObject(m) &&
                    typeof m.muscle === 'string' &&
                    (m.role === 'principal' || m.role === 'secondaire'),
                )
                .map((m) => ({ muscle: sanitizeString(m.muscle, 50), role: m.role }))
            : [];

        const rawSeries = Array.isArray(ex.series) ? ex.series : [];
        const series: SerieRecord[] = [];
        for (let srIdx = 0; srIdx < Math.min(rawSeries.length, 30); srIdx++) {
          const sr = rawSeries[srIdx];
          if (!isPlainObject(sr)) {
            if (recoverPartial) {
              warnings?.push(`Série corrompue ignorée dans « ${nom} ».`);
              continue;
            }
            throw new Error(`Série invalide dans ${nom}.`);
          }
          const srId = sanitizePositiveInt(sr.id, 1, 50_000_000, maxSerieId);
          maxSerieId = Math.max(maxSerieId, srId + 1);
          const numero = sanitizePositiveInt(sr.numero, 1, 30, srIdx + 1);
          const charge =
            typeof sr.charge === 'number' &&
            Number.isFinite(sr.charge) &&
            sr.charge >= 0 &&
            sr.charge <= MAX_CHARGE_KG
              ? Math.round(sr.charge * 100) / 100
              : null;
          const repetitions =
            typeof sr.repetitions === 'number' &&
            Number.isFinite(sr.repetitions) &&
            sr.repetitions >= 0 &&
            sr.repetitions <= MAX_REPS
              ? Math.round(sr.repetitions)
              : null;
          const srStatutRaw = sanitizeString(sr.statut, 20);
          let srStatut = (
            validSerieStatuts.has(srStatutRaw) ? srStatutRaw : 'en_attente'
          ) as SerieRecord['statut'];
          if (srStatut === 'validee' && repetitions === null) {
            srStatut = 'non_effectuee';
          }
          series.push({ id: srId, numero, charge, repetitions, statut: srStatut });
        }

        exercices.push({
          id: exRowId,
          exerciceId,
          nom,
          materiel,
          ordre,
          nombreSeries,
          repetitionsMin,
          repetitionsMax,
          statut: exStatut,
          muscles,
          series,
        });
      }

      const adaptation = sanitizeAdaptation(s.adaptation);
      const rpeGlobal =
        typeof s.rpeGlobal === 'number' && Number.isFinite(s.rpeGlobal)
          ? sanitizePositiveInt(s.rpeGlobal, 1, 10, 0) || undefined
          : undefined;
      const fatigueRessentie =
        typeof s.fatigueRessentie === 'number' && Number.isFinite(s.fatigueRessentie)
          ? sanitizePositiveInt(s.fatigueRessentie, 1, 5, 0) || undefined
          : undefined;
      const dureeEstimeeInitialeMin =
        typeof s.dureeEstimeeInitialeMin === 'number' &&
        Number.isFinite(s.dureeEstimeeInitialeMin)
          ? sanitizePositiveInt(s.dureeEstimeeInitialeMin, 1, 600, 0) || undefined
          : undefined;
      const commentairePostSeance = sanitizeString(s.commentairePostSeance, 300) || undefined;
      const dateInitialeRaw = sanitizeString(s.dateInitialePrevue, 20);
      const dateInitialePrevue = /^\d{4}-\d{2}-\d{2}$/.test(dateInitialeRaw)
        ? dateInitialeRaw
        : undefined;
      const estRattrapage = s.estRattrapage === true ? true : undefined;
      const estDeplacee = s.estDeplacee === true ? true : undefined;
      const rattrapageLeRaw = sanitizeString(s.rattrapageLe, 40);
      const rattrapageLe = /^\d{4}-\d{2}-\d{2}/.test(rattrapageLeRaw)
        ? rattrapageLeRaw
        : undefined;

      seances.push({
        id,
        programmeId,
        nomProgramme,
        date,
        statut,
        abandonnee,
        exercices,
        ...(startedAtMs !== undefined ? { startedAtMs } : {}),
        ...(restEndTimeMs !== undefined ? { restEndTimeMs } : {}),
        dureeSecondes,
        ...(dureeEstimeeInitialeMin !== undefined ? { dureeEstimeeInitialeMin } : {}),
        ...(rpeGlobal !== undefined ? { rpeGlobal } : {}),
        ...(fatigueRessentie !== undefined ? { fatigueRessentie } : {}),
        ...(commentairePostSeance ? { commentairePostSeance } : {}),
        ...(adaptation ? { adaptation } : {}),
        ...(dateInitialePrevue ? { dateInitialePrevue } : {}),
        ...(estRattrapage ? { estRattrapage } : {}),
        ...(estDeplacee ? { estDeplacee } : {}),
        ...(rattrapageLe ? { rattrapageLe } : {}),
      });
    } catch (err) {
      if (!recoverPartial) throw err;
      warnings?.push(err instanceof Error ? err.message : `Séance #${sIdx + 1} ignorée.`);
    }
  }

  const validSalleTypes = new Set<SalleType>(['commerciale', 'home_gym', 'modulable']);
  const rawSalles = Array.isArray(raw.salles) ? raw.salles : [];
  const salles: Salle[] = rawSalles.slice(0, 50).flatMap((item, idx) => {
    if (!isPlainObject(item)) return [];
    const id = sanitizePositiveInt(item.id, 1, 1_000_000, idx + 1);
    const nom = sanitizeString(item.nom, 60);
    if (!nom) return [];
    const materiels = Array.isArray(item.materiels)
      ? Array.from(
          new Set(
            item.materiels
              .map((m) => sanitizeString(m, 60))
              .filter(Boolean),
          ),
        )
      : [];
    const materielsPersonnalises = sanitizeCustomEquipments(item.materielsPersonnalises);
    const tempsTransition = sanitizeTransitionSettings(item.tempsTransition);
    const typeSalleRaw = sanitizeString(item.typeSalle, 20) as SalleType;
    const typeSalle = validSalleTypes.has(typeSalleRaw) ? typeSalleRaw : undefined;
    return [
      {
        id,
        nom,
        materiels,
        ...(materielsPersonnalises ? { materielsPersonnalises } : {}),
        ...(tempsTransition ? { tempsTransition } : {}),
        ...(typeSalle ? { typeSalle } : {}),
      },
    ];
  });

  const rawPrefs = isPlainObject(raw.preferences) ? raw.preferences : {};
  const rawVersion = typeof raw.version === 'number' ? raw.version : 1;
  let objectifHebdo = sanitizePositiveInt(rawPrefs.objectifHebdo, 0, 14, 0);
  if (rawVersion < 3 && programmes.length === 0 && seances.length === 0 && objectifHebdo === 4) {
    objectifHebdo = 0;
  }

  const prefsTransition = sanitizeTransitionSettings(rawPrefs.tempsTransition);

  const rawLangue =
    rawPrefs.langue === 'fr' || rawPrefs.langue === 'en'
      ? rawPrefs.langue
      : undefined;

  const preferences: UserPreferences = {
    dureeReposDefaut: sanitizePositiveInt(rawPrefs.dureeReposDefaut, 15, 600, 90),
    sonFinRepos: typeof rawPrefs.sonFinRepos === 'boolean' ? rawPrefs.sonFinRepos : true,
    objectifHebdo,
    ...(prefsTransition ? { tempsTransition: prefsTransition } : {}),
    ...(rawLangue ? { langue: rawLangue } : {}),
  };

  const profile = sanitizeProfile(raw.profile);
  const durationLearning = sanitizeDurationLearning(raw.durationLearning);
  const adaptationProposals = sanitizeAdaptationProposals(raw.adaptationProposals);
  const adaptationHistory = sanitizeAdaptationHistory(raw.adaptationHistory);
  const lastWeeklyReviewKey = sanitizeString(raw.lastWeeklyReviewKey, 20) || undefined;
  const updatedAtRaw = sanitizeString(raw.updatedAt, 40);
  const updatedAt = /^\d{4}-\d{2}-\d{2}/.test(updatedAtRaw) ? updatedAtRaw : undefined;

  return {
    version: CURRENT_DB_VERSION,
    csvHistoryImported:
      typeof raw.csvHistoryImported === 'boolean' ? raw.csvHistoryImported : false,
    nextIds: {
      programme: maxProgId,
      seance: maxSeanceId,
      seanceExercice: maxSeanceExId,
      serie: maxSerieId,
    },
    programmes,
    seances,
    salles,
    preferences,
    ...(profile ? { profile } : {}),
    durationLearning,
    adaptationProposals,
    adaptationHistory,
    ...(lastWeeklyReviewKey ? { lastWeeklyReviewKey } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function hasNonEmptyUserData(db: WorkoutDatabase): boolean {
  return (
    db.programmes.length > 0 ||
    db.seances.length > 0 ||
    (db.salles?.length ?? 0) > 0 ||
    Boolean(db.profile?.questionnaireComplete)
  );
}

function getDatabaseRichnessScore(db: WorkoutDatabase): number {
  let validSets = 0;
  for (const s of db.seances) {
    for (const ex of s.exercices) {
      for (const sr of ex.series) {
        if (sr.statut === 'validee') validSets++;
      }
    }
  }
  return (
    db.seances.length * 100 +
    validSets * 10 +
    db.programmes.length * 50 +
    (db.salles?.length ?? 0) * 10 +
    (db.profile?.questionnaireComplete ? 25 : 0)
  );
}

function findLegacyStoragePayload(): { key: string; rawText: string } | null {
  for (const legacyKey of LEGACY_STORAGE_KEYS) {
    const raw = readLocalStorageRaw(legacyKey);
    if (raw && raw.trim().length > 0) {
      return { key: legacyKey, rawText: raw };
    }
  }
  return null;
}

export function loadDatabase(): WorkoutDatabase {
  const rawPrimary = readLocalStorageRaw(STORAGE_KEY);
  const legacyHit = rawPrimary ? null : findLegacyStoragePayload();
  const rawText = rawPrimary ?? legacyHit?.rawText ?? null;

  if (!rawText) {
    // Do NOT overwrite storage yet: primary IndexedDB hydration on mount may hold real user data
    return createInitialDatabase();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    saveQuarantineRecordSync(
      rawText,
      'Contenu JSON local illisible ou tronqué.',
      'localStorage',
    );
    const snapshot = getBackupSnapshotSync();
    if (snapshot) {
      try {
        const recovered = generatePlanning(
          validateAndSanitizeDatabase(JSON.parse(snapshot.json), { recoverPartial: true }),
        );
        publishStorageStatus({
          level: 'warning',
          code: 'recovered_from_snapshot',
          message:
            'Donnée locale endommagée mise en quarantaine. Restauration effectuée depuis le dernier instantané sain.',
          timestamp: new Date().toISOString(),
        });
        return recovered;
      } catch {
        // Snapshot also unreadable, fall through to safe in-memory fallback without overwriting localStorage
      }
    }
    publishStorageStatus({
      level: 'error',
      code: 'quarantined',
      message:
        'Donnée locale endommagée détectée et mise en quarantaine sans écrasement. Ouvre Paramètres pour exporter ou restaurer.',
      timestamp: new Date().toISOString(),
    });
    return createInitialDatabase();
  }

  const rawVersion =
    isPlainObject(parsed) && typeof parsed.version === 'number' ? parsed.version : 1;
  const partialWarnings: string[] = [];

  try {
    const sanitized = validateAndSanitizeDatabase(parsed, {
      recoverPartial: true,
      warnings: partialWarnings,
    });
    const updated = generatePlanning(sanitized);

    if (rawVersion < CURRENT_DB_VERSION && hasNonEmptyUserData(updated)) {
      saveBackupSnapshotSync('pre_migration', rawVersion, rawText);
    }

    if (partialWarnings.length > 0) {
      saveQuarantineRecordSync(
        rawText,
        `Récupération partielle (${partialWarnings.length} élément(s) endommagé(s) isolé(s)).`,
        'localStorage',
      );
      publishStorageStatus({
        level: 'warning',
        code: 'partial_recovery',
        message: `${partialWarnings.length} élément(s) endommagé(s) ont été isolés pour préserver le reste de ton historique. Une copie brute est conservée en quarantaine.`,
        timestamp: new Date().toISOString(),
      });
    }

    // Persist migrated legacy/v<5 database without overwriting if quarantine blocked empty reset
    if (legacyHit || rawVersion < CURRENT_DB_VERSION) {
      saveDatabase(updated);
    }

    return updated;
  } catch (err) {
    saveQuarantineRecordSync(
      rawText,
      err instanceof Error ? err.message : 'Structure de base invalide.',
      'localStorage',
    );
    const snapshot = getBackupSnapshotSync();
    if (snapshot) {
      try {
        const recovered = generatePlanning(
          validateAndSanitizeDatabase(JSON.parse(snapshot.json), { recoverPartial: true }),
        );
        publishStorageStatus({
          level: 'warning',
          code: 'recovered_from_snapshot',
          message:
            'Sauvegarde locale invalide mise en quarantaine. Historique restauré depuis le dernier instantané sain.',
          timestamp: new Date().toISOString(),
        });
        return recovered;
      } catch {
        // Fall through
      }
    }
    publishStorageStatus({
      level: 'error',
      code: 'quarantined',
      message:
        'Structure locale invalide détectée et préservée en quarantaine sans réinitialisation destructive.',
      timestamp: new Date().toISOString(),
    });
    return createInitialDatabase();
  }
}

export function saveDatabase(
  db: WorkoutDatabase,
  options: { allowEmptyOverwrite?: boolean; skipIdbSync?: boolean } = {},
): StorageWriteResult {
  // Guard against silently clobbering an existing quarantined payload with an empty DB
  if (!options.allowEmptyOverwrite && !hasNonEmptyUserData(db) && getQuarantineRecordSync()) {
    const msg =
      'Écriture automatique suspendue pour protéger les données en quarantaine.';
    publishStorageStatus({
      level: 'warning',
      code: 'quarantined',
      message: msg,
      timestamp: new Date().toISOString(),
    });
    return {
      ok: false,
      localStorageOk: false,
      indexedDbPending: false,
      quotaExceeded: false,
      error: msg,
    };
  }

  const stamped: WorkoutDatabase = {
    ...db,
    version: CURRENT_DB_VERSION,
    updatedAt: new Date().toISOString(),
  };

  let serialized = '';
  try {
    serialized = JSON.stringify(stamped);
  } catch (err) {
    const errorMsg =
      err instanceof Error ? err.message : 'Sérialisation JSON impossible.';
    publishStorageStatus({
      level: 'error',
      code: 'write_failed',
      message: `Impossible de sauvegarder : ${errorMsg}`,
      timestamp: new Date().toISOString(),
    });
    return {
      ok: false,
      localStorageOk: false,
      indexedDbPending: false,
      quotaExceeded: false,
      error: errorMsg,
    };
  }

  const mirrorRes = writeLocalStorageRaw(STORAGE_KEY, serialized);

  if (mirrorRes.ok && hasNonEmptyUserData(stamped)) {
    saveBackupSnapshotSync('last_known_good', CURRENT_DB_VERSION, serialized);
  }

  let indexedDbPending = false;
  if (!options.skipIdbSync) {
    indexedDbPending = true;
    void writeIdbRecord('primary', stamped).then((idbRes) => {
      if (!idbRes.ok && !mirrorRes.ok) {
        publishStorageStatus({
          level: 'error',
          code: 'write_failed',
          message:
            'Échec de sauvegarde sur IndexedDB et localStorage. Exporte immédiatement une sauvegarde JSON.',
          timestamp: new Date().toISOString(),
        });
      } else if (idbRes.ok && mirrorRes.quotaExceeded) {
        publishStorageStatus({
          level: 'warning',
          code: 'mirror_quota_exceeded',
          message:
            'Espace localStorage saturé : tes données restent enregistrées dans la base principale IndexedDB. Pense à exporter une sauvegarde JSON.',
          timestamp: new Date().toISOString(),
        });
      } else if (!idbRes.ok && mirrorRes.ok) {
        publishStorageStatus({
          level: 'warning',
          code: 'write_failed',
          message:
            `Stockage principal IndexedDB indisponible (${idbRes.error ?? 'erreur'}), miroir localStorage utilisé.`,
          timestamp: new Date().toISOString(),
        });
      }
    });
  }

  if (!mirrorRes.ok) {
    publishStorageStatus({
      level: mirrorRes.quotaExceeded ? 'warning' : 'error',
      code: mirrorRes.quotaExceeded ? 'mirror_quota_exceeded' : 'write_failed',
      message: mirrorRes.quotaExceeded
        ? 'Quota localStorage atteint. Sauvegarde principale IndexedDB en cours ; exporte une copie JSON par sécurité.'
        : `Erreur d’écriture locale : ${mirrorRes.error ?? 'stockage bloqué'}.`,
      timestamp: new Date().toISOString(),
    });
  }

  return {
    ok: mirrorRes.ok,
    localStorageOk: mirrorRes.ok,
    indexedDbPending,
    quotaExceeded: mirrorRes.quotaExceeded,
    ...(mirrorRes.error ? { error: mirrorRes.error } : {}),
  };
}

export async function hydrateFromPrimaryStorage(
  currentLocalDb: WorkoutDatabase,
): Promise<{ db: WorkoutDatabase; changed: boolean; source: 'local' | 'indexedDB' | 'snapshot' }> {
  const idbRaw = await readIdbRecord<unknown>('primary');

  let idbQuarantined = false;

  if (idbRaw !== null) {
    const idbWarnings: string[] = [];
    try {
      const idbRawVersion =
        isPlainObject(idbRaw) && typeof idbRaw.version === 'number' ? idbRaw.version : 1;
      const sanitizedIdb = validateAndSanitizeDatabase(idbRaw, {
        recoverPartial: true,
        warnings: idbWarnings,
      });
      const migratedIdb = generatePlanning(sanitizedIdb);

      if (idbRawVersion < CURRENT_DB_VERSION && hasNonEmptyUserData(migratedIdb)) {
        saveBackupSnapshotSync('pre_migration', idbRawVersion, JSON.stringify(idbRaw));
      }

      const localHasData = hasNonEmptyUserData(currentLocalDb);
      const idbHasData = hasNonEmptyUserData(migratedIdb);

      let preferIdb = false;
      if (!localHasData && idbHasData) {
        preferIdb = true;
      } else if (idbHasData && localHasData) {
        const localScore = getDatabaseRichnessScore(currentLocalDb);
        const idbScore = getDatabaseRichnessScore(migratedIdb);
        const localTs = currentLocalDb.updatedAt ? Date.parse(currentLocalDb.updatedAt) : 0;
        const idbTs = migratedIdb.updatedAt ? Date.parse(migratedIdb.updatedAt) : 0;

        if (idbScore > localScore && (!localTs || idbTs >= localTs)) {
          preferIdb = true;
        } else if (idbTs > localTs && idbScore >= localScore) {
          preferIdb = true;
        }
      }

      if (preferIdb) {
        const serialized = JSON.stringify(migratedIdb);
        writeLocalStorageRaw(STORAGE_KEY, serialized);
        if (idbRawVersion < CURRENT_DB_VERSION) {
          await writeIdbRecord('primary', migratedIdb);
        }
        if (!localHasData && idbHasData) {
          publishStorageStatus({
            level: 'info',
            code: 'recovered_from_idb',
            message:
              'Historique restauré automatiquement depuis la base principale IndexedDB.',
            timestamp: new Date().toISOString(),
          });
        }
        return { db: migratedIdb, changed: true, source: 'indexedDB' };
      }

      // Local mirror is richer/newer: synchronize primary IndexedDB
      if (localHasData) {
        await writeIdbRecord('primary', currentLocalDb);
      }
      return { db: currentLocalDb, changed: false, source: 'local' };
    } catch (err) {
      idbQuarantined = true;
      saveQuarantineRecordSync(
        typeof idbRaw === 'string' ? idbRaw : JSON.stringify(idbRaw),
        err instanceof Error ? err.message : 'Base IndexedDB invalide.',
        'indexedDB',
      );
    }
  }

  // If IndexedDB primary is empty or unusable, try restoring if local is also empty
  if (!hasNonEmptyUserData(currentLocalDb)) {
    const snap = await getBackupSnapshotAsync('last_known_good');
    if (snap) {
      try {
        const parsedSnap = JSON.parse(snap.json);
        const restored = generatePlanning(
          validateAndSanitizeDatabase(parsedSnap, { recoverPartial: true }),
        );
        if (hasNonEmptyUserData(restored)) {
          writeLocalStorageRaw(STORAGE_KEY, JSON.stringify(restored));
          await writeIdbRecord('primary', restored);
          publishStorageStatus({
            level: 'warning',
            code: 'recovered_from_snapshot',
            message:
              'Données restaurées automatiquement depuis le dernier instantané sain.',
            timestamp: new Date().toISOString(),
          });
          return { db: restored, changed: true, source: 'snapshot' };
        }
      } catch {
        // Ignore corrupted snapshot
      }
    }
    if (idbQuarantined) {
      publishStorageStatus({
        level: 'error',
        code: 'quarantined',
        message:
          'Base principale IndexedDB invalide détectée et mise en quarantaine sans écrasement.',
        timestamp: new Date().toISOString(),
      });
    }
  } else {
    // Bootstrap primary IndexedDB from local mirror
    await writeIdbRecord('primary', currentLocalDb);
  }

  return { db: currentLocalDb, changed: false, source: 'local' };
}

export function savePreImportBackup(currentDb: WorkoutDatabase): void {
  if (!hasNonEmptyUserData(currentDb)) return;
  saveBackupSnapshotSync(
    'pre_import',
    currentDb.version,
    exportDatabaseJson(currentDb),
  );
}

export async function restoreFromBackupSnapshot(
  preferredKind?: BackupSnapshotKind,
): Promise<{ ok: boolean; db?: WorkoutDatabase; kind?: BackupSnapshotKind; error?: string }> {
  const snap = await getBackupSnapshotAsync(preferredKind);
  if (!snap) {
    return { ok: false, error: 'Aucun instantané de sauvegarde disponible.' };
  }
  try {
    const parsed: unknown = JSON.parse(snap.json);
    const validated = validateAndSanitizeDatabase(parsed, { recoverPartial: true });
    const restored = generatePlanning(validated);
    const writeRes = saveDatabase(restored, { allowEmptyOverwrite: true });
    await writeIdbRecord('primary', restored);
    if (!writeRes.ok && writeRes.error) {
      return { ok: false, error: writeRes.error };
    }
    publishStorageStatus(null);
    return { ok: true, db: restored, kind: snap.kind };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Instantané impossible à restaurer.',
    };
  }
}

export function resetDatabase(): WorkoutDatabase {
  const initial = createInitialDatabase();
  void clearQuarantineRecords();
  saveDatabase(initial, { allowEmptyOverwrite: true });
  void writeIdbRecord('primary', initial);
  publishStorageStatus(null);
  return initial;
}

export function exportDatabaseJson(db: WorkoutDatabase): string {
  return JSON.stringify(
    {
      app: 'FAIT 2 SPEE',
      exportedAt: new Date().toISOString(),
      version: db.version,
      programmes: db.programmes,
      seances: db.seances,
      salles: db.salles ?? [],
      preferences: db.preferences,
      ...(db.profile ? { profile: db.profile } : {}),
      ...(db.durationLearning ? { durationLearning: db.durationLearning } : {}),
      ...(db.adaptationProposals ? { adaptationProposals: db.adaptationProposals } : {}),
      ...(db.adaptationHistory ? { adaptationHistory: db.adaptationHistory } : {}),
      ...(db.lastWeeklyReviewKey ? { lastWeeklyReviewKey: db.lastWeeklyReviewKey } : {}),
      ...(db.updatedAt ? { updatedAt: db.updatedAt } : {}),
    },
    null,
    2,
  );
}

export function importDatabaseJson(
  jsonText: string,
  currentDbForBackup?: WorkoutDatabase,
): WorkoutDatabase {
  if (jsonText.length > MAX_IMPORT_BYTES) {
    throw new Error('Fichier trop volumineux (limite de 5 Mo).');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Le fichier sélectionné ne contient pas un JSON valide.');
  }
  const validated = validateAndSanitizeDatabase(parsed);
  const withPlanning = generatePlanning(validated);

  if (currentDbForBackup && hasNonEmptyUserData(currentDbForBackup)) {
    savePreImportBackup(currentDbForBackup);
  }

  const writeRes = saveDatabase(withPlanning, { allowEmptyOverwrite: true });
  if (!writeRes.ok && !writeRes.indexedDbPending) {
    throw new Error(writeRes.error ?? 'Impossible d’enregistrer les données importées.');
  }
  return withPlanning;
}

// --- Business logic helpers ---

export function getNextScheduledSeance(db: WorkoutDatabase): Seance | null {
  const todayKey = toDateKey(new Date());
  const candidates = db.seances
    .filter((s) => s.statut === 'prevue' && extractDateKey(s.date) >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return candidates[0] ?? null;
}

export function getActiveInProgressSeance(db: WorkoutDatabase): Seance | null {
  const active = db.seances
    .filter((s) => s.statut === 'en_cours')
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  return active[0] ?? null;
}

export function getLatestCompletedOrAbandonedSeance(db: WorkoutDatabase): Seance | null {
  const list = db.seances
    .filter((s) => s.statut === 'terminee' || s.abandonnee)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  return list[0] ?? null;
}

export function computeHomeStats(db: WorkoutDatabase) {
  let terminees = 0;
  let manquees = 0;
  let planifiees = 0;
  for (const s of db.seances) {
    if (s.statut === 'terminee') terminees++;
    else if (s.statut === 'manquee') manquees++;
    else if (s.statut === 'prevue') planifiees++;
  }
  const regularite = terminees + manquees === 0 ? 0 : Math.round((terminees * 100) / (terminees + manquees));

  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
  const mondayKey = toDateKey(monday);
  const todayKey = toDateKey(now);

  const seancesSemaine = db.seances.filter(
    (s) => s.statut === 'terminee' && extractDateKey(s.date) >= mondayKey && extractDateKey(s.date) <= todayKey,
  ).length;

  return { terminees, manquees, planifiees, regularite, seancesSemaine };
}

export function computeSeanceVolume(seance: Seance): number {
  let volume = 0;
  for (const ex of seance.exercices) {
    for (const sr of ex.series) {
      if (sr.statut === 'validee' && sr.charge !== null && sr.repetitions !== null) {
        volume += sr.charge * sr.repetitions;
      }
    }
  }
  return Math.round(volume * 10) / 10;
}

export function getLastPerformanceForExercise(
  db: WorkoutDatabase,
  exerciceId: number,
  excludeSeanceId?: number,
): { charge: number | null; repetitions: number | null; date: string } | null {
  const pastSeances = db.seances
    .filter((s) => s.id !== excludeSeanceId && (s.statut === 'terminee' || s.abandonnee))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  for (const s of pastSeances) {
    for (const ex of s.exercices) {
      if (ex.exerciceId !== exerciceId) continue;
      const validated = ex.series
        .filter((sr) => sr.statut === 'validee' && sr.repetitions !== null)
        .sort((a, b) => b.numero - a.numero);
      if (validated.length > 0) {
        return {
          charge: validated[0].charge,
          repetitions: validated[0].repetitions,
          date: s.date,
        };
      }
    }
  }
  return null;
}

export function getLastExerciseSeriesHistory(
  db: WorkoutDatabase,
  exerciceId: number,
  excludeSeanceId?: number,
): {
  date: string;
  series: Array<{ numero: number; charge: number | null; repetitions: number | null }>;
} | null {
  const pastSeances = db.seances
    .filter((s) => s.id !== excludeSeanceId && (s.statut === 'terminee' || s.abandonnee))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  for (const s of pastSeances) {
    for (const ex of s.exercices) {
      if (ex.exerciceId !== exerciceId) continue;
      const validated = ex.series
        .filter((sr) => sr.statut === 'validee' && sr.repetitions !== null)
        .sort((a, b) => a.numero - b.numero);
      if (validated.length > 0) {
        return {
          date: s.date,
          series: validated.map((sr) => ({
            numero: sr.numero,
            charge: sr.charge,
            repetitions: sr.repetitions,
          })),
        };
      }
    }
  }
  return null;
}

export function estimateOneRepMaxKg(charge: number | null, repetitions: number | null): number | null {
  if (charge === null || charge <= 0 || repetitions === null || repetitions <= 0) return null;
  if (repetitions === 1) return Math.round(charge * 10) / 10;
  return Math.round(charge * (1 + repetitions / 30) * 10) / 10;
}

export function getBestExerciseRecords(
  db: WorkoutDatabase,
  exerciceId: number,
  excludeSeanceId?: number,
): {
  hasHistory: boolean;
  bestChargeKg: number | null;
  best1RMKg: number | null;
} {
  let hasHistory = false;
  let bestChargeKg: number | null = null;
  let best1RMKg: number | null = null;

  for (const s of db.seances) {
    if (s.id === excludeSeanceId) continue;
    if (s.statut !== 'terminee' && !s.abandonnee) continue;
    for (const ex of s.exercices) {
      if (ex.exerciceId !== exerciceId) continue;
      for (const sr of ex.series) {
        if (sr.statut !== 'validee' || sr.repetitions === null) continue;
        hasHistory = true;
        if (sr.charge !== null && sr.charge > 0) {
          if (bestChargeKg === null || sr.charge > bestChargeKg) {
            bestChargeKg = sr.charge;
          }
          const e1rm = estimateOneRepMaxKg(sr.charge, sr.repetitions);
          if (e1rm !== null && (best1RMKg === null || e1rm > best1RMKg)) {
            best1RMKg = e1rm;
          }
        }
      }
    }
  }

  return { hasHistory, bestChargeKg, best1RMKg };
}

function buildSeanceExercicesFromAdapted(
  plan: AdaptedWorkoutPlan,
  nextIds: WorkoutDatabase['nextIds'],
): SeanceExercice[] {
  return plan.exercices.map((ex, idx) => {
    const seId = nextIds.seanceExercice++;
    const series: SerieRecord[] = [];
    for (let i = 1; i <= ex.nombreSeries; i++) {
      series.push({
        id: nextIds.serie++,
        numero: i,
        charge: null,
        repetitions: null,
        statut: 'en_attente',
      });
    }
    return {
      id: seId,
      exerciceId: ex.exerciceId,
      nom: ex.nom,
      materiel: ex.materiel,
      ordre: idx + 1,
      nombreSeries: ex.nombreSeries,
      repetitionsMin: ex.repetitionsMin,
      repetitionsMax: ex.repetitionsMax,
      statut: idx === 0 ? 'en_cours' : 'en_attente',
      muscles: ex.muscles.map((m) => ({ ...m })),
      series,
    };
  });
}

export function resolveSeanceStartedAtMs(seance: Seance, nowMs = Date.now()): number {
  if (
    typeof seance.startedAtMs === 'number' &&
    Number.isFinite(seance.startedAtMs) &&
    seance.startedAtMs > 0
  ) {
    return Math.round(seance.startedAtMs);
  }
  if (typeof seance.date === 'string' && seance.date.includes('T')) {
    const parsed = Date.parse(seance.date);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= nowMs) {
      return Math.round(parsed);
    }
  }
  return Math.round(nowMs);
}

export function computeSeanceElapsedSeconds(startedAtMs: number, nowMs = Date.now()): number {
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return 0;
  return Math.max(0, Math.min(86400, Math.round((nowMs - startedAtMs) / 1000)));
}

export function startScheduledSeance(
  db: WorkoutDatabase,
  seanceId: number,
  adaptedPlan?: AdaptedWorkoutPlan,
): { db: WorkoutDatabase; seance: Seance } {
  const target = db.seances.find((s) => s.id === seanceId);
  if (!target) throw new Error('Séance introuvable.');
  if (target.statut === 'en_cours') {
    if (
      typeof target.startedAtMs === 'number' &&
      Number.isFinite(target.startedAtMs) &&
      target.startedAtMs > 0
    ) {
      return { db, seance: target };
    }
    const patchedSeance: Seance = {
      ...target,
      startedAtMs: resolveSeanceStartedAtMs(target),
    };
    const patchedDb: WorkoutDatabase = {
      ...db,
      seances: db.seances.map((s) => (s.id === seanceId ? patchedSeance : s)),
    };
    saveDatabase(patchedDb);
    return { db: patchedDb, seance: patchedSeance };
  }
  if (target.statut !== 'prevue') throw new Error('Cette séance ne peut plus être démarrée.');

  const nextIds = { ...db.nextIds };
  const isAdapted = Boolean(adaptedPlan?.estAdaptee && adaptedPlan.adaptation);
  const exercices =
    isAdapted && adaptedPlan
      ? buildSeanceExercicesFromAdapted(adaptedPlan, nextIds)
      : target.exercices.map((ex, i) => ({
          ...ex,
          statut: (i === 0 ? 'en_cours' : ex.statut) as SeanceExercice['statut'],
        }));

  const updatedSeance: Seance = {
    ...target,
    statut: 'en_cours',
    startedAtMs: Date.now(),
    exercices,
    ...(adaptedPlan
      ? { dureeEstimeeInitialeMin: adaptedPlan.dureeEstimeeAdapteeMin }
      : {}),
    ...(isAdapted && adaptedPlan?.adaptation ? { adaptation: adaptedPlan.adaptation } : {}),
  };

  const nextDb: WorkoutDatabase = {
    ...db,
    nextIds,
    seances: db.seances.map((s) => (s.id === seanceId ? updatedSeance : s)),
  };
  saveDatabase(nextDb);
  return { db: nextDb, seance: updatedSeance };
}

export function startManualSeance(
  db: WorkoutDatabase,
  programmeId: number,
  adaptedPlan?: AdaptedWorkoutPlan,
): { db: WorkoutDatabase; seance: Seance } {
  const programme = db.programmes.find((p) => p.id === programmeId);
  if (!programme) throw new Error('Programme introuvable.');

  const nextIds = { ...db.nextIds };
  const seanceId = nextIds.seance++;
  const nowMs = Date.now();
  const isAdapted = Boolean(adaptedPlan?.estAdaptee && adaptedPlan.adaptation);
  const exercices =
    isAdapted && adaptedPlan
      ? buildSeanceExercicesFromAdapted(adaptedPlan, nextIds)
      : buildSeanceExercicesFromProgramme(programme, nextIds).map((ex, i) => ({
          ...ex,
          statut: (i === 0 ? 'en_cours' : 'en_attente') as SeanceExercice['statut'],
        }));

  const newSeance: Seance = {
    id: seanceId,
    programmeId: programme.id,
    nomProgramme: programme.nom,
    date: new Date(nowMs).toISOString(),
    statut: 'en_cours',
    abandonnee: false,
    startedAtMs: nowMs,
    exercices,
    ...(adaptedPlan
      ? { dureeEstimeeInitialeMin: adaptedPlan.dureeEstimeeAdapteeMin }
      : {}),
    ...(isAdapted && adaptedPlan?.adaptation ? { adaptation: adaptedPlan.adaptation } : {}),
  };

  const nextDb: WorkoutDatabase = {
    ...db,
    nextIds,
    seances: [...db.seances, newSeance],
  };
  saveDatabase(nextDb);
  return { db: nextDb, seance: newSeance };
}

export function recordWorkoutDurationSample(
  db: WorkoutDatabase,
  seance: Seance,
): DurationLearningState {
  const programme = db.programmes.find((p) => p.id === seance.programmeId);
  const salleId = programme?.salleId ?? db.profile?.sallePrefereeId ?? null;
  const salle =
    salleId !== null ? (db.salles ?? []).find((s) => s.id === salleId) ?? null : null;
  const transitions = getEffectiveTransitionSettings(salle, db.preferences);
  const restUsed = seance.adaptation?.dureeReposSec ?? db.preferences.dureeReposDefaut;

  return learnDurationFromSeance(db.durationLearning, seance, {
    salle,
    transitions,
    restUsed,
  });
}

export function resetDurationLearning(db: WorkoutDatabase): WorkoutDatabase {
  const nextDb: WorkoutDatabase = {
    ...db,
    durationLearning: {
      ...DEFAULT_DURATION_LEARNING,
      derniersEcarts: [],
      composantes: { ...DEFAULT_DURATION_LEARNING_COMPONENTS },
    },
  };
  saveDatabase(nextDb);
  return nextDb;
}

export function applyGeneratedProgrammeOption(
  db: WorkoutDatabase,
  days: Array<{
    nom: string;
    jour: WeekdayCode;
    exercices: ProgrammeExercice[];
  }>,
  options: {
    strategie: ProgrammeStrategie;
    salleId: number | null;
    rationale: string;
    reposSec: number;
    replaceActiveProgrammes: boolean;
  },
): WorkoutDatabase {
  const nextIds = { ...db.nextIds };
  const planGroupId = `plan_${Date.now()}`;

  const baseProgrammes = options.replaceActiveProgrammes
    ? db.programmes.map((p) => (p.actif ? { ...p, actif: false } : p))
    : db.programmes;

  const created: Programme[] = days.map((day) => ({
    id: nextIds.programme++,
    nom: day.nom,
    actif: true,
    salleId: options.salleId,
    strategie: options.strategie,
    joursPlanifies: [day.jour],
    rationale: options.rationale,
    planGroupId,
    exercices: day.exercices.map((ex, idx) => ({
      exerciceId: ex.exerciceId,
      ordre: idx + 1,
      nombreSeries: ex.nombreSeries,
      repetitionsMin: ex.repetitionsMin,
      repetitionsMax: ex.repetitionsMax,
    })),
  }));

  const updatedDb = generatePlanning({
    ...db,
    nextIds,
    programmes: [...baseProgrammes, ...created],
    preferences: {
      ...db.preferences,
      dureeReposDefaut: options.reposSec,
      objectifHebdo: days.length,
    },
  });
  saveDatabase(updatedDb);
  return updatedDb;
}

export function getExercicesAvecPerformances(db: WorkoutDatabase): string[] {
  const names = new Set<string>();
  for (const s of db.seances) {
    if (s.statut !== 'terminee' && !s.abandonnee) continue;
    for (const ex of s.exercices) {
      if (ex.series.some((sr) => sr.statut === 'validee')) {
        names.add(ex.nom);
      }
    }
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
}

export function getEvolutionExercice(db: WorkoutDatabase, nomExercice: string): ExerciceEvolutionPoint[] {
  const points: ExerciceEvolutionPoint[] = [];
  const completed = db.seances
    .filter((s) => s.statut === 'terminee' || s.abandonnee)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  for (const s of completed) {
    for (const ex of s.exercices) {
      if (ex.nom !== nomExercice) continue;
      const validSeries = ex.series
        .filter((sr) => sr.statut === 'validee' && sr.repetitions !== null)
        .sort((a, b) => a.numero - b.numero);
      if (validSeries.length === 0) continue;
      let chargeMax = 0;
      let repsTotales = 0;
      let volume = 0;
      const series = validSeries.map((sr) => {
        const c = Math.round((sr.charge ?? 0) * 10) / 10;
        const r = sr.repetitions ?? 0;
        if (c > chargeMax) chargeMax = c;
        repsTotales += r;
        volume += c * r;
        return {
          numero: sr.numero,
          charge: c,
          repetitions: r,
        };
      });
      points.push({
        seanceId: s.id,
        date: s.date,
        chargeMax: Math.round(chargeMax * 10) / 10,
        repetitionsTotales: repsTotales,
        volume: Math.round(volume * 10) / 10,
        series,
      });
    }
  }
  return points;
}

export function getProgrammesAvecPerformances(db: WorkoutDatabase): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const p of db.programmes) {
    if (!seen.has(p.nom)) {
      seen.add(p.nom);
      ordered.push(p.nom);
    }
  }

  for (const s of db.seances) {
    if (s.statut !== 'terminee') continue;
    if (s.nomProgramme && !seen.has(s.nomProgramme)) {
      seen.add(s.nomProgramme);
      ordered.push(s.nomProgramme);
    }
  }

  return ordered;
}

export function getEvolutionProgramme(
  db: WorkoutDatabase,
  nomProgramme: string,
): ProgrammeEvolutionPoint[] {
  return db.seances
    .filter((s) => s.statut === 'terminee' && s.nomProgramme === nomProgramme)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .map((s) => {
      let volume = 0;
      let repetitionsTotales = 0;
      let exercicesCompletes = 0;

      for (const ex of s.exercices) {
        let exHasValidSet = false;
        for (const sr of ex.series) {
          if (sr.statut === 'validee' && sr.repetitions !== null) {
            exHasValidSet = true;
            repetitionsTotales += sr.repetitions;
            volume += (sr.charge ?? 0) * sr.repetitions;
          }
        }
        if (exHasValidSet) {
          exercicesCompletes++;
        }
      }

      return {
        seanceId: s.id,
        programmeId: s.programmeId,
        nomProgramme: s.nomProgramme,
        date: s.date,
        volume: Math.round(volume * 10) / 10,
        repetitionsTotales,
        exercicesCompletes,
        exercicesTotal: s.exercices.length,
      };
    });
}
