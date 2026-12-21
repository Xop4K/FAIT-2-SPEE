import { describe, expect, it } from 'vitest';
import {
  EXERCICES_BY_ID,
  isNonStandardCatalogExercise,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  classifyMovementPattern,
  generateThreeProgrammes,
  getExerciseMovementFamily,
} from '../src/services/programGenerator';
import { createDefaultUserProfile } from '../src/services/storage';
import type { Salle, UserPreferences, UserProfile } from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

const FULL_GYM: Salle = {
  id: 201,
  nom: 'Salle complète P1.1',
  materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
  typeSalle: 'commerciale',
};

const LIMITED_HOME_GYM_NO_MACHINES: Salle = {
  id: 202,
  nom: 'HomeGym Haltères + Banc + Sol',
  materiels: ['Haltères', 'Banc plat', 'Poids du corps (sol)'],
  typeSalle: 'home_gym',
};

const REF_HOME_GYM: Salle = {
  id: 203,
  nom: 'HomeGym Référence',
  materiels: [
    'Haltères',
    'Banc plat',
    'Banc incliné',
    'Poulie haute',
    'Poulie basse',
    'Poids du corps (sol)',
  ],
  typeSalle: 'home_gym',
};

function countWeeklySquatLunge(days: ReturnType<typeof generateThreeProgrammes>[number]['days']): number {
  return days
    .flatMap((d) => d.exercices)
    .filter((ex) => {
      const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
      const fam = getExerciseMovementFamily(cat, classifyMovementPattern(cat));
      return fam === 'quad_squat' || fam === 'quad_unilateral';
    }).length;
}

