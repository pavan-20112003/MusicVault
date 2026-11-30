import React, { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface SafeArtworkProps {
  src?: string;
  alt: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<NonNullable<SafeArtworkProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-11 h-11 rounded-lg',
  lg: 'w-16 h-16 rounded-xl',
  xl: 'w-28 h-28 rounded-xl',
};

export function SafeArtwork({ src, alt, className = '', size = 'md' }: SafeArtworkProps) {
  const [failed, setFailed] = useState(false);

  const isSafeUrl =
    Boolean(src) &&
    (src!.startsWith('/') || src!.startsWith('https://') || src!.startsWith('http://'));

  if (!isSafeUrl || failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} ${className} shrink-0 flex items-center justify-center bg-gradient-to-br from-[#161D30] to-[#0B101D] border border-slate-200 dark:border-white/10 text-violet-400`}
        aria-label={alt}
      >
        <Disc3 className="w-1/2 h-1/2 opacity-75" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} ${className} shrink-0 object-cover bg-[#13192B] border border-slate-200 dark:border-white/10`}
    />
  );
}
