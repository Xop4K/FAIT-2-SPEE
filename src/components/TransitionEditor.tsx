import { Minus, Plus } from 'lucide-react';
import {
  DEFAULT_TRANSITION_SETTINGS,
  formatSecondsCompact,
  TRANSITION_CATEGORIES_META,
  TRANSITION_PRESETS,
} from '../services/workoutAdapter';
import type { TransitionSettings } from '../types/workout';

interface TransitionEditorProps {
  value: TransitionSettings;
  onChange: (next: TransitionSettings) => void;
  compact?: boolean;
}

function isSameSettings(a: TransitionSettings, b: TransitionSettings): boolean {
  return (
    a.pouliesSec === b.pouliesSec &&
    a.barresSec === b.barresSec &&
    a.halteresSec === b.halteresSec &&
    a.machinesSec === b.machinesSec &&
    a.corpsSec === b.corpsSec &&
    a.memeMaterielPourcent === b.memeMaterielPourcent &&
    (a.changementExerciceSec ?? DEFAULT_TRANSITION_SETTINGS.changementExerciceSec) ===
      (b.changementExerciceSec ?? DEFAULT_TRANSITION_SETTINGS.changementExerciceSec) &&
    (a.deplacementSec ?? DEFAULT_TRANSITION_SETTINGS.deplacementSec) ===
      (b.deplacementSec ?? DEFAULT_TRANSITION_SETTINGS.deplacementSec) &&
    (a.demontagePourcent ?? DEFAULT_TRANSITION_SETTINGS.demontagePourcent) ===
      (b.demontagePourcent ?? DEFAULT_TRANSITION_SETTINGS.demontagePourcent)
  );
}

