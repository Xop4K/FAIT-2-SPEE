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
    seancesParSemaine: overrides.seancesParSemaine ?? 3,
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

describe('P2.3b-2a — Adaptation structurelle des programmes à 2 et 3 séances', () => {
  it('1. 2 séances : donne une exposition directe aux Mollets, Fessiers, Quadriceps et Ischio-jambiers sur les 3 stratégies', () => {
    for (const gym of GYMS) {
      const profile = makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 2,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: gym.id,
      });
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      expect(options).toHaveLength(3);

      for (const opt of options) {
        const quadExs = opt.days
          .flatMap((d) => d.exercices)
          .filter((e) => e.musclesPrincipaux.includes('Quadriceps'));
        const hamExs = opt.days
          .flatMap((d) => d.exercices)
          .filter((e) => e.musclesPrincipaux.includes('Ischio-jambiers'));
        const calfExs = opt.days
          .flatMap((d) => d.exercices)
          .filter((e) => e.musclesPrincipaux.includes('Mollets'));
        const gluteExs = opt.days
          .flatMap((d) => d.exercices)
          .filter((e) => e.musclesPrincipaux.includes('Fessiers'));

        expect(quadExs.length).toBeGreaterThanOrEqual(2);
        expect(hamExs.length).toBeGreaterThanOrEqual(2);
        expect(calfExs.length).toBeGreaterThanOrEqual(1);
        expect(gluteExs.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('2. 3 séances : rend explicites fullC / efficientFullC (Quad + Ischio) et garantit un créneau Mollets dédié même en Force et Optimisé', () => {
    for (const gym of GYMS) {
      for (const goal of ['force', 'prise_masse', 'perte_graisse'] as FitnessGoal[]) {
        const profile = makeProfile({
          niveau: 'intermediaire',
          objectifPrincipal: goal,
          seancesParSemaine: 3,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: gym.id,
        });
        const pool = getStrictPool(gym);
        const targets = computeWeeklyVolumeTargets(profile, pool);
        const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

        for (const opt of options) {
          expect(opt.days).toHaveLength(3);
          const day3 = opt.days[2];
          expect(
            day3.exercices.some((e) => e.musclesPrincipaux.includes('Quadriceps')),
          ).toBe(true);
          expect(
            day3.exercices.some((e) => e.musclesPrincipaux.includes('Ischio-jambiers')),
          ).toBe(true);
          expect(
            opt.days.some((d) =>
              d.exercices.some((e) => e.categorie === 'Mollets'),
            ),
          ).toBe(true);

          const evals = evaluateWeeklyMuscleVolumes(
            computeDaysMuscleVolumes(opt.days),
            targets,
          );
          for (const m of ['Quadriceps', 'Ischio-jambiers', 'Mollets', 'Fessiers']) {
            const ev = evals.find((x) => x.muscle === m)!;
            expect(ev.statut).not.toBe('deficit_critique');
            expect(ev.statut).not.toBe('surcharge_directe');
            expect(ev.statut).not.toBe('surcharge_effective');
          }
        }
      }
    }
  });

  it('3. Matrice complète 2–3 séances (FullAll, RefHome, BW × 3 niveaux × 5 objectifs × 45/60/90 min × 3 stratégies) : 0 surcharge, durées et plancher de 2 séries respectés', () => {
    for (const freq of [2, 3] as const) {
      for (const gym of GYMS) {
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

              for (const opt of options) {
                const weekIds = opt.days.flatMap((d) =>
                  d.exercices.map((e) => e.exerciceId),
                );
                expect(new Set(weekIds).size).toBe(weekIds.length);

                for (const day of opt.days) {
                  expect(day.exercices.length).toBeGreaterThan(0);
                  for (const ex of day.exercices) {
                    expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                  }
                  const breakdown = estimateWorkoutBreakdown(
                    day.exercices.map((fe) => ({
                      ...fe,
                      muscles: EXERCICES_BY_ID.get(fe.exerciceId)?.muscles ?? [],
                    })),
                    day.reposSec,
                    transitions,
                    { salle: gym },
                  );
                  expect(breakdown.totalSec).toBeLessThanOrEqual(
                    dureeMaxSeanceMin * 60,
                  );
                  expect(day.dureeEstimeeMin).toBeLessThanOrEqual(dureeMaxSeanceMin);
                }

                const evals = evaluateWeeklyMuscleVolumes(
                  computeDaysMuscleVolumes(opt.days),
                  targets,
                );
                for (const ev of evals) {
                  expect(ev.statut).not.toBe('surcharge_directe');
                  expect(ev.statut).not.toBe('surcharge_effective');
                }
                if (freq === 3) {
                  for (const m of ['Quadriceps', 'Ischio-jambiers', 'Mollets', 'Fessiers']) {
                    const ev = evals.find((x) => x.muscle === m)!;
                    expect(ev.statut).not.toBe('deficit_critique');
                  }
                }
              }
            }
          }
        }
      }
    }
  }, 120000);

  it('4. Sécurité, limitations et priorités à 2–3 séances : zéro doublon, filtrage strict et zéro surcharge', () => {
    const limitationCases: PhysicalLimitation[][] = [
      ['genoux'],
      ['bas_du_dos'],
      ['epaules'],
      ['genoux', 'bas_du_dos'],
    ];
    for (const freq of [2, 3] as const) {
      for (const gym of GYMS) {
        const allowed = new Set(getSalleEffectiveMateriels(gym));
        for (const limitations of limitationCases) {
          const profile = makeProfile({
            niveau: 'intermediaire',
            objectifPrincipal: 'prise_masse',
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 60,
            limitations,
            sallePrefereeId: gym.id,
          });
          const pool = getStrictPool(gym, limitations);
          const targets = computeWeeklyVolumeTargets(profile, pool);

          for (const opt of generateThreeProgrammes(profile, [gym], DEFAULT_PREFS)) {
            const ids = opt.days.flatMap((d) =>
              d.exercices.map((e) => e.exerciceId),
            );
            expect(new Set(ids).size).toBe(ids.length);

            for (const day of opt.days) {
              expect(day.exercices.length).toBeGreaterThan(0);
              for (const ex of day.exercices) {
                const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
                expect(canPerformExerciseInSalle(item, allowed)).toBe(true);
                expect(assessExerciseSafety(item, limitations).verdict).toBe(
                  'compatible',
                );
              }
            }

            const evals = evaluateWeeklyMuscleVolumes(
              computeDaysMuscleVolumes(opt.days),
              targets,
            );
            for (const ev of evals) {
              expect(ev.statut).not.toBe('surcharge_directe');
              expect(ev.statut).not.toBe('surcharge_effective');
            }
          }
        }
      }
    }

    for (const freq of [2, 3] as const) {
      for (const prioritesMusculaires of [
        ['Quadriceps'],
        ['Ischio-jambiers'],
        ['Fessiers'],
        ['Mollets'],
      ]) {
        const profile = makeProfile({
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          prioritesMusculaires,
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: FULL_ALL_GYM.id,
        });
        const targets = computeWeeklyVolumeTargets(
          profile,
          getStrictPool(FULL_ALL_GYM),
        );
        for (const opt of generateThreeProgrammes(
          profile,
          [FULL_ALL_GYM],
          DEFAULT_PREFS,
        )) {
          const ids = opt.days.flatMap((d) => d.exercices.map((e) => e.exerciceId));
          expect(new Set(ids).size).toBe(ids.length);
          const evals = evaluateWeeklyMuscleVolumes(
            computeDaysMuscleVolumes(opt.days),
            targets,
          );
          for (const ev of evals) {
            expect(ev.statut).not.toBe('surcharge_directe');
            expect(ev.statut).not.toBe('surcharge_effective');
          }
        }
      }
    }
  }, 60000);

  it('5. Non-régression 4–7 séances : aucun impact sur les fréquences 4 à 7', () => {
    for (const freq of [4, 5, 6, 7] as const) {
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
