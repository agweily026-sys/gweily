import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Edit3,
  EyeOff,
  Flag,
  Globe,
  Heart,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  PartyPopper,
  Pin,
  Send,
  Share2,
  Smile,
  Sparkles,
  ThumbsUp,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { FAMILY_ID, FEELINGS } from '../lib/assets';
import { logAuditAction } from '../lib/audit';
import {
  db,
  formatRelativeArabic,
  handleFirestoreError,
  OperationType,
  sanitizeImageUrl,
} from '../lib/firebase';
import { formatBytesArabic, uploadCompressedFamilyImage } from '../lib/imageUpload';
import {
  broadcastFamilyNotifications,
  sendFamilyNotification,
} from '../lib/notifications';
import {
  canViewPost,
  REACTION_META,
  type AppConfig,
  type Comment,
  type Friendship,
  type Member,
  type Post,
  type PostVisibility,
  type ReactionType,
} from '../types/gweily';
import { Avatar, SafeImage } from './Avatar';
import { EmojiPickerButton } from './EmojiPickerButton';

interface HomeFeedProps {
  currentMember: Member;
  isModeratorOrAdmin: boolean;
  appConfig: AppConfig;
  members: Member[];
  posts: Post[];
  friendships?: Friendship[];
  searchQuery: string;
  onPostsChange: () => Promise<void>;
  onOpenProfile: (memberId: string) => void;
  hasMore: boolean;
  onLoadMore: () => void;
  loadingPosts: boolean;
  onNotify: (msg: string) => void;
  focusedPost?: { id: string; action?: 'comments' | 'reactions'; nonce: number } | null;
  onClearFocusedPost?: () => void;
}

export interface PostComposerProps {
  currentMember: Member;
  members: Member[];
  friendships?: Friendship[];
  onPostsChange: () => Promise<void>;
  onNotify: (msg: string) => void;
  placeholder?: string;
}

