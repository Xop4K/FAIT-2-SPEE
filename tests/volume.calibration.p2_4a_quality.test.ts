import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  isCompoundExerciseItem,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  computeDaysMuscleVolumes,
  formatActualRepRangesSummary,
  generateThreeProgrammes,
  getBiomechanicalOrderTier,
  getExerciseMovementFamily,
} from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import { createDefaultUserProfile } from '../src/services/storage';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import { getExerciseTransitionCategory } from '../src/services/workoutAdapter';
import type {
  FitnessGoal,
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
const GOALS: FitnessGoal[] = [
  'prise_masse',
  'force',
  'perte_graisse',
  'remise_en_forme',
];

function makeProfile(
  gym: Salle,
  seancesParSemaine: number,
  goal: FitnessGoal,
  overrides: Partial<UserProfile> = {},
): UserProfile {
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: [goal],
    objectifPrincipal: goal,
    seancesParSemaine,
    joursDisponibles: [...ALL_WEEKDAYS],
    dureeMaxSeanceMin: overrides.dureeMaxSeanceMin ?? 60,
    sallePrefereeId: gym.id,
    limitations: overrides.limitations ?? [],
    prioritesMusculaires: overrides.prioritesMusculaires ?? [],
    exercicesEvitesIds: overrides.exercicesEvitesIds ?? [],
    ...overrides,
  };
}

describe('P2.4a-3 (B3) — Taxonomie et doublons biomécaniques', () => {
  it('classe les crossovers au pluriel et les French Press comme isolations (comp=false) sans régression', () => {
    for (const id of [11269, 11270, 11736, 11747, 11749]) {
      const ex = EXERCICES_BY_ID.get(id);
      expect(ex, `Exercice ${id} introuvable`).toBeDefined();
      expect(isCompoundExerciseItem(ex!), `${id} ${ex!.nom}`).toBe(false);
    }

    // Exercices de référence préservés (non-régression)
    for (const id of [10153, 10154, 10155, 10225, 11320]) {
      const ex = EXERCICES_BY_ID.get(id);
      expect(ex, `Exercice de référence ${id} introuvable`).toBeDefined();
      expect(isCompoundExerciseItem(ex!), `${id} ${ex!.nom}`).toBe(false);
    }
  });

  it(
    'exclut Upward Facing Dog (11366), évite Squat To Overhead Reach (11685/11686) et privilégie 13158/13166 face à 11772/13669',
    () => {
      for (const gym of GYMS) {
        const mats = getSalleEffectiveMateriels(gym);
        const pool = EXERCICES_CATALOG.filter((e) => canPerformExerciseInSalle(e, mats));

        for (const freq of [2, 3, 4, 5, 6, 7]) {
          for (const goal of GOALS) {
            const profile = makeProfile(gym, freq, goal);
            const targets = computeWeeklyVolumeTargets(profile, pool);
            const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

            for (const opt of options) {
              for (const day of opt.days) {
                expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
                const seenIds = new Set<number>();
                const bwRowFamilies: string[] = [];

                for (const ex of day.exercices) {
                  expect(seenIds.has(ex.exerciceId)).toBe(false);
                  seenIds.add(ex.exerciceId);

                  // 11366 Upward Facing Dog jamais sélectionné en séance de musculation
                  expect(ex.exerciceId).not.toBe(11366);

                  // 11685 / 11686 évités tant que des alternatives quadriceps existent
                  expect(ex.exerciceId).not.toBe(11685);
                  expect(ex.exerciceId).not.toBe(11686);

                  // 13158 / 13166 strictement préférés à 11772 / 13669 quand disponibles
                  expect(ex.exerciceId).not.toBe(11772);
                  expect(ex.exerciceId).not.toBe(13669);

                  const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
                  expect(canPerformExerciseInSalle(cat, mats)).toBe(true);
                  if (
                    gym.id === BODYWEIGHT_GYM.id &&
                    getExerciseMovementFamily(cat) === 'back_row_free'
                  ) {
                    bwRowFamilies.push(cat.nom);
                  }
                }

                // En Full Gym et Home Gym : zéro doublon intra-séance back_row_free
                if (gym.id !== BODYWEIGHT_GYM.id) {
                  const rowFreeCount = day.exercices.filter((ex) => {
                    const cat = EXERCICES_BY_ID.get(ex.exerciceId);
                    return cat && getExerciseMovementFamily(cat) === 'back_row_free';
                  }).length;
                  expect(rowFreeCount).toBeLessThanOrEqual(1);
                } else {
                  // En BW : jamais d'association d'un vrai row avec Elbow Lift / Standing Archer
                  expect(
                    bwRowFamilies.some((n) => /elbow lift|standing archer/i.test(n)),
                  ).toBe(false);
                }
              }

              // Aucune surcharge hebdomadaire introduite
              const evals = evaluateWeeklyMuscleVolumes(
                computeDaysMuscleVolumes(opt.days),
                targets,
              );
              for (const ev of evals) {
                if (!ev.estGroupePrincipalSuivi) continue;
                expect(ev.statut).not.toBe('surcharge_directe');
                expect(ev.statut).not.toBe('surcharge_effective');
              }
            }
          }
        }
      }
    },
    30000,
  );

  it('conserve 11772 et 13669 utilisables en dernier recours lorsque les tirages BW standards sont évités', () => {
    expect(EXERCICES_BY_ID.get(11772)).toBeDefined();
    expect(EXERCICES_BY_ID.get(13669)).toBeDefined();

    // Cas extrême : on exclut les tirages horizontaux BW standards (13158, 13166, 13156, 13162, 11355, 11773, 13292)
    const avoidedStandardRows = [13158, 13166, 13156, 13162, 11355, 11773, 13292];
    const profile = makeProfile(BODYWEIGHT_GYM, 4, 'prise_masse', {
      exercicesEvitesIds: avoidedStandardRows,
    });
    const options = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
    const pickedIds = new Set(
      options.flatMap((o) => o.days.flatMap((d) => d.exercices.map((e) => e.exerciceId))),
    );
    expect(pickedIds.has(11772) || pickedIds.has(13669)).toBe(true);
  });

  it('supprime Upward Facing Dog du profil reproductible Home 7j remise_en_forme prio=Épaules', () => {
    const profile = makeProfile(REF_HOME_GYM, 7, 'remise_en_forme', {
      prioritesMusculaires: ['Épaules'],
    });
    const options = generateThreeProgrammes(profile, [REF_HOME_GYM], DEFAULT_PREFS);
    for (const opt of options) {
      const allIds = opt.days.flatMap((d) => d.exercices.map((e) => e.exerciceId));
      expect(allIds).not.toContain(11366);
    }
  });
});

