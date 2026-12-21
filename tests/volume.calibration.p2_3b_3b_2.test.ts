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

const MAJOR_MUSCLES = [
  'Pectoraux',
  'Dos',
  'Épaules',
  'Quadriceps',
  'Ischio-jambiers',
  'Fessiers',
  'Mollets',
] as const;

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  const goals = overrides.objectifs ?? ['force'];
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: goals,
    objectifPrincipal: overrides.objectifPrincipal ?? goals[0],
    seancesParSemaine: overrides.seancesParSemaine ?? 5,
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

function generateOptimiseAndEvaluate(
  profile: UserProfile,
  gym: Salle,
  limitations: PhysicalLimitation[] = [],
) {
  const opt = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS).find(
    (o) => o.strategie === 'optimise',
  )!;
  const targets = computeWeeklyVolumeTargets(profile, getStrictPool(gym, limitations));
  const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(opt.days), targets);
  return { opt, evals };
}

function assertBaseGuards(
  opt: GeneratedProgrammeOption,
  evals: ReturnType<typeof evaluateWeeklyMuscleVolumes>,
  profile: UserProfile,
  gym: Salle,
  limitations: PhysicalLimitation[] = [],
) {
  const allowed = new Set(getSalleEffectiveMateriels(gym));
  const restFloor =
    profile.objectifPrincipal === 'force'
      ? profile.niveau === 'debutant'
        ? 100
        : 115
      : 30;

  for (const ev of evals) {
    expect(ev.statut, `${ev.muscle} surcharge directe`).not.toBe('surcharge_directe');
    expect(ev.statut, `${ev.muscle} surcharge effective`).not.toBe('surcharge_effective');
  }

  for (const d of opt.days) {
    expect(d.dureeEstimeeMin, `${d.jour} durée`).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
    expect(d.reposSec, `${d.jour} repos`).toBeGreaterThanOrEqual(restFloor);
    for (const ex of d.exercices) {
      expect(ex.nombreSeries, `${ex.nom} séries`).toBeGreaterThanOrEqual(1);
      if (ex.categorie === 'Cardio') continue;
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      expect(cat, `catalogue #${ex.exerciceId}`).toBeDefined();
      expect(canPerformExerciseInSalle(cat!, allowed), `matériel ${ex.nom}`).toBe(true);
      expect(assessExerciseSafety(cat!, limitations).verdict, `sécurité ${ex.nom}`).toBe(
        'compatible',
      );
    }
  }

  for (const muscle of MAJOR_MUSCLES) {
    const ev = evals.find((e) => e.muscle === muscle)!;
    if (ev.cible.atteignableMateriel) {
      expect(ev.seriesDirectes, `${muscle} doit rester couvert`).toBeGreaterThanOrEqual(
        ev.cible.minDirect,
      );
    }
  }
}

