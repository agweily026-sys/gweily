import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { ArrowRight, Images, Plus, Upload, X } from 'lucide-react';
import { ASSETS, FAMILY_ID } from '../lib/assets';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeImageUrl,
} from '../lib/firebase';
import { formatBytesArabic, uploadCompressedFamilyImage } from '../lib/imageUpload';
import type { Album, Member, Photo } from '../types/gweily';
import { SafeImage } from './Avatar';

interface AlbumsPageProps {
  albums: Album[];
  currentMember: Member;
  onRefreshAlbums: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const PRESET_ALBUM_COVERS = [
  ASSETS.summerBeach,
  ASSETS.weddingCelebration,
  ASSETS.oldCairoNostalgia,
  ASSETS.heroGathering,
  ASSETS.coverGarden,
  ASSETS.coffeeMorning,
];

export function AlbumsPage({
  albums,
  currentMember,
  onRefreshAlbums,
  onNotify,
}: AlbumsPageProps) {
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null);

  const [showCreateAlbum, setShowCreateAlbum] = useState(false);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumDesc, setAlbumDesc] = useState('');
  const [albumDate, setAlbumDate] = useState('');
  const [albumCover, setAlbumCover] = useState<string>(ASSETS.summerBeach);

  const [showAddPhoto, setShowAddPhoto] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadInfo, setUploadInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function openAlbum(album: Album) {
    setSelectedAlbum(album);
    setLoadingPhotos(true);
    try {
      const q = query(
        collection(db, 'albums', album.id, 'photos'),
        orderBy('createdAt', 'desc'),
        limit(60)
      );
      const snap = await getDocs(q);
      setPhotos(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Photo, 'id'>) })));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `albums/${album.id}/photos`);
    } finally {
      setLoadingPhotos(false);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadInfo('');
    try {
      const res = await uploadCompressedFamilyImage(file);
      setPhotoUrl(res.url);
      setUploadInfo(
        `تم ضغط الصورة (${formatBytesArabic(res.originalBytes)} ← ${formatBytesArabic(res.compressedBytes)})`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر رفع الصورة حالياً.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleCreateAlbum(e: FormEvent) {
    e.preventDefault();
    if (!albumTitle.trim()) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'albums'), {
        familyId: FAMILY_ID,
        title: albumTitle.trim().slice(0, 120),
        description: albumDesc.trim().slice(0, 400),
        coverUrl: sanitizeImageUrl(albumCover) || ASSETS.heroGathering,
        eventDate: albumDate.trim().slice(0, 40) || '2026',
        createdBy: currentMember.id,
        createdByName: currentMember.fullName,
        photoCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAlbumTitle('');
      setAlbumDesc('');
      setAlbumDate('');
      setShowCreateAlbum(false);
      onNotify('تم إنشاء ألبوم الذكريات بنجاح.');
      await onRefreshAlbums();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'albums');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPhoto(e: FormEvent) {
    e.preventDefault();
    if (!selectedAlbum) return;
    const cleanUrl = sanitizeImageUrl(photoUrl);
    if (!cleanUrl) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'albums', selectedAlbum.id, 'photos'), {
        albumId: selectedAlbum.id,
        imageUrl: cleanUrl,
        caption: photoCaption.trim().slice(0, 240),
        uploadedBy: currentMember.id,
        uploadedByName: currentMember.fullName,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'albums', selectedAlbum.id), {
        photoCount: increment(1),
        coverUrl: cleanUrl,
        updatedAt: serverTimestamp(),
      });
      setPhotoUrl('');
      setPhotoCaption('');
      setUploadInfo('');
      setShowAddPhoto(false);
      onNotify('تمت إضافة الصورة إلى الألبوم.');
      await openAlbum(selectedAlbum);
      await onRefreshAlbums();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `albums/${selectedAlbum.id}/photos`);
    } finally {
      setSaving(false);
    }
  }

  if (selectedAlbum) {
    return (
      <div className="space-y-5">
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setSelectedAlbum(null)} className="w-9 h-9 rounded-xl border border-[#DCE1E8] dark:border-[#243245] flex items-center justify-center hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer" aria-label="العودة للألبومات">
              <ArrowRight className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-[#1B2D45] dark:text-white">{selectedAlbum.title}</h1>
              <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] tabular-nums">
                {selectedAlbum.eventDate || 'ذكريات'} · {photos.length} صورة · أنشأه {selectedAlbum.createdByName}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setShowAddPhoto((v) => !v)} className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" />
            <span>إضافة صورة</span>
          </button>
        </section>

        {showAddPhoto && (
          <form onSubmit={handleAddPhoto} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap gap-2 items-center">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} className="hidden" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'جاري الضغط والرفع...' : 'رفع صورة مضغوطة'}</span>
              </button>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                required
                dir="ltr"
                placeholder="أو رابط صورة آمن (https://...)"
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
              />
            </div>
            {uploadInfo && <p className="text-[11px] text-[#1E634B] dark:text-[#74C69D]">{uploadInfo}</p>}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PRESET_ALBUM_COVERS.map((url) => (
                <button key={url} type="button" onClick={() => setPhotoUrl(url)} className={`rounded-lg overflow-hidden border cursor-pointer ${photoUrl === url ? 'border-[#0F5C6E] ring-2 ring-[#0F5C6E]/30' : 'border-transparent'}`}>
                  <SafeImage src={url} alt="صورة اختيارية" className="w-full h-12 object-cover" aspectClass="h-12" />
                </button>
              ))}
            </div>
            <input type="text" value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="وصف قصير للذكرى..." className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddPhoto(false)} className="px-4 py-2 text-xs text-[#5A6778] cursor-pointer">إلغاء</button>
              <button type="submit" disabled={saving || uploading} className="px-5 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer">حفظ الصورة</button>
            </div>
          </form>
        )}

        {loadingPhotos ? (
          <p className="text-xs text-[#5A6778] text-center py-8">جاري تحميل صور الألبوم...</p>
        ) : photos.length === 0 ? (
          <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-10 text-center text-xs text-[#5A6778]">لا توجد صور داخل هذا الألبوم بعد.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {photos.map((ph) => (
              <button key={ph.id} type="button" onClick={() => setLightboxPhoto(ph)} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl overflow-hidden text-right hover:border-[#0F5C6E] transition-colors cursor-pointer">
                <SafeImage src={ph.imageUrl} alt={ph.caption || selectedAlbum.title} className="w-full h-52 object-cover" aspectClass="h-52" />
                <div className="p-3.5">
                  <p className="text-xs font-medium text-[#1B2D45] dark:text-white line-clamp-2">{ph.caption || 'ذكرى عائلية'}</p>
                  <p className="text-[11px] text-[#6B7A8D] dark:text-[#9AA8BC] mt-1">أضافها {ph.uploadedByName}</p>
                </div>
              </button>
            ))}
          </div>
        )}

        {lightboxPhoto && (
          <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setLightboxPhoto(null)}>
            <button type="button" onClick={() => setLightboxPhoto(null)} aria-label="إغلاق العرض" className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <div className="max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
              <SafeImage src={lightboxPhoto.imageUrl} alt={lightboxPhoto.caption || 'صورة مكبرة'} className="w-full max-h-[78vh] object-contain rounded-xl" aspectClass="aspect-[4/3]" />
              {lightboxPhoto.caption && <p className="text-center text-sm text-white/90 mt-3">{lightboxPhoto.caption}</p>}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
            <Images className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
            <span>ألبومات الذكريات</span>
          </h1>
          <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1 tabular-nums">{albums.length} ألبومات مشتركة لأجمل لحظات عائلة جويلي</p>
        </div>
        <button type="button" onClick={() => setShowCreateAlbum((v) => !v)} className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
          <Plus className="w-4 h-4" />
          <span>ألبوم جديد</span>
        </button>
      </section>

      {showCreateAlbum && (
        <form onSubmit={handleCreateAlbum} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" value={albumTitle} onChange={(e) => setAlbumTitle(e.target.value)} required placeholder="اسم الألبوم (مثال: مصيف 2027)" className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
            <input type="text" value={albumDate} onChange={(e) => setAlbumDate(e.target.value)} placeholder="التاريخ / الموسم" className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
          </div>
          <input type="text" value={albumDesc} onChange={(e) => setAlbumDesc(e.target.value)} placeholder="وصف قصير للألبوم..." className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {PRESET_ALBUM_COVERS.map((url) => (
              <button key={url} type="button" onClick={() => setAlbumCover(url)} className={`rounded-lg overflow-hidden border cursor-pointer ${albumCover === url ? 'border-[#0F5C6E] ring-2 ring-[#0F5C6E]/30' : 'border-transparent'}`}>
                <SafeImage src={url} alt="غلاف ألبوم" className="w-full h-12 object-cover" aspectClass="h-12" />
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreateAlbum(false)} className="px-4 py-2 text-xs text-[#5A6778] cursor-pointer">إلغاء</button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer">إنشاء الألبوم</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {albums.map((album) => (
          <button key={album.id} type="button" onClick={() => openAlbum(album)} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl overflow-hidden text-right hover:border-[#0F5C6E] dark:hover:border-[#DEB05B] transition-colors cursor-pointer group">
            <div className="relative h-44 overflow-hidden">
              <SafeImage src={album.coverUrl || ASSETS.heroGathering} alt={album.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" aspectClass="h-44" />
            </div>
            <div className="p-4">
              <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white truncate">{album.title}</h2>
              <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1 tabular-nums">{album.eventDate || 'ذكريات'} · {album.photoCount} صورة</p>
              {album.description && <p className="text-xs text-[#6B7A8D] dark:text-[#8E9EB3] mt-1.5 line-clamp-2">{album.description}</p>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
