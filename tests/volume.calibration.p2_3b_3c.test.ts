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

function getMuscleDays(opt: GeneratedProgrammeOption, muscle: string): string[] {
  return opt.days
    .filter((d) => d.exercices.some((ex) => ex.musclesPrincipaux.includes(muscle)))
    .map((d) => d.jour);
}

function generateOptimiseAndEvaluate(profile: UserProfile, gym: Salle) {
  const opt = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS).find(
    (o) => o.strategie === 'optimise',
  )!;
  const targets = computeWeeklyVolumeTargets(profile, getStrictPool(gym, profile.limitations));
  const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(opt.days), targets);
  return { opt, evals };
}

function assertBaseGuards(
  opt: GeneratedProgrammeOption,
  evals: ReturnType<typeof evaluateWeeklyMuscleVolumes>,
  profile: UserProfile,
  gym: Salle,
) {
  const allowed = new Set(getSalleEffectiveMateriels(gym));
  const seenIds = new Set<number>();

  for (const ev of evals) {
    expect(ev.statut, `${ev.muscle} surcharge directe`).not.toBe('surcharge_directe');
    expect(ev.statut, `${ev.muscle} surcharge effective`).not.toBe('surcharge_effective');
  }

  for (const d of opt.days) {
    expect(d.dureeEstimeeMin, `${d.jour} durée`).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
    for (const ex of d.exercices) {
      expect(seenIds.has(ex.exerciceId), `doublon #${ex.exerciceId} ${ex.nom}`).toBe(false);
      seenIds.add(ex.exerciceId);
      if (ex.categorie === 'Cardio') continue;
      const cat = EXERCICES_BY_ID.get(ex.exerciceId);
      expect(cat, `catalogue #${ex.exerciceId}`).toBeDefined();
      expect(canPerformExerciseInSalle(cat!, allowed), `matériel ${ex.nom}`).toBe(true);
      expect(assessExerciseSafety(cat!, profile.limitations).verdict, `sécurité ${ex.nom}`).toBe(
        'compatible',
      );
    }
  }
}

