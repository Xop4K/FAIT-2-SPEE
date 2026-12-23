import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  isPluginAvailable: vi.fn(() => false),
  saveJsonDocument: vi.fn(),
  writeFile: vi.fn(),
  stat: vi.fn(),
  getUri: vi.fn(),
  share: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
    isPluginAvailable: mocks.isPluginAvailable,
  },
  registerPlugin: vi.fn(() => ({
    saveJsonDocument: mocks.saveJsonDocument,
  })),
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', Data: 'DATA' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: mocks.writeFile,
    stat: mocks.stat,
    getUri: mocks.getUri,
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: mocks.share,
  },
}));

import {
  buildBackupFilename,
  exportDatabaseBackup,
  formatBackupSize,
  isExportCancellationError,
  prepareValidatedBackupJson,
  sanitizeExportFilename,
} from '../src/services/backupExport';
import {
  createInitialDatabase,
  importDatabaseJson,
} from '../src/services/storage';
import type { WorkoutDatabase } from '../src/types/workout';

function makeSampleDb(): WorkoutDatabase {
  const db = createInitialDatabase();
  db.preferences = {
    dureeReposDefaut: 120,
    sonFinRepos: true,
    objectifHebdo: 3,
    langue: 'fr',
  };
  db.salles = [
    {
      id: 1,
      nom: 'Salle locale',
      materiels: ['Haltères', 'Barre'],
    },
  ];
  db.programmes = [
    {
      id: 1,
      nom: 'Full Body',
      actif: true,
      salleId: 1,
      joursPlanifies: ['Lun', 'Mer', 'Ven'],
      exercices: [
        {
          exerciceId: 10025,
          ordre: 1,
          nombreSeries: 4,
          repetitionsMin: 8,
          repetitionsMax: 12,
        },
      ],
    },
  ];
  db.seances = [
    {
      id: 10,
      programmeId: 1,
      nomProgramme: 'Full Body',
      date: '2026-12-20',
      dateInitialePrevue: '2026-12-19',
      estRattrapage: true,
      statut: 'terminee',
      abandonnee: false,
      dureeSecondes: 2700,
      exercices: [
        {
          id: 100,
          exerciceId: 10025,
          nom: 'Développé couché',
          materiel: 'Haltères',
          ordre: 1,
          nombreSeries: 4,
          repetitionsMin: 8,
          repetitionsMax: 12,
          statut: 'termine',
          muscles: [{ muscle: 'Pectoraux', role: 'principal' }],
          series: [
            { id: 1001, numero: 1, charge: 60, repetitions: 10, statut: 'validee' },
          ],
        },
      ],
    },
  ];
  return db;
}

