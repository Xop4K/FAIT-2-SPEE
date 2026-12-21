import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  classifyMovementPattern,
  computeDaysMuscleVolumes,
  generateThreeProgrammes,
  getExerciseMovementFamily,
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
const LEVELS: FitnessLevel[] = ['debutant', 'intermediaire', 'avance'];
const GOALS: FitnessGoal[] = [
  'prise_masse',
  'force',
  'perte_graisse',
  'remise_en_forme',
  'endurance',
];
const DURATIONS = [45, 60, 90] as const;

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

function getStrictPool(gym: Salle) {
  const allowed = new Set(getSalleEffectiveMateriels(gym));
  return EXERCICES_CATALOG.filter(
    (ex) =>
      canPerformExerciseInSalle(ex, allowed) &&
      assessExerciseSafety(ex, []).verdict === 'compatible',
  );
}

describe('P2.3b-2b-1 — Calibration structurelle des blueprints à 4 et 5 séances', () => {
  it('1. Matrice complète 4–5 séances (810 programmes) : 0 surcharge, 0 dépassement durée, plancher 2 séries, matériel/sécurité et synchro volume respectés', () => {
    let count = 0;

    for (const freq of [4, 5] as const) {
      for (const gym of GYMS) {
        const allowed = new Set(getSalleEffectiveMateriels(gym));
        const pool = getStrictPool(gym);
        const transitions = getEffectiveTransitionSettings(gym);

        for (const niveau of LEVELS) {
          for (const goal of GOALS) {
            for (const dureeMaxSeanceMin of DURATIONS) {
              const profile = makeProfile({
                niveau,
                objectifPrincipal: goal,
                seancesParSemaine: freq,
                dureeMaxSeanceMin,
                sallePrefereeId: gym.id,
              });
              const targets = computeWeeklyVolumeTargets(profile, pool);
              const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
              expect(options).toHaveLength(3);

              const eqOpt = options.find((o) => o.strategie === 'equilibre')!;
              const opOpt = options.find((o) => o.strategie === 'optimise')!;
              expect(opOpt.changementsMaterielTotal).toBeDefined();
              expect(eqOpt.changementsMaterielTotal).toBeDefined();
              expect(opOpt.changementsMaterielTotal!).toBeLessThanOrEqual(
                eqOpt.changementsMaterielTotal!,
              );

              for (const opt of options) {
                count++;
                const calcVol = computeDaysMuscleVolumes(opt.days);

                // Synchro stricte computeDaysMuscleVolumes vs opt.volumeHebdoParMuscle
                for (const c of calcVol) {
                  const v = opt.volumeHebdoParMuscle.find((x) => x.muscle === c.muscle);
                  expect(v).toBeDefined();
                  expect(v!.seriesDirectes).toBeCloseTo(c.seriesDirectes, 2);
                  expect(v!.seriesIndirectes).toBeCloseTo(c.seriesIndirectes, 2);
                }

                // Zéro surcharge directe ou effective
                const evals = evaluateWeeklyMuscleVolumes(calcVol, targets);
                for (const ev of evals) {
                  expect(ev.statut).not.toBe('surcharge_directe');
                  expect(ev.statut).not.toBe('surcharge_effective');
                }

                // Zéro doublon de séance dans la semaine
                const daySigs = opt.days.map((d) =>
                  d.exercices
                    .map((e) => e.exerciceId)
                    .sort((a, b) => a - b)
                    .join(','),
                );
                expect(new Set(daySigs).size).toBe(daySigs.length);

                for (const day of opt.days) {
                  expect(day.exercices.length).toBeGreaterThan(0);
                  expect(day.dureeEstimeeMin).toBeLessThanOrEqual(dureeMaxSeanceMin);

                  const breakdown = estimateWorkoutBreakdown(
                    day.exercices.map((fe) => ({
                      ...fe,
                      muscles: EXERCICES_BY_ID.get(fe.exerciceId)?.muscles ?? [],
                    })),
                    opt.reposSec,
                    transitions,
                  );
                  expect(breakdown.totalSec).toBeLessThanOrEqual(dureeMaxSeanceMin * 60);

                  for (const ex of day.exercices) {
                    expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                    const cat = EXERCICES_BY_ID.get(ex.exerciceId);
                    expect(cat).toBeDefined();
                    expect(canPerformExerciseInSalle(cat!, allowed)).toBe(true);
                    expect(assessExerciseSafety(cat!, []).verdict).toBe('compatible');
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(count).toBe(810);
  }, 120000);

  it('2. Pectoraux à 4 séances : 3e angle / isolation ajouté quand le temps, niveau et objectif le justifient, sans réduire les Épaules sous minDirect ni surcharger 5 séances', () => {
    for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
      const pool = getStrictPool(gym);
      for (const goal of ['prise_masse', 'endurance', 'perte_graisse'] as FitnessGoal[]) {
        const prof4 = makeProfile({
          niveau: 'intermediaire',
          objectifPrincipal: goal,
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: gym.id,
        });
        const targets4 = computeWeeklyVolumeTargets(prof4, pool);
        for (const opt of generateThreeProgrammes(prof4, [gym], DEFAULT_PREFS)) {
          const pecExs = opt.days
            .flatMap((d) => d.exercices)
            .filter((e) => e.musclesPrincipaux.includes('Pectoraux'));
          expect(pecExs.length).toBeGreaterThanOrEqual(3);

          const evals = evaluateWeeklyMuscleVolumes(
            computeDaysMuscleVolumes(opt.days),
            targets4,
          );
          const ep = evals.find((x) => x.muscle === 'Épaules')!;
          expect(ep.seriesDirectes).toBeGreaterThanOrEqual(ep.cible.minDirect);
          expect(evals.find((x) => x.muscle === 'Pectoraux')!.seriesDirectes).toBeGreaterThanOrEqual(
            9,
          );
        }

        const prof5 = makeProfile({
          niveau: 'intermediaire',
          objectifPrincipal: goal,
          seancesParSemaine: 5,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: gym.id,
        });
        for (const opt of generateThreeProgrammes(prof5, [gym], DEFAULT_PREFS)) {
          const pecSets =
            opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Pectoraux')?.seriesDirectes ?? 0;
          expect(pecSets).toBeGreaterThanOrEqual(9);
        }
      }
    }
  });

  it('3. Quadriceps & Ischio-jambiers à 4–5 séances : exposition directe renforcée, muscle principal réel et 0 doublon squat/fente le même jour', () => {
    for (const freq of [4, 5] as const) {
      for (const gym of GYMS) {
        for (const niveau of LEVELS) {
          for (const goal of GOALS) {
            for (const dureeMaxSeanceMin of DURATIONS) {
              const profile = makeProfile({
                niveau,
                objectifPrincipal: goal,
                seancesParSemaine: freq,
                dureeMaxSeanceMin,
                sallePrefereeId: gym.id,
              });
              for (const opt of generateThreeProgrammes(profile, [gym], DEFAULT_PREFS)) {
                for (const day of opt.days) {
                  const sqLungeInDay = day.exercices.filter((e) => {
                    const cat = EXERCICES_BY_ID.get(e.exerciceId)!;
                    const fam = getExerciseMovementFamily(cat, classifyMovementPattern(cat));
                    return fam === 'quad_squat' || fam === 'quad_unilateral';
                  });
                  expect(sqLungeInDay.length).toBeLessThanOrEqual(1);
                }
              }
            }
          }
        }
      }

      // FullAll intermédiaire prise_masse 60m : Quadriceps >= 10 et Ischio >= 9 sans doublon
      const fullProf = makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: freq,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: FULL_ALL_GYM.id,
      });
      for (const opt of generateThreeProgrammes(fullProf, [FULL_ALL_GYM], DEFAULT_PREFS)) {
        const quadSets =
          opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Quadriceps')?.seriesDirectes ?? 0;
        const hamSets =
          opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Ischio-jambiers')?.seriesDirectes ?? 0;
        expect(quadSets).toBeGreaterThanOrEqual(10);
        expect(hamSets).toBeGreaterThanOrEqual(9);
      }
    }
  }, 60000);

  it('4. Stratégie optimise (4–5j) : Fessiers/Mollets découplés (endurance, perte_graisse, remise_en_forme), bug Triceps RefHome corrigé et 0 vol Side Plank Hip Adduction', () => {
    for (const freq of [4, 5] as const) {
      for (const gym of GYMS) {
        for (const goal of ['endurance', 'perte_graisse', 'remise_en_forme'] as FitnessGoal[]) {
          const profile = makeProfile({
            niveau: 'intermediaire',
            objectifPrincipal: goal,
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 60,
            sallePrefereeId: gym.id,
          });
          const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
          const op = options.find((o) => o.strategie === 'optimise')!;

          const gluSets =
            op.volumeHebdoParMuscle.find((v) => v.muscle === 'Fessiers')?.seriesDirectes ?? 0;
          const calfSets =
            op.volumeHebdoParMuscle.find((v) => v.muscle === 'Mollets')?.seriesDirectes ?? 0;
          expect(gluSets).toBeGreaterThanOrEqual(4);
          expect(calfSets).toBeGreaterThanOrEqual(4);

          if (gym.id === REF_HOME_GYM.id) {
            const triSets =
              op.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps')?.seriesDirectes ?? 0;
            expect(triSets).toBeGreaterThanOrEqual(3);
          }

          for (const opt of options) {
            const sidePlankSteals = opt.days
              .flatMap((d) => d.exercices)
              .filter(
                (e) =>
                  /side plank|side bridge/i.test(e.nom) && /adduction/i.test(e.nom),
              );
            expect(sidePlankSteals).toHaveLength(0);
          }
        }
      }
    }

    // RefHome optimise : Triceps direct > 0 sur les 90 configurations (2 freq × 3 niveaux × 5 objectifs × 3 durées)
    for (const freq of [4, 5] as const) {
      for (const niveau of LEVELS) {
        for (const goal of GOALS) {
          for (const dureeMaxSeanceMin of DURATIONS) {
            const profile = makeProfile({
              niveau,
              objectifPrincipal: goal,
              seancesParSemaine: freq,
              dureeMaxSeanceMin,
              sallePrefereeId: REF_HOME_GYM.id,
            });
            const op = generateThreeProgrammes(profile, [REF_HOME_GYM], DEFAULT_PREFS).find(
              (o) => o.strategie === 'optimise',
            )!;
            const triSets =
              op.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps')?.seriesDirectes ?? 0;
            expect(triSets).toBeGreaterThan(0);
          }
        }
      }
    }
  }, 60000);

  it('5. Ratio poussée/tirage dans [0.72, 1.38] sur tous les 540 programmes équipés (FullAll & RefHome) et sur tous les programmes optimise', () => {
    for (const freq of [4, 5] as const) {
      for (const gym of GYMS) {
        for (const niveau of LEVELS) {
          for (const goal of GOALS) {
            for (const dureeMaxSeanceMin of DURATIONS) {
              const profile = makeProfile({
                niveau,
                objectifPrincipal: goal,
                seancesParSemaine: freq,
                dureeMaxSeanceMin,
                sallePrefereeId: gym.id,
              });
              for (const opt of generateThreeProgrammes(profile, [gym], DEFAULT_PREFS)) {
                const pt = opt.equilibrePousseeTirage;
                expect(pt).toBeDefined();
                if (gym.id !== BODYWEIGHT_GYM.id || opt.strategie === 'optimise') {
                  expect(pt!.ratio).toBeGreaterThanOrEqual(0.72);
                  expect(pt!.ratio).toBeLessThanOrEqual(1.38);
                  expect(pt!.equilibre).toBe(true);
                }
              }
            }
          }
        }
      }
    }
  }, 60000);

  it('6. Non-régression des fréquences gelées 2–3 et 6–7 séances : 0 surcharge et durées respectées', () => {
    for (const freq of [2, 3, 6, 7] as const) {
      for (const gym of GYMS) {
        const pool = getStrictPool(gym);
        for (const niveau of LEVELS) {
          for (const goal of ['prise_masse', 'force', 'remise_en_forme'] as FitnessGoal[]) {
            const profile = makeProfile({
              niveau,
              objectifPrincipal: goal,
              seancesParSemaine: freq,
              dureeMaxSeanceMin: 60,
              sallePrefereeId: gym.id,
            });
            const targets = computeWeeklyVolumeTargets(profile, pool);
            for (const opt of generateThreeProgrammes(profile, [gym], DEFAULT_PREFS)) {
              const evals = evaluateWeeklyMuscleVolumes(
                computeDaysMuscleVolumes(opt.days),
                targets,
              );
              for (const ev of evals) {
                expect(ev.statut).not.toBe('surcharge_directe');
                expect(ev.statut).not.toBe('surcharge_effective');
              }
              for (const day of opt.days) {
                expect(day.dureeEstimeeMin).toBeLessThanOrEqual(60);
              }
            }
          }
        }
      }
    }
  }, 60000);
});
