import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  getSalleEffectiveMateriels,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  classifyMovementPattern,
  generateThreeProgrammes,
  getExerciseMovementFamily,
  isCompoundCatalogItem,
} from '../src/services/programGenerator';
import { createDefaultUserProfile } from '../src/services/storage';
import type { Salle, UserPreferences, UserProfile } from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

const REF_HOME_GYM: Salle = {
  id: 101,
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

const LEGACY_HOME_GYM: Salle = {
  id: 102,
  nom: 'HomeGym Legacy',
  materiels: ['Haltères', 'Banc', 'Poulie', 'Poids du corps'],
  typeSalle: 'home_gym',
};

const FULL_GYM: Salle = {
  id: 103,
  nom: 'Salle complète',
  materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
  typeSalle: 'commerciale',
};

const BEGINNER_DUMBBELL_GYM: Salle = {
  id: 104,
  nom: 'Haltères + Banc plat',
  materiels: ['Haltères', 'Banc plat', 'Poids du corps (sol)'],
  typeSalle: 'home_gym',
};

const BARBELL_ONLY_PRESS_GYM: Salle = {
  id: 105,
  nom: 'Barre + Banc + PDC',
  materiels: ['Barre droite', 'Banc plat', 'Poids du corps (sol)'],
  typeSalle: 'home_gym',
};

const BODYWEIGHT_ONLY_GYM: Salle = {
  id: 106,
  nom: 'Poids du corps seul',
  materiels: ['Poids du corps (sol)'],
  typeSalle: 'home_gym',
};

const UNLOADED_MAIN_SLOT_REGRESSIONS = new Set([
  10795, // Standing Single Leg Curl
  11775, // Side Plank Hip Adduction
  11685, // Squat To Overhead Reach
  12368, // Split Squats (bodyweight)
]);

function isHorizontalPress(exerciceId: number): boolean {
  const item = EXERCICES_BY_ID.get(exerciceId);
  if (!item) return false;
  const pattern = classifyMovementPattern(item);
  const family = getExerciseMovementFamily(item, pattern);
  return pattern === 'push_horizontal' && family !== 'pecs_fly';
}

function getTierForOrderCheck(exerciceId: number, categorie: string): number {
  if (categorie === 'Cardio') return 3;
  if (categorie === 'Mollets' || categorie === 'Abdominaux') return 2;
  const item = EXERCICES_BY_ID.get(exerciceId);
  const isMainCompound =
    item !== undefined && isCompoundCatalogItem(item) && categorie !== 'Bras';
  return isMainCompound ? 0 : 1;
}

describe('Lot 8 — P1 : Sélection intelligente et anti-redondance', () => {
  it('sélectionne des ischio-jambiers chargés (RDL / SLDL) sans repli vers Standing Single Leg Curl sur le profil de référence et sa variante legacy', () => {
    for (const gym of [REF_HOME_GYM, LEGACY_HOME_GYM]) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        seancesParSemaine: 4,
        joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
        dureeMaxSeanceMin: 90,
        sallePrefereeId: gym.id,
      };

      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      expect(options).toHaveLength(3);

      for (const opt of options) {
        const hamExercises = opt.days
          .flatMap((d) => d.exercices)
          .filter((ex) => {
            const cat = EXERCICES_BY_ID.get(ex.exerciceId);
            return cat?.muscles.some(
              (m) => m.role === 'principal' && m.muscle === 'Ischio-jambiers',
            );
          });

        expect(hamExercises.length).toBeGreaterThanOrEqual(2);
        for (const h of hamExercises) {
          expect(h.materiel).not.toBe('Poids du corps');
          expect(UNLOADED_MAIN_SLOT_REGRESSIONS.has(h.exerciceId)).toBe(false);
          expect(/romanian deadlift|straight leg deadlift|stiff leg deadlift/i.test(h.nom)).toBe(
            true,
          );
        }
      }
    }
  });

  it('évite les exercices poids du corps sans charge comme mouvements principaux lorsqu’une alternative chargée compatible existe (référence, legacy et débutant)', () => {
    const cases: Array<{ gym: Salle; profile: UserProfile }> = [
      {
        gym: REF_HOME_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: REF_HOME_GYM.id,
        },
      },
      {
        gym: LEGACY_HOME_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: LEGACY_HOME_GYM.id,
        },
      },
      {
        gym: BEGINNER_DUMBBELL_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'debutant',
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          seancesParSemaine: 3,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: BEGINNER_DUMBBELL_GYM.id,
        },
      },
    ];

    for (const { gym, profile } of cases) {
      const allowed = new Set(getSalleEffectiveMateriels(gym));
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

      for (const opt of options) {
        for (const day of opt.days) {
          for (const ex of day.exercices) {
            const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
            expect(canPerformExerciseInSalle(catItem, allowed)).toBe(true);

            if (ex.categorie !== 'Abdominaux' && ex.categorie !== 'Cardio') {
              expect(UNLOADED_MAIN_SLOT_REGRESSIONS.has(ex.exerciceId)).toBe(false);
              expect(/bodyweight standing.*row|reverse push-up/i.test(ex.nom)).toBe(false);
              if (
                ex.categorie === 'Cuisses & Fessiers' ||
                ex.categorie === 'Mollets' ||
                ex.categorie === 'Dos' ||
                ex.categorie === 'Bras'
              ) {
                expect(ex.materiel).not.toBe('Poids du corps');
              }
            }
          }
        }
      }
    }
  });

  it('empêche la sélection de deux développés horizontaux dans une même séance, même entre catégories différentes (Bras vs Pectoraux)', () => {
    const profiles: Array<{ gym: Salle; profile: UserProfile }> = [
      {
        gym: REF_HOME_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: REF_HOME_GYM.id,
        },
      },
      {
        gym: FULL_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'force',
          objectifs: ['force'],
          prioritesMusculaires: ['Bras', 'Pectoraux'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 75,
          sallePrefereeId: FULL_GYM.id,
        },
      },
      {
        gym: BARBELL_ONLY_PRESS_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'force',
          objectifs: ['force'],
          prioritesMusculaires: ['Bras', 'Pectoraux'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: BARBELL_ONLY_PRESS_GYM.id,
        },
      },
    ];

    for (const { gym, profile } of profiles) {
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of options) {
        for (const day of opt.days) {
          const horizontalPresses = day.exercices.filter((ex) =>
            isHorizontalPress(ex.exerciceId),
          );
          expect(horizontalPresses.length).toBeLessThanOrEqual(1);

          // Même si un jour spécialisé Push comporte 2 exercices Pectoraux, aucun exercice Bras ne doit être un développé horizontal
          const armHorizontalPresses = day.exercices.filter(
            (ex) => ex.categorie === 'Bras' && isHorizontalPress(ex.exerciceId),
          );
          expect(armHorizontalPresses).toHaveLength(0);
        }
      }
    }
  });

  it('limite les accumulations injustifiées de variantes de squat et fentes sur la semaine sans interdire la complémentarité bilatéral + unilatéral', () => {
    const profiles: Array<{ gym: Salle; profile: UserProfile; maxWeekly: number }> = [
      {
        gym: REF_HOME_GYM,
        maxWeekly: 2,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: REF_HOME_GYM.id,
        },
      },
      {
        gym: LEGACY_HOME_GYM,
        maxWeekly: 2,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: LEGACY_HOME_GYM.id,
        },
      },
      {
        gym: FULL_GYM,
        maxWeekly: 2,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'force',
          objectifs: ['force'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 75,
          sallePrefereeId: FULL_GYM.id,
        },
      },
      {
        gym: FULL_GYM,
        maxWeekly: 2,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'avance',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 5,
          dureeMaxSeanceMin: 75,
          sallePrefereeId: FULL_GYM.id,
        },
      },
    ];

    for (const { gym, profile, maxWeekly } of profiles) {
      const options = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of options) {
        const squatLungeWeek = opt.days.flatMap((d) =>
          d.exercices.filter((ex) => {
            const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
            const fam = getExerciseMovementFamily(item, classifyMovementPattern(item));
            return fam === 'quad_squat' || fam === 'quad_unilateral';
          }),
        );
        expect(squatLungeWeek.length).toBeLessThanOrEqual(maxWeekly);

        // Préserve l'utilité biomécanique : au moins 1 mouvement Squat/Fente sur le profil de référence
        expect(squatLungeWeek.length).toBeGreaterThanOrEqual(1);

        // Jamais deux squat/lunge dans la même séance jambes quand des alternatives hanches/extension existent
        for (const day of opt.days) {
          const daySquatLunge = day.exercices.filter((ex) => {
            const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
            const fam = getExerciseMovementFamily(item, classifyMovementPattern(item));
            return fam === 'quad_squat' || fam === 'quad_unilateral';
          });
          expect(daySquatLunge.length).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('corrige l’ordre d’exécution de la stratégie Optimisé : mouvements principaux avant isolations et Abdominaux/Mollets jamais avant les mouvements principaux', () => {
    const cases: Array<{ gym: Salle; profile: UserProfile }> = [
      {
        gym: REF_HOME_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: REF_HOME_GYM.id,
        },
      },
      {
        gym: LEGACY_HOME_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'intermediaire',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 4,
          dureeMaxSeanceMin: 90,
          sallePrefereeId: LEGACY_HOME_GYM.id,
        },
      },
      {
        gym: FULL_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'avance',
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          seancesParSemaine: 5,
          dureeMaxSeanceMin: 75,
          sallePrefereeId: FULL_GYM.id,
        },
      },
      {
        gym: BEGINNER_DUMBBELL_GYM,
        profile: {
          ...createDefaultUserProfile(),
          niveau: 'debutant',
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          seancesParSemaine: 3,
          dureeMaxSeanceMin: 60,
          sallePrefereeId: BEGINNER_DUMBBELL_GYM.id,
        },
      },
    ];

    for (const { gym, profile } of cases) {
      const [eq, opt] = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      expect(opt.strategie).toBe('optimise');
      expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);

      for (const day of opt.days) {
        const tiers = day.exercices.map((ex) =>
          getTierForOrderCheck(ex.exerciceId, ex.categorie),
        );
        // L'ordre des tiers doit être strictement croissant ou égal (0: composés principaux -> 1: isolations -> 2: Mollets/Abdos -> 3: Cardio)
        for (let i = 1; i < tiers.length; i++) {
          expect(tiers[i]).toBeGreaterThanOrEqual(tiers[i - 1]);
        }
      }
    }
  });

  it('préserve le fonctionnement complet sur une salle poids du corps uniquement', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'perte_graisse',
      objectifs: ['perte_graisse'],
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 45,
      sallePrefereeId: BODYWEIGHT_ONLY_GYM.id,
    };

    const allowed = new Set(getSalleEffectiveMateriels(BODYWEIGHT_ONLY_GYM));
    const options = generateThreeProgrammes(profile, [BODYWEIGHT_ONLY_GYM], DEFAULT_PREFS);
    expect(options).toHaveLength(3);

    for (const opt of options) {
      expect(opt.days).toHaveLength(3);
      for (const day of opt.days) {
        expect(day.exercices.length).toBeGreaterThanOrEqual(4);
        for (const ex of day.exercices) {
          const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(canPerformExerciseInSalle(item, allowed)).toBe(true);
        }
      }
    }
  });
});
