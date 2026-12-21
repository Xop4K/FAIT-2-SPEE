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
  type GeneratedProgrammeOption,
} from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import { createDefaultUserProfile } from '../src/services/storage';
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

function makeForceProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: overrides.objectifs ?? ['force'],
    objectifPrincipal: overrides.objectifPrincipal ?? 'force',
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

function countMuscleDays(opt: GeneratedProgrammeOption, muscle: string): number {
  return opt.days.filter((d) =>
    d.exercices.some((ex) => ex.musclesPrincipaux.includes(muscle)),
  ).length;
}

function assertNoOverloadOrOvertime(
  opt: GeneratedProgrammeOption,
  profile: UserProfile,
  gym: Salle,
  limitations: PhysicalLimitation[] = [],
) {
  const targets = computeWeeklyVolumeTargets(profile, getStrictPool(gym, limitations));
  const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(opt.days), targets);
  for (const ev of evals) {
    expect(ev.statut).not.toBe('surcharge_directe');
    expect(ev.statut).not.toBe('surcharge_effective');
  }
  const restFloor = profile.niveau === 'debutant' ? 100 : 115;
  for (const d of opt.days) {
    expect(d.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
    expect(d.reposSec).toBeGreaterThanOrEqual(restFloor);
    for (const ex of d.exercices) {
      if (ex.categorie === 'Cardio') continue;
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      expect(cat).toBeDefined();
      const allowed = new Set(getSalleEffectiveMateriels(gym));
      expect(canPerformExerciseInSalle(cat!, allowed)).toBe(true);
      expect(assessExerciseSafety(cat!, limitations).verdict).toBe('compatible');
    }
  }
  return evals;
}

