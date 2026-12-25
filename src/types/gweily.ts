import { Timestamp } from 'firebase/firestore';

export type NavPage =
  | 'feed'
  | 'tree'
  | 'albums'
  | 'events'
  | 'messages'
  | 'profile'
  | 'admin';

export type ReactionType = 'like' | 'love' | 'haha' | 'support' | 'congrats';

export type RsvpStatus = 'going' | 'maybe' | 'not_going';

export type EventType = 'wedding' | 'birthday' | 'reunion' | 'gathering';

export interface Member {
  id: string;
  familyId: 'gweily';
  fullName: string;
  initials: string;
  avatarColor: string;
  coverUrl?: string;
  generation: number;
  branch: string;
  relationLabel?: string;
  city?: string;
  bio?: string;
  birthday?: string; // MM-DD
  birthYear?: number;
  role: 'admin' | 'member';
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
  type: 'reaction' | 'comment' | 'tag' | 'event' | 'join_request' | 'message';
  title: string;
  body?: string;
  targetPage: 'feed' | 'tree' | 'albums' | 'events' | 'messages' | 'admin';
  read: boolean;
  createdAt?: Timestamp | null;
}

export const REACTION_META: Record<ReactionType, { label: string; short: string; colorClass: string }> = {
  like: { label: 'إعجاب', short: 'أعجبني', colorClass: 'text-[#0F5C6E] dark:text-[#5BC0D1]' },
  love: { label: 'أحببته', short: 'أحببته', colorClass: 'text-[#B53D4D] dark:text-[#F08A98]' },
  haha: { label: 'أضحكني', short: 'أضحكني', colorClass: 'text-[#B38230] dark:text-[#DEB05B]' },
  support: { label: 'أدعمك', short: 'أدعمك', colorClass: 'text-[#2D6A4F] dark:text-[#74C69D]' },
  congrats: { label: 'مبروك', short: 'مبروك', colorClass: 'text-[#6A4C93] dark:text-[#C0A2E8]' },
};
