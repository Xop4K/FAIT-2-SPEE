import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
} from '../src/data/catalog';
import {
  computeCalibratedSets,
  computeDaysMuscleVolumes,
  generateThreeProgrammes,
  replaceExerciseInGeneratedOption,
} from '../src/services/programGenerator';
import {
  computeWeeklyMuscleVolumes,
  type MuscleVolumeSummary,
} from '../src/services/volumeCalculator';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import {
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
} from '../src/services/workoutAdapter';
import type { Salle, UserPreferences, UserProfile } from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

const FULL_GYM: Salle = {
  id: 1,
  nom: 'Salle complète',
  typeSalle: 'commerciale',
  materiels: [
    'Poids du corps (sol)',
    'Haltères',
    'Barre droite',
    'Barre EZ',
    'Rack à squat / Cage',
    'Banc plat',
    'Banc inclinable / déclinable',
    'Barre de traction',
    'Barres parallèles / Dips',
    'Poulie haute',
    'Poulie basse',
    'Poulie réglable (colonne)',
    'Vis-à-vis (double poulie)',
    'Corde (poulie)',
    'Poignée en V / Triangle',
    'Presse à cuisses / Hack squat',
    'Machine Leg Extension',
    'Machine Leg Curl',
    'Machine Abducteurs / Adducteurs',
    'Machine à mollets',
    'Machine Pectoraux (Chest / Pec Deck)',
    'Machine Dos (Tirage / Rowing)',
    'Machine Épaules (Press / Élévations)',
    'Machine Bras (Biceps / Triceps)',
    'Machines Cardio (Tapis / Vélo / Elliptique)',
  ],
};

const HOME_GYM: Salle = {
  id: 2,
  nom: 'Home Gym',
  typeSalle: 'home_gym',
  materiels: [
    'Poids du corps (sol)',
    'Haltères',
    'Banc inclinable / déclinable',
    'Poulie haute',
    'Poulie basse',
    'Poulie réglable (colonne)',
  ],
};

const DUMBBELL_GYM: Salle = {
  id: 3,
  nom: 'Haltères + Banc',
  typeSalle: 'home_gym',
  materiels: ['Poids du corps (sol)', 'Haltères', 'Banc plat'],
};

const BODYWEIGHT_GYM: Salle = {
  id: 4,
  nom: 'Poids du corps uniquement',
  typeSalle: 'modulable',
  materiels: ['Poids du corps (sol)'],
};

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    age: 29,
    tailleCm: 178,
    poidsKg: 76,
    niveau: 'intermediaire',
    ancienneteMois: 18,
    objectifs: [overrides.objectifPrincipal ?? 'prise_masse'],
    objectifPrincipal: 'prise_masse',
    prioritesMusculaires: [],
    seancesParSemaine: 4,
    joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
    dureeMaxSeanceMin: 75,
    sallePrefereeId: 1,
    exercicesFavorisIds: [],
    exercicesEvitesIds: [],
    limitations: [],
    organisationPreferee: 'equilibre',
    questionnaireComplete: true,
    ...overrides,
  };
}

