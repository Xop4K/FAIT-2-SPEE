import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  computeDaysMuscleVolumes,
  generateThreeProgrammes,
} from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import { createDefaultUserProfile } from '../src/services/storage';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import {
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
} from '../src/services/workoutAdapter';
import type {
  FitnessGoal,
  FitnessLevel,
  PhysicalLimitation,
  Salle,
  UserPreferences,
  UserProfile,
} from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

const ALL_WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

const FULL_ALL_GYM: Salle = {
  id: 1,
  nom: 'Full All',
  typeSalle: 'commerciale',
  materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
};

const REF_HOME_GYM: Salle = {
  id: 4,
  nom: 'Home Référence',
  typeSalle: 'home_gym',
  materiels: [
    'Poids du corps (sol)',
    'Haltères',
    'Banc inclinable / déclinable',
    'Barre droite',
    'Élastiques (résistance)',
  ],
};

const BODYWEIGHT_GYM: Salle = {
  id: 5,
  nom: 'Poids du corps uniquement',
  typeSalle: 'modulable',
  materiels: ['Poids du corps (sol)'],
};

const GYMS: Salle[] = [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM];

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  const goal = overrides.objectifPrincipal ?? 'prise_masse';
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: overrides.objectifs ?? [goal],
    objectifPrincipal: goal,
    seancesParSemaine: overrides.seancesParSemaine ?? 4,
    joursDisponibles: [...ALL_WEEKDAYS],
    dureeMaxSeanceMin: overrides.dureeMaxSeanceMin ?? 60,
    sallePrefereeId: overrides.sallePrefereeId ?? FULL_ALL_GYM.id,
    limitations: overrides.limitations ?? [],
    prioritesMusculaires: overrides.prioritesMusculaires ?? [],
    ...overrides,
  };
}

function getStrictPool(gym: Salle, limitations: PhysicalLimitation[] = []) {
  const allowed = new Set(getSalleEffectiveMateriels(gym));
  return EXERCICES_CATALOG.filter(
    (ex) =>
      canPerformExerciseInSalle(ex, allowed) &&
      assessExerciseSafety(ex, limitations).verdict === 'compatible',
  );
}

