import { useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { getMuscleIconPath } from '../data/catalog';
import { getLocalizedMuscle, getLocalizedRole, useI18n } from '../i18n';

export type MuscleTagSize = 'sm' | 'md' | 'lg';

interface MuscleTagProps {
  muscle: string;
  role?: 'principal' | 'secondaire';
  size?: MuscleTagSize;
}

const ICON_BOX_CLASSES: Record<MuscleTagSize, string> = {
  sm: 'h-12 w-12 rounded-xl p-1',
  md: 'h-16 w-16 rounded-2xl p-1',
  lg: 'h-20 w-20 rounded-2xl p-1.5',
};

const FALLBACK_ICON_CLASSES: Record<MuscleTagSize, string> = {
  sm: 'h-5 w-5',
  md: 'h-7 w-7',
  lg: 'h-8 w-8',
};

export function MuscleTag({ muscle, role, size = 'sm' }: MuscleTagProps) {
  const { lang } = useI18n();
  const [imgError, setImgError] = useState(false);
  const iconPath = getMuscleIconPath(muscle);
  const isPrimary = role === 'principal';
  const isSecondary = role === 'secondaire';

  const containerClasses = isPrimary
    ? 'bg-[#281C3E] border-[#7C3AED] text-white'
    : isSecondary
      ? 'bg-[#23232E] border-white/[0.14] text-[#E4E4E7]'
      : 'bg-[#23232E] border-white/[0.08] text-[#F5F5F7]';

  const tileClasses = isPrimary
    ? 'bg-[#F3F0FA] ring-2 ring-[#5B21B6]'
    : isSecondary
      ? 'bg-[#F3F0FA] ring-1 ring-[#7C3AED]/70'
      : 'bg-[#F3F0FA] ring-1 ring-[#312E38]/15';

  return (
    <span
      className={`inline-flex items-center gap-2.5 rounded-2xl border pl-1.5 pr-3.5 py-1.5 text-xs font-medium ${containerClasses}`}
    >
      {iconPath && !imgError ? (
        <span
          className={`${ICON_BOX_CLASSES[size]} ${tileClasses} flex items-center justify-center shrink-0`}
        >
          <img
            src={iconPath}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-contain"
            onError={() => setImgError(true)}
          />
        </span>
      ) : (
        <span
          className={`${ICON_BOX_CLASSES[size]} bg-[#2C2541] flex items-center justify-center shrink-0`}
        >
          <Dumbbell
            className={`${FALLBACK_ICON_CLASSES[size]} text-[#A78BFA]`}
            aria-hidden="true"
          />
        </span>
      )}
      <span className="flex flex-col leading-tight">
        <span className="whitespace-nowrap font-semibold">
          {getLocalizedMuscle(muscle, lang)}
        </span>
        {isPrimary && (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#C4B5FD] mt-0.5">
            {getLocalizedRole('principal', lang)}
          </span>
        )}
        {isSecondary && (
          <span className="text-[10px] font-medium uppercase tracking-wide text-[#A1A1AA] mt-0.5">
            {getLocalizedRole('secondaire', lang)}
          </span>
        )}
      </span>
    </span>
  );
}
