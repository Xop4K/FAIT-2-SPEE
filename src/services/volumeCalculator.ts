import { EXERCICES_BY_ID } from '../data/catalog';
import type { ExerciceCatalogItem, ExerciceMuscle, Programme } from '../types/workout';

export type IndirectWeightCoefficient = 0 | 0.25 | 0.5;

export interface MovementVolumeContext {
  pattern: string;
  movementFamily: string;
  isCompound: boolean;
}

export interface VolumeExerciseInput {
  exerciceId: number;
  nombreSeries: number;
  nom?: string;
  categorie?: string;
  musclesPrincipaux?: string[];
  muscles?: ExerciceMuscle[];
  movementContext?: MovementVolumeContext;
}

export interface MuscleVolumeSummary {
  muscle: string;
  series: number;
  seriesDirectes: number;
  seriesIndirectes: number;
  seriesIndirectesPonderees: number;
}

export interface ComputeVolumeOptions {
  resolveMovement?: (ex: ExerciceCatalogItem) => MovementVolumeContext;
  fallbackUnknownCategory?: boolean;
}

const roundWeightedSets = (value: number): number => Math.round(value * 100) / 100;

/**
 * Internal convention for weighted indirect stimulation per (movement pattern/family, real motion, target secondary muscle).
 * Coefficients strictly belong to {0.5, 0.25, 0} and default to 0 whenever the biomechanical role is stabilizing or ambiguous.
 */
