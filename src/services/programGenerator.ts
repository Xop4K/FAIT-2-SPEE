import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getExercisePreferenceCategory,
  getSalleEffectiveMateriels,
  isNonStandardCatalogExercise,
} from '../data/catalog';
import type {
  DurationLearningState,
  EquipmentPreferenceCategory,
  ExerciceCatalogItem,
  FitnessGoal,
  FitnessLevel,
  PhysicalLimitation,
  ProgrammeExercice,
  ProgrammeStrategie,
  Salle,
  TransitionCategory,
  UserPreferences,
  UserProfile,
  WeekdayCode,
} from '../types/workout';
import {
  assessExerciseSafety,
  type ExerciseSafetyReport,
  getValidatedCautionSet,
  isExerciseCompatibleForAutoGeneration,
  LIMITATION_LABELS,
  NON_MEDICAL_SAFETY_DISCLAIMER,
} from './safetyFilter';
import {
  adaptWorkoutToDuration,
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
  getSetupSecondsForCategory,
  getTransitionCategory,
  type AdaptableExerciseInput,
} from './workoutAdapter';

export interface GeneratedExercisePlan extends ProgrammeExercice {
  nom: string;
  materiel: string;
  categorie: string;
  musclesPrincipaux: string[];
}

export interface GeneratedDayPlan {
  id: string;
  nom: string;
  jour: WeekdayCode;
  groupesMusculaires: string[];
  reposSec: number;
  dureeEstimeeMin: number;
  dureeMaterielMin: number;
  materielsRequis: string[];
  exercices: GeneratedExercisePlan[];
}

export interface MuscleVolumeSummary {
  muscle: string;
  series: number;
}

export interface UncoveredMuscleNotice {
  groupe: string;
  raison: string;
  prudenceDisponibles: number;
}

export interface PushPullBalanceSummary {
  pousseeSeries: number;
  tirageSeries: number;
  ratio: number;
  equilibre: boolean;
}

export interface GeneratedProgrammeOption {
  strategie: Exclude<ProgrammeStrategie, 'manuel'>;
  titre: string;
  sousTitre: string;
  description: string;
  rationale: string;
  reposSec: number;
  dureeMoyenneMin: number;
  salleId: number | null;
  salleNom: string;
  days: GeneratedDayPlan[];
  volumeHebdoParMuscle: MuscleVolumeSummary[];
  avertissements: string[];
  musclesLimites?: UncoveredMuscleNotice[];
  mentionNonMedicale: string;
  equilibrePousseeTirage?: PushPullBalanceSummary;
  objectifsUtilises?: FitnessGoal[];
  changementsMaterielTotal?: number;
}

export type MovementPattern =
  | 'push_horizontal'
  | 'push_vertical'
  | 'pull_vertical'
  | 'pull_horizontal'
  | 'rear_delt_pull'
  | 'delt_isolation'
  | 'back_lumbar'
  | 'back_shrug'
  | 'back_pullover'
  | 'quad_dominant'
  | 'hinge_posterior'
  | 'glute_adduction'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'calves'
  | 'forearms'
  | 'cardio'
  | 'other';

interface SlotRequirement {
  label: string;
  categories: string[];
  patterns?: MovementPattern[];
  preferredMuscles?: string[];
  preferCompound?: boolean;
  preferIsolation?: boolean;
  setRatio?: number;
  repsOffset?: number;
  allowSoftPatternFallback?: boolean;
}

interface DayBlueprint {
  nom: string;
  focusTag: string;
  slots: SlotRequirement[];
}

const WEEKDAY_ORDER: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const COMPOUND_HINT_REGEX =
  /\b(squat|deadlift|soulevé|bench|développé|press|row|tirage|pulldown|pull-up|pull up|chin-up|chin up|lunge|fente|dip|hip thrust|glute bridge|leg press|push-up|pompe)\b/i;

const STRETCH_OR_RECOVERY_REGEX =
  /\b(stretch|étirement|etirement|foam roll|rouleau|mobility|échauffement|boxing|boxe|punch|yoga pose|toe touch|ankle circles|wrist circles|with towel|throw down|prone hamstring)\b/i;

const STAPLE_LIFT_REGEX =
  /\b(bench press|développé couché|incline.*press|développé incliné|lat pulldown|tirage vertical|seated row|tirage horizontal|barbell row|dumbbell row|squat|leg press|leg extension|leg curl|romanian deadlift|hip thrust|lunge|fente|shoulder press|military press|développé militaire|lateral raise|élévation latérale|biceps? curl|hammer curl|triceps? pushdown|pushdown|overhead.*extension|calf raise|plank|crunch|gainage)\b/i;

const UPPER_HYBRID_GIMMICK_REGEX =
  /\b(lunge|squat|squatting|step up|thruster|bowling motion|leg raised|stork stance|arm blaster|waiter|clean and jerk|snatch|curl and press|spell caster)\b/i;

const PRIORITY_CATEGORY_SET = new Set([
  'Pectoraux',
  'Dos',
  'Épaules',
  'Bras',
  'Cuisses & Fessiers',
  'Abdominaux',
  'Mollets',
]);

export function isExerciseSafeForLimitations(
  ex: ExerciceCatalogItem,
  limitations: PhysicalLimitation[],
  validatedCautionIds?: ReadonlySet<number>,
): boolean {
  return isExerciseCompatibleForAutoGeneration(ex, limitations, validatedCautionIds);
}

function isStrengthCandidate(ex: ExerciceCatalogItem): boolean {
  if (ex.materiel === 'Rouleau') return false;
  if (STRETCH_OR_RECOVERY_REGEX.test(ex.nom)) return false;
  return true;
}

function isCompoundCatalogItem(ex: ExerciceCatalogItem): boolean {
  if (COMPOUND_HINT_REGEX.test(ex.nom)) return true;
  return ex.muscles.filter((m) => m.role === 'secondaire').length >= 1;
}

export function classifyMovementPattern(ex: ExerciceCatalogItem): MovementPattern {
  const name = ex.nom.toLowerCase();
  const cat = ex.categorie ?? '';
  const primary = ex.muscles.find((m) => m.role === 'principal')?.muscle ?? '';

  if (cat === 'Pectoraux') {
    if (/pullover/.test(name)) return 'back_pullover';
    return 'push_horizontal';
  }

  if (cat === 'Dos') {
    if (
      primary === 'Lombaires' ||
      /back extension|hyperextension|superman|good morning|reverse hyper/.test(name)
    ) {
      return 'back_lumbar';
    }
    if (primary === 'Trapèzes' && /shrug/.test(name)) return 'back_shrug';
    if (/pullover/.test(name)) return 'back_pullover';
    if (
      /pulldown|pull-up|pull up|chin-up|chin up|muscle up|muscle-up|lat.*pull|climbing/.test(
        name,
      )
    ) {
      return 'pull_vertical';
    }
    if (/deadlift|rack pull/.test(name)) return 'hinge_posterior';
    return 'pull_horizontal';
  }

  if (cat === 'Épaules') {
    if (
      /press|push press|jerk|pike|handstand|bradford|arnold|cuban/.test(name) &&
      !/leg press/.test(name)
    ) {
      return 'push_vertical';
    }
    if (
      /rear|reverse fly|face pull|external rotation|internal rotation|bent[- ]over.*raise|bent[- ]over.*fly|pull[- ]?apart/.test(
        name,
      )
    ) {
      return 'rear_delt_pull';
    }
    return 'delt_isolation';
  }

  if (cat === 'Bras') {
    if (primary === 'Biceps') return 'biceps';
    if (primary === 'Triceps') return 'triceps';
    return /curl/.test(name) ? 'biceps' : 'triceps';
  }

  if (cat === 'Cuisses & Fessiers') {
    if (
      primary === 'Adducteurs' ||
      /adduct|abduct|clamshell|fire hydrant|side leg/.test(name)
    ) {
      return 'glute_adduction';
    }
    if (
      primary === 'Ischio-jambiers' ||
      /deadlift|rdl|romanian|stiff|good morning|leg curl|glute[- ]ham|hamstring|hip thrust|glute bridge|bridge|pull through|swing|kickback|donkey kick/.test(
        name,
      )
    ) {
      return 'hinge_posterior';
    }
    return 'quad_dominant';
  }

  if (cat === 'Abdominaux') return 'core';
  if (cat === 'Mollets') return 'calves';
  if (cat === 'Avant-bras') return 'forearms';
  if (cat === 'Cardio') return 'cardio';
  if (cat === 'Cou') return 'back_shrug';
  return 'other';
}

export function getPushPullRole(
  pattern: MovementPattern,
): 'push' | 'pull' | 'lower' | 'other' {
  switch (pattern) {
    case 'push_horizontal':
    case 'push_vertical':
    case 'delt_isolation':
    case 'triceps':
      return 'push';
    case 'pull_vertical':
    case 'pull_horizontal':
    case 'rear_delt_pull':
    case 'biceps':
    case 'back_pullover':
      return 'pull';
    case 'quad_dominant':
    case 'hinge_posterior':
    case 'glute_adduction':
    case 'calves':
      return 'lower';
    default:
      return 'other';
  }
}