const BENCHMARK_CASES: Array<{ label: string; profile: UserProfile; salle: Salle }> = [
  {
    label: 'B1 — 4j Prise de masse Intermédiaire Full Gym',
    salle: FULL_GYM,
    profile: makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      seancesParSemaine: 4,
      joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
      dureeMaxSeanceMin: 75,
      sallePrefereeId: 1,
    }),
  },
  {
    label: 'B2 — 4j Prise de masse Intermédiaire Home Gym',
    salle: HOME_GYM,
    profile: makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      seancesParSemaine: 4,
      joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
      dureeMaxSeanceMin: 90,
      sallePrefereeId: 2,
    }),
  },
  {
    label: 'B3 — 5j Avancé Prise de masse Full Gym (P1 Pectoraux, P2 Bras)',
    salle: FULL_GYM,
    profile: makeProfile({
      niveau: 'avance',
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: ['Pectoraux', 'Bras'],
      seancesParSemaine: 5,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 75,
      sallePrefereeId: 1,
    }),
  },
  {
    label: 'B4 — 4j Force Intermédiaire Full Gym',
    salle: FULL_GYM,
    profile: makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      seancesParSemaine: 4,
      joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
      dureeMaxSeanceMin: 75,
      sallePrefereeId: 1,
    }),
  },
  {
    label: 'B5 — 3j Perte de graisse Débutant Haltères',
    salle: DUMBBELL_GYM,
    profile: makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'perte_graisse',
      seancesParSemaine: 3,
      joursDisponibles: ['Lun', 'Mer', 'Ven'],
      dureeMaxSeanceMin: 50,
      sallePrefereeId: 3,
    }),
  },
  {
    label: 'B6 — 3j Perte de graisse Poids du corps',
    salle: BODYWEIGHT_GYM,
    profile: makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'perte_graisse',
      seancesParSemaine: 3,
      joursDisponibles: ['Lun', 'Mer', 'Ven'],
      dureeMaxSeanceMin: 45,
      sallePrefereeId: 4,
    }),
  },
  {
    label: 'B7 — 2j Remise en forme Débutant Home Gym 40min',
    salle: HOME_GYM,
    profile: makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'remise_en_forme',
      seancesParSemaine: 2,
      joursDisponibles: ['Mar', 'Ven'],
      dureeMaxSeanceMin: 40,
      sallePrefereeId: 2,
    }),
  },
  {
    label: 'B8 — 6j Avancé Prise de masse Full Gym (P1 Cuisses & Fessiers)',
    salle: FULL_GYM,
    profile: makeProfile({
      niveau: 'avance',
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: ['Cuisses & Fessiers'],
      seancesParSemaine: 6,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 70,
      sallePrefereeId: 1,
    }),
  },
];

