import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Download,
  FolderDown,
  Globe,
  HardDriveDownload,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getLocaleTag, localizeServiceMessage, useI18n } from '../i18n';
import type { UserPreferences, WorkoutDatabase } from '../types/workout';
import {
  type BackupExportResult,
  exportDatabaseBackup,
  exportQuarantineRawFile,
  formatBackupSize,
  isNativeFilePickerAvailable,
  isNativePlatform,
} from '../services/backupExport';
import { mergeCsvIntoDatabase } from '../services/csvImport';
import {
  clearMediaCache,
  collectActiveProgrammeMediaTargets,
  getCachedMediaStatus,
  isMediaCacheSupported,
  precacheProgrammeMedia,
} from '../services/mediaCache';
import {
  exportDatabaseJson,
  importDatabaseJson,
  restoreFromBackupSnapshot,
} from '../services/storage';
import {
  type BackupSnapshotRecord,
  clearQuarantineRecords,
  getBackupSnapshotAsync,
  getQuarantineRecordAsync,
  publishStorageStatus,
  type QuarantineRecord,
} from '../services/localPersistence';
import {
  DEFAULT_TRANSITION_SETTINGS,
  formatSecondsCompact,
} from '../services/workoutAdapter';
import { TransitionEditor } from './TransitionEditor';

interface DataSecurityModalProps {
  db: WorkoutDatabase;
  onClose: () => void;
  onUpdatePreferences: (prefs: UserPreferences) => void;
  onOpenQuestionnaire: () => void;
  onResetDurationLearning: () => void;
  onReplaceDatabase: (nextDb: WorkoutDatabase) => void;
  onResetDatabase: () => void;
}

