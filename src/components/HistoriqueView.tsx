import { useMemo, useState } from 'react';
import { CalendarClock, ChevronRight, Dumbbell, History, Trash2, X } from 'lucide-react';
import { isEligibleForCatchUp } from '../services/catchUpPlanner';
import { computeSeanceVolume, extractDateKey } from '../services/storage';
import {
  analyzeWorkoutDurationCompletion,
  formatDurationMinutes,
} from '../services/workoutAdapter';
import type { Seance } from '../types/workout';
import {
  formatDateLocalized,
  getLocalizedExerciseName,
  useI18n,
} from '../i18n';

interface HistoriqueViewProps {
  seances: Seance[];
  inspectedSeance: Seance | null;
  defaultRestSec?: number;
  onInspectSeance: (seance: Seance | null) => void;
  onDeleteSeance: (seanceId: number) => void;
  onResumeSeance: (seance: Seance) => void;
  onCatchUpSeance?: (seance: Seance) => void;
}

type FilterMode = 'toutes' | 'terminee' | 'adaptee' | 'manquee' | 'prevue';

function getStatusMeta(
  seance: Seance,
  tr: (fr: string, en: string) => string,
): { label: string; color: string; bg: string } {
  if (seance.abandonnee) {
    return { label: tr('Abandonnée', 'Abandoned'), color: '#EF4444', bg: 'rgba(239, 68, 68, 0.15)' };
  }
  switch (seance.statut) {
    case 'terminee':
      return { label: tr('Terminée', 'Completed'), color: '#35D07F', bg: 'rgba(53, 208, 127, 0.15)' };
    case 'manquee':
      return { label: tr('Manquée', 'Missed'), color: '#EF4444', bg: 'rgba(239, 68, 68, 0.15)' };
    case 'en_cours':
      return { label: tr('En cours', 'In progress'), color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)' };
    case 'prevue':
      return { label: tr('Prévue', 'Planned'), color: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.15)' };
  }
}

