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
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import {
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
} from '../src/services/workoutAdapter';
import type {
  FitnessGoal,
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

const FULL_GYM: Salle = {
  id: 2,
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
  id: 3,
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

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  const freq = overrides.seancesParSemaine ?? 5;
  return {
    age: 29,
    tailleCm: 178,
    poidsKg: 76,
    niveau: 'debutant',
    ancienneteMois: 6,
    objectifs: [overrides.objectifPrincipal ?? 'prise_masse'],
    objectifPrincipal: 'prise_masse',
    prioritesMusculaires: [],
    seancesParSemaine: freq,
    joursDisponibles: [...ALL_WEEKDAYS].slice(0, freq),
    dureeMaxSeanceMin: 60,
    sallePrefereeId: FULL_ALL_GYM.id,
    exercicesFavorisIds: [],
    exercicesEvitesIds: [],
    limitations: [],
    organisationPreferee: 'equilibre',
    questionnaireComplete: true,
    ...overrides,
  };
}

describe('P2.3b-1 — Sécurisation haute fréquence débutants, rotation optimise 6-7j & garde-fous safeFallbacks', () => {
  it.each([FULL_ALL_GYM, FULL_GYM, HOME_GYM, REF_HOME_GYM, BODYWEIGHT_GYM])(
    '1. élimine toutes les surcharges débutants 5–7j sur 5 objectifs × 3 priorités × 3 stratégies ($nom)',
    { timeout: 30000 },
    (gym) => {
      const goals: FitnessGoal[] = [
        'prise_masse',
        'force',
        'perte_graisse',
        'remise_en_forme',
        'endurance',
      ];
      const priosList: string[][] = [
        [],
        ['Pectoraux', 'Bras'],
        ['Cuisses & Fessiers', 'Épaules', 'Dos'],
      ];

      const allowed = new Set(getSalleEffectiveMateriels(gym));
      const pool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, allowed));
      const transitions = getEffectiveTransitionSettings(gym, DEFAULT_PREFS);

      for (const goal of goals) {
        for (const freq of [5, 6, 7]) {
          for (const prios of priosList) {
            const profile = makeProfile({
              niveau: 'debutant',
              objectifPrincipal: goal,
              objectifs: [goal],
              prioritesMusculaires: prios,
              seancesParSemaine: freq,
              dureeMaxSeanceMin: 60,
              sallePrefereeId: gym.id,
            });
            const targets = computeWeeklyVolumeTargets(profile, pool);
            const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

            for (const opt of options) {
              const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
              const overloads = evals.filter(
                (e) => e.statut === 'surcharge_directe' || e.statut === 'surcharge_effective',
              );
              expect(
                overloads,
                `${gym.nom} ${goal} ${freq}j ${opt.strategie} [${prios.join(',')}]`,
              ).toHaveLength(0);
              expect(
                opt.avertissements.some((a) =>
                  a.includes('Dépassement de volume hebdomadaire résiduel'),
                ),
              ).toBe(false);
              expect(opt.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(opt.days));

              for (const day of opt.days) {
                expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
                const breakdown = estimateWorkoutBreakdown(
                  day.exercices.map((ex) => ({
                    ...ex,
                    muscles: EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? [],
                  })),
                  day.reposSec,
                  transitions,
                  { salle: gym },
                );
                expect(breakdown.totalSec).toBeLessThanOrEqual(profile.dureeMaxSeanceMin * 60);
                for (const ex of day.exercices) {
                  expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
                  const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
                  expect(canPerformExerciseInSalle(cat, allowed)).toBe(true);
                }
              }
            }
          }
        }
      }
    },
  );

  it('2. élimine les surcharges Dos/Abdominaux/Ischio sur Poids du corps pour les 9 configurations de priorités débutants 5–7j', { timeout: 20000 }, () => {
    const bwMat = new Set(getSalleEffectiveMateriels(BODYWEIGHT_GYM));
    const bwPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, bwMat));
    const prios9: string[][] = [
      [],
      ['Pectoraux'],
      ['Dos'],
      ['Épaules'],
      ['Cuisses & Fessiers'],
      ['Bras'],
      ['Abdominaux'],
      ['Pectoraux', 'Bras'],
      ['Cuisses & Fessiers', 'Épaules', 'Dos'],
    ];

    for (const goal of ['force', 'remise_en_forme', 'endurance', 'prise_masse'] as FitnessGoal[]) {
      for (const freq of [5, 6, 7]) {
        for (const prios of prios9) {
          const profile = makeProfile({
            niveau: 'debutant',
            objectifPrincipal: goal,
            objectifs: [goal],
            prioritesMusculaires: prios,
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 60,
            sallePrefereeId: BODYWEIGHT_GYM.id,
          });
          const targets = computeWeeklyVolumeTargets(profile, bwPool);
          const options = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
          for (const opt of options) {
            const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
            const overloads = evals.filter(
              (e) => e.statut === 'surcharge_directe' || e.statut === 'surcharge_effective',
            );
            expect(overloads).toHaveLength(0);
          }
        }
      }
    }
  });

  it('3. rend le 7e jour (récupération active) réellement léger chez les débutants sans tirages Dos ni Épaules et sans 4 Upper en optimise', () => {
    for (const gym of [FULL_ALL_GYM, BODYWEIGHT_GYM]) {
      const profile = makeProfile({
        niveau: 'debutant',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        seancesParSemaine: 7,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: gym.id,
      });
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of options) {
        expect(opt.days).toHaveLength(7);
        const recoveryDay = opt.days.find((d) => d.id.endsWith('-4'))!;
        expect(recoveryDay).toBeDefined();
        expect(recoveryDay.exercices.length).toBeLessThanOrEqual(3);
        for (const ex of recoveryDay.exercices) {
          expect(ex.categorie).not.toBe('Dos');
          expect(ex.categorie).not.toBe('Épaules');
          expect(ex.musclesPrincipaux).not.toContain('Dos');
          expect(ex.musclesPrincipaux).not.toContain('Épaules');
          expect(ex.nombreSeries).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it('4. corrige la rotation asymétrique optimise à 6–7j : répartit Biceps et Fessiers sur >= 2 séances sans surcharger Abdominaux', () => {
    for (const gym of [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM]) {
      const allowed = new Set(getSalleEffectiveMateriels(gym));
      const pool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, allowed));

      for (const lvl of ['debutant', 'intermediaire', 'avance'] as const) {
        for (const freq of [6, 7]) {
          const profile = makeProfile({
            niveau: lvl,
            objectifPrincipal: 'remise_en_forme',
            objectifs: ['remise_en_forme'],
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 45,
            sallePrefereeId: gym.id,
          });
          const targets = computeWeeklyVolumeTargets(profile, pool);
          const [, opt] = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

          const daysWithBiceps = opt.days.filter((d) =>
            d.exercices.some((e) => e.musclesPrincipaux.includes('Biceps')),
          ).length;
          const daysWithGlutes = opt.days.filter((d) =>
            d.exercices.some((e) => e.musclesPrincipaux.includes('Fessiers')),
          ).length;

          expect(daysWithBiceps).toBeGreaterThanOrEqual(2);
          expect(daysWithGlutes).toBeGreaterThanOrEqual(2);

          const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, targets);
          const absEval = evals.find((e) => e.muscle === 'Abdominaux')!;
          expect(absEval.statut).not.toBe('surcharge_directe');
          expect(absEval.statut).not.toBe('surcharge_effective');
          expect(absEval.seriesDirectes).toBeLessThanOrEqual(absEval.cible.maxDirect);
        }
      }
    }
  });

  it('5. empêche safeFallbacks de dépasser cibleMax/maxDirect/maxEffectif et n’ajoute pas de volume bonus pour un muscle inaccessible au matériel', () => {
    // Cas A : muscle inaccessible au matériel (Épaules en Poids du corps seul)
    const bwMat = new Set(getSalleEffectiveMateriels(BODYWEIGHT_GYM));
    const bwPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, bwMat));
    const bwProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      seancesParSemaine: 6,
      dureeMaxSeanceMin: 60,
      sallePrefereeId: BODYWEIGHT_GYM.id,
    });
    const bwTargets = computeWeeklyVolumeTargets(bwProfile, bwPool);
    const bwOpts = generateThreeProgrammes(bwProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
    for (const opt of bwOpts) {
      const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, bwTargets);
      const epEval = evals.find((e) => e.muscle === 'Épaules')!;
      expect(epEval.atteignableMateriel).toBe(false);
      expect(epEval.seriesDirectes).toBe(0);
      // Ne compense pas l'absence d'Épaules par une surcharge Dos / Abdominaux / Pectoraux
      for (const m of ['Dos', 'Abdominaux', 'Pectoraux']) {
        const mEval = evals.find((e) => e.muscle === m)!;
        expect(mEval.statut).not.toBe('surcharge_directe');
        expect(mEval.statut).not.toBe('surcharge_effective');
      }
    }

    // Cas B : limitations réelles en salle complète -> safeFallbacks reste actif mais strictement borné par cibleMax / maxDirect / maxEffectif
    const fullMat = new Set(getSalleEffectiveMateriels(FULL_ALL_GYM));
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullMat));
    const limSets: PhysicalLimitation[][] = [['epaules'], ['bas_du_dos'], ['genoux']];
    for (const limitations of limSets) {
      const limProfile = makeProfile({
        niveau: 'debutant',
        objectifPrincipal: 'remise_en_forme',
        objectifs: ['remise_en_forme'],
        limitations,
        seancesParSemaine: 6,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: FULL_ALL_GYM.id,
      });
      const limTargets = computeWeeklyVolumeTargets(limProfile, fullPool);
      const opts = generateThreeProgrammes(limProfile, [FULL_ALL_GYM], DEFAULT_PREFS);
      for (const opt of opts) {
        const evals = evaluateWeeklyMuscleVolumes(opt.volumeHebdoParMuscle, limTargets);
        const ovs = evals.filter(
          (e) => e.statut === 'surcharge_directe' || e.statut === 'surcharge_effective',
        );
        expect(ovs).toHaveLength(0);
        for (const day of opt.days) {
          for (const ex of day.exercices) {
            const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
            expect(assessExerciseSafety(cat, limitations).verdict).toBe('compatible');
          }
        }
      }
    }
  });

  it('6. empêche l’ajout hypertrophie jour 1 en objectif de créer une surcharge haute fréquence débutant et préserve intermédiaire / avancé', () => {
    const fullMat = new Set(getSalleEffectiveMateriels(FULL_ALL_GYM));
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullMat));

    // Débutant prise de masse 6j sans priorité -> pas de surcharge Épaules au jour 1
    const debMass6 = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      prioritesMusculaires: [],
      seancesParSemaine: 6,
      dureeMaxSeanceMin: 60,
      sallePrefereeId: FULL_ALL_GYM.id,
    });
    const debTargets = computeWeeklyVolumeTargets(debMass6, fullPool);
    const [, , objDeb] = generateThreeProgrammes(debMass6, [FULL_ALL_GYM], DEFAULT_PREFS);
    const debEvals = evaluateWeeklyMuscleVolumes(objDeb.volumeHebdoParMuscle, debTargets);
    expect(debEvals.every((e) => e.statut !== 'surcharge_directe' && e.statut !== 'surcharge_effective')).toBe(true);
    expect(objDeb.days[0].exercices.filter((e) => e.categorie === 'Épaules')).toHaveLength(1);

    // Non-régression intermédiaire & avancé (4j et 6j)
    for (const lvl of ['intermediaire', 'avance'] as const) {
      for (const freq of [4, 6]) {
        const p = makeProfile({
          niveau: lvl,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          prioritesMusculaires: ['Pectoraux', 'Dos'],
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 75,
          sallePrefereeId: FULL_ALL_GYM.id,
        });
        const targets = computeWeeklyVolumeTargets(p, fullPool);
        const [eq, opt, obj] = generateThreeProgrammes(p, [FULL_ALL_GYM], DEFAULT_PREFS);
        expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);
        for (const option of [eq, opt, obj]) {
          const evals = evaluateWeeklyMuscleVolumes(option.volumeHebdoParMuscle, targets);
          const ovs = evals.filter(
            (e) => e.statut === 'surcharge_directe' || e.statut === 'surcharge_effective',
          );
          expect(ovs).toHaveLength(0);
        }
      }
    }
  });
});
