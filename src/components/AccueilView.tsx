import {
  Calendar,
  CalendarClock,
  ChevronRight,
  Dumbbell,
  Play,
  Settings,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Seance, WorkoutDatabase } from '../types/workout';
import { computeWeeklyAnalysis } from '../services/adaptationEngine';
import { getMissedCatchUpCandidates } from '../services/catchUpPlanner';
import {
  computeHomeStats,
  computeSeanceVolume,
  getActiveInProgressSeance,
  getLatestCompletedOrAbandonedSeance,
  getNextScheduledSeance,
} from '../services/storage';
import { formatDateLocalized, useI18n } from '../i18n';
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
  onOpenCatchUp?: (seanceId?: number) => void;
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
  onOpenCatchUp,
}: AccueilViewProps) {
  const { lang, tr } = useI18n();
  const activeSeance = getActiveInProgressSeance(db);
  const nextSeance = getNextScheduledSeance(db);
  const latestSeance = getLatestCompletedOrAbandonedSeance(db);
  const catchUpCandidates = getMissedCatchUpCandidates(db);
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
              {tr(
                'Tes perfs, tes séries, ta progression… en 2 Spee !',
                'Your lifts, your sets, your progress… in a flash!',
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={tr('Paramètres et sauvegarde', 'Settings and backup')}
          className="min-h-[44px] min-w-[44px] rounded-2xl bg-[#17171F] border border-white/[0.08] px-3.5 flex items-center gap-2 text-xs font-semibold text-[#F5F5F7] hover:bg-[#23232E] transition-colors shrink-0 whitespace-nowrap"
        >
          <Settings className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
          <span className="hidden sm:inline">{tr('Données & Réglages', 'Data & Settings')}</span>
        </button>
      </div>

      {/* Active session resume banner (prevents lost progress if closed mid-workout) */}
      {activeSeance && (
        <div className="rounded-3xl bg-[#17171F] border border-[#8B5CF6]/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-wider uppercase text-[#B794F6]">
              {tr('Séance en cours détectée', 'Workout in progress')}
            </p>
            <p className="mt-1 text-lg font-bold text-[#F5F5F7]">
              {activeSeance.nomProgramme}
            </p>
            <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
              {formatDateLocalized(activeSeance.date, lang)} ·{' '}
              {activeSeance.exercices.filter((e) => e.statut === 'termine').length} /{' '}
              {activeSeance.exercices.length} {tr('exercices terminés', 'exercises done')}
              {activeSeance.adaptation
                ? ` · ${tr('Adaptée', 'Adapted')} (${activeSeance.adaptation.tempsDisponibleMin} min)`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResumeActive(activeSeance)}
            className="min-h-[48px] px-5 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            {tr('REPRENDRE LA SÉANCE', 'RESUME WORKOUT')}
          </button>
        </div>
      )}

      {/* Missed workout catch-up prompt (eligible non-abandoned missed sessions only) */}
      {catchUpCandidates.length > 0 && onOpenCatchUp && (
        <div className="rounded-3xl bg-[#17171F] border border-[#F59E0B]/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#F59E0B]/15 flex items-center justify-center shrink-0">
              <CalendarClock className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
                {tr(
                  `${catchUpCandidates.length} séance${catchUpCandidates.length > 1 ? 's' : ''} manquée${catchUpCandidates.length > 1 ? 's' : ''} à rattraper`,
                  `${catchUpCandidates.length} missed workout${catchUpCandidates.length > 1 ? 's' : ''} to catch up`,
                )}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#F5F5F7] truncate">
                {catchUpCandidates[0].nomProgramme}{' '}
                <span className="text-xs font-normal text-[#A1A1AA] tabular-nums">
                  · {formatDateLocalized(catchUpCandidates[0].dateInitialePrevue ?? catchUpCandidates[0].date, lang)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenCatchUp(catchUpCandidates[0].id)}
            className="min-h-[44px] px-4 rounded-2xl bg-[#23232E] hover:bg-[#35234F] border border-[#F59E0B]/40 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarClock className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
            {tr('Rattraper', 'Catch up')}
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
              {tr('PROCHAINE SÉANCE', 'NEXT WORKOUT')}
            </p>

            {nextSeance ? (
              <>
                <h2 className="mt-3 text-[28px] font-bold leading-tight">
                  {nextSeance.nomProgramme}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/90">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    {formatDateLocalized(nextSeance.date, lang)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {nextSeance.exercices.length} {tr('exercices', 'exercises')} · {nextTotalSeries}{' '}
                    {tr('séries', 'sets')}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onStartScheduled(nextSeance)}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  {tr('COMMENCER MA SÉANCE', 'START WORKOUT')}
                </button>
              </>
            ) : db.programmes.some((p) => p.actif) ? (
              <>
                <h2 className="mt-3 text-2xl font-bold leading-tight">
                  {tr('Prêt pour ta séance ?', 'Ready to train?')}
                </h2>
                <p className="mt-2 text-sm text-white/90">
                  {tr(
                    'Choisis un de tes programmes pour démarrer ton entraînement librement.',
                    'Choose one of your programs to start training anytime.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={onOpenPrograms}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  {tr('CHOISIR UN PROGRAMME', 'CHOOSE A PROGRAM')}
                </button>
              </>
            ) : (
              <>
                <h2 className="mt-3 text-2xl font-bold leading-tight">
                  {tr('Bienvenue sur FAIT 2 SPEE', 'Welcome to FAIT 2 SPEE')}
                </h2>
                <p className="mt-2 text-sm text-white/90">
                  {tr(
                    'Configure ta salle et crée ton premier programme pour commencer à suivre tes séances.',
                    'Set up your gym and create your first program to start tracking workouts.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={onOpenPrograms}
                  className="mt-6 w-full min-h-[52px] rounded-2xl bg-white text-[#8B5CF6] hover:bg-white/95 font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  {tr('CRÉER MON PROGRAMME', 'CREATE MY PROGRAM')}
                </button>
              </>
            )}
          </div>

          {/* Weekly progression */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#F5F5F7]">
                {tr('PROGRESSION HEBDOMADAIRE', 'WEEKLY PROGRESS')}
              </h2>
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
              >
                {weeklyGoal > 0 ? tr('Modifier', 'Edit') : tr('Définir un objectif', 'Set a goal')}
              </button>
            </div>
            <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 space-y-3.5">
              {weeklyGoal > 0 ? (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#F5F5F7] font-medium">
                      {tr('Cette semaine', 'This week')}
                    </span>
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
                    {tr(
                      `${stats.seancesSemaine} séance(s) terminée(s) sur ${weeklyGoal}`,
                      `${stats.seancesSemaine} session(s) completed out of ${weeklyGoal}`,
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#F5F5F7] font-medium">
                      {tr('Cette semaine', 'This week')}
                    </span>
                    <span className="text-[#B794F6] font-bold tabular-nums">
                      {stats.seancesSemaine}{' '}
                      {stats.seancesSemaine > 1 ? tr('séances', 'sessions') : tr('séance', 'session')}
                    </span>
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    {tr(
                      'Aucun objectif hebdomadaire défini pour le moment.',
                      'No weekly goal set yet.',
                    )}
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
                  {tr('Programmes sur mesure', 'Custom programs')}
                </p>
                <p className="text-sm font-bold text-[#F5F5F7]">
                  {tr(
                    'Complète ton profil pour générer 3 programmes adaptés',
                    'Complete your profile to generate 3 tailored programs',
                  )}
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  {tr(
                    'Selon ton niveau, tes objectifs, ta salle et ton temps réel d’installation.',
                    'Based on your level, goals, gym equipment, and setup times.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenQuestionnaire}
                className="min-h-[44px] px-4 rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                {tr('Compléter mon profil', 'Complete profile')}
              </button>
            </div>
          ) : (
            <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-4.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#F5F5F7] truncate">
                  {tr(
                    `Profil sportif actif · ${db.profile.seancesParSemaine} séance(s)/sem`,
                    `Active profile · ${db.profile.seancesParSemaine} session(s)/wk`,
                  )}
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  Max {db.profile.dureeMaxSeanceMin} min ·{' '}
                  <button
                    type="button"
                    onClick={onOpenQuestionnaire}
                    className="text-[#B794F6] hover:text-white font-semibold"
                  >
                    {tr('Modifier mon profil', 'Edit profile')}
                  </button>
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenGenerator}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#35234F] hover:bg-[#432B63] text-xs font-bold text-[#B794F6] flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('3 propositions', '3 options')}
              </button>
            </div>
          )}
        </div>

        {/* Right column: Statistics + Last Activity */}
        <div className="lg:col-span-6 space-y-6">
          <section className="space-y-3.5">
            <h2 className="text-lg font-bold text-[#F5F5F7]">
              {tr('MES STATISTIQUES', 'MY STATS')}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <StatCard label={tr('Terminées', 'Completed')} value={String(stats.terminees)} color="#35D07F" />
              <StatCard
                label={
                  catchUpCandidates.length > 0 && onOpenCatchUp
                    ? tr('Manquées · Rattraper', 'Missed · Catch up')
                    : tr('Manquées', 'Missed')
                }
                value={String(stats.manquees)}
                color="#EF4444"
                onClick={
                  catchUpCandidates.length > 0 && onOpenCatchUp
                    ? () => onOpenCatchUp(catchUpCandidates[0].id)
                    : undefined
                }
              />
              <StatCard label={tr('Planifiées', 'Scheduled')} value={String(stats.planifiees)} color="#8B5CF6" />
              <StatCard label={tr('Régularité', 'Consistency')} value={`${stats.regularite}%`} color="#C026D3" />
            </div>
          </section>

          {/* Dynamic Latest Activity */}
          <section className="space-y-3.5">
            <h2 className="text-lg font-bold text-[#F5F5F7]">
              {tr('DERNIÈRE ACTIVITÉ', 'LATEST ACTIVITY')}
            </h2>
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
                      {latestSeance.abandonnee
                        ? tr('Abandonnée', 'Abandoned')
                        : tr('Terminée', 'Completed')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
                    {formatDateLocalized(latestSeance.date, lang)} ·{' '}
                    {latestSeance.exercices.filter((e) => e.statut === 'termine').length}/
                    {latestSeance.exercices.length} ex. · {computeSeanceVolume(latestSeance)} kg ·{' '}
                    <span className={latestSeance.adaptation ? 'text-[#B794F6] font-semibold' : ''}>
                      {latestSeance.adaptation
                        ? `${tr('Adaptée', 'Adapted')} (${latestSeance.adaptation.tempsDisponibleMin} min)`
                        : tr('Complète', 'Full')}
                    </span>
                  </p>
                </div>

                <ChevronRight className="h-5 w-5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <div className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 flex items-center gap-3.5">
                <Dumbbell className="h-7 w-7 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-[#F5F5F7]">
                    {tr('Aucune séance enregistrée', 'No workouts logged yet')}
                  </p>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    {tr(
                      'Lance ta prochaine séance pour suivre tes records et ton volume ici.',
                      'Start your next workout to track your records and volume here.',
                    )}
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
                  {tr(
                    'Données stockées localement & chiffrées par l’appareil',
                    'Data stored locally & protected by your device',
                  )}
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  {tr(
                    'Exporter ou restaurer une sauvegarde JSON à tout moment',
                    'Export or restore a JSON backup anytime',
                  )}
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

function StatCard({
  label,
  value,
  color,
  onClick,
}: {
  label: string;
  value: string;
  color: string;
  onClick?: () => void;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-[20px] bg-[#17171F] hover:bg-[#1D1D27] border border-white/[0.08] hover:border-[#F59E0B]/50 p-4 sm:p-5 transition-colors"
      >
        <p className="text-[28px] font-bold leading-none tabular-nums" style={{ color }}>
          {value}
        </p>
        <p className="mt-2.5 text-[13px] text-[#F5F5F7]/85">{label}</p>
      </button>
    );
  }
  return (
    <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5">
      <p className="text-[28px] font-bold leading-none tabular-nums" style={{ color }}>
        {value}
      </p>
      <p className="mt-2.5 text-[13px] text-[#A1A1AA]">{label}</p>
    </div>
  );
}