export function resolveIndirectMuscleCoefficient(params: {
  pattern: string;
  movementFamily: string;
  isCompound: boolean;
  exerciseName: string;
  primaryMuscles: ReadonlySet<string>;
  secondaryMuscle: string;
}): IndirectWeightCoefficient {
  const {
    pattern,
    movementFamily,
    isCompound,
    exerciseName,
    primaryMuscles,
    secondaryMuscle,
  } = params;
  const lowerName = exerciseName.toLowerCase();

  if (primaryMuscles.has(secondaryMuscle)) {
    return 0;
  }

  switch (pattern) {
    case 'push_horizontal': {
      if (primaryMuscles.has('Grand dentelé')) {
        return 0;
      }
      if (movementFamily === 'pecs_fly' || !isCompound) {
        if (primaryMuscles.has('Pectoraux') && secondaryMuscle === 'Épaules') {
          return 0.25;
        }
        return 0;
      }
      if (primaryMuscles.has('Pectoraux')) {
        if (secondaryMuscle === 'Triceps') return 0.5;
        if (secondaryMuscle === 'Épaules') return 0.25;
        return 0;
      }
      if (primaryMuscles.has('Triceps')) {
        if (secondaryMuscle === 'Pectoraux') return 0.5;
        if (secondaryMuscle === 'Épaules') return 0.25;
        return 0;
      }
      return 0;
    }

    case 'push_vertical': {
      if (!isCompound) return 0;
      if (primaryMuscles.has('Épaules')) {
        if (secondaryMuscle === 'Triceps') return 0.5;
        if (secondaryMuscle === 'Pectoraux') return 0.25;
        return 0;
      }
      if (primaryMuscles.has('Triceps')) {
        if (secondaryMuscle === 'Épaules') return 0.5;
        if (secondaryMuscle === 'Pectoraux') return 0.25;
        return 0;
      }
      return 0;
    }

    case 'pull_vertical': {
      if (!isCompound || !primaryMuscles.has('Dos')) {
        return 0;
      }
      if (secondaryMuscle === 'Biceps') return 0.5;
      if (
        secondaryMuscle === 'Épaules' ||
        secondaryMuscle === 'Avant-bras' ||
        secondaryMuscle === 'Trapèzes' ||
        secondaryMuscle === 'Rhomboïdes'
      ) {
        return 0.25;
      }
      return 0;
    }

    case 'pull_horizontal': {
      if (!primaryMuscles.has('Dos')) {
        return 0;
      }
      if (isCompound) {
        if (secondaryMuscle === 'Biceps') return 0.5;
        if (
          secondaryMuscle === 'Épaules' ||
          secondaryMuscle === 'Avant-bras' ||
          secondaryMuscle === 'Trapèzes' ||
          secondaryMuscle === 'Rhomboïdes'
        ) {
          return 0.25;
        }
        return 0;
      }
      if (
        secondaryMuscle === 'Biceps' ||
        secondaryMuscle === 'Avant-bras' ||
        secondaryMuscle === 'Trapèzes' ||
        secondaryMuscle === 'Rhomboïdes'
      ) {
        return 0.25;
      }
      return 0;
    }

    case 'back_pullover': {
      if (primaryMuscles.has('Dos')) {
        if (secondaryMuscle === 'Triceps' || secondaryMuscle === 'Épaules') {
          return 0.25;
        }
        if (secondaryMuscle === 'Pectoraux' && /pullover/.test(lowerName)) {
          return 0.25;
        }
        return 0;
      }
      if (primaryMuscles.has('Pectoraux')) {
        if (secondaryMuscle === 'Dos' || secondaryMuscle === 'Triceps') {
          return 0.25;
        }
        return 0;
      }
      return 0;
    }

    case 'rear_delt_pull': {
      if (!primaryMuscles.has('Épaules')) return 0;
      if (secondaryMuscle === 'Trapèzes' || secondaryMuscle === 'Rhomboïdes') {
        return 0.25;
      }
      if (secondaryMuscle === 'Dos' && /reverse fly|rear|face pull/.test(lowerName)) {
        return 0.25;
      }
      if (secondaryMuscle === 'Biceps' && isCompound && /row/.test(lowerName)) {
        return 0.25;
      }
      return 0;
    }

    case 'delt_isolation': {
      if (!primaryMuscles.has('Épaules')) return 0;
      if (
        secondaryMuscle === 'Trapèzes' &&
        /lateral|upright|y-raise|raise/.test(lowerName)
      ) {
        return 0.25;
      }
      return 0;
    }

    case 'back_shrug': {
      if (!primaryMuscles.has('Trapèzes')) return 0;
      if (
        secondaryMuscle === 'Rhomboïdes' ||
        secondaryMuscle === 'Épaules' ||
        secondaryMuscle === 'Avant-bras'
      ) {
        return 0.25;
      }
      return 0;
    }

    case 'back_lumbar': {
      if (
        primaryMuscles.has('Lombaires') &&
        isCompound &&
        /extension|hyper|good morning|deadlift|reverse hyper/.test(lowerName)
      ) {
        if (secondaryMuscle === 'Fessiers' || secondaryMuscle === 'Ischio-jambiers') {
          return 0.25;
        }
      }
      return 0;
    }

    case 'quad_dominant': {
      if (movementFamily === 'quad_extension' || !isCompound) {
        return 0;
      }
      if (primaryMuscles.has('Quadriceps')) {
        if (secondaryMuscle === 'Fessiers') return 0.5;
        return 0;
      }
      if (primaryMuscles.has('Fessiers')) {
        if (
          /pike|push-?up|spider|row/.test(lowerName)
        ) {
          return 0;
        }
        if (secondaryMuscle === 'Quadriceps') return 0.5;
        if (secondaryMuscle === 'Ischio-jambiers') return 0.25;
        return 0;
      }
      return 0;
    }

    case 'hinge_posterior': {
      if (movementFamily === 'post_leg_curl') {
        return 0;
      }
      if (movementFamily === 'post_hip_thrust') {
        if (primaryMuscles.has('Fessiers') && secondaryMuscle === 'Ischio-jambiers') {
          return 0.25;
        }
        return 0;
      }
      if (movementFamily === 'post_deadlift_hinge') {
        if (primaryMuscles.has('Ischio-jambiers') && secondaryMuscle === 'Fessiers') {
          return 0.5;
        }
        if (primaryMuscles.has('Fessiers') && secondaryMuscle === 'Ischio-jambiers') {
          return 0.5;
        }
        if (secondaryMuscle === 'Lombaires') {
          return 0.25;
        }
        return 0;
      }
      if (movementFamily === 'post_glute_dynamic') {
        if (primaryMuscles.has('Fessiers') && secondaryMuscle === 'Ischio-jambiers') {
          if (/pull through|swing|hip extension|reverse hyper/.test(lowerName)) {
            return 0.5;
          }
          if (/kickback|donkey kick/.test(lowerName)) {
            return 0.25;
          }
        }
        if (
          secondaryMuscle === 'Lombaires' &&
          /pull through|swing|hip extension|reverse hyper/.test(lowerName)
        ) {
          return 0.25;
        }
        return 0;
      }
      return 0;
    }

    case 'biceps': {
      if (
        primaryMuscles.has('Biceps') &&
        secondaryMuscle === 'Avant-bras' &&
        !/lunge|step up/.test(lowerName)
      ) {
        return 0.25;
      }
      return 0;
    }

    case 'triceps': {
      if (!primaryMuscles.has('Triceps')) return 0;
      if (
        movementFamily === 'triceps_dip' ||
        (movementFamily === 'triceps_lying_press' &&
          isCompound &&
          /bench|jm bench|elbow press|dip/.test(lowerName))
      ) {
        if (secondaryMuscle === 'Pectoraux') return 0.5;
        if (secondaryMuscle === 'Épaules') return 0.25;
      }
      return 0;
    }

    case 'glute_adduction':
    case 'core':
    case 'calves':
    case 'forearms':
    case 'loaded_carry':
    case 'cardio':
    case 'other':
    default:
      return 0;
  }
}

