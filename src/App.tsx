import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Dumbbell,
  History,
  Home,
  Settings,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { AccueilView } from './components/AccueilView';
import { CatchUpModal } from './components/CatchUpModal';
import { CatalogueView } from './components/CatalogueView';
import { DataSecurityModal } from './components/DataSecurityModal';
import { HistoriqueView } from './components/HistoriqueView';
import { OnboardingQuestionnaireModal } from './components/OnboardingQuestionnaireModal';
import { PreSeanceModal } from './components/PreSeanceModal';
import { ProgramGeneratorModal } from './components/ProgramGeneratorModal';
import { ProgrammeView } from './components/ProgrammeView';
import { ProgressionView } from './components/ProgressionView';
import { SallesModal } from './components/SallesModal';
import { SeanceView } from './components/SeanceView';
import {
  applyAdaptationProposal,
  generateAdaptationProposals,
  getIsoWeekKey,
  rejectAdaptationProposal,
} from './services/adaptationEngine';
import {
  applyCatchUpPlan,
  type ApplyCatchUpParams,
} from './services/catchUpPlanner';
import {
  getCurrentStorageStatus,
  publishStorageStatus,
  requestPersistentStorage,
  subscribeStorageStatus,
  type StorageStatusNotice,
} from './services/localPersistence';
import type { GeneratedProgrammeOption } from './services/programGenerator';
import {
  applyGeneratedProgrammeOption,
  computeSeanceElapsedSeconds,
  createDefaultUserProfile,
  generatePlanning,
  hasNonEmptyUserData,
  hydrateFromPrimaryStorage,
  loadDatabase,
  recordWorkoutDurationSample,
  resetDatabase,
  resetDurationLearning,
  resolveSeanceStartedAtMs,
  saveDatabase,
  startManualSeance,
  startScheduledSeance,
} from './services/storage';
import {
  buildInputsFromProgramme,
  buildInputsFromSeance,
  type AdaptedWorkoutPlan,
} from './services/workoutAdapter';
import type {
  AppTab,
  Programme,
  Salle,
  Seance,
  TransitionSettings,
  UserPreferences,
  UserProfile,
  WorkoutDatabase,
} from './types/workout';
import {
  I18nProvider,
  type AppLanguage,
  localizeServiceMessage,
  persistLanguageMirror,
  resolveInitialLanguage,
} from './i18n';

function loadInitialDbWithWeeklyCheck(): WorkoutDatabase {
  const loaded = loadDatabase();
  const weekKey = getIsoWeekKey();
  if (
    loaded.lastWeeklyReviewKey !== weekKey &&
    loaded.seances.some((s) => s.statut === 'terminee')
  ) {
    const proposals = generateAdaptationProposals(loaded);
    const nextDb: WorkoutDatabase = {
      ...loaded,
      adaptationProposals: proposals,
      lastWeeklyReviewKey: weekKey,
    };
    saveDatabase(nextDb);
    return nextDb;
  }
  return loaded;
}

