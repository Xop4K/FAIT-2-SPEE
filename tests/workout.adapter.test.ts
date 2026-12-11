import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  EXERCICES_CATALOG,
  getExerciseEquipmentRequirements,
} from '../src/data/catalog';
import { publishStorageStatus } from '../src/services/localPersistence';
import {
  createInitialDatabase,
  loadDatabase,
  recordWorkoutDurationSample,
  saveDatabase,
} from '../src/services/storage';
import {
  type AdaptableExerciseInput,
  adaptWorkoutToDuration,
  analyzeWorkoutDurationCompletion,
  canChainExercisesWithoutEquipmentChange,
  DEFAULT_TRANSITION_SETTINGS,
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
  getExerciseTransitionCategory,
  learnDurationFromSeance,
  resolveGymProfileType,
  TRANSITION_PRESETS,
} from '../src/services/workoutAdapter';
import type {
  ExerciceCatalogItem,
  Salle,
  Seance,
  SeanceExercice,
  TransitionSettings,
} from '../src/types/workout';

function pickCatalogExercise(
  predicate: (ex: ExerciceCatalogItem) => boolean,
  fallbackIndex = 0,
): ExerciceCatalogItem {
  const found = EXERCICES_CATALOG.find(predicate);
  return found ?? EXERCICES_CATALOG[fallbackIndex];
}

function toAdaptableInput(
  ex: ExerciceCatalogItem,
  ordre: number,
  nombreSeries = 3,
  repetitionsMin = 8,
  repetitionsMax = 12,
): AdaptableExerciseInput {
  return {
    exerciceId: ex.id,
    nom: ex.nom,
    materiel: ex.materiel,
    ordre,
    nombreSeries,
    repetitionsMin,
    repetitionsMax,
    muscles: ex.muscles.map((m) => ({ ...m })),
  };
}

function toSeanceExercices(
  items: AdaptableExerciseInput[],
  completedExerciseCount: number,
  completedSetsPerCompletedEx?: number,
): SeanceExercice[] {
  let serieId = 1000;
  return items.map((item, idx) => {
    const doneSets =
      idx < completedExerciseCount
        ? Math.min(item.nombreSeries, completedSetsPerCompletedEx ?? item.nombreSeries)
        : 0;
    const series = Array.from({ length: item.nombreSeries }, (_, sIdx) => ({
      id: serieId++,
      numero: sIdx + 1,
      charge: item.materiel === 'Poids du corps' ? 0 : 40,
      repetitions: sIdx < doneSets ? item.repetitionsMin : null,
      statut: (sIdx < doneSets ? 'validee' : 'en_attente') as 'validee' | 'en_attente',
    }));

    return {
      id: 100 + idx,
      exerciceId: item.exerciceId,
      nom: item.nom,
      materiel: item.materiel,
      ordre: item.ordre,
      nombreSeries: item.nombreSeries,
      repetitionsMin: item.repetitionsMin,
      repetitionsMax: item.repetitionsMax,
      statut: doneSets === item.nombreSeries ? 'termine' : doneSets > 0 ? 'en_cours' : 'en_attente',
      muscles: item.muscles.map((m) => ({ ...m })),
      series,
    };
  });
}

function buildSeance(
  items: AdaptableExerciseInput[],
  options: {
    id?: number;
    statut?: Seance['statut'];
    abandonnee?: boolean;
    dureeSecondes?: number;
    completedExerciseCount?: number;
    completedSetsPerCompletedEx?: number;
    programmeId?: number;
  } = {},
): Seance {
  const completedCount = options.completedExerciseCount ?? items.length;
  return {
    id: options.id ?? 1,
    programmeId: options.programmeId ?? 1,
    nomProgramme: 'Séance Test',
    date: '2026-12-01',
    statut: options.statut ?? 'terminee',
    abandonnee: options.abandonnee ?? false,
    dureeSecondes: options.dureeSecondes,
    exercices: toSeanceExercices(
      items,
      completedCount,
      options.completedSetsPerCompletedEx,
    ),
  };
}

