import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Download,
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
import type { UserPreferences, WorkoutDatabase } from '../types/workout';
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cacheAbortRef = useRef<AbortController | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [transitionsOpen, setTransitionsOpen] = useState(false);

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
            ? `${nextStatus.cached} animation${nextStatus.cached > 1 ? 's' : ''} prête${nextStatus.cached > 1 ? 's' : ''} hors-ligne.`
            : `${res.succeeded} animation(s) mise(s) en cache (${res.failed} non récupérée(s), vérifie ta connexion).`,
      });
    } finally {
      cacheAbortRef.current = null;
      setCachingProgress(null);
    }
  };

  const handleClearMediaCache = async () => {
    await clearMediaCache();
    setMediaStatus({ cached: 0, total: mediaTargets.length });
    setFeedback({ type: 'success', text: 'Cache des animations vidé.' });
  };

  const handleExport = async () => {
    try {
      const json = exportDatabaseJson(db);
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `fait2spee_sauvegarde_${stamp}.json`;

      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (typeof navigator !== 'undefined' && navigator.share) {
        try {
          const file = new File([blob], filename, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'Sauvegarde FAIT 2 SPEE' });
          }
        } catch {
          // User cancelled native share or WebView does not allow file share
        }
      }

      setFeedback({ type: 'success', text: 'Sauvegarde JSON exportée avec succès.' });
    } catch {
      setFeedback({ type: 'error', text: 'Impossible de générer la sauvegarde.' });
    }
  };

  const handleCopyBackup = async () => {
    try {
      const json = exportDatabaseJson(db);
      await navigator.clipboard.writeText(json);
      setFeedback({ type: 'success', text: 'Sauvegarde JSON copiée dans le presse-papiers.' });
    } catch {
      setFeedback({ type: 'error', text: 'Copie impossible sur cet appareil.' });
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
          ? 'Fichier CSV trop volumineux (maximum 2 Mo).'
          : 'Sauvegarde JSON trop volumineuse (maximum 5 Mo).',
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
          text: `CSV importé : ${importedSessions} séance(s) ajoutée(s)${skippedSessions > 0 ? ` (${skippedSessions} déjà présente(s))` : ''}.`,
        });
      } else {
        const imported = importDatabaseJson(text, db);
        onReplaceDatabase(imported);
        const snap = await getBackupSnapshotAsync('pre_import');
        setBackupSnapshot(snap);
        setFeedback({
          type: 'success',
          text: `Sauvegarde importée (${imported.seances.length} séances, ${imported.programmes.length} programmes).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Échec de validation du fichier.',
      });
    }
  };

  const handleRestoreSnapshot = async () => {
    const res = await restoreFromBackupSnapshot(backupSnapshot?.kind);
    if (res.ok && res.db) {
      onReplaceDatabase(res.db);
      setFeedback({
        type: 'success',
        text: `Instantané restauré (${res.db.seances.length} séances, ${res.db.programmes.length} programmes).`,
      });
    } else {
      setFeedback({
        type: 'error',
        text: res.error ?? 'Impossible de restaurer cet instantané.',
      });
    }
  };

  const handleDownloadQuarantine = () => {
    if (!quarantineRecord) return;
    const blob = new Blob([quarantineRecord.rawText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fait2spee_quarantaine_${quarantineRecord.quarantinedAt.slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', text: 'Donnée brute mise en quarantaine téléchargée.' });
  };

  const handleClearQuarantine = async () => {
    await clearQuarantineRecords();
    setQuarantineRecord(null);
    publishStorageStatus(null);
    setFeedback({ type: 'success', text: 'Quarantaine nettoyée.' });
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
                Paramètres & Confidentialité
              </h2>
              <p className="text-xs text-[#A1A1AA]">Stockage 100 % local, zéro serveur externe</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Privacy statement */}
        <div className="rounded-2xl bg-[#23232E] p-4 space-y-1.5">
          <p className="text-sm font-semibold text-[#F5F5F7]">Vos données vous appartiennent</p>
          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            Toutes vos séances, charges et mensurations restent enregistrées uniquement sur cet appareil.
            Aucune donnée personnelle n’est collectée, partagée ou envoyée en ligne.
          </p>
        </div>

        {/* Preferences */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold tracking-wider uppercase text-[#A1A1AA]">
            Préférences d’entraînement
          </h3>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[#F5F5F7] block">
              Temps de repos par défaut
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
                <p className="text-sm font-medium text-[#F5F5F7]">Signal sonore fin de repos</p>
                <p className="text-xs text-[#A1A1AA]">Bip discret à 00:00</p>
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
              Objectif hebdomadaire (séances / semaine)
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
                    {goal === 0 ? 'Aucun' : goal}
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
                    Temps de matériel par défaut
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate tabular-nums">
                    Poulies{' '}
                    {formatSecondsCompact(
                      (db.preferences.tempsTransition ?? DEFAULT_TRANSITION_SETTINGS).pouliesSec,
                    )}{' '}
                    · Barres{' '}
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
                <p className="text-sm font-medium text-[#F5F5F7]">Mon profil sportif & objectifs</p>
                <p className="text-xs text-[#A1A1AA] truncate">
                  {db.profile?.questionnaireComplete
                    ? `${db.profile.seancesParSemaine} séance(s)/sem · max ${db.profile.dureeMaxSeanceMin} min`
                    : 'Questionnaire non encore complété'}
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
                {db.profile?.questionnaireComplete ? 'Modifier' : 'Compléter'}
              </button>
            </div>

            {db.durationLearning && db.durationLearning.nbSeancesApprises > 0 && (
              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F5F5F7] tabular-nums">
                    Calibrage durée réelle : ×{db.durationLearning.facteurRythme.toFixed(2)} (
                    {db.durationLearning.nbSeancesApprises} séance
                    {db.durationLearning.nbSeancesApprises > 1 ? 's' : ''})
                  </p>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Ajuste de manière ciblée installation, transitions et rythme d’exécution sans modifier tes repos prescrits.
                  </p>
                  {(() => {
                    const comp = db.durationLearning.composantes;
                    if (!comp) return null;
                    const parts: string[] = [];
                    if (comp.pouliesSecDelta !== 0) parts.push(`Poulies ${comp.pouliesSecDelta > 0 ? '+' : ''}${comp.pouliesSecDelta}s`);
                    if (comp.barresSecDelta !== 0) parts.push(`Barres ${comp.barresSecDelta > 0 ? '+' : ''}${comp.barresSecDelta}s`);
                    if (comp.halteresSecDelta !== 0) parts.push(`Haltères ${comp.halteresSecDelta > 0 ? '+' : ''}${comp.halteresSecDelta}s`);
                    if (comp.machinesSecDelta !== 0) parts.push(`Machines ${comp.machinesSecDelta > 0 ? '+' : ''}${comp.machinesSecDelta}s`);
                    if (comp.transitionDeltaSec !== 0) parts.push(`Transitions ${comp.transitionDeltaSec > 0 ? '+' : ''}${comp.transitionDeltaSec}s`);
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
                    setFeedback({ type: 'success', text: 'Calibrage de durée réinitialisé.' });
                  }}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-[11px] font-semibold text-[#A1A1AA] hover:text-white flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Réinitialiser
                </button>
              </div>
            )}
          </div>

          {isMediaCacheSupported() && (
            <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F5F5F7]">
                    Animations hors-ligne des programmes
                  </p>
                  <p className="text-xs text-[#A1A1AA] tabular-nums mt-0.5">
                    {mediaTargets.length === 0
                      ? 'Ajoute d’abord des exercices à un programme actif.'
                      : `${mediaStatus.cached} / ${mediaStatus.total} animation${mediaStatus.total > 1 ? 's' : ''} enregistrée${mediaStatus.cached > 1 ? 's' : ''} sur l’appareil`}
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
                    Téléchargement {cachingProgress.done} / {cachingProgress.total}…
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
                    ? 'Préchargement…'
                    : mediaStatus.total > 0 && mediaStatus.cached >= mediaStatus.total
                      ? 'Tout est déjà en cache'
                      : 'Précharger mes programmes'}
                </button>
                {mediaStatus.cached > 0 && !cachingProgress && (
                  <button
                    type="button"
                    onClick={() => void handleClearMediaCache()}
                    className="min-h-[42px] px-3 rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    Vider
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Backup & Restore */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold tracking-wider uppercase text-[#A1A1AA]">
            Sauvegarde & Restauration sécurisée
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[48px] rounded-2xl bg-[#23232E] hover:bg-[#2B2B38] text-[#F5F5F7] font-semibold text-sm px-4 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              Exporter (JSON)
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] rounded-2xl bg-[#23232E] hover:bg-[#2B2B38] text-[#F5F5F7] font-semibold text-sm px-4 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-[#35D07F]" aria-hidden="true" />
              Importer (JSON / CSV)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json,text/csv,.csv"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>

          <button
            type="button"
            onClick={handleCopyBackup}
            className="w-full min-h-[42px] rounded-xl bg-[#23232E]/70 hover:bg-[#2B2B38] text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
          >
            Copier la sauvegarde JSON dans le presse-papiers
          </button>

          {backupSnapshot && (
            <div className="rounded-2xl bg-[#23232E] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F5F5F7]">
                  Instantané de secours disponible
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  {backupSnapshot.kind === 'pre_import'
                    ? 'Copie automatique avant import'
                    : backupSnapshot.kind === 'pre_migration'
                      ? 'Copie automatique avant migration'
                      : 'Dernier état sain vérifié'}{' '}
                  · {new Date(backupSnapshot.savedAt).toLocaleString('fr-FR')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRestoreSnapshot()}
                className="min-h-[38px] px-3 rounded-xl bg-[#35234F] hover:bg-[#432B63] text-xs font-bold text-[#B794F6] shrink-0"
              >
                Restaurer
              </button>
            </div>
          )}

          {quarantineRecord && (
            <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-3.5 space-y-2.5">
              <div>
                <p className="text-xs font-bold text-[#FBBF24]">
                  Donnée mise en quarantaine ({quarantineRecord.source})
                </p>
                <p className="text-[11px] text-[#F5F5F7]/85 mt-0.5">
                  {quarantineRecord.reason}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadQuarantine}
                  className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-white"
                >
                  Télécharger la donnée brute
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearQuarantine()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#17171F] hover:bg-[#23232E] text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  Ignorer & débloquer
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-[#35D07F]/15 text-[#35D07F]'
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
              Réinitialiser toutes les données
            </button>
          ) : (
            <div className="rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/30 p-4 space-y-3">
              <p className="text-xs text-[#F5F5F7]">
                Confirmer la suppression définitive de toutes vos données locales (salles, programmes et historique) ?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#23232E] text-white text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetDatabase();
                    setConfirmReset(false);
                    setFeedback({ type: 'success', text: 'Données réinitialisées.' });
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#EF4444] text-white text-xs font-bold"
                >
                  Oui, réinitialiser
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