describe('P2.3b-2b-2a — Protection des expositions (secondAngle) et plafonds des fallbacks inter-muscles', () => {
  it('1. secondAngle / isReplaceable (4–5j, FullAll & RefHome, débutant & intermédiaire, prise_masse, objectif) : protège Pectoraux et Épaules sans surcharge ni suppression de créneau unique', () => {
    const equippedGyms = [FULL_ALL_GYM, REF_HOME_GYM];
    const levels: FitnessLevel[] = ['debutant', 'intermediaire'];
    const durations = [45, 60, 90] as const;

    for (const prio of ['Pectoraux', 'Épaules'] as const) {
      const protectedGroup = prio === 'Pectoraux' ? 'Épaules' : 'Pectoraux';

      for (const freq of [4, 5] as const) {
        for (const gym of equippedGyms) {
          const pool = getStrictPool(gym);
          for (const niveau of levels) {
            for (const dureeMaxSeanceMin of durations) {
              const profile = makeProfile({
                niveau,
                objectifPrincipal: 'prise_masse',
                seancesParSemaine: freq,
                dureeMaxSeanceMin,
                sallePrefereeId: gym.id,
                prioritesMusculaires: [prio],
              });
              const targets = computeWeeklyVolumeTargets(profile, pool);
              const obj = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS).find(
                (o) => o.strategie === 'objectif',
              )!;
              const calcVol = computeDaysMuscleVolumes(obj.days);
              const evals = evaluateWeeklyMuscleVolumes(calcVol, targets);
              const byMuscle = new Map(evals.map((e) => [e.muscle, e]));

              const countPrimarySlots = (muscle: string) =>
                obj.days.reduce(
                  (acc, d) =>
                    acc + d.exercices.filter((ex) => ex.musclesPrincipaux.includes(muscle)).length,
                  0,
                );

              // >= 2 expositions hebdomadaires et >= minDirect pour Pectoraux, Épaules et Dos
              expect(countPrimarySlots(protectedGroup)).toBeGreaterThanOrEqual(2);
              expect(countPrimarySlots(prio)).toBeGreaterThanOrEqual(2);
              expect(countPrimarySlots('Dos')).toBeGreaterThanOrEqual(2);
              expect(countPrimarySlots('Triceps')).toBeGreaterThanOrEqual(1);
              expect(countPrimarySlots('Biceps')).toBeGreaterThanOrEqual(1);

              const protectedEval = byMuscle.get(protectedGroup)!;
              expect(protectedEval.seriesDirectes).toBeGreaterThanOrEqual(
                protectedEval.cible.minDirect,
              );

              const prioEval = byMuscle.get(prio)!;
              expect(prioEval.seriesDirectes).toBeGreaterThanOrEqual(prioEval.cible.minDirect);
              expect(prioEval.seriesDirectes).toBeLessThanOrEqual(prioEval.cible.maxDirect);

              // Zéro surcharge directe ou effective sur tout le programme
              for (const ev of evals) {
                expect(ev.statut).not.toBe('surcharge_directe');
                expect(ev.statut).not.toBe('surcharge_effective');
              }

              // Plancher 2 séries et durée max respectés
              const transitions = getEffectiveTransitionSettings(gym);
              for (const d of obj.days) {
                const seen = new Set<number>();
                for (const ex of d.exercices) {
                  expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                  expect(seen.has(ex.exerciceId)).toBe(false);
                  seen.add(ex.exerciceId);
                }
                expect(d.dureeEstimeeMin).toBeLessThanOrEqual(dureeMaxSeanceMin);
                const est = estimateWorkoutBreakdown(
                  d.exercices.map((it) => ({
                    ...it,
                    muscles: EXERCICES_BY_ID.get(it.exerciceId)?.muscles ?? [],
                  })),
                  obj.reposSec,
                  transitions,
                );
                expect(est.totalSec).toBeLessThanOrEqual(dureeMaxSeanceMin * 60);
              }
            }
          }
        }
      }
    }
  }, 60000);

  it('2. Cas reproductibles d’audit : 4j et 5j FullAll intermédiaire prise_masse 60 min (objectif, prio=Pectoraux et prio=Épaules)', () => {
    const pool = getStrictPool(FULL_ALL_GYM);

    for (const freq of [4, 5] as const) {
      for (const prio of ['Pectoraux', 'Épaules'] as const) {
        const other = prio === 'Pectoraux' ? 'Épaules' : 'Pectoraux';
        const profile = makeProfile({
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: FULL_ALL_GYM.id,
          prioritesMusculaires: [prio],
        });
        const targets = computeWeeklyVolumeTargets(profile, pool);
        const obj = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
          (o) => o.strategie === 'objectif',
        )!;
        const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(obj.days), targets);
        const byMuscle = new Map(evals.map((e) => [e.muscle, e]));

        const otherSlots = obj.days.reduce(
          (acc, d) => acc + d.exercices.filter((ex) => ex.musclesPrincipaux.includes(other)).length,
          0,
        );
        expect(otherSlots).toBeGreaterThanOrEqual(2);

        const otherEval = byMuscle.get(other)!;
        expect(otherEval.seriesDirectes).toBeGreaterThanOrEqual(otherEval.cible.cibleMin);
        expect(otherEval.statut).toBe('dans_cible');

        const prioEval = byMuscle.get(prio)!;
        expect(prioEval.seriesDirectes).toBeGreaterThanOrEqual(prioEval.cible.cibleMin);
        expect(prioEval.seriesDirectes).toBeLessThanOrEqual(prioEval.cible.maxDirect);

        const triEval = byMuscle.get('Triceps')!;
        expect(triEval.seriesDirectes).toBeGreaterThanOrEqual(triEval.cible.minDirect);
      }
    }
  });

  it('3. Fallbacks au plafond — Fessiers (4–5j BW débutant force objectif : genoux, genoux+bas_du_dos, genoux+epaules)', () => {
    const limSets: PhysicalLimitation[][] = [
      ['genoux'],
      ['genoux', 'bas_du_dos'],
      ['genoux', 'epaules'],
    ];

    for (const freq of [4, 5] as const) {
      for (const limitations of limSets) {
        const profile = makeProfile({
          niveau: 'debutant',
          objectifPrincipal: 'force',
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: BODYWEIGHT_GYM.id,
          limitations,
        });
        const pool = getStrictPool(BODYWEIGHT_GYM, limitations);
        const targets = computeWeeklyVolumeTargets(profile, pool);
        const obj = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS).find(
          (o) => o.strategie === 'objectif',
        )!;
        const calcVol = computeDaysMuscleVolumes(obj.days);
        const evals = evaluateWeeklyMuscleVolumes(calcVol, targets);
        const glutes = evals.find((e) => e.muscle === 'Fessiers')!;

        expect(glutes.cible.maxDirect).toBe(8);
        expect(glutes.seriesDirectes).toBeLessThanOrEqual(8);
        expect(glutes.volumeEffectif).toBeLessThanOrEqual(glutes.cible.maxEffectif);
        expect(glutes.statut).not.toBe('surcharge_directe');
        expect(glutes.statut).not.toBe('surcharge_effective');

        // Aucun avertissement résiduel de surcharge
        expect(
          obj.avertissements.some((w) => w.includes('Dépassement de volume hebdomadaire résiduel')),
        ).toBe(false);

        // Les muscles atteignables (Fessiers, Mollets) restent réellement travaillés, et plancher 2 séries respecté
        expect(glutes.seriesDirectes).toBeGreaterThanOrEqual(glutes.cible.minDirect);
        const calves = evals.find((e) => e.muscle === 'Mollets')!;
        if (calves.atteignableMateriel) {
          expect(calves.seriesDirectes).toBeGreaterThan(0);
        }
        const pushAllUnreachable = ['Pectoraux', 'Épaules', 'Triceps'].every(
          (m) => evals.find((e) => e.muscle === m)?.atteignableMateriel === false,
        );
        for (const d of obj.days) {
          const isFullyBlockedPushDay =
            d.nom.toLowerCase().includes('push') && pushAllUnreachable;
          expect(d.exercices.length).toBeGreaterThanOrEqual(isFullyBlockedPushDay ? 1 : 2);
          for (const ex of d.exercices) {
            expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
            const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
            expect(assessExerciseSafety(item, limitations).verdict).toBe('compatible');
          }
        }
      }
    }
  });

  it('4. Fallbacks au plafond — Biceps (4–5j BW débutant force equilibre : bas_du_dos+epaules, genoux+bas_du_dos+epaules)', () => {
    const limSets: PhysicalLimitation[][] = [
      ['bas_du_dos', 'epaules'],
      ['genoux', 'bas_du_dos', 'epaules'],
    ];

    for (const freq of [4, 5] as const) {
      for (const limitations of limSets) {
        const profile = makeProfile({
          niveau: 'debutant',
          objectifPrincipal: 'force',
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: BODYWEIGHT_GYM.id,
          limitations,
        });
        const pool = getStrictPool(BODYWEIGHT_GYM, limitations);
        const targets = computeWeeklyVolumeTargets(profile, pool);
        const eq = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS).find(
          (o) => o.strategie === 'equilibre',
        )!;
        const calcVol = computeDaysMuscleVolumes(eq.days);
        const evals = evaluateWeeklyMuscleVolumes(calcVol, targets);
        const biceps = evals.find((e) => e.muscle === 'Biceps')!;

        expect(biceps.cible.maxDirect).toBe(7);
        expect(biceps.seriesDirectes).toBeLessThanOrEqual(7);
        expect(biceps.volumeEffectif).toBeLessThanOrEqual(biceps.cible.maxEffectif);
        expect(biceps.statut).not.toBe('surcharge_directe');
        expect(biceps.statut).not.toBe('surcharge_effective');

        // Aucun avertissement résiduel de surcharge
        expect(
          eq.avertissements.some((w) => w.includes('Dépassement de volume hebdomadaire résiduel')),
        ).toBe(false);

        // Biceps atteignable reste au-dessus de minDirect et plancher de 2 séries respecté
        expect(biceps.seriesDirectes).toBeGreaterThanOrEqual(biceps.cible.minDirect);
        for (const d of eq.days) {
          for (const ex of d.exercices) {
            expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
            const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
            expect(assessExerciseSafety(item, limitations).verdict).toBe('compatible');
          }
        }
      }
    }
  });

  it('5. Non-régression matrice étendue limitations 4–5j (648 programmes) : 0 surcharge, 0 avertissement résiduel, 0 doublon le même jour, plancher 2 séries et sécurité stricte', { timeout: 120000 }, () => {
    const limSets: PhysicalLimitation[][] = [
      ['genoux'],
      ['bas_du_dos'],
      ['epaules'],
      ['poignets_coudes'],
      ['cervicales'],
      ['genoux', 'bas_du_dos'],
      ['genoux', 'epaules'],
      ['bas_du_dos', 'epaules'],
      ['genoux', 'bas_du_dos', 'epaules'],
    ];
    let checked = 0;

    for (const freq of [4, 5] as const) {
      for (const gym of GYMS) {
        const allowed = new Set(getSalleEffectiveMateriels(gym));
        for (const limitations of limSets) {
          const pool = getStrictPool(gym, limitations);
          for (const niveau of ['debutant', 'intermediaire'] as FitnessLevel[]) {
            for (const goal of ['prise_masse', 'force'] as FitnessGoal[]) {
              const profile = makeProfile({
                niveau,
                objectifPrincipal: goal,
                seancesParSemaine: freq,
                dureeMaxSeanceMin: 60,
                sallePrefereeId: gym.id,
                limitations,
              });
              const targets = computeWeeklyVolumeTargets(profile, pool);
              const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
              for (const opt of options) {
                checked++;
                const calcVol = computeDaysMuscleVolumes(opt.days);
                const evals = evaluateWeeklyMuscleVolumes(calcVol, targets);
                for (const ev of evals) {
                  expect(ev.statut).not.toBe('surcharge_directe');
                  expect(ev.statut).not.toBe('surcharge_effective');
                }
                expect(
                  opt.avertissements.some((w) =>
                    w.includes('Dépassement de volume hebdomadaire résiduel'),
                  ),
                ).toBe(false);

                for (const d of opt.days) {
                  const seen = new Set<number>();
                  for (const ex of d.exercices) {
                    expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                    expect(seen.has(ex.exerciceId)).toBe(false);
                    seen.add(ex.exerciceId);
                    const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
                    expect(canPerformExerciseInSalle(item, allowed)).toBe(true);
                    expect(assessExerciseSafety(item, limitations).verdict).toBe('compatible');
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(checked).toBe(648);
  });

  it('6. Non-régression branches 2–3 et 6–7 séances : 0 surcharge, durées, récupération et pas de suppression générale des séances courtes', () => {
    const sampleGoals: FitnessGoal[] = ['prise_masse', 'force', 'remise_en_forme'];
    let checked = 0;

    for (const freq of [2, 3, 6, 7] as const) {
      for (const gym of GYMS) {
        const pool = getStrictPool(gym);
        const transitions = getEffectiveTransitionSettings(gym);
        for (const niveau of ['debutant', 'intermediaire'] as FitnessLevel[]) {
          for (const goal of sampleGoals) {
            const profile = makeProfile({
              niveau,
              objectifPrincipal: goal,
              seancesParSemaine: freq,
              dureeMaxSeanceMin: 60,
              sallePrefereeId: gym.id,
            });
            const targets = computeWeeklyVolumeTargets(profile, pool);
            const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
            for (const opt of options) {
              checked++;
              const evals = evaluateWeeklyMuscleVolumes(
                computeDaysMuscleVolumes(opt.days),
                targets,
              );
              for (const ev of evals) {
                expect(ev.statut).not.toBe('surcharge_directe');
                expect(ev.statut).not.toBe('surcharge_effective');
              }
              expect(opt.days.length).toBe(freq);
              for (const d of opt.days) {
                expect(d.exercices.length).toBeGreaterThanOrEqual(2);
                const seen = new Set<number>();
                for (const ex of d.exercices) {
                  expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                  expect(seen.has(ex.exerciceId)).toBe(false);
                  seen.add(ex.exerciceId);
                }
                expect(d.dureeEstimeeMin).toBeLessThanOrEqual(60);
                const est = estimateWorkoutBreakdown(
                  d.exercices.map((it) => ({
                    ...it,
                    muscles: EXERCICES_BY_ID.get(it.exerciceId)?.muscles ?? [],
                  })),
                  opt.reposSec,
                  transitions,
                );
                expect(est.totalSec).toBeLessThanOrEqual(60 * 60);
              }
            }
          }
        }
      }
    }

    expect(checked).toBe(216);
  }, 120000);
});
