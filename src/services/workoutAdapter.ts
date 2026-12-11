import { EXERCICES_BY_ID, getExerciseEquipmentRequirements } from '../data/catalog';
import type {
  DurationLearningComponents,
  DurationLearningState,
  ExerciceMuscle,
  Programme,
  Salle,
  SalleType,
  Seance,
  SeanceAdaptation,
  TransitionCategory,
  TransitionSettings,
  UserPreferences,
} from '../types/workout';

export interface AdaptableExerciseInput {
  exerciceId: number;
  nom: string;
  materiel: string;
  ordre: number;
  nombreSeries: number;
  repetitionsMin: number;
  repetitionsMax: number;
  muscles: ExerciceMuscle[];
}

export interface AdaptedExercisePlan extends AdaptableExerciseInput {
  seriesInitiales: number;
  estPrioritaire: boolean;
  estCompose: boolean;
  categorieMateriel: TransitionCategory;
}

export interface WorkoutDurationBreakdown {
  totalSec: number;
  rawTotalSec: number;
  workSec: number;
  restSecTotal: number;
  exerciseChangeSecTotal: number;
  equipmentChangeSecTotal: number;
  setupSecTotal: number;
  teardownSecTotal: number;
  travelSecTotal: number;
  materialAndTransitionSecTotal: number;
  stationSwitchesCount: number;
  chainedExercisesCount: number;
  byCategoryMaterialSec: Record<TransitionCategory, number>;
  byCategoryStationCount: Record<TransitionCategory, number>;
}

export interface AdaptedWorkoutPlan {
  estAdaptee: boolean;
  tempsDisponibleMin: number | null;
  dureeEstimeeInitialeMin: number;
  dureeEstimeeAdapteeMin: number;
  dureeMaterielInitialeMin: number;
  dureeMaterielAdapteeMin: number;
  dureeTravailMin?: number;
  dureeReposTotalMin?: number;
  dureeReposInitialeSec: number;
  dureeReposSec: number;
  breakdown?: WorkoutDurationBreakdown;
  exercices: AdaptedExercisePlan[];
  adaptation?: SeanceAdaptation;
}

export interface WorkoutDurationCompletionAnalysis {
  status: 'complete' | 'partielle' | 'interrompue';
  isPartial: boolean;
  eligibleForLearning: boolean;
  completionRatio: number;
  completedExercisesCount: number;
  totalExercisesCount: number;
  completedSetsCount: number;
  totalPlannedSetsCount: number;
  plannedDurationMin: number;
  completedWorkEstimatedMin: number;
  remainingEstimatedMin: number;
  actualDurationMin: number | null;
  plannedBreakdown: WorkoutDurationBreakdown;
  completedBreakdown: WorkoutDurationBreakdown;
}

export interface DurationEstimationOptions {
  learning?: DurationLearningState;
  salle?: Salle | null;
  learningFactor?: number;
  minRestSec?: number;
}

export const DEFAULT_TRANSITION_SETTINGS: TransitionSettings = {
  pouliesSec: 45,
  barresSec: 75,
  halteresSec: 45,
  machinesSec: 35,
  elastiquesSec: 25,
  corpsSec: 20,
  memeMaterielPourcent: 35,
  changementExerciceSec: 20,
  deplacementSec: 20,
  demontagePourcent: 20,
};

export const DEFAULT_DURATION_LEARNING_COMPONENTS: DurationLearningComponents = {
  pouliesSecDelta: 0,
  barresSecDelta: 0,
  halteresSecDelta: 0,
  machinesSecDelta: 0,
  elastiquesSecDelta: 0,
  corpsSecDelta: 0,
  transitionDeltaSec: 0,
  executionFacteur: 1,
};

export const TRANSITION_PRESETS: Array<{
  id: 'commercial' | 'home_standard' | 'home_modulable';
  label: string;
  description: string;
  salleType: SalleType;
  settings: TransitionSettings;
}> = [
  {
    id: 'commercial',
    label: 'Salle équipée',
    description: 'Postes fixes montés, déplacement entre postes (20–30s)',
    salleType: 'commerciale',
    settings: { ...DEFAULT_TRANSITION_SETTINGS },
  },
  {
    id: 'home_standard',
    label: 'Home Gym · Haltères & Banc',
    description: 'Peu de déplacement, réglages de banc et poids modérés',
    salleType: 'home_gym',
    settings: {
      pouliesSec: 180,
      barresSec: 180,
      halteresSec: 75,
      machinesSec: 120,
      corpsSec: 20,
      memeMaterielPourcent: 30,
      changementExerciceSec: 15,
      deplacementSec: 5,
      demontagePourcent: 30,
    },
  },
  {
    id: 'home_modulable',
    label: 'Home Gym · Traction & Poulie à monter',
    description: 'Montage, réglage et démontage complet poulie / barre / disques',
    salleType: 'modulable',
    settings: {
      pouliesSec: 270,
      barresSec: 210,
      halteresSec: 90,
      machinesSec: 150,
      corpsSec: 45,
      memeMaterielPourcent: 30,
      changementExerciceSec: 20,
      deplacementSec: 5,
      demontagePourcent: 45,
    },
  },
];

export const TRANSITION_CATEGORIES_META: Array<{
  key: TransitionCategory;
  field: keyof Pick<
    TransitionSettings,
    'pouliesSec' | 'barresSec' | 'halteresSec' | 'machinesSec' | 'corpsSec'
  >;
  label: string;
  hint: string;
}> = [
  {
    key: 'poulies',
    field: 'pouliesSec',
    label: 'Poulies & câbles',
    hint: 'Installation poulie/câble, hauteur, poignée ou corde',
  },
  {
    key: 'barres',
    field: 'barresSec',
    label: 'Barres, disques & lesté',
    hint: 'Rack, banc, récupération et fixation des disques',
  },
  {
    key: 'halteres',
    field: 'halteresSec',
    label: 'Haltères & Kettlebells',
    hint: 'Récupération ou réglage des haltères et du banc',
  },
  {
    key: 'machines',
    field: 'machinesSec',
    label: 'Machines guidées & cardio',
    hint: 'Réglage siège, goupille ou disques sur machine',
  },
  {
    key: 'corps',
    field: 'corpsSec',
    label: 'Poids du corps & accessoires',
    hint: 'Tapis, barre fixe, élastique ou ballon',
  },
];

export function formatDurationMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h${String(mins).padStart(2, '0')}`;
}

export function formatSecondsCompact(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${mins} min` : `${mins} min ${String(rem).padStart(2, '0')}`;
}

