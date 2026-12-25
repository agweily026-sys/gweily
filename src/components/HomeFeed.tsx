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
  EyeOff,
  Flag,
  Heart,
  Image as ImageIcon,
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
  REACTION_META,
  type AppConfig,
  type Comment,
  type Member,
  type Post,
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
  searchQuery: string;
  onPostsChange: () => Promise<void>;
  onOpenProfile: (memberId: string) => void;
  hasMore: boolean;
  onLoadMore: () => void;
  loadingPosts: boolean;
  onNotify: (msg: string) => void;
}

export function HomeFeed({
  currentMember,
  isModeratorOrAdmin,
  appConfig,
  members,
  posts,
  searchQuery,
  onPostsChange,
  onOpenProfile,
  hasMore,
  onLoadMore,
  loadingPosts,
  onNotify,
}: HomeFeedProps) {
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
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visiblePosts = [...posts]
    .filter((p) => isModeratorOrAdmin || !p.hidden)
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

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        familyId: FAMILY_ID,
        authorId: currentMember.id,
        authorName: currentMember.fullName,
        authorInitials: currentMember.initials,
        authorColor: currentMember.avatarColor,
        content: text.slice(0, 2000),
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

      await addDoc(collection(db, 'posts'), payload);

      // Send real-time notifications for tagged members & family feed
      const taggedMembers = members.filter(
        (m) => m.id !== currentMember.id && taggedNames.includes(m.fullName)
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
        });
      }
      const otherRecipients = members
        .filter(
          (m) =>
            m.id !== currentMember.id &&
            m.status !== 'suspended' &&
            !m.isSeeded &&
            !taggedIds.has(m.id)
        )
        .map((m) => m.id);
      void broadcastFamilyNotifications({
        recipientIds: otherRecipients,
        actor: currentMember,
        type: 'post',
        title: `منشور جديد من ${currentMember.fullName}`,
        body: (text || 'شارك صورة جديدة مع العيلة').slice(0, 120),
        targetPage: 'feed',
      });

      setContent('');
      setImageUrl('');
      setUploadNote('');
      setUploadError('');
      setFeeling('');
      setTaggedNames([]);
      setShowImagePicker(false);
      setShowFeelingPicker(false);
      setShowTagPicker(false);
      onNotify('تم نشر مشاركتك في أخبار العيلة.');
      await onPostsChange();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Create Post Composer */}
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
                placeholder={`بماذا تفكر اليوم يا ${currentMember.fullName.split(' ')[0]}؟ شارك خبر أو ذكرى مع العيلة...`}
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
            <button
              type="submit"
              disabled={submitting || uploadingImage || (!content.trim() && !imageUrl.trim())}
              className="px-5 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'جاري النشر...' : 'نشر'}
            </button>
          </div>
        </form>
      </section>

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

  const activeReactions = (appConfig.activeReactions?.length
    ? appConfig.activeReactions
    : (['like', 'love', 'haha', 'support', 'congrats'] as ReactionType[])) as ReactionType[];

  useEffect(() => {
    setLocalReactionCount(post.reactionCount);
    setLocalCommentCount(post.commentCount);
  }, [post.reactionCount, post.commentCount]);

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

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      if (isModeratorOrAdmin) {
        await logAuditAction(currentMember, 'حذف منشور', 'post', post.id, post.content.slice(0, 100));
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
  const canDelete = isModeratorOrAdmin || post.authorId === currentMember.id;
  const ActiveReactionIcon = myReaction ? REACTION_ICONS[myReaction] : ThumbsUp;

  return (
    <article
      className={`bg-white dark:bg-[#151E2B] border rounded-2xl overflow-hidden ${
        post.hidden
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
            <p className="text-xs text-[#6B7A8D] dark:text-[#8E9EB3] mt-0.5">
              {formatRelativeArabic(post.createdAt?.toDate?.())}
              {post.taggedMemberNames && post.taggedMemberNames.length > 0 && (
                <> · مع {post.taggedMemberNames.join('، ')}</>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isModeratorOrAdmin && (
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
          {!isModeratorOrAdmin && post.authorId !== currentMember.id && (
            <button
              type="button"
              onClick={() => setShowReportForm((v) => !v)}
              aria-label="إبلاغ عن المنشور"
              className="p-1.5 rounded-lg text-[#7A889B] hover:text-[#B38230] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
            >
              <Flag className="w-4 h-4" />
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
          <SafeImage src={post.imageUrl} alt={`صورة منشور ${post.authorName}`} className="w-full max-h-[460px] object-cover" aspectClass="aspect-[16/10]" />
        </div>
      )}

      <div className="px-5 py-2.5 flex items-center justify-between text-xs text-[#6B7A8D] dark:text-[#9AA8BC] tabular-nums">
        <span>{localReactionCount} تفاعل</span>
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
    </article>
  );
}