describe('P2.3a — Suivi incrémental des volumes, calibration des séries et garde-fous', () => {
  it('1. suit fidèlement les séries directes entre séances et reste synchronisé avec computeDaysMuscleVolumes', () => {
    const profile = BENCHMARK_CASES[0].profile;
    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);

    for (const opt of options) {
      const recomputed = computeDaysMuscleVolumes(opt.days);
      expect(opt.volumeHebdoParMuscle).toEqual(recomputed);

      const directByMuscle = new Map<string, number>();
      for (const day of opt.days) {
        for (const ex of day.exercices) {
          for (const prim of ex.musclesPrincipaux) {
            directByMuscle.set(prim, (directByMuscle.get(prim) ?? 0) + ex.nombreSeries);
          }
        }
      }

      for (const [muscle, expectedDirect] of directByMuscle.entries()) {
        const entry = opt.volumeHebdoParMuscle.find((v) => v.muscle === muscle);
        expect(entry?.seriesDirectes).toBe(expectedDirect);
        expect(entry?.series).toBe(expectedDirect);
      }
    }
  });

  it('2. calcule les séries indirectes pondérées indépendamment des séries indirectes brutes (jamais brutes dans volumeEffectif)', () => {
    const profile = BENCHMARK_CASES[0].profile;
    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    const targets = computeWeeklyVolumeTargets(
      profile,
      EXERCICES_CATALOG.filter((e) =>
        canPerformExerciseInSalle(e, new Set(getSalleEffectiveMateriels(FULL_GYM))),
      ),
    );

    for (const opt of options) {
      const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
      for (const ev of evals) {
        expect(ev.volumeEffectif).toBeCloseTo(
          ev.seriesDirectes + ev.seriesIndirectesPonderees,
          2,
        );
        expect(ev.seriesIndirectesPonderees).toBeGreaterThanOrEqual(0);
        expect(ev.seriesIndirectesPonderees).toBeLessThanOrEqual(ev.seriesIndirectes);
      }

      const forearms = evals.find((e) => e.muscle === 'Avant-bras');
      if (forearms && forearms.seriesIndirectes > 0) {
        expect(forearms.seriesIndirectesPonderees).toBeLessThanOrEqual(
          forearms.seriesIndirectes * 0.25,
        );
        expect(forearms.volumeEffectif).toBeLessThan(
          forearms.seriesDirectes + forearms.seriesIndirectes,
        );
      }
    }
  });

  it('3. garantit l’absence de double comptage sur exercices mono-principaux et co-principaux', () => {
    const profile = BENCHMARK_CASES[1].profile;
    const options = generateThreeProgrammes(profile, [HOME_GYM], DEFAULT_PREFS);

    for (const opt of options) {
      const expectedDirectOccurrences = opt.days.reduce(
        (sum, day) =>
          sum +
          day.exercices.reduce(
            (s, ex) => s + ex.nombreSeries * ex.musclesPrincipaux.length,
            0,
          ),
        0,
      );
      const totalSummaryDirect = opt.volumeHebdoParMuscle.reduce(
        (sum, v) => sum + v.seriesDirectes,
        0,
      );
      expect(totalSummaryDirect).toBe(expectedDirectOccurrences);
    }

    // Cas synthétique co-principal avec redondance secondaire éventuelle
    const sample = computeWeeklyMuscleVolumes([
      {
        exerciceId: 99001,
        nombreSeries: 4,
        nom: 'Test Co-Primary Squat',
        categorie: 'Cuisses & Fessiers',
        muscles: [
          { muscle: 'Quadriceps', role: 'principal' },
          { muscle: 'Fessiers', role: 'principal' },
          { muscle: 'Fessiers', role: 'secondaire' },
          { muscle: 'Abdominaux', role: 'secondaire' },
        ],
      },
    ]);
    expect(sample.find((s) => s.muscle === 'Fessiers')?.seriesDirectes).toBe(4);
    expect(sample.find((s) => s.muscle === 'Fessiers')?.seriesIndirectes).toBe(0);
  });

  it('4. calibre dynamiquement les séries via computeCalibratedSets selon le manque, les créneaux restants et les bornes niveau/objectif', () => {
    const chestPress = EXERCICES_CATALOG.find(
      (e) =>
        e.categorie === 'Pectoraux' &&
        e.muscles.some((m) => m.muscle === 'Pectoraux' && m.role === 'principal') &&
        e.muscles.some((m) => m.muscle === 'Triceps' && m.role === 'secondaire'),
    )!;
    const unitContribution = computeWeeklyMuscleVolumes([
      {
        exerciceId: chestPress.id,
        nombreSeries: 1,
        nom: chestPress.nom,
        categorie: chestPress.categorie ?? 'Pectoraux',
        muscles: chestPress.muscles,
      },
    ]);

    const interProfile = makeProfile({ niveau: 'intermediaire', objectifPrincipal: 'prise_masse' });
    const interTargets = computeWeeklyVolumeTargets(interProfile, EXERCICES_CATALOG);
    const blue = [
      { nom: 'Push', focusTag: 'upper_push', slots: [{ label: 'Pecs 1', categories: ['Pectoraux'] }] },
      { nom: 'Upper', focusTag: 'upper', slots: [{ label: 'Pecs 2', categories: ['Pectoraux'] }] },
    ];

    // Manque important et 2 créneaux restants -> calibre 4 séries (cap intermédiaire = 4)
    const freshSummary = new Map<string, MuscleVolumeSummary>();
    const setsFresh = computeCalibratedSets({
      picked: chestPress,
      slot: blue[0].slots[0],
      slotIdx: 0,
      dayIdx: 0,
      blueprints: blue,
      weeklySummaryMap: freshSummary,
      volumeTargets: interTargets,
      unitContribution,
      prescription: { repsMin: 8, repsMax: 12, restSec: 90, baseSets: 3 },
      profile: interProfile,
      strategie: 'equilibre',
      secondaryGoal: null,
      currentDayExercises: [],
    });
    expect(setsFresh).toBe(4);

    // Proche du maxDirect (margeDirecte = 2) -> borné prudemment à 2 séries
    const nearCeilingMap = new Map<string, MuscleVolumeSummary>([
      [
        'Pectoraux',
        {
          muscle: 'Pectoraux',
          series: interTargets.ciblesParMuscle.Pectoraux.maxDirect - 2,
          seriesDirectes: interTargets.ciblesParMuscle.Pectoraux.maxDirect - 2,
          seriesIndirectes: 0,
          seriesIndirectesPonderees: 0,
        },
      ],
    ]);
    const setsNearCeiling = computeCalibratedSets({
      picked: chestPress,
      slot: blue[1].slots[0],
      slotIdx: 0,
      dayIdx: 1,
      blueprints: blue,
      weeklySummaryMap: nearCeilingMap,
      volumeTargets: interTargets,
      unitContribution,
      prescription: { repsMin: 8, repsMax: 12, restSec: 90, baseSets: 3 },
      profile: interProfile,
      strategie: 'equilibre',
      secondaryGoal: null,
      currentDayExercises: [],
    });
    expect(setsNearCeiling).toBe(2);

    // Débutant / remise en forme strictement plafonné à 3 séries par exercice
    const debProfile = makeProfile({ niveau: 'debutant', objectifPrincipal: 'remise_en_forme' });
    const debTargets = computeWeeklyVolumeTargets(debProfile, EXERCICES_CATALOG);
    const setsDeb = computeCalibratedSets({
      picked: chestPress,
      slot: blue[0].slots[0],
      slotIdx: 0,
      dayIdx: 0,
      blueprints: blue,
      weeklySummaryMap: freshSummary,
      volumeTargets: debTargets,
      unitContribution,
      prescription: { repsMin: 10, repsMax: 14, restSec: 75, baseSets: 3 },
      profile: debProfile,
      strategie: 'equilibre',
      secondaryGoal: null,
      currentDayExercises: [],
    });
    expect(setsDeb).toBeLessThanOrEqual(3);
    expect(setsDeb).toBeGreaterThanOrEqual(2);
  });

  it('5 & 6. respecte strictement seriesDirectes <= maxDirect et volumeEffectif <= maxEffectif sur 8 profils × 3 stratégies (0 surcharge)', () => {
    for (const bench of BENCHMARK_CASES) {
      const effectiveMat = new Set(getSalleEffectiveMateriels(bench.salle));
      const pool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, effectiveMat));
      const targets = computeWeeklyVolumeTargets(bench.profile, pool);
      const options = generateThreeProgrammes(bench.profile, [bench.salle], DEFAULT_PREFS);

      expect(options).toHaveLength(3);
      for (const opt of options) {
        const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
        for (const ev of evals) {
          expect(
            ev.seriesDirectes,
            `${bench.label} [${opt.strategie}] ${ev.muscle} direct`,
          ).toBeLessThanOrEqual(ev.cible.maxDirect);
          expect(
            ev.volumeEffectif,
            `${bench.label} [${opt.strategie}] ${ev.muscle} effectif`,
          ).toBeLessThanOrEqual(ev.cible.maxEffectif);
          expect(ev.statut).not.toBe('surcharge_directe');
          expect(ev.statut).not.toBe('surcharge_effective');
        }
      }
    }
  });

  it('7. favorise les muscles prioritaires P1 sans dépasser les plafonds et maintient l’antagoniste Dos équilibré', () => {
    const neutralProfile = makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: [],
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 75,
    });
    const priorityPecsProfile = makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: ['Pectoraux', 'Bras'],
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 75,
    });

    const neutralOpt = generateThreeProgrammes(neutralProfile, [FULL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const prioOpt = generateThreeProgrammes(priorityPecsProfile, [FULL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;

    const prioTargets = computeWeeklyVolumeTargets(priorityPecsProfile, EXERCICES_CATALOG);
    const prioEvals = evaluateWeeklyMuscleVolumes(prioOpt.volumeHebdoParMuscle, prioTargets);

    const neutralPecs =
      neutralOpt.volumeHebdoParMuscle.find((v) => v.muscle === 'Pectoraux')?.seriesDirectes ?? 0;
    const prioPecs = prioEvals.find((e) => e.muscle === 'Pectoraux')!;
    expect(prioPecs.seriesDirectes).toBeGreaterThanOrEqual(neutralPecs);
    expect(prioPecs.seriesDirectes).toBeLessThanOrEqual(prioPecs.cible.maxDirect);
    expect(prioPecs.volumeEffectif).toBeLessThanOrEqual(prioPecs.cible.maxEffectif);
    expect(prioOpt.equilibrePousseeTirage?.equilibre).toBe(true);
  });

  it('8. gère un équipement insuffisant (Poids du corps uniquement) sans pénaliser les synergistes ni prescrire d’exercice incompatible', () => {
    const bwProfile = BENCHMARK_CASES[5].profile;
    const bwEffective = new Set(getSalleEffectiveMateriels(BODYWEIGHT_GYM));
    const bwPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, bwEffective));
    const bwTargets = computeWeeklyVolumeTargets(bwProfile, bwPool);

    expect(bwTargets.ciblesParMuscle['Épaules'].atteignableMateriel).toBe(false);

    const options = generateThreeProgrammes(bwProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
    for (const opt of options) {
      for (const day of opt.days) {
        for (const ex of day.exercices) {
          const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(canPerformExerciseInSalle(cat, bwEffective)).toBe(true);
        }
      }
      const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, bwTargets);
      const shoulders = evals.find((e) => e.muscle === 'Épaules');
      expect(shoulders?.atteignableMateriel).toBe(false);
      expect(shoulders?.seriesDirectes).toBe(0);
      expect(shoulders?.volumeEffectif).toBeLessThanOrEqual(shoulders?.cible.maxEffectif ?? 99);
    }
  });

  it('9. préserve la cohérence des 3 stratégies et synchronise replaceExerciseInGeneratedOption', () => {
    const profile = BENCHMARK_CASES[0].profile;
    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    expect(options.map((o) => o.strategie)).toEqual(['equilibre', 'optimise', 'objectif']);

    for (const opt of options) {
      expect(opt.days.length).toBe(4);
      expect(opt.equilibrePousseeTirage?.equilibre).toBe(true);
      for (const day of opt.days) {
        expect(day.exercices.length).toBeGreaterThanOrEqual(4);
        for (const ex of day.exercices) {
          expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
          expect(ex.nombreSeries).toBeLessThanOrEqual(4);
        }
      }
    }

    const eq = options[0];
    const day0 = eq.days[0];
    const oldEx = day0.exercices[0];
    const alt = EXERCICES_CATALOG.find(
      (e) =>
        e.id !== oldEx.exerciceId &&
        e.categorie === oldEx.categorie &&
        canPerformExerciseInSalle(e, new Set(getSalleEffectiveMateriels(FULL_GYM))),
    )!;
    const replaced = replaceExerciseInGeneratedOption(
      eq,
      day0.id,
      oldEx.exerciceId,
      alt,
      [FULL_GYM],
      DEFAULT_PREFS,
    );
    expect(replaced.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(replaced.days));
    expect(replaced.days[0].dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
  });

  it('10. respecte strictement les limites de durée (totalSec <= dureeMaxSeanceMin * 60) après calibration', () => {
    const tightProfiles: Array<{ profile: UserProfile; salle: Salle }> = [
      {
        salle: FULL_GYM,
        profile: makeProfile({
          seancesParSemaine: 4,
          joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
          dureeMaxSeanceMin: 35,
          sallePrefereeId: 1,
        }),
      },
      {
        salle: HOME_GYM,
        profile: makeProfile({
          seancesParSemaine: 3,
          joursDisponibles: ['Lun', 'Mer', 'Ven'],
          dureeMaxSeanceMin: 40,
          sallePrefereeId: 2,
        }),
      },
      ...BENCHMARK_CASES.map((b) => ({ profile: b.profile, salle: b.salle })),
    ];

    for (const { profile, salle } of tightProfiles) {
      const transitions = getEffectiveTransitionSettings(salle);
      const options = generateThreeProgrammes(profile, [salle], DEFAULT_PREFS);
      for (const opt of options) {
        for (const day of opt.days) {
          expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
          const breakdown = estimateWorkoutBreakdown(
            day.exercices.map((ex) => ({
              ...ex,
              muscles: EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? [],
            })),
            day.reposSec,
            transitions,
            { salle, minRestSec: day.reposSec },
          );
          expect(breakdown.totalSec).toBeLessThanOrEqual(profile.dureeMaxSeanceMin * 60);
        }
      }
    }
  });
});