export function getExerciseMovementFamily(
  ex: ExerciceCatalogItem,
  pattern: MovementPattern = classifyMovementPattern(ex),
): string {
  const name = ex.nom.toLowerCase();

  switch (pattern) {
    case 'push_horizontal':
      if (/incline|inclin/.test(name)) return 'pecs_incline';
      if (/decline|declin|déclin/.test(name)) return 'pecs_decline';
      if (/fly|pec deck|crossover|cross-over|ecart/.test(name)) return 'pecs_fly';
      if (/dip/.test(name)) return 'pecs_dip';
      if (/push-up|push up|pompe/.test(name)) return 'pecs_pushup';
      return 'pecs_flat_press';
    case 'push_vertical':
      if (/arnold/.test(name)) return 'shoulder_arnold_press';
      if (/behind/.test(name)) return 'shoulder_behind_press';
      if (/pike|handstand/.test(name)) return 'shoulder_bw_press';
      return 'shoulder_overhead_press';
    case 'pull_vertical':
      if (/chin-up|chin up|underhand|supinat/.test(name)) return 'back_pull_vertical_supinated';
      if (/close|neutral|v-bar|parallel/.test(name)) return 'back_pull_vertical_neutral';
      return 'back_pull_vertical_wide';
    case 'pull_horizontal':
      if (/one arm|one-arm|single arm|unilateral|une main/.test(name)) return 'back_row_unilateral';
      if (/seated|cable|poulie/.test(name)) return 'back_row_cable';
      if (/chest supported|incline|t-bar|t bar|machine|seal/.test(name)) return 'back_row_supported';
      return 'back_row_free';
    case 'rear_delt_pull':
      if (/face pull/.test(name)) return 'rear_face_pull';
      if (/row/.test(name)) return 'rear_delt_row';
      return 'rear_delt_fly';
    case 'delt_isolation':
      if (/lateral/.test(name)) return 'delt_lateral';
      if (/front/.test(name)) return 'delt_front';
      if (/upright/.test(name)) return 'delt_upright';
      return 'delt_raise_other';
    case 'quad_dominant':
      if (/leg extension/.test(name)) return 'quad_extension';
      if (/leg press|hack squat/.test(name)) return 'quad_press';
      if (/lunge|split squat|step-up|step up|bulgarian/.test(name)) return 'quad_unilateral';
      return 'quad_squat';
    case 'hinge_posterior':
      if (/leg curl|hamstring/.test(name)) return 'post_leg_curl';
      if (/hip thrust|glute bridge|bridge/.test(name)) return 'post_hip_thrust';
      if (/kickback|swing|pull through/.test(name)) return 'post_glute_dynamic';
      return 'post_deadlift_hinge';
    case 'biceps':
      if (/hammer|neutre/.test(name)) return 'biceps_hammer';
      if (/preacher|pupitre|scott/.test(name)) return 'biceps_preacher';
      if (/incline|inclin/.test(name)) return 'biceps_incline';
      if (/concentration/.test(name)) return 'biceps_concentration';
      if (/reverse|pronat/.test(name)) return 'biceps_reverse';
      return 'biceps_curl_base';
    case 'triceps':
      if (/pushdown|rope/.test(name)) return 'triceps_pushdown';
      if (/overhead|french|nuque/.test(name)) return 'triceps_overhead';
      if (/kickback/.test(name)) return 'triceps_kickback';
      if (/dip/.test(name)) return 'triceps_dip';
      return 'triceps_lying_press';
    case 'core':
      if (/plank|gainage|hollow|rollerout|wheel|pallof/.test(name)) return 'core_anti_ext';
      if (/twist|russian|woodchop|side bend|oblique|side plank/.test(name)) return 'core_rotation';
      if (/leg raise|knee raise|hanging|reverse crunch/.test(name)) return 'core_lower_raise';
      return 'core_crunch';
    default:
      return pattern;
  }
}

export function resolveOrderedGoals(profile: UserProfile): FitnessGoal[] {
  const ordered: FitnessGoal[] = [profile.objectifPrincipal];
  for (const goal of profile.objectifs) {
    if (!ordered.includes(goal)) {
      ordered.push(goal);
    }
  }
  return ordered;
}

interface GoalParams {
  baseSets: number;
  repsMin: number;
  repsMax: number;
  restSec: number;
}

function baseGoalParams(goal: FitnessGoal, level: FitnessLevel): GoalParams {
  const defaultSets = level === 'debutant' ? 3 : level === 'intermediaire' ? 3 : 4;
  switch (goal) {
    case 'force':
      return {
        baseSets: level === 'avance' ? 4 : 3,
        repsMin: level === 'debutant' ? 5 : 4,
        repsMax: level === 'debutant' ? 8 : 6,
        restSec: level === 'debutant' ? 120 : 150,
      };
    case 'prise_masse':
      return {
        baseSets: defaultSets,
        repsMin: 8,
        repsMax: 12,
        restSec: 90,
      };
    case 'perte_graisse':
      return {
        baseSets: level === 'avance' ? 4 : 3,
        repsMin: 12,
        repsMax: 15,
        restSec: 60,
      };
    case 'remise_en_forme':
      return {
        baseSets: level === 'debutant' ? 2 : 3,
        repsMin: 10,
        repsMax: 14,
        restSec: 75,
      };
    case 'endurance':
      return {
        baseSets: 3,
        repsMin: 15,
        repsMax: 20,
        restSec: 50,
      };
  }
}

function getGoalPrescription(
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
): GoalParams {
  const primary = orderedGoals[0] ?? 'remise_en_forme';
  const secondary = orderedGoals[1] ?? null;

  const p = baseGoalParams(primary, level);

  // Never override the primary goal with an unrelated goal!
  // Only blend modestly (~30%) with user's declared secondary goal when in 'equilibre'.
  let repsMin = p.repsMin;
  let repsMax = p.repsMax;
  let restSec = p.restSec;
  let baseSets = p.baseSets;

  if (secondary && strategie === 'equilibre') {
    const s = baseGoalParams(secondary, level);
    repsMin = Math.round(p.repsMin * 0.72 + s.repsMin * 0.28);
    repsMax = Math.max(repsMin + 2, Math.round(p.repsMax * 0.72 + s.repsMax * 0.28));
    restSec = Math.round((p.restSec * 0.75 + s.restSec * 0.25) / 5) * 5;
  }

  if (strategie === 'optimise') {
    restSec = Math.max(45, Math.round((restSec - 10) / 5) * 5);
  } else if (strategie === 'objectif') {
    if (primary === 'force') {
      restSec = Math.min(165, p.restSec + 15);
      repsMin = Math.max(3, p.repsMin - 1);
      repsMax = Math.max(repsMin + 2, p.repsMax);
    } else if (primary === 'perte_graisse') {
      restSec = Math.max(45, p.restSec - 10);
    } else if (primary === 'endurance') {
      restSec = Math.max(40, p.restSec - 5);
      repsMin = Math.max(repsMin, 15);
      repsMax = Math.max(repsMax, 20);
    }
  }

  return { baseSets, repsMin, repsMax, restSec };
}

function circularWeekDistance(aIdx: number, bIdx: number): number {
  const diff = Math.abs(aIdx - bIdx);
  return Math.min(diff, 7 - diff);
}

function assignTrainingDays(
  count: number,
  availableDays: WeekdayCode[],
): WeekdayCode[] {
  const safeCount = Math.max(1, Math.min(7, count));
  const orderedAvail = WEEKDAY_ORDER.filter((d) => availableDays.includes(d));
  const pool =
    orderedAvail.length >= safeCount
      ? orderedAvail
      : [
          ...orderedAvail,
          ...WEEKDAY_ORDER.filter((d) => !orderedAvail.includes(d)),
        ];

  if (safeCount === pool.length) {
    return [...pool].sort(
      (a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b),
    );
  }
  if (safeCount === 1) return [pool[0]];

  // If pool covers >= 5 days and count <= 4, optimize circular spacing over the 7-day week
  // so 2 days/wk chooses e.g. Lun + Jeu (not Lun + Dim which are 24h apart).
  const poolIndices = pool
    .map((d) => WEEKDAY_ORDER.indexOf(d))
    .sort((a, b) => a - b);

  if (safeCount <= 5) {
    let bestCombo: number[] | null = null;
    let bestMinDist = -1;
    let bestTotalDist = -1;

    const chosen: number[] = [];
    const search = (startPos: number) => {
      if (chosen.length === safeCount) {
        let minD = 7;
        let sumD = 0;
        for (let i = 0; i < chosen.length; i++) {
          const next = chosen[(i + 1) % chosen.length];
          const d = circularWeekDistance(chosen[i], next);
          if (d < minD) minD = d;
          sumD += d;
        }
        if (
          minD > bestMinDist ||
          (minD === bestMinDist && sumD > bestTotalDist)
        ) {
          bestMinDist = minD;
          bestTotalDist = sumD;
          bestCombo = [...chosen];
        }
        return;
      }
      for (let i = startPos; i <= poolIndices.length - (safeCount - chosen.length); i++) {
        chosen.push(poolIndices[i]);
        search(i + 1);
        chosen.pop();
      }
    };
    search(0);

    if (bestCombo) {
      return (bestCombo as number[])
        .sort((a, b) => a - b)
        .map((idx) => WEEKDAY_ORDER[idx]);
    }
  }

  const picked: WeekdayCode[] = [];
  const usedIdx = new Set<number>();
  for (let i = 0; i < safeCount; i++) {
    let idx = Math.floor((i * pool.length) / safeCount);
    while (usedIdx.has(idx) && idx < pool.length - 1) idx++;
    while (usedIdx.has(idx) && idx > 0) idx--;
    usedIdx.add(idx);
    picked.push(pool[idx]);
  }
  return picked.sort((a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b));
}

