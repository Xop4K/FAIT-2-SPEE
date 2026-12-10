import 'fake-indexeddb/auto';
import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBackupSnapshotAsync,
  getCurrentStorageStatus,
  getQuarantineRecordSync,
  PRIMARY_STORAGE_KEY,
  publishStorageStatus,
  QUARANTINE_STORAGE_KEY,
  readIdbRecord,
  writeIdbRecord,
} from '../src/services/localPersistence';
import {
  createDefaultUserProfile,
  createInitialDatabase,
  exportDatabaseJson,
  hydrateFromPrimaryStorage,
  importDatabaseJson,
  loadDatabase,
  resetDatabase,
  restoreFromBackupSnapshot,
  saveDatabase,
} from '../src/services/storage';
import type { WorkoutDatabase } from '../src/types/workout';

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

function buildSampleDatabase(label = 'Push A', date = '2026-10-05'): WorkoutDatabase {
  const base = createInitialDatabase();
  return {
    ...base,
    programmes: [
      {
        id: 1,
        nom: label,
        actif: true,
        salleId: 1,
        exercices: [
          {
            exerciceId: 10001,
            ordre: 1,
            nombreSeries: 3,
            repetitionsMin: 8,
            repetitionsMax: 12,
          },
        ],
      },
    ],
    seances: [
      {
        id: 10,
        programmeId: 1,
        nomProgramme: label,
        date,
        statut: 'terminee',
        abandonnee: false,
        dureeSecondes: 2400,
        exercices: [
          {
            id: 100,
            exerciceId: 10001,
            nom: 'Développé couché barre',
            materiel: 'Barre',
            ordre: 1,
            nombreSeries: 3,
            repetitionsMin: 8,
            repetitionsMax: 12,
            statut: 'termine',
            muscles: [{ muscle: 'Pectoraux', role: 'principal' }],
            series: [
              { id: 1001, numero: 1, charge: 70, repetitions: 10, statut: 'validee' },
              { id: 1002, numero: 2, charge: 70, repetitions: 9, statut: 'validee' },
            ],
          },
        ],
      },
    ],
    salles: [{ id: 1, nom: 'Salle Maison', materiels: ['Barre', 'Banc'] }],
    profile: {
      ...createDefaultUserProfile(),
      questionnaireComplete: true,
    },
  };
}

