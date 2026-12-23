import { useMemo, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { EXERCICES_BY_ID } from '../data/catalog';
import { getSimilarExerciseReplacementsWithSafety } from '../services/programGenerator';
import {
  assessExerciseSafety,
  type ExerciseSafetyReport,
  getValidatedCautionSet,
  NON_MEDICAL_SAFETY_DISCLAIMER,
} from '../services/safetyFilter';
import {
  getLocalizedCategory,
  getLocalizedEquipment,
  getLocalizedExerciseName,
  getLocalizedMuscle,
  localizeServiceMessage,
  useI18n,
} from '../i18n';
import type { ExerciceCatalogItem, Salle, UserProfile } from '../types/workout';
import { ExerciseMedia } from './ExerciseMedia';
import { MuscleTag } from './MuscleTag';

interface SimilarExerciseModalProps {
  exerciseId: number;
  salle?: Salle | null;
  excludeIds?: ReadonlySet<number>;
  profile?: UserProfile;
  onSelectReplacement: (newExercise: ExerciceCatalogItem) => void;
  onOpenFullCatalog?: () => void;
  onClose: () => void;
}

export function SimilarExerciseModal({
  exerciseId,
  salle = null,
  excludeIds,
  profile,
  onSelectReplacement,
  onOpenFullCatalog,
  onClose,
}: SimilarExerciseModalProps) {
  const { lang, tr } = useI18n();
  const current = EXERCICES_BY_ID.get(exerciseId);
  const limitations = profile?.limitations ?? [];
  const validatedCautionIds = useMemo(() => getValidatedCautionSet(profile), [profile]);
  const [pendingCaution, setPendingCaution] = useState<{
    exercise: ExerciceCatalogItem;
    report: ExerciseSafetyReport;
  } | null>(null);

  const currentSafety = useMemo(
    () => (current ? assessExerciseSafety(current, limitations) : null),
    [current, limitations],
  );

  const { compatible: alternatives, caution: cautionAlternatives } = useMemo(
    () =>
      getSimilarExerciseReplacementsWithSafety(
        exerciseId,
        {
          excludeIds,
          salle,
          limitations,
          validatedCautionIds,
          materielsPreferes: profile?.materielsPreferes,
          materielsEvites: profile?.materielsEvites,
        },
        8,
      ),
    [
      exerciseId,
      excludeIds,
      salle,
      limitations,
      validatedCautionIds,
      profile?.materielsPreferes,
      profile?.materielsEvites,
    ],
  );

  if (!current) return null;

  const primaryMuscles = current.muscles
    .filter((m) => m.role === 'principal')
    .map((m) => getLocalizedMuscle(m.muscle, lang));
  const currentName = getLocalizedExerciseName(current, lang);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="similar-exercise-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider uppercase text-[#B794F6] flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Remplacer par un exercice similaire', 'Replace with a similar exercise')}
            </p>
            <h2
              id="similar-exercise-title"
              className="mt-1 text-lg sm:text-xl font-bold text-[#F5F5F7] truncate"
            >
              {currentName}
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              {primaryMuscles.join(', ') || getLocalizedCategory(current.categorie ?? '', lang)} ·{' '}
              {getLocalizedEquipment(current.materiel, lang)}
              {salle ? ` · ${tr('Compatible', 'Compatible')} « ${salle.nom} »` : ''}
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
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-5">
          {/* Current exercise animation preview */}
          <div className="rounded-2xl bg-[#23232E] p-3.5 border border-white/[0.06] flex flex-col sm:flex-row gap-3.5 items-center">
            <div className="w-full sm:w-44 shrink-0">
              <ExerciseMedia
                src={current.illustration}
                fallbackSrc={current.fallbackIllustration ?? current.previewImage}
                fallbackSources={current.illustrationFallbacks}
                alt={currentName}
                heightClass="h-32"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-2 w-full">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                {tr('Exercice actuel', 'Current exercise')}
              </p>
              <p className="text-sm font-bold text-white">{currentName}</p>
              <div className="flex flex-wrap gap-2">
                {current.muscles.map((m) => (
                  <MuscleTag
                    key={m.muscle}
                    muscle={m.muscle}
                    role={m.role}
                    size="sm"
                  />
                ))}
              </div>
              {currentSafety && currentSafety.verdict !== 'compatible' && (
                <p
                  className={`text-xs font-medium flex items-start gap-1.5 ${
                    currentSafety.verdict === 'incompatible'
                      ? 'text-[#FCA5A5]'
                      : 'text-[#FCD34D]'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{localizeServiceMessage(currentSafety.summaryReason, lang)}</span>
                </p>
              )}
            </div>
          </div>

          {/* Pending explicit validation confirmation for "Prudence" exercise */}
          {pendingCaution && (
            <div className="rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/50 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1.5 min-w-0">
                  <p className="text-sm font-bold text-[#FDE68A]">
                    {tr('Validation explicite requise', 'Explicit confirmation required')} :{' '}
                    {getLocalizedExerciseName(pendingCaution.exercise, lang)}
                  </p>
                  <ul className="space-y-1 text-xs text-[#F5F5F7]/90 list-disc pl-4">
                    {pendingCaution.report.reasons.map((reason, i) => (
                      <li key={i}>{localizeServiceMessage(reason, lang)}</li>
                    ))}
                  </ul>
                  {pendingCaution.report.cautionAdvices.length > 0 && (
                    <p className="text-xs text-[#FCD34D]">
                      {tr('Conseil d’exécution', 'Execution tip')} :{' '}
                      {pendingCaution.report.cautionAdvices
                        .map((a) => localizeServiceMessage(a, lang))
                        .join(' ')}
                    </p>
                  )}
                  <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                    {localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, lang)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingCaution(null)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#23232E] text-xs font-semibold text-white"
                >
                  {tr('Annuler', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectReplacement(pendingCaution.exercise);
                    setPendingCaution(null);
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#17171F] text-xs font-bold"
                >
                  {tr('Valider explicitement et remplacer', 'Confirm and replace')}
                </button>
              </div>
            </div>
          )}

          {/* Suggested compatible alternatives */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
                {limitations.length > 0 && (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#35D07F]" aria-hidden="true" />
                )}
                {tr(
                  `Alternatives compatibles (${alternatives.length})`,
                  `Compatible alternatives (${alternatives.length})`,
                )}
              </p>
              {onOpenFullCatalog && (
                <button
                  type="button"
                  onClick={onOpenFullCatalog}
                  className="text-xs font-semibold text-[#B794F6] hover:text-white inline-flex items-center gap-1.5"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Parcourir tout le catalogue', 'Browse full catalog')}
                </button>
              )}
            </div>

            {alternatives.length === 0 ? (
              <div className="rounded-2xl bg-[#23232E] p-5 text-center space-y-3">
                <p className="text-sm text-[#A1A1AA]">
                  {limitations.length > 0
                    ? tr(
                        'Aucune alternative strictement classée « Compatible » trouvée avec tes limitations et le matériel de ta salle.',
                        'No strictly "Compatible" alternative found with your limitations and gym equipment.',
                      )
                    : tr(
                        'Aucune alternative similaire supplémentaire trouvée avec les filtres actuels de ta salle.',
                        'No additional similar alternatives found for your current gym filters.',
                      )}
                </p>
                {onOpenFullCatalog && (
                  <button
                    type="button"
                    onClick={onOpenFullCatalog}
                    className="min-h-[42px] px-4 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center gap-2"
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                    {tr('Chercher dans tout le catalogue', 'Search full catalog')}
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {alternatives.map((alt) => {
                  const altName = getLocalizedExerciseName(alt, lang);
                  const altPrincipals = alt.muscles
                    .filter((m) => m.role === 'principal')
                    .map((m) => getLocalizedMuscle(m.muscle, lang));
                  return (
                    <div
                      key={alt.id}
                      className="rounded-2xl bg-[#23232E] border border-white/[0.06] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <ExerciseMedia
                          src={alt.illustration}
                          fallbackSrc={alt.fallbackIllustration ?? alt.previewImage}
                          fallbackSources={alt.illustrationFallbacks}
                          alt={altName}
                          heightClass="h-32"
                        />
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[#F5F5F7] leading-snug">
                              {altName}
                            </p>
                            {limitations.length > 0 && (
                              <span className="text-[10px] font-bold uppercase text-[#35D07F] shrink-0">
                                {tr('Compatible', 'Compatible')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#A1A1AA]">
                            {getLocalizedEquipment(alt.materiel, lang)} ·{' '}
                            {altPrincipals.join(', ') || getLocalizedCategory(alt.categorie ?? '', lang)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectReplacement(alt)}
                        className="w-full min-h-[42px] rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        {tr('Choisir cet exercice', 'Select this exercise')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Caution alternatives */}
          {cautionAlternatives.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <p className="text-xs font-bold uppercase tracking-wider text-[#F59E0B] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(
                  `Options avec prudence (${cautionAlternatives.length}) · validation requise`,
                  `Caution options (${cautionAlternatives.length}) · confirmation required`,
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {cautionAlternatives.map(({ exercise: alt, report }) => {
                  const altName = getLocalizedExerciseName(alt, lang);
                  const altPrincipals = alt.muscles
                    .filter((m) => m.role === 'principal')
                    .map((m) => getLocalizedMuscle(m.muscle, lang));
                  return (
                    <div
                      key={alt.id}
                      className="rounded-2xl bg-[#23232E] border border-[#F59E0B]/35 p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <ExerciseMedia
                          src={alt.illustration}
                          fallbackSrc={alt.fallbackIllustration ?? alt.previewImage}
                          fallbackSources={alt.illustrationFallbacks}
                          alt={altName}
                          heightClass="h-28"
                        />
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[#F5F5F7] leading-snug">
                              {altName}
                            </p>
                            <span className="text-[10px] font-bold uppercase text-[#F59E0B] shrink-0">
                              {tr('Prudence', 'Caution')}
                            </span>
                          </div>
                          <p className="text-xs text-[#A1A1AA]">
                            {getLocalizedEquipment(alt.materiel, lang)} ·{' '}
                            {altPrincipals.join(', ') || getLocalizedCategory(alt.categorie ?? '', lang)}
                          </p>
                          <p className="text-[11px] text-[#FCD34D]/90 leading-snug">
                            {localizeServiceMessage(report.reasons[0] ?? report.summaryReason, lang)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingCaution({ exercise: alt, report })}
                        className="w-full min-h-[40px] rounded-xl bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/50 text-[#FDE68A] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        {tr('Examiner & valider', 'Review & confirm')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {limitations.length > 0 && (
            <p className="text-[11px] text-[#A1A1AA] leading-relaxed border-t border-white/[0.06] pt-3">
              {localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, lang)}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-white/[0.08] bg-[#17171F] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-white text-xs font-bold"
          >
            {tr('Annuler', 'Cancel')}
          </button>
          {onOpenFullCatalog && (
            <button
              type="button"
              onClick={onOpenFullCatalog}
              className="min-h-[44px] px-4 rounded-xl border border-[#8B5CF6]/50 text-[#B794F6] hover:bg-[#8B5CF6]/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Tout le catalogue', 'Full catalog')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
