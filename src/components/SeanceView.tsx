import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Trophy,
  X,
} from 'lucide-react';
import { EXERCICES_BY_ID } from '../data/catalog';
import { assessExerciseSafety, NON_MEDICAL_SAFETY_DISCLAIMER } from '../services/safetyFilter';
import {
  computeSeanceElapsedSeconds,
  computeSeanceVolume,
  estimateOneRepMaxKg,
  getBestExerciseRecords,
  getLastExerciseSeriesHistory,
  getLastPerformanceForExercise,
  resolveSeanceStartedAtMs,
} from '../services/storage';
import { formatDurationMinutes } from '../services/workoutAdapter';
import type { ExerciceCatalogItem, Seance, WorkoutDatabase } from '../types/workout';
import {
  getLocalizedExerciseInstructions,
  getLocalizedExerciseName,
  localizeServiceMessage,
  useI18n,
} from '../i18n';
import { ExerciseMedia } from './ExerciseMedia';
import { ExercisePickerModal } from './ExercisePickerModal';
import { MuscleTag } from './MuscleTag';
import { SimilarExerciseModal } from './SimilarExerciseModal';

interface SeanceViewProps {
  db: WorkoutDatabase;
  seance: Seance;
  onUpdateSeance: (updated: Seance) => void;
  onFinishAndClose: (updated: Seance) => void;
  onAbandon: (seanceId: number) => void;
  onExitWithoutClosing: () => void;
}

function withoutRestEndTime(s: Seance): Seance {
  if (s.restEndTimeMs === undefined) return s;
  const next: Seance = { ...s };
  delete next.restEndTimeMs;
  return next;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore audio context restrictions
  }
}