export function getTransitionCategory(materiel: string): TransitionCategory {
  const eq = materiel.trim().toLowerCase();
  if (eq === 'poulie' || eq.includes('poulie')) return 'poulies';
  if (
    eq === 'barre' ||
    eq === 'barre ez' ||
    eq === 'barre olympique' ||
    eq === 'trap bar' ||
    eq.includes('barre')
  ) {
    return 'barres';
  }
  if (eq === 'haltères' || eq === 'kettlebell' || eq.includes('haltère')) {
    return 'halteres';
  }
  if (
    eq === 'machine guidée' ||
    eq === 'machine assistée' ||
    eq === 'presse / traîneau' ||
    eq === 'smith machine' ||
    eq === 'ergomètre bras' ||
    eq === 'skierg' ||
    eq === 'vélo stationnaire' ||
    eq === 'vélo elliptique' ||
    eq === 'escalier / stepmill' ||
    eq.includes('machine') ||
    eq.includes('smith') ||
    eq.includes('presse')
  ) {
    return 'machines';
  }
  if (
    eq === 'élastique' ||
    eq === 'elastique' ||
    eq.includes('élastique') ||
    eq.includes('elastique')
  ) {
    return 'elastiques';
  }
  return 'corps';
}

export function getExerciseTransitionCategory(
  ex: { exerciceId?: number; id?: number; materiel: string },
): TransitionCategory {
  const eq = ex.materiel.trim().toLowerCase();
  const resolvedId = ex.exerciceId ?? ex.id;
  if ((eq === 'lesté' || eq === 'leste') && typeof resolvedId === 'number') {
    const reqs = getExerciseEquipmentRequirements(resolvedId);
    const flat = reqs.flat();
    if (
      flat.some((item) =>
        ['Barre droite', 'Barre olympique', 'Barre EZ', 'Trap bar'].includes(item),
      )
    ) {
      return 'barres';
    }
    if (flat.includes('Haltères')) {
      return 'halteres';
    }
    return 'corps';
  }
  return getTransitionCategory(ex.materiel);
}

export function getSetupSecondsForCategory(
  category: TransitionCategory,
  settings: TransitionSettings,
): number {
  switch (category) {
    case 'poulies':
      return settings.pouliesSec;
    case 'barres':
      return settings.barresSec;
    case 'halteres':
      return settings.halteresSec;
    case 'machines':
      return settings.machinesSec;
    case 'elastiques':
      return settings.elastiquesSec ?? Math.max(settings.corpsSec, 25);
    case 'corps':
      return settings.corpsSec;
  }
}

export function resolveGymProfileType(
  salle?: Salle | null,
  settings?: TransitionSettings,
): SalleType {
  if (salle?.typeSalle) return salle.typeSalle;
  const effSettings = settings ?? salle?.tempsTransition;
  if (
    (salle?.materielsPersonnalises?.length ?? 0) > 0 ||
    (effSettings && (effSettings.pouliesSec >= 220 || effSettings.barresSec >= 200))
  ) {
    return 'modulable';
  }
  if (salle) {
    const hasMachines = salle.materiels.some(
      (m) =>
        m.startsWith('Machine') ||
        m === 'Presse à cuisses / Hack squat' ||
        m === 'Vis-à-vis (double poulie)',
    );
    if (hasMachines) return 'commerciale';
    return 'home_gym';
  }
  if (effSettings && (effSettings.deplacementSec ?? 20) <= 8) {
    return 'home_gym';
  }
  return 'commerciale';
}

export function getEffectiveTransitionSettings(
  salle?: Salle | null,
  preferences?: UserPreferences,
): TransitionSettings {
  const base =
    salle?.tempsTransition ??
    preferences?.tempsTransition ??
    DEFAULT_TRANSITION_SETTINGS;

  const gymType = resolveGymProfileType(salle, base);
  const defaultTravel = gymType === 'commerciale' ? 20 : 5;
  const defaultTeardown =
    gymType === 'modulable' ? 45 : gymType === 'home_gym' ? 30 : 15;

  const merged: TransitionSettings = {
    ...DEFAULT_TRANSITION_SETTINGS,
    ...base,
    changementExerciceSec: base.changementExerciceSec ?? DEFAULT_TRANSITION_SETTINGS.changementExerciceSec,
    deplacementSec: base.deplacementSec ?? defaultTravel,
    demontagePourcent: base.demontagePourcent ?? defaultTeardown,
  };

  if (salle?.materielsPersonnalises && salle.materielsPersonnalises.length > 0) {
    for (const custom of salle.materielsPersonnalises) {
      const cat = getTransitionCategory(custom.categorieReference);
      if (cat === 'poulies') {
        merged.pouliesSec = Math.max(merged.pouliesSec, custom.tempsInstallationSec);
      } else if (cat === 'barres') {
        merged.barresSec = Math.max(merged.barresSec, custom.tempsInstallationSec);
      } else if (cat === 'halteres') {
        merged.halteresSec = Math.max(merged.halteresSec, custom.tempsInstallationSec);
      } else if (cat === 'machines') {
        merged.machinesSec = Math.max(merged.machinesSec, custom.tempsInstallationSec);
      } else if (cat === 'elastiques') {
        merged.elastiquesSec = Math.max(
          merged.elastiquesSec ?? Math.max(merged.corpsSec, 25),
          custom.tempsInstallationSec,
        );
      } else {
        merged.corpsSec = Math.max(merged.corpsSec, custom.tempsInstallationSec);
      }
    }
  }

  return merged;
}

export function getExerciseStationKey(
  ex: Pick<AdaptableExerciseInput, 'exerciceId' | 'materiel' | 'nom'>,
): string {
  const cat = getExerciseTransitionCategory(ex);
  const reqs = getExerciseEquipmentRequirements(ex.exerciceId);
  const firstClause = reqs[0] ?? [];

  if (cat === 'machines') {
    const specificMachine = firstClause[0] ?? ex.materiel;
    return `machines:${specificMachine}`;
  }
  if (cat === 'elastiques') {
    return 'elastiques:elastiques';
  }
  if (cat === 'corps') {
    if (firstClause.includes('Barre de traction')) return 'corps:barre_traction';
    if (firstClause.includes('Barres parallèles / Dips')) return 'corps:dips';
    if (firstClause.includes('Banc à lombaires / GHD')) return 'corps:lombaires';
    if (firstClause.some((o) => o.startsWith('Banc'))) return 'corps:banc';
    if (firstClause.includes('Élastiques')) return 'elastiques:elastiques';
    return 'corps:sol';
  }
  if (cat === 'barres') {
    if (ex.materiel === 'Barre EZ') return 'barres:ez';
    if (ex.materiel === 'Lesté') {
      return firstClause.includes('Barre de traction') ? 'corps:barre_traction' : 'barres:leste';
    }
    return 'barres:droite';
  }
  if (cat === 'halteres') {
    return ex.materiel === 'Kettlebell' ? 'halteres:kettlebell' : 'halteres:halteres';
  }
  return 'poulies:poulie';
}

