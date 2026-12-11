import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { EXERCICES_CATALOG } from '../src/data/catalog';
import {
  applyAdaptationProposal,
  generateAdaptationProposals,
  rejectAdaptationProposal,
} from '../src/services/adaptationEngine';
import { mergeCsvIntoDatabase } from '../src/services/csvImport';
import { publishStorageStatus } from '../src/services/localPersistence';
import {
  generateThreeProgrammes,
  getSimilarExerciseReplacementsWithSafety,
} from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import {
  applyGeneratedProgrammeOption,
  computeHomeStats,
  computeSeanceVolume,
  createDefaultUserProfile,
  createInitialDatabase,
  exportDatabaseJson,
  generatePlanning,
  getBestExerciseRecords,
  getEvolutionExercice,
  getEvolutionProgramme,
  getNextScheduledSeance,
  hydrateFromPrimaryStorage,
  importDatabaseJson,
  loadDatabase,
  recordWorkoutDurationSample,
  restoreFromBackupSnapshot,
  saveDatabase,
  startScheduledSeance,
} from '../src/services/storage';
import { adaptWorkoutToDuration, DEFAULT_TRANSITION_SETTINGS } from '../src/services/workoutAdapter';
import type {
  AdaptationProposal,
  ExerciceCatalogItem,
  Salle,
  Seance,
  UserProfile,
  WorkoutDatabase,
} from '../src/types/workout';

