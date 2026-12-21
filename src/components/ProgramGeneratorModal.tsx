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
              3 propositions personnalisées
            </p>
            <h2 id="generator-title" className="mt-1 text-xl font-bold text-[#F5F5F7]">
              Compare et choisis ton programme
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
              {profile.seancesParSemaine} séance(s)/semaine · Max{' '}
              {formatDurationMinutes(profile.dureeMaxSeanceMin)} ·{' '}
              {activeOption.salleNom}
              {durationLearning && durationLearning.nbSeancesApprises > 0
                ? ` · Calibré sur ${durationLearning.nbSeancesApprises} séance(s)`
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
              <span className="hidden sm:inline">Modifier mon profil</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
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
                      <span className="text-sm font-bold">{opt.titre}</span>
                      {isSelected && <Check className="h-4 w-4 text-[#35D07F] shrink-0" />}
                    </div>
                    <p className="text-xs font-semibold text-[#B794F6]">{opt.sousTitre}</p>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">{opt.description}</p>
                  </div>

                  <div className="pt-2 border-t border-white/[0.08] space-y-1 text-[11px] text-white/90 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>~{formatDurationMinutes(opt.dureeMoyenneMin)} / séance</span>
                      <span aria-hidden="true">·</span>
                      <span>{totalSetsWeek} séries / sem.</span>
                      <span aria-hidden="true">·</span>
                      <span>Repos {opt.reposSec}s</span>
                    </div>
                    {formatActualRepRangesSummary(opt.days) && (
                      <p className="text-[11px] text-[#B794F6] font-medium">
                        {formatActualRepRangesSummary(opt.days)}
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
                  <p key={idx}>{w}</p>
                ))}
                {activeOption.musclesLimites && activeOption.musclesLimites.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-[#F59E0B]/20 text-[11px] text-[#FDE68A]">
                    {activeOption.musclesLimites.map((ml) => (
                      <li key={ml.groupe}>
                        <strong>{ml.groupe} :</strong> {ml.raison}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Indicative non-medical disclaimer */}
          <div className="rounded-2xl bg-[#23232E] border border-white/[0.06] px-3.5 py-2.5 text-[11px] text-[#A1A1AA] leading-relaxed">
            {activeOption.mentionNonMedicale}
          </div>

          {/* Selected Option Rationale + Weekly Volume */}
          <div className="rounded-2xl bg-[#23232E] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">{activeOption.titre}</p>
                <p className="text-xs text-[#A1A1AA] mt-0.5">{activeOption.rationale}</p>
              </div>
              <div className="text-xs text-[#35D07F] font-semibold tabular-nums shrink-0">
                Jours : {activeOption.days.map((d) => d.jour).join(' · ')}
              </div>
            </div>

            {activeOption.volumeHebdoParMuscle.length > 0 && (
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Volume hebdomadaire par groupe musculaire (séries directes)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs tabular-nums">
                  {activeOption.volumeHebdoParMuscle.map((vol) => (
                    <div
                      key={vol.muscle}
                      className="rounded-xl bg-[#17171F] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#F5F5F7] truncate">{vol.muscle}</span>
                      <span className="font-bold text-[#B794F6] shrink-0">
                        {vol.seriesDirectes} s.
                        {vol.seriesIndirectes > 0 && (
                          <span className="ml-1 font-normal text-[10px] text-[#A1A1AA]">
                            +{vol.seriesIndirectes} ind.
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
              Détail des séances ({activeOption.days.length})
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
                          {day.jour}
                        </span>
                        <span className="text-sm font-bold text-white truncate">
                          {day.nom}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A1AA] tabular-nums truncate">
                        {day.exercices.length} ex. · {totalSets} séries · ~
                        {formatDurationMinutes(day.dureeEstimeeMin)}
                        {day.dureeMaterielMin > 0
                          ? ` (dont ~${formatDurationMinutes(day.dureeMaterielMin)} matériel)`
                          : ''}
                        {' · '}Repos {day.reposSec}s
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
                          Muscles : {day.groupesMusculaires.join(' · ')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-3.5 w-3.5 text-[#B794F6]" aria-hidden="true" />
                          Matériel : {day.materielsRequis.join(' · ')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#35D07F]" aria-hidden="true" />
                          Repos : {day.reposSec}s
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
                                {ex.ordre}. {ex.nom}
                              </p>
                              <p className="text-[11px] text-[#A1A1AA] truncate">
                                {ex.musclesPrincipaux.join(', ') || ex.categorie} · {ex.materiel}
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
                                title="Voir l'animation ou remplacer par un exercice similaire"
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#23232E] hover:bg-[#35234F] text-[#B794F6] hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Remplacer</span>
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
                  Remplacer mes programmes actifs actuels
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Ton historique de séances reste intact dans tous les cas.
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
            Fermer
          </button>
          <button
            type="button"
            onClick={() => onSelectProgrammeOption(activeOption, replaceExisting)}
            className="flex-1 sm:flex-none min-h-[48px] px-6 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Choisir ce programme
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