function buildBalancedBlueprints(
  seancesParSemaine: number,
  primaryGoal: FitnessGoal,
  level: FitnessLevel,
): DayBlueprint[] {
  const isBeginner = level === 'debutant';

  const fullA: DayBlueprint = {
    nom: 'Full Body A · Équilibre',
    focusTag: 'full_a',
    slots: [
      { label: 'Quadriceps composé', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferCompound: true },
      { label: 'Pectoraux poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      { label: 'Épaules développement', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ...(isBeginner
        ? []
        : [{ label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.75 }]),
    ],
  };

  const fullB: DayBlueprint = {
    nom: 'Full Body B · Chaîne postérieure',
    focusTag: 'full_b',
    slots: [
      {
        label: 'Chaîne postérieure / Ischios',
        categories: ['Cuisses & Fessiers'],
        patterns: ['hinge_posterior'],
        preferredMuscles: ['Ischio-jambiers', 'Fessiers'],
        preferCompound: true,
      },
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      { label: 'Arrière d’épaule / posture', categories: ['Épaules'], patterns: ['rear_delt_pull', 'delt_isolation'], preferIsolation: true },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
      ...(isBeginner
        ? []
        : [{ label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.75 }]),
    ],
  };

  const fullC: DayBlueprint = {
    nom: 'Full Body C · Polyvalent',
    focusTag: 'full_c',
    slots: [
      { label: 'Jambes unilatéral / presse', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant', 'hinge_posterior'], preferCompound: true },
      { label: 'Dos tirage', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
      { label: 'Pectoraux / Poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      { label: 'Épaules', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
      { label: 'Mollets / Gainage', categories: ['Mollets', 'Abdominaux'], patterns: ['calves', 'core'], setRatio: 0.8 },
      ...(primaryGoal === 'perte_graisse'
        ? [{ label: 'Cardio métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.75 }]
        : isBeginner
          ? []
          : [{ label: 'Arrière d’épaule / Bras', categories: ['Épaules', 'Bras'], patterns: ['rear_delt_pull' as MovementPattern, 'biceps' as MovementPattern] }]),
    ],
  };

  if (seancesParSemaine === 1) return [fullA];
  if (seancesParSemaine === 2) return [fullA, fullB];
  if (seancesParSemaine === 3) return [fullA, fullB, fullC];

  const upperA: DayBlueprint = {
    nom: 'Haut du corps A · Force & base',
    focusTag: 'upper_a',
    slots: [
      { label: 'Pectoraux horizontal', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      { label: 'Épaules vertical', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
    ],
  };

  const lowerA: DayBlueprint = {
    nom: 'Bas du corps A · Quadriceps',
    focusTag: 'lower_a',
    slots: [
      { label: 'Quadriceps principal', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
      { label: 'Ischio-jambiers', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
      { label: 'Fessiers / Unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior', 'glute_adduction', 'quad_dominant'], preferredMuscles: ['Fessiers'] },
      { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
      { label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
    ],
  };

  const upperB: DayBlueprint = {
    nom: 'Haut du corps B · Angles & posture',
    focusTag: 'upper_b',
    slots: [
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'] },
      { label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation'], preferIsolation: true },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const lowerB: DayBlueprint = {
    nom: 'Bas du corps B · Chaîne postérieure',
    focusTag: 'lower_b',
    slots: [
      { label: 'Chaîne postérieure principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers', 'Fessiers'], preferCompound: true },
      { label: 'Quadriceps angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'] },
      { label: 'Fessiers / Adducteurs', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers', 'Adducteurs'] },
      { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
      { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
    ],
  };

  if (seancesParSemaine === 4) return [upperA, lowerA, upperB, lowerB];

  const pushBalanced: DayBlueprint = {
    nom: 'Push · Pectoraux, Épaules & Triceps',
    focusTag: 'push',
    slots: [
      { label: 'Pectoraux composé', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Épaules développé', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      { label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation'], preferIsolation: true },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const pullBalanced: DayBlueprint = {
    nom: 'Pull · Dos, Arrière d’épaule & Biceps',
    focusTag: 'pull',
    slots: [
      { label: 'Dos vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      { label: 'Dos horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Dos finition', categories: ['Dos'], patterns: ['pull_horizontal', 'pull_vertical', 'back_pullover'] },
      { label: 'Arrière d’épaule', categories: ['Épaules'], patterns: ['rear_delt_pull'], preferIsolation: true },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
    ],
  };

  const pushB: DayBlueprint = {
    nom: 'Push B · Angles & Isolation',
    focusTag: 'push_b',
    slots: [
      { label: 'Pectoraux incliné / angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation'], preferIsolation: true },
      { label: 'Pectoraux isolation', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferIsolation: true },
      { label: 'Épaules développé / maintien', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const pullB: DayBlueprint = {
    nom: 'Pull B · Épaisseur & Posture',
    focusTag: 'pull_b',
    slots: [
      { label: 'Dos horizontal lourd', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Dos vertical angle 2', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      { label: 'Arrière d’épaule', categories: ['Épaules'], patterns: ['rear_delt_pull'], preferIsolation: true },
      { label: 'Trapèzes / Posture', categories: ['Dos'], patterns: ['pull_horizontal', 'back_shrug'] },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
    ],
  };

  if (seancesParSemaine === 5) {
    return [pushBalanced, pullBalanced, lowerA, upperB, lowerB];
  }
  if (seancesParSemaine === 6) {
    return [pushBalanced, pullBalanced, lowerA, pushB, pullB, lowerB];
  }

  const activeRecovery: DayBlueprint = {
    nom: 'Gainage, Posture & Cardio léger',
    focusTag: 'recovery',
    slots: [
      { label: 'Gainage / Abdominaux', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
      { label: 'Lombaires / Posture', categories: ['Dos'], patterns: ['back_lumbar', 'rear_delt_pull'], setRatio: 0.75 },
      { label: 'Arrière d’épaule léger', categories: ['Épaules'], patterns: ['rear_delt_pull'], setRatio: 0.75 },
      { label: 'Cardio endurance douce', categories: ['Cardio'], patterns: ['cardio'], setRatio: 0.8 },
    ],
  };
  return [pushBalanced, pullBalanced, lowerA, activeRecovery, pushB, pullB, lowerB];
}

function selectDayEquipmentHubs(
  dayCount: number,
  workingPool: ExerciceCatalogItem[],
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
): TransitionCategory[][] {
  const categories: TransitionCategory[] = ['halteres', 'machines', 'poulies', 'corps', 'barres'];
  const coverageScore = (cat: TransitionCategory): number => {
    const items = workingPool.filter((ex) => getTransitionCategory(ex.materiel) === cat);
    if (items.length === 0) return -Infinity;
    const distinctMajor = new Set(
      items
        .map((e) => e.categorie)
        .filter((c) => ['Pectoraux', 'Dos', 'Épaules', 'Bras', 'Cuisses & Fessiers'].includes(c ?? '')),
    ).size;
    const setupCost = getSetupSecondsForCategory(cat, transitions);
    // Favor stations covering multiple body parts with low setup time
    return distinctMajor * 35 + Math.min(35, items.length * 0.4) - setupCost / 10;
  };

  const ranked = [...categories]
    .map((cat) => ({ cat, score: coverageScore(cat) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.cat);

  if (ranked.length === 0) {
    return Array.from({ length: dayCount }, () => ['corps']);
  }

  const primary = ranked[0];
  const secondary = ranked[1] ?? ranked[0];
  const tertiary = ranked[2] ?? secondary;

  // Alternate clean 1-to-2 station hubs across the week so the user spends the workout on minimal gear
  return Array.from({ length: dayCount }, (_, idx) => {
    if (idx % 2 === 0) return [primary, 'corps'].filter((v, i, a) => a.indexOf(v) === i) as TransitionCategory[];
    return [secondary, tertiary].filter((v, i, a) => a.indexOf(v) === i) as TransitionCategory[];
  });
}

function buildOptimizedBlueprints(
  seancesParSemaine: number,
  primaryGoal: FitnessGoal,
  level: FitnessLevel,
  dureeMaxMin: number,
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
): DayBlueprint[] {
  const highSetupOrShortSession =
    dureeMaxMin <= 45 ||
    transitions.pouliesSec >= 180 ||
    transitions.barresSec >= 180;

  // Optimisé uses compound-dense efficient structures (fewer isolated single-station detours)
  const efficientFullA: DayBlueprint = {
    nom: 'Circuit Efficience A · Polyarticulaires',
    focusTag: 'opt_full_a',
    slots: [
      { label: 'Poussée horizontale polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Tirage polyarticulaire (Dos/Biceps)', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
      { label: 'Bas du corps Quadriceps dominant', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferCompound: true },
      { label: 'Poussée épaules / Triceps', categories: ['Épaules', 'Bras'], patterns: ['push_vertical', 'triceps'] },
      ...(highSetupOrShortSession
        ? [{ label: 'Gainage efficace', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.8 }]
        : [
            { label: 'Tirage postural / Biceps', categories: ['Dos', 'Épaules'], patterns: ['pull_horizontal' as MovementPattern, 'rear_delt_pull' as MovementPattern] },
            { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.75 },
          ]),
    ],
  };

  const efficientFullB: DayBlueprint = {
    nom: 'Circuit Efficience B · Chaîne postérieure',
    focusTag: 'opt_full_b',
    slots: [
      { label: 'Chaîne postérieure polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferCompound: true },
      { label: 'Tirage horizontal polyarticulaire', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Poussée pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Épaules posture / latéral', categories: ['Épaules'], patterns: ['rear_delt_pull', 'delt_isolation'] },
      ...(highSetupOrShortSession
        ? [{ label: 'Bras / Finition rapide', categories: ['Bras'], patterns: ['biceps' as MovementPattern, 'triceps' as MovementPattern], setRatio: 0.85 }]
        : [
            { label: 'Unilatéral jambes / Mollets', categories: ['Cuisses & Fessiers', 'Mollets'], patterns: ['quad_dominant' as MovementPattern, 'calves' as MovementPattern], setRatio: 0.85 },
            { label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.75 },
          ]),
    ],
  };

  if (seancesParSemaine === 1) return [efficientFullA];
  if (seancesParSemaine === 2) return [efficientFullA, efficientFullB];
  if (seancesParSemaine === 3) {
    const efficientFullC: DayBlueprint = {
      nom: 'Circuit Efficience C · Haut & Cardio',
      focusTag: 'opt_full_c',
      slots: [
        { label: 'Jambes global', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant', 'hinge_posterior'], preferCompound: true },
        { label: 'Pectoraux efficace', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
        { label: 'Dos vertical / horizontal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
        { label: 'Épaules', categories: ['Épaules'], patterns: ['push_vertical', 'rear_delt_pull'] },
        primaryGoal === 'perte_graisse'
          ? { label: 'Finisher métabolique', categories: ['Cardio', 'Abdominaux'], patterns: ['cardio', 'core'], setRatio: 0.8 }
          : { label: 'Abdominaux / Bras', categories: ['Abdominaux', 'Bras'], patterns: ['core', 'biceps'], setRatio: 0.8 },
      ],
    };
    return [efficientFullA, efficientFullB, efficientFullC];
  }

  // For 4–6 days, Optimisé uses station-grouped Upper/Lower (faster transitions than high-variety PPL isolations)
  const optUpperA: DayBlueprint = {
    nom: 'Haut Efficience A · Pôles groupés',
    focusTag: 'opt_upper_a',
    slots: [
      { label: 'Pectoraux polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Épaules press', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      ...(highSetupOrShortSession && level === 'debutant'
        ? []
        : [{ label: 'Triceps sur même poste', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 }]),
    ],
  };

  const optLowerA: DayBlueprint = {
    nom: 'Bas Efficience A · Sans perte de temps',
    focusTag: 'opt_lower_a',
    slots: [
      { label: 'Quadriceps polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferCompound: true },
      { label: 'Ischio-jambiers / Charnière', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferCompound: true },
      { label: 'Mollets même poste', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
      { label: 'Gainage sol', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
    ],
  };

  const optUpperB: DayBlueprint = {
    nom: 'Haut Efficience B · Antagonistes',
    focusTag: 'opt_upper_b',
    slots: [
      { label: 'Dos tirage principal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Épaules latérales / arrière', categories: ['Épaules'], patterns: ['delt_isolation', 'rear_delt_pull'] },
      { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ...(!highSetupOrShortSession
        ? [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.8 }]
        : []),
    ],
  };

  const optLowerB: DayBlueprint = {
    nom: 'Bas Efficience B · Chaîne postérieure',
    focusTag: 'opt_lower_b',
    slots: [
      { label: 'Chaîne postérieure principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferCompound: true },
      { label: 'Quadriceps unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferCompound: true },
      { label: 'Fessiers / Adducteurs', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'] },
      { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
    ],
  };

  if (seancesParSemaine === 4) return [optUpperA, optLowerA, optUpperB, optLowerB];
  if (seancesParSemaine === 5) return [optUpperA, optLowerA, optUpperB, optLowerB, efficientFullA];
  if (seancesParSemaine === 6) return [optUpperA, optLowerA, optUpperB, optLowerB, optUpperA, optLowerA];
  return [optUpperA, optLowerA, optUpperB, optLowerB, optUpperA, optLowerA, efficientFullB];
}

function slotForPriorityCategory(category: string, indexLabel: string): SlotRequirement {
  switch (category) {
    case 'Pectoraux':
      return {
        label: `Priorité Pectoraux (${indexLabel})`,
        categories: ['Pectoraux'],
        patterns: ['push_horizontal'],
        preferCompound: indexLabel === 'base',
        setRatio: 1.15,
      };
    case 'Dos':
      return {
        label: `Priorité Dos (${indexLabel})`,
        categories: ['Dos'],
        patterns: indexLabel === 'base' ? ['pull_vertical', 'pull_horizontal'] : ['pull_horizontal', 'pull_vertical'],
        preferCompound: true,
        setRatio: 1.15,
      };
    case 'Épaules':
      return {
        label: `Priorité Épaules (${indexLabel})`,
        categories: ['Épaules'],
        patterns: indexLabel === 'base' ? ['push_vertical', 'delt_isolation'] : ['delt_isolation', 'rear_delt_pull'],
        preferCompound: indexLabel === 'base',
        setRatio: 1.15,
      };
    case 'Bras':
      return {
        label: `Priorité Bras (${indexLabel})`,
        categories: ['Bras'],
        patterns: indexLabel === 'base' ? ['biceps'] : ['triceps'],
        setRatio: 1.15,
      };
    case 'Cuisses & Fessiers':
      return {
        label: `Priorité Jambes (${indexLabel})`,
        categories: ['Cuisses & Fessiers'],
        patterns: indexLabel === 'base' ? ['quad_dominant'] : ['hinge_posterior'],
        preferCompound: true,
        setRatio: 1.15,
      };
    case 'Mollets':
      return {
        label: `Priorité Mollets (${indexLabel})`,
        categories: ['Mollets'],
        patterns: ['calves'],
        setRatio: 1.15,
      };
    case 'Abdominaux':
    default:
      return {
        label: `Priorité Abdos (${indexLabel})`,
        categories: ['Abdominaux'],
        patterns: ['core'],
        setRatio: 1.0,
      };
  }
}

function buildObjectiveBlueprints(
  seancesParSemaine: number,
  primaryGoal: FitnessGoal,
  priorities: string[],
  level: FitnessLevel,
): DayBlueprint[] {
  const validPriorities = priorities.filter((p) => PRIORITY_CATEGORY_SET.has(p));
  const p1 = validPriorities[0] ?? null;
  const p2 = validPriorities[1] ?? null;

  // Base structure starts from balanced anatomy, then reshapes splits & slots around goal + priority order
  const blueprints = buildBalancedBlueprints(seancesParSemaine, primaryGoal, level).map((bp) => ({
    ...bp,
    slots: bp.slots.map((s) => ({ ...s })),
  }));

  const goalPrefix =
    primaryGoal === 'force'
      ? 'Force'
      : primaryGoal === 'prise_masse'
        ? 'Hypertrophie'
        : primaryGoal === 'perte_graisse'
          ? 'Métabolique'
          : primaryGoal === 'endurance'
            ? 'Endurance'
            : 'Forme';

  return blueprints.map((bp, dayIdx) => {
    let nextSlots = [...bp.slots];

    // 1. Goal-specific structural shaping
    if (primaryGoal === 'force') {
      // Concentrate on fewer isolations and heavier core compounds
      nextSlots = nextSlots
        .filter(
          (s, idx) =>
            idx < 4 ||
            s.categories.includes('Dos') ||
            s.categories.includes('Cuisses & Fessiers') ||
            s.categories.includes('Pectoraux'),
        )
        .map((s, idx) =>
          idx < 2
            ? { ...s, preferCompound: true, setRatio: 1.25 }
            : { ...s, setRatio: s.setRatio ?? 1 },
        );
    } else if (primaryGoal === 'perte_graisse') {
      // Ensure metabolic density & cardio finisher when missing
      const hasCardio = nextSlots.some((s) => s.categories.includes('Cardio'));
      if (!hasCardio && (dayIdx % 2 === 1 || seancesParSemaine <= 2)) {
        if (nextSlots.length >= 6) nextSlots.pop();
        nextSlots.push({
          label: 'Bloc métabolique / Cardio',
          categories: ['Cardio'],
          patterns: ['cardio'],
          setRatio: 0.85,
        });
      }
    } else if (primaryGoal === 'prise_masse') {
      // Add targeted hypertrophy second angle for priority or primary day focus
      if (nextSlots.length < 6 && dayIdx === 0 && !p1) {
        nextSlots.push({
          label: 'Hypertrophie angle complémentaire',
          categories: bp.focusTag.includes('lower') ? ['Cuisses & Fessiers'] : ['Épaules'],
          patterns: bp.focusTag.includes('lower') ? ['hinge_posterior'] : ['delt_isolation'],
          preferIsolation: true,
        });
      }
    } else if (primaryGoal === 'endurance') {
      // Emphasize balanced stamina across core + major compounds
      if (!nextSlots.some((s) => s.categories.includes('Abdominaux')) && nextSlots.length < 6) {
        nextSlots.push({
          label: 'Endurance gainage',
          categories: ['Abdominaux'],
          patterns: ['core'],
          setRatio: 1,
        });
      }
    }

    // 2. Priority muscle ordering & reinforcement (exact order: p1 > p2 > p3)
    if (p1) {
      const hasP1 = nextSlots.some((s) => s.categories.includes(p1));
      const isCompatibleSplitDay =
        seancesParSemaine <= 3 ||
        (bp.focusTag.includes('lower') && (p1 === 'Cuisses & Fessiers' || p1 === 'Mollets')) ||
        (!bp.focusTag.includes('lower') && p1 !== 'Cuisses & Fessiers' && p1 !== 'Mollets') ||
        dayIdx === blueprints.length - 1;

      if (hasP1) {
        // Move priority #1 slot(s) to the very front of the session (fresh CNS)
        const p1Slots = nextSlots
          .filter((s) => s.categories.includes(p1))
          .map((s) => ({ ...s, setRatio: Math.max(s.setRatio ?? 1, 1.1) }));
        const others = nextSlots.filter((s) => !s.categories.includes(p1));
        nextSlots = [...p1Slots, ...others];

        // Add second angle/isolation for priority #1 on alternating days (respecting budget)
        if (dayIdx % 2 === 0 && nextSlots.length < 6) {
          const secondAngle = slotForPriorityCategory(p1, 'angle 2');
          nextSlots.splice(p1Slots.length, 0, {
            ...secondAngle,
            preferCompound: false,
            preferIsolation: true,
          });
        }
      } else if (isCompatibleSplitDay && nextSlots.length < 6) {
        nextSlots.unshift(slotForPriorityCategory(p1, 'base'));
      }

      // Guardrail: if p1 is a push group (Pectoraux/Épaules) and a pull slot was bumped, keep at least 1 Dos slot
      if (
        (p1 === 'Pectoraux' || p1 === 'Épaules') &&
        !bp.focusTag.includes('lower') &&
        !bp.focusTag.startsWith('push') &&
        !nextSlots.some((s) => s.categories.includes('Dos'))
      ) {
        nextSlots.push({
          label: 'Équilibre antagoniste Dos',
          categories: ['Dos'],
          patterns: ['pull_horizontal', 'pull_vertical'],
          preferCompound: true,
        });
      }
    }

    if (p2) {
      // Put priority #2 right after priority #1 when present in the day
      const p2Slots = nextSlots
        .filter((s) => s.categories.includes(p2) && s.categories[0] !== p1)
        .map((s) => ({ ...s, setRatio: Math.max(s.setRatio ?? 1, 1.1) }));
      if (p2Slots.length > 0) {
        const p1Prefix = p1 ? nextSlots.filter((s) => s.categories.includes(p1)) : [];
        const rest = nextSlots.filter(
          (s) => (!p1 || !s.categories.includes(p1)) && !s.categories.includes(p2),
        );
        nextSlots = [...p1Prefix, ...p2Slots, ...rest];
      }
    }

    const cleanBaseName = bp.nom.split('·')[0].trim();
    return {
      ...bp,
      nom: `${cleanBaseName} · ${goalPrefix}${p1 ? ` (${p1})` : ''}`,
      slots: nextSlots,
    };
  });
}

function getStrategyBlueprints(
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
  seancesParSemaine: number,
  primaryGoal: FitnessGoal,
  priorities: string[],
  level: FitnessLevel,
  dureeMaxMin: number,
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
): DayBlueprint[] {
  switch (strategie) {
    case 'equilibre':
      return buildBalancedBlueprints(seancesParSemaine, primaryGoal, level);
    case 'optimise':
      return buildOptimizedBlueprints(
        seancesParSemaine,
        primaryGoal,
        level,
        dureeMaxMin,
        transitions,
      );
    case 'objectif':
      return buildObjectiveBlueprints(
        seancesParSemaine,
        primaryGoal,
        priorities,
        level,
      );
  }
}

function computePushPullSummary(days: GeneratedDayPlan[]): PushPullBalanceSummary {
  let pousseeSeries = 0;
  let tirageSeries = 0;

  for (const day of days) {
    for (const ex of day.exercices) {
      const catItem = EXERCICES_BY_ID.get(ex.exerciceId);
      if (!catItem) continue;
      const pattern = classifyMovementPattern(catItem);
      const role = getPushPullRole(pattern);
      if (role === 'push') pousseeSeries += ex.nombreSeries;
      else if (role === 'pull') tirageSeries += ex.nombreSeries;
    }
  }

  const ratio =
    tirageSeries > 0
      ? Number((pousseeSeries / tirageSeries).toFixed(2))
      : pousseeSeries > 0
        ? 99
        : 1;

  // Consider push/pull well balanced when within 0.72 .. 1.38 (or when minimal upper volume exists)
  const totalUpper = pousseeSeries + tirageSeries;
  const equilibre =
    totalUpper === 0 ||
    (tirageSeries > 0 && pousseeSeries > 0 && ratio >= 0.72 && ratio <= 1.38);

  return { pousseeSeries, tirageSeries, ratio, equilibre };
}

function countEquipmentSwitches(days: GeneratedDayPlan[]): number {
  let switches = 0;
  for (const day of days) {
    for (let i = 1; i < day.exercices.length; i++) {
      const prevCat = getTransitionCategory(day.exercices[i - 1].materiel);
      const curCat = getTransitionCategory(day.exercices[i].materiel);
      if (prevCat !== curCat) switches++;
    }
  }
  return switches;
}

function getRecoveryBenchmarkHours(level: FitnessLevel, goal: FitnessGoal): number {
  if (level === 'debutant' || goal === 'force') return 48;
  if (level === 'avance') return 36;
  return 48;
}

function auditRecoveryAcrossWeek(
  days: GeneratedDayPlan[],
  level: FitnessLevel,
  goal: FitnessGoal,
): string | null {
  if (days.length <= 1) return null;
  const benchmarkH = getRecoveryBenchmarkHours(level, goal);
  const consecutiveOverlaps: string[] = [];

  for (let i = 0; i < days.length; i++) {
    const cur = days[i];
    const next = days[(i + 1) % days.length];
    const curIdx = WEEKDAY_ORDER.indexOf(cur.jour);
    const nextIdx = WEEKDAY_ORDER.indexOf(next.jour);
    const gapDays = (nextIdx - curIdx + 7) % 7;
    const gapHours = (gapDays === 0 ? 7 : gapDays) * 24;

    if (gapHours >= benchmarkH) continue;

    // Check heavy overlap on major primary muscles (>= 3 sets each on same primary muscle)
    const heavyMuscles = (day: GeneratedDayPlan) => {
      const counts = new Map<string, number>();
      for (const ex of day.exercices) {
        for (const m of ex.musclesPrincipaux) {
          if (['Abdominaux', 'Mollets', 'Avant-bras', 'Cardio'].includes(m)) continue;
          counts.set(m, (counts.get(m) ?? 0) + ex.nombreSeries);
        }
      }
      return counts;
    };

    const mCur = heavyMuscles(cur);
    const mNext = heavyMuscles(next);
    const overlapping = Array.from(mCur.keys()).filter(
      (m) => (mCur.get(m) ?? 0) >= 3 && (mNext.get(m) ?? 0) >= 3,
    );

    if (overlapping.length > 0) {
      consecutiveOverlaps.push(`${cur.jour}→${next.jour} (${overlapping.join(', ')})`);
    }
  }

  if (consecutiveOverlaps.length === 0) return null;
  return `Récupération adaptable : ${consecutiveOverlaps.join(' ; ')} s’enchaînent à ~24h (repère habituel ~${benchmarkH}h). Réduis les charges ou espace les séances si la fatigue locale persiste.`;
}

function buildOptionForStrategy(
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
  profile: UserProfile,
  salle: Salle | null,
  preferences: UserPreferences,
  learning: DurationLearningState | undefined,
): GeneratedProgrammeOption {
  const effectiveMateriels = salle ? new Set(getSalleEffectiveMateriels(salle)) : null;
  const avoidedSet = new Set(profile.exercicesEvitesIds);
  const favSet = new Set(profile.exercicesFavorisIds);
  const priorityOrder = profile.prioritesMusculaires;
  const priorityWeightMap = new Map<string, number>();
  priorityOrder.forEach((m, idx) => {
    priorityWeightMap.set(m, idx === 0 ? 3 : idx === 1 ? 2 : 1);
  });

  const preferredEquipSet = new Set(profile.materielsPreferes ?? []);
  const avoidedEquipSet = new Set(profile.materielsEvites ?? []);
  const validatedCautionSet = getValidatedCautionSet(profile);

  // Strict catalog filtering: gym + limitations (NEVER bypassed!) + user exclusions
  const safePool = EXERCICES_CATALOG.filter((ex) => {
    if (!isStrengthCandidate(ex)) return false;
    if (avoidedSet.has(ex.id)) return false;
    if (effectiveMateriels && !canPerformExerciseInSalle(ex, effectiveMateriels)) return false;
    if (avoidedEquipSet.has(getExercisePreferenceCategory(ex))) return false;
    if (!isExerciseCompatibleForAutoGeneration(ex, profile.limitations, validatedCautionSet)) {
      return false;
    }
    return true;
  });

  // Fallback ONLY relaxes avoided equipment preference if pool < 6; NEVER bypasses gym or physical limitations
  const workingPool =
    safePool.length >= 6
      ? safePool
      : EXERCICES_CATALOG.filter((ex) => {
          if (!isStrengthCandidate(ex)) return false;
          if (avoidedSet.has(ex.id)) return false;
          if (effectiveMateriels && !canPerformExerciseInSalle(ex, effectiveMateriels)) return false;
          if (!isExerciseCompatibleForAutoGeneration(ex, profile.limitations, validatedCautionSet)) {
            return false;
          }
          return true;
        });

  // Caution exercises in gym (informative notice only — never selected automatically unless individually validated)
  const cautionGymPool = EXERCICES_CATALOG.filter((ex) => {
    if (!isStrengthCandidate(ex)) return false;
    if (avoidedSet.has(ex.id)) return false;
    if (effectiveMateriels && !canPerformExerciseInSalle(ex, effectiveMateriels)) return false;
    return assessExerciseSafety(ex, profile.limitations).verdict === 'prudence';
  });

  const orderedGoals = resolveOrderedGoals(profile);
  const primaryGoal = orderedGoals[0] ?? 'remise_en_forme';
  const secondaryGoal = orderedGoals[1] ?? null;

  const prescription = getGoalPrescription(orderedGoals, profile.niveau, strategie);
  const transitions = getEffectiveTransitionSettings(salle, preferences);
  const durationOptions = { learning, salle };

  const blueprints = getStrategyBlueprints(
    strategie,
    profile.seancesParSemaine,
    primaryGoal,
    priorityOrder,
    profile.niveau,
    profile.dureeMaxSeanceMin,
    transitions,
  );
  const assignedDays = assignTrainingDays(blueprints.length, profile.joursDisponibles);
  const dayHubs =
    strategie === 'optimise'
      ? selectDayEquipmentHubs(blueprints.length, workingPool, transitions)
      : [];

  const usedAcrossWeek = new Map<number, number>();
  const usedFamiliesAcrossWeek = new Map<string, number>();

  const avertissements: string[] = [];
  if (safePool.length < 6 && workingPool.length > safePool.length) {
    avertissements.push(
      'Tes préférences de matériel à éviter ont été assouplies pour préserver le choix, sans jamais contourner tes limitations physiques.',
    );
  }
  const uncoveredMap = new Map<string, UncoveredMuscleNotice>();

  const recordUncoveredSlot = (slot: SlotRequirement) => {
    const groupKey =
      slot.preferredMuscles && slot.preferredMuscles.length > 0
        ? slot.preferredMuscles.join(' / ')
        : slot.categories.join(' / ');
    if (uncoveredMap.has(groupKey)) return;

    const cautionCount = cautionGymPool.filter((ex) => {
      if (!slot.categories.includes(ex.categorie ?? '')) return false;
      if (slot.preferredMuscles && slot.preferredMuscles.length > 0) {
        return ex.muscles.some((m) => slot.preferredMuscles!.includes(m.muscle));
      }
      return true;
    }).length;

    const limLabels = profile.limitations.map((l) => LIMITATION_LABELS[l]).join(', ');
    const reason =
      profile.limitations.length > 0
        ? cautionCount > 0
          ? `Aucun exercice classé « Compatible » automatiquement avec tes limitations (${limLabels}) et ton matériel. ${cautionCount} exercice(s) classé(s) « Prudence » restent accessibles après validation individuelle.`
          : `Aucun exercice compatible disponible avec tes limitations (${limLabels}) et le matériel de ta salle.`
        : `Aucun exercice disponible dans ta salle pour ce groupe musculaire.`;

    uncoveredMap.set(groupKey, {
      groupe: groupKey,
      raison: reason,
      prudenceDisponibles: cautionCount,
    });
  };

  const days: GeneratedDayPlan[] = blueprints.map((bp, dayIdx) => {
    const usedInDay = new Set<number>();
    const familiesInDay = new Set<string>();
    const chosenItems: GeneratedExercisePlan[] = [];
    const dayCategoriesInUse = new Set<TransitionCategory>();
    const targetHubs = dayHubs[dayIdx] ?? [];

    for (let slotIdx = 0; slotIdx < bp.slots.length; slotIdx++) {
      const slot = bp.slots[slotIdx];

      // Step A: strictly match requested category
      let candidates = workingPool.filter(
        (ex) => !usedInDay.has(ex.id) && slot.categories.includes(ex.categorie ?? ''),
      );

      // Step B: refine by preferredMuscles if specified (must stay inside requested group)
      if (slot.preferredMuscles && slot.preferredMuscles.length > 0) {
        const matchingMuscle = candidates.filter((ex) =>
          ex.muscles.some(
            (m) => m.role === 'principal' && slot.preferredMuscles!.includes(m.muscle),
          ),
        );
        if (matchingMuscle.length > 0) {
          candidates = matchingMuscle;
        }
      }

      // Step C: exclude pure lumbar/shrug accessories from main pulling Dos slots unless no pulling row/pulldown exists
      if (
        slot.categories.includes('Dos') &&
        slot.patterns &&
        !slot.patterns.includes('back_lumbar') &&
        !slot.patterns.includes('back_shrug')
      ) {
        const truePulls = candidates.filter((ex) => {
          const p = classifyMovementPattern(ex);
          return p !== 'back_lumbar' && p !== 'back_shrug';
        });
        if (truePulls.length > 0) {
          candidates = truePulls;
        }
      }

      // Step D: match requested biomechanical movement pattern (with safe fallback inside SAME category)
      if (slot.patterns && slot.patterns.length > 0 && candidates.length > 0) {
        const patternMatches = candidates.filter((ex) =>
          slot.patterns!.includes(classifyMovementPattern(ex)),
        );
        if (patternMatches.length > 0) {
          candidates = patternMatches;
        }
      }

      if (candidates.length === 0) {
        // NEVER invent a substitute from an unrelated muscle group or bypass safety limitations!
        recordUncoveredSlot(slot);
        continue;
      }

      // Step E: eliminate same-day movement family redundancy whenever alternatives exist
      const nonRedundantInDay = candidates.filter(
        (ex) => !familiesInDay.has(getExerciseMovementFamily(ex)),
      );
      if (nonRedundantInDay.length > 0) {
        candidates = nonRedundantInDay;
      }

      const cleanCandidates = candidates.filter((ex) => !isNonStandardCatalogExercise(ex));
      if (cleanCandidates.length > 0) {
        candidates = cleanCandidates;
      }

      candidates.sort((a, b) => {
        const scoreItem = (ex: ExerciceCatalogItem): number => {
          let s = 0;
          const pattern = classifyMovementPattern(ex);
          const family = getExerciseMovementFamily(ex, pattern);
          const eqCat = getTransitionCategory(ex.materiel);
          const compound = isCompoundCatalogItem(ex);

          if (favSet.has(ex.id)) s += 55;
          if (preferredEquipSet.has(getExercisePreferenceCategory(ex))) s += 26;

          // Strong anti-repetition across days of the week
          s -= (usedAcrossWeek.get(ex.id) ?? 0) * 65;
          s -= (usedFamiliesAcrossWeek.get(family) ?? 0) * 18;

          if (slot.preferCompound && compound) s += 28;
          if (slot.preferIsolation && !compound) s += 22;
          if (STAPLE_LIFT_REGEX.test(ex.nom)) s += 24;
          if (isNonStandardCatalogExercise(ex)) s -= 40;
          if (
            !slot.categories.includes('Cuisses & Fessiers') &&
            UPPER_HYBRID_GIMMICK_REGEX.test(ex.nom)
          ) {
            s -= 50;
          }

          if (
            ex.materiel === 'Poulie' &&
            effectiveMateriels?.has('Corde (poulie)') &&
            /rope|corde/i.test(`${ex.nom} ${(ex.instructionsFr ?? []).join(' ')}`)
          ) {
            s += 12;
          }

          // Strategy-specific genuine differentiation in exercise selection
          if (strategie === 'equilibre') {
            // Favor balanced staple equipment (mix free weights + cables/machines across slots)
            if (eqCat === 'barres' || eqCat === 'halteres') s += 10;
            if (eqCat === 'poulies' && slot.preferIsolation) s += 12;
          } else if (strategie === 'optimise') {
            // Strongly favor day's target equipment hub & already-used station on the day
            const hubIdx = targetHubs.indexOf(eqCat);
            if (hubIdx === 0) s += 52;
            else if (hubIdx === 1) s += 30;
            if (dayCategoriesInUse.has(eqCat)) s += 34;

            // Penalize slow equipment setup according to user's real transition settings
            const setupSec = getSetupSecondsForCategory(eqCat, transitions);
            s -= Math.round(setupSec / 18);

            // Favor multi-joint compound return per station
            if (compound) s += 14;
          } else if (strategie === 'objectif') {
            // Tailor exercise type specifically to primary goal
            if (primaryGoal === 'force') {
              if (eqCat === 'barres') s += 38;
              else if (eqCat === 'halteres') s += 20;
              else if (eqCat === 'machines') s += 8;
              if (compound) s += 22;
            } else if (primaryGoal === 'prise_masse') {
              if (eqCat === 'poulies' || eqCat === 'machines') s += 16;
              if (eqCat === 'halteres') s += 14;
            } else if (primaryGoal === 'perte_graisse') {
              if (!slot.categories.includes('Bras')) {
                if (compound) s += 26;
                if (ex.muscles.length >= 3) s += 12;
              }
              if (eqCat === 'corps' || eqCat === 'halteres') s += 14;
            } else if (primaryGoal === 'endurance') {
              if (eqCat === 'corps' || eqCat === 'poulies' || eqCat === 'halteres') s += 18;
              if (ex.materiel === 'Barre' && compound) s -= 6;
            } else if (primaryGoal === 'remise_en_forme') {
              if (eqCat === 'machines' || eqCat === 'halteres' || eqCat === 'corps') s += 16;
            }

            // Priority muscle order weighting
            let prioScore = 0;
            for (const m of ex.muscles) {
              const w = priorityWeightMap.get(m.muscle) ?? 0;
              if (w > 0) prioScore = Math.max(prioScore, w * (m.role === 'principal' ? 14 : 6));
            }
            if (priorityWeightMap.has(ex.categorie ?? '')) {
              prioScore = Math.max(prioScore, (priorityWeightMap.get(ex.categorie!) ?? 0) * 14);
            }
            s += prioScore;
          }

          // Deterministic day/slot variety tie-breaker
          s += ((ex.id + dayIdx * 19 + slotIdx * 11) % 9) * 0.4;
          return s;
        };
        return scoreItem(b) - scoreItem(a);
      });

      const picked = candidates[0];
      const pickedPattern = classifyMovementPattern(picked);
      const pickedFamily = getExerciseMovementFamily(picked, pickedPattern);
      const pickedCompound = isCompoundCatalogItem(picked);

      usedInDay.add(picked.id);
      familiesInDay.add(pickedFamily);
      usedAcrossWeek.set(picked.id, (usedAcrossWeek.get(picked.id) ?? 0) + 1);
      usedFamiliesAcrossWeek.set(
        pickedFamily,
        (usedFamiliesAcrossWeek.get(pickedFamily) ?? 0) + 1,
      );
      dayCategoriesInUse.add(getTransitionCategory(picked.materiel));

      let sets = Math.max(2, Math.round(prescription.baseSets * (slot.setRatio ?? 1)));
      let repsMin = prescription.repsMin;
      let repsMax = prescription.repsMax;

      // Differential rep calibration for primary vs secondary goals & compound vs isolation
      if (primaryGoal === 'force') {
        if (pickedCompound) {
          repsMin = strategie === 'objectif' ? 3 : 4;
          repsMax = 6;
        } else {
          // If secondary goal is endurance/perte_graisse/prise_masse, accessories reflect it gently
          if (secondaryGoal === 'perte_graisse' || secondaryGoal === 'endurance') {
            repsMin = 10;
            repsMax = 14;
          } else {
            repsMin = 6;
            repsMax = 10;
          }
        }
      } else if (primaryGoal === 'prise_masse') {
        if (pickedCompound) {
          repsMin = 6;
          repsMax = 10;
        } else {
          repsMin = 10;
          repsMax = 14;
        }
      }

      if (strategie === 'objectif') {
        const prioWeight = Math.max(
          priorityWeightMap.get(picked.categorie ?? '') ?? 0,
          ...picked.muscles
            .filter((m) => m.role === 'principal')
            .map((m) => priorityWeightMap.get(m.muscle) ?? 0),
        );
        if (prioWeight >= 2 && sets <= prescription.baseSets) {
          sets = Math.min(4, sets + 1);
        }
      }

      if (picked.categorie === 'Cardio') {
        sets = primaryGoal === 'perte_graisse' || primaryGoal === 'endurance' ? 3 : 2;
        repsMin = 10;
        repsMax = 20;
      }

      chosenItems.push({
        exerciceId: picked.id,
        ordre: chosenItems.length + 1,
        nombreSeries: sets,
        repetitionsMin: repsMin,
        repetitionsMax: repsMax,
        nom: picked.nom,
        materiel: picked.materiel,
        categorie: picked.categorie ?? 'Général',
        musclesPrincipaux: picked.muscles
          .filter((m) => m.role === 'principal')
          .map((m) => m.muscle),
      });
    }

    // For 'optimise': group exercises consecutively by equipment station to cut transition times
    let orderedItems = [...chosenItems];
    if (strategie === 'optimise' && orderedItems.length > 2) {
      const catCounts = new Map<TransitionCategory, number>();
      for (const item of orderedItems) {
        const cat = getTransitionCategory(item.materiel);
        catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
      }
      const firstCat = getTransitionCategory(orderedItems[0].materiel);
      orderedItems.sort((a, b) => {
        const catA = getTransitionCategory(a.materiel);
        const catB = getTransitionCategory(b.materiel);
        if (catA === catB) return a.ordre - b.ordre;
        if (catA === firstCat) return -1;
        if (catB === firstCat) return 1;
        return (catCounts.get(catB) ?? 0) - (catCounts.get(catA) ?? 0);
      });
      orderedItems = orderedItems.map((it, idx) => ({ ...it, ordre: idx + 1 }));
    }

    const adapterInputs: AdaptableExerciseInput[] = orderedItems.map((it) => {
      const full = EXERCICES_BY_ID.get(it.exerciceId);
      return {
        exerciceId: it.exerciceId,
        nom: it.nom,
        materiel: it.materiel,
        ordre: it.ordre,
        nombreSeries: it.nombreSeries,
        repetitionsMin: it.repetitionsMin,
        repetitionsMax: it.repetitionsMax,
        muscles: full ? full.muscles : [],
      };
    });

    const fitted = adaptWorkoutToDuration(
      adapterInputs,
      profile.dureeMaxSeanceMin,
      prescription.restSec,
      transitions,
      durationOptions,
    );

    const finalExercises: GeneratedExercisePlan[] = fitted.exercices.map((fx, idx) => {
      const original = orderedItems.find((o) => o.exerciceId === fx.exerciceId);
      return {
        exerciceId: fx.exerciceId,
        ordre: idx + 1,
        nombreSeries: fx.nombreSeries,
        repetitionsMin: fx.repetitionsMin,
        repetitionsMax: fx.repetitionsMax,
        nom: fx.nom,
        materiel: fx.materiel,
        categorie: original?.categorie ?? 'Général',
        musclesPrincipaux:
          original?.musclesPrincipaux ??
          fx.muscles.filter((m) => m.role === 'principal').map((m) => m.muscle),
      };
    });

    const finalBreakdown = estimateWorkoutBreakdown(
      finalExercises.map((fe) => ({
        ...fe,
        muscles: EXERCICES_BY_ID.get(fe.exerciceId)?.muscles ?? [],
      })),
      fitted.dureeReposSec,
      transitions,
      durationOptions,
    );

    const groupesMusculaires = Array.from(
      new Set(
        finalExercises.flatMap((fe) =>
          fe.musclesPrincipaux.length > 0 ? fe.musclesPrincipaux : [fe.categorie],
        ),
      ),
    );

    const materielsRequis = Array.from(
      new Set(finalExercises.map((fe) => fe.materiel).filter(Boolean)),
    );

    return {
      id: `${strategie}-${dayIdx + 1}`,
      nom: bp.nom,
      jour: assignedDays[dayIdx] ?? WEEKDAY_ORDER[dayIdx % 7],
      groupesMusculaires,
      reposSec: fitted.dureeReposSec,
      dureeEstimeeMin:
        finalExercises.length === 0
          ? 0
          : Math.max(15, Math.round(finalBreakdown.totalSec / 60)),
      dureeMaterielMin: Math.round(finalBreakdown.setupSecTotal / 60),
      materielsRequis,
      exercices: finalExercises,
    };
  });

  // Compute weekly volume by primary muscle
  const muscleVolumes = new Map<string, number>();
  for (const day of days) {
    for (const ex of day.exercices) {
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      const principals =
        cat?.muscles.filter((m) => m.role === 'principal').map((m) => m.muscle) ??
        ex.musclesPrincipaux;
      const targets = principals.length > 0 ? principals : [ex.categorie];
      for (const m of targets) {
        muscleVolumes.set(m, (muscleVolumes.get(m) ?? 0) + ex.nombreSeries);
      }
    }
  }

  const volumeHebdoParMuscle: MuscleVolumeSummary[] = Array.from(muscleVolumes.entries())
    .map(([muscle, series]) => ({ muscle, series }))
    .sort((a, b) => b.series - a.series);

  // Audit Push/Pull balance and recovery across week
  const equilibrePousseeTirage = computePushPullSummary(days);
  if (
    !equilibrePousseeTirage.equilibre &&
    (equilibrePousseeTirage.pousseeSeries > 0 || equilibrePousseeTirage.tirageSeries > 0)
  ) {
    avertissements.push(
      `Équilibre poussée/tirage asymétrique (${equilibrePousseeTirage.pousseeSeries} séries poussée vs ${equilibrePousseeTirage.tirageSeries} séries tirage), dû aux contraintes de matériel, de limitations ou de priorités ciblées.`,
    );
  }

  const recoveryWarning = auditRecoveryAcrossWeek(days, profile.niveau, primaryGoal);
  if (recoveryWarning) {
    avertissements.push(recoveryWarning);
  }

  const musclesLimites = Array.from(uncoveredMap.values());
  if (musclesLimites.length > 0) {
    avertissements.push(
      `Groupes musculaires non couverts ou incomplets par sécurité/matériel : ${musclesLimites.map((m) => m.groupe).join(', ')}.`,
    );
  }

  const emptyDaysCount = days.filter((d) => d.exercices.length === 0).length;
  if (emptyDaysCount > 0) {
    avertissements.push(
      `${emptyDaysCount} séance(s) prévue(s) n’ont pas assez d’exercices strictement compatibles sans contourner tes limitations.`,
    );
  }

  const avgDuration = Math.round(
    days.reduce((sum, d) => sum + d.dureeEstimeeMin, 0) / Math.max(1, days.length),
  );
  const changementsMaterielTotal = countEquipmentSwitches(days);

  const secondaryNote =
    secondaryGoal !== null
      ? ` + objectif secondaire ${labelForGoal(secondaryGoal)}`
      : '';

  const metaByStrat: Record<
    Exclude<ProgrammeStrategie, 'manuel'>,
    { titre: string; sousTitre: string; description: string; rationale: string }
  > = {
    equilibre: {
      titre: 'Programme 1 · Équilibré',
      sousTitre: `Harmonieux · ${labelForGoal(primaryGoal)}`,
      description:
        'Répartition symétrique poussée/tirage et chaîne antérieure/postérieure, sans doublon de mouvement dans une même séance.',
      rationale: `Calibré sur ${labelForGoal(primaryGoal)}${secondaryNote} (${profile.niveau}, ${days.length} séance(s)/sem., ratio poussée/tirage ${equilibrePousseeTirage.pousseeSeries}:${equilibrePousseeTirage.tirageSeries}).`,
    },
    optimise: {
      titre: 'Programme 2 · Optimisé',
      sousTitre: 'Pôles matériel groupés & transitions réduites',
      description:
        'Sélectionne des polyarticulaires haut rendement autour de 1 à 2 postes matériel par séance pour réduire les installations.',
      rationale: `${changementsMaterielTotal} changement(s) de poste matériel sur la semaine${salle ? ` dans « ${salle.nom} »` : ''}, calibré sous ${profile.dureeMaxSeanceMin} min.`,
    },
    objectif: {
      titre: 'Programme 3 · Orienté objectif',
      sousTitre: `Priorité ${labelForGoal(primaryGoal)}`,
      description:
        'Adapte la structure des séances, la sélection des mouvements, le volume et les plages de répétitions sur ton objectif n°1 et tes zones prioritaires.',
      rationale:
        priorityOrder.length > 0
          ? `Priorités dans l’ordre : ${priorityOrder.join(' > ')} · Objectif ${labelForGoal(primaryGoal)} (${prescription.repsMin}–${prescription.repsMax} reps).`
          : `Structuré pour ${labelForGoal(primaryGoal)} (${prescription.repsMin}–${prescription.repsMax} reps, repos ${prescription.restSec}s).`,
    },
  };

  return {
    strategie,
    ...metaByStrat[strategie],
    reposSec: prescription.restSec,
    dureeMoyenneMin: avgDuration,
    salleId: salle ? salle.id : null,
    salleNom: salle ? salle.nom : 'Tout matériel',
    days,
    volumeHebdoParMuscle,
    avertissements,
    ...(musclesLimites.length > 0 ? { musclesLimites } : {}),
    mentionNonMedicale: NON_MEDICAL_SAFETY_DISCLAIMER,
    equilibrePousseeTirage,
    objectifsUtilises: orderedGoals,
    changementsMaterielTotal,
  };
}

function labelForGoal(goal: FitnessGoal): string {
  switch (goal) {
    case 'prise_masse':
      return 'Prise de masse';
    case 'force':
      return 'Force maximale';
    case 'perte_graisse':
      return 'Perte de graisse';
    case 'remise_en_forme':
      return 'Remise en forme';
    case 'endurance':
      return 'Endurance musculaire';
  }
}

export function generateThreeProgrammes(
  profile: UserProfile,
  salles: Salle[],
  preferences: UserPreferences,
  learning?: DurationLearningState,
): GeneratedProgrammeOption[] {
  const salle =
    profile.sallePrefereeId !== null
      ? salles.find((s) => s.id === profile.sallePrefereeId) ?? null
      : null;

  return [
    buildOptionForStrategy('equilibre', profile, salle, preferences, learning),
    buildOptionForStrategy('optimise', profile, salle, preferences, learning),
    buildOptionForStrategy('objectif', profile, salle, preferences, learning),
  ];
}

export interface SimilarReplacementParams {
  excludeIds?: ReadonlySet<number>;
  salle?: Salle | null;
  limitations?: PhysicalLimitation[];
  validatedCautionIds?: ReadonlySet<number>;
  materielsPreferes?: EquipmentPreferenceCategory[];
  materielsEvites?: EquipmentPreferenceCategory[];
}

export interface CautionReplacementItem {
  exercise: ExerciceCatalogItem;
  report: ExerciseSafetyReport;
}

export interface SimilarReplacementsResult {
  compatible: ExerciceCatalogItem[];
  caution: CautionReplacementItem[];
}

export function getSimilarExerciseReplacementsWithSafety(
  exId: number,
  params: SimilarReplacementParams = {},
  limit = 8,
): SimilarReplacementsResult {
  const target = EXERCICES_BY_ID.get(exId);
  if (!target) return { compatible: [], caution: [] };

  const effectiveMateriels = params.salle
    ? new Set(getSalleEffectiveMateriels(params.salle))
    : null;
  const limitations = params.limitations ?? [];
  const preferredEquipSet = new Set(params.materielsPreferes ?? []);
  const avoidedEquipSet = new Set(params.materielsEvites ?? []);
  const primaryMuscles = new Set(
    target.muscles.filter((m) => m.role === 'principal').map((m) => m.muscle),
  );
  const targetCompound = isCompoundCatalogItem(target);

  const baseCandidates = EXERCICES_CATALOG.filter((cand) => {
    if (cand.id === exId) return false;
    if (params.excludeIds?.has(cand.id)) return false;
    if (!isStrengthCandidate(cand)) return false;
    if (effectiveMateriels && !canPerformExerciseInSalle(cand, effectiveMateriels)) {
      return false;
    }
    const sameCategory = cand.categorie === target.categorie;
    const sharesPrimary = cand.muscles.some(
      (m) => m.role === 'principal' && primaryMuscles.has(m.muscle),
    );
    return sameCategory || sharesPrimary;
  });

  const scoreCandidate = (cand: ExerciceCatalogItem): number => {
    let s = 0;
    const primaryOverlap = cand.muscles.filter(
      (m) => m.role === 'principal' && primaryMuscles.has(m.muscle),
    ).length;
    s += primaryOverlap * 28;
    if (cand.categorie === target.categorie) s += 16;
    if (!isNonStandardCatalogExercise(cand)) s += 45;
    if (STAPLE_LIFT_REGEX.test(cand.nom)) s += 20;
    if (isCompoundCatalogItem(cand) === targetCompound) s += 12;
    if (cand.materiel === target.materiel) s += 10;
    if (preferredEquipSet.has(getExercisePreferenceCategory(cand))) s += 14;
    if (avoidedEquipSet.has(getExercisePreferenceCategory(cand))) s -= 40;
    if (
      target.categorie !== 'Cuisses & Fessiers' &&
      UPPER_HYBRID_GIMMICK_REGEX.test(cand.nom)
    ) {
      s -= 35;
    }
    return s;
  };

  const rankPool = (pool: ExerciceCatalogItem[]): ExerciceCatalogItem[] => {
    const clean = pool.filter((c) => !isNonStandardCatalogExercise(c));
    const afterStd = clean.length >= 3 ? clean : pool;
    const nonAvoided = afterStd.filter(
      (c) => !avoidedEquipSet.has(getExercisePreferenceCategory(c)),
    );
    const working = nonAvoided.length > 0 ? nonAvoided : afterStd;
    return [...working].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  };

  const compatiblePool: ExerciceCatalogItem[] = [];
  const cautionPool: CautionReplacementItem[] = [];

  for (const cand of baseCandidates) {
    const report = assessExerciseSafety(cand, limitations);
    if (report.verdict === 'incompatible') continue;
    if (
      report.verdict === 'compatible' ||
      params.validatedCautionIds?.has(cand.id)
    ) {
      compatiblePool.push(cand);
    } else {
      cautionPool.push({ exercise: cand, report });
    }
  }

  const rankedCompatible = rankPool(compatiblePool).slice(0, limit);
  const rankedCautionExercises = rankPool(cautionPool.map((c) => c.exercise));
  const reportById = new Map(cautionPool.map((c) => [c.exercise.id, c.report]));
  const remainingSlots = Math.max(2, limit - rankedCompatible.length);

  const rankedCaution: CautionReplacementItem[] = rankedCautionExercises
    .slice(0, remainingSlots)
    .map((exercise) => ({
      exercise,
      report: reportById.get(exercise.id)!,
    }));

  return { compatible: rankedCompatible, caution: rankedCaution };
}

export function getSimilarExerciseReplacements(
  exId: number,
  params: SimilarReplacementParams = {},
  limit = 8,
): ExerciceCatalogItem[] {
  return getSimilarExerciseReplacementsWithSafety(exId, params, limit).compatible;
}

export function replaceExerciseInGeneratedOption(
  option: GeneratedProgrammeOption,
  dayId: string,
  oldExerciceId: number,
  newExercise: ExerciceCatalogItem,
  salles: Salle[],
  preferences: UserPreferences,
  learning?: DurationLearningState,
): GeneratedProgrammeOption {
  const salle =
    option.salleId !== null
      ? salles.find((s) => s.id === option.salleId) ?? null
      : null;
  const transitions = getEffectiveTransitionSettings(salle, preferences);
  const durationOptions = { learning, salle };

  const nextDays = option.days.map((day) => {
    if (day.id !== dayId) return day;
    const nextExercises = day.exercices.map((ex) => {
      if (ex.exerciceId !== oldExerciceId) return ex;
      return {
        ...ex,
        exerciceId: newExercise.id,
        nom: newExercise.nom,
        materiel: newExercise.materiel,
        categorie: newExercise.categorie ?? 'Général',
        musclesPrincipaux: newExercise.muscles
          .filter((m) => m.role === 'principal')
          .map((m) => m.muscle),
      };
    });

    const breakdown = estimateWorkoutBreakdown(
      nextExercises.map((fe) => ({
        ...fe,
        muscles: EXERCICES_BY_ID.get(fe.exerciceId)?.muscles ?? [],
      })),
      day.reposSec,
      transitions,
      durationOptions,
    );

    const groupesMusculaires = Array.from(
      new Set(
        nextExercises.flatMap((fe) =>
          fe.musclesPrincipaux.length > 0 ? fe.musclesPrincipaux : [fe.categorie],
        ),
      ),
    );
    const materielsRequis = Array.from(
      new Set(nextExercises.map((fe) => fe.materiel).filter(Boolean)),
    );

    return {
      ...day,
      groupesMusculaires,
      materielsRequis,
      dureeEstimeeMin:
        nextExercises.length === 0
          ? 0
          : Math.max(15, Math.round(breakdown.totalSec / 60)),
      dureeMaterielMin: Math.round(breakdown.setupSecTotal / 60),
      exercices: nextExercises,
    };
  });

  const muscleVolumes = new Map<string, number>();
  for (const day of nextDays) {
    for (const ex of day.exercices) {
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      const principals =
        cat?.muscles.filter((m) => m.role === 'principal').map((m) => m.muscle) ??
        ex.musclesPrincipaux;
      const targets = principals.length > 0 ? principals : [ex.categorie];
      for (const m of targets) {
        muscleVolumes.set(m, (muscleVolumes.get(m) ?? 0) + ex.nombreSeries);
      }
    }
  }

  const volumeHebdoParMuscle: MuscleVolumeSummary[] = Array.from(muscleVolumes.entries())
    .map(([muscle, series]) => ({ muscle, series }))
    .sort((a, b) => b.series - a.series);

  const dureeMoyenneMin = Math.round(
    nextDays.reduce((sum, d) => sum + d.dureeEstimeeMin, 0) / Math.max(1, nextDays.length),
  );

  return {
    ...option,
    days: nextDays,
    volumeHebdoParMuscle,
    dureeMoyenneMin,
    equilibrePousseeTirage: computePushPullSummary(nextDays),
    changementsMaterielTotal: countEquipmentSwitches(nextDays),
  };
}
