import { useEffect, useState, type FormEvent } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Cake,
  Check,
  Edit3,
  MapPin,
  MessageCircle,
  Phone,
  Users,
} from 'lucide-react';
import { ASSETS } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ROLE_LABELS,
  type AppConfig,
  type FieldDefinition,
  type Member,
  type Post,
} from '../types/gweily';
import { Avatar, SafeImage } from './Avatar';
import { PostCard } from './HomeFeed';

interface ProfilePageProps {
  member: Member;
  currentMember: Member;
  isModeratorOrAdmin: boolean;
  appConfig: AppConfig;
  fieldDefinitions: FieldDefinition[];
  posts: Post[];
  onRefreshFeed: () => Promise<void>;
  onRefreshMembers: () => Promise<void>;
  onOpenProfile: (memberId: string) => void;
  onStartDirectChat: (member: Member) => void;
  onNotify: (msg: string) => void;
}

export function ProfilePage({
  member,
  currentMember,
  isModeratorOrAdmin,
  appConfig,
  fieldDefinitions,
  posts,
  onRefreshFeed,
  onRefreshMembers,
  onOpenProfile,
  onStartDirectChat,
  onNotify,
}: ProfilePageProps) {
  const [activeTab, setActiveTab] = useState<'posts' | 'photos' | 'about'>('posts');
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(member.bio || '');
  const [city, setCity] = useState(member.city || '');
  const [branch, setBranch] = useState(member.branch || '');
  const [birthday, setBirthday] = useState(member.birthday || '');
  const [customFields, setCustomFields] = useState<Record<string, string>>(member.customFields || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBio(member.bio || '');
    setCity(member.city || '');
    setBranch(member.branch || '');
    setBirthday(member.birthday || '');
    setCustomFields(member.customFields || {});
  }, [member.id, member.bio, member.city, member.branch, member.birthday, member.customFields]);

  const isMe = member.id === currentMember.id;
  const visibleFields = fieldDefinitions
    .filter((f) => f.visible)
    .sort((a, b) => a.order - b.order);

  const memberPosts = posts.filter((p) => p.authorId === member.id && (isModeratorOrAdmin || !p.hidden));
  const memberPhotos = memberPosts.filter((p) => p.imageUrl);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDoc(doc(db, 'members', member.id), {
        bio: bio.trim().slice(0, 500),
        city: city.trim().slice(0, 80),
        branch: branch.trim().slice(0, 80),
        birthday: /^\d{2}-\d{2}$/.test(birthday.trim()) ? birthday.trim() : '',
        customFields,
        updatedAt: serverTimestamp(),
      });
      setEditing(false);
      onNotify('تم تحديث بيانات الملف الشخصي.');
      await onRefreshMembers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl overflow-hidden">
        <div className="relative h-48 md:h-60 bg-[#1B2D45]">
          <SafeImage
            src={member.coverUrl || ASSETS.coverGarden}
            alt={`غلاف ${member.fullName}`}
            className="w-full h-full object-cover"
            aspectClass="h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
        </div>

        <div className="px-6 pb-5 pt-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10 mb-4">
            <div className="flex items-end gap-4">
              <div className="ring-4 ring-white dark:ring-[#151E2B] rounded-full">
                <Avatar initials={member.initials} color={member.avatarColor} name={member.fullName} size="xl" />
              </div>
              <div className="pb-1">
                <h1 className="text-xl md:text-2xl font-bold text-[#1B2D45] dark:text-white">
                  {member.fullName}
                </h1>
                <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5">
                  {member.branch} · الجيل {member.generation} · {ROLE_LABELS[member.role] || 'عضو'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isMe && appConfig.features.chat && (
                <button
                  type="button"
                  onClick={() => onStartDirectChat(member)}
                  className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>مراسلة</span>
                </button>
              )}
              {!isMe && member.hasWhatsapp && (
                <button
                  type="button"
                  onClick={() => onNotify(`طلب التواصل عبر واتساب متاح داخل العيلة لـ ${member.fullName}.`)}
                  className="px-4 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#2A3A4F] text-xs font-semibold text-[#1E634B] dark:text-[#74C69D] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Phone className="w-4 h-4" />
                  <span>واتساب</span>
                </button>
              )}
              {(isMe || isModeratorOrAdmin) && (
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="px-4 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#2A3A4F] text-xs font-semibold text-[#3C4A5B] dark:text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل الملف</span>
                </button>
              )}
            </div>
          </div>

          {member.bio && !editing && (
            <p className="text-sm text-[#3C4A5B] dark:text-[#CBD5E1] leading-relaxed max-w-2xl mb-4">
              {member.bio}
            </p>
          )}

          {editing && (
            <form onSubmit={handleSaveProfile} className="mb-5 p-4 rounded-xl bg-[#F4F6F9] dark:bg-[#0D131C] space-y-3">
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={500}
                placeholder="نبذة تعريفية عنك..."
                className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="المدينة"
                  className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                />
                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                >
                  {appConfig.branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  {!appConfig.branches.includes(branch) && branch && (
                    <option value={branch}>{branch}</option>
                  )}
                </select>
                <input
                  type="text"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  placeholder="تاريخ الميلاد MM-DD"
                  dir="ltr"
                  className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                />
              </div>

              {/* Dynamic custom profile fields */}
              {visibleFields.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E4E7EC] dark:border-[#243245]">
                  {visibleFields.map((field) => (
                    <div key={field.id}>
                      <label className="block text-[11px] font-semibold text-[#5A6778] dark:text-[#9AA8BC] mb-1">
                        {field.label}
                      </label>
                      {field.fieldType === 'select' && field.options?.length ? (
                        <select
                          value={customFields[field.key] || ''}
                          required={field.required}
                          onChange={(e) => setCustomFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                        >
                          <option value="">اختر...</option>
                          {field.options.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : field.fieldType === 'textarea' ? (
                        <textarea
                          rows={2}
                          required={field.required}
                          value={customFields[field.key] || ''}
                          onChange={(e) => setCustomFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                        />
                      ) : (
                        <input
                          type={field.fieldType === 'number' ? 'number' : field.fieldType === 'date' ? 'date' : 'text'}
                          required={field.required}
                          value={customFields[field.key] || ''}
                          onChange={(e) => setCustomFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setEditing(false)} className="px-4 py-1.5 rounded-xl text-xs font-medium text-[#5A6778] cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1 cursor-pointer">
                  <Check className="w-3.5 h-3.5" />
                  <span>حفظ</span>
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center gap-1 border-t border-[#F0F2F5] dark:border-[#223042] pt-2">
            {(
              [
                { id: 'posts', label: `المنشورات (${memberPosts.length})` },
                { id: 'photos', label: `الصور (${memberPhotos.length})` },
                { id: 'about', label: 'عن العضو' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B]'
                    : 'text-[#5A6778] dark:text-[#9AA8BC] hover:bg-[#F4F5F7] dark:hover:bg-[#1E2A3A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {activeTab === 'posts' && (
        <div className="space-y-4">
          {memberPosts.length === 0 ? (
            <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-8 text-center text-xs text-[#6B7A8D]">
              لا توجد منشورات بعد لـ {member.fullName}.
            </div>
          ) : (
            memberPosts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                currentMember={currentMember}
                isModeratorOrAdmin={isModeratorOrAdmin}
                appConfig={appConfig}
                onOpenProfile={onOpenProfile}
                onRefreshFeed={onRefreshFeed}
                onNotify={onNotify}
              />
            ))
          )}
        </div>
      )}

      {activeTab === 'photos' && (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
          {memberPhotos.length === 0 ? (
            <p className="text-xs text-center text-[#6B7A8D] py-8">لا توجد صور مرفوعة بعد.</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {memberPhotos.map((p) => (
                <div key={p.id} className="rounded-xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245]">
                  <SafeImage src={p.imageUrl} alt={p.content || `صورة ${member.fullName}`} className="w-full h-44 object-cover" aspectClass="h-44" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'about' && (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#1B2D45] dark:text-white">معلومات العضو</h2>
          <div className="divide-y divide-[#F0F2F5] dark:divide-[#223042] text-sm">
            <div className="py-3 flex items-center gap-3">
              <Users className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
              <span className="text-[#5A6778] dark:text-[#9AA8BC] w-32 shrink-0">فرع العيلة</span>
              <span className="font-medium text-[#1B2D45] dark:text-white">
                {member.branch} · الجيل {member.generation}
              </span>
            </div>
            <div className="py-3 flex items-center gap-3">
              <MapPin className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
              <span className="text-[#5A6778] dark:text-[#9AA8BC] w-32 shrink-0">المدينة</span>
              <span className="font-medium text-[#1B2D45] dark:text-white">{member.city || 'غير محددة'}</span>
            </div>
            <div className="py-3 flex items-center gap-3">
              <Cake className="w-4 h-4 text-[#B38230] dark:text-[#DEB05B]" />
              <span className="text-[#5A6778] dark:text-[#9AA8BC] w-32 shrink-0">تاريخ الميلاد</span>
              <span className="font-medium text-[#1B2D45] dark:text-white tabular-nums">
                {member.birthday || 'غير محدد'}
                {member.birthYear ? ` (${member.birthYear})` : ''}
              </span>
            </div>
            {visibleFields.map((field) => {
              const val = member.customFields?.[field.key];
              if (!val) return null;
              return (
                <div key={field.id} className="py-3 flex items-center gap-3">
                  <span className="text-[#5A6778] dark:text-[#9AA8BC] w-32 shrink-0">{field.label}</span>
                  <span className="font-medium text-[#1B2D45] dark:text-white">{val}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