export function computeWeeklyMuscleVolumes(
  items: ReadonlyArray<VolumeExerciseInput>,
  options: ComputeVolumeOptions = {},
): MuscleVolumeSummary[] {
  const directVolumes = new Map<string, number>();
  const indirectVolumes = new Map<string, number>();
  const weightedIndirectVolumes = new Map<string, number>();

  for (const item of items) {
    const sets = Number.isFinite(item.nombreSeries) ? Math.max(0, item.nombreSeries) : 0;
    if (sets <= 0) continue;

    const cat = EXERCICES_BY_ID.get(item.exerciceId);
    const sourceMuscles = cat?.muscles ?? item.muscles;

    const principals = Array.from(
      new Set(
        sourceMuscles
          ? sourceMuscles.filter((m) => m.role === 'principal').map((m) => m.muscle)
          : item.musclesPrincipaux ?? [],
      ),
    );

    const targets =
      principals.length > 0
        ? principals
        : item.categorie
          ? [item.categorie]
          : options.fallbackUnknownCategory
            ? ['Général']
            : [];

    if (targets.length === 0) continue;

    for (const m of targets) {
      directVolumes.set(m, (directVolumes.get(m) ?? 0) + sets);
    }

    const secondaries = Array.from(
      new Set(
        sourceMuscles
          ? sourceMuscles
              .filter((m) => m.role === 'secondaire' && !targets.includes(m.muscle))
              .map((m) => m.muscle)
          : [],
      ),
    );

    if (secondaries.length === 0) continue;

    const context: MovementVolumeContext | null = item.movementContext
      ? item.movementContext
      : cat && options.resolveMovement
        ? options.resolveMovement(cat)
        : null;

    const primarySet = new Set(targets);
    const exName = cat?.nom ?? item.nom ?? '';

    for (const m of secondaries) {
      indirectVolumes.set(m, (indirectVolumes.get(m) ?? 0) + sets);

      if (context) {
        const coeff = resolveIndirectMuscleCoefficient({
          pattern: context.pattern,
          movementFamily: context.movementFamily,
          isCompound: context.isCompound,
          exerciseName: exName,
          primaryMuscles: primarySet,
          secondaryMuscle: m,
        });
        if (coeff > 0) {
          weightedIndirectVolumes.set(
            m,
            (weightedIndirectVolumes.get(m) ?? 0) + sets * coeff,
          );
        }
      }
    }
  }

  const allTrackedMuscles = new Set<string>([
    ...directVolumes.keys(),
    ...indirectVolumes.keys(),
  ]);

  return Array.from(allTrackedMuscles)
    .map((muscle) => {
      const seriesDirectes = directVolumes.get(muscle) ?? 0;
      const seriesIndirectes = indirectVolumes.get(muscle) ?? 0;
      const seriesIndirectesPonderees = roundWeightedSets(
        weightedIndirectVolumes.get(muscle) ?? 0,
      );
      return {
        muscle,
        series: seriesDirectes,
        seriesDirectes,
        seriesIndirectes,
        seriesIndirectesPonderees,
      };
    })
    .sort(
      (a, b) =>
        b.seriesDirectes - a.seriesDirectes ||
        b.seriesIndirectes - a.seriesIndirectes ||
        b.seriesIndirectesPonderees - a.seriesIndirectesPonderees,
    );
}

export function computeProgrammeListMuscleVolumes(
  programmes: ReadonlyArray<Programme>,
  options: ComputeVolumeOptions = {},
): MuscleVolumeSummary[] {
  const scaledInputs: VolumeExerciseInput[] = [];
  for (const prog of programmes) {
    const sessionsPerWeek = Math.max(1, prog.joursPlanifies?.length ?? 1);
    for (const pe of prog.exercices) {
      const baseSets = Number.isFinite(pe.nombreSeries) ? Math.max(0, pe.nombreSeries) : 0;
      if (baseSets <= 0) continue;
      scaledInputs.push({
        exerciceId: pe.exerciceId,
        nombreSeries: baseSets * sessionsPerWeek,
      });
    }
  }
  return computeWeeklyMuscleVolumes(scaledInputs, options);
}