export default function App() {
  const [db, setDb] = useState<WorkoutDatabase>(() => loadInitialDbWithWeeklyCheck());
  const [lang, setLang] = useState<AppLanguage>(() =>
    resolveInitialLanguage(db.preferences.langue),
  );
  const [storageNotice, setStorageNotice] = useState<StorageStatusNotice | null>(() =>
    getCurrentStorageStatus(),
  );
  const [activeTab, setActiveTab] = useState<AppTab>('accueil');
  const [activeSeanceId, setActiveSeanceId] = useState<number | null>(null);
  const [inspectedSeanceId, setInspectedSeanceId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [catalogueSallesOpen, setCatalogueSallesOpen] = useState(false);
  const [onboardingSallesState, setOnboardingSallesState] = useState<{
    startInCreateMode?: boolean;
  } | null>(null);
  const [questionnaireOpen, setQuestionnaireOpen] = useState(
    () =>
      !db.profile?.questionnaireComplete &&
      !db.profile?.questionnaireIgnore &&
      db.programmes.length === 0,
  );
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [catchUpState, setCatchUpState] = useState<{
    initialSeanceId?: number | null;
  } | null>(null);
  const [pendingStart, setPendingStart] = useState<
    | { kind: 'scheduled'; seance: Seance }
    | { kind: 'programme'; programme: Programme }
    | null
  >(null);

  useEffect(() => {
    const unsubscribe = subscribeStorageStatus(setStorageNotice);
    let mounted = true;
    void requestPersistentStorage();
    void hydrateFromPrimaryStorage(db).then((res) => {
      if (!mounted || !res.changed) return;
      const weekKey = getIsoWeekKey();
      let hydratedDb = res.db;
      if (
        hydratedDb.lastWeeklyReviewKey !== weekKey &&
        hydratedDb.seances.some((s) => s.statut === 'terminee')
      ) {
        hydratedDb = {
          ...hydratedDb,
          adaptationProposals: generateAdaptationProposals(hydratedDb),
          lastWeeklyReviewKey: weekKey,
        };
        saveDatabase(hydratedDb);
      }
      setDb(hydratedDb);
      setLang(resolveInitialLanguage(hydratedDb.preferences.langue));
      if (
        hasNonEmptyUserData(hydratedDb) ||
        hydratedDb.profile?.questionnaireComplete ||
        hydratedDb.profile?.questionnaireIgnore
      ) {
        setQuestionnaireOpen(false);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const activeSeance =
    activeSeanceId !== null ? db.seances.find((s) => s.id === activeSeanceId) ?? null : null;
  const inspectedSeance =
    inspectedSeanceId !== null
      ? db.seances.find((s) => s.id === inspectedSeanceId) ?? null
      : null;

  const commitDb = (nextDb: WorkoutDatabase) => {
    saveDatabase(nextDb);
    setDb(nextDb);
  };

  const handleChangeLanguage = (nextLang: AppLanguage) => {
    persistLanguageMirror(nextLang);
    setLang(nextLang);
    if (db.preferences.langue !== nextLang) {
      commitDb({
        ...db,
        preferences: {
          ...db.preferences,
          langue: nextLang,
        },
      });
    }
  };

  const handleStartScheduled = (seance: Seance) => {
    setPendingStart({ kind: 'scheduled', seance });
  };

  const handleStartManualProgramme = (programmeId: number) => {
    const programme = db.programmes.find((p) => p.id === programmeId);
    if (!programme) return;
    setPendingStart({ kind: 'programme', programme });
  };

  const handleConfirmPendingStart = (plan: AdaptedWorkoutPlan) => {
    if (!pendingStart) return;
    const res =
      pendingStart.kind === 'scheduled'
        ? startScheduledSeance(db, pendingStart.seance.id, plan)
        : startManualSeance(db, pendingStart.programme.id, plan);
    setDb(res.db);
    setPendingStart(null);
    setActiveSeanceId(res.seance.id);
  };

  const handleConfirmCatchUp = (params: ApplyCatchUpParams, startNow: boolean) => {
    const res = applyCatchUpPlan(db, params);
    commitDb(res.db);
    setCatchUpState(null);
    if (startNow) {
      setPendingStart({ kind: 'scheduled', seance: res.seance });
    }
  };

  const handleSaveTransitionToTarget = (
    settings: TransitionSettings,
    salleId: number | null,
  ) => {
    if (salleId !== null) {
      const nextSalles = (db.salles ?? []).map((s) =>
        s.id === salleId ? { ...s, tempsTransition: settings } : s,
      );
      commitDb({ ...db, salles: nextSalles });
    } else {
      commitDb({
        ...db,
        preferences: {
          ...db.preferences,
          tempsTransition: settings,
        },
      });
    }
  };

  const handleResumeSeance = (seance: Seance) => {
    if (
      seance.statut === 'en_cours' &&
      !(
        typeof seance.startedAtMs === 'number' &&
        Number.isFinite(seance.startedAtMs) &&
        seance.startedAtMs > 0
      )
    ) {
      const patched: Seance = {
        ...seance,
        startedAtMs: resolveSeanceStartedAtMs(seance),
      };
      commitDb({
        ...db,
        seances: db.seances.map((s) => (s.id === seance.id ? patched : s)),
      });
    }
    setActiveSeanceId(seance.id);
  };

  const handleUpdateActiveSeance = (updated: Seance) => {
    const nextDb: WorkoutDatabase = {
      ...db,
      seances: db.seances.map((s) => (s.id === updated.id ? updated : s)),
    };
    commitDb(nextDb);
  };

  const handleFinishAndCloseSeance = (updated: Seance) => {
    const cleanedUpdated: Seance = { ...updated };
    delete cleanedUpdated.restEndTimeMs;
    const nextSeances = db.seances.map((s) => (s.id === cleanedUpdated.id ? cleanedUpdated : s));
    const nextLearning = recordWorkoutDurationSample(db, cleanedUpdated);
    const intermediateDb: WorkoutDatabase = {
      ...db,
      seances: nextSeances,
      durationLearning: nextLearning,
    };
    const nextProposals = generateAdaptationProposals(intermediateDb);
    commitDb({
      ...intermediateDb,
      adaptationProposals: nextProposals,
      lastWeeklyReviewKey: getIsoWeekKey(),
    });
    setActiveSeanceId(null);
    setActiveTab('accueil');
  };

  const handleRefreshAnalysis = () => {
    const nextProposals = generateAdaptationProposals(db);
    commitDb({
      ...db,
      adaptationProposals: nextProposals,
      lastWeeklyReviewKey: getIsoWeekKey(),
    });
  };

  const handleAcceptProposal = (proposalId: string) => {
    setDb(applyAdaptationProposal(db, proposalId));
  };

  const handleRejectProposal = (proposalId: string) => {
    setDb(rejectAdaptationProposal(db, proposalId));
  };

  const handleSkipQuestionnaire = () => {
    const base = db.profile ?? createDefaultUserProfile();
    commitDb({
      ...db,
      profile: {
        ...base,
        questionnaireIgnore: true,
      },
    });
    setQuestionnaireOpen(false);
  };

  const handleSaveProfile = (profile: UserProfile, generateAfter: boolean) => {
    commitDb({
      ...db,
      profile,
      preferences: {
        ...db.preferences,
        objectifHebdo:
          db.preferences.objectifHebdo === 0
            ? profile.seancesParSemaine
            : db.preferences.objectifHebdo,
      },
    });
    setQuestionnaireOpen(false);
    if (generateAfter) {
      setGeneratorOpen(true);
    }
  };

  const handleSelectGeneratedOption = (
    option: GeneratedProgrammeOption,
    replaceActiveProgrammes: boolean,
  ) => {
    const nextDb = applyGeneratedProgrammeOption(db, option.days, {
      strategie: option.strategie,
      salleId: option.salleId,
      rationale: option.rationale,
      reposSec: option.reposSec,
      replaceActiveProgrammes,
    });
    setDb(nextDb);
    setGeneratorOpen(false);
    setActiveTab('programme');
  };

  const handleAbandonSeance = (seanceId: number) => {
    const nowMs = Date.now();
    const nextDb: WorkoutDatabase = {
      ...db,
      seances: db.seances.map((s) => {
        if (s.id !== seanceId || s.statut !== 'en_cours') return s;
        const resolvedDuree =
          s.dureeSecondes ??
          (typeof s.startedAtMs === 'number' &&
          Number.isFinite(s.startedAtMs) &&
          s.startedAtMs > 0
            ? computeSeanceElapsedSeconds(s.startedAtMs, nowMs)
            : undefined);
        const abandonedSeance: Seance = {
          ...s,
          statut: 'manquee',
          abandonnee: true,
          ...(resolvedDuree !== undefined ? { dureeSecondes: resolvedDuree } : {}),
        };
        delete abandonedSeance.restEndTimeMs;
        return abandonedSeance;
      }),
    };
    commitDb(nextDb);
    setActiveSeanceId(null);
  };

  const handleDeleteSeance = (seanceId: number) => {
    const nextDb: WorkoutDatabase = {
      ...db,
      seances: db.seances.filter((s) => s.id !== seanceId),
    };
    commitDb(nextDb);
    if (inspectedSeanceId === seanceId) {
      setInspectedSeanceId(null);
    }
  };

  const handleSaveProgramme = (programme: Programme, isNew: boolean) => {
    const nextProgrammes = isNew
      ? [...db.programmes, programme]
      : db.programmes.map((p) => (p.id === programme.id ? programme : p));

    const nextDb = generatePlanning(
      {
        ...db,
        nextIds: {
          ...db.nextIds,
          programme: Math.max(db.nextIds.programme, programme.id + 1),
        },
        programmes: nextProgrammes,
      },
      { syncUnstartedFutureSeancesForProgrammeIds: new Set([programme.id]) },
    );
    commitDb(nextDb);
  };

  const handleDeleteProgramme = (programmeId: number) => {
    const nextDb = generatePlanning({
      ...db,
      programmes: db.programmes.map((p) =>
        p.id === programmeId ? { ...p, actif: false } : p,
      ),
    });
    commitDb(nextDb);
  };

  const handleUpdatePreferences = (preferences: UserPreferences) => {
    if (preferences.langue && preferences.langue !== lang) {
      persistLanguageMirror(preferences.langue);
      setLang(preferences.langue);
    }
    commitDb({ ...db, preferences });
  };

  const handleSaveSalle = (salle: Salle, isNew: boolean) => {
    const existing = db.salles ?? [];
    const nextSalles = isNew
      ? [...existing, salle]
      : existing.map((s) => (s.id === salle.id ? salle : s));
    commitDb({ ...db, salles: nextSalles });
  };

  const handleDeleteSalle = (salleId: number) => {
    const nextSalles = (db.salles ?? []).filter((s) => s.id !== salleId);
    const nextProgrammes = db.programmes.map((p) =>
      p.salleId === salleId ? { ...p, salleId: null } : p,
    );
    commitDb({
      ...db,
      salles: nextSalles,
      programmes: nextProgrammes,
    });
  };

  const handleInspectSeance = (seance: Seance | null) => {
    if (!seance) {
      setInspectedSeanceId(null);
      return;
    }
    setActiveTab('historique');
    setInspectedSeanceId(seance.id);
  };

  const handleAddExerciseToProgramme = (
    programmeId: number,
    exerciceId: number,
    nombreSeries: number,
    repetitionsMin: number,
    repetitionsMax: number,
  ) => {
    const nextProgrammes = db.programmes.map((p) => {
      if (p.id !== programmeId) return p;
      if (p.exercices.some((e) => e.exerciceId === exerciceId)) return p;
      return {
        ...p,
        exercices: [
          ...p.exercices,
          {
            exerciceId,
            ordre: p.exercices.length + 1,
            nombreSeries,
            repetitionsMin,
            repetitionsMax,
          },
        ],
      };
    });
    commitDb(
      generatePlanning(
        { ...db, programmes: nextProgrammes },
        { syncUnstartedFutureSeancesForProgrammeIds: new Set([programmeId]) },
      ),
    );
  };

  const navLabels: Record<AppTab, string> =
    lang === 'en'
      ? {
          accueil: 'Home',
          programme: 'Programs',
          catalogue: 'Catalog',
          historique: 'History',
          progression: 'Progress',
        }
      : {
          accueil: 'Accueil',
          programme: 'Programme',
          catalogue: 'Catalogue',
          historique: 'Historique',
          progression: 'Progrès',
        };

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'accueil', label: navLabels.accueil, icon: Home },
    { id: 'programme', label: navLabels.programme, icon: Dumbbell },
    { id: 'catalogue', label: navLabels.catalogue, icon: BookOpen },
    { id: 'historique', label: navLabels.historique, icon: History },
    { id: 'progression', label: navLabels.progression, icon: TrendingUp },
  ];

  // Active workout fullscreen mode
  if (activeSeance) {
    return (
      <I18nProvider lang={lang} onChangeLanguage={handleChangeLanguage}>
        <div className="min-h-screen bg-[#0B0B0F] text-[#F5F5F7]">
          <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-12">
            <SeanceView
              key={activeSeance.id}
              db={db}
              seance={activeSeance}
              onUpdateSeance={handleUpdateActiveSeance}
              onFinishAndClose={handleFinishAndCloseSeance}
              onAbandon={handleAbandonSeance}
              onExitWithoutClosing={() => setActiveSeanceId(null)}
            />
          </main>
        </div>
      </I18nProvider>
    );
  }

  return (
    <I18nProvider lang={lang} onChangeLanguage={handleChangeLanguage}>
      <div className="min-h-screen bg-[#0B0B0F] text-[#F5F5F7] flex flex-col md:flex-row">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#17171F] border-r border-white/[0.08] p-5 justify-between">
          <div className="space-y-8">
            <div className="px-1.5 flex items-center gap-3">
              <div className="h-11 w-11 rounded-[13px] overflow-hidden shrink-0 shadow-[0_0_18px_rgba(168,85,247,0.32)] bg-[#010101]">
                <img
                  src={`${import.meta.env.BASE_URL}assets/aistudio/LogoV2_1bce4084.png`}
                  alt="Logo FAIT 2 SPEE"
                  className="h-full w-full object-cover scale-[1.12]"
                />
              </div>
              <div className="min-w-0">
                <span className="text-lg font-extrabold tracking-[0.06em] text-white whitespace-nowrap block leading-tight">
                  FAIT 2 SPEE
                </span>
                <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">
                  {lang === 'en' ? 'Local workout tracker' : 'Suivi musculation local'}
                </p>
              </div>
            </div>

            <nav aria-label={lang === 'en' ? 'Main navigation' : 'Navigation principale'} className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#35234F] text-white'
                      : 'text-[#A1A1AA] hover:text-white hover:bg-[#23232E]'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${isActive ? 'text-[#8B5CF6]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#F5F5F7] flex items-center gap-2.5 transition-colors"
          >
            <Settings className="h-4 w-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
            <span>{lang === 'en' ? 'Settings & Privacy' : 'Données & Confidentialité'}</span>
          </button>
          <div className="px-2 flex items-center gap-2 text-[11px] text-[#A1A1AA]">
            <ShieldCheck className="h-4 w-4 text-[#35D07F] shrink-0" aria-hidden="true" />
            <span>{lang === 'en' ? '100% offline storage' : 'Stockage 100 % hors-ligne'}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
          {storageNotice && (
            <div
              role="alert"
              className={`mb-5 rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 text-xs ${
                storageNotice.level === 'error'
                  ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#FEE2E2]'
                  : storageNotice.level === 'warning'
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FEF3C7]'
                    : 'bg-[#8B5CF6]/15 border-[#8B5CF6]/50 text-[#F5F5F7]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <p className="leading-relaxed">
                    {localizeServiceMessage(storageNotice.message, lang)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="font-bold underline hover:opacity-80"
                  >
                    {lang === 'en'
                      ? 'Open Backup & Recovery'
                      : 'Ouvrir Sauvegarde & Récupération'}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => publishStorageStatus(null)}
                aria-label={lang === 'en' ? 'Close storage alert' : 'Fermer l’alerte de stockage'}
                className="p-1 opacity-75 hover:opacity-100 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {activeTab === 'accueil' && (
            <AccueilView
              db={db}
              onStartScheduled={handleStartScheduled}
              onResumeActive={handleResumeSeance}
              onOpenPrograms={() => setActiveTab('programme')}
              onInspectSeance={handleInspectSeance}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenQuestionnaire={() => setQuestionnaireOpen(true)}
              onOpenGenerator={() => setGeneratorOpen(true)}
              onRefreshAnalysis={handleRefreshAnalysis}
              onAcceptProposal={handleAcceptProposal}
              onRejectProposal={handleRejectProposal}
              onOpenCatchUp={(seanceId) => setCatchUpState({ initialSeanceId: seanceId ?? null })}
            />
          )}

          {activeTab === 'programme' && (
            <ProgrammeView
              programmes={db.programmes}
              salles={db.salles ?? []}
              profile={db.profile}
              hasProfileComplete={Boolean(db.profile?.questionnaireComplete)}
              onStartProgramme={handleStartManualProgramme}
              onSaveProgramme={handleSaveProgramme}
              onDeleteProgramme={handleDeleteProgramme}
              onSaveSalle={handleSaveSalle}
              onDeleteSalle={handleDeleteSalle}
              onOpenQuestionnaire={() => setQuestionnaireOpen(true)}
              onOpenGenerator={() => setGeneratorOpen(true)}
            />
          )}

          {activeTab === 'catalogue' && (
            <CatalogueView
              programmes={db.programmes}
              salles={db.salles ?? []}
              profile={db.profile}
              onOpenSalles={() => setCatalogueSallesOpen(true)}
              onAddExerciseToProgramme={handleAddExerciseToProgramme}
            />
          )}

          {activeTab === 'historique' && (
            <HistoriqueView
              seances={db.seances}
              inspectedSeance={inspectedSeance}
              defaultRestSec={db.preferences.dureeReposDefaut}
              onInspectSeance={(s) => setInspectedSeanceId(s ? s.id : null)}
              onDeleteSeance={handleDeleteSeance}
              onResumeSeance={handleResumeSeance}
              onCatchUpSeance={(s) => setCatchUpState({ initialSeanceId: s.id })}
            />
          )}

          {activeTab === 'progression' && (
            <ProgressionView
              db={db}
              onRefreshAnalysis={handleRefreshAnalysis}
              onAcceptProposal={handleAcceptProposal}
              onRejectProposal={handleRejectProposal}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (< 15% height) */}
      <nav
        aria-label={lang === 'en' ? 'Mobile navigation' : 'Navigation mobile'}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#17171F]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="flex flex-col items-center justify-center gap-1 min-h-[48px] text-[10px] sm:text-[11px] font-medium transition-colors"
              >
                <span
                  className={`px-3 py-1 rounded-full transition-colors ${
                    isActive ? 'bg-[#35234F] text-[#B794F6]' : 'text-[#A1A1AA]'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                  className={`whitespace-nowrap ${
                    isActive ? 'text-white font-semibold' : 'text-[#A1A1AA]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {settingsOpen && (
        <DataSecurityModal
          db={db}
          onClose={() => setSettingsOpen(false)}
          onUpdatePreferences={handleUpdatePreferences}
          onOpenQuestionnaire={() => setQuestionnaireOpen(true)}
          onResetDurationLearning={() => setDb(resetDurationLearning(db))}
          onReplaceDatabase={(nextDb) => {
            setDb(nextDb);
            setLang(resolveInitialLanguage(nextDb.preferences.langue));
          }}
          onResetDatabase={() => {
            const resetDb = resetDatabase();
            setDb(resetDb);
            setLang(resolveInitialLanguage(resetDb.preferences.langue));
          }}
        />
      )}

      {questionnaireOpen && (
        <OnboardingQuestionnaireModal
          initialProfile={db.profile}
          salles={db.salles ?? []}
          defaultTransitionSettings={db.preferences.tempsTransition}
          allowSkip={!db.profile?.questionnaireComplete}
          onSkip={handleSkipQuestionnaire}
          onSaveProfile={handleSaveProfile}
          onOpenSalles={(startInCreateMode) =>
            setOnboardingSallesState({ startInCreateMode })
          }
          onSaveSalleTransition={handleSaveTransitionToTarget}
          onClose={() => setQuestionnaireOpen(false)}
        />
      )}

      {generatorOpen && (
        <ProgramGeneratorModal
          profile={db.profile ?? createDefaultUserProfile()}
          salles={db.salles ?? []}
          preferences={db.preferences}
          durationLearning={db.durationLearning}
          hasExistingActiveProgrammes={db.programmes.some((p) => p.actif)}
          onEditQuestionnaire={() => {
            setGeneratorOpen(false);
            setQuestionnaireOpen(true);
          }}
          onSelectProgrammeOption={handleSelectGeneratedOption}
          onClose={() => setGeneratorOpen(false)}
        />
      )}

      {onboardingSallesState && (
        <SallesModal
          salles={db.salles ?? []}
          onSaveSalle={handleSaveSalle}
          onDeleteSalle={handleDeleteSalle}
          startInCreateMode={onboardingSallesState.startInCreateMode}
          onClose={() => setOnboardingSallesState(null)}
        />
      )}

      {catalogueSallesOpen && (
        <SallesModal
          salles={db.salles ?? []}
          onSaveSalle={handleSaveSalle}
          onDeleteSalle={handleDeleteSalle}
          startInCreateMode={(db.salles ?? []).length === 0}
          onClose={() => setCatalogueSallesOpen(false)}
        />
      )}

      {pendingStart && (
        <PreSeanceModal
          title={
            pendingStart.kind === 'scheduled'
              ? pendingStart.seance.nomProgramme
              : pendingStart.programme.nom
          }
          inputs={
            pendingStart.kind === 'scheduled'
              ? buildInputsFromSeance(pendingStart.seance)
              : buildInputsFromProgramme(pendingStart.programme)
          }
          defaultRestSec={db.preferences.dureeReposDefaut}
          salles={db.salles ?? []}
          initialSalleId={
            pendingStart.kind === 'programme'
              ? pendingStart.programme.salleId ?? null
              : db.programmes.find((p) => p.id === pendingStart.seance.programmeId)?.salleId ??
                null
          }
          defaultTransitionSettings={db.preferences.tempsTransition}
          durationLearning={db.durationLearning}
          learningFactor={db.durationLearning?.facteurRythme ?? 1}
          learnedSessionsCount={db.durationLearning?.nbSeancesApprises ?? 0}
          limitations={db.profile?.limitations}
          exercicesCautionValides={db.profile?.validatedCautionExerciseIds}
          onSaveTransitionToTarget={handleSaveTransitionToTarget}
          onConfirmStart={handleConfirmPendingStart}
          onClose={() => setPendingStart(null)}
        />
      )}

      {catchUpState && (
        <CatchUpModal
          db={db}
          initialSeanceId={catchUpState.initialSeanceId}
          onConfirm={handleConfirmCatchUp}
          onClose={() => setCatchUpState(null)}
        />
      )}
    </div>
    </I18nProvider>
  );
}
