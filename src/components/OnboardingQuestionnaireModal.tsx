import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  Dumbbell,
  Heart,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  canPerformExerciseInSalle,
  EQUIPMENT_PREFERENCE_OPTIONS,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getExercisePreferenceCategory,
  getSalleEffectiveMateriels,
  normalizeSearchText,
} from '../data/catalog';
import { NON_MEDICAL_SAFETY_DISCLAIMER } from '../services/safetyFilter';
import { createDefaultUserProfile } from '../services/storage';
import {
  DEFAULT_TRANSITION_SETTINGS,
  formatDurationMinutes,
  formatSecondsCompact,
  TRANSITION_PRESETS,
} from '../services/workoutAdapter';
import type {
  EquipmentPreferenceCategory,
  FitnessGoal,
  FitnessLevel,
  OrganisationPreference,
  PhysicalLimitation,
  Salle,
  TransitionSettings,
  UserProfile,
  WeekdayCode,
} from '../types/workout';
import { TransitionEditor } from './TransitionEditor';

interface OnboardingQuestionnaireModalProps {
  initialProfile?: UserProfile;
  salles: Salle[];
  defaultTransitionSettings?: TransitionSettings;
  allowSkip?: boolean;
  onSkip?: () => void;
  onSaveProfile: (profile: UserProfile, generateAfter: boolean) => void;
  onOpenSalles: (startInCreateMode?: boolean) => void;
  onSaveSalleTransition: (settings: TransitionSettings, salleId: number | null) => void;
  onClose: () => void;
}

const TOTAL_STEPS = 5;

const STEP_META = [
  { id: 1, title: 'Ton profil', subtitle: 'Quelques repères pour calibrer le volume et la charge.' },
  { id: 2, title: 'Tes objectifs', subtitle: 'Choisis un ou plusieurs objectifs et ta priorité n°1.' },
  { id: 3, title: 'Tes disponibilités', subtitle: 'Fréquence hebdomadaire, jours libres et durée max.' },
  { id: 4, title: 'Ta salle & ton matériel', subtitle: 'Équipements disponibles et temps de préparation réel.' },
  { id: 5, title: 'Préférences & contraintes', subtitle: 'Matériel préféré, mouvements à éviter et limitations.' },
];

const LEVEL_OPTIONS: Array<{ value: FitnessLevel; label: string; desc: string }> = [
  { value: 'debutant', label: 'Débutant', desc: 'Apprentissage des mouvements, volume modéré' },
  { value: 'intermediaire', label: 'Intermédiaire', desc: 'Maîtrise technique, progression structurée' },
  { value: 'avance', label: 'Avancé', desc: 'Volume plus élevé et gestion fine de la fatigue' },
];

const EXPERIENCE_PRESETS: Array<{ months: number; label: string }> = [
  { months: 2, label: '< 3 mois' },
  { months: 8, label: '3–12 mois' },
  { months: 24, label: '1–3 ans' },
  { months: 48, label: '3+ ans' },
];

export const GOAL_META: Array<{ value: FitnessGoal; label: string; hint: string }> = [
  { value: 'prise_masse', label: 'Prise de masse musculaire', hint: 'Hypertrophie 6–10 reps (composés) · 10–14 (isolations)' },
  { value: 'force', label: 'Développement de la force', hint: 'Charges lourdes 3–6 reps (composés) · 6–10 (isolations), repos longs' },
  { value: 'perte_graisse', label: 'Perte de graisse', hint: 'Densité 10–15 reps, repos courts' },
  { value: 'remise_en_forme', label: 'Remise en forme', hint: 'Équilibre global 10–14 reps, progression douce' },
  { value: 'endurance', label: 'Endurance musculaire', hint: 'Séries longues 15–20 reps, repos courts' },
];

const PRIORITY_MUSCLES = [
  'Pectoraux',
  'Dos',
  'Épaules',
  'Bras',
  'Cuisses & Fessiers',
  'Abdominaux',
];

