import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { EXERCICES_CATALOG } from '../src/data/catalog';
import {
  applyAdaptationProposal,
  classifySeanceCompletion,
  computeProgrammePushPullVolume,
  computeWeeklyAnalysis,
  generateAdaptationProposals,
  getEquipmentLoadIncrement,
  rejectAdaptationProposal,
} from '../src/services/adaptationEngine';
import { classifyMovementPattern, getPushPullRole } from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import { createDefaultUserProfile, createInitialDatabase } from '../src/services/storage';
import type {
  ExerciceCatalogItem,
  Programme,
  Seance,
  SerieRecord,
  WorkoutDatabase,
} from '../src/types/workout';

function isoDaysAgo(daysAgo: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function findCatalogExercise(
  predicate: (ex: ExerciceCatalogItem) => boolean,
): ExerciceCatalogItem {
  const found = EXERCICES_CATALOG.find(predicate);
  if (!found) {
    throw new Error('Aucun exercice catalogue correspondant trouvé pour le test.');
  }
  return found;
}

function makeValidatedSets(
  startId: number,
  repsList: number[],
  charge: number | null,
  statusList?: Array<SerieRecord['statut']>,
): SerieRecord[] {
  return repsList.map((reps, idx) => ({
    id: startId + idx,
    numero: idx + 1,
    charge,
    repetitions: reps,
    statut: statusList ? statusList[idx] : 'validee',
  }));
}

function makeCompletedSeance(params: {
  id: number;
  programmeId: number;
  nomProgramme: string;
  daysAgo: number;
  exercises: Array<{
    cat: ExerciceCatalogItem;
    nombreSeries: number;
    min: number;
    max: number;
    sets: SerieRecord[];
  }>;
  rpeGlobal?: number;
  fatigueRessentie?: number;
  abandonnee?: boolean;
  statut?: Seance['statut'];
  dureeSecondes?: number;
}): Seance {
  return {
    id: params.id,
    programmeId: params.programmeId,
    nomProgramme: params.nomProgramme,
    date: isoDaysAgo(params.daysAgo),
    statut: params.statut ?? 'terminee',
    abandonnee: params.abandonnee ?? false,
    dureeSecondes: params.dureeSecondes ?? 2700,
    ...(params.rpeGlobal !== undefined ? { rpeGlobal: params.rpeGlobal } : {}),
    ...(params.fatigueRessentie !== undefined
      ? { fatigueRessentie: params.fatigueRessentie }
      : {}),
    exercices: params.exercises.map((item, idx) => ({
      id: params.id * 100 + idx + 1,
      exerciceId: item.cat.id,
      nom: item.cat.nom,
      materiel: item.cat.materiel,
      ordre: idx + 1,
      nombreSeries: item.nombreSeries,
      repetitionsMin: item.min,
      repetitionsMax: item.max,
      statut: 'termine',
      muscles: item.cat.muscles.map((m) => ({ ...m })),
      series: item.sets,
    })),
  };
}

function buildBaseDb(programmes: Programme[], seances: Seance[]): WorkoutDatabase {
  const base = createInitialDatabase();
  return {
    ...base,
    programmes,
    seances,
    salles: [
      {
        id: 1,
        nom: 'Salle complète',
        materiels: [
          'Poids du corps (sol)',
          'Haltères',
          'Barre droite',
          'Barre EZ',
          'Rack à squat / Cage',
          'Banc plat',
          'Banc inclinable / déclinable',
          'Barre de traction',
          'Barres parallèles / Dips',
          'Poulie haute',
          'Poulie basse',
          'Poulie réglable (colonne)',
          'Vis-à-vis (double poulie)',
          'Kettlebell',
          'Élastiques',
          'Presse à cuisses / Hack squat',
          'Machine Dos (Tirage / Rowing)',
          'Machine Pectoraux (Chest / Pec Deck)',
        ],
      },
    ],
    profile: {
      ...createDefaultUserProfile(),
      questionnaireComplete: true,
      sallePrefereeId: 1,
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'],
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 60,
    },
  };
}

describe('Étape 4 — Moteur d’adaptation des programmes et de progression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const barbellBench = findCatalogExercise(
    (e) =>
      e.materiel === 'Barre' &&
      getPushPullRole(classifyMovementPattern(e)) === 'push' &&
      assessExerciseSafety(e, []).verdict === 'compatible',
  );
  const barbellSquat = findCatalogExercise(
    (e) =>
      e.materiel === 'Barre' &&
      classifyMovementPattern(e) === 'quad_dominant',
  );
  const dumbbellCurl = findCatalogExercise(
    (e) => e.materiel === 'Haltères' && classifyMovementPattern(e) === 'biceps',
  );
  const cableRow = findCatalogExercise(
    (e) =>
      e.materiel === 'Poulie' &&
      getPushPullRole(classifyMovementPattern(e)) === 'pull',
  );
  const kettlebellEx = findCatalogExercise((e) => e.materiel === 'Kettlebell');
  const bandEx = findCatalogExercise((e) => e.materiel === 'Élastique');
  const bodyweightEx = findCatalogExercise(
    (e) =>
      e.materiel === 'Poids du corps' &&
      (e.categorie === 'Pectoraux' || e.categorie === 'Dos' || e.categorie === 'Abdominaux'),
  );

  it('applique réellement les augmentations de charge au programme, enregistre une trace et synchronise sans toucher à l’historique', () => {
    const prog: Programme = {
      id: 1,
      nom: 'Haut du corps A',
      actif: true,
      salleId: 1,
      joursPlanifies: ['Lun', 'Jeu'],
      exercices: [
        {
          exerciceId: barbellBench.id,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
        {
          exerciceId: cableRow.id,
          ordre: 2,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
      ],
    };

    const s1 = makeCompletedSeance({
      id: 101,
      programmeId: 1,
      nomProgramme: prog.nom,
      daysAgo: 5,
      rpeGlobal: 7,
      fatigueRessentie: 2,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 9], 45),
        },
      ],
    });
    const s2 = makeCompletedSeance({
      id: 102,
      programmeId: 1,
      nomProgramme: prog.nom,
      daysAgo: 2,
      rpeGlobal: 7,
      fatigueRessentie: 2,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(20, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(30, [11, 10, 10], 45),
        },
      ],
    });

    const futurePrevue: Seance = {
      id: 103,
      programmeId: 1,
      nomProgramme: prog.nom,
      date: isoDaysAgo(-2),
      statut: 'prevue',
      abandonnee: false,
      exercices: [
        {
          id: 901,
          exerciceId: barbellBench.id,
          nom: barbellBench.nom,
          materiel: barbellBench.materiel,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
          statut: 'en_attente',
          muscles: barbellBench.muscles,
          series: [
            { id: 9001, numero: 1, charge: null, repetitions: null, statut: 'en_attente' },
            { id: 9002, numero: 2, charge: null, repetitions: null, statut: 'en_attente' },
            { id: 9003, numero: 3, charge: null, repetitions: null, statut: 'en_attente' },
          ],
        },
      ],
    };

    const db = buildBaseDb([prog], [s1, s2, futurePrevue]);
    const proposals = generateAdaptationProposals(db);
    const loadProp = proposals.find(
      (p) => p.type === 'increase_load' && p.exerciceId === barbellBench.id,
    );

    expect(loadProp).toBeDefined();
    expect(loadProp?.chargeSuggereeKg).toBe(62.5);
    expect(loadProp?.consequence).toBeTruthy();

    const dbWithProposals: WorkoutDatabase = {
      ...db,
      adaptationProposals: proposals,
    };
    const updated = applyAdaptationProposal(dbWithProposals, loadProp!.id);

    const updatedBench = updated.programmes[0].exercices.find(
      (e) => e.exerciceId === barbellBench.id,
    );
    expect(updatedBench?.chargeCibleKg).toBe(62.5);
    expect(updated.adaptationProposals?.find((p) => p.id === loadProp!.id)?.statut).toBe(
      'acceptee',
    );
    expect(
      updated.adaptationProposals?.find((p) => p.id === loadProp!.id)?.appliedAt,
    ).toBeTruthy();
    expect(updated.adaptationHistory?.length).toBe(1);
    expect(updated.adaptationHistory?.[0].type).toBe('increase_load');

    // Historical sessions remain strictly intact
    const histS1 = updated.seances.find((s) => s.id === 101);
    const histS2 = updated.seances.find((s) => s.id === 102);
    expect(histS1?.exercices[0].series[0].charge).toBe(60);
    expect(histS2?.exercices[0].series[2].repetitions).toBe(12);
  });

  it('respecte les incréments réalistes selon le matériel et gère poids du corps sans charge vs lesté', () => {
    // Haltères: +1 kg en dessous de 12 kg, +2 kg à partir de 12 kg
    expect(getEquipmentLoadIncrement(dumbbellCurl, 8)).toBe(1);
    expect(getEquipmentLoadIncrement(dumbbellCurl, 14)).toBe(2);

    // Barre haut vs bas lourd
    expect(getEquipmentLoadIncrement(barbellBench, 60)).toBe(2.5);
    expect(getEquipmentLoadIncrement(barbellSquat, 80)).toBe(5);

    // Poulie & Kettlebell
    expect(getEquipmentLoadIncrement(cableRow, 35)).toBe(2.5);
    expect(getEquipmentLoadIncrement(cableRow, 55)).toBe(5);
    expect(getEquipmentLoadIncrement(kettlebellEx, 12)).toBe(2);
    expect(getEquipmentLoadIncrement(kettlebellEx, 20)).toBe(4);

    // Élastique : jamais de +kg
    expect(getEquipmentLoadIncrement(bandEx, 10)).toBeNull();

    // Poids du corps pur : null ; Poids du corps lesté : +1 kg / +2.5 kg
    expect(
      getEquipmentLoadIncrement(bodyweightEx, 0, { isWeightedBodyweight: false }),
    ).toBeNull();
    expect(
      getEquipmentLoadIncrement(bodyweightEx, 10, { isWeightedBodyweight: true }),
    ).toBe(1);

    // Vérifier end-to-end : Poids du corps sans charge externe -> propose increase_reps et JAMAIS increase_load
    const bwProg: Programme = {
      id: 2,
      nom: 'Calisthénie',
      actif: true,
      exercices: [
        {
          exerciceId: bodyweightEx.id,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
      ],
    };
    const bw1 = makeCompletedSeance({
      id: 201,
      programmeId: 2,
      nomProgramme: bwProg.nom,
      daysAgo: 5,
      rpeGlobal: 7,
      exercises: [
        {
          cat: bodyweightEx,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [12, 12, 12], 0),
        },
      ],
    });
    const bw2 = makeCompletedSeance({
      id: 202,
      programmeId: 2,
      nomProgramme: bwProg.nom,
      daysAgo: 2,
      rpeGlobal: 7,
      exercises: [
        {
          cat: bodyweightEx,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [12, 12, 12], 0),
        },
      ],
    });
    const bwProposals = generateAdaptationProposals(buildBaseDb([bwProg], [bw1, bw2]));
    expect(bwProposals.some((p) => p.type === 'increase_load')).toBe(false);
    expect(bwProposals.some((p) => p.type === 'increase_reps')).toBe(true);

    // Poids du corps lesté avec charge externe constante sur 2 séances -> increase_load +1 kg
    const bwWeighted1 = makeCompletedSeance({
      id: 203,
      programmeId: 2,
      nomProgramme: bwProg.nom,
      daysAgo: 5,
      rpeGlobal: 7,
      exercises: [
        {
          cat: bodyweightEx,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(20, [12, 12, 12], 10),
        },
      ],
    });
    const bwWeighted2 = makeCompletedSeance({
      id: 204,
      programmeId: 2,
      nomProgramme: bwProg.nom,
      daysAgo: 2,
      rpeGlobal: 7,
      exercises: [
        {
          cat: bodyweightEx,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(30, [12, 12, 12], 10),
        },
      ],
    });
    const bwWeightedProps = generateAdaptationProposals(
      buildBaseDb([bwProg], [bwWeighted1, bwWeighted2]),
    );
    const loadWeighted = bwWeightedProps.find((p) => p.type === 'increase_load');
    expect(loadWeighted?.chargeSuggereeKg).toBe(11);
  });

  it('exige plusieurs séances complètes cohérentes et n’interprète jamais une donnée absente, partielle ou effondrée comme une réussite', () => {
    const prog: Programme = {
      id: 3,
      nom: 'Push Force',
      actif: true,
      exercices: [
        {
          exerciceId: barbellBench.id,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
        {
          exerciceId: cableRow.id,
          ordre: 2,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
      ],
    };

    // 1. Une seule séance isolée ne déclenche jamais une progression
    const onlyOne = makeCompletedSeance({
      id: 301,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 2,
      rpeGlobal: 6,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 10], 45),
        },
      ],
    });
    expect(
      generateAdaptationProposals(buildBaseDb([prog], [onlyOne])).some(
        (p) => p.type === 'increase_load' || p.type === 'increase_reps',
      ),
    ).toBe(false);

    // 2. Séances avec RPE manquant (undefined) sur 2 séances pile à 12 reps : pas de supposition optimiste
    const missingRpe1 = makeCompletedSeance({
      id: 302,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 5,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 10], 45),
        },
      ],
    });
    const missingRpe2 = makeCompletedSeance({
      id: 303,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 2,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(20, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(30, [10, 10, 10], 45),
        },
      ],
    });
    expect(
      generateAdaptationProposals(buildBaseDb([prog], [missingRpe1, missingRpe2])).some(
        (p) => p.type === 'increase_load',
      ),
    ).toBe(false);

    // 3. Séance partielle (1 exercice non fait sur 2) ou abandonnée classée correctement et bloquée
    const partialSession = makeCompletedSeance({
      id: 304,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 1,
      rpeGlobal: 7,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [12, 12, 12], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 10], 45, [
            'non_effectuee',
            'non_effectuee',
            'non_effectuee',
          ]),
        },
      ],
    });
    const abandonedSession = { ...onlyOne, id: 305, abandonnee: true };
    expect(classifySeanceCompletion(partialSession)).toBe('partielle');
    expect(classifySeanceCompletion(abandonedSession)).toBe('interrompue');

    // 4. Baisse importante en fin de séance ([14, 12, 6]) malgré moyenne élevée -> bloque progression
    const dropSession1 = makeCompletedSeance({
      id: 306,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 4,
      rpeGlobal: 7,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [14, 12, 6], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 10], 45),
        },
      ],
    });
    const dropSession2 = makeCompletedSeance({
      id: 307,
      programmeId: 3,
      nomProgramme: prog.nom,
      daysAgo: 2,
      rpeGlobal: 7,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(20, [14, 12, 7], 60),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(30, [10, 10, 10], 45),
        },
      ],
    });
    expect(
      generateAdaptationProposals(buildBaseDb([prog], [dropSession1, dropSession2])).some(
        (p) =>
          (p.type === 'increase_load' || p.type === 'increase_reps') &&
          p.exerciceId === barbellBench.id,
      ),
    ).toBe(false);
  });

  it('préserve l’équilibre poussée/tirage lors des ajustements de volume', () => {
    const secondPush = findCatalogExercise(
      (e) =>
        e.id !== barbellBench.id &&
        e.materiel === 'Haltères' &&
        getPushPullRole(classifyMovementPattern(e)) === 'push',
    );

    // Programme déjà déséquilibré en poussée (4 + 4 = 8 push sets vs 4 pull sets)
    const unbalancedProg: Programme = {
      id: 4,
      nom: 'Upper déséquilibré',
      actif: true,
      exercices: [
        { exerciceId: barbellBench.id, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
        { exerciceId: secondPush.id, ordre: 2, nombreSeries: 4, repetitionsMin: 10, repetitionsMax: 12 },
        { exerciceId: cableRow.id, ordre: 3, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    };

    const ratioCheck = computeProgrammePushPullVolume(unbalancedProg);
    expect(ratioCheck.pushSets).toBe(8);
    expect(ratioCheck.pullSets).toBe(4);

    // 3 séances faciles sur secondPush avec reps à 10 (sous max 12) qui tenteraient +1 série sans garde-fou
    const history = [7, 4, 1].map((daysAgo, idx) =>
      makeCompletedSeance({
        id: 400 + idx,
        programmeId: 4,
        nomProgramme: unbalancedProg.nom,
        daysAgo,
        rpeGlobal: 6,
        fatigueRessentie: 1,
        exercises: [
          {
            cat: barbellBench,
            nombreSeries: 4,
            min: 8,
            max: 12,
            sets: makeValidatedSets(1 + idx * 30, [9, 9, 9, 9], 55),
          },
          {
            cat: secondPush,
            nombreSeries: 4,
            min: 10,
            max: 12,
            sets: makeValidatedSets(10 + idx * 30, [10, 10, 10, 10], 14),
          },
          {
            cat: cableRow,
            nombreSeries: 4,
            min: 8,
            max: 12,
            sets: makeValidatedSets(20 + idx * 30, [9, 9, 9, 9], 45),
          },
        ],
      }),
    );

    const proposals = generateAdaptationProposals(buildBaseDb([unbalancedProg], history));
    const pushVolumeUp = proposals.find(
      (p) =>
        p.type === 'adjust_sets' &&
        (p.exerciceId === barbellBench.id || p.exerciceId === secondPush.id) &&
        (p.nouveauSeries ?? 0) > 4,
    );
    expect(pushVolumeUp).toBeUndefined();
  });

  it('distingue fatigue musculaire locale et fatigue générale réelle sans fusionner les jours', () => {
    const progPush: Programme = {
      id: 5,
      nom: 'Push',
      actif: true,
      joursPlanifies: ['Lun', 'Jeu'],
      exercices: [
        { exerciceId: barbellBench.id, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
        { exerciceId: cableRow.id, ordre: 2, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    };
    const progLegs: Programme = {
      id: 6,
      nom: 'Jambes',
      actif: true,
      joursPlanifies: ['Mer'],
      exercices: [
        { exerciceId: barbellSquat.id, ordre: 1, nombreSeries: 4, repetitionsMin: 6, repetitionsMax: 10 },
      ],
    };

    // Cas A : fatigue locale sur barbellBench uniquement (2 séances en chute, RPE global modéré, jambes OK)
    const localBench1 = makeCompletedSeance({
      id: 501,
      programmeId: 5,
      nomProgramme: progPush.nom,
      daysAgo: 5,
      rpeGlobal: 8,
      fatigueRessentie: 2,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 4,
          min: 8,
          max: 12,
          sets: makeValidatedSets(1, [9, 8, 6, 5], 70),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(10, [10, 10, 10], 45),
        },
      ],
    });
    const localBench2 = makeCompletedSeance({
      id: 502,
      programmeId: 5,
      nomProgramme: progPush.nom,
      daysAgo: 2,
      rpeGlobal: 8,
      fatigueRessentie: 3,
      exercises: [
        {
          cat: barbellBench,
          nombreSeries: 4,
          min: 8,
          max: 12,
          sets: makeValidatedSets(20, [9, 7, 6, 5], 70),
        },
        {
          cat: cableRow,
          nombreSeries: 3,
          min: 8,
          max: 12,
          sets: makeValidatedSets(30, [10, 10, 10], 45),
        },
      ],
    });
    const legsFresh = makeCompletedSeance({
      id: 503,
      programmeId: 6,
      nomProgramme: progLegs.nom,
      daysAgo: 3,
      rpeGlobal: 7,
      fatigueRessentie: 2,
      exercises: [
        {
          cat: barbellSquat,
          nombreSeries: 4,
          min: 6,
          max: 10,
          sets: makeValidatedSets(40, [8, 8, 8, 8], 80),
        },
      ],
    });

    const localProps = generateAdaptationProposals(
      buildBaseDb([progPush, progLegs], [localBench1, localBench2, legsFresh]),
    );
    expect(localProps.some((p) => p.type === 'deload_week')).toBe(false);
    const localReduce = localProps.find(
      (p) =>
        p.type === 'adjust_sets' &&
        p.exerciceId === barbellBench.id &&
        p.nouveauSeries === 3 &&
        p.adaptationScope === 'locale',
    );
    expect(localReduce).toBeDefined();

    // Cas B : fatigue systémique réelle (>= 3 séances récentes sur plusieurs programmes, fatigue >= 4.2, RPE >= 9)
    const sys1 = makeCompletedSeance({
      id: 511,
      programmeId: 5,
      nomProgramme: progPush.nom,
      daysAgo: 6,
      rpeGlobal: 9,
      fatigueRessentie: 4,
      exercises: [
        { cat: barbellBench, nombreSeries: 4, min: 8, max: 12, sets: makeValidatedSets(1, [8, 8, 7, 7], 70) },
        { cat: cableRow, nombreSeries: 3, min: 8, max: 12, sets: makeValidatedSets(10, [8, 8, 8], 45) },
      ],
    });
    const sys2 = makeCompletedSeance({
      id: 512,
      programmeId: 6,
      nomProgramme: progLegs.nom,
      daysAgo: 4,
      rpeGlobal: 9,
      fatigueRessentie: 5,
      exercises: [
        { cat: barbellSquat, nombreSeries: 4, min: 6, max: 10, sets: makeValidatedSets(20, [6, 6, 6, 5], 80) },
      ],
    });
    const sys3 = makeCompletedSeance({
      id: 513,
      programmeId: 5,
      nomProgramme: progPush.nom,
      daysAgo: 1,
      rpeGlobal: 10,
      fatigueRessentie: 4,
      exercises: [
        { cat: barbellBench, nombreSeries: 4, min: 8, max: 12, sets: makeValidatedSets(30, [8, 7, 6, 6], 70) },
        { cat: cableRow, nombreSeries: 3, min: 8, max: 12, sets: makeValidatedSets(40, [8, 8, 7], 45) },
      ],
    });

    const sysDb = buildBaseDb([progPush, progLegs], [sys1, sys2, sys3]);
    const sysProps = generateAdaptationProposals(sysDb);
    const deload = sysProps.find((p) => p.type === 'deload_week');
    expect(deload).toBeDefined();
    expect(deload?.adaptationScope).toBe('generale');

    const afterDeload = applyAdaptationProposal(
      { ...sysDb, adaptationProposals: sysProps },
      deload!.id,
    );
    const updatedTargetProg = afterDeload.programmes.find((p) => p.id === deload!.programmeId);
    const untouchedOtherProg = afterDeload.programmes.find((p) => p.id !== deload!.programmeId);
    // Vérifier conservation intégrale des jours planifiés (pas de fusion en 1 séance)
    expect(updatedTargetProg?.joursPlanifies).toEqual(['Lun', 'Jeu']);
    expect(untouchedOtherProg?.joursPlanifies).toEqual(['Mer']);
  });

  it('applique strictement le filtre de sécurité étape 2 et respecte le refus explicite de l’utilisateur', () => {
    // Trouver un exercice incompatible avec limitation bas_du_dos
    const backIncompatible = findCatalogExercise(
      (e) => assessExerciseSafety(e, ['bas_du_dos']).verdict === 'incompatible',
    );
    // Trouver un exercice classé prudence (non validé individuellement) avec genoux
    const kneePrudence = findCatalogExercise(
      (e) => assessExerciseSafety(e, ['genoux']).verdict === 'prudence',
    );

    const prog: Programme = {
      id: 7,
      nom: 'Full Body',
      actif: true,
      salleId: 1,
      joursPlanifies: ['Lun', 'Mer', 'Ven'],
      exercices: [
        { exerciceId: backIncompatible.id, ordre: 1, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
        { exerciceId: barbellBench.id, ordre: 2, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    };

    const db = buildBaseDb([prog], []);
    db.profile = {
      ...db.profile!,
      limitations: ['bas_du_dos', 'genoux'],
      validatedCautionExerciseIds: [],
    };

    const proposals = generateAdaptationProposals(db);
    const replaceProp = proposals.find(
      (p) => p.type === 'replace_exercise' && p.exerciceId === backIncompatible.id,
    );
    expect(replaceProp).toBeDefined();
    if (replaceProp?.remplacementExerciceId) {
      const repCat = EXERCICES_CATALOG.find((e) => e.id === replaceProp.remplacementExerciceId)!;
      expect(assessExerciseSafety(repCat, ['bas_du_dos', 'genoux']).verdict).toBe('compatible');
    }

    // Refuser la proposition ne modifie rien
    const dbWithProps: WorkoutDatabase = { ...db, adaptationProposals: proposals };
    const afterReject = rejectAdaptationProposal(dbWithProps, replaceProp!.id);
    expect(afterReject.programmes[0].exercices[0].exerciceId).toBe(backIncompatible.id);
    expect(afterReject.adaptationHistory ?? []).toHaveLength(0);
    expect(
      afterReject.adaptationProposals?.find((p) => p.id === replaceProp!.id)?.statut,
    ).toBe('refusee');

    // Tenter d’appliquer une proposition falsifiée pointant vers un exercice prudence non validé -> bloqué
    const unsafeForcedProposalDb: WorkoutDatabase = {
      ...db,
      adaptationProposals: [
        {
          id: 'forced-unsafe-replace',
          semaineCle: '2026-W50',
          type: 'replace_exercise',
          titre: 'Remplacement forcé',
          raison: 'Test sécurité',
          programmeId: 7,
          nomProgramme: prog.nom,
          exerciceId: backIncompatible.id,
          remplacementExerciceId: kneePrudence.id,
          statut: 'en_attente',
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const blockedDb = applyAdaptationProposal(unsafeForcedProposalDb, 'forced-unsafe-replace');
    expect(blockedDb.programmes[0].exercices[0].exerciceId).toBe(backIncompatible.id);
    expect(blockedDb.adaptationHistory ?? []).toHaveLength(0);
  });

  it('ne fusionne jamais plusieurs jours planifiés lors d’une réorganisation de planning et préserve le bilan hebdomadaire', () => {
    const prog: Programme = {
      id: 8,
      nom: 'Split 3J',
      actif: true,
      joursPlanifies: ['Lun', 'Mer', 'Ven'],
      exercices: [
        { exerciceId: barbellBench.id, ordre: 1, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    };

    const missed1: Seance = {
      id: 801,
      programmeId: 8,
      nomProgramme: prog.nom,
      date: isoDaysAgo(4),
      statut: 'manquee',
      abandonnee: false,
      exercices: [],
    };
    const missed2: Seance = {
      id: 802,
      programmeId: 8,
      nomProgramme: prog.nom,
      date: isoDaysAgo(2),
      statut: 'manquee',
      abandonnee: false,
      exercices: [],
    };

    const db = buildBaseDb([prog], [missed1, missed2]);
    const summary = computeWeeklyAnalysis(db);
    expect(summary.seancesManquees).toBe(2);
    expect(summary.seancesCompletes).toBe(0);

    const proposals = generateAdaptationProposals(db);
    const reorg = proposals.find((p) => p.type === 'reorganize_schedule');
    expect(reorg).toBeDefined();
    // Conserve bien 3 jours (ne réduit pas ['Lun','Mer','Ven'] à 1 seul jour)
    expect(reorg?.nouveauJours?.length).toBe(3);
  });
});
