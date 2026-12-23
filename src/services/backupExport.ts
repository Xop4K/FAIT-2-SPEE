import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { WorkoutDatabase } from '../types/workout';
import { exportDatabaseJson, validateAndSanitizeDatabase } from './storage';

export type BackupExportMethod = 'native_picker' | 'native_share' | 'web_download';
export type BackupExportStatus = 'saved' | 'shared' | 'downloaded' | 'cancelled' | 'error';

export interface BackupExportResult {
  status: BackupExportStatus;
  method: BackupExportMethod;
  filename: string;
  bytes: number;
  uri?: string;
  activityType?: string;
  error?: string;
}

interface NativeBackupExportPlugin {
  saveJsonDocument(options: {
    filename: string;
    content: string;
    mimeType?: string;
  }): Promise<{
    status: 'saved' | 'cancelled';
    uri?: string;
    filename?: string;
    bytesWritten?: number;
  }>;
}

const BackupExportNative = registerPlugin<NativeBackupExportPlugin>('BackupExport');

export interface PreparedBackupPayload {
  json: string;
  filename: string;
  bytes: number;
}

export function buildBackupFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `fait2spee_sauvegarde_${y}-${m}-${d}.json`;
}

export function sanitizeExportFilename(raw: string, fallback = 'fait2spee_sauvegarde.json'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

export function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return unescape(encodeURIComponent(text)).length;
}

export function formatBackupSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Generates and strictly validates the backup JSON before any file write occurs,
 * ensuring the exported file is complete, valid JSON, and re-importable.
 */
export function prepareValidatedBackupJson(
  db: WorkoutDatabase,
  date = new Date(),
): PreparedBackupPayload {
  const json = exportDatabaseJson(db);
  if (!json || json.trim().length === 0) {
    throw new Error('La sauvegarde générée est vide.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Le JSON de sauvegarde généré est invalide.');
  }

  // Verify the exported JSON passes the exact same validation used on import
  validateAndSanitizeDatabase(parsed);

  const bytes = getUtf8ByteLength(json);
  if (bytes <= 0) {
    throw new Error('La taille du fichier de sauvegarde est invalide.');
  }

  return {
    json,
    filename: buildBackupFilename(date),
    bytes,
  };
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function isNativeFilePickerAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BackupExport');
}

export function isExportCancellationError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
    return true;
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message)
          : '';
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes('share canceled') ||
    normalized.includes('share cancelled') ||
    normalized.includes('user canceled') ||
    normalized.includes('user cancelled') ||
    normalized === 'canceled' ||
    normalized === 'cancelled'
  );
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

export async function saveTextWithNativePicker(
  content: string,
  filename: string,
  mimeType = 'application/json',
): Promise<BackupExportResult> {
  const safeName = sanitizeExportFilename(filename);
  const expectedBytes = getUtf8ByteLength(content);

  if (expectedBytes <= 0) {
    return {
      status: 'error',
      method: 'native_picker',
      filename: safeName,
      bytes: 0,
      error: 'Contenu de sauvegarde vide.',
    };
  }

  try {
    const res = await BackupExportNative.saveJsonDocument({
      filename: safeName,
      content,
      mimeType,
    });

    if (res.status === 'cancelled') {
      return {
        status: 'cancelled',
        method: 'native_picker',
        filename: safeName,
        bytes: 0,
      };
    }

    const bytesWritten =
      typeof res.bytesWritten === 'number' && Number.isFinite(res.bytesWritten)
        ? res.bytesWritten
        : 0;
    if (res.status !== 'saved' || !res.uri || bytesWritten <= 0) {
      return {
        status: 'error',
        method: 'native_picker',
        filename: safeName,
        bytes: 0,
        error: 'Le fichier n’a pas pu être vérifié après l’écriture.',
      };
    }

    return {
      status: 'saved',
      method: 'native_picker',
      filename: res.filename || safeName,
      bytes: bytesWritten,
      uri: res.uri,
    };
  } catch (err) {
    if (isExportCancellationError(err)) {
      return {
        status: 'cancelled',
        method: 'native_picker',
        filename: safeName,
        bytes: 0,
      };
    }
    return {
      status: 'error',
      method: 'native_picker',
      filename: safeName,
      bytes: 0,
      error: extractErrorMessage(err, 'Impossible d’ouvrir le sélecteur de fichiers Android.'),
    };
  }
}

