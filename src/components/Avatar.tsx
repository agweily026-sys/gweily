import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageOff, X } from 'lucide-react';
import { getCachedMediaUrl, resolveMediaUrl } from '../lib/imageUpload';

export function ImageLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const content = (
    <div
      className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'عرض الصورة'}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق العرض"
        className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-colors"
      >
        <X className="w-5 h-5" />
      </button>
      <div
        className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl"
        />
        {alt && (
          <p className="text-center text-sm text-white/90 max-w-2xl px-4">
            {alt}
          </p>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(content, document.body)
    : content;
}

interface AvatarProps {
  initials: string;
  color: string;
  src?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  zoomable?: boolean;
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
  zoomable = false,
}: AvatarProps) {
  const isMediaRef = Boolean(src && src.startsWith('media://'));
  const cached = isMediaRef ? getCachedMediaUrl(src) : null;
  const [resolvedSrc, setResolvedSrc] = useState<string>(
    isMediaRef ? cached || '' : src || ''
  );
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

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
    const label = name ? `صورة ${name}` : 'صورة العضو';
    return (
      <>
        <img
          src={resolvedSrc}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          onClick={
            zoomable
              ? (e) => {
                  e.stopPropagation();
                  setOpen(true);
                }
              : undefined
          }
          className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-[#E8EDF2] dark:bg-[#1E2A3A] ${
            zoomable ? 'cursor-zoom-in hover:opacity-95 transition-opacity' : ''
          } ${className}`}
        />
        {open && (
          <ImageLightbox
            src={resolvedSrc}
            alt={label}
            onClose={() => setOpen(false)}
          />
        )}
      </>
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
  zoomable?: boolean;
}

export function SafeImage({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[4/3]',
  zoomable = false,
}: SafeImageProps) {
  const isMediaRef = Boolean(src && src.startsWith('media://'));
  const cached = isMediaRef ? getCachedMediaUrl(src) : null;
  const [resolvedSrc, setResolvedSrc] = useState<string>(
    isMediaRef ? cached || '' : src || ''
  );
  const [loadingMedia, setLoadingMedia] = useState<boolean>(isMediaRef && !cached);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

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
    <>
      <img
        src={resolvedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onClick={
          zoomable
            ? (e) => {
                e.stopPropagation();
                setOpen(true);
              }
            : undefined
        }
        className={`${className} object-cover ${
          zoomable ? 'cursor-zoom-in hover:opacity-95 transition-opacity' : ''
        }`}
        loading="lazy"
      />
      {open && (
        <ImageLightbox
          src={resolvedSrc}
          alt={alt}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
