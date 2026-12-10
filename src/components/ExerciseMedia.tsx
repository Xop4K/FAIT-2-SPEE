import { useEffect, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { isSafeImageUrl, matchCachedMediaUrl } from '../services/mediaCache';

interface ExerciseMediaProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  heightClass?: string;
}

export function ExerciseMedia({
  src,
  fallbackSrc,
  alt,
  heightClass = 'h-48',
}: ExerciseMediaProps) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'failed'>('primary');
  const [cachedObjectUrl, setCachedObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    setStage('primary');
  }, [src, fallbackSrc]);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setCachedObjectUrl(null);

    if (!src) return;
    void matchCachedMediaUrl(src).then((objUrl) => {
      if (!active) {
        if (objUrl) URL.revokeObjectURL(objUrl);
        return;
      }
      if (objUrl) {
        createdUrl = objUrl;
        setCachedObjectUrl(objUrl);
      }
    });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src]);

  const safeSrc = isSafeImageUrl(src) ? src : undefined;
  const safeFallback = isSafeImageUrl(fallbackSrc) ? fallbackSrc : undefined;
  const activeSrc =
    cachedObjectUrl ??
    (stage === 'primary' ? safeSrc : stage === 'fallback' ? safeFallback : undefined);

  if (!activeSrc || (!cachedObjectUrl && stage === 'failed')) {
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
        src={activeSrc}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain"
        onError={() => {
          if (cachedObjectUrl) {
            setCachedObjectUrl(null);
            return;
          }
          if (stage === 'primary' && fallbackSrc && fallbackSrc !== src) {
            setStage('fallback');
          } else {
            setStage('failed');
          }
        }}
      />
    </div>
  );
}