describe('P2.3a-C — Corrections mineures post mini-audit', () => {
  it('1. saute les créneaux accessoires excédentaires lorsque le plafond est atteint (débutant 5, 6 et 7 séances, Abdominaux et Épaules)', () => {
    const fullMat = new Set(getSalleEffectiveMateriels(FULL_GYM));
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullMat));
    const daysAll = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

    for (const seancesParSemaine of [5, 6, 7]) {
      for (const objectifPrincipal of ['force', 'prise_masse'] as const) {
        const profile = makeProfile({
          niveau: 'debutant',
          objectifPrincipal,
          objectifs: [objectifPrincipal],
          seancesParSemaine,
          joursDisponibles: [...daysAll.slice(0, seancesParSemaine)],
          dureeMaxSeanceMin: 60,
          sallePrefereeId: FULL_GYM.id,
        });
        const targets = computeWeeklyVolumeTargets(profile, fullPool);
        const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
        const transitions = getEffectiveTransitionSettings(FULL_GYM, DEFAULT_PREFS);

        for (const opt of options) {
          const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
          const abs = evals.find((e) => e.muscle === 'Abdominaux')!;
          const shoulders = evals.find((e) => e.muscle === 'Épaules')!;
          expect(abs.statut).not.toBe('surcharge_directe');
          expect(abs.statut).not.toBe('surcharge_effective');
          expect(shoulders.statut).not.toBe('surcharge_directe');

          // Cohérence stricte entre présence d'une surcharge résiduelle et avertissement explicite
          const hasAnyOverload = evals.some(
            (e) => e.statut === 'surcharge_directe' || e.statut === 'surcharge_effective',
          );
          const hasOverloadWarning = opt.avertissements.some((a) =>
            a.includes('Dépassement de volume hebdomadaire résiduel'),
          );
          expect(hasOverloadWarning).toBe(hasAnyOverload);

          for (const day of opt.days) {
            expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
            const bd = estimateWorkoutBreakdown(
              day.exercices.map((ex) => ({
                ...ex,
                muscles: EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? [],
              })),
              day.reposSec,
              transitions,
              { salle: FULL_GYM, minRestSec: day.reposSec },
            );
            expect(bd.totalSec).toBeLessThanOrEqual(profile.dureeMaxSeanceMin * 60);
            for (const ex of day.exercices) {
              expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
            }
          }
        }
      }
    }
  });

  it('2. conserve le créneau d’un muscle prioritaire encore déficitaire sans déclencher un saut injustifié', () => {
    const profile = makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: ['Épaules', 'Pectoraux'],
      seancesParSemaine: 5,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 75,
      sallePrefereeId: FULL_GYM.id,
    });
    const fullMat = new Set(getSalleEffectiveMateriels(FULL_GYM));
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullMat));
    const targets = computeWeeklyVolumeTargets(profile, fullPool);
    const objOpt = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const shouldersEval = evaluateWeeklyMuscleVolumes(objOpt.volumeHebdoParMuscle, targets).find(
      (e) => e.muscle === 'Épaules',
    )!;

    expect(shouldersEval.seriesDirectes).toBeGreaterThanOrEqual(shouldersEval.cible.cibleMin);
    expect(shouldersEval.seriesDirectes).toBeLessThanOrEqual(shouldersEval.cible.maxDirect);
    expect(shouldersEval.volumeEffectif).toBeLessThanOrEqual(shouldersEval.cible.maxEffectif);
    expect(
      objOpt.avertissements.some((a) =>
        a.includes('Dépassement de volume hebdomadaire résiduel'),
      ),
    ).toBe(false);
  });

  it('3. résout Cas A & Cas B en P2.3b-1 (0 surcharge) tout en émettant un avertissement explicite et sans doublon lorsqu’une surcharge résiduelle est impossible à réduire', () => {
    // Cas A (historique P2.3a-C) : débutant force 6j poids du corps seul -> désormais 0 surcharge Dos
    const bwMat = new Set(getSalleEffectiveMateriels(BODYWEIGHT_GYM));
    const bwPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, bwMat));
    const directFixedProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      seancesParSemaine: 6,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 60,
      sallePrefereeId: BODYWEIGHT_GYM.id,
    });
    const directTargets = computeWeeklyVolumeTargets(directFixedProfile, bwPool);
    const eqBw = generateThreeProgrammes(directFixedProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS)[0];
    const bwEvals = evaluateWeeklyMuscleVolumes(eqBw.volumeHebdoParMuscle, directTargets);
    const dosEval = bwEvals.find((e) => e.muscle === 'Dos')!;

    expect(dosEval.statut).not.toBe('surcharge_directe');
    expect(dosEval.statut).not.toBe('surcharge_effective');
    expect(dosEval.seriesDirectes).toBeLessThanOrEqual(dosEval.cible.maxDirect);
    expect(eqBw.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(eqBw.days));
    expect(
      eqBw.avertissements.some((a) =>
        a.includes('Dépassement de volume hebdomadaire résiduel'),
      ),
    ).toBe(false);

    // Cas B (historique P2.3a-C) : débutant perte_graisse 6j objectif -> désormais 0 surcharge Épaules
    const fullMat = new Set(getSalleEffectiveMateriels(FULL_GYM));
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullMat));
    const effFixedProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'perte_graisse',
      objectifs: ['perte_graisse'],
      prioritesMusculaires: ['Cuisses & Fessiers', 'Épaules', 'Dos'],
      seancesParSemaine: 6,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 60,
      sallePrefereeId: FULL_GYM.id,
    });
    const effTargets = computeWeeklyVolumeTargets(effFixedProfile, fullPool);
    const objEff = generateThreeProgrammes(effFixedProfile, [FULL_GYM], DEFAULT_PREFS)[2];
    const effEval = evaluateWeeklyMuscleVolumes(objEff.volumeHebdoParMuscle, effTargets).find(
      (e) => e.muscle === 'Épaules',
    )!;

    expect(effEval.statut).not.toBe('surcharge_directe');
    expect(effEval.statut).not.toBe('surcharge_effective');
    expect(effEval.volumeEffectif).toBeLessThanOrEqual(effEval.cible.maxEffectif);
    expect(objEff.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(objEff.days));
    expect(
      objEff.avertissements.some((a) =>
        a.includes('Dépassement de volume hebdomadaire résiduel'),
      ),
    ).toBe(false);

    // Cas contraint (BW + genoux 6j optimise) : résolu en P2.3b-2b-2a grâce au saut des fallbacks inter-muscles au plafond -> 8/8, au_dessus_cible, aucun avertissement résiduel
    const constrainedProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'remise_en_forme',
      objectifs: ['remise_en_forme'],
      limitations: ['genoux'],
      seancesParSemaine: 6,
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
      dureeMaxSeanceMin: 60,
      sallePrefereeId: BODYWEIGHT_GYM.id,
    });
    const constrainedTargets = computeWeeklyVolumeTargets(constrainedProfile, bwPool);
    const constrainedOpt = generateThreeProgrammes(
      constrainedProfile,
      [BODYWEIGHT_GYM],
      DEFAULT_PREFS,
    )[1];
    const gluteEval = evaluateWeeklyMuscleVolumes(
      constrainedOpt.volumeHebdoParMuscle,
      constrainedTargets,
    ).find((e) => e.muscle === 'Fessiers')!;

    expect(gluteEval.statut).toBe('au_dessus_cible');
    expect(gluteEval.cible.maxDirect).toBe(8);
    expect(gluteEval.seriesDirectes).toBe(8);
    expect(gluteEval.seriesDirectes).toBeLessThanOrEqual(gluteEval.cible.maxDirect);
    expect(constrainedOpt.volumeHebdoParMuscle).toEqual(
      computeDaysMuscleVolumes(constrainedOpt.days),
    );
    const residualWarnings = constrainedOpt.avertissements.filter((a) =>
      a.includes('Dépassement de volume hebdomadaire résiduel'),
    );
    expect(residualWarnings).toHaveLength(0);

    // Vérification synthétique des deux statuts (surcharge_directe & surcharge_effective) sur evaluateWeeklyMuscleVolumes
    const synthSummary: MuscleVolumeSummary[] = [
      {
        muscle: 'Dos',
        series: directTargets.ciblesParMuscle['Dos'].maxDirect + 2,
        seriesDirectes: directTargets.ciblesParMuscle['Dos'].maxDirect + 2,
        seriesIndirectes: 0,
        seriesIndirectesPonderees: 0,
      },
      {
        muscle: 'Épaules',
        series: effTargets.ciblesParMuscle['Épaules'].cibleMin,
        seriesDirectes: effTargets.ciblesParMuscle['Épaules'].cibleMin,
        seriesIndirectes: 20,
        seriesIndirectesPonderees: 10,
      },
    ];
    const synthEvals = evaluateWeeklyMuscleVolumes(synthSummary, {
      ...effTargets,
      ciblesParMuscle: {
        ...effTargets.ciblesParMuscle,
        Dos: directTargets.ciblesParMuscle['Dos'],
      },
    });
    expect(synthEvals.find((e) => e.muscle === 'Dos')?.statut).toBe('surcharge_directe');
    expect(synthEvals.find((e) => e.muscle === 'Épaules')?.statut).toBe('surcharge_effective');
  });

  it('4. prend en compte les déficits des muscles co-principaux dans computeCalibratedSets et respecte strictement dayCap + plancher 2 séries', () => {
    const coPrimaryEx = {
      id: 99901,
      nom: 'Squat Co-Principal Test',
      materiel: 'Barre',
      categorie: 'Cuisses & Fessiers',
      illustration: '',
      muscles: [
        { muscle: 'Quadriceps', role: 'principal' as const },
        { muscle: 'Fessiers', role: 'principal' as const },
      ],
    };

    const unitContribution = computeWeeklyMuscleVolumes([
      {
        exerciceId: coPrimaryEx.id,
        nombreSeries: 1,
        nom: coPrimaryEx.nom,
        categorie: coPrimaryEx.categorie,
        muscles: coPrimaryEx.muscles,
      },
    ]);

    const profile = makeProfile({
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      seancesParSemaine: 4,
    });
    const targets = computeWeeklyVolumeTargets(profile, EXERCICES_CATALOG);
    const blue = [
      {
        nom: 'Lower 1',
        focusTag: 'lower',
        slots: [{ label: 'Jambes', categories: ['Cuisses & Fessiers'] }],
      },
    ];

    // Premier co-principal (Quadriceps) déjà à cibleMax, second co-principal (Fessiers) encore en fort déficit -> doit calibrer à 4
    const coPrimaryMap = new Map<string, MuscleVolumeSummary>([
      [
        'Quadriceps',
        {
          muscle: 'Quadriceps',
          series: targets.ciblesParMuscle.Quadriceps.cibleMax,
          seriesDirectes: targets.ciblesParMuscle.Quadriceps.cibleMax,
          seriesIndirectes: 0,
          seriesIndirectesPonderees: 0,
        },
      ],
      [
        'Fessiers',
        {
          muscle: 'Fessiers',
          series: 0,
          seriesDirectes: 0,
          seriesIndirectes: 0,
          seriesIndirectesPonderees: 0,
        },
      ],
    ]);

    const setsCoPrimary = computeCalibratedSets({
      picked: coPrimaryEx,
      slot: blue[0].slots[0],
      slotIdx: 0,
      dayIdx: 0,
      blueprints: blue,
      weeklySummaryMap: coPrimaryMap,
      volumeTargets: targets,
      unitContribution,
      prescription: { repsMin: 8, repsMax: 12, restSec: 90, baseSets: 3 },
      profile,
      strategie: 'equilibre',
      secondaryGoal: null,
      currentDayExercises: [],
    });
    expect(setsCoPrimary).toBe(4);

    // Lorsque la séance atteint déjà maxPerSessionMuscle (8 en intermédiaire), dayCap borne strictement au plancher de 2 séries
    const setsAtSessionCap = computeCalibratedSets({
      picked: coPrimaryEx,
      slot: blue[0].slots[0],
      slotIdx: 0,
      dayIdx: 0,
      blueprints: blue,
      weeklySummaryMap: new Map(),
      volumeTargets: targets,
      unitContribution,
      prescription: { repsMin: 8, repsMax: 12, restSec: 90, baseSets: 3 },
      profile,
      strategie: 'equilibre',
      secondaryGoal: null,
      currentDayExercises: [
        {
          exerciceId: 1,
          ordre: 1,
          nombreSeries: 4,
          repetitionsMin: 8,
          repetitionsMax: 12,
          nom: 'Squat A',
          materiel: 'Barre',
          categorie: 'Cuisses & Fessiers',
          musclesPrincipaux: ['Quadriceps'],
        },
        {
          exerciceId: 2,
          ordre: 2,
          nombreSeries: 4,
          repetitionsMin: 8,
          repetitionsMax: 12,
          nom: 'Press B',
          materiel: 'Machine',
          categorie: 'Cuisses & Fessiers',
          musclesPrincipaux: ['Quadriceps'],
        },
      ],
    });
    expect(setsAtSessionCap).toBe(2);
  });
});

