import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  canPerformExerciseInSalle,
  CATALOG_MUSCLES,
  EXERCICES_CATALOG,
  getMuscleIconPath,
  getSalleEffectiveMateriels,
  isNonStandardCatalogExercise,
  normalizeSearchText,
} from '../data/catalog';
import {
  assessExerciseSafety,
  getValidatedCautionSet,
  NON_MEDICAL_SAFETY_DISCLAIMER,
} from '../services/safetyFilter';
import type { ExerciceCatalogItem, Programme, Salle, UserProfile } from '../types/workout';
import {
  getLocalizedCategory,
  getLocalizedEquipment,
  getLocalizedExerciseInstructions,
  getLocalizedExerciseName,
  getLocalizedMuscle,
  localizeServiceMessage,
  matchesExerciseSearch,
  useI18n,
} from '../i18n';
import { ExerciseMedia } from './ExerciseMedia';
import { MuscleTag } from './MuscleTag';

interface CatalogueViewProps {
  programmes: Programme[];
  salles?: Salle[];
  profile?: UserProfile;
  onOpenSalles?: () => void;
  onAddExerciseToProgramme: (
    programmeId: number,
    exerciceId: number,
    nombreSeries: number,
    repetitionsMin: number,
    repetitionsMax: number,
  ) => void;
}

const PAGE_SIZE = 24;