describe('Reliable Android/Web JSON backup export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.isPluginAvailable.mockReturnValue(false);
  });

  it('generates explicit filename and validates complete re-importable JSON without data loss', () => {
    const db = makeSampleDb();
    const fixedDate = new Date(2026, 11, 23, 9, 30, 0);
    expect(buildBackupFilename(fixedDate)).toBe('fait2spee_sauvegarde_2026-12-23.json');
    expect(sanitizeExportFilename('../mauvais nom?.json')).toBe('_mauvais_nom_.json');
    expect(formatBackupSize(1536)).toBe('2 Ko');

    const payload = prepareValidatedBackupJson(db, fixedDate);
    expect(payload.filename).toBe('fait2spee_sauvegarde_2026-12-23.json');
    expect(payload.bytes).toBeGreaterThan(0);

    const parsed = JSON.parse(payload.json) as Record<string, unknown>;
    expect(parsed.app).toBe('FAIT 2 SPEE');

    const reimported = importDatabaseJson(payload.json);
    expect(reimported.programmes).toHaveLength(1);
    expect(reimported.salles).toHaveLength(1);
    expect(reimported.preferences.langue).toBe('fr');
    expect(reimported.seances[0]).toMatchObject({
      id: 10,
      date: '2026-12-20',
      dateInitialePrevue: '2026-12-19',
      estRattrapage: true,
      statut: 'terminee',
    });
    expect(reimported.seances[0].exercices[0].series[0]).toMatchObject({
      charge: 60,
      repetitions: 10,
      statut: 'validee',
    });
  });

  it('exports via native Filesystem + Share on Android with pure JSON attachment and verifies file existence', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({
      uri: 'file:///data/user/0/com.fait2spee.app/cache/fait2spee_sauvegarde_2026-12-23.json',
    });
    mocks.stat.mockResolvedValue({ size: 2048 });
    mocks.share.mockResolvedValue({ activityType: 'com.google.android.apps.docs' });

    const res = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Sauvegarde FAIT 2 SPEE',
      dialogTitle: 'Enregistrer la sauvegarde JSON',
      date: new Date(2026, 11, 23, 10, 0, 0),
    });

    expect(res.status).toBe('shared');
    expect(res.method).toBe('native_share');
    expect(res.filename).toBe('fait2spee_sauvegarde_2026-12-23.json');
    expect(res.bytes).toBe(2048);

    expect(mocks.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'fait2spee_sauvegarde_2026-12-23.json',
        directory: 'CACHE',
        encoding: 'utf8',
      }),
    );
    expect(mocks.stat).toHaveBeenCalledWith({
      path: 'fait2spee_sauvegarde_2026-12-23.json',
      directory: 'CACHE',
    });
    // Must NOT pass `text` alongside `files` so Android shares a pure JSON file
    const shareArg = mocks.share.mock.calls[0][0] as Record<string, unknown>;
    expect(shareArg.files).toEqual([
      'file:///data/user/0/com.fait2spee.app/cache/fait2spee_sauvegarde_2026-12-23.json',
    ]);
    expect(shareArg.text).toBeUndefined();
  });

  it('never reports success if temp file creation fails or produces an empty file on Android', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: 'file:///cache/test.json' });
    mocks.stat.mockResolvedValue({ size: 0 });

    const emptyRes = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Share backup',
    });
    expect(emptyRes.status).toBe('error');
    expect(mocks.share).not.toHaveBeenCalled();

    mocks.writeFile.mockRejectedValue(new Error('Disk full'));
    const failRes = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Share backup',
    });
    expect(failRes.status).toBe('error');
    expect(failRes.error).toContain('Disk full');
    expect(mocks.share).not.toHaveBeenCalled();
  });

  it('returns distinct cancelled vs error states when Android share sheet is dismissed or fails', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: 'file:///cache/backup.json' });
    mocks.stat.mockResolvedValue({ size: 1024 });

    expect(isExportCancellationError(new Error('Share canceled'))).toBe(true);
    expect(isExportCancellationError(new Error('Permission denied'))).toBe(false);

    mocks.share.mockRejectedValueOnce(new Error('Share canceled'));
    const cancelRes = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Share backup',
    });
    expect(cancelRes.status).toBe('cancelled');
    expect(cancelRes.method).toBe('native_share');

    mocks.share.mockRejectedValueOnce(new Error('No activity found'));
    const errRes = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Share backup',
    });
    expect(errRes.status).toBe('error');
    expect(errRes.error).toContain('No activity found');
  });

  it('supports native Android SAF file picker with explicit saved/cancelled/error outcomes', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.isPluginAvailable.mockReturnValue(true);

    mocks.saveJsonDocument.mockResolvedValueOnce({
      status: 'saved',
      uri: 'content://com.android.externalstorage.documents/document/primary%3ADownload%2Ffait2spee.json',
      filename: 'fait2spee_sauvegarde_2026-12-23.json',
      bytesWritten: 1850,
    });
    const saved = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Save',
      preferPicker: true,
      date: new Date(2026, 11, 23),
    });
    expect(saved.status).toBe('saved');
    expect(saved.method).toBe('native_picker');
    expect(saved.bytes).toBe(1850);

    mocks.saveJsonDocument.mockResolvedValueOnce({ status: 'cancelled' });
    const cancelled = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Save',
      preferPicker: true,
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.method).toBe('native_picker');

    mocks.saveJsonDocument.mockResolvedValueOnce({
      status: 'saved',
      uri: 'content://broken',
      bytesWritten: 0,
    });
    const broken = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Save',
      preferPicker: true,
    });
    expect(broken.status).toBe('error');
  });

  it('falls back cleanly to web Blob download outside native platform', async () => {
    mocks.isNativePlatform.mockReturnValue(false);
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const res = await exportDatabaseBackup(makeSampleDb(), {
      title: 'Backup',
      dialogTitle: 'Download',
      date: new Date(2026, 11, 23),
    });

    expect(res.status).toBe('downloaded');
    expect(res.method).toBe('web_download');
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });
});