export function DataSecurityModal({
  db,
  onClose,
  onUpdatePreferences,
  onOpenQuestionnaire,
  onResetDurationLearning,
  onReplaceDatabase,
  onResetDatabase,
}: DataSecurityModalProps) {
  const { lang, setLanguage, tr } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cacheAbortRef = useRef<AbortController | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [exportingMode, setExportingMode] = useState<'share' | 'picker' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [transitionsOpen, setTransitionsOpen] = useState(false);
  const nativePickerAvailable = isNativeFilePickerAvailable();
  const nativeApp = isNativePlatform();

  const mediaTargets = useMemo(
    () => collectActiveProgrammeMediaTargets(db.programmes),
    [db.programmes],
  );
  const [mediaStatus, setMediaStatus] = useState<{ cached: number; total: number }>({
    cached: 0,
    total: mediaTargets.length,
  });
  const [cachingProgress, setCachingProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [quarantineRecord, setQuarantineRecord] = useState<QuarantineRecord | null>(null);
  const [backupSnapshot, setBackupSnapshot] = useState<BackupSnapshotRecord | null>(null);

  useEffect(() => {
    let active = true;
    void getCachedMediaStatus(mediaTargets).then((status) => {
      if (active) setMediaStatus(status);
    });
    void Promise.all([getQuarantineRecordAsync(), getBackupSnapshotAsync()]).then(
      ([quarantine, snapshot]) => {
        if (!active) return;
        setQuarantineRecord(quarantine);
        setBackupSnapshot(snapshot);
      },
    );
    return () => {
      active = false;
      cacheAbortRef.current?.abort();
    };
  }, [mediaTargets]);

  const handlePrecacheMedia = async () => {
    if (mediaTargets.length === 0 || cachingProgress) return;
    const controller = new AbortController();
    cacheAbortRef.current = controller;
    setCachingProgress({ done: 0, total: mediaTargets.length });

    try {
      const res = await precacheProgrammeMedia(
        mediaTargets,
        (done, total) => setCachingProgress({ done, total }),
        controller.signal,
      );
      const nextStatus = await getCachedMediaStatus(mediaTargets);
      setMediaStatus(nextStatus);
      setFeedback({
        type: res.failed > 0 && res.succeeded === 0 ? 'error' : 'success',
        text:
          res.failed === 0
            ? tr(
                `${nextStatus.cached} animation${nextStatus.cached > 1 ? 's' : ''} prête${nextStatus.cached > 1 ? 's' : ''} hors-ligne.`,
                `${nextStatus.cached} animation${nextStatus.cached > 1 ? 's' : ''} ready offline.`,
              )
            : tr(
                `${res.succeeded} animation(s) mise(s) en cache (${res.failed} non récupérée(s), vérifie ta connexion).`,
                `${res.succeeded} animation(s) cached (${res.failed} unavailable, check your connection).`,
              ),
      });
    } finally {
      cacheAbortRef.current = null;
      setCachingProgress(null);
    }
  };

  const handleClearMediaCache = async () => {
    await clearMediaCache();
    setMediaStatus({ cached: 0, total: mediaTargets.length });
    setFeedback({
      type: 'success',
      text: tr('Cache des animations vidé.', 'Animation cache cleared.'),
    });
  };

  const applyExportFeedback = (res: BackupExportResult) => {
    const sizeLabel = formatBackupSize(res.bytes);
    if (res.status === 'saved') {
      setFeedback({
        type: 'success',
        text: tr(
          `Sauvegarde enregistrée : ${res.filename} (${sizeLabel}).`,
          `Backup saved: ${res.filename} (${sizeLabel}).`,
        ),
      });
      return;
    }
    if (res.status === 'shared') {
      setFeedback({
        type: 'success',
        text: tr(
          `Fichier ${res.filename} créé (${sizeLabel}) et transmis au partage Android.`,
          `File ${res.filename} created (${sizeLabel}) and sent to Android share.`,
        ),
      });
      return;
    }
    if (res.status === 'downloaded') {
      setFeedback({
        type: 'success',
        text: tr(
          `Téléchargement lancé : ${res.filename} (${sizeLabel}).`,
          `Download started: ${res.filename} (${sizeLabel}).`,
        ),
      });
      return;
    }
    if (res.status === 'cancelled') {
      setFeedback({
        type: 'warning',
        text:
          res.method === 'native_picker'
            ? tr(
                'Enregistrement annulé. Aucun fichier n’a été enregistré à l’emplacement choisi.',
                'Save cancelled. No file was written to the selected location.',
              )
            : tr(
                'Partage annulé. Aucune sauvegarde externe n’a été enregistrée. Tu peux réessayer ou copier le JSON.',
                'Share cancelled. No external backup was saved. You can retry or copy the JSON.',
              ),
      });
      return;
    }
    setFeedback({
      type: 'error',
      text: tr(
        `Échec de l’export JSON${res.error ? ` : ${res.error}` : '.'} Tu peux utiliser la copie dans le presse-papiers en secours.`,
        `JSON export failed${res.error ? `: ${res.error}` : '.'} You can use clipboard copy as a fallback.`,
      ),
    });
  };

  const handleExport = async (preferPicker = false) => {
    if (exportingMode) return;
    setExportingMode(preferPicker ? 'picker' : 'share');
    try {
      const res = await exportDatabaseBackup(db, {
        title: tr('Sauvegarde FAIT 2 SPEE', 'FAIT 2 SPEE Backup'),
        dialogTitle: tr('Enregistrer ou partager la sauvegarde JSON', 'Save or share JSON backup'),
        preferPicker,
      });
      applyExportFeedback(res);
    } catch {
      setFeedback({
        type: 'error',
        text: tr(
          'Impossible de créer le fichier de sauvegarde. Tu peux utiliser la copie dans le presse-papiers.',
          'Unable to create backup file. You can use clipboard copy as a fallback.',
        ),
      });
    } finally {
      setExportingMode(null);
    }
  };

  const handleCopyBackup = async () => {
    try {
      const json = exportDatabaseJson(db);
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = json;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!copied) throw new Error('execCommand copy failed');
      }
      setFeedback({
        type: 'success',
        text: tr(
          'Sauvegarde JSON copiée dans le presse-papiers.',
          'JSON backup copied to clipboard.',
        ),
      });
    } catch {
      setFeedback({
        type: 'error',
        text: tr('Copie impossible sur cet appareil.', 'Copy not supported on this device.'),
      });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isCsv = file.name.toLowerCase().endsWith('.csv');
    const maxBytes = isCsv ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFeedback({
        type: 'error',
        text: isCsv
          ? tr(
              'Fichier CSV trop volumineux (maximum 2 Mo).',
              'CSV file is too large (maximum 2 MB).',
            )
          : tr(
              'Sauvegarde JSON trop volumineuse (maximum 5 Mo).',
              'JSON backup is too large (maximum 5 MB).',
            ),
      });
      return;
    }

    try {
      const text = await file.text();
      if (isCsv) {
        const { db: merged, importedSessions, skippedSessions } = mergeCsvIntoDatabase(text, db);
        onReplaceDatabase(merged);
        const snap = await getBackupSnapshotAsync('pre_import');
        setBackupSnapshot(snap);
        setFeedback({
          type: 'success',
          text: tr(
            `CSV importé : ${importedSessions} séance(s) ajoutée(s)${skippedSessions > 0 ? ` (${skippedSessions} déjà présente(s))` : ''}.`,
            `CSV imported: ${importedSessions} workout(s) added${skippedSessions > 0 ? ` (${skippedSessions} already present)` : ''}.`,
          ),
        });
      } else {
        const imported = importDatabaseJson(text, db);
        onReplaceDatabase(imported);
        const snap = await getBackupSnapshotAsync('pre_import');
        setBackupSnapshot(snap);
        setFeedback({
          type: 'success',
          text: tr(
            `Sauvegarde importée (${imported.seances.length} séances, ${imported.programmes.length} programmes).`,
            `Backup imported (${imported.seances.length} workouts, ${imported.programmes.length} programs).`,
          ),
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? localizeServiceMessage(err.message, lang)
            : tr('Échec de validation du fichier.', 'File validation failed.'),
      });
    }
  };

  const handleRestoreSnapshot = async () => {
    const res = await restoreFromBackupSnapshot(backupSnapshot?.kind);
    if (res.ok && res.db) {
      onReplaceDatabase(res.db);
      setFeedback({
        type: 'success',
        text: tr(
          `Instantané restauré (${res.db.seances.length} séances, ${res.db.programmes.length} programmes).`,
          `Snapshot restored (${res.db.seances.length} workouts, ${res.db.programmes.length} programs).`,
        ),
      });
    } else {
      setFeedback({
        type: 'error',
        text:
          localizeServiceMessage(res.error, lang) ||
          tr('Impossible de restaurer cet instantané.', 'Unable to restore this snapshot.'),
      });
    }
  };

  const handleDownloadQuarantine = async () => {
    if (!quarantineRecord) return;
    const filename = `fait2spee_quarantaine_${quarantineRecord.quarantinedAt.slice(0, 10)}.txt`;
    const res = await exportQuarantineRawFile(quarantineRecord.rawText, filename, {
      title: tr('Donnée brute en quarantaine', 'Quarantined raw data'),
      dialogTitle: tr('Exporter la donnée brute', 'Export raw data'),
    });
    if (res.status === 'saved' || res.status === 'shared' || res.status === 'downloaded') {
      setFeedback({
        type: 'success',
        text: tr(
          `Donnée brute mise en quarantaine exportée (${res.filename}).`,
          `Quarantined raw data exported (${res.filename}).`,
        ),
      });
    } else if (res.status === 'cancelled') {
      setFeedback({
        type: 'warning',
        text: tr('Export de la quarantaine annulé.', 'Quarantine export cancelled.'),
      });
    } else {
      setFeedback({
        type: 'error',
        text: tr(
          `Échec d’export de la quarantaine${res.error ? ` : ${res.error}` : '.'}`,
          `Quarantine export failed${res.error ? `: ${res.error}` : '.'}`,
        ),
      });
    }
  };

  const handleClearQuarantine = async () => {
    await clearQuarantineRecords();
    setQuarantineRecord(null);
    publishStorageStatus(null);
    setFeedback({ type: 'success', text: tr('Quarantaine nettoyée.', 'Quarantine cleared.') });
  };

  const restOptions = [60, 90, 120, 180];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-security-title"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#8B5CF6]/15 flex items-center justify-center text-[#8B5CF6]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="modal-security-title" className="text-lg font-bold text-[#F5F5F7]">
                {tr('Paramètres & Confidentialité', 'Settings & Privacy')}
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                {tr(
                  'Stockage 100 % local, zéro serveur externe',
                  '100% local storage, zero external servers',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fermer', 'Close')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Language Switcher */}
        <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
          <div className="flex items-start gap-3">
            <Globe className="h-5 w-5 text-[#8B5CF6] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F5F5F7]">
                {tr('Langue de l’application', 'App language')}
              </p>
              <p className="text-xs text-[#A1A1AA] leading-relaxed mt-0.5">
                {tr(
                  'Interface + noms et instructions des 1 324 exercices. 100 % hors-ligne.',
                  'Interface + names and instructions for all 1,324 exercises. 100% offline.',
                )}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={tr('Choix de la langue', 'Language selection')}>
            {(['fr', 'en'] as const).map((code) => {
              const active = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setLanguage(code);
                    setFeedback({
                      type: 'success',
                      text:
                        code === 'en'
                          ? 'Language switched to English.'
                          : 'Langue passée en français.',
                    });
                  }}
                  className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                    active
                      ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]'
                      : 'bg-[#17171F] text-[#A1A1AA] hover:text-white border border-transparent'
                  }`}
                >
                  <span>{code === 'fr' ? 'Français' : 'English'}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy statement */}
        <div className="rounded-2xl bg-[#23232E] p-4 space-y-1.5">
          <p className="text-sm font-semibold text-[#F5F5F7]">
            {tr('Vos données vous appartiennent', 'Your data belongs to you')}
          </p>
          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            {tr(
              'Toutes vos séances, charges et mensurations restent enregistrées uniquement sur cet appareil. Aucune donnée personnelle n’est collectée, partagée ou envoyée en ligne.',
              'All your workouts, loads, and settings remain stored only on this device. No personal data is collected, shared, or sent online.',
            )}
          </p>
        </div>

        {/* Preferences */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold tracking-wider uppercase text-[#A1A1AA]">
            {tr('Préférences d’entraînement', 'Training preferences')}
          </h3>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[#F5F5F7] block">
              {tr('Temps de repos par défaut', 'Default rest time')}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {restOptions.map((sec) => {
                const active = db.preferences.dureeReposDefaut === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({ ...db.preferences, dureeReposDefaut: sec })
                    }
                    className={`min-h-[44px] rounded-xl text-sm font-semibold tabular-nums transition-colors ${
                      active
                        ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]'
                        : 'bg-[#23232E] text-[#A1A1AA] hover:text-white border border-transparent'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#23232E] px-4 py-3">
            <div className="flex items-center gap-3">
              {db.preferences.sonFinRepos ? (
                <Volume2 className="h-5 w-5 text-[#8B5CF6]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
              )}
              <div>
                <p className="text-sm font-medium text-[#F5F5F7]">
                  {tr('Signal sonore fin de repos', 'Rest end sound alert')}
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  {tr('Bip discret à 00:00', 'Subtle beep at 00:00')}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={db.preferences.sonFinRepos}
              onClick={() =>
                onUpdatePreferences({
                  ...db.preferences,
                  sonFinRepos: !db.preferences.sonFinRepos,
                })
              }
              className={`min-h-[36px] min-w-[56px] rounded-full p-1 transition-colors flex items-center ${
                db.preferences.sonFinRepos ? 'bg-[#8B5CF6] justify-end' : 'bg-[#0B0B0F] justify-start'
              }`}
            >
              <span className="h-6 w-6 rounded-full bg-white block" />
            </button>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[#F5F5F7] block">
              {tr('Objectif hebdomadaire (séances / semaine)', 'Weekly goal (sessions / week)')}
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[0, 2, 3, 4, 5, 6].map((goal) => {
                const active = db.preferences.objectifHebdo === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({ ...db.preferences, objectifHebdo: goal })
                    }
                    className={`min-h-[44px] rounded-xl text-sm font-semibold tabular-nums transition-colors ${
                      active
                        ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]'
                        : 'bg-[#23232E] text-[#A1A1AA] hover:text-white border border-transparent'
                    }`}
                  >
                    {goal === 0 ? tr('Aucun', 'None') : goal}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#23232E] overflow-hidden">
            <button
              type="button"
              onClick={() => setTransitionsOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left min-h-[48px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Clock className="h-5 w-5 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F5F5F7]">
                    {tr('Temps de matériel par défaut', 'Default equipment transitions')}
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate tabular-nums">
                    {tr('Poulies', 'Cables')}{' '}
                    {formatSecondsCompact(
                      (db.preferences.tempsTransition ?? DEFAULT_TRANSITION_SETTINGS).pouliesSec,
                    )}{' '}
                    · {tr('Barres', 'Barbells')}{' '}
                    {formatSecondsCompact(
                      (db.preferences.tempsTransition ?? DEFAULT_TRANSITION_SETTINGS).barresSec,
                    )}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#A1A1AA] transition-transform shrink-0 ${
                  transitionsOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {transitionsOpen && (
              <div className="px-4 pb-4 pt-1">
                <TransitionEditor
                  value={db.preferences.tempsTransition ?? DEFAULT_TRANSITION_SETTINGS}
                  onChange={(next) =>
                    onUpdatePreferences({ ...db.preferences, tempsTransition: next })
                  }
                />
              </div>
            )}
          </div>

          {/* Profile questionnaire + learned duration pace */}
          <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#F5F5F7]">
                  {tr('Mon profil sportif & objectifs', 'My training profile & goals')}
                </p>
                <p className="text-xs text-[#A1A1AA] truncate">
                  {db.profile?.questionnaireComplete
                    ? tr(
                        `${db.profile.seancesParSemaine} séance(s)/sem · max ${db.profile.dureeMaxSeanceMin} min`,
                        `${db.profile.seancesParSemaine} session(s)/wk · max ${db.profile.dureeMaxSeanceMin} min`,
                      )
                    : tr('Questionnaire non encore complété', 'Profile questionnaire not completed yet')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuestionnaire();
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#35234F] hover:bg-[#432B63] text-xs font-bold text-[#B794F6] flex items-center gap-1.5 shrink-0"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                {db.profile?.questionnaireComplete
                  ? tr('Modifier', 'Edit')
                  : tr('Compléter', 'Complete')}
              </button>
            </div>

            {db.durationLearning && db.durationLearning.nbSeancesApprises > 0 && (
              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F5F5F7] tabular-nums">
                    {tr(
                      `Calibrage durée réelle : ×${db.durationLearning.facteurRythme.toFixed(2)} (${db.durationLearning.nbSeancesApprises} séance${db.durationLearning.nbSeancesApprises > 1 ? 's' : ''})`,
                      `Real-duration calibration: ×${db.durationLearning.facteurRythme.toFixed(2)} (${db.durationLearning.nbSeancesApprises} session${db.durationLearning.nbSeancesApprises > 1 ? 's' : ''})`,
                    )}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA]">
                    {tr(
                      'Ajuste de manière ciblée installation, transitions et rythme d’exécution sans modifier tes repos prescrits.',
                      'Fine-tunes setup, transitions, and lifting pace without altering your prescribed rest periods.',
                    )}
                  </p>
                  {(() => {
                    const comp = db.durationLearning.composantes;
                    if (!comp) return null;
                    const parts: string[] = [];
                    if (comp.pouliesSecDelta !== 0) parts.push(`${tr('Poulies', 'Cables')} ${comp.pouliesSecDelta > 0 ? '+' : ''}${comp.pouliesSecDelta}s`);
                    if (comp.barresSecDelta !== 0) parts.push(`${tr('Barres', 'Barbells')} ${comp.barresSecDelta > 0 ? '+' : ''}${comp.barresSecDelta}s`);
                    if (comp.halteresSecDelta !== 0) parts.push(`${tr('Haltères', 'Dumbbells')} ${comp.halteresSecDelta > 0 ? '+' : ''}${comp.halteresSecDelta}s`);
                    if (comp.machinesSecDelta !== 0) parts.push(`${tr('Machines', 'Machines')} ${comp.machinesSecDelta > 0 ? '+' : ''}${comp.machinesSecDelta}s`);
                    if (comp.transitionDeltaSec !== 0) parts.push(`${tr('Transitions', 'Transitions')} ${comp.transitionDeltaSec > 0 ? '+' : ''}${comp.transitionDeltaSec}s`);
                    if (parts.length === 0) return null;
                    return (
                      <p className="mt-1 text-[11px] text-[#B794F6] tabular-nums">
                        {parts.join(' · ')}
                      </p>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onResetDurationLearning();
                    setFeedback({
                      type: 'success',
                      text: tr(
                        'Calibrage de durée réinitialisé.',
                        'Duration calibration reset.',
                      ),
                    });
                  }}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-[11px] font-semibold text-[#A1A1AA] hover:text-white flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  {tr('Réinitialiser', 'Reset')}
                </button>
              </div>
            )}
          </div>

          {isMediaCacheSupported() && (
            <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F5F5F7]">
                    {tr(
                      'Animations hors-ligne des programmes',
                      'Offline program animations',
                    )}
                  </p>
                  <p className="text-xs text-[#A1A1AA] tabular-nums mt-0.5">
                    {mediaTargets.length === 0
                      ? tr(
                          'Ajoute d’abord des exercices à un programme actif.',
                          'Add exercises to an active program first.',
                        )
                      : tr(
                          `${mediaStatus.cached} / ${mediaStatus.total} animation${mediaStatus.total > 1 ? 's' : ''} enregistrée${mediaStatus.cached > 1 ? 's' : ''} sur l’appareil`,
                          `${mediaStatus.cached} / ${mediaStatus.total} animation${mediaStatus.total > 1 ? 's' : ''} saved on device`,
                        )}
                  </p>
                </div>
                <HardDriveDownload className="h-5 w-5 text-[#8B5CF6] shrink-0" aria-hidden="true" />
              </div>

              {cachingProgress && (
                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-[#17171F] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#8B5CF6] transition-all"
                      style={{
                        width: `${Math.round((cachingProgress.done / Math.max(1, cachingProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#B794F6] tabular-nums">
                    {tr(
                      `Téléchargement ${cachingProgress.done} / ${cachingProgress.total}…`,
                      `Downloading ${cachingProgress.done} / ${cachingProgress.total}…`,
                    )}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mediaTargets.length === 0 || Boolean(cachingProgress)}
                  onClick={() => void handlePrecacheMedia()}
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#35234F] hover:bg-[#432B63] disabled:opacity-40 text-xs font-bold text-[#B794F6] flex items-center justify-center gap-1.5 transition-colors"
                >
                  <HardDriveDownload className="h-4 w-4" aria-hidden="true" />
                  {cachingProgress
                    ? tr('Préchargement…', 'Caching…')
                    : mediaStatus.total > 0 && mediaStatus.cached >= mediaStatus.total
                      ? tr('Tout est déjà en cache', 'All cached offline')
                      : tr('Précharger mes programmes', 'Cache my programs')}
                </button>
                {mediaStatus.cached > 0 && !cachingProgress && (
                  <button
                    type="button"
                    onClick={() => void handleClearMediaCache()}
                    className="min-h-[42px] px-3 rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    {tr('Vider', 'Clear')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Backup & Restore */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold tracking-wider uppercase text-[#A1A1AA]">
            {tr('Sauvegarde & Restauration sécurisée', 'Backup & Safe Restore')}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={exportingMode !== null}
              onClick={() => void handleExport(false)}
              className="min-h-[48px] rounded-2xl bg-[#23232E] hover:bg-[#2B2B38] disabled:opacity-50 text-[#F5F5F7] font-semibold text-sm px-4 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              {exportingMode === 'share'
                ? tr('Préparation…', 'Preparing…')
                : nativeApp
                  ? tr('Exporter / Partager (JSON)', 'Export / Share (JSON)')
                  : tr('Exporter (JSON)', 'Export (JSON)')}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] rounded-2xl bg-[#23232E] hover:bg-[#2B2B38] text-[#F5F5F7] font-semibold text-sm px-4 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-[#35D07F]" aria-hidden="true" />
              {tr('Importer (JSON / CSV)', 'Import (JSON / CSV)')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json,text/csv,.csv"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>

          {nativePickerAvailable && (
            <button
              type="button"
              disabled={exportingMode !== null}
              onClick={() => void handleExport(true)}
              className="w-full min-h-[44px] rounded-xl bg-[#35234F] hover:bg-[#432B63] disabled:opacity-50 border border-[#8B5CF6]/40 text-xs font-bold text-[#F5F5F7] flex items-center justify-center gap-2 transition-colors"
            >
              <FolderDown className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
              {exportingMode === 'picker'
                ? tr('Ouverture de Fichiers…', 'Opening Files…')
                : tr('Enregistrer dans un dossier (Fichiers)', 'Save to folder (Files)')}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyBackup()}
            className="w-full min-h-[42px] rounded-xl bg-[#23232E]/70 hover:bg-[#2B2B38] text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
          >
            {tr(
              'Copier la sauvegarde JSON dans le presse-papiers',
              'Copy JSON backup to clipboard',
            )}
          </button>

          {backupSnapshot && (
            <div className="rounded-2xl bg-[#23232E] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F5F5F7]">
                  {tr('Instantané de secours disponible', 'Recovery snapshot available')}
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  {backupSnapshot.kind === 'pre_import'
                    ? tr('Copie automatique avant import', 'Auto backup before import')
                    : backupSnapshot.kind === 'pre_migration'
                      ? tr('Copie automatique avant migration', 'Auto backup before migration')
                      : tr('Dernier état sain vérifié', 'Last verified healthy state')}{' '}
                  · {new Date(backupSnapshot.savedAt).toLocaleString(getLocaleTag(lang))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRestoreSnapshot()}
                className="min-h-[38px] px-3 rounded-xl bg-[#35234F] hover:bg-[#432B63] text-xs font-bold text-[#B794F6] shrink-0"
              >
                {tr('Restaurer', 'Restore')}
              </button>
            </div>
          )}

          {quarantineRecord && (
            <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-3.5 space-y-2.5">
              <div>
                <p className="text-xs font-bold text-[#FBBF24]">
                  {tr(
                    `Donnée mise en quarantaine (${quarantineRecord.source})`,
                    `Quarantined data (${quarantineRecord.source})`,
                  )}
                </p>
                <p className="text-[11px] text-[#F5F5F7]/85 mt-0.5">
                  {localizeServiceMessage(quarantineRecord.reason, lang)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadQuarantine}
                  className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-white"
                >
                  {tr('Télécharger la donnée brute', 'Download raw data')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearQuarantine()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#17171F] hover:bg-[#23232E] text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  {tr('Ignorer & débloquer', 'Dismiss & unlock')}
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-xl px-4 py-3 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-[#35D07F]/15 text-[#35D07F]'
                  : feedback.type === 'warning'
                    ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                    : 'bg-[#EF4444]/15 text-[#EF4444]'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Danger Zone */}
        <div className="pt-2 border-t border-white/[0.08]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full min-h-[46px] rounded-2xl border border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/10 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {tr('Réinitialiser toutes les données', 'Reset all data')}
            </button>
          ) : (
            <div className="rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/30 p-4 space-y-3">
              <p className="text-xs text-[#F5F5F7]">
                {tr(
                  'Confirmer la suppression définitive de toutes vos données locales (salles, programmes et historique) ?',
                  'Permanently delete all local data (gyms, programs, and history)?',
                )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#23232E] text-white text-xs font-semibold"
                >
                  {tr('Annuler', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetDatabase();
                    setConfirmReset(false);
                    setFeedback({
                      type: 'success',
                      text: tr('Données réinitialisées.', 'Data reset.'),
                    });
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#EF4444] text-white text-xs font-bold"
                >
                  {tr('Oui, réinitialiser', 'Yes, reset')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