describe('P2.4a-4 (B1) — Filtrage et pénalisation ciblés pour les débutants', () => {
  const BEGINNER_UNSUITABLE_RE =
    /\b(burpee|pistol|single leg squat|one leg squat|box jump down with one leg stabilization|drop jump|good morning|jm bench press|reverse grip decline bench press)\b/i;

  it(
    'évite les mouvements techniques/pliométriques/pistol pour débutant sur 3 salles × 2–7j × 4 objectifs × 3 stratégies tout en préservant matériel, volumes, durées et sécurité',
    () => {
      for (const gym of GYMS) {
        const mats = getSalleEffectiveMateriels(gym);
        const pool = EXERCICES_CATALOG.filter((e) => canPerformExerciseInSalle(e, mats));

        for (const freq of [2, 3, 4, 5, 6, 7]) {
          for (const goal of GOALS) {
            const profile = makeProfile(gym, freq, goal, {
              niveau: 'debutant',
              dureeMaxSeanceMin: 60,
            });
            const targets = computeWeeklyVolumeTargets(profile, pool);
            const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

            for (const opt of options) {
              for (const day of opt.days) {
                expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
                const seenIds = new Set<number>();

                for (const ex of day.exercices) {
                  expect(seenIds.has(ex.exerciceId)).toBe(false);
                  seenIds.add(ex.exerciceId);

                  expect(
                    BEGINNER_UNSUITABLE_RE.test(ex.nom),
                    `Débutant ${gym.nom} ${freq}j ${goal} ${opt.strategie} ${day.nom} -> ${ex.nom}`,
                  ).toBe(false);

                  const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
                  expect(canPerformExerciseInSalle(cat, mats)).toBe(true);
                }
              }

              const evals = evaluateWeeklyMuscleVolumes(
                computeDaysMuscleVolumes(opt.days),
                targets,
              );
              for (const ev of evals) {
                if (!ev.estGroupePrincipalSuivi) continue;
                expect(ev.statut).not.toBe('surcharge_directe');
                expect(ev.statut).not.toBe('surcharge_effective');
              }
            }
          }
        }
      }
    },
    30000,
  );

  it('conserve les mouvements pénalisés en dernier recours pour débutant si aucune alternative sûre n’existe', () => {
    const bwMats = getSalleEffectiveMateriels(BODYWEIGHT_GYM);
    const nonBurpeeCardioIds = EXERCICES_CATALOG.filter(
      (e) =>
        e.categorie === 'Cardio' &&
        canPerformExerciseInSalle(e, bwMats) &&
        !/\bburpee\b/i.test(e.nom),
    ).map((e) => e.id);

    const profile = makeProfile(BODYWEIGHT_GYM, 3, 'perte_graisse', {
      niveau: 'debutant',
      exercicesEvitesIds: nonBurpeeCardioIds,
    });
    const options = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
    const pickedCardio = options.flatMap((o) =>
      o.days.flatMap((d) => d.exercices.filter((e) => e.categorie === 'Cardio')),
    );
    expect(pickedCardio.length).toBeGreaterThan(0);
    expect(pickedCardio.some((e) => /\bburpee\b/i.test(e.nom))).toBe(true);
  });

  it('n’applique aucune nouvelle pénalité aux profils intermédiaires et avancés', () => {
    for (const niveau of ['intermediaire', 'avance'] as const) {
      const bwOpts = generateThreeProgrammes(
        makeProfile(BODYWEIGHT_GYM, 3, 'prise_masse', { niveau }),
        [BODYWEIGHT_GYM],
        DEFAULT_PREFS,
      );
      const fullOpts = generateThreeProgrammes(
        makeProfile(FULL_ALL_GYM, 3, 'perte_graisse', { niveau }),
        [FULL_ALL_GYM],
        DEFAULT_PREFS,
      );
      const allNames = [...bwOpts, ...fullOpts].flatMap((o) =>
        o.days.flatMap((d) => d.exercices.map((e) => e.nom)),
      );
      expect(allNames.some((n) => BEGINNER_UNSUITABLE_RE.test(n))).toBe(true);
    }
  });

  it('respecte les restrictions articulaires combinées à debutant sans contourner la sécurité', () => {
    const profile = makeProfile(FULL_ALL_GYM, 4, 'perte_graisse', {
      niveau: 'debutant',
      limitations: ['genoux', 'bas_du_dos'],
    });
    const options = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS);
    for (const opt of options) {
      for (const day of opt.days) {
        expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
        for (const ex of day.exercices) {
          expect(BEGINNER_UNSUITABLE_RE.test(ex.nom)).toBe(false);
          const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(
            assessExerciseSafety(cat, ['genoux', 'bas_du_dos']).verdict,
          ).toBe('compatible');
        }
      }
    }
  });
});

