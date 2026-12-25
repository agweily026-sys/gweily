import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAIL, ASSETS, FAMILY_ID } from './lib/assets';
import {
  auth,
  db,
  getInitials,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import { seedGweilyFamilyIfNeeded } from './lib/seedData';
import type {
  Album,
  AppNotification,
  FamilyEvent,
  FamilyRelationship,
  JoinRequest,
  Member,
  NavPage,
  Post,
} from './types/gweily';
import { AdminPage } from './components/AdminPage';
import { AlbumsPage } from './components/AlbumsPage';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventsPage } from './components/EventsPage';
import { FamilyTreePage } from './components/FamilyTreePage';
import { HomeFeed } from './components/HomeFeed';
import { MessagesPage } from './components/MessagesPage';
import { Navbar } from './components/Navbar';
import { ProfilePage } from './components/ProfilePage';
import { LeftSidebar, RightSidebar } from './components/Sidebars';

function GweilyApp() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gweily_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [currentMember, setCurrentMember] = useState<Member | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [joinRequest, setJoinRequest] = useState<JoinRequest | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);

  const [activePage, setActivePage] = useState<NavPage>('feed');
  const [profileMemberId, setProfileMemberId] = useState<string>('');
  const [directChatTarget, setDirectChatTarget] = useState<Member | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string>('');

  const [members, setMembers] = useState<Member[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postLimit, setPostLimit] = useState(12);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [relationships, setRelationships] = useState<FamilyRelationship[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Apply theme class to html root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('gweily_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [isDark]);

  // Startup connection check
  useEffect(() => {
    testConnection();
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 3200);
  }, []);

  const loadMembers = useCallback(async () => {
    const snap = await getDocs(
      query(collection(db, 'members'), where('familyId', '==', FAMILY_ID), limit(100))
    );
    const list = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))
      .sort((a, b) => a.generation - b.generation || a.fullName.localeCompare(b.fullName, 'ar'));
    setMembers(list);
    return list;
  }, []);

  const loadPosts = useCallback(async (cap = postLimit) => {
    setLoadingPosts(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'posts'), where('familyId', '==', FAMILY_ID), limit(cap + 1))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setHasMorePosts(list.length > cap);
      setPosts(list.slice(0, cap));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'posts');
    } finally {
      setLoadingPosts(false);
    }
  }, [postLimit]);

  const loadAlbums = useCallback(async () => {
    const snap = await getDocs(
      query(collection(db, 'albums'), where('familyId', '==', FAMILY_ID), limit(40))
    );
    setAlbums(
      snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Album, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    );
  }, []);

  const loadEvents = useCallback(async () => {
    const snap = await getDocs(
      query(collection(db, 'events'), where('familyId', '==', FAMILY_ID), limit(40))
    );
    setEvents(
      snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyEvent, 'id'>) }))
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    );
  }, []);

  const loadRelationships = useCallback(async () => {
    const snap = await getDocs(
      query(
        collection(db, 'family_relationships'),
        where('familyId', '==', FAMILY_ID),
        limit(150)
      )
    );
    setRelationships(
      snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FamilyRelationship, 'id'>),
      }))
    );
  }, []);

  const loadNotifications = useCallback(async (uid: string) => {
    const snap = await getDocs(
      query(
        collection(db, 'notifications'),
        where('recipientId', '==', uid),
        limit(30)
      )
    );
    setNotifications(
      snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppNotification, 'id'>),
        }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    );
  }, []);

  const refreshAllData = useCallback(
    async (uid?: string) => {
      const targetUid = uid || firebaseUser?.uid;
      await Promise.all([
        loadMembers(),
        loadPosts(postLimit),
        loadAlbums(),
        loadEvents(),
        loadRelationships(),
        targetUid ? loadNotifications(targetUid) : Promise.resolve(),
      ]);
    },
    [
      firebaseUser?.uid,
      loadAlbums,
      loadEvents,
      loadMembers,
      loadNotifications,
      loadPosts,
      loadRelationships,
      postLimit,
    ]
  );

  const resolveMemberSession = useCallback(
    async (user: User) => {
      setBootstrapping(true);
      setAuthError('');
      try {
        const isBootstrappedAdmin =
          user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL;

        const adminDoc = await getDoc(doc(db, 'admins', user.uid));
        const userIsAdmin = isBootstrappedAdmin || adminDoc.exists();
        setIsAdmin(userIsAdmin);

        const memberRef = doc(db, 'members', user.uid);
        let memberSnap = await getDoc(memberRef);

        if (!memberSnap.exists() && isBootstrappedAdmin) {
          const displayName = (user.displayName || 'أحمد جويلي').slice(0, 100);
          await setDoc(doc(db, 'admins', user.uid), {
            grantedBy: user.uid,
            createdAt: serverTimestamp(),
          });
          await setDoc(memberRef, {
            familyId: FAMILY_ID,
            fullName: displayName,
            initials: getInitials(displayName),
            avatarColor: '#1B2D45',
            coverUrl: ASSETS.coverGarden,
            generation: 2,
            branch: 'الفرع الرئيسي - القاهرة',
            relationLabel: 'كبير العيلة · مدير الشبكة',
            city: 'القاهرة',
            bio: 'مدير شبكة عائلة جويلي الخاصة والمسؤول عن إدارة الأعضاء والمناسبات.',
            birthday: '06-15',
            birthYear: 1985,
            role: 'admin',
            isSeeded: false,
            isOnline: true,
            hasWhatsapp: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users_private', user.uid), {
            ownerId: user.uid,
            email: user.email || '',
            phone: '',
            updatedAt: serverTimestamp(),
          });
          await seedGweilyFamilyIfNeeded(user.uid, displayName);
          memberSnap = await getDoc(memberRef);
        }

        if (memberSnap.exists()) {
          const memberData: Member = {
            id: memberSnap.id,
            ...(memberSnap.data() as Omit<Member, 'id'>),
          };
          setCurrentMember(memberData);
          setProfileMemberId(memberData.id);
          setJoinRequest(null);
          await refreshAllData(user.uid);
        } else {
          setCurrentMember(null);
          const reqSnap = await getDoc(doc(db, 'join_requests', `req-${user.uid}`));
          if (reqSnap.exists()) {
            setJoinRequest({
              id: reqSnap.id,
              ...(reqSnap.data() as Omit<JoinRequest, 'id'>),
            });
          } else {
            setJoinRequest(null);
          }
        }
      } catch (err) {
        console.error('Session resolution error:', err);
        setAuthError('حدث خطأ أثناء التحقق من عضوية العيلة.');
      } finally {
        setBootstrapping(false);
      }
    },
    [refreshAllData]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await resolveMemberSession(user);
      } else {
        setCurrentMember(null);
        setIsAdmin(false);
        setJoinRequest(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [resolveMemberSession]);

  async function handleGoogleSignIn() {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setAuthError('تعذر تسجيل الدخول عبر جوجل. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.');
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setActivePage('feed');
  }

  async function handleMarkAllRead() {
    if (!currentMember) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    try {
      await batch.commit();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }

  function handleOpenProfile(memberId: string) {
    setProfileMemberId(memberId);
    setActivePage('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleStartDirectChat(member: Member) {
    setDirectChatTarget(member);
    setActivePage('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleLoadMorePosts() {
    const nextCap = postLimit + 10;
    setPostLimit(nextCap);
    await loadPosts(nextCap);
  }

  if (!authReady || bootstrapping) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex flex-col items-center justify-center bg-[#F4F5F7] dark:bg-[#0D131C] gap-3"
      >
        <p className="text-2xl font-bold text-[#1B2D45] dark:text-white tracking-tight">
          جويلي
        </p>
        <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
          جاري فتح بيت العيلة...
        </p>
      </div>
    );
  }

  if (!firebaseUser || !currentMember) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        joinRequest={joinRequest}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
        onMembershipActivated={async () => {
          if (firebaseUser) await resolveMemberSession(firebaseUser);
        }}
        onRequestSubmitted={(req) => setJoinRequest(req)}
        authError={authError}
      />
    );
  }

  const profileMember =
    members.find((m) => m.id === profileMemberId) || currentMember;

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F4F5F7] dark:bg-[#0D131C] text-[#182230] dark:text-[#EDF2F7]"
    >
      <Navbar
        currentMember={currentMember}
        isAdmin={isAdmin}
        activePage={activePage}
        onNavigate={(page) => {
          setActivePage(page);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        notifications={notifications}
        onMarkAllRead={handleMarkAllRead}
        onSignOut={handleSignOut}
        onOpenMyProfile={() => handleOpenProfile(currentMember.id)}
      />

      {/* 3-Column RTL Desktop Shell */}
      <main className="max-w-[1440px] mx-auto px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[256px_minmax(0,1fr)_280px] gap-6 items-start">
        <RightSidebar
          currentMember={currentMember}
          isAdmin={isAdmin}
          activePage={activePage}
          onNavigate={setActivePage}
          onOpenProfile={handleOpenProfile}
          memberCount={members.length}
        />

        <div className="min-w-0 w-full">
          {activePage === 'feed' && (
            <HomeFeed
              currentMember={currentMember}
              isAdmin={isAdmin}
              members={members}
              posts={posts}
              searchQuery={searchQuery}
              onPostsChange={() => loadPosts(postLimit)}
              onOpenProfile={handleOpenProfile}
              hasMore={hasMorePosts}
              onLoadMore={handleLoadMorePosts}
              loadingPosts={loadingPosts}
              onNotify={showToast}
            />
          )}

          {activePage === 'tree' && (
            <FamilyTreePage
              members={members}
              relationships={relationships}
              currentMember={currentMember}
              onOpenProfile={handleOpenProfile}
              onRefreshTree={loadRelationships}
              onNotify={showToast}
            />
          )}

          {activePage === 'albums' && (
            <AlbumsPage
              albums={albums}
              currentMember={currentMember}
              onRefreshAlbums={loadAlbums}
              onNotify={showToast}
            />
          )}

          {activePage === 'events' && (
            <EventsPage
              events={events}
              currentMember={currentMember}
              isAdmin={isAdmin}
              onRefreshEvents={loadEvents}
              onNotify={showToast}
            />
          )}

          {activePage === 'messages' && (
            <MessagesPage
              currentMember={currentMember}
              members={members}
              initialDirectTarget={directChatTarget}
              onClearInitialTarget={() => setDirectChatTarget(null)}
            />
          )}

          {activePage === 'profile' && (
            <ProfilePage
              member={profileMember}
              currentMember={currentMember}
              isAdmin={isAdmin}
              posts={posts}
              onRefreshFeed={() => loadPosts(postLimit)}
              onRefreshMembers={async () => {
                await loadMembers();
              }}
              onOpenProfile={handleOpenProfile}
              onStartDirectChat={handleStartDirectChat}
              onNotify={showToast}
            />
          )}

          {activePage === 'admin' && isAdmin && (
            <AdminPage
              currentMember={currentMember}
              members={members}
              posts={posts}
              onRefreshAll={() => refreshAllData()}
              onNotify={showToast}
            />
          )}
        </div>

        <LeftSidebar
          members={members}
          events={events}
          onOpenProfile={handleOpenProfile}
          onNavigateEvents={() => setActivePage('events')}
          onOpenDirectChat={handleStartDirectChat}
          currentMemberId={currentMember.id}
        />
      </main>

      {/* Quiet feedback toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GweilyApp />
    </ErrorBoundary>
  );
}