export function canChainExercisesWithoutEquipmentChange(
  prevEx: Pick<AdaptableExerciseInput, 'exerciceId' | 'materiel' | 'nom'>,
  nextEx: Pick<AdaptableExerciseInput, 'exerciceId' | 'materiel' | 'nom'>,
): boolean {
  return getExerciseStationKey(prevEx) === getExerciseStationKey(nextEx);
}

function getCustomSetupOverrideSec(
  ex: Pick<AdaptableExerciseInput, 'exerciceId'>,
  salle?: Salle | null,
): number | null {
  if (!salle?.materielsPersonnalises || salle.materielsPersonnalises.length === 0) {
    return null;
  }
  const reqs = getExerciseEquipmentRequirements(ex.exerciceId);
  let matchedMax: number | null = null;
  for (const custom of salle.materielsPersonnalises) {
    const matches =
      reqs.length > 0 &&
      reqs.some((clause) => clause.includes(custom.categorieReference));
    if (matches) {
      matchedMax =
        matchedMax === null
          ? custom.tempsInstallationSec
          : Math.max(matchedMax, custom.tempsInstallationSec);
    }
  }
  return matchedMax;
}

const ISOLATION_REGEX =
  /\b(curl|pushdown|kickback|raise|lateral|front raise|fly|crossover|cross-over|crunch|sit-up|calf|shrug|wrist|abduction|adduction|écarté|élévation|mollet)\b/i;

const COMPOUND_REGEX =
  /\b(squat|deadlift|soulevé|bench|développé|press|row|tirage|pulldown|pull-up|pull up|chin-up|chin up|lunge|fente|dip|hip thrust|glute bridge|clean|snatch|thruster|good morning|leg press)\b/i;

function isCompoundExercise(ex: AdaptableExerciseInput): boolean {
  const name = ex.nom.toLowerCase();
  if (COMPOUND_REGEX.test(name)) return true;
  if (ISOLATION_REGEX.test(name)) return false;
  const secondaryCount = ex.muscles.filter((m) => m.role === 'secondaire').length;
  return secondaryCount >= 1 || ex.muscles.length >= 2;
}

function getPrincipalMuscles(ex: AdaptableExerciseInput): string[] {
  const principals = ex.muscles
    .filter((m) => m.role === 'principal')
    .map((m) => m.muscle);
  if (principals.length > 0) return principals;
  return ex.muscles[0]?.muscle ? [ex.muscles[0].muscle] : ['Général'];
}

function estimateSetExecSeconds(
  ex: AdaptableExerciseInput,
  settings?: TransitionSettings,
): number {
  if (
    typeof settings?.executionSerieSec === 'number' &&
    Number.isFinite(settings.executionSerieSec) &&
    settings.executionSerieSec > 0
  ) {
    return Math.max(20, Math.min(90, Math.round(settings.executionSerieSec)));
  }
  const minReps =
    Number.isFinite(ex.repetitionsMin) && ex.repetitionsMin > 0 ? ex.repetitionsMin : 8;
  const maxReps =
    Number.isFinite(ex.repetitionsMax) && ex.repetitionsMax >= minReps
      ? ex.repetitionsMax
      : Math.max(minReps, 12);
  const avgReps = (minReps + maxReps) / 2;
  const compoundExtra = isCompoundExercise(ex) ? 4 : 0;
  return Math.max(25, Math.min(60, Math.round(avgReps * 3.0) + compoundExtra));
}

function getLearnedCategoryDelta(
  cat: TransitionCategory,
  composantes?: DurationLearningComponents,
): number {
  if (!composantes) return 0;
  switch (cat) {
    case 'poulies':
      return composantes.pouliesSecDelta;
    case 'barres':
      return composantes.barresSecDelta;
    case 'halteres':
      return composantes.halteresSecDelta;
    case 'machines':
      return composantes.machinesSecDelta;
    case 'elastiques':
      return composantes.elastiquesSecDelta ?? 0;
    case 'corps':
      return composantes.corpsSecDelta;
  }
}

function stationRequiresTeardown(
  stationKey: string,
  cat: TransitionCategory,
  gymType: SalleType,
  hasCustomMatch: boolean,
): boolean {
  if (hasCustomMatch) return true;
  if (stationKey === 'corps:sol') return false;
  if (cat === 'machines' && gymType === 'commerciale') return false;
  if (stationKey === 'corps:barre_traction' && gymType === 'commerciale') return false;
  return true;
}

function resolveEstimationOptions(
  learningOrOptions?: number | DurationLearningState | DurationEstimationOptions,
): {
  composantes?: DurationLearningComponents;
  salle?: Salle | null;
  legacyNonRestFactor: number;
} {
  if (learningOrOptions === undefined) {
    return { legacyNonRestFactor: 1 };
  }
  if (typeof learningOrOptions === 'number') {
    const clamped = Number.isFinite(learningOrOptions)
      ? Math.max(0.75, Math.min(1.5, learningOrOptions))
      : 1;
    return { legacyNonRestFactor: clamped };
  }
  if ('nbSeancesApprises' in learningOrOptions) {
    return {
      composantes: learningOrOptions.composantes,
      legacyNonRestFactor: learningOrOptions.composantes
        ? 1
        : Math.max(0.75, Math.min(1.5, learningOrOptions.facteurRythme ?? 1)),
    };
  }
  const state = learningOrOptions.learning;
  const explicitFactor = learningOrOptions.learningFactor;
  return {
    composantes: state?.composantes,
    salle: learningOrOptions.salle,
    legacyNonRestFactor: state?.composantes
      ? 1
      : Math.max(
          0.75,
          Math.min(1.5, explicitFactor ?? state?.facteurRythme ?? 1),
        ),
  };
}

function emptyCategoryMap(): Record<TransitionCategory, number> {
  return {
    poulies: 0,
    barres: 0,
    halteres: 0,
    machines: 0,
    elastiques: 0,
    corps: 0,
  };
}

/**
 * Detailed multi-component workout duration breakdown.
 * Prescribed rest time (`restSecTotal`) is NEVER warped by learned pace or setup multipliers.
 */
