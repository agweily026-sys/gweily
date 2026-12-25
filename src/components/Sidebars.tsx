import {
  Cake,
  CalendarDays,
  Check,
  ClipboardList,
  GitFork,
  Home,
  Images,
  MessageCircle,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  type AppConfig,
  type FamilyEvent,
  type Friendship,
  type Member,
  type NavPage,
} from '../types/gweily';
import { Avatar } from './Avatar';

interface RightSidebarProps {
  currentMember: Member;
  canAccessAdmin: boolean;
  appConfig: AppConfig;
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onOpenProfile: (memberId: string) => void;
  memberCount: number;
}

const SIDE_ICONS: Record<string, typeof Home> = {
  feed: Home,
  tree: GitFork,
  albums: Images,
  events: CalendarDays,
  messages: MessageCircle,
  group_chat: Users,
  modules: ClipboardList,
};

export function RightSidebar({
  currentMember,
  canAccessAdmin,
  appConfig,
  activePage,
  onNavigate,
  onOpenProfile,
  memberCount,
}: RightSidebarProps) {
  const links = appConfig.navItems.filter((item) => {
    if (!item.visible) return false;
    if (item.id === 'tree') return false;
    if (item.id === 'albums' && !appConfig.features.albums) return false;
    if (item.id === 'events' && !appConfig.features.events) return false;
    if (item.id === 'messages' && !appConfig.features.chat) return false;
    if (item.id === 'group_chat' && appConfig.features.groupChat === false) return false;
    if (item.id === 'modules' && !appConfig.features.modules) return false;
    return true;
  });

  return (
    <aside className="hidden lg:flex flex-col gap-5 sticky top-20 self-start">
      <button
        type="button"
        onClick={() => onOpenProfile(currentMember.id)}
        className="w-full text-right bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 hover:border-[#0F5C6E]/40 dark:hover:border-[#DEB05B]/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3.5">
          <Avatar
            initials={currentMember.initials}
            color={currentMember.avatarColor}
            src={currentMember.avatarUrl}
            name={currentMember.fullName}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#1B2D45] dark:text-white truncate">
              {currentMember.fullName}
            </p>
            <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] truncate mt-0.5">
              {currentMember.branch} · الجيل {currentMember.generation}
            </p>
          </div>
        </div>
        <div className="mt-4 pt-3.5 border-t border-[#F0F2F5] dark:border-[#223042] flex items-center justify-between text-xs text-[#5A6778] dark:text-[#9AA8BC]">
          <span>{ROLE_LABELS[currentMember.role] || 'عضو معتمد'}</span>
          <span className="tabular-nums">{memberCount} فرداً</span>
        </div>
      </button>

      <nav
        aria-label="روابط سريعة"
        className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-2.5 flex flex-col gap-1"
      >
        {links.map((item) => {
          const Icon = SIDE_ICONS[item.id] || Home;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer text-right ${
                active
                  ? 'bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/12 text-[#0F5C6E] dark:text-[#DEB05B]'
                  : 'text-[#3C4A5B] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C2736]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
        {canAccessAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer text-right ${
              activePage === 'admin'
                ? 'bg-[#0F5C6E]/10 dark:bg-[#DEB05B]/12 text-[#0F5C6E] dark:text-[#DEB05B]'
                : 'text-[#3C4A5B] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C2736]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>مركز التحكم والإدارة</span>
          </button>
        )}
      </nav>
    </aside>
  );
}

interface LeftSidebarProps {
  members: Member[];
  events: FamilyEvent[];
  showEventsWidget: boolean;
  isOwner: boolean;
  friendships: Friendship[];
  onAcceptFriendRequest: (friendship: Friendship) => Promise<void>;
  onRemoveFriendship: (friendship: Friendship) => Promise<void>;
  onOpenProfile: (memberId: string) => void;
  onNavigateEvents: () => void;
  onOpenDirectChat: (member: Member) => void;
  currentMemberId: string;
}

function getDaysUntilBirthday(mmdd?: string): number {
  if (!mmdd || !/^\d{2}-\d{2}$/.test(mmdd)) return 999;
  const [mStr, dStr] = mmdd.split('-');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const year = today.getFullYear();
  let next = new Date(year, Number(mStr) - 1, Number(dStr));
  if (next < today) {
    next = new Date(year + 1, Number(mStr) - 1, Number(dStr));
  }
  return Math.round((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatArabicBirthday(mmdd?: string): string {
  if (!mmdd || !/^\d{2}-\d{2}$/.test(mmdd)) return '';
  const [mStr, dStr] = mmdd.split('-');
  const date = new Date(2026, Number(mStr) - 1, Number(dStr));
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
}

export function LeftSidebar({
  members,
  events,
  showEventsWidget,
  isOwner,
  friendships,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onOpenProfile,
  onNavigateEvents,
  onOpenDirectChat,
  currentMemberId,
}: LeftSidebarProps) {
  const upcomingBirthdays = members
    .filter((m) => m.status !== 'suspended' && m.birthday && m.birthday.length === 5)
    .map((m) => ({ member: m, days: getDaysUntilBirthday(m.birthday) }))
    .sort((a, b) => a.days - b.days)
    .slice(0, 3);

  const upcomingEvents = [...events]
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .slice(0, 3);

  const acceptedFriendIds = new Set(
    friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.userIds.find((uid) => uid !== currentMemberId))
      .filter((id): id is string => Boolean(id))
  );

  const incomingRequests = friendships
    .filter((f) => f.status === 'pending' && f.recipientId === currentMemberId)
    .map((f) => ({
      friendship: f,
      requester: members.find((m) => m.id === f.requesterId),
    }))
    .filter((item): item is { friendship: Friendship; requester: Member } => Boolean(item.requester));

  const onlineMembers = members
    .filter((m) => {
      if (m.id === currentMemberId || m.status === 'suspended' || !m.isOnline) return false;
      if (isOwner) return true;
      return acceptedFriendIds.has(m.id);
    })
    .slice(0, isOwner ? 10 : 6);

  return (
    <aside className="hidden xl:flex flex-col gap-5 sticky top-20 self-start">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Cake className="w-4 h-4 text-[#B38230] dark:text-[#DEB05B]" />
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            أعياد الميلاد القادمة
          </h3>
        </div>
        {upcomingBirthdays.length === 0 ? (
          <p className="text-xs text-[#6B7A8D] dark:text-[#9AA8BC]">
            لا توجد تواريخ ميلاد مسجلة بعد.
          </p>
        ) : (
          <div className="space-y-3">
            {upcomingBirthdays.map(({ member, days }) => (
              <button
                key={member.id}
                type="button"
                onClick={() => onOpenProfile(member.id)}
                className="w-full flex items-center gap-3 text-right hover:bg-[#F6F8FA] dark:hover:bg-[#1C2736] p-1.5 -mx-1.5 rounded-xl transition-colors cursor-pointer"
              >
                <Avatar initials={member.initials} color={member.avatarColor} src={member.avatarUrl} name={member.fullName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#1B2D45] dark:text-white truncate">
                    {member.fullName}
                  </p>
                  <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC] tabular-nums">
                    {formatArabicBirthday(member.birthday)} ·{' '}
                    {days === 0 ? 'اليوم' : days === 1 ? 'غداً' : `بعد ${days} يوماً`}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {showEventsWidget && (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#0F5C6E] dark:text-[#5BC0D1]" />
              <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
                المناسبات القادمة
              </h3>
            </div>
            <button
              type="button"
              onClick={onNavigateEvents}
              className="text-xs font-medium text-[#0F5C6E] dark:text-[#DEB05B] hover:underline cursor-pointer"
            >
              الكل
            </button>
          </div>
          {upcomingEvents.length === 0 ? (
            <p className="text-xs text-[#6B7A8D] dark:text-[#9AA8BC]">
              لا توجد مناسبات مجدولة حالياً.
            </p>
          ) : (
            <div className="divide-y divide-[#F0F2F5] dark:divide-[#223042]">
              {upcomingEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={onNavigateEvents}
                  className="w-full py-2.5 first:pt-0 last:pb-0 text-right hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[#1B2D45] dark:text-white truncate">
                    {ev.title}
                  </p>
                  <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC] mt-0.5 tabular-nums">
                    {ev.eventDate} · {ev.goingCount} مؤكد الحضور
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {incomingRequests.length > 0 && (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3.5">
            <UserPlus className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
            <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
              طلبات الصداقة ({incomingRequests.length})
            </h3>
          </div>
          <div className="space-y-3">
            {incomingRequests.map(({ friendship, requester }) => (
              <div key={friendship.id} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(requester.id)}
                  className="flex items-center gap-2 min-w-0 text-right cursor-pointer"
                >
                  <Avatar
                    initials={requester.initials}
                    color={requester.avatarColor}
                    src={requester.avatarUrl}
                    name={requester.fullName}
                    size="xs"
                  />
                  <span className="text-xs font-semibold text-[#1B2D45] dark:text-white truncate">
                    {requester.fullName}
                  </span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onAcceptFriendRequest(friendship)}
                    aria-label={`قبول صداقة ${requester.fullName}`}
                    className="w-7 h-7 rounded-lg bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] flex items-center justify-center hover:opacity-90 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRemoveFriendship(friendship)}
                    aria-label={`رفض صداقة ${requester.fullName}`}
                    className="w-7 h-7 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#5A6778] hover:text-[#9B2C2C] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-4 h-4 text-[#0F5C6E] dark:text-[#5BC0D1]" />
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            {isOwner ? 'أفراد العيلة المتواجدون' : 'الأصدقاء المتواجدون'}
          </h3>
        </div>
        {onlineMembers.length === 0 ? (
          <p className="text-xs text-[#6B7A8D] dark:text-[#9AA8BC] leading-relaxed">
            {isOwner
              ? 'لا يوجد أعضاء متصلون الآن.'
              : acceptedFriendIds.size === 0
                ? 'لا يوجد أصدقاء مضافون بعد. أرسل طلب صداقة من صفحات الأعضاء ليظهروا هنا بعد الموافقة.'
                : 'لا يوجد أصدقاء متصلون الآن.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {onlineMembers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenDirectChat(m)}
                className="w-full flex items-center justify-between gap-2 text-right hover:bg-[#F6F8FA] dark:hover:bg-[#1C2736] p-1.5 -mx-1.5 rounded-xl transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar initials={m.initials} color={m.avatarColor} src={m.avatarUrl} name={m.fullName} size="xs" />
                  <span className="text-xs font-medium text-[#2C3A4B] dark:text-[#E2E8F0] truncate">
                    {m.fullName}
                  </span>
                </div>
                <span className="text-[10px] text-[#1E634B] dark:text-[#74C69D] shrink-0">
                  متاح
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