export function SeanceView({
  db,
  seance,
  onUpdateSeance,
  onFinishAndClose,
  onAbandon,
  onExitWithoutClosing,
}: SeanceViewProps) {
  const { lang, tr } = useI18n();
  // Resume at the first incomplete exercise/set automatically
  const initialExerciseIdx = useMemo(() => {
    const idx = seance.exercices.findIndex((ex) => ex.statut !== 'termine' && ex.statut !== 'non_effectue');
    return idx === -1 ? seance.exercices.length : idx;
  }, [seance.id]);

  const [exIndex, setExIndex] = useState(initialExerciseIdx);
  const [serieIndex, setSerieIndex] = useState(() => {
    const ex = seance.exercices[initialExerciseIdx];
    if (!ex) return 0;
    const sIdx = ex.series.findIndex((s) => s.statut === 'en_attente');
    return sIdx === -1 ? 0 : sIdx;
  });

  const [chargeInput, setChargeInput] = useState('');
  const [repsInput, setRepsInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [catalogPickerOpen, setCatalogPickerOpen] = useState(false);
  const [prBanner, setPrBanner] = useState<{ exerciseName: string; detail: string } | null>(null);
  const [sessionPrs, setSessionPrs] = useState<Array<{ exerciseName: string; detail: string }>>([]);

  // Timestamp-based rest timer (persisted on Seance so it survives backgrounding and full app restarts)
  const initialRestEndTime = (() => {
    if (
      seance.statut !== 'en_cours' ||
      typeof seance.restEndTimeMs !== 'number' ||
      !Number.isFinite(seance.restEndTimeMs) ||
      seance.restEndTimeMs <= 0
    ) {
      return null;
    }
    const rounded = Math.round(seance.restEndTimeMs);
    return rounded > Date.now() ? rounded : null;
  })();
  const [restEndTime, setRestEndTime] = useState<number | null>(initialRestEndTime);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    initialRestEndTime !== null
      ? Math.max(0, Math.ceil((initialRestEndTime - Date.now()) / 1000))
      : 0,
  );
  const fallbackStartMsRef = useRef<{ seanceId: number; startedAtMs: number } | null>(null);
  if (!fallbackStartMsRef.current || fallbackStartMsRef.current.seanceId !== seance.id) {
    fallbackStartMsRef.current = {
      seanceId: seance.id,
      startedAtMs: resolveSeanceStartedAtMs(seance),
    };
  }
  const hasPersistedStartMs =
    typeof seance.startedAtMs === 'number' &&
    Number.isFinite(seance.startedAtMs) &&
    seance.startedAtMs > 0;
  const sessionStartMs = hasPersistedStartMs
    ? Math.round(seance.startedAtMs!)
    : fallbackStartMsRef.current.startedAtMs;
  const backfilledSeanceIdsRef = useRef<Set<number>>(new Set());
  const clearedExpiredRestIdsRef = useRef<Set<number>>(new Set());
  const chimePlayedRef = useRef(false);
  const seanceRef = useRef(seance);
  seanceRef.current = seance;
  const onUpdateSeanceRef = useRef(onUpdateSeance);
  onUpdateSeanceRef.current = onUpdateSeance;
  const sessionStartMsRef = useRef(sessionStartMs);
  sessionStartMsRef.current = sessionStartMs;

  useEffect(() => {
    if (seance.statut !== 'en_cours') return;
    const needsStartBackfill =
      !hasPersistedStartMs && !backfilledSeanceIdsRef.current.has(seance.id);
    const hasExpiredRest =
      typeof seance.restEndTimeMs === 'number' &&
      Number.isFinite(seance.restEndTimeMs) &&
      seance.restEndTimeMs <= Date.now() &&
      !clearedExpiredRestIdsRef.current.has(seance.id);
    if (!needsStartBackfill && !hasExpiredRest) return;
    if (needsStartBackfill) backfilledSeanceIdsRef.current.add(seance.id);
    if (hasExpiredRest) clearedExpiredRestIdsRef.current.add(seance.id);
    const base = hasExpiredRest ? withoutRestEndTime(seance) : seance;
    onUpdateSeance({
      ...base,
      startedAtMs: sessionStartMs,
    });
  }, [seance, hasPersistedStartMs, sessionStartMs, onUpdateSeance]);

  const [rpeGlobal, setRpeGlobal] = useState<number | undefined>(seance.rpeGlobal);
  const [fatigueRessentie, setFatigueRessentie] = useState<number | undefined>(
    seance.fatigueRessentie,
  );
  const [commentairePostSeance, setCommentairePostSeance] = useState(
    seance.commentairePostSeance ?? '',
  );

  const isCompleted = exIndex >= seance.exercices.length || seance.statut === 'terminee';
  const currentExercice = !isCompleted ? seance.exercices[exIndex] : null;
  const currentSerie = currentExercice ? currentExercice.series[serieIndex] : null;

  const programmeSalle = useMemo(() => {
    const prog = db.programmes.find((p) => p.id === seance.programmeId);
    if (!prog?.salleId) return null;
    return (db.salles ?? []).find((s) => s.id === prog.salleId) ?? null;
  }, [db.programmes, db.salles, seance.programmeId]);

  const usedExerciseIdsInSeance = useMemo(
    () =>
      new Set(
        seance.exercices
          .filter((ex) => ex.exerciceId !== currentExercice?.exerciceId)
          .map((ex) => ex.exerciceId),
      ),
    [seance.exercices, currentExercice?.exerciceId],
  );

  const lastPerf = useMemo(() => {
    if (!currentExercice) return null;
    return getLastPerformanceForExercise(db, currentExercice.exerciceId, seance.id);
  }, [db, currentExercice?.exerciceId, seance.id]);

  const lastSeriesHistory = useMemo(() => {
    if (!currentExercice) return null;
    return getLastExerciseSeriesHistory(db, currentExercice.exerciceId, seance.id);
  }, [db, currentExercice?.exerciceId, seance.id]);

  const bestHistoryRecords = useMemo(() => {
    if (!currentExercice) {
      return { hasHistory: false, bestChargeKg: null, best1RMKg: null };
    }
    return getBestExerciseRecords(db, currentExercice.exerciceId, seance.id);
  }, [db, currentExercice?.exerciceId, seance.id]);

  const matchingLastSet = useMemo(() => {
    if (lastSeriesHistory && lastSeriesHistory.series.length > 0) {
      return (
        lastSeriesHistory.series[serieIndex] ??
        lastSeriesHistory.series[lastSeriesHistory.series.length - 1]
      );
    }
    if (lastPerf) {
      return {
        numero: serieIndex + 1,
        charge: lastPerf.charge,
        repetitions: lastPerf.repetitions,
      };
    }
    return null;
  }, [lastSeriesHistory, lastPerf, serieIndex]);

  const targetChargeKg = useMemo(() => {
    if (!currentExercice) return null;
    const prog = db.programmes.find((p) => p.id === seance.programmeId);
    const progEx = prog?.exercices.find((pe) => pe.exerciceId === currentExercice.exerciceId);
    if (typeof progEx?.chargeCibleKg === 'number' && progEx.chargeCibleKg > 0) {
      return progEx.chargeCibleKg;
    }
    const acceptedTarget = (db.adaptationProposals ?? []).find(
      (p) =>
        p.statut === 'acceptee' &&
        p.type === 'increase_load' &&
        p.programmeId === seance.programmeId &&
        p.exerciceId === currentExercice.exerciceId &&
        typeof p.chargeSuggereeKg === 'number' &&
        p.chargeSuggereeKg > 0,
    );
    return acceptedTarget?.chargeSuggereeKg ?? null;
  }, [db.programmes, db.adaptationProposals, seance.programmeId, currentExercice?.exerciceId]);

  // Pre-fill charge from previous validated set in this exercise, accepted target load, or last workout
  useEffect(() => {
    if (!currentExercice) return;
    const prevValidatedInExercise = [...currentExercice.series]
      .reverse()
      .find((s) => s.statut === 'validee' && s.charge !== null);
    if (prevValidatedInExercise && prevValidatedInExercise.charge !== null) {
      setChargeInput(String(prevValidatedInExercise.charge));
    } else if (targetChargeKg !== null) {
      const prefill = Math.max(lastPerf?.charge ?? 0, targetChargeKg);
      setChargeInput(String(prefill));
    } else if (lastPerf && lastPerf.charge !== null) {
      setChargeInput(String(lastPerf.charge));
    } else {
      setChargeInput('');
    }
    setRepsInput('');
    setErrorMsg(null);
    setInstructionsOpen(false);
  }, [currentExercice?.id, currentExercice?.exerciceId, targetChargeKg]);

  // Rest countdown effect (refreshed immediately on visibilitychange when returning from Android background)
  useEffect(() => {
    if (restEndTime === null) {
      setSecondsLeft(0);
      return;
    }

    const tick = () => {
      const remaining = Math.ceil((restEndTime - Date.now()) / 1000);
      if (remaining <= 0) {
        setRestEndTime(null);
        setSecondsLeft(0);
        if (seanceRef.current.restEndTimeMs !== undefined) {
          onUpdateSeanceRef.current({
            ...withoutRestEndTime(seanceRef.current),
            startedAtMs: sessionStartMsRef.current,
          });
        }
        if (!chimePlayedRef.current && db.preferences.sonFinRepos) {
          chimePlayedRef.current = true;
          playGentleChime();
        }
      } else {
        setSecondsLeft(remaining);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [restEndTime, db.preferences.sonFinRepos]);

  const effectiveRestSec = seance.adaptation?.dureeReposSec ?? db.preferences.dureeReposDefaut;

  const adjustRest = (deltaSec: number) => {
    if (restEndTime === null) return;
    const next = Math.round(restEndTime + deltaSec * 1000);
    const now = Date.now();
    if (next <= now) {
      setRestEndTime(null);
      setSecondsLeft(0);
      onUpdateSeance({
        ...withoutRestEndTime(seance),
        startedAtMs: sessionStartMs,
      });
      return;
    }
    setRestEndTime(next);
    setSecondsLeft(Math.max(1, Math.ceil((next - now) / 1000)));
    onUpdateSeance({
      ...seance,
      startedAtMs: sessionStartMs,
      restEndTimeMs: next,
    });
  };

  const skipRest = () => {
    setRestEndTime(null);
    setSecondsLeft(0);
    onUpdateSeance({
      ...withoutRestEndTime(seance),
      startedAtMs: sessionStartMs,
    });
  };

  const handleValidateSet = () => {
    if (!currentExercice || !currentSerie) return;
    const normalizedCharge = chargeInput.trim().replace(',', '.');
    const parsedCharge = normalizedCharge === '' ? 0 : Number(normalizedCharge);
    const parsedReps = Number(repsInput.trim());

    if (
      !Number.isFinite(parsedCharge) ||
      parsedCharge < 0 ||
      parsedCharge > 2000 ||
      !Number.isInteger(parsedReps) ||
      parsedReps <= 0 ||
      parsedReps > 500
    ) {
      setErrorMsg(
        tr(
          'Entre un poids valide (≥ 0 kg) et un nombre entier de répétitions (> 0).',
          'Enter a valid weight (≥ 0 kg) and a whole number of reps (> 0).',
        ),
      );
      return;
    }

    setErrorMsg(null);
    const roundedCharge = Math.round(parsedCharge * 100) / 100;

    // Check Personal Record (PR) against past history + prior sets in this session
    if (bestHistoryRecords.hasHistory && roundedCharge > 0) {
      let sessionPrevCharge = 0;
      let sessionPrev1RM = 0;
      for (const ex of seance.exercices) {
        if (ex.exerciceId !== currentExercice.exerciceId) continue;
        for (const sr of ex.series) {
          if (sr.statut !== 'validee' || sr.charge === null || sr.charge <= 0) continue;
          if (sr.charge > sessionPrevCharge) sessionPrevCharge = sr.charge;
          const sr1rm = estimateOneRepMaxKg(sr.charge, sr.repetitions);
          if (sr1rm !== null && sr1rm > sessionPrev1RM) sessionPrev1RM = sr1rm;
        }
      }

      const prevBestCharge = Math.max(bestHistoryRecords.bestChargeKg ?? 0, sessionPrevCharge);
      const prevBest1RM = Math.max(bestHistoryRecords.best1RMKg ?? 0, sessionPrev1RM);
      const current1RM = estimateOneRepMaxKg(roundedCharge, parsedReps);

      const beatCharge = prevBestCharge > 0 && roundedCharge > prevBestCharge;
      const beat1RM = current1RM !== null && prevBest1RM > 0 && current1RM > prevBest1RM;

      if (beatCharge || beat1RM) {
        const displayName =
          getLocalizedExerciseName(currentExercice.exerciceId, lang) || currentExercice.nom;
        const detail = beatCharge
          ? tr(
              `Charge max : ${roundedCharge} kg (ancien : ${prevBestCharge} kg)`,
              `Max weight: ${roundedCharge} kg (prev: ${prevBestCharge} kg)`,
            )
          : tr(
              `1RM estimé : ${current1RM} kg (ancien : ${prevBest1RM} kg)`,
              `Est. 1RM: ${current1RM} kg (prev: ${prevBest1RM} kg)`,
            );
        const entry = { exerciseName: displayName, detail };
        setPrBanner(entry);
        setSessionPrs((prev) => [...prev, entry]);
      } else {
        setPrBanner(null);
      }
    } else {
      setPrBanner(null);
    }

    const isLastSet = serieIndex + 1 >= currentExercice.series.length;
    const isLastExercise = exIndex + 1 >= seance.exercices.length;

    const updatedExercices = seance.exercices.map((ex, idx) => {
      if (idx === exIndex) {
        const updatedSeries = ex.series.map((sr, sIdx) =>
          sIdx === serieIndex
            ? {
                ...sr,
                charge: roundedCharge,
                repetitions: parsedReps,
                statut: 'validee' as const,
              }
            : sr,
        );
        return {
          ...ex,
          statut: (isLastSet ? 'termine' : 'en_cours') as typeof ex.statut,
          series: updatedSeries,
        };
      }
      if (isLastSet && !isLastExercise && idx === exIndex + 1) {
        return { ...ex, statut: 'en_cours' as const };
      }
      return ex;
    });

    const shouldStartRest = !(isLastSet && isLastExercise);
    const nextRestEndMs = shouldStartRest
      ? Math.round(Date.now() + effectiveRestSec * 1000)
      : undefined;
    const elapsedSec = computeSeanceElapsedSeconds(sessionStartMs);
    const baseSeance = shouldStartRest ? seance : withoutRestEndTime(seance);
    const updatedSeance: Seance = {
      ...baseSeance,
      startedAtMs: sessionStartMs,
      statut: isLastSet && isLastExercise ? 'terminee' : 'en_cours',
      dureeSecondes: isLastSet && isLastExercise ? elapsedSec : seance.dureeSecondes,
      exercices: updatedExercices,
      ...(nextRestEndMs !== undefined ? { restEndTimeMs: nextRestEndMs } : {}),
    };

    onUpdateSeance(updatedSeance);

    setRepsInput('');
    if (isLastSet) {
      setExIndex((i) => i + 1);
      setSerieIndex(0);
    } else {
      setSerieIndex((s) => s + 1);
    }

    if (nextRestEndMs !== undefined) {
      chimePlayedRef.current = false;
      setRestEndTime(nextRestEndMs);
      setSecondsLeft(Math.max(1, Math.ceil((nextRestEndMs - Date.now()) / 1000)));
    } else {
      setRestEndTime(null);
      setSecondsLeft(0);
    }
  };

  const handleReplaceCurrentExercise = (newEx: ExerciceCatalogItem) => {
    if (!currentExercice) return;
    const updatedExercices = seance.exercices.map((ex, idx) =>
      idx === exIndex
        ? {
            ...ex,
            exerciceId: newEx.id,
            nom: newEx.nom,
            materiel: newEx.materiel,
            muscles: newEx.muscles.map((m) => ({ ...m })),
            statut: 'en_cours' as const,
            series: ex.series.map((sr) => ({
              ...sr,
              charge: null,
              repetitions: null,
              statut: 'en_attente' as const,
            })),
          }
        : ex,
    );
    onUpdateSeance({
      ...seance,
      startedAtMs: sessionStartMs,
      exercices: updatedExercices,
    });
    setSerieIndex(0);
    setRepsInput('');
    setErrorMsg(null);
    setPrBanner(null);
    setReplaceModalOpen(false);
    setCatalogPickerOpen(false);
  };

  const handleApplyLastPerf = () => {
    if (!matchingLastSet) return;
    setChargeInput(String(matchingLastSet.charge ?? 0));
    if (matchingLastSet.repetitions !== null) {
      setRepsInput(String(matchingLastSet.repetitions));
    }
    setErrorMsg(null);
  };

  const handleSkipExercise = () => {
    if (!currentExercice) return;
    const isLastExercise = exIndex + 1 >= seance.exercices.length;
    const updatedExercices = seance.exercices.map((ex, idx) => {
      if (idx === exIndex) {
        return {
          ...ex,
          statut: (ex.series.some((s) => s.statut === 'validee') ? 'termine' : 'non_effectue') as typeof ex.statut,
          series: ex.series.map((s) =>
            s.statut === 'en_attente' ? { ...s, statut: 'non_effectuee' as const } : s,
          ),
        };
      }
      if (!isLastExercise && idx === exIndex + 1) {
        return { ...ex, statut: 'en_cours' as const };
      }
      return ex;
    });

    const updatedSeance: Seance = {
      ...withoutRestEndTime(seance),
      startedAtMs: sessionStartMs,
      statut: isLastExercise ? 'terminee' : 'en_cours',
      dureeSecondes: isLastExercise
        ? computeSeanceElapsedSeconds(sessionStartMs)
        : seance.dureeSecondes,
      exercices: updatedExercices,
    };
    onUpdateSeance(updatedSeance);
    setRestEndTime(null);
    setSecondsLeft(0);
    setExIndex((i) => i + 1);
    setSerieIndex(0);
  };

  const adjustCharge = (delta: number) => {
    const cur = Number(chargeInput.replace(',', '.')) || 0;
    const next = Math.max(0, Math.round((cur + delta) * 10) / 10);
    setChargeInput(String(next));
  };

  const adjustReps = (delta: number) => {
    const cur = parseInt(repsInput, 10) || (currentExercice?.repetitionsMin ?? 10);
    const next = Math.max(1, cur + delta);
    setRepsInput(String(next));
  };

  if (isCompleted) {
    const totalVolume = computeSeanceVolume(seance);
    const totalValidSets = seance.exercices.reduce(
      (sum, ex) => sum + ex.series.filter((s) => s.statut === 'validee').length,
      0,
    );
    const effectiveDurationSec =
      typeof seance.dureeSecondes === 'number' && Number.isFinite(seance.dureeSecondes)
        ? seance.dureeSecondes
        : computeSeanceElapsedSeconds(sessionStartMs);
    const actualMinutes = Math.max(1, Math.round(effectiveDurationSec / 60));

    const fatigueLabels =
      lang === 'en'
        ? ['Very fresh', 'Fresh', 'Normal', 'Tired', 'Exhausted']
        : ['Très frais', 'Frais', 'Normal', 'Fatigué', 'Épuisé'];

    const handleCompleteConfirm = () => {
      const trimmedNote = commentairePostSeance.trim();
      onFinishAndClose({
        ...withoutRestEndTime(seance),
        startedAtMs: sessionStartMs,
        statut: 'terminee',
        dureeSecondes: effectiveDurationSec,
        ...(rpeGlobal !== undefined ? { rpeGlobal } : {}),
        ...(fatigueRessentie !== undefined ? { fatigueRessentie } : {}),
        ...(trimmedNote ? { commentairePostSeance: trimmedNote } : {}),
      });
    };

    return (
      <div className="max-w-lg mx-auto py-8 px-4 space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-16 w-16 rounded-full bg-[#35D07F]/15 flex items-center justify-center text-[#35D07F]">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">
              {tr('SÉANCE TERMINÉE !', 'WORKOUT COMPLETE!')}
            </h1>
            <p className="mt-1.5 text-sm text-[#A1A1AA]">
              {seance.adaptation
                ? tr(
                    `Séance adaptée (${seance.adaptation.tempsDisponibleMin} min) terminée. Tes séries ont été sauvegardées.`,
                    `Adapted workout (${seance.adaptation.tempsDisponibleMin} min) complete. Your sets have been saved.`,
                  )
                : tr(
                    'Bravo ! Toutes tes séries enregistrées ont été sauvegardées.',
                    'Great job! All your logged sets have been saved.',
                  )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-left">
          <div className="rounded-2xl bg-[#17171F] border border-white/[0.08] p-3.5">
            <p className="text-[11px] text-[#A1A1AA]">{tr('Volume total', 'Total volume')}</p>
            <p className="mt-1 text-lg sm:text-xl font-bold text-[#8B5CF6] tabular-nums">
              {totalVolume} kg
            </p>
          </div>
          <div className="rounded-2xl bg-[#17171F] border border-white/[0.08] p-3.5">
            <p className="text-[11px] text-[#A1A1AA]">{tr('Séries', 'Sets')}</p>
            <p className="mt-1 text-lg sm:text-xl font-bold text-[#35D07F] tabular-nums">
              {totalValidSets}
            </p>
          </div>
          <div className="rounded-2xl bg-[#17171F] border border-white/[0.08] p-3.5">
            <p className="text-[11px] text-[#A1A1AA]">{tr('Durée réelle', 'Actual duration')}</p>
            <p className="mt-1 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatDurationMinutes(actualMinutes)}
            </p>
          </div>
        </div>

        {sessionPrs.length > 0 && (
          <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-4 space-y-2 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-[#FBBF24] flex items-center gap-1.5">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              {lang === 'en'
                ? `${sessionPrs.length} new personal record${sessionPrs.length > 1 ? 's' : ''}!`
                : `${sessionPrs.length} nouveau${sessionPrs.length > 1 ? 'x' : ''} record${sessionPrs.length > 1 ? 's' : ''} battu${sessionPrs.length > 1 ? 's' : ''} !`}
            </p>
            <ul className="space-y-1 text-xs text-[#F5F5F7]">
              {sessionPrs.map((pr, idx) => (
                <li key={idx}>
                  <strong className="text-white">{pr.exerciseName}</strong> · {pr.detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Post-workout RPE & Fatigue feedback for adaptive engine */}
        <div className="rounded-3xl bg-[#17171F] border border-white/[0.08] p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#F5F5F7]">
                {tr('Difficulté ressentie (RPE)', 'Perceived difficulty (RPE)')}
              </span>
              <span className="text-xs text-[#B794F6] font-semibold tabular-nums">
                {rpeGlobal ? `${rpeGlobal} / 10` : tr('Optionnel', 'Optional')}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[6, 7, 8, 9, 10].map((val) => {
                const active = rpeGlobal === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRpeGlobal(active ? undefined : val)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums border transition-colors ${
                      active
                        ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                        : 'bg-[#23232E] border-transparent text-[#F5F5F7] hover:bg-[#2C2C3A]'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              {tr(
                '6 = facile · 8 = 2 reps en réserve · 10 = effort maximal',
                '6 = easy · 8 = 2 reps in reserve · 10 = max effort',
              )}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#F5F5F7]">
                {tr('État de fatigue après la séance', 'Fatigue level after workout')}
              </span>
              <span className="text-xs text-[#35D07F] font-semibold">
                {fatigueRessentie ? fatigueLabels[fatigueRessentie - 1] : tr('Optionnel', 'Optional')}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lvl) => {
                const active = fatigueRessentie === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setFatigueRessentie(active ? undefined : lvl)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums border transition-colors ${
                      active
                        ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                        : 'bg-[#23232E] border-transparent text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {lvl}/5
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            maxLength={200}
            value={commentairePostSeance}
            onChange={(e) => setCommentairePostSeance(e.target.value)}
            placeholder={tr(
              'Ressenti ou note rapide (optionnel)...',
              'Feeling or quick note (optional)...',
            )}
            className="w-full min-h-[42px] rounded-xl bg-[#23232E] px-3.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
          />
        </div>

        <button
          type="button"
          onClick={handleCompleteConfirm}
          className="w-full min-h-[54px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-sm"
        >
          {tr('TERMINER', 'FINISH')}
        </button>
      </div>
    );
  }

  if (!currentExercice || !currentSerie) return null;

  const catalogItem = EXERCICES_BY_ID.get(currentExercice.exerciceId);
  const currentExerciseDisplayName =
    getLocalizedExerciseName(currentExercice.exerciceId, lang) || currentExercice.nom;
  const currentExerciseSteps = getLocalizedExerciseInstructions(currentExercice.exerciceId, lang);
  const progressPct = ((exIndex + 1) / seance.exercices.length) * 100;
  const restActive = restEndTime !== null && secondsLeft > 0;
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-5 pb-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitWithoutClosing}
            aria-label={tr(
              'Revenir (la séance reste en cours)',
              'Go back (workout stays in progress)',
            )}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#17171F] border border-white/[0.08] flex items-center justify-center text-white hover:bg-[#23232E] shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white truncate">
              {seance.nomProgramme}
            </h1>
            <p className="text-xs font-bold tracking-wider text-[#B794F6] tabular-nums">
              {tr('EXERCICE', 'EXERCISE')} {exIndex + 1} / {seance.exercices.length}
              {seance.adaptation
                ? tr(
                    ` · Adaptée (${seance.adaptation.tempsDisponibleMin} min · repos ${seance.adaptation.dureeReposSec}s)`,
                    ` · Adapted (${seance.adaptation.tempsDisponibleMin} min · rest ${seance.adaptation.dureeReposSec}s)`,
                  )
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmAbandonOpen(true)}
          className="min-h-[44px] px-3.5 rounded-xl border border-[#EF4444]/60 text-[#EF4444] hover:bg-[#EF4444]/10 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          {tr('ABANDONNER', 'ABANDON')}
        </button>
      </div>

      {/* Progress bar */}
      <div className="w-full h-2 rounded-full bg-[#23232E] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#8B5CF6] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Rest Timer */}
      {restActive && (
        <div className="rounded-[20px] bg-[#23232E] border border-[#8B5CF6] p-5 text-center space-y-3.5">
          <div className="flex items-center justify-center gap-2 text-xs font-bold tracking-[0.08em] text-[#B794F6]">
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{tr('TEMPS DE REPOS', 'REST TIMER')}</span>
          </div>

          <p className="text-[44px] leading-none font-bold text-white font-mono-nums">
            {mins}:{secs}
          </p>

          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => adjustRest(-15)}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#17171F] text-xs font-semibold text-white/90 hover:bg-[#0B0B0F] tabular-nums"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={skipRest}
              className="flex-1 max-w-[220px] min-h-[44px] px-4 rounded-xl border border-[#8B5CF6] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-[#8B5CF6]/15"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              {tr('PASSER LE REPOS', 'SKIP REST')}
            </button>
            <button
              type="button"
              onClick={() => adjustRest(15)}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#17171F] text-xs font-semibold text-white/90 hover:bg-[#0B0B0F] tabular-nums"
            >
              +15s
            </button>
          </div>
        </div>
      )}

      {prBanner && (
        <div className="rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/50 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Trophy className="h-5 w-5 text-[#FBBF24] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FBBF24]">
                {tr('Nouveau record !', 'New record!')}
              </p>
              <p className="text-xs text-[#F5F5F7] truncate">
                {prBanner.exerciseName} · {prBanner.detail}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPrBanner(null)}
            aria-label={tr('Fermer la notification de record', 'Dismiss record notification')}
            className="text-[#A1A1AA] hover:text-white p-1 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-column layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-start justify-between gap-2.5">
            <h2 className="text-2xl font-bold text-white leading-snug">
              {currentExerciseDisplayName}
            </h2>
            <button
              type="button"
              onClick={() => setReplaceModalOpen(true)}
              className="min-h-[38px] px-3 rounded-xl bg-[#23232E] hover:bg-[#35234F] border border-white/[0.08] text-xs font-semibold text-[#B794F6] hover:text-white flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Remplacer', 'Replace')}
            </button>
          </div>

          {(() => {
            const limitations = db.profile?.limitations ?? [];
            if (!catalogItem || limitations.length === 0) return null;
            const safety = assessExerciseSafety(catalogItem, limitations);
            if (safety.verdict === 'compatible') return null;
            const isIncompat = safety.verdict === 'incompatible';
            return (
              <div
                className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${
                  isIncompat
                    ? 'bg-[#EF4444]/12 border-[#EF4444]/50 text-[#FEE2E2]'
                    : 'bg-[#F59E0B]/12 border-[#F59E0B]/50 text-[#FEF3C7]'
                }`}
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      isIncompat ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {isIncompat
                        ? tr(
                            'Exercice incompatible avec tes limitations déclarées',
                            'Exercise incompatible with your declared limitations',
                          )
                        : tr(
                            'Prudence recommandée pour tes articulations',
                            'Caution recommended for your joints',
                          )}
                    </p>
                    <p className="opacity-90">
                      {localizeServiceMessage(safety.summaryReason, lang)}
                    </p>
                    <p className="text-[11px] opacity-75">
                      {localizeServiceMessage(NON_MEDICAL_SAFETY_DISCLAIMER, lang)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          <ExerciseMedia
            src={catalogItem?.illustration}
            fallbackSrc={catalogItem?.fallbackIllustration ?? catalogItem?.previewImage}
            fallbackSources={catalogItem?.illustrationFallbacks}
            alt={currentExerciseDisplayName}
            heightClass="h-56 sm:h-64"
          />

          <div className="flex flex-wrap gap-2">
            {currentExercice.muscles.map((m) => (
              <MuscleTag
                key={m.muscle}
                muscle={m.muscle}
                role={m.role}
                size="md"
              />
            ))}
          </div>

          {currentExerciseSteps.length > 0 && (
            <div className="rounded-2xl bg-[#17171F] border border-white/[0.08] p-3.5">
              <button
                type="button"
                onClick={() => setInstructionsOpen((v) => !v)}
                className="w-full min-h-[36px] flex items-center justify-between text-xs font-semibold text-[#B794F6] hover:text-white transition-colors"
              >
                <span>{tr("Conseils d'exécution", 'Execution tips')}</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${instructionsOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {instructionsOpen && (
                <ol className="mt-2.5 space-y-1.5 text-xs text-[#F5F5F7]/85 leading-relaxed">
                  {currentExerciseSteps.map((step, i) => (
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

        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm font-bold tracking-wider text-[#B794F6] tabular-nums">
              {tr('SÉRIE', 'SET')} {serieIndex + 1} / {currentExercice.series.length}
            </p>
            <div className="flex items-center gap-2.5 text-xs tabular-nums flex-wrap">
              {targetChargeKg !== null && (
                <span className="text-[#35D07F] font-semibold">
                  {tr('Cible :', 'Target:')} {targetChargeKg} kg
                </span>
              )}
              {matchingLastSet && (
                <div className="inline-flex items-center gap-2">
                  <span className="text-[#A1A1AA]">
                    {tr('Dernière fois :', 'Last time:')}{' '}
                    <strong className="text-[#F5F5F7]">
                      {matchingLastSet.charge ?? 0} kg × {matchingLastSet.repetitions ?? 0}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={restActive}
                    onClick={handleApplyLastPerf}
                    className="min-h-[28px] px-2.5 rounded-lg bg-[#35234F] hover:bg-[#432B63] disabled:opacity-40 text-[11px] font-bold text-[#B794F6] hover:text-white inline-flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {tr('Reprendre', 'Reuse')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Series indicators */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {currentExercice.series.map((sr, idx) => {
              const isCurrent = idx === serieIndex;
              const isDone = sr.statut === 'validee';
              return (
                <div
                  key={sr.id}
                  className={`rounded-xl px-3 py-2 text-xs tabular-nums border ${
                    isCurrent
                      ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white font-bold'
                      : isDone
                        ? 'bg-[#35D07F]/15 border-[#35D07F]/40 text-[#35D07F]'
                        : 'bg-[#17171F] border-white/[0.06] text-[#A1A1AA]'
                  }`}
                >
                  <div>
                    {tr('Série', 'Set')} {sr.numero}
                  </div>
                  <div className="text-[11px] opacity-90">
                    {isDone
                      ? `${sr.charge ?? 0}kg × ${sr.repetitions}`
                      : isCurrent
                        ? tr('En cours', 'Current')
                        : tr('À faire', 'Up next')}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Entry card */}
          <div className="rounded-[22px] bg-[#17171F] border border-white/[0.08] p-5 space-y-5">
            <p className="text-sm text-white/75 tabular-nums">
              {tr(
                `Objectif : ${currentExercice.repetitionsMin} à ${currentExercice.repetitionsMax} répétitions`,
                `Target: ${currentExercice.repetitionsMin} to ${currentExercice.repetitionsMax} reps`,
              )}
            </p>

            {/* Weight input with steppers */}
            <div className="space-y-2">
              <label htmlFor="input-charge" className="text-sm font-medium text-white block">
                {tr(
                  'Poids utilisé (kg) — 0 si poids du corps',
                  'Weight used (kg) — 0 for bodyweight',
                )}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={restActive}
                  onClick={() => adjustCharge(-2.5)}
                  aria-label={tr('Retirer 2.5 kg', 'Subtract 2.5 kg')}
                  className="min-h-[48px] min-w-[48px] rounded-2xl bg-[#23232E] text-white hover:bg-[#2E2E3C] disabled:opacity-40 flex items-center justify-center"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  id="input-charge"
                  type="text"
                  inputMode="decimal"
                  disabled={restActive}
                  value={chargeInput}
                  onChange={(e) => setChargeInput(e.target.value)}
                  placeholder={tr('Ex : 20', 'e.g. 20')}
                  className="flex-1 min-h-[48px] rounded-2xl bg-[#23232E] px-4 text-base font-semibold text-white text-center tabular-nums placeholder:text-white/35 disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={restActive}
                  onClick={() => adjustCharge(2.5)}
                  aria-label={tr('Ajouter 2.5 kg', 'Add 2.5 kg')}
                  className="min-h-[48px] min-w-[48px] rounded-2xl bg-[#23232E] text-white hover:bg-[#2E2E3C] disabled:opacity-40 flex items-center justify-center"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Reps input with steppers */}
            <div className="space-y-2">
              <label htmlFor="input-reps" className="text-sm font-medium text-white block">
                {tr('Répétitions effectuées', 'Completed reps')}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={restActive}
                  onClick={() => adjustReps(-1)}
                  aria-label={tr('Retirer 1 répétition', 'Subtract 1 rep')}
                  className="min-h-[48px] min-w-[48px] rounded-2xl bg-[#23232E] text-white hover:bg-[#2E2E3C] disabled:opacity-40 flex items-center justify-center"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  id="input-reps"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={500}
                  disabled={restActive}
                  value={repsInput}
                  onChange={(e) => setRepsInput(e.target.value)}
                  placeholder={tr('Ex : 12', 'e.g. 12')}
                  className="flex-1 min-h-[48px] rounded-2xl bg-[#23232E] px-4 text-base font-semibold text-white text-center tabular-nums placeholder:text-white/35 disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={restActive}
                  onClick={() => adjustReps(1)}
                  aria-label={tr('Ajouter 1 répétition', 'Add 1 rep')}
                  className="min-h-[48px] min-w-[48px] rounded-2xl bg-[#23232E] text-white hover:bg-[#2E2E3C] disabled:opacity-40 flex items-center justify-center"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {errorMsg && <p className="text-xs font-medium text-[#EF4444]">{errorMsg}</p>}

            <button
              type="button"
              disabled={restActive}
              onClick={handleValidateSet}
              className="w-full min-h-[54px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              {tr('VALIDER LA SÉRIE', 'LOG SET')}
            </button>

            <button
              type="button"
              onClick={handleSkipExercise}
              className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-[#A1A1AA] hover:text-white hover:bg-[#23232E] transition-colors"
            >
              {tr('Passer cet exercice', 'Skip this exercise')}
            </button>
          </div>
        </div>
      </div>

      {/* Abandon confirmation dialog */}
      {confirmAbandonOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {tr('Abandonner la séance ?', 'Abandon workout?')}
            </h3>
            <p className="text-sm text-white/75 leading-relaxed">
              {tr(
                'Ta séance sera enregistrée comme abandonnée. Les séries déjà validées seront conservées et cette séance comptera comme manquée dans tes statistiques.',
                'Your workout will be marked as abandoned. Already logged sets will be kept and this workout will count as missed in your stats.',
              )}
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAbandonOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#23232E] text-white text-xs font-bold"
              >
                {tr('CONTINUER', 'CONTINUE')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmAbandonOpen(false);
                  onAbandon(seance.id);
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-[#EF4444] text-white text-xs font-bold"
              >
                {tr('ABANDONNER', 'ABANDON')}
              </button>
            </div>
          </div>
        </div>
      )}

      {replaceModalOpen && (
        <SimilarExerciseModal
          exerciseId={currentExercice.exerciceId}
          salle={programmeSalle}
          excludeIds={usedExerciseIdsInSeance}
          profile={db.profile}
          onSelectReplacement={handleReplaceCurrentExercise}
          onOpenFullCatalog={() => {
            setReplaceModalOpen(false);
            setCatalogPickerOpen(true);
          }}
          onClose={() => setReplaceModalOpen(false)}
        />
      )}

      {catalogPickerOpen && (
        <ExercisePickerModal
          selectedId={currentExercice.exerciceId}
          excludedIds={usedExerciseIdsInSeance}
          salles={db.salles ?? []}
          initialSalleId={programmeSalle?.id ?? null}
          profile={db.profile}
          onSelect={handleReplaceCurrentExercise}
          onClose={() => setCatalogPickerOpen(false)}
        />
      )}
    </div>
  );
}
