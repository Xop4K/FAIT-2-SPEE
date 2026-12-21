import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getExercisePreferenceCategory,
  getSalleEffectiveMateriels,
  isCompoundExerciseItem,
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
  getExerciseTransitionCategory,
  getSetupSecondsForCategory,
  getTransitionCategory,
  type AdaptableExerciseInput,
} from './workoutAdapter';

import {
  computeWeeklyMuscleVolumes,
  type MovementVolumeContext,
  type MuscleVolumeSummary,
  type VolumeExerciseInput,
} from './volumeCalculator';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
  getMuscleVolumeProgress,
  type WeeklyVolumeTargetsPlan,
} from './volumeTargets';

export type { MuscleVolumeSummary };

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
  | 'loaded_carry'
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

const STRETCH_OR_RECOVERY_REGEX =
  /\b(stretch|étirement|etirement|foam roll|rouleau|mobility|échauffement|boxing|boxe|punch|yoga pose|pose|sequence|toe touch|ankle circles|wrist circles|with towel|throw down|prone hamstring|upward facing dog)\b/i;

const STAPLE_LIFT_REGEX =
  /\b(bench press|développé couché|incline.*press|développé incliné|lat pulldown|tirage vertical|seated row|tirage horizontal|barbell row|dumbbell row|squat|leg press|leg extension|leg curl|romanian deadlift|stiff[- ]?leg.*deadlift|straight[- ]?leg.*deadlift|lunge|fente|shoulder press|military press|développé militaire|lateral raise|élévation latérale|biceps? curl|hammer curl|triceps? pushdown|pushdown|overhead.*extension|calf raise|plank|crunch|gainage)\b/i;

const GLUTE_BRIDGE_OR_THRUST_REGEX = /\b(hip thrust|glute bridge)\b/i;

function getQuadSubPattern(ex: Pick<ExerciceCatalogItem, 'nom'>): string {
  const n = ex.nom.toLowerCase();
  if (/\bstep[- ]?up\b/.test(n)) return 'step_up';
  if (/\bsplit squat\b|\bbulgarian\b/.test(n)) return 'split_squat';
  if (/\blunge\b|\bfente\b/.test(n)) return 'lunge';
  return 'squat';
}

const UPPER_HYBRID_GIMMICK_REGEX =
  /\b(lunge|squat|squatting|step up|thruster|bowling motion|leg raised|stork stance|arm blaster|waiter|clean and jerk|snatch|curl and press|curl to .* press|behind head|guillotine|spell caster)\b/i;

const OLYMPIC_COMPLEX_LIFT_REGEX =
  /\b(power clean|hang clean|clean and jerk|snatch|split clean|muscle clean)\b/i;

const LOW_RESISTANCE_BW_REGRESSION_REGEX =
  /\b(push-up \(wall\)|against wall|kneeling push-up|bent knees|march sit \(wall\)|incline.*push[- ]?up)\b/i;

const MAJOR_BODYWEIGHT_COMPOUND_REGEX =
  /\b(pull[- ]?up|chin[- ]?up|muscle[- ]?up|chest dip|parallel.*dip|push[- ]?up|push up)\b/i;

const HIGH_SKILL_CALISTHENICS_REGEX =
  /\b(korean dip|muscle[- ]?up|kipping|planche|front lever|back lever|iron cross|human flag|one (arm|hand) (push|pull|chin)|single arm push|clap push|drop push|superman push|archer|handstand|elevator|skin the cat|maltese|stalder|isometric chest squeeze|isometric wipers|push and pull)\b/i;

const MOBILITY_WARMUP_QUAD_REGEX = /\bsquat to overhead reach\b/i;

const LOW_QUALITY_BW_ROW_REGEX = /\b(elbow lift|reverse push[- ]?up|standing archer)\b/i;

// Biomechanically demanding movements for beginners (verified against instructionsFr):
// multi-phase weighted/impact burpees, unsupported pistol / one-leg squats (front leg extended),
// single-leg plyometric landings, axial/lever good mornings, powerlifting JM bench presses,
// and reverse-grip decline barbell bench presses.
const BEGINNER_UNSUITABLE_REGEX =
  /\b(burpee|pistol|single leg squat|one leg squat|box jump down with one leg stabilization|drop jump|good morning|jm bench press|reverse grip decline bench press)\b/i;

const LOADABLE_TRANSITION_CATEGORIES: ReadonlySet<TransitionCategory> = new Set([
  'barres',
  'halteres',
  'machines',
  'poulies',
]);

function isLoadableTransitionCategory(cat: TransitionCategory): boolean {
  return LOADABLE_TRANSITION_CATEGORIES.has(cat);
}

function isLoadedExerciseItem(ex: ExerciceCatalogItem): boolean {
  const eqCat = getExerciseTransitionCategory({ exerciceId: ex.id, materiel: ex.materiel });
  return isLoadableTransitionCategory(eqCat) || ex.materiel === 'Kettlebell' || ex.materiel === 'Lesté';
}

function isMajorBodyweightCompoundItem(ex: ExerciceCatalogItem): boolean {
  return (
    (ex.materiel === 'Poids du corps' || ex.materiel === 'Lesté') &&
    MAJOR_BODYWEIGHT_COMPOUND_REGEX.test(ex.nom) &&
    !LOW_RESISTANCE_BW_REGRESSION_REGEX.test(ex.nom) &&
    !/\b(reverse push-up|side push-up|scapula push-up|leg kick)\b/i.test(ex.nom)
  );
}

function isHorizontalPressMovement(
  ex: ExerciceCatalogItem,
  pattern: MovementPattern = classifyMovementPattern(ex),
  family: string = getExerciseMovementFamily(ex, pattern),
): boolean {
  return pattern === 'push_horizontal' && family !== 'pecs_fly';
}

const GOAL_HUB_SUITABILITY: Record<FitnessGoal, Record<TransitionCategory, number>> = {
  force: {
    barres: 58,
    halteres: 42,
    machines: 32,
    poulies: 16,
    corps: -22,
    elastiques: -44,
  },
  prise_masse: {
    halteres: 48,
    machines: 46,
    poulies: 42,
    barres: 40,
    corps: -16,
    elastiques: -36,
  },
  perte_graisse: {
    halteres: 42,
    machines: 34,
    poulies: 34,
    barres: 24,
    corps: 18,
    elastiques: 2,
  },
  endurance: {
    halteres: 36,
    poulies: 36,
    machines: 30,
    corps: 24,
    barres: 18,
    elastiques: 14,
  },
  remise_en_forme: {
    machines: 44,
    halteres: 40,
    poulies: 36,
    barres: 22,
    corps: 20,
    elastiques: 10,
  },
};

const SLOT_EQUIP_ALIGNMENT: Record<FitnessGoal, Record<TransitionCategory, number>> = {
  force: {
    barres: 28,
    halteres: 20,
    machines: 16,
    poulies: 8,
    corps: -32,
    elastiques: -52,
  },
  prise_masse: {
    halteres: 24,
    machines: 22,
    poulies: 20,
    barres: 18,
    corps: -24,
    elastiques: -46,
  },
  perte_graisse: {
    halteres: 18,
    machines: 14,
    poulies: 14,
    barres: 10,
    corps: 4,
    elastiques: -20,
  },
  endurance: {
    halteres: 16,
    poulies: 16,
    machines: 12,
    corps: 8,
    barres: 6,
    elastiques: -8,
  },
  remise_en_forme: {
    machines: 20,
    halteres: 18,
    poulies: 16,
    barres: 8,
    corps: 6,
    elastiques: -10,
  },
};

function getLevelHubModifier(
  cat: TransitionCategory,
  level: FitnessLevel,
  hasLoadableGear: boolean,
  primaryGoal: FitnessGoal,
): number {
  if (level === 'debutant') {
    const map: Record<TransitionCategory, number> = {
      machines: 14,
      halteres: 10,
      poulies: 8,
      barres: -6,
      corps: 6,
      elastiques: 4,
    };
    return map[cat];
  }
  if (level === 'avance') {
    const map: Record<TransitionCategory, number> = {
      barres: 14,
      halteres: 10,
      poulies: 8,
      machines: 6,
      corps:
        hasLoadableGear && (primaryGoal === 'force' || primaryGoal === 'prise_masse') ? -6 : 2,
      elastiques: -6,
    };
    return map[cat];
  }
  const map: Record<TransitionCategory, number> = {
    barres: 8,
    halteres: 8,
    machines: 6,
    poulies: 6,
    corps: 0,
    elastiques: 0,
  };
  return map[cat];
}

function getTransitionCategoryPreferenceMatch(
  cat: TransitionCategory,
  prefSet: ReadonlySet<EquipmentPreferenceCategory>,
): boolean {
  if (cat === 'barres') return prefSet.has('barres');
  if (cat === 'halteres') return prefSet.has('halteres');
  if (cat === 'poulies') return prefSet.has('poulies');
  if (cat === 'machines') return prefSet.has('machines');
  if (cat === 'elastiques') return prefSet.has('kettlebell_elastiques');
  return prefSet.has('poids_du_corps');
}

function getGoalHierarchyWeights(
  orderedGoals: FitnessGoal[],
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
): [number, number, number] {
  const count = Math.min(3, Math.max(1, orderedGoals.length));
  if (count === 1) return [1, 0, 0];
  if (count === 2) {
    if (strategie === 'objectif') return [0.8, 0.2, 0];
    if (strategie === 'optimise') return [0.74, 0.26, 0];
    return [0.7, 0.3, 0];
  }
  if (strategie === 'objectif') return [0.74, 0.18, 0.08];
  if (strategie === 'optimise') return [0.68, 0.22, 0.1];
  return [0.64, 0.24, 0.12];
}

function getSlotEquipmentGoalAlignment(
  cat: TransitionCategory,
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  strategie: Exclude<ProgrammeStrategie, 'manuel'> = 'optimise',
): number {
  const [w1, w2, w3] = getGoalHierarchyWeights(orderedGoals, strategie);
  const g1 = orderedGoals[0] ?? 'remise_en_forme';
  const g2 = orderedGoals[1];
  const g3 = orderedGoals[2];
  let score = SLOT_EQUIP_ALIGNMENT[g1][cat] * w1;
  if (g2 && w2 > 0) score += SLOT_EQUIP_ALIGNMENT[g2][cat] * w2;
  if (g3 && w3 > 0) score += SLOT_EQUIP_ALIGNMENT[g3][cat] * w3;

  if (level === 'debutant') {
    if (cat === 'machines') score += 6;
    else if (cat === 'halteres' || cat === 'poulies') score += 4;
    else if (cat === 'barres') score -= 4;
  } else if (level === 'avance') {
    if (cat === 'barres') score += 6;
    else if (cat === 'halteres') score += 4;
  }
  return Math.round(score);
}

const PRIORITY_CATEGORY_SET = new Set([
  'Pectoraux',
  'Dos',
  'Épaules',
  'Bras',
  'Biceps',
  'Triceps',
  'Cuisses & Fessiers',
  'Quadriceps',
  'Ischio-jambiers',
  'Fessiers',
  'Abdominaux',
  'Mollets',
]);

function getPriorityBaseCategory(priority: string): string {
  if (priority === 'Quadriceps' || priority === 'Ischio-jambiers' || priority === 'Fessiers') {
    return 'Cuisses & Fessiers';
  }
  if (priority === 'Biceps' || priority === 'Triceps') {
    return 'Bras';
  }
  return priority;
}

function slotMatchesPriority(slot: SlotRequirement, priority: string): boolean {
  if (priority === 'Quadriceps') {
    return (
      slot.categories.includes('Cuisses & Fessiers') &&
      (Boolean(slot.preferredMuscles?.includes('Quadriceps')) ||
        (Boolean(slot.patterns?.includes('quad_dominant')) &&
          !slot.preferredMuscles?.includes('Fessiers') &&
          !slot.preferredMuscles?.includes('Ischio-jambiers')))
    );
  }
  if (priority === 'Ischio-jambiers') {
    return (
      slot.categories.includes('Cuisses & Fessiers') &&
      (Boolean(slot.preferredMuscles?.includes('Ischio-jambiers')) ||
        (Boolean(slot.patterns?.includes('hinge_posterior')) &&
          !slot.preferredMuscles?.includes('Quadriceps') &&
          !slot.preferredMuscles?.includes('Fessiers')))
    );
  }
  if (priority === 'Fessiers') {
    return (
      slot.categories.includes('Cuisses & Fessiers') &&
      (Boolean(slot.preferredMuscles?.includes('Fessiers')) ||
        (Boolean(slot.patterns?.includes('glute_adduction')) &&
          !slot.preferredMuscles?.includes('Quadriceps') &&
          !slot.preferredMuscles?.includes('Ischio-jambiers')))
    );
  }
  if (priority === 'Biceps') {
    return (
      slot.categories.includes('Bras') &&
      (Boolean(slot.preferredMuscles?.includes('Biceps')) ||
        (Boolean(slot.patterns?.includes('biceps')) &&
          !slot.preferredMuscles?.includes('Triceps') &&
          !slot.patterns?.includes('triceps')))
    );
  }
  if (priority === 'Triceps') {
    return (
      slot.categories.includes('Bras') &&
      (Boolean(slot.preferredMuscles?.includes('Triceps')) ||
        (Boolean(slot.patterns?.includes('triceps')) &&
          !slot.preferredMuscles?.includes('Biceps') &&
          !slot.patterns?.includes('biceps')))
    );
  }
  return slot.categories.includes(priority);
}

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

export function isCompoundCatalogItem(ex: ExerciceCatalogItem): boolean {
  return isCompoundExerciseItem(ex);
}

/**
 * Classement biomécanique réutilisable pour l'ordre intra-séance :
 * - Tier 0 : polyarticulaires importants (hors Bras)
 * - Tier 1 : isolations, accessoires et catégorie Bras
 * - Tier 2 : Mollets et Abdominaux
 * - Tier 3 : Cardio
 */
