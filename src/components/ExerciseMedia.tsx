import { useEffect, useMemo, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { isSafeImageUrl, matchCachedMediaUrl } from '../services/mediaCache';

interface ExerciseMediaProps {
  src?: string;
  fallbackSrc?: string;
  fallbackSources?: string[];
  alt: string;
  heightClass?: string;
  loading?: 'eager' | 'lazy';
}

export function buildOrderedMediaCandidates(
  src?: string,
  fallbackSources?: string[],
  fallbackSrc?: string,
): string[] {
  const raw = [src, ...(fallbackSources ?? []), fallbackSrc];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (!isSafeImageUrl(item)) continue;
    const trimmed = item.trim();
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function ExerciseMedia({
  src,
  fallbackSrc,
  fallbackSources,
  alt,
  heightClass = 'h-48',
  loading = 'eager',
}: ExerciseMediaProps) {
  const candidates = useMemo(
    () => buildOrderedMediaCandidates(src, fallbackSources, fallbackSrc),
    [src, fallbackSrc, fallbackSources],
  );
  const candidatesKey = candidates.join('|');

  const [candidateIndex, setCandidateIndex] = useState(0);
  const [cachedMatch, setCachedMatch] = useState<{
    candidateUrl: string;
    objectUrl: string;
  } | null>(null);
  const [bypassedCacheUrl, setBypassedCacheUrl] = useState<string | null>(null);

  useEffect(() => {
    setCandidateIndex(0);
    setBypassedCacheUrl(null);
  }, [candidatesKey]);

  const activeCandidate = candidates[candidateIndex];

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setCachedMatch(null);

    if (!activeCandidate || bypassedCacheUrl === activeCandidate) {
      return;
    }

    void matchCachedMediaUrl(activeCandidate).then((objUrl) => {
      if (!active) {
        if (objUrl) URL.revokeObjectURL(objUrl);
        return;
      }
      if (objUrl) {
        createdUrl = objUrl;
        setCachedMatch({ candidateUrl: activeCandidate, objectUrl: objUrl });
      }
    });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [activeCandidate, bypassedCacheUrl]);

  const usingCachedBlob =
    cachedMatch !== null &&
    cachedMatch.candidateUrl === activeCandidate &&
    bypassedCacheUrl !== activeCandidate;

  const activeSrc = usingCachedBlob ? cachedMatch.objectUrl : activeCandidate;

  if (!activeSrc) {
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl bg-[#23232E] flex flex-col items-center justify-center gap-2 text-[#A1A1AA] border border-white/[0.06]`}
      >
        <Dumbbell className="h-8 w-8 text-[#8B5CF6]" aria-hidden="true" />
        <span className="text-xs font-medium text-[#A1A1AA] px-4 text-center truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`w-full ${heightClass} rounded-2xl bg-[#23232E] overflow-hidden flex items-center justify-center`}
    >
      <img
        key={activeSrc}
        src={activeSrc}
        alt={alt}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain"
        onError={() => {
          if (usingCachedBlob && activeCandidate) {
            setBypassedCacheUrl(activeCandidate);
            setCachedMatch(null);
            return;
          }
          setCandidateIndex((prev) => prev + 1);
        }}
      />
    </div>
  );
}
