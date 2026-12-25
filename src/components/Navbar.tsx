import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  ClipboardList,
  GitFork,
  Home,
  Images,
  LogOut,
  MessageCircle,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type {
  AppConfig,
  AppNotification,
  Member,
  NavPage,
} from '../types/gweily';
import { ROLE_LABELS } from '../types/gweily';
import { formatRelativeArabic } from '../lib/firebase';
import { Avatar } from './Avatar';

interface NavbarProps {
  currentMember: Member;
  canAccessAdmin: boolean;
  appConfig: AppConfig;
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  notifications: AppNotification[];
  onMarkAllRead: () => Promise<void>;
  onMarkOneRead?: (id: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenMyProfile: () => void;
}

const NAV_ICONS: Record<string, typeof Home> = {
  feed: Home,
  tree: GitFork,
  albums: Images,
  events: CalendarDays,
  messages: MessageCircle,
  group_chat: Users,
  modules: ClipboardList,
};

export function Navbar({
  currentMember,
  canAccessAdmin,
  appConfig,
  activePage,
  onNavigate,
  searchQuery,
  onSearchChange,
  isDark,
  onToggleTheme,
  notifications,
  onMarkAllRead,
  onMarkOneRead,
  onSignOut,
  onOpenMyProfile,
}: NavbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navItems = appConfig.navItems.filter((item) => {
    if (!item.visible) return false;
    if (item.id === 'tree' && !appConfig.features.tree) return false;
    if (item.id === 'albums' && !appConfig.features.albums) return false;
    if (item.id === 'events' && !appConfig.features.events) return false;
    if (item.id === 'messages' && !appConfig.features.chat) return false;
    if (item.id === 'group_chat' && appConfig.features.groupChat === false) return false;
    if (item.id === 'modules' && !appConfig.features.modules) return false;
    return true;
  });

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-[#151E2B]/95 backdrop-blur border-b border-[#E4E7EC] dark:border-[#243245]">
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand + Search */}
        <div className="flex items-center gap-4 min-w-0 shrink-0 lg:w-[290px]">
          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="text-2xl font-bold tracking-tight text-[#1B2D45] dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {appConfig.familyTitle || 'جويلي'}
          </button>
          <div className="relative hidden sm:block flex-1 max-w-[200px]">
            <Search className="w-4 h-4 text-[#738091] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activePage !== 'feed' && activePage !== 'tree') {
                  onNavigate('feed');
                }
              }}
              placeholder="ابحث في العيلة..."
              aria-label="ابحث في المنشورات أو الأعضاء"
              className="w-full pr-9 pl-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#0D131C] border border-transparent focus:border-[#0F5C6E] dark:focus:border-[#DEB05B] text-xs md:text-sm focus:outline-none transition-colors"
            />
          </div>
        </div>

        {/* Zone 2: Dynamic desktop nav tabs */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center justify-center gap-1 flex-1"
        >
          {navItems.map((item) => {
            const Icon = NAV_ICONS[item.id] || Home;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#0F5C6E] dark:text-[#DEB05B] bg-[#0F5C6E]/8 dark:bg-[#DEB05B]/12'
                    : 'text-[#4F5D6E] dark:text-[#A3B1C6] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="hidden lg:inline">{item.label}</span>
              </button>
            );
          })}
          {canAccessAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activePage === 'admin'
                  ? 'text-[#0F5C6E] dark:text-[#DEB05B] bg-[#0F5C6E]/8 dark:bg-[#DEB05B]/12'
                  : 'text-[#4F5D6E] dark:text-[#A3B1C6] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">الإدارة</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Utilities & Avatar Menu */}
        <div className="flex items-center gap-2 shrink-0 justify-end">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-[#DEB05B]" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setMenuOpen(false);
              }}
              aria-label="الإشعارات"
              className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 left-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B53D4D] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute left-0 mt-2 w-80 bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl shadow-xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-[#E4E7EC] dark:border-[#243245] flex items-center justify-between">
                  <span className="text-sm font-bold text-[#1B2D45] dark:text-white">
                    الإشعارات
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="text-xs font-medium text-[#0F5C6E] dark:text-[#DEB05B] hover:underline cursor-pointer"
                    >
                      تحديد الكل كمقروء
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#F0F2F5] dark:divide-[#1F2C3D]">
                  {notifications.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#6B7A8D] dark:text-[#9AA8BC]">
                      لا توجد إشعارات جديدة حالياً.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (!n.read && onMarkOneRead) {
                            void onMarkOneRead(n.id);
                          }
                          onNavigate(n.targetPage);
                        }}
                        className={`w-full text-right px-4 py-3 hover:bg-[#F8F9FB] dark:hover:bg-[#1C2736] transition-colors cursor-pointer ${
                          !n.read ? 'bg-[#0F5C6E]/5 dark:bg-[#DEB05B]/8' : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-[#1B2D45] dark:text-white">
                          {n.title}
                        </p>
                        {n.body && (
                          <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5 line-clamp-2">
                            {n.body}
                          </p>
                        )}
                        <p className="text-[11px] text-[#7A889B] mt-1">
                          {n.actorName} · {formatRelativeArabic(n.createdAt?.toDate?.())}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Profile Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setNotifOpen(false);
              }}
              aria-label="قائمة الحساب"
              className="flex items-center gap-2 p-1 rounded-full hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] transition-colors cursor-pointer"
            >
              <Avatar
                initials={currentMember.initials}
                color={currentMember.avatarColor}
                src={currentMember.avatarUrl}
                name={currentMember.fullName}
                size="sm"
              />
            </button>
            {menuOpen && (
              <div className="absolute left-0 mt-2 w-60 bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl shadow-xl py-2 z-50">
                <div className="px-4 py-2 border-b border-[#E4E7EC] dark:border-[#243245] mb-1">
                  <p className="text-sm font-bold text-[#1B2D45] dark:text-white truncate">
                    {currentMember.fullName}
                  </p>
                  <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                    {ROLE_LABELS[currentMember.role] || 'فرد من العيلة'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMyProfile();
                  }}
                  className="w-full px-4 py-2.5 text-right text-sm text-[#2C3A4B] dark:text-[#E2E8F0] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center gap-2.5 cursor-pointer"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>صفحتي الشخصية</span>
                </button>
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('admin');
                    }}
                    className="w-full px-4 py-2.5 text-right text-sm text-[#2C3A4B] dark:text-[#E2E8F0] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] flex items-center gap-2.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>مركز التحكم والإدارة</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-right text-sm text-[#9B2C2C] dark:text-[#F4A1AA] hover:bg-[#FDF2F2] dark:hover:bg-[#2F1A1E] flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="تنقل الجوال"
        className="flex md:hidden items-center justify-around border-t border-[#E4E7EC] dark:border-[#243245] px-2 py-1 overflow-x-auto"
      >
        {navItems.map((item) => {
          const Icon = NAV_ICONS[item.id] || Home;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-label={item.label}
              className={`min-h-[40px] flex-1 min-w-[54px] flex flex-col items-center justify-center rounded-lg text-[10px] font-medium gap-0.5 cursor-pointer ${
                active
                  ? 'text-[#0F5C6E] dark:text-[#DEB05B]'
                  : 'text-[#5A6778] dark:text-[#9AA8BC]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[58px]">{item.label}</span>
            </button>
          );
        })}
        {canAccessAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            aria-label="الإدارة"
            className={`min-h-[40px] flex-1 min-w-[54px] flex flex-col items-center justify-center rounded-lg text-[10px] font-medium gap-0.5 cursor-pointer ${
              activePage === 'admin'
                ? 'text-[#0F5C6E] dark:text-[#DEB05B]'
                : 'text-[#5A6778] dark:text-[#9AA8BC]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>الإدارة</span>
          </button>
        )}
      </nav>
    </header>
  );
}