export function getBiomechanicalOrderTier(
  item: Pick<GeneratedExercisePlan, 'exerciceId' | 'categorie'>,
): number {
  if (item.categorie === 'Cardio') return 3;
  if (item.categorie === 'Abdominaux' || item.categorie === 'Mollets') return 2;
  const catalogEx = EXERCICES_BY_ID.get(item.exerciceId);
  const isMainCompound =
    catalogEx !== undefined &&
    isCompoundCatalogItem(catalogEx) &&
    item.categorie !== 'Bras';
  return isMainCompound ? 0 : 1;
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
    if (
      /pullover/.test(name) ||
      /\bstraight[- ]?arm\b/.test(name) ||
      /\bcable incline pushdown\b/.test(name)
    ) {
      return 'back_pullover';
    }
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
    if (/\bhandstand push[- ]?up\b/.test(name)) return 'push_vertical';
    if (
      /(\bbench press\b|\bhammer press\b|\bfloor press\b|\bclose[- ]?grip\b.*\bpress\b|\btwisting bench press\b|\blying close-grip press\b|\breverse[- ]?grip press\b|\bpush-?up\b)/.test(
        name,
      ) &&
      !/\b(jm bench|skull|side push-up|lower arms|stalder)\b/.test(name)
    ) {
      return 'push_horizontal';
    }
    if (primary === 'Biceps') return 'biceps';
    if (primary === 'Triceps') return 'triceps';
    return /curl/.test(name) ? 'biceps' : 'triceps';
  }

  if (cat === 'Cuisses & Fessiers') {
    if (/\bfarmers?\s*walk\b/.test(name)) {
      return 'loaded_carry';
    }
    if (
      primary === 'Adducteurs' ||
      /adduct|abduct|clamshell|fire hydrant|side leg/.test(name)
    ) {
      return 'glute_adduction';
    }
    if (/\bsquat\b.*\(on knees\)|\bkneeling jump squat\b/.test(name)) {
      return 'hinge_posterior';
    }
    if (
      primary === 'Ischio-jambiers' ||
      /deadlift|rdl|romanian|stiff|good morning|leg curl|lying femoral|glute[- ]ham|hamstring|hip thrust|glute bridge|bridge|pull through|swing|kickback|donkey kick|hip extension|reverse hyper/.test(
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
      if (
        /leg (?:wide )?press/.test(name) ||
        (/hack squat|sled lying squat/.test(name) && ex.materiel !== 'Barre')
      ) {
        return 'quad_press';
      }
      if (
        /lunge|split squat|step-up|step up|bulgarian|single leg squat|one leg squat|pistol squat/.test(
          name,
        )
      ) {
        return 'quad_unilateral';
      }
      return 'quad_squat';
    case 'back_pullover':
      if (/\bstraight[- ]?arm\b|\bcable incline pushdown\b/.test(name)) {
        return 'back_straight_arm';
      }
      return 'back_pullover';
    case 'hinge_posterior':
      if (/leg curl|hamstring|lying femoral/.test(name)) return 'post_leg_curl';
      if (/hip thrust|glute bridge|bridge/.test(name)) return 'post_hip_thrust';
      if (/kickback|swing|pull through|hip extension|reverse hyper|\bsquat\b.*\(on knees\)|kneeling jump squat/.test(name)) {
        return 'post_glute_dynamic';
      }
      return 'post_deadlift_hinge';
    case 'biceps':
      if (/hammer|neutre/.test(name)) return 'biceps_hammer';
      if (/preacher|pupitre|scott/.test(name)) return 'biceps_preacher';
      if (/incline|inclin/.test(name)) return 'biceps_incline';
      if (/concentration/.test(name)) return 'biceps_concentration';
      if (/reverse|pronat/.test(name)) return 'biceps_reverse';
      return 'biceps_curl_base';
    case 'triceps':
      if (/overhead|french|nuque|incline tricep extension/.test(name)) return 'triceps_overhead';
      if (/pushdown/.test(name)) return 'triceps_pushdown';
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

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function strategyAnchorParams(
  goal: FitnessGoal,
  level: FitnessLevel,
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
): GoalParams {
  const p = baseGoalParams(goal, level);
  let repsMin = p.repsMin;
  let repsMax = p.repsMax;
  let restSec = p.restSec;

  if (strategie === 'optimise') {
    restSec = Math.max(45, Math.round((p.restSec - 10) / 5) * 5);
  } else if (strategie === 'objectif') {
    if (goal === 'force') {
      restSec = Math.min(165, p.restSec + 15);
      repsMin = Math.max(3, p.repsMin - 1);
      repsMax = Math.max(repsMin + 2, p.repsMax);
    } else if (goal === 'perte_graisse') {
      restSec = Math.max(45, p.restSec - 10);
    } else if (goal === 'endurance') {
      restSec = Math.max(40, p.restSec - 10);
      repsMin = Math.max(repsMin, 15);
      repsMax = Math.max(repsMax, 20);
    }
  }

  return { baseSets: p.baseSets, repsMin, repsMax, restSec };
}

function getGoalPrescription(
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
  dureeMaxMin = 60,
): GoalParams {
  const primary = orderedGoals[0] ?? 'remise_en_forme';
  const secondary = orderedGoals[1] ?? null;
  const tertiary = orderedGoals[2] ?? null;

  const anchor = strategyAnchorParams(primary, level, strategie);
  const [, w2, w3] = getGoalHierarchyWeights(orderedGoals, strategie);

  const anchorMin = anchor.repsMin;
  const anchorMax = anchor.repsMax;
  const anchorRest = anchor.restSec;
  const baseSets =
    level === 'debutant' && primary === 'remise_en_forme' && dureeMaxMin >= 40
      ? 3
      : anchor.baseSets;

  let repsMin = anchorMin;
  let repsMax = anchorMax;
  let restSec = anchorRest;

  // Apply secondary goal with bounded physiological deltas so it never overrides primary
  if (secondary && w2 > 0) {
    const s = strategyAnchorParams(secondary, level, strategie);
    const maxMinShift = primary === 'force' ? 1 : 2;
    const maxMaxShift = primary === 'force' ? 2 : 3;
    const rawMinDelta = Math.round((s.repsMin - anchorMin) * w2);
    const rawMaxDelta = Math.round((s.repsMax - anchorMax) * w2);
    repsMin += clampNumber(rawMinDelta, -maxMinShift, maxMinShift);
    repsMax += clampNumber(rawMaxDelta, -maxMaxShift, maxMaxShift);

    const restDiff2 = s.restSec - anchorRest;
    const rawRestDelta = Math.round((restDiff2 * w2) / 5) * 5;
    const effectiveRestDelta =
      rawRestDelta === 0 && Math.abs(restDiff2) >= 5
        ? restDiff2 > 0
          ? 5
          : -5
        : rawRestDelta;
    restSec += clampNumber(effectiveRestDelta, -15, 15);
  }

  // Apply tertiary goal gently without creating contradictory prescriptions or erasing secondary signal
  if (tertiary && w3 > 0) {
    const t = strategyAnchorParams(tertiary, level, strategie);
    const rawMin3 = Math.round((t.repsMin - anchorMin) * w3);
    const rawMax3 = Math.round((t.repsMax - anchorMax) * w3);
    const minShift3 =
      rawMin3 !== 0
        ? clampNumber(rawMin3, -1, 1)
        : Math.abs(t.repsMin - anchorMin) >= 5
          ? t.repsMin > anchorMin
            ? 1
            : -1
          : 0;
    const maxShift3 =
      rawMax3 !== 0
        ? clampNumber(rawMax3, -1, 2)
        : Math.abs(t.repsMax - anchorMax) >= 6
          ? t.repsMax > anchorMax
            ? 1
            : -1
          : 0;
    repsMin += minShift3;
    repsMax += maxShift3;

    const restDiff3 = t.restSec - anchorRest;
    const rawRest3 = Math.round((restDiff3 * w3) / 5) * 5;
    const restShift3 =
      rawRest3 !== 0
        ? clampNumber(rawRest3, -5, 5)
        : Math.abs(restDiff3) >= 25
          ? restDiff3 > 0
            ? 5
            : -5
          : 0;
    restSec += restShift3;
  }

  // Guardrails preventing contradictory distortion of the primary goal
  if (primary === 'force') {
    const maxAllowedMin = level === 'debutant' ? 6 : 5;
    const maxAllowedMax = level === 'debutant' ? 9 : 8;
    repsMin = clampNumber(repsMin, 3, maxAllowedMin);
    repsMax = clampNumber(Math.max(repsMin + 2, repsMax), 6, maxAllowedMax);
    restSec = clampNumber(restSec, level === 'debutant' ? 100 : 115, 165);
  } else if (primary === 'prise_masse') {
    repsMin = clampNumber(repsMin, 6, 10);
    repsMax = clampNumber(Math.max(repsMin + 2, repsMax), 9, 14);
    restSec = clampNumber(restSec, 65, 120);
  } else if (primary === 'perte_graisse') {
    repsMin = clampNumber(repsMin, 10, 14);
    repsMax = clampNumber(Math.max(repsMin + 2, repsMax), 13, 18);
    restSec = clampNumber(restSec, 40, 75);
  } else if (primary === 'endurance') {
    repsMin = clampNumber(repsMin, 12, 16);
    repsMax = clampNumber(Math.max(repsMin + 3, repsMax), 16, 22);
    restSec = clampNumber(restSec, 40, 65);
  } else {
    repsMin = clampNumber(repsMin, 8, 12);
    repsMax = clampNumber(Math.max(repsMin + 2, repsMax), 11, 16);
    restSec = clampNumber(restSec, 55, 95);
  }

  restSec = Math.round(restSec / 5) * 5;
  return { baseSets, repsMin, repsMax, restSec };
}

function getMinPreservedRestSec(
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  prescribedRestSec: number,
): number {
  const primary = orderedGoals[0] ?? 'remise_en_forme';
  let floorSec: number;
  switch (primary) {
    case 'force':
      floorSec = level === 'debutant' ? 100 : 115;
      break;
    case 'prise_masse':
      floorSec = 65;
      break;
    case 'perte_graisse':
      floorSec = 40;
      break;
    case 'endurance':
      floorSec = 40;
      break;
    case 'remise_en_forme':
    default:
      floorSec = 55;
      break;
  }
  // Ne jamais réduire le repos sous le temps prescrit (ex. 80s en Optimisé Prise de masse)
  // pour faire tenir artificiellement une séance dans dureeMaxSeanceMin.
  return Math.max(prescribedRestSec, floorSec);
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
    let bestMaxStreak = 8;
    let bestConsecPairs = 8;
    let bestTotalDist = -1;

    const chosen: number[] = [];
    const search = (startPos: number) => {
      if (chosen.length === safeCount) {
        let minD = 7;
        let sumD = 0;
        let consecPairs = 0;
        for (let i = 0; i < chosen.length; i++) {
          const next = chosen[(i + 1) % chosen.length];
          const d = circularWeekDistance(chosen[i], next);
          if (d < minD) minD = d;
          if (d === 1) consecPairs++;
          sumD += d;
        }
        // Compute longest consecutive-day streak around the 7-day cycle
        const chosenSet = new Set(chosen);
        let maxStreak = 1;
        for (const d of chosen) {
          if (chosenSet.has((d + 6) % 7)) continue;
          let streak = 1;
          while (streak < 7 && chosenSet.has((d + streak) % 7)) {
            streak++;
          }
          if (streak > maxStreak) maxStreak = streak;
        }
        if (consecPairs === chosen.length) {
          maxStreak = chosen.length;
        }

        const isBetter =
          minD > bestMinDist ||
          (minD === bestMinDist && maxStreak < bestMaxStreak) ||
          (minD === bestMinDist &&
            maxStreak === bestMaxStreak &&
            consecPairs < bestConsecPairs) ||
          (minD === bestMinDist &&
            maxStreak === bestMaxStreak &&
            consecPairs === bestConsecPairs &&
            sumD > bestTotalDist);

        if (isBetter) {
          bestMinDist = minD;
          bestMaxStreak = maxStreak;
          bestConsecPairs = consecPairs;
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

interface BlueprintExtraOptions {
  dureeMaxMin?: number;
  hasLoadedQuadPressOrExt?: boolean;
  hasLoadedMachineLegCurl?: boolean;
  hasShoulderPriority?: boolean;
}

function buildBalancedBlueprints(
  seancesParSemaine: number,
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  hasCardioInPool: boolean,
  extraOptions: BlueprintExtraOptions = {},
): DayBlueprint[] {
  const dureeMaxMin = extraOptions.dureeMaxMin ?? 60;
  const hasLoadedQuadPressOrExt = Boolean(extraOptions.hasLoadedQuadPressOrExt);
  const hasLoadedMachineLegCurl = Boolean(extraOptions.hasLoadedMachineLegCurl);
  const primaryGoal = orderedGoals[0] ?? 'remise_en_forme';
  const secondaryGoal = orderedGoals[1] ?? null;
  const tertiaryGoal = orderedGoals[2] ?? null;
  const isBeginner = level === 'debutant';
  const wantsMetabolicCardio =
    hasCardioInPool &&
    (primaryGoal === 'perte_graisse' ||
      secondaryGoal === 'perte_graisse' ||
      (tertiaryGoal === 'perte_graisse' && primaryGoal !== 'force'));
  const secondaryForceFocus = secondaryGoal === 'force';
  const secondaryEnduranceFocus =
    secondaryGoal === 'endurance' || tertiaryGoal === 'endurance';

  const fullA: DayBlueprint = {
    nom: 'Full Body A · Équilibre',
    focusTag: 'full_a',
    slots: [
      { label: 'Quadriceps composé', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
      { label: 'Pectoraux poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      { label: 'Épaules développement', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ...(isBeginner && !secondaryEnduranceFocus
        ? []
        : [{ label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
    ],
  };

  const fullB: DayBlueprint = {
    nom: 'Full Body B · Chaîne postérieure',
    focusTag: 'full_b',
    slots: [
      {
        label: 'Ischio-jambiers / Chaîne postérieure',
        categories: ['Cuisses & Fessiers'],
        patterns: ['hinge_posterior'],
        preferredMuscles: ['Ischio-jambiers'],
        preferCompound: true,
        ...(secondaryForceFocus ? { setRatio: 1.1 } : {}),
      },
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      { label: 'Arrière d’épaule / posture', categories: ['Épaules'], patterns: ['rear_delt_pull', 'delt_isolation'], preferIsolation: true },
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
      ...(isBeginner && !secondaryEnduranceFocus
        ? []
        : [{ label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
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
      ...(wantsMetabolicCardio
        ? [{ label: 'Cardio métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: primaryGoal === 'perte_graisse' ? 0.8 : 0.68 }]
        : isBeginner && !secondaryEnduranceFocus
          ? []
          : [{ label: 'Arrière d’épaule / Bras', categories: ['Épaules', 'Bras'], patterns: ['rear_delt_pull' as MovementPattern, 'biceps' as MovementPattern] }]),
    ],
  };

  if (seancesParSemaine === 1) return [fullA];
  if (seancesParSemaine === 2) {
    const fullA2: DayBlueprint = {
      nom: 'Full Body A · Équilibre',
      focusTag: 'full_a',
      slots: [
        { label: 'Quadriceps composé', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Pectoraux poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
        { label: 'Ischio-jambiers angle 2', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
        { label: 'Épaules développement', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
        { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'], setRatio: isBeginner ? 0.8 : 0.9 },
        ...(isBeginner && !secondaryEnduranceFocus
          ? []
          : [{ label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
      ],
    };

    const fullB2: DayBlueprint = {
      nom: 'Full Body B · Chaîne postérieure',
      focusTag: 'full_b',
      slots: [
        {
          label: 'Ischio-jambiers / Chaîne postérieure',
          categories: ['Cuisses & Fessiers'],
          patterns: ['hinge_posterior'],
          preferredMuscles: ['Ischio-jambiers'],
          preferCompound: true,
          ...(secondaryForceFocus ? { setRatio: 1.1 } : {}),
        },
        { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
        { label: 'Quadriceps angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.9 },
        { label: 'Arrière d’épaule / posture', categories: ['Épaules'], patterns: ['rear_delt_pull'], preferIsolation: true },
        { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
        ...(primaryGoal === 'perte_graisse' && hasCardioInPool
          ? [{ label: 'Cardio métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.75 }]
          : isBeginner && !secondaryEnduranceFocus
            ? []
            : [{ label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
      ],
    };

    return [fullA2, fullB2];
  }
  if (seancesParSemaine === 3) {
    const fullA3: DayBlueprint = {
      nom: 'Full Body A · Équilibre',
      focusTag: 'full_a',
      slots: [
        { label: 'Quadriceps composé', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Pectoraux poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
        { label: 'Épaules développement', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'], setRatio: isBeginner ? 0.8 : 0.9 },
        { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
        ...(isBeginner && !secondaryEnduranceFocus
          ? []
          : [{ label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
      ],
    };

    const extraCalvesFullB3 =
      !isBeginner &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse');

    const fullB3: DayBlueprint = {
      nom: 'Full Body B · Chaîne postérieure',
      focusTag: 'full_b',
      slots: [
        {
          label: 'Ischio-jambiers / Chaîne postérieure',
          categories: ['Cuisses & Fessiers'],
          patterns: ['hinge_posterior'],
          preferredMuscles: ['Ischio-jambiers'],
          preferCompound: true,
          ...(secondaryForceFocus ? { setRatio: 1.1 } : {}),
        },
        { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
        { label: 'Arrière d’épaule / posture', categories: ['Épaules'], patterns: ['rear_delt_pull'], preferIsolation: true },
        { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
        ...(extraCalvesFullB3
          ? [{ label: 'Mollets angle 2', categories: ['Mollets'], patterns: ['calves' as MovementPattern], setRatio: 0.85 }]
          : []),
        ...(isBeginner && !secondaryEnduranceFocus
          ? []
          : [{ label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: secondaryEnduranceFocus ? 0.9 : 0.75 }]),
      ],
    };

    const fullC3: DayBlueprint = {
      nom: 'Full Body C · Polyvalent',
      focusTag: 'full_c',
      slots: [
        { label: 'Quadriceps unilatéral / presse', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Dos tirage', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
        { label: 'Pectoraux / Poussée', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
        { label: 'Ischio-jambiers complémentaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
        { label: 'Épaules', categories: ['Épaules'], patterns: ['push_vertical', 'delt_isolation'] },
        ...(!isBeginner && primaryGoal !== 'force' && !wantsMetabolicCardio
          ? [{ label: 'Fessiers angle 2', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction' as MovementPattern, 'hinge_posterior' as MovementPattern], preferredMuscles: ['Fessiers'], setRatio: 0.8 }]
          : []),
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.9 },
        ...(wantsMetabolicCardio
          ? [{ label: 'Cardio métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: primaryGoal === 'perte_graisse' ? 0.8 : 0.68 }]
          : isBeginner && !secondaryEnduranceFocus
            ? []
            : [{ label: 'Arrière d’épaule / Bras', categories: ['Épaules', 'Bras'], patterns: ['rear_delt_pull' as MovementPattern, 'biceps' as MovementPattern] }]),
      ],
    };

    return [fullA3, fullB3, fullC3];
  }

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
      { label: 'Ischio-jambiers principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true },
      { label: 'Quadriceps angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'] },
      { label: 'Fessiers / Adducteurs', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers', 'Adducteurs'] },
      { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
      { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
    ],
  };

  const lowerBWithCardio: DayBlueprint = wantsMetabolicCardio
    ? {
        ...lowerB,
        slots: [
          ...lowerB.slots.slice(0, 4),
          {
            label: 'Cardio métabolique',
            categories: ['Cardio'],
            patterns: ['cardio'],
            setRatio: primaryGoal === 'perte_graisse' ? 0.8 : 0.68,
          },
        ],
      }
    : lowerB;

  const boostUpperA = secondaryForceFocus
    ? {
        ...upperA,
        slots: upperA.slots.map((s, idx) =>
          idx < 2 ? { ...s, preferCompound: true, setRatio: 1.1 } : s,
        ),
      }
    : upperA;

  const boostLowerA = secondaryForceFocus
    ? {
        ...lowerA,
        slots: lowerA.slots.map((s, idx) =>
          idx === 0 ? { ...s, preferCompound: true, setRatio: 1.1 } : s,
        ),
      }
    : lowerA;

  if (seancesParSemaine === 4 || seancesParSemaine === 5) {
    const isShortSession45 = dureeMaxMin <= 45;
    const wantsThirdPec4 =
      seancesParSemaine === 4 &&
      !isBeginner &&
      !isShortSession45 &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse');
    const wantsExtraQuad45 =
      hasLoadedQuadPressOrExt &&
      !isBeginner &&
      !isShortSession45 &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse' ||
        (level === 'avance' && primaryGoal === 'force'));
    const wantsAvanceMassSecondExtraQuad45 =
      hasLoadedQuadPressOrExt &&
      level === 'avance' &&
      !isShortSession45 &&
      primaryGoal === 'prise_masse';
    const wantsExtraHam45 =
      !isBeginner &&
      !isShortSession45 &&
      (hasLoadedMachineLegCurl
        ? primaryGoal === 'prise_masse' ||
          primaryGoal === 'endurance' ||
          primaryGoal === 'perte_graisse' ||
          (level === 'avance' && primaryGoal === 'force')
        : level === 'avance' &&
          (primaryGoal === 'prise_masse' ||
            primaryGoal === 'endurance' ||
            primaryGoal === 'remise_en_forme'));

    const lowerA45: DayBlueprint = {
      nom: 'Bas du corps A · Quadriceps',
      focusTag: 'lower_a',
      slots: [
        { label: 'Quadriceps principal', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        ...(wantsExtraQuad45
          ? [{ label: 'Quadriceps isolation / angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant' as MovementPattern], preferredMuscles: ['Quadriceps'], preferIsolation: true }]
          : []),
        { label: 'Ischio-jambiers', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
        { label: 'Fessiers / Unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior', 'glute_adduction'], preferredMuscles: ['Fessiers'] },
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
        { label: 'Abdominaux', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
      ],
    };

    const lowerB45: DayBlueprint = {
      nom: 'Bas du corps B · Chaîne postérieure',
      focusTag: 'lower_b',
      slots: [
        { label: 'Ischio-jambiers principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true },
        ...(wantsExtraHam45
          ? [{ label: 'Ischio-jambiers isolation', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior' as MovementPattern], preferredMuscles: ['Ischio-jambiers'], preferIsolation: true }]
          : []),
        { label: 'Quadriceps angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'] },
        ...(wantsAvanceMassSecondExtraQuad45
          ? [{ label: 'Quadriceps presse / complémentaire', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant' as MovementPattern], preferredMuscles: ['Quadriceps'], preferCompound: true }]
          : []),
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'] },
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
        wantsMetabolicCardio
          ? {
              label: 'Cardio métabolique',
              categories: ['Cardio'],
              patterns: ['cardio'],
              setRatio: primaryGoal === 'perte_graisse' ? 0.8 : 0.68,
            }
          : { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
      ],
    };

    const upperB4: DayBlueprint = wantsThirdPec4
      ? {
          ...upperB,
          slots: [
            ...upperB.slots.slice(0, 4),
            { label: 'Pectoraux isolation / angle 3', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferIsolation: true },
            ...upperB.slots.slice(4),
          ],
        }
      : upperB;

    if (seancesParSemaine === 4) return [boostUpperA, lowerA45, upperB4, lowerB45];

    const pushBalanced5: DayBlueprint = {
      nom: 'Push · Pectoraux, Épaules & Triceps',
      focusTag: 'push',
      slots: [
        { label: 'Pectoraux composé', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Épaules développé', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
        { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
        ...(isBeginner
          ? []
          : [{ label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation' as MovementPattern], preferIsolation: true }]),
        { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
      ],
    };
    const pullBalanced5: DayBlueprint = {
      nom: 'Pull · Dos & Biceps',
      focusTag: 'pull',
      slots: [
        { label: 'Dos vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
        { label: 'Dos horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
        ...(isBeginner
          ? []
          : [
              { label: 'Dos finition', categories: ['Dos'], patterns: ['pull_horizontal' as MovementPattern, 'pull_vertical' as MovementPattern, 'back_pullover' as MovementPattern] },
              { label: 'Arrière d’épaule (posture)', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], preferIsolation: true, setRatio: 0.5 },
            ]),
        { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ],
    };
    return [pushBalanced5, pullBalanced5, lowerA45, upperB, lowerB45];
  }

  const pushBalanced: DayBlueprint = {
    nom: 'Push · Pectoraux, Épaules & Triceps',
    focusTag: 'push',
    slots: [
      { label: 'Pectoraux composé', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
      { label: 'Épaules développé', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      ...(isBeginner
        ? []
        : [{ label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation' as MovementPattern], preferIsolation: true }]),
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const pullBalanced: DayBlueprint = {
    nom: 'Pull · Dos & Biceps',
    focusTag: 'pull',
    slots: [
      { label: 'Dos vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true, ...(secondaryForceFocus ? { setRatio: 1.1 } : {}) },
      { label: 'Dos horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      ...(isBeginner
        ? []
        : [
            { label: 'Dos finition', categories: ['Dos'], patterns: ['pull_horizontal' as MovementPattern, 'pull_vertical' as MovementPattern, 'back_pullover' as MovementPattern] },
            { label: 'Arrière d’épaule (posture)', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], preferIsolation: true, setRatio: 0.5 },
          ]),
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
      ...(isBeginner
        ? []
        : [{ label: 'Épaules développé / maintien', categories: ['Épaules'], patterns: ['push_vertical' as MovementPattern, 'delt_isolation' as MovementPattern] }]),
      { label: 'Triceps', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const pullB: DayBlueprint = {
    nom: 'Pull B · Épaisseur & Posture',
    focusTag: 'pull_b',
    slots: [
      { label: 'Dos horizontal lourd', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Dos vertical angle 2', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      ...(isBeginner
        ? []
        : [
            { label: 'Arrière d’épaule (posture)', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], preferIsolation: true, setRatio: 0.5 },
            { label: 'Trapèzes / Posture', categories: ['Dos'], patterns: ['pull_horizontal' as MovementPattern, 'back_shrug' as MovementPattern] },
          ]),
      { label: 'Biceps', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
    ],
  };

  if (seancesParSemaine === 5) {
    return [pushBalanced, pullBalanced, boostLowerA, upperB, lowerBWithCardio];
  }
  if (seancesParSemaine === 6) {
    return [pushBalanced, pullBalanced, boostLowerA, pushB, pullB, lowerBWithCardio];
  }

  const activeRecovery: DayBlueprint = isBeginner
    ? {
        nom: 'Récupération active · Gainage & Cardio léger',
        focusTag: 'recovery',
        slots: [
          { label: 'Gainage / Abdominaux doux', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.7 },
          { label: 'Mollets légers / Mobilité', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.7 },
          ...(hasCardioInPool
            ? [{ label: 'Cardio endurance douce', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.75 }]
            : []),
        ],
      }
    : {
        nom: 'Gainage, Posture & Cardio léger',
        focusTag: 'recovery',
        slots: [
          { label: 'Gainage / Abdominaux', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
          { label: 'Lombaires / Posture', categories: ['Dos'], patterns: ['back_lumbar', 'rear_delt_pull'], setRatio: 0.75 },
          { label: 'Arrière d’épaule léger', categories: ['Épaules'], patterns: ['rear_delt_pull'], setRatio: 0.75 },
          { label: 'Cardio endurance douce', categories: ['Cardio'], patterns: ['cardio'], setRatio: 0.8 },
        ],
      };
  return [pushBalanced, pullBalanced, boostLowerA, activeRecovery, pushB, pullB, lowerBWithCardio];
}

function selectDayEquipmentHubs(
  blueprints: DayBlueprint[],
  workingPool: ExerciceCatalogItem[],
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  priorityOrder: string[],
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
  preferredEquipSet: ReadonlySet<EquipmentPreferenceCategory>,
  avoidedEquipSet: ReadonlySet<EquipmentPreferenceCategory>,
): TransitionCategory[][] {
  const allCategories: TransitionCategory[] = [
    'barres',
    'halteres',
    'machines',
    'poulies',
    'corps',
    'elastiques',
  ];
  const [goalW1, goalW2, goalW3] = getGoalHierarchyWeights(orderedGoals, 'optimise');
  const primaryGoal = orderedGoals[0] ?? 'remise_en_forme';
  const secondaryGoal = orderedGoals[1] ?? null;
  const tertiaryGoal = orderedGoals[2] ?? null;

  const itemsByCat = new Map<TransitionCategory, ExerciceCatalogItem[]>();
  for (const cat of allCategories) {
    const allInCat = workingPool.filter(
      (ex) => getExerciseTransitionCategory({ exerciceId: ex.id, materiel: ex.materiel }) === cat,
    );
    const standardInCat = allInCat.filter((ex) => !isNonStandardCatalogExercise(ex));
    itemsByCat.set(cat, standardInCat.length > 0 ? standardInCat : allInCat);
  }

  const loadableCategories = allCategories.filter(
    (cat) => isLoadableTransitionCategory(cat) && (itemsByCat.get(cat)?.length ?? 0) >= 4,
  );
  const hasLoadableGear = loadableCategories.length > 0;
  const availableCategories = allCategories.filter(
    (cat) => (itemsByCat.get(cat)?.length ?? 0) > 0,
  );

  if (availableCategories.length === 0) {
    return Array.from({ length: blueprints.length }, () => ['corps']);
  }

  // When >= 2 loadable equipment hubs exist, prioritize loadable stations for strength/hypertrophy
  // and keep bands out of main day hubs (while preserving bands/BW when gear is limited).
  let candidateHubCategories: TransitionCategory[] = availableCategories;
  if (loadableCategories.length >= 2) {
    if (
      primaryGoal === 'force' ||
      primaryGoal === 'prise_masse' ||
      secondaryGoal === 'force' ||
      secondaryGoal === 'prise_masse'
    ) {
      candidateHubCategories = loadableCategories;
    } else {
      candidateHubCategories = availableCategories.filter((cat) => cat !== 'elastiques');
    }
  } else if (loadableCategories.length === 1) {
    candidateHubCategories = availableCategories.filter(
      (cat) => cat === loadableCategories[0] || cat === 'corps' || cat === 'elastiques',
    );
  }
  if (candidateHubCategories.length === 0) {
    candidateHubCategories = availableCategories;
  }

  const slotHasMatchInCategory = (
    slot: SlotRequirement,
    catItems: ExerciceCatalogItem[],
  ): { matched: boolean; patternMatched: boolean; compoundMatched: boolean } => {
    const catMatches = catItems.filter((ex) => slot.categories.includes(ex.categorie ?? ''));
    if (catMatches.length === 0) {
      return { matched: false, patternMatched: false, compoundMatched: false };
    }
    const patternMatches =
      slot.patterns && slot.patterns.length > 0
        ? catMatches.filter((ex) => slot.patterns!.includes(classifyMovementPattern(ex)))
        : catMatches;
    const effectiveMatches = patternMatches.length > 0 ? patternMatches : catMatches;
    const compoundMatched = effectiveMatches.some((ex) => isCompoundCatalogItem(ex));
    return {
      matched: true,
      patternMatched: patternMatches.length > 0,
      compoundMatched,
    };
  };

  const hubUsageCount = new Map<TransitionCategory, number>();

  return blueprints.map((bp) => {
    const mainSlots = bp.slots.filter(
      (s) => !s.categories.every((c) => c === 'Abdominaux' || c === 'Cardio' || c === 'Mollets'),
    );
    const evaluatedSlots = mainSlots.length > 0 ? mainSlots : bp.slots;

    const scoreCategoryForDay = (cat: TransitionCategory): number => {
      const catItems = itemsByCat.get(cat) ?? [];
      if (catItems.length === 0) return -Infinity;

      let goalSuitability = GOAL_HUB_SUITABILITY[primaryGoal][cat] * goalW1;
      if (secondaryGoal && goalW2 > 0) {
        goalSuitability += GOAL_HUB_SUITABILITY[secondaryGoal][cat] * goalW2;
      }
      if (tertiaryGoal && goalW3 > 0) {
        goalSuitability += GOAL_HUB_SUITABILITY[tertiaryGoal][cat] * goalW3;
      }
      if (!hasLoadableGear) {
        if (cat === 'corps') goalSuitability = Math.max(goalSuitability, 14);
        if (cat === 'elastiques') goalSuitability = Math.max(goalSuitability, 10);
      }
      goalSuitability += getLevelHubModifier(cat, level, hasLoadableGear, primaryGoal);

      if (getTransitionCategoryPreferenceMatch(cat, preferredEquipSet)) {
        goalSuitability += 16;
      }
      if (getTransitionCategoryPreferenceMatch(cat, avoidedEquipSet)) {
        goalSuitability -= 28;
      }

      let coveredWeight = 0;
      let compoundBonus = 0;
      for (const slot of evaluatedSlots) {
        const res = slotHasMatchInCategory(slot, catItems);
        if (res.matched) {
          coveredWeight += res.patternMatched ? 1 : 0.45;
          if (slot.preferCompound && res.compoundMatched) {
            compoundBonus += 6;
          }
        }
      }
      const coverageScore = (coveredWeight / Math.max(1, evaluatedSlots.length)) * 48;

      let priorityBonus = 0;
      priorityOrder.forEach((prio, idx) => {
        const dayHasPrio = evaluatedSlots.some((s) => slotMatchesPriority(s, prio));
        if (!dayHasPrio) return;
        const baseCat = getPriorityBaseCategory(prio);
        const prioItems = catItems.filter(
          (ex) =>
            ex.categorie === baseCat ||
            ex.muscles.some((m) => m.role === 'principal' && m.muscle === prio),
        );
        if (prioItems.length > 0) {
          const hasStapleOrCompound = prioItems.some(
            (ex) => isCompoundCatalogItem(ex) || STAPLE_LIFT_REGEX.test(ex.nom),
          );
          priorityBonus += (hasStapleOrCompound ? 10 : 5) / (idx + 1);
        }
      });

      const setupCost = getSetupSecondsForCategory(cat, transitions);
      const setupPenalty = Math.min(24, Math.round(setupCost / 14));
      const rotationPenalty =
        candidateHubCategories.length >= 3
          ? Math.min(18, (hubUsageCount.get(cat) ?? 0) * 6)
          : 0;

      return (
        goalSuitability +
        coverageScore +
        compoundBonus +
        priorityBonus -
        setupPenalty -
        rotationPenalty
      );
    };

    const rankedForDay = candidateHubCategories
      .map((cat) => ({ cat, score: scoreCategoryForDay(cat) }))
      .filter((entry) => Number.isFinite(entry.score))
      .sort((a, b) => b.score - a.score);

    if (rankedForDay.length === 0) {
      return [availableCategories[0] ?? 'corps'];
    }

    const hub1 = rankedForDay[0].cat;
    const hub1Items = itemsByCat.get(hub1) ?? [];
    const uncoveredByHub1 = evaluatedSlots.filter(
      (slot) => !slotHasMatchInCategory(slot, hub1Items).patternMatched,
    );

    let hub2: TransitionCategory | null = null;
    if (rankedForDay.length > 1) {
      const secondaryRanked = rankedForDay
        .slice(1)
        .map((entry) => {
          const catItems = itemsByCat.get(entry.cat) ?? [];
          const complementHits = uncoveredByHub1.filter(
            (slot) => slotHasMatchInCategory(slot, catItems).patternMatched,
          ).length;
          return {
            cat: entry.cat,
            score: entry.score + complementHits * 14,
          };
        })
        .sort((a, b) => b.score - a.score);
      hub2 = secondaryRanked[0]?.cat ?? null;
    }

    hubUsageCount.set(hub1, (hubUsageCount.get(hub1) ?? 0) + 1);
    if (hub2) {
      hubUsageCount.set(hub2, (hubUsageCount.get(hub2) ?? 0) + 0.5);
      return [hub1, hub2];
    }
    return [hub1];
  });
}

function buildOptimizedBlueprints(
  seancesParSemaine: number,
  orderedGoals: FitnessGoal[],
  level: FitnessLevel,
  dureeMaxMin: number,
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
  hasCardioInPool: boolean,
  extraOptions: BlueprintExtraOptions = {},
): DayBlueprint[] {
  const hasLoadedQuadPressOrExt = Boolean(extraOptions.hasLoadedQuadPressOrExt);
  const hasLoadedMachineLegCurl = Boolean(extraOptions.hasLoadedMachineLegCurl);
  const primaryGoal = orderedGoals[0] ?? 'remise_en_forme';
  const secondaryGoal = orderedGoals[1] ?? null;
  const tertiaryGoal = orderedGoals[2] ?? null;
  const highSetupOrShortSession =
    dureeMaxMin <= 45 ||
    transitions.pouliesSec >= 180 ||
    transitions.barresSec >= 180;

  const wantsMetabolicCardio =
    hasCardioInPool &&
    (primaryGoal === 'perte_graisse' ||
      secondaryGoal === 'perte_graisse' ||
      (tertiaryGoal === 'perte_graisse' && primaryGoal !== 'force'));
  const secondaryForce = secondaryGoal === 'force';
  const secondaryHypertrophy = secondaryGoal === 'prise_masse';
  const wantsEnduranceCore =
    primaryGoal === 'endurance' ||
    secondaryGoal === 'endurance' ||
    tertiaryGoal === 'endurance';

  // Optimisé uses compound-dense efficient structures (fewer isolated single-station detours)
  const efficientFullA: DayBlueprint = {
    nom: 'Circuit Efficience A · Polyarticulaires',
    focusTag: 'opt_full_a',
    slots: [
      { label: 'Poussée horizontale polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
      { label: 'Tirage polyarticulaire (Dos/Biceps)', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
      { label: 'Bas du corps Quadriceps dominant', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
      { label: 'Poussée épaules / Triceps', categories: ['Épaules', 'Bras'], patterns: ['push_vertical', 'triceps'] },
      ...(highSetupOrShortSession && !secondaryHypertrophy
        ? [{ label: 'Gainage efficace', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
        : [
            { label: 'Tirage postural / Biceps', categories: ['Dos', 'Épaules'], patterns: ['pull_horizontal' as MovementPattern, 'rear_delt_pull' as MovementPattern] },
            { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 },
          ]),
    ],
  };

  const efficientFullB: DayBlueprint = {
    nom: 'Circuit Efficience B · Chaîne postérieure',
    focusTag: 'opt_full_b',
    slots: [
      { label: 'Ischio-jambiers polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
      { label: 'Tirage horizontal polyarticulaire', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      { label: 'Poussée pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
      { label: 'Épaules posture / latéral', categories: ['Épaules'], patterns: ['rear_delt_pull', 'delt_isolation'] },
      ...(highSetupOrShortSession && !secondaryHypertrophy
        ? [{ label: 'Bras / Finition rapide', categories: ['Bras'], patterns: ['biceps' as MovementPattern, 'triceps' as MovementPattern], setRatio: 0.85 }]
        : [
            { label: 'Unilatéral jambes / Mollets', categories: ['Cuisses & Fessiers', 'Mollets'], patterns: ['quad_dominant' as MovementPattern, 'calves' as MovementPattern], setRatio: 0.85 },
            { label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 },
          ]),
    ],
  };

  if (seancesParSemaine === 1) return [efficientFullA];
  if (seancesParSemaine === 2) {
    const isShortSession2j = dureeMaxMin <= 45;
    const isForceFullBudget2j = primaryGoal === 'force' && !isShortSession2j;
    const efficientFullA2: DayBlueprint = {
      nom: 'Circuit Efficience A · Polyarticulaires',
      focusTag: 'opt_full_a',
      slots: [
        { label: 'Poussée horizontale polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Tirage polyarticulaire (Dos/Biceps)', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Bas du corps Quadriceps dominant', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Ischio-jambiers angle 2', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
        isForceFullBudget2j
          ? { label: 'Poussée épaules', categories: ['Épaules'], patterns: ['push_vertical'], preferredMuscles: ['Épaules'] }
          : { label: 'Poussée épaules / Triceps', categories: ['Épaules', 'Bras'], patterns: ['push_vertical', 'triceps'] },
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'], setRatio: level === 'debutant' ? 0.8 : 0.9 },
        ...(isShortSession2j && !secondaryHypertrophy && !wantsEnduranceCore
          ? []
          : [{ label: 'Gainage efficace', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 }]),
      ],
    };

    const efficientFullB2: DayBlueprint = {
      nom: 'Circuit Efficience B · Chaîne postérieure',
      focusTag: 'opt_full_b',
      slots: [
        { label: 'Ischio-jambiers polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Tirage horizontal polyarticulaire', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
        { label: 'Poussée pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
        { label: 'Quadriceps angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Épaules posture / arrière', categories: ['Épaules'], patterns: ['rear_delt_pull'] },
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.9 },
        ...(isForceFullBudget2j
          ? [
              ...(wantsMetabolicCardio
                ? [{ label: 'Finisher métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.7 }]
                : wantsEnduranceCore
                  ? [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.9 }]
                  : []),
              { label: 'Biceps ciblé', categories: ['Bras'], patterns: ['biceps' as MovementPattern], preferredMuscles: ['Biceps'], setRatio: 0.85 },
              { label: 'Triceps ciblé', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 },
            ]
          : wantsMetabolicCardio
            ? [{ label: 'Finisher métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: primaryGoal === 'perte_graisse' ? 0.8 : 0.7 }]
            : isShortSession2j && !secondaryHypertrophy
              ? [{ label: 'Bras / Finition rapide', categories: ['Bras'], patterns: ['biceps' as MovementPattern, 'triceps' as MovementPattern], setRatio: 0.85 }]
              : [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 }]),
      ],
    };

    return [efficientFullA2, efficientFullB2];
  }
  if (seancesParSemaine === 3) {
    const isShortSession3j = dureeMaxMin <= 45;
    const isForceFullBudget3j = primaryGoal === 'force' && !isShortSession3j;
    const efficientFullA3: DayBlueprint = {
      nom: 'Circuit Efficience A · Polyarticulaires',
      focusTag: 'opt_full_a',
      slots: [
        { label: 'Poussée horizontale polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Tirage polyarticulaire (Dos/Biceps)', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Bas du corps Quadriceps dominant', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'], setRatio: level === 'debutant' ? 0.8 : 0.9 },
        isForceFullBudget3j
          ? { label: 'Poussée épaules', categories: ['Épaules'], patterns: ['push_vertical'], preferredMuscles: ['Épaules'] }
          : { label: 'Poussée épaules / Triceps', categories: ['Épaules', 'Bras'], patterns: ['push_vertical', 'triceps'] },
        ...(isShortSession3j && !secondaryHypertrophy
          ? [{ label: 'Gainage efficace', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
          : [
              { label: 'Tirage postural / Biceps', categories: ['Dos', 'Épaules'], patterns: ['pull_horizontal' as MovementPattern, 'rear_delt_pull' as MovementPattern] },
              { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 },
            ]),
      ],
    };

    const extraCalvesOptB3 =
      level !== 'debutant' &&
      !isShortSession3j &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse');

    const efficientFullB3: DayBlueprint = {
      nom: 'Circuit Efficience B · Chaîne postérieure',
      focusTag: 'opt_full_b',
      slots: [
        { label: 'Ischio-jambiers polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true, ...(secondaryForce ? { setRatio: 1.1 } : {}) },
        { label: 'Tirage horizontal polyarticulaire', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
        { label: 'Poussée pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
        { label: 'Épaules posture / arrière', categories: ['Épaules'], patterns: ['rear_delt_pull'] },
        ...(extraCalvesOptB3
          ? [{ label: 'Mollets angle 2', categories: ['Mollets'], patterns: ['calves' as MovementPattern], setRatio: 0.85 }]
          : []),
        ...(isForceFullBudget3j
          ? [{ label: 'Triceps ciblé', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 }]
          : []),
        ...(isShortSession3j && !secondaryHypertrophy
          ? [{ label: 'Bras / Finition rapide', categories: ['Bras'], patterns: ['biceps' as MovementPattern, 'triceps' as MovementPattern], setRatio: 0.85 }]
          : [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.75 }]),
      ],
    };

    const efficientFullC3: DayBlueprint = {
      nom: 'Circuit Efficience C · Complet & Équilibre',
      focusTag: 'opt_full_c',
      slots: [
        { label: 'Quadriceps unilatéral / presse', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        { label: 'Pectoraux efficace', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true },
        { label: 'Dos vertical / horizontal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true },
        { label: 'Ischio-jambiers complémentaire', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
        { label: 'Épaules', categories: ['Épaules'], patterns: ['push_vertical', 'rear_delt_pull'] },
        ...(level !== 'debutant' && !isShortSession3j && primaryGoal !== 'force' && !wantsMetabolicCardio
          ? [{ label: 'Fessiers angle 2', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction' as MovementPattern, 'hinge_posterior' as MovementPattern], preferredMuscles: ['Fessiers'], setRatio: 0.8 }]
          : []),
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.9 },
        ...(wantsMetabolicCardio
          ? [
              { label: 'Finisher métabolique', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: primaryGoal === 'perte_graisse' ? 0.85 : 0.7 },
              ...(isForceFullBudget3j
                ? [{ label: 'Biceps ciblé', categories: ['Bras'], patterns: ['biceps' as MovementPattern], preferredMuscles: ['Biceps'], setRatio: 0.85 }]
                : []),
            ]
          : isShortSession3j && !secondaryHypertrophy
            ? []
            : isForceFullBudget3j
              ? [{ label: 'Biceps ciblé', categories: ['Bras'], patterns: ['biceps' as MovementPattern], preferredMuscles: ['Biceps'], setRatio: 0.85 }]
              : [{ label: 'Abdominaux / Bras', categories: ['Abdominaux', 'Bras'], patterns: ['core' as MovementPattern, 'biceps' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]),
      ],
    };
    return [efficientFullA3, efficientFullB3, efficientFullC3];
  }

  // For 4–6 days, Optimisé uses station-grouped splits (fewer transitions while protecting recovery & time budget)
  const keepArmOnTightSchedule = secondaryHypertrophy && dureeMaxMin > 35;
  const roomyHypertrophyOrStrength =
    dureeMaxMin >= 55 &&
    level !== 'debutant' &&
    (primaryGoal === 'prise_masse' || primaryGoal === 'force');
  const mainSetRatio = secondaryForce ? 1.15 : roomyHypertrophyOrStrength ? 1.25 : 1;

  const optUpperA: DayBlueprint = {
    nom: 'Haut Efficience A · Pôles groupés',
    focusTag: 'opt_upper_a',
    slots: [
      { label: 'Pectoraux polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Épaules press', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      ...(highSetupOrShortSession && level === 'debutant' && !keepArmOnTightSchedule
        ? []
        : [{ label: 'Triceps sur même poste', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: secondaryHypertrophy ? 0.95 : 0.85 }]),
    ],
  };

  const optLowerA: DayBlueprint = {
    nom: 'Bas Efficience A · Sans perte de temps',
    focusTag: 'opt_lower_a',
    slots: [
      { label: 'Quadriceps polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Ischio-jambiers / Charnière', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true },
      ...(roomyHypertrophyOrStrength || (seancesParSemaine >= 6 && dureeMaxMin >= 45)
        ? [{ label: 'Fessiers / Unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant' as MovementPattern, 'hinge_posterior' as MovementPattern, 'glute_adduction' as MovementPattern], preferredMuscles: ['Fessiers'], setRatio: 0.9 }]
        : []),
      { label: 'Mollets même poste', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
      { label: 'Gainage sol', categories: ['Abdominaux'], patterns: ['core'], setRatio: wantsEnduranceCore ? 0.95 : 0.85 },
    ],
  };

  const optUpperB: DayBlueprint = {
    nom: 'Haut Efficience B · Antagonistes',
    focusTag: 'opt_upper_b',
    slots: [
      { label: 'Dos tirage principal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: roomyHypertrophyOrStrength ? 1.15 : 1 },
      { label: 'Épaules latérales / arrière', categories: ['Épaules'], patterns: ['delt_isolation', 'rear_delt_pull'] },
      { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ...(roomyHypertrophyOrStrength
        ? [{ label: 'Triceps complémentaire', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 }]
        : []),
      ...((!highSetupOrShortSession || wantsEnduranceCore) && !(level === 'debutant' && seancesParSemaine >= 5)
        ? [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
        : []),
    ],
  };

  const optLowerB: DayBlueprint = {
    nom: 'Bas Efficience B · Chaîne postérieure',
    focusTag: 'opt_lower_b',
    slots: [
      { label: 'Ischio-jambiers principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Quadriceps unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
      { label: 'Fessiers / Adducteurs', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers', 'Adducteurs'] },
      ...(roomyHypertrophyOrStrength
        ? [{ label: 'Mollets', categories: ['Mollets'], patterns: ['calves' as MovementPattern], setRatio: 0.85 }]
        : []),
      wantsMetabolicCardio && dureeMaxMin > 35
        ? { label: 'Finisher métabolique / Cardio', categories: ['Cardio'], patterns: ['cardio'], setRatio: primaryGoal === 'perte_graisse' ? 0.85 : 0.68 }
        : { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: wantsEnduranceCore ? 0.95 : 0.85 },
    ],
  };

  // En Force (5–7j), vise 6 séries/3j en intermédiaire et 8 séries/3j en avancé ou priorité Épaules.
  const hasShoulderPriority = Boolean(extraOptions.hasShoulderPriority);
  const keepFullForceShoulderVolume =
    primaryGoal !== 'force' || level === 'avance' || hasShoulderPriority;

  const optPush: DayBlueprint = {
    nom: 'Push Efficience · Pôles groupés',
    focusTag: 'push',
    slots: [
      { label: 'Pectoraux polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Épaules vertical', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
      { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'] },
      ...((level === 'debutant' || !keepFullForceShoulderVolume) && seancesParSemaine >= 5
        ? []
        : [{ label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation' as MovementPattern], preferIsolation: true }]),
      { label: 'Triceps sur même poste', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
    ],
  };

  const optPull: DayBlueprint = {
    nom: 'Pull Efficience · Pôles groupés',
    focusTag: 'pull',
    slots: [
      { label: 'Dos vertical polyarticulaire', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Dos horizontal polyarticulaire', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true },
      ...(level === 'debutant' && seancesParSemaine >= 5
        ? []
        : [{ label: 'Arrière d’épaule (posture)', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], preferIsolation: true, setRatio: 0.5 }]),
      { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
      ...(seancesParSemaine >= 6 || primaryGoal === 'force'
        ? []
        : [{ label: 'Gainage / Posture', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.8 }]),
    ],
  };

  const optPushB: DayBlueprint = {
    nom: 'Push Efficience B · Angles & Rappel',
    focusTag: 'push_b',
    slots: [
      { label: 'Pectoraux incliné / angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: roomyHypertrophyOrStrength ? 1.15 : 1 },
      { label: 'Épaules latérales', categories: ['Épaules'], patterns: ['delt_isolation'], preferIsolation: true },
      { label: 'Pectoraux isolation / rappel', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferIsolation: true },
      { label: 'Triceps sur même poste', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'], setRatio: secondaryHypertrophy ? 0.95 : 0.85 },
    ],
  };

  const optPullB: DayBlueprint = {
    nom: 'Pull Efficience B · Épaisseur & Biceps',
    focusTag: 'pull_b',
    slots: [
      { label: 'Dos horizontal lourd', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
      { label: 'Dos vertical angle 2', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
      ...(level === 'debutant' || primaryGoal === 'force'
        ? []
        : [{ label: 'Arrière d’épaule (posture)', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], preferIsolation: true, setRatio: 0.5 }]),
      { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'], setRatio: secondaryHypertrophy ? 0.95 : 0.9 },
    ],
  };

  // En Force, évite un créneau abdominal additionnel si les séances Bas assurent déjà le volume cible
  // (maintenu uniquement lorsque le finisher cardio remplace les abdos de Bas B).
  const keepExtraForceCore =
    primaryGoal !== 'force' || (wantsMetabolicCardio && dureeMaxMin > 35);

  const optRecovery: DayBlueprint =
    level === 'debutant'
      ? {
          nom: 'Récupération Efficience · Gainage & Cardio',
          focusTag: 'recovery',
          slots: [
            ...(keepExtraForceCore
              ? [{ label: 'Gainage / Abdominaux doux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: 0.7 }]
              : []),
            { label: 'Mollets légers', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.7 },
            ...(hasCardioInPool
              ? [{ label: 'Cardio endurance douce', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.75 }]
              : []),
          ],
        }
      : {
          nom: 'Récupération Efficience · Posture & Gainage',
          focusTag: 'recovery',
          slots: [
            ...(keepExtraForceCore
              ? [{ label: 'Gainage / Abdominaux', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
              : []),
            { label: 'Lombaires / Posture', categories: ['Dos'], patterns: ['back_lumbar', 'rear_delt_pull'], setRatio: 0.75 },
            ...(primaryGoal === 'force'
              ? []
              : [{ label: 'Arrière d’épaule léger', categories: ['Épaules'], patterns: ['rear_delt_pull' as MovementPattern], setRatio: 0.75 }]),
            ...(hasCardioInPool
              ? [{ label: 'Cardio endurance douce', categories: ['Cardio'], patterns: ['cardio' as MovementPattern], setRatio: 0.75 }]
              : []),
          ],
        };

  if (seancesParSemaine === 4 || seancesParSemaine === 5) {
    const isBeginner45 = level === 'debutant';
    const isShortSession45 = dureeMaxMin <= 45;
    const wantsThirdPec4Opt =
      seancesParSemaine === 4 &&
      !isBeginner45 &&
      !isShortSession45 &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse');
    const wantsExtraQuad45Opt =
      hasLoadedQuadPressOrExt &&
      !isBeginner45 &&
      !isShortSession45 &&
      (primaryGoal === 'prise_masse' ||
        primaryGoal === 'endurance' ||
        primaryGoal === 'perte_graisse' ||
        (level === 'avance' && primaryGoal === 'force'));
    const wantsAvanceMassSecondExtraQuad45Opt =
      hasLoadedQuadPressOrExt &&
      level === 'avance' &&
      !isShortSession45 &&
      primaryGoal === 'prise_masse';
    const wantsExtraHam45Opt =
      !isBeginner45 &&
      !isShortSession45 &&
      (hasLoadedMachineLegCurl
        ? primaryGoal === 'prise_masse' ||
          primaryGoal === 'endurance' ||
          primaryGoal === 'perte_graisse' ||
          (level === 'avance' && primaryGoal === 'force')
        : level === 'avance' &&
          (primaryGoal === 'prise_masse' ||
            primaryGoal === 'endurance' ||
            primaryGoal === 'remise_en_forme'));

    const optUpperA4: DayBlueprint = {
      nom: 'Haut Efficience A · Pôles groupés',
      focusTag: 'opt_upper_a',
      slots: [
        { label: 'Pectoraux polyarticulaire', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: mainSetRatio },
        { label: 'Dos tirage horizontal', categories: ['Dos'], patterns: ['pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
        { label: 'Épaules press', categories: ['Épaules'], patterns: ['push_vertical'], preferCompound: true },
        { label: 'Dos tirage vertical', categories: ['Dos'], patterns: ['pull_vertical'], preferCompound: true },
        { label: 'Triceps sur même poste', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'], setRatio: secondaryHypertrophy ? 0.95 : 0.85 },
        ...(!isBeginner45 && !isShortSession45
          ? [{ label: 'Biceps complémentaire', categories: ['Bras'], patterns: ['biceps' as MovementPattern], preferredMuscles: ['Biceps'], setRatio: secondaryHypertrophy ? 0.95 : 0.85 }]
          : []),
      ],
    };

    const optUpperB4: DayBlueprint = {
      nom: 'Haut Efficience B · Antagonistes',
      focusTag: 'opt_upper_b',
      slots: [
        { label: 'Dos tirage principal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
        { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: roomyHypertrophyOrStrength ? 1.15 : 1 },
        ...(!isBeginner45 && !isShortSession45 && primaryGoal !== 'remise_en_forme'
          ? [{ label: 'Dos tirage complémentaire', categories: ['Dos'], patterns: ['pull_horizontal' as MovementPattern, 'pull_vertical' as MovementPattern], preferCompound: true }]
          : []),
        { label: 'Épaules latérales / arrière', categories: ['Épaules'], patterns: isBeginner45 ? ['rear_delt_pull'] : ['delt_isolation', 'rear_delt_pull'] },
        ...(wantsThirdPec4Opt
          ? [{ label: 'Pectoraux isolation / angle 3', categories: ['Pectoraux'], patterns: ['push_horizontal' as MovementPattern], preferIsolation: true }]
          : []),
        { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
        ...((!isShortSession45 || secondaryHypertrophy) && !isBeginner45
          ? [{ label: 'Triceps complémentaire', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 }]
          : []),
        ...((!isShortSession45 || wantsEnduranceCore) && keepExtraForceCore
          ? [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
          : []),
      ],
    };

    const optUpperB5: DayBlueprint = {
      nom: 'Haut Efficience B · Antagonistes',
      focusTag: 'opt_upper_b',
      slots: [
        { label: 'Dos tirage principal', categories: ['Dos'], patterns: ['pull_vertical', 'pull_horizontal'], preferCompound: true, setRatio: mainSetRatio },
        { label: 'Pectoraux angle 2', categories: ['Pectoraux'], patterns: ['push_horizontal'], preferCompound: true, setRatio: roomyHypertrophyOrStrength ? 1.15 : 1 },
        ...(!isBeginner45 && !isShortSession45 && (primaryGoal === 'prise_masse' || primaryGoal === 'force')
          ? [{ label: 'Dos tirage complémentaire', categories: ['Dos'], patterns: ['pull_horizontal' as MovementPattern, 'pull_vertical' as MovementPattern], preferCompound: true }]
          : []),
        { label: 'Épaules latérales / arrière', categories: ['Épaules'], patterns: ['delt_isolation', 'rear_delt_pull'] },
        { label: 'Biceps sur même poste', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
        ...((!isShortSession45 || secondaryHypertrophy) && !isBeginner45
          ? [{ label: 'Triceps complémentaire', categories: ['Bras'], patterns: ['triceps' as MovementPattern], preferredMuscles: ['Triceps'], setRatio: 0.85 }]
          : []),
        ...((!isShortSession45 || wantsEnduranceCore) && !isBeginner45 && keepExtraForceCore
          ? [{ label: 'Gainage', categories: ['Abdominaux'], patterns: ['core' as MovementPattern], setRatio: wantsEnduranceCore ? 0.9 : 0.8 }]
          : []),
      ],
    };

    const optLowerA45: DayBlueprint = {
      nom: 'Bas Efficience A · Sans perte de temps',
      focusTag: 'opt_lower_a',
      slots: [
        { label: 'Quadriceps polyarticulaire', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true, setRatio: mainSetRatio },
        ...(wantsExtraQuad45Opt
          ? [{ label: 'Quadriceps isolation / angle 2', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant' as MovementPattern], preferredMuscles: ['Quadriceps'], preferIsolation: true }]
          : []),
        { label: 'Ischio-jambiers / Charnière', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true },
        { label: 'Fessiers / Unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior', 'glute_adduction'], preferredMuscles: ['Fessiers'], setRatio: 0.9 },
        { label: 'Mollets même poste', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
        { label: 'Gainage sol', categories: ['Abdominaux'], patterns: ['core'], setRatio: wantsEnduranceCore ? 0.95 : 0.85 },
      ],
    };

    const optLowerB45: DayBlueprint = {
      nom: 'Bas Efficience B · Chaîne postérieure',
      focusTag: 'opt_lower_b',
      slots: [
        { label: 'Ischio-jambiers principal', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'], preferCompound: true, setRatio: mainSetRatio },
        ...(wantsExtraHam45Opt
          ? [{ label: 'Ischio-jambiers isolation', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior' as MovementPattern], preferredMuscles: ['Ischio-jambiers'], preferIsolation: true }]
          : []),
        { label: 'Quadriceps unilatéral', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant'], preferredMuscles: ['Quadriceps'], preferCompound: true },
        ...(wantsAvanceMassSecondExtraQuad45Opt
          ? [{ label: 'Quadriceps presse / complémentaire', categories: ['Cuisses & Fessiers'], patterns: ['quad_dominant' as MovementPattern], preferredMuscles: ['Quadriceps'], preferCompound: true }]
          : []),
        { label: 'Fessiers ciblé', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction', 'hinge_posterior'], preferredMuscles: ['Fessiers'] },
        { label: 'Mollets', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
        wantsMetabolicCardio && dureeMaxMin > 35
          ? { label: 'Finisher métabolique / Cardio', categories: ['Cardio'], patterns: ['cardio'], setRatio: primaryGoal === 'perte_graisse' ? 0.85 : 0.68 }
          : { label: 'Gainage / Abdos', categories: ['Abdominaux'], patterns: ['core'], setRatio: wantsEnduranceCore ? 0.95 : 0.85 },
      ],
    };

    if (seancesParSemaine === 4) return [optUpperA4, optLowerA45, optUpperB4, optLowerB45];
    return [optPush, optPull, optLowerA45, optUpperB5, optLowerB45];
  }
  if (seancesParSemaine === 6) return [optPush, optPull, optLowerA, optPushB, optPullB, optLowerB];
  return [optPush, optPull, optLowerA, optRecovery, optPushB, optPullB, optLowerB];
}

function slotForPriorityCategory(
  category: string,
  indexLabel: string,
  focusTag = '',
): SlotRequirement {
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
    case 'Bras': {
      const armPattern: MovementPattern = focusTag.startsWith('push')
        ? 'triceps'
        : focusTag.startsWith('pull')
          ? 'biceps'
          : indexLabel === 'base'
            ? 'biceps'
            : 'triceps';
      return {
        label: `Priorité Bras (${indexLabel})`,
        categories: ['Bras'],
        patterns: [armPattern],
        preferredMuscles: [armPattern === 'biceps' ? 'Biceps' : 'Triceps'],
        setRatio: 1.15,
      };
    }
    case 'Quadriceps':
      return {
        label: `Priorité Quadriceps (${indexLabel})`,
        categories: ['Cuisses & Fessiers'],
        patterns: ['quad_dominant'],
        preferredMuscles: ['Quadriceps'],
        preferCompound: indexLabel === 'base',
        setRatio: 1.15,
      };
    case 'Ischio-jambiers':
      return {
        label: `Priorité Ischio-jambiers (${indexLabel})`,
        categories: ['Cuisses & Fessiers'],
        patterns: ['hinge_posterior'],
        preferredMuscles: ['Ischio-jambiers'],
        preferCompound: indexLabel === 'base',
        preferIsolation: indexLabel !== 'base',
        setRatio: 1.15,
      };
    case 'Fessiers':
      return {
        label: `Priorité Fessiers (${indexLabel})`,
        categories: ['Cuisses & Fessiers'],
        patterns: indexLabel === 'base' ? ['glute_adduction', 'hinge_posterior'] : ['glute_adduction'],
        preferredMuscles: ['Fessiers'],
        preferCompound: indexLabel === 'base',
        preferIsolation: indexLabel !== 'base',
        setRatio: 1.15,
      };
    case 'Biceps':
      return {
        label: `Priorité Biceps (${indexLabel})`,
        categories: ['Bras'],
        patterns: ['biceps'],
        preferredMuscles: ['Biceps'],
        preferIsolation: true,
        setRatio: 1.15,
      };
    case 'Triceps':
      return {
        label: `Priorité Triceps (${indexLabel})`,
        categories: ['Bras'],
        patterns: ['triceps'],
        preferredMuscles: ['Triceps'],
        preferIsolation: true,
        setRatio: 1.15,
      };
    case 'Cuisses & Fessiers':
      return {
        label: `Priorité Jambes (${indexLabel})`,
        categories: ['Cuisses & Fessiers'],
        patterns: indexLabel === 'base' ? ['quad_dominant'] : ['hinge_posterior'],
        preferredMuscles: indexLabel === 'base' ? ['Quadriceps'] : ['Ischio-jambiers'],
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

function isSplitDayCompatibleForCategory(
  focusTag: string,
  category: string,
  seancesParSemaine: number,
): boolean {
  const baseCategory = getPriorityBaseCategory(category);
  if (seancesParSemaine <= 3 || focusTag.startsWith('full')) return true;
  if (focusTag === 'recovery') return baseCategory === 'Abdominaux';
  if (focusTag.startsWith('lower')) {
    return (
      baseCategory === 'Cuisses & Fessiers' ||
      baseCategory === 'Mollets' ||
      baseCategory === 'Abdominaux'
    );
  }
  if (focusTag.startsWith('upper')) {
    return baseCategory !== 'Cuisses & Fessiers' && baseCategory !== 'Mollets';
  }
  if (focusTag.startsWith('push')) {
    if (category === 'Biceps') return false;
    return baseCategory === 'Pectoraux' || baseCategory === 'Épaules' || baseCategory === 'Bras';
  }
  if (focusTag.startsWith('pull')) {
    if (category === 'Triceps') return false;
    return baseCategory === 'Dos' || baseCategory === 'Bras';
  }
  return false;
}

function buildObjectiveBlueprints(
  seancesParSemaine: number,
  orderedGoals: FitnessGoal[],
  priorities: string[],
  level: FitnessLevel,
  dureeMaxMin: number,
  hasCardioInPool: boolean,
  extraOptions: BlueprintExtraOptions = {},
): DayBlueprint[] {
  const primaryGoal = orderedGoals[0] ?? 'remise_en_forme';
  const secondaryGoal = orderedGoals[1] ?? null;
  const tertiaryGoal = orderedGoals[2] ?? null;
  const validPriorities = priorities.filter((p) => PRIORITY_CATEGORY_SET.has(p));
  const isSlotPrioritized = (slot: SlotRequirement): boolean =>
    validPriorities.some((p) => slotMatchesPriority(slot, p));
  const p1 = validPriorities[0] ?? null;
  const p2 = validPriorities[1] ?? null;
  const p3 = validPriorities[2] ?? null;

  // Base structure starts from balanced anatomy, then reshapes splits & slots around goal hierarchy + priority order
  const blueprints = buildBalancedBlueprints(
    seancesParSemaine,
    orderedGoals,
    level,
    hasCardioInPool,
    { ...extraOptions, dureeMaxMin },
  ).map((bp) => ({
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

  let addedP1AngleCount = 0;
  const isBeginnerHighFreq = level === 'debutant' && seancesParSemaine >= 5;
  let addedEnduranceAbSlots = 0;
  const baseAbSlotsCount = blueprints.reduce(
    (acc, d) =>
      acc +
      d.slots.filter((s) => getSlotTargetMusclesForVolume(s).includes('Abdominaux')).length,
    0,
  );
  const countWeeklySlotsForTargets = (
    targets: ReadonlyArray<string>,
  ): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const m of targets) {
      let c = 0;
      for (const d of blueprints) {
        for (const s of d.slots) {
          if (getSlotTargetMusclesForVolume(s).includes(m)) c++;
        }
      }
      counts.set(m, c);
    }
    return counts;
  };
  const getBeginnerMaxSlots = (muscle: string): number => {
    if (
      muscle === 'Épaules' ||
      muscle === 'Abdominaux' ||
      muscle === 'Biceps' ||
      muscle === 'Triceps' ||
      muscle === 'Ischio-jambiers' ||
      muscle === 'Fessiers' ||
      muscle === 'Mollets' ||
      muscle === 'Lombaires'
    ) {
      return 2;
    }
    if (muscle === 'Quadriceps') return 3;
    if (muscle === 'Dos' || muscle === 'Pectoraux') return 4;
    return 3;
  };
  const exceedsBeginnerHighFreqSlotBudget = (slot: SlotRequirement): boolean => {
    if (!isBeginnerHighFreq) return false;
    const targets = getSlotTargetMusclesForVolume(slot);
    const counts = countWeeklySlotsForTargets(targets);
    return targets.some((m) => (counts.get(m) ?? 0) >= getBeginnerMaxSlots(m));
  };

  const getExplicitForceAccessoryMuscle = (
    s: SlotRequirement,
  ): 'Biceps' | 'Triceps' | 'Abdominaux' | null => {
    // Only count slots explicitly dedicated to a single accessory muscle (never mixed/other-category slots)
    if (s.categories.length !== 1) return null;
    const cat = s.categories[0];
    if (cat === 'Abdominaux') return 'Abdominaux';
    if (cat === 'Bras') {
      if (s.preferredMuscles && s.preferredMuscles.length > 0) {
        if (s.preferredMuscles.length !== 1) return null;
        if (s.preferredMuscles[0] === 'Biceps') return 'Biceps';
        if (s.preferredMuscles[0] === 'Triceps') return 'Triceps';
        return null;
      }
      const hasBi = Boolean(s.patterns?.includes('biceps'));
      const hasTri = Boolean(s.patterns?.includes('triceps'));
      if (hasBi && !hasTri) return 'Biceps';
      if (hasTri && !hasBi) return 'Triceps';
    }
    return null;
  };
  const shaped: DayBlueprint[] = [];
  const countKeptForceAccessory = (
    muscle: 'Biceps' | 'Triceps' | 'Abdominaux',
    currentDaySlots: ReadonlyArray<SlotRequirement>,
  ): number => {
    let total = 0;
    for (const d of shaped) {
      for (const existing of d.slots) {
        if (getExplicitForceAccessoryMuscle(existing) === muscle) total++;
      }
    }
    for (const existing of currentDaySlots) {
      if (getExplicitForceAccessoryMuscle(existing) === muscle) total++;
    }
    return total;
  };
  for (let dayIdx = 0; dayIdx < blueprints.length; dayIdx++) {
    const bp = blueprints[dayIdx];
    let nextSlots = [...bp.slots];

    // 1. Goal-specific structural shaping (primary + secondary + tertiary)
    if (primaryGoal === 'force') {
      // Concentrate on heavier core compounds without dropping protected groups (Épaules, Mollets, majors, priorities) by position,
      // and keep non-redundant accessories (Biceps, Triceps, Abdominaux) under a reasoned weekly budget computed from actually kept slots.
      const isAccessoryMassBoost = secondaryGoal === 'prise_masse';
      const isAccessoryEnduranceBoost =
        secondaryGoal === 'endurance' || tertiaryGoal === 'endurance';
      const getForceAccessoryMaxSlots = (muscle: 'Biceps' | 'Triceps' | 'Abdominaux'): number => {
        if (muscle === 'Abdominaux') {
          if (
            (dureeMaxMin <= 45 || seancesParSemaine <= 2 || level === 'debutant') &&
            !isAccessoryEnduranceBoost &&
            !isAccessoryMassBoost
          ) {
            return 1;
          }
          return 2;
        }
        // Biceps / Triceps
        if (dureeMaxMin <= 45 && !isAccessoryMassBoost) {
          return 1;
        }
        return 2;
      };
      const isProtectedForceSlot = (s: SlotRequirement, idx: number): boolean =>
        idx < 2 ||
        isSlotPrioritized(s) ||
        s.categories.includes('Dos') ||
        s.categories.includes('Cuisses & Fessiers') ||
        s.categories.includes('Pectoraux') ||
        s.categories.includes('Épaules') ||
        s.categories.includes('Mollets') ||
        s.categories.includes('Cardio');
      const dayKeptAccessories = new Set<'Biceps' | 'Triceps' | 'Abdominaux'>();
      const dayKeptArmAccessory = new Set<'Biceps' | 'Triceps'>();
      const keptSlots: SlotRequirement[] = [];
      for (let idx = 0; idx < nextSlots.length; idx++) {
        const s = nextSlots[idx];
        const explicitAccessory = getExplicitForceAccessoryMuscle(s);
        if (isProtectedForceSlot(s, idx)) {
          keptSlots.push(s);
          if (explicitAccessory) {
            dayKeptAccessories.add(explicitAccessory);
            if (explicitAccessory === 'Biceps' || explicitAccessory === 'Triceps') {
              dayKeptArmAccessory.add(explicitAccessory);
            }
          }
          continue;
        }

        if (!explicitAccessory) {
          keptSlots.push(s);
          continue;
        }

        // Skip redundant accessory already placed on the same day or past its live weekly cap
        const alreadyOnDay = dayKeptAccessories.has(explicitAccessory);
        const withinWeeklyBudget =
          countKeptForceAccessory(explicitAccessory, keptSlots) <
          getForceAccessoryMaxSlots(explicitAccessory);
        // On tight 45 min sessions, distribute single arm slots across separate upper days only when a future slot is guaranteed to survive
        const tightArmStack =
          dureeMaxMin <= 45 &&
          !isAccessoryMassBoost &&
          dayKeptArmAccessory.size > 0 &&
          (explicitAccessory === 'Biceps' || explicitAccessory === 'Triceps') &&
          blueprints.some(
            (otherBp, otherIdx) =>
              otherIdx > dayIdx &&
              otherBp.slots.some(
                (os) =>
                  getExplicitForceAccessoryMuscle(os) === explicitAccessory &&
                  (isSlotPrioritized(os) ||
                    !p1 ||
                    !isSplitDayCompatibleForCategory(otherBp.focusTag, p1, seancesParSemaine)),
              ),
          );

        if (!alreadyOnDay && withinWeeklyBudget && !tightArmStack) {
          keptSlots.push(s);
          dayKeptAccessories.add(explicitAccessory);
          if (explicitAccessory === 'Biceps' || explicitAccessory === 'Triceps') {
            dayKeptArmAccessory.add(explicitAccessory);
          }
        }
      }

      nextSlots = keptSlots.map((s, idx) => {
        if (idx < 2) return { ...s, preferCompound: true, setRatio: 1.25 };
        if (seancesParSemaine >= 6 && s.categories.includes('Bras') && !isSlotPrioritized(s)) {
          return { ...s, setRatio: Math.min(s.setRatio ?? 1, 0.75) };
        }
        return { ...s, setRatio: s.setRatio ?? 1 };
      });
    } else if (primaryGoal === 'perte_graisse') {
      const hasCardio = nextSlots.some((s) => s.categories.includes('Cardio'));
      if (hasCardioInPool && !hasCardio && (dayIdx % 2 === 1 || seancesParSemaine <= 2)) {
        if (seancesParSemaine <= 3) {
          if (nextSlots.length >= 7) {
            let popIdx = nextSlots.findIndex((s) => s.categories.includes('Abdominaux'));
            if (popIdx === -1) {
              popIdx = nextSlots.findIndex(
                (s) => s.categories.includes('Bras') && !isSlotPrioritized(s),
              );
            }
            if (popIdx !== -1) {
              nextSlots.splice(popIdx, 1);
            }
          }
        } else if (nextSlots.length >= 6) {
          nextSlots.pop();
        }
        nextSlots.push({
          label: 'Bloc métabolique / Cardio',
          categories: ['Cardio'],
          patterns: ['cardio'],
          setRatio: 0.85,
        });
      }
      if (secondaryGoal === 'force' || tertiaryGoal === 'force') {
        nextSlots = nextSlots.map((s, idx) =>
          idx === 0
            ? { ...s, preferCompound: true, setRatio: Math.max(s.setRatio ?? 1, 1.15) }
            : s,
        );
      }
    } else if (primaryGoal === 'prise_masse') {
      if (nextSlots.length < 6 && dayIdx === 0 && !p1 && !isBeginnerHighFreq) {
        nextSlots.push({
          label: 'Hypertrophie angle complémentaire',
          categories: bp.focusTag.includes('lower') ? ['Cuisses & Fessiers'] : ['Épaules'],
          patterns: bp.focusTag.includes('lower') ? ['hinge_posterior'] : ['delt_isolation'],
          preferIsolation: true,
        });
      }
      if (secondaryGoal === 'force') {
        nextSlots = nextSlots.map((s, idx) =>
          idx === 0
            ? { ...s, preferCompound: true, setRatio: Math.max(s.setRatio ?? 1, 1.15) }
            : s,
        );
      }
      if (
        hasCardioInPool &&
        (secondaryGoal === 'perte_graisse' || tertiaryGoal === 'perte_graisse') &&
        dayIdx === blueprints.length - 1 &&
        !nextSlots.some((s) => s.categories.includes('Cardio')) &&
        nextSlots.length < 6
      ) {
        nextSlots.push({
          label: 'Finisher métabolique léger',
          categories: ['Cardio'],
          patterns: ['cardio'],
          setRatio: secondaryGoal === 'perte_graisse' ? 0.75 : 0.65,
        });
      }
    } else if (primaryGoal === 'endurance') {
      const canAddEnduranceCore =
        !nextSlots.some((s) => s.categories.includes('Abdominaux')) &&
        nextSlots.length < 6 &&
        (!isBeginnerHighFreq || baseAbSlotsCount + addedEnduranceAbSlots < 3);
      if (canAddEnduranceCore) {
        nextSlots.push({
          label: 'Endurance gainage',
          categories: ['Abdominaux'],
          patterns: ['core'],
          setRatio: 1,
        });
        addedEnduranceAbSlots++;
      }
      if (secondaryGoal === 'force' || tertiaryGoal === 'force') {
        nextSlots = nextSlots.map((s, idx) =>
          idx === 0
            ? { ...s, preferCompound: true, setRatio: Math.max(s.setRatio ?? 1, 1.1) }
            : s,
        );
      }
      if (
        hasCardioInPool &&
        (secondaryGoal === 'perte_graisse' || tertiaryGoal === 'perte_graisse') &&
        dayIdx === blueprints.length - 1 &&
        !nextSlots.some((s) => s.categories.includes('Cardio')) &&
        nextSlots.length < 6
      ) {
        nextSlots.push({
          label: 'Endurance cardio',
          categories: ['Cardio'],
          patterns: ['cardio'],
          setRatio: 0.75,
        });
      }
    } else if (primaryGoal === 'remise_en_forme') {
      if (secondaryGoal === 'force') {
        nextSlots = nextSlots.map((s, idx) =>
          idx === 0 ? { ...s, preferCompound: true, setRatio: Math.max(s.setRatio ?? 1, 1.1) } : s,
        );
      }
    }

    // 2. Priority muscle ordering & reinforcement strictly on split-compatible days (p1 > p2 > p3)
    const p1Compatible = p1
      ? isSplitDayCompatibleForCategory(bp.focusTag, p1, seancesParSemaine)
      : false;

    if (p1 && p1Compatible) {
      const hasP1 = nextSlots.some((s) => slotMatchesPriority(s, p1));

      if (hasP1) {
        // Move priority #1 slot(s) to the very front of the session (fresh CNS)
        const p1Slots = nextSlots
          .filter((s) => slotMatchesPriority(s, p1))
          .map((s) => ({
            ...s,
            ...(p1 === 'Quadriceps'
              ? {
                  patterns: ['quad_dominant' as MovementPattern],
                  preferredMuscles: ['Quadriceps'],
                }
              : {}),
            setRatio: Math.max(s.setRatio ?? 1, primaryGoal === 'force' ? 1.25 : 1.15),
          }));
        const others = nextSlots.filter((s) => !slotMatchesPriority(s, p1));
        nextSlots = [...p1Slots, ...others];

        // Add second angle/isolation for priority #1 on compatible days where p1 has < 2 slots (alternating / first opportunity)
        if (p1Slots.length < 2 && addedP1AngleCount === 0) {
          const baseSecondAngle = slotForPriorityCategory(p1, 'angle 2', bp.focusTag);
          const dayHasDeltIso = p1Slots.some((s) => s.patterns?.includes('delt_isolation'));
          const secondAngle: SlotRequirement =
            p1 === 'Épaules' && dayHasDeltIso
              ? {
                  ...baseSecondAngle,
                  patterns: ['push_vertical'],
                  preferCompound: true,
                  preferIsolation: false,
                }
              : {
                  ...baseSecondAngle,
                  preferCompound: false,
                  preferIsolation: true,
                };
          if (!exceedsBeginnerHighFreqSlotBudget(secondAngle)) {
            if (nextSlots.length < 6) {
              nextSlots.splice(p1Slots.length, 0, secondAngle);
              addedP1AngleCount++;
            } else {
              const p1IsPush = p1 === 'Pectoraux' || p1 === 'Épaules';
              const getLiveDaySlots = (idx: number): SlotRequirement[] => {
                if (idx === dayIdx) return nextSlots;
                return idx < shaped.length ? shaped[idx].slots : blueprints[idx].slots;
              };
              const countWeeklySlotsForCategory = (cat: string): number => {
                let total = 0;
                for (let i = 0; i < blueprints.length; i++) {
                  total += getLiveDaySlots(i).filter((os) => os.categories.includes(cat)).length;
                }
                return total;
              };
              const countWeeklySlotsForMuscle = (muscle: string): number => {
                let total = 0;
                for (let i = 0; i < blueprints.length; i++) {
                  total += getLiveDaySlots(i).filter((os) =>
                    getSlotTargetMusclesForVolume(os).includes(muscle),
                  ).length;
                }
                return total;
              };
              const isSafeToDrop = (s: SlotRequirement): boolean => {
                const cat = s.categories[0];
                if (!cat || isSlotPrioritized(s)) return false;
                if (p1IsPush && cat === 'Dos') return false;
                if (cat === 'Dos' && nextSlots.filter((x) => x.categories.includes('Dos')).length <= 1) {
                  return false;
                }
                const coveredElsewhere = blueprints.some(
                  (_, otherIdx) =>
                    otherIdx !== dayIdx &&
                    getLiveDaySlots(otherIdx).some((os) => os.categories.includes(cat)),
                );
                if (!coveredElsewhere) return false;
                const slotMuscles = getSlotTargetMusclesForVolume(s);
                if (slotMuscles.length > 0) {
                  for (const m of slotMuscles) {
                    const remainingForMuscle = countWeeklySlotsForMuscle(m) - 1;
                    if (remainingForMuscle < 1) return false;
                    if (
                      (m === 'Pectoraux' || m === 'Épaules' || m === 'Dos') &&
                      remainingForMuscle < 2
                    ) {
                      return false;
                    }
                  }
                }
                const remainingCatInWeek = countWeeklySlotsForCategory(cat) - 1;
                if (
                  (cat === 'Pectoraux' || cat === 'Épaules' || cat === 'Dos') &&
                  remainingCatInWeek < 2
                ) {
                  return false;
                }
                return true;
              };
              const isRedundantAccessory = (s: SlotRequirement, tricepsOnly: boolean): boolean => {
                const cat = s.categories[0];
                if (!cat) return false;
                if (tricepsOnly) {
                  return cat === 'Bras' && Boolean(s.patterns?.includes('triceps'));
                }
                return cat === 'Bras' || cat === 'Abdominaux' || cat === 'Mollets';
              };

              let replaceIdx = p1IsPush
                ? nextSlots.findIndex((s) => isSafeToDrop(s) && isRedundantAccessory(s, true))
                : -1;
              if (replaceIdx === -1) {
                replaceIdx = nextSlots.findIndex(
                  (s) => isSafeToDrop(s) && isRedundantAccessory(s, false),
                );
              }
              if (replaceIdx === -1) {
                replaceIdx = nextSlots.findIndex((s) => isSafeToDrop(s));
              }
              if (replaceIdx !== -1) {
                nextSlots.splice(replaceIdx, 1);
                nextSlots.splice(p1Slots.length, 0, secondAngle);
                addedP1AngleCount++;
              }
            }
          }
        }
      } else if (nextSlots.length < 6) {
        const basePrioritySlot = slotForPriorityCategory(p1, 'base', bp.focusTag);
        if (!exceedsBeginnerHighFreqSlotBudget(basePrioritySlot)) {
          nextSlots.unshift(basePrioritySlot);
        }
      }

      // Guardrail: if p1 is a push group (Pectoraux/Épaules) and a pull slot was bumped on an upper/full day, keep at least 1 Dos slot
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

    const orderPriorityAfterP1 = (prio: string | null, ratio: number) => {
      if (!prio) return;
      if (!isSplitDayCompatibleForCategory(bp.focusTag, prio, seancesParSemaine)) return;
      const prioSlots = nextSlots
        .filter((s) => slotMatchesPriority(s, prio) && (!p1 || !slotMatchesPriority(s, p1)))
        .map((s) => ({ ...s, setRatio: Math.max(s.setRatio ?? 1, ratio) }));
      if (prioSlots.length > 0) {
        const p1Prefix =
          p1 && p1Compatible ? nextSlots.filter((s) => slotMatchesPriority(s, p1)) : [];
        const rest = nextSlots.filter(
          (s) =>
            (!p1 || !p1Compatible || !slotMatchesPriority(s, p1)) &&
            !slotMatchesPriority(s, prio),
        );
        nextSlots = [...p1Prefix, ...prioSlots, ...rest];
      }
    };

    orderPriorityAfterP1(p3, 1.05);
    orderPriorityAfterP1(p2, 1.1);

    const cleanBaseName = bp.nom.split('·')[0].trim();
    const dayDisplaysP1 = Boolean(
      p1 && p1Compatible && nextSlots.some((s) => slotMatchesPriority(s, p1)),
    );
    shaped.push({
      ...bp,
      nom: `${cleanBaseName} · ${goalPrefix}${dayDisplaysP1 ? ` (${p1})` : ''}`,
      slots: nextSlots,
    });
  }

  // 3. Guarantee every selected priority (p1, p2, p3) is represented in at least one compatible day across the week
  for (const prio of validPriorities) {
    const alreadyCovered = shaped.some((day) =>
      day.slots.some((s) => slotMatchesPriority(s, prio)),
    );
    if (alreadyCovered) continue;

    const targetDayIdx = shaped.findIndex((day) =>
      isSplitDayCompatibleForCategory(day.focusTag, prio, seancesParSemaine),
    );
    if (targetDayIdx === -1) continue;

    const targetDay = shaped[targetDayIdx];
    const addedSlot = slotForPriorityCategory(prio, 'base', targetDay.focusTag);
    if (targetDay.slots.length < 6) {
      const insertAt =
        p1 && targetDay.slots.some((s) => slotMatchesPriority(s, p1))
          ? targetDay.slots.filter((s) => slotMatchesPriority(s, p1)).length
          : 0;
      targetDay.slots.splice(insertAt, 0, addedSlot);
    } else {
      for (let i = targetDay.slots.length - 1; i >= 0; i--) {
        const cat = targetDay.slots[i].categories[0];
        if (!cat || !isSlotPrioritized(targetDay.slots[i])) {
          targetDay.slots.splice(i, 1, addedSlot);
          break;
        }
      }
    }
  }

  return shaped;
}

function getStrategyBlueprints(
  strategie: Exclude<ProgrammeStrategie, 'manuel'>,
  seancesParSemaine: number,
  orderedGoals: FitnessGoal[],
  priorities: string[],
  level: FitnessLevel,
  dureeMaxMin: number,
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
  hasCardioInPool: boolean,
  extraOptions: BlueprintExtraOptions = {},
): DayBlueprint[] {
  switch (strategie) {
    case 'equilibre':
      return buildBalancedBlueprints(seancesParSemaine, orderedGoals, level, hasCardioInPool, {
        ...extraOptions,
        dureeMaxMin,
      });
    case 'optimise':
      return buildOptimizedBlueprints(
        seancesParSemaine,
        orderedGoals,
        level,
        dureeMaxMin,
        transitions,
        hasCardioInPool,
        {
          ...extraOptions,
          hasShoulderPriority: priorities.some((p) => p === 'Épaules'),
        },
      );
    case 'objectif':
      return buildObjectiveBlueprints(
        seancesParSemaine,
        orderedGoals,
        priorities,
        level,
        dureeMaxMin,
        hasCardioInPool,
        extraOptions,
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
      const prevCat = getExerciseTransitionCategory(day.exercices[i - 1]);
      const curCat = getExerciseTransitionCategory(day.exercices[i]);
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

const VOLUME_TRACKER_ROUND_2 = (v: number): number => Math.round(v * 100) / 100;

function getSlotTargetMusclesForVolume(slot: SlotRequirement): string[] {
  if (slot.preferredMuscles && slot.preferredMuscles.length > 0) {
    return slot.preferredMuscles;
  }
  if (slot.categories.includes('Pectoraux')) return ['Pectoraux'];
  if (slot.categories.includes('Épaules')) return ['Épaules'];
  if (slot.categories.includes('Abdominaux')) return ['Abdominaux'];
  if (slot.categories.includes('Mollets')) return ['Mollets'];
  if (slot.categories.includes('Dos')) {
    if (
      slot.patterns?.includes('back_shrug') &&
      !slot.patterns.includes('pull_horizontal') &&
      !slot.patterns.includes('pull_vertical')
    ) {
      return ['Trapèzes'];
    }
    if (
      slot.patterns?.includes('back_lumbar') &&
      !slot.patterns.includes('pull_horizontal') &&
      !slot.patterns.includes('pull_vertical')
    ) {
      return ['Lombaires'];
    }
    return ['Dos'];
  }
  if (slot.categories.includes('Bras')) {
    const hasBi = Boolean(slot.patterns?.includes('biceps'));
    const hasTri = Boolean(slot.patterns?.includes('triceps'));
    if (hasBi && !hasTri) return ['Biceps'];
    if (hasTri && !hasBi) return ['Triceps'];
    return ['Biceps', 'Triceps'];
  }
  if (slot.categories.includes('Cuisses & Fessiers')) {
    const hasQuad = Boolean(slot.patterns?.includes('quad_dominant'));
    const hasHinge = Boolean(slot.patterns?.includes('hinge_posterior'));
    const hasGlute = Boolean(slot.patterns?.includes('glute_adduction'));
    const out: string[] = [];
    if (hasQuad) out.push('Quadriceps');
    if (hasHinge) out.push('Ischio-jambiers');
    if (hasGlute) out.push('Fessiers');
    return out.length > 0 ? out : ['Quadriceps', 'Ischio-jambiers'];
  }
  return [];
}

function countRemainingSlotsForMuscle(
  muscle: string,
  blueprints: ReadonlyArray<DayBlueprint>,
  dayIdx: number,
  slotIdx: number,
): number {
  let count = 1; // Current slot
  for (let d = dayIdx; d < blueprints.length; d++) {
    const startSlot = d === dayIdx ? slotIdx + 1 : 0;
    const slots = blueprints[d].slots;
    for (let s = startSlot; s < slots.length; s++) {
      const targets = getSlotTargetMusclesForVolume(slots[s]);
      if (targets.includes(muscle)) {
        count += targets.length === 1 ? 1 : 0.5;
      }
    }
  }
  return Math.max(1, Math.ceil(count));
}

function estimateRemainingIndirectLoadForMuscle(
  muscle: string,
  blueprints: ReadonlyArray<DayBlueprint>,
  dayIdx: number,
  slotIdx: number,
): number {
  let reserve = 0;
  for (let d = dayIdx; d < blueprints.length; d++) {
    const startSlot = d === dayIdx ? slotIdx + 1 : 0;
    const slots = blueprints[d].slots;
    for (let s = startSlot; s < slots.length; s++) {
      const slot = slots[s];
      const targets = getSlotTargetMusclesForVolume(slot);
      if (targets.includes(muscle)) continue;

      if (targets.includes('Pectoraux') && !slot.preferIsolation) {
        if (muscle === 'Épaules') reserve += 0.5;
        if (muscle === 'Triceps') reserve += 1.0;
      }
      if (targets.includes('Épaules') && slot.patterns?.includes('push_vertical')) {
        if (muscle === 'Triceps') reserve += 1.0;
      }
      if (targets.includes('Dos') && !slot.preferIsolation) {
        if (muscle === 'Épaules') reserve += 0.5;
        if (muscle === 'Biceps') reserve += 1.0;
      }
      if (targets.includes('Quadriceps') && !slot.preferIsolation) {
        if (muscle === 'Fessiers') reserve += 1.0;
      }
      if (targets.includes('Ischio-jambiers') && !slot.preferIsolation) {
        if (muscle === 'Fessiers') reserve += 1.0;
        if (muscle === 'Lombaires') reserve += 0.5;
      }
    }
  }
  return VOLUME_TRACKER_ROUND_2(reserve);
}

function computeExerciseDirectDaySets(
  muscle: string,
  currentDayExercises: ReadonlyArray<GeneratedExercisePlan>,
): number {
  let sum = 0;
  for (const ex of currentDayExercises) {
    if (ex.musclesPrincipaux.includes(muscle)) {
      sum += ex.nombreSeries;
    }
  }
  return sum;
}

export function computeCalibratedSets(params: {
  picked: ExerciceCatalogItem;
  slot: SlotRequirement;
  slotIdx: number;
  dayIdx: number;
  blueprints: ReadonlyArray<DayBlueprint>;
  weeklySummaryMap: ReadonlyMap<string, MuscleVolumeSummary>;
  volumeTargets: WeeklyVolumeTargetsPlan;
  unitContribution: ReadonlyArray<MuscleVolumeSummary>;
  prescription: GoalParams;
  profile: UserProfile;
  strategie: Exclude<ProgrammeStrategie, 'manuel'>;
  secondaryGoal: FitnessGoal | null;
  currentDayExercises: ReadonlyArray<GeneratedExercisePlan>;
}): number {
  const {
    picked,
    slot,
    slotIdx,
    dayIdx,
    blueprints,
    weeklySummaryMap,
    volumeTargets,
    unitContribution,
    prescription,
    profile,
    strategie,
    secondaryGoal,
    currentDayExercises,
  } = params;

  const primaryGoal = volumeTargets.objectifPrincipal;
  if (picked.categorie === 'Cardio') {
    return primaryGoal === 'perte_graisse' || primaryGoal === 'endurance' ? 3 : 2;
  }

  const minPerEx = 2;
  const levelCap =
    profile.niveau === 'debutant' || primaryGoal === 'remise_en_forme' ? 3 : 4;
  const legacyBase = clampNumber(
    Math.round(prescription.baseSets * (slot.setRatio ?? 1)),
    minPerEx,
    levelCap,
  );

  const progressOptions = {
    preferPriorityBoost: strategie === 'objectif',
    secondaryGoal,
  };

  let desired = legacyBase;
  const primaryContributions = unitContribution.filter((u) => u.seriesDirectes > 0);
  const trackedPrimaries = primaryContributions.filter(
    (u) => volumeTargets.ciblesParMuscle[u.muscle]?.estGroupePrincipalSuivi,
  );

  if (trackedPrimaries.length > 0) {
    let coPrimaryDesired = minPerEx;
    const hasUpperPushPriority = volumeTargets.prioritesNormalisees.some(
      (p) =>
        p.muscle === 'Pectoraux' ||
        p.muscle === 'Épaules' ||
        p.muscle === 'Triceps',
    );

    for (const primary of trackedPrimaries) {
      const target = volumeTargets.ciblesParMuscle[primary.muscle];
      if (!target || !target.estGroupePrincipalSuivi) continue;

      const progress = getMuscleVolumeProgress(
        weeklySummaryMap.get(primary.muscle),
        target,
        progressOptions,
      );
      const remainingSlots = countRemainingSlotsForMuscle(
        primary.muscle,
        blueprints,
        dayIdx,
        slotIdx,
      );

      const antagonistDosTarget =
        primary.muscle === 'Dos' &&
        target.amortiParEnveloppe &&
        hasUpperPushPriority
          ? Math.min(
              target.maxDirect,
              Math.max(target.cibleMax, Math.round(target.cibleMax * 1.15)),
            )
          : progress.cibleOperationnelle;

      const effectiveProgress =
        antagonistDosTarget > progress.cibleOperationnelle
          ? {
              ...progress,
              cibleOperationnelle: antagonistDosTarget,
              manqueOperationnel: Math.max(0, antagonistDosTarget - progress.seriesDirectes),
            }
          : progress;

      let muscleDesired = legacyBase;
      if (effectiveProgress.manqueOperationnel > 0) {
        let paceSets = Math.ceil(effectiveProgress.manqueOperationnel / remainingSlots);
        if (slot.setRatio !== undefined && slot.setRatio <= 0.6) {
          paceSets = Math.min(paceSets, legacyBase);
        } else if (
          slot.setRatio !== undefined &&
          slot.setRatio < 0.7 &&
          effectiveProgress.manqueMinDirect === 0
        ) {
          paceSets = Math.min(paceSets, legacyBase);
        }
        if (
          slot.preferIsolation &&
          effectiveProgress.manqueCibleMin === 0 &&
          target.prioriteRang === 0
        ) {
          paceSets = Math.min(paceSets, 3);
        }
        if (
          prescription.restSec >= 120 &&
          profile.dureeMaxSeanceMin <= 65 &&
          target.prioriteRang === 0 &&
          !slot.preferCompound &&
          (effectiveProgress.manqueMinDirect === 0 || target.amortiParEnveloppe)
        ) {
          paceSets = Math.min(paceSets, legacyBase);
        }
        if (profile.dureeMaxSeanceMin <= 35) {
          paceSets = Math.min(paceSets, legacyBase);
        }
        muscleDesired = clampNumber(paceSets, minPerEx, levelCap);
      } else if (effectiveProgress.seriesDirectes >= target.cibleMax) {
        muscleDesired = minPerEx;
      } else {
        const roomToMax = Math.max(0, target.cibleMax - effectiveProgress.seriesDirectes);
        muscleDesired = clampNumber(
          Math.min(legacyBase, Math.ceil(roomToMax / remainingSlots)),
          minPerEx,
          levelCap,
        );
      }

      coPrimaryDesired = Math.max(coPrimaryDesired, muscleDesired);
    }

    desired = coPrimaryDesired;
  }

  const maxPerSessionMuscle =
    profile.niveau === 'debutant' ? 6 : profile.niveau === 'intermediaire' ? 8 : 10;

  for (const u of unitContribution) {
    const target = volumeTargets.ciblesParMuscle[u.muscle];
    if (!target) continue;
    const progress = getMuscleVolumeProgress(
      weeklySummaryMap.get(u.muscle),
      target,
      progressOptions,
    );

    if (u.seriesDirectes > 0) {
      const alreadyToday = computeExerciseDirectDaySets(u.muscle, currentDayExercises);
      const remainingSessionRoom = Math.max(0, maxPerSessionMuscle - alreadyToday);
      desired =
        remainingSessionRoom < minPerEx
          ? minPerEx
          : Math.min(desired, remainingSessionRoom);

      const maxByDirect = Math.floor(progress.margeDirecte / u.seriesDirectes);
      desired = Math.min(desired, Math.max(minPerEx, maxByDirect));
    }

    const effPerSet = u.seriesDirectes + u.seriesIndirectesPonderees;
    if (effPerSet > 0) {
      const maxByEff = Math.floor((progress.margeEffective + 1e-6) / effPerSet);
      desired = Math.min(desired, Math.max(minPerEx, maxByEff));

      if (u.seriesDirectes > 0 && progress.manqueMinDirect === 0) {
        const futureIndirect = estimateRemainingIndirectLoadForMuscle(
          u.muscle,
          blueprints,
          dayIdx,
          slotIdx,
        );
        if (futureIndirect > 0) {
          const budgetAfterReserve = Math.max(0, progress.margeEffective - futureIndirect);
          const reservedMaxEff = Math.floor((budgetAfterReserve + 1e-6) / effPerSet);
          desired = Math.min(desired, Math.max(minPerEx, reservedMaxEff));
        }
      }
    }
  }

  return clampNumber(desired, minPerEx, levelCap);
}

function evaluateCandidateVolumeGuidance(params: {
  unitContribution: ReadonlyArray<MuscleVolumeSummary>;
  plannedSets: number;
  weeklySummaryMap: ReadonlyMap<string, MuscleVolumeSummary>;
  volumeTargets: WeeklyVolumeTargetsPlan;
  progressOptions: { preferPriorityBoost: boolean; secondaryGoal: FitnessGoal | null };
  currentDayExercises?: ReadonlyArray<GeneratedExercisePlan>;
  maxPerSessionMuscle?: number;
}): {
  deltaScore: number;
  primaryExceedsMinCeiling: boolean;
  anyExceedsMinCeiling: boolean;
  primaryAtHardCeiling: boolean;
  hasDeficitPriorityPrimary: boolean;
  exceedsSessionCapSafely: boolean;
} {
  const {
    unitContribution,
    plannedSets,
    weeklySummaryMap,
    volumeTargets,
    progressOptions,
    currentDayExercises,
    maxPerSessionMuscle,
  } = params;

  let deltaScore = 0;
  let primaryExceedsMinCeiling = false;
  let anyExceedsMinCeiling = false;
  let primaryAtHardCeiling = false;
  let hasDeficitPriorityPrimary = false;
  let exceedsSessionCapSafely = false;

  for (const u of unitContribution) {
    const target = volumeTargets.ciblesParMuscle[u.muscle];
    if (!target) continue;

    const progress = getMuscleVolumeProgress(
      weeklySummaryMap.get(u.muscle),
      target,
      progressOptions,
    );

    const minAddDirect = u.seriesDirectes * 2;
    const minAddEff = (u.seriesDirectes + u.seriesIndirectesPonderees) * 2;
    const planAddDirect = u.seriesDirectes * plannedSets;
    const planAddEff = (u.seriesDirectes + u.seriesIndirectesPonderees) * plannedSets;

    if (
      !target.atteignableMateriel &&
      u.seriesDirectes === 0 &&
      progress.seriesDirectes === 0 &&
      planAddEff <= progress.margeEffective + 1e-6
    ) {
      continue;
    }

    if (u.seriesDirectes > 0) {
      if (currentDayExercises && maxPerSessionMuscle !== undefined) {
        const alreadyToday = computeExerciseDirectDaySets(u.muscle, currentDayExercises);
        if (alreadyToday + minAddDirect > maxPerSessionMuscle) {
          deltaScore -= 140;
          if (progress.manqueMinDirect === 0 && target.prioriteRang === 0) {
            exceedsSessionCapSafely = true;
          }
        }
      }

      if (minAddDirect > progress.margeDirecte || minAddEff > progress.margeEffective + 1e-6) {
        deltaScore -= 260;
        primaryExceedsMinCeiling = true;
        anyExceedsMinCeiling = true;
        if (progress.manqueMinDirect === 0) {
          primaryAtHardCeiling = true;
        }
      } else if (
        planAddDirect > progress.margeDirecte ||
        planAddEff > progress.margeEffective + 1e-6
      ) {
        deltaScore -= 110;
      } else {
        if (target.atteignableMateriel) {
          if (progress.manqueMinDirect > 0) {
            deltaScore += target.estGroupePrincipalSuivi ? 32 : 16;
          } else if (progress.manqueCibleMin > 0) {
            deltaScore += target.estGroupePrincipalSuivi ? 18 : 10;
          } else if (progress.manqueOperationnel > 0) {
            deltaScore += 8;
          }
          if (target.prioriteRang > 0 && progress.manqueOperationnel > 0) {
            deltaScore += (4 - target.prioriteRang) * 8;
            hasDeficitPriorityPrimary = true;
          }
        }

        if (
          progress.manqueCibleMin === 0 &&
          target.maxEffectif > 0 &&
          (progress.seriesDirectes + planAddDirect >= target.maxDirect ||
            progress.volumeEffectif + planAddEff >= target.maxEffectif * 0.9)
        ) {
          deltaScore -= 20;
        }
      }
    } else if (u.seriesIndirectesPonderees > 0) {
      if (minAddEff > progress.margeEffective + 1e-6) {
        deltaScore -= 180;
        anyExceedsMinCeiling = true;
      } else if (planAddEff > progress.margeEffective + 1e-6) {
        deltaScore -= 65;
      } else if (
        progress.manqueCibleMin === 0 &&
        target.maxEffectif > 0 &&
        progress.volumeEffectif + planAddEff >= target.maxEffectif * 0.9
      ) {
        deltaScore -= 18;
      }
    }
  }

  return {
    deltaScore,
    primaryExceedsMinCeiling,
    anyExceedsMinCeiling,
    primaryAtHardCeiling,
    hasDeficitPriorityPrimary,
    exceedsSessionCapSafely,
  };
}

function enforceWeeklyVolumeCeilings(
  days: GeneratedDayPlan[],
  volumeTargets: WeeklyVolumeTargetsPlan,
  transitions: ReturnType<typeof getEffectiveTransitionSettings>,
  durationOptions: {
    learning?: DurationLearningState;
    salle: Salle | null;
    minRestSec: number;
  },
  maxDurationMin: number,
): void {
  const touchedDayIndices = new Set<number>();

  for (let pass = 0; pass < 24; pass++) {
    const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(days), volumeTargets);
    const overloadedList = evals.filter(
      (ev) => ev.statut === 'surcharge_directe' || ev.statut === 'surcharge_effective',
    );
    if (overloadedList.length === 0) break;

    let appliedTrim = false;

    for (const overloaded of overloadedList) {
      const targetMuscle = overloaded.muscle;
      const isDirectOverflow = overloaded.statut === 'surcharge_directe';

      type TrimCandidate = {
        dayIdx: number;
        exIdx: number;
        priority: number;
        breaksOtherMin: boolean;
      };
      const safeCandidates: TrimCandidate[] = [];
      const fallbackDirectCandidates: TrimCandidate[] = [];

      for (let dIdx = days.length - 1; dIdx >= 0; dIdx--) {
        const day = days[dIdx];
        for (let eIdx = day.exercices.length - 1; eIdx >= 0; eIdx--) {
          const ex = day.exercices[eIdx];
          if (ex.nombreSeries <= 2) continue;
          const cat = EXERCICES_BY_ID.get(ex.exerciceId);
          if (!cat) continue;

          const isDirect = ex.musclesPrincipaux.includes(targetMuscle);
          if (isDirectOverflow && !isDirect) continue;

          const unit = computeWeeklyMuscleVolumes(
            [
              {
                exerciceId: cat.id,
                nombreSeries: 1,
                nom: cat.nom,
                categorie: cat.categorie ?? 'Général',
                muscles: cat.muscles,
                movementContext: resolveExerciseVolumeContext(cat),
              },
            ],
            { resolveMovement: resolveExerciseVolumeContext, fallbackUnknownCategory: true },
          );
          const contrib = unit.find((u) => u.muscle === targetMuscle);
          if (!contrib) continue;
          const impact = contrib.seriesDirectes + contrib.seriesIndirectesPonderees;
          if (impact <= 0) continue;

          // Protège tout autre muscle principal contre un passage sous son minDirect
          let breaksOtherMin = false;
          for (const prim of ex.musclesPrincipaux) {
            if (prim === targetMuscle) continue;
            const primEval = evals.find((e) => e.muscle === prim);
            if (primEval && primEval.seriesDirectes <= primEval.cible.minDirect) {
              breaksOtherMin = true;
              break;
            }
          }
          if (!isDirect && breaksOtherMin) continue;

          const compound = isCompoundCatalogItem(cat);
          const priority =
            (isDirect ? 100 : 20) +
            (compound ? 0 : 30) +
            ex.nombreSeries * 5 +
            impact * 10;
          const cand: TrimCandidate = {
            dayIdx: dIdx,
            exIdx: eIdx,
            priority,
            breaksOtherMin,
          };
          if (breaksOtherMin) {
            fallbackDirectCandidates.push(cand);
          } else {
            safeCandidates.push(cand);
          }
        }
      }

      const pool = safeCandidates.length > 0 ? safeCandidates : fallbackDirectCandidates;
      if (pool.length === 0) continue;

      pool.sort((a, b) => b.priority - a.priority);
      const best = pool[0];
      days[best.dayIdx].exercices[best.exIdx].nombreSeries -= 1;
      touchedDayIndices.add(best.dayIdx);
      appliedTrim = true;
      break;
    }

    if (!appliedTrim) break;
  }

  for (const dIdx of touchedDayIndices) {
    const day = days[dIdx];
    const breakdown = estimateWorkoutBreakdown(
      day.exercices.map((fe) => ({
        ...fe,
        muscles: EXERCICES_BY_ID.get(fe.exerciceId)?.muscles ?? [],
      })),
      day.reposSec,
      transitions,
      durationOptions,
    );
    day.dureeEstimeeMin =
      day.exercices.length === 0
        ? 0
        : Math.min(
            maxDurationMin,
            Math.max(Math.min(10, maxDurationMin), Math.round(breakdown.totalSec / 60)),
          );
    day.dureeMaterielMin = Math.round(breakdown.setupSecTotal / 60);
  }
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
  const tertiaryGoal = orderedGoals[2] ?? null;
  const hasCardioInPool = workingPool.some((ex) => ex.categorie === 'Cardio');

  const volumeTargets = computeWeeklyVolumeTargets(profile, workingPool);
  const volumeProgressOptions = {
    preferPriorityBoost: strategie === 'objectif',
    secondaryGoal,
  };
  const unitContributionCache = new Map<number, MuscleVolumeSummary[]>();
  const getExerciseUnitContribution = (ex: ExerciceCatalogItem): MuscleVolumeSummary[] => {
    let cached = unitContributionCache.get(ex.id);
    if (!cached) {
      cached = computeWeeklyMuscleVolumes(
        [
          {
            exerciceId: ex.id,
            nombreSeries: 1,
            nom: ex.nom,
            categorie: ex.categorie ?? 'Général',
            muscles: ex.muscles,
            movementContext: resolveExerciseVolumeContext(ex),
          },
        ],
        {
          resolveMovement: resolveExerciseVolumeContext,
          fallbackUnknownCategory: true,
        },
      );
      unitContributionCache.set(ex.id, cached);
    }
    return cached;
  };
  const committedPriorDaysInputs: VolumeExerciseInput[] = [];

  const prescription = getGoalPrescription(
    orderedGoals,
    profile.niveau,
    strategie,
    profile.dureeMaxSeanceMin,
  );
  const minRestSec = getMinPreservedRestSec(
    orderedGoals,
    profile.niveau,
    prescription.restSec,
  );
  const transitions = getEffectiveTransitionSettings(salle, preferences);
  const durationOptions = { learning, salle, minRestSec };

  const hasLoadedQuadPressOrExt = workingPool.some((ex) => {
    if (isNonStandardCatalogExercise(ex) || !isLoadedExerciseItem(ex)) return false;
    const pat = classifyMovementPattern(ex);
    if (pat !== 'quad_dominant') return false;
    const fam = getExerciseMovementFamily(ex, pat);
    return fam === 'quad_press' || fam === 'quad_extension';
  });
  const hasLoadedMachineLegCurl = workingPool.some((ex) => {
    if (isNonStandardCatalogExercise(ex) || !isLoadedExerciseItem(ex)) return false;
    if (classifyMovementPattern(ex) !== 'hinge_posterior') return false;
    if (getExerciseMovementFamily(ex, 'hinge_posterior') !== 'post_leg_curl') return false;
    if (!ex.muscles.some((m) => m.role === 'principal' && m.muscle === 'Ischio-jambiers')) {
      return false;
    }
    const eqCat = getExerciseTransitionCategory({ exerciceId: ex.id, materiel: ex.materiel });
    return eqCat === 'machines' || eqCat === 'poulies';
  });

  const blueprints = getStrategyBlueprints(
    strategie,
    profile.seancesParSemaine,
    orderedGoals,
    priorityOrder,
    profile.niveau,
    profile.dureeMaxSeanceMin,
    transitions,
    hasCardioInPool,
    {
      dureeMaxMin: profile.dureeMaxSeanceMin,
      hasLoadedQuadPressOrExt,
      hasLoadedMachineLegCurl,
    },
  );
  const assignedDays = assignTrainingDays(blueprints.length, profile.joursDisponibles);
  const dayHubs =
    strategie === 'optimise'
      ? selectDayEquipmentHubs(
          blueprints,
          workingPool,
          orderedGoals,
          profile.niveau,
          priorityOrder,
          transitions,
          preferredEquipSet,
          avoidedEquipSet,
        )
      : [];

  const usedAcrossWeek = new Map<number, number>();
  const usedFamiliesAcrossWeek = new Map<string, number>();
  const usedQuadSubPatternsInWeek = new Set<string>();
  const hasLegOrQuadPriority = priorityOrder.some(
    (p) => p === 'Cuisses & Fessiers' || p === 'Quadriceps',
  );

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

  const gymHasCandidateForSlot = (slot: SlotRequirement): boolean => {
    return EXERCICES_CATALOG.some((ex) => {
      if (!isStrengthCandidate(ex)) return false;
      if (effectiveMateriels && !canPerformExerciseInSalle(ex, effectiveMateriels)) return false;
      if (!slot.categories.includes(ex.categorie ?? '')) return false;
      if (slot.preferredMuscles && slot.preferredMuscles.length > 0) {
        const matchesMuscle = ex.muscles.some((m) => slot.preferredMuscles!.includes(m.muscle));
        if (!matchesMuscle) return false;
      }
      return true;
    });
  };

  const generatedDays: GeneratedDayPlan[] = blueprints.map((bp, dayIdx) => {
    const usedInDay = new Set<number>();
    const familiesInDay = new Set<string>();
    const chosenItems: GeneratedExercisePlan[] = [];
    const dayCategoriesInUse = new Set<TransitionCategory>();
    const targetHubs = dayHubs[dayIdx] ?? [];
    let horizontalPressCountInDay = 0;
    let squatLungeCountInDay = 0;

    let droppedSafetySlotsCount = 0;

    const currentDayInputs: VolumeExerciseInput[] = [];
    let weeklySummaryMap = new Map<string, MuscleVolumeSummary>();
    const syncDayTracker = () => {
      const summaries = computeWeeklyMuscleVolumes(
        [...committedPriorDaysInputs, ...currentDayInputs],
        {
          resolveMovement: resolveExerciseVolumeContext,
          fallbackUnknownCategory: true,
        },
      );
      weeklySummaryMap = new Map(summaries.map((s) => [s.muscle, s]));
    };
    syncDayTracker();

    const scoreCandidateList = (
      candidatesList: ExerciceCatalogItem[],
      slot: SlotRequirement,
      slotIdx: number,
    ) => {
      const candidatesHasLoadable = candidatesList.some((ex) => isLoadedExerciseItem(ex));
      const hasStandardBodyweightAlternative = candidatesList.some(
        (ex) =>
          ex.materiel === 'Poids du corps' &&
          !HIGH_SKILL_CALISTHENICS_REGEX.test(ex.nom) &&
          !LOW_RESISTANCE_BW_REGRESSION_REGEX.test(ex.nom),
      );
      const hasNonOlympicAlternative = candidatesList.some(
        (ex) => !OLYMPIC_COMPLEX_LIFT_REGEX.test(ex.nom),
      );
      const hasBetterQuadAlternative = candidatesList.some(
        (ex) => !MOBILITY_WARMUP_QUAD_REGEX.test(ex.nom),
      );
      const hasStandardBwRowAlternative = candidatesList.some(
        (ex) =>
          ex.materiel === 'Poids du corps' &&
          getExerciseMovementFamily(ex) === 'back_row_free' &&
          !LOW_QUALITY_BW_ROW_REGEX.test(ex.nom) &&
          !isNonStandardCatalogExercise(ex),
      );
      const hasBeginnerSafeAlternative =
        profile.niveau === 'debutant' &&
        candidatesList.some((ex) => !BEGINNER_UNSUITABLE_REGEX.test(ex.nom));
      const isCoreOrCardioSlot = slot.categories.every(
        (c) => c === 'Abdominaux' || c === 'Cardio',
      );
      const isExplicitGluteSlot =
        (Boolean(slot.preferredMuscles?.includes('Fessiers')) &&
          !slot.preferredMuscles?.includes('Quadriceps') &&
          !slot.preferredMuscles?.includes('Ischio-jambiers')) ||
        Boolean(slot.patterns?.includes('glute_adduction'));
      const isMixedFullBodyQuadSlot =
        !slot.preferredMuscles?.length &&
        Boolean(slot.patterns?.includes('quad_dominant')) &&
        candidatesList.some((c) => classifyMovementPattern(c) === 'quad_dominant');
      const weeklySquatLungeCountForScoring =
        (usedFamiliesAcrossWeek.get('quad_squat') ?? 0) +
        (usedFamiliesAcrossWeek.get('quad_unilateral') ?? 0);

      candidatesList.sort((a, b) => {
        const scoreItem = (ex: ExerciceCatalogItem): number => {
          let s = 0;
          const pattern = classifyMovementPattern(ex);
          const family = getExerciseMovementFamily(ex, pattern);
          const eqCat = getExerciseTransitionCategory({
            exerciceId: ex.id,
            materiel: ex.materiel,
          });
          const compound = isCompoundCatalogItem(ex);
          const loaded = isLoadedExerciseItem(ex);
          const majorBw = isMajorBodyweightCompoundItem(ex);

          if (favSet.has(ex.id)) s += 55;
          if (preferredEquipSet.has(getExercisePreferenceCategory(ex))) s += 26;

          // Strong anti-repetition across days of the week
          s -= (usedAcrossWeek.get(ex.id) ?? 0) * (blueprints.length <= 3 ? 320 : 140);
          const familyRepeatWeight =
            family === 'quad_squat' || family === 'quad_unilateral' ? 42 : 26;
          s -= (usedFamiliesAcrossWeek.get(family) ?? 0) * familyRepeatWeight;

          if (slot.preferCompound && compound) s += 28;
          if (
            slotIdx === 0 &&
            slot.preferCompound &&
            slot.patterns?.includes('quad_dominant') &&
            family === 'quad_squat'
          ) {
            s += 8;
          }
          if (slot.preferIsolation && !compound) s += 22;
          if (
            STAPLE_LIFT_REGEX.test(ex.nom) &&
            (loaded || majorBw || !candidatesHasLoadable)
          ) {
            s += 24;
          }
          if (
            isExplicitGluteSlot &&
            GLUTE_BRIDGE_OR_THRUST_REGEX.test(ex.nom) &&
            (loaded || majorBw || !candidatesHasLoadable)
          ) {
            if (
              primaryGoal === 'force' &&
              blueprints.length <= 3 &&
              candidatesHasLoadable &&
              /\bglute bridge\b/i.test(ex.nom)
            ) {
              s -= 35;
            } else {
              s += 24;
            }
          }
          if (isMixedFullBodyQuadSlot) {
            if (pattern === 'quad_dominant') {
              s += 18;
            } else if (family === 'post_hip_thrust' || family === 'post_glute_dynamic') {
              s -= 28;
            }
          }
          if (
            hasLegOrQuadPriority &&
            !hasLoadedQuadPressOrExt &&
            blueprints.length < 6 &&
            weeklySquatLungeCountForScoring >= 2 &&
            pattern === 'quad_dominant' &&
            !usedQuadSubPatternsInWeek.has(getQuadSubPattern(ex))
          ) {
            s += 28;
          }
          if (isNonStandardCatalogExercise(ex)) s -= 40;
          if (hasNonOlympicAlternative && OLYMPIC_COMPLEX_LIFT_REGEX.test(ex.nom)) {
            s -= 120;
          }
          if (hasBetterQuadAlternative && MOBILITY_WARMUP_QUAD_REGEX.test(ex.nom)) {
            s -= 140;
          }
          if (
            hasStandardBwRowAlternative &&
            ex.materiel === 'Poids du corps' &&
            family === 'back_row_free' &&
            LOW_QUALITY_BW_ROW_REGEX.test(ex.nom)
          ) {
            s -= 360;
          }
          if (hasBeginnerSafeAlternative && BEGINNER_UNSUITABLE_REGEX.test(ex.nom)) {
            s -= 400;
          }
          if (
            !slot.categories.includes('Cuisses & Fessiers') &&
            UPPER_HYBRID_GIMMICK_REGEX.test(ex.nom)
          ) {
            s -= 50;
          }

          // Guard against level-inappropriate regressions or acrobatic/conditioning gimmicks
          if (
            (eqCat === 'corps' || ex.materiel === 'Lesté') &&
            HIGH_SKILL_CALISTHENICS_REGEX.test(ex.nom)
          ) {
            if (profile.niveau === 'debutant') {
              s -= 120;
            } else if (candidatesHasLoadable || hasStandardBodyweightAlternative) {
              s -= 80;
            }
          }
          if (
            ex.materiel === 'Poids du corps' &&
            LOW_RESISTANCE_BW_REGRESSION_REGEX.test(ex.nom)
          ) {
            if (profile.niveau !== 'debutant') {
              s -= 85;
            } else if (
              candidatesHasLoadable &&
              (primaryGoal === 'force' || primaryGoal === 'prise_masse')
            ) {
              s -= 45;
            }
          }
          if (
            ex.materiel === 'Corde' &&
            !isCoreOrCardioSlot &&
            candidatesHasLoadable
          ) {
            s -= 55;
          }

          if (
            ex.materiel === 'Poulie' &&
            effectiveMateriels?.has('Corde (poulie)') &&
            /rope|corde/i.test(`${ex.nom} ${(ex.instructionsFr ?? []).join(' ')}`)
          ) {
            s += 12;
          }

          const getSingleGoalExerciseFit = (goal: FitnessGoal): number => {
            if (goal === 'force') {
              let g = 0;
              if (eqCat === 'barres') g += 36;
              else if (eqCat === 'halteres') g += 20;
              else if (eqCat === 'machines') g += 8;
              else if (!isCoreOrCardioSlot && candidatesHasLoadable && eqCat === 'corps') g -= 10;
              if (compound) g += 22;
              return g;
            }
            if (goal === 'prise_masse') {
              let g = 0;
              if (eqCat === 'poulies' || eqCat === 'machines') g += 16;
              if (eqCat === 'halteres') g += 15;
              if (eqCat === 'barres' && compound) g += 10;
              return g;
            }
            if (goal === 'perte_graisse') {
              let g = 0;
              if (!slot.categories.includes('Bras')) {
                if (compound) g += 24;
                if (ex.muscles.length >= 3) g += 12;
              }
              if (eqCat === 'corps' || eqCat === 'halteres') g += 14;
              return g;
            }
            if (goal === 'endurance') {
              let g = 0;
              if (eqCat === 'corps' || eqCat === 'poulies' || eqCat === 'halteres') g += 18;
              if (eqCat === 'machines') g += 10;
              if (ex.materiel === 'Barre' && compound && !slot.preferCompound) g -= 6;
              return g;
            }
            let g = 0;
            if (eqCat === 'machines' || eqCat === 'halteres' || eqCat === 'corps') g += 16;
            return g;
          };

          const [gw1, gw2, gw3] = getGoalHierarchyWeights(orderedGoals, strategie);
          const weightedGoalFit =
            getSingleGoalExerciseFit(primaryGoal) * gw1 +
            (secondaryGoal ? getSingleGoalExerciseFit(secondaryGoal) * gw2 : 0) +
            (tertiaryGoal ? getSingleGoalExerciseFit(tertiaryGoal) * gw3 : 0);

          // Strategy-specific genuine differentiation in exercise selection
          if (strategie === 'equilibre') {
            // Favor balanced staple equipment + hierarchical goal fit
            if (eqCat === 'barres' || eqCat === 'halteres') s += 10;
            if (eqCat === 'poulies' && slot.preferIsolation) s += 12;
            s += Math.round(weightedGoalFit * 0.55);
            if (!isCoreOrCardioSlot && candidatesHasLoadable) {
              if (eqCat === 'corps') {
                if (!majorBw) {
                  s -= 26;
                } else if (primaryGoal === 'force' || primaryGoal === 'prise_masse') {
                  s -= 12;
                }
              } else if (eqCat === 'elastiques') {
                s -= primaryGoal === 'force' || primaryGoal === 'prise_masse' ? 30 : 20;
              }
            }
          } else if (strategie === 'optimise') {
            // Favor day's target equipment hub & already-used station on the day
            const hubIdx = targetHubs.indexOf(eqCat);
            if (hubIdx === 0) s += 38;
            else if (hubIdx === 1) s += 24;

            if (dayCategoriesInUse.has(eqCat)) {
              const suppressChainCascade =
                !isCoreOrCardioSlot &&
                candidatesHasLoadable &&
                (eqCat === 'elastiques' || eqCat === 'corps') &&
                (primaryGoal === 'force' || primaryGoal === 'prise_masse' || !majorBw);
              s += suppressChainCascade ? 4 : 26;
            }

            // Account for hierarchical goal fit, loading capacity & user level when loadable equipment is compatible
            if (!isCoreOrCardioSlot && candidatesHasLoadable) {
              s += getSlotEquipmentGoalAlignment(eqCat, orderedGoals, profile.niveau, 'optimise');
              if (eqCat === 'corps' && !majorBw) {
                s -= 26;
              }
            } else if (
              isCoreOrCardioSlot &&
              primaryGoal === 'force' &&
              eqCat !== 'barres' &&
              !isLoadableTransitionCategory(getTransitionCategory(ex.materiel)) &&
              candidatesList.some((c) =>
                isLoadableTransitionCategory(getTransitionCategory(c.materiel)),
              )
            ) {
              s -= 14;
            }
            s += Math.round(weightedGoalFit * 0.45);

            // Account for setup time without letting low setup time override mechanical suitability
            const setupSec = getSetupSecondsForCategory(eqCat, transitions);
            s -= Math.min(14, Math.round(setupSec / 22));

            // Favor multi-joint compound return per station
            if (compound) s += 14;

            // Gentle priority muscle weighting (stronger reinforcement remains in 'objectif')
            let optPrioScore = 0;
            for (const m of ex.muscles) {
              const w = priorityWeightMap.get(m.muscle) ?? 0;
              if (w > 0) {
                optPrioScore = Math.max(optPrioScore, w * (m.role === 'principal' ? 6 : 3));
              }
            }
            if (priorityWeightMap.has(ex.categorie ?? '')) {
              optPrioScore = Math.max(
                optPrioScore,
                (priorityWeightMap.get(ex.categorie!) ?? 0) * 6,
              );
            }
            s += optPrioScore;
          } else if (strategie === 'objectif') {
            // Strongest hierarchical goal expression + priority muscle order weighting
            s += Math.round(weightedGoalFit * 1.05);
            if (!isCoreOrCardioSlot && candidatesHasLoadable) {
              if (eqCat === 'elastiques') {
                s -= primaryGoal === 'force' || primaryGoal === 'prise_masse' ? 30 : 20;
              } else if (eqCat === 'corps') {
                if (!majorBw) {
                  s -= 34;
                } else if (
                  (primaryGoal === 'force' || primaryGoal === 'prise_masse') &&
                  !preferredEquipSet.has('poids_du_corps')
                ) {
                  s -= 14;
                }
              }
            }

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

          // Weekly volume calibration & ceiling guidance (P2.3a)
          const unit = getExerciseUnitContribution(ex);
          const candidateCalibratedSets = computeCalibratedSets({
            picked: ex,
            slot,
            slotIdx,
            dayIdx,
            blueprints,
            weeklySummaryMap,
            volumeTargets,
            unitContribution: unit,
            prescription,
            profile,
            strategie,
            secondaryGoal,
            currentDayExercises: chosenItems,
          });
          const maxPerSessionMuscleForScore =
            profile.niveau === 'debutant' ? 6 : profile.niveau === 'intermediaire' ? 8 : 10;
          const volumeGuidance = evaluateCandidateVolumeGuidance({
            unitContribution: unit,
            plannedSets: candidateCalibratedSets,
            weeklySummaryMap,
            volumeTargets,
            progressOptions: volumeProgressOptions,
            currentDayExercises: chosenItems,
            maxPerSessionMuscle: maxPerSessionMuscleForScore,
          });
          s += volumeGuidance.deltaScore;

          // Deterministic day/slot variety tie-breaker
          s += ((ex.id + dayIdx * 19 + slotIdx * 11) % 9) * 0.4;
          return s;
        };
        return scoreItem(b) - scoreItem(a);
      });
    };

    const pickForSlot = (
      slot: SlotRequirement,
      slotIdx: number,
      requireNovelFamily = false,
    ): ExerciceCatalogItem | null => {
      // Step A: strictly match requested category
      let candidates = workingPool.filter(
        (ex) => !usedInDay.has(ex.id) && slot.categories.includes(ex.categorie ?? ''),
      );

      const weeklySquatLungeCount =
        (usedFamiliesAcrossWeek.get('quad_squat') ?? 0) +
        (usedFamiliesAcrossWeek.get('quad_unilateral') ?? 0);
      const allowThirdSquatLungeException =
        blueprints.length < 6 && hasLegOrQuadPriority && !hasLoadedQuadPressOrExt;

      // Step B: refine by preferredMuscles if specified (must stay inside requested group)
      if (slot.preferredMuscles && slot.preferredMuscles.length > 0) {
        const matchingPrimaryMuscle = candidates.filter((ex) =>
          ex.muscles.some(
            (m) => m.role === 'principal' && slot.preferredMuscles!.includes(m.muscle),
          ),
        );
        const matchingSecondaryMuscle = candidates.filter((ex) =>
          ex.muscles.some(
            (m) => m.role === 'secondaire' && slot.preferredMuscles!.includes(m.muscle),
          ),
        );

        if (matchingPrimaryMuscle.length > 0) {
          const isExplicitIndividualTarget =
            slot.preferredMuscles.length === 1 &&
            (slot.preferredMuscles[0] === 'Ischio-jambiers' ||
              slot.preferredMuscles[0] === 'Fessiers' ||
              slot.preferredMuscles[0] === 'Biceps' ||
              slot.preferredMuscles[0] === 'Triceps');
          const primaryHasUnusedLoaded = matchingPrimaryMuscle.some(
            (ex) =>
              isLoadedExerciseItem(ex) &&
              (usedAcrossWeek.get(ex.id) ?? 0) === 0 &&
              (!slot.patterns ||
                slot.patterns.length === 0 ||
                slot.patterns.includes(classifyMovementPattern(ex))),
          );
          const needDistinctQuadSubPatternFallback =
            allowThirdSquatLungeException &&
            weeklySquatLungeCount >= 2 &&
            slot.preferredMuscles.includes('Quadriceps') &&
            !matchingPrimaryMuscle.some(
              (ex) =>
                !isNonStandardCatalogExercise(ex) &&
                (usedAcrossWeek.get(ex.id) ?? 0) === 0 &&
                !usedQuadSubPatternsInWeek.has(getQuadSubPattern(ex)),
            );
          if (
            (!primaryHasUnusedLoaded || needDistinctQuadSubPatternFallback) &&
            !isExplicitIndividualTarget &&
            matchingSecondaryMuscle.length > 0
          ) {
            const loadedSecondaryForPattern = matchingSecondaryMuscle.filter(
              (ex) =>
                isLoadedExerciseItem(ex) &&
                (usedAcrossWeek.get(ex.id) ?? 0) === 0 &&
                (!slot.patterns ||
                  slot.patterns.length === 0 ||
                  slot.patterns.includes(classifyMovementPattern(ex))) &&
                (!needDistinctQuadSubPatternFallback ||
                  !usedQuadSubPatternsInWeek.has(getQuadSubPattern(ex))),
            );
            candidates =
              loadedSecondaryForPattern.length > 0
                ? [...matchingPrimaryMuscle, ...loadedSecondaryForPattern]
                : matchingPrimaryMuscle;
          } else {
            candidates = matchingPrimaryMuscle;
          }
          if (
            slot.preferredMuscles.includes('Fessiers') &&
            !slot.preferredMuscles.includes('Quadriceps') &&
            !slot.preferredMuscles.includes('Ischio-jambiers')
          ) {
            const nonHybridGlutes = candidates.filter(
              (ex) => !/\b(push[\s-]?up|plank|cobra)\b/i.test(ex.nom),
            );
            if (nonHybridGlutes.length > 0) {
              candidates = nonHybridGlutes;
            }
          }
        } else if (matchingSecondaryMuscle.length > 0) {
          candidates = matchingSecondaryMuscle;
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

      const applySoftFilterPreservingWeeklyNovelty = (
        pool: ExerciceCatalogItem[],
        predicate: (ex: ExerciceCatalogItem) => boolean,
      ): ExerciceCatalogItem[] => {
        const filtered = pool.filter(predicate);
        if (filtered.length === 0) return pool;
        const poolHasUnused = pool.some((ex) => (usedAcrossWeek.get(ex.id) ?? 0) === 0);
        const filteredHasUnused = filtered.some(
          (ex) => (usedAcrossWeek.get(ex.id) ?? 0) === 0,
        );
        if (poolHasUnused && !filteredHasUnused) {
          return pool;
        }
        return filtered;
      };

      // Step D: match requested biomechanical movement pattern (with safe fallback inside SAME category)
      if (slot.patterns && slot.patterns.length > 0 && candidates.length > 0) {
        const patternFiltered = applySoftFilterPreservingWeeklyNovelty(candidates, (ex) =>
          slot.patterns!.includes(classifyMovementPattern(ex)),
        );
        if (patternFiltered !== candidates) {
          candidates = patternFiltered;
        } else if (
          slot.categories.includes('Bras') &&
          !slot.patterns.includes('push_horizontal') &&
          !slot.patterns.includes('push_vertical')
        ) {
          // Never fall back into pressing movements inside a Bras isolation slot if isolation candidates exist
          candidates = applySoftFilterPreservingWeeklyNovelty(candidates, (ex) => {
            const p = classifyMovementPattern(ex);
            return p !== 'push_horizontal' && p !== 'push_vertical';
          });
        }
      }

      if (candidates.length === 0) {
        return null;
      }

      // Step E: eliminate same-day movement family redundancy & cross-category biomechanical overlaps
      const nonRedundantInDay = candidates.filter(
        (ex) => !familiesInDay.has(getExerciseMovementFamily(ex)),
      );
      if (nonRedundantInDay.length > 0) {
        const candidatesHasUnused = candidates.some(
          (ex) => (usedAcrossWeek.get(ex.id) ?? 0) === 0,
        );
        const nonRedundantHasUnused = nonRedundantInDay.some(
          (ex) => (usedAcrossWeek.get(ex.id) ?? 0) === 0,
        );
        if (!candidatesHasUnused || nonRedundantHasUnused) {
          candidates = nonRedundantInDay;
        } else if (requireNovelFamily) {
          return null;
        }
      } else if (requireNovelFamily) {
        return null;
      }

      if (
        horizontalPressCountInDay > 0 &&
        (!bp.focusTag.startsWith('push') ||
          slot.categories.includes('Bras') ||
          Boolean(slot.preferIsolation))
      ) {
        const nonHorizontalPress = applySoftFilterPreservingWeeklyNovelty(
          candidates,
          (ex) => !isHorizontalPressMovement(ex),
        );
        if (nonHorizontalPress.length > 0) {
          candidates = nonHorizontalPress;
        }
        if (
          requireNovelFamily &&
          candidates.every((ex) => isHorizontalPressMovement(ex))
        ) {
          return null;
        }
      }

      // Step F: prevent excessive weekly & same-day accumulation of squat/lunge variants
      const isSquatOrLungeItem = (ex: ExerciceCatalogItem): boolean => {
        const fam = getExerciseMovementFamily(ex);
        return fam === 'quad_squat' || fam === 'quad_unilateral';
      };
      const maxWeeklySquatLunge =
        blueprints.length >= 6 ? 3 : allowThirdSquatLungeException ? 3 : 2;
      const isGluteSecondarySlot =
        Boolean(slot.preferredMuscles?.includes('Fessiers')) &&
        !slot.preferredMuscles?.includes('Quadriceps');

      if (
        (squatLungeCountInDay > 0 &&
          (isGluteSecondarySlot ||
            ((blueprints.length === 4 || blueprints.length === 5) &&
              Boolean(slot.preferredMuscles?.includes('Quadriceps'))))) ||
        weeklySquatLungeCount >= maxWeeklySquatLunge
      ) {
        candidates = applySoftFilterPreservingWeeklyNovelty(
          candidates,
          (ex) => !isSquatOrLungeItem(ex),
        );
      } else if (
        allowThirdSquatLungeException &&
        weeklySquatLungeCount === 2 &&
        slot.patterns?.includes('quad_dominant')
      ) {
        candidates = applySoftFilterPreservingWeeklyNovelty(
          candidates,
          (ex) =>
            !isSquatOrLungeItem(ex) || !usedQuadSubPatternsInWeek.has(getQuadSubPattern(ex)),
        );
      }

      // Step G: prefer loaded biomechanically adapted movements over unloaded bodyweight regressions
      const isCoreOrCardioSlot = slot.categories.every(
        (c) => c === 'Abdominaux' || c === 'Cardio',
      );
      if (!isCoreOrCardioSlot && candidates.some((ex) => isLoadedExerciseItem(ex))) {
        candidates = applySoftFilterPreservingWeeklyNovelty(
          candidates,
          (ex) =>
            isLoadedExerciseItem(ex) ||
            isMajorBodyweightCompoundItem(ex) ||
            favSet.has(ex.id),
        );

        if (!preferredEquipSet.has('poids_du_corps')) {
          if (
            primaryGoal === 'prise_masse' ||
            primaryGoal === 'force' ||
            primaryGoal === 'remise_en_forme' ||
            slot.categories.includes('Cuisses & Fessiers') ||
            slot.categories.includes('Mollets') ||
            slot.categories.includes('Bras')
          ) {
            candidates = applySoftFilterPreservingWeeklyNovelty(
              candidates,
              (ex) =>
                isLoadedExerciseItem(ex) ||
                favSet.has(ex.id) ||
                (classifyMovementPattern(ex) === 'pull_vertical' &&
                  isMajorBodyweightCompoundItem(ex)),
            );
          }
        }
      }

      candidates = applySoftFilterPreservingWeeklyNovelty(
        candidates,
        (ex) => !isNonStandardCatalogExercise(ex),
      );

      if (
        blueprints.length <= 3 &&
        profile.limitations.length > 0 &&
        candidates.length > 0 &&
        candidates.every((ex) => (usedAcrossWeek.get(ex.id) ?? 0) > 0)
      ) {
        return null;
      }

      scoreCandidateList(candidates, slot, slotIdx);
      return candidates[0] ?? null;
    };

    const appendChosenExercise = (
      picked: ExerciceCatalogItem,
      slot: SlotRequirement,
      slotIdx: number,
    ) => {
      const pickedPattern = classifyMovementPattern(picked);
      const pickedFamily = getExerciseMovementFamily(picked, pickedPattern);
      const pickedCompound = isCompoundCatalogItem(picked);

      usedInDay.add(picked.id);
      familiesInDay.add(pickedFamily);
      if (isHorizontalPressMovement(picked, pickedPattern, pickedFamily)) {
        horizontalPressCountInDay++;
      }
      if (pickedFamily === 'quad_squat' || pickedFamily === 'quad_unilateral') {
        squatLungeCountInDay++;
      }
      if (pickedPattern === 'quad_dominant') {
        usedQuadSubPatternsInWeek.add(getQuadSubPattern(picked));
      }
      usedAcrossWeek.set(picked.id, (usedAcrossWeek.get(picked.id) ?? 0) + 1);
      usedFamiliesAcrossWeek.set(
        pickedFamily,
        (usedFamiliesAcrossWeek.get(pickedFamily) ?? 0) + 1,
      );
      dayCategoriesInUse.add(
        getExerciseTransitionCategory({ exerciceId: picked.id, materiel: picked.materiel }),
      );

      const pickedUnit = getExerciseUnitContribution(picked);
      let sets = computeCalibratedSets({
        picked,
        slot,
        slotIdx,
        dayIdx,
        blueprints,
        weeklySummaryMap,
        volumeTargets,
        unitContribution: pickedUnit,
        prescription,
        profile,
        strategie,
        secondaryGoal,
        currentDayExercises: chosenItems,
      });
      let repsMin = prescription.repsMin;
      let repsMax = prescription.repsMax;

      const isPrimaryCompoundSlot =
        pickedCompound && (slotIdx === 0 || Boolean(slot.preferCompound));
      const hasMetabolicSubGoal =
        secondaryGoal === 'perte_graisse' ||
        secondaryGoal === 'endurance' ||
        tertiaryGoal === 'perte_graisse' ||
        tertiaryGoal === 'endurance';

      // Differential rep & volume calibration preserving Goal 1 > Goal 2 > Goal 3 hierarchy
      if (primaryGoal === 'force') {
        if (pickedCompound) {
          repsMin = strategie === 'objectif' ? 3 : 4;
          repsMax =
            secondaryGoal === 'prise_masse' && !isPrimaryCompoundSlot
              ? 7
              : profile.niveau === 'debutant'
                ? 8
                : 6;
        } else {
          if (secondaryGoal === 'perte_graisse' || secondaryGoal === 'endurance') {
            repsMin =
              tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance' ? 11 : 10;
            repsMax =
              tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance' ? 15 : 14;
          } else if (secondaryGoal === 'prise_masse') {
            repsMin =
              tertiaryGoal === 'endurance' || tertiaryGoal === 'perte_graisse' ? 9 : 8;
            repsMax =
              tertiaryGoal === 'endurance' || tertiaryGoal === 'perte_graisse' ? 13 : 12;
          } else if (tertiaryGoal === 'endurance' || tertiaryGoal === 'perte_graisse') {
            repsMin = 8;
            repsMax = 12;
          } else {
            repsMin = 6;
            repsMax = 10;
          }
        }
      } else if (primaryGoal === 'prise_masse') {
        if (pickedCompound) {
          if (secondaryGoal === 'force') {
            repsMin = isPrimaryCompoundSlot ? 5 : 6;
            repsMax =
              tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance' ? 9 : 8;
          } else if (secondaryGoal === 'perte_graisse' || secondaryGoal === 'endurance') {
            repsMin = tertiaryGoal === 'force' && isPrimaryCompoundSlot ? 7 : 8;
            repsMax = tertiaryGoal === 'force' && isPrimaryCompoundSlot ? 10 : 12;
          } else {
            repsMin = 6;
            repsMax = strategie === 'objectif' ? 9 : 10;
          }
        } else {
          if (secondaryGoal === 'force') {
            repsMin =
              tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance' ? 10 : 8;
            repsMax =
              tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance' ? 13 : 12;
          } else if (secondaryGoal === 'perte_graisse' || secondaryGoal === 'endurance') {
            repsMin = tertiaryGoal === 'force' ? 11 : 12;
            repsMax = tertiaryGoal === 'force' ? 15 : 16;
          } else if (tertiaryGoal === 'perte_graisse' || tertiaryGoal === 'endurance') {
            repsMin = 11;
            repsMax = 15;
          } else {
            repsMin = 10;
            repsMax = 14;
          }
        }
      } else if (primaryGoal === 'perte_graisse') {
        if (pickedCompound) {
          if (secondaryGoal === 'force') {
            repsMin = isPrimaryCompoundSlot ? 8 : 9;
            repsMax = tertiaryGoal === 'endurance' ? 13 : 12;
          } else if (secondaryGoal === 'prise_masse') {
            repsMin = 9;
            repsMax = 12;
          } else if (secondaryGoal === 'endurance') {
            if (tertiaryGoal === 'force' && isPrimaryCompoundSlot) {
              repsMin = 9;
              repsMax = 12;
            } else {
              repsMin = 12;
              repsMax = 16;
            }
          } else if (tertiaryGoal === 'force' && isPrimaryCompoundSlot) {
            repsMin = 9;
            repsMax = 12;
          } else {
            repsMin = 10;
            repsMax = 14;
          }
        } else {
          if (secondaryGoal === 'endurance') {
            repsMin = tertiaryGoal === 'force' ? 13 : 14;
            repsMax = tertiaryGoal === 'force' ? 17 : 18;
          } else if (secondaryGoal === 'force' || secondaryGoal === 'prise_masse') {
            repsMin = tertiaryGoal === 'endurance' ? 12 : 11;
            repsMax = tertiaryGoal === 'endurance' ? 16 : 14;
          } else {
            repsMin = 12;
            repsMax = 15;
          }
        }
      } else if (primaryGoal === 'endurance') {
        if (pickedCompound) {
          if (secondaryGoal === 'force') {
            repsMin = isPrimaryCompoundSlot ? 10 : 12;
            repsMax = tertiaryGoal === 'prise_masse' ? 15 : 14;
          } else if (secondaryGoal === 'prise_masse') {
            if (tertiaryGoal === 'force' && isPrimaryCompoundSlot) {
              repsMin = 10;
              repsMax = 13;
            } else {
              repsMin = 12;
              repsMax = 15;
            }
          } else if (secondaryGoal === 'perte_graisse') {
            if (tertiaryGoal === 'force' && isPrimaryCompoundSlot) {
              repsMin = 11;
              repsMax = 14;
            } else {
              repsMin = 13;
              repsMax = 17;
            }
          } else {
            repsMin = Math.max(13, prescription.repsMin);
            repsMax = Math.max(17, prescription.repsMax);
          }
        } else {
          if (secondaryGoal === 'prise_masse') {
            repsMin = tertiaryGoal === 'force' ? 12 : 13;
            repsMax = tertiaryGoal === 'force' ? 16 : 17;
          } else if (secondaryGoal === 'force') {
            repsMin = 12;
            repsMax = 16;
          } else {
            repsMin = Math.max(14, prescription.repsMin);
            repsMax = Math.max(18, prescription.repsMax);
          }
        }
      } else {
        // remise_en_forme
        if (pickedCompound && (secondaryGoal === 'force' || secondaryGoal === 'prise_masse')) {
          repsMin = Math.max(6, prescription.repsMin - 2);
          repsMax = Math.max(repsMin + 3, prescription.repsMax - 2);
        } else if (!pickedCompound && hasMetabolicSubGoal) {
          repsMin = Math.min(14, prescription.repsMin + 2);
          repsMax = Math.min(18, prescription.repsMax + 2);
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
      currentDayInputs.push({
        exerciceId: picked.id,
        nombreSeries: sets,
        nom: picked.nom,
        categorie: picked.categorie ?? 'Général',
        muscles: picked.muscles,
        movementContext: {
          pattern: pickedPattern,
          movementFamily: pickedFamily,
          isCompound: pickedCompound,
        },
      });
      syncDayTracker();
    };

    const maxPerSessionMuscleForGuard =
      profile.niveau === 'debutant' ? 6 : profile.niveau === 'intermediaire' ? 8 : 10;

    for (let slotIdx = 0; slotIdx < bp.slots.length; slotIdx++) {
      const slot = bp.slots[slotIdx];
      const picked = pickForSlot(slot, slotIdx);
      if (!picked) {
        // NEVER invent a substitute from an unrelated muscle group or bypass safety limitations!
        recordUncoveredSlot(slot);
        // Do NOT compensate with bonus volume on other muscles when a slot is unreachable by gym equipment
        if (gymHasCandidateForSlot(slot)) {
          droppedSafetySlotsCount++;
        }
        continue;
      }

      // Ceiling guard: skip surplus non-deficit slot when primary muscle already hit maxDirect/maxEffectif
      // (or accessory/isolation slot would exceed weekly/session caps without serving a deficit priority).
      // Also skip inter-muscle fallback picks (e.g., Quad/Ham slot falling back to Fessiers, or Triceps falling back to Biceps)
      // when the fallback muscle is already at its hard ceiling and no primary muscle still needs minDirect,
      // even if skipping leaves fewer than 4 exercises in the session.
      const pickedUnitContribution = getExerciseUnitContribution(picked);
      const pickedGuidance = evaluateCandidateVolumeGuidance({
        unitContribution: pickedUnitContribution,
        plannedSets: 2,
        weeklySummaryMap,
        volumeTargets,
        progressOptions: volumeProgressOptions,
        currentDayExercises: chosenItems,
        maxPerSessionMuscle: maxPerSessionMuscleForGuard,
      });
      const slotTargetMuscles = getSlotTargetMusclesForVolume(slot);
      const pickedPrimaryMuscles = pickedUnitContribution
        .filter((u) => u.seriesDirectes > 0)
        .map((u) => u.muscle);
      const isInterMuscleFallback =
        slotTargetMuscles.length > 0 &&
        pickedPrimaryMuscles.length > 0 &&
        !pickedPrimaryMuscles.some((m) => slotTargetMuscles.includes(m));
      if (
        isInterMuscleFallback &&
        slotTargetMuscles.length === 1 &&
        priorityOrder.includes(slotTargetMuscles[0]) &&
        volumeTargets.ciblesParMuscle[slotTargetMuscles[0]] &&
        !volumeTargets.ciblesParMuscle[slotTargetMuscles[0]].atteignableMateriel
      ) {
        recordUncoveredSlot(slot);
      }
      const fallbackPrimaryNeedsMinDirect =
        isInterMuscleFallback &&
        pickedUnitContribution.some((u) => {
          if (u.seriesDirectes <= 0) return false;
          const target = volumeTargets.ciblesParMuscle[u.muscle];
          if (!target || !target.atteignableMateriel) return false;
          const progress = getMuscleVolumeProgress(
            weeklySummaryMap.get(u.muscle),
            target,
            volumeProgressOptions,
          );
          return progress.manqueMinDirect > 0;
        });
      const fallbackExceedsBudgetWithFutureRealSlots =
        isInterMuscleFallback &&
        !fallbackPrimaryNeedsMinDirect &&
        pickedUnitContribution.some((u) => {
          if (u.seriesDirectes <= 0) return false;
          const target = volumeTargets.ciblesParMuscle[u.muscle];
          if (!target || !target.atteignableMateriel) return false;
          const progress = getMuscleVolumeProgress(
            weeklySummaryMap.get(u.muscle),
            target,
            volumeProgressOptions,
          );
          if (progress.manqueMinDirect > 0) return false;
          let futureRealSlots = 0;
          for (let d = dayIdx; d < blueprints.length; d++) {
            const startS = d === dayIdx ? slotIdx + 1 : 0;
            for (let s = startS; s < blueprints[d].slots.length; s++) {
              const fSlot = blueprints[d].slots[s];
              const fTargets = getSlotTargetMusclesForVolume(fSlot);
              const explicitlyTargetsMuscle =
                (fTargets.length === 1 && fTargets[0] === u.muscle) ||
                Boolean(fSlot.preferredMuscles?.includes(u.muscle));
              if (!explicitlyTargetsMuscle) continue;
              const hasCompatibleRealCandidate = workingPool.some(
                (ex) =>
                  fSlot.categories.includes(ex.categorie ?? '') &&
                  ex.muscles.some((m) => m.role === 'principal' && m.muscle === u.muscle),
              );
              if (hasCompatibleRealCandidate) {
                futureRealSlots++;
              }
            }
          }
          return (
            progress.seriesDirectes + u.seriesDirectes * 2 + futureRealSlots * 2 >
            target.maxDirect
          );
        });
      const remainingSlotsAfterThis = bp.slots.length - slotIdx - 1;
      const isAccessoryOrIsolationSlot =
        Boolean(slot.preferIsolation) ||
        (slot.setRatio !== undefined && slot.setRatio < 0.8) ||
        slot.categories.includes('Abdominaux') ||
        slot.categories.includes('Mollets') ||
        (!slot.preferCompound &&
          (slot.categories.includes('Bras') ||
            slot.categories.includes('Épaules') ||
            !isCompoundCatalogItem(picked)));
      const shouldSkipSurplusSlot =
        (isInterMuscleFallback &&
          !fallbackPrimaryNeedsMinDirect &&
          (pickedGuidance.primaryAtHardCeiling || fallbackExceedsBudgetWithFutureRealSlots)) ||
        (!pickedGuidance.hasDeficitPriorityPrimary &&
          ((pickedGuidance.primaryAtHardCeiling &&
            (chosenItems.length + remainingSlotsAfterThis >= 4 ||
              (isAccessoryOrIsolationSlot &&
                chosenItems.length + remainingSlotsAfterThis >= 3))) ||
            (pickedGuidance.exceedsSessionCapSafely &&
              isAccessoryOrIsolationSlot &&
              chosenItems.length + remainingSlotsAfterThis >= 4)));
      if (shouldSkipSurplusSlot) {
        continue;
      }

      appendChosenExercise(picked, slot, slotIdx);
    }

    // Safely reallocate slots dropped due to safety/limitation constraints toward strictly compatible workingPool exercises
    if (droppedSafetySlotsCount > 0 && chosenItems.length < 5) {
      const currentBreakdown = estimateWorkoutBreakdown(
        chosenItems.map((it) => ({
          ...it,
          muscles: EXERCICES_BY_ID.get(it.exerciceId)?.muscles ?? [],
        })),
        prescription.restSec,
        transitions,
        durationOptions,
      );
      if (currentBreakdown.totalSec < (profile.dureeMaxSeanceMin - 15) * 60) {
        const focus = bp.focusTag;
        const safeFallbacks: SlotRequirement[] = focus.startsWith('lower')
          ? [
              { label: 'Ischio-jambiers sûr', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers'] },
              { label: 'Fessiers / Adducteurs sûr', categories: ['Cuisses & Fessiers'], patterns: ['glute_adduction'], preferredMuscles: ['Fessiers', 'Adducteurs'] },
              { label: 'Mollets sûr', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
              { label: 'Gainage sûr', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
            ]
          : focus.startsWith('upper')
            ? [
                { label: 'Dos sûr', categories: ['Dos'], patterns: ['pull_horizontal', 'pull_vertical'], preferCompound: true },
                { label: 'Biceps sûr', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
                { label: 'Triceps sûr', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
                { label: 'Abdominaux sûr', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
              ]
            : focus.startsWith('push')
              ? [
                  { label: 'Triceps sûr', categories: ['Bras'], patterns: ['triceps'], preferredMuscles: ['Triceps'] },
                  { label: 'Abdominaux sûr', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
                ]
              : focus.startsWith('pull')
                ? [
                    { label: 'Dos sûr', categories: ['Dos'], patterns: ['pull_horizontal', 'pull_vertical'], preferCompound: true },
                    { label: 'Biceps sûr', categories: ['Bras'], patterns: ['biceps'], preferredMuscles: ['Biceps'] },
                    { label: 'Abdominaux sûr', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
                  ]
                : [
                    { label: 'Dos sûr', categories: ['Dos'], patterns: ['pull_horizontal', 'pull_vertical'], preferCompound: true },
                    { label: 'Chaîne postérieure sûre', categories: ['Cuisses & Fessiers'], patterns: ['hinge_posterior'], preferredMuscles: ['Ischio-jambiers', 'Fessiers'] },
                    { label: 'Bras sûr', categories: ['Bras'], patterns: ['biceps', 'triceps'] },
                    { label: 'Mollets sûr', categories: ['Mollets'], patterns: ['calves'], setRatio: 0.85 },
                    { label: 'Abdominaux sûr', categories: ['Abdominaux'], patterns: ['core'], setRatio: 0.85 },
                  ];

        const estimateFutureMinDirectForMuscle = (muscle: string): number => {
          let futureSlots = 0;
          for (let d = dayIdx + 1; d < blueprints.length; d++) {
            for (const fSlot of blueprints[d].slots) {
              const targets = getSlotTargetMusclesForVolume(fSlot);
              if (targets.length === 1 && targets[0] === muscle && gymHasCandidateForSlot(fSlot)) {
                futureSlots++;
              }
            }
          }
          return futureSlots * 2;
        };

        const canReallocateCandidateSafely = (cand: ExerciceCatalogItem): boolean => {
          const minSets = 2;
          const unit = getExerciseUnitContribution(cand);
          for (const u of unit) {
            const target = volumeTargets.ciblesParMuscle[u.muscle];
            if (!target) continue;
            const progress = getMuscleVolumeProgress(
              weeklySummaryMap.get(u.muscle),
              target,
              volumeProgressOptions,
            );
            const minAddDirect = u.seriesDirectes * minSets;
            const minAddEff = (u.seriesDirectes + u.seriesIndirectesPonderees) * minSets;
            const futureMinDirect = estimateFutureMinDirectForMuscle(u.muscle);
            const futureMinIndirect =
              2 *
              estimateRemainingIndirectLoadForMuscle(
                u.muscle,
                blueprints,
                dayIdx,
                bp.slots.length - 1,
              );

            if (u.seriesDirectes > 0) {
              const directCeiling = Math.min(target.cibleMax, target.maxDirect);
              if (progress.seriesDirectes + minAddDirect + futureMinDirect > directCeiling) {
                return false;
              }
              if (
                progress.volumeEffectif + minAddEff + futureMinDirect + futureMinIndirect >
                target.maxEffectif + 1e-6
              ) {
                return false;
              }
            } else if (u.seriesIndirectesPonderees > 0) {
              if (!target.atteignableMateriel && progress.seriesDirectes === 0) {
                continue;
              }
              if (
                progress.volumeEffectif + minAddEff + futureMinDirect + futureMinIndirect >
                target.maxEffectif + 1e-6
              ) {
                return false;
              }
            }
          }
          return true;
        };

        let reallocated = 0;
        const maxRealloc = Math.min(2, droppedSafetySlotsCount);
        const remainingFallbacks = [...safeFallbacks];
        while (reallocated < maxRealloc && chosenItems.length < 5 && remainingFallbacks.length > 0) {
          // Pick the compatible fallback slot whose best exercise isn't already used this week and adds a fresh category for the day
          let bestIdx = -1;
          let bestPick: ExerciceCatalogItem | null = null;
          let bestScore = -Infinity;

          for (let i = 0; i < remainingFallbacks.length; i++) {
            const fbSlot = remainingFallbacks[i];
            const cand = pickForSlot(fbSlot, bp.slots.length + reallocated, true);
            if (!cand) continue;
            const weeklyUses = usedAcrossWeek.get(cand.id) ?? 0;
            if (weeklyUses > 0) continue;
            if (!canReallocateCandidateSafely(cand)) {
              continue;
            }
            const catAlreadyOnDay = chosenItems.some((c) => c.categorie === cand.categorie);
            const rankScore =
              (weeklyUses === 0 ? 100 : -weeklyUses * 100) +
              (catAlreadyOnDay ? -30 : 40) -
              i;
            if (rankScore > bestScore) {
              bestScore = rankScore;
              bestIdx = i;
              bestPick = cand;
            }
          }

          if (bestIdx === -1 || !bestPick) break;
          const [chosenFallbackSlot] = remainingFallbacks.splice(bestIdx, 1);
          appendChosenExercise(bestPick, chosenFallbackSlot, bp.slots.length + reallocated);
          reallocated++;

          const updatedBreakdown = estimateWorkoutBreakdown(
            chosenItems.map((it) => ({
              ...it,
              muscles: EXERCICES_BY_ID.get(it.exerciceId)?.muscles ?? [],
            })),
            prescription.restSec,
            transitions,
            durationOptions,
          );
          if (updatedBreakdown.totalSec >= (profile.dureeMaxSeanceMin - 10) * 60) {
            break;
          }
        }
      }
    }

    // Apply biomechanical tier ordering across all strategies when a session has at least 2 exercises:
    // - 'optimise': preserves consecutive equipment-station grouping within each tier
    // - 'equilibre' / 'objectif': strictly stable sort by tier preserving relative order within each tier
    let orderedItems = [...chosenItems];
    if (orderedItems.length >= 2) {
      const tiers = [0, 1, 2, 3].map((tier) =>
        orderedItems.filter((item) => getBiomechanicalOrderTier(item) === tier),
      );
      const sortedByTier: GeneratedExercisePlan[] = [];

      if (strategie === 'optimise') {
        let prevStation: TransitionCategory | null = null;

        for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
          const bucket = [...tiers[tierIdx]];
          if (bucket.length === 0) continue;

          const catCounts = new Map<TransitionCategory, number>();
          const catFirstIdx = new Map<TransitionCategory, number>();
          bucket.forEach((item, idx) => {
            const cat = getExerciseTransitionCategory(item);
            catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
            if (!catFirstIdx.has(cat)) catFirstIdx.set(cat, idx);
          });

          const anchorCat: TransitionCategory =
            prevStation && catCounts.has(prevStation)
              ? prevStation
              : getExerciseTransitionCategory(bucket[0]);

          bucket.sort((a, b) => {
            const catA = getExerciseTransitionCategory(a);
            const catB = getExerciseTransitionCategory(b);
            if (catA === catB) {
              if (tierIdx === 2 && a.categorie !== b.categorie) {
                if (a.categorie === 'Mollets') return -1;
                if (b.categorie === 'Mollets') return 1;
              }
              return a.ordre - b.ordre;
            }
            if (catA === anchorCat) return -1;
            if (catB === anchorCat) return 1;
            if (tierIdx === 2 && a.categorie !== b.categorie) {
              if (a.categorie === 'Mollets' && b.categorie === 'Abdominaux') return -1;
              if (a.categorie === 'Abdominaux' && b.categorie === 'Mollets') return 1;
            }
            const countDiff = (catCounts.get(catB) ?? 0) - (catCounts.get(catA) ?? 0);
            if (countDiff !== 0) return countDiff;
            return (catFirstIdx.get(catA) ?? 0) - (catFirstIdx.get(catB) ?? 0);
          });

          sortedByTier.push(...bucket);
          prevStation = getExerciseTransitionCategory(bucket[bucket.length - 1]);
        }
      } else {
        for (const bucket of tiers) {
          sortedByTier.push(...bucket);
        }
      }

      orderedItems = sortedByTier.map((it, idx) => ({ ...it, ordre: idx + 1 }));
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

    // Sync actual post-adapter prescribed sets into prior days' weekly tracker before dayIdx + 1
    for (const fe of finalExercises) {
      const full = EXERCICES_BY_ID.get(fe.exerciceId);
      committedPriorDaysInputs.push({
        exerciceId: fe.exerciceId,
        nombreSeries: fe.nombreSeries,
        nom: fe.nom,
        categorie: fe.categorie,
        musclesPrincipaux: fe.musclesPrincipaux,
        muscles: full?.muscles,
        movementContext: full ? resolveExerciseVolumeContext(full) : undefined,
      });
    }

    return {
      id: `${strategie}-${dayIdx + 1}`,
      nom: bp.nom,
      jour: assignedDays[dayIdx] ?? WEEKDAY_ORDER[dayIdx % 7],
      groupesMusculaires,
      reposSec: fitted.dureeReposSec,
      dureeEstimeeMin:
        finalExercises.length === 0
          ? 0
          : Math.min(
              profile.dureeMaxSeanceMin,
              Math.max(
                Math.min(10, profile.dureeMaxSeanceMin),
                Math.round(finalBreakdown.totalSec / 60),
              ),
            ),
      dureeMaterielMin: Math.round(finalBreakdown.setupSecTotal / 60),
      materielsRequis,
      exercices: finalExercises,
    };
  });

  // Final weekly ceiling safeguard (maxDirect & maxEffectif across all tracked groups)
  enforceWeeklyVolumeCeilings(
    generatedDays,
    volumeTargets,
    transitions,
    durationOptions,
    profile.dureeMaxSeanceMin,
  );

  // Never emit empty scheduled days when strict safety/equipment constraints leave no compatible exercise
  const emptyDaysCount = generatedDays.filter((d) => d.exercices.length === 0).length;
  const days = generatedDays.filter((d) => d.exercices.length > 0);

  // Compute weekly direct, raw indirect & weighted indirect volume via centralized calculator
  const volumeHebdoParMuscle = computeDaysMuscleVolumes(days);

  // Explicit warning if any residual weekly overload subsists after automatic calibration & ceiling pass
  const finalVolumeEvaluations = evaluateWeeklyMuscleVolumes(
    volumeHebdoParMuscle,
    volumeTargets,
  );
  const residualOverloads = finalVolumeEvaluations.filter(
    (ev) => ev.statut === 'surcharge_directe' || ev.statut === 'surcharge_effective',
  );
  if (residualOverloads.length > 0) {
    const seenOverloadMuscles = new Set<string>();
    const overloadDetails: string[] = [];
    for (const ev of residualOverloads) {
      if (seenOverloadMuscles.has(ev.muscle)) continue;
      seenOverloadMuscles.add(ev.muscle);
      if (ev.statut === 'surcharge_directe') {
        overloadDetails.push(
          `${ev.muscle} (${ev.seriesDirectes} séries directes > plafond ${ev.cible.maxDirect})`,
        );
      } else {
        overloadDetails.push(
          `${ev.muscle} (volume effectif ${ev.volumeEffectif} > plafond ${ev.cible.maxEffectif})`,
        );
      }
    }
    avertissements.push(
      `Dépassement de volume hebdomadaire résiduel malgré l’ajustement automatique pour : ${overloadDetails.join(', ')}.`,
    );
  }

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

  // Filter uncovered notices when a muscle actually receives significant indirect stimulation (and isn't safety-blocked)
  const indirectCoveredInfo: string[] = [];
  for (const [groupKey, notice] of Array.from(uncoveredMap.entries())) {
    const indirectSets =
      volumeHebdoParMuscle.find((v) => v.muscle === groupKey)?.seriesIndirectes ?? 0;
    const isBlockedBySafety = profile.limitations.length > 0 && notice.prudenceDisponibles > 0;
    const isPriority = priorityOrder.includes(groupKey);
    if (!isBlockedBySafety && !isPriority && indirectSets >= 6) {
      uncoveredMap.delete(groupKey);
      indirectCoveredInfo.push(`${groupKey} (${indirectSets} séries indirectes)`);
    }
  }

  if (indirectCoveredInfo.length > 0) {
    avertissements.push(
      `Sollicitation indirecte assurée via les mouvements polyarticulaires pour : ${indirectCoveredInfo.join(', ')}.`,
    );
  }

  const musclesLimites = Array.from(uncoveredMap.values());
  if (musclesLimites.length > 0) {
    avertissements.push(
      `Groupes musculaires non couverts ou incomplets par sécurité/matériel : ${musclesLimites.map((m) => m.groupe).join(', ')}.`,
    );
  }

  if (emptyDaysCount > 0) {
    avertissements.push(
      days.length > 0
        ? `${emptyDaysCount} séance(s) prévue(s) retirée(s) faute d’exercices strictement compatibles sans contourner tes limitations (${days.length} séance(s) conservée(s)/semaine).`
        : `${emptyDaysCount} séance(s) prévue(s) retirée(s) faute d’exercices strictement compatibles sans contourner tes limitations : aucune séance compatible disponible avec ce matériel et ces restrictions.`,
    );
  }

  const avgDuration = Math.round(
    days.reduce((sum, d) => sum + d.dureeEstimeeMin, 0) / Math.max(1, days.length),
  );
  const changementsMaterielTotal = countEquipmentSwitches(days);

  const goalChainLabel = orderedGoals.map((g) => labelForGoal(g)).join(' > ');
  const secondaryNote =
    orderedGoals.length > 1
      ? ` (hiérarchie : ${goalChainLabel})`
      : '';

  const actualRepSummary = formatActualRepRangesSummary(days);
  const strengthSets = days.flatMap((d) =>
    d.exercices
      .filter((e) => e.categorie !== 'Cardio')
      .map((e) => e.nombreSeries),
  );
  const actualSetsSummary =
    strengthSets.length > 0
      ? Math.min(...strengthSets) === Math.max(...strengthSets)
        ? `${strengthSets[0]} séries`
        : `${Math.min(...strengthSets)}–${Math.max(...strengthSets)} séries`
      : '';
  const prescriptionSummary = [actualSetsSummary, actualRepSummary]
    .filter(Boolean)
    .join(' · ');
  const prescriptionNote = prescriptionSummary
    ? `${prescriptionSummary}, repos ${prescription.restSec}s`
    : `repos ${prescription.restSec}s`;

  const metaByStrat: Record<
    Exclude<ProgrammeStrategie, 'manuel'>,
    { titre: string; sousTitre: string; description: string; rationale: string }
  > = {
    equilibre: {
      titre: 'Programme 1 · Équilibré',
      sousTitre: `Harmonieux · ${labelForGoal(primaryGoal)}`,
      description:
        'Répartition symétrique poussée/tirage et chaîne antérieure/postérieure, sans doublon de mouvement dans une même séance.',
      rationale: `Calibré sur ${labelForGoal(primaryGoal)}${secondaryNote} (${profile.niveau}, ${days.length} séance(s)/sem., ${prescriptionNote}, ratio poussée/tirage ${equilibrePousseeTirage.pousseeSeries}:${equilibrePousseeTirage.tirageSeries}).`,
    },
    optimise: {
      titre: 'Programme 2 · Optimisé',
      sousTitre: 'Pôles matériel groupés & transitions réduites',
      description:
        'Sélectionne des polyarticulaires haut rendement autour de 1 à 2 postes matériel par séance pour réduire les installations.',
      rationale: `${changementsMaterielTotal} changement(s) de poste matériel sur la semaine${salle ? ` dans « ${salle.nom} »` : ''}${secondaryNote} (${prescriptionNote}), calibré sous ${profile.dureeMaxSeanceMin} min.`,
    },
    objectif: {
      titre: 'Programme 3 · Orienté objectif',
      sousTitre: `Priorité ${labelForGoal(primaryGoal)}`,
      description:
        'Adapte la structure des séances, la sélection des mouvements, le volume et les plages de répétitions sur ta hiérarchie d’objectifs et tes zones prioritaires.',
      rationale:
        priorityOrder.length > 0
          ? `Priorités : ${priorityOrder.join(' > ')} · Objectifs : ${goalChainLabel} (${prescriptionNote}).`
          : `Structuré pour ${goalChainLabel} (${prescriptionNote}).`,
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

export function formatActualRepRangesSummary(
  days: ReadonlyArray<{
    exercices: ReadonlyArray<
      Pick<GeneratedExercisePlan, 'exerciceId' | 'categorie' | 'repetitionsMin' | 'repetitionsMax'>
    >;
  }>,
): string {
  let compMin = Infinity;
  let compMax = -Infinity;
  let isoMin = Infinity;
  let isoMax = -Infinity;

  for (const day of days) {
    for (const ex of day.exercices) {
      if (ex.categorie === 'Cardio') continue;
      const item = EXERCICES_BY_ID.get(ex.exerciceId);
      const isComp = item
        ? isCompoundExerciseItem(item)
        : isCompoundExerciseItem({ nom: '', categorie: ex.categorie, muscles: [] });
      if (isComp) {
        compMin = Math.min(compMin, ex.repetitionsMin);
        compMax = Math.max(compMax, ex.repetitionsMax);
      } else {
        isoMin = Math.min(isoMin, ex.repetitionsMin);
        isoMax = Math.max(isoMax, ex.repetitionsMax);
      }
    }
  }

  const hasComp = Number.isFinite(compMin) && Number.isFinite(compMax);
  const hasIso = Number.isFinite(isoMin) && Number.isFinite(isoMax);
  if (hasComp && hasIso) {
    if (compMin === isoMin && compMax === isoMax) {
      return `${compMin}–${compMax} reps`;
    }
    return `polyarticulaires ${compMin}–${compMax} · isolations ${isoMin}–${isoMax} reps`;
  }
  if (hasComp) return `${compMin}–${compMax} reps`;
  if (hasIso) return `${isoMin}–${isoMax} reps`;
  return '';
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
          : Math.max(10, Math.round(breakdown.totalSec / 60)),
      dureeMaterielMin: Math.round(breakdown.setupSecTotal / 60),
      exercices: nextExercises,
    };
  });

  const volumeHebdoParMuscle = computeDaysMuscleVolumes(nextDays);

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

export function resolveExerciseVolumeContext(
  ex: ExerciceCatalogItem,
): MovementVolumeContext {
  const pattern = classifyMovementPattern(ex);
  return {
    pattern,
    movementFamily: getExerciseMovementFamily(ex, pattern),
    isCompound: isCompoundCatalogItem(ex),
  };
}

export function computeDaysMuscleVolumes(
  days: ReadonlyArray<GeneratedDayPlan>,
): MuscleVolumeSummary[] {
  return computeWeeklyMuscleVolumes(
    days.flatMap((day) =>
      day.exercices.map((ex) => ({
        exerciceId: ex.exerciceId,
        nombreSeries: ex.nombreSeries,
        nom: ex.nom,
        categorie: ex.categorie,
        musclesPrincipaux: ex.musclesPrincipaux,
      })),
    ),
    {
      resolveMovement: resolveExerciseVolumeContext,
      fallbackUnknownCategory: true,
    },
  );
}
