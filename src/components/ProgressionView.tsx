import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, TrendingUp } from 'lucide-react';
import {
  extractDateKey,
  formatReadableDate,
  getEvolutionExercice,
  getEvolutionProgramme,
  getExercicesAvecPerformances,
  getProgrammesAvecPerformances,
} from '../services/storage';
import type {
  ExerciceEvolutionPoint,
  ExerciceSeriePoint,
  ProgrammeEvolutionPoint,
  WorkoutDatabase,
} from '../types/workout';
import { computeWeeklyAnalysis } from '../services/adaptationEngine';
import {
  ExerciseSeriesChart,
  type ExerciseChartMode,
} from './ExerciseSeriesChart';
import { ProgressChart } from './ProgressChart';
import { WeeklyReviewCard } from './WeeklyReviewCard';

interface ProgressionViewProps {
  db: WorkoutDatabase;
  onRefreshAnalysis: () => void;
  onAcceptProposal: (id: string) => void;
  onRejectProposal: (id: string) => void;
}

type PeriodMonths = 1 | 3 | 6 | 0; // 0 = all

function filterByPeriod<T extends { date: string }>(items: T[], months: PeriodMonths): T[] {
  if (months === 0 || items.length === 0) return items;
  const latestStr = items[items.length - 1].date;
  const latestKey = extractDateKey(latestStr);
  const [y, m, d] = latestKey.split('-').map(Number);
  if (!y || !m || !d) return items;
  const limitDate = new Date(y, m - 1 - months, d);
  const limitKey = `${limitDate.getFullYear()}-${String(limitDate.getMonth() + 1).padStart(2, '0')}-${String(limitDate.getDate()).padStart(2, '0')}`;
  return items.filter((it) => extractDateKey(it.date) >= limitKey);
}

function formatShortDate(dateStr: string): string {
  const key = extractDateKey(dateStr);
  const parts = key.split('-');
  if (parts.length !== 3) return key;
  return `${parts[2]}/${parts[1]}`;
}

