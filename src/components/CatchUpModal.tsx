import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Dumbbell,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  evaluateCatchUpOptions,
  getMissedCatchUpCandidates,
  type ApplyCatchUpParams,
  type CatchUpConflictDetail,
  type CatchUpDateOption,
} from '../services/catchUpPlanner';
import { extractDateKey } from '../services/storage';
import type { WorkoutDatabase } from '../types/workout';
import { formatDateLocalized, getLocalizedMuscle, useI18n } from '../i18n';

interface CatchUpModalProps {
  db: WorkoutDatabase;
  initialSeanceId?: number | null;
  onConfirm: (params: ApplyCatchUpParams, startNow: boolean) => void;
  onClose: () => void;
}

export function CatchUpModal({
  db,
  initialSeanceId = null,
  onConfirm,
  onClose,
}: CatchUpModalProps) {
  const { lang, tr } = useI18n();
  const candidates = useMemo(() => getMissedCatchUpCandidates(db), [db]);

  const [selectedSeanceId, setSelectedSeanceId] = useState<number | null>(() => {
    if (initialSeanceId !== null && candidates.some((c) => c.id === initialSeanceId)) {
      return initialSeanceId;
    }
    return candidates[0]?.id ?? null;
  });

  const evaluation = useMemo(() => {
    if (selectedSeanceId === null) return null;
    try {
      return evaluateCatchUpOptions(db, selectedSeanceId);
    } catch {
      return null;
    }
  }, [db, selectedSeanceId]);

  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [confirmMoveChecked, setConfirmMoveChecked] = useState(false);

  // Pick best recommended slot by default (never pre-select an 'avoid' slot when safer days exist)
  useEffect(() => {
    if (!evaluation) {
      setSelectedDateKey(null);
      setConfirmMoveChecked(false);
      return;
    }
    const best =
      evaluation.recommendedOptions[0] ??
      evaluation.options.find((o) => o.status === 'caution') ??
      evaluation.options[0] ??
      null;
    setSelectedDateKey(best?.dateKey ?? null);
    setConfirmMoveChecked(false);
  }, [evaluation]);

  const selectedOption: CatchUpDateOption | null = useMemo(() => {
    if (!evaluation || !selectedDateKey) return null;
    return evaluation.options.find((o) => o.dateKey === selectedDateKey) ?? null;
  }, [evaluation, selectedDateKey]);

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    setConfirmMoveChecked(false);
  };

  const handleSubmit = (startNow: boolean) => {
    if (!evaluation || !selectedOption) return;
    const confirmedMoveSuggestion =
      confirmMoveChecked && selectedOption.moveSuggestion
        ? selectedOption.moveSuggestion
        : null;
    onConfirm(
      {
        seanceId: evaluation.seance.id,
        targetDateKey: selectedOption.dateKey,
        confirmedMoveSuggestion,
      },
      startNow,
    );
  };

  const describeConflict = (conflict: CatchUpConflictDetail): string => {
    const dateLabel = formatDateLocalized(conflict.dateKey, lang);
    const timingLabel =
      conflict.gapDays === 0
        ? tr('le même jour', 'on the same day')
        : tr(`à ~${conflict.gapDays * 24}h`, `~${conflict.gapDays * 24}h apart`);
    const projectedSuffix = conflict.isProjected
      ? tr(' (créneau habituel)', ' (regular schedule)')
      : '';

    const primaryList = conflict.primaryMuscles.map((m) => getLocalizedMuscle(m, lang));
    const secondaryList = conflict.secondaryMuscles.map((m) => getLocalizedMuscle(m, lang));

    if (conflict.gapDays === 0 && primaryList.length === 0 && secondaryList.length === 0) {
      return tr(
        `Journée déjà occupée par « ${conflict.nomProgramme} »${projectedSuffix} (${dateLabel}).`,
        `Day already scheduled with "${conflict.nomProgramme}"${projectedSuffix} (${dateLabel}).`,
      );
    }

    const parts: string[] = [];
    if (primaryList.length > 0) {
      parts.push(
        tr(
          `muscles principaux communs : ${primaryList.join(', ')}`,
          `shared primary muscles: ${primaryList.join(', ')}`,
        ),
      );
    }
    if (secondaryList.length > 0) {
      parts.push(
        tr(
          `sollicitation secondaire : ${secondaryList.join(', ')}`,
          `secondary load: ${secondaryList.join(', ')}`,
        ),
      );
    }

    const details = parts.length > 0 ? ` — ${parts.join(' · ')}` : '';
    return tr(
      `Conflit avec « ${conflict.nomProgramme} »${projectedSuffix} (${dateLabel}, ${timingLabel})${details}.`,
      `Overlap with "${conflict.nomProgramme}"${projectedSuffix} (${dateLabel}, ${timingLabel})${details}.`,
    );
  };

  if (candidates.length === 0 || !evaluation) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-md rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold text-white">
              {tr('Aucune séance à rattraper', 'No missed workouts to catch up')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Fermer', 'Close')}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            {tr(
              'Toutes tes séances manquées éligibles sont déjà à jour. Les séances abandonnées restent conservées dans l’historique pour protéger tes séries enregistrées.',
              'All eligible missed workouts are up to date. Abandoned workouts stay untouched in history to protect your logged sets.',
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] rounded-2xl bg-[#8B5CF6] text-white text-sm font-bold"
          >
            {tr('Fermer', 'Close')}
          </button>
        </div>
      </div>
    );
  }

  const totalSets = evaluation.seance.exercices.reduce(
    (sum, ex) => sum + ex.nombreSeries,
    0,
  );
  const originalDateKey = evaluation.seance.dateInitialePrevue ?? extractDateKey(evaluation.seance.date);
  const recommendedTop = evaluation.recommendedOptions.slice(0, 3);
  const hasUnresolvedAvoid =
    selectedOption?.status === 'avoid' &&
    !(confirmMoveChecked && selectedOption.moveSuggestion);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="catchup-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Mobile handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 pt-3 sm:pt-6 pb-4 flex items-start justify-between gap-3 border-b border-white/[0.08] shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wider uppercase text-[#B794F6]">
              {tr('Rattraper une séance manquée', 'Catch up a missed workout')}
            </p>
            <h2 id="catchup-title" className="mt-1 text-xl font-bold text-white truncate">
              {evaluation.seance.nomProgramme}
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
              {tr(
                `Prévue le ${formatDateLocalized(originalDateKey, lang)} · ${evaluation.seance.exercices.length} exercices · ${totalSets} séries conservées`,
                `Originally ${formatDateLocalized(originalDateKey, lang)} · ${evaluation.seance.exercices.length} exercises · ${totalSets} sets preserved`,
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fermer', 'Close')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Multiple missed session selector */}
          {candidates.length > 1 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#A1A1AA]">
                {tr(
                  `Séances manquées éligibles (${candidates.length})`,
                  `Eligible missed workouts (${candidates.length})`,
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {candidates.map((c) => {
                  const active = c.id === evaluation.seance.id;
                  const cDate = c.dateInitialePrevue ?? extractDateKey(c.date);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedSeanceId(c.id)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-colors text-left ${
                        active
                          ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                          : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <span>{c.nomProgramme}</span>
                      <span className="ml-1.5 opacity-70 tabular-nums">
                        ({formatDateLocalized(cDate, lang)})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Preserved identity guarantee */}
          <div className="rounded-2xl bg-[#23232E] px-4 py-3 flex items-start gap-3 text-xs">
            <Dumbbell className="h-4 w-4 text-[#B794F6] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[#F5F5F7]/85 leading-relaxed">
              {tr(
                `Ta séance d’origine (exercices, séries et répétitions) reste strictement identique et sa date initiale (${formatDateLocalized(originalDateKey, lang)}) demeure visible dans l’historique. Repère de récupération appliqué : ~${evaluation.benchmarkHours}h entre séances sollicitant fortement les mêmes muscles.`,
                `Your original workout (exercises, sets, and reps) stays unchanged and its original date (${formatDateLocalized(originalDateKey, lang)}) remains visible in history. Recovery guideline applied: ~${evaluation.benchmarkHours}h between sessions heavily targeting the same muscles.`,
              )}
            </p>
          </div>

          {/* Recommended dates strip (never contains 'avoid' slots) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#35D07F]">
                {tr('Créneaux recommandés', 'Recommended dates')}
              </p>
              <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                {tr(
                  `${evaluation.horizonDays} jours glissants`,
                  `Rolling ${evaluation.horizonDays} days`,
                )}
              </span>
            </div>

            {recommendedTop.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {recommendedTop.map((opt) => {
                  const selected = selectedDateKey === opt.dateKey;
                  return (
                    <button
                      key={opt.dateKey}
                      type="button"
                      onClick={() => handleSelectDate(opt.dateKey)}
                      className={`rounded-2xl p-3 text-left border transition-colors ${
                        selected
                          ? 'bg-[#35D07F]/18 border-[#35D07F] text-white'
                          : 'bg-[#23232E] border-transparent hover:border-[#35D07F]/40 text-[#F5F5F7]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold tabular-nums">
                          {opt.isToday
                            ? tr("Aujourd'hui", 'Today')
                            : formatDateLocalized(opt.dateKey, lang)}
                        </span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#35D07F] shrink-0" aria-hidden="true" />
                      </div>
                      <p className="mt-1 text-[11px] text-[#35D07F]">
                        {tr('Jour de repos sûr', 'Safe rest day')}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/40 px-4 py-3 text-xs text-[#FEF3C7]">
                {tr(
                  'Aucun jour de repos totalement libre sans chevauchement sur les 14 prochains jours. Choisis une date ci-dessous en consultant les alertes de récupération.',
                  'No completely conflict-free rest day over the next 14 days. Pick a date below after reviewing the recovery notes.',
                )}
              </div>
            )}
          </div>

          {/* Selected date conflict explanation & optional explicit single-session move */}
          {selectedOption && selectedOption.conflicts.length > 0 && (
            <div
              role="alert"
              className={`rounded-2xl border p-4 space-y-3 text-xs ${
                selectedOption.status === 'avoid'
                  ? 'bg-[#EF4444]/12 border-[#EF4444]/45 text-[#FEE2E2]'
                  : 'bg-[#F59E0B]/12 border-[#F59E0B]/45 text-[#FEF3C7]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {selectedOption.status === 'avoid' ? (
                  <ShieldAlert className="h-4 w-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="space-y-1.5 min-w-0">
                  <p className="font-bold">
                    {selectedOption.status === 'avoid'
                      ? tr(
                          `Créneau déconseillé (${formatDateLocalized(selectedOption.dateKey, lang)})`,
                          `Not recommended (${formatDateLocalized(selectedOption.dateKey, lang)})`,
                        )
                      : tr(
                          `Vigilance récupération (${formatDateLocalized(selectedOption.dateKey, lang)})`,
                          `Recovery caution (${formatDateLocalized(selectedOption.dateKey, lang)})`,
                        )}
                  </p>
                  <ul className="space-y-1 leading-relaxed opacity-95">
                    {selectedOption.conflicts.map((conflict, idx) => (
                      <li key={`${conflict.dateKey}-${conflict.nomProgramme}-${idx}`}>
                        {describeConflict(conflict)}
                      </li>
                    ))}
                  </ul>
                  {selectedOption.status === 'avoid' && !selectedOption.moveSuggestion && (
                    <p className="text-[11px] opacity-85 pt-0.5">
                      {tr(
                        'Privilégie un créneau recommandé pour respecter la récupération musculaire, ou réduis légèrement l’intensité si tu maintiens ce jour.',
                        'Prefer a recommended date to respect muscle recovery, or slightly reduce intensity if you keep this day.',
                      )}
                    </p>
                  )}
                </div>
              </div>

              {selectedOption.moveSuggestion && (
                <label className="flex items-start gap-3 rounded-xl bg-[#0B0B0F]/45 border border-white/[0.1] p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmMoveChecked}
                    onChange={(e) => setConfirmMoveChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#8B5CF6] shrink-0"
                  />
                  <span className="text-[11px] text-[#F5F5F7] leading-relaxed">
                    <strong className="text-[#B794F6] block mb-0.5">
                      {tr(
                        'Option : résoudre le conflit sans décaler la semaine',
                        'Option: resolve conflict without shifting the whole week',
                      )}
                    </strong>
                    {tr(
                      `Déplacer uniquement « ${selectedOption.moveSuggestion.nomProgramme} » du ${formatDateLocalized(selectedOption.moveSuggestion.fromDateKey, lang)} au ${formatDateLocalized(selectedOption.moveSuggestion.toDateKey, lang)} (jour de repos sûr). Toutes tes autres séances restent inchangées.`,
                      `Move only "${selectedOption.moveSuggestion.nomProgramme}" from ${formatDateLocalized(selectedOption.moveSuggestion.fromDateKey, lang)} to ${formatDateLocalized(selectedOption.moveSuggestion.toDateKey, lang)} (safe rest day). All other workouts stay unchanged.`,
                    )}
                    <span className="inline-flex items-center gap-1 ml-1 text-[#35D07F] font-semibold">
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      {tr('confirmation requise', 'explicit opt-in')}
                    </span>
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Full 14-day picker */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#A1A1AA] flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
              <span>
                {tr(
                  'Toutes les dates disponibles (14 prochains jours)',
                  'All dates (next 14 days)',
                )}
              </span>
            </p>
            <div className="space-y-1.5">
              {evaluation.options.map((opt) => {
                const selected = selectedDateKey === opt.dateKey;
                const badgeMeta =
                  opt.status === 'recommended'
                    ? {
                        label: tr('Recommandé', 'Recommended'),
                        color: '#35D07F',
                        bg: 'rgba(53, 208, 127, 0.14)',
                      }
                    : opt.status === 'caution'
                      ? {
                          label: tr('Vigilance', 'Caution'),
                          color: '#F59E0B',
                          bg: 'rgba(245, 158, 11, 0.14)',
                        }
                      : {
                          label: tr('Déconseillé', 'Not recommended'),
                          color: '#EF4444',
                          bg: 'rgba(239, 68, 68, 0.14)',
                        };

                const summaryText =
                  opt.conflicts.length === 0
                    ? opt.isRestDay
                      ? tr('Jour de repos sans conflit musculaire', 'Rest day with no muscle overlap')
                      : tr('Aucun conflit musculaire détecté', 'No muscle overlap detected')
                    : opt.conflicts
                        .map((c) => {
                          const muscles = c.primaryMuscles
                            .concat(c.secondaryMuscles)
                            .map((m) => getLocalizedMuscle(m, lang));
                          const tag =
                            c.gapDays === 0
                              ? tr('même jour', 'same day')
                              : `~${c.gapDays * 24}h`;
                          return muscles.length > 0
                            ? `${c.nomProgramme} (${tag} · ${muscles.join(', ')})`
                            : `${c.nomProgramme} (${tag})`;
                        })
                        .join(' · ');

                return (
                  <button
                    key={opt.dateKey}
                    type="button"
                    onClick={() => handleSelectDate(opt.dateKey)}
                    className={`w-full rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-left border transition-colors ${
                      selected
                        ? 'bg-[#35234F]/60 border-[#8B5CF6]'
                        : 'bg-[#23232E]/80 border-transparent hover:border-white/[0.12]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white tabular-nums flex items-center gap-2">
                        <span>
                          {opt.isToday
                            ? `${tr("Aujourd'hui", 'Today')} · ${formatDateLocalized(opt.dateKey, lang)}`
                            : formatDateLocalized(opt.dateKey, lang)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#A1A1AA] truncate">
                        {summaryText}
                      </p>
                    </div>
                    <span
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 whitespace-nowrap"
                      style={{ color: badgeMeta.color, backgroundColor: badgeMeta.bg }}
                    >
                      {badgeMeta.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#17171F] flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-2xl bg-[#23232E] text-white text-xs font-bold hover:bg-[#2C2C3A] transition-colors"
          >
            {tr('ANNULER', 'CANCEL')}
          </button>

          {selectedOption?.isToday ? (
            <>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                className="flex-1 min-h-[48px] px-4 rounded-2xl border border-[#8B5CF6] text-[#B794F6] hover:bg-[#8B5CF6]/10 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                {tr("Planifier aujourd'hui", 'Schedule today')}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                className={`flex-1 min-h-[48px] px-4 rounded-2xl text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  hasUnresolvedAvoid
                    ? 'bg-[#EF4444] hover:bg-[#DC2626]'
                    : 'bg-[#8B5CF6] hover:bg-[#7C3AED]'
                }`}
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                {hasUnresolvedAvoid
                  ? tr('Rattraper malgré conflit', 'Catch up anyway')
                  : tr('Rattraper maintenant', 'Catch up now')}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!selectedOption}
              onClick={() => handleSubmit(false)}
              className={`flex-1 min-h-[48px] px-5 rounded-2xl disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                hasUnresolvedAvoid
                  ? 'bg-[#EF4444] hover:bg-[#DC2626]'
                  : 'bg-[#8B5CF6] hover:bg-[#7C3AED]'
              }`}
            >
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              {hasUnresolvedAvoid
                ? tr('Replanifier malgré le conflit', 'Reschedule despite conflict')
                : confirmMoveChecked && selectedOption?.moveSuggestion
                  ? tr('Confirmer rattrapage & déplacement', 'Confirm catch-up & move')
                  : tr('Confirmer le rattrapage', 'Confirm catch-up')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
