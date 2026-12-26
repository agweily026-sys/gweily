import { Timestamp } from 'firebase/firestore';

export type NavPage =
  | 'feed'
  | 'tree'
  | 'albums'
  | 'events'
  | 'messages'
  | 'group_chat'
  | 'modules'
  | 'profile'
  | 'admin';

export type UserRole =
  | 'super_admin'
  | 'branch_admin'
  | 'moderator'
  | 'admin' // legacy alias treated as super_admin
  | 'member';

export type MemberStatus = 'approved' | 'pending' | 'suspended';

export type ProfilePrivacy = 'public' | 'private';

export type PostVisibility = 'public' | 'friends' | 'only_me';

export type ReactionType = 'like' | 'love' | 'haha' | 'support' | 'congrats';

export type RsvpStatus = 'going' | 'maybe' | 'not_going';

export type EventType = 'wedding' | 'birthday' | 'reunion' | 'gathering';

export interface Member {
  id: string;
  familyId: 'gweily';
  fullName: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  coverUrl?: string;
  generation: number;
  branch: string;
  relationLabel?: string;
  city?: string;
  bio?: string;
  birthday?: string; // MM-DD
  birthYear?: number;
  role: UserRole;
  status?: MemberStatus;
  profilePrivacy?: ProfilePrivacy;
  customFields?: Record<string, string>;
  isSeeded?: boolean;
  isOnline?: boolean;
  hasWhatsapp?: boolean;
  inviteCodeUsed?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPrivate {
  ownerId: string;
  email: string;
  phone?: string;
  updatedAt?: Timestamp | null;
}

export interface JoinRequest {
  id: string;
  familyId: 'gweily';
  requesterId: string;
  fullName: string;
  relationToFamily: string;
  email: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InviteCode {
  id: string;
  familyId: 'gweily';
  code: string;
  label?: string;
  branch?: string;
  expiresAt?: string; // YYYY-MM-DD
  createdBy: string;
  maxUses: number;
  usesCount: number;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Post {
  id: string;
  familyId: 'gweily';
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorColor: string;
  content: string;
  imageUrl?: string;
  feeling?: string;
  taggedMemberNames?: string[];
  visibility?: PostVisibility;
  isPrivateOnly?: boolean; // client-only flag for docs under members/{uid}/private_posts
  pinned?: boolean;
  hidden?: boolean;
  reportedCount?: number;
  commentCount: number;
  reactionCount: number;
  sharedFromAuthor?: string;
  sharedFromContent?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorColor: string;
  parentCommentId?: string;
  content: string;
  hidden?: boolean;
  createdAt?: Timestamp | null;
}

export interface Reaction {
  id: string;
  postId: string;
  userId: string;
  type: ReactionType;
  updatedAt?: Timestamp | null;
}

export interface Album {
  id: string;
  familyId: 'gweily';
  title: string;
  description?: string;
  coverUrl?: string;
  eventDate?: string;
  createdBy: string;
  createdByName: string;
  photoCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Photo {
  id: string;
  albumId: string;
  imageUrl: string;
  caption?: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: Timestamp | null;
}

export interface FamilyEvent {
  id: string;
  familyId: 'gweily';
  title: string;
  description?: string;
  eventType: EventType;
  eventDate: string;
  eventTime?: string;
  location: string;
  coverUrl?: string;
  createdBy: string;
  createdByName: string;
  goingCount: number;
  maybeCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EventRsvp {
  id: string;
  eventId: string;
  userId: string;
  userName: string;
  status: RsvpStatus;
  updatedAt?: Timestamp | null;
}

export interface FamilyRelationship {
  id: string;
  familyId: 'gweily';
  fromMemberId: string;
  toMemberId: string;
  type: 'parent' | 'spouse';
  createdBy: string;
  createdAt?: Timestamp | null;
}

export interface ChatThread {
  id: string;
  familyId: 'gweily';
  type: 'group' | 'direct';
  title: string;
  participantIds?: string[];
  lastMessageText?: string;
  lastSenderName?: string;
  updatedAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  senderColor: string;
  content: string;
  createdAt?: Timestamp | null;
}

export interface AppNotification {
  id: string;
  familyId: 'gweily';
  recipientId: string;
  actorId: string;
  actorName: string;
  type:
    | 'reaction'
    | 'comment'
    | 'tag'
    | 'post'
    | 'event'
    | 'join_request'
    | 'message'
    | 'friend_request'
    | 'friend_accepted';
  title: string;
  body?: string;
  targetPage: 'feed' | 'tree' | 'albums' | 'events' | 'messages' | 'group_chat' | 'admin' | 'modules' | 'profile';
  targetId?: string;
  targetAction?: 'comments' | 'reactions' | 'profile' | 'chat';
  read: boolean;
  createdAt?: Timestamp | null;
}

export interface Friendship {
  id: string;
  familyId: 'gweily';
  userIds: string[];
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface NavItemConfig {
  id: 'feed' | 'tree' | 'albums' | 'events' | 'messages' | 'group_chat' | 'modules';
  label: string;
  visible: boolean;
}

export interface FeatureFlags {
  tree: boolean;
  albums: boolean;
  events: boolean;
  chat: boolean;
  groupChat: boolean;
  invites: boolean;
  modules: boolean;
}

export interface AnnouncementBanner {
  enabled: boolean;
  text: string;
  tone: 'info' | 'gold' | 'success';
}

export interface AppConfig {
  id: string;
  familyId: 'gweily';
  familyTitle: string;
  branches: string[];
  generationLabels: string[];
  activeReactions: ReactionType[];
  reactionLabels: Record<ReactionType, string>;
  roleLabels?: Record<UserRole, string>;
  features: FeatureFlags;
  announcement: AnnouncementBanner;
  navItems: NavItemConfig[];
  storageLimitMb: number;
  openSignup?: boolean;
  autoApproveNewUsers?: boolean;
  defaultBranch?: string;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export interface FieldDefinition {
  id: string;
  familyId: 'gweily';
  key: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'date' | 'select' | 'number';
  options?: string[];
  visible: boolean;
  required: boolean;
  order: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ContentReport {
  id: string;
  familyId: 'gweily';
  targetType: 'post' | 'comment';
  targetId: string;
  postId: string;
  targetExcerpt: string;
  reason: string;
  reporterId: string;
  reporterName: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  familyId: 'gweily';
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt?: Timestamp | null;
}

export interface CustomModuleField {
  id: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'textarea';
  options?: string[];
}

export interface CustomModule {
  id: string;
  familyId: 'gweily';
  title: string;
  description?: string;
  moduleType: 'poll' | 'survey' | 'profile_section';
  fields: CustomModuleField[];
  active: boolean;
  createdBy: string;
  createdByName: string;
  responseCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ModuleResponse {
  id: string;
  moduleId: string;
  respondentId: string;
  respondentName: string;
  answers: Record<string, string>;
  createdAt?: Timestamp | null;
}

export interface ChangelogEntry {
  id: string;
  familyId: 'gweily';
  title: string;
  category: 'feature' | 'security' | 'schema' | 'ui';
  status: 'done' | 'planned' | 'review';
  notes?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'مدير عام (كبير العيلة)',
  admin: 'مدير عام (كبير العيلة)',
  branch_admin: 'مدير فرع',
  moderator: 'مشرف محتوى',
  member: 'فرد من العيلة',
};

export function getRoleLabel(
  role: UserRole,
  appConfig?: Pick<AppConfig, 'roleLabels'> | null
): string {
  const custom = appConfig?.roleLabels?.[role];
  if (typeof custom === 'string' && custom.trim().length > 0) {
    return custom.trim();
  }
  return ROLE_LABELS[role] || 'فرد من العيلة';
}

export const REACTION_META: Record<
  ReactionType,
  { label: string; short: string; colorClass: string }
> = {
  like: { label: 'إعجاب', short: 'أعجبني', colorClass: 'text-[#0F5C6E] dark:text-[#5BC0D1]' },
  love: { label: 'أحببته', short: 'أحببته', colorClass: 'text-[#B53D4D] dark:text-[#F08A98]' },
  haha: { label: 'أضحكني', short: 'أضحكني', colorClass: 'text-[#B38230] dark:text-[#DEB05B]' },
  support: { label: 'أدعمك', short: 'أدعمك', colorClass: 'text-[#2D6A4F] dark:text-[#74C69D]' },
  congrats: { label: 'مبروك', short: 'مبروك', colorClass: 'text-[#6A4C93] dark:text-[#C0A2E8]' },
};

export const EGYPT_GOVERNORATES: string[] = [
  'القاهرة',
  'الجيزة',
  'الإسكندرية',
  'الدقهلية',
  'البحر الأحمر',
  'البحيرة',
  'الفيوم',
  'الغربية',
  'الإسماعيلية',
  'المنوفية',
  'المنيا',
  'القليوبية',
  'الوادي الجديد',
  'السويس',
  'أسوان',
  'أسيوط',
  'بني سويف',
  'بورسعيد',
  'دمياط',
  'الشرقية',
  'جنوب سيناء',
  'كفر الشيخ',
  'مطروح',
  'الأقصر',
  'قنا',
  'شمال سيناء',
  'سوهاج',
];

export function withGovernorateBranches(branches?: string[]): string[] {
  const base = Array.isArray(branches) ? branches.filter(Boolean) : [];
  return Array.from(new Set([...base, ...EGYPT_GOVERNORATES]));
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  id: 'main',
  familyId: 'gweily',
  familyTitle: 'جويلي',
  branches: withGovernorateBranches([
    'الفرع الرئيسي - القاهرة',
    'فرع المهندس طارق',
    'فرع د. خالد',
    'فرع سلمى',
  ]),
  generationLabels: [
    'الجيل الأول · الأجداد والمؤسسون',
    'الجيل الثاني · الآباء والأعمام',
    'الجيل الثالث · الأبناء والأحفاد',
    'الجيل الرابع · الصغار',
  ],
  activeReactions: ['like', 'love', 'haha', 'support', 'congrats'],
  reactionLabels: {
    like: 'إعجاب',
    love: 'أحببته',
    haha: 'أضحكني',
    support: 'أدعمك',
    congrats: 'مبروك',
  },
  roleLabels: { ...ROLE_LABELS },
  features: {
    tree: true,
    albums: true,
    events: true,
    chat: true,
    groupChat: true,
    invites: true,
    modules: true,
  },
  announcement: {
    enabled: false,
    text: '',
    tone: 'gold',
  },
  navItems: [
    { id: 'feed', label: 'الرئيسية', visible: true },
    { id: 'tree', label: 'الشجرة', visible: true },
    { id: 'albums', label: 'الألبومات', visible: true },
    { id: 'events', label: 'المناسبات', visible: true },
    { id: 'messages', label: 'الرسائل', visible: true },
    { id: 'group_chat', label: 'الرسائل الجماعية', visible: true },
    { id: 'modules', label: 'استطلاعات', visible: true },
  ],
  storageLimitMb: 500,
  openSignup: true,
  autoApproveNewUsers: true,
  defaultBranch: 'الفرع الرئيسي - القاهرة',
};

export function isSuperAdminRole(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function isAdminOrModeratorRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'admin' ||
    role === 'branch_admin' ||
    role === 'moderator'
  );
}

export function canViewPost(
  post: Post,
  currentMemberId: string,
  members: Member[],
  acceptedFriendIds: Set<string>
): boolean {
  if (post.authorId === currentMemberId) return true;
  if (post.isPrivateOnly || post.visibility === 'only_me') return false;
  const author = members.find((m) => m.id === post.authorId);
  if (post.visibility === 'friends' || author?.profilePrivacy === 'private') {
    return acceptedFriendIds.has(post.authorId);
  }
  return true;
}
