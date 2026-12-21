import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_CATALOG,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import { generateThreeProgrammes } from '../src/services/programGenerator';
import type { MuscleVolumeSummary } from '../src/services/volumeCalculator';
import {
  BASE_WEEKLY_TARGETS_4D_MASS_INTER,
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
  FREQUENCY_VOLUME_MULTIPLIER,
  normalizePriorityMusclesForTargets,
  TRACKED_PRIMARY_MUSCLES,
} from '../src/services/volumeTargets';
import type {
  FitnessGoal,
  FitnessLevel,
  Salle,
  UserPreferences,
  UserProfile,
} from '../src/types/workout';

const ALL_LEVELS: FitnessLevel[] = ['debutant', 'intermediaire', 'avance'];
const ALL_GOALS: FitnessGoal[] = [
  'prise_masse',
  'force',
  'perte_graisse',
  'remise_en_forme',
  'endurance',
];
const ALL_FREQUENCIES = [2, 3, 4, 5, 6, 7];

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    age: 28,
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

describe('P2.2 — Référentiel des cibles de volume hebdomadaire', () => {
  it('respecte les bornes mathématiques sur toutes les combinaisons niveau × objectif × fréquence (2 à 7)', () => {
    for (const niveau of ALL_LEVELS) {
      for (const objectifPrincipal of ALL_GOALS) {
        for (const seancesParSemaine of ALL_FREQUENCIES) {
          const plan = computeWeeklyVolumeTargets(
            makeProfile({
              niveau,
              objectifPrincipal,
              objectifs: [objectifPrincipal],
              seancesParSemaine,
            }),
          );

          expect(plan.frequence).toBe(seancesParSemaine);

          for (const target of Object.values(plan.ciblesParMuscle)) {
            expect(target.minDirect).toBeGreaterThanOrEqual(0);
            expect(target.cibleMin).toBeGreaterThanOrEqual(target.minDirect);
            expect(target.cibleRecommandee).toBeGreaterThanOrEqual(target.cibleMin);
            expect(target.cibleRecommandee).toBeLessThanOrEqual(target.cibleMax);
            expect(target.cibleMax).toBeGreaterThanOrEqual(target.cibleMin);
            expect(target.maxDirect).toBeGreaterThanOrEqual(target.cibleMax);
            expect(target.maxEffectif).toBeGreaterThan(0);
          }

          expect(plan.volumeTotalCibleMin).toBeGreaterThan(0);
          expect(plan.volumeTotalCibleRecommande).toBeGreaterThanOrEqual(plan.volumeTotalCibleMin);
          expect(plan.volumeTotalCibleRecommande).toBeLessThanOrEqual(plan.volumeTotalCibleMax);
        }
      }
    }
  });

  it('module correctement par niveau et stabilise la fréquence sur 4–7 séances sans inflation mécanique', () => {
    for (const goal of ALL_GOALS) {
      const deb = computeWeeklyVolumeTargets(
        makeProfile({ niveau: 'debutant', objectifPrincipal: goal, seancesParSemaine: 4 }),
      );
      const inter = computeWeeklyVolumeTargets(
        makeProfile({ niveau: 'intermediaire', objectifPrincipal: goal, seancesParSemaine: 4 }),
      );
      const ava = computeWeeklyVolumeTargets(
        makeProfile({ niveau: 'avance', objectifPrincipal: goal, seancesParSemaine: 4 }),
      );

      for (const muscle of TRACKED_PRIMARY_MUSCLES) {
        expect(deb.ciblesParMuscle[muscle].cibleMin).toBeLessThanOrEqual(
          inter.ciblesParMuscle[muscle].cibleMin,
        );
        expect(inter.ciblesParMuscle[muscle].cibleMax).toBeLessThanOrEqual(
          ava.ciblesParMuscle[muscle].cibleMax,
        );
      }
    }

    // Sur 2..7 séances : montée bornée 2->3->4 puis plateau sur 4..7 (pas d'inflation linéaire)
    expect(FREQUENCY_VOLUME_MULTIPLIER[5].target).toBe(1.0);
    expect(FREQUENCY_VOLUME_MULTIPLIER[7].target).toBe(1.0);

    const byFreq = ALL_FREQUENCIES.map((f) =>
      computeWeeklyVolumeTargets(makeProfile({ seancesParSemaine: f })),
    );
    const totalByFreq = Object.fromEntries(
      byFreq.map((p) => [p.frequence, p.volumeTotalCibleMax]),
    );
    expect(totalByFreq[2]).toBeLessThan(totalByFreq[3]);
    expect(totalByFreq[3]).toBeLessThan(totalByFreq[4]);
    expect(totalByFreq[5]).toBe(totalByFreq[4]);
    expect(totalByFreq[7]).toBe(totalByFreq[4]);
    // 6j (+5% arrondi par muscle) reste plafonné sous +8% du total 4j
    expect(totalByFreq[6]).toBeLessThanOrEqual(Math.ceil(totalByFreq[4] * 1.08));
  });

  it('normalise P1/P2/P3 sans doublons et supporte les priorités groupées et individuelles (Ischio-jambiers, Fessiers, etc.)', () => {
    // 1. Déduplication Bras + Biceps : Biceps/Triceps restent rang 1, Pectoraux devient rang 2
    const norm1 = normalizePriorityMusclesForTargets(['Bras', 'Biceps', 'Pectoraux']);
    expect(norm1).toEqual([
      { muscle: 'Biceps', rank: 1, source: 'Bras' },
      { muscle: 'Triceps', rank: 1, source: 'Bras' },
      { muscle: 'Pectoraux', rank: 2, source: 'Pectoraux' },
    ]);

    // 2. Biceps puis Bras : Biceps reste rang 1, Triceps prend rang 2 sans doublon
    const norm2 = normalizePriorityMusclesForTargets(['Biceps', 'Bras']);
    expect(norm2).toEqual([
      { muscle: 'Biceps', rank: 1, source: 'Biceps' },
      { muscle: 'Triceps', rank: 2, source: 'Bras' },
    ]);

    // 3. Cuisses & Fessiers + Quadriceps + Ischio-jambiers : aucune double pondération
    const norm3 = normalizePriorityMusclesForTargets([
      'Cuisses & Fessiers',
      'Quadriceps',
      'Ischio-jambiers',
      'Dos',
    ]);
    expect(norm3).toEqual([
      { muscle: 'Quadriceps', rank: 1, source: 'Cuisses & Fessiers' },
      { muscle: 'Ischio-jambiers', rank: 1, source: 'Cuisses & Fessiers' },
      { muscle: 'Fessiers', rank: 1, source: 'Cuisses & Fessiers' },
      { muscle: 'Dos', rank: 2, source: 'Dos' },
    ]);

    // 4. Ordre P1 > P2 > P3 sur des muscles de même base (Quadriceps, Pectoraux)
    const p1Quad = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Quadriceps', 'Pectoraux', 'Dos'] }),
    );
    const p2Pecs = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Dos', 'Pectoraux', 'Quadriceps'] }),
    );
    const noPrio = computeWeeklyVolumeTargets(makeProfile({ prioritesMusculaires: [] }));

    expect(p1Quad.ciblesParMuscle['Quadriceps'].prioriteRang).toBe(1);
    expect(p1Quad.ciblesParMuscle['Pectoraux'].prioriteRang).toBe(2);
    expect(p1Quad.ciblesParMuscle['Dos'].prioriteRang).toBe(3);

    expect(p1Quad.ciblesParMuscle['Quadriceps'].cibleMax).toBeGreaterThan(
      p2Pecs.ciblesParMuscle['Quadriceps'].cibleMax,
    );
    expect(p2Pecs.ciblesParMuscle['Quadriceps'].cibleMax).toBeGreaterThan(
      noPrio.ciblesParMuscle['Quadriceps'].cibleMax,
    );
    // maxEffectif reste indépendant du passage de maxDirect à prioMax
    expect(p1Quad.ciblesParMuscle['Quadriceps'].maxDirect).toBe(
      BASE_WEEKLY_TARGETS_4D_MASS_INTER['Quadriceps'].prioMax,
    );
    expect(p1Quad.ciblesParMuscle['Quadriceps'].maxEffectif).toBe(
      noPrio.ciblesParMuscle['Quadriceps'].maxEffectif,
    );

    // 5. Priorités individuelles Ischio-jambiers et Fessiers prises en charge isolément
    const prioIschio = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Ischio-jambiers'] }),
    );
    expect(prioIschio.ciblesParMuscle['Ischio-jambiers'].prioriteRang).toBe(1);
    expect(prioIschio.ciblesParMuscle['Ischio-jambiers'].cibleMin).toBeGreaterThan(
      noPrio.ciblesParMuscle['Ischio-jambiers'].cibleMin,
    );
    expect(prioIschio.ciblesParMuscle['Quadriceps'].prioriteRang).toBe(0);
    expect(prioIschio.ciblesParMuscle['Fessiers'].prioriteRang).toBe(0);

    const prioFessiers = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Fessiers'] }),
    );
    expect(prioFessiers.ciblesParMuscle['Fessiers'].prioriteRang).toBe(1);
    expect(prioFessiers.ciblesParMuscle['Fessiers'].cibleMin).toBeGreaterThan(
      noPrio.ciblesParMuscle['Fessiers'].cibleMin,
    );
    expect(prioFessiers.ciblesParMuscle['Quadriceps'].prioriteRang).toBe(0);

    // 6. Priorité individuelle Triceps uniquement
    const prioTriceps = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Triceps'] }),
    );
    expect(prioTriceps.ciblesParMuscle['Triceps'].prioriteRang).toBe(1);
    expect(prioTriceps.ciblesParMuscle['Biceps'].prioriteRang).toBe(0);
  });

  it('conserve les cibles théoriques et signale atteignableMateriel: false sur les muscles inaccessibles', () => {
    const bwOnlySet = new Set(['Poids du corps (sol)']);
    const bwPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, bwOnlySet));
    const fullGymSet = new Set(SALLE_ALL_EQUIPMENT_NAMES);
    const fullPool = EXERCICES_CATALOG.filter((ex) => canPerformExerciseInSalle(ex, fullGymSet));

    const bwProfile = makeProfile({
      objectifPrincipal: 'perte_graisse',
      objectifs: ['perte_graisse'],
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 60,
    });

    const bwTargets = computeWeeklyVolumeTargets(bwProfile, bwPool);
    const fullTargets = computeWeeklyVolumeTargets(bwProfile, fullPool);

    // Épaules n'a aucun exercice principal de musculation en Poids du corps (sol) seul
    expect(bwTargets.ciblesParMuscle['Épaules'].atteignableMateriel).toBe(false);
    expect(bwTargets.ciblesParMuscle['Épaules'].raisonContrainte).toBeTruthy();

    // Les bornes théoriques ne doivent PAS être abaissées artificiellement
    expect(bwTargets.ciblesParMuscle['Épaules'].minDirect).toBe(
      fullTargets.ciblesParMuscle['Épaules'].minDirect,
    );
    expect(bwTargets.ciblesParMuscle['Épaules'].cibleMin).toBe(
      fullTargets.ciblesParMuscle['Épaules'].cibleMin,
    );
    expect(bwTargets.ciblesParMuscle['Épaules'].cibleMax).toBe(
      fullTargets.ciblesParMuscle['Épaules'].cibleMax,
    );
    expect(bwTargets.ciblesParMuscle['Épaules'].maxDirect).toBe(
      fullTargets.ciblesParMuscle['Épaules'].maxDirect,
    );

    // L'évaluation conserve le groupe inaccessible même absent du summary réalisé
    const evals = evaluateWeeklyMuscleVolumes([], bwTargets);
    const shoulderEval = evals.find((e) => e.muscle === 'Épaules');
    expect(shoulderEval).toBeDefined();
    expect(shoulderEval?.atteignableMateriel).toBe(false);
    expect(shoulderEval?.statut).toBe('inatteignable_materiel');
    expect(shoulderEval?.raisonContrainte).toBeTruthy();
  });

  it('active l’amortisseur global à >= 2 priorités ou dureeMax <= 45 min sans déclencher sur doublon dédupliqué', () => {
    const base = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Pectoraux'], dureeMaxSeanceMin: 75 }),
    );
    expect(base.amortisseurActif).toBe(false);

    // Doublon Bras + Biceps -> une seule priorité source effective -> pas d'amortisseur
    const dedupSingle = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Bras', 'Biceps'], dureeMaxSeanceMin: 75 }),
    );
    expect(dedupSingle.amortisseurActif).toBe(false);

    // >= 2 priorités distinctes -> amortisseur actif sur les non-prioritaires
    const twoPrios = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: ['Pectoraux', 'Dos'], dureeMaxSeanceMin: 75 }),
    );
    expect(twoPrios.amortisseurActif).toBe(true);
    expect(twoPrios.ciblesParMuscle['Pectoraux'].amortiParEnveloppe).toBe(false);
    expect(twoPrios.ciblesParMuscle['Dos'].amortiParEnveloppe).toBe(false);
    expect(twoPrios.ciblesParMuscle['Quadriceps'].amortiParEnveloppe).toBe(true);
    expect(twoPrios.ciblesParMuscle['Quadriceps'].cibleRecommandee).toBe(
      twoPrios.ciblesParMuscle['Quadriceps'].cibleMin,
    );
    expect(twoPrios.ciblesParMuscle['Quadriceps'].cibleMax).toBeLessThan(
      base.ciblesParMuscle['Quadriceps'].cibleMax,
    );

    // Durée courte <= 45 min -> amortisseur actif même sans priorité
    const shortSession = computeWeeklyVolumeTargets(
      makeProfile({ prioritesMusculaires: [], dureeMaxSeanceMin: 45 }),
    );
    expect(shortSession.amortisseurActif).toBe(true);
    expect(shortSession.ciblesParMuscle['Pectoraux'].amortiParEnveloppe).toBe(true);
    expect(shortSession.ciblesParMuscle['Pectoraux'].cibleRecommandee).toBe(
      shortSession.ciblesParMuscle['Pectoraux'].cibleMin,
    );
  });

  it('distingue strictement direct, indirect brut et indirect pondéré lors de l’évaluation', () => {
    const targets = computeWeeklyVolumeTargets(makeProfile());

    const summaries: MuscleVolumeSummary[] = [
      // Mollets : 0 direct, 15 indirects bruts, 0 pondéré -> déficit critique (brut jamais compté)
      {
        muscle: 'Mollets',
        series: 0,
        seriesDirectes: 0,
        seriesIndirectes: 15,
        seriesIndirectesPonderees: 0,
      },
      // Biceps : 2 directs (< min 4), 10 indirects bruts, 5 pondérés -> volumeEffectif 7 >= 4 -> couvert indirectement
      {
        muscle: 'Biceps',
        series: 2,
        seriesDirectes: 2,
        seriesIndirectes: 10,
        seriesIndirectesPonderees: 5,
      },
      // Épaules : 15 directs (<= max 16), 24 indirects bruts, 6 pondérés -> volumeEffectif 21 > maxEffectif 20 -> surcharge effective
      {
        muscle: 'Épaules',
        series: 15,
        seriesDirectes: 15,
        seriesIndirectes: 24,
        seriesIndirectesPonderees: 6,
      },
      // Pectoraux : 12 directs dans [10..14]
      {
        muscle: 'Pectoraux',
        series: 12,
        seriesDirectes: 12,
        seriesIndirectes: 0,
        seriesIndirectesPonderees: 0,
      },
      // Dos : 21 directs > maxDirect 20 -> surcharge directe
      {
        muscle: 'Dos',
        series: 21,
        seriesDirectes: 21,
        seriesIndirectes: 0,
        seriesIndirectesPonderees: 0,
      },
    ];

    const evals = evaluateWeeklyMuscleVolumes(summaries, targets);
    const byMuscle = new Map(evals.map((e) => [e.muscle, e]));

    expect(byMuscle.get('Mollets')?.statut).toBe('deficit_critique');
    expect(byMuscle.get('Mollets')?.volumeEffectif).toBe(0);

    expect(byMuscle.get('Biceps')?.statut).toBe('couvert_indirectement');
    expect(byMuscle.get('Biceps')?.volumeEffectif).toBe(7);

    expect(byMuscle.get('Épaules')?.statut).toBe('surcharge_effective');
    expect(byMuscle.get('Épaules')?.volumeEffectif).toBe(21);

    expect(byMuscle.get('Pectoraux')?.statut).toBe('dans_cible');
    expect(byMuscle.get('Pectoraux')?.ecartCibleMin).toBe(2);

    expect(byMuscle.get('Dos')?.statut).toBe('surcharge_directe');
  });

  it('valide les 8 profils de simulation du rapport et vérifie que la génération actuelle reste inchangée', () => {
    const fullGym: Salle = {
      id: 1,
      nom: 'Salle complète',
      typeSalle: 'commerciale',
      materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
    };
    const bwOnly: Salle = {
      id: 2,
      nom: 'Poids du corps',
      typeSalle: 'home_gym',
      materiels: ['Poids du corps (sol)'],
    };
    const fullPool = EXERCICES_CATALOG.filter((ex) =>
      canPerformExerciseInSalle(ex, new Set(fullGym.materiels)),
    );
    const bwPool = EXERCICES_CATALOG.filter((ex) =>
      canPerformExerciseInSalle(ex, new Set(bwOnly.materiels)),
    );

    // 1. Débutant, 3 séances, prise de masse
    const sim1 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'debutant',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 3,
        dureeMaxSeanceMin: 60,
      }),
      fullPool,
    );
    expect(sim1.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 4,
      cibleMin: 6,
      cibleMax: 8,
      maxDirect: 10,
    });
    expect(sim1.ciblesParMuscle['Dos']).toMatchObject({
      minDirect: 4,
      cibleMin: 7,
      cibleMax: 9,
      maxDirect: 11,
    });

    // 2. Intermédiaire, 4 séances, prise de masse (référence)
    const sim2 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 4,
        dureeMaxSeanceMin: 75,
      }),
      fullPool,
    );
    expect(sim2.ciblesParMuscle['Dos']).toMatchObject({
      minDirect: 8,
      cibleMin: 12,
      cibleMax: 16,
      maxDirect: 20,
      maxEffectif: 24,
    });
    expect(sim2.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 6,
      cibleMin: 10,
      cibleMax: 14,
      maxDirect: 18,
      maxEffectif: 22,
    });
    expect(sim2.ciblesParMuscle['Ischio-jambiers']).toMatchObject({
      minDirect: 6,
      cibleMin: 8,
      cibleMax: 12,
      maxDirect: 16,
    });
    expect(sim2.volumeTotalCibleMin).toBe(78);
    expect(sim2.volumeTotalCibleMax).toBe(115);

    // 3. Avancé, 5 séances, prise de masse
    const sim3 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'avance',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 5,
        dureeMaxSeanceMin: 75,
      }),
      fullPool,
    );
    expect(sim3.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 8,
      cibleMin: 13,
      cibleMax: 18,
      maxDirect: 21,
      maxEffectif: 25,
    });
    expect(sim3.ciblesParMuscle['Dos']).toMatchObject({
      minDirect: 10,
      cibleMin: 15,
      cibleMax: 20,
      maxDirect: 23,
      maxEffectif: 28,
    });

    // 4. Intermédiaire, 3 séances, force
    const sim4 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'force',
        seancesParSemaine: 3,
        dureeMaxSeanceMin: 75,
      }),
      fullPool,
    );
    expect(sim4.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 4,
      cibleMin: 6,
      cibleMax: 9,
      maxDirect: 12,
    });
    expect(sim4.ciblesParMuscle['Biceps'].cibleMax).toBeLessThan(
      sim2.ciblesParMuscle['Biceps'].cibleMax,
    );

    // 5. Intermédiaire, 3 séances, perte de graisse, poids du corps uniquement
    const sim5 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'perte_graisse',
        seancesParSemaine: 3,
        dureeMaxSeanceMin: 45,
      }),
      bwPool,
    );
    expect(sim5.amortisseurActif).toBe(true);
    expect(sim5.ciblesParMuscle['Épaules'].atteignableMateriel).toBe(false);
    expect(sim5.ciblesParMuscle['Épaules'].cibleMin).toBe(5);
    expect(sim5.ciblesParMuscle['Pectoraux'].atteignableMateriel).toBe(true);

    // 6. Intermédiaire, 4 séances, priorité quadriceps
    const sim6 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 4,
        prioritesMusculaires: ['Quadriceps'],
      }),
      fullPool,
    );
    expect(sim6.ciblesParMuscle['Quadriceps']).toMatchObject({
      minDirect: 8,
      cibleMin: 13,
      cibleMax: 18,
      maxDirect: 20,
      prioriteRang: 1,
    });

    // 7. Intermédiaire, 4 séances, priorité pectoraux
    const sim7 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'prise_masse',
        seancesParSemaine: 4,
        prioritesMusculaires: ['Pectoraux'],
      }),
      fullPool,
    );
    expect(sim7.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 8,
      cibleMin: 13,
      cibleMax: 18,
      maxDirect: 20,
      prioriteRang: 1,
    });

    // 8. Intermédiaire, 2 séances, remise en forme
    const sim8 = computeWeeklyVolumeTargets(
      makeProfile({
        niveau: 'intermediaire',
        objectifPrincipal: 'remise_en_forme',
        seancesParSemaine: 2,
        dureeMaxSeanceMin: 60,
      }),
      fullPool,
    );
    expect(sim8.ciblesParMuscle['Pectoraux']).toMatchObject({
      minDirect: 4,
      cibleMin: 5,
      cibleMax: 6,
      maxDirect: 9,
    });
    expect(sim8.ciblesParMuscle['Mollets']).toMatchObject({
      minDirect: 3,
      cibleMin: 3,
      cibleMax: 4,
      maxDirect: 7,
    });

    // Évaluation sur génération actuelle (sans aucune modification de la génération en P2.2)
    const prefs: UserPreferences = {
      dureeReposDefaut: 90,
      sonFinRepos: false,
      objectifHebdo: 0,
    };
    const bwOptions = generateThreeProgrammes(
      makeProfile({
        objectifPrincipal: 'perte_graisse',
        objectifs: ['perte_graisse'],
        seancesParSemaine: 3,
        joursDisponibles: ['Lun', 'Mer', 'Ven'],
        dureeMaxSeanceMin: 45,
        sallePrefereeId: 2,
      }),
      [bwOnly],
      prefs,
    );
    const bwEval = evaluateWeeklyMuscleVolumes(bwOptions[0].volumeHebdoParMuscle, sim5);
    const shoulderBw = bwEval.find((e) => e.muscle === 'Épaules');
    expect(shoulderBw?.seriesDirectes).toBe(0);
    expect(shoulderBw?.atteignableMateriel).toBe(false);
    expect(shoulderBw?.statut).toBe('inatteignable_materiel');
    expect(shoulderBw?.seriesIndirectes).toBeGreaterThan(0);
  });

  it('P2.4a-1 (B2) : distingue inatteignable_materiel sans masquer deficit_critique, couvert_indirectement ni les surcharges', () => {
    const bwOnlySet = new Set(['Poids du corps (sol)']);
    const bwPool = EXERCICES_CATALOG.filter((ex) =>
      canPerformExerciseInSalle(ex, bwOnlySet),
    );
    const fullGymSet = new Set(SALLE_ALL_EQUIPMENT_NAMES);
    const fullPool = EXERCICES_CATALOG.filter((ex) =>
      canPerformExerciseInSalle(ex, fullGymSet),
    );
    const bwTargets = computeWeeklyVolumeTargets(makeProfile(), bwPool);
    const shoulderTarget = bwTargets.ciblesParMuscle['Épaules'];
    expect(shoulderTarget.atteignableMateriel).toBe(false);

    // 1. Muscle inatteignable sous minDirect (même avec volume indirect pondéré >= minDirect) -> inatteignable_materiel
    const evalUnreachableWithIndirect = evaluateWeeklyMuscleVolumes(
      [
        {
          muscle: 'Épaules',
          series: 0,
          seriesDirectes: 0,
          seriesIndirectes: 16,
          seriesIndirectesPonderees: shoulderTarget.minDirect + 1,
        },
      ],
      bwTargets,
    ).find((e) => e.muscle === 'Épaules');
    expect(evalUnreachableWithIndirect?.statut).toBe('inatteignable_materiel');
    expect(evalUnreachableWithIndirect?.atteignableMateriel).toBe(false);
    expect(evalUnreachableWithIndirect?.raisonContrainte).toBeTruthy();

    // 2. Muscle atteignable sans série directe -> toujours deficit_critique
    const fullTargets = computeWeeklyVolumeTargets(makeProfile(), fullPool);
    expect(fullTargets.ciblesParMuscle['Mollets'].atteignableMateriel).toBe(true);
    const evalReachableZero = evaluateWeeklyMuscleVolumes([], fullTargets).find(
      (e) => e.muscle === 'Mollets',
    );
    expect(evalReachableZero?.statut).toBe('deficit_critique');

    // 3. Muscle atteignable sous minDirect mais couvert indirectement -> toujours couvert_indirectement
    const bicepsTarget = fullTargets.ciblesParMuscle['Biceps'];
    expect(bicepsTarget.atteignableMateriel).toBe(true);
    const evalIndirect = evaluateWeeklyMuscleVolumes(
      [
        {
          muscle: 'Biceps',
          series: 0,
          seriesDirectes: 0,
          seriesIndirectes: bicepsTarget.minDirect * 2,
          seriesIndirectesPonderees: bicepsTarget.minDirect,
        },
      ],
      fullTargets,
    ).find((e) => e.muscle === 'Biceps');
    expect(evalIndirect?.statut).toBe('couvert_indirectement');

    // 4. Priorité conservée des statuts de surcharge même si atteignableMateriel === false
    const evalDirectOverload = evaluateWeeklyMuscleVolumes(
      [
        {
          muscle: 'Épaules',
          series: shoulderTarget.maxDirect + 1,
          seriesDirectes: shoulderTarget.maxDirect + 1,
          seriesIndirectes: 0,
          seriesIndirectesPonderees: 0,
        },
      ],
      bwTargets,
    ).find((e) => e.muscle === 'Épaules');
    expect(evalDirectOverload?.statut).toBe('surcharge_directe');

    const evalEffectiveOverload = evaluateWeeklyMuscleVolumes(
      [
        {
          muscle: 'Épaules',
          series: shoulderTarget.maxDirect,
          seriesDirectes: shoulderTarget.maxDirect,
          seriesIndirectes: 12,
          seriesIndirectesPonderees:
            Math.max(0, shoulderTarget.maxEffectif - shoulderTarget.maxDirect) + 1,
        },
      ],
      bwTargets,
    ).find((e) => e.muscle === 'Épaules');
    expect(evalEffectiveOverload?.statut).toBe('surcharge_effective');
  });
});
