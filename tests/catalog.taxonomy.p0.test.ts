import { describe, expect, it } from 'vitest';
import rawCatalog from '../src/data/catalogue_full.json';
import {
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  isCompoundExerciseItem,
  resolveCatalogueMediaUrls,
} from '../src/data/catalog';
import {
  classifyMovementPattern,
  generateThreeProgrammes,
  getExerciseMovementFamily,
  isCompoundCatalogItem,
} from '../src/services/programGenerator';
import { createDefaultUserProfile } from '../src/services/storage';
import { estimateWorkoutBreakdown } from '../src/services/workoutAdapter';
import type { Salle, UserPreferences, UserProfile } from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

describe('Lot 8 · P0 — Fiabilité des données catalogue et taxonomie biomécanique', () => {
  it('préserve strictement les 1 324 exercices, leurs IDs et leurs correspondances médias', () => {
    const rawEntries = rawCatalog as Array<{
      id: number;
      n: string;
      im: string;
      gf: string;
    }>;

    expect(EXERCICES_CATALOG).toHaveLength(1324);
    expect(EXERCICES_BY_ID.size).toBe(1324);
    expect(rawEntries).toHaveLength(1324);

    for (const raw of rawEntries) {
      const item = EXERCICES_BY_ID.get(raw.id);
      expect(item).toBeDefined();
      expect(item!.id).toBe(raw.id);
      expect(item!.nom).toBe(raw.n);

      const expectedMedia = resolveCatalogueMediaUrls(raw.im, raw.gf);
      expect(item!.illustration).toBe(expectedMedia.illustration);
      expect(item!.previewImage).toBe(expectedMedia.previewImage);
      expect(item!.fallbackIllustration).toBe(expectedMedia.fallbackIllustration);
      expect(item!.fallbackPreviewImage).toBe(expectedMedia.fallbackPreviewImage);
      expect(item!.illustrationFallbacks).toEqual(expectedMedia.illustrationFallbacks);
      expect(item!.previewFallbacks).toEqual(expectedMedia.previewFallbacks);
    }
  });

  it('empêche les exercices de mollets de créditer artificiellement les ischio-jambiers et les fessiers', () => {
    for (const id of [10400, 11380, 11381, 10088, 11395, 11385]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(ex.muscles.some((m) => m.muscle === 'Mollets' && m.role === 'principal')).toBe(true);
      expect(ex.muscles.some((m) => m.muscle === 'Ischio-jambiers')).toBe(false);
      expect(ex.muscles.some((m) => m.muscle === 'Fessiers')).toBe(false);
      expect(ex.muscles.some((m) => m.muscle === 'Quadriceps')).toBe(false);
      expect(isCompoundExerciseItem(ex)).toBe(false);
    }

    // Exception vérifiée : 11374 Box Jump Down With One Leg Stabilization conserve ses muscles d'atterrissage
    const boxJump = EXERCICES_BY_ID.get(11374)!;
    expect(boxJump.muscles.some((m) => m.muscle === 'Quadriceps')).toBe(true);
  });

  it('empêche les exercices purement abdominaux de créditer artificiellement les quadriceps', () => {
    for (const id of [10873, 10001, 10003, 10474, 10475, 12963]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(ex.muscles.some((m) => m.muscle === 'Abdominaux' && m.role === 'principal')).toBe(true);
      expect(ex.muscles.some((m) => m.muscle === 'Quadriceps')).toBe(false);
    }

    // Exceptions vérifiées sur instructions : fentes / squats classés Abdominaux conservent Quadriceps
    for (const id of [11688, 11687, 13119]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex.muscles.some((m) => m.muscle === 'Quadriceps')).toBe(true);
    }
  });

  it('reconnaît Straight Arm Pulldown et Cable Incline Pushdown comme isolation bras tendus et non tirage vertical polyarticulaire', () => {
    for (const id of [10238, 10237, 10199, 10172]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(isCompoundExerciseItem(ex)).toBe(false);
      expect(isCompoundCatalogItem(ex)).toBe(false);

      const pattern = classifyMovementPattern(ex);
      expect(pattern).toBe('back_pullover');
      expect(pattern).not.toBe('pull_vertical');
      expect(pattern).not.toBe('pull_horizontal');
      expect(getExerciseMovementFamily(ex, pattern)).toBe('back_straight_arm');
      expect(ex.muscles.some((m) => m.muscle === 'Biceps')).toBe(false);
    }

    // Un vrai Cable Lat Pulldown reste bien tirage vertical polyarticulaire
    const latPulldown = EXERCICES_BY_ID.get(10198)!;
    expect(isCompoundCatalogItem(latPulldown)).toBe(true);
    expect(classifyMovementPattern(latPulldown)).toBe('pull_vertical');
  });

  it('reconnaît les développés classés Bras comme poussée horizontale lorsqu’ils correspondent à ce geste', () => {
    for (const id of [11743, 11619, 10352, 11623, 10030, 10660, 10259, 10283]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(classifyMovementPattern(ex)).toBe('push_horizontal');
      expect(isCompoundCatalogItem(ex)).toBe(true);
    }

    // Handstand Push-Up est reconnu comme poussée verticale
    const hspu = EXERCICES_BY_ID.get(10471)!;
    expect(classifyMovementPattern(hspu)).toBe('push_vertical');
    expect(isCompoundCatalogItem(hspu)).toBe(true);

    // Les vraies isolations triceps restent 'triceps' et non-composées
    for (const id of [10035, 10201, 10194, 10200]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(classifyMovementPattern(ex)).toBe('triceps');
      expect(isCompoundCatalogItem(ex)).toBe(false);
    }

    // Barbell JM Bench Press reste orienté triceps mais conserve son statut composé barre
    const jmPress = EXERCICES_BY_ID.get(10052)!;
    expect(classifyMovementPattern(jmPress)).toBe('triceps');
    expect(isCompoundCatalogItem(jmPress)).toBe(true);
  });

  it('reconnaît les Romanian Deadlifts et Stiff-Leg Deadlifts comme mouvements principaux pertinents pour les ischio-jambiers', () => {
    for (const id of [11459, 10085, 10432, 10434, 11009, 11023, 10115, 10116]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(ex).toBeDefined();
      expect(ex.muscles.some((m) => m.muscle === 'Ischio-jambiers' && m.role === 'principal')).toBe(true);
      expect(classifyMovementPattern(ex)).toBe('hinge_posterior');
      expect(getExerciseMovementFamily(ex, 'hinge_posterior')).toBe('post_deadlift_hinge');
      expect(isCompoundCatalogItem(ex)).toBe(true);
    }

    // Hip Thrust reste principalement Fessiers (ne mélange pas fessiers et ischios)
    const hipThrust = EXERCICES_BY_ID.get(11409)!; // Barbell Glute Bridge
    expect(hipThrust.muscles.some((m) => m.muscle === 'Fessiers' && m.role === 'principal')).toBe(true);
    expect(hipThrust.muscles.some((m) => m.muscle === 'Ischio-jambiers' && m.role === 'principal')).toBe(false);
  });

  it('distingue les extensions triceps au-dessus de la tête des pushdowns, y compris avec corde', () => {
    for (const id of [10194, 11724, 11725]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(classifyMovementPattern(ex)).toBe('triceps');
      expect(getExerciseMovementFamily(ex, 'triceps')).toBe('triceps_overhead');
    }

    for (const id of [10200, 10201, 10241, 11723]) {
      const ex = EXERCICES_BY_ID.get(id)!;
      expect(classifyMovementPattern(ex)).toBe('triceps');
      expect(getExerciseMovementFamily(ex, 'triceps')).toBe('triceps_pushdown');
    }

    const lyingFloorRope = EXERCICES_BY_ID.get(11726)!;
    expect(getExerciseMovementFamily(lyingFloorRope, 'triceps')).toBe('triceps_lying_press');
  });

  it('ne classe pas Farmers Walk comme squat ni quad_dominant', () => {
    const farmersWalk = EXERCICES_BY_ID.get(12133)!;
    expect(farmersWalk).toBeDefined();
    const pattern = classifyMovementPattern(farmersWalk);
    const family = getExerciseMovementFamily(farmersWalk, pattern);

    expect(pattern).toBe('loaded_carry');
    expect(pattern).not.toBe('quad_dominant');
    expect(family).not.toBe('quad_squat');
  });

  it('maintient la synchronisation composé/isolation entre programGenerator et workoutAdapter', () => {
    // 11385 Lever Seated Squat Calf Raise = isolation mollets (4s compoundExtra ne doit PAS être appliqué)
    // vs 11760 Dumbbell Goblet Squat = composé quadriceps (+4s compoundExtra appliqué)
    const calfOnLegPress = EXERCICES_BY_ID.get(11385)!;
    const gobletSquat = EXERCICES_BY_ID.get(11760)!;

    expect(isCompoundCatalogItem(calfOnLegPress)).toBe(false);
    expect(isCompoundCatalogItem(gobletSquat)).toBe(true);

    const calfBreakdown = estimateWorkoutBreakdown([
      {
        exerciceId: calfOnLegPress.id,
        nom: calfOnLegPress.nom,
        materiel: calfOnLegPress.materiel,
        ordre: 1,
        nombreSeries: 1,
        repetitionsMin: 10,
        repetitionsMax: 10,
        muscles: calfOnLegPress.muscles,
      },
    ], 90);
    // 10 reps * 3s = 30s (sans +4s compoundExtra)
    expect(calfBreakdown.workSec).toBe(30);

    const squatBreakdown = estimateWorkoutBreakdown([
      {
        exerciceId: gobletSquat.id,
        nom: gobletSquat.nom,
        materiel: gobletSquat.materiel,
        ordre: 1,
        nombreSeries: 1,
        repetitionsMin: 10,
        repetitionsMax: 10,
        muscles: gobletSquat.muscles,
      },
    ], 90);
    // 10 reps * 3s + 4s = 34s (avec +4s compoundExtra)
    expect(squatBreakdown.workSec).toBe(34);
  });

  it('reflète le nettoyage des faux muscles secondaires dans le volume hebdomadaire généré', () => {
    const salle: Salle = {
      id: 10,
      nom: 'HomeGym Ref',
      materiels: [
        'Haltères',
        'Banc plat',
        'Banc inclinable / déclinable',
        'Poulie haute',
        'Poulie basse',
        'Poids du corps (sol)',
      ],
    };
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      seancesParSemaine: 4,
      joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
      dureeMaxSeanceMin: 90,
      sallePrefereeId: salle.id,
    };

    const opts = generateThreeProgrammes(profile, [salle], DEFAULT_PREFS);
    for (const opt of opts) {
      const allEx = opt.days.flatMap((d) => d.exercices);
      // Vérifie qu'aucun exercice de Mollets ni d'Abdominaux pur n'ajoute de séries indirectes erronées
      let expectedQuadIndirect = 0;
      let expectedHamIndirect = 0;
      for (const pe of allEx) {
        const cat = EXERCICES_BY_ID.get(pe.exerciceId)!;
        if (cat.muscles.some((m) => m.muscle === 'Quadriceps' && m.role === 'secondaire')) {
          expectedQuadIndirect += pe.nombreSeries;
        }
        if (cat.muscles.some((m) => m.muscle === 'Ischio-jambiers' && m.role === 'secondaire')) {
          expectedHamIndirect += pe.nombreSeries;
        }
      }
      const quadVol = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Quadriceps')?.seriesIndirectes ?? 0;
      const hamVol = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Ischio-jambiers')?.seriesIndirectes ?? 0;
      expect(quadVol).toBe(expectedQuadIndirect);
      expect(hamVol).toBe(expectedHamIndirect);
    }
  });
});
