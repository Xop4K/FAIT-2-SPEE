import { describe, expect, it } from 'vitest';
import { EXERCICES_BY_ID, EXERCICES_CATALOG } from '../src/data/catalog';
import {
  computeDaysMuscleVolumes,
  generateThreeProgrammes,
  replaceExerciseInGeneratedOption,
  resolveExerciseVolumeContext,
} from '../src/services/programGenerator';
import {
  computeProgrammeListMuscleVolumes,
  computeWeeklyMuscleVolumes,
  resolveIndirectMuscleCoefficient,
} from '../src/services/volumeCalculator';
import type { Programme, Salle, UserPreferences, UserProfile } from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: false,
  objectifHebdo: 0,
};

function findByExactName(name: string) {
  const found = EXERCICES_CATALOG.find((e) => e.nom === name);
  if (!found) {
    throw new Error(`Exercice introuvable dans le catalogue : ${name}`);
  }
  return found;
}

describe('P2.1 — Centralisation du calcul des volumes musculaires', () => {
  it('calcule correctement un exercice mono-articulaire (direct, secondaire modéré, stabilisateur = 0)', () => {
    const hammerCurl = findByExactName('Dumbbell One Arm Standing Hammer Curl');
    const lateralRaise = findByExactName('Dumbbell Lateral Raise');
    const legExtension = findByExactName('Lever Leg Extension');
    const overheadTricep = findByExactName(
      'Dumbbell Seated Reverse Grip One Arm Overhead Tricep Extension',
    );

    const curlVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: hammerCurl.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(curlVols.find((v) => v.muscle === 'Biceps')).toMatchObject({
      series: 4,
      seriesDirectes: 4,
      seriesIndirectes: 0,
      seriesIndirectesPonderees: 0,
    });
    expect(curlVols.find((v) => v.muscle === 'Avant-bras')).toMatchObject({
      seriesDirectes: 0,
      seriesIndirectes: 4,
      seriesIndirectesPonderees: 1, // 4 * 0.25
    });

    const latVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: lateralRaise.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(latVols.find((v) => v.muscle === 'Épaules')?.seriesDirectes).toBe(4);
    expect(latVols.find((v) => v.muscle === 'Trapèzes')?.seriesIndirectesPonderees).toBe(1);

    const extVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: legExtension.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(extVols.find((v) => v.muscle === 'Quadriceps')?.seriesDirectes).toBe(4);
    const hamOnExt = extVols.find((v) => v.muscle === 'Ischio-jambiers');
    if (hamOnExt) {
      expect(hamOnExt.seriesIndirectesPonderees).toBe(0);
    }

    const triVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: overheadTricep.id, nombreSeries: 3 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(triVols.find((v) => v.muscle === 'Triceps')?.seriesDirectes).toBe(3);
    expect(triVols.find((v) => v.muscle === 'Épaules')).toMatchObject({
      seriesDirectes: 0,
      seriesIndirectes: 3,
      seriesIndirectesPonderees: 0, // Épaules isométrique sur isolation triceps = stabilisateur
    });
  });

  it('calcule correctement un exercice polyarticulaire (secondaire significatif 0.5, modéré 0.25, stabilisateur 0)', () => {
    const bench = findByExactName('Dumbbell Bench Press');
    const row = findByExactName('Dumbbell Bent Over Row');
    const squat = findByExactName('Dumbbell Goblet Squat');
    const rdl = findByExactName('Dumbbell Romanian Deadlift');

    const benchVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: bench.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(benchVols.find((v) => v.muscle === 'Pectoraux')?.seriesDirectes).toBe(4);
    expect(benchVols.find((v) => v.muscle === 'Triceps')).toMatchObject({
      seriesIndirectes: 4,
      seriesIndirectesPonderees: 2, // 4 * 0.5
    });
    expect(benchVols.find((v) => v.muscle === 'Épaules')).toMatchObject({
      seriesIndirectes: 4,
      seriesIndirectesPonderees: 1, // 4 * 0.25 (faisceau antérieur uniquement)
    });

    const rowVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: row.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(rowVols.find((v) => v.muscle === 'Dos')?.seriesDirectes).toBe(4);
    expect(rowVols.find((v) => v.muscle === 'Biceps')?.seriesIndirectesPonderees).toBe(2);
    expect(rowVols.find((v) => v.muscle === 'Avant-bras')?.seriesIndirectesPonderees).toBe(1);

    const squatVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: squat.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(squatVols.find((v) => v.muscle === 'Quadriceps')?.seriesDirectes).toBe(4);
    expect(squatVols.find((v) => v.muscle === 'Fessiers')?.seriesIndirectesPonderees).toBe(2);
    const calfOnSquat = squatVols.find((v) => v.muscle === 'Mollets');
    if (calfOnSquat) {
      expect(calfOnSquat.seriesIndirectesPonderees).toBe(0);
    }

    const rdlVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: rdl.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(rdlVols.find((v) => v.muscle === 'Ischio-jambiers')?.seriesDirectes).toBe(4);
    expect(rdlVols.find((v) => v.muscle === 'Fessiers')?.seriesIndirectesPonderees).toBe(2);
    expect(rdlVols.find((v) => v.muscle === 'Lombaires')?.seriesIndirectesPonderees).toBe(1);
  });

  it('laisse les stabilisateurs et les couples ambigus ou non résolus à 0 en pondéré tout en gardant le brut', () => {
    const weightedCrunch = findByExactName('Weighted Crunch');
    const burpee = findByExactName('Dumbbell Burpee');
    const shoulderPress = findByExactName('Dumbbell One Arm Shoulder Press');

    const crunchVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: weightedCrunch.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    for (const v of crunchVols) {
      if (v.muscle !== 'Abdominaux') {
        expect(v.seriesIndirectesPonderees).toBe(0);
      }
    }

    const burpeeVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: burpee.id, nombreSeries: 3 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    for (const v of burpeeVols) {
      if (v.muscle !== 'Cardio') {
        expect(v.seriesIndirectesPonderees).toBe(0);
      }
    }

    // Dos listé en secondaire sur Shoulder Press -> stabilisateur = 0, Triceps = 0.5
    const pressVols = computeWeeklyMuscleVolumes(
      [{ exerciceId: shoulderPress.id, nombreSeries: 4 }],
      { resolveMovement: resolveExerciseVolumeContext },
    );
    expect(pressVols.find((v) => v.muscle === 'Triceps')?.seriesIndirectesPonderees).toBe(2);
    const dosOnPress = pressVols.find((v) => v.muscle === 'Dos');
    if (dosOnPress) {
      expect(dosOnPress.seriesIndirectes).toBe(4);
      expect(dosOnPress.seriesIndirectesPonderees).toBe(0);
    }

    // Sans resolveMovement (données insuffisantes pour pondérer), pondération = 0 par défaut
    const noContextVols = computeWeeklyMuscleVolumes([
      { exerciceId: findByExactName('Dumbbell Bench Press').id, nombreSeries: 3 },
    ]);
    expect(noContextVols.find((v) => v.muscle === 'Pectoraux')?.seriesDirectes).toBe(3);
    expect(noContextVols.find((v) => v.muscle === 'Triceps')).toMatchObject({
      seriesIndirectes: 3,
      seriesIndirectesPonderees: 0,
    });

    // Vérification explicite d'un couple inconnu
    expect(
      resolveIndirectMuscleCoefficient({
        pattern: 'unknown_pattern',
        movementFamily: 'unknown',
        isCompound: true,
        exerciseName: 'Unknown Hybrid',
        primaryMuscles: new Set(['Pectoraux']),
        secondaryMuscle: 'Triceps',
      }),
    ).toBe(0);
  });

  it('agrège plusieurs exercices sur un même muscle et garantit l’absence de double comptage (co-principaux inclus)', () => {
    const bench = findByExactName('Dumbbell Bench Press'); // Pecs[p], Triceps[s:0.5], Épaules[s:0.25]
    const incline = findByExactName('Dumbbell Incline Hammer Press'); // Pecs[p], Épaules[s:0.25], Triceps[s:0.5]
    const pushdown = findByExactName('Cable One Arm Tricep Pushdown'); // Triceps[p], Avant-bras[s:0]
    const shoulderPress = findByExactName('Dumbbell One Arm Shoulder Press'); // Épaules[p], Triceps[s:0.5]

    const vols = computeWeeklyMuscleVolumes(
      [
        { exerciceId: bench.id, nombreSeries: 3 },
        { exerciceId: incline.id, nombreSeries: 4 },
        { exerciceId: pushdown.id, nombreSeries: 3 },
        { exerciceId: shoulderPress.id, nombreSeries: 3 },
      ],
      { resolveMovement: resolveExerciseVolumeContext },
    );

    expect(vols.find((v) => v.muscle === 'Triceps')).toMatchObject({
      series: 3,
      seriesDirectes: 3,
      seriesIndirectes: 10, // 3 + 4 + 3
      seriesIndirectesPonderees: 5, // (3 + 4 + 3) * 0.5
    });

    // Cas synthétique avec muscles co-principaux + secondaire redondant
    const coPrincipalVols = computeWeeklyMuscleVolumes([
      {
        exerciceId: 999991,
        nombreSeries: 4,
        nom: 'Synthetic Co-Principal Squat',
        muscles: [
          { muscle: 'Quadriceps', role: 'principal' },
          { muscle: 'Fessiers', role: 'principal' },
          { muscle: 'Quadriceps', role: 'principal' }, // doublon volontaire
          { muscle: 'Fessiers', role: 'secondaire' }, // déjà principal -> ne doit pas compter en indirect
          { muscle: 'Mollets', role: 'secondaire' },
        ],
        movementContext: {
          pattern: 'quad_dominant',
          movementFamily: 'quad_squat',
          isCompound: true,
        },
      },
    ]);

    expect(coPrincipalVols.find((v) => v.muscle === 'Quadriceps')).toMatchObject({
      series: 4,
      seriesDirectes: 4,
      seriesIndirectes: 0,
      seriesIndirectesPonderees: 0,
    });
    expect(coPrincipalVols.find((v) => v.muscle === 'Fessiers')).toMatchObject({
      series: 4,
      seriesDirectes: 4,
      seriesIndirectes: 0,
      seriesIndirectesPonderees: 0,
    });
    expect(coPrincipalVols.find((v) => v.muscle === 'Mollets')).toMatchObject({
      seriesDirectes: 0,
      seriesIndirectes: 4,
      seriesIndirectesPonderees: 0,
    });
  });

  it('reste compatible avec les anciens programmes enregistrés et les exercices absents du catalogue', () => {
    const bench = findByExactName('Dumbbell Bench Press');
    const row = findByExactName('Dumbbell Bent Over Row');

    const legacyProgrammes: Programme[] = [
      {
        id: 1,
        nom: 'Ancien Programme Split',
        actif: true,
        // joursPlanifies absent volontairement (legacy) -> 1 séance/semaine par défaut
        exercices: [
          { exerciceId: bench.id, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
          { exerciceId: 99999999, ordre: 2, nombreSeries: 3, repetitionsMin: 10, repetitionsMax: 12 }, // ID inconnu
          { exerciceId: row.id, ordre: 3, nombreSeries: 0, repetitionsMin: 8, repetitionsMax: 12 }, // 0 série
        ],
      },
      {
        id: 2,
        nom: 'Programme 2x/sem',
        actif: true,
        joursPlanifies: ['Lun', 'Jeu'],
        exercices: [
          { exerciceId: row.id, ordre: 1, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
        ],
      },
    ];

    const vols = computeProgrammeListMuscleVolumes(legacyProgrammes, {
      resolveMovement: resolveExerciseVolumeContext,
    });

    expect(vols.find((v) => v.muscle === 'Pectoraux')?.seriesDirectes).toBe(4);
    expect(vols.find((v) => v.muscle === 'Dos')?.seriesDirectes).toBe(6); // 3 * 2 jours
    expect(vols.find((v) => v.muscle === 'Biceps')).toMatchObject({
      seriesDirectes: 0,
      seriesIndirectes: 6,
      seriesIndirectesPonderees: 3,
    });
    expect(vols.find((v) => v.muscle === 'Triceps')).toMatchObject({
      seriesDirectes: 0,
      seriesIndirectes: 4,
      seriesIndirectesPonderees: 2,
    });
  });

  it('conserve les 4 séances de référence (exercices, ordre, reps, calibration P2.3a, directs et indirects bruts) et synchronise replaceExerciseInGeneratedOption', () => {
    const refSalle: Salle = {
      id: 1,
      nom: 'HomeGym Ref',
      typeSalle: 'home_gym',
      materiels: [
        'Haltères',
        'Banc inclinable / déclinable',
        'Poulie haute',
        'Poulie basse',
        'Poulie réglable (colonne)',
        'Poids du corps (sol)',
      ],
    };

    const refProfile: UserProfile = {
      age: 28,
      tailleCm: 178,
      poidsKg: 75,
      niveau: 'intermediaire',
      ancienneteMois: 18,
      objectifs: ['prise_masse'],
      objectifPrincipal: 'prise_masse',
      prioritesMusculaires: [],
      seancesParSemaine: 4,
      joursDisponibles: ['Lun', 'Mar', 'Jeu', 'Ven'],
      dureeMaxSeanceMin: 90,
      sallePrefereeId: 1,
      exercicesFavorisIds: [],
      exercicesEvitesIds: [],
      limitations: [],
      organisationPreferee: 'equilibre',
      questionnaireComplete: true,
    };

    const options = generateThreeProgrammes(refProfile, [refSalle], DEFAULT_PREFS);
    expect(options).toHaveLength(3);

    const expectedSignatures: Record<
      string,
      {
        dureeMoyenneMin: number;
        reposSec: number;
        days: Array<{
          jour: string;
          dureeEstimeeMin: number;
          exercices: Array<[number, number, number, number]>;
        }>;
      }
    > = {
      equilibre: {
        dureeMoyenneMin: 44,
        reposSec: 90,
        days: [
          {
            jour: 'Lun',
            dureeEstimeeMin: 49,
            exercices: [
              [10321, 4, 6, 10],
              [10245, 4, 6, 10],
              [10361, 4, 6, 10],
              [10180, 4, 6, 10],
              [11738, 4, 10, 14],
              [10285, 4, 10, 14],
            ],
          },
          {
            jour: 'Mar',
            dureeEstimeeMin: 36,
            exercices: [
              [11760, 4, 6, 10],
              [10434, 4, 6, 10],
              [12808, 4, 6, 10],
              [10727, 4, 10, 14],
              [10832, 4, 10, 14],
            ],
          },
          {
            jour: 'Jeu',
            dureeEstimeeMin: 51,
            exercices: [
              [10293, 3, 6, 10],
              [10289, 4, 6, 10],
              [10198, 3, 6, 10],
              [10192, 4, 10, 14],
              [13234, 4, 10, 14],
              [11669, 4, 10, 14],
              [10207, 4, 10, 14],
            ],
          },
          {
            jour: 'Ven',
            dureeEstimeeMin: 38,
            exercices: [
              [11459, 4, 6, 10],
              [10411, 4, 6, 10],
              [10228, 4, 6, 10],
              [10400, 3, 10, 14],
              [10873, 4, 10, 14],
            ],
          },
        ],
      },
      optimise: {
        dureeMoyenneMin: 39,
        reposSec: 80,
        days: [
          {
            jour: 'Lun',
            dureeEstimeeMin: 43,
            exercices: [
              [10321, 4, 6, 10],
              [10293, 4, 6, 10],
              [10361, 4, 6, 10],
              [10198, 4, 6, 10],
              [11738, 4, 10, 14],
              [10285, 4, 10, 14],
            ],
          },
          {
            jour: 'Mar',
            dureeEstimeeMin: 31,
            exercices: [
              [11760, 4, 6, 10],
              [10434, 4, 6, 10],
              [12808, 4, 6, 10],
              [10727, 4, 10, 14],
              [10832, 3, 10, 14],
            ],
          },
          {
            jour: 'Jeu',
            dureeEstimeeMin: 51,
            exercices: [
              [10239, 3, 6, 10],
              [10289, 4, 6, 10],
              [11331, 3, 6, 10],
              [10323, 4, 10, 14],
              [13234, 4, 10, 14],
              [11669, 4, 10, 14],
              [10338, 4, 6, 10],
              [10873, 3, 10, 14],
            ],
          },
          {
            jour: 'Ven',
            dureeEstimeeMin: 31,
            exercices: [
              [11459, 4, 6, 10],
              [10411, 4, 6, 10],
              [10228, 4, 6, 10],
              [10400, 3, 10, 14],
              [10407, 2, 10, 14],
            ],
          },
        ],
      },
      objectif: {
        dureeMoyenneMin: 43,
        reposSec: 90,
        days: [
          {
            jour: 'Lun',
            dureeEstimeeMin: 45,
            exercices: [
              [11265, 4, 6, 9],
              [10245, 4, 6, 9],
              [10361, 4, 6, 9],
              [10180, 4, 6, 9],
              [11727, 4, 10, 14],
              [11634, 4, 10, 14],
            ],
          },
          {
            jour: 'Mar',
            dureeEstimeeMin: 37,
            exercices: [
              [11760, 4, 6, 9],
              [10434, 4, 6, 9],
              [12808, 4, 6, 9],
              [11376, 4, 10, 14],
              [10223, 4, 10, 14],
            ],
          },
          {
            jour: 'Jeu',
            dureeEstimeeMin: 52,
            exercices: [
              [10193, 3, 6, 9],
              [10289, 4, 6, 9],
              [10198, 3, 6, 9],
              [10323, 4, 10, 14],
              [13234, 4, 10, 14],
              [11669, 4, 10, 14],
              [10207, 4, 10, 14],
            ],
          },
          {
            jour: 'Ven',
            dureeEstimeeMin: 38,
            exercices: [
              [11459, 4, 6, 9],
              [10411, 4, 6, 9],
              [10228, 4, 6, 9],
              [10727, 3, 10, 14],
              [10873, 4, 10, 14],
            ],
          },
        ],
      },
    };

    for (const opt of options) {
      const sig = expectedSignatures[opt.strategie];
      expect(opt.dureeMoyenneMin).toBe(sig.dureeMoyenneMin);
      expect(opt.reposSec).toBe(sig.reposSec);
      expect(opt.days.length).toBe(4);

      opt.days.forEach((d, idx) => {
        const expDay = sig.days[idx];
        expect(d.jour).toBe(expDay.jour);
        expect(d.dureeEstimeeMin).toBe(expDay.dureeEstimeeMin);
        expect(
          d.exercices.map((e) => [
            e.exerciceId,
            e.nombreSeries,
            e.repetitionsMin,
            e.repetitionsMax,
          ]),
        ).toEqual(expDay.exercices);
      });

      // Vérifie que seriesDirectes total = somme des séries prescrites (zéro double comptage)
      const totalDaySets = opt.days.reduce(
        (sum, d) => sum + d.exercices.reduce((s, e) => s + e.nombreSeries, 0),
        0,
      );
      const totalDirectSets = opt.volumeHebdoParMuscle.reduce(
        (sum, v) => sum + v.seriesDirectes,
        0,
      );
      expect(totalDirectSets).toBe(totalDaySets);

      // Cohérence des volumes indirects pondérés : toujours 0 <= pondéré <= brut
      for (const v of opt.volumeHebdoParMuscle) {
        expect(v.series).toBe(v.seriesDirectes);
        expect(v.seriesIndirectesPonderees).toBeGreaterThanOrEqual(0);
        expect(v.seriesIndirectesPonderees).toBeLessThanOrEqual(v.seriesIndirectes);
      }
      expect(opt.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(opt.days));

      // Avant-bras pondéré modéré (<= 0.25 * brut), jamais 0.5x
      const forearms = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Avant-bras');
      if (forearms) {
        expect(forearms.seriesIndirectesPonderees).toBeLessThanOrEqual(
          forearms.seriesIndirectes * 0.25,
        );
      }

      // Triceps et Biceps profitent bien des polyarticulaires haut du corps (0.5x)
      const biceps = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Biceps');
      const triceps = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps');
      expect(biceps?.seriesIndirectesPonderees).toBeGreaterThan(0);
      expect(triceps?.seriesIndirectesPonderees).toBeGreaterThan(0);
    }

    // Vérifie la synchronisation après replaceExerciseInGeneratedOption
    const eq = options[0];
    const targetDay = eq.days[0];
    const oldEx = targetDay.exercices[0];
    const altFly = findByExactName('Cable Cross-Over Variation');
    const updated = replaceExerciseInGeneratedOption(
      eq,
      targetDay.id,
      oldEx.exerciceId,
      altFly,
      [refSalle],
      DEFAULT_PREFS,
    );
    expect(updated.volumeHebdoParMuscle).toEqual(computeDaysMuscleVolumes(updated.days));
    const updatedTriceps = updated.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps');
    const oldTriceps = eq.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps');
    // Remplacer un développé incliné (Triceps 0.5) par un crossover isolation (Triceps 0) doit baisser seriesIndirectesPonderees de oldEx.nombreSeries * 0.5
    expect(updatedTriceps!.seriesIndirectesPonderees).toBe(
      oldTriceps!.seriesIndirectesPonderees - oldEx.nombreSeries * 0.5,
    );
    expect(EXERCICES_BY_ID.get(altFly.id)).toBeDefined();
  });
});