describe('Étape 1 — Sécurité du stockage & persistance locale', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    publishStorageStatus(null);
    await clearIndexedDb();
  });

  it('ne détruit jamais un JSON local corrompu et le place en quarantaine avec alerte explicite', () => {
    const corruptedPayload = '{ "version": 5, "programmes": [';
    localStorage.setItem(PRIMARY_STORAGE_KEY, corruptedPayload);

    const db = loadDatabase();

    // Le stockage principal corrompu n'est pas écrasé par un état vide
    expect(localStorage.getItem(PRIMARY_STORAGE_KEY)).toBe(corruptedPayload);
    expect(db.programmes).toEqual([]);

    const quarantine = getQuarantineRecordSync();
    expect(quarantine).not.toBeNull();
    expect(quarantine?.rawText).toBe(corruptedPayload);
    expect(quarantine?.source).toBe('localStorage');

    const status = getCurrentStorageStatus();
    expect(status?.code).toBe('quarantined');
    expect(status?.level).toBe('error');

    // Tant qu'une donnée est en quarantaine, une sauvegarde vide accidentelle est bloquée
    const blocked = saveDatabase(createInitialDatabase());
    expect(blocked.ok).toBe(false);
    expect(localStorage.getItem(PRIMARY_STORAGE_KEY)).toBe(corruptedPayload);
  });

  it('récupère automatiquement depuis le dernier instantané sain si le miroir local est corrompu', () => {
    const healthy = buildSampleDatabase('Full Body');
    saveDatabase(healthy);

    const corruptedPayload = 'NOT_JSON_AT_ALL';
    localStorage.setItem(PRIMARY_STORAGE_KEY, corruptedPayload);

    const recovered = loadDatabase();
    expect(recovered.programmes).toHaveLength(1);
    expect(recovered.programmes[0].nom).toBe('Full Body');
    expect(recovered.seances.some((s) => s.id === 10)).toBe(true);
    expect(getQuarantineRecordSync()?.rawText).toBe(corruptedPayload);
    expect(getCurrentStorageStatus()?.code).toBe('recovered_from_snapshot');
  });

  it('effectue une récupération partielle en isolant uniquement les éléments invalides et préserve exerciceId = 0', () => {
    const partialRaw = {
      version: 5,
      programmes: [
        {
          id: 1,
          nom: 'Programme Valide',
          actif: true,
          salleId: null,
          exercices: [
            { exerciceId: 10001, ordre: 1, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
          ],
        },
        { bad: true }, // programme corrompu (sans nom)
      ],
      seances: [
        { badSeance: 123 }, // séance sans date ni structure
        {
          id: 22,
          programmeId: 1,
          nomProgramme: 'Import CSV',
          date: '2026-09-20',
          statut: 'terminee',
          abandonnee: false,
          exercices: [
            {
              id: 201,
              exerciceId: 0, // exercice importé hors catalogue à préserver à 0
              nom: 'Exercice perso CSV',
              materiel: 'Poids du corps',
              ordre: 1,
              nombreSeries: 2,
              repetitionsMin: 10,
              repetitionsMax: 15,
              statut: 'termine',
              muscles: [{ muscle: 'Abdominaux', role: 'principal' }],
              series: [{ id: 501, numero: 1, charge: 0, repetitions: 15, statut: 'validee' }],
            },
          ],
        },
      ],
      salles: [],
      preferences: { dureeReposDefaut: 90, sonFinRepos: true, objectifHebdo: 3 },
    };

    localStorage.setItem(PRIMARY_STORAGE_KEY, JSON.stringify(partialRaw));
    const recovered = loadDatabase();

    expect(recovered.programmes).toHaveLength(1);
    expect(recovered.programmes[0].nom).toBe('Programme Valide');
    const csvSeance = recovered.seances.find((s) => s.id === 22);
    expect(csvSeance).toBeDefined();
    expect(csvSeance?.exercices[0].exerciceId).toBe(0);
    expect(csvSeance?.exercices[0].nom).toBe('Exercice perso CSV');

    expect(getQuarantineRecordSync()).not.toBeNull();
    expect(getCurrentStorageStatus()?.code).toBe('partial_recovery');
  });

  it('gère QuotaExceededError sur localStorage sans perdre la sauvegarde IndexedDB et alerte l’utilisateur', async () => {
    const db = buildSampleDatabase('Quota Test');

    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === PRIMARY_STORAGE_KEY) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      return originalSetItem.call(this, key, value);
    });

    const writeRes = saveDatabase(db);
    expect(writeRes.ok).toBe(false);
    expect(writeRes.quotaExceeded).toBe(true);
    expect(writeRes.indexedDbPending).toBe(true);

    await flushAsync();

    const status = getCurrentStorageStatus();
    expect(status?.code).toBe('mirror_quota_exceeded');

    // Vérifie que la base principale IndexedDB a bien reçu la sauvegarde
    const idbStored = await readIdbRecord<WorkoutDatabase>('primary');
    expect(idbStored?.programmes[0].nom).toBe('Quota Test');
  });

  it('restaure automatiquement l’historique depuis IndexedDB lorsque localStorage est vidé', async () => {
    const db = buildSampleDatabase('Push IDB');
    saveDatabase(db);
    await flushAsync();

    // Simule une purge de localStorage par le système ou le navigateur
    localStorage.clear();
    publishStorageStatus(null);

    const coldLocal = loadDatabase();
    // Le chargement initial à froid ne doit ni perdre IDB ni écraser IDB avec une base vide
    expect(coldLocal.programmes).toEqual([]);

    const hydrated = await hydrateFromPrimaryStorage(coldLocal);
    expect(hydrated.changed).toBe(true);
    expect(hydrated.source).toBe('indexedDB');
    expect(hydrated.db.programmes).toHaveLength(1);
    expect(hydrated.db.programmes[0].nom).toBe('Push IDB');
    expect(localStorage.getItem(PRIMARY_STORAGE_KEY)).not.toBeNull();
    expect(getCurrentStorageStatus()?.code).toBe('recovered_from_idb');
  });

  it('migre de façon contrôlée les clés v1/v4 vers v5 avec instantané pré-migration', async () => {
    const legacyV1Payload = {
      version: 1,
      nextIds: { programme: 2, seance: 2, seanceExercice: 2, serie: 2 },
      programmes: [
        {
          id: 1,
          nom: 'Ancien Split',
          actif: true,
          salleId: null,
          exercices: [
            { exerciceId: 10001, ordre: 1, nombreSeries: 3, repetitionsMin: 8, repetitionsMax: 12 },
          ],
        },
      ],
      seances: [
        {
          id: 1,
          programmeId: 1,
          nomProgramme: 'Ancien Split',
          date: '2025-11-10',
          statut: 'terminee',
          abandonnee: false,
          exercices: [],
        },
      ],
      salles: [{ id: 1, nom: 'Garage', materiels: ['Haltères'] }],
      preferences: { dureeReposDefaut: 90, sonFinRepos: true, objectifHebdo: 3 },
    };

    localStorage.setItem('fait2spee_workout_db_v1', JSON.stringify(legacyV1Payload));

    const migrated = loadDatabase();
    await flushAsync();

    expect(migrated.version).toBe(5);
    expect(migrated.programmes[0].nom).toBe('Ancien Split');
    expect(migrated.seances[0].date).toBe('2025-11-10');
    expect(migrated.salles?.[0].nom).toBe('Garage');

    const preMigrationSnap = await getBackupSnapshotAsync('pre_migration');
    expect(preMigrationSnap).not.toBeNull();
    expect(preMigrationSnap?.kind).toBe('pre_migration');
    expect(preMigrationSnap?.version).toBe(1);
  });

  it('exporte, importe avec sauvegarde pré-import, rejette les JSON invalides et restaure l’instantané', async () => {
    const initialDb = buildSampleDatabase('Initial Saved');
    saveDatabase(initialDb);
    await flushAsync();

    const replacementDb = buildSampleDatabase('Imported Replaced');
    const exportedJson = exportDatabaseJson(replacementDb);

    // Import invalide : rejette proprement sans modifier les données existantes
    expect(() => importDatabaseJson('{ broken', initialDb)).toThrow();
    expect(() => importDatabaseJson('{"version":5}', initialDb)).toThrow();
    expect(loadDatabase().programmes[0].nom).toBe('Initial Saved');

    // Import valide : sauvegarde l'état précédent en pre_import puis applique le nouveau
    const afterImport = importDatabaseJson(exportedJson, initialDb);
    await flushAsync();
    expect(afterImport.programmes[0].nom).toBe('Imported Replaced');

    const rolledBack = await restoreFromBackupSnapshot('pre_import');
    expect(rolledBack.ok).toBe(true);
    expect(rolledBack.db?.programmes[0].nom).toBe('Initial Saved');

    // Réinitialisation explicite possible même après suppression de quarantaine
    localStorage.setItem(QUARANTINE_STORAGE_KEY, '{"dummy":true}');
    const wiped = resetDatabase();
    await flushAsync();
    expect(wiped.programmes).toEqual([]);
    expect(getQuarantineRecordSync()).toBeNull();
  });

  it('met en quarantaine une base IndexedDB principale invalide sans écrasement silencieux', async () => {
    await writeIdbRecord('primary', { brokenPayload: true } as unknown as WorkoutDatabase);

    const coldLocal = loadDatabase();
    const res = await hydrateFromPrimaryStorage(coldLocal);

    expect(res.changed).toBe(false);
    expect(getQuarantineRecordSync()?.source).toBe('indexedDB');
    expect(getCurrentStorageStatus()?.code).toBe('quarantined');
    expect(getCurrentStorageStatus()?.level).toBe('error');
  });

  it('garantit qu’aucun code applicatif n’appelle @google/genai ou n’envoie de données vers une API externe', () => {
    const srcRoot = path.resolve(import.meta.dirname, '../src');
    const collectSourceFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...collectSourceFiles(full));
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          files.push(full);
        }
      }
      return files;
    };

    const allFiles = collectSourceFiles(srcRoot);
    expect(allFiles.length).toBeGreaterThan(0);

    for (const filePath of allFiles) {
      const rel = path.relative(srcRoot, filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content, `${rel} ne doit pas importer @google/genai`).not.toMatch(/@google\/genai/);
      expect(content, `${rel} ne doit pas utiliser XMLHttpRequest`).not.toMatch(/\bXMLHttpRequest\b/);
      expect(content, `${rel} ne doit pas utiliser sendBeacon`).not.toMatch(/\bsendBeacon\b/);
      if (rel === 'services/mediaCache.ts') {
        // mediaCache.ts pré-cache uniquement des images/GIF en lecture seule (credentials: 'omit')
        expect(content).toMatch(/credentials:\s*'omit'/);
        expect(content).not.toMatch(/method:\s*'(POST|PUT|PATCH|DELETE)'/i);
      } else {
        expect(content, `${rel} ne doit pas appeler fetch()`).not.toMatch(/\bfetch\s*\(/);
      }
    }
  });
});