describe('P2.3b-3b-2 — Réduction des créneaux abdominaux excessifs en Force / Optimise', () => {
  it('1. 4, 5 et 7 séances Force / Optimise, intermédiaire, 60 min (Full Gym & Home Gym) : Abdominaux dans la cible sur 2 jours, majeurs et Bras préservés', () => {
    for (const freq of [4, 5, 7]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        const profile = makeProfile({
          seancesParSemaine: freq,
          sallePrefereeId: gym.id,
          dureeMaxSeanceMin: 60,
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
        assertBaseGuards(opt, evals, profile, gym);

        const abs = evals.find((e) => e.muscle === 'Abdominaux')!;
        expect(abs.statut, `${freq}j ${gym.nom} Abdominaux`).toBe('dans_cible');
        expect(abs.seriesDirectes).toBeGreaterThanOrEqual(abs.cible.cibleMin);
        expect(abs.seriesDirectes).toBeLessThanOrEqual(abs.cible.cibleMax);
        expect(countMuscleDays(opt, 'Abdominaux'), `${freq}j ${gym.nom} Abdominaux jours`).toBe(2);

        expect(evals.find((e) => e.muscle === 'Biceps')!.seriesDirectes).toBeGreaterThan(0);
        expect(evals.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThan(0);
      }
    }
  });

  it('2. 4, 5 et 7 séances avec objectif secondaire endurance du tronc : volume direct dans la cible (4 séries sur 2 jours en intermédiaire), sans impact cardio ni majeurs', () => {
    for (const freq of [4, 5, 7]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM]) {
        const profile = makeProfile({
          seancesParSemaine: freq,
          sallePrefereeId: gym.id,
          objectifs: ['force', 'endurance'],
          objectifPrincipal: 'force',
          dureeMaxSeanceMin: 60,
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
        assertBaseGuards(opt, evals, profile, gym);

        const abs = evals.find((e) => e.muscle === 'Abdominaux')!;
        expect(abs.statut, `${freq}j ${gym.nom} force+endurance statut`).toBe('dans_cible');
        expect(abs.seriesDirectes, `${freq}j ${gym.nom} force+endurance séries`).toBe(4);
        expect(countMuscleDays(opt, 'Abdominaux'), `${freq}j ${gym.nom} force+endurance jours`).toBe(
          2,
        );
        if (freq === 7 && gym.id !== BODYWEIGHT_GYM.id) {
          expect(
            opt.days.some((d) => d.exercices.some((ex) => ex.categorie === 'Cardio')),
            `7j ${gym.nom} force+endurance cardio`,
          ).toBe(true);
        }
      }

      const shortProfile = makeProfile({
        seancesParSemaine: freq,
        objectifs: ['force', 'endurance'],
        objectifPrincipal: 'force',
        dureeMaxSeanceMin: 45,
      });
      const shortRes = generateOptimiseAndEvaluate(shortProfile, FULL_ALL_GYM);
      assertBaseGuards(shortRes.opt, shortRes.evals, shortProfile, FULL_ALL_GYM);
      expect(shortRes.evals.find((e) => e.muscle === 'Abdominaux')!.statut).toBe('dans_cible');
      expect(countMuscleDays(shortRes.opt, 'Abdominaux')).toBe(2);

      const avaProfile = makeProfile({
        niveau: 'avance',
        seancesParSemaine: freq,
        objectifs: ['force', 'endurance'],
        objectifPrincipal: 'force',
        dureeMaxSeanceMin: 60,
      });
      const avaRes = generateOptimiseAndEvaluate(avaProfile, FULL_ALL_GYM);
      assertBaseGuards(avaRes.opt, avaRes.evals, avaProfile, FULL_ALL_GYM);
      expect(avaRes.evals.find((e) => e.muscle === 'Abdominaux')!.statut).toBe('dans_cible');
      expect(countMuscleDays(avaRes.opt, 'Abdominaux')).toBe(2);
    }
  });

  it('3. 4, 5 et 7 séances avec perte de graisse / cardio : préserve le cardio et maintient Abdominaux dans la cible sans déficit', () => {
    for (const freq of [4, 5, 7]) {
      const profile = makeProfile({
        seancesParSemaine: freq,
        objectifs: ['force', 'perte_graisse'],
        objectifPrincipal: 'force',
        dureeMaxSeanceMin: 60,
      });
      const { opt, evals } = generateOptimiseAndEvaluate(profile, FULL_ALL_GYM);
      assertBaseGuards(opt, evals, profile, FULL_ALL_GYM);

      const abs = evals.find((e) => e.muscle === 'Abdominaux')!;
      const cardioDays = opt.days.filter((d) =>
        d.exercices.some((ex) => ex.categorie === 'Cardio'),
      ).length;

      expect(cardioDays, `${freq}j force+perte_graisse cardio`).toBeGreaterThanOrEqual(1);
      expect(abs.statut, `${freq}j force+perte_graisse Abdominaux`).toBe('dans_cible');
      expect(abs.seriesDirectes).toBeGreaterThanOrEqual(abs.cible.cibleMin);
      expect(abs.seriesDirectes).toBeLessThanOrEqual(abs.cible.cibleMax);
    }
  });

  it('4. Profils débutant et avancé (4, 5 et 7 séances Force / Optimise) : réduit le volume redondant sans déficit ni surcharge', () => {
    for (const freq of [4, 5, 7]) {
      const debProfile = makeProfile({
        niveau: 'debutant',
        seancesParSemaine: freq,
        dureeMaxSeanceMin: 60,
      });
      const deb = generateOptimiseAndEvaluate(debProfile, FULL_ALL_GYM);
      assertBaseGuards(deb.opt, deb.evals, debProfile, FULL_ALL_GYM);
      const debAbs = deb.evals.find((e) => e.muscle === 'Abdominaux')!;
      expect(debAbs.seriesDirectes).toBeGreaterThanOrEqual(debAbs.cible.minDirect);
      expect(countMuscleDays(deb.opt, 'Abdominaux')).toBeLessThanOrEqual(2);

      const avaProfile = makeProfile({
        niveau: 'avance',
        seancesParSemaine: freq,
        dureeMaxSeanceMin: 60,
      });
      const ava = generateOptimiseAndEvaluate(avaProfile, FULL_ALL_GYM);
      assertBaseGuards(ava.opt, ava.evals, avaProfile, FULL_ALL_GYM);
      const avaAbs = ava.evals.find((e) => e.muscle === 'Abdominaux')!;
      expect(avaAbs.statut, `${freq}j avancé Abdominaux`).toBe('dans_cible');
      expect(countMuscleDays(ava.opt, 'Abdominaux')).toBe(2);
    }
  });

  it('5. Poids du corps et limitations (4, 5 et 7 séances Force / Optimise) : sécurité/matériel stricts et Abdominaux dans la cible sans restriction', () => {
    for (const freq of [4, 5, 7]) {
      const bwProfile = makeProfile({
        seancesParSemaine: freq,
        sallePrefereeId: BODYWEIGHT_GYM.id,
        dureeMaxSeanceMin: 60,
      });
      const bw = generateOptimiseAndEvaluate(bwProfile, BODYWEIGHT_GYM);
      assertBaseGuards(bw.opt, bw.evals, bwProfile, BODYWEIGHT_GYM);
      expect(bw.evals.find((e) => e.muscle === 'Abdominaux')!.statut).toBe('dans_cible');
      expect(countMuscleDays(bw.opt, 'Abdominaux')).toBe(2);

      const limProfile = makeProfile({
        seancesParSemaine: freq,
        sallePrefereeId: FULL_ALL_GYM.id,
        dureeMaxSeanceMin: 60,
        limitations: ['bas_du_dos'],
      });
      const lim = generateOptimiseAndEvaluate(limProfile, FULL_ALL_GYM, ['bas_du_dos']);
      assertBaseGuards(lim.opt, lim.evals, limProfile, FULL_ALL_GYM, ['bas_du_dos']);
    }
  });

  it('6. Non-régression des autres objectifs (perte_graisse, endurance, prise_masse) en 4, 5 et 7 séances : Abdominaux restent dans leur cible', () => {
    const goals: FitnessGoal[] = ['perte_graisse', 'endurance', 'prise_masse'];
    for (const freq of [4, 5, 7]) {
      for (const goal of goals) {
        const profile = makeProfile({
          objectifs: [goal],
          objectifPrincipal: goal,
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 60,
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, FULL_ALL_GYM);
        assertBaseGuards(opt, evals, profile, FULL_ALL_GYM);
        const abs = evals.find((e) => e.muscle === 'Abdominaux')!;
        expect(abs.statut, `${freq}j ${goal} Abdominaux`).toBe('dans_cible');
      }
    }
  });
});