function isoDaysOffset(daysOffset: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTodayWeekdayFr(): UserProfile['joursDisponibles'][number] {
  const map: UserProfile['joursDisponibles'][number][] = [
    'Dim',
    'Lun',
    'Mar',
    'Mer',
    'Jeu',
    'Ven',
    'Sam',
  ];
  return map[new Date().getDay()];
}

function findCatalogExercise(predicate: (ex: ExerciceCatalogItem) => boolean): ExerciceCatalogItem {
  const found = EXERCICES_CATALOG.find(predicate);
  if (!found) {
    throw new Error('Aucun exercice catalogue correspondant trouvé pour le test E2E.');
  }
  return found;
}

describe('Parcours E2E complets FAIT 2 SPEE (Étape 6)', () => {
  beforeEach(() => {
    localStorage.clear();
    publishStorageStatus(null);
  });

  it('1. Premier lancement : onboarding ignoré puis complété et persistant après rechargement', async () => {
    const initial = loadDatabase();
    expect(initial.programmes).toHaveLength(0);
    expect(initial.seances).toHaveLength(0);
    expect(initial.profile).toBeUndefined();

    // Parcours "Passer" -> ne doit pas bloquer, persiste questionnaireIgnore = true
    const skippedDb: WorkoutDatabase = {
      ...initial,
      profile: {
        ...createDefaultUserProfile(),
        questionnaireIgnore: true,
      },
    };
    saveDatabase(skippedDb);

    // Ensuite l'utilisateur complète l'onboarding
    const completedProfile: UserProfile = {
      ...createDefaultUserProfile(),
      questionnaireComplete: true,
      questionnaireIgnore: false,
      niveau: 'intermediaire',
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 50,
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse', 'force'],
      prioritesMusculaires: ['Dos', 'Pectoraux'],
      limitations: ['bas_du_dos'],
    };
    saveDatabase({ ...skippedDb, profile: completedProfile });

    const hydrated = await hydrateFromPrimaryStorage(skippedDb);
    expect(hydrated.db.profile?.questionnaireComplete).toBe(true);
    expect(hydrated.db.profile?.limitations).toEqual(['bas_du_dos']);
    expect(hydrated.db.profile?.objectifs).toEqual(['prise_masse', 'force']);
  });

  it('2 & 3. Génération 3 stratégies distinctes, édition/ajout programme synchronisant le futur, et suppression nettoyant le planning', () => {
    const salle: Salle = {
      id: 1,
      nom: 'Home Gym Complet',
      materiels: [
        'Poids du corps (sol)',
        'Haltères',
        'Barre droite',
        'Banc réglable',
        'Barre de traction',
        'Poulie / Câble',
      ],
      tempsTransition: {
        ...DEFAULT_TRANSITION_SETTINGS,
        barresSec: 55,
        pouliesSec: 45,
        halteresSec: 25,
      },
    };

    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      questionnaireComplete: true,
      niveau: 'intermediaire',
      seancesParSemaine: 3,
      dureeMaxSeanceMin: 60,
      objectifPrincipal: 'force',
      objectifs: ['force', 'endurance'],
      prioritesMusculaires: ['Dos'],
      sallePrefereeId: 1,
      joursDisponibles: [getTodayWeekdayFr(), 'Mer', 'Ven'],
      limitations: [],
    };

    const baseDb = createInitialDatabase();
    const options = generateThreeProgrammes(profile, [salle], baseDb.preferences);
    expect(options).toHaveLength(3);
    expect(options.map((o) => o.strategie)).toEqual(['equilibre', 'optimise', 'objectif']);

    for (const opt of options) {
      expect(opt.days.length).toBe(3);
      for (const day of opt.days) {
        expect(day.exercices.length).toBeGreaterThanOrEqual(3);
      }
    }

    // Application de la stratégie "objectif"
    const dbForApply: WorkoutDatabase = {
      ...baseDb,
      profile,
      salles: [salle],
    };
    const chosen = options.find((o) => o.strategie === 'objectif')!;
    const afterApply = applyGeneratedProgrammeOption(dbForApply, chosen.days, {
      strategie: chosen.strategie,
      salleId: chosen.salleId,
      rationale: chosen.rationale,
      reposSec: chosen.reposSec,
      replaceActiveProgrammes: true,
    });

    const firstProg = afterApply.programmes[0];
    expect(firstProg).toBeDefined();
    const futureScheduledBefore = afterApply.seances.filter(
      (s) => s.programmeId === firstProg.id && s.statut === 'prevue',
    );
    expect(futureScheduledBefore.length).toBeGreaterThanOrEqual(1);

    // Modification du programme (ajout d'un exercice catalogue) + sync explicite (comme App.tsx Étape 6)
    const extraEx = findCatalogExercise(
      (ex) => !firstProg.exercices.some((e) => e.exerciceId === ex.id),
    );
    const updatedProg = {
      ...firstProg,
      nom: `${firstProg.nom} Modifié`,
      exercices: [
        ...firstProg.exercices,
        {
          exerciceId: extraEx.id,
          ordre: firstProg.exercices.length + 1,
          nombreSeries: 3,
          repetitionsMin: 10,
          repetitionsMax: 12,
        },
      ],
    };
    const afterEdit = generatePlanning(
      {
        ...afterApply,
        programmes: afterApply.programmes.map((p) =>
          p.id === firstProg.id ? updatedProg : p,
        ),
      },
      { syncUnstartedFutureSeancesForProgrammeIds: new Set([firstProg.id]) },
    );

    const syncedFuture = afterEdit.seances.filter(
      (s) => s.programmeId === firstProg.id && s.statut === 'prevue',
    );
    expect(syncedFuture.length).toBeGreaterThanOrEqual(1);
    for (const future of syncedFuture) {
      expect(future.nomProgramme).toBe(`${firstProg.nom} Modifié`);
      expect(future.exercices.some((e) => e.exerciceId === extraEx.id)).toBe(true);
    }

    // Suppression logique du programme (actif = false) + generatePlanning -> nettoie immédiatement les séances prevue futures
    const afterDelete = generatePlanning({
      ...afterEdit,
      programmes: afterEdit.programmes.map((p) =>
        p.id === firstProg.id ? { ...p, actif: false } : p,
      ),
    });
    const remainingPrevue = afterDelete.seances.filter(
      (s) => s.programmeId === firstProg.id && s.statut === 'prevue',
    );
    expect(remainingPrevue).toHaveLength(0);
  });

  it('4 & 10. Salle personnalisée, estimation adaptée écourtée et apprentissage ciblé de la durée', () => {
    const exBar = findCatalogExercise((e) => /barre/i.test(e.materiel));
    const exDb = findCatalogExercise((e) => /halt[èe]re/i.test(e.materiel));
    const exBw = findCatalogExercise((e) => /poids du corps/i.test(e.materiel));

    const homeSalle: Salle = {
      id: 10,
      nom: 'Garage Minimal',
      typeSalle: 'modulable',
      materiels: ['Barre droite', 'Haltères', 'Poids du corps (sol)'],
      materielsPersonnalises: [
        {
          id: 101,
          nom: 'Barre droite réglable',
          categorieReference: 'Barre droite',
          tempsInstallationSec: 65,
        },
        {
          id: 102,
          nom: 'Haltères modulables',
          categorieReference: 'Haltères',
          tempsInstallationSec: 40,
        },
      ],
      tempsTransition: {
        ...DEFAULT_TRANSITION_SETTINGS,
        barresSec: 60,
        halteresSec: 45,
        changementExerciceSec: 30,
        deplacementSec: 15,
        demontagePourcent: 50,
        memeMaterielPourcent: 35,
      },
    };

    const inputs = [exBar, exDb, exBw].map((ex, i) => ({
      exerciceId: ex.id,
      nom: ex.nom,
      materiel: ex.materiel,
      ordre: i + 1,
      nombreSeries: 4,
      repetitionsMin: 8,
      repetitionsMax: 12,
      muscles: ex.muscles,
    }));

    const fullPlan = adaptWorkoutToDuration(inputs, null, 90, homeSalle.tempsTransition, {
      salle: homeSalle,
    });
    const shortPlan = adaptWorkoutToDuration(inputs, 15, 90, homeSalle.tempsTransition, {
      salle: homeSalle,
    });

    expect(fullPlan.dureeEstimeeInitialeMin).toBeGreaterThan(15);
    expect(shortPlan.estAdaptee).toBe(true);
    expect(shortPlan.dureeEstimeeAdapteeMin).toBeLessThanOrEqual(fullPlan.dureeEstimeeInitialeMin);
    expect(shortPlan.exercices.length).toBeGreaterThanOrEqual(1);

    // Démarrage séance puis clôture plus longue -> apprentissage des composantes
    const dbBase = createInitialDatabase();
    const progId = 42;
    const dbWithProg: WorkoutDatabase = {
      ...dbBase,
      salles: [homeSalle],
      programmes: [
        {
          id: progId,
          nom: 'Test Garage',
          actif: true,
          salleId: homeSalle.id,
          joursPlanifies: [getTodayWeekdayFr()],
          exercices: inputs.map((inp) => ({
            exerciceId: inp.exerciceId,
            ordre: inp.ordre,
            nombreSeries: inp.nombreSeries,
            repetitionsMin: inp.repetitionsMin,
            repetitionsMax: inp.repetitionsMax,
          })),
        },
      ],
    };
    const plannedDb = generatePlanning(dbWithProg);
    const nextPrevue = getNextScheduledSeance(plannedDb)!;
    const started = startScheduledSeance(plannedDb, nextPrevue.id, shortPlan);

    const finishedSeance: Seance = {
      ...started.seance,
      statut: 'terminee',
      abandonnee: false,
      dureeSecondes: 2100,
      exercices: started.seance.exercices.map((ex) => ({
        ...ex,
        statut: 'termine',
        series: ex.series.map((s) => ({
          ...s,
          charge: ex.materiel.toLowerCase().includes('poids du corps') ? 0 : 40,
          repetitions: ex.repetitionsMax,
          statut: 'validee',
        })),
      })),
    };

    const nextLearning = recordWorkoutDurationSample(started.db, finishedSeance);
    expect(nextLearning.nbSeancesApprises).toBe(1);
    expect(nextLearning.derniersEcarts).toHaveLength(1);
    expect(nextLearning.composantes).toBeDefined();
  });

  it('5, 6 & 7. Séance complète -> PR & stats -> propositions d’adaptation (acceptation appliquée vs refus sans effet)', () => {
    const barEx = findCatalogExercise(
      (e) =>
        /barre/i.test(e.materiel) &&
        e.muscles.some((m) => /pector/i.test(m.muscle) && m.role === 'principal'),
    );
    const pullEx = findCatalogExercise(
      (e) =>
        /halt[èe]re|poulie|barre/i.test(e.materiel) &&
        e.muscles.some((m) => /dos/i.test(m.muscle) && m.role === 'principal'),
    );

    const programme = {
      id: 77,
      nom: 'Upper Force E2E',
      actif: true,
      salleId: 1,
      joursPlanifies: [getTodayWeekdayFr(), 'Jeu'] as UserProfile['joursDisponibles'],
      exercices: [
        {
          exerciceId: barEx.id,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 10,
          chargeCibleKg: 60,
        },
        {
          exerciceId: pullEx.id,
          ordre: 2,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 10,
          chargeCibleKg: 30,
        },
      ],
    };

    const makeDone = (id: number, daysAgo: number, loadChest: number): Seance => ({
      id,
      programmeId: programme.id,
      nomProgramme: programme.nom,
      date: isoDaysOffset(-daysAgo),
      statut: 'terminee',
      abandonnee: false,
      dureeSecondes: 2400,
      rpeGlobal: 7,
      fatigueRessentie: 2,
      exercices: [
        {
          id: id * 100 + 1,
          exerciceId: barEx.id,
          nom: barEx.nom,
          materiel: barEx.materiel,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 10,
          statut: 'termine',
          muscles: barEx.muscles,
          series: [1, 2, 3].map((n) => ({
            id: id * 1000 + n,
            numero: n,
            charge: loadChest,
            repetitions: 10,
            statut: 'validee',
          })),
        },
        {
          id: id * 100 + 2,
          exerciceId: pullEx.id,
          nom: pullEx.nom,
          materiel: pullEx.materiel,
          ordre: 2,
          nombreSeries: 3,
          repetitionsMin: 8,
          repetitionsMax: 10,
          statut: 'termine',
          muscles: pullEx.muscles,
          series: [1, 2, 3].map((n) => ({
            id: id * 1000 + 10 + n,
            numero: n,
            charge: 30,
            repetitions: 9,
            statut: 'validee',
          })),
        },
      ],
    });

    const dbSeed: WorkoutDatabase = generatePlanning({
      ...createInitialDatabase(),
      salles: [
        {
          id: 1,
          nom: 'Salle complète',
          materiels: [
            'Barre droite',
            'Haltères',
            'Poulie / Câble',
            'Banc réglable',
            'Poids du corps (sol)',
          ],
        },
      ],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
        objectifPrincipal: 'prise_masse',
      },
      programmes: [programme],
      seances: [makeDone(1, 10, 55), makeDone(2, 6, 57.5), makeDone(3, 2, 60)],
    });

    // Statistiques & progression
    const bestRecords = getBestExerciseRecords(dbSeed, barEx.id);
    expect(bestRecords.hasHistory).toBe(true);
    expect(bestRecords.bestChargeKg).toBe(60);
    expect(computeSeanceVolume(dbSeed.seances[2])).toBeGreaterThan(0);

    const exCurve = getEvolutionExercice(dbSeed, barEx.nom);
    expect(exCurve).toHaveLength(3);
    expect(exCurve.map((p) => p.chargeMax)).toEqual([55, 57.5, 60]);

    const progCurve = getEvolutionProgramme(dbSeed, programme.nom);
    expect(progCurve).toHaveLength(3);

    const homeStats = computeHomeStats(dbSeed);
    expect(homeStats.terminees).toBe(3);

    // Génération de propositions puis test acceptation vs refus
    const proposals = generateAdaptationProposals(dbSeed);
    expect(proposals.length).toBeGreaterThan(0);

    const rejectedProp: AdaptationProposal = {
      ...proposals[0],
      id: 'prop-e2e-reject',
    };
    const acceptedProp: AdaptationProposal = {
      ...proposals[0],
      id: 'prop-e2e-accept',
    };

    const dbWithProps: WorkoutDatabase = {
      ...dbSeed,
      adaptationProposals: [rejectedProp, acceptedProp],
    };

    // Refus : seul le statut devient 'refusee', aucune modif du programme ni des séances futures
    const afterReject = rejectAdaptationProposal(dbWithProps, 'prop-e2e-reject');
    expect(
      (afterReject.adaptationProposals ?? []).find((p) => p.id === 'prop-e2e-reject')?.statut,
    ).toBe('refusee');
    expect(afterReject.programmes).toEqual(dbWithProps.programmes);
    expect(afterReject.seances).toEqual(dbWithProps.seances);

    // Acceptation : modification réelle du programme + future séance prevue synchronisée + historique
    const afterAccept = applyAdaptationProposal(afterReject, 'prop-e2e-accept');
    expect(
      (afterAccept.adaptationProposals ?? []).find((p) => p.id === 'prop-e2e-accept')?.statut,
    ).toBe('acceptee');
    expect((afterAccept.adaptationHistory ?? []).length).toBeGreaterThanOrEqual(1);
    const updatedFuture = afterAccept.seances.find(
      (s) => s.programmeId === programme.id && s.statut === 'prevue',
    );
    expect(updatedFuture).toBeDefined();
  });

  it('8. Sauvegarde JSON (>2 Mo jusqu’à 5 Mo), import CSV idempotent, gestion corruption et restauration snapshot', async () => {
    const base = createInitialDatabase();
    const firstEx = EXERCICES_CATALOG[0];
    const bulkSessions: Seance[] = [];
    // Fabriquer une base JSON valide > 2 Mo pour valider la limite unifiée à 5 Mo
    for (let i = 1; i <= 50; i++) {
      bulkSessions.push({
        id: i,
        programmeId: 1,
        nomProgramme: 'Archive Charge Test',
        date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        statut: 'terminee',
        abandonnee: false,
        dureeSecondes: 2400,
        commentairePostSeance: 'X'.repeat(45000),
        exercices: [
          {
            id: i * 10,
            exerciceId: firstEx.id,
            nom: firstEx.nom,
            materiel: firstEx.materiel,
            ordre: 1,
            nombreSeries: 3,
            repetitionsMin: 8,
            repetitionsMax: 12,
            statut: 'termine',
            muscles: firstEx.muscles,
            series: [
              { id: i * 100 + 1, numero: 1, charge: 50, repetitions: 10, statut: 'validee' },
            ],
          },
        ],
      });
    }

    const largeDb: WorkoutDatabase = {
      ...base,
      programmes: [
        {
          id: 1,
          nom: 'Archive Charge Test',
          actif: true,
          exercices: [
            {
              exerciceId: firstEx.id,
              ordre: 1,
              nombreSeries: 3,
              repetitionsMin: 8,
              repetitionsMax: 12,
            },
          ],
        },
      ],
      seances: bulkSessions,
    };

    const jsonLarge = exportDatabaseJson(largeDb);
    expect(Buffer.byteLength(jsonLarge, 'utf8')).toBeGreaterThan(2 * 1024 * 1024);
    expect(Buffer.byteLength(jsonLarge, 'utf8')).toBeLessThan(5 * 1024 * 1024);

    // Sauvegarder une base initiale saine avant import
    const smallDb: WorkoutDatabase = {
      ...base,
      programmes: [{ id: 9, nom: 'Initial Précieux', actif: true, exercices: [] }],
    };
    saveDatabase(smallDb);

    // Import JSON > 2 Mo et <= 5 Mo doit réussir et créer le snapshot pre_import
    const imported = importDatabaseJson(jsonLarge, smallDb);
    expect(imported.seances).toHaveLength(50);

    const restored = await restoreFromBackupSnapshot('pre_import');
    expect(restored.ok).toBe(true);
    expect(restored.db?.programmes.some((p) => p.nom === 'Initial Précieux')).toBe(true);

    // Import CSV réel (séparateur ;) idempotent
    const csvSample = [
      'Date;Jour;Statut;Exercice;Matériel;Rép.1;Rép.2;Rép.3;Charge;Séance réalisée (1/0);Séance prévue (1/0)',
      `01/05/2026;A;Réalisée;${firstEx.nom};${firstEx.materiel};10;10;10;42,5;1;0`,
    ].join('\n');
    const mergedOnce = mergeCsvIntoDatabase(csvSample, smallDb);
    expect(mergedOnce.importedSessions).toBe(1);
    const mergedTwice = mergeCsvIntoDatabase(csvSample, mergedOnce.db);
    expect(mergedTwice.importedSessions).toBe(0);
    expect(mergedTwice.skippedSessions).toBe(1);

    // Corruption JSON : doit lever une erreur explicite sans écraser la base sauvegardée
    expect(() => importDatabaseJson('{json-corrompu', mergedOnce.db)).toThrow();
  });

  it('9. Respect strict des limitations physiques en génération, remplacement, adaptation et pré-séance', () => {
    const incompatBackEx = findCatalogExercise(
      (ex) => assessExerciseSafety(ex, ['bas_du_dos']).verdict === 'incompatible',
    );
    const safeBackEx = findCatalogExercise(
      (ex) => assessExerciseSafety(ex, ['bas_du_dos']).verdict === 'compatible',
    );

    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      questionnaireComplete: true,
      limitations: ['bas_du_dos'],
      validatedCautionExerciseIds: [],
      exercicesFavorisIds: [incompatBackEx.id], // même favori, un exercice incompatible ne passe jamais
    };

    const baseDb = createInitialDatabase();
    // Génération : aucun incompatible ni prudence non validé
    const options = generateThreeProgrammes(profile, [], baseDb.preferences);
    for (const opt of options) {
      for (const day of opt.days) {
        for (const ex of day.exercices) {
          const item = EXERCICES_CATALOG.find((c) => c.id === ex.exerciceId)!;
          const report = assessExerciseSafety(item, ['bas_du_dos']);
          expect(report.verdict).toBe('compatible');
        }
      }
    }

    // Remplacement similaire : incompatible strictement exclu, prudence isolée avec validation requise
    const similar = getSimilarExerciseReplacementsWithSafety(
      safeBackEx.id,
      {
        limitations: ['bas_du_dos'],
        validatedCautionIds: new Set<number>(),
        salle: null,
        excludeIds: new Set<number>([safeBackEx.id]),
      },
      12,
    );
    for (const c of similar.compatible) {
      expect(assessExerciseSafety(c, ['bas_du_dos']).verdict).toBe('compatible');
    }
    for (const p of similar.caution) {
      expect(assessExerciseSafety(p.exercise, ['bas_du_dos']).verdict).toBe('prudence');
    }

    // Adaptation vers un exercice incompatible : bloquée explicitement sans modifier le programme
    const dbBlocked: WorkoutDatabase = {
      ...baseDb,
      profile,
      programmes: [
        {
          id: 5,
          nom: 'Programme Dos Protégé',
          actif: true,
          exercices: [
            {
              exerciceId: safeBackEx.id,
              ordre: 1,
              nombreSeries: 3,
              repetitionsMin: 8,
              repetitionsMax: 12,
            },
          ],
        },
      ],
      adaptationProposals: [
        {
          id: 'unsafe-replace',
          semaineCle: '2026-W50',
          type: 'replace_exercise',
          titre: 'Test sécurité remplacement',
          raison: 'Ne doit pas passer si incompatible.',
          programmeId: 5,
          nomProgramme: 'Programme Dos Protégé',
          exerciceId: safeBackEx.id,
          nomExercice: safeBackEx.nom,
          remplacementExerciceId: incompatBackEx.id,
          remplacementNom: incompatBackEx.nom,
          statut: 'en_attente',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const afterUnsafeAttempt = applyAdaptationProposal(dbBlocked, 'unsafe-replace');
    expect(afterUnsafeAttempt.programmes[0].exercices[0].exerciceId).toBe(safeBackEx.id);
    expect((afterUnsafeAttempt.adaptationProposals ?? [])[0].statut).toBe('en_attente');
  });

  it('Vérifications catalogue (1 324 IDs intacts) & médias Xop4K/FAIT-2-SPEE_CATALOGUE & sécurité hors-ligne / AndroidManifest / HTML', () => {
    expect(EXERCICES_CATALOG).toHaveLength(1324);
    expect(new Set(EXERCICES_CATALOG.map((e) => e.id)).size).toBe(1324);

    for (const ex of EXERCICES_CATALOG) {
      expect(ex.illustration).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/Xop4K\/FAIT-2-SPEE_CATALOGUE\/main\/videos\/.+\.gif$/i,
      );
      expect(ex.previewImage).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/Xop4K\/FAIT-2-SPEE_CATALOGUE\/main\/images\/.+\.jpg$/i,
      );
      expect(ex.fallbackIllustration).toBe(ex.previewImage);
      expect(ex.fallbackPreviewImage).toBe(ex.illustration);
    }

    const root = process.cwd();
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(indexHtml).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\./i);

    const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
    expect(sw).toContain('url.origin !== self.location.origin');

    const manifest = fs.readFileSync(
      path.join(root, 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    expect(manifest).toContain('android:allowBackup="false"');

    const modal = fs.readFileSync(
      path.join(root, 'src/components/DataSecurityModal.tsx'),
      'utf8',
    );
    expect(modal).toContain('5 * 1024 * 1024');
  });
});