describe('Étape 5 — Estimation réaliste des durées et apprentissage ciblé', () => {
  const pulleyEx1 = pickCatalogExercise((ex) => ex.materiel === 'Poulie');
  const pulleyEx2 = pickCatalogExercise(
    (ex) => ex.materiel === 'Poulie' && ex.id !== pulleyEx1.id,
  );
  const dumbbellEx1 = pickCatalogExercise((ex) => ex.materiel === 'Haltères');
  const dumbbellEx2 = pickCatalogExercise(
    (ex) => ex.materiel === 'Haltères' && ex.id !== dumbbellEx1.id,
  );
  const barbellEx = pickCatalogExercise((ex) => ex.materiel === 'Barre');
  const machineEx1 = pickCatalogExercise((ex) => ex.materiel === 'Machine guidée');
  const machineEx2 = pickCatalogExercise(
    (ex) =>
      ex.materiel === 'Machine guidée' &&
      ex.id !== machineEx1.id &&
      getExerciseEquipmentRequirements(ex.id)[0]?.[0] !==
        getExerciseEquipmentRequirements(machineEx1.id)[0]?.[0],
  );
  const pullupEx = pickCatalogExercise((ex) =>
    getExerciseEquipmentRequirements(ex.id).some((clause) =>
      clause.includes('Barre de traction'),
    ),
  );

  beforeEach(() => {
    localStorage.clear();
    publishStorageStatus(null);
  });

  it('1. Modélise correctement une salle commerciale entièrement équipée (postes fixes sans démontage, déplacement inter-postes)', () => {
    const commercialPreset = TRANSITION_PRESETS.find((p) => p.id === 'commercial')!;
    const commercialGym: Salle = {
      id: 1,
      nom: 'Basic Fit Centre',
      typeSalle: 'commerciale',
      materiels: [
        'Machine Pectoraux (Chest / Pec Deck)',
        'Machine Dos (Tirage / Rowing)',
        'Machine Leg Extension',
        'Poulie haute',
        'Barre droite',
        'Haltères',
      ],
      tempsTransition: { ...commercialPreset.settings },
    };

    expect(resolveGymProfileType(commercialGym)).toBe('commerciale');

    const machineWorkout = [
      toAdaptableInput(machineEx1, 1, 3, 10, 12),
      toAdaptableInput(machineEx2, 2, 3, 10, 12),
    ];

    const breakdown = estimateWorkoutBreakdown(
      machineWorkout,
      90,
      getEffectiveTransitionSettings(commercialGym),
      { salle: commercialGym },
    );

    // Machines fixes en salle commerciale : pas de démontage mais un déplacement inter-postes réel
    expect(breakdown.teardownSecTotal).toBe(0);
    expect(breakdown.travelSecTotal).toBeGreaterThanOrEqual(20);
    expect(breakdown.stationSwitchesCount).toBe(1);
    expect(breakdown.setupSecTotal).toBe(70); // 2 machines * 35s
    expect(breakdown.restSecTotal).toBe(2 * 2 * 90);
    expect(breakdown.totalSec).toBe(
      breakdown.workSec +
        breakdown.restSecTotal +
        breakdown.materialAndTransitionSecTotal,
    );
  });

  it('2. Modélise une installation à domicile haltères & banc (faible déplacement, réglage & rangement)', () => {
    const homePreset = TRANSITION_PRESETS.find((p) => p.id === 'home_standard')!;
    const homeGym: Salle = {
      id: 2,
      nom: 'Home Gym Salon',
      typeSalle: 'home_gym',
      materiels: ['Haltères', 'Banc inclinable / déclinable'],
      tempsTransition: { ...homePreset.settings },
    };

    const commercialPreset = TRANSITION_PRESETS.find((p) => p.id === 'commercial')!;
    const commercialGym: Salle = {
      id: 1,
      nom: 'Salle Pro',
      typeSalle: 'commerciale',
      materiels: ['Haltères', 'Banc inclinable / déclinable', 'Poulie haute'],
      tempsTransition: { ...commercialPreset.settings },
    };

    expect(resolveGymProfileType(homeGym)).toBe('home_gym');

    const homePlan = [
      toAdaptableInput(dumbbellEx1, 1, 3, 8, 12),
      toAdaptableInput(barbellEx, 2, 3, 6, 10),
    ];

    const homeBreakdown = estimateWorkoutBreakdown(
      homePlan,
      90,
      getEffectiveTransitionSettings(homeGym),
      { salle: homeGym },
    );
    const commercialBreakdown = estimateWorkoutBreakdown(
      homePlan,
      90,
      getEffectiveTransitionSettings(commercialGym),
      { salle: commercialGym },
    );

    // Au domicile : déplacement très réduit, mais réglage haltères/barre + rangement plus longs
    expect(homeBreakdown.travelSecTotal).toBeLessThan(commercialBreakdown.travelSecTotal);
    expect(homeBreakdown.setupSecTotal).toBeGreaterThan(commercialBreakdown.setupSecTotal);
    expect(homeBreakdown.teardownSecTotal).toBeGreaterThan(commercialBreakdown.teardownSecTotal);
  });

  it('3. Modélise une installation modulable avec barre de traction et poulies nécessitant montage et démontage', () => {
    const modulablePreset = TRANSITION_PRESETS.find((p) => p.id === 'home_modulable')!;
    const modulableGym: Salle = {
      id: 3,
      nom: 'Garage Modulable',
      typeSalle: 'modulable',
      materiels: ['Barre de traction', 'Poulie haute'],
      materielsPersonnalises: [
        {
          id: 101,
          nom: 'Poulie DIY à mousquetons',
          categorieReference: 'Poulie haute',
          tempsInstallationSec: 300,
        },
        {
          id: 102,
          nom: 'Barre de traction amovible',
          categorieReference: 'Barre de traction',
          tempsInstallationSec: 240,
        },
      ],
      tempsTransition: { ...modulablePreset.settings },
    };

    const commercialGym: Salle = {
      id: 1,
      nom: 'Salle Pro',
      typeSalle: 'commerciale',
      materiels: ['Barre de traction', 'Poulie haute'],
      tempsTransition: { ...DEFAULT_TRANSITION_SETTINGS },
    };

    expect(resolveGymProfileType(modulableGym)).toBe('modulable');

    const workout = [
      toAdaptableInput(pullupEx, 1, 3, 6, 10),
      toAdaptableInput(pulleyEx1, 2, 3, 10, 12),
    ];

    const modulableBreakdown = estimateWorkoutBreakdown(
      workout,
      90,
      getEffectiveTransitionSettings(modulableGym),
      { salle: modulableGym },
    );
    const commercialBreakdown = estimateWorkoutBreakdown(
      workout,
      90,
      getEffectiveTransitionSettings(commercialGym),
      { salle: commercialGym },
    );

    // 240s + 300s = 540s d'installation et 45% de démontage (~243s)
    expect(modulableBreakdown.setupSecTotal).toBeGreaterThanOrEqual(540);
    expect(modulableBreakdown.teardownSecTotal).toBeGreaterThanOrEqual(200);
    expect(modulableBreakdown.materialAndTransitionSecTotal).toBeGreaterThan(
      commercialBreakdown.materialAndTransitionSecTotal * 2,
    );
  });

  it('4. Décompte précisément plusieurs changements de matériel et de poste', () => {
    const multiSwitchWorkout = [
      toAdaptableInput(barbellEx, 1, 3, 8, 10),
      toAdaptableInput(pulleyEx1, 2, 3, 10, 12),
      toAdaptableInput(dumbbellEx1, 3, 3, 10, 12),
      toAdaptableInput(machineEx1, 4, 3, 12, 15),
    ];

    const settings: TransitionSettings = {
      ...DEFAULT_TRANSITION_SETTINGS,
      changementExerciceSec: 20,
      deplacementSec: 25,
      demontagePourcent: 20,
    };

    const breakdown = estimateWorkoutBreakdown(multiSwitchWorkout, 90, settings);

    expect(breakdown.stationSwitchesCount).toBe(3);
    expect(breakdown.chainedExercisesCount).toBe(0);
    expect(breakdown.exerciseChangeSecTotal).toBe(3 * 20);
    expect(breakdown.equipmentChangeSecTotal).toBe(3 * 25);
    expect(breakdown.travelSecTotal).toBe(3 * 25);
    expect(breakdown.setupSecTotal).toBe(75 + 45 + 45 + 35);
  });

  it('5. Enchaîne les exercices sur le même poste sans changement de matériel, déplacement ni démontage intermédiaire', () => {
    const p1 = toAdaptableInput(pulleyEx1, 1, 3, 10, 12);
    const p2 = toAdaptableInput(pulleyEx2, 2, 3, 10, 12);
    const b1 = toAdaptableInput(barbellEx, 2, 3, 10, 12);

    expect(canChainExercisesWithoutEquipmentChange(p1, p2)).toBe(true);
    expect(canChainExercisesWithoutEquipmentChange(p1, b1)).toBe(false);

    const chainedWorkout = [
      toAdaptableInput(pulleyEx1, 1, 3, 10, 12),
      toAdaptableInput(pulleyEx2, 2, 3, 10, 12),
    ];
    const switchedWorkout = [
      toAdaptableInput(pulleyEx1, 1, 3, 10, 12),
      toAdaptableInput(barbellEx, 2, 3, 10, 12),
    ];

    const settings: TransitionSettings = {
      ...DEFAULT_TRANSITION_SETTINGS,
      pouliesSec: 120,
      barresSec: 120,
      memeMaterielPourcent: 25,
      changementExerciceSec: 20,
      deplacementSec: 20,
      demontagePourcent: 40,
    };

    const chainedBreakdown = estimateWorkoutBreakdown(chainedWorkout, 90, settings);
    const switchedBreakdown = estimateWorkoutBreakdown(switchedWorkout, 90, settings);

    expect(chainedBreakdown.chainedExercisesCount).toBe(1);
    expect(chainedBreakdown.stationSwitchesCount).toBe(0);
    expect(chainedBreakdown.equipmentChangeSecTotal).toBe(0);
    expect(chainedBreakdown.travelSecTotal).toBe(0);
    // 1er exo = 120s setup + 2e exo sur même poste = 25% de 120s = 30s (total 150s), démontage une seule fois en sortant = 48s
    expect(chainedBreakdown.setupSecTotal).toBe(150);
    expect(chainedBreakdown.teardownSecTotal).toBe(48);
    expect(chainedBreakdown.materialAndTransitionSecTotal).toBeLessThan(
      switchedBreakdown.materialAndTransitionSecTotal,
    );
  });

  it('6. Distingue séances complètes, partielles et interrompues sans comparer une séance coupée court au plan total', () => {
    const fourExercises = [
      toAdaptableInput(barbellEx, 1, 3, 8, 10),
      toAdaptableInput(pulleyEx1, 2, 3, 10, 12),
      toAdaptableInput(dumbbellEx1, 3, 3, 10, 12),
      toAdaptableInput(machineEx1, 4, 3, 12, 15),
    ];

    const fullSeance = buildSeance(fourExercises, {
      statut: 'terminee',
      abandonnee: false,
      completedExerciseCount: 4,
      dureeSecondes: 2400,
    });
    const fullAnalysis = analyzeWorkoutDurationCompletion(
      fullSeance,
      90,
      DEFAULT_TRANSITION_SETTINGS,
    );
    expect(fullAnalysis.status).toBe('complete');
    expect(fullAnalysis.isPartial).toBe(false);
    expect(fullAnalysis.eligibleForLearning).toBe(true);
    expect(fullAnalysis.remainingEstimatedMin).toBe(0);
    expect(fullAnalysis.completedExercisesCount).toBe(4);

    // Séance coupée à la moitié (2 exercices sur 4 terminés, statut 'terminee')
    const partialSeance = buildSeance(fourExercises, {
      statut: 'terminee',
      abandonnee: false,
      completedExerciseCount: 2,
      dureeSecondes: 1100,
    });
    const partialAnalysis = analyzeWorkoutDurationCompletion(
      partialSeance,
      90,
      DEFAULT_TRANSITION_SETTINGS,
    );
    expect(partialAnalysis.status).toBe('partielle');
    expect(partialAnalysis.isPartial).toBe(true);
    expect(partialAnalysis.eligibleForLearning).toBe(false);
    expect(partialAnalysis.completedExercisesCount).toBe(2);
    expect(partialAnalysis.completedWorkEstimatedMin).toBeLessThan(
      partialAnalysis.plannedDurationMin,
    );
    expect(partialAnalysis.remainingEstimatedMin).toBeGreaterThan(0);
    expect(partialAnalysis.actualDurationMin).toBe(18);

    // Séance interrompue explicitement
    const abandonedSeance = buildSeance(fourExercises, {
      statut: 'manquee',
      abandonnee: true,
      completedExerciseCount: 1,
      dureeSecondes: 700,
    });
    const abandonedAnalysis = analyzeWorkoutDurationCompletion(
      abandonedSeance,
      90,
      DEFAULT_TRANSITION_SETTINGS,
    );
    expect(abandonedAnalysis.status).toBe('interrompue');
    expect(abandonedAnalysis.isPartial).toBe(true);
    expect(abandonedAnalysis.eligibleForLearning).toBe(false);
  });

  it('7. Apprend progressivement de façon ciblée (poulies -> pouliesSecDelta) sans fausser exécution/repos ni apprendre sur séances partielles, et persiste dans storage', () => {
    const modulableGym: Salle = {
      id: 10,
      nom: 'Garage Poulie',
      typeSalle: 'modulable',
      materiels: ['Poulie haute', 'Haltères'],
      tempsTransition: {
        ...TRANSITION_PRESETS.find((p) => p.id === 'home_modulable')!.settings,
      },
    };
    const transitions = getEffectiveTransitionSettings(modulableGym);

    const pulleySessionItems = [
      toAdaptableInput(pulleyEx1, 1, 3, 10, 12),
      toAdaptableInput(pulleyEx2, 2, 3, 10, 12),
    ];
    const dumbbellSessionItems = [
      toAdaptableInput(dumbbellEx1, 1, 3, 10, 12),
      toAdaptableInput(dumbbellEx2, 2, 3, 10, 12),
    ];

    const baselinePulley = estimateWorkoutBreakdown(pulleySessionItems, 90, transitions, {
      salle: modulableGym,
    });
    const baselineDumbbells = estimateWorkoutBreakdown(dumbbellSessionItems, 90, transitions, {
      salle: modulableGym,
    });

    // L'utilisateur met +10 min (600s) de plus que prévu sur une séance poulies complète
    const slowPulleySeance = buildSeance(pulleySessionItems, {
      statut: 'terminee',
      abandonnee: false,
      dureeSecondes: baselinePulley.totalSec + 600,
    });

    let learning = learnDurationFromSeance(undefined, slowPulleySeance, {
      salle: modulableGym,
      transitions,
      restUsed: 90,
    });
    // Deuxième séance complète confirmant la tendance
    learning = learnDurationFromSeance(learning, slowPulleySeance, {
      salle: modulableGym,
      transitions,
      restUsed: 90,
    });

    expect(learning.nbSeancesApprises).toBe(2);
    expect(learning.composantes?.pouliesSecDelta).toBeGreaterThan(0);
    // N'altère pas artificiellement le facteur d'exécution ni les autres catégories
    expect(learning.composantes?.executionFacteur).toBe(1);
    expect(learning.composantes?.halteresSecDelta).toBe(0);

    const afterLearningPulley = estimateWorkoutBreakdown(
      pulleySessionItems,
      90,
      transitions,
      { learning, salle: modulableGym },
    );
    const afterLearningDumbbells = estimateWorkoutBreakdown(
      dumbbellSessionItems,
      90,
      transitions,
      { learning, salle: modulableGym },
    );

    // La séance poulies apprend l'augmentation, le repos prescrit reste intact, et la séance haltères ne subit pas le surcoût poulies
    expect(afterLearningPulley.setupSecTotal).toBeGreaterThan(baselinePulley.setupSecTotal);
    expect(afterLearningPulley.restSecTotal).toBe(baselinePulley.restSecTotal);
    expect(afterLearningDumbbells.setupSecTotal).toBe(baselineDumbbells.setupSecTotal);

    // Une séance partielle ne doit jamais modifier l'apprentissage
    const partialAttempt = buildSeance(
      [...pulleySessionItems, ...dumbbellSessionItems],
      {
        statut: 'terminee',
        abandonnee: false,
        completedExerciseCount: 1,
        dureeSecondes: 900,
      },
    );
    const afterPartial = learnDurationFromSeance(learning, partialAttempt, {
      salle: modulableGym,
      transitions,
      restUsed: 90,
    });
    expect(afterPartial.nbSeancesApprises).toBe(2);
    expect(afterPartial.composantes).toEqual(learning.composantes);

    // Vérifie le roundtrip complet via storage.ts (saveDatabase -> loadDatabase)
    let db = createInitialDatabase();
    db = {
      ...db,
      salles: [modulableGym],
      programmes: [
        {
          id: 1,
          nom: 'Garage Poulie',
          actif: true,
          salleId: modulableGym.id,
          exercices: pulleySessionItems.map((it) => ({
            exerciceId: it.exerciceId,
            ordre: it.ordre,
            nombreSeries: it.nombreSeries,
            repetitionsMin: it.repetitionsMin,
            repetitionsMax: it.repetitionsMax,
          })),
        },
      ],
      durationLearning: learning,
    };

    const sampleLearning = recordWorkoutDurationSample(db, slowPulleySeance);
    expect(sampleLearning.nbSeancesApprises).toBe(3);

    db = { ...db, durationLearning: sampleLearning };
    saveDatabase(db);
    const reloaded = loadDatabase();

    expect(reloaded.salles?.[0].typeSalle).toBe('modulable');
    expect(reloaded.salles?.[0].tempsTransition?.changementExerciceSec).toBe(
      modulableGym.tempsTransition?.changementExerciceSec,
    );
    expect(reloaded.salles?.[0].tempsTransition?.deplacementSec).toBe(
      modulableGym.tempsTransition?.deplacementSec,
    );
    expect(reloaded.salles?.[0].tempsTransition?.demontagePourcent).toBe(
      modulableGym.tempsTransition?.demontagePourcent,
    );
    expect(reloaded.durationLearning?.nbSeancesApprises).toBe(3);
    expect(reloaded.durationLearning?.composantes?.pouliesSecDelta).toBe(
      sampleLearning.composantes?.pouliesSecDelta,
    );
  });

  it('8. Gère sans NaN ni erreur les données manquantes ou incomplètes', () => {
    const incompleteInputs: AdaptableExerciseInput[] = [
      {
        exerciceId: barbellEx.id,
        nom: barbellEx.nom,
        materiel: '',
        ordre: 1,
        nombreSeries: 0,
        repetitionsMin: Number.NaN,
        repetitionsMax: 0,
        muscles: [],
      },
    ];

    const breakdown = estimateWorkoutBreakdown(incompleteInputs, Number.NaN, {
      ...DEFAULT_TRANSITION_SETTINGS,
    });
    expect(Number.isFinite(breakdown.totalSec)).toBe(true);
    expect(Number.isFinite(breakdown.workSec)).toBe(true);
    expect(Number.isFinite(breakdown.restSecTotal)).toBe(true);
    expect(breakdown.totalSec).toBeGreaterThan(0);

    const missingDurationSeance = buildSeance(incompleteInputs, {
      statut: 'terminee',
      abandonnee: false,
      dureeSecondes: undefined,
      completedExerciseCount: 0,
    });

    const completion = analyzeWorkoutDurationCompletion(missingDurationSeance, 90);
    expect(completion.eligibleForLearning).toBe(false);
    expect(completion.actualDurationMin).toBeNull();
    expect(completion.status).toBe('interrompue');

    const learned = learnDurationFromSeance(undefined, missingDurationSeance, {
      salle: null,
      transitions: DEFAULT_TRANSITION_SETTINGS,
      restUsed: 90,
    });
    expect(learned.nbSeancesApprises).toBe(0);
    expect(learned.composantes?.pouliesSecDelta).toBe(0);
  });

  it('9. Conserve strictement les temps de repos prescrits avant et après apprentissage ou personnalisation', () => {
    const workout = [
      toAdaptableInput(barbellEx, 1, 4, 6, 8),
      toAdaptableInput(pulleyEx1, 2, 3, 10, 12),
      toAdaptableInput(dumbbellEx1, 3, 3, 10, 12),
    ];
    const prescribedRestSec = 105;
    // (4 - 1) + (3 - 1) + (3 - 1) = 7 intervalles de repos
    const expectedRestSecTotal = (3 + 2 + 2) * prescribedRestSec;

    const heavyLearning = {
      facteurRythme: 1.45,
      nbSeancesApprises: 5,
      derniersEcarts: [],
      composantes: {
        pouliesSecDelta: 120,
        barresSecDelta: 90,
        halteresSecDelta: 45,
        machinesSecDelta: 0,
        corpsSecDelta: 0,
        transitionDeltaSec: 15,
        executionFacteur: 1.35,
      },
    };

    const rawBreakdown = estimateWorkoutBreakdown(
      workout,
      prescribedRestSec,
      DEFAULT_TRANSITION_SETTINGS,
    );
    const learnedBreakdown = estimateWorkoutBreakdown(
      workout,
      prescribedRestSec,
      TRANSITION_PRESETS[2].settings,
      { learning: heavyLearning },
    );

    expect(rawBreakdown.restSecTotal).toBe(expectedRestSecTotal);
    expect(learnedBreakdown.restSecTotal).toBe(expectedRestSecTotal);
    expect(learnedBreakdown.totalSec).toBeGreaterThan(rawBreakdown.totalSec);

    // Quand la séance tient dans le budget, adaptWorkoutToDuration ne touche pas au repos prescrit
    const adaptedWithinBudget = adaptWorkoutToDuration(
      workout,
      120,
      prescribedRestSec,
      DEFAULT_TRANSITION_SETTINGS,
      { learning: heavyLearning },
    );
    expect(adaptedWithinBudget.estAdaptee).toBe(false);
    expect(adaptedWithinBudget.dureeReposSec).toBe(prescribedRestSec);
    expect(adaptedWithinBudget.breakdown?.restSecTotal).toBe(expectedRestSecTotal);
  });

  it('10. Respecte strictement tempsDisponibleMin (zéro dépassement), préserve les repos avant toute compression et classe correctement le matériel Lesté', () => {
    const weightedCrunch = EXERCICES_CATALOG.find(
      (e) => e.nom === 'Weighted Crunch' && e.materiel === 'Lesté',
    )!;
    const weightedPullUp = EXERCICES_CATALOG.find(
      (e) => e.materiel === 'Lesté' && e.muscles.some((m) => m.muscle === 'Dos'),
    );
    expect(weightedCrunch).toBeDefined();
    expect(getExerciseTransitionCategory(weightedCrunch)).toBe('halteres');
    expect(getExerciseTransitionCategory(barbellEx)).toBe('barres');
    if (weightedPullUp) {
      expect(getExerciseTransitionCategory(weightedPullUp)).toBe('corps');
    }

    const longMassWorkout = [
      toAdaptableInput(barbellEx, 1, 4, 8, 10),
      toAdaptableInput(pulleyEx1, 2, 4, 8, 12),
      toAdaptableInput(dumbbellEx1, 3, 3, 10, 12),
      toAdaptableInput(pulleyEx2, 4, 3, 10, 12),
      toAdaptableInput(dumbbellEx2, 5, 3, 12, 15),
      toAdaptableInput(weightedCrunch, 6, 3, 12, 15),
    ];

    const adapted25 = adaptWorkoutToDuration(
      longMassWorkout,
      25,
      90,
      DEFAULT_TRANSITION_SETTINGS,
      { minRestSec: 90 },
    );

    expect(adapted25.dureeEstimeeAdapteeMin).toBeLessThanOrEqual(25);
    expect(adapted25.breakdown?.totalSec).toBeLessThanOrEqual(25 * 60);
    expect(Math.round((adapted25.breakdown?.totalSec ?? 0) / 60)).toBeLessThanOrEqual(25);
    expect(adapted25.dureeReposSec).toBe(90);
    expect(adapted25.exercices.length).toBeGreaterThanOrEqual(3);

    // Même sans passer minRestSec et même sous plafond très serré (20 min, repos Optimisé 80s),
    // le moteur retire/réduit des séries/exercices sans jamais dépasser 1 200s ni dégrader le repos (80s).
    const adapted20Opt = adaptWorkoutToDuration(
      longMassWorkout,
      20,
      80,
      DEFAULT_TRANSITION_SETTINGS,
    );
    expect(adapted20Opt.breakdown?.totalSec).toBeLessThanOrEqual(20 * 60);
    expect(adapted20Opt.dureeReposSec).toBe(80);
    expect(adapted20Opt.estAdaptee).toBe(true);
  });
});


