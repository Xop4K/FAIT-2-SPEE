import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  applyCatchUpPlan,
  CATCH_UP_HORIZON_DAYS,
  evaluateCatchUpOptions,
  getMissedCatchUpCandidates,
  isEligibleForCatchUp,
  toLocalDateKey,
} from '../src/services/catchUpPlanner';
import {
  computeHomeStats,
  createInitialDatabase,
  exportDatabaseJson,
  generatePlanning,
  importDatabaseJson,
  startScheduledSeance,
  validateAndSanitizeDatabase,
} from '../src/services/storage';
import type { Programme, Seance, WorkoutDatabase } from '../src/types/workout';

function makeExercise(
  id: number,
  exerciceId: number,
  nom: string,
  sets: number,
  repsMin: number,
  repsMax: number,
  muscles: Array<{ muscle: string; role: 'principal' | 'secondaire' }>,
) {
  return {
    id,
    exerciceId,
    nom,
    materiel: 'Haltères',
    ordre: 1,
    nombreSeries: sets,
    repetitionsMin: repsMin,
    repetitionsMax: repsMax,
    statut: 'en_attente' as const,
    muscles,
    series: Array.from({ length: sets }, (_, i) => ({
      id: id * 10 + i + 1,
      numero: i + 1,
      charge: null,
      repetitions: null,
      statut: 'en_attente' as const,
    })),
  };
}

function makeBaseDb(now: Date): { db: WorkoutDatabase; todayKey: string } {
  const todayKey = toLocalDateKey(now);
  const db = createInitialDatabase();
  db.profile = {
    age: 30,
    tailleCm: 178,
    poidsKg: 76,
    niveau: 'intermediaire',
    ancienneteMois: 18,
    objectifs: ['prise_masse'],
    objectifPrincipal: 'prise_masse',
    prioritesMusculaires: [],
    seancesParSemaine: 3,
    joursDisponibles: ['Lun', 'Mer', 'Ven'],
    dureeMaxSeanceMin: 60,
    sallePrefereeId: null,
    materielsPreferes: [],
    materielsEvites: [],
    exercicesFavorisIds: [],
    exercicesEvitesIds: [],
    limitations: [],
    organisationPreferee: 'equilibre',
    questionnaireComplete: true,
  };
  return { db, todayKey };
}

function addProgramme(db: WorkoutDatabase, prog: Programme) {
  db.programmes.push(prog);
  db.nextIds.programme = Math.max(db.nextIds.programme, prog.id + 1);
}

function addSeance(db: WorkoutDatabase, seance: Seance) {
  db.seances.push(seance);
  db.nextIds.seance = Math.max(db.nextIds.seance, seance.id + 1);
}