describe('P2.4a-5 (B4) — Ordre biomécanique des exercices', () => {
  it('classe correctement chaque niveau de getBiomechanicalOrderTier (T0 à T3)', () => {
    const gobletSquat = EXERCICES_CATALOG.find((e) => e.nom === 'Dumbbell Goblet Squat')!;
    const legExtension = EXERCICES_CATALOG.find((e) => e.nom === 'Lever Leg Extension')!;
    const cableCross = EXERCICES_CATALOG.find((e) => e.nom === 'Cable Cross-Over Variation')!;
    const armCompound = EXERCICES_CATALOG.find(
      (e) => e.categorie === 'Bras' && isCompoundExerciseItem(e),
    );
    const calf = EXERCICES_CATALOG.find((e) => e.categorie === 'Mollets')!;
    const abs = EXERCICES_CATALOG.find((e) => e.categorie === 'Abdominaux')!;
    const cardio = EXERCICES_CATALOG.find((e) => e.categorie === 'Cardio')!;

    expect(getBiomechanicalOrderTier({ exerciceId: gobletSquat.id, categorie: gobletSquat.categorie ?? '' })).toBe(0);
    expect(getBiomechanicalOrderTier({ exerciceId: legExtension.id, categorie: legExtension.categorie ?? '' })).toBe(1);
    expect(getBiomechanicalOrderTier({ exerciceId: cableCross.id, categorie: cableCross.categorie ?? '' })).toBe(1);
    if (armCompound) {
      expect(getBiomechanicalOrderTier({ exerciceId: armCompound.id, categorie: armCompound.categorie ?? '' })).toBe(1);
    }
    expect(getBiomechanicalOrderTier({ exerciceId: calf.id, categorie: calf.categorie ?? '' })).toBe(2);
    expect(getBiomechanicalOrderTier({ exerciceId: abs.id, categorie: abs.categorie ?? '' })).toBe(2);
    expect(getBiomechanicalOrderTier({ exerciceId: cardio.id, categorie: cardio.categorie ?? '' })).toBe(3);
  });

  it(
    'respecte strictement T0 <= T1 <= T2 <= T3 sur 3 salles × 4–6j × 3 objectifs × 3 niveaux × 3 stratégies',
    () => {
      const b4Goals: FitnessGoal[] = ['prise_masse', 'force', 'perte_graisse'];
      const b4Levels = ['debutant', 'intermediaire', 'avance'] as const;

      for (const gym of GYMS) {
        const mats = getSalleEffectiveMateriels(gym);
        for (const freq of [4, 5, 6]) {
          for (const goal of b4Goals) {
            for (const niveau of b4Levels) {
              const profile = makeProfile(gym, freq, goal, {
                niveau,
                dureeMaxSeanceMin: 60,
              });
              const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

              for (const opt of options) {
                for (const day of opt.days) {
                  expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);

                  const tiers = day.exercices.map((ex) => getBiomechanicalOrderTier(ex));
                  for (let i = 0; i < day.exercices.length; i++) {
                    expect(day.exercices[i].ordre).toBe(i + 1);
                    const cat = EXERCICES_BY_ID.get(day.exercices[i].exerciceId)!;
                    expect(canPerformExerciseInSalle(cat, mats)).toBe(true);
                    if (i > 0) {
                      expect(
                        tiers[i],
                        `${opt.strategie} ${gym.nom} ${freq}j ${goal} ${niveau} ${day.jour}: ${day.exercices
                          .map((e, k) => `${e.categorie}(T${tiers[k]}:${e.nom})`)
                          .join(' -> ')}`,
                      ).toBeGreaterThanOrEqual(tiers[i - 1]);
                    }
                  }

                  // Si la séance contient du cardio, il reste strictement en dernier (bloc T3)
                  const firstCardio = tiers.indexOf(3);
                  if (firstCardio !== -1) {
                    expect(tiers.slice(firstCardio).every((t) => t === 3)).toBe(true);
                  }
                }
              }
            }
          }
        }
      }
    },
    30000,
  );

  it('corrige aussi l’ordre des séances 2j/3j/7j et maintient Mollets avant Abdominaux hors jour récup 7j', () => {
    for (const gym of GYMS) {
      for (const freq of [2, 3, 7]) {
        for (const goal of ['prise_masse', 'perte_graisse'] as const) {
          const profile = makeProfile(gym, freq, goal, {
            niveau: 'intermediaire',
            dureeMaxSeanceMin: 60,
          });
          const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
          for (const opt of options) {
            for (const day of opt.days) {
              const tiers = day.exercices.map((ex) => getBiomechanicalOrderTier(ex));
              for (let i = 1; i < tiers.length; i++) {
                expect(
                  tiers[i],
                  `${opt.strategie} ${gym.nom} ${freq}j ${goal} ${day.jour}`,
                ).toBeGreaterThanOrEqual(tiers[i - 1]);
              }
              if (opt.strategie !== 'optimise') {
                const firstAbs = day.exercices.findIndex((e) => e.categorie === 'Abdominaux');
                const lastCalf = day.exercices.map((e) => e.categorie).lastIndexOf('Mollets');
                if (firstAbs !== -1 && lastCalf !== -1) {
                  expect(firstAbs).toBeGreaterThan(lastCalf);
                }
              }
            }
          }
        }
      }
    }
  });

  it('préserve l’ordre relatif des polyarticulaires T0 en Équilibre/Objectif et le regroupement matériel en Optimise', () => {
    const profile = makeProfile(FULL_ALL_GYM, 4, 'prise_masse', {
      niveau: 'intermediaire',
      dureeMaxSeanceMin: 60,
    });
    const options = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS);
    const eq = options.find((o) => o.strategie === 'equilibre')!;
    const opt = options.find((o) => o.strategie === 'optimise')!;
    const obj = options.find((o) => o.strategie === 'objectif')!;

    // Équilibre Mar : Leg Extension déplacé après les 3 polyarticulaires T0, ordre relatif T0 conservé
    const eqTue = eq.days.find((d) => d.jour === 'Mar')!;
    expect(eqTue.exercices.map((e) => getBiomechanicalOrderTier(e))).toEqual([0, 0, 0, 1, 2, 2]);
    expect(eqTue.exercices.slice(0, 3).map((e) => e.nom)).toEqual([
      'Dumbbell Goblet Squat',
      'Dumbbell Straight Leg Deadlift',
      'Barbell Glute Bridge',
    ]);
    expect(eqTue.exercices[3].nom).toBe('Lever Leg Extension');
    expect(eqTue.exercices[4].categorie).toBe('Mollets');
    expect(eqTue.exercices[5].categorie).toBe('Abdominaux');

    // Objectif Mar : les 2 isolations (Leg Extension, Lying Leg Curl) placées après Squat + Glute Bridge
    const objTue = obj.days.find((d) => d.jour === 'Mar')!;
    expect(objTue.exercices.map((e) => getBiomechanicalOrderTier(e))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(objTue.exercices[4].categorie).toBe('Mollets');
    expect(objTue.exercices[5].categorie).toBe('Abdominaux');

    // Optimise : chaque tier regroupe ses stations de transition de façon contiguë (zéro alternance A -> B -> A)
    for (const day of opt.days) {
      const tiers = day.exercices.map((e) => getBiomechanicalOrderTier(e));
      for (let i = 1; i < tiers.length; i++) {
        expect(tiers[i]).toBeGreaterThanOrEqual(tiers[i - 1]);
      }
      for (const tier of [0, 1, 2, 3]) {
        const bucket = day.exercices.filter((e) => getBiomechanicalOrderTier(e) === tier);
        const closedStations = new Set<string>();
        let prevStation: string | null = null;
        for (const ex of bucket) {
          const station = getExerciseTransitionCategory(ex);
          expect(
            closedStations.has(station),
            `Alternance de station ${station} dans tier ${tier} (${day.jour})`,
          ).toBe(false);
          if (station !== prevStation) {
            if (prevStation !== null) closedStations.add(prevStation);
            prevStation = station;
          }
        }
      }
    }
  });
});

