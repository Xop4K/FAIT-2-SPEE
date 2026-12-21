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

const MAJOR_MUSCLES = [
  'Pectoraux',
  'Dos',
  'Épaules',
  'Quadriceps',
  'Ischio-jambiers',
  'Fessiers',
  'Mollets',
] as const;

function makeForceProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: overrides.objectifs ?? ['force'],
    objectifPrincipal: overrides.objectifPrincipal ?? 'force',
    seancesParSemaine: overrides.seancesParSemaine ?? 2,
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
  const restFloor = profile.niveau === 'debutant' ? 100 : 115;

  for (const ev of evals) {
    expect(ev.statut, `${ev.muscle} surcharge`).not.toBe('surcharge_directe');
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
}

describe('P2.3b-3b-1 — Accessoires Bras en Force / Optimise (2–3 jours)', () => {
  it('1. 2 jours, Force / Optimise, 60 min (Full Gym & Home Gym) : Biceps et Triceps directs > 0, Épaules et majeurs conservés, Abdominaux dans la cible', () => {
    for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
      const profile = makeForceProfile({
        seancesParSemaine: 2,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: gym.id,
      });
      const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
      assertBaseGuards(opt, evals, profile, gym);

      const biceps = evals.find((e) => e.muscle === 'Biceps')!;
      const triceps = evals.find((e) => e.muscle === 'Triceps')!;
      const shoulders = evals.find((e) => e.muscle === 'Épaules')!;
      const abs = evals.find((e) => e.muscle === 'Abdominaux')!;

      expect(biceps.seriesDirectes, `${gym.nom} Biceps direct`).toBeGreaterThan(0);
      expect(triceps.seriesDirectes, `${gym.nom} Triceps direct`).toBeGreaterThan(0);
      expect(countMuscleDays(opt, 'Épaules'), `${gym.nom} Épaules jours`).toBe(2);
      expect(shoulders.seriesDirectes).toBeGreaterThanOrEqual(shoulders.cible.minDirect);
      expect(abs.statut, `${gym.nom} Abdominaux statut`).toBe('dans_cible');
      expect(countMuscleDays(opt, 'Abdominaux'), `${gym.nom} Abdominaux jours`).toBe(1);

      for (const muscle of MAJOR_MUSCLES) {
        const ev = evals.find((e) => e.muscle === muscle)!;
        expect(ev.seriesDirectes, `${gym.nom} ${muscle}`).toBeGreaterThan(0);
      }
      expect(opt.equilibrePousseeTirage?.equilibre).toBe(true);
    }
  });

  it('2. 3 jours, Force / Optimise, 60 min (Full Gym & Home Gym) : Triceps explicite sur B, Biceps explicite sur C, Épaules et majeurs conservés', () => {
    for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
      const profile = makeForceProfile({
        seancesParSemaine: 3,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: gym.id,
      });
      const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
      assertBaseGuards(opt, evals, profile, gym);

      const biceps = evals.find((e) => e.muscle === 'Biceps')!;
      const triceps = evals.find((e) => e.muscle === 'Triceps')!;
      const shoulders = evals.find((e) => e.muscle === 'Épaules')!;
      const abs = evals.find((e) => e.muscle === 'Abdominaux')!;

      expect(biceps.seriesDirectes, `${gym.nom} Biceps direct`).toBeGreaterThan(0);
      expect(triceps.seriesDirectes, `${gym.nom} Triceps direct`).toBeGreaterThan(0);
      expect(
        opt.days[1].exercices.some((ex) => ex.musclesPrincipaux.includes('Triceps')),
        `${gym.nom} Triceps sur séance B`,
      ).toBe(true);
      expect(
        opt.days[2].exercices.some((ex) => ex.musclesPrincipaux.includes('Biceps')),
        `${gym.nom} Biceps sur séance C`,
      ).toBe(true);
      expect(
        opt.days[2].exercices.some((ex) => ex.musclesPrincipaux.includes('Abdominaux')),
        `${gym.nom} Abdominaux distinct de Biceps sur séance C`,
      ).toBe(false);
      expect(countMuscleDays(opt, 'Épaules'), `${gym.nom} Épaules jours`).toBe(3);
      expect(shoulders.seriesDirectes).toBeGreaterThanOrEqual(shoulders.cible.minDirect);
      expect(abs.statut, `${gym.nom} Abdominaux statut`).toBe('dans_cible');

      for (const muscle of MAJOR_MUSCLES) {
        const ev = evals.find((e) => e.muscle === muscle)!;
        expect(ev.seriesDirectes, `${gym.nom} ${muscle}`).toBeGreaterThan(0);
      }
      expect(opt.equilibrePousseeTirage?.equilibre).toBe(true);
    }
  });

  it('3. Priorités Biceps / Triceps / Épaules en 2–3 jours (Full & Home, 60 min) : ne sacrifient pas les Épaules ni les groupes majeurs', () => {
    for (const freq of [2, 3]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        for (const prio of ['Biceps', 'Triceps', 'Épaules']) {
          const profile = makeForceProfile({
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 60,
            sallePrefereeId: gym.id,
            prioritesMusculaires: [prio],
          });
          const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
          assertBaseGuards(opt, evals, profile, gym);

          expect(evals.find((e) => e.muscle === 'Biceps')!.seriesDirectes).toBeGreaterThan(0);
          expect(evals.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThan(0);
          expect(countMuscleDays(opt, 'Épaules')).toBe(freq);
          for (const muscle of MAJOR_MUSCLES) {
            expect(evals.find((e) => e.muscle === muscle)!.seriesDirectes).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('4. 2 et 3 jours, poids du corps uniquement (60 min) : aucune incompatibilité matériel/sécurité et muscles inaccessibles signalés sans travail direct factice', () => {
    for (const freq of [2, 3]) {
      const profile = makeForceProfile({
        seancesParSemaine: freq,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: BODYWEIGHT_GYM.id,
      });
      const { opt, evals } = generateOptimiseAndEvaluate(profile, BODYWEIGHT_GYM);
      assertBaseGuards(opt, evals, profile, BODYWEIGHT_GYM);

      const biceps = evals.find((e) => e.muscle === 'Biceps')!;
      const triceps = evals.find((e) => e.muscle === 'Triceps')!;
      expect(biceps.seriesDirectes).toBeGreaterThan(0);
      expect(triceps.seriesDirectes).toBeGreaterThan(0);

      for (const ev of evals) {
        if (!ev.cible.atteignableMateriel) {
          expect(ev.seriesDirectes, `${ev.muscle} inaccessible doit rester à 0 direct`).toBe(0);
          expect(
            opt.avertissements.some((w) => w.includes(ev.muscle)),
            `${ev.muscle} doit être signalé dans les avertissements`,
          ).toBe(true);
        }
      }
    }

    // Avec limitation épaules en BW 2j/3j : aucun exercice contre-indiqué
    for (const freq of [2, 3]) {
      const profile = makeForceProfile({
        seancesParSemaine: freq,
        dureeMaxSeanceMin: 60,
        sallePrefereeId: BODYWEIGHT_GYM.id,
        limitations: ['epaules'],
      });
      const { opt, evals } = generateOptimiseAndEvaluate(profile, BODYWEIGHT_GYM, ['epaules']);
      assertBaseGuards(opt, evals, profile, BODYWEIGHT_GYM, ['epaules']);
    }
  });

  it('5. 2 et 3 jours, 45 min (Full, Home, BW) : durée strictement respectée, aucune surcharge, protections existantes préservées', () => {
    for (const freq of [2, 3]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM]) {
        const profile = makeForceProfile({
          seancesParSemaine: freq,
          dureeMaxSeanceMin: 45,
          sallePrefereeId: gym.id,
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
        assertBaseGuards(opt, evals, profile, gym);

        expect(evals.find((e) => e.muscle === 'Triceps')!.seriesDirectes).toBeGreaterThan(0);
        if (gym.id !== BODYWEIGHT_GYM.id) {
          expect(countMuscleDays(opt, 'Épaules')).toBe(freq);
          for (const muscle of MAJOR_MUSCLES) {
            expect(
              evals.find((e) => e.muscle === muscle)!.seriesDirectes,
              `${freq}j ${gym.nom} 45m ${muscle}`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('6. Tous niveaux (débutant, intermédiaire, avancé) en 2–3 jours 60 min (Full & Home) : zéro surcharge, durée respectée, Biceps/Triceps/Épaules/majeurs présents', () => {
    for (const freq of [2, 3]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        for (const level of ['debutant', 'intermediaire', 'avance'] as FitnessLevel[]) {
          const profile = makeForceProfile({
            niveau: level,
            seancesParSemaine: freq,
            dureeMaxSeanceMin: 60,
            sallePrefereeId: gym.id,
          });
          const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
          assertBaseGuards(opt, evals, profile, gym);

          expect(
            evals.find((e) => e.muscle === 'Biceps')!.seriesDirectes,
            `${freq}j ${gym.nom} ${level} Biceps`,
          ).toBeGreaterThan(0);
          expect(
            evals.find((e) => e.muscle === 'Triceps')!.seriesDirectes,
            `${freq}j ${gym.nom} ${level} Triceps`,
          ).toBeGreaterThan(0);
          expect(countMuscleDays(opt, 'Épaules')).toBe(freq);
          for (const muscle of MAJOR_MUSCLES) {
            expect(
              evals.find((e) => e.muscle === muscle)!.seriesDirectes,
              `${freq}j ${gym.nom} ${level} ${muscle}`,
            ).toBeGreaterThan(0);
          }
          expect(opt.equilibrePousseeTirage?.equilibre).toBe(true);
        }
      }
    }
  });
});
