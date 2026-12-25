import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getCachedMediaUrl, resolveMediaUrl } from '../lib/imageUpload';

interface AvatarProps {
  initials: string;
  color: string;
  src?: string;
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
  src,
  name,
  size = 'md',
  className = '',
}: AvatarProps) {
  const isMediaRef = Boolean(src && src.startsWith('media://'));
  const cached = isMediaRef ? getCachedMediaUrl(src) : null;
  const [resolvedSrc, setResolvedSrc] = useState<string>(
    isMediaRef ? cached || '' : src || ''
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc('');
      return;
    }
    if (!src.startsWith('media://')) {
      setResolvedSrc(src);
      return;
    }
    const hit = getCachedMediaUrl(src);
    if (hit) {
      setResolvedSrc(hit);
      return;
    }
    let cancelled = false;
    resolveMediaUrl(src)
      .then((dataUrl) => {
        if (!cancelled) setResolvedSrc(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (src && resolvedSrc && !failed) {
    return (
      <img
        src={resolvedSrc}
        alt={name ? `صورة ${name}` : 'صورة العضو'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-[#E8EDF2] dark:bg-[#1E2A3A] ${className}`}
      />
    );
  }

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
  const isMediaRef = Boolean(src && src.startsWith('media://'));
  const cached = isMediaRef ? getCachedMediaUrl(src) : null;
  const [resolvedSrc, setResolvedSrc] = useState<string>(
    isMediaRef ? cached || '' : src || ''
  );
  const [loadingMedia, setLoadingMedia] = useState<boolean>(isMediaRef && !cached);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc('');
      setLoadingMedia(false);
      return;
    }
    if (!src.startsWith('media://')) {
      setResolvedSrc(src);
      setLoadingMedia(false);
      return;
    }
    const hit = getCachedMediaUrl(src);
    if (hit) {
      setResolvedSrc(hit);
      setLoadingMedia(false);
      return;
    }
    let cancelled = false;
    setLoadingMedia(true);
    resolveMediaUrl(src)
      .then((dataUrl) => {
        if (!cancelled) {
          setResolvedSrc(dataUrl);
          setLoadingMedia(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setLoadingMedia(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (loadingMedia) {
    return (
      <div
        className={`${aspectClass} ${className} bg-[#E8EDF2] dark:bg-[#1E2A3A] animate-pulse`}
        aria-label={alt}
      />
    );
  }

  if (!src || !resolvedSrc || failed) {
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
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
      loading="lazy"
    />
  );
}
