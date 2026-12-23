import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Dumbbell,
  Edit3,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EXERCICES_BY_ID } from '../data/catalog';
import { assessExerciseSafety } from '../services/safetyFilter';
import type {
  Programme,
  ProgrammeExercice,
  Salle,
  UserProfile,
  WeekdayCode,
} from '../types/workout';
import { ExerciseMedia } from './ExerciseMedia';
import { ExercisePickerModal } from './ExercisePickerModal';
import { MuscleTag } from './MuscleTag';
import { SallesModal } from './SallesModal';
import { SimilarExerciseModal } from './SimilarExerciseModal';
import {
  getLocalizedEquipment,
  getLocalizedExerciseInstructions,
  getLocalizedExerciseName,
  getLocalizedWeekday,
  localizeServiceMessage,
  useI18n,
} from '../i18n';

interface ProgrammeViewProps {
  programmes: Programme[];
  salles: Salle[];
  profile?: UserProfile;
  hasProfileComplete: boolean;
  onStartProgramme: (programmeId: number) => void;
  onSaveProgramme: (programme: Programme, isNew: boolean) => void;
  onDeleteProgramme: (programmeId: number) => void;
  onSaveSalle: (salle: Salle, isNew: boolean) => void;
  onDeleteSalle: (salleId: number) => void;
  onOpenQuestionnaire: () => void;
  onOpenGenerator: () => void;
}

