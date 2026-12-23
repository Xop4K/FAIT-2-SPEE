import { useMemo, useState } from 'react';
import { AlertTriangle, Building2, Check, Search, ShieldAlert, X } from 'lucide-react';
import {
  canPerformExerciseInSalle,
  CATALOG_CATEGORIES,
  CATALOG_MUSCLES,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  isNonStandardCatalogExercise,
} from '../data/catalog';
import {
  getLocalizedCategory,
  getLocalizedEquipment,
  getLocalizedExerciseName,
  getLocalizedMuscle,
  localizeServiceMessage,
  matchesExerciseSearch,
  useI18n,
} from '../i18n';
import {
  assessExerciseSafety,
  type ExerciseSafetyReport,
  getValidatedCautionSet,
  NON_MEDICAL_SAFETY_DISCLAIMER,
} from '../services/safetyFilter';
import type { ExerciceCatalogItem, Salle, UserProfile } from '../types/workout';
import { ExerciseMedia } from './ExerciseMedia';

interface ExercisePickerModalProps {
  selectedId?: number;
  excludedIds?: Set<number>;
  salles?: Salle[];
  initialSalleId?: number | null;
  profile?: UserProfile;
  onOpenSalles?: () => void;
  onSelect: (exercice: ExerciceCatalogItem) => void;
  onClose: () => void;
}

const PAGE_SIZE = 30;

