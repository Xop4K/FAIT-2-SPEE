import { Calendar, ChevronRight, Dumbbell, Play, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import type { Seance, WorkoutDatabase } from '../types/workout';
import { computeWeeklyAnalysis } from '../services/adaptationEngine';
import {
  computeHomeStats,
  computeSeanceVolume,
  formatReadableDate,
  getActiveInProgressSeance,
  getLatestCompletedOrAbandonedSeance,
  getNextScheduledSeance,
} from '../services/storage';
import { WeeklyReviewCard } from './WeeklyReviewCard';

interface AccueilViewProps {
  db: WorkoutDatabase;
  onStartScheduled: (seance: Seance) => void;
  onResumeActive: (seance: Seance) => void;
  onOpenPrograms: () => void;
  onInspectSeance: (seance: Seance) => void;
  onOpenSettings: () => void;
  onOpenQuestionnaire: () => void;
  onOpenGenerator: () => void;
  onRefreshAnalysis: () => void;
  onAcceptProposal: (id: string) => void;
  onRejectProposal: (id: string) => void;
}

export function AccueilView({
  db,
  onStartScheduled,
  onResumeActive,
  onOpenPrograms,
  onInspectSeance,
  onOpenSettings,
  onOpenQuestionnaire,
  onOpenGenerator,
  onRefreshAnalysis,
  onAcceptProposal,
  onRejectProposal,
}: AccueilViewProps) {
  const activeSeance = getActiveInProgressSeance(db);
  const nextSeance = getNextScheduledSeance(db);
  const latestSeance = getLatestCompletedOrAbandonedSeance(db);
  const stats = computeHomeStats(db);
  const weeklySummary = computeWeeklyAnalysis(db);
  const proposals = db.adaptationProposals ?? [];
  const hasWeeklyActivity =
    stats.terminees > 0 || proposals.some((p) => p.statut === 'en_attente');

  const nextTotalSeries = nextSeance
    ? nextSeance.exercices.reduce((acc, ex) => acc + ex.nombreSeries, 0)
    : 0;
  const weeklyGoal = db.preferences.objectifHebdo ?? 0;
  const weeklyRatio = weeklyGoal > 0 ? Math.min(1, stats.seancesSemaine / weeklyGoal) : 0;

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl overflow-hidden shrink-0 shadow-[0_0_22px_rgba(168,85,247,0.32)] bg-[#010101]">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/LogoV2_1bce4084.png`}
              alt="Logo FAIT 2 SPEE"
              className="h-full w-full object-cover scale-[1.12]"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[0.04em] text-[#F5F5F7] leading-tight">
              FAIT 2 SPEE
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#A1A1AA]">
              Tes perfs, tes séries, ta progression… en 2 Spee !
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Paramètres et sauvegarde"
          className="min-h-[44px] min-w-[44px] rounded-2xl bg-[#17171F] border border-white/[0.08] px-3.5 flex items-center gap-2 text-xs font-semibold text-[#F5F5F7] hover:bg-[#23232E] transition-colors shrink-0 whitespace-nowrap"
        >
          <Settings className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
          <span className="hidden sm:inline">Données & Réglages</span>
        </button>
      </div>

      {/* Active session resume banner (prevents lost progress if closed mid-workout) */}
      {activeSeance && (
        <div className="rounded-3xl bg-[#17171F] border border-[#8B5CF6]/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-[#B794F6]">
              Séance en cours détectée
            </p>
            <p className="mt-1 text-lg font-bold text-[#F5F5F7]">
              {activeSeance.nomProgramme}
            </p>
            <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
              {formatReadableDate(activeSeance.date)} ·{' '}
              {activeSeance.exercices.filter((e) => e.statut === 'termine').length} /{' '}
              {activeSeance.exercices.length} exercices terminés
              {activeSeance.adaptation
                ? ` · Adaptée (${activeSeance.adaptation.tempsDisponibleMin} min)`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResumeActive(activeSeance)}
            className="min-h-[48px] px-5 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            REPRENDRE LA SÉANCE
          </button>
        </div>
      )}

      {/* Main 2-column responsive layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Hero Next Workout + Weekly Progress */}
        <div className="lg:col-span-6 space-y-6">
          {/* Gradient Hero Card */}
          <div
            className="w-full rounded-[24px] p-5 sm:p-6 text-white"
            style={{
              background: 'linear-gradient(135deg, #8B5CF6 0%, #C026D3 100%)',
            }}
          >
            <p className="text-xs font-bold tracking-[0.08em] uppercase text-white/90">
              PROCHAINE SÉANCE
            </p>

            {nextSeance ? (
              <>
                <h2 className="mt-3 text-[28px] font-bold leading-tight">
                  {nextSeance.nomProgramme}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/90">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    {formatReadableDate(nextSeance.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {nextSeance.exercices.length} exercices · {nextTotalSeries} séries
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onStartScheduled(nextSeance)}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  COMMENCER MA SÉANCE
                </button>
              </>
            ) : db.programmes.some((p) => p.actif) ? (
              <>
                <h2 className="mt-3 text-2xl font-bold leading-tight">
                  Prêt pour ta séance ?
                </h2>
                <p className="mt-2 text-sm text-white/90">
                  Choisis un de tes programmes pour démarrer ton entraînement librement.
                </p>
                <button
                  type="button"
                  onClick={onOpenPrograms}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  CHOISIR UN PROGRAMME
                </button>
              </>
            ) : (
              <>
                <h2 className="mt-3 text-2xl font-bold leading-tight">
                  Bienvenue sur FAIT 2 SPEE
                </h2>
                <p className="mt-2 text-sm text-white/90">
                  Configure ta salle et crée ton premier programme pour commencer à suivre tes séances.
                </p>
                <button
                  type="button"
                  onClick={onOpenPrograms}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  CRÉER MON PROGRAMME
                </button>
              </>
            )}
          </div>

          {/* Weekly progression */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#F5F5F7]">PROGRESSION HEBDOMADAIRE</h2>
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
              >
                {weeklyGoal > 0 ? 'Modifier' : 'Définir un objectif'}
              </button>
            </div>
            <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 space-y-3.5">
              {weeklyGoal > 0 ? (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#F5F5F7] font-medium">Cette semaine</span>
                    <span className="text-[#B794F6] font-bold tabular-nums">
                      {Math.round(weeklyRatio * 100)}%
                    </span>
                  </div>
                  <div
                    className="w-full h-2.5 rounded-full bg-[#23232E] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={stats.seancesSemaine}
                    aria-valuemin={0}
                    aria-valuemax={weeklyGoal}
                  >
                    <div
                      className="h-full rounded-full bg-[#8B5CF6] transition-all duration-300"
                      style={{ width: `${weeklyRatio * 100}%` }}
                    />
                  </div>
                  <p className="text-sm text-[#A1A1AA] tabular-nums">
                    {stats.seancesSemaine} séance(s) terminée(s) sur {weeklyGoal}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#F5F5F7] font-medium">Cette semaine</span>
                    <span className="text-[#B794F6] font-bold tabular-nums">
                      {stats.seancesSemaine} séance{stats.seancesSemaine > 1 ? 's' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    Aucun objectif hebdomadaire défini pour le moment.
                  </p>
                </>
              )}
            </div>
          </section>

          {!db.profile?.questionnaireComplete ? (
            <div className="rounded-[24px] bg-[#17171F] border border-[#8B5CF6]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#B794F6] flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Programmes sur mesure
                </p>
                <p className="text-sm font-bold text-[#F5F5F7]">
                  Complète ton profil pour générer 3 programmes adaptés
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Selon ton niveau, tes objectifs, ta salle et ton temps réel d’installation.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenQuestionnaire}
                className="min-h-[44px] px-4 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Compléter mon profil
              </button>
            </div>
          ) : (
            <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-4.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#F5F5F7] truncate">
                  Profil sportif actif · {db.profile.seancesParSemaine} séance(s)/sem
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  Max {db.profile.dureeMaxSeanceMin} min ·{' '}
                  <button
                    type="button"
                    onClick={onOpenQuestionnaire}
                    className="text-[#B794F6] hover:text-white font-semibold"
                  >
                    Modifier mon profil
                  </button>
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenGenerator}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#35234F] hover:bg-[#432B63] text-xs font-bold text-[#B794F6] flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                3 propositions
              </button>
            </div>
          )}
        </div>

        {/* Right column: Statistics + Last Activity */}
        <div className="lg:col-span-6 space-y-6">
          <section className="space-y-3.5">
            <h2 className="text-lg font-bold text-[#F5F5F7]">MES STATISTIQUES</h2>
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="Terminées" value={String(stats.terminees)} color="#35D07F" />
              <StatCard label="Manquées" value={String(stats.manquees)} color="#EF4444" />
              <StatCard label="Planifiées" value={String(stats.planifiees)} color="#8B5CF6" />
              <StatCard label="Régularité" value={`${stats.regularite}%`} color="#C026D3" />
            </div>
          </section>

          {/* Dynamic Latest Activity (fixes hardcoded placeholder in original app) */}
          <section className="space-y-3.5">
            <h2 className="text-lg font-bold text-[#F5F5F7]">DERNIÈRE ACTIVITÉ</h2>
            {latestSeance ? (
              <button
                type="button"
                onClick={() => onInspectSeance(latestSeance)}
                className="w-full text-left rounded-[24px] bg-[#17171F] hover:bg-[#1D1D27] border border-white/[0.08] p-5 flex items-center gap-4 transition-colors"
              >
                <div
                  className="h-12 w-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: latestSeance.abandonnee
                      ? 'rgba(239, 68, 68, 0.15)'
                      : 'rgba(53, 208, 127, 0.15)',
                  }}
                >
                  <Dumbbell
                    className="h-6 w-6"
                    style={{
                      color: latestSeance.abandonnee ? '#EF4444' : '#35D07F',
                    }}
                    aria-hidden="true"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-base font-bold text-[#F5F5F7] truncate">
                      {latestSeance.nomProgramme}
                    </p>
                    <span
                      className="text-xs font-bold shrink-0"
                      style={{
                        color: latestSeance.abandonnee ? '#EF4444' : '#35D07F',
                      }}
                    >
                      {latestSeance.abandonnee ? 'Abandonnée' : 'Terminée'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
                    {formatReadableDate(latestSeance.date)} ·{' '}
                    {latestSeance.exercices.filter((e) => e.statut === 'termine').length}/
                    {latestSeance.exercices.length} ex. · {computeSeanceVolume(latestSeance)} kg ·{' '}
                    <span className={latestSeance.adaptation ? 'text-[#B794F6] font-semibold' : ''}>
                      {latestSeance.adaptation
                        ? `Adaptée (${latestSeance.adaptation.tempsDisponibleMin} min)`
                        : 'Complète'}
                    </span>
                  </p>
                </div>

                <ChevronRight className="h-5 w-5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 flex items-center gap-3.5">
                <Dumbbell className="h-7 w-7 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-[#F5F5F7]">Aucune séance enregistrée</p>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Lance ta prochaine séance pour suivre tes records et ton volume ici.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Weekly adaptive review & proposals */}
          {hasWeeklyActivity && (
            <WeeklyReviewCard
              summary={weeklySummary}
              proposals={proposals}
              onRefreshAnalysis={onRefreshAnalysis}
              onAcceptProposal={onAcceptProposal}
              onRejectProposal={onRejectProposal}
            />
          )}

          {/* Quiet local privacy reassurance */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full rounded-2xl bg-[#17171F] hover:bg-[#1C1C26] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="h-5 w-5 text-[#35D07F] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F5F5F7] truncate">
                  Données stockées localement & chiffrées par l’appareil
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  Exporter ou restaurer une sauvegarde JSON à tout moment
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5">
      <p className="text-[28px] font-bold leading-none tabular-nums" style={{ color }}>
        {value}
      </p>
      <p className="mt-2.5 text-[13px] text-[#A1A1AA]">{label}</p>
    </div>
  );
}