export function estimateWorkoutBreakdown(
  exercises: Array<AdaptableExerciseInput & { estCompose?: boolean }>,
  restSec: number,
  transitions: TransitionSettings = DEFAULT_TRANSITION_SETTINGS,
  learningOrOptions?: number | DurationLearningState | DurationEstimationOptions,
): WorkoutDurationBreakdown {
  if (exercises.length === 0) {
    return {
      totalSec: 0,
      rawTotalSec: 0,
      workSec: 0,
      restSecTotal: 0,
      exerciseChangeSecTotal: 0,
      equipmentChangeSecTotal: 0,
      setupSecTotal: 0,
      teardownSecTotal: 0,
      travelSecTotal: 0,
      materialAndTransitionSecTotal: 0,
      stationSwitchesCount: 0,
      chainedExercisesCount: 0,
      byCategoryMaterialSec: emptyCategoryMap(),
      byCategoryStationCount: emptyCategoryMap(),
    };
  }

  const { composantes, salle, legacyNonRestFactor } =
    resolveEstimationOptions(learningOrOptions);
  const gymType = resolveGymProfileType(salle, transitions);

  const baseExChange = transitions.changementExerciceSec ?? 20;
  const baseTravel =
    transitions.deplacementSec ?? (gymType === 'commerciale' ? 20 : 5);
  const teardownRatio =
    (transitions.demontagePourcent ??
      (gymType === 'modulable' ? 45 : gymType === 'home_gym' ? 30 : 15)) / 100;
  const sameStationFactor = Math.max(0, Math.min(100, transitions.memeMaterielPourcent)) / 100;

  const execFactor = composantes
    ? Math.max(0.75, Math.min(1.45, composantes.executionFacteur))
    : legacyNonRestFactor;
  const transitionDelta = composantes ? composantes.transitionDeltaSec : 0;

  const stations = exercises.map((ex) => getExerciseStationKey(ex));
  const categories = exercises.map((ex) => getExerciseTransitionCategory(ex));

  let workSec = 0;
  let rawWorkSec = 0;
  let restSecTotal = 0;
  let exerciseChangeSecTotal = 0;
  let equipmentChangeSecTotal = 0;
  let setupSecTotal = 0;
  let teardownSecTotal = 0;
  let travelSecTotal = 0;
  let rawMaterialAndTransitionSecTotal = 0;
  let stationSwitchesCount = 0;
  let chainedExercisesCount = 0;
  const byCategoryMaterialSec = emptyCategoryMap();
  const byCategoryStationCount = emptyCategoryMap();

  const safeRestSec =
    Number.isFinite(restSec) && restSec >= 0 ? Math.round(restSec) : 90;

  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const safeSeries =
      Number.isFinite(ex.nombreSeries) && ex.nombreSeries > 0
        ? Math.round(ex.nombreSeries)
        : 1;
    const cat = categories[i];
    const station = stations[i];
    const sameStationAsPrev = i > 0 && stations[i - 1] === station;
    const sameCategoryAsPrev = i > 0 && categories[i - 1] === cat;
    const sameStationAsNext = i < exercises.length - 1 && stations[i + 1] === station;

    // 1. Set execution time
    const rawSetExec = safeSeries * estimateSetExecSeconds(ex, transitions);
    const learnedSetExec = Math.round(rawSetExec * execFactor);
    rawWorkSec += rawSetExec;
    workSec += learnedSetExec;

    // 2. Strictly prescribed intra-exercise rest time (NEVER altered by learning)
    restSecTotal += Math.max(0, safeSeries - 1) * safeRestSec;

    // 3. Exercise change, equipment change & travel between stations
    let exChange = 0;
    let rawExChange = 0;
    let eqChange = 0;
    let rawEqChange = 0;
    let travel = 0;

    if (i > 0) {
      rawExChange = sameStationAsPrev ? Math.round(baseExChange * 0.75) : baseExChange;
      exChange = Math.max(5, Math.round(rawExChange + transitionDelta));

      if (sameStationAsPrev) {
        chainedExercisesCount++;
        eqChange = 0;
        rawEqChange = 0;
        travel = 0;
      } else {
        stationSwitchesCount++;
        rawEqChange = sameCategoryAsPrev ? 15 : 25;
        eqChange = Math.max(5, Math.round(rawEqChange * (composantes ? 1 : legacyNonRestFactor)));
        travel = station === 'corps:sol' ? Math.round(baseTravel * 0.25) : baseTravel;
      }
    }

    // 4. Station setup / installation & adjustment
    const customOverrideSec = getCustomSetupOverrideSec(ex, salle);
    const baseSetup = Math.max(
      0,
      customOverrideSec !== null
        ? Math.max(getSetupSecondsForCategory(cat, transitions), customOverrideSec)
        : getSetupSecondsForCategory(cat, transitions),
    );
    const catLearnedDelta = composantes
      ? getLearnedCategoryDelta(cat, composantes)
      : Math.round(baseSetup * (legacyNonRestFactor - 1));
    const adjustedBaseSetup = Math.max(0, baseSetup + catLearnedDelta);

    const rawExSetup = Math.round(
      baseSetup * (sameStationAsPrev ? sameStationFactor : 1),
    );
    const exSetup = Math.round(
      adjustedBaseSetup * (sameStationAsPrev ? sameStationFactor : 1),
    );

    if (!sameStationAsPrev) {
      byCategoryStationCount[cat] += 1;
    }

    // 5. Station teardown / storage (paid once when leaving a mountable/loadable station, not between chained exercises)
    let rawExTeardown = 0;
    let exTeardown = 0;
    if (
      !sameStationAsNext &&
      stationRequiresTeardown(station, cat, gymType, customOverrideSec !== null)
    ) {
      rawExTeardown = Math.round(baseSetup * teardownRatio);
      exTeardown = Math.round(adjustedBaseSetup * teardownRatio);
    }

    exerciseChangeSecTotal += exChange;
    equipmentChangeSecTotal += eqChange;
    travelSecTotal += travel;
    setupSecTotal += exSetup;
    teardownSecTotal += exTeardown;

    byCategoryMaterialSec[cat] += exSetup + exTeardown;
    rawMaterialAndTransitionSecTotal +=
      rawExChange + rawEqChange + travel + rawExSetup + rawExTeardown;
  }

  const materialAndTransitionSecTotal =
    exerciseChangeSecTotal +
    equipmentChangeSecTotal +
    setupSecTotal +
    teardownSecTotal +
    travelSecTotal;

  const rawTotalSec = rawWorkSec + restSecTotal + rawMaterialAndTransitionSecTotal;
  const totalSec = workSec + restSecTotal + materialAndTransitionSecTotal;

  return {
    totalSec,
    rawTotalSec,
    workSec,
    restSecTotal,
    exerciseChangeSecTotal,
    equipmentChangeSecTotal,
    setupSecTotal,
    teardownSecTotal,
    travelSecTotal,
    materialAndTransitionSecTotal,
    stationSwitchesCount,
    chainedExercisesCount,
    byCategoryMaterialSec,
    byCategoryStationCount,
  };
}