describe('Cohérence des paramètres affichés et taxonomie ciblée', () => {
  it('classe les tirages verticaux/horizontaux "Lateral" comme polyarticulaires et Standing Pelvic Tilt comme non-polyarticulaire', () => {
    for (const id of [10007, 10150, 10177, 12616, 11356, 11347, 12736]) {
      const ex = EXERCICES_BY_ID.get(id);
      expect(ex, `Exercice ${id} introuvable`).toBeDefined();
      expect(isCompoundExerciseItem(ex!), `${id} ${ex!.nom}`).toBe(true);
    }
    // 10153 (Cable Cross-Over Lateral Pulldown) reste non-polyarticulaire (non-régression B3)
    expect(isCompoundExerciseItem(EXERCICES_BY_ID.get(10153)!)).toBe(false);
    // 11364 (Standing Pelvic Tilt) ne doit pas être traité comme polyarticulaire de force T0
    expect(isCompoundExerciseItem(EXERCICES_BY_ID.get(11364)!)).toBe(false);
  });

  it('aligne le résumé et la rationale de chaque option sur les plages de répétitions réellement générées', () => {
    const fullGym = GYMS[0];
    for (const goal of GOALS) {
      const profile = makeProfile(fullGym, 4, goal);
      const options = generateThreeProgrammes(profile, [fullGym], DEFAULT_PREFS);
      for (const opt of options) {
        const summary = formatActualRepRangesSummary(opt.days);
        expect(summary.length).toBeGreaterThan(0);
        expect(opt.rationale).toContain(summary);
      }
      if (goal === 'prise_masse') {
        const obj = options.find((o) => o.strategie === 'objectif')!;
        expect(obj.rationale).not.toContain('8–12 reps');
        expect(obj.rationale).toContain('polyarticulaires 6–9');
        expect(obj.rationale).toContain('isolations 10–14');
      }
      if (goal === 'endurance') {
        const obj = options.find((o) => o.strategie === 'objectif')!;
        expect(obj.rationale).toContain('15–20 reps');
      }
    }
  });
});
