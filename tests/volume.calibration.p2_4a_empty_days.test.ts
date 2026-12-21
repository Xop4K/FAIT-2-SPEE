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
import {
  applyGeneratedProgrammeOption,
  createDefaultUserProfile,
  createInitialDatabase,
} from '../src/services/storage';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import type {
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

const ALL_LIMITATIONS: PhysicalLimitation[] = [
  'epaules',
  'bas_du_dos',
  'genoux',
  'poignets_coudes',
  'cervicales',
];

const FULL_ALL_GYM: Salle = {
  id: 1,
  nom: 'Full Gym',
  typeSalle: 'commerciale',
  materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
};

const REF_HOME_GYM: Salle = {
  id: 4,
  nom: 'Home Gym',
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
  nom: 'Poids du corps',
  typeSalle: 'modulable',
  materiels: ['Poids du corps (sol)'],
};

const GYMS: Salle[] = [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM];
const WEEK_IDX: Record<string, number> = {
  Lun: 0,
  Mar: 1,
  Mer: 2,
  Jeu: 3,
  Ven: 4,
  Sam: 5,
  Dim: 6,
};

function makeProfile(
  gym: Salle,
  seancesParSemaine: number,
  limitations: PhysicalLimitation[],
  overrides: Partial<UserProfile> = {},
): UserProfile {
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: overrides.objectifs ?? ['prise_masse'],
    objectifPrincipal: overrides.objectifPrincipal ?? 'prise_masse',
    seancesParSemaine,
    joursDisponibles: [...ALL_WEEKDAYS],
    dureeMaxSeanceMin: overrides.dureeMaxSeanceMin ?? 60,
    sallePrefereeId: gym.id,
    limitations,
    prioritesMusculaires: overrides.prioritesMusculaires ?? [],
    ...overrides,
  };
}

function getStrictSafePool(gym: Salle, limitations: PhysicalLimitation[]) {
  const effectiveMats = getSalleEffectiveMateriels(gym);
  return EXERCICES_CATALOG.filter(
    (ex) =>
      canPerformExerciseInSalle(ex, effectiveMats) &&
      assessExerciseSafety(ex, limitations).verdict === 'compatible',
  );
}