export function CatalogueView({
  programmes,
  salles = [],
  profile,
  onOpenSalles,
  onAddExerciseToProgramme,
}: CatalogueViewProps) {
  const { lang, tr } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState<string>('Tous');
  const [activeSalleId, setActiveSalleId] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedExercice, setSelectedExercice] = useState<ExerciceCatalogItem | null>(null);

  const activeProgrammes = useMemo(
    () => programmes.filter((p) => p.actif),
    [programmes],
  );

  const activeSalle = useMemo(
    () => (activeSalleId !== null ? salles.find((s) => s.id === activeSalleId) ?? null : null),
    [activeSalleId, salles],
  );

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    const allowedSet = activeSalle ? new Set(getSalleEffectiveMateriels(activeSalle)) : null;

    const matches = EXERCICES_CATALOG.filter((ex) => {
      if (
        selectedMuscle !== 'Tous' &&
        !ex.muscles.some((m) => m.muscle === selectedMuscle)
      ) {
        return false;
      }
      if (allowedSet && !canPerformExerciseInSalle(ex, allowedSet)) {
        return false;
      }
      if (!q) return true;
      return matchesExerciseSearch(ex, query, lang);
    });

    const locale = lang === 'en' ? 'en' : 'fr';
    return matches.sort((a, b) => {
      if (selectedMuscle !== 'Tous') {
        const aPrimary = a.muscles.some(
          (m) => m.muscle === selectedMuscle && m.role === 'principal',
        );
        const bPrimary = b.muscles.some(
          (m) => m.muscle === selectedMuscle && m.role === 'principal',
        );
        if (aPrimary !== bPrimary) return aPrimary ? -1 : 1;
      }
      const aNonStd = isNonStandardCatalogExercise(a);
      const bNonStd = isNonStandardCatalogExercise(b);
      if (aNonStd !== bNonStd) return aNonStd ? 1 : -1;
      return getLocalizedExerciseName(a, lang).localeCompare(
        getLocalizedExerciseName(b, lang),
        locale,
        { sensitivity: 'base' },
      );
    });
  }, [query, selectedMuscle, activeSalle, lang]);

  const visibleItems = filtered.slice(0, visibleCount);
  const hasFilters =
    query.trim().length > 0 ||
    selectedMuscle !== 'Tous' ||
    activeSalle !== null;

  const resetFilters = () => {
    setQuery('');
    setSelectedMuscle('Tous');
    setActiveSalleId(null);
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold text-[#F5F5F7] leading-tight">
          {tr("CATALOGUE D'EXERCICES", 'EXERCISE CATALOG')}
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA] tabular-nums">
          {tr(
            `${EXERCICES_CATALOG.length} exercices avec démonstrations animées et conseils en français.`,
            `${EXERCICES_CATALOG.length} exercises with animated demos and step-by-step instructions.`,
          )}
        </p>
      </div>

      {/* Search & Filters */}
      <div className="rounded-[22px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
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
                'Rechercher un exercice, un muscle, un mouvement...',
                'Search an exercise, muscle, or movement...',
              )}
              className="w-full min-h-[46px] rounded-xl bg-[#23232E] pl-10 pr-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </div>

          {salles.length === 0 ? (
            onOpenSalles && (
              <button
                type="button"
                onClick={onOpenSalles}
                className="min-h-[46px] px-4 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-sm font-semibold text-[#B794F6] flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                {tr('Configurer ma salle', 'Set up my gym')}
              </button>
            )
          ) : salles.length === 1 ? (
            <button
              type="button"
              onClick={() => {
                setActiveSalleId((curr) =>
                  curr === salles[0].id ? null : salles[0].id,
                );
                setVisibleCount(PAGE_SIZE);
              }}
              aria-pressed={activeSalle?.id === salles[0].id}
              className={`min-h-[46px] px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                activeSalle?.id === salles[0].id
                  ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                  : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Building2 className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
              <span>{tr(`Ma salle : ${salles[0].nom}`, `My gym: ${salles[0].nom}`)}</span>
              {activeSalle?.id === salles[0].id && (
                <Check className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
              )}
            </button>
          ) : (
            <select
              aria-label={tr('Filtrer par salle', 'Filter by gym')}
              value={activeSalle?.id ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                setActiveSalleId(val ? Number(val) : null);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`min-h-[46px] sm:w-60 rounded-xl px-3.5 text-sm font-semibold border transition-colors focus:outline-none focus:ring-2 focus:ring-[#8B5CF6] ${
                activeSalle
                  ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                  : 'bg-[#23232E] border-transparent text-[#F5F5F7]'
              }`}
            >
              <option value="">{tr('Toutes les salles (tout voir)', 'All gyms (show all)')}</option>
              {salles.map((s) => (
                <option key={s.id} value={s.id}>
                  {tr(`Ma salle : ${s.nom}`, `My gym: ${s.nom}`)}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Muscle Filter Strip */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            {tr('Muscle ciblé', 'Target muscle')}
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-3.5 scrollbar-x-subtle">
            <button
              type="button"
              onClick={() => {
                setSelectedMuscle('Tous');
                setVisibleCount(PAGE_SIZE);
              }}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 ${
                selectedMuscle === 'Tous'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-[#23232E] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tr('Tous les muscles', 'All muscles')}
            </button>
            {CATALOG_MUSCLES.map((muscle) => {
              const active = selectedMuscle === muscle;
              const iconPath = getMuscleIconPath(muscle);
              return (
                <button
                  key={muscle}
                  type="button"
                  onClick={() => {
                    setSelectedMuscle(active ? 'Tous' : muscle);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`min-h-[48px] pl-1.5 pr-3.5 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 inline-flex items-center gap-2.5 border ${
                    active
                      ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                      : 'bg-[#23232E] border-white/[0.06] text-[#D4D4D8] hover:text-white'
                  }`}
                >
                  {iconPath && (
                    <span
                      className={`h-10 w-10 rounded-lg bg-[#F3F0FA] flex items-center justify-center p-0.5 shrink-0 ${
                        active ? 'ring-2 ring-[#5B21B6]' : 'ring-1 ring-[#312E38]/15'
                      }`}
                    >
                      <img
                        src={iconPath}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-contain"
                      />
                    </span>
                  )}
                  <span>{getLocalizedMuscle(muscle, lang)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiet unboxed metadata summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA] pt-1">
          <p className="tabular-nums">
            {[
              tr(
                `${filtered.length} exercice${filtered.length > 1 ? 's' : ''}`,
                `${filtered.length} exercise${filtered.length !== 1 ? 's' : ''}`,
              ),
              selectedMuscle !== 'Tous' ? getLocalizedMuscle(selectedMuscle, lang) : null,
              activeSalle
                ? tr(`Salle active : ${activeSalle.nom}`, `Active gym: ${activeSalle.nom}`)
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B794F6] hover:text-white transition-colors min-h-[36px] px-2"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Réinitialiser', 'Reset')}
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-10 text-center space-y-3">
          <p className="text-base font-bold text-[#F5F5F7]">
            {tr('Aucun exercice trouvé', 'No exercises found')}
          </p>
          <p className="text-sm text-[#A1A1AA]">
            {activeSalle
              ? tr(
                  `Aucun exercice compatible dans "${activeSalle.nom}" avec ces critères.`,
                  `No compatible exercise in "${activeSalle.nom}" matches these filters.`,
                )
              : tr(
                  'Essaie un autre mot-clé ou réinitialise les filtres actifs.',
                  'Try another keyword or reset the active filters.',
                )}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[44px] px-4 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-semibold"
          >
            {tr('Afficher tout le catalogue', 'Show full catalog')}
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleItems.map((ex) => {
              const displayName = getLocalizedExerciseName(ex, lang);
              const primaryMuscle =
                ex.muscles.find((m) => m.role === 'principal')?.muscle ??
                ex.muscles[0]?.muscle ??
                '';
              const safety =
                profile && profile.limitations.length > 0
                  ? assessExerciseSafety(ex, profile.limitations)
                  : null;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedExercice(ex)}
                  className="rounded-[22px] bg-[#17171F] border border-white/[0.08] hover:border-[#8B5CF6]/60 p-4 text-left flex flex-col gap-3.5 transition-colors group"
                >
                  <ExerciseMedia
                    src={ex.previewImage ?? ex.illustration}
                    fallbackSrc={ex.fallbackPreviewImage ?? ex.fallbackIllustration}
                    fallbackSources={ex.previewFallbacks}
                    alt={displayName}
                    heightClass="h-44"
                  />

                  <div className="space-y-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold text-[#F5F5F7] group-hover:text-[#B794F6] transition-colors line-clamp-2">
                        {displayName}
                      </h2>
                      {safety && (
                        <span
                          className={`text-[10px] font-bold uppercase shrink-0 pt-0.5 ${
                            safety.verdict === 'incompatible'
                              ? 'text-[#EF4444]'
                              : safety.verdict === 'prudence'
                                ? 'text-[#F59E0B]'
                                : 'text-[#35D07F]'
                          }`}
                        >
                          {safety.verdict === 'incompatible'
                            ? tr('Incompatible', 'Incompatible')
                            : safety.verdict === 'prudence'
                              ? tr('Prudence', 'Caution')
                              : tr('Compatible', 'Compatible')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A1A1AA] truncate">
                      {[
                        primaryMuscle ? getLocalizedMuscle(primaryMuscle, lang) : '',
                        ex.materiel ? getLocalizedEquipment(ex.materiel, lang) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {filtered.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="min-h-[48px] px-6 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-sm font-bold text-[#B794F6] transition-colors tabular-nums"
              >
                {tr(
                  `Afficher ${Math.min(PAGE_SIZE, filtered.length - visibleCount)} exercices de plus (${filtered.length - visibleCount} restants)`,
                  `Show ${Math.min(PAGE_SIZE, filtered.length - visibleCount)} more exercises (${filtered.length - visibleCount} remaining)`,
                )}
              </button>
            </div>
          )}
        </>
      )}

      {selectedExercice && (
        <ExerciseDetailModal
          exercice={selectedExercice}
          programmes={activeProgrammes}
          profile={profile}
          onClose={() => setSelectedExercice(null)}
          onAddToProgramme={onAddExerciseToProgramme}
        />
      )}
    </div>
  );
}

function ExerciseDetailModal({
  exercice,
  programmes,
  profile,
  onClose,
  onAddToProgramme,
}: {
  exercice: ExerciceCatalogItem;
  programmes: Programme[];
  profile?: UserProfile;
  onClose: () => void;
  onAddToProgramme: (
    programmeId: number,
    exerciceId: number,
    nombreSeries: number,
    repetitionsMin: number,
    repetitionsMax: number,
  ) => void;
}) {
  const { lang, tr } = useI18n();
  const displayName = getLocalizedExerciseName(exercice, lang);
  const localizedInstructions = useMemo(
    () => getLocalizedExerciseInstructions(exercice, lang),
    [exercice, lang],
  );
  const [targetProgrammeId, setTargetProgrammeId] = useState<number>(
    programmes[0]?.id ?? 0,
  );
  const [series, setSeries] = useState(3);
  const [repsMin, setRepsMin] = useState(8);
  const [repsMax, setRepsMax] = useState(12);
  const [addedToId, setAddedToId] = useState<number | null>(null);
  const [cautionConfirmed, setCautionConfirmed] = useState(false);

  const selectedProgramme = programmes.find((p) => p.id === targetProgrammeId) ?? null;
  const alreadyInProgramme =
    selectedProgramme?.exercices.some((e) => e.exerciceId === exercice.id) ?? false;

  const limitations = profile?.limitations ?? [];
  const safetyReport = useMemo(
    () => assessExerciseSafety(exercice, limitations),
    [exercice, limitations],
  );
  const validatedCautionIds = useMemo(() => getValidatedCautionSet(profile), [profile]);
  const isIncompatible = safetyReport.verdict === 'incompatible';
  const needsExplicitCautionConfirm =
    safetyReport.verdict === 'prudence' &&
    !validatedCautionIds.has(exercice.id) &&
    !cautionConfirmed;

  const handleAdd = () => {
    if (
      !selectedProgramme ||
      alreadyInProgramme ||
      isIncompatible ||
      needsExplicitCautionConfirm
    ) {
      return;
    }
    onAddToProgramme(
      selectedProgramme.id,
      exercice.id,
      series,
      repsMin,
      Math.max(repsMin, repsMax),
    );
    setAddedToId(selectedProgramme.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={displayName}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#F5F5F7]">{displayName}</h2>
            <p className="text-xs text-[#A1A1AA] mt-1">
              {[
                exercice.categorie ? getLocalizedCategory(exercice.categorie, lang) : '',
                exercice.materiel ? getLocalizedEquipment(exercice.materiel, lang) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fermer la fiche', 'Close details')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Animated GIF */}
        <ExerciseMedia
          src={exercice.illustration}
          fallbackSrc={exercice.fallbackIllustration ?? exercice.previewImage}
          fallbackSources={exercice.illustrationFallbacks}
          alt={displayName}
          heightClass="h-64 sm:h-72"
        />

        {/* Muscles */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#A1A1AA]">
            {tr('Muscles sollicités', 'Target muscles')}
          </p>
          <div className="flex flex-wrap gap-2.5">
            {exercice.muscles.map((m) => (
              <MuscleTag
                key={`${m.muscle}-${m.role}`}
                muscle={m.muscle}
                role={m.role}
                size="lg"
              />
            ))}
          </div>
        </div>

        {/* Physical Limitation Safety Assessment */}
        {limitations.length > 0 && safetyReport.verdict !== 'compatible' && (
          <div
            className={`rounded-2xl border p-4 space-y-2 text-xs ${
              isIncompatible
                ? 'bg-[#EF4444]/12 border-[#EF4444]/50 text-[#FEE2E2]'
                : 'bg-[#F59E0B]/12 border-[#F59E0B]/50 text-[#FEF3C7]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {isIncompatible ? (
                <ShieldAlert className="h-4 w-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="font-bold">
                  {isIncompatible
                    ? tr(
                        'Incompatible avec tes limitations physiques déclarées',
                        'Incompatible with your declared physical limitations',
                      )
                    : tr(
                        'Prudence requise · validation explicite nécessaire',
                        'Caution advised · explicit confirmation required',
                      )}
                </p>
                <ul className="list-disc pl-4 space-y-0.5 opacity-95">
                  {safetyReport.reasons.map((r, i) => (
                    <li key={i}>{localizeServiceMessage(r, lang)}</li>
                  ))}
                </ul>
                {safetyReport.cautionAdvices.length > 0 && (
                  <p className="text-[#FCD34D]">
                    {safetyReport.cautionAdvices.map((a) => localizeServiceMessage(a, lang)).join(' ')}
                  </p>
                )}
                <p className="text-[11px] opacity-80 leading-relaxed">
                  {tr(
                    NON_MEDICAL_SAFETY_DISCLAIMER,
                    'Guidance only, not medical advice. Stop immediately if you feel pain and consult a qualified professional if needed.',
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Localized Instructions */}
        {localizedInstructions.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
            <h3 className="text-sm font-bold text-[#F5F5F7]">
              {tr("Instructions d'exécution", 'Execution instructions')}
            </h3>
            <ol className="space-y-2 text-sm text-[#F5F5F7]/90 leading-relaxed">
              {localizedInstructions.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span className="font-mono-nums text-xs font-bold text-[#B794F6] pt-1 shrink-0">
                    {String(index + 1).padStart(2, '0')}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Add to a Programme */}
        {programmes.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
            <h3 className="text-sm font-bold text-[#F5F5F7]">
              {tr('Ajouter à un programme', 'Add to a program')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="sm:col-span-2">
                <label htmlFor="target-prog" className="text-[11px] text-[#A1A1AA]">
                  {tr('Programme', 'Program')}
                </label>
                <select
                  id="target-prog"
                  value={targetProgrammeId}
                  onChange={(e) => {
                    setTargetProgrammeId(Number(e.target.value));
                    setAddedToId(null);
                  }}
                  className="mt-1 w-full min-h-[42px] rounded-xl bg-[#23232E] px-3 text-sm text-white"
                >
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nom}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cat-series" className="text-[11px] text-[#A1A1AA]">
                  {tr('Séries', 'Sets')}
                </label>
                <input
                  id="cat-series"
                  type="number"
                  min={1}
                  max={15}
                  value={series}
                  onChange={(e) =>
                    setSeries(Math.max(1, Math.min(15, Number(e.target.value) || 1)))
                  }
                  className="mt-1 w-full min-h-[42px] rounded-xl bg-[#23232E] px-3 text-sm text-white tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="cat-rmin" className="text-[11px] text-[#A1A1AA]">
                    Min
                  </label>
                  <input
                    id="cat-rmin"
                    type="number"
                    min={1}
                    max={100}
                    value={repsMin}
                    onChange={(e) =>
                      setRepsMin(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                    }
                    className="mt-1 w-full min-h-[42px] rounded-xl bg-[#23232E] px-2.5 text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="cat-rmax" className="text-[11px] text-[#A1A1AA]">
                    Max
                  </label>
                  <input
                    id="cat-rmax"
                    type="number"
                    min={1}
                    max={150}
                    value={repsMax}
                    onChange={(e) =>
                      setRepsMax(Math.max(1, Math.min(150, Number(e.target.value) || 1)))
                    }
                    className="mt-1 w-full min-h-[42px] rounded-xl bg-[#23232E] px-2.5 text-sm text-white tabular-nums"
                  />
                </div>
              </div>
            </div>

            {safetyReport.verdict === 'prudence' &&
              !validatedCautionIds.has(exercice.id) &&
              !isIncompatible &&
              !alreadyInProgramme && (
                <label className="flex items-start gap-2.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 p-3 text-xs text-[#FDE68A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cautionConfirmed}
                    onChange={(e) => setCautionConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#F59E0B] shrink-0"
                  />
                  <span>
                    {tr(
                      'Je confirme avoir lu l’avertissement de prudence et je valide explicitement l’ajout de cet exercice.',
                      'I confirm I have read the caution notice and explicitly approve adding this exercise.',
                    )}
                  </span>
                </label>
              )}

            <button
              type="button"
              disabled={alreadyInProgramme || isIncompatible || needsExplicitCautionConfirm}
              onClick={handleAdd}
              className={`w-full min-h-[48px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                addedToId === targetProgrammeId || alreadyInProgramme
                  ? 'bg-[#35D07F]/15 text-[#35D07F] cursor-default'
                  : isIncompatible || needsExplicitCautionConfirm
                    ? 'bg-[#23232E] text-[#A1A1AA] cursor-not-allowed'
                    : 'bg-[#8B5CF6] hover:bg-[#7C3AED] text-white'
              }`}
            >
              {addedToId === targetProgrammeId ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {tr(`Ajouté à ${selectedProgramme?.nom}`, `Added to ${selectedProgramme?.nom}`)}
                </>
              ) : alreadyInProgramme ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {tr(
                    `Déjà présent dans ${selectedProgramme?.nom}`,
                    `Already in ${selectedProgramme?.nom}`,
                  )}
                </>
              ) : isIncompatible ? (
                <>
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  {tr('Incompatible avec tes limitations', 'Incompatible with your limitations')}
                </>
              ) : needsExplicitCautionConfirm ? (
                <>
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  {tr('Validation explicite requise ci-dessus', 'Explicit confirmation required above')}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {tr('Ajouter au programme', 'Add to program')}
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
