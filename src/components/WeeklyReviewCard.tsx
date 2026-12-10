import { Check, RefreshCw, Sparkles, TrendingUp, X } from 'lucide-react';
import type { WeeklyAnalysisSummary } from '../services/adaptationEngine';
import type { AdaptationProposal } from '../types/workout';

interface WeeklyReviewCardProps {
  summary: WeeklyAnalysisSummary;
  proposals: AdaptationProposal[];
  onRefreshAnalysis: () => void;
  onAcceptProposal: (proposalId: string) => void;
  onRejectProposal: (proposalId: string) => void;
}

export function WeeklyReviewCard({
  summary,
  proposals,
  onRefreshAnalysis,
  onAcceptProposal,
  onRejectProposal,
}: WeeklyReviewCardProps) {
  const pending = proposals.filter((p) => p.statut === 'en_attente');

  return (
    <section className="rounded-[24px] bg-[#17171F] border border-white/[0.08] p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#B794F6] flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Bilan & adaptations (7 derniers jours)
          </p>
          <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
            {summary.resumeTexte}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshAnalysis}
          aria-label="Actualiser l’analyse"
          className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-[#B794F6] flex items-center justify-center shrink-0 transition-colors"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Metrics row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        <div className="rounded-xl bg-[#23232E] p-3">
          <span className="text-[#A1A1AA] block text-[11px]">Séances</span>
          <span className="mt-1 text-base font-bold text-white block">
            {summary.seancesTerminees}
            {summary.objectifHebdo > 0 ? ` / ${summary.objectifHebdo}` : ''}
          </span>
        </div>

        <div className="rounded-xl bg-[#23232E] p-3">
          <span className="text-[#A1A1AA] block text-[11px]">Volume 7 j.</span>
          <span className="mt-1 text-base font-bold text-[#8B5CF6] block">
            {summary.volumeSemaineKg} kg
          </span>
        </div>

        <div className="rounded-xl bg-[#23232E] p-3">
          <span className="text-[#A1A1AA] block text-[11px]">Exercices en progrès</span>
          <span className="mt-1 text-base font-bold text-[#35D07F] flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            {summary.exercicesEnProgres}
          </span>
        </div>

        <div className="rounded-xl bg-[#23232E] p-3">
          <span className="text-[#A1A1AA] block text-[11px]">RPE / Fatigue</span>
          <span className="mt-1 text-base font-bold text-white block">
            {summary.rpeMoyen !== null ? `${summary.rpeMoyen}/10` : '—'}
            {summary.fatigueMoyenne !== null ? ` · ${summary.fatigueMoyenne}/5` : ''}
          </span>
        </div>
      </div>

      {/* Pending Adaptation Proposals */}
      {pending.length > 0 && (
        <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
          <p className="text-xs font-bold text-[#F5F5F7]">
            Propositions d’ajustement ({pending.length})
          </p>

          <div className="space-y-2.5">
            {pending.map((prop) => (
              <div
                key={prop.id}
                className="rounded-2xl bg-[#23232E] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">{prop.titre}</p>
                    <p className="text-[11px] font-semibold text-[#B794F6] mt-0.5">
                      Programme : {prop.nomProgramme}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {prop.raison}
                </p>

                {prop.consequence && (
                  <p className="text-[11px] text-[#E4E4E7]/85 leading-relaxed rounded-xl bg-[#17171F]/80 px-3 py-2 border border-white/[0.05]">
                    <span className="font-semibold text-[#B794F6]">Conséquence : </span>
                    {prop.consequence}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onAcceptProposal(prop.id)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Accepter
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectProposal(prop.id)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-[#A1A1AA] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Refuser
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