export function buildInputsFromProgramme(programme: Programme): AdaptableExerciseInput[] {
  return [...programme.exercices]
    .sort((a, b) => a.ordre - b.ordre)
    .map((pe) => {
      const cat = EXERCICES_BY_ID.get(pe.exerciceId);
      return {
        exerciceId: pe.exerciceId,
        nom: cat?.nom ?? `Exercice #${pe.exerciceId}`,
        materiel: cat?.materiel ?? '',
        ordre: pe.ordre,
        nombreSeries: pe.nombreSeries,
        repetitionsMin: pe.repetitionsMin,
        repetitionsMax: pe.repetitionsMax,
        muscles: cat ? cat.muscles.map((m) => ({ ...m })) : [],
      };
    });
}

export function buildInputsFromSeance(seance: Seance): AdaptableExerciseInput[] {
  return [...seance.exercices]
    .sort((a, b) => a.ordre - b.ordre)
    .map((ex) => {
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      return {
        exerciceId: ex.exerciceId,
        nom: ex.nom,
        materiel: ex.materiel || cat?.materiel || '',
        ordre: ex.ordre,
        nombreSeries: ex.nombreSeries,
        repetitionsMin: ex.repetitionsMin,
        repetitionsMax: ex.repetitionsMax,
        muscles:
          ex.muscles.length > 0
            ? ex.muscles.map((m) => ({ ...m }))
            : cat
              ? cat.muscles.map((m) => ({ ...m }))
              : [],
      };
    });
}

/**
 * Evaluates a recorded or in-progress workout's duration realistically by separating
 * completed work vs remaining planned work instead of comparing a cut-short session to the full plan.
 */