describe('P2.3b-3a — Correction de la troncature des programmes Force (objectif)', () => {
  it('1. Full Gym, intermédiaire, Force, 2 jours : conserve les épaules (ainsi que le travail utile des accessoires) sans surcharge ni dépassement de durée', () => {
    const profile = makeForceProfile({
      seancesParSemaine: 2,
      sallePrefereeId: FULL_ALL_GYM.id,
      dureeMaxSeanceMin: 60,
    });
    const options = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS);
    const obj = options.find((o) => o.strategie === 'objectif')!;
    const opt = options.find((o) => o.strategie === 'optimise')!;

    const evalsObj = assertNoOverloadOrOvertime(obj, profile, FULL_ALL_GYM);
    const evalsOpt = assertNoOverloadOrOvertime(opt, profile, FULL_ALL_GYM);

    const shouldersObj = evalsObj.find((e) => e.muscle === 'Épaules')!;
    const shouldersOpt = evalsOpt.find((e) => e.muscle === 'Épaules')!;

    expect(shouldersObj.seriesDirectes).toBeGreaterThanOrEqual(shouldersObj.cible.cibleMin);
    expect(shouldersObj.statut).not.toBe('deficit_critique');
    expect(countMuscleDays(obj, 'Épaules')).toBe(2);
    expect(shouldersOpt.seriesDirectes).toBeGreaterThanOrEqual(shouldersOpt.cible.cibleMin);

    // Mollets et accessoires utiles également préservés en objectif 2j
    expect(evalsObj.find((e) => e.muscle === 'Mollets')!.seriesDirectes).toBeGreaterThan(0);
    expect(evalsObj.find((e) => e.muscle === 'Biceps')!.seriesDirectes).toBeGreaterThan(0);
    expect(evalsObj.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThan(0);
    expect(evalsObj.find((e) => e.muscle === 'Abdominaux')!.seriesDirectes).toBeGreaterThan(0);
  });

  it('2. Full Gym, avancé, Force, 4 jours : conserve les mollets malgré les créneaux supplémentaires quadriceps/ischio-jambiers', () => {
    const profile = makeForceProfile({
      niveau: 'avance',
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      dureeMaxSeanceMin: 60,
    });
    const obj = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const evals = assertNoOverloadOrOvertime(obj, profile, FULL_ALL_GYM);

    const calves = evals.find((e) => e.muscle === 'Mollets')!;
    const quads = evals.find((e) => e.muscle === 'Quadriceps')!;
    const hams = evals.find((e) => e.muscle === 'Ischio-jambiers')!;

    expect(calves.seriesDirectes).toBeGreaterThanOrEqual(calves.cible.cibleMin);
    expect(calves.statut).not.toBe('deficit_critique');
    expect(countMuscleDays(obj, 'Mollets')).toBe(2);
    expect(quads.seriesDirectes).toBeGreaterThanOrEqual(quads.cible.cibleMin);
    expect(hams.seriesDirectes).toBeGreaterThanOrEqual(hams.cible.cibleMin);
  });

  it('3. Full Gym, intermédiaire, Force, 4 et 5 jours : conserve biceps, triceps et abdominaux sans redondance ni dépassement', () => {
    for (const freq of [4, 5] as const) {
      const profile = makeForceProfile({
        seancesParSemaine: freq,
        sallePrefereeId: FULL_ALL_GYM.id,
        dureeMaxSeanceMin: 60,
      });
      const options = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS);
      const obj = options.find((o) => o.strategie === 'objectif')!;
      const opt = options.find((o) => o.strategie === 'optimise')!;

      const evalsObj = assertNoOverloadOrOvertime(obj, profile, FULL_ALL_GYM);
      assertNoOverloadOrOvertime(opt, profile, FULL_ALL_GYM);

      for (const muscle of ['Biceps', 'Triceps', 'Abdominaux', 'Mollets', 'Épaules'] as const) {
        const ev = evalsObj.find((e) => e.muscle === muscle)!;
        expect(ev.seriesDirectes).toBeGreaterThanOrEqual(ev.cible.cibleMin);
        expect(countMuscleDays(obj, muscle)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('4. Sélection raisonnée des abdominaux et absence de surcharge artificielle en séances courtes (4j 45m, 6j 45m) et 7j', () => {
    // 6j 45 min : ne réapplique pas la coupure brutale qui mettait Biceps/Triceps/Abdo à 0,
    // tout en limitant les accessoires à 1 créneau non redondant
    const p6Short = makeForceProfile({
      seancesParSemaine: 6,
      sallePrefereeId: FULL_ALL_GYM.id,
      dureeMaxSeanceMin: 45,
    });
    const obj6Short = generateThreeProgrammes(p6Short, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const evals6Short = assertNoOverloadOrOvertime(obj6Short, p6Short, FULL_ALL_GYM);

    expect(Math.max(...obj6Short.days.map((d) => d.exercices.length))).toBeLessThanOrEqual(5);
    expect(countMuscleDays(obj6Short, 'Abdominaux')).toBe(1);
    expect(countMuscleDays(obj6Short, 'Biceps')).toBe(1);
    expect(countMuscleDays(obj6Short, 'Triceps')).toBe(1);
    expect(evals6Short.find((e) => e.muscle === 'Abdominaux')!.seriesDirectes).toBeGreaterThan(0);
    expect(evals6Short.find((e) => e.muscle === 'Biceps')!.seriesDirectes).toBeGreaterThan(0);
    expect(evals6Short.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThan(0);
    expect(evals6Short.find((e) => e.muscle === 'Mollets')!.seriesDirectes).toBeGreaterThanOrEqual(
      evals6Short.find((e) => e.muscle === 'Mollets')!.cible.cibleMin,
    );

    // 4j 45 min : répartit les deux créneaux bras sur les deux séances haut du corps
    const p4Short = makeForceProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      dureeMaxSeanceMin: 45,
    });
    const obj4Short = generateThreeProgrammes(p4Short, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    assertNoOverloadOrOvertime(obj4Short, p4Short, FULL_ALL_GYM);
    expect(countMuscleDays(obj4Short, 'Biceps')).toBe(1);
    expect(countMuscleDays(obj4Short, 'Triceps')).toBe(1);
    expect(countMuscleDays(obj4Short, 'Abdominaux')).toBe(1);
    expect(Math.max(...obj4Short.days.map((d) => d.exercices.length))).toBeLessThanOrEqual(5);

    // 7j 60 min : évite la 3e séance redondante d'abdominaux
    const p7 = makeForceProfile({
      seancesParSemaine: 7,
      sallePrefereeId: FULL_ALL_GYM.id,
      dureeMaxSeanceMin: 60,
    });
    const obj7 = generateThreeProgrammes(p7, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const evals7 = assertNoOverloadOrOvertime(obj7, p7, FULL_ALL_GYM);
    expect(countMuscleDays(obj7, 'Abdominaux')).toBe(2);
    expect(evals7.find((e) => e.muscle === 'Abdominaux')!.statut).toBe('dans_cible');
  });

  it('5. Home Gym, poids du corps et limitations : aucun exercice incompatible, sécurité stricte et respect des plafonds', () => {
    const cases: Array<{ gym: Salle; limitations: PhysicalLimitation[] }> = [
      { gym: REF_HOME_GYM, limitations: [] },
      { gym: BODYWEIGHT_GYM, limitations: [] },
      { gym: REF_HOME_GYM, limitations: ['genoux'] },
      { gym: FULL_ALL_GYM, limitations: ['epaules'] },
    ];

    for (const { gym, limitations } of cases) {
      const profile = makeForceProfile({
        seancesParSemaine: 4,
        sallePrefereeId: gym.id,
        dureeMaxSeanceMin: 60,
        limitations,
      });
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of options) {
        const evals = assertNoOverloadOrOvertime(opt, profile, gym, limitations);
        if (limitations.includes('genoux')) {
          expect(evals.find((e) => e.muscle === 'Quadriceps')!.seriesDirectes).toBe(0);
        }
        if (limitations.includes('epaules')) {
          expect(evals.find((e) => e.muscle === 'Pectoraux')!.seriesDirectes).toBe(0);
          expect(evals.find((e) => e.muscle === 'Épaules')!.seriesDirectes).toBe(0);
        }
        if (gym.id === REF_HOME_GYM.id && limitations.length === 0 && opt.strategie === 'objectif') {
          expect(evals.find((e) => e.muscle === 'Biceps')!.seriesDirectes).toBeGreaterThanOrEqual(3);
          expect(evals.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThanOrEqual(3);
          expect(evals.find((e) => e.muscle === 'Abdominaux')!.seriesDirectes).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('6. Conservation des priorités individuelles et générales (Pectoraux, Épaules, Ischio-jambiers, Fessiers, Biceps, Triceps) en Force 4j', () => {
    const priorities = [
      'Pectoraux',
      'Épaules',
      'Ischio-jambiers',
      'Fessiers',
      'Biceps',
      'Triceps',
    ] as const;

    const neutralProfile = makeForceProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: [],
    });
    const neutralObj = generateThreeProgrammes(neutralProfile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const neutralEvals = assertNoOverloadOrOvertime(neutralObj, neutralProfile, FULL_ALL_GYM);

    for (const prio of priorities) {
      const profile = makeForceProfile({
        seancesParSemaine: 4,
        sallePrefereeId: FULL_ALL_GYM.id,
        prioritesMusculaires: [prio],
      });
      const obj = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
        (o) => o.strategie === 'objectif',
      )!;
      const evals = assertNoOverloadOrOvertime(obj, profile, FULL_ALL_GYM);

      const neutralSets = neutralEvals.find((e) => e.muscle === prio)!.seriesDirectes;
      const prioEval = evals.find((e) => e.muscle === prio)!;
      expect(prioEval.seriesDirectes).toBeGreaterThan(neutralSets);
      expect(countMuscleDays(obj, prio)).toBeGreaterThanOrEqual(2);

      // Protection P2.3b-2b-2a : Pectoraux <-> Épaules conservent >= 2 expositions
      if (prio === 'Pectoraux') {
        expect(countMuscleDays(obj, 'Épaules')).toBeGreaterThanOrEqual(2);
      }
      if (prio === 'Épaules') {
        expect(countMuscleDays(obj, 'Pectoraux')).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('7. Synchronisation du compteur accessoires : Force 4j 45m objectif avec priorité Biceps conserve Triceps (>= 1 exposition directe, >= 2 séries)', () => {
    const profile = makeForceProfile({
      niveau: 'intermediaire',
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 45,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: ['Biceps'],
    });
    const obj = generateThreeProgrammes(profile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const evals = assertNoOverloadOrOvertime(obj, profile, FULL_ALL_GYM);

    const biceps = evals.find((e) => e.muscle === 'Biceps')!;
    const triceps = evals.find((e) => e.muscle === 'Triceps')!;

    expect(biceps.seriesDirectes).toBeGreaterThanOrEqual(biceps.cible.cibleMin);
    expect(countMuscleDays(obj, 'Biceps')).toBeGreaterThanOrEqual(2);
    expect(countMuscleDays(obj, 'Triceps')).toBeGreaterThanOrEqual(1);
    expect(triceps.seriesDirectes).toBeGreaterThanOrEqual(2);
  });
});