export function ExercisePickerModal({
  selectedId,
  excludedIds,
  salles = [],
  initialSalleId = null,
  profile,
  onOpenSalles,
  onSelect,
  onClose,
}: ExercisePickerModalProps) {
  const { lang, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('Tous');
  const [muscleFilter, setMuscleFilter] = useState<string>('Tous');
  const [salleId, setSalleId] = useState<number | null>(initialSalleId);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [pendingCaution, setPendingCaution] = useState<{
    exercise: ExerciceCatalogItem;
    report: ExerciseSafetyReport;
  } | null>(null);

  const limitations = profile?.limitations ?? [];
  const validatedCautionIds = useMemo(() => getValidatedCautionSet(profile), [profile]);

  const activeSalle = useMemo(
    () => (salleId !== null ? salles.find((s) => s.id === salleId) ?? null : null),
    [salles, salleId],
  );

  const filtered = useMemo(() => {
    const allowedEquipments = activeSalle
      ? new Set(getSalleEffectiveMateriels(activeSalle))
      : null;

    const matches = EXERCICES_CATALOG.filter((ex) => {
      if (allowedEquipments && !canPerformExerciseInSalle(ex, allowedEquipments)) {
        return false;
      }
      if (category !== 'Tous' && ex.categorie !== category) {
        return false;
      }
      if (muscleFilter !== 'Tous' && !ex.muscles.some((m) => m.muscle === muscleFilter)) {
        return false;
      }
      return matchesExerciseSearch(ex, query, lang);
    });

    return matches.sort((a, b) => {
      if (limitations.length > 0) {
        const rankOrder = { compatible: 0, prudence: 1, incompatible: 2 } as const;
        const ra = rankOrder[assessExerciseSafety(a, limitations).verdict];
        const rb = rankOrder[assessExerciseSafety(b, limitations).verdict];
        if (ra !== rb) return ra - rb;
      }
      if (muscleFilter !== 'Tous') {
        const aPrimary = a.muscles.some((m) => m.muscle === muscleFilter && m.role === 'principal');
        const bPrimary = b.muscles.some((m) => m.muscle === muscleFilter && m.role === 'principal');
        if (aPrimary !== bPrimary) return aPrimary ? -1 : 1;
      }
      const aNonStd = isNonStandardCatalogExercise(a);
      const bNonStd = isNonStandardCatalogExercise(b);
      if (aNonStd !== bNonStd) return aNonStd ? 1 : -1;
      return getLocalizedExerciseName(a, lang).localeCompare(
        getLocalizedExerciseName(b, lang),
        lang === 'en' ? 'en' : 'fr',
        { sensitivity: 'base' },
      );
    });
  }, [query, category, muscleFilter, activeSalle, limitations, lang]);

  const visibleItems = filtered.slice(0, visibleCount);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Choisir un exercice dans le catalogue', 'Pick an exercise from catalog')}
    >
      <div className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Header */}
        <div className="p-5 pb-4 border-b border-white/[0.08] space-y-3.5 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#F5F5F7]">
                {tr('Choisir un exercice', 'Pick an exercise')}
              </h2>
              <p className="text-xs text-[#A1A1AA] tabular-nums mt-0.5">
                {filtered.length} {filtered.length > 1 ? tr('exercices', 'exercises') : tr('exercice', 'exercise')}
                {activeSalle ? ` · ${tr('Salle', 'Gym')} : ${activeSalle.nom}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Fermer le sélecteur', 'Close picker')}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="h-4 w-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder={tr(
                  'Rechercher (FR/EN : développé, squat, curl...)',
                  'Search (FR/EN: bench, squat, curl...)',
                )}
                autoFocus
                className="w-full min-h-[44px] rounded-xl bg-[#23232E] pl-10 pr-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>

            {salles.length > 0 ? (
              <select
                aria-label={tr('Filtrer par salle', 'Filter by gym')}
                value={salleId ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSalleId(val ? Number(val) : null);
                  setVisibleCount(PAGE_SIZE);
                }}
                className="min-h-[44px] sm:w-48 rounded-xl bg-[#23232E] px-3 text-sm text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              >
                <option value="">{tr('Toutes les salles', 'All gyms')}</option>
                {salles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nom}
                  </option>
                ))}
              </select>
            ) : (
              onOpenSalles && (
                <button
                  type="button"
                  onClick={onOpenSalles}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#B794F6] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  {tr('Créer une salle', 'Create gym')}
                </button>
              )
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2.5 scrollbar-x-subtle flex-1">
              {['Tous', ...CATALOG_CATEGORIES].map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 ${
                      active
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[#23232E] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {getLocalizedCategory(cat, lang)}
                  </button>
                );
              })}
            </div>

            <select
              aria-label={tr('Filtrer par muscle', 'Filter by muscle')}
              value={muscleFilter}
              onChange={(e) => {
                setMuscleFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              className="min-h-[36px] sm:w-44 rounded-xl bg-[#23232E] px-3 text-xs font-semibold text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] shrink-0"
            >
              <option value="Tous">{tr('Tous les muscles', 'All muscles')}</option>
              {CATALOG_MUSCLES.map((m) => (
                <option key={m} value={m}>
                  {getLocalizedMuscle(m, lang)}
                </option>
              ))}
            </select>
          </div>

          {limitations.length > 0 && (
            <p className="text-[11px] text-[#A1A1AA] leading-relaxed flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, lang)}</span>
            </p>
          )}
        </div>

        {/* Pending explicit validation for Prudence item */}
        {pendingCaution && (
          <div className="mx-4 mt-3 rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/50 p-4 space-y-2.5 shrink-0">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-bold text-[#FDE68A]">
                  {tr('Validation requise', 'Confirmation required')} :{' '}
                  {getLocalizedExerciseName(pendingCaution.exercise, lang)}
                </p>
                <ul className="space-y-0.5 text-xs text-[#F5F5F7]/90 list-disc pl-4">
                  {pendingCaution.report.reasons.map((r, idx) => (
                    <li key={idx}>{localizeServiceMessage(r, lang)}</li>
                  ))}
                </ul>
                {pendingCaution.report.cautionAdvices.length > 0 && (
                  <p className="text-xs text-[#FCD34D]">
                    {pendingCaution.report.cautionAdvices
                      .map((a) => localizeServiceMessage(a, lang))
                      .join(' ')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCaution(null)}
                className="min-h-[36px] px-3 rounded-xl bg-[#23232E] text-xs font-semibold text-white"
              >
                {tr('Annuler', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelect(pendingCaution.exercise);
                  setPendingCaution(null);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#17171F] text-xs font-bold"
              >
                {tr('Valider avec prudence', 'Confirm with caution')}
              </button>
            </div>
          </div>
        )}

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {visibleItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm text-[#A1A1AA]">
                {tr(
                  'Aucun exercice ne correspond à ces critères',
                  'No exercises match these filters',
                )}
                {activeSalle ? ` ${tr('dans', 'in')} "${activeSalle.nom}"` : ''}.
              </p>
              {activeSalle && (
                <button
                  type="button"
                  onClick={() => setSalleId(null)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#23232E] text-xs font-semibold text-[#B794F6] hover:text-white"
                >
                  {tr('Afficher toutes les salles', 'Show all gyms')}
                </button>
              )}
            </div>
          ) : (
            visibleItems.map((ex) => {
              const isSelected = ex.id === selectedId;
              const isAlreadyUsed = !isSelected && excludedIds?.has(ex.id);
              const safetyReport = assessExerciseSafety(ex, limitations);
              const isIncompatible = safetyReport.verdict === 'incompatible';
              const isCaution =
                safetyReport.verdict === 'prudence' && !validatedCautionIds.has(ex.id);
              const isDisabled = isAlreadyUsed || isIncompatible;

              const primaryMuscle =
                ex.muscles.find((m) => m.role === 'principal')?.muscle ??
                ex.muscles[0]?.muscle ??
                '';
              const displayName = getLocalizedExerciseName(ex, lang);

              return (
                <button
                  key={ex.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    if (isCaution) {
                      setPendingCaution({ exercise: ex, report: safetyReport });
                      return;
                    }
                    onSelect(ex);
                  }}
                  className={`w-full rounded-2xl p-3 flex items-center gap-3.5 text-left transition-colors min-h-[68px] ${
                    isSelected
                      ? 'bg-[#35234F] border border-[#8B5CF6]'
                      : isDisabled
                        ? 'bg-[#23232E]/40 opacity-55 cursor-not-allowed'
                        : isCaution
                          ? 'bg-[#23232E] border border-[#F59E0B]/30 hover:bg-[#2C2C3A]'
                          : 'bg-[#23232E] hover:bg-[#2C2C3A]'
                  }`}
                >
                  <div className="w-16 h-14 shrink-0">
                    <ExerciseMedia
                      src={ex.previewImage ?? ex.illustration}
                      fallbackSrc={ex.fallbackPreviewImage ?? ex.fallbackIllustration}
                      fallbackSources={ex.previewFallbacks}
                      alt={displayName}
                      heightClass="h-14"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#F5F5F7] truncate">{displayName}</p>
                      {limitations.length > 0 && (
                        <span
                          className={`text-[10px] font-bold uppercase shrink-0 ${
                            isIncompatible
                              ? 'text-[#EF4444]'
                              : isCaution
                                ? 'text-[#F59E0B]'
                                : 'text-[#35D07F]'
                          }`}
                        >
                          {isIncompatible
                            ? tr('Incompatible', 'Avoid')
                            : isCaution
                              ? tr('Prudence', 'Caution')
                              : tr('Compatible', 'Compatible')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
                      {[
                        primaryMuscle ? getLocalizedMuscle(primaryMuscle, lang) : '',
                        getLocalizedEquipment(ex.materiel, lang),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {isAlreadyUsed ? ` · ${tr('Déjà ajouté', 'Already added')}` : ''}
                    </p>
                    {limitations.length > 0 && safetyReport.summaryReason && (
                      <p
                        className={`text-[11px] truncate mt-0.5 ${
                          isIncompatible ? 'text-[#FCA5A5]' : 'text-[#FCD34D]'
                        }`}
                      >
                        {localizeServiceMessage(safetyReport.summaryReason, lang)}
                      </p>
                    )}
                  </div>
                  {isSelected && (
                    <Check className="h-5 w-5 text-[#B794F6] shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })
          )}

          {filtered.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full min-h-[44px] mt-2 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#B794F6] transition-colors tabular-nums"
            >
              {tr(
                `Afficher ${Math.min(PAGE_SIZE, filtered.length - visibleCount)} exercices de plus (${filtered.length - visibleCount} restants)`,
                `Show ${Math.min(PAGE_SIZE, filtered.length - visibleCount)} more exercises (${filtered.length - visibleCount} remaining)`,
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
