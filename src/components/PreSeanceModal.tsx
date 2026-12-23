import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { EXERCICES_BY_ID } from '../data/catalog';
import { assessExerciseSafety, NON_MEDICAL_SAFETY_DISCLAIMER } from '../services/safetyFilter';
import {
  adaptWorkoutToDuration,
  DEFAULT_TRANSITION_SETTINGS,
  formatDurationMinutes,
  type AdaptableExerciseInput,
  type AdaptedWorkoutPlan,
} from '../services/workoutAdapter';
import type {
  DurationLearningState,
  PhysicalLimitation,
  Salle,
  TransitionSettings,
} from '../types/workout';
import { TransitionEditor } from './TransitionEditor';
import {
  getLocalizedEquipment,
  getLocalizedExerciseName,
  getLocalizedMuscle,
  localizeServiceMessage,
  useI18n,
} from '../i18n';

interface PreSeanceModalProps {
  title: string;
  inputs: AdaptableExerciseInput[];
  defaultRestSec: number;
  salles: Salle[];
  initialSalleId?: number | null;
  defaultTransitionSettings?: TransitionSettings;
  durationLearning?: DurationLearningState;
  learningFactor?: number;
  learnedSessionsCount?: number;
  limitations?: PhysicalLimitation[];
  exercicesCautionValides?: number[];
  onSaveTransitionToTarget: (settings: TransitionSettings, salleId: number | null) => void;
  onConfirmStart: (plan: AdaptedWorkoutPlan) => void;
  onClose: () => void;
}

const PRESET_DURATIONS = [20, 30, 45, 60] as const;

