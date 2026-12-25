import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { FAMILY_ID } from './assets';
import { app, auth, db, isValidFirestoreId } from './firebase';

export const storage = getStorage(app);
storage.maxUploadRetryTime = 5000;
storage.maxOperationRetryTime = 5000;

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|gif|bmp|jfif|heic|heif|avif)$/i;
const MAX_INPUT_BYTES = 20 * 1024 * 1024; // 20MB before compression
const MAX_STORAGE_BYTES = 5 * 1024 * 1024; // 5MB Firebase Storage limit
const MAX_FIRESTORE_DATA_URL_LENGTH = 720_000; // safely below 1MB Firestore doc limit
const MAX_DIMENSION = 1280;
const STORAGE_TIMEOUT_MS = 6000;

// In-session flag so subsequent uploads skip waiting on Storage if unavailable
let storageUnavailableInSession = false;

// Cache resolved media:// URLs so each image doc is only fetched once per session
const mediaCache = new Map<string, string>();
const mediaInFlight = new Map<string, Promise<string>>();

export interface CompressedUploadResult {
  url: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  if (ALLOWED_EXTENSIONS.test(file.name || '')) return true;
  return false;
}

async function readImageElement(file: File): Promise<HTMLImageElement> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة من الجهاز.'));
    reader.readAsDataURL(file);
  });

  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('تعذر فتح هذه الصورة. يرجى تجربة صورة بصيغة JPG أو PNG أو WebP.'));
    el.src = dataUrl;
  });
}

function renderCompressedCanvas(
  img: HTMLImageElement,
  maxDimension: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDimension) / width));
      width = maxDimension;
    } else {
      width = Math.max(1, Math.round((width * maxDimension) / height));
      height = maxDimension;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة ضغط الصورة في المتصفح.');
  // Fill white background for PNGs with transparency converted to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

export async function compressImageFile(file: File): Promise<{
  blob: Blob;
  img: HTMLImageElement;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}> {
  if (!isSupportedImageFile(file)) {
    throw new Error('صيغة الملف غير مدعومة. يرجى اختيار صورة من الجهاز (JPG / PNG / WebP).');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('حجم الصورة الأصلي كبير جداً (الحد الأقصى 20 ميجابايت قبل الضغط).');
  }

  const img = await readImageElement(file);
  const { canvas, width, height } = renderCompressedCanvas(img, MAX_DIMENSION);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) reject(new Error('فشل ضغط الصورة.'));
        else resolve(result);
      },
      'image/jpeg',
      0.78
    );
  });

  if (blob.size > MAX_STORAGE_BYTES) {
    throw new Error('الصورة بعد الضغط لا تزال تتجاوز الحد المسموح (5 ميجابايت).');
  }

  return {
    blob,
    img,
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height,
  };
}

function buildCompactDataUrl(img: HTMLImageElement): {
  dataUrl: string;
  approxBytes: number;
  width: number;
  height: number;
} {
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1080, quality: 0.78 },
    { maxDim: 960, quality: 0.72 },
    { maxDim: 860, quality: 0.65 },
    { maxDim: 760, quality: 0.58 },
    { maxDim: 640, quality: 0.52 },
    { maxDim: 540, quality: 0.45 },
  ];

  for (const attempt of attempts) {
    const { canvas, width, height } = renderCompressedCanvas(img, attempt.maxDim);
    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    if (dataUrl.length <= MAX_FIRESTORE_DATA_URL_LENGTH) {
      const base64Len = dataUrl.split(',')[1]?.length || 0;
      const approxBytes = Math.round((base64Len * 3) / 4);
      return { dataUrl, approxBytes, width, height };
    }
  }

  throw new Error('تعذر تصغير الصورة بما يكفي للرفع. يرجى اختيار صورة أصغر.');
}

async function tryStorageUpload(uid: string, blob: Blob): Promise<string> {
  const safeName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const storageRef = ref(storage, `uploads/gweily/${uid}/${safeName}`);

  const uploadTask = (async () => {
    await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
    return await getDownloadURL(storageRef);
  })();

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('storage-timeout')), STORAGE_TIMEOUT_MS);
  });

  return await Promise.race([uploadTask, timeoutPromise]);
}

async function uploadToFirestoreMedia(
  uid: string,
  img: HTMLImageElement,
  originalBytes: number
): Promise<CompressedUploadResult> {
  const compact = buildCompactDataUrl(img);
  const mediaId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  await setDoc(doc(db, 'media', mediaId), {
    familyId: FAMILY_ID,
    ownerId: uid,
    dataUrl: compact.dataUrl,
    mimeType: 'image/jpeg',
    sizeBytes: Math.max(1, Math.min(compact.approxBytes, 600_000)),
    createdAt: serverTimestamp(),
  });
  const mediaUrl = `media://${mediaId}`;
  mediaCache.set(mediaUrl, compact.dataUrl);

  return {
    url: mediaUrl,
    originalBytes,
    compressedBytes: compact.approxBytes,
    width: compact.width,
    height: compact.height,
  };
}

export async function uploadCompressedFamilyImage(file: File): Promise<CompressedUploadResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('يجب تسجيل الدخول لرفع الصور.');
  }

  const compressed = await compressImageFile(file);

  if (!storageUnavailableInSession) {
    try {
      const url = await tryStorageUpload(uid, compressed.blob);
      return {
        url,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
        width: compressed.width,
        height: compressed.height,
      };
    } catch {
      storageUnavailableInSession = true;
    }
  }

  return await uploadToFirestoreMedia(uid, compressed.img, compressed.originalBytes);
}

export function getCachedMediaUrl(src?: string): string | null {
  if (!src || !src.startsWith('media://')) return null;
  return mediaCache.get(src) || null;
}

export async function resolveMediaUrl(src: string): Promise<string> {
  if (!src.startsWith('media://')) return src;
  const cached = mediaCache.get(src);
  if (cached) return cached;

  const existingPromise = mediaInFlight.get(src);
  if (existingPromise) return existingPromise;

  const mediaId = src.slice('media://'.length);
  if (!isValidFirestoreId(mediaId)) {
    throw new Error('معرف الصورة غير صالح.');
  }

  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, 'media', mediaId));
      if (!snap.exists()) {
        throw new Error('الصورة غير موجودة.');
      }
      const dataUrl = snap.data()?.dataUrl;
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        throw new Error('تنسيق الصورة غير صالح.');
      }
      mediaCache.set(src, dataUrl);
      return dataUrl;
    } finally {
      mediaInFlight.delete(src);
    }
  })();

  mediaInFlight.set(src, task);
  return task;
}

export function formatBytesArabic(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} ميجابايت`;
}