describe('P2.3b-3c-1 — Calibration des volumes d’épaules en Force / Optimise (5–7 séances)', () => {
  it('1. Force intermédiaire (5, 6 et 7 séances, 45 et 60 min, Full & Home) : 6 séries directes sur 3 jours, dans la cible à 60 min', () => {
    const expectedDaysByFreq: Record<number, string[]> = {
      5: ['Lun', 'Mar', 'Ven'],
      6: ['Lun', 'Mar', 'Jeu'],
      7: ['Lun', 'Mar', 'Ven'],
    };

    for (const freq of [5, 6, 7]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        for (const dur of [45, 60]) {
          const profile = makeProfile({
            niveau: 'intermediaire',
            seancesParSemaine: freq,
            sallePrefereeId: gym.id,
            dureeMaxSeanceMin: dur,
          });
          const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
          assertBaseGuards(opt, evals, profile, gym);

          const sh = evals.find((e) => e.muscle === 'Épaules')!;
          expect(sh.seriesDirectes, `${freq}j ${gym.nom} ${dur}m dir`).toBe(6);
          expect(getMuscleDays(opt, 'Épaules'), `${freq}j ${gym.nom} ${dur}m jours`).toEqual(
            expectedDaysByFreq[freq],
          );
          if (dur === 60 || freq === 6) {
            expect(sh.statut, `${freq}j ${gym.nom} ${dur}m statut`).toBe('dans_cible');
          }
          expect(sh.volumeEffectif).toBeLessThanOrEqual(sh.cible.maxEffectif);
        }
      }
    }
  }, 15000);

  it('2. Force avancé (5, 6 et 7 séances, 45 et 60 min, Full & Home) : 8 séries directes sur 3 jours, dans la cible à 60 min', () => {
    const expectedDaysByFreq: Record<number, string[]> = {
      5: ['Lun', 'Mar', 'Ven'],
      6: ['Lun', 'Mar', 'Jeu'],
      7: ['Lun', 'Mar', 'Ven'],
    };

    for (const freq of [5, 6, 7]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        for (const dur of [45, 60]) {
          const profile = makeProfile({
            niveau: 'avance',
            seancesParSemaine: freq,
            sallePrefereeId: gym.id,
            dureeMaxSeanceMin: dur,
          });
          const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
          assertBaseGuards(opt, evals, profile, gym);

          const sh = evals.find((e) => e.muscle === 'Épaules')!;
          expect(sh.seriesDirectes, `${freq}j ${gym.nom} ${dur}m avancé dir`).toBe(8);
          expect(getMuscleDays(opt, 'Épaules'), `${freq}j ${gym.nom} ${dur}m avancé jours`).toEqual(
            expectedDaysByFreq[freq],
          );
          if (dur === 60) {
            expect(sh.statut, `${freq}j ${gym.nom} 60m avancé statut`).toBe('dans_cible');
          }
          expect(sh.volumeEffectif).toBeLessThanOrEqual(sh.cible.maxEffectif);
        }
      }
    }
  }, 15000);

  it('3. Priorité explicite Épaules (5, 6 et 7 séances Force intermédiaire) : conserve 8 séries sur 3 jours dans la cible', () => {
    for (const freq of [5, 6, 7]) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        const profile = makeProfile({
          niveau: 'intermediaire',
          seancesParSemaine: freq,
          sallePrefereeId: gym.id,
          dureeMaxSeanceMin: 60,
          prioritesMusculaires: ['Épaules'],
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, gym);
        assertBaseGuards(opt, evals, profile, gym);

        const sh = evals.find((e) => e.muscle === 'Épaules')!;
        expect(sh.seriesDirectes, `${freq}j ${gym.nom} prio Épaules dir`).toBe(8);
        expect(getMuscleDays(opt, 'Épaules')).toHaveLength(3);
        expect(sh.seriesDirectes).toBeGreaterThanOrEqual(sh.cible.cibleMin);
        expect(sh.statut, `${freq}j ${gym.nom} prio Épaules statut`).toBe('dans_cible');
      }
    }
  });

  it('4. Priorités Pectoraux et Triceps (5, 6 et 7 séances, intermédiaire & avancé) : aucune surcharge effective sur les épaules (marge conservée à 7j)', () => {
    for (const freq of [5, 6, 7]) {
      for (const prio of ['Pectoraux', 'Triceps']) {
        for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
          const intProfile = makeProfile({
            niveau: 'intermediaire',
            seancesParSemaine: freq,
            sallePrefereeId: gym.id,
            dureeMaxSeanceMin: 60,
            prioritesMusculaires: [prio],
          });
          const intRes = generateOptimiseAndEvaluate(intProfile, gym);
          assertBaseGuards(intRes.opt, intRes.evals, intProfile, gym);
          const intSh = intRes.evals.find((e) => e.muscle === 'Épaules')!;
          expect(intSh.seriesDirectes, `${freq}j ${gym.nom} prio=${prio} int dir`).toBe(6);
          expect(intSh.statut, `${freq}j ${gym.nom} prio=${prio} int statut`).toBe('dans_cible');
          expect(intSh.volumeEffectif, `${freq}j ${gym.nom} prio=${prio} int eff`).toBeLessThan(
            intSh.cible.maxEffectif - 3,
          );
        }

        const avaProfile = makeProfile({
          niveau: 'avance',
          seancesParSemaine: freq,
          sallePrefereeId: FULL_ALL_GYM.id,
          dureeMaxSeanceMin: 60,
          prioritesMusculaires: [prio],
        });
        const avaRes = generateOptimiseAndEvaluate(avaProfile, FULL_ALL_GYM);
        assertBaseGuards(avaRes.opt, avaRes.evals, avaProfile, FULL_ALL_GYM);
        const avaSh = avaRes.evals.find((e) => e.muscle === 'Épaules')!;
        expect(avaSh.seriesDirectes, `${freq}j prio=${prio} avancé dir`).toBe(8);
        expect(avaSh.statut, `${freq}j prio=${prio} avancé statut`).toBe('dans_cible');
        expect(avaSh.volumeEffectif).toBeLessThan(avaSh.cible.maxEffectif - 3);
      }
    }
  }, 15000);

  it('5. Débutant inchangé (4 séries / 2 jours) et poids du corps (0 direct, inatteignabilité signalée)', () => {
    for (const freq of [5, 6, 7]) {
      const debProfile = makeProfile({
        niveau: 'debutant',
        seancesParSemaine: freq,
        sallePrefereeId: FULL_ALL_GYM.id,
        dureeMaxSeanceMin: 60,
      });
      const debRes = generateOptimiseAndEvaluate(debProfile, FULL_ALL_GYM);
      assertBaseGuards(debRes.opt, debRes.evals, debProfile, FULL_ALL_GYM);
      const debSh = debRes.evals.find((e) => e.muscle === 'Épaules')!;
      expect(debSh.seriesDirectes).toBe(4);
      expect(getMuscleDays(debRes.opt, 'Épaules')).toHaveLength(2);
      expect(debSh.statut).toBe('dans_cible');

      const bwProfile = makeProfile({
        niveau: 'intermediaire',
        seancesParSemaine: freq,
        sallePrefereeId: BODYWEIGHT_GYM.id,
        dureeMaxSeanceMin: 60,
      });
      const bwRes = generateOptimiseAndEvaluate(bwProfile, BODYWEIGHT_GYM);
      assertBaseGuards(bwRes.opt, bwRes.evals, bwProfile, BODYWEIGHT_GYM);
      const bwSh = bwRes.evals.find((e) => e.muscle === 'Épaules')!;
      expect(bwSh.cible.atteignableMateriel).toBe(false);
      expect(bwSh.seriesDirectes).toBe(0);
      expect(bwRes.opt.avertissements.some((w) => w.includes('Épaules'))).toBe(true);
    }
  });

  it('6. Non-régression des objectifs non-Force (prise_masse, endurance, perte_graisse) : créneaux d’épaules inchangés', () => {
    const expectedDaysByFreq: Record<number, number> = { 5: 3, 6: 4, 7: 5 };
    const goals: FitnessGoal[] = ['prise_masse', 'endurance', 'perte_graisse'];

    for (const goal of goals) {
      for (const freq of [5, 6, 7]) {
        const profile = makeProfile({
          objectifs: [goal],
          objectifPrincipal: goal,
          seancesParSemaine: freq,
          sallePrefereeId: FULL_ALL_GYM.id,
          dureeMaxSeanceMin: 60,
        });
        const { opt, evals } = generateOptimiseAndEvaluate(profile, FULL_ALL_GYM);
        assertBaseGuards(opt, evals, profile, FULL_ALL_GYM);
        expect(
          getMuscleDays(opt, 'Épaules'),
          `${freq}j ${goal} jours Épaules inchangés`,
        ).toHaveLength(expectedDaysByFreq[freq]);
      }
    }
  }, 15000);
});
