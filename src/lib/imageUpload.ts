import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { app, auth } from './firebase';

export const storage = getStorage(app);

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_INPUT_BYTES = 15 * 1024 * 1024; // 15MB before compression
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // 5MB storage limit
const MAX_DIMENSION = 1280;

export interface CompressedUploadResult {
  url: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export async function compressImageFile(file: File): Promise<{
  blob: Blob;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('صيغة الصورة غير مدعومة. يرجى اختيار JPG أو PNG أو WebP.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('حجم الصورة الأصلي كبير جداً (الحد الأقصى 15 ميجابايت قبل الضغط).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر معالجة أبعاد الصورة.'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    if (width >= height) {
      height = Math.round((height * MAX_DIMENSION) / width);
      width = MAX_DIMENSION;
    } else {
      width = Math.round((width * MAX_DIMENSION) / height);
      height = MAX_DIMENSION;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة ضغط الصورة في المتصفح.');
  ctx.drawImage(img, 0, 0, width, height);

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

  if (blob.size > MAX_OUTPUT_BYTES) {
    throw new Error('الصورة بعد الضغط لا تزال تتجاوز الحد المسموح (5 ميجابايت).');
  }

  return {
    blob,
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height,
  };
}

export async function uploadCompressedFamilyImage(file: File): Promise<CompressedUploadResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('يجب تسجيل الدخول لرفع الصور.');
  }
  const compressed = await compressImageFile(file);
  const safeName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const storageRef = ref(storage, `uploads/gweily/${uid}/${safeName}`);
  await uploadBytes(storageRef, compressed.blob, { contentType: 'image/jpeg' });
  const url = await getDownloadURL(storageRef);

  return {
    url,
    originalBytes: compressed.originalBytes,
    compressedBytes: compressed.compressedBytes,
    width: compressed.width,
    height: compressed.height,
  };
}

export function formatBytesArabic(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} ميجابايت`;
}