describe('Missed workout catch-up planner', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('uses a 14-day rolling horizon and rejects dates outside [today, today+13]', () => {
    const now = new Date(2026, 11, 23, 10, 0, 0); // Wed 2026-12-23
    const { db, todayKey } = makeBaseDb(now);
    const yesterday = addDaysToDateKey(todayKey, -1);

    addSeance(db, {
      id: 1,
      programmeId: 10,
      nomProgramme: 'Push',
      date: yesterday,
      statut: 'manquee',
      abandonnee: false,
      exercices: [
        makeExercise(1, 10025, 'Développé couché', 4, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
          { muscle: 'Triceps', role: 'secondaire' },
        ]),
      ],
    });

    const evalRes = evaluateCatchUpOptions(db, 1, now);
    expect(CATCH_UP_HORIZON_DAYS).toBe(14);
    expect(evalRes.horizonDays).toBe(14);
    expect(evalRes.options).toHaveLength(14);
    expect(evalRes.options[0].dateKey).toBe(todayKey);
    expect(evalRes.options[13].dateKey).toBe(addDaysToDateKey(todayKey, 13));

    expect(() =>
      applyCatchUpPlan(db, { seanceId: 1, targetDateKey: yesterday, now }),
    ).toThrow();
    expect(() =>
      applyCatchUpPlan(db, {
        seanceId: 1,
        targetDateKey: addDaysToDateKey(todayKey, 14),
        now,
      }),
    ).toThrow();
  });

  it('strictly excludes abandoned sessions from catch-up candidates and application', () => {
    const now = new Date(2026, 11, 23, 10, 0, 0);
    const { db, todayKey } = makeBaseDb(now);

    const abandoned: Seance = {
      id: 1,
      programmeId: 10,
      nomProgramme: 'Push abandonné',
      date: addDaysToDateKey(todayKey, -1),
      statut: 'manquee',
      abandonnee: true,
      exercices: [
        {
          ...makeExercise(1, 10025, 'Développé couché', 3, 8, 12, [
            { muscle: 'Pectoraux', role: 'principal' },
          ]),
          series: [
            { id: 11, numero: 1, charge: 80, repetitions: 10, statut: 'validee' },
            { id: 12, numero: 2, charge: null, repetitions: null, statut: 'non_effectuee' },
            { id: 13, numero: 3, charge: null, repetitions: null, statut: 'non_effectuee' },
          ],
        },
      ],
    };

    const untouchedMissed: Seance = {
      id: 2,
      programmeId: 11,
      nomProgramme: 'Pull manqué',
      date: addDaysToDateKey(todayKey, -2),
      statut: 'manquee',
      abandonnee: false,
      exercices: [
        makeExercise(2, 10001, 'Rowing', 4, 8, 12, [
          { muscle: 'Dos', role: 'principal' },
        ]),
      ],
    };

    addSeance(db, abandoned);
    addSeance(db, untouchedMissed);

    expect(isEligibleForCatchUp(abandoned)).toBe(false);
    expect(isEligibleForCatchUp(untouchedMissed)).toBe(true);
    expect(getMissedCatchUpCandidates(db).map((s) => s.id)).toEqual([2]);
    expect(() => evaluateCatchUpOptions(db, 1, now)).toThrow();
    expect(() =>
      applyCatchUpPlan(db, { seanceId: 1, targetDateKey: todayKey, now }),
    ).toThrow();
  });

  it('preserves exact session identity, exercises, sets, reps, and original date', () => {
    const now = new Date(2026, 11, 23, 10, 0, 0);
    const { db, todayKey } = makeBaseDb(now);
    const originalDate = addDaysToDateKey(todayKey, -2);
    const targetDate = addDaysToDateKey(todayKey, 1);

    const originalEx = makeExercise(50, 10025, 'Développé couché', 4, 6, 8, [
      { muscle: 'Pectoraux', role: 'principal' },
      { muscle: 'Triceps', role: 'secondaire' },
    ]);

    addSeance(db, {
      id: 77,
      programmeId: 10,
      nomProgramme: 'Push Force',
      date: originalDate,
      statut: 'manquee',
      abandonnee: false,
      exercices: [originalEx],
    });

    const first = applyCatchUpPlan(db, { seanceId: 77, targetDateKey: targetDate, now });
    expect(first.db.seances).toHaveLength(1);
    expect(first.seance.id).toBe(77);
    expect(first.seance.programmeId).toBe(10);
    expect(first.seance.nomProgramme).toBe('Push Force');
    expect(first.seance.statut).toBe('prevue');
    expect(first.seance.date).toBe(targetDate);
    expect(first.seance.dateInitialePrevue).toBe(originalDate);
    expect(first.seance.estRattrapage).toBe(true);
    expect(first.seance.exercices).toEqual([originalEx]);

    // If missed again and rescheduled a second time, keep very first dateInitialePrevue
    first.seance.statut = 'manquee';
    const secondTarget = addDaysToDateKey(todayKey, 3);
    const second = applyCatchUpPlan(first.db, {
      seanceId: 77,
      targetDateKey: secondTarget,
      now,
    });
    expect(second.seance.dateInitialePrevue).toBe(originalDate);
    expect(second.seance.date).toBe(secondTarget);
  });

  it('survives generatePlanning, programme sync, and JSON round-trip with no deletion or duplicates', () => {
    const now = new Date();
    const { db, todayKey } = makeBaseDb(now);
    const tomorrowKey = addDaysToDateKey(todayKey, 1);

    // Find a weekday NOT equal to tomorrow so tomorrow is a rest day
    const weekdays = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'] as const;
    const tomorrowWd = weekdays[new Date(`${tomorrowKey}T12:00:00`).getDay()];
    const scheduledWd = weekdays[(new Date(`${todayKey}T12:00:00`).getDay() + 3) % 7];
    expect(scheduledWd).not.toBe(tomorrowWd);

    addProgramme(db, {
      id: 10,
      nom: 'Push',
      actif: true,
      salleId: null,
      joursPlanifies: [scheduledWd],
      exercices: [
        { exerciceId: 10025, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    });

    const originalDate = addDaysToDateKey(todayKey, -1);
    const missedEx = makeExercise(99, 10025, 'Exercice original', 5, 5, 5, [
      { muscle: 'Pectoraux', role: 'principal' },
    ]);
    addSeance(db, {
      id: 42,
      programmeId: 10,
      nomProgramme: 'Push',
      date: originalDate,
      statut: 'manquee',
      abandonnee: false,
      exercices: [missedEx],
    });

    const res = applyCatchUpPlan(db, {
      seanceId: 42,
      targetDateKey: tomorrowKey,
      now,
    });

    // Simulate editing the programme (syncSet) and running generatePlanning()
    const editedDb: WorkoutDatabase = {
      ...res.db,
      programmes: res.db.programmes.map((p) =>
        p.id === 10
          ? {
              ...p,
              exercices: [
                { exerciceId: 10001, ordre: 1, nombreSeries: 2, repetitionsMin: 15, repetitionsMax: 20 },
              ],
            }
          : p,
      ),
    };

    const afterPlanning = generatePlanning(editedDb, {
      syncUnstartedFutureSeancesForProgrammeIds: new Set([10]),
    });

    const caughtUp = afterPlanning.seances.find((s) => s.id === 42);
    expect(caughtUp).toBeDefined();
    expect(caughtUp?.date).toBe(tomorrowKey);
    expect(caughtUp?.estRattrapage).toBe(true);
    expect(caughtUp?.dateInitialePrevue).toBe(originalDate);
    // Original exercises/sets/reps strictly preserved despite syncSet
    expect(caughtUp?.exercices).toEqual([missedEx]);

    // No duplicate on originalDate
    const onOriginalDate = afterPlanning.seances.filter(
      (s) => s.programmeId === 10 && s.date === originalDate,
    );
    expect(onOriginalDate).toHaveLength(0);

    // JSON export -> sanitize -> import round-trip preserves metadata & technical workout fields
    const json = exportDatabaseJson(afterPlanning);
    const sanitized = validateAndSanitizeDatabase(JSON.parse(json));
    const reimported = importDatabaseJson(json);
    for (const checkDb of [sanitized, reimported]) {
      const s = checkDb.seances.find((item) => item.id === 42);
      expect(s?.estRattrapage).toBe(true);
      expect(s?.dateInitialePrevue).toBe(originalDate);
      expect(s?.exercices).toHaveLength(1);
      expect(s?.exercices[0]).toMatchObject({
        id: 99,
        exerciceId: 10025,
        nom: 'Exercice original',
        ordre: 1,
        nombreSeries: 5,
        repetitionsMin: 5,
        repetitionsMax: 5,
        series: missedEx.series,
      });
    }
  });

  it('detects muscle recovery conflicts, never recommends avoid dates, and accounts for projected days 7..13', () => {
    const now = new Date(2026, 11, 23, 10, 0, 0); // Wed 2026-12-23
    const { db, todayKey } = makeBaseDb(now);

    // Recurring Pectoraux programme every Wednesday (projected onto Wed 2026-12-30, offset +7!)
    addProgramme(db, {
      id: 20,
      nom: 'Pecs Mercredi',
      actif: true,
      salleId: null,
      joursPlanifies: ['Mer'],
      exercices: [
        { exerciceId: 10025, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    });

    // Completed heavy Chest session today (Wed 2026-12-23)
    addSeance(db, {
      id: 1,
      programmeId: 20,
      nomProgramme: 'Pecs Mercredi',
      date: todayKey,
      statut: 'terminee',
      abandonnee: false,
      exercices: [
        makeExercise(1, 10025, 'Développé couché', 4, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
          { muscle: 'Triceps', role: 'secondaire' },
        ]),
      ],
    });

    // Missed heavy Chest session from Monday (2026-12-21)
    addSeance(db, {
      id: 2,
      programmeId: 21,
      nomProgramme: 'Push Manqué',
      date: addDaysToDateKey(todayKey, -2),
      statut: 'manquee',
      abandonnee: false,
      exercices: [
        makeExercise(2, 10025, 'Développé incliné', 4, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
          { muscle: 'Épaules', role: 'secondaire' },
        ]),
      ],
    });

    const evalRes = evaluateCatchUpOptions(db, 2, now);
    const byDate = new Map(evalRes.options.map((o) => [o.dateKey, o]));

    // Today (same day) and tomorrow (+1, 24h after heavy chest) must be avoid
    expect(byDate.get(todayKey)?.status).toBe('avoid');
    expect(byDate.get(addDaysToDateKey(todayKey, 1))?.status).toBe('avoid');
    expect(byDate.get(addDaysToDateKey(todayKey, 1))?.conflicts[0].primaryMuscles).toContain(
      'Pectoraux',
    );

    // Day +2 (48h gap) is recommended
    expect(byDate.get(addDaysToDateKey(todayKey, 2))?.status).toBe('recommended');

    // Projected day +7 (Wed 2026-12-30) and neighbors (+6, +8) are avoid!
    expect(byDate.get(addDaysToDateKey(todayKey, 7))?.status).toBe('avoid');
    expect(byDate.get(addDaysToDateKey(todayKey, 7))?.conflicts[0].isProjected).toBe(true);
    expect(byDate.get(addDaysToDateKey(todayKey, 6))?.status).toBe('avoid');
    expect(byDate.get(addDaysToDateKey(todayKey, 8))?.status).toBe('avoid');

    // No 'avoid' slot may ever appear in recommendedOptions
    expect(evalRes.recommendedOptions.every((o) => o.status === 'recommended')).toBe(true);
  });

  it('never moves another session without explicit confirmation, and moves only that single session when confirmed', () => {
    const now = new Date();
    const { db, todayKey } = makeBaseDb(now);
    const tomorrowKey = addDaysToDateKey(todayKey, 1);
    const dayPlus4Key = addDaysToDateKey(todayKey, 4);

    addProgramme(db, {
      id: 30,
      nom: 'Push Future',
      actif: true,
      salleId: null,
      joursPlanifies: [],
      exercices: [
        { exerciceId: 10025, ordre: 1, nombreSeries: 4, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    });

    // Missed heavy chest
    addSeance(db, {
      id: 1,
      programmeId: 30,
      nomProgramme: 'Push Manqué',
      date: addDaysToDateKey(todayKey, -1),
      statut: 'manquee',
      abandonnee: false,
      exercices: [
        makeExercise(1, 10025, 'Développé couché', 4, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
        ]),
      ],
    });

    // Single planned future chest session on tomorrow
    addSeance(db, {
      id: 2,
      programmeId: 30,
      nomProgramme: 'Push Future',
      date: tomorrowKey,
      statut: 'prevue',
      abandonnee: false,
      exercices: [
        makeExercise(2, 10025, 'Développé haltères', 4, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
        ]),
      ],
    });

    // Unrelated future legs session on day +4 (must NEVER be shifted!)
    addSeance(db, {
      id: 3,
      programmeId: 31,
      nomProgramme: 'Legs',
      date: dayPlus4Key,
      statut: 'prevue',
      abandonnee: false,
      exercices: [
        makeExercise(3, 10040, 'Squat', 4, 8, 12, [
          { muscle: 'Quadriceps', role: 'principal' },
        ]),
      ],
    });

    const evalRes = evaluateCatchUpOptions(db, 1, now);
    const todayOpt = evalRes.options.find((o) => o.dateKey === todayKey)!;
    expect(todayOpt.status).toBe('avoid');
    expect(todayOpt.moveSuggestion).not.toBeNull();
    expect(todayOpt.moveSuggestion?.seanceId).toBe(2);

    // 1) Without explicit confirmation -> NO other session moves!
    const withoutMove = applyCatchUpPlan(db, {
      seanceId: 1,
      targetDateKey: todayKey,
      confirmedMoveSuggestion: null,
      now,
    });
    expect(withoutMove.movedSeance).toBeNull();
    expect(withoutMove.db.seances.find((s) => s.id === 2)?.date).toBe(tomorrowKey);
    expect(withoutMove.db.seances.find((s) => s.id === 3)?.date).toBe(dayPlus4Key);

    // 2) With explicit confirmation -> ONLY session #2 moves; session #3 stays untouched
    const withMove = applyCatchUpPlan(db, {
      seanceId: 1,
      targetDateKey: todayKey,
      confirmedMoveSuggestion: todayOpt.moveSuggestion,
      now,
    });
    expect(withMove.movedSeance?.id).toBe(2);
    const moved = withMove.db.seances.find((s) => s.id === 2)!;
    expect(moved.date).toBe(todayOpt.moveSuggestion!.toDateKey);
    expect(moved.dateInitialePrevue).toBe(tomorrowKey);
    expect(moved.estDeplacee).toBe(true);
    expect(withMove.db.seances.find((s) => s.id === 3)?.date).toBe(dayPlus4Key);

    // Ensure generatePlanning keeps moved session on its new rest day and never duplicates original slot
    const tomorrowWd = (['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'] as const)[
      new Date(`${tomorrowKey}T12:00:00`).getDay()
    ];
    const dbWithRecurrence: WorkoutDatabase = {
      ...withMove.db,
      programmes: withMove.db.programmes.map((p) =>
        p.id === 30 ? { ...p, joursPlanifies: [tomorrowWd] } : p,
      ),
    };
    const afterPlan = generatePlanning(dbWithRecurrence);
    expect(afterPlan.seances.find((s) => s.id === 2)?.date).toBe(
      todayOpt.moveSuggestion!.toDateKey,
    );
    expect(
      afterPlan.seances.filter((s) => s.programmeId === 30 && s.date === tomorrowKey),
    ).toHaveLength(0);
  });

  it('keeps home stats accurate and starts caught-up session with intact timer state', () => {
    const now = new Date();
    const { db, todayKey } = makeBaseDb(now);

    addSeance(db, {
      id: 10,
      programmeId: 1,
      nomProgramme: 'Full Body',
      date: addDaysToDateKey(todayKey, -1),
      statut: 'manquee',
      abandonnee: false,
      exercices: [
        makeExercise(10, 10025, 'Développé couché', 3, 8, 12, [
          { muscle: 'Pectoraux', role: 'principal' },
        ]),
      ],
    });

    expect(computeHomeStats(db)).toMatchObject({ terminees: 0, manquees: 1, planifiees: 0 });

    const planned = applyCatchUpPlan(db, {
      seanceId: 10,
      targetDateKey: todayKey,
      now,
    });
    expect(computeHomeStats(planned.db)).toMatchObject({
      terminees: 0,
      manquees: 0,
      planifiees: 1,
    });

    const started = startScheduledSeance(planned.db, 10);
    expect(started.seance.id).toBe(10);
    expect(started.seance.statut).toBe('en_cours');
    expect(started.seance.estRattrapage).toBe(true);
    expect(started.seance.dateInitialePrevue).toBe(addDaysToDateKey(todayKey, -1));
    expect(typeof started.seance.startedAtMs).toBe('number');
    expect((started.seance.startedAtMs ?? 0) > 0).toBe(true);
  });
});