describe('P2.4a-2 (A1) — Éliminer les journées planifiées vides', () => {
  it(
    'ne produit aucune journée vide ni fuite sécurité/matériel/durée/doublon avec chacune des 5 restrictions individuelles (2–7j, 3 salles, 3 stratégies)',
    () => {
      for (const lim of ALL_LIMITATIONS) {
        for (const gym of GYMS) {
          const mats = getSalleEffectiveMateriels(gym);
          for (let freq = 2; freq <= 7; freq++) {
            const profile = makeProfile(gym, freq, [lim]);
            const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
            expect(options).toHaveLength(3);

            for (const opt of options) {
              expect(opt.days.length).toBe(freq);
              for (const day of opt.days) {
                expect(day.exercices.length).toBeGreaterThan(0);
                expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);

                const seenIds = new Set<number>();
                for (const ex of day.exercices) {
                  expect(seenIds.has(ex.exerciceId)).toBe(false);
                  seenIds.add(ex.exerciceId);

                  const cat = EXERCICES_BY_ID.get(ex.exerciceId);
                  expect(cat).toBeDefined();
                  expect(canPerformExerciseInSalle(cat!, mats)).toBe(true);
                  expect(assessExerciseSafety(cat!, [lim]).verdict).toBe('compatible');
                }
              }
            }
          }
        }
      }
    },
    30000,
  );

  it(
    'retire explicitement les journées vides lorsque les 5 restrictions sont combinées (2–7j, 3 salles, 3 stratégies) sans contourner la sécurité',
    () => {
      for (const gym of GYMS) {
        const mats = getSalleEffectiveMateriels(gym);
        const safePool = getStrictSafePool(gym, ALL_LIMITATIONS);
        for (let freq = 2; freq <= 7; freq++) {
          const profile = makeProfile(gym, freq, ALL_LIMITATIONS);
          const targets = computeWeeklyVolumeTargets(profile, safePool);
          const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

          for (const opt of options) {
            expect(opt.days.length).toBeGreaterThan(0);
            expect(opt.days.length).toBeLessThanOrEqual(freq);

            // Aucune journée vide et moyenne de durée calculée uniquement sur les jours conservés
            const expectedAvgDuration = Math.round(
              opt.days.reduce((sum, d) => sum + d.dureeEstimeeMin, 0) / opt.days.length,
            );
            expect(opt.dureeMoyenneMin).toBe(expectedAvgDuration);

            for (const day of opt.days) {
              expect(day.exercices.length).toBeGreaterThan(0);
              expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);

              const seenIds = new Set<number>();
              for (const ex of day.exercices) {
                expect(seenIds.has(ex.exerciceId)).toBe(false);
                seenIds.add(ex.exerciceId);

                const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
                expect(canPerformExerciseInSalle(cat, mats)).toBe(true);
                expect(assessExerciseSafety(cat, ALL_LIMITATIONS).verdict).toBe('compatible');
              }
            }

            // Si des séances ont été retirées, un avertissement explicite indique le retrait et le nombre conservé
            if (opt.days.length < freq) {
              const removed = freq - opt.days.length;
              expect(
                opt.avertissements.some(
                  (w) =>
                    w.includes(`${removed} séance(s) prévue(s) retirée(s)`) &&
                    w.includes(`${opt.days.length} séance(s) conservée(s)/semaine`),
                ),
              ).toBe(true);
            }

            // Vérification des volumes : atteignables couverts sans déficit critique, inatteignables en inatteignable_materiel, zéro surcharge
            const evals = evaluateWeeklyMuscleVolumes(
              computeDaysMuscleVolumes(opt.days),
              targets,
            );
            for (const ev of evals) {
              if (!ev.estGroupePrincipalSuivi) continue;
              expect(ev.statut).not.toBe('surcharge_directe');
              expect(ev.statut).not.toBe('surcharge_effective');
              if (!ev.atteignableMateriel) {
                expect(ev.statut).toBe('inatteignable_materiel');
              } else {
                expect(ev.statut).not.toBe('deficit_critique');
              }
            }

            // Les groupes majeurs inaccessibles sont signalés dans les avertissements
            expect(
              opt.avertissements.some((w) =>
                w.includes('Groupes musculaires non couverts ou incomplets'),
              ),
            ).toBe(true);

            // Si deux jours consécutifs sollicitent un même grand groupe, l'avertissement de récupération doit être émis
            const sortedDays = [...opt.days].sort(
              (a, b) => WEEK_IDX[a.jour] - WEEK_IDX[b.jour],
            );
            let hasConsecMajorOverlap = false;
            for (let i = 0; i < sortedDays.length; i++) {
              const a = sortedDays[i];
              const b = sortedDays[(i + 1) % sortedDays.length];
              if (a === b) continue;
              if ((WEEK_IDX[b.jour] - WEEK_IDX[a.jour] + 7) % 7 !== 1) continue;
              const musclesA = new Set(
                a.exercices.flatMap(
                  (e) =>
                    EXERCICES_BY_ID.get(e.exerciceId)
                      ?.muscles.filter((m) => m.role === 'principal')
                      .map((m) => m.muscle) ?? [],
                ),
              );
              const musclesB = new Set(
                b.exercices.flatMap(
                  (e) =>
                    EXERCICES_BY_ID.get(e.exerciceId)
                      ?.muscles.filter((m) => m.role === 'principal')
                      .map((m) => m.muscle) ?? [],
                ),
              );
              const overlap = [...musclesA].filter(
                (m) =>
                  musclesB.has(m) &&
                  ['Pectoraux', 'Dos', 'Quadriceps', 'Ischio-jambiers'].includes(m),
              );
              if (overlap.length > 0) {
                hasConsecMajorOverlap = true;
              }
            }
            if (hasConsecMajorOverlap) {
              expect(
                opt.avertissements.some((w) => w.includes('Récupération adaptable')),
              ).toBe(true);
            }
          }
        }
      }
    },
    30000,
  );

  it('corrige précisément les cas reproductibles 4j/5j/6j/7j (5 restrictions) et synchronise applyGeneratedProgrammeOption', () => {
    // Cas 4j Full : equilibre et objectif passent de 4 jours (avec Jeu vide) à 3 jours non vides ; optimise reste à 4
    const opts4 = generateThreeProgrammes(
      makeProfile(FULL_ALL_GYM, 4, ALL_LIMITATIONS),
      [FULL_ALL_GYM],
      DEFAULT_PREFS,
    );
    const eq4 = opts4.find((o) => o.strategie === 'equilibre')!;
    const opt4 = opts4.find((o) => o.strategie === 'optimise')!;
    const obj4 = opts4.find((o) => o.strategie === 'objectif')!;

    expect(eq4.days.map((d) => d.jour)).toEqual(['Lun', 'Mar', 'Sam']);
    expect(eq4.rationale).toContain('3 séance(s)/sem.');
    expect(opt4.days).toHaveLength(4);
    expect(obj4.days.map((d) => d.jour)).toEqual(['Lun', 'Mar', 'Sam']);

    // Cas 5j/6j/7j Full : aucune journée vide, 4 jours conservés dans tous les cas
    for (const freq of [5, 6, 7]) {
      const opts = generateThreeProgrammes(
        makeProfile(FULL_ALL_GYM, freq, ALL_LIMITATIONS),
        [FULL_ALL_GYM],
        DEFAULT_PREFS,
      );
      for (const opt of opts) {
        expect(opt.days).toHaveLength(4);
        expect(opt.days.every((d) => d.exercices.length > 0)).toBe(true);
      }
    }

    // Application en base : aucun programme actif vide, objectifHebdo synchronisé sur les séances conservées
    const baseDb = createInitialDatabase();
    const nextDb = applyGeneratedProgrammeOption(baseDb, eq4.days, {
      strategie: eq4.strategie,
      salleId: eq4.salleId,
      rationale: eq4.rationale,
      reposSec: eq4.reposSec,
      replaceActiveProgrammes: true,
    });
    const activeProgs = nextDb.programmes.filter((p) => p.actif);
    expect(activeProgs).toHaveLength(eq4.days.length);
    expect(activeProgs.every((p) => p.exercices.length > 0)).toBe(true);
    expect(nextDb.preferences.objectifHebdo).toBe(eq4.days.length);
  });
});