export function analyzeWorkoutDurationCompletion(
  seance: Seance,
  restSec: number,
  transitions: TransitionSettings = DEFAULT_TRANSITION_SETTINGS,
  learningOrOptions?: number | DurationLearningState | DurationEstimationOptions,
): WorkoutDurationCompletionAnalysis {
  const plannedInputs = buildInputsFromSeance(seance);
  const plannedBreakdown = estimateWorkoutBreakdown(
    plannedInputs,
    restSec,
    transitions,
    learningOrOptions,
  );

  let totalPlannedSetsCount = 0;
  let completedSetsCount = 0;
  let completedExercisesCount = 0;
  const completedInputs: AdaptableExerciseInput[] = [];

  for (const ex of [...seance.exercices].sort((a, b) => a.ordre - b.ordre)) {
    const plannedSets = Math.max(1, ex.nombreSeries || ex.series.length || 1);
    totalPlannedSetsCount += plannedSets;
    const validSets = ex.series.filter(
      (sr) => sr.statut === 'validee' && sr.repetitions !== null && sr.repetitions > 0,
    ).length;
    completedSetsCount += validSets;

    if (validSets > 0) {
      completedExercisesCount++;
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      completedInputs.push({
        exerciceId: ex.exerciceId,
        nom: ex.nom,
        materiel: ex.materiel || cat?.materiel || '',
        ordre: ex.ordre,
        nombreSeries: validSets,
        repetitionsMin: ex.repetitionsMin,
        repetitionsMax: ex.repetitionsMax,
        muscles:
          ex.muscles.length > 0
            ? ex.muscles.map((m) => ({ ...m }))
            : cat
              ? cat.muscles.map((m) => ({ ...m }))
              : [],
      });
    }
  }

  const completedBreakdown = estimateWorkoutBreakdown(
    completedInputs,
    restSec,
    transitions,
    learningOrOptions,
  );

  const totalExercisesCount = seance.exercices.length;
  const exerciseRatio =
    totalExercisesCount > 0 ? completedExercisesCount / totalExercisesCount : 0;
  const setRatio =
    totalPlannedSetsCount > 0 ? completedSetsCount / totalPlannedSetsCount : 0;

  let status: WorkoutDurationCompletionAnalysis['status'] = 'interrompue';
  if (!seance.abandonnee && completedExercisesCount > 0 && completedSetsCount > 0) {
    if (seance.statut === 'terminee') {
      status = exerciseRatio >= 0.85 && setRatio >= 0.85 ? 'complete' : 'partielle';
    } else if (seance.statut === 'en_cours') {
      status = 'partielle';
    }
  }

  const actualDurationMin =
    typeof seance.dureeSecondes === 'number' &&
    Number.isFinite(seance.dureeSecondes) &&
    seance.dureeSecondes > 0
      ? Math.max(1, Math.round(seance.dureeSecondes / 60))
      : null;

  const eligibleForLearning =
    status === 'complete' &&
    typeof seance.dureeSecondes === 'number' &&
    Number.isFinite(seance.dureeSecondes) &&
    seance.dureeSecondes >= 10 * 60 &&
    seance.dureeSecondes <= 210 * 60 &&
    totalExercisesCount >= 1;

  const plannedDurationMin =
    plannedInputs.length === 0
      ? 0
      : Math.max(1, Math.round(plannedBreakdown.totalSec / 60));
  const completedWorkEstimatedMin =
    completedInputs.length === 0
      ? 0
      : Math.max(1, Math.round(completedBreakdown.totalSec / 60));
  const remainingSec = Math.max(0, plannedBreakdown.totalSec - completedBreakdown.totalSec);
  const remainingEstimatedMin =
    remainingSec <= 30 ? 0 : Math.max(1, Math.round(remainingSec / 60));

  return {
    status,
    isPartial: status !== 'complete',
    eligibleForLearning,
    completionRatio: Math.round(Math.min(1, setRatio) * 100) / 100,
    completedExercisesCount,
    totalExercisesCount,
    completedSetsCount,
    totalPlannedSetsCount,
    plannedDurationMin,
    completedWorkEstimatedMin,
    remainingEstimatedMin,
    actualDurationMin,
    plannedBreakdown,
    completedBreakdown,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function extractDateKeySimple(dateStr: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr.trim());
  return m ? m[1] : dateStr.slice(0, 10);
}

/**
 * Learns targeted setup/transition/execution habits from genuinely COMPLETE workouts only.
 * Never alters prescribed rest times and never learns from partial, interrupted, or incomplete data.
 */
export function learnDurationFromSeance(
  currentLearning: DurationLearningState | undefined,
  seance: Seance,
  context: {
    salle?: Salle | null;
    transitions: TransitionSettings;
    restUsed: number;
  },
): DurationLearningState {
  const baseState: DurationLearningState = {
    facteurRythme: currentLearning?.facteurRythme ?? 1,
    nbSeancesApprises: currentLearning?.nbSeancesApprises ?? 0,
    derniersEcarts: [...(currentLearning?.derniersEcarts ?? [])],
    composantes: {
      ...DEFAULT_DURATION_LEARNING_COMPONENTS,
      ...(currentLearning?.composantes ?? {}),
    },
  };

  const completion = analyzeWorkoutDurationCompletion(
    seance,
    context.restUsed,
    context.transitions,
    { learning: baseState, salle: context.salle },
  );

  if (!completion.eligibleForLearning || !seance.dureeSecondes) {
    return baseState;
  }

  const actualSec = seance.dureeSecondes;
  const predictedCurrent = completion.plannedBreakdown;
  if (predictedCurrent.totalSec <= 0) {
    return baseState;
  }

  // Reject gross outliers (e.g. timer left open for hours)
  const rawRatioToPlan = actualSec / predictedCurrent.totalSec;
  if (!Number.isFinite(rawRatioToPlan) || rawRatioToPlan < 0.45 || rawRatioToPlan > 2.4) {
    return baseState;
  }

  // Non-rest explainable time budget (prescribed rest is NEVER modified)
  const residualSec = actualSec - predictedCurrent.totalSec;
  const nonRestCurrentSec = Math.max(
    1,
    predictedCurrent.workSec + predictedCurrent.materialAndTransitionSecTotal,
  );

  const comp: DurationLearningComponents = {
    ...DEFAULT_DURATION_LEARNING_COMPONENTS,
    ...(baseState.composantes ?? {}),
  };

  const alpha = baseState.nbSeancesApprises === 0 ? 0.35 : 0.25;
  const cats: TransitionCategory[] = [
    'poulies',
    'barres',
    'halteres',
    'machines',
    'elastiques',
    'corps',
  ];

  const totalCatMatSec = cats.reduce(
    (s, c) => s + predictedCurrent.byCategoryMaterialSec[c],
    0,
  );
  const switchSec =
    predictedCurrent.exerciseChangeSecTotal +
    predictedCurrent.equipmentChangeSecTotal +
    predictedCurrent.travelSecTotal;

  // Attribute residual primarily to heavy/setup-bearing material categories when present
  // so slower pulley/barbell setups adjust those deltas without distorting set execution pace.
  const setupWeight = totalCatMatSec / nonRestCurrentSec;
  const heavyMaterialMode = setupWeight >= 0.35 || totalCatMatSec >= 180;
  const setupShareFactor = heavyMaterialMode ? Math.min(0.85, setupWeight + 0.25) : setupWeight;

  if (totalCatMatSec > 0) {
    const weightedShares = cats.map((cat) => {
      const catMat = predictedCurrent.byCategoryMaterialSec[cat];
      return catMat > 0 ? Math.pow(catMat, 1.5) : 0;
    });
    const sumWeightedShares = weightedShares.reduce((a, b) => a + b, 0);

    cats.forEach((cat, idx) => {
      const catMat = predictedCurrent.byCategoryMaterialSec[cat];
      const stationCount = predictedCurrent.byCategoryStationCount[cat];
      if (catMat <= 0 || stationCount <= 0 || sumWeightedShares <= 0) return;

      const catShareWithinMaterial = weightedShares[idx] / sumWeightedShares;
      const catResidualSec = residualSec * setupShareFactor * catShareWithinMaterial;
      const perStationStep = clamp(
        (catResidualSec / stationCount) * alpha,
        -60,
        140,
      );

      if (cat === 'poulies') {
        comp.pouliesSecDelta = Math.round(clamp(comp.pouliesSecDelta + perStationStep, -120, 360));
      } else if (cat === 'barres') {
        comp.barresSecDelta = Math.round(clamp(comp.barresSecDelta + perStationStep, -120, 360));
      } else if (cat === 'halteres') {
        comp.halteresSecDelta = Math.round(clamp(comp.halteresSecDelta + perStationStep, -90, 240));
      } else if (cat === 'machines') {
        comp.machinesSecDelta = Math.round(clamp(comp.machinesSecDelta + perStationStep, -60, 180));
      } else if (cat === 'elastiques') {
        comp.elastiquesSecDelta = Math.round(
          clamp((comp.elastiquesSecDelta ?? 0) + perStationStep, -60, 180),
        );
      } else {
        comp.corpsSecDelta = Math.round(clamp(comp.corpsSecDelta + perStationStep, -60, 180));
      }
    });
  }

  // Attribute proportional share to inter-exercise / station switch transitions
  const totalSwitchEvents = Math.max(
    1,
    predictedCurrent.stationSwitchesCount + predictedCurrent.chainedExercisesCount,
  );
  if (switchSec > 0 && seance.exercices.length > 1) {
    const switchWeight = heavyMaterialMode
      ? (switchSec / nonRestCurrentSec) * 0.5
      : switchSec / nonRestCurrentSec;
    const switchResidual = residualSec * switchWeight;
    const step = clamp((switchResidual / totalSwitchEvents) * alpha, -10, 25);
    comp.transitionDeltaSec = Math.round(
      clamp(comp.transitionDeltaSec + step, -20, 60),
    );
  }

  // Attribute residual to execution pace only when material setup does not explain the gap
  if (predictedCurrent.workSec > 0 && !heavyMaterialMode) {
    const workShare = predictedCurrent.workSec / nonRestCurrentSec;
    const expectedWorkSec = predictedCurrent.workSec;
    const impliedWorkSec = Math.max(
      expectedWorkSec * 0.65,
      expectedWorkSec + residualSec * workShare,
    );
    const ratioWork = impliedWorkSec / expectedWorkSec;
    const nextExecFactor =
      comp.executionFacteur * (1 - alpha * 0.6) + ratioWork * comp.executionFacteur * (alpha * 0.6);
    comp.executionFacteur = Math.round(clamp(nextExecFactor, 0.75, 1.45) * 1000) / 1000;
  }

  // Compute informational global pace indicator without altering rest time logic
  const baselineUnlearned = estimateWorkoutBreakdown(
    buildInputsFromSeance(seance),
    context.restUsed,
    context.transitions,
    { salle: context.salle },
  );
  const clampedGlobalRatio = clamp(
    actualSec / Math.max(60, baselineUnlearned.totalSec),
    0.65,
    1.8,
  );
  const nextInfoFactor =
    Math.round(
      clamp(baseState.facteurRythme * (1 - alpha) + clampedGlobalRatio * alpha, 0.65, 1.8) *
        1000,
    ) / 1000;

  const displayedEstimeMin =
    seance.dureeEstimeeInitialeMin ?? Math.max(1, Math.round(predictedCurrent.totalSec / 60));
  const reelMin = Math.max(1, Math.round(actualSec / 60));

  return {
    facteurRythme: nextInfoFactor,
    nbSeancesApprises: baseState.nbSeancesApprises + 1,
    derniersEcarts: [
      ...baseState.derniersEcarts.slice(-19),
      {
        date: extractDateKeySimple(seance.date),
        estimeMin: displayedEstimeMin,
        reelMin,
        estimeTravailMin: Math.max(1, Math.round(predictedCurrent.workSec / 60)),
        estimeReposMin: Math.round(predictedCurrent.restSecTotal / 60),
        estimeMaterielMin: Math.round(predictedCurrent.materialAndTransitionSecTotal / 60),
      },
    ],
    composantes: comp,
  };
}

interface ScoredExercise extends AdaptableExerciseInput {
  originalIndex: number;
  estPrioritaire: boolean;
  estCompose: boolean;
  categorieMateriel: TransitionCategory;
  stationKey: string;
  priorityScore: number;
  principals: string[];
}

function selectBalancedSubset(
  scored: ScoredExercise[],
  keepCount: number,
  allProgramMuscles: string[],
): ScoredExercise[] {
  if (keepCount >= scored.length) return [...scored];

  const chosenIndices = new Set<number>();
  const coveredMuscles = new Set<string>();
  const chosenStations = new Set<string>();

  if (scored.length > 0 && keepCount >= 1) {
    chosenIndices.add(0);
    for (const m of scored[0].principals) coveredMuscles.add(m);
    chosenStations.add(scored[0].stationKey);
  }

  while (chosenIndices.size < keepCount) {
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < scored.length; i++) {
      if (chosenIndices.has(i)) continue;
      const cand = scored[i];

      const uncoveredBonus = cand.principals.some(
        (m) => allProgramMuscles.includes(m) && !coveredMuscles.has(m),
      )
        ? 45
        : 0;

      const sharedStationBonus = chosenStations.has(cand.stationKey) ? 12 : 0;
      const score = cand.priorityScore + uncoveredBonus + sharedStationBonus;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    chosenIndices.add(bestIdx);
    for (const m of scored[bestIdx].principals) coveredMuscles.add(m);
    chosenStations.add(scored[bestIdx].stationKey);
  }

  return Array.from(chosenIndices)
    .sort((a, b) => a - b)
    .map((idx) => scored[idx]);
}

function fitSubsetToTime(
  subset: ScoredExercise[],
  targetSec: number,
  defaultRestSec: number,
  safeMinRest: number,
  minSetsAllowed: number,
  transitions: TransitionSettings,
  learningOrOptions?: number | DurationLearningState | DurationEstimationOptions,
  allowRestCompression = false,
): {
  items: Array<ScoredExercise & { adaptedSets: number }>;
  restSec: number;
  breakdown: WorkoutDurationBreakdown;
} | null {
  const working = subset.map((ex) => ({
    ...ex,
    adaptedSets: ex.nombreSeries,
  }));

  let restSec = defaultRestSec;

  const evalBreakdown = (r: number) =>
    estimateWorkoutBreakdown(
      working.map((w) => ({ ...w, nombreSeries: w.adaptedSets })),
      r,
      transitions,
      learningOrOptions,
    );

  // Plafond strict en secondes : aucune tolérance résiduelle (totalSec <= targetMinutes * 60)
  const budget = targetSec;

  const initialEval = evalBreakdown(restSec);
  if (initialEval.totalSec <= budget) {
    return {
      items: working,
      restSec,
      breakdown: initialEval,
    };
  }

  // First trim sets on lowest-priority / accessory exercises WITHOUT touching prescribed rest
  while (evalBreakdown(restSec).totalSec > budget) {
    let targetIdx = -1;
    let lowestScore = Infinity;

    for (let i = 0; i < working.length; i++) {
      const item = working[i];
      const floorForItem =
        item.estPrioritaire && item.nombreSeries >= 3
          ? Math.max(minSetsAllowed, 2)
          : minSetsAllowed;
      if (item.adaptedSets <= floorForItem) continue;

      const effectivePriority = item.priorityScore + item.adaptedSets * 8;
      if (effectivePriority < lowestScore) {
        lowestScore = effectivePriority;
        targetIdx = i;
      }
    }

    if (targetIdx !== -1) {
      working[targetIdx].adaptedSets -= 1;
    } else if (allowRestCompression && restSec > safeMinRest) {
      restSec = Math.max(safeMinRest, restSec - 5);
    } else {
      break;
    }
  }

  const finalEval = evalBreakdown(restSec);
  if (finalEval.totalSec <= budget) {
    return {
      items: working,
      restSec,
      breakdown: finalEval,
    };
  }
  return null;
}

export function adaptWorkoutToDuration(
  inputs: AdaptableExerciseInput[],
  targetMinutes: number | null,
  defaultRestSec: number,
  transitionSettings: TransitionSettings = DEFAULT_TRANSITION_SETTINGS,
  learningOrOptions?: number | DurationLearningState | DurationEstimationOptions,
): AdaptedWorkoutPlan {
  const safeDefaultRest = Math.max(30, defaultRestSec);
  const fullBreakdown = estimateWorkoutBreakdown(
    inputs,
    safeDefaultRest,
    transitionSettings,
    learningOrOptions,
  );
  const fullSec = fullBreakdown.totalSec;
  const fullMin = Math.max(1, Math.round(fullSec / 60));
  const fullSetupMin = Math.round(fullBreakdown.materialAndTransitionSecTotal / 60);

  const basePlans: AdaptedExercisePlan[] = inputs.map((ex, idx) => ({
    ...ex,
    seriesInitiales: ex.nombreSeries,
    estPrioritaire: idx === 0 || (idx === 1 && isCompoundExercise(ex)),
    estCompose: isCompoundExercise(ex),
    categorieMateriel: getExerciseTransitionCategory(ex),
  }));

  const targetSec =
    targetMinutes === null ? 0 : Math.max(60, Math.round(targetMinutes * 60));

  if (
    inputs.length === 0 ||
    targetMinutes === null ||
    fullSec <= targetSec
  ) {
    return {
      estAdaptee: false,
      tempsDisponibleMin: targetMinutes,
      dureeEstimeeInitialeMin: fullMin,
      dureeEstimeeAdapteeMin: fullMin,
      dureeMaterielInitialeMin: fullSetupMin,
      dureeMaterielAdapteeMin: fullSetupMin,
      dureeTravailMin: Math.round(fullBreakdown.workSec / 60),
      dureeReposTotalMin: Math.round(fullBreakdown.restSecTotal / 60),
      dureeReposInitialeSec: safeDefaultRest,
      dureeReposSec: safeDefaultRest,
      breakdown: fullBreakdown,
      exercices: basePlans,
    };
  }

  const explicitMinRest =
    typeof learningOrOptions === 'object' &&
    learningOrOptions !== null &&
    'minRestSec' in learningOrOptions &&
    typeof learningOrOptions.minRestSec === 'number'
      ? learningOrOptions.minRestSec
      : undefined;
  const safeMinRest =
    explicitMinRest !== undefined
      ? Math.min(safeDefaultRest, Math.max(30, Math.round(explicitMinRest)))
      : safeDefaultRest;

  const scored: ScoredExercise[] = inputs.map((ex, idx) => {
    const compound = isCompoundExercise(ex);
    const principals = getPrincipalMuscles(ex);
    const orderFactor = ((inputs.length - idx) / Math.max(1, inputs.length)) * 50;
    const firstBonus = idx === 0 ? 35 : idx === 1 ? 12 : 0;
    const compoundBonus = compound ? 25 : 0;
    const muscleBreadthBonus = Math.min(10, ex.muscles.length * 3);

    return {
      ...ex,
      originalIndex: idx,
      estPrioritaire: idx === 0 || (idx === 1 && compound),
      estCompose: compound,
      categorieMateriel: getExerciseTransitionCategory(ex),
      stationKey: getExerciseStationKey(ex),
      priorityScore: orderFactor + firstBonus + compoundBonus + muscleBreadthBonus,
      principals,
    };
  });

  const allProgramMuscles = Array.from(
    new Set(scored.flatMap((s) => s.principals)),
  );

  let chosenSolution: {
    items: Array<ScoredExercise & { adaptedSets: number }>;
    restSec: number;
    breakdown: WorkoutDurationBreakdown;
  } | null = null;

  // Pass 1: preserve exact prescribed rest and >= 2 sets by trimming accessories/sets cleanly
  for (let keepCount = scored.length; keepCount >= 1; keepCount--) {
    const subset = selectBalancedSubset(scored, keepCount, allProgramMuscles);
    const sol = fitSubsetToTime(
      subset,
      targetSec,
      safeDefaultRest,
      safeMinRest,
      2,
      transitionSettings,
      learningOrOptions,
      false,
    );
    if (sol) {
      chosenSolution = sol;
      break;
    }
  }

  // Pass 2: if still over budget under extreme time caps, allow 1-set minimum while still preserving exact rest
  if (!chosenSolution) {
    for (let keepCount = Math.min(scored.length, 4); keepCount >= 1; keepCount--) {
      const subset = selectBalancedSubset(scored, keepCount, allProgramMuscles);
      const sol = fitSubsetToTime(
        subset,
        targetSec,
        safeDefaultRest,
        safeMinRest,
        1,
        transitionSettings,
        learningOrOptions,
        false,
      );
      if (sol) {
        chosenSolution = sol;
        break;
      }
    }
  }

  // Pass 3: only if even 1-set subsets cannot fit without bounded rest adjustment
  if (!chosenSolution && safeMinRest < safeDefaultRest) {
    for (let keepCount = Math.min(scored.length, 4); keepCount >= 1; keepCount--) {
      const subset = selectBalancedSubset(scored, keepCount, allProgramMuscles);
      const sol = fitSubsetToTime(
        subset,
        targetSec,
        safeDefaultRest,
        safeMinRest,
        1,
        transitionSettings,
        learningOrOptions,
        true,
      );
      if (sol) {
        chosenSolution = sol;
        break;
      }
    }
  }

  if (!chosenSolution) {
    const first = scored[0];
    const fallbackItems = [{ ...first, adaptedSets: 1 }];
    const evalFallback = estimateWorkoutBreakdown(
      fallbackItems.map((w) => ({ ...w, nombreSeries: w.adaptedSets })),
      safeMinRest,
      transitionSettings,
      learningOrOptions,
    );
    chosenSolution = {
      items: fallbackItems,
      restSec: safeMinRest,
      breakdown: evalFallback,
    };
  }

  const keptIds = new Set(chosenSolution.items.map((it) => it.exerciceId));
  const exercicesSupprimes = scored
    .filter((s) => !keptIds.has(s.exerciceId))
    .map((s) => s.nom);

  const seriesReduites = chosenSolution.items
    .filter((it) => it.adaptedSets < it.nombreSeries)
    .map((it) => ({
      nom: it.nom,
      avant: it.nombreSeries,
      apres: it.adaptedSets,
    }));

  const musclesConserves = Array.from(
    new Set(chosenSolution.items.flatMap((it) => it.principals)),
  );

  const adaptedExercises: AdaptedExercisePlan[] = chosenSolution.items.map(
    (it, idx) => ({
      exerciceId: it.exerciceId,
      nom: it.nom,
      materiel: it.materiel,
      ordre: idx + 1,
      nombreSeries: it.adaptedSets,
      repetitionsMin: it.repetitionsMin,
      repetitionsMax: it.repetitionsMax,
      muscles: it.muscles,
      seriesInitiales: it.nombreSeries,
      estPrioritaire: it.estPrioritaire,
      estCompose: it.estCompose,
      categorieMateriel: it.categorieMateriel,
    }),
  );

  const adaptedMin = Math.max(1, Math.round(chosenSolution.breakdown.totalSec / 60));
  const adaptedSetupMin = Math.round(
    chosenSolution.breakdown.materialAndTransitionSecTotal / 60,
  );
  const seriesInitialesCount = inputs.reduce((s, e) => s + e.nombreSeries, 0);

  return {
    estAdaptee: true,
    tempsDisponibleMin: targetMinutes,
    dureeEstimeeInitialeMin: fullMin,
    dureeEstimeeAdapteeMin: adaptedMin,
    dureeMaterielInitialeMin: fullSetupMin,
    dureeMaterielAdapteeMin: adaptedSetupMin,
    dureeTravailMin: Math.round(chosenSolution.breakdown.workSec / 60),
    dureeReposTotalMin: Math.round(chosenSolution.breakdown.restSecTotal / 60),
    dureeReposInitialeSec: safeDefaultRest,
    dureeReposSec: chosenSolution.restSec,
    breakdown: chosenSolution.breakdown,
    exercices: adaptedExercises,
    adaptation: {
      tempsDisponibleMin: targetMinutes,
      dureeEstimeeInitialeMin: fullMin,
      dureeEstimeeAdapteeMin: adaptedMin,
      dureeMaterielMin: adaptedSetupMin,
      dureeReposSec: chosenSolution.restSec,
      dureeReposInitialeSec: safeDefaultRest,
      exercicesInitiauxCount: inputs.length,
      seriesInitialesCount,
      exercicesSupprimes,
      seriesReduites,
      musclesConserves,
    },
  };
}