export function HistoriqueView({
  seances,
  inspectedSeance,
  defaultRestSec = 90,
  onInspectSeance,
  onDeleteSeance,
  onResumeSeance,
  onCatchUpSeance,
}: HistoriqueViewProps) {
  const { lang, tr } = useI18n();
  const [filter, setFilter] = useState<FilterMode>('toutes');
  const [confirmDelete, setConfirmDelete] = useState<Seance | null>(null);

  const inspectedDurationAnalysis = useMemo(() => {
    if (!inspectedSeance) return null;
    if (inspectedSeance.statut === 'prevue' || inspectedSeance.exercices.length === 0) {
      return null;
    }
    const restUsed = inspectedSeance.adaptation?.dureeReposSec ?? defaultRestSec;
    return analyzeWorkoutDurationCompletion(inspectedSeance, restUsed);
  }, [inspectedSeance, defaultRestSec]);

  const sortedAndFiltered = useMemo(() => {
    const sorted = [...seances].sort(
      (a, b) => b.date.localeCompare(a.date) || b.id - a.id,
    );
    if (filter === 'toutes') return sorted;
    if (filter === 'adaptee') return sorted.filter((s) => Boolean(s.adaptation));
    return sorted.filter((s) => s.statut === filter);
  }, [seances, filter]);

  const filterButtons: Array<{ key: FilterMode; label: string }> = [
    { key: 'toutes', label: tr('Toutes', 'All') },
    { key: 'terminee', label: tr('Terminées', 'Completed') },
    { key: 'adaptee', label: tr('Adaptées', 'Adapted') },
    { key: 'manquee', label: tr('Manquées', 'Missed') },
    { key: 'prevue', label: tr('Prévues', 'Planned') },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold text-white leading-tight">
          {tr('MON HISTORIQUE', 'MY HISTORY')}
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          {tr(
            'Retrouve, consulte et gère toutes tes séances.',
            'Browse, review, and manage all your workouts.',
          )}
        </p>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {filterButtons.map((btn) => {
          const active = filter === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => setFilter(btn.key)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]'
                  : 'bg-[#17171F] text-[#A1A1AA] hover:text-white border border-white/[0.08]'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {sortedAndFiltered.length === 0 ? (
        <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] py-14 px-6 text-center space-y-3">
          <History className="h-14 w-14 text-[#8B5CF6] mx-auto" aria-hidden="true" />
          <p className="text-base font-bold text-white">
            {tr('Aucune séance dans cette catégorie', 'No workouts in this category')}
          </p>
          <p className="text-sm text-[#A1A1AA]">
            {tr(
              'Tes séances planifiées, terminées ou abandonnées apparaîtront ici.',
              'Your planned, completed, and abandoned workouts will appear here.',
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {sortedAndFiltered.map((seance) => {
            const meta = getStatusMeta(seance, tr);
            const doneCount = seance.exercices.filter((e) => e.statut === 'termine').length;
            const totalCount = seance.exercices.length;
            const volume = computeSeanceVolume(seance);

            return (
              <div
                key={seance.id}
                className="rounded-[20px] bg-[#17171F] border border-white/[0.07] p-4 flex items-center gap-3.5 hover:border-white/[0.15] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onInspectSeance(seance)}
                  className="flex-1 min-w-0 flex items-center gap-3.5 text-left"
                >
                  <div
                    className="h-12 w-12 rounded-[14px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: meta.bg }}
                  >
                    <Dumbbell className="h-5 w-5" style={{ color: meta.color }} aria-hidden="true" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-base font-bold text-white truncate">
                        {seance.nomProgramme}
                      </p>
                      <span
                        className="text-xs font-bold shrink-0"
                        style={{ color: meta.color }}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-white/60 tabular-nums">
                      {formatDateLocalized(seance.date, lang)}
                      <span aria-hidden="true"> · </span>
                      <span className={seance.adaptation ? 'text-[#B794F6] font-semibold' : 'text-[#A1A1AA]'}>
                        {seance.adaptation
                          ? tr(
                              `Adaptée (${seance.adaptation.tempsDisponibleMin} min)`,
                              `Adapted (${seance.adaptation.tempsDisponibleMin} min)`,
                            )
                          : tr('Complète', 'Full')}
                      </span>
                    </p>
                    {seance.dateInitialePrevue &&
                      extractDateKey(seance.dateInitialePrevue) !== extractDateKey(seance.date) && (
                        <p className="mt-0.5 text-[11px] text-[#B794F6] tabular-nums">
                          {seance.estRattrapage
                            ? tr(
                                `Rattrapée · prévue le ${formatDateLocalized(seance.dateInitialePrevue, lang)}`,
                                `Caught up · orig. ${formatDateLocalized(seance.dateInitialePrevue, lang)}`,
                              )
                            : tr(
                                `Déplacée · prévue le ${formatDateLocalized(seance.dateInitialePrevue, lang)}`,
                                `Moved · orig. ${formatDateLocalized(seance.dateInitialePrevue, lang)}`,
                              )}
                        </p>
                      )}

                    <div className="mt-1.5 flex items-center gap-2 text-xs text-white/75 tabular-nums">
                      <span>
                        {tr(
                          `${doneCount} / ${totalCount} exercices terminés`,
                          `${doneCount} / ${totalCount} exercises completed`,
                        )}
                      </span>
                      {volume > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{volume} kg</span>
                        </>
                      )}
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                </button>

                {onCatchUpSeance && isEligibleForCatchUp(seance) && (
                  <button
                    type="button"
                    onClick={() => onCatchUpSeance(seance)}
                    aria-label={tr(
                      `Rattraper la séance ${seance.nomProgramme}`,
                      `Catch up workout ${seance.nomProgramme}`,
                    )}
                    className="min-h-[44px] px-3 rounded-xl bg-[#35234F] hover:bg-[#432B63] border border-[#8B5CF6]/40 text-[#F5F5F7] text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
                  >
                    <CalendarClock className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
                    <span className="hidden sm:inline">{tr('Rattraper', 'Catch up')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmDelete(seance)}
                  aria-label={tr(
                    `Supprimer la séance ${seance.nomProgramme}`,
                    `Delete workout ${seance.nomProgramme}`,
                  )}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] hover:bg-[#EF4444]/15 text-[#A1A1AA] hover:text-[#EF4444] flex items-center justify-center transition-colors shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Session Detail Modal */}
      {inspectedSeance && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-white">{inspectedSeance.nomProgramme}</h2>
                <p className="text-xs text-[#A1A1AA] mt-1 tabular-nums">
                  {formatDateLocalized(inspectedSeance.date, lang)} ·{' '}
                  <span style={{ color: getStatusMeta(inspectedSeance, tr).color }} className="font-bold">
                    {getStatusMeta(inspectedSeance, tr).label}
                  </span>
                  {' · '}
                  <span className={inspectedSeance.adaptation ? 'text-[#B794F6] font-semibold' : ''}>
                    {inspectedSeance.adaptation
                      ? tr(
                          `Séance adaptée (${inspectedSeance.adaptation.tempsDisponibleMin} min)`,
                          `Adapted workout (${inspectedSeance.adaptation.tempsDisponibleMin} min)`,
                        )
                      : tr('Séance complète', 'Full workout')}
                  </span>
                </p>
                {inspectedSeance.dateInitialePrevue &&
                  extractDateKey(inspectedSeance.dateInitialePrevue) !==
                    extractDateKey(inspectedSeance.date) && (
                    <p className="text-xs text-[#B794F6] mt-1 tabular-nums">
                      {inspectedSeance.estRattrapage
                        ? tr(
                            `Séance rattrapée · date d’origine : ${formatDateLocalized(inspectedSeance.dateInitialePrevue, lang)}`,
                            `Caught-up workout · original date: ${formatDateLocalized(inspectedSeance.dateInitialePrevue, lang)}`,
                          )
                        : tr(
                            `Séance déplacée · date d’origine : ${formatDateLocalized(inspectedSeance.dateInitialePrevue, lang)}`,
                            `Moved workout · original date: ${formatDateLocalized(inspectedSeance.dateInitialePrevue, lang)}`,
                          )}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => onInspectSeance(null)}
                aria-label={tr('Fermer', 'Close')}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#23232E] p-3.5">
                <p className="text-xs text-[#A1A1AA]">{tr('Volume total', 'Total volume')}</p>
                <p className="mt-1 text-xl font-bold text-[#8B5CF6] tabular-nums">
                  {computeSeanceVolume(inspectedSeance)} kg
                </p>
              </div>
              <div className="rounded-2xl bg-[#23232E] p-3.5">
                <p className="text-xs text-[#A1A1AA]">{tr('Exercices validés', 'Completed exercises')}</p>
                <p className="mt-1 text-xl font-bold text-[#35D07F] tabular-nums">
                  {inspectedSeance.exercices.filter((e) => e.statut === 'termine').length} /{' '}
                  {inspectedSeance.exercices.length}
                </p>
              </div>
              {inspectedSeance.dureeSecondes !== undefined && (
                <div className="rounded-2xl bg-[#23232E] p-3.5 col-span-2 sm:col-span-1">
                  <p className="text-xs text-[#A1A1AA]">{tr('Durée réelle', 'Actual duration')}</p>
                  <p className="mt-1 text-xl font-bold text-white tabular-nums">
                    {formatDurationMinutes(Math.max(1, Math.round(inspectedSeance.dureeSecondes / 60)))}
                  </p>
                </div>
              )}
            </div>

            {inspectedDurationAnalysis && inspectedDurationAnalysis.isPartial && (
              <div className="rounded-2xl bg-[#23232E] px-4 py-3 text-xs space-y-1 tabular-nums">
                <p className="font-bold text-[#F59E0B]">
                  {inspectedDurationAnalysis.status === 'partielle'
                    ? tr(
                        'Séance partielle (non comparée à la durée totale prévue)',
                        'Partial workout (not compared to full planned duration)',
                      )
                    : tr('Séance interrompue', 'Interrupted workout')}
                </p>
                <p className="text-[#F5F5F7]/85">
                  {tr(
                    `Durée prévue : ~${formatDurationMinutes(inspectedDurationAnalysis.plannedDurationMin)} · Travail effectué estimé : ~${formatDurationMinutes(inspectedDurationAnalysis.completedWorkEstimatedMin)} · Reste estimé : ~${formatDurationMinutes(inspectedDurationAnalysis.remainingEstimatedMin)}${inspectedDurationAnalysis.actualDurationMin !== null ? ` · Réel : ${formatDurationMinutes(inspectedDurationAnalysis.actualDurationMin)}` : ''}`,
                    `Planned: ~${formatDurationMinutes(inspectedDurationAnalysis.plannedDurationMin)} · Est. completed work: ~${formatDurationMinutes(inspectedDurationAnalysis.completedWorkEstimatedMin)} · Est. remaining: ~${formatDurationMinutes(inspectedDurationAnalysis.remainingEstimatedMin)}${inspectedDurationAnalysis.actualDurationMin !== null ? ` · Actual: ${formatDurationMinutes(inspectedDurationAnalysis.actualDurationMin)}` : ''}`,
                  )}
                </p>
              </div>
            )}

            {(inspectedSeance.rpeGlobal !== undefined ||
              inspectedSeance.fatigueRessentie !== undefined ||
              inspectedSeance.commentairePostSeance) && (
              <div className="rounded-2xl bg-[#23232E] px-4 py-3 text-xs space-y-1">
                <p className="text-[#F5F5F7] tabular-nums">
                  {inspectedSeance.rpeGlobal !== undefined && (
                    <span>
                      RPE : <strong className="text-[#B794F6]">{inspectedSeance.rpeGlobal}/10</strong>
                    </span>
                  )}
                  {inspectedSeance.rpeGlobal !== undefined &&
                    inspectedSeance.fatigueRessentie !== undefined && (
                      <span className="mx-2 text-[#A1A1AA]" aria-hidden="true">·</span>
                    )}
                  {inspectedSeance.fatigueRessentie !== undefined && (
                    <span>
                      {tr('Fatigue :', 'Fatigue:')}{' '}
                      <strong className="text-white">{inspectedSeance.fatigueRessentie}/5</strong>
                    </span>
                  )}
                </p>
                {inspectedSeance.commentairePostSeance && (
                  <p className="text-[#A1A1AA]">{inspectedSeance.commentairePostSeance}</p>
                )}
              </div>
            )}

            {inspectedSeance.adaptation && (
              <div className="rounded-2xl bg-[#23232E] p-4 space-y-1.5 text-xs">
                <p className="font-bold text-[#B794F6]">
                  {tr(
                    `Séance adaptée au temps disponible (${formatDurationMinutes(inspectedSeance.adaptation.tempsDisponibleMin)})`,
                    `Workout adapted to available time (${formatDurationMinutes(inspectedSeance.adaptation.tempsDisponibleMin)})`,
                  )}
                </p>
                <p className="text-[#F5F5F7]/85 tabular-nums">
                  {tr(
                    `Durée estimée : ~${formatDurationMinutes(inspectedSeance.adaptation.dureeEstimeeInitialeMin)} → ~${formatDurationMinutes(inspectedSeance.adaptation.dureeEstimeeAdapteeMin)}${inspectedSeance.adaptation.dureeMaterielMin ? ` (dont ~${formatDurationMinutes(inspectedSeance.adaptation.dureeMaterielMin)} matériel)` : ''} · Repos : ${inspectedSeance.adaptation.dureeReposSec}s${inspectedSeance.adaptation.dureeReposSec !== inspectedSeance.adaptation.dureeReposInitialeSec ? ` (au lieu de ${inspectedSeance.adaptation.dureeReposInitialeSec}s)` : ''}`,
                    `Est. duration: ~${formatDurationMinutes(inspectedSeance.adaptation.dureeEstimeeInitialeMin)} → ~${formatDurationMinutes(inspectedSeance.adaptation.dureeEstimeeAdapteeMin)}${inspectedSeance.adaptation.dureeMaterielMin ? ` (incl. ~${formatDurationMinutes(inspectedSeance.adaptation.dureeMaterielMin)} setup)` : ''} · Rest: ${inspectedSeance.adaptation.dureeReposSec}s${inspectedSeance.adaptation.dureeReposSec !== inspectedSeance.adaptation.dureeReposInitialeSec ? ` (vs ${inspectedSeance.adaptation.dureeReposInitialeSec}s)` : ''}`,
                  )}
                </p>
                <p className="text-[#A1A1AA] tabular-nums">
                  {tr(
                    `Exercices retenus : ${inspectedSeance.exercices.length} / ${inspectedSeance.adaptation.exercicesInitiauxCount}`,
                    `Exercises kept: ${inspectedSeance.exercices.length} / ${inspectedSeance.adaptation.exercicesInitiauxCount}`,
                  )}
                </p>
                {inspectedSeance.adaptation.seriesReduites.length > 0 && (
                  <p className="text-[#A1A1AA]">
                    {tr('Séries ajustées : ', 'Adjusted sets: ')}
                    <span className="text-[#F5F5F7]">
                      {inspectedSeance.adaptation.seriesReduites
                        .map((sr) => {
                          const match = inspectedSeance.exercices.find((ex) => ex.nom === sr.nom);
                          const label = match
                            ? getLocalizedExerciseName(match.exerciceId, lang) || sr.nom
                            : sr.nom;
                          return `${label} (${sr.avant} → ${sr.apres})`;
                        })
                        .join(', ')}
                    </span>
                  </p>
                )}
                {inspectedSeance.adaptation.exercicesSupprimes.length > 0 && (
                  <p className="text-[#A1A1AA]">
                    {tr('Exercices retirés : ', 'Removed exercises: ')}
                    <span className="text-[#F5F5F7]/80">
                      {inspectedSeance.adaptation.exercicesSupprimes.join(' · ')}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3">
              {inspectedSeance.exercices.map((ex) => {
                const validatedSets = ex.series.filter((s) => s.statut === 'validee');
                const exDisplayName = getLocalizedExerciseName(ex.exerciceId, lang) || ex.nom;
                return (
                  <div
                    key={ex.id}
                    className="rounded-2xl bg-[#23232E] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-white">{exDisplayName}</p>
                      <span className="text-xs text-[#A1A1AA] tabular-nums">
                        {validatedSets.length}/{ex.series.length} {tr('séries', 'sets')}
                      </span>
                    </div>

                    {validatedSets.length > 0 ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {validatedSets.map((sr) => (
                          <span
                            key={sr.id}
                            className="rounded-lg bg-[#17171F] px-2.5 py-1 text-xs font-medium text-[#F5F5F7] tabular-nums"
                          >
                            {tr('S', 'S')}{sr.numero} : {sr.charge ?? 0} kg × {sr.repetitions ?? 0}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#A1A1AA]">
                        {tr('Aucune série validée', 'No completed sets')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3 pt-2">
              {inspectedSeance.statut === 'en_cours' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedSeance;
                    onInspectSeance(null);
                    onResumeSeance(target);
                  }}
                  className="flex-1 min-h-[48px] rounded-2xl bg-[#8B5CF6] text-white text-sm font-bold"
                >
                  {tr('Reprendre la séance', 'Resume workout')}
                </button>
              )}
              {onCatchUpSeance && isEligibleForCatchUp(inspectedSeance) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedSeance;
                    onInspectSeance(null);
                    onCatchUpSeance(target);
                  }}
                  className="flex-1 min-h-[48px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center justify-center gap-2"
                >
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  {tr('Rattraper cette séance', 'Catch up this workout')}
                </button>
              )}
              <button
                type="button"
                onClick={() => onInspectSeance(null)}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#23232E] text-white text-sm font-semibold"
              >
                {tr('Fermer', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {tr('Supprimer cette séance ?', 'Delete this workout?')}
            </h3>
            <p className="text-sm text-[#A1A1AA]">
              {tr(
                `La séance « ${confirmDelete.nomProgramme} » du ${formatDateLocalized(confirmDelete.date, lang)} et toutes ses séries seront définitivement supprimées.`,
                `The workout "${confirmDelete.nomProgramme}" from ${formatDateLocalized(confirmDelete.date, lang)} and all its sets will be permanently deleted.`,
              )}
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#23232E] text-white text-xs font-bold"
              >
                {tr('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDelete.id;
                  setConfirmDelete(null);
                  onDeleteSeance(id);
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-[#EF4444] text-white text-xs font-bold"
              >
                {tr('Supprimer', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
