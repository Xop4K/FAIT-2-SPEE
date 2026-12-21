import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { SeanceView } from '../src/components/SeanceView';
import { PRIMARY_STORAGE_KEY, publishStorageStatus, readIdbRecord } from '../src/services/localPersistence';
import {
  computeSeanceElapsedSeconds,
  createDefaultUserProfile,
  createInitialDatabase,
  exportDatabaseJson,
  getActiveInProgressSeance,
  hydrateFromPrimaryStorage,
  importDatabaseJson,
  loadDatabase,
  resolveSeanceStartedAtMs,
  saveDatabase,
  startManualSeance,
  startScheduledSeance,
} from '../src/services/storage';
import type { Programme, Seance, WorkoutDatabase } from '../src/types/workout';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountElement(element: ReturnType<typeof createElement>): HTMLDivElement {
  mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  act(() => {
    mountedRoot!.render(element);
  });
  return mountedContainer;
}

function unmountCurrent() {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer && mountedContainer.parentNode) {
    mountedContainer.parentNode.removeChild(mountedContainer);
    mountedContainer = null;
  }
}

function flushAsync(ms = 40): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clearIndexedDb(): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('fait2spee_idb_v1');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function buildSampleProgramme(id = 1): Programme {
  return {
    id,
    nom: 'Push Test Chrono',
    actif: true,
    salleId: null,
    exercices: [
      {
        exerciceId: 10001,
        ordre: 1,
        nombreSeries: 2,
        repetitionsMin: 8,
        repetitionsMax: 12,
      },
    ],
  };
}

function buildHistoricalDoneSeance(id = 900, dureeSecondes = 3120): Seance {
  return {
    id,
    programmeId: 1,
    nomProgramme: 'Séance Historique',
    date: '2026-10-01',
    statut: 'terminee',
    abandonnee: false,
    dureeSecondes,
    exercices: [
      {
        id: 9001,
        exerciceId: 10001,
        nom: '3/4 Sit-Up',
        materiel: 'Poids du corps',
        ordre: 1,
        nombreSeries: 2,
        repetitionsMin: 8,
        repetitionsMax: 12,
        statut: 'termine',
        muscles: [{ muscle: 'Abdominaux', role: 'principal' }],
        series: [
          { id: 90001, numero: 1, charge: 0, repetitions: 12, statut: 'validee' },
          { id: 90002, numero: 2, charge: 0, repetitions: 12, statut: 'validee' },
        ],
      },
    ],
  };
}

function findButtonByText(container: HTMLElement, textFragment: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll('button'));
  const found = buttons.find((btn) => btn.textContent?.includes(textFragment));
  if (!found) {
    throw new Error(`Bouton introuvable contenant "${textFragment}"`);
  }
  return found;
}

function setReactInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Lot 7 — Fiabilisation du chronomètre de séance (startedAtMs)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    publishStorageStatus(null);
    await clearIndexedDb();
  });

  afterEach(() => {
    unmountCurrent();
    vi.restoreAllMocks();
  });

  it('gère proprement l’absence de séance en cours sans altérer les séances historiques', async () => {
    const historical = buildHistoricalDoneSeance(900, 3120);
    const futurePrevue: Seance = {
      id: 901,
      programmeId: 1,
      nomProgramme: 'Push Test Chrono',
      date: '2099-01-01',
      statut: 'prevue',
      abandonnee: false,
      exercices: [
        {
          id: 9011,
          exerciceId: 10001,
          nom: '3/4 Sit-Up',
          materiel: 'Poids du corps',
          ordre: 1,
          nombreSeries: 2,
          repetitionsMin: 8,
          repetitionsMax: 12,
          statut: 'en_attente',
          muscles: [{ muscle: 'Abdominaux', role: 'principal' }],
          series: [
            { id: 90101, numero: 1, charge: null, repetitions: null, statut: 'en_attente' },
            { id: 90102, numero: 2, charge: null, repetitions: null, statut: 'en_attente' },
          ],
        },
      ],
    };

    const db: WorkoutDatabase = {
      ...createInitialDatabase(),
      programmes: [buildSampleProgramme(1)],
      seances: [historical, futurePrevue],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
      },
    };
    saveDatabase(db);
    await flushAsync();

    const reloaded = loadDatabase();
    expect(getActiveInProgressSeance(reloaded)).toBeNull();
    expect(reloaded.seances.find((s) => s.id === 900)?.dureeSecondes).toBe(3120);
    expect(reloaded.seances.find((s) => s.id === 900)?.startedAtMs).toBeUndefined();

    const container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });

    expect(container.textContent).not.toContain('Séance en cours détectée');
    expect(container.textContent).not.toContain('REPRENDRE LA SÉANCE');
  });

  it('persiste startedAtMs au démarrage (planifié & manuel) à travers localStorage, IndexedDB et export/import JSON', async () => {
    const startTimeMs = 1_760_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(startTimeMs);

    const prog = buildSampleProgramme(1);
    const scheduled: Seance = {
      id: 10,
      programmeId: 1,
      nomProgramme: prog.nom,
      date: '2099-05-10',
      statut: 'prevue',
      abandonnee: false,
      exercices: [
        {
          id: 100,
          exerciceId: 10001,
          nom: '3/4 Sit-Up',
          materiel: 'Poids du corps',
          ordre: 1,
          nombreSeries: 2,
          repetitionsMin: 8,
          repetitionsMax: 12,
          statut: 'en_attente',
          muscles: [{ muscle: 'Abdominaux', role: 'principal' }],
          series: [
            { id: 1001, numero: 1, charge: null, repetitions: null, statut: 'en_attente' },
            { id: 1002, numero: 2, charge: null, repetitions: null, statut: 'en_attente' },
          ],
        },
      ],
    };

    const seedDb: WorkoutDatabase = {
      ...createInitialDatabase(),
      nextIds: { programme: 2, seance: 20, seanceExercice: 200, serie: 2000 },
      programmes: [prog],
      seances: [scheduled],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
      },
    };

    const afterScheduled = startScheduledSeance(seedDb, 10);
    expect(afterScheduled.seance.statut).toBe('en_cours');
    expect(afterScheduled.seance.startedAtMs).toBe(startTimeMs);
    expect(afterScheduled.seance.date).toBe('2099-05-10');
    await flushAsync();

    // Redémarrage simulé depuis localStorage
    const fromLocal = loadDatabase();
    expect(fromLocal.seances.find((s) => s.id === 10)?.startedAtMs).toBe(startTimeMs);

    // Redémarrage simulé depuis IndexedDB seul (localStorage purgé)
    localStorage.clear();
    const cold = loadDatabase();
    const hydrated = await hydrateFromPrimaryStorage(cold);
    expect(hydrated.changed).toBe(true);
    expect(hydrated.db.seances.find((s) => s.id === 10)?.startedAtMs).toBe(startTimeMs);

    // Séance manuelle + round-trip export/import JSON
    const manualStartMs = startTimeMs + 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(manualStartMs);
    const afterManual = startManualSeance(hydrated.db, 1);
    expect(afterManual.seance.startedAtMs).toBe(manualStartMs);

    const json = exportDatabaseJson(afterManual.db);
    const reimported = importDatabaseJson(json);
    expect(reimported.seances.find((s) => s.id === afterManual.seance.id)?.startedAtMs).toBe(
      manualStartMs,
    );
  });

  it('conserve le chronomètre après fermeture puis réouverture de l’application et enregistre la durée réelle à la fin', async () => {
    const t0 = 1_760_100_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const historical = buildHistoricalDoneSeance(50, 2700);
    const prog = buildSampleProgramme(1);
    const seedDb: WorkoutDatabase = {
      ...createInitialDatabase(),
      nextIds: { programme: 2, seance: 60, seanceExercice: 200, serie: 2000 },
      programmes: [prog],
      seances: [historical],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
      },
    };

    // 1. Démarrage de séance à t0
    const started = startManualSeance(seedDb, 1);
    expect(started.seance.startedAtMs).toBe(t0);
    await flushAsync();

    // 2. Premier montage : validation de la série 1 à t0 + 3 min (180 s)
    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });

    const resumeBtn1 = findButtonByText(container, 'REPRENDRE LA SÉANCE');
    act(() => {
      resumeBtn1.click();
    });

    fakeNow = t0 + 180_000;
    const repsInput1 = container.querySelector('#input-reps') as HTMLInputElement;
    expect(repsInput1).not.toBeNull();
    act(() => {
      setReactInputValue(repsInput1, '10');
    });
    const validateBtn1 = findButtonByText(container, 'VALIDER LA SÉRIE');
    act(() => {
      validateBtn1.click();
    });
    await flushAsync();

    // 3. Fermeture complète de l'application (démontage React)
    unmountCurrent();

    // L'utilisateur revient 22 minutes plus tard (total écoulé depuis t0 = 25 min = 1500 s)
    fakeNow = t0 + 1_500_000;

    // 4. Réouverture de l'application : chargement depuis le stockage persistant
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });

    const resumeBtn2 = findButtonByText(container, 'REPRENDRE LA SÉANCE');
    act(() => {
      resumeBtn2.click();
    });

    // La reprise reprend bien sur la série 2 / 2
    expect(container.textContent).toContain('SÉRIE 2 / 2');

    // Validation de la 2e et dernière série à t0 + 25 min
    const repsInput2 = container.querySelector('#input-reps') as HTMLInputElement;
    act(() => {
      setReactInputValue(repsInput2, '10');
    });
    const validateBtn2 = findButtonByText(container, 'VALIDER LA SÉRIE');
    act(() => {
      validateBtn2.click();
    });

    // Écran de fin : doit afficher 25 min (pas 0/1 min !)
    expect(container.textContent).toContain('SÉANCE TERMINÉE !');
    expect(container.textContent).toContain('25 min');

    // Confirmation finale ("TERMINER")
    const finishBtn = findButtonByText(container, 'TERMINER');
    act(() => {
      finishBtn.click();
    });
    await flushAsync();

    // Vérifie la base sauvegardée (localStorage + IndexedDB)
    const savedDb = loadDatabase();
    expect(getActiveInProgressSeance(savedDb)).toBeNull();

    const finished = savedDb.seances.find((s) => s.id === started.seance.id);
    expect(finished?.statut).toBe('terminee');
    expect(finished?.startedAtMs).toBe(t0);
    expect(finished?.dureeSecondes).toBe(1500);

    // La séance historique d'avant Lot 7 est intacte
    expect(savedDb.seances.find((s) => s.id === 50)?.dureeSecondes).toBe(2700);

    const idbDb = await readIdbRecord<WorkoutDatabase>('primary');
    expect(idbDb?.seances.find((s) => s.id === started.seance.id)?.dureeSecondes).toBe(1500);
    expect(localStorage.getItem(PRIMARY_STORAGE_KEY)).not.toBeNull();
  });

  it('préserve la durée écoulée quand la séance est clôturée en passant le dernier exercice ou abandonnée', async () => {
    const t0 = 1_760_200_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const seanceInProgress: Seance = {
      id: 77,
      programmeId: 1,
      nomProgramme: 'Séance Skip',
      date: '2026-12-11',
      statut: 'en_cours',
      abandonnee: false,
      startedAtMs: t0,
      exercices: [
        {
          id: 771,
          exerciceId: 10001,
          nom: '3/4 Sit-Up',
          materiel: 'Poids du corps',
          ordre: 1,
          nombreSeries: 2,
          repetitionsMin: 8,
          repetitionsMax: 12,
          statut: 'en_cours',
          muscles: [{ muscle: 'Abdominaux', role: 'principal' }],
          series: [
            { id: 7701, numero: 1, charge: 0, repetitions: 10, statut: 'validee' },
            { id: 7702, numero: 2, charge: null, repetitions: null, statut: 'en_attente' },
          ],
        },
      ],
    };

    const db: WorkoutDatabase = {
      ...createInitialDatabase(),
      programmes: [buildSampleProgramme(1)],
      seances: [seanceInProgress],
    };

    const onUpdate = vi.fn();
    const onFinish = vi.fn();
    const onAbandon = vi.fn();

    // Réouverture 18 minutes après le début réel
    fakeNow = t0 + 1080_000;
    const container = mountElement(
      createElement(SeanceView, {
        db,
        seance: seanceInProgress,
        onUpdateSeance: onUpdate,
        onFinishAndClose: onFinish,
        onAbandon,
        onExitWithoutClosing: vi.fn(),
      }),
    );

    const skipBtn = findButtonByText(container, 'Passer cet exercice');
    act(() => {
      skipBtn.click();
    });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const updatedArg = onUpdate.mock.calls[0][0] as Seance;
    expect(updatedArg.statut).toBe('terminee');
    expect(updatedArg.dureeSecondes).toBe(1080);
    expect(updatedArg.startedAtMs).toBe(t0);

    // Abandon depuis App après 12 minutes
    unmountCurrent();
    const seanceAbandon: Seance = {
      ...seanceInProgress,
      id: 78,
      startedAtMs: t0,
    };
    const dbAbandon: WorkoutDatabase = {
      ...createInitialDatabase(),
      programmes: [buildSampleProgramme(1)],
      seances: [seanceAbandon],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
      },
    };
    saveDatabase(dbAbandon);
    await flushAsync();

    fakeNow = t0 + 720_000;
    const appContainer = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });

    act(() => {
      findButtonByText(appContainer, 'REPRENDRE LA SÉANCE').click();
    });
    act(() => {
      findButtonByText(appContainer, 'ABANDONNER').click();
    });
    // Confirme dans la boîte de dialogue (le 2e bouton "ABANDONNER")
    const abandonButtons = Array.from(appContainer.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('ABANDONNER'),
    );
    act(() => {
      abandonButtons[abandonButtons.length - 1].click();
    });
    await flushAsync();

    const afterAbandonDb = loadDatabase();
    const abandoned = afterAbandonDb.seances.find((s) => s.id === 78);
    expect(abandoned?.statut).toBe('manquee');
    expect(abandoned?.abandonnee).toBe(true);
    expect(abandoned?.dureeSecondes).toBe(720);
  });

  it('gère les séances en_cours héritées sans startedAtMs et borne les durées aberrantes', () => {
    const now = 1_760_300_000_000;
    const legacyManual: Seance = {
      id: 81,
      programmeId: 1,
      nomProgramme: 'Ancienne séance manuelle',
      date: new Date(now - 900_000).toISOString(), // il y a 15 min
      statut: 'en_cours',
      abandonnee: false,
      exercices: [],
    };
    const legacyScheduled: Seance = {
      id: 82,
      programmeId: 1,
      nomProgramme: 'Ancienne séance planifiée',
      date: '2026-12-11', // date-only ne doit pas calculer depuis minuit UTC
      statut: 'en_cours',
      abandonnee: false,
      exercices: [],
    };

    expect(resolveSeanceStartedAtMs(legacyManual, now)).toBe(now - 900_000);
    expect(resolveSeanceStartedAtMs(legacyScheduled, now)).toBe(now);
    expect(computeSeanceElapsedSeconds(now - 600_000, now)).toBe(600);
    expect(computeSeanceElapsedSeconds(now + 5000, now)).toBe(0);
    expect(computeSeanceElapsedSeconds(now - 100_000_000, now)).toBe(86400);
  });
});