export function ProgrammeView({
  programmes,
  salles,
  profile,
  hasProfileComplete,
  onStartProgramme,
  onSaveProgramme,
  onDeleteProgramme,
  onSaveSalle,
  onDeleteSalle,
  onOpenQuestionnaire,
  onOpenGenerator,
}: ProgrammeViewProps) {
  const { lang, tr } = useI18n();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editingProgramme, setEditingProgramme] = useState<{
    programme: Programme;
    isNew: boolean;
  } | null>(null);
  const [sallesModalState, setSallesModalState] = useState<{
    startInCreateMode?: boolean;
  } | null>(null);

  const activeProgrammes = programmes.filter((p) => p.actif);
  const selectedProgramme = activeProgrammes.find((p) => p.id === selectedId) ?? null;
  const sallesById = new Map(salles.map((s) => [s.id, s]));

  const openNewProgrammeModal = () => {
    const nextId = Math.max(0, ...programmes.map((p) => p.id)) + 1;
    setEditingProgramme({
      isNew: true,
      programme: {
        id: nextId,
        nom: '',
        actif: true,
        salleId: null,
        exercices: [],
      },
    });
  };

  if (selectedProgramme) {
    const selectedSalle = selectedProgramme.salleId
      ? sallesById.get(selectedProgramme.salleId) ?? null
      : null;

    return (
      <>
        <ProgrammeDetail
          programme={selectedProgramme}
          salle={selectedSalle}
          salles={salles}
          profile={profile}
          onBack={() => setSelectedId(null)}
          onStart={() => onStartProgramme(selectedProgramme.id)}
          onOpenSalles={(startInCreateMode) =>
            setSallesModalState({ startInCreateMode })
          }
          onReplaceExercise={(oldId, newId) => {
            onSaveProgramme(
              {
                ...selectedProgramme,
                exercices: selectedProgramme.exercices.map((item) =>
                  item.exerciceId === oldId ? { ...item, exerciceId: newId } : item,
                ),
              },
              false,
            );
          }}
          onEdit={() =>
            setEditingProgramme({
              isNew: false,
              programme: {
                ...selectedProgramme,
                exercices: selectedProgramme.exercices.map((e) => ({ ...e })),
              },
            })
          }
        />
        {editingProgramme && (
          <ProgrammeEditorModal
            initial={editingProgramme.programme}
            isNew={editingProgramme.isNew}
            canDelete={!editingProgramme.isNew}
            salles={salles}
            profile={profile}
            onOpenSalles={(startInCreateMode) =>
              setSallesModalState({ startInCreateMode })
            }
            onClose={() => setEditingProgramme(null)}
            onSave={(updated) => {
              onSaveProgramme(updated, editingProgramme.isNew);
              setEditingProgramme(null);
            }}
            onDelete={(id) => {
              onDeleteProgramme(id);
              setEditingProgramme(null);
              setSelectedId(null);
            }}
          />
        )}
        {sallesModalState && (
          <SallesModal
            salles={salles}
            onSaveSalle={onSaveSalle}
            onDeleteSalle={onDeleteSalle}
            startInCreateMode={sallesModalState.startInCreateMode}
            onClose={() => setSallesModalState(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[#F5F5F7] leading-tight">
            {tr('MES PROGRAMMES', 'MY PROGRAMS')}
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            {tr(
              'Tes routines, tes objectifs, ta progression.',
              'Your routines, your goals, your progress.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={hasProfileComplete ? onOpenGenerator : onOpenQuestionnaire}
            className="min-h-[44px] px-3.5 rounded-2xl bg-[#35234F] border border-[#8B5CF6]/40 hover:bg-[#432B63] text-[#F5F5F7] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
            {hasProfileComplete
              ? tr('Générer 3 programmes', 'Generate 3 programs')
              : tr('Programme sur mesure', 'Custom program')}
          </button>

          <button
            type="button"
            onClick={() => setSallesModalState({})}
            className="min-h-[44px] px-3.5 rounded-2xl bg-[#17171F] border border-white/[0.08] hover:bg-[#23232E] text-[#F5F5F7] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Building2 className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
            {salles.length > 0
              ? tr(`Mes salles (${salles.length})`, `My gyms (${salles.length})`)
              : tr('Mes salles', 'My gyms')}
          </button>

          <button
            type="button"
            onClick={openNewProgrammeModal}
            className="min-h-[44px] px-4 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr('Nouveau programme', 'New program')}
          </button>
        </div>
      </div>

      {/* Summary card */}
      <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4.5 flex items-center gap-3.5">
        <Calendar className="h-7 w-7 text-[#8B5CF6] shrink-0" aria-hidden="true" />
        <p className="text-sm font-bold text-[#F5F5F7] tabular-nums">
          {tr(
            `${activeProgrammes.length} programme${activeProgrammes.length > 1 ? 's' : ''} disponible${activeProgrammes.length > 1 ? 's' : ''}`,
            `${activeProgrammes.length} available program${activeProgrammes.length !== 1 ? 's' : ''}`,
          )}
        </p>
      </div>

      {/* Empty state or Grid of programs */}
      {activeProgrammes.length === 0 ? (
        <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-10 text-center space-y-4">
          <Dumbbell className="h-12 w-12 text-[#8B5CF6] mx-auto" aria-hidden="true" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-[#F5F5F7]">
              {tr('Aucun programme pour le moment', 'No programs yet')}
            </h2>
            <p className="text-sm text-[#A1A1AA]">
              {tr(
                'Configure ta salle si tu veux filtrer selon ton matériel, puis crée ton premier programme depuis le catalogue.',
                'Set up your gym to filter by equipment, then build your first program from the catalog.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setSallesModalState({ startInCreateMode: salles.length === 0 })}
              className="min-h-[44px] px-4 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-sm font-semibold text-[#F5F5F7] inline-flex items-center gap-2 transition-colors"
            >
              <Building2 className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              {salles.length === 0
                ? tr('Créer une salle', 'Create a gym')
                : tr('Gérer mes salles', 'Manage my gyms')}
            </button>
            <button
              type="button"
              onClick={openNewProgrammeModal}
              className="min-h-[44px] px-5 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr('Créer un programme', 'Create a program')}
            </button>
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {activeProgrammes.map((programme) => {
          const totalSeries = programme.exercices.reduce((sum, e) => sum + e.nombreSeries, 0);
          const muscleSet = new Set<string>();
          for (const pe of programme.exercices) {
            const ex = EXERCICES_BY_ID.get(pe.exerciceId);
            if (!ex) continue;
            for (const m of ex.muscles) {
              muscleSet.add(m.muscle);
            }
          }
          const muscles = Array.from(muscleSet);
          const programmeSalle = programme.salleId ? sallesById.get(programme.salleId) : undefined;

          return (
            <div
              key={programme.id}
              className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setSelectedId(programme.id)}
                  className="w-full flex items-center gap-3.5 text-left group min-h-[48px]"
                >
                  <div className="h-12 w-12 rounded-[14px] bg-[#23232E] flex items-center justify-center shrink-0">
                    <Dumbbell className="h-6 w-6 text-[#8B5CF6]" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-xl font-bold text-[#F5F5F7] truncate group-hover:text-[#B794F6] transition-colors">
                      {programme.nom}
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums truncate">
                      {tr(
                        `${programme.exercices.length} exercices · ${totalSeries} séries prévues`,
                        `${programme.exercices.length} exercises · ${totalSeries} planned sets`,
                      )}
                      {programmeSalle ? ` · ${programmeSalle.nom}` : ''}
                      {programme.joursPlanifies && programme.joursPlanifies.length > 0
                        ? ` · ${programme.joursPlanifies.map((d) => getLocalizedWeekday(d, lang)).join(', ')}`
                        : ''}
                    </p>
                  </div>
                  <ChevronRight
                    className="h-5 w-5 text-white/55 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                    aria-hidden="true"
                  />
                </button>

                <div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-white/55 mb-2.5">
                    {tr('MUSCLES SOLLICITÉS', 'TARGET MUSCLES')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {muscles.map((muscle) => (
                      <MuscleTag key={muscle} muscle={muscle} size="sm" />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedId(programme.id)}
                  className="min-h-[48px] rounded-2xl border border-[#8B5CF6] text-[#B794F6] hover:bg-[#8B5CF6]/10 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                >
                  {tr('VOIR LE PROGRAMME', 'VIEW PROGRAM')}
                </button>
                <button
                  type="button"
                  onClick={() => onStartProgramme(programme.id)}
                  className="min-h-[48px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  {tr('DÉMARRER', 'START')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {editingProgramme && (
        <ProgrammeEditorModal
          initial={editingProgramme.programme}
          isNew={editingProgramme.isNew}
          canDelete={!editingProgramme.isNew}
          salles={salles}
          profile={profile}
          onOpenSalles={(startInCreateMode) =>
            setSallesModalState({ startInCreateMode })
          }
          onClose={() => setEditingProgramme(null)}
          onSave={(updated) => {
            onSaveProgramme(updated, editingProgramme.isNew);
            setEditingProgramme(null);
          }}
          onDelete={(id) => {
            onDeleteProgramme(id);
            setEditingProgramme(null);
          }}
        />
      )}

      {sallesModalState && (
        <SallesModal
          salles={salles}
          onSaveSalle={onSaveSalle}
          onDeleteSalle={onDeleteSalle}
          startInCreateMode={sallesModalState.startInCreateMode}
          onClose={() => setSallesModalState(null)}
        />
      )}
    </div>
  );
}

function ProgrammeDetail({
  programme,
  salle,
  salles,
  profile,
  onBack,
  onStart,
  onEdit,
  onReplaceExercise,
  onOpenSalles,
}: {
  programme: Programme;
  salle: Salle | null;
  salles: Salle[];
  profile?: UserProfile;
  onBack: () => void;
  onStart: () => void;
  onEdit: () => void;
  onReplaceExercise: (oldId: number, newId: number) => void;
  onOpenSalles: (startInCreateMode?: boolean) => void;
}) {
  const { lang, tr } = useI18n();
  const [expandedTipsId, setExpandedTipsId] = useState<number | null>(null);
  const [similarTargetId, setSimilarTargetId] = useState<number | null>(null);
  const [catalogPickerTargetId, setCatalogPickerTargetId] = useState<number | null>(null);
  const sorted = [...programme.exercices].sort((a, b) => a.ordre - b.ordre);
  const usedIds = new Set(programme.exercices.map((e) => e.exerciceId));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr('Retour aux programmes', 'Back to programs')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#17171F] border border-white/[0.08] flex items-center justify-center text-white hover:bg-[#23232E] transition-colors shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-[#F5F5F7] truncate">{programme.nom}</h1>
            <p className="text-sm text-[#A1A1AA] tabular-nums truncate">
              {tr(
                `${sorted.length} exercices au programme${salle ? ` · ${salle.nom}` : ''}`,
                `${sorted.length} exercises in program${salle ? ` · ${salle.nom}` : ''}`,
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onEdit}
          className="min-h-[44px] px-4 rounded-xl bg-[#17171F] border border-white/[0.08] hover:bg-[#23232E] text-sm font-semibold text-[#F5F5F7] flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Edit3 className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
          {tr('Modifier', 'Edit')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sorted.map((pe) => {
          const ex = EXERCICES_BY_ID.get(pe.exerciceId);
          if (!ex) return null;
          const displayName = getLocalizedExerciseName(ex, lang);
          const instructions = getLocalizedExerciseInstructions(ex, lang);
          const hasTips = instructions.length > 0;
          const tipsOpen = expandedTipsId === pe.exerciceId;

          return (
            <div
              key={`${pe.ordre}-${pe.exerciceId}`}
              className="rounded-[22px] bg-[#17171F] border border-white/[0.08] p-4 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-mono-nums text-[#A1A1AA]">
                    #{pe.ordre}
                  </span>
                  <h2 className="text-lg font-bold text-[#F5F5F7] leading-snug">{displayName}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSimilarTargetId(pe.exerciceId)}
                  className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#35234F] border border-white/[0.06] text-xs font-semibold text-[#B794F6] hover:text-white flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Remplacer', 'Replace')}
                </button>
              </div>

              <ExerciseMedia
                src={ex.illustration}
                fallbackSrc={ex.fallbackIllustration ?? ex.previewImage}
                fallbackSources={ex.illustrationFallbacks}
                alt={displayName}
                heightClass="h-48"
              />

              <div className="flex items-center gap-2 text-sm font-semibold text-white tabular-nums">
                <Repeat className="h-4 w-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                <span>
                  {tr(
                    `${pe.nombreSeries} séries · ${pe.repetitionsMin} à ${pe.repetitionsMax} répétitions`,
                    `${pe.nombreSeries} sets · ${pe.repetitionsMin} to ${pe.repetitionsMax} reps`,
                  )}
                </span>
              </div>

              {ex.materiel && (
                <p className="text-[13px] text-white/70">
                  {tr('Matériel :', 'Equipment:')} {getLocalizedEquipment(ex.materiel, lang)}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {ex.muscles.map((m) => (
                  <MuscleTag
                    key={m.muscle}
                    muscle={m.muscle}
                    role={m.role}
                    size="md"
                  />
                ))}
              </div>

              {profile &&
                profile.limitations.length > 0 &&
                (() => {
                  const safety = assessExerciseSafety(ex, profile.limitations);
                  if (safety.verdict === 'compatible') return null;
                  return (
                    <p
                      className={`text-xs flex items-start gap-1.5 ${
                        safety.verdict === 'incompatible'
                          ? 'text-[#FCA5A5]'
                          : 'text-[#FCD34D]'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{localizeServiceMessage(safety.summaryReason, lang)}</span>
                    </p>
                  );
                })()}

              {hasTips && (
                <div className="pt-1 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTipsId(tipsOpen ? null : pe.exerciceId)
                    }
                    className="w-full min-h-[38px] flex items-center justify-between text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
                  >
                    <span>{tr("Instructions d'exécution", 'Execution instructions')}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${tipsOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {tipsOpen && (
                    <ol className="mt-2 space-y-1.5 text-xs text-[#F5F5F7]/85 leading-relaxed">
                      {instructions.map((step, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="font-mono-nums text-[#B794F6] shrink-0">
                            {String(i + 1).padStart(2, '0')}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onStart}
        className="w-full min-h-[56px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors"
      >
        <Play className="h-5 w-5 fill-current" aria-hidden="true" />
        {tr('COMMENCER LA SÉANCE', 'START WORKOUT')}
      </button>

      {similarTargetId !== null && (
        <SimilarExerciseModal
          exerciseId={similarTargetId}
          salle={salle}
          excludeIds={usedIds}
          profile={profile}
          onClose={() => setSimilarTargetId(null)}
          onSelectReplacement={(chosen) => {
            onReplaceExercise(similarTargetId, chosen.id);
            setSimilarTargetId(null);
          }}
          onOpenFullCatalog={() => {
            const target = similarTargetId;
            setSimilarTargetId(null);
            setCatalogPickerTargetId(target);
          }}
        />
      )}

      {catalogPickerTargetId !== null && (
        <ExercisePickerModal
          selectedId={catalogPickerTargetId}
          excludedIds={usedIds}
          salles={salles}
          initialSalleId={programme.salleId ?? null}
          profile={profile}
          onOpenSalles={() => onOpenSalles(true)}
          onClose={() => setCatalogPickerTargetId(null)}
          onSelect={(chosen) => {
            onReplaceExercise(catalogPickerTargetId, chosen.id);
            setCatalogPickerTargetId(null);
          }}
        />
      )}
    </div>
  );
}

const EDITOR_WEEKDAYS: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function ProgrammeEditorModal({
  initial,
  isNew,
  canDelete,
  salles,
  profile,
  onOpenSalles,
  onClose,
  onSave,
  onDelete,
}: {
  initial: Programme;
  isNew: boolean;
  canDelete: boolean;
  salles: Salle[];
  profile?: UserProfile;
  onOpenSalles: (startInCreateMode?: boolean) => void;
  onClose: () => void;
  onSave: (p: Programme) => void;
  onDelete: (id: number) => void;
}) {
  const { lang, tr } = useI18n();
  const [nom, setNom] = useState(initial.nom);
  const [salleId, setSalleId] = useState<number | null>(initial.salleId ?? null);
  const [joursPlanifies, setJoursPlanifies] = useState<WeekdayCode[]>(
    initial.joursPlanifies ?? [],
  );
  const [exercices, setExercices] = useState<ProgrammeExercice[]>(initial.exercices);
  const [error, setError] = useState<string | null>(null);
  const [pickerState, setPickerState] = useState<{ mode: 'add' } | { mode: 'replace'; idx: number } | null>(null);

  const toggleEditorDay = (day: WeekdayCode) => {
    setJoursPlanifies((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : EDITOR_WEEKDAYS.filter((w) => w === day || prev.includes(w)),
    );
  };

  const usedIds = new Set(exercices.map((e) => e.exerciceId));
  const resolvedSalleId =
    salleId !== null && salles.some((s) => s.id === salleId) ? salleId : null;

  const handleAddExercise = () => {
    setPickerState({ mode: 'add' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nom.trim();
    if (!trimmed) {
      setError(tr('Donne un nom au programme.', 'Please give the program a name.'));
      return;
    }
    if (exercices.length === 0) {
      setError(tr('Ajoute au moins un exercice.', 'Add at least one exercise.'));
      return;
    }
    const seen = new Set<number>();
    for (const ex of exercices) {
      if (seen.has(ex.exerciceId)) {
        setError(
          tr(
            'Un même exercice ne peut pas apparaître deux fois dans le programme.',
            'The same exercise cannot appear twice in a program.',
          ),
        );
        return;
      }
      seen.add(ex.exerciceId);
    }

    onSave({
      ...initial,
      nom: trimmed,
      salleId: resolvedSalleId,
      joursPlanifies: joursPlanifies.length > 0 ? joursPlanifies : undefined,
      exercices: exercices.map((ex, idx) => ({
        ...ex,
        ordre: idx + 1,
        repetitionsMax: Math.max(ex.repetitionsMin, ex.repetitionsMax),
      })),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#F5F5F7]">
            {isNew
              ? tr('Nouveau programme', 'New program')
              : tr(`Modifier ${initial.nom}`, `Edit ${initial.nom}`)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Fermer', 'Close')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="prog-name" className="text-xs font-semibold text-[#A1A1AA]">
            {tr('Nom du programme', 'Program name')}
          </label>
          <input
            id="prog-name"
            type="text"
            maxLength={60}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder={tr('Ex : Full Body', 'e.g. Full Body')}
            className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-4 text-sm text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="prog-salle" className="text-xs font-semibold text-[#A1A1AA]">
              {tr('Salle (filtre matériel)', 'Gym (equipment filter)')}
            </label>
            <button
              type="button"
              onClick={() => onOpenSalles(salles.length === 0)}
              className="text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
            >
              {salles.length === 0
                ? tr('Créer une salle', 'Create a gym')
                : tr('Gérer mes salles', 'Manage my gyms')}
            </button>
          </div>
          <select
            id="prog-salle"
            value={resolvedSalleId ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              setSalleId(val ? Number(val) : null);
            }}
            className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-3.5 text-sm text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          >
            <option value="">{tr('Toutes les salles (tout matériel)', 'All gyms (all equipment)')}</option>
            {salles.map((s) => (
              <option key={s.id} value={s.id}>
                {tr(
                  `${s.nom} (${s.materiels.length} équipement${s.materiels.length > 1 ? 's' : ''})`,
                  `${s.nom} (${s.materiels.length} item${s.materiels.length !== 1 ? 's' : ''})`,
                )}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-[#A1A1AA] block">
            {tr(
              'Jours planifiés (optionnel, génère tes séances automatiquement)',
              'Scheduled days (optional, auto-generates your workouts)',
            )}
          </span>
          <div className="grid grid-cols-7 gap-1.5">
            {EDITOR_WEEKDAYS.map((day) => {
              const active = joursPlanifies.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleEditorDay(day)}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                    active
                      ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                      : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {getLocalizedWeekday(day, lang)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#A1A1AA]">
              {tr(`Exercices (${exercices.length})`, `Exercises (${exercices.length})`)}
            </span>
            <button
              type="button"
              onClick={handleAddExercise}
              className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#B794F6] flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr('Ajouter depuis le catalogue', 'Add from catalog')}
            </button>
          </div>

          <div className="space-y-2.5">
            {exercices.length === 0 ? (
              <div className="rounded-2xl bg-[#23232E]/70 p-6 text-center space-y-2.5">
                <p className="text-xs text-[#A1A1AA]">
                  {tr("Aucun exercice ajouté pour l'instant.", 'No exercises added yet.')}
                </p>
                <button
                  type="button"
                  onClick={handleAddExercise}
                  className="min-h-[40px] px-4 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Choisir dans le catalogue', 'Choose from catalog')}
                </button>
              </div>
            ) : (
              exercices.map((pe, idx) => {
                const cat = EXERCICES_BY_ID.get(pe.exerciceId);
                return (
                  <div
                    key={idx}
                    className="rounded-2xl bg-[#23232E] p-3.5 space-y-2.5"
                  >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPickerState({ mode: 'replace', idx })}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#17171F] hover:bg-[#1E1E28] px-3 text-left text-sm text-white flex items-center justify-between gap-2 min-w-0 transition-colors"
                    >
                      <span className="truncate">
                        {cat ? getLocalizedExerciseName(cat, lang) : tr(`Exercice #${pe.exerciceId}`, `Exercise #${pe.exerciceId}`)}
                      </span>
                      <Search className="h-3.5 w-3.5 text-[#B794F6] shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={tr("Retirer l'exercice", 'Remove exercise')}
                      onClick={() =>
                        setExercices((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-[#17171F] text-[#EF4444] flex items-center justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-[#A1A1AA]">
                    {tr('Séries', 'Sets')}
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={pe.nombreSeries}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(15, Number(e.target.value) || 1));
                        setExercices((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, nombreSeries: v } : item)),
                        );
                      }}
                      className="mt-1 w-full min-h-[38px] rounded-lg bg-[#17171F] px-2.5 text-sm text-white tabular-nums"
                    />
                  </label>
                  <label className="text-[11px] text-[#A1A1AA]">
                    {tr('Rép. min', 'Min reps')}
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={pe.repetitionsMin}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                        setExercices((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, repetitionsMin: v } : item)),
                        );
                      }}
                      className="mt-1 w-full min-h-[38px] rounded-lg bg-[#17171F] px-2.5 text-sm text-white tabular-nums"
                    />
                  </label>
                  <label className="text-[11px] text-[#A1A1AA]">
                    {tr('Rép. max', 'Max reps')}
                    <input
                      type="number"
                      min={1}
                      max={150}
                      value={pe.repetitionsMax}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(150, Number(e.target.value) || 1));
                        setExercices((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, repetitionsMax: v } : item)),
                        );
                      }}
                      className="mt-1 w-full min-h-[38px] rounded-lg bg-[#17171F] px-2.5 text-sm text-white tabular-nums"
                    />
                  </label>
                </div>
              </div>
                );
              })
            )}
          </div>
        </div>

        {error && <p className="text-xs font-medium text-[#EF4444]">{error}</p>}

        <div className="flex flex-wrap gap-2.5 pt-2">
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(initial.id)}
              className="min-h-[48px] px-4 rounded-2xl border border-[#EF4444]/40 text-[#EF4444] text-sm font-semibold"
            >
              {tr('Supprimer', 'Delete')}
            </button>
          )}
          <button
            type="submit"
            className="flex-1 min-h-[48px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold"
          >
            {tr('Enregistrer le programme', 'Save program')}
          </button>
        </div>
      </form>

      {pickerState && (
        <ExercisePickerModal
          selectedId={
            pickerState.mode === 'replace'
              ? exercices[pickerState.idx]?.exerciceId
              : undefined
          }
          excludedIds={usedIds}
          salles={salles}
          initialSalleId={resolvedSalleId}
          profile={profile}
          onOpenSalles={() => onOpenSalles(true)}
          onClose={() => setPickerState(null)}
          onSelect={(chosen) => {
            if (pickerState.mode === 'add') {
              setExercices((prev) => [
                ...prev,
                {
                  exerciceId: chosen.id,
                  ordre: prev.length + 1,
                  nombreSeries: 3,
                  repetitionsMin: 8,
                  repetitionsMax: 12,
                },
              ]);
            } else {
              const targetIdx = pickerState.idx;
              setExercices((prev) =>
                prev.map((item, i) =>
                  i === targetIdx ? { ...item, exerciceId: chosen.id } : item,
                ),
              );
            }
            setPickerState(null);
          }}
        />
      )}
    </div>
  );
}
