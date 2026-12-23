import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Dumbbell,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatActualRepRangesSummary,
  generateThreeProgrammes,
  replaceExerciseInGeneratedOption,
  type GeneratedProgrammeOption,
} from '../services/programGenerator';
import { formatDurationMinutes } from '../services/workoutAdapter';
import type {
  DurationLearningState,
  Salle,
  UserPreferences,
  UserProfile,
} from '../types/workout';
import { SimilarExerciseModal } from './SimilarExerciseModal';
import {
  getLocalizedEquipment,
  getLocalizedExerciseName,
  getLocalizedMuscle,
  getLocalizedWeekday,
  localizeServiceMessage,
  useI18n,
} from '../i18n';
import type { WeekdayCode } from '../types/workout';

interface ProgramGeneratorModalProps {
  profile: UserProfile;
  salles: Salle[];
  preferences: UserPreferences;
  durationLearning?: DurationLearningState;
  hasExistingActiveProgrammes: boolean;
  onEditQuestionnaire: () => void;
  onSelectProgrammeOption: (
    option: GeneratedProgrammeOption,
    replaceActiveProgrammes: boolean,
  ) => void;
  onClose: () => void;
}

export function ProgramGeneratorModal({
  profile,
  salles,
  preferences,
  durationLearning,
  hasExistingActiveProgrammes,
  onEditQuestionnaire,
  onSelectProgrammeOption,
  onClose,
}: ProgramGeneratorModalProps) {
  const { lang, tr } = useI18n();
  const generatedOptions = useMemo(
    () => generateThreeProgrammes(profile, salles, preferences, durationLearning),
    [profile, salles, preferences, durationLearning],
  );

  const [options, setOptions] = useState<GeneratedProgrammeOption[]>(generatedOptions);
  useEffect(() => {
    setOptions(generatedOptions);
  }, [generatedOptions]);

  const [selectedStrat, setSelectedStrat] = useState<GeneratedProgrammeOption['strategie']>('equilibre');
  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(() => {
    const first = generatedOptions[0]?.days[0];
    return first ? first.id : null;
  });
  const [replaceExisting, setReplaceExisting] = useState(hasExistingActiveProgrammes);
  const [swapTarget, setSwapTarget] = useState<{
    dayId: string;
    exerciceId: number;
  } | null>(null);

  const activeOption =
    options.find((o) => o.strategie === selectedStrat) ?? options[0];
  const activeSalle =
    activeOption.salleId !== null
      ? salles.find((s) => s.id === activeOption.salleId) ?? null
      : null;

  const formatDayLabel = (jour: string) =>
    getLocalizedWeekday(jour as WeekdayCode, lang);

  const formatRepRangeSummary = (days: GeneratedProgrammeOption['days']) => {
    const raw = formatActualRepRangesSummary(days);
    if (!raw || lang === 'fr') return raw;
    return raw
      .replace(/\bPlages réelles\s*:/i, 'Actual ranges:')
      .replace(/\brép\./g, 'reps')
      .replace(/\bcomposés\b/g, 'compounds')
      .replace(/\bisolations\b/g, 'isolations');
  };

  const handleSelectStrat = (strat: GeneratedProgrammeOption['strategie']) => {
    setSelectedStrat(strat);
    const opt = options.find((o) => o.strategie === strat);
    if (opt?.days[0]) {
      setExpandedDayKey(opt.days[0].id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generator-title"
    >
      <div className="w-full sm:max-w-4xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider uppercase text-[#B794F6] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('3 propositions personnalisées', '3 personalized options')}
            </p>
            <h2 id="generator-title" className="mt-1 text-xl font-bold text-[#F5F5F7]">
              {tr('Compare et choisis ton programme', 'Compare and choose your program')}
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
              {tr(
                `${profile.seancesParSemaine} séance(s)/semaine · Max ${formatDurationMinutes(profile.dureeMaxSeanceMin)} · ${localizeServiceMessage(activeOption.salleNom, lang)}`,
                `${profile.seancesParSemaine} session(s)/week · Max ${formatDurationMinutes(profile.dureeMaxSeanceMin)} · ${localizeServiceMessage(activeOption.salleNom, lang)}`,
              )}
              {durationLearning && durationLearning.nbSeancesApprises > 0
                ? tr(
                    ` · Calibré sur ${durationLearning.nbSeancesApprises} séance(s)`,
                    ` · Calibrated from ${durationLearning.nbSeancesApprises} session(s)`,
                  )
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEditQuestionnaire}
              className="min-h-[40px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#F5F5F7] flex items-center gap-1.5"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#B794F6]" aria-hidden="true" />
              <span className="hidden sm:inline">{tr('Modifier mon profil', 'Edit my profile')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Fermer', 'Close')}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* 3 Strategy Cards Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {options.map((opt) => {
              const isSelected = opt.strategie === selectedStrat;
              const totalSetsWeek = opt.days.reduce(
                (s, d) => s + d.exercices.reduce((es, e) => es + e.nombreSeries, 0),
                0,
              );
              const repSummary = formatRepRangeSummary(opt.days);
              return (
                <button
                  key={opt.strategie}
                  type="button"
                  onClick={() => handleSelectStrat(opt.strategie)}
                  className={`rounded-2xl p-4 border text-left transition-colors flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                      : 'bg-[#23232E] border-white/[0.06] text-[#F5F5F7] hover:bg-[#2A2A38]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold">{localizeServiceMessage(opt.titre, lang)}</span>
                      {isSelected && <Check className="h-4 w-4 text-[#35D07F] shrink-0" />}
                    </div>
                    <p className="text-xs font-semibold text-[#B794F6]">{localizeServiceMessage(opt.sousTitre, lang)}</p>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">{localizeServiceMessage(opt.description, lang)}</p>
                  </div>

                  <div className="pt-2 border-t border-white/[0.08] space-y-1 text-[11px] text-white/90 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>~{formatDurationMinutes(opt.dureeMoyenneMin)} / {tr('séance', 'session')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tr(`${totalSetsWeek} séries / sem.`, `${totalSetsWeek} sets / wk`)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tr(`Repos ${opt.reposSec}s`, `Rest ${opt.reposSec}s`)}</span>
                    </div>
                    {repSummary && (
                      <p className="text-[11px] text-[#B794F6] font-medium">
                        {repSummary}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Warnings if strict gym filters or limitations prevented covering muscle groups */}
          {activeOption.avertissements.length > 0 && (
            <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 p-3.5 flex items-start gap-2.5 text-xs text-[#F5F5F7]">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                {activeOption.avertissements.map((w, idx) => (
                  <p key={idx}>{localizeServiceMessage(w, lang)}</p>
                ))}
                {activeOption.musclesLimites && activeOption.musclesLimites.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-[#F59E0B]/20 text-[11px] text-[#FDE68A]">
                    {activeOption.musclesLimites.map((ml) => (
                      <li key={ml.groupe}>
                        <strong>{getLocalizedMuscle(ml.groupe, lang)} :</strong>{' '}
                        {localizeServiceMessage(ml.raison, lang)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Indicative non-medical disclaimer */}
          <div className="rounded-2xl bg-[#23232E] border border-white/[0.06] px-3.5 py-2.5 text-[11px] text-[#A1A1AA] leading-relaxed">
            {tr(
              activeOption.mentionNonMedicale,
              'Guidance only, not medical advice. Stop immediately if you experience pain and consult a qualified professional if needed.',
            )}
          </div>

          {/* Selected Option Rationale + Weekly Volume */}
          <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">{localizeServiceMessage(activeOption.titre, lang)}</p>
                <p className="text-xs text-[#A1A1AA] mt-0.5">{localizeServiceMessage(activeOption.rationale, lang)}</p>
              </div>
              <div className="text-xs text-[#35D07F] font-semibold tabular-nums shrink-0">
                {tr('Jours :', 'Days:')} {activeOption.days.map((d) => formatDayLabel(d.jour)).join(' · ')}
              </div>
            </div>

            {activeOption.volumeHebdoParMuscle.length > 0 && (
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                  {tr(
                    'Volume hebdomadaire par groupe musculaire (séries directes)',
                    'Weekly volume by muscle group (direct sets)',
                  )}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs tabular-nums">
                  {activeOption.volumeHebdoParMuscle.map((vol) => (
                    <div
                      key={vol.muscle}
                      className="rounded-xl bg-[#17171F] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#F5F5F7] truncate">{getLocalizedMuscle(vol.muscle, lang)}</span>
                      <span className="font-bold text-[#B794F6] shrink-0">
                        {vol.seriesDirectes} {tr('s.', 's.')}
                        {vol.seriesIndirectes > 0 && (
                          <span className="ml-1 font-normal text-[10px] text-[#A1A1AA]">
                            +{vol.seriesIndirectes} {tr('ind.', 'ind.')}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Detailed Day Breakdown */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
              {tr(`Détail des séances (${activeOption.days.length})`, `Session breakdown (${activeOption.days.length})`)}
            </p>

            {activeOption.days.map((day) => {
              const isOpen = expandedDayKey === day.id;
              const totalSets = day.exercices.reduce((s, e) => s + e.nombreSeries, 0);
              return (
                <div
                  key={day.id}
                  className="rounded-2xl bg-[#23232E] border border-white/[0.06] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedDayKey(isOpen ? null : day.id)}
                    className="w-full p-4 flex items-center justify-between gap-3 text-left min-h-[56px]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#8B5CF6] inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatDayLabel(day.jour)}
                        </span>
                        <span className="text-sm font-bold text-white truncate">
                          {localizeServiceMessage(day.nom, lang)}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A1AA] tabular-nums truncate">
                        {tr(
                          `${day.exercices.length} ex. · ${totalSets} séries · ~${formatDurationMinutes(day.dureeEstimeeMin)}${day.dureeMaterielMin > 0 ? ` (dont ~${formatDurationMinutes(day.dureeMaterielMin)} matériel)` : ''} · Repos ${day.reposSec}s`,
                          `${day.exercices.length} ex. · ${totalSets} sets · ~${formatDurationMinutes(day.dureeEstimeeMin)}${day.dureeMaterielMin > 0 ? ` (incl. ~${formatDurationMinutes(day.dureeMaterielMin)} setup)` : ''} · Rest ${day.reposSec}s`,
                        )}
                      </p>
                    </div>

                    <ChevronDown
                      className={`h-4 w-4 text-[#A1A1AA] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 border-t border-white/[0.06] space-y-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#A1A1AA] pt-1">
                        <span className="inline-flex items-center gap-1">
                          <Dumbbell className="h-3.5 w-3.5 text-[#B794F6]" aria-hidden="true" />
                          {tr('Muscles :', 'Muscles:')}{' '}
                          {day.groupesMusculaires.map((m) => getLocalizedMuscle(m, lang)).join(' · ')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-3.5 w-3.5 text-[#B794F6]" aria-hidden="true" />
                          {tr('Matériel :', 'Equipment:')}{' '}
                          {day.materielsRequis.map((eq) => getLocalizedEquipment(eq, lang)).join(' · ')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#35D07F]" aria-hidden="true" />
                          {tr(`Repos : ${day.reposSec}s`, `Rest: ${day.reposSec}s`)}
                        </span>
                      </div>

                      <div className="divide-y divide-white/[0.06] rounded-xl bg-[#17171F] px-3.5">
                        {day.exercices.map((ex) => (
                          <div
                            key={`${day.id}-${ex.exerciceId}`}
                            className="py-2.5 flex items-center justify-between gap-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-white truncate">
                                {ex.ordre}. {getLocalizedExerciseName(ex.exerciceId, lang) || ex.nom}
                              </p>
                              <p className="text-[11px] text-[#A1A1AA] truncate">
                                {ex.musclesPrincipaux.length > 0
                                  ? ex.musclesPrincipaux.map((m) => getLocalizedMuscle(m, lang)).join(', ')
                                  : getLocalizedMuscle(ex.categorie, lang)}{' '}
                                · {getLocalizedEquipment(ex.materiel, lang)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-bold text-[#B794F6] tabular-nums">
                                {ex.nombreSeries} × {ex.repetitionsMin}–{ex.repetitionsMax}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSwapTarget({
                                    dayId: day.id,
                                    exerciceId: ex.exerciceId,
                                  })
                                }
                                title={tr(
                                  "Voir l'animation ou remplacer par un exercice similaire",
                                  'View animation or replace with a similar exercise',
                                )}
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#23232E] hover:bg-[#35234F] text-[#B794F6] hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Remplacer', 'Replace')}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {hasExistingActiveProgrammes && (
            <label className="rounded-2xl bg-[#23232E] p-3.5 flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">
                  {tr('Remplacer mes programmes actifs actuels', 'Replace my current active programs')}
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  {tr(
                    'Ton historique de séances reste intact dans tous les cas.',
                    'Your workout history always stays intact.',
                  )}
                </p>
              </div>
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="h-5 w-5 accent-[#8B5CF6] rounded shrink-0"
              />
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#17171F] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-white text-xs font-bold"
          >
            {tr('Fermer', 'Close')}
          </button>
          <button
            type="button"
            onClick={() => onSelectProgrammeOption(activeOption, replaceExisting)}
            className="flex-1 sm:flex-none min-h-[48px] px-6 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {tr('Choisir ce programme', 'Choose this program')}
          </button>
        </div>
      </div>

      {swapTarget && (
        <SimilarExerciseModal
          exerciseId={swapTarget.exerciceId}
          salle={activeSalle}
          excludeIds={
            new Set(
              activeOption.days
                .find((d) => d.id === swapTarget.dayId)
                ?.exercices.map((e) => e.exerciceId) ?? [],
            )
          }
          profile={profile}
          onClose={() => setSwapTarget(null)}
          onSelectReplacement={(chosen) => {
            setOptions((prev) =>
              prev.map((opt) =>
                opt.strategie === activeOption.strategie
                  ? replaceExerciseInGeneratedOption(
                      opt,
                      swapTarget.dayId,
                      swapTarget.exerciceId,
                      chosen,
                      salles,
                      preferences,
                      durationLearning,
                    )
                  : opt,
              ),
            );
            setSwapTarget(null);
          }}
        />
      )}
    </div>
  );
}