export async function exportTextViaNativeShare(
  content: string,
  filename: string,
  options: { title: string; dialogTitle: string },
): Promise<BackupExportResult> {
  const safeName = sanitizeExportFilename(filename);
  const expectedBytes = getUtf8ByteLength(content);

  if (expectedBytes <= 0) {
    return {
      status: 'error',
      method: 'native_share',
      filename: safeName,
      bytes: 0,
      error: 'Contenu de sauvegarde vide.',
    };
  }

  let fileUri = '';
  let verifiedSize = expectedBytes;

  try {
    const writeRes = await Filesystem.writeFile({
      path: safeName,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });

    const statRes = await Filesystem.stat({
      path: safeName,
      directory: Directory.Cache,
    });

    if (!statRes || typeof statRes.size !== 'number' || statRes.size <= 0) {
      throw new Error('Le fichier temporaire créé est vide ou introuvable.');
    }
    verifiedSize = statRes.size;

    fileUri =
      writeRes.uri ||
      (
        await Filesystem.getUri({
          path: safeName,
          directory: Directory.Cache,
        })
      ).uri;

    if (!fileUri) {
      throw new Error('Impossible de résoudre le chemin du fichier de sauvegarde.');
    }
  } catch (err) {
    return {
      status: 'error',
      method: 'native_share',
      filename: safeName,
      bytes: 0,
      error: extractErrorMessage(
        err,
        'Impossible d’écrire le fichier de sauvegarde sur l’appareil.',
      ),
    };
  }

  // Keep the cached file intact after Share returns because target apps (Drive, Gmail, etc.)
  // may read the FileProvider content:// URI asynchronously.
  try {
    const shareRes = await Share.share({
      title: options.title,
      dialogTitle: options.dialogTitle,
      files: [fileUri],
    });

    return {
      status: 'shared',
      method: 'native_share',
      filename: safeName,
      bytes: verifiedSize,
      uri: fileUri,
      activityType: shareRes.activityType || undefined,
    };
  } catch (err) {
    if (isExportCancellationError(err)) {
      return {
        status: 'cancelled',
        method: 'native_share',
        filename: safeName,
        bytes: verifiedSize,
        uri: fileUri,
      };
    }
    return {
      status: 'error',
      method: 'native_share',
      filename: safeName,
      bytes: 0,
      uri: fileUri,
      error: extractErrorMessage(
        err,
        'La feuille de partage Android n’a pas pu s’ouvrir.',
      ),
    };
  }
}

export function exportTextViaWebDownload(
  content: string,
  filename: string,
  mimeType = 'application/json',
): BackupExportResult {
  const safeName = sanitizeExportFilename(filename);
  const bytes = getUtf8ByteLength(content);

  if (bytes <= 0) {
    return {
      status: 'error',
      method: 'web_download',
      filename: safeName,
      bytes: 0,
      error: 'Contenu de sauvegarde vide.',
    };
  }

  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    // Delay revocation slightly so downloads never abort on slower browsers
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return {
      status: 'downloaded',
      method: 'web_download',
      filename: safeName,
      bytes,
    };
  } catch (err) {
    return {
      status: 'error',
      method: 'web_download',
      filename: safeName,
      bytes: 0,
      error: extractErrorMessage(err, 'Impossible de lancer le téléchargement du fichier.'),
    };
  }
}

export async function exportDatabaseBackup(
  db: WorkoutDatabase,
  options: {
    title: string;
    dialogTitle: string;
    preferPicker?: boolean;
    date?: Date;
  },
): Promise<BackupExportResult> {
  let payload: PreparedBackupPayload;
  try {
    payload = prepareValidatedBackupJson(db, options.date);
  } catch (err) {
    const fallbackName = buildBackupFilename(options.date);
    return {
      status: 'error',
      method: isNativePlatform()
        ? options.preferPicker && isNativeFilePickerAvailable()
          ? 'native_picker'
          : 'native_share'
        : 'web_download',
      filename: fallbackName,
      bytes: 0,
      error: extractErrorMessage(err, 'Impossible de valider la sauvegarde JSON.'),
    };
  }

  if (isNativePlatform()) {
    if (options.preferPicker && isNativeFilePickerAvailable()) {
      return saveTextWithNativePicker(payload.json, payload.filename, 'application/json');
    }
    return exportTextViaNativeShare(payload.json, payload.filename, {
      title: options.title,
      dialogTitle: options.dialogTitle,
    });
  }

  return exportTextViaWebDownload(payload.json, payload.filename, 'application/json');
}

export async function exportQuarantineRawFile(
  rawText: string,
  filename: string,
  options: { title: string; dialogTitle: string },
): Promise<BackupExportResult> {
  if (isNativePlatform()) {
    return exportTextViaNativeShare(rawText, filename, options);
  }
  return exportTextViaWebDownload(rawText, filename, 'text/plain;charset=utf-8');
}