function formatDiff(diff: number): string {
  const rounded = Math.round(diff * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded}`;
}

export function ProgressionView({
  db,
  onRefreshAnalysis,
  onAcceptProposal,
  onRejectProposal,
}: ProgressionViewProps) {
  const practicedExercises = useMemo(() => getExercicesAvecPerformances(db), [db]);
  const allExerciseNames = practicedExercises;
  const weeklySummary = useMemo(() => computeWeeklyAnalysis(db), [db]);
  const proposals = db.adaptationProposals ?? [];

  const [selectedExercice, setSelectedExercice] = useState<string>(allExerciseNames[0] ?? '');
  const [modeGraphique, setModeGraphique] = useState<ExerciseChartMode>('combined');
  const [exercicePeriod, setExercicePeriod] = useState<PeriodMonths>(3);
  const [volumePeriod, setVolumePeriod] = useState<PeriodMonths>(3);

  useEffect(() => {
    if (!allExerciseNames.includes(selectedExercice)) {
      setSelectedExercice(allExerciseNames[0] ?? '');
    }
  }, [allExerciseNames, selectedExercice]);

  const programmeNames = useMemo(() => getProgrammesAvecPerformances(db), [db]);
  const [selectedProgramme, setSelectedProgramme] = useState<string>(programmeNames[0] ?? '');
  const [programmeMetric, setProgrammeMetric] = useState<'volume' | 'repetitions'>('volume');

  useEffect(() => {
    if (!programmeNames.includes(selectedProgramme)) {
      setSelectedProgramme(programmeNames[0] ?? '');
    }
  }, [programmeNames, selectedProgramme]);

  const rawExerciseEvolution = useMemo(
    () => (selectedExercice ? getEvolutionExercice(db, selectedExercice) : []),
    [db, selectedExercice],
  );

  const filteredExerciseEvolution = useMemo(
    () => filterByPeriod(rawExerciseEvolution, exercicePeriod),
    [rawExerciseEvolution, exercicePeriod],
  );

  const rawProgrammeEvolution = useMemo(
    () => (selectedProgramme ? getEvolutionProgramme(db, selectedProgramme) : []),
    [db, selectedProgramme],
  );
  const filteredProgrammeEvolution = useMemo(
    () => filterByPeriod(rawProgrammeEvolution, volumePeriod),
    [rawProgrammeEvolution, volumePeriod],
  );

  const exerciseChartSessions = useMemo(
    () =>
      filteredExerciseEvolution.map((pt) => ({
        label: formatShortDate(pt.date),
        fullDate: formatReadableDate(pt.date),
        series: pt.series,
      })),
    [filteredExerciseEvolution],
  );

  const programmeChartPoints = filteredProgrammeEvolution.map((pt) => ({
    label: formatShortDate(pt.date),
    fullDate: formatReadableDate(pt.date),
    value: programmeMetric === 'volume' ? pt.volume : pt.repetitionsTotales,
    detail: `${pt.exercicesCompletes}/${pt.exercicesTotal} ex.`,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold tracking-wide text-[#F5F5F7] leading-tight">
          MA PROGRESSION
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Visualise tes efforts et ton évolution.
        </p>
      </div>

      {(db.seances.some((s) => s.statut === 'terminee') ||
        proposals.some((p) => p.statut === 'en_attente')) && (
        <WeeklyReviewCard
          summary={weeklySummary}
          proposals={proposals}
          onRefreshAnalysis={onRefreshAnalysis}
          onAcceptProposal={onAcceptProposal}
          onRejectProposal={onRejectProposal}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Exercise evolution */}
        <div className="lg:col-span-7 space-y-3.5">
          <div>
            <h2 className="text-base font-bold text-[#F5F5F7]">ÉVOLUTION PAR EXERCICE</h2>
            <p className="text-xs text-[#A1A1AA] mt-1">Suis tes charges et tes répétitions.</p>
          </div>

          <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5 space-y-4">
            {allExerciseNames.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <TrendingUp className="h-10 w-10 text-[#8B5CF6] mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#F5F5F7]">
                  Aucune performance enregistrée
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Valide ta première séance pour suivre l&apos;évolution de tes exercices du catalogue.
                </p>
              </div>
            ) : (
              <>
                <div className="relative">
                  <label htmlFor="exercice-select" className="sr-only">
                    Choisir un exercice
                  </label>
                  <select
                    id="exercice-select"
                    value={selectedExercice}
                    onChange={(e) => setSelectedExercice(e.target.value)}
                    className="w-full min-h-[46px] appearance-none rounded-xl bg-[#23232E] pl-4 pr-10 text-sm font-medium text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  >
                    {allExerciseNames.map((nom) => (
                      <option key={nom} value={nom} className="bg-[#17171F] text-[#F5F5F7]">
                        {nom}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="h-5 w-5 text-[#8B5CF6] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>

            <PeriodSelector value={exercicePeriod} onChange={setExercicePeriod} />

            {/* Combined / Charge / Repetitions toggle */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setModeGraphique('combined')}
                className={`min-h-[42px] px-2 rounded-xl text-xs font-bold transition-colors ${
                  modeGraphique === 'combined'
                    ? 'bg-[#8B5CF6]/20 text-[#F5F5F7] border border-[#8B5CF6]'
                    : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                }`}
              >
                Charge &amp; Rép.
              </button>
              <button
                type="button"
                onClick={() => setModeGraphique('charge')}
                className={`min-h-[42px] px-2 rounded-xl text-xs font-bold transition-colors ${
                  modeGraphique === 'charge'
                    ? 'bg-[#8B5CF6]/20 text-[#F5F5F7] border border-[#8B5CF6]'
                    : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                }`}
              >
                Charge
              </button>
              <button
                type="button"
                onClick={() => setModeGraphique('repetitions')}
                className={`min-h-[42px] px-2 rounded-xl text-xs font-bold transition-colors ${
                  modeGraphique === 'repetitions'
                    ? 'bg-[#C026D3]/20 text-[#F5F5F7] border border-[#C026D3]'
                    : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                }`}
              >
                Répétitions
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A1A1AA]">
              {(modeGraphique === 'combined' || modeGraphique === 'charge') && (
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0 bg-[#8B5CF6]" />
                  <span>Charge de chaque série (kg)</span>
                </div>
              )}
              {(modeGraphique === 'combined' || modeGraphique === 'repetitions') && (
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0 bg-[#C026D3]" />
                  <span>Répétitions de chaque série</span>
                </div>
              )}
            </div>

            <ExerciseSeriesChart
              sessions={exerciseChartSessions}
              mode={modeGraphique}
            />

            {filteredExerciseEvolution.length > 0 && (
              <div className="border-t border-white/[0.06] pt-3.5 space-y-2">
                <p className="text-[11px] font-bold tracking-wider text-[#A1A1AA] uppercase">
                  Détail de toutes les séries
                </p>
                <div className="max-h-44 overflow-y-auto divide-y divide-[#23232E] pr-1">
                  {[...filteredExerciseEvolution].reverse().map((pt) => (
                    <div
                      key={pt.seanceId}
                      className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#A1A1AA] tabular-nums shrink-0">
                        {formatShortDate(pt.date)}
                      </span>
                      <span className="text-[#F5F5F7] font-medium tabular-nums text-right">
                        {formatSeriesSummary(pt.series)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
              </>
            )}
          </div>
        </div>

        {/* Comparison + Total volume */}
        <div className="lg:col-span-5 space-y-6">
          {/* Comparison card */}
          <div className="space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-[#F5F5F7]">COMPARAISON</h2>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Ta dernière séance face à la précédente.
              </p>
            </div>
            <ComparisonCard data={filteredExerciseEvolution} />
          </div>

          {/* Programme-filtered evolution card */}
          <div className="space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-[#F5F5F7]">ÉVOLUTION PAR PROGRAMME</h2>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Compare uniquement les séances d&apos;un même programme.
              </p>
            </div>

            <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5 space-y-4">
              {programmeNames.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-[#F5F5F7]">
                    Aucun programme suivi
                  </p>
                  <p className="text-xs text-[#A1A1AA]">
                    Crée un programme et termine tes séances pour comparer ton volume.
                  </p>
                </div>
              ) : (
                <>
              {programmeNames.length <= 4 ? (
                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                  role="tablist"
                  aria-label="Choisir un programme"
                >
                  {programmeNames.map((nom) => {
                    const active = selectedProgramme === nom;
                    return (
                      <button
                        key={nom}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedProgramme(nom)}
                        className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold transition-colors truncate ${
                          active
                            ? 'bg-[#35D07F]/20 text-[#F5F5F7] border border-[#35D07F]'
                            : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                        }`}
                      >
                        {nom}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="relative">
                  <label htmlFor="programme-select" className="sr-only">
                    Choisir un programme
                  </label>
                  <select
                    id="programme-select"
                    value={selectedProgramme}
                    onChange={(e) => setSelectedProgramme(e.target.value)}
                    className="w-full min-h-[44px] appearance-none rounded-xl bg-[#23232E] pl-4 pr-10 text-sm font-medium text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#35D07F]"
                  >
                    {programmeNames.map((nom) => (
                      <option key={nom} value={nom} className="bg-[#17171F] text-[#F5F5F7]">
                        {nom}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="h-5 w-5 text-[#35D07F] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              )}

              <PeriodSelector value={volumePeriod} onChange={setVolumePeriod} />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProgrammeMetric('volume')}
                  className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                    programmeMetric === 'volume'
                      ? 'bg-[#35D07F]/20 text-[#F5F5F7] border border-[#35D07F]'
                      : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                  }`}
                >
                  Volume (kg)
                </button>
                <button
                  type="button"
                  onClick={() => setProgrammeMetric('repetitions')}
                  className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                    programmeMetric === 'repetitions'
                      ? 'bg-[#C026D3]/20 text-[#F5F5F7] border border-[#C026D3]'
                      : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
                  }`}
                >
                  Répétitions
                </button>
              </div>

              <ProgrammeSummaryRow
                data={filteredProgrammeEvolution}
                metric={programmeMetric}
                programmeName={selectedProgramme}
              />

              <ProgressChart
                points={programmeChartPoints}
                color={programmeMetric === 'volume' ? '#35D07F' : '#C026D3'}
                unit={programmeMetric === 'volume' ? 'kg' : 'rép.'}
                emptyMessage={`Aucune séance terminée pour « ${selectedProgramme} » sur cette période.`}
              />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PeriodSelector({
  value,
  onChange,
}: {
  value: PeriodMonths;
  onChange: (next: PeriodMonths) => void;
}) {
  const options: Array<{ key: PeriodMonths; label: string }> = [
    { key: 1, label: '1 mois' },
    { key: 3, label: '3 mois' },
    { key: 6, label: '6 mois' },
    { key: 0, label: 'Tout' },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className={`min-h-[36px] px-3 rounded-xl text-xs transition-colors whitespace-nowrap ${
              active
                ? 'bg-[#8B5CF6]/25 text-[#F5F5F7] font-bold border border-[#8B5CF6]'
                : 'bg-[#23232E] text-[#A1A1AA] border border-transparent hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ComparisonCard({ data }: { data: ExerciceEvolutionPoint[] }) {
  if (data.length < 2) {
    return (
      <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4">
        <p className="text-xs text-[#A1A1AA]">
          Il faudra au moins deux séances sur cet exercice pour comparer tes performances.
        </p>
      </div>
    );
  }

  const prev = data[data.length - 2];
  const curr = data[data.length - 1];

  const rows = [
    { label: 'Charge maximale', diff: curr.chargeMax - prev.chargeMax, unit: 'kg' },
    {
      label: 'Répétitions totales',
      diff: curr.repetitionsTotales - prev.repetitionsTotales,
      unit: 'rép.',
    },
    { label: 'Volume', diff: curr.volume - prev.volume, unit: 'kg' },
  ];

  return (
    <div className="rounded-[20px] bg-[#17171F] border border-white/[0.08] p-4 sm:p-5 space-y-2.5">
      <div>
        <p className="text-[13px] font-bold text-[#F5F5F7]">DERNIÈRE SÉANCE VS PRÉCÉDENTE</p>
        <p className="text-[11px] text-[#A1A1AA] mt-0.5 tabular-nums">
          {formatShortDate(prev.date)} → {formatShortDate(curr.date)}
        </p>
      </div>

      <div className="rounded-xl bg-[#23232E]/70 px-3 py-2 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#A1A1AA] tabular-nums">{formatShortDate(prev.date)}</span>
          <span className="text-[#A1A1AA] tabular-nums">{formatSeriesSummary(prev.series)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#F5F5F7] font-semibold tabular-nums">{formatShortDate(curr.date)}</span>
          <span className="text-[#F5F5F7] font-semibold tabular-nums">{formatSeriesSummary(curr.series)}</span>
        </div>
      </div>

      <div className="divide-y divide-[#34313D]">
        {rows.map((row) => {
          const color =
            row.diff > 0 ? '#35D07F' : row.diff < 0 ? '#EF4444' : '#A1A1AA';
          return (
            <div key={row.label} className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[13px] text-[#A1A1AA]">{row.label}</span>
              <span className="text-[13px] font-bold tabular-nums" style={{ color }}>
                {formatDiff(row.diff)} {row.unit}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatSeriesSummary(series: ExerciceSeriePoint[]): string {
  if (series.length === 0) return '—';
  const allSameCharge = series.every((sr) => sr.charge === series[0].charge);
  if (allSameCharge) {
    const c = series[0].charge;
    const prefix = c > 0 ? `${c} kg` : 'PDC';
    return `${prefix} · ${series.map((sr) => sr.repetitions).join(' / ')}`;
  }
  return series
    .map((sr) => `${sr.charge > 0 ? `${sr.charge} kg` : 'PDC'} × ${sr.repetitions}`)
    .join(' · ');
}

function ProgrammeSummaryRow({
  data,
  metric,
  programmeName,
}: {
  data: ProgrammeEvolutionPoint[];
  metric: 'volume' | 'repetitions';
  programmeName: string;
}) {
  const accentColor = metric === 'volume' ? '#35D07F' : '#C026D3';
  const unit = metric === 'volume' ? 'kg' : 'rép.';

  let deltaLabel: string | null = null;
  let deltaColor = '#A1A1AA';

  if (data.length >= 2) {
    const prev = data[data.length - 2];
    const curr = data[data.length - 1];
    const prevVal = metric === 'volume' ? prev.volume : prev.repetitionsTotales;
    const currVal = metric === 'volume' ? curr.volume : curr.repetitionsTotales;
    const diff = currVal - prevVal;
    const pct = prevVal > 0 ? Math.round((diff / prevVal) * 1000) / 10 : null;
    deltaColor = diff > 0 ? '#35D07F' : diff < 0 ? '#EF4444' : '#A1A1AA';
    deltaLabel = `${formatDiff(diff)} ${unit}${pct !== null ? ` (${formatDiff(pct)}%)` : ''}`;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
      <div className="flex items-center gap-2 font-bold text-[#F5F5F7]">
        <TrendingUp className="h-4 w-4 shrink-0" style={{ color: accentColor }} aria-hidden="true" />
        <span>
          {programmeName}
          <span className="font-normal text-[#A1A1AA] tabular-nums">
            {' '}
            · {data.length} {data.length > 1 ? 'séances' : 'séance'}
          </span>
        </span>
      </div>
      {deltaLabel && (
        <span className="font-bold tabular-nums" style={{ color: deltaColor }}>
          vs préc. : {deltaLabel}
        </span>
      )}
    </div>
  );
}
