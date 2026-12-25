import { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface AvatarProps {
  initials: string;
  color: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-xl',
  xl: 'w-24 h-24 text-2xl',
};

export function Avatar({
  initials,
  color,
  name,
  size = 'md',
  className = '',
}: AvatarProps) {
  return (
    <div
      role="img"
      aria-label={name ? `صورة ${name}` : 'صورة العضو'}
      style={{ backgroundColor: color || '#1B2D45' }}
      className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center text-white font-bold shrink-0 select-none tracking-tight ${className}`}
    >
      <span>{initials.slice(0, 2)}</span>
    </div>
  );
}

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
}

export function SafeImage({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[4/3]',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${aspectClass} ${className} bg-[#E8EDF2] dark:bg-[#1E2A3A] flex flex-col items-center justify-center gap-2 text-[#5A6778] dark:text-[#9AA8BC]`}
      >
        <ImageOff className="w-6 h-6 opacity-60" />
        <span className="text-xs font-medium px-4 text-center">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
      loading="lazy"
    />
  );
}