describe('Lot P1.1 — Corrections ciblées de sélection et de taxonomie', () => {
  it('1. Full Body 3 jours, Full Gym, Force : Glute Bridge ne remplace pas un mouvement quadriceps', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 75,
      sallePrefereeId: FULL_GYM.id,
    };

    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    expect(options).toHaveLength(3);

    for (const opt of options) {
      const allLegs = opt.days.flatMap((d) =>
        d.exercices.filter((ex) => ex.categorie === 'Cuisses & Fessiers'),
      );
      expect(allLegs.some((ex) => /glute bridge/i.test(ex.nom))).toBe(false);

      // Sur Équilibré et Objectif, Full C doit sélectionner un vrai quad_dominant plutôt qu'un Glute Bridge
      if (opt.strategie === 'equilibre' || opt.strategie === 'objectif') {
        const quadExercises = allLegs.filter((ex) => {
          const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
          return classifyMovementPattern(item) === 'quad_dominant';
        });
        expect(quadExercises.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('2. Good Morning ne bénéficie plus d’un bonus global prioritaire devant RDL', () => {
    const gyms = [FULL_GYM, REF_HOME_GYM];
    for (const gym of gyms) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'intermediaire',
        objectifPrincipal: 'force',
        objectifs: ['force'],
        seancesParSemaine: 4,
        dureeMaxSeanceMin: 90,
        sallePrefereeId: gym.id,
      };

      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of options) {
        const allEx = opt.days.flatMap((d) => d.exercices);
        expect(allEx.some((ex) => /good morning/i.test(ex.nom))).toBe(false);

        const hamRdl = allEx.filter((ex) =>
          /romanian deadlift|stiff[- ]?leg deadlift|straight[- ]?leg deadlift/i.test(ex.nom),
        );
        expect(hamRdl.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('3. Créneaux ischio-jambiers : les mouvements fessiers ne remplacent pas les exercices ciblant les ischio-jambiers', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      prioritesMusculaires: ['Cuisses & Fessiers'],
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 90,
      sallePrefereeId: FULL_GYM.id,
    };

    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    for (const opt of options) {
      const hamVolume =
        opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Ischio-jambiers')?.seriesDirectes ?? 0;
      const trueHamDirectSets = opt.days
        .flatMap((d) => d.exercices)
        .filter((ex) => {
          const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
          return item.muscles.some(
            (m) => m.role === 'principal' && m.muscle === 'Ischio-jambiers',
          );
        })
        .reduce((sum, ex) => sum + ex.nombreSeries, 0);

      expect(hamVolume).toBeGreaterThanOrEqual(6);
      expect(hamVolume).toBe(trueHamDirectSets);

      // Sur chaque séance comportant un créneau Ischio-jambiers, aucun mouvement uniquement Fessiers ne le remplace
      for (const day of opt.days) {
        if (/\bbas\b/i.test(day.nom)) {
          const dayPrimaryHams = day.exercices.filter((ex) =>
            EXERCICES_BY_ID.get(ex.exerciceId)!.muscles.some(
              (m) => m.role === 'principal' && m.muscle === 'Ischio-jambiers',
            ),
          );
          expect(dayPrimaryHams.length).toBeGreaterThanOrEqual(1);
          for (const h of dayPrimaryHams) {
            expect(/glute bridge|hip thrust|good morning/i.test(h.nom)).toBe(false);
          }
        }
      }
    }
  });

  it('4. Taxonomie Leg Press & priorité jambes / quadriceps en Full Gym : Leg Press reconnu comme Quadriceps principal tout en gardant Fessiers', () => {
    for (const id of [11463, 10739, 11464, 10740, 11425, 12611, 10760, 10743, 10755]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(ex.muscles.some((m) => m.muscle === 'Quadriceps' && m.role === 'principal')).toBe(
        true,
      );
      expect(ex.muscles.some((m) => m.muscle === 'Fessiers')).toBe(true);
      expect(getExerciseMovementFamily(ex, classifyMovementPattern(ex))).toBe('quad_press');
    }

    for (const prio of ['Cuisses & Fessiers', 'Quadriceps']) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        prioritesMusculaires: [prio],
        seancesParSemaine: 4,
        dureeMaxSeanceMin: 90,
        sallePrefereeId: FULL_GYM.id,
      };

      const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
      const obj = options.find((o) => o.strategie === 'objectif')!;

      const quadDirectSets =
        obj.volumeHebdoParMuscle.find((v) => v.muscle === 'Quadriceps')?.seriesDirectes ?? 0;
      const gluteTotal = obj.volumeHebdoParMuscle.find((v) => v.muscle === 'Fessiers');

      expect(quadDirectSets).toBeGreaterThanOrEqual(6);
      expect((gluteTotal?.seriesDirectes ?? 0) + (gluteTotal?.seriesIndirectes ?? 0)).toBeGreaterThan(
        0,
      );

      // Si une presse à cuisses est choisie, elle contribue bien aux Quadriceps directs
      const legPressSelected = obj.days
        .flatMap((d) => d.exercices)
        .filter(
          (ex) =>
            ex.categorie === 'Cuisses & Fessiers' &&
            /leg (?:wide )?press|hack squat/i.test(ex.nom),
        );
      for (const lp of legPressSelected) {
        expect(lp.musclesPrincipaux).toContain('Quadriceps');
      }
    }
  });

  it('5. Barbell Squat (On Knees) (10102) est normalisé hors Quadriceps principal et exclu des sélections composées quadriceps', () => {
    const onKnees = EXERCICES_BY_ID.get(10102)!;
    expect(onKnees).toBeDefined();
    expect(onKnees.muscles.some((m) => m.muscle === 'Quadriceps' && m.role === 'principal')).toBe(
      false,
    );
    expect(onKnees.muscles.some((m) => m.muscle === 'Fessiers' && m.role === 'principal')).toBe(
      true,
    );
    expect(isNonStandardCatalogExercise(onKnees)).toBe(true);
    expect(classifyMovementPattern(onKnees)).not.toBe('quad_dominant');
    expect(getExerciseMovementFamily(onKnees)).not.toBe('quad_squat');

    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      prioritesMusculaires: ['Quadriceps'],
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 75,
      sallePrefereeId: FULL_GYM.id,
    };

    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    for (const opt of options) {
      const ids = opt.days.flatMap((d) => d.exercices.map((e) => e.exerciceId));
      expect(ids).not.toContain(10102);
    }
  });

  it('6. HomeGym limité avec priorité quadriceps/jambes autorise une 3e variante utile sans relever le plafond en Full Gym', () => {
    const homeProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      prioritesMusculaires: ['Quadriceps'],
      seancesParSemaine: 4,
      dureeMaxSeanceMin: 75,
      sallePrefereeId: LIMITED_HOME_GYM_NO_MACHINES.id,
    };

    const homeOpts = generateThreeProgrammes(
      homeProfile,
      [LIMITED_HOME_GYM_NO_MACHINES],
      DEFAULT_PREFS,
    );
    const homeObj = homeOpts.find((o) => o.strategie === 'objectif')!;
    const homeQuadExs = homeObj.days
      .flatMap((d) => d.exercices)
      .filter((ex) => {
        const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
        return classifyMovementPattern(cat) === 'quad_dominant';
      });
    const homeSquatLungeCount = countWeeklySquatLunge(homeObj.days);

    // Sans quad_press / quad_extension disponible, la priorité Quadriceps ajoute une 3e variante distincte
    expect(homeSquatLungeCount).toBe(3);
    expect(new Set(homeQuadExs.map((e) => e.exerciceId)).size).toBe(3);

    // En Full Gym (où Leg Press / Hack Squat / Leg Extension existent), le plafond reste strictement <= 2
    const fullProfile: UserProfile = {
      ...homeProfile,
      sallePrefereeId: FULL_GYM.id,
    };
    const fullOpts = generateThreeProgrammes(fullProfile, [FULL_GYM], DEFAULT_PREFS);
    for (const opt of fullOpts) {
      expect(countWeeklySquatLunge(opt.days)).toBeLessThanOrEqual(2);
    }
  });

  it('7. Profil standard sans priorité jambes : le plafond hebdomadaire squat + fentes reste inchangé (<= 2 jusqu’à 5 séances, <= 3 à 6-7 séances)', () => {
    for (const seances of [3, 4, 5]) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        prioritesMusculaires: [],
        seancesParSemaine: seances,
        dureeMaxSeanceMin: 75,
        sallePrefereeId: LIMITED_HOME_GYM_NO_MACHINES.id,
      };
      const opts = generateThreeProgrammes(
        profile,
        [LIMITED_HOME_GYM_NO_MACHINES],
        DEFAULT_PREFS,
      );
      for (const opt of opts) {
        expect(countWeeklySquatLunge(opt.days)).toBeLessThanOrEqual(2);
      }
    }

    for (const seances of [6, 7]) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'avance',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        prioritesMusculaires: [],
        seancesParSemaine: seances,
        dureeMaxSeanceMin: 75,
        sallePrefereeId: FULL_GYM.id,
      };
      const opts = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
      for (const opt of opts) {
        expect(countWeeklySquatLunge(opt.days)).toBeLessThanOrEqual(3);
      }
    }
  });
});
