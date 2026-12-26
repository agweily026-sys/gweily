import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Cake,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ASSETS } from '../lib/assets';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadCompressedFamilyImage } from '../lib/imageUpload';
import {
  canViewPost,
  getRoleLabel,
  type AppConfig,
  type FieldDefinition,
  type Friendship,
  type Member,
  type Post,
  type ProfilePrivacy,
} from '../types/gweily';
import { Avatar, SafeImage } from './Avatar';
import { PostCard, PostComposer } from './HomeFeed';

interface ProfilePageProps {
  member: Member;
  currentMember: Member;
  members?: Member[];
  isModeratorOrAdmin: boolean;
  appConfig: AppConfig;
  fieldDefinitions: FieldDefinition[];
  posts: Post[];
  friendships: Friendship[];
  onSendFriendRequest: (targetMember: Member) => Promise<void>;
  onAcceptFriendRequest: (friendship: Friendship) => Promise<void>;
  onRemoveFriendship: (friendship: Friendship) => Promise<void>;
  onRefreshFeed: () => Promise<void>;
  onRefreshMembers: () => Promise<void>;
  onOpenProfile: (memberId: string) => void;
  onStartDirectChat: (member: Member) => void;
  onNotify: (msg: string) => void;
}

export function ProfilePage({
  member,
  currentMember,
  members = [],
  isModeratorOrAdmin,
  appConfig,
  fieldDefinitions,
  posts,
  friendships,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onRefreshFeed,
  onRefreshMembers,
  onOpenProfile,
  onStartDirectChat,
  onNotify,
}: ProfilePageProps) {
  const [activeTab, setActiveTab] = useState<'posts' | 'photos' | 'about' | 'security'>('posts');
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(member.bio || '');
  const [relationLabel, setRelationLabel] = useState(member.relationLabel || '');
  const [city, setCity] = useState(member.city || '');
  const [branch, setBranch] = useState(member.branch || '');
  const [birthday, setBirthday] = useState(member.birthday || '');
  const [customFields, setCustomFields] = useState<Record<string, string>>(member.customFields || {});
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  useEffect(() => {
    setBio(member.bio || '');
    setRelationLabel(member.relationLabel || '');
    setCity(member.city || '');
    setBranch(member.branch || '');
    setBirthday(member.birthday || '');
    setCustomFields(member.customFields || {});
  }, [member.id, member.bio, member.relationLabel, member.city, member.branch, member.birthday, member.customFields]);

  const isMe = member.id === currentMember.id;
  const activeFriendship = !isMe
    ? friendships.find((f) => f.userIds.includes(member.id))
    : undefined;
  const acceptedFriendIds = new Set(
    friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.userIds.find((uid) => uid !== currentMember.id) || '')
      .filter(Boolean)
  );
  const isFriend = activeFriendship?.status === 'accepted';
  const isPrivateProfile = member.profilePrivacy === 'private';
  const isLockedPrivateProfile = !isMe && isPrivateProfile && !isFriend;
  const [updatingPrivacy, setUpdatingPrivacy] = useState(false);

  const visibleFields = fieldDefinitions
    .filter((f) => f.visible)
    .sort((a, b) => a.order - b.order);

  const allMembersList = members.length ? members : [member, currentMember];
  const memberPosts = isLockedPrivateProfile
    ? []
    : posts
        .filter((p) => p.authorId === member.id)
        .filter((p) => canViewPost(p, currentMember.id, allMembersList, acceptedFriendIds))
        .filter((p) => isModeratorOrAdmin || p.isPrivateOnly || !p.hidden);
  const memberPhotos = memberPosts.filter((p) => p.imageUrl);

  async function handleToggleProfilePrivacy() {
    if (!isMe) return;
    const nextPrivacy: ProfilePrivacy = isPrivateProfile ? 'public' : 'private';
    setUpdatingPrivacy(true);
    try {
      await updateDoc(doc(db, 'members', member.id), {
        profilePrivacy: nextPrivacy,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextPrivacy === 'private'
          ? 'أصبحت صفحتك خاصة — لن تظهر منشوراتك إلا لأصدقائك فقط.'
          : 'أصبحت صفحتك عامة — يمكن لجميع أفراد العيلة رؤية منشوراتك العامة.'
      );
      await onRefreshMembers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    } finally {
      setUpdatingPrivacy(false);
    }
  }

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !isMe) return;
    setUploadingAvatar(true);
    try {
      const result = await uploadCompressedFamilyImage(file);
      await updateDoc(doc(db, 'members', member.id), {
        avatarUrl: result.url,
        updatedAt: serverTimestamp(),
      });
      onNotify('تم تحديث صورة البروفيل بنجاح.');
      await onRefreshMembers();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'تعذر تحديث صورة البروفيل. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  }

  async function handleRemoveAvatar() {
    if (!isMe || !member.avatarUrl) return;
    setUploadingAvatar(true);
    try {
      await updateDoc(doc(db, 'members', member.id), {
        avatarUrl: '',
        updatedAt: serverTimestamp(),
      });
      onNotify('تمت إزالة صورة البروفيل.');
      await onRefreshMembers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDoc(doc(db, 'members', member.id), {
        bio: bio.trim().slice(0, 500),
        relationLabel: relationLabel.trim().slice(0, 80),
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
            zoomable
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />
        </div>

        <div className="px-6 pb-5 pt-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10 mb-4">
            <div className="flex items-end gap-4">
              <div className="relative shrink-0">
                <div className="ring-4 ring-white dark:ring-[#151E2B] rounded-full">
                  <Avatar
                    initials={member.initials}
                    color={member.avatarColor}
                    src={member.avatarUrl}
                    name={member.fullName}
                    size="xl"
                    zoomable
                  />
                </div>
                {isMe && (
                  <>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      aria-label={member.avatarUrl ? 'تغيير صورة البروفيل' : 'إضافة صورة بروفيل'}
                      title={member.avatarUrl ? 'تغيير صورة البروفيل' : 'إضافة صورة بروفيل'}
                      className="absolute bottom-0 left-0 w-9 h-9 rounded-full bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] border-2 border-white dark:border-[#151E2B] flex items-center justify-center shadow-md hover:opacity-90 disabled:opacity-60 cursor-pointer transition-opacity"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
              <div className="pb-1">
                <h1 className="text-xl md:text-2xl font-bold text-[#1B2D45] dark:text-white">
                  {member.fullName}
                </h1>
                <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span>
                    {member.branch} · الجيل {member.generation} · {getRoleLabel(member.role, appConfig)}
                    {member.relationLabel ? ` · ${member.relationLabel}` : ''}
                  </span>
                  {isPrivateProfile && (
                    <span className="inline-flex items-center gap-1 text-[#0F5C6E] dark:text-[#DEB05B] font-semibold">
                      · <Lock className="w-3 h-3" /> صفحة خاصة
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isMe && !activeFriendship && (
                <button
                  type="button"
                  onClick={() => void onSendFriendRequest(member)}
                  className="px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:opacity-90"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>إضافة صديق</span>
                </button>
              )}
              {!isMe && activeFriendship?.status === 'pending' && activeFriendship.requesterId === currentMember.id && (
                <button
                  type="button"
                  onClick={() => void onRemoveFriendship(activeFriendship)}
                  className="px-4 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#2A3A4F] text-xs font-semibold text-[#5A6778] dark:text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:border-[#9B2C2C] hover:text-[#9B2C2C]"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>تم إرسال الطلب · إلغاء</span>
                </button>
              )}
              {!isMe && activeFriendship?.status === 'pending' && activeFriendship.recipientId === currentMember.id && (
                <>
                  <button
                    type="button"
                    onClick={() => void onAcceptFriendRequest(activeFriendship)}
                    className="px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:opacity-90"
                  >
                    <Check className="w-4 h-4" />
                    <span>قبول الصداقة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRemoveFriendship(activeFriendship)}
                    className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#2A3A4F] text-xs font-semibold text-[#9B2C2C] dark:text-[#F4A1AA] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>رفض</span>
                  </button>
                </>
              )}
              {!isMe && activeFriendship?.status === 'accepted' && (
                <button
                  type="button"
                  onClick={() => void onRemoveFriendship(activeFriendship)}
                  title="إزالة الصداقة"
                  className="px-4 py-2 rounded-xl bg-[#EDF7F3] dark:bg-[#162C24] border border-[#B7DFCF] dark:border-[#2C5A48] text-xs font-semibold text-[#1E634B] dark:text-[#86DAB8] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>أصدقاء</span>
                </button>
              )}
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
              {isMe && (
                <button
                  type="button"
                  disabled={updatingPrivacy}
                  onClick={handleToggleProfilePrivacy}
                  title={isPrivateProfile ? 'تحويل الصفحة إلى عامة' : 'تحويل الصفحة إلى خاصة (للأصدقاء فقط)'}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    isPrivateProfile
                      ? 'bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 border-[#0F5C6E]/30 dark:border-[#DEB05B]/40 text-[#0F5C6E] dark:text-[#DEB05B]'
                      : 'border-[#DCE1E8] dark:border-[#2A3A4F] text-[#3C4A5B] dark:text-[#CBD5E1]'
                  }`}
                >
                  {isPrivateProfile ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>الصفحة: خاصة</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-3.5 h-3.5" />
                      <span>الصفحة: عامة</span>
                    </>
                  )}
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
              {isMe && (
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[#E4E7EC] dark:border-[#243245]">
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {uploadingAvatar
                        ? 'جاري رفع الصورة...'
                        : member.avatarUrl
                          ? 'تغيير صورة البروفيل'
                          : 'إضافة صورة بروفيل'}
                    </span>
                  </button>
                  {member.avatarUrl && (
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={handleRemoveAvatar}
                      className="px-3 py-2 rounded-xl text-[#9B2C2C] dark:text-[#F4A1AA] hover:bg-[#FDF2F2] dark:hover:bg-[#2F1A1E] text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>إزالة الصورة</span>
                    </button>
                  )}
                </div>
              )}
              <input
                type="text"
                value={relationLabel}
                onChange={(e) => setRelationLabel(e.target.value)}
                maxLength={80}
                placeholder="الصفة / المسمى داخل العيلة (مثال: كبير العيلة، الابن الأكبر...)"
                className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
              />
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

          <div className="flex flex-wrap items-center gap-1 border-t border-[#F0F2F5] dark:border-[#223042] pt-2">
            {(
              [
                { id: 'posts' as const, label: `المنشورات (${memberPosts.length})` },
                { id: 'photos' as const, label: `الصور (${memberPhotos.length})` },
                { id: 'about' as const, label: 'عن العضو' },
                ...(isMe ? [{ id: 'security' as const, label: 'كلمة السر والأمان' }] : []),
              ]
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
          {isMe && (
            <PostComposer
              currentMember={currentMember}
              members={allMembersList}
              friendships={friendships}
              onPostsChange={onRefreshFeed}
              onNotify={onNotify}
              placeholder="اكتب منشوراً جديداً على صفحتك..."
            />
          )}
          {isLockedPrivateProfile ? (
            <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B] flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-[#1B2D45] dark:text-white">
                هذه الصفحة خاصة
              </p>
              <p className="text-xs text-[#6B7A8D] dark:text-[#9AA8BC]">
                لا تظهر منشورات {member.fullName} إلا لأصدقائه فقط.
              </p>
              {!activeFriendship && (
                <button
                  type="button"
                  onClick={() => void onSendFriendRequest(member)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>إضافة صديق لرؤية المنشورات</span>
                </button>
              )}
            </div>
          ) : memberPosts.length === 0 ? (
            <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-8 text-center text-xs text-[#6B7A8D]">
              لا توجد منشورات بعد لـ {member.fullName}.
            </div>
          ) : (
            memberPosts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                currentMember={currentMember}
                members={allMembersList}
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
          {isLockedPrivateProfile ? (
            <p className="text-xs text-center text-[#6B7A8D] dark:text-[#9AA8BC] py-8 flex items-center justify-center gap-1.5">
              <Lock className="w-4 h-4" />
              <span>هذه الصفحة خاصة — الصور تظهر للأصدقاء فقط.</span>
            </p>
          ) : memberPhotos.length === 0 ? (
            <p className="text-xs text-center text-[#6B7A8D] py-8">لا توجد صور مرفوعة بعد.</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {memberPhotos.map((p) => (
                <div key={p.id} className="rounded-xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245]">
                  <SafeImage src={p.imageUrl} alt={p.content || `صورة ${member.fullName}`} className="w-full h-44 object-cover" aspectClass="h-44" zoomable />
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
              <Users className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
              <span className="text-[#5A6778] dark:text-[#9AA8BC] w-32 shrink-0">الصفة / الدور</span>
              <span className="font-medium text-[#1B2D45] dark:text-white">
                {getRoleLabel(member.role, appConfig)}
                {member.relationLabel ? ` · ${member.relationLabel}` : ''}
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
                {member.birthday || (member.birthYear ? `${member.birthYear}` : 'غير محدد')}
                {member.birthday && member.birthYear ? ` (${member.birthYear})` : ''}
                {member.birthYear
                  ? ` · ${Math.max(1, new Date().getFullYear() - member.birthYear)} سنة`
                  : ''}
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

      {activeTab === 'security' && isMe && (() => {
        const user = auth.currentUser;
        const hasPasswordProvider = Boolean(
          user?.providerData?.some((p) => p.providerId === 'password')
        );

        async function handleChangePassword(e: FormEvent) {
          e.preventDefault();
          setPwError('');
          setPwSuccess('');
          if (!user || !user.email) {
            setPwError('تعذر التحقق من جلسة المستخدم الحالية.');
            return;
          }
          if (newPassword.length < 6) {
            setPwError('كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف.');
            return;
          }
          if (newPassword !== confirmPassword) {
            setPwError('كلمتا المرور غير متطابقتين.');
            return;
          }
          setPwBusy(true);
          try {
            const cred = EmailAuthProvider.credential(user.email, currentPassword);
            await reauthenticateWithCredential(user, cred);
            await updatePassword(user, newPassword);
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setPwSuccess('تم تغيير كلمة المرور بنجاح.');
            onNotify('تم تحديث كلمة المرور الخاصة بحسابك بنجاح.');
          } catch (err) {
            const code = (err as { code?: string })?.code || '';
            if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
              setPwError('كلمة المرور الحالية غير صحيحة.');
            } else if (code === 'auth/weak-password') {
              setPwError('كلمة المرور الجديدة ضعيفة جداً. اختر كلمة مرور أقوى.');
            } else if (code === 'auth/too-many-requests') {
              setPwError('تمت عدة محاولات متتالية. يرجى الانتظار قليلاً والمحاولة مجدداً.');
            } else if (code === 'auth/requires-recent-login') {
              setPwError('يرجى تسجيل الخروج ثم إعادة الدخول قبل تغيير كلمة المرور.');
            } else {
              setPwError('تعذر تغيير كلمة المرور. يرجى المحاولة مرة أخرى.');
            }
          } finally {
            setPwBusy(false);
          }
        }

        async function handleSendResetToMyEmail() {
          if (!user?.email) return;
          setPwError('');
          setPwSuccess('');
          setPwBusy(true);
          try {
            await sendPasswordResetEmail(auth, user.email);
            setPwSuccess(
              `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${user.email}. تفقد صندوق الوارد أو الرسائل غير المرغوب فيها.`
            );
            onNotify('تم إرسال رابط استعادة كلمة السر على بريدك الإلكتروني.');
          } catch {
            setPwError('تعذر إرسال رابط إعادة التعيين حالياً. حاول مرة أخرى بعد قليل.');
          } finally {
            setPwBusy(false);
          }
        }

        return (
          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
              <h2 className="text-base font-bold text-[#1B2D45] dark:text-white">
                كلمة المرور وأمان الحساب
              </h2>
            </div>

            {!hasPasswordProvider ? (
              <div className="p-4 rounded-xl bg-[#F8F9FB] dark:bg-[#0D131C] border border-[#E4E7EC] dark:border-[#243245] text-xs text-[#4F5D6E] dark:text-[#A3B1C6] leading-relaxed">
                أنت مسجل الدخول عبر حساب Google ({user?.email}). تتم إدارة كلمة المرور مباشرة من إعدادات الأمان في حسابك على Google.
              </div>
            ) : (
              <div className="space-y-4 max-w-md">
                {pwSuccess && (
                  <div className="p-3 rounded-xl bg-[#EDF7F3] dark:bg-[#162C24] border border-[#B7DFCF] dark:border-[#2C5A48] text-xs text-[#1E634B] dark:text-[#86DAB8] flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{pwSuccess}</span>
                  </div>
                )}
                {pwError && (
                  <div className="p-3 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35] text-xs text-[#9B2C2C] dark:text-[#F4A1AA]">
                    {pwError}
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#2C3A4B] dark:text-[#E2E8F0] mb-1">
                      كلمة المرور الحالية
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      dir="ltr"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2C3A4B] dark:text-[#E2E8F0] mb-1">
                      كلمة المرور الجديدة (6 أحرف على الأقل)
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      dir="ltr"
                      minLength={6}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2C3A4B] dark:text-[#E2E8F0] mb-1">
                      تأكيد كلمة المرور الجديدة
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      dir="ltr"
                      minLength={6}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={pwBusy}
                    className="px-5 py-2.5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{pwBusy ? 'جاري التحديث...' : 'تغيير كلمة المرور'}</span>
                  </button>
                </form>

                <div className="pt-4 border-t border-[#F0F2F5] dark:border-[#223042] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                    نسيت كلمة المرور الحالية؟
                  </span>
                  <button
                    type="button"
                    disabled={pwBusy}
                    onClick={handleSendResetToMyEmail}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C6E] dark:text-[#DEB05B] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>إرسال رابط استعادة على بريدي</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
}