const WEEKDAYS: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const LIMITATIONS_META: Array<{ value: PhysicalLimitation; label: string; hint: string }> = [
  { value: 'epaules', label: 'Épaules sensibles', hint: 'Limite les développés nuque et élévations lourdes' },
  { value: 'bas_du_dos', label: 'Bas du dos', hint: 'Évite les soulevés axiaux lourds non guidés' },
  { value: 'genoux', label: 'Genoux sensibles', hint: 'Évite sauts et flexions profondes explosives' },
  { value: 'poignets_coudes', label: 'Poignets / Coudes', hint: 'Préfère haltères/poulies neutres à la barre droite' },
  { value: 'cervicales', label: 'Cervicales / Cou', hint: 'Évite shrugs lourds, ponts de cou et barre nuque' },
];

const ORG_OPTIONS: Array<{ value: OrganisationPreference; label: string; hint: string }> = [
  { value: 'equilibre', label: 'Équilibrée', hint: 'Ordre classique composés puis isolation' },
  { value: 'rapide', label: 'Efficace / Peu de transitions', hint: 'Regroupe le matériel similaire' },
  { value: 'intensif', label: 'Axée intensité', hint: 'Repos optimisés et densité de travail' },
];

export function OnboardingQuestionnaireModal({
  initialProfile,
  salles,
  defaultTransitionSettings,
  allowSkip = false,
  onSkip,
  onSaveProfile,
  onOpenSalles,
  onSaveSalleTransition,
  onClose,
}: OnboardingQuestionnaireModalProps) {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<UserProfile>(() =>
    initialProfile ? { ...initialProfile } : createDefaultUserProfile(),
  );
  const prevSallesLenRef = useRef(salles.length);

  // Step 4 transition preview/edit
  const selectedSalle = useMemo(
    () =>
      profile.sallePrefereeId !== null
        ? salles.find((s) => s.id === profile.sallePrefereeId) ?? null
        : null,
    [profile.sallePrefereeId, salles],
  );
  const [transitionDraft, setTransitionDraft] = useState<TransitionSettings>(() => {
    const s =
      initialProfile?.sallePrefereeId != null
        ? salles.find((item) => item.id === initialProfile.sallePrefereeId)
        : undefined;
    return (
      s?.tempsTransition ??
      defaultTransitionSettings ?? { ...DEFAULT_TRANSITION_SETTINGS }
    );
  });
  const [transitionsExpanded, setTransitionsExpanded] = useState(false);

  // Step 5 exercise & equipment preferences
  const [pickerTarget, setPickerTarget] = useState<'favoris' | 'evites' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [advancedExercisesExpanded, setAdvancedExercisesExpanded] = useState(() =>
    Boolean(
      (initialProfile?.exercicesFavorisIds?.length ?? 0) > 0 ||
        (initialProfile?.exercicesEvitesIds?.length ?? 0) > 0,
    ),
  );

  const handleSelectSalle = (salleId: number | null) => {
    setProfile((prev) => ({ ...prev, sallePrefereeId: salleId }));
    const s = salleId !== null ? salles.find((item) => item.id === salleId) : undefined;
    setTransitionDraft(
      s?.tempsTransition ?? defaultTransitionSettings ?? { ...DEFAULT_TRANSITION_SETTINGS },
    );
  };

  useEffect(() => {
    if (salles.length > prevSallesLenRef.current) {
      const newest = salles[salles.length - 1];
      if (newest && (step === 4 || profile.sallePrefereeId === null)) {
        handleSelectSalle(newest.id);
      }
    }
    prevSallesLenRef.current = salles.length;
  }, [salles, step, profile.sallePrefereeId]);

  const toggleGoal = (goal: FitnessGoal) => {
    setProfile((prev) => {
      const exists = prev.objectifs.includes(goal);
      if (exists && prev.objectifs.length === 1) {
        return prev; // Always keep at least 1 goal
      }
      const nextGoals = exists
        ? prev.objectifs.filter((g) => g !== goal)
        : [...prev.objectifs, goal];
      const nextPrincipal = nextGoals.includes(prev.objectifPrincipal)
        ? prev.objectifPrincipal
        : nextGoals[0];
      return {
        ...prev,
        objectifs: nextGoals,
        objectifPrincipal: nextPrincipal,
      };
    });
  };

  const toggleMusclePriority = (muscle: string) => {
    setProfile((prev) => {
      const exists = prev.prioritesMusculaires.includes(muscle);
      if (exists) {
        return {
          ...prev,
          prioritesMusculaires: prev.prioritesMusculaires.filter((m) => m !== muscle),
        };
      }
      if (prev.prioritesMusculaires.length >= 3) {
        return {
          ...prev,
          prioritesMusculaires: [...prev.prioritesMusculaires.slice(1), muscle],
        };
      }
      return {
        ...prev,
        prioritesMusculaires: [...prev.prioritesMusculaires, muscle],
      };
    });
  };

  const toggleDay = (day: WeekdayCode) => {
    setProfile((prev) => {
      const exists = prev.joursDisponibles.includes(day);
      const next = exists
        ? prev.joursDisponibles.filter((d) => d !== day)
        : WEEKDAYS.filter((w) => w === day || prev.joursDisponibles.includes(w));
      return { ...prev, joursDisponibles: next };
    });
  };

  const toggleLimitation = (lim: PhysicalLimitation) => {
    setProfile((prev) => {
      const exists = prev.limitations.includes(lim);
      return {
        ...prev,
        limitations: exists
          ? prev.limitations.filter((l) => l !== lim)
          : [...prev.limitations, lim],
      };
    });
  };

  const equipmentCategoryCounts = useMemo(() => {
    const counts = new Map<EquipmentPreferenceCategory, number>();
    const gymSet = selectedSalle
      ? new Set(getSalleEffectiveMateriels(selectedSalle))
      : null;
    for (const ex of EXERCICES_CATALOG) {
      if (ex.materiel === 'Rouleau') continue;
      if (gymSet && !canPerformExerciseInSalle(ex, gymSet)) continue;
      const cat = getExercisePreferenceCategory(ex);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return counts;
  }, [selectedSalle]);

  const toggleEquipmentPref = (
    catId: EquipmentPreferenceCategory,
    mode: 'preferes' | 'evites',
  ) => {
    setProfile((prev) => {
      const preferes = prev.materielsPreferes ?? [];
      const evites = prev.materielsEvites ?? [];
      if (mode === 'preferes') {
        const exists = preferes.includes(catId);
        return {
          ...prev,
          materielsPreferes: exists
            ? preferes.filter((c) => c !== catId)
            : [...preferes, catId],
          materielsEvites: evites.filter((c) => c !== catId),
        };
      }
      const exists = evites.includes(catId);
      return {
        ...prev,
        materielsEvites: exists
          ? evites.filter((c) => c !== catId)
          : [...evites, catId],
        materielsPreferes: preferes.filter((c) => c !== catId),
      };
    });
  };

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const gymSet = selectedSalle
      ? new Set(getSalleEffectiveMateriels(selectedSalle))
      : null;

    const filtered = EXERCICES_CATALOG.filter((ex) => {
      if (gymSet && !canPerformExerciseInSalle(ex, gymSet)) return false;
      if (!q) return true;
      return normalizeSearchText(ex.nom).includes(q);
    });
    return filtered.slice(0, 24);
  }, [searchQuery, selectedSalle]);

  const toggleExercisePref = (exId: number, mode: 'favoris' | 'evites') => {
    setProfile((prev) => {
      if (mode === 'favoris') {
        const exists = prev.exercicesFavorisIds.includes(exId);
        return {
          ...prev,
          exercicesFavorisIds: exists
            ? prev.exercicesFavorisIds.filter((id) => id !== exId)
            : [...prev.exercicesFavorisIds, exId],
          exercicesEvitesIds: prev.exercicesEvitesIds.filter((id) => id !== exId),
        };
      }
      const exists = prev.exercicesEvitesIds.includes(exId);
      return {
        ...prev,
        exercicesEvitesIds: exists
          ? prev.exercicesEvitesIds.filter((id) => id !== exId)
          : [...prev.exercicesEvitesIds, exId],
        exercicesFavorisIds: prev.exercicesFavorisIds.filter((id) => id !== exId),
      };
    });
  };

  const finalize = (generateAfter: boolean) => {
    onSaveSalleTransition(transitionDraft, selectedSalle ? selectedSalle.id : null);
    const completed: UserProfile = {
      ...profile,
      joursDisponibles:
        profile.joursDisponibles.length > 0
          ? profile.joursDisponibles
          : WEEKDAYS.slice(0, Math.min(7, profile.seancesParSemaine)),
      questionnaireComplete: true,
      questionnaireIgnore: false,
      updatedAt: new Date().toISOString(),
    };
    onSaveProfile(completed, generateAfter);
  };

  const meta = STEP_META[step - 1];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[93vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] overflow-hidden">
        {/* Progress strip */}
        <div className="px-5 sm:px-6 pt-4 sm:pt-6 pb-4 border-b border-white/[0.08] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[#8B5CF6]/15 flex items-center justify-center text-[#8B5CF6]">
                {step === 1 && <User className="h-4 w-4" aria-hidden="true" />}
                {step === 2 && <Sparkles className="h-4 w-4" aria-hidden="true" />}
                {step === 3 && <Calendar className="h-4 w-4" aria-hidden="true" />}
                {step === 4 && <Building2 className="h-4 w-4" aria-hidden="true" />}
                {step === 5 && <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
              </div>
              <div>
                <p className="text-[11px] font-bold tracking-wider uppercase text-[#B794F6] tabular-nums">
                  Étape {step} / {TOTAL_STEPS}
                </p>
                <h2 id="onboarding-title" className="text-lg font-bold text-[#F5F5F7]">
                  {meta.title}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {allowSkip && onSkip && (
                <button
                  type="button"
                  onClick={onSkip}
                  className="min-h-[40px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
                >
                  Passer
                </button>
              )}
              {!allowSkip && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] text-[#A1A1AA] hover:text-white flex items-center justify-center"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          <p className="text-xs text-[#A1A1AA]">{meta.subtitle}</p>

          <div className="grid grid-cols-5 gap-1.5">
            {STEP_META.map((s) => (
              <div
                key={s.id}
                className={`h-1.5 rounded-full transition-colors ${
                  s.id <= step ? 'bg-[#8B5CF6]' : 'bg-[#23232E]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {step === 1 && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-[#A1A1AA]">Âge</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={12}
                    max={100}
                    placeholder="Ex : 28"
                    value={profile.age ?? ''}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      setProfile((p) => ({ ...p, age: v }));
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-3 text-sm font-semibold text-white tabular-nums placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-[#A1A1AA]">Taille (cm)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={120}
                    max={235}
                    placeholder="Ex : 178"
                    value={profile.tailleCm ?? ''}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      setProfile((p) => ({ ...p, tailleCm: v }));
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-3 text-sm font-semibold text-white tabular-nums placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-[#A1A1AA]">Poids (kg)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={35}
                    max={250}
                    placeholder="Ex : 76"
                    value={profile.poidsKg ?? ''}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      setProfile((p) => ({ ...p, poidsKg: v }));
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-3 text-sm font-semibold text-white tabular-nums placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#A1A1AA] block">
                  Niveau sportif
                </span>
                <div className="space-y-2">
                  {LEVEL_OPTIONS.map((lvl) => {
                    const active = profile.niveau === lvl.value;
                    return (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() => setProfile((p) => ({ ...p, niveau: lvl.value }))}
                        className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2A2A37]'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold">{lvl.label}</p>
                          <p className="text-xs text-[#A1A1AA] mt-0.5">{lvl.desc}</p>
                        </div>
                        {active && <Check className="h-4 w-4 text-[#B794F6] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A1A1AA]">
                    Ancienneté en musculation
                  </span>
                  <span className="text-xs font-bold text-[#B794F6] tabular-nums">
                    {profile.ancienneteMois} mois
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {EXPERIENCE_PRESETS.map((exp) => {
                    const active =
                      (exp.months === 2 && profile.ancienneteMois < 3) ||
                      (exp.months === 8 &&
                        profile.ancienneteMois >= 3 &&
                        profile.ancienneteMois < 12) ||
                      (exp.months === 24 &&
                        profile.ancienneteMois >= 12 &&
                        profile.ancienneteMois < 36) ||
                      (exp.months === 48 && profile.ancienneteMois >= 36);
                    return (
                      <button
                        key={exp.months}
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({ ...p, ancienneteMois: exp.months }))
                        }
                        className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {exp.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-[#A1A1AA] block">
                  Objectifs sélectionnés (touche pour activer / désactiver)
                </span>
                <div className="space-y-2">
                  {GOAL_META.map((g) => {
                    const selected = profile.objectifs.includes(g.value);
                    const isPrimary = profile.objectifPrincipal === g.value;
                    return (
                      <div
                        key={g.value}
                        className={`rounded-2xl border p-3.5 transition-colors flex items-center justify-between gap-3 ${
                          selected
                            ? 'bg-[#23232E] border-[#8B5CF6]/70'
                            : 'bg-[#23232E]/50 border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleGoal(g.value)}
                          className="flex-1 text-left min-w-0"
                        >
                          <p className="text-sm font-bold text-white flex items-center gap-2">
                            <span>{g.label}</span>
                            {isPrimary && (
                              <span className="text-[11px] font-bold text-[#35D07F]">
                                · Priorité n°1
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#A1A1AA] mt-0.5">{g.hint}</p>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          {selected && !isPrimary && (
                            <button
                              type="button"
                              onClick={() =>
                                setProfile((p) => ({ ...p, objectifPrincipal: g.value }))
                              }
                              className="min-h-[34px] px-2.5 rounded-xl bg-[#35234F] hover:bg-[#442C66] text-[11px] font-bold text-[#B794F6] whitespace-nowrap"
                            >
                              Prioriser
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleGoal(g.value)}
                            aria-label={selected ? `Retirer ${g.label}` : `Ajouter ${g.label}`}
                            className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center border ${
                              selected
                                ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                                : 'bg-[#17171F] border-white/10 text-[#A1A1AA]'
                            }`}
                          >
                            {selected ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A1A1AA]">
                    Zones musculaires prioritaires (optionnel, max 3)
                  </span>
                  <span className="text-xs text-[#B794F6] font-semibold tabular-nums">
                    {profile.prioritesMusculaires.length}/3
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PRIORITY_MUSCLES.map((m) => {
                    const active = profile.prioritesMusculaires.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleMusclePriority(m)}
                        className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#A1A1AA] block">
                  Nombre de séances par semaine
                </span>
                <div className="grid grid-cols-7 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                    const active = profile.seancesParSemaine === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({ ...p, seancesParSemaine: n }))
                        }
                        className={`min-h-[46px] rounded-xl text-sm font-bold tabular-nums border transition-colors ${
                          active
                            ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2C2C3A]'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#A1A1AA]">
                    Jours disponibles
                  </span>
                  <span className="text-xs text-[#B794F6] tabular-nums">
                    {profile.joursDisponibles.length} jour(s) sélectionné(s)
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = profile.joursDisponibles.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`min-h-[46px] rounded-xl text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
                {profile.joursDisponibles.length > 0 &&
                  profile.joursDisponibles.length < profile.seancesParSemaine && (
                    <p className="text-xs text-[#F59E0B]">
                      Tu as coché {profile.joursDisponibles.length} jour(s) pour{' '}
                      {profile.seancesParSemaine} séances/semaine : la répartition complétera avec d’autres jours libres.
                    </p>
                  )}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A1A1AA]">
                    Durée maximale souhaitée par séance
                  </span>
                  <span className="text-sm font-bold text-[#35D07F] tabular-nums">
                    {formatDurationMinutes(profile.dureeMaxSeanceMin)}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[30, 45, 60, 75, 90, 120].map((mins) => {
                    const active = profile.dureeMaxSeanceMin === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({ ...p, dureeMaxSeanceMin: mins }))
                        }
                        className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums border transition-colors ${
                          active
                            ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2C2C3A]'
                        }`}
                      >
                        {formatDurationMinutes(mins)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#A1A1AA]">
                    Salle utilisée principalement
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSalles(salles.length === 0)}
                    className="text-xs font-bold text-[#B794F6] hover:text-white transition-colors"
                  >
                    {salles.length === 0 ? '+ Créer Ma salle' : 'Configurer équipements & matériel perso'}
                  </button>
                </div>

                <div className="space-y-2">
                  {salles.map((salle) => {
                    const active = profile.sallePrefereeId === salle.id;
                    const eqCount =
                      salle.materiels.length + (salle.materielsPersonnalises?.length ?? 0);
                    return (
                      <button
                        key={salle.id}
                        type="button"
                        onClick={() => handleSelectSalle(salle.id)}
                        className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2B2B37]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{salle.nom}</p>
                          <p className="text-xs text-[#A1A1AA] tabular-nums">
                            {eqCount} équipement{eqCount > 1 ? 's' : ''}
                            {(salle.materielsPersonnalises?.length ?? 0) > 0
                              ? ` · dont ${salle.materielsPersonnalises!.length} personnalisé(s)`
                              : ''}
                          </p>
                        </div>
                        {active && <Check className="h-4 w-4 text-[#B794F6] shrink-0" />}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handleSelectSalle(null)}
                    className={`w-full min-h-[50px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      profile.sallePrefereeId === null
                        ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                        : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold">Tout matériel (aucune restriction)</p>
                      <p className="text-xs opacity-80">Accès à tout le catalogue d’exercices</p>
                    </div>
                    {profile.sallePrefereeId === null && (
                      <Check className="h-4 w-4 text-[#B794F6] shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-[#23232E] overflow-hidden">
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-[#B794F6]" aria-hidden="true" />
                      <p className="text-xs font-bold text-white">
                        Temps d’installation & changement de matériel
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTransitionsExpanded((v) => !v)}
                      className="text-xs font-semibold text-[#B794F6] flex items-center gap-1"
                    >
                      <span>{transitionsExpanded ? 'Masquer' : 'Affiner'}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          transitionsExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                    Si tu installes tes poulies sur une barre ou changes des disques entre les exercices, choisis un profil adapté ou ajuste les durées ci-dessous.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {TRANSITION_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setTransitionDraft({ ...preset.settings })}
                        className="rounded-xl bg-[#17171F] hover:bg-[#2C2C3A] p-2.5 text-left transition-colors"
                      >
                        <p className="text-xs font-bold text-white">{preset.label}</p>
                        <p className="text-[11px] text-[#A1A1AA] mt-0.5 tabular-nums">
                          Poulie {formatSecondsCompact(preset.settings.pouliesSec)} · Barre{' '}
                          {formatSecondsCompact(preset.settings.barresSec)}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                {transitionsExpanded && (
                  <div className="px-4 pb-4 border-t border-white/[0.06] pt-3">
                    <TransitionEditor
                      value={transitionDraft}
                      onChange={setTransitionDraft}
                      compact
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#A1A1AA] block">
                  Organisation préférée des séances
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {ORG_OPTIONS.map((org) => {
                    const active = profile.organisationPreferee === org.value;
                    return (
                      <button
                        key={org.value}
                        type="button"
                        onClick={() =>
                          setProfile((p) => ({ ...p, organisationPreferee: org.value }))
                        }
                        className={`rounded-2xl p-3 border text-left transition-colors ${
                          active
                            ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2B2B37]'
                        }`}
                      >
                        <p className="text-xs font-bold">{org.label}</p>
                        <p className="text-[11px] text-[#A1A1AA] mt-0.5">{org.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#A1A1AA] block">
                  Limitations physiques ou articulations à ménager
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LIMITATIONS_META.map((lim) => {
                    const active = profile.limitations.includes(lim.value);
                    return (
                      <button
                        key={lim.value}
                        type="button"
                        onClick={() => toggleLimitation(lim.value)}
                        className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-white'
                            : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2C2C3A]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold">{lim.label}</p>
                          <p className="text-[11px] text-[#A1A1AA] truncate">{lim.hint}</p>
                        </div>
                        {active && <Check className="h-4 w-4 text-[#F59E0B] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                  {NON_MEDICAL_SAFETY_DISCLAIMER}
                </p>
              </div>

              {/* Préférences par type d'équipement */}
              <div className="space-y-2">
                <div>
                  <span className="text-xs font-semibold text-[#A1A1AA] block">
                    Types d’équipement préférés ou à éviter
                  </span>
                  <p className="text-[11px] text-[#A1A1AA]/85 mt-0.5">
                    Plus simple que de choisir exercice par exercice : indique ce que tu aimes utiliser ou ce que tu préfères laisser de côté.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {EQUIPMENT_PREFERENCE_OPTIONS.map((opt) => {
                    const count = equipmentCategoryCounts.get(opt.id) ?? 0;
                    const isPref = (profile.materielsPreferes ?? []).includes(opt.id);
                    const isAvoid = (profile.materielsEvites ?? []).includes(opt.id);
                    if (count === 0 && !isPref && !isAvoid) return null;
                    return (
                      <div
                        key={opt.id}
                        className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                          isPref
                            ? 'bg-[#35D07F]/10 border-[#35D07F]/70'
                            : isAvoid
                              ? 'bg-[#EF4444]/10 border-[#EF4444]/70'
                              : 'bg-[#23232E] border-transparent'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{opt.label}</p>
                          <p className="text-[11px] text-[#A1A1AA] truncate">
                            {opt.hint} · {count} ex.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleEquipmentPref(opt.id, 'preferes')}
                            aria-pressed={isPref}
                            title={`Préférer : ${opt.label}`}
                            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors ${
                              isPref
                                ? 'bg-[#35D07F] text-[#0E1311]'
                                : 'bg-[#17171F] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            <Heart className="h-3 w-3" aria-hidden="true" />
                            <span className="hidden sm:inline">Préféré</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleEquipmentPref(opt.id, 'evites')}
                            aria-pressed={isAvoid}
                            title={`Éviter : ${opt.label}`}
                            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors ${
                              isAvoid
                                ? 'bg-[#EF4444] text-white'
                                : 'bg-[#17171F] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            <Ban className="h-3 w-3" aria-hidden="true" />
                            <span className="hidden sm:inline">Éviter</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Affinage avancé par exercice précis (replié par défaut) */}
              <div className="rounded-2xl bg-[#23232E] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAdvancedExercisesExpanded((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      Exercices précis (optionnel · avancé)
                    </p>
                    <p className="text-[11px] text-[#A1A1AA] truncate">
                      {profile.exercicesFavorisIds.length > 0 || profile.exercicesEvitesIds.length > 0
                        ? `${profile.exercicesFavorisIds.length} favori(s) · ${profile.exercicesEvitesIds.length} à éviter`
                        : 'Pour les habitués : cibler ou exclure un mouvement précis'}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-[#B794F6] shrink-0 transition-transform ${
                      advancedExercisesExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {advancedExercisesExpanded && (
                  <div className="px-4 pb-4 pt-1 space-y-3 border-t border-white/[0.06]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="rounded-xl bg-[#17171F] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#35D07F] flex items-center gap-1.5">
                            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                            Exercices préférés ({profile.exercicesFavorisIds.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPickerTarget(pickerTarget === 'favoris' ? null : 'favoris');
                              setSearchQuery('');
                            }}
                            className="text-[11px] font-bold text-[#B794F6] hover:text-white"
                          >
                            {pickerTarget === 'favoris' ? 'Fermer' : '+ Ajouter'}
                          </button>
                        </div>
                        {profile.exercicesFavorisIds.length === 0 ? (
                          <p className="text-[11px] text-[#A1A1AA]">
                            Priorisés dans tes futurs programmes.
                          </p>
                        ) : (
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {profile.exercicesFavorisIds.map((id) => {
                              const ex = EXERCICES_BY_ID.get(id);
                              if (!ex) return null;
                              return (
                                <div
                                  key={id}
                                  className="flex items-center justify-between gap-2 text-xs text-white bg-[#23232E] rounded-lg px-2.5 py-1.5"
                                >
                                  <span className="truncate">{ex.nom}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleExercisePref(id, 'favoris')}
                                    aria-label={`Retirer ${ex.nom}`}
                                    className="text-[#A1A1AA] hover:text-[#EF4444]"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-[#17171F] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#EF4444] flex items-center gap-1.5">
                            <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
                            Exercices à éviter ({profile.exercicesEvitesIds.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPickerTarget(pickerTarget === 'evites' ? null : 'evites');
                              setSearchQuery('');
                            }}
                            className="text-[11px] font-bold text-[#B794F6] hover:text-white"
                          >
                            {pickerTarget === 'evites' ? 'Fermer' : '+ Ajouter'}
                          </button>
                        </div>
                        {profile.exercicesEvitesIds.length === 0 ? (
                          <p className="text-[11px] text-[#A1A1AA]">
                            Exclus automatiquement des propositions.
                          </p>
                        ) : (
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {profile.exercicesEvitesIds.map((id) => {
                              const ex = EXERCICES_BY_ID.get(id);
                              if (!ex) return null;
                              return (
                                <div
                                  key={id}
                                  className="flex items-center justify-between gap-2 text-xs text-white bg-[#23232E] rounded-lg px-2.5 py-1.5"
                                >
                                  <span className="truncate">{ex.nom}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleExercisePref(id, 'evites')}
                                    aria-label={`Retirer ${ex.nom}`}
                                    className="text-[#A1A1AA] hover:text-white"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {pickerTarget && (
                      <div className="rounded-xl bg-[#17171F] border border-[#8B5CF6]/40 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {pickerTarget === 'favoris'
                              ? 'Choisir des exercices préférés'
                              : 'Choisir des exercices à éviter'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPickerTarget(null)}
                            className="text-xs text-[#A1A1AA] hover:text-white"
                          >
                            Terminer
                          </button>
                        </div>
                        <div className="relative">
                          <Search className="h-4 w-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Rechercher un exercice du catalogue..."
                            className="w-full min-h-[40px] rounded-xl bg-[#23232E] pl-9 pr-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                          />
                        </div>
                        <div className="max-h-44 overflow-y-auto divide-y divide-white/[0.06]">
                          {searchResults.map((ex) => {
                            const isChosen =
                              pickerTarget === 'favoris'
                                ? profile.exercicesFavorisIds.includes(ex.id)
                                : profile.exercicesEvitesIds.includes(ex.id);
                            return (
                              <button
                                key={ex.id}
                                type="button"
                                onClick={() => toggleExercisePref(ex.id, pickerTarget)}
                                className="w-full py-2 px-2 flex items-center justify-between gap-2 text-left hover:bg-[#23232E]/70 rounded-lg transition-colors"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {ex.nom}
                                  </p>
                                  <p className="text-[11px] text-[#A1A1AA] truncate">
                                    {ex.categorie} · {ex.materiel}
                                  </p>
                                </div>
                                <span
                                  className={`text-xs font-bold shrink-0 ${
                                    isChosen ? 'text-[#35D07F]' : 'text-[#B794F6]'
                                  }`}
                                >
                                  {isChosen ? 'Sélectionné' : 'Choisir'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#17171F] flex items-center justify-between gap-2.5 shrink-0">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="min-h-[48px] px-4 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Précédent
            </button>
          ) : (
            <div />
          )}

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
              className="min-h-[48px] px-6 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center gap-2 transition-colors"
            >
              <span>Suivant</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {initialProfile?.questionnaireComplete && (
                <button
                  type="button"
                  onClick={() => finalize(false)}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-white text-xs font-bold"
                >
                  Enregistrer
                </button>
              )}
              <button
                type="button"
                onClick={() => finalize(true)}
                className="min-h-[48px] px-5 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Générer mes 3 programmes
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