export function TransitionEditor({ value, onChange, compact = false }: TransitionEditorProps) {
  const stepField = (
    field: keyof Pick<
      TransitionSettings,
      'pouliesSec' | 'barresSec' | 'halteresSec' | 'machinesSec' | 'corpsSec'
    >,
    deltaSec: number,
  ) => {
    const nextVal = Math.max(0, Math.min(1200, value[field] + deltaSec));
    onChange({ ...value, [field]: nextVal });
  };

  const stepTransitionSubField = (
    field: 'changementExerciceSec' | 'deplacementSec',
    deltaSec: number,
    fallback: number,
  ) => {
    const current = value[field] ?? fallback;
    const nextVal = Math.max(0, Math.min(300, current + deltaSec));
    onChange({ ...value, [field]: nextVal });
  };

  const stepTeardownPercent = (deltaPct: number) => {
    const current = value.demontagePourcent ?? DEFAULT_TRANSITION_SETTINGS.demontagePourcent ?? 20;
    const nextVal = Math.max(0, Math.min(100, current + deltaPct));
    onChange({ ...value, demontagePourcent: nextVal });
  };

  const exChangeSec = value.changementExerciceSec ?? DEFAULT_TRANSITION_SETTINGS.changementExerciceSec ?? 20;
  const travelSec = value.deplacementSec ?? DEFAULT_TRANSITION_SETTINGS.deplacementSec ?? 20;
  const teardownPct = value.demontagePourcent ?? DEFAULT_TRANSITION_SETTINGS.demontagePourcent ?? 20;

  return (
    <div className="space-y-3.5">
      {/* Quick Presets */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-[#A1A1AA]">
          Profils rapides selon ton installation
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {TRANSITION_PRESETS.map((preset) => {
            const active = isSameSettings(value, preset.settings);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...preset.settings })}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-left border transition-colors ${
                  active
                    ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                    : 'bg-[#17171F] border-white/[0.06] text-[#F5F5F7] hover:border-white/[0.15]'
                }`}
              >
                <span className="block text-xs font-bold leading-snug">{preset.label}</span>
                {!compact && (
                  <span className="block text-[11px] text-[#A1A1AA] mt-0.5 leading-snug">
                    {preset.description}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Per-equipment setup times */}
      <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#17171F] px-3.5">
        {TRANSITION_CATEGORIES_META.map((cat) => {
          const sec = value[cat.field];
          return (
            <div
              key={cat.key}
              className="py-2.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">{cat.label}</p>
                {!compact && (
                  <p className="text-[11px] text-[#A1A1AA] truncate">{cat.hint}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => stepField(cat.field, -30)}
                  aria-label={`Retirer 30 secondes pour ${cat.label}`}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[68px] text-center text-xs font-bold text-[#B794F6] tabular-nums">
                  {formatSecondsCompact(sec)}
                </span>
                <button
                  type="button"
                  onClick={() => stepField(cat.field, 30)}
                  aria-label={`Ajouter 30 secondes pour ${cat.label}`}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Exercise change, station travel & teardown storage */}
      <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#17171F] px-3.5">
        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Changement d’exercice</p>
            {!compact && (
              <p className="text-[11px] text-[#A1A1AA] truncate">
                Transition entre deux exercices consécutifs
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => stepTransitionSubField('changementExerciceSec', -5, 20)}
              aria-label="Retirer 5 secondes de changement d’exercice"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[68px] text-center text-xs font-bold text-[#B794F6] tabular-nums">
              {formatSecondsCompact(exChangeSec)}
            </span>
            <button
              type="button"
              onClick={() => stepTransitionSubField('changementExerciceSec', 5, 20)}
              aria-label="Ajouter 5 secondes de changement d’exercice"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Déplacement entre postes</p>
            {!compact && (
              <p className="text-[11px] text-[#A1A1AA] truncate">
                Trajet en salle (plus court en home gym)
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => stepTransitionSubField('deplacementSec', -5, 20)}
              aria-label="Retirer 5 secondes de déplacement"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[68px] text-center text-xs font-bold text-[#B794F6] tabular-nums">
              {formatSecondsCompact(travelSec)}
            </span>
            <button
              type="button"
              onClick={() => stepTransitionSubField('deplacementSec', 5, 20)}
              aria-label="Ajouter 5 secondes de déplacement"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Démontage & rangement</p>
            {!compact && (
              <p className="text-[11px] text-[#A1A1AA] truncate">
                Part du temps d’installation consacrée au rangement en fin de poste
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => stepTeardownPercent(-10)}
              aria-label="Retirer 10 % de démontage"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[68px] text-center text-xs font-bold text-[#B794F6] tabular-nums">
              {teardownPct} %
            </span>
            <button
              type="button"
              onClick={() => stepTeardownPercent(10)}
              aria-label="Ajouter 10 % de démontage"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[#23232E] hover:bg-[#2E2E3C] text-white flex items-center justify-center transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Consecutive same-equipment factor */}
      {(() => {
        const exampleBase =
          value.pouliesSec > 0 ? value.pouliesSec : Math.max(value.barresSec, 120);
        const exampleLabel = value.pouliesSec > 0 ? 'poulie' : 'barre';
        const exampleAfter = Math.round((exampleBase * value.memeMaterielPourcent) / 100);

        const options = [
          { pct: 25, label: 'Très rapide', sub: '÷ 4' },
          { pct: 50, label: 'Moitié moins', sub: '÷ 2' },
          { pct: 75, label: 'Un peu réduit', sub: '-25 %' },
          { pct: 100, label: 'Temps complet', sub: 'identique' },
        ];
        const currentOpt =
          options.find((o) => o.pct === value.memeMaterielPourcent) ?? options[1];

        return (
          <div className="rounded-2xl bg-[#17171F] px-3.5 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Enchaînement sur le même matériel
              </span>
              <span className="text-xs font-bold text-[#35D07F] shrink-0">
                {currentOpt.label}
              </span>
            </div>
            <p className="text-[11px] text-[#A1A1AA] leading-relaxed tabular-nums">
              {value.memeMaterielPourcent === 100
                ? `Même si tu enchaînes 2 exercices sur le même poste, le temps d’installation complet (${formatSecondsCompact(exampleBase)}) est compté à chaque fois.`
                : `Quand le poste est déjà monté (ex. 2 exercices de ${exampleLabel} d’affilée), le 2e ne compte que ${formatSecondsCompact(exampleAfter)} au lieu de ${formatSecondsCompact(exampleBase)}.`}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
              {options.map((opt) => {
                const active = value.memeMaterielPourcent === opt.pct;
                return (
                  <button
                    key={opt.pct}
                    type="button"
                    onClick={() => onChange({ ...value, memeMaterielPourcent: opt.pct })}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl text-center transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[#23232E] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                    <span
                      className={`block text-[10px] tabular-nums ${
                        active ? 'text-white/85' : 'text-[#A1A1AA]/80'
                      }`}
                    >
                      {opt.sub}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