export function PreSeanceModal({
  title,
  inputs,
  defaultRestSec,
  salles,
  initialSalleId = null,
  defaultTransitionSettings,
  durationLearning,
  learningFactor = 1,
  learnedSessionsCount = 0,
  limitations = [],
  exercicesCautionValides = [],
  onSaveTransitionToTarget,
  onConfirmStart,
  onClose,
}: PreSeanceModalProps) {
  const { lang, tr } = useI18n();
  const resolvedInitialSalleId =
    initialSalleId !== null && salles.some((s) => s.id === initialSalleId)
      ? initialSalleId
      : null;

  const [selectedSalleId, setSelectedSalleId] = useState<number | null>(resolvedInitialSalleId);
  const selectedSalle =
    selectedSalleId !== null ? salles.find((s) => s.id === selectedSalleId) ?? null : null;

  const [transitionSettings, setTransitionSettings] = useState<TransitionSettings>(() => {
    const initialSalle =
      resolvedInitialSalleId !== null
        ? salles.find((s) => s.id === resolvedInitialSalleId)
        : undefined;
    return (
      initialSalle?.tempsTransition ??
      defaultTransitionSettings ?? { ...DEFAULT_TRANSITION_SETTINGS }
    );
  });

  const [transitionsOpen, setTransitionsOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(null);

  const handleChangeSalle = (nextSalleId: number | null) => {
    setSelectedSalleId(nextSalleId);
    const nextSalle =
      nextSalleId !== null ? salles.find((s) => s.id === nextSalleId) : undefined;
    setTransitionSettings(
      nextSalle?.tempsTransition ??
        defaultTransitionSettings ?? { ...DEFAULT_TRANSITION_SETTINGS },
    );
    setSavedNotice(false);
  };

  const handleChangeTransitions = (next: TransitionSettings) => {
    setTransitionSettings(next);
    setSavedNotice(false);
  };

  const handleSaveProfile = () => {
    onSaveTransitionToTarget(transitionSettings, selectedSalleId);
    setSavedNotice(true);
  };

  const plan = useMemo(
    () =>
      adaptWorkoutToDuration(
        inputs,
        selectedMinutes,
        defaultRestSec,
        transitionSettings,
        durationLearning
          ? { learning: durationLearning, salle: selectedSalle }
          : { learningFactor, salle: selectedSalle },
      ),
    [
      inputs,
      selectedMinutes,
      defaultRestSec,
      transitionSettings,
      durationLearning,
      learningFactor,
      selectedSalle,
    ],
  );

  const totalAdaptedSeries = useMemo(
    () => plan.exercices.reduce((sum, ex) => sum + ex.nombreSeries, 0),
    [plan.exercices],
  );
  const totalInitialSeries = useMemo(
    () => inputs.reduce((sum, ex) => sum + ex.nombreSeries, 0),
    [inputs],
  );

  const safetyAlerts = useMemo(() => {
    if (limitations.length === 0) return [];
    const validatedSet = new Set(exercicesCautionValides);
    return plan.exercices
      .map((ex) => {
        const catalogItem = EXERCICES_BY_ID.get(ex.exerciceId);
        if (!catalogItem) return null;
        const safety = assessExerciseSafety(catalogItem, limitations);
        if (safety.verdict === 'compatible') return null;
        if (safety.verdict === 'prudence' && validatedSet.has(ex.exerciceId)) return null;
        return {
          exerciceId: ex.exerciceId,
          nom: getLocalizedExerciseName(ex.exerciceId, lang) || ex.nom,
          verdict: safety.verdict,
          reason: safety.summaryReason,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [plan.exercices, limitations, exercicesCautionValides, lang]);

  const stepCustomMinutes = (delta: number) => {
    setSelectedMinutes((prev) => {
      const base = prev ?? plan.dureeEstimeeInitialeMin;
      return Math.max(10, Math.min(180, base + delta));
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preseance-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Mobile bottom-sheet handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 pt-3 sm:pt-6 pb-4 flex items-start justify-between gap-3 border-b border-white/[0.08] shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wider uppercase text-[#B794F6]">
              {tr('Préparer la séance', 'Prepare workout')}
            </p>
            <h2
              id="preseance-title"
              className="mt-1 text-xl font-bold text-white truncate"
            >
              {title}
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
              {tr(
                `Complète : ${inputs.length} exercice${inputs.length > 1 ? 's' : ''} · ${totalInitialSeries} séries · ~${formatDurationMinutes(plan.dureeEstimeeInitialeMin)}${plan.dureeMaterielInitialeMin > 0 ? ` (dont ~${formatDurationMinutes(plan.dureeMaterielInitialeMin)} matériel)` : ''}${learnedSessionsCount > 0 ? ` · Calibré (${learnedSessionsCount} séance${learnedSessionsCount > 1 ? 's' : ''})` : ''}`,
                `Full: ${inputs.length} exercise${inputs.length !== 1 ? 's' : ''} · ${totalInitialSeries} sets · ~${formatDurationMinutes(plan.dureeEstimeeInitialeMin)}${plan.dureeMaterielInitialeMin > 0 ? ` (incl. ~${formatDurationMinutes(plan.dureeMaterielInitialeMin)} setup)` : ''}${learnedSessionsCount > 0 ? ` · Calibrated (${learnedSessionsCount} session${learnedSessionsCount !== 1 ? 's' : ''})` : ''}`,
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Time selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                <span>{tr('Combien de temps as-tu ?', 'How much time do you have?')}</span>
              </label>
              {selectedMinutes !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedMinutes(null)}
                  className="text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
                >
                  {tr('Réinitialiser', 'Reset')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setSelectedMinutes(null)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                  selectedMinutes === null
                    ? 'bg-[#8B5CF6] text-white'
                    : 'bg-[#23232E] text-[#F5F5F7] hover:bg-[#2C2C3A]'
                }`}
              >
                {tr('Complète', 'Full')}
              </button>
              {PRESET_DURATIONS.map((mins) => {
                const active = selectedMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setSelectedMinutes(mins)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold tabular-nums transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[#23232E] text-[#F5F5F7] hover:bg-[#2C2C3A]'
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>

            {/* Custom fine-tune stepper */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#23232E] px-4 py-2.5">
              <span className="text-xs text-[#A1A1AA] flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#B794F6]" aria-hidden="true" />
                <span>{tr('Durée personnalisée', 'Custom duration')}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepCustomMinutes(-5)}
                  aria-label={tr('Retirer 5 minutes', 'Subtract 5 minutes')}
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-[#17171F] text-white hover:bg-[#0B0B0F] flex items-center justify-center"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[74px] text-center text-xs font-bold text-white tabular-nums">
                  {selectedMinutes === null
                    ? `~${formatDurationMinutes(plan.dureeEstimeeInitialeMin)}`
                    : formatDurationMinutes(selectedMinutes)}
                </span>
                <button
                  type="button"
                  onClick={() => stepCustomMinutes(5)}
                  aria-label={tr('Ajouter 5 minutes', 'Add 5 minutes')}
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-[#17171F] text-white hover:bg-[#0B0B0F] flex items-center justify-center"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Equipment setup & transitions accordion */}
          <div className="rounded-2xl bg-[#23232E] overflow-hidden">
            <button
              type="button"
              onClick={() => setTransitionsOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left min-h-[48px]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Wrench className="h-4 w-4 text-[#B794F6] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#F5F5F7] truncate">
                    {tr('Configuration matériel', 'Equipment setup')}
                    {selectedSalle ? ` · ${selectedSalle.nom}` : ''}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate tabular-nums">
                    {tr(
                      `~${formatDurationMinutes(plan.dureeMaterielAdapteeMin)} de préparation & transitions estimées`,
                      `~${formatDurationMinutes(plan.dureeMaterielAdapteeMin)} est. setup & transitions`,
                    )}
                  </p>
                </div>
              </div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#B794F6] shrink-0">
                <span>{transitionsOpen ? tr('Fermer', 'Close') : tr('Régler', 'Edit')}</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${transitionsOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {transitionsOpen && (
              <div className="px-4 pb-4 pt-1 space-y-3 border-t border-white/[0.06]">
                {salles.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <label
                      htmlFor="preseance-salle"
                      className="text-[11px] font-semibold text-[#A1A1AA] block"
                    >
                      {tr('Salle utilisée aujourd’hui', 'Gym used today')}
                    </label>
                    <select
                      id="preseance-salle"
                      value={selectedSalleId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleChangeSalle(val ? Number(val) : null);
                      }}
                      className="w-full min-h-[42px] rounded-xl bg-[#17171F] px-3 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                    >
                      <option value="">{tr('Profil par défaut', 'Default profile')}</option>
                      {salles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nom}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <TransitionEditor
                  value={transitionSettings}
                  onChange={handleChangeTransitions}
                  compact
                />

                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="w-full min-h-[42px] rounded-xl bg-[#35234F] hover:bg-[#432B63] text-[#B794F6] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {savedNotice ? (
                    <>
                      <Check className="h-4 w-4 text-[#35D07F]" aria-hidden="true" />
                      <span className="text-[#35D07F]">
                        {selectedSalle
                          ? tr(`Enregistré pour ${selectedSalle.nom}`, `Saved for ${selectedSalle.nom}`)
                          : tr('Enregistré par défaut', 'Saved as default')}
                      </span>
                    </>
                  ) : (
                    <span>
                      {selectedSalle
                        ? tr(`Enregistrer ces temps pour « ${selectedSalle.nom} »`, `Save these times for "${selectedSalle.nom}"`)
                        : tr('Enregistrer ces temps par défaut', 'Save these times as default')}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Live plan metrics strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#23232E] p-3.5">
              <p className="text-[11px] text-[#A1A1AA]">{tr('Durée estimée', 'Est. duration')}</p>
              <p className="mt-1 text-lg font-bold text-white tabular-nums">
                ~{formatDurationMinutes(plan.dureeEstimeeAdapteeMin)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#23232E] p-3.5">
              <p className="text-[11px] text-[#A1A1AA]">{tr('Volume prévu', 'Planned volume')}</p>
              <p className="mt-1 text-lg font-bold text-[#B794F6] tabular-nums">
                {plan.exercices.length} ex. · {totalAdaptedSeries} s.
              </p>
            </div>
            <div className="rounded-2xl bg-[#23232E] p-3.5">
              <p className="text-[11px] text-[#A1A1AA]">{tr('Repos', 'Rest')}</p>
              <p className="mt-1 text-lg font-bold text-[#35D07F] tabular-nums">
                {plan.dureeReposSec}s
              </p>
            </div>
          </div>

          {plan.breakdown && inputs.length > 0 && (
            <p className="text-[11px] text-[#A1A1AA] tabular-nums text-center">
              {tr(
                `Décomposition : exécution ~${Math.max(1, Math.round(plan.breakdown.workSec / 60))} min · repos prescrit ~${Math.round(plan.breakdown.restSecTotal / 60)} min · installation & rangement ~${Math.round((plan.breakdown.setupSecTotal + plan.breakdown.teardownSecTotal) / 60)} min · transitions ~${Math.round((plan.breakdown.exerciseChangeSecTotal + plan.breakdown.equipmentChangeSecTotal + plan.breakdown.travelSecTotal) / 60)} min`,
                `Breakdown: work ~${Math.max(1, Math.round(plan.breakdown.workSec / 60))} min · prescribed rest ~${Math.round(plan.breakdown.restSecTotal / 60)} min · setup & teardown ~${Math.round((plan.breakdown.setupSecTotal + plan.breakdown.teardownSecTotal) / 60)} min · transitions ~${Math.round((plan.breakdown.exerciseChangeSecTotal + plan.breakdown.equipmentChangeSecTotal + plan.breakdown.travelSecTotal) / 60)} min`,
              )}
            </p>
          )}

          {safetyAlerts.length > 0 && (
            <div
              role="alert"
              className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${
                safetyAlerts.some((a) => a.verdict === 'incompatible')
                  ? 'bg-[#EF4444]/12 border-[#EF4444]/50 text-[#FEE2E2]'
                  : 'bg-[#F59E0B]/12 border-[#F59E0B]/50 text-[#FEF3C7]'
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    safetyAlerts.some((a) => a.verdict === 'incompatible')
                      ? 'text-[#EF4444]'
                      : 'text-[#F59E0B]'
                  }`}
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-bold">
                    {safetyAlerts.some((a) => a.verdict === 'incompatible')
                      ? tr(
                          'Exercice(s) incompatible(s) détecté(s) dans cette séance',
                          'Incompatible exercise(s) detected in this workout',
                        )
                      : tr(
                          'Exercice(s) classé(s) prudence sans validation individuelle',
                          'Caution exercise(s) without individual confirmation',
                        )}
                  </p>
                  <ul className="space-y-0.5 opacity-90">
                    {safetyAlerts.map((alert) => (
                      <li key={alert.exerciceId}>
                        <span className="font-semibold">{alert.nom}</span> (
                        {alert.verdict === 'incompatible'
                          ? tr('incompatible', 'incompatible')
                          : tr('prudence', 'caution')}
                        ) — {localizeServiceMessage(alert.reason, lang)}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] opacity-75">
                    {tr(
                      NON_MEDICAL_SAFETY_DISCLAIMER,
                      'Guidance only, not medical advice. Stop immediately if you feel pain and consult a qualified professional if needed.',
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* No adaptation needed notice when chosen time >= full duration */}
          {selectedMinutes !== null && !plan.estAdaptee && inputs.length > 0 && (
            <div className="rounded-2xl bg-[#23232E] p-4 text-xs text-[#F5F5F7] leading-relaxed">
              {tr(
                `Ta séance complète (~${formatDurationMinutes(plan.dureeEstimeeInitialeMin)}, matériel inclus) tient déjà dans tes `,
                `Your full workout (~${formatDurationMinutes(plan.dureeEstimeeInitialeMin)}, setup included) already fits in your available `,
              )}
              <strong className="text-[#35D07F]">
                {formatDurationMinutes(selectedMinutes)}
              </strong>{' '}
              {tr(
                'disponibles. Aucun exercice ni aucune série ne sera retiré.',
                '. No exercise or set will be removed.',
              )}
            </div>
          )}

          {/* Modification Summary when adapted */}
          {plan.estAdaptee && plan.adaptation && (
            <div className="space-y-4 border-t border-white/[0.08] pt-4">
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#F5F5F7]">
                  {tr(
                    `Récapitulatif des modifications (${formatDurationMinutes(plan.adaptation.tempsDisponibleMin)})`,
                    `Adaptation summary (${formatDurationMinutes(plan.adaptation.tempsDisponibleMin)})`,
                  )}
                </p>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {tr(
                    `Séance ajustée de ~${formatDurationMinutes(plan.adaptation.dureeEstimeeInitialeMin)} à ~${formatDurationMinutes(plan.adaptation.dureeEstimeeAdapteeMin)} (dont ~${formatDurationMinutes(plan.dureeMaterielAdapteeMin)} de matériel) en conservant tes mouvements prioritaires et l’équilibre musculaire.`,
                    `Workout adjusted from ~${formatDurationMinutes(plan.adaptation.dureeEstimeeInitialeMin)} to ~${formatDurationMinutes(plan.adaptation.dureeEstimeeAdapteeMin)} (incl. ~${formatDurationMinutes(plan.dureeMaterielAdapteeMin)} setup) while keeping your priority lifts and muscle balance.`,
                  )}
                </p>
              </div>

              <div className="space-y-1.5 text-xs text-[#F5F5F7]/90">
                <p className="tabular-nums">
                  <span className="text-[#A1A1AA]">{tr('Exercices : ', 'Exercises: ')}</span>
                  <strong className="text-white">
                    {plan.exercices.length} / {plan.adaptation.exercicesInitiauxCount}
                  </strong>
                  <span className="mx-2 text-[#A1A1AA]" aria-hidden="true">·</span>
                  <span className="text-[#A1A1AA]">{tr('Séries : ', 'Sets: ')}</span>
                  <strong className="text-white">
                    {totalAdaptedSeries} / {plan.adaptation.seriesInitialesCount}
                  </strong>
                  <span className="mx-2 text-[#A1A1AA]" aria-hidden="true">·</span>
                  <span className="text-[#A1A1AA]">{tr('Repos : ', 'Rest: ')}</span>
                  <strong className="text-[#35D07F]">
                    {plan.adaptation.dureeReposSec !== plan.adaptation.dureeReposInitialeSec
                      ? `${plan.adaptation.dureeReposInitialeSec}s → ${plan.adaptation.dureeReposSec}s`
                      : tr(`${plan.adaptation.dureeReposSec}s maintenu`, `${plan.adaptation.dureeReposSec}s kept`)}
                  </strong>
                </p>

                {plan.adaptation.musclesConserves.length > 0 && (
                  <p>
                    <span className="text-[#A1A1AA]">{tr('Muscles conservés : ', 'Kept muscles: ')}</span>
                    <span className="text-[#F5F5F7]">
                      {plan.adaptation.musclesConserves.map((m) => getLocalizedMuscle(m, lang)).join(' · ')}
                    </span>
                  </p>
                )}
              </div>

              {/* Kept exercises breakdown */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#A1A1AA]">
                  {tr('Programme retenu', 'Selected exercises')}
                </p>
                <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#23232E] px-4">
                  {plan.exercices.map((ex, idx) => {
                    const reduced = ex.nombreSeries < ex.seriesInitiales;
                    return (
                      <div
                        key={ex.exerciceId}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            {idx + 1}. {getLocalizedExerciseName(ex.exerciceId, lang) || ex.nom}
                          </p>
                          <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                            {ex.estPrioritaire
                              ? tr('Prioritaire', 'Priority')
                              : ex.estCompose
                                ? tr('Mouvement composé', 'Compound')
                                : tr('Finition', 'Finisher')}
                            {ex.materiel ? ` · ${getLocalizedEquipment(ex.materiel, lang)}` : ''}
                            {' · '}
                            {ex.repetitionsMin}–{ex.repetitionsMax} reps
                          </p>
                        </div>
                        <span
                          className={`font-bold tabular-nums shrink-0 ${
                            reduced ? 'text-[#F59E0B]' : 'text-[#35D07F]'
                          }`}
                        >
                          {reduced
                            ? `${ex.seriesInitiales} → ${ex.nombreSeries} s.`
                            : `${ex.nombreSeries} s.`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Removed exercises */}
              {plan.adaptation.exercicesSupprimes.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#A1A1AA]">
                    {tr('Exercices mis de côté pour cette séance', 'Exercises skipped for this session')}
                  </p>
                  <p className="text-xs text-[#F5F5F7]/75 leading-relaxed">
                    {plan.adaptation.exercicesSupprimes.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Full exercise preview when not adapted */}
          {!plan.estAdaptee && inputs.length > 0 && (
            <div className="space-y-2 border-t border-white/[0.08] pt-4">
              <p className="text-xs font-semibold text-[#A1A1AA]">
                {tr('Exercices prévus', 'Planned exercises')}
              </p>
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#23232E] px-4">
                {plan.exercices.map((ex, idx) => (
                  <div
                    key={ex.exerciceId}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="font-medium text-white truncate">
                      {idx + 1}. {getLocalizedExerciseName(ex.exerciceId, lang) || ex.nom}
                    </span>
                    <span className="text-[#A1A1AA] tabular-nums shrink-0">
                      {ex.nombreSeries} × {ex.repetitionsMin}–{ex.repetitionsMax}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {inputs.length === 0 && (
            <p className="text-sm text-[#EF4444]">
              {tr(
                'Ce programme ne contient aucun exercice. Ajoute des exercices avant de démarrer.',
                'This program has no exercises. Add exercises before starting.',
              )}
            </p>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#17171F] flex gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-2xl bg-[#23232E] text-white text-xs font-bold hover:bg-[#2C2C3A] transition-colors"
          >
            {tr('ANNULER', 'CANCEL')}
          </button>
          <button
            type="button"
            disabled={inputs.length === 0}
            onClick={() => onConfirmStart(plan)}
            className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-40 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            {plan.estAdaptee
              ? tr('DÉMARRER LA SÉANCE ADAPTÉE', 'START ADAPTED WORKOUT')
              : tr('DÉMARRER LA SÉANCE', 'START WORKOUT')}
          </button>
        </div>
      </div>
    </div>
  );
}