describe('Persistance du compte à rebours de repos (restEndTimeMs)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    publishStorageStatus(null);
    await clearIndexedDb();
  });

  afterEach(() => {
    unmountCurrent();
    vi.restoreAllMocks();
  });

  async function startTwoSetWorkout(t0: number, restSec = 90) {
    const prog: Programme = {
      id: 1,
      nom: 'Push Repos Test',
      actif: true,
      salleId: null,
      exercices: [
        { exerciceId: 10001, ordre: 1, nombreSeries: 2, repetitionsMin: 8, repetitionsMax: 12 },
        { exerciceId: 10002, ordre: 2, nombreSeries: 2, repetitionsMin: 8, repetitionsMax: 12 },
      ],
    };
    const seedDb: WorkoutDatabase = {
      ...createInitialDatabase(),
      preferences: {
        dureeReposDefaut: restSec,
        sonFinRepos: false,
        objectifHebdo: 0,
      },
      nextIds: { programme: 2, seance: 100, seanceExercice: 200, serie: 2000 },
      programmes: [prog],
      seances: [],
      profile: {
        ...createDefaultUserProfile(),
        questionnaireComplete: true,
      },
    };
    const started = startManualSeance(seedDb, 1);
    await flushAsync();
    return started.seance.id;
  }

  function validateCurrentSet(container: HTMLElement, reps = '10') {
    const repsInput = container.querySelector('#input-reps') as HTMLInputElement;
    expect(repsInput).not.toBeNull();
    act(() => {
      setReactInputValue(repsInput, reps);
    });
    act(() => {
      findButtonByText(container, 'VALIDER LA SÉRIE').click();
    });
  }

  it('1. recalcule correctement le temps restant après fermeture complète et reprise (repos actif + IndexedDB/JSON)', async () => {
    const t0 = 1_760_400_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const seanceId = await startTwoSetWorkout(t0, 90);

    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    // Validation série 1 à t0 -> repos jusqu'à t0 + 90s
    validateCurrentSet(container, '10');
    await flushAsync();
    expect(container.textContent).toContain('TEMPS DE REPOS');
    expect(container.textContent).toContain('01:30');
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBe(t0 + 90_000);

    // Fermeture complète alors qu'il reste 60 s (t0 + 30s)
    fakeNow = t0 + 30_000;
    unmountCurrent();

    // Round-trip IndexedDB + export/import JSON vérifiés
    const rawFromLocal = loadDatabase();
    const json = exportDatabaseJson(rawFromLocal);
    const reimported = importDatabaseJson(json);
    expect(reimported.seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBe(t0 + 90_000);

    localStorage.clear();
    const hydrated = await hydrateFromPrimaryStorage(loadDatabase());
    expect(hydrated.db.seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBe(t0 + 90_000);
    saveDatabase(hydrated.db);

    // Réouverture 30 s plus tard (t0 + 60s -> 30 s restantes)
    fakeNow = t0 + 60_000;
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    expect(container.textContent).toContain('SÉRIE 2 / 2');
    expect(container.textContent).toContain('TEMPS DE REPOS');
    expect(container.textContent).toContain('00:30');
    expect(findButtonByText(container, 'VALIDER LA SÉRIE').disabled).toBe(true);
  });

  it('2. ne relance aucun repos et nettoie restEndTimeMs après fermeture complète et expiration', async () => {
    const t0 = 1_760_500_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const seanceId = await startTwoSetWorkout(t0, 90);

    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    validateCurrentSet(container, '10');
    await flushAsync();
    unmountCurrent();

    // Réouverture 2 minutes plus tard (repos expiré depuis 30 s)
    fakeNow = t0 + 120_000;
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });
    await act(async () => {
      await flushAsync();
    });

    expect(container.textContent).toContain('SÉRIE 2 / 2');
    expect(container.textContent).not.toContain('TEMPS DE REPOS');
    expect(findButtonByText(container, 'VALIDER LA SÉRIE').disabled).toBe(false);
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBeUndefined();
  });

  it('3. persiste les ajustements -15s et +15s après fermeture et réouverture', async () => {
    const t0 = 1_760_600_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const seanceId = await startTwoSetWorkout(t0, 90);

    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    validateCurrentSet(container, '10');
    expect(container.textContent).toContain('01:30');

    // +15s -> 105 s (01:45)
    act(() => {
      findButtonByText(container, '+15s').click();
    });
    expect(container.textContent).toContain('01:45');
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBe(t0 + 105_000);

    // -15s puis -15s -> 75 s (01:15)
    act(() => {
      findButtonByText(container, '-15s').click();
    });
    act(() => {
      findButtonByText(container, '-15s').click();
    });
    expect(container.textContent).toContain('01:15');
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBe(t0 + 75_000);
    await flushAsync();

    // Fermeture puis réouverture 15 s plus tard -> 60 s (01:00)
    unmountCurrent();
    fakeNow = t0 + 15_000;
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    expect(container.textContent).toContain('01:00');
  });

  it('4. persiste le bouton « Passer le repos » après fermeture et réouverture', async () => {
    const t0 = 1_760_700_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const seanceId = await startTwoSetWorkout(t0, 90);

    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    validateCurrentSet(container, '10');
    expect(container.textContent).toContain('TEMPS DE REPOS');

    act(() => {
      findButtonByText(container, 'PASSER LE REPOS').click();
    });
    await flushAsync();

    expect(container.textContent).not.toContain('TEMPS DE REPOS');
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBeUndefined();

    // Fermeture puis réouverture 10 s plus tard : aucun repos ne réapparaît
    unmountCurrent();
    fakeNow = t0 + 10_000;
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    expect(container.textContent).not.toContain('TEMPS DE REPOS');
    expect(findButtonByText(container, 'VALIDER LA SÉRIE').disabled).toBe(false);
  });

  it('5. actualise immédiatement le compte à rebours sur visibilitychange sans attendre setInterval', async () => {
    const t0 = 1_760_800_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);
    // Neutralise setInterval pour prouver que visibilitychange seul met à jour l'UI
    vi.spyOn(window, 'setInterval').mockImplementation(
      () => 0 as unknown as ReturnType<typeof window.setInterval>,
    );
    vi.spyOn(window, 'clearInterval').mockImplementation(() => {});

    const seanceId = await startTwoSetWorkout(t0, 90);
    const container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });

    validateCurrentSet(container, '10');
    expect(container.textContent).toContain('01:30');

    // Retour d'arrière-plan à t0 + 45s
    fakeNow = t0 + 45_000;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(container.textContent).toContain('00:45');

    // Retour d'arrière-plan après expiration à t0 + 95s -> nettoyage persisté
    fakeNow = t0 + 95_000;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(container.textContent).not.toContain('TEMPS DE REPOS');
    expect(findButtonByText(container, 'VALIDER LA SÉRIE').disabled).toBe(false);
    expect(loadDatabase().seances.find((s) => s.id === seanceId)?.restEndTimeMs).toBeUndefined();
  });

  it('6. nettoie restEndTimeMs lors du passage à l’exercice suivant, de l’abandon et de la fin de séance', async () => {
    const t0 = 1_760_900_000_000;
    let fakeNow = t0;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    // 6a. Passage à l'exercice suivant
    const seanceIdSkip = await startTwoSetWorkout(t0, 90);
    let container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });
    validateCurrentSet(container, '10');
    expect(loadDatabase().seances.find((s) => s.id === seanceIdSkip)?.restEndTimeMs).toBe(t0 + 90_000);

    act(() => {
      findButtonByText(container, 'Passer cet exercice').click();
    });
    await flushAsync();
    expect(container.textContent).not.toContain('TEMPS DE REPOS');
    expect(loadDatabase().seances.find((s) => s.id === seanceIdSkip)?.restEndTimeMs).toBeUndefined();

    // 6b. Fin de séance
    validateCurrentSet(container, '10');
    act(() => {
      findButtonByText(container, 'PASSER LE REPOS').click();
    });
    validateCurrentSet(container, '10');
    act(() => {
      findButtonByText(container, 'TERMINER').click();
    });
    await flushAsync();
    const finished = loadDatabase().seances.find((s) => s.id === seanceIdSkip);
    expect(finished?.statut).toBe('terminee');
    expect(finished?.restEndTimeMs).toBeUndefined();

    // 6c. Abandon pendant un repos actif
    unmountCurrent();
    localStorage.clear();
    await clearIndexedDb();
    const seanceIdAbandon = await startTwoSetWorkout(t0, 90);
    container = mountElement(createElement(App));
    await act(async () => {
      await flushAsync();
    });
    act(() => {
      findButtonByText(container, 'REPRENDRE LA SÉANCE').click();
    });
    validateCurrentSet(container, '10');
    expect(loadDatabase().seances.find((s) => s.id === seanceIdAbandon)?.restEndTimeMs).toBe(
      t0 + 90_000,
    );

    act(() => {
      findButtonByText(container, 'ABANDONNER').click();
    });
    const abandonButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('ABANDONNER'),
    );
    act(() => {
      abandonButtons[abandonButtons.length - 1].click();
    });
    await flushAsync();

    const abandoned = loadDatabase().seances.find((s) => s.id === seanceIdAbandon);
    expect(abandoned?.statut).toBe('manquee');
    expect(abandoned?.abandonnee).toBe(true);
    expect(abandoned?.restEndTimeMs).toBeUndefined();

    // Sanitization retire aussi un restEndTimeMs orphelin sur une séance terminée lors du chargement
    const poisoned = loadDatabase();
    poisoned.seances = poisoned.seances.map((s) =>
      s.id === seanceIdAbandon ? { ...s, restEndTimeMs: t0 + 90_000 } : s,
    );
    saveDatabase(poisoned);
    expect(loadDatabase().seances.find((s) => s.id === seanceIdAbandon)?.restEndTimeMs).toBeUndefined();
  });
});
