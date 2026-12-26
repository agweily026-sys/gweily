import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAIL, ASSETS, AVATAR_PALETTE, FAMILY_ID } from './lib/assets';
import {
  auth,
  db,
  getInitials,
  googleProvider,
  handleFirestoreError,
  isValidFirestoreId,
  OperationType,
} from './lib/firebase';
import { seedGweilyFamilyIfNeeded } from './lib/seedData';
import { sendFamilyNotification } from './lib/notifications';
import {
  DEFAULT_APP_CONFIG,
  isAdminOrModeratorRole,
  isSuperAdminRole,
  withGovernorateBranches,
  type Album,
  type AppConfig,
  type AppNotification,
  type FamilyEvent,
  type FamilyRelationship,
  type FieldDefinition,
  type Friendship,
  type JoinRequest,
  type Member,
  type NavPage,
  type Post,
} from './types/gweily';
import { AdminPage } from './components/AdminPage';
import { AlbumsPage } from './components/AlbumsPage';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventsPage } from './components/EventsPage';
import { FamilyTreePage } from './components/FamilyTreePage';
import { HomeFeed } from './components/HomeFeed';
import { MessagesPage } from './components/MessagesPage';
import { ModulesPage } from './components/ModulesPage';
import { Navbar } from './components/Navbar';
import { ProfilePage } from './components/ProfilePage';
import { LeftSidebar, RightSidebar } from './components/Sidebars';
import { Megaphone, ShieldOff } from 'lucide-react';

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
  const signingUpRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifLoadedRef = useRef(false);

  const [activePage, setActivePage] = useState<NavPage>('feed');
  const [profileMemberId, setProfileMemberId] = useState<string>('');
  const [directChatTarget, setDirectChatTarget] = useState<Member | null>(null);
  const [focusedPost, setFocusedPost] = useState<{
    id: string;
    action?: 'comments' | 'reactions';
    nonce: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string>('');

  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [fieldDefinitions, setFieldDefinitions] = useState<FieldDefinition[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postLimit, setPostLimit] = useState(12);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [relationships, setRelationships] = useState<FamilyRelationship[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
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
    setCurrentMember((prev) => {
      if (!prev) return prev;
      return list.find((m) => m.id === prev.id) || prev;
    });
    return list;
  }, []);

  const loadPosts = useCallback(async (cap = postLimit) => {
    setLoadingPosts(true);
    try {
      const uid = auth.currentUser?.uid;
      const [publicSnap, privateSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'posts'), where('familyId', '==', FAMILY_ID), limit(cap + 1))
        ),
        uid
          ? getDocs(query(collection(db, 'members', uid, 'private_posts'), limit(40))).catch(() => null)
          : Promise.resolve(null),
      ]);
      const publicList = publicSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Post, 'id'>),
      }));
      const privateList = privateSnap
        ? privateSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Post, 'id'>),
            visibility: 'only_me' as const,
            isPrivateOnly: true,
          }))
        : [];
      const merged = [...privateList, ...publicList].sort(
        (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setHasMorePosts(publicList.length > cap);
      setPosts(merged.slice(0, cap + privateList.length));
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

  const loadAppConfig = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'app_config', 'main'));
      if (snap.exists()) {
        const data = snap.data() as Partial<AppConfig>;
        setAppConfig({
          ...DEFAULT_APP_CONFIG,
          ...data,
          id: snap.id,
          features: {
            ...DEFAULT_APP_CONFIG.features,
            ...(data.features || {}),
            groupChat: data.features?.groupChat !== false,
          },
          announcement: {
            ...DEFAULT_APP_CONFIG.announcement,
            ...(data.announcement || {}),
          },
          reactionLabels: {
            ...DEFAULT_APP_CONFIG.reactionLabels,
            ...(data.reactionLabels || {}),
          },
          roleLabels: {
            ...(DEFAULT_APP_CONFIG.roleLabels || {}),
            ...(data.roleLabels || {}),
          } as AppConfig['roleLabels'],
          activeReactions:
            Array.isArray(data.activeReactions) && data.activeReactions.length > 0
              ? data.activeReactions
              : DEFAULT_APP_CONFIG.activeReactions,
          branches: withGovernorateBranches(
            Array.isArray(data.branches) && data.branches.length > 0
              ? data.branches
              : DEFAULT_APP_CONFIG.branches
          ),
          generationLabels:
            Array.isArray(data.generationLabels) && data.generationLabels.length > 0
              ? data.generationLabels
              : DEFAULT_APP_CONFIG.generationLabels,
          navItems: (() => {
            const loaded =
              Array.isArray(data.navItems) && data.navItems.length > 0
                ? [...data.navItems]
                : [...DEFAULT_APP_CONFIG.navItems];
            if (!loaded.some((item) => item.id === 'group_chat')) {
              const msgIdx = loaded.findIndex((item) => item.id === 'messages');
              const groupItem = {
                id: 'group_chat' as const,
                label: 'الرسائل الجماعية',
                visible: true,
              };
              if (msgIdx >= 0) loaded.splice(msgIdx + 1, 0, groupItem);
              else loaded.push(groupItem);
            }
            return loaded;
          })(),
        });
      } else {
        setAppConfig(DEFAULT_APP_CONFIG);
      }
    } catch {
      setAppConfig(DEFAULT_APP_CONFIG);
    }
  }, []);

  const loadFieldDefinitions = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'field_definitions'), where('familyId', '==', FAMILY_ID), limit(50))
      );
      setFieldDefinitions(
        snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<FieldDefinition, 'id'>),
          }))
          .sort((a, b) => a.order - b.order)
      );
    } catch {
      setFieldDefinitions([]);
    }
  }, []);

  const refreshAllData = useCallback(
    async (uid?: string) => {
      const targetUid = uid || firebaseUser?.uid;
      await Promise.all([
        loadAppConfig(),
        loadFieldDefinitions(),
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
      loadAppConfig,
      loadEvents,
      loadFieldDefinitions,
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
            role: 'super_admin',
            status: 'approved',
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
          await setDoc(doc(db, 'app_config', 'main'), {
            ...DEFAULT_APP_CONFIG,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          }, { merge: true });
          await seedGweilyFamilyIfNeeded(user.uid, displayName);
          memberSnap = await getDoc(memberRef);
        }

        const cfgSnap = await getDoc(doc(db, 'app_config', 'main'));
        const cfgData = cfgSnap.exists() ? cfgSnap.data() : null;
        const autoApprove = cfgData?.autoApproveNewUsers !== false;
        const defaultBranch =
          (typeof cfgData?.defaultBranch === 'string' && cfgData.defaultBranch.trim()) ||
          DEFAULT_APP_CONFIG.defaultBranch ||
          'الفرع الرئيسي - القاهرة';

        if (!memberSnap.exists() && autoApprove) {
          const displayName = (
            user.displayName ||
            user.email?.split('@')[0] ||
            'عضو جويلي'
          ).slice(0, 100);
          await setDoc(memberRef, {
            familyId: FAMILY_ID,
            fullName: displayName,
            initials: getInitials(displayName),
            avatarColor: AVATAR_PALETTE[Math.abs(displayName.length) % AVATAR_PALETTE.length],
            coverUrl: ASSETS.coverGarden,
            generation: 3,
            branch: defaultBranch,
            relationLabel: 'فرد من عائلة جويلي',
            city: 'القاهرة',
            bio: 'انضممت إلى شبكة عائلة جويلي.',
            birthday: '',
            birthYear: 1995,
            role: 'member',
            status: 'approved',
            isSeeded: false,
            isOnline: true,
            hasWhatsapp: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users_private', user.uid), {
            ownerId: user.uid,
            email: (user.email || '').slice(0, 160),
            phone: '',
            updatedAt: serverTimestamp(),
          });
          memberSnap = await getDoc(memberRef);
        }

        if (memberSnap.exists()) {
          let memberData: Member = {
            id: memberSnap.id,
            ...(memberSnap.data() as Omit<Member, 'id'>),
          };
          if (memberData.status === 'pending' && autoApprove && !userIsAdmin) {
            await updateDoc(memberRef, {
              status: 'approved',
              updatedAt: serverTimestamp(),
            });
            memberData = { ...memberData, status: 'approved' };
          }
          setCurrentMember(memberData);
          setProfileMemberId(memberData.id);
          await loadAppConfig();
          if (memberData.status === 'pending' && !userIsAdmin) {
            const reqSnap = await getDoc(doc(db, 'join_requests', `req-${user.uid}`));
            if (reqSnap.exists()) {
              setJoinRequest({
                id: reqSnap.id,
                ...(reqSnap.data() as Omit<JoinRequest, 'id'>),
              });
            }
          } else {
            setJoinRequest(null);
            await refreshAllData(user.uid);
          }
        } else {
          setCurrentMember(null);
          await loadAppConfig();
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
    [loadAppConfig, refreshAllData]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        if (!signingUpRef.current) {
          await resolveMemberSession(user);
        }
      } else {
        setCurrentMember(null);
        setIsAdmin(false);
        setJoinRequest(null);
        setNotifications([]);
        setFriendships([]);
        seenNotifIdsRef.current.clear();
        notifLoadedRef.current = false;
      }
      setAuthReady(true);
    });
    return unsub;
  }, [resolveMemberSession]);

  // Real-time notifications listener for active members
  useEffect(() => {
    if (
      !currentMember ||
      currentMember.status === 'pending' ||
      currentMember.status === 'suspended'
    ) {
      return;
    }

    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', currentMember.id),
      limit(30)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AppNotification, 'id'>),
          }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

        if (!notifLoadedRef.current) {
          list.forEach((n) => seenNotifIdsRef.current.add(n.id));
          notifLoadedRef.current = true;
        } else {
          for (const n of list) {
            if (!seenNotifIdsRef.current.has(n.id)) {
              seenNotifIdsRef.current.add(n.id);
              if (!n.read) {
                showToast(n.title);
              }
            }
          }
        }
        setNotifications(list);
      },
      (err) => {
        console.warn('Notifications listener error:', err);
      }
    );

    return unsub;
  }, [currentMember?.id, currentMember?.status, showToast]);

  // Real-time friendships & friend requests listener for active members
  useEffect(() => {
    if (
      !currentMember ||
      currentMember.status === 'pending' ||
      currentMember.status === 'suspended'
    ) {
      setFriendships([]);
      return;
    }

    const q = query(
      collection(db, 'friendships'),
      where('userIds', 'array-contains', currentMember.id),
      limit(150)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setFriendships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Friendship, 'id'>),
          }))
        );
      },
      (err) => {
        console.warn('Friendships listener error:', err);
      }
    );

    return unsub;
  }, [currentMember?.id, currentMember?.status]);

  function mapAuthErrorArabic(err: unknown): string {
    const code = (err as { code?: string })?.code || '';
    switch (code) {
      case 'auth/email-already-in-use':
        return 'هذا البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلاً من ذلك.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
      case 'auth/weak-password':
        return 'كلمة المرور ضعيفة. يرجى استخدام 6 أحرف على الأقل.';
      case 'auth/invalid-email':
        return 'صيغة البريد الإلكتروني غير صحيحة.';
      case 'auth/too-many-requests':
        return 'تمت عدة محاولات متتالية. يرجى الانتظار قليلاً والمحاولة مجدداً.';
      case 'auth/operation-not-allowed':
        return 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل بعد في لوحة تحكم Firebase Authentication.';
      case 'auth/popup-closed-by-user':
        return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
      default:
        return 'تعذر إتمام عملية الدخول. يرجى المحاولة مرة أخرى.';
    }
  }

  async function handleGoogleSignIn() {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setAuthError(mapAuthErrorArabic(err));
    }
  }

  async function handlePasswordReset(email: string) {
    setAuthError('');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      console.error(err);
      setAuthError(mapAuthErrorArabic(err));
      throw err;
    }
  }

  async function handleEmailSignIn(email: string, password: string) {
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      console.error(err);
      setAuthError(mapAuthErrorArabic(err));
      throw err;
    }
  }

  async function handleEmailSignUp(payload: {
    fullName: string;
    email: string;
    password: string;
    birthYear?: number;
    relation: string;
    branch: string;
    inviteCode: string;
  }) {
    setAuthError('');
    signingUpRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        payload.email,
        payload.password
      );
      const user = cred.user;
      const cleanName = payload.fullName.trim().slice(0, 100) || 'عضو جويلي';
      await updateProfile(user, { displayName: cleanName });

      const cfgSnap = await getDoc(doc(db, 'app_config', 'main'));
      const cfgData = cfgSnap.exists() ? cfgSnap.data() : null;
      const autoApprove = cfgData?.autoApproveNewUsers !== false;
      const defaultBranch =
        (typeof cfgData?.defaultBranch === 'string' && cfgData.defaultBranch.trim()) ||
        appConfig.defaultBranch ||
        appConfig.branches[0] ||
        'الفرع الرئيسي - القاهرة';
      const chosenBranch = payload.branch.trim() || defaultBranch;

      let inviteValid = false;
      let inviteBranch = '';
      const cleanCode = payload.inviteCode.trim().toUpperCase();
      if (cleanCode && isValidFirestoreId(cleanCode)) {
        const codeSnap = await getDoc(doc(db, 'invite_codes', cleanCode));
        if (codeSnap.exists()) {
          const codeData = codeSnap.data();
          if (codeData.active && codeData.usesCount < codeData.maxUses) {
            inviteValid = true;
            inviteBranch = typeof codeData.branch === 'string' ? codeData.branch.trim() : '';
          }
        }
      }

      const finalStatus = inviteValid || autoApprove ? 'approved' : 'pending';
      const finalBranch = inviteBranch || chosenBranch;
      const relationText = payload.relation.trim().slice(0, 120) || 'فرد من عائلة جويلي';

      await setDoc(doc(db, 'members', user.uid), {
        familyId: FAMILY_ID,
        fullName: cleanName,
        initials: getInitials(cleanName),
        avatarColor: AVATAR_PALETTE[Math.abs(cleanName.length) % AVATAR_PALETTE.length],
        coverUrl: ASSETS.coverGarden,
        generation: 3,
        branch: finalBranch,
        relationLabel: relationText,
        city: chosenBranch.slice(0, 80),
        bio: 'انضممت إلى شبكة عائلة جويلي.',
        birthday: '',
        birthYear:
          typeof payload.birthYear === 'number' && Number.isFinite(payload.birthYear)
            ? Math.min(2035, Math.max(1850, Math.round(payload.birthYear)))
            : 1995,
        role: 'member',
        status: finalStatus,
        isSeeded: false,
        isOnline: true,
        hasWhatsapp: false,
        ...(inviteValid ? { inviteCodeUsed: cleanCode } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users_private', user.uid), {
        ownerId: user.uid,
        email: payload.email.slice(0, 160),
        phone: '',
        updatedAt: serverTimestamp(),
      });

      if (inviteValid) {
        await updateDoc(doc(db, 'invite_codes', cleanCode), {
          usesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      } else if (finalStatus === 'pending') {
        await setDoc(doc(db, 'join_requests', `req-${user.uid}`), {
          familyId: FAMILY_ID,
          requesterId: user.uid,
          fullName: cleanName,
          relationToFamily: relationText,
          email: payload.email.slice(0, 160),
          note: 'تسجيل مباشر عبر البريد الإلكتروني',
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await resolveMemberSession(user);
    } catch (err) {
      console.error(err);
      setAuthError(mapAuthErrorArabic(err));
      throw err;
    } finally {
      signingUpRef.current = false;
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

  async function handleMarkOneRead(id: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    } catch (err) {
      console.warn('Mark notification read skipped:', err);
    }
  }

  async function handleSendFriendRequest(targetMember: Member) {
    if (!currentMember || targetMember.id === currentMember.id) return;
    const sortedIds = [currentMember.id, targetMember.id].sort();
    const friendshipId = `${sortedIds[0]}__${sortedIds[1]}`;
    try {
      await setDoc(doc(db, 'friendships', friendshipId), {
        familyId: FAMILY_ID,
        userIds: sortedIds,
        requesterId: currentMember.id,
        recipientId: targetMember.id,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void sendFamilyNotification({
        recipientId: targetMember.id,
        actor: currentMember,
        type: 'friend_request',
        title: `طلب صداقة من ${currentMember.fullName}`,
        body: 'يمكنك قبول أو رفض الطلب من جرس الإشعارات أو صفحة العضو.',
        targetPage: 'profile',
        targetId: currentMember.id,
        targetAction: 'profile',
      });
      showToast(`تم إرسال طلب صداقة إلى ${targetMember.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `friendships/${friendshipId}`);
    }
  }

  async function handleAcceptFriendRequest(friendship: Friendship) {
    if (!currentMember) return;
    try {
      await updateDoc(doc(db, 'friendships', friendship.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      void sendFamilyNotification({
        recipientId: friendship.requesterId,
        actor: currentMember,
        type: 'friend_accepted',
        title: `وافق ${currentMember.fullName} على طلب الصداقة`,
        body: 'أصبحتما أصدقاء الآن.',
        targetPage: 'profile',
        targetId: currentMember.id,
        targetAction: 'profile',
      });
      showToast('تم قبول طلب الصداقة بنجاح.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendship.id}`);
    }
  }

  async function handleRemoveFriendship(friendship: Friendship) {
    try {
      await deleteDoc(doc(db, 'friendships', friendship.id));
      showToast(
        friendship.status === 'accepted'
          ? 'تمت إزالة الصداقة.'
          : friendship.requesterId === currentMember?.id
            ? 'تم إلغاء طلب الصداقة.'
            : 'تم رفض طلب الصداقة.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `friendships/${friendship.id}`);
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

  function handleNotificationClick(n: AppNotification) {
    if (!n.read) {
      void handleMarkOneRead(n.id);
    }
    if (
      n.type === 'friend_request' ||
      n.type === 'friend_accepted' ||
      n.targetPage === 'profile'
    ) {
      const targetMemberId = n.targetId || n.actorId;
      if (targetMemberId) {
        handleOpenProfile(targetMemberId);
        return;
      }
    }
    if (n.type === 'message' && n.targetPage === 'messages') {
      const senderId = n.targetId || n.actorId;
      const sender = members.find((m) => m.id === senderId);
      if (sender) {
        handleStartDirectChat(sender);
        return;
      }
      setActivePage('messages');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (n.targetPage === 'group_chat') {
      setActivePage('group_chat');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (n.targetPage === 'feed') {
      setActivePage('feed');
      if (n.targetId) {
        const action: 'comments' | 'reactions' | undefined =
          n.targetAction === 'comments' || n.targetAction === 'reactions'
            ? n.targetAction
            : n.type === 'comment'
              ? 'comments'
              : n.type === 'reaction'
                ? 'reactions'
                : undefined;
        setFocusedPost({ id: n.targetId, action, nonce: Date.now() });
        if (!posts.some((p) => p.id === n.targetId)) {
          void loadPosts(postLimit);
        }
        return;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActivePage(n.targetPage);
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

  const userIsSuperAdmin = isAdmin || isSuperAdminRole(currentMember?.role);
  const userCanAccessAdmin =
    userIsSuperAdmin || isAdminOrModeratorRole(currentMember?.role);

  if (!firebaseUser || !currentMember || (currentMember.status === 'pending' && !userIsSuperAdmin)) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        pendingMember={currentMember?.status === 'pending' ? currentMember : null}
        joinRequest={joinRequest}
        appConfig={appConfig}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onPasswordReset={handlePasswordReset}
        onSignOut={handleSignOut}
        onMembershipActivated={async () => {
          if (firebaseUser) await resolveMemberSession(firebaseUser);
        }}
        onRequestSubmitted={(req) => setJoinRequest(req)}
        authError={authError}
      />
    );
  }

  if (currentMember.status === 'suspended' && !userIsSuperAdmin) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0D131C] p-4"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F2] dark:bg-[#2F1A1E] flex items-center justify-center mx-auto">
            <ShieldOff className="w-6 h-6 text-[#9B2C2C] dark:text-[#F4A1AA]" />
          </div>
          <h1 className="text-lg font-bold text-[#1B2D45] dark:text-white">
            تم إيقاف هذا الحساب مؤقتاً
          </h1>
          <p className="text-xs leading-relaxed text-[#5A6778] dark:text-[#9AA8BC]">
            حسابك في شبكة عائلة {appConfig.familyTitle} معلق حالياً بقرار من إدارة العيلة.
            يرجى التواصل مع كبير العيلة لإعادة التفعيل.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-5 py-2.5 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const profileMember =
    members.find((m) => m.id === profileMemberId) || currentMember;

  const isFeatureEnabled = (page: NavPage): boolean => {
    if (page === 'tree') return appConfig.features.tree;
    if (page === 'albums') return appConfig.features.albums;
    if (page === 'events') return appConfig.features.events;
    if (page === 'messages') return appConfig.features.chat;
    if (page === 'group_chat') return appConfig.features.groupChat !== false;
    if (page === 'modules') return appConfig.features.modules;
    if (page === 'admin') return userCanAccessAdmin;
    return true;
  };

  const effectivePage: NavPage = isFeatureEnabled(activePage) ? activePage : 'feed';

  const bannerStyles =
    appConfig.announcement.tone === 'success'
      ? 'bg-[#EDF7F3] dark:bg-[#142921] text-[#1E634B] dark:text-[#86DAB8] border-[#CFE8DD] dark:border-[#214538]'
      : appConfig.announcement.tone === 'info'
        ? 'bg-[#EEF5F8] dark:bg-[#132430] text-[#0F5C6E] dark:text-[#7DCBD9] border-[#CFE0E8] dark:border-[#213B4D]'
        : 'bg-[#FBF6EB] dark:bg-[#292112] text-[#7D5817] dark:text-[#F0CB7D] border-[#EFE0BC] dark:border-[#4A3B1D]';

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F4F5F7] dark:bg-[#0D131C] text-[#182230] dark:text-[#EDF2F7]"
    >
      <Navbar
        currentMember={currentMember}
        canAccessAdmin={userCanAccessAdmin}
        appConfig={appConfig}
        activePage={effectivePage}
        onNavigate={(page) => {
          setActivePage(page);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        notifications={notifications}
        members={members}
        friendships={friendships}
        onAcceptFriendRequest={handleAcceptFriendRequest}
        onRemoveFriendship={handleRemoveFriendship}
        onNotificationClick={handleNotificationClick}
        onOpenProfile={handleOpenProfile}
        onMarkAllRead={handleMarkAllRead}
        onMarkOneRead={handleMarkOneRead}
        onSignOut={handleSignOut}
        onOpenMyProfile={() => handleOpenProfile(currentMember.id)}
      />

      {appConfig.announcement.enabled && appConfig.announcement.text.trim() && (
        <div className={`border-b ${bannerStyles}`}>
          <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-2.5 flex items-center justify-center gap-2 text-xs md:text-sm font-medium text-center">
            <Megaphone className="w-4 h-4 shrink-0" />
            <span>{appConfig.announcement.text}</span>
          </div>
        </div>
      )}

      {/* 3-Column RTL Desktop Shell */}
      <main className="max-w-[1440px] mx-auto px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[256px_minmax(0,1fr)_280px] gap-6 items-start">
        <RightSidebar
          currentMember={currentMember}
          canAccessAdmin={userCanAccessAdmin}
          appConfig={appConfig}
          activePage={effectivePage}
          onNavigate={setActivePage}
          onOpenProfile={handleOpenProfile}
          memberCount={members.filter((m) => m.status !== 'suspended').length}
        />

        <div className="min-w-0 w-full">
          {effectivePage === 'feed' && (
            <HomeFeed
              currentMember={currentMember}
              isModeratorOrAdmin={userCanAccessAdmin}
              appConfig={appConfig}
              members={members}
              posts={posts}
              friendships={friendships}
              searchQuery={searchQuery}
              onPostsChange={() => loadPosts(postLimit)}
              onOpenProfile={handleOpenProfile}
              hasMore={hasMorePosts}
              onLoadMore={handleLoadMorePosts}
              loadingPosts={loadingPosts}
              onNotify={showToast}
              focusedPost={focusedPost}
              onClearFocusedPost={() => setFocusedPost(null)}
            />
          )}

          {effectivePage === 'tree' && appConfig.features.tree && (
            <FamilyTreePage
              members={members}
              relationships={relationships}
              currentMember={currentMember}
              onOpenProfile={handleOpenProfile}
              onRefreshTree={loadRelationships}
              onNotify={showToast}
            />
          )}

          {effectivePage === 'albums' && appConfig.features.albums && (
            <AlbumsPage
              albums={albums}
              currentMember={currentMember}
              onRefreshAlbums={loadAlbums}
              onNotify={showToast}
            />
          )}

          {effectivePage === 'events' && appConfig.features.events && (
            <EventsPage
              events={events}
              currentMember={currentMember}
              isAdmin={userCanAccessAdmin}
              onRefreshEvents={loadEvents}
              onNotify={showToast}
            />
          )}

          {effectivePage === 'messages' && appConfig.features.chat && (
            <MessagesPage
              mode="direct"
              currentMember={currentMember}
              members={members}
              initialDirectTarget={directChatTarget}
              onClearInitialTarget={() => setDirectChatTarget(null)}
            />
          )}

          {effectivePage === 'group_chat' && appConfig.features.groupChat !== false && (
            <MessagesPage
              mode="group"
              currentMember={currentMember}
              members={members}
            />
          )}

          {effectivePage === 'modules' && appConfig.features.modules && (
            <ModulesPage
              currentMember={currentMember}
              onNotify={showToast}
            />
          )}

          {effectivePage === 'profile' && (
            <ProfilePage
              member={profileMember}
              currentMember={currentMember}
              members={members}
              isModeratorOrAdmin={userCanAccessAdmin}
              appConfig={appConfig}
              fieldDefinitions={fieldDefinitions}
              posts={posts}
              friendships={friendships}
              onSendFriendRequest={handleSendFriendRequest}
              onAcceptFriendRequest={handleAcceptFriendRequest}
              onRemoveFriendship={handleRemoveFriendship}
              onRefreshFeed={() => loadPosts(postLimit)}
              onRefreshMembers={async () => {
                await loadMembers();
              }}
              onOpenProfile={handleOpenProfile}
              onStartDirectChat={handleStartDirectChat}
              onNotify={showToast}
            />
          )}

          {effectivePage === 'admin' && userCanAccessAdmin && (
            <AdminPage
              currentMember={currentMember}
              isSuperAdmin={userIsSuperAdmin}
              appConfig={appConfig}
              fieldDefinitions={fieldDefinitions}
              members={members}
              posts={posts}
              relationships={relationships}
              events={events}
              onRefreshAll={() => refreshAllData()}
              onRefreshConfig={loadAppConfig}
              onRefreshFields={loadFieldDefinitions}
              onNotify={showToast}
            />
          )}
        </div>

        <LeftSidebar
          members={members}
          events={events}
          showEventsWidget={appConfig.features.events}
          isOwner={userIsSuperAdmin}
          friendships={friendships}
          onAcceptFriendRequest={handleAcceptFriendRequest}
          onRemoveFriendship={handleRemoveFriendship}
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