export function PostComposer({
  currentMember,
  members,
  friendships = [],
  onPostsChange,
  onNotify,
  placeholder,
}: PostComposerProps) {
  const isProfilePrivate = currentMember.profilePrivacy === 'private';
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadNote, setUploadNote] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [feeling, setFeeling] = useState('');
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);
  const [taggedNames, setTaggedNames] = useState<string[]>([]);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [visibility, setVisibility] = useState<PostVisibility>(
    isProfilePrivate ? 'friends' : 'public'
  );
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isProfilePrivate && visibility === 'public') {
      setVisibility('friends');
    }
  }, [isProfilePrivate, visibility]);

  const acceptedFriendIds = new Set(
    friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.userIds.find((uid) => uid !== currentMember.id) || '')
      .filter(Boolean)
  );

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setUploadNote('');
    setUploadError('');
    try {
      const result = await uploadCompressedFamilyImage(file);
      setImageUrl(result.url);
      setUploadNote(
        `تم رفع الصورة بنجاح (${formatBytesArabic(result.originalBytes)} ← ${formatBytesArabic(result.compressedBytes)})`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'تعذر رفع الصورة من الجهاز. يرجى المحاولة مرة أخرى.';
      setUploadError(msg);
      onNotify(msg);
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCreatePost(e: FormEvent) {
    e.preventDefault();
    const text = content.trim();
    const cleanImg = sanitizeImageUrl(imageUrl);
    if (!text && !cleanImg) return;

    const effectiveVisibility: PostVisibility =
      visibility === 'only_me'
        ? 'only_me'
        : isProfilePrivate
          ? 'friends'
          : visibility;

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        familyId: FAMILY_ID,
        authorId: currentMember.id,
        authorName: currentMember.fullName,
        authorInitials: currentMember.initials,
        authorColor: currentMember.avatarColor,
        content: text.slice(0, 2000),
        visibility: effectiveVisibility,
        commentCount: 0,
        reactionCount: 0,
        pinned: false,
        hidden: false,
        reportedCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanImg) payload.imageUrl = cleanImg;
      if (feeling) payload.feeling = feeling.slice(0, 80);
      if (taggedNames.length > 0) payload.taggedMemberNames = taggedNames.slice(0, 10);

      if (effectiveVisibility === 'only_me') {
        await addDoc(collection(db, 'members', currentMember.id, 'private_posts'), payload);
      } else {
        const docRef = await addDoc(collection(db, 'posts'), payload);

        // Send notifications only to eligible viewers (friends if friends-only / private profile)
        const canReceive = (m: Member) =>
          m.id !== currentMember.id &&
          m.status !== 'suspended' &&
          !m.isSeeded &&
          (effectiveVisibility === 'public' || acceptedFriendIds.has(m.id));

        const taggedMembers = members.filter(
          (m) => canReceive(m) && taggedNames.includes(m.fullName)
        );
        const taggedIds = new Set(taggedMembers.map((m) => m.id));
        for (const m of taggedMembers) {
          void sendFamilyNotification({
            recipientId: m.id,
            actor: currentMember,
            type: 'tag',
            title: `أشار إليك ${currentMember.fullName} في منشور`,
            body: (text || 'منشور جديد مع صورة').slice(0, 120),
            targetPage: 'feed',
            targetId: docRef.id,
          });
        }
        const otherRecipients = members
          .filter((m) => canReceive(m) && !taggedIds.has(m.id))
          .map((m) => m.id);
        void broadcastFamilyNotifications({
          recipientIds: otherRecipients,
          actor: currentMember,
          type: 'post',
          title: `منشور جديد من ${currentMember.fullName}`,
          body: (text || 'شارك صورة جديدة مع العيلة').slice(0, 120),
          targetPage: 'feed',
          targetId: docRef.id,
        });
      }

      setContent('');
      setImageUrl('');
      setUploadNote('');
      setUploadError('');
      setFeeling('');
      setTaggedNames([]);
      setVisibility(isProfilePrivate ? 'friends' : 'public');
      setShowImagePicker(false);
      setShowFeelingPicker(false);
      setShowTagPicker(false);
      onNotify(
        effectiveVisibility === 'only_me'
          ? 'تم نشر المنشور كمنشور خاص لا يراه أحد غيرك.'
          : effectiveVisibility === 'friends'
            ? 'تم نشر المنشور للأصدقاء فقط.'
            : 'تم نشر مشاركتك في أخبار العيلة.'
      );
      await onPostsChange();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        effectiveVisibility === 'only_me'
          ? `members/${currentMember.id}/private_posts`
          : 'posts'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
      <form onSubmit={handleCreatePost}>
          <div className="flex items-start gap-3">
            <Avatar
              initials={currentMember.initials}
              color={currentMember.avatarColor}
              src={currentMember.avatarUrl}
              name={currentMember.fullName}
              size="md"
            />
            <div className="flex-1 min-w-0">
              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={2000}
              placeholder={
                placeholder ||
                `بماذا تفكر اليوم يا ${currentMember.fullName.split(' ')[0]}؟ شارك خبر أو ذكرى مع العيلة...`
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#0D131C] border border-transparent focus:border-[#0F5C6E] dark:focus:border-[#DEB05B] text-sm leading-relaxed resize-none focus:outline-none transition-colors"
            />

              {(feeling || taggedNames.length > 0) && (
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                  {feeling && (
                    <span className="inline-flex items-center gap-1">
                      <span>يشعر بـ {feeling}</span>
                      <button type="button" onClick={() => setFeeling('')} className="hover:text-[#9B2C2C] cursor-pointer" aria-label="إزالة الشعور">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {feeling && taggedNames.length > 0 && <span aria-hidden="true">·</span>}
                  {taggedNames.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <span>مع: {taggedNames.join('، ')}</span>
                      <button type="button" onClick={() => setTaggedNames([])} className="hover:text-[#9B2C2C] cursor-pointer" aria-label="إزالة الإشارات">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>
              )}

              {imageUrl && (
                <div className="mt-3 relative rounded-xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245]">
                  <SafeImage
                    src={sanitizeImageUrl(imageUrl)}
                    alt="معاينة الصورة المرفقة"
                    className="w-full max-h-64 object-cover"
                    aspectClass="h-48"
                    zoomable
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      setUploadNote('');
                      setUploadError('');
                    }}
                    aria-label="حذف الصورة"
                    className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              {uploadNote && (
                <p className="mt-1.5 text-[11px] text-[#1E634B] dark:text-[#74C69D]">
                  {uploadNote}
                </p>
              )}
              {uploadError && (
                <p className="mt-1.5 text-[11px] text-[#9B2C2C] dark:text-[#F4A1AA]">
                  {uploadError}
                </p>
              )}
            </div>
          </div>

          {showImagePicker && (
            <div className="mt-4 pt-3 border-t border-[#F0F2F5] dark:border-[#223042] space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? 'جاري ضغط ورفع الصورة...' : 'رفع صورة من الجهاز'}</span>
                </button>
                <input
                  type="url"
                  value={imageUrl.startsWith('media://') ? '' : imageUrl}
                  onChange={(e) => {
                    setUploadNote('');
                    setUploadError('');
                    setImageUrl(e.target.value);
                  }}
                  placeholder="أو رابط صورة آمن (https://...)"
                  dir="ltr"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs focus:outline-none focus:border-[#0F5C6E]"
                />
              </div>
            </div>
          )}

          {showFeelingPicker && (
            <div className="mt-4 pt-3 border-t border-[#F0F2F5] dark:border-[#223042] flex flex-wrap gap-2">
              {FEELINGS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFeeling(f);
                    setShowFeelingPicker(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    feeling === f
                      ? 'bg-[#0F5C6E] text-white'
                      : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {showTagPicker && (
            <div className="mt-4 pt-3 border-t border-[#F0F2F5] dark:border-[#223042] flex flex-wrap gap-2">
              {members
                .filter((m) => m.id !== currentMember.id && m.status !== 'suspended')
                .map((m) => {
                  const selected = taggedNames.includes(m.fullName);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setTaggedNames((prev) =>
                          selected
                            ? prev.filter((name) => name !== m.fullName)
                            : prev.length < 10
                              ? [...prev, m.fullName]
                              : prev
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        selected
                          ? 'bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                          : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {m.fullName}
                    </button>
                  );
                })}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-[#F0F2F5] dark:border-[#223042] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowImagePicker((v) => !v);
                  setShowFeelingPicker(false);
                  setShowTagPicker(false);
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ImageIcon className="w-4 h-4 text-[#0F5C6E] dark:text-[#5BC0D1]" />
                <span>صورة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFeelingPicker((v) => !v);
                  setShowImagePicker(false);
                  setShowTagPicker(false);
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Smile className="w-4 h-4 text-[#B38230] dark:text-[#DEB05B]" />
                <span>شعور</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTagPicker((v) => !v);
                  setShowImagePicker(false);
                  setShowFeelingPicker(false);
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <UserCheck className="w-4 h-4 text-[#2D6A4F] dark:text-[#74C69D]" />
                <span>إشارة</span>
              </button>
              <EmojiPickerButton
                onSelect={(emoji) => setContent((prev) => `${prev}${emoji}`)}
                showLabel
                label="إيموشن"
                align="right"
                placement="top"
              />
            </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              {visibility === 'only_me' ? (
                <Lock className="w-3.5 h-3.5 text-[#9B2C2C] dark:text-[#F4A1AA]" />
              ) : visibility === 'friends' || isProfilePrivate ? (
                <Users className="w-3.5 h-3.5 text-[#0F5C6E] dark:text-[#DEB05B]" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-[#5A6778] dark:text-[#9AA8BC]" />
              )}
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as PostVisibility)}
                aria-label="خصوصية المنشور"
                className="px-2.5 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs font-medium text-[#2C3A4B] dark:text-[#E2E8F0]"
              >
                {!isProfilePrivate && <option value="public">عام · كل العيلة</option>}
                <option value="friends">الأصدقاء فقط</option>
                <option value="only_me">خاص بي فقط</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={submitting || uploadingImage || (!content.trim() && !imageUrl.trim())}
              className="px-5 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'جاري النشر...' : 'نشر'}
            </button>
          </div>
        </div>
        {isProfilePrivate && (
          <p className="mt-2 text-[11px] text-[#5A6778] dark:text-[#9AA8BC]">
            صفحتك مضبوطة كـ <strong>خاصة</strong> — ستظهر منشوراتك لأصدقائك فقط أو لك وحدك.
          </p>
        )}
      </form>
    </section>
  );
}

export function HomeFeed({
  currentMember,
  isModeratorOrAdmin,
  appConfig,
  members,
  posts,
  friendships = [],
  searchQuery,
  onPostsChange,
  onOpenProfile,
  hasMore,
  onLoadMore,
  loadingPosts,
  onNotify,
  focusedPost,
  onClearFocusedPost,
}: HomeFeedProps) {
  const acceptedFriendIds = new Set(
    friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.userIds.find((uid) => uid !== currentMember.id) || '')
      .filter(Boolean)
  );

  const visiblePosts = [...posts]
    .filter((p) => canViewPost(p, currentMember.id, members, acceptedFriendIds))
    .filter((p) => isModeratorOrAdmin || p.isPrivateOnly || !p.hidden)
    .filter((p) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        (p.feeling || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    });

  return (
    <div className="space-y-5">
      <PostComposer
        currentMember={currentMember}
        members={members}
        friendships={friendships}
        onPostsChange={onPostsChange}
        onNotify={onNotify}
      />

      {loadingPosts && posts.length === 0 ? (
        <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-8 text-center text-xs text-[#6B7A8D]">
          جاري تحميل أخبار العيلة...
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-10 text-center">
          <p className="text-sm font-semibold text-[#1B2D45] dark:text-white mb-1">
            لا توجد منشورات مطابقة حالياً
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentMember={currentMember}
              members={members}
              isModeratorOrAdmin={isModeratorOrAdmin}
              appConfig={appConfig}
              onOpenProfile={onOpenProfile}
              onRefreshFeed={onPostsChange}
              onNotify={onNotify}
              focusAction={focusedPost?.id === post.id ? focusedPost.action : undefined}
              focusNonce={focusedPost?.id === post.id ? focusedPost.nonce : undefined}
              onClearFocus={onClearFocusedPost}
            />
          ))}
          {hasMore && !searchQuery.trim() && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={onLoadMore}
                className="px-6 py-2.5 rounded-xl bg-white dark:bg-[#151E2B] border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold text-[#1B2D45] dark:text-white hover:border-[#0F5C6E] cursor-pointer"
              >
                عرض المزيد من المنشورات
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PostCardProps {
  post: Post;
  currentMember: Member;
  members?: Member[];
  isModeratorOrAdmin: boolean;
  appConfig: AppConfig;
  onOpenProfile: (memberId: string) => void;
  onRefreshFeed: () => Promise<void>;
  onNotify: (msg: string) => void;
  focusAction?: 'comments' | 'reactions';
  focusNonce?: number;
  onClearFocus?: () => void;
}

const REACTION_ICONS: Record<ReactionType, typeof ThumbsUp> = {
  like: ThumbsUp,
  love: Heart,
  haha: Smile,
  support: Sparkles,
  congrats: PartyPopper,
};

const REACTION_EMOJIS: Record<ReactionType, string> = {
  like: '👍',
  love: '❤️',
  haha: '😂',
  support: '👏',
  congrats: '🎉',
};

export function PostCard({
  post,
  currentMember,
  members = [],
  isModeratorOrAdmin,
  appConfig,
  onOpenProfile,
  onRefreshFeed,
  onNotify,
  focusAction,
  focusNonce,
  onClearFocus,
}: PostCardProps) {
  const getAvatarUrl = (userId: string): string | undefined => {
    if (userId === currentMember.id) return currentMember.avatarUrl;
    return members.find((m) => m.id === userId)?.avatarUrl;
  };
  const [myReaction, setMyReaction] = useState<ReactionType | null>(null);
  const [localReactionCount, setLocalReactionCount] = useState(post.reactionCount);
  const [localCommentCount, setLocalCommentCount] = useState(post.commentCount);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('محتوى غير مناسب للعيلة');
  const [deleting, setDeleting] = useState(false);

  // Post editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content || '');
  const [editImageUrl, setEditImageUrl] = useState(post.imageUrl || '');
  const [editFeeling, setEditFeeling] = useState(post.feeling || '');
  const [editVisibility, setEditVisibility] = useState<PostVisibility>(
    post.isPrivateOnly ? 'only_me' : post.visibility || 'public'
  );
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingEditImage, setUploadingEditImage] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  // Reactions viewer modal state
  const [reactionsModalOpen, setReactionsModalOpen] = useState(false);
  const [loadingReactions, setLoadingReactions] = useState(false);
  const [reactionsList, setReactionsList] = useState<
    Array<{ userId: string; type: ReactionType; updatedAt?: Date }>
  >([]);
  const [reactionFilter, setReactionFilter] = useState<'all' | ReactionType>('all');

  const activeReactions = (appConfig.activeReactions?.length
    ? appConfig.activeReactions
    : (['like', 'love', 'haha', 'support', 'congrats'] as ReactionType[])) as ReactionType[];

  const [highlighted, setHighlighted] = useState(false);
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setLocalReactionCount(post.reactionCount);
    setLocalCommentCount(post.commentCount);
  }, [post.reactionCount, post.commentCount]);

  useEffect(() => {
    if (!focusNonce) return;
    setHighlighted(true);
    const scrollTimer = window.setTimeout(() => {
      articleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    if (focusAction === 'comments') {
      setCommentsOpen(true);
      void loadComments();
    } else if (focusAction === 'reactions') {
      void openReactionsModal();
    }
    const clearTimer = window.setTimeout(() => {
      setHighlighted(false);
      onClearFocus?.();
    }, 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce]);

  useEffect(() => {
    if (!isEditing) {
      setEditContent(post.content || '');
      setEditImageUrl(post.imageUrl || '');
      setEditFeeling(post.feeling || '');
      setEditVisibility(post.isPrivateOnly ? 'only_me' : post.visibility || 'public');
    }
  }, [post.content, post.imageUrl, post.feeling, post.visibility, post.isPrivateOnly, isEditing]);

  async function loadComments() {
    setLoadingComments(true);
    try {
      const q = query(
        collection(db, 'posts', post.id, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(50)
      );
      const snap = await getDocs(q);
      setComments(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Comment, 'id'>) }))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `posts/${post.id}/comments`);
    } finally {
      setLoadingComments(false);
    }
  }

  async function toggleComments() {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments.length === 0) await loadComments();
  }

  async function handleReact(type: ReactionType) {
    setShowReactionsMenu(false);
    const reactionRef = doc(db, 'posts', post.id, 'reactions', currentMember.id);
    const postRef = doc(db, 'posts', post.id);
    try {
      if (myReaction === type) {
        setMyReaction(null);
        setLocalReactionCount((c) => Math.max(0, c - 1));
        await deleteDoc(reactionRef);
        await updateDoc(postRef, { reactionCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        const wasNull = myReaction === null;
        setMyReaction(type);
        if (wasNull) setLocalReactionCount((c) => c + 1);
        await setDoc(reactionRef, {
          postId: post.id,
          userId: currentMember.id,
          type,
          updatedAt: serverTimestamp(),
        });
        if (wasNull) {
          await updateDoc(postRef, { reactionCount: increment(1), updatedAt: serverTimestamp() });
          const label = appConfig.reactionLabels?.[type] || REACTION_META[type]?.label || type;
          void sendFamilyNotification({
            recipientId: post.authorId,
            actor: currentMember,
            type: 'reaction',
            title: `تفاعل ${currentMember.fullName} مع منشورك`,
            body: `${REACTION_EMOJIS[type] || ''} ${label}`.trim(),
            targetPage: 'feed',
            targetId: post.id,
            targetAction: 'reactions',
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/reactions`);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    try {
      const payload: Record<string, unknown> = {
        postId: post.id,
        authorId: currentMember.id,
        authorName: currentMember.fullName,
        authorInitials: currentMember.initials,
        authorColor: currentMember.avatarColor,
        content: text.slice(0, 800),
        hidden: false,
        createdAt: serverTimestamp(),
      };
      if (replyToId) payload.parentCommentId = replyToId;
      await addDoc(collection(db, 'posts', post.id, 'comments'), payload);
      await updateDoc(doc(db, 'posts', post.id), {
        commentCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      void sendFamilyNotification({
        recipientId: post.authorId,
        actor: currentMember,
        type: 'comment',
        title: `تعليق جديد من ${currentMember.fullName}`,
        body: text.slice(0, 120),
        targetPage: 'feed',
        targetId: post.id,
        targetAction: 'comments',
      });
      setCommentText('');
      setReplyToId(null);
      setLocalCommentCount((c) => c + 1);
      await loadComments();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  }

  async function handleShare() {
    try {
      await addDoc(collection(db, 'posts'), {
        familyId: FAMILY_ID,
        authorId: currentMember.id,
        authorName: currentMember.fullName,
        authorInitials: currentMember.initials,
        authorColor: currentMember.avatarColor,
        content: 'مشاركة مميزة من أخبار العيلة:',
        sharedFromAuthor: post.authorName.slice(0, 100),
        sharedFromContent: post.content.slice(0, 600),
        ...(post.imageUrl ? { imageUrl: post.imageUrl } : {}),
        pinned: false,
        hidden: false,
        reportedCount: 0,
        commentCount: 0,
        reactionCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onNotify('تمت مشاركة المنشور في خلاصة العيلة.');
      await onRefreshFeed();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
    }
  }

  async function handleTogglePin() {
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        pinned: !post.pinned,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        currentMember,
        post.pinned ? 'إلغاء تثبيت منشور' : 'تثبيت منشور',
        'post',
        post.id
      );
      onNotify(post.pinned ? 'تم إلغاء تثبيت المنشور.' : 'تم تثبيت المنشور في أعلى الخلاصة.');
      await onRefreshFeed();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  }

  async function handleToggleHide() {
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        hidden: !post.hidden,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        currentMember,
        post.hidden ? 'إظهار منشور' : 'إخفاء منشور',
        'post',
        post.id
      );
      onNotify(post.hidden ? 'تم إعادة إظهار المنشور.' : 'تم إخفاء المنشور عن الأعضاء.');
      await onRefreshFeed();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    }
  }

  async function handleReportSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'reports'), {
        familyId: FAMILY_ID,
        targetType: 'post',
        targetId: post.id,
        postId: post.id,
        targetExcerpt: (post.content || 'منشور مصوّر').slice(0, 300),
        reason: reportReason.slice(0, 200),
        reporterId: currentMember.id,
        reporterName: currentMember.fullName,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        reportedCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setShowReportForm(false);
      onNotify('تم إرسال البلاغ للمراجعة من المشرفين.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  }

  async function openReactionsModal() {
    setReactionsModalOpen(true);
    setReactionFilter('all');
    setLoadingReactions(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'posts', post.id, 'reactions'), limit(100))
      );
      const list = snap.docs
        .map((d) => {
          const data = d.data() as { userId?: string; type?: ReactionType; updatedAt?: { toDate?: () => Date } };
          return {
            userId: data.userId || d.id,
            type: (data.type || 'like') as ReactionType,
            updatedAt: data.updatedAt?.toDate?.(),
          };
        })
        .sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
      setReactionsList(list);
      setLocalReactionCount(list.length);
      const mine = list.find((r) => r.userId === currentMember.id);
      if (mine) setMyReaction(mine.type);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `posts/${post.id}/reactions`);
    } finally {
      setLoadingReactions(false);
    }
  }

  async function handleEditFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEditImage(true);
    try {
      const result = await uploadCompressedFamilyImage(file);
      setEditImageUrl(result.url);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'تعذر رفع الصورة. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setUploadingEditImage(false);
      if (editFileInputRef.current) editFileInputRef.current.value = '';
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    const text = editContent.trim();
    const cleanImg = sanitizeImageUrl(editImageUrl);
    if (!text && !cleanImg) {
      onNotify('لا يمكن حفظ منشور فارغ بدون نص أو صورة.');
      return;
    }
    const isAuthor = post.authorId === currentMember.id;
    const authorIsPrivate =
      isAuthor && currentMember.profilePrivacy === 'private';
    const nextVisibility: PostVisibility = isAuthor
      ? editVisibility === 'only_me'
        ? 'only_me'
        : authorIsPrivate
          ? 'friends'
          : editVisibility
      : post.visibility || 'public';
    const wasPrivateOnly = Boolean(post.isPrivateOnly);
    const becomingPrivateOnly = isAuthor && nextVisibility === 'only_me';

    setSavingEdit(true);
    try {
      if (wasPrivateOnly !== becomingPrivateOnly) {
        const baseDoc: Record<string, unknown> = {
          familyId: FAMILY_ID,
          authorId: currentMember.id,
          authorName: currentMember.fullName,
          authorInitials: currentMember.initials,
          authorColor: currentMember.avatarColor,
          content: text.slice(0, 2000),
          visibility: nextVisibility,
          commentCount: 0,
          reactionCount: 0,
          pinned: false,
          hidden: false,
          reportedCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanImg) baseDoc.imageUrl = cleanImg;
        if (editFeeling) baseDoc.feeling = editFeeling.slice(0, 80);
        if (post.taggedMemberNames?.length) {
          baseDoc.taggedMemberNames = post.taggedMemberNames.slice(0, 10);
        }

        if (becomingPrivateOnly) {
          await setDoc(doc(db, 'members', currentMember.id, 'private_posts', post.id), baseDoc);
          await deleteDoc(doc(db, 'posts', post.id));
        } else {
          await setDoc(doc(db, 'posts', post.id), baseDoc);
          await deleteDoc(doc(db, 'members', currentMember.id, 'private_posts', post.id));
        }
      } else if (wasPrivateOnly) {
        await updateDoc(doc(db, 'members', currentMember.id, 'private_posts', post.id), {
          content: text.slice(0, 2000),
          imageUrl: cleanImg,
          feeling: editFeeling.slice(0, 80),
          visibility: 'only_me',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'posts', post.id), {
          content: text.slice(0, 2000),
          imageUrl: cleanImg,
          feeling: editFeeling.slice(0, 80),
          ...(isAuthor ? { visibility: nextVisibility } : {}),
          updatedAt: serverTimestamp(),
        });
        if (isModeratorOrAdmin && !isAuthor) {
          await logAuditAction(
            currentMember,
            'تعديل منشور',
            'post',
            post.id,
            text.slice(0, 100)
          );
        }
      }
      setIsEditing(false);
      onNotify('تم حفظ تعديلات المنشور بنجاح.');
      await onRefreshFeed();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      if (post.isPrivateOnly) {
        await deleteDoc(doc(db, 'members', currentMember.id, 'private_posts', post.id));
      } else {
        await deleteDoc(doc(db, 'posts', post.id));
        if (isModeratorOrAdmin) {
          await logAuditAction(currentMember, 'حذف منشور', 'post', post.id, post.content.slice(0, 100));
        }
      }
      onNotify('تم حذف المنشور بنجاح.');
      await onRefreshFeed();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    } finally {
      setDeleting(false);
    }
  }

  const rootComments = comments.filter((c) => !c.parentCommentId && (isModeratorOrAdmin || !c.hidden));
  const canEdit = isModeratorOrAdmin || post.authorId === currentMember.id;
  const canDelete = isModeratorOrAdmin || post.authorId === currentMember.id;
  const ActiveReactionIcon = myReaction ? REACTION_ICONS[myReaction] : ThumbsUp;

  const reactionCounts = reactionsList.reduce<Partial<Record<ReactionType, number>>>((acc, r) => {
    acc[r.type] = (acc[r.type] || 0) + 1;
    return acc;
  }, {});
  const filteredReactions =
    reactionFilter === 'all'
      ? reactionsList
      : reactionsList.filter((r) => r.type === reactionFilter);

  return (
    <article
      id={`post-${post.id}`}
      ref={articleRef}
      className={`bg-white dark:bg-[#151E2B] border rounded-2xl overflow-hidden transition-shadow ${
        highlighted
          ? 'ring-2 ring-[#0F5C6E] dark:ring-[#DEB05B] border-[#0F5C6E] dark:border-[#DEB05B] shadow-lg'
          : post.hidden
            ? 'border-[#E5B8B8] dark:border-[#632D35] opacity-80'
            : 'border-[#E4E7EC] dark:border-[#243245]'
      }`}
    >
      {(post.pinned || post.hidden) && (
        <div className="px-5 py-2 bg-[#F8F6F0] dark:bg-[#1D2430] border-b border-[#E4E7EC] dark:border-[#243245] text-[11px] font-medium text-[#8A6115] dark:text-[#DEB05B] flex items-center gap-3">
          {post.pinned && (
            <span className="inline-flex items-center gap-1">
              <Pin className="w-3 h-3" />
              <span>منشور مثبّت</span>
            </span>
          )}
          {post.hidden && (
            <span className="inline-flex items-center gap-1 text-[#9B2C2C] dark:text-[#F4A1AA]">
              <EyeOff className="w-3 h-3" />
              <span>مخفي عن الأعضاء</span>
            </span>
          )}
        </div>
      )}

      <div className="p-5 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button type="button" onClick={() => onOpenProfile(post.authorId)} className="cursor-pointer shrink-0">
            <Avatar
              initials={post.authorInitials}
              color={post.authorColor}
              src={getAvatarUrl(post.authorId)}
              name={post.authorName}
              size="md"
            />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 text-sm">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorId)}
                className="font-bold text-[#1B2D45] dark:text-white hover:underline cursor-pointer"
              >
                {post.authorName}
              </button>
              {post.feeling && (
                <span className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                  يشعر بـ {post.feeling}
                </span>
              )}
            </div>
            <p className="text-xs text-[#6B7A8D] dark:text-[#8E9EB3] mt-0.5 flex flex-wrap items-center gap-1.5">
              <span>{formatRelativeArabic(post.createdAt?.toDate?.())}</span>
              {post.isPrivateOnly || post.visibility === 'only_me' ? (
                <span className="inline-flex items-center gap-1 text-[#9B2C2C] dark:text-[#F4A1AA] font-medium">
                  · <Lock className="w-3 h-3" /> خاص بي فقط
                </span>
              ) : post.visibility === 'friends' ? (
                <span className="inline-flex items-center gap-1 text-[#0F5C6E] dark:text-[#DEB05B] font-medium">
                  · <Users className="w-3 h-3" /> الأصدقاء فقط
                </span>
              ) : null}
              {post.taggedMemberNames && post.taggedMemberNames.length > 0 && (
                <span>· مع {post.taggedMemberNames.join('، ')}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isModeratorOrAdmin && !post.isPrivateOnly && (
            <>
              <button
                type="button"
                onClick={handleTogglePin}
                aria-label="تثبيت المنشور"
                className={`p-1.5 rounded-lg hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer ${
                  post.pinned ? 'text-[#B38230] dark:text-[#DEB05B]' : 'text-[#7A889B]'
                }`}
              >
                <Pin className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleHide}
                aria-label="إخفاء المنشور"
                className="p-1.5 rounded-lg text-[#7A889B] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
              >
                <EyeOff className="w-4 h-4" />
              </button>
            </>
          )}
          {!isModeratorOrAdmin && post.authorId !== currentMember.id && !post.isPrivateOnly && (
            <button
              type="button"
              onClick={() => setShowReportForm((v) => !v)}
              aria-label="إبلاغ عن المنشور"
              className="p-1.5 rounded-lg text-[#7A889B] hover:text-[#B38230] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              aria-label="تعديل المنشور"
              title="تعديل المنشور"
              className={`p-1.5 rounded-lg hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer ${
                isEditing ? 'text-[#0F5C6E] dark:text-[#DEB05B]' : 'text-[#7A889B]'
              }`}
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              aria-label="حذف المنشور"
              className="p-1.5 rounded-lg text-[#7A889B] hover:text-[#9B2C2C] hover:bg-[#FDF2F2] dark:hover:bg-[#2F1A1E] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showReportForm && (
        <form onSubmit={handleReportSubmit} className="mx-5 mb-3 p-3 rounded-xl bg-[#FEF9EC] dark:bg-[#292214] border border-[#EED79C] dark:border-[#5C4920] flex flex-wrap gap-2 items-center">
          <input
            type="text"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            required
            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#151E2B] border border-[#DCE1E8] dark:border-[#243245] text-xs"
          />
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#B38230] text-white text-xs font-semibold cursor-pointer">
            إرسال البلاغ
          </button>
          <button type="button" onClick={() => setShowReportForm(false)} className="px-2 py-1 text-xs text-[#5A6778] cursor-pointer">
            إلغاء
          </button>
        </form>
      )}

      {isEditing ? (
        <form onSubmit={handleSaveEdit} className="mx-5 mb-3 p-4 rounded-xl bg-[#F4F6F9] dark:bg-[#0D131C] border border-[#DCE1E8] dark:border-[#243245] space-y-3">
          <textarea
            rows={3}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            maxLength={2000}
            placeholder="عدّل نص المنشور..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#151E2B] border border-[#DCE1E8] dark:border-[#243245] text-[15px] leading-relaxed resize-none focus:outline-none focus:border-[#0F5C6E]"
          />

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={editFeeling}
              onChange={(e) => setEditFeeling(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
            >
              <option value="">بدون شعور</option>
              {FEELINGS.map((f) => (
                <option key={f} value={f}>يشعر بـ {f}</option>
              ))}
            </select>

            {post.authorId === currentMember.id && (
              <select
                value={editVisibility}
                onChange={(e) => setEditVisibility(e.target.value as PostVisibility)}
                aria-label="تغيير خصوصية المنشور"
                className="px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
              >
                {currentMember.profilePrivacy !== 'private' && (
                  <option value="public">عام · كل العيلة</option>
                )}
                <option value="friends">الأصدقاء فقط</option>
                <option value="only_me">خاص بي فقط</option>
              </select>
            )}

            <input
              ref={editFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleEditFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingEditImage}
              onClick={() => editFileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B] text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingEditImage ? 'جاري الرفع...' : editImageUrl ? 'تغيير الصورة' : 'إضافة صورة'}</span>
            </button>

            <EmojiPickerButton
              onSelect={(emoji) => setEditContent((prev) => `${prev}${emoji}`)}
              align="right"
              placement="top"
            />
          </div>

          {editImageUrl && (
            <div className="relative rounded-xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245]">
              <SafeImage
                src={sanitizeImageUrl(editImageUrl)}
                alt="صورة المنشور"
                className="w-full max-h-56 object-cover"
                aspectClass="h-40"
              />
              <button
                type="button"
                onClick={() => setEditImageUrl('')}
                aria-label="إزالة الصورة"
                className="absolute top-2 left-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#5A6778] dark:text-[#9AA8BC] hover:bg-[#E4E7EC]/60 dark:hover:bg-[#1E2A3A] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingEdit || uploadingEditImage || (!editContent.trim() && !editImageUrl.trim())}
              className="px-4 py-1.5 rounded-lg bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {post.content && (
            <p className="px-5 pb-3 text-[15px] text-[#1F2D3D] dark:text-[#E6EDF5] leading-relaxed whitespace-pre-line">
              {post.content}
            </p>
          )}

          {post.sharedFromAuthor && (
            <div className="mx-5 mb-3 p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-[#0F1621] border border-[#E4E7EC] dark:border-[#243245]">
              <p className="text-xs font-bold text-[#1B2D45] dark:text-white mb-1">
                مشاركة من {post.sharedFromAuthor}
              </p>
              <p className="text-xs text-[#4F5D6E] dark:text-[#A3B1C6] leading-relaxed">
                {post.sharedFromContent}
              </p>
            </div>
          )}

          {post.imageUrl && (
            <div className="w-full bg-[#E8EDF2] dark:bg-[#0D131C]">
              <SafeImage src={post.imageUrl} alt={`صورة منشور ${post.authorName}`} className="w-full max-h-[460px] object-cover" aspectClass="aspect-[16/10]" zoomable />
            </div>
          )}
        </>
      )}

      {!post.isPrivateOnly && (
        <>
          <div className="px-5 py-2.5 flex items-center justify-between text-xs text-[#6B7A8D] dark:text-[#9AA8BC] tabular-nums">
            <button
              type="button"
              onClick={openReactionsModal}
              className="hover:underline hover:text-[#1B2D45] dark:hover:text-white cursor-pointer flex items-center gap-1"
            >
              <span>{localReactionCount} تفاعل</span>
            </button>
            <button type="button" onClick={toggleComments} className="hover:underline cursor-pointer">
              {localCommentCount} تعليق
            </button>
          </div>

          <div className="mx-5 border-t border-[#F0F2F5] dark:border-[#223042] py-1.5 grid grid-cols-3 gap-1 relative">
        <div className="relative">
          <button
            type="button"
            onClick={() => handleReact(myReaction || activeReactions[0] || 'like')}
            onMouseEnter={() => setShowReactionsMenu(true)}
            className={`w-full py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer ${
              myReaction
                ? REACTION_META[myReaction].colorClass
                : 'text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1E2A3A]'
            }`}
          >
            <ActiveReactionIcon className="w-4 h-4" />
            <span>
              {myReaction
                ? appConfig.reactionLabels?.[myReaction] || REACTION_META[myReaction].short
                : appConfig.reactionLabels?.like || 'إعجاب'}
            </span>
          </button>

          {showReactionsMenu && (
            <div
              onMouseLeave={() => setShowReactionsMenu(false)}
              className="absolute bottom-full right-0 mb-1.5 bg-white dark:bg-[#1B2636] border border-[#DCE1E8] dark:border-[#2D3E54] rounded-2xl shadow-xl p-1.5 flex items-center gap-1 z-20"
            >
              {activeReactions.map((type) => {
                const emoji = REACTION_EMOJIS[type] || '👍';
                const label = appConfig.reactionLabels?.[type] || REACTION_META[type]?.label || type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleReact(type)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F4F5F7] dark:hover:bg-[#243245] whitespace-nowrap cursor-pointer ${
                      REACTION_META[type]?.colorClass || ''
                    }`}
                  >
                    <span className="text-sm leading-none">{emoji}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleComments}
          className="w-full py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
        >
          <MessageSquare className="w-4 h-4" />
          <span>تعليق</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="w-full py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>مشاركة</span>
        </button>
      </div>
        </>
      )}

      {commentsOpen && (
        <div className="px-5 pb-5 pt-3 border-t border-[#F0F2F5] dark:border-[#223042] bg-[#FAFBFC] dark:bg-[#121A26] space-y-3">
          {loadingComments ? (
            <p className="text-xs text-[#6B7A8D]">جاري تحميل التعليقات...</p>
          ) : rootComments.length === 0 ? (
            <p className="text-xs text-[#6B7A8D]">لا توجد تعليقات بعد.</p>
          ) : (
            <div className="space-y-3">
              {rootComments.map((c) => {
                const replies = comments.filter((r) => r.parentCommentId === c.id && (isModeratorOrAdmin || !r.hidden));
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="flex items-start gap-2.5">
                      <Avatar
                        initials={c.authorInitials}
                        color={c.authorColor}
                        src={getAvatarUrl(c.authorId)}
                        name={c.authorName}
                        size="xs"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="bg-white dark:bg-[#1B2636] border border-[#E4E7EC] dark:border-[#263447] rounded-xl px-3.5 py-2">
                          <p className="text-xs font-bold text-[#1B2D45] dark:text-white">{c.authorName}</p>
                          <p className="text-xs text-[#2C3A4B] dark:text-[#DFE6EE] mt-0.5 leading-relaxed">{c.content}</p>
                        </div>
                        <div className="flex items-center gap-3 mt-1 px-1 text-[11px] text-[#6B7A8D]">
                          <span>{formatRelativeArabic(c.createdAt?.toDate?.())}</span>
                          <button type="button" onClick={() => setReplyToId(c.id)} className="font-semibold hover:text-[#0F5C6E] cursor-pointer">رد</button>
                        </div>
                      </div>
                    </div>
                    {replies.length > 0 && (
                      <div className="mr-8 space-y-2">
                        {replies.map((rep) => (
                          <div key={rep.id} className="flex items-start gap-2">
                            <Avatar
                              initials={rep.authorInitials}
                              color={rep.authorColor}
                              src={getAvatarUrl(rep.authorId)}
                              name={rep.authorName}
                              size="xs"
                            />
                            <div className="bg-white dark:bg-[#1B2636] border border-[#E4E7EC] dark:border-[#263447] rounded-xl px-3 py-1.5 flex-1">
                              <p className="text-xs font-bold text-[#1B2D45] dark:text-white">{rep.authorName}</p>
                              <p className="text-xs text-[#2C3A4B] dark:text-[#DFE6EE] mt-0.5">{rep.content}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-1">
            <Avatar
              initials={currentMember.initials}
              color={currentMember.avatarColor}
              src={currentMember.avatarUrl}
              name={currentMember.fullName}
              size="xs"
            />
            <EmojiPickerButton
              onSelect={(emoji) => setCommentText((prev) => `${prev}${emoji}`)}
              align="right"
              placement="top"
            />
            <div className="flex-1 relative">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={800}
                placeholder={replyToId ? 'اكتب رداً...' : 'اكتب تعليقاً...'}
                className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#1B2636] border border-[#DCE1E8] dark:border-[#29384D] text-xs focus:outline-none focus:border-[#0F5C6E]"
              />
              {replyToId && (
                <button type="button" onClick={() => setReplyToId(null)} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#6B7A8D] cursor-pointer">
                  إلغاء
                </button>
              )}
            </div>
            <button type="submit" disabled={!commentText.trim()} aria-label="إرسال التعليق" className="w-9 h-9 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0">
              <Send className="w-3.5 h-3.5 rotate-180" />
            </button>
          </form>
        </div>
      )}

      {reactionsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setReactionsModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="الأشخاص الذين تفاعلوا مع المنشور"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl shadow-2xl overflow-hidden max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#E4E7EC] dark:border-[#243245] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
                التفاعلات على المنشور ({reactionsList.length})
              </h3>
              <button
                type="button"
                onClick={() => setReactionsModalOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-full hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center justify-center text-[#5A6778] dark:text-[#9AA8BC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reactionsList.length > 0 && (
              <div className="px-4 py-2.5 border-b border-[#F0F2F5] dark:border-[#223042] flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setReactionFilter('all')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                    reactionFilter === 'all'
                      ? 'bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                      : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1]'
                  }`}
                >
                  الكل ({reactionsList.length})
                </button>
                {(Object.keys(reactionCounts) as ReactionType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setReactionFilter(type)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer flex items-center gap-1 ${
                      reactionFilter === type
                        ? 'bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                        : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1]'
                    }`}
                  >
                    <span>{REACTION_EMOJIS[type]}</span>
                    <span className="tabular-nums">{reactionCounts[type]}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="overflow-y-auto p-3 space-y-1 flex-1">
              {loadingReactions ? (
                <p className="text-xs text-center text-[#6B7A8D] py-8">جاري تحميل التفاعلات...</p>
              ) : filteredReactions.length === 0 ? (
                <p className="text-xs text-center text-[#6B7A8D] py-8">لا توجد تفاعلات بعد.</p>
              ) : (
                filteredReactions.map((r) => {
                  const member =
                    r.userId === currentMember.id
                      ? currentMember
                      : members.find((m) => m.id === r.userId);
                  const displayName = member?.fullName || 'عضو من العيلة';
                  const reactionLabel =
                    appConfig.reactionLabels?.[r.type] || REACTION_META[r.type]?.label || r.type;
                  return (
                    <button
                      key={r.userId}
                      type="button"
                      onClick={() => {
                        setReactionsModalOpen(false);
                        onOpenProfile(r.userId);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-[#F4F6F9] dark:hover:bg-[#1C2736] flex items-center justify-between gap-3 text-right cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <Avatar
                            initials={member?.initials || displayName.slice(0, 2)}
                            color={member?.avatarColor || '#0F5C6E'}
                            src={member?.avatarUrl}
                            name={displayName}
                            size="sm"
                          />
                          <span className="absolute -bottom-0.5 -left-0.5 text-xs leading-none bg-white dark:bg-[#151E2B] rounded-full p-0.5 shadow-sm">
                            {REACTION_EMOJIS[r.type]}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1B2D45] dark:text-white truncate">
                            {displayName}
                          </p>
                          <p className="text-[11px] text-[#6B7A8D] dark:text-[#9AA8BC]">
                            {reactionLabel}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
