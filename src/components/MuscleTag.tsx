import { useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { getMuscleIconPath } from '../data/catalog';

interface MuscleTagProps {
  muscle: string;
}

export function MuscleTag({ muscle }: MuscleTagProps) {
  const [imgError, setImgError] = useState(false);
  const iconPath = getMuscleIconPath(muscle);

  return (
    <span className="inline-flex items-center gap-2.5 rounded-2xl bg-[#23232E] border border-white/[0.06] pl-1.5 pr-3 py-1.5 text-xs font-medium text-[#F5F5F7]">
      {iconPath && !imgError ? (
        <span className="h-9 w-9 rounded-xl bg-[#E6E4EE] flex items-center justify-center p-1 shrink-0">
          <img
            src={iconPath}
            alt=""
            aria-hidden="true"
            className="h-7 w-7 object-contain"
            onError={() => setImgError(true)}
          />
        </span>
      ) : (
        <span className="h-9 w-9 rounded-xl bg-[#2C2541] flex items-center justify-center shrink-0">
          <Dumbbell className="h-4.5 w-4.5 text-[#A78BFA]" aria-hidden="true" />
        </span>
      )}
      <span className="whitespace-nowrap">{muscle}</span>
    </span>
  );
}
