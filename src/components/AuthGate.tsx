import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  Sun,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { ASSETS, AVATAR_PALETTE, FAMILY_ID } from '../lib/assets';
import {
  db,
  getInitials,
  handleFirestoreError,
  isValidFirestoreId,
  OperationType,
} from '../lib/firebase';
import { withGovernorateBranches, type AppConfig, type JoinRequest, type Member } from '../types/gweily';
import { SafeImage } from './Avatar';

interface AuthGateProps {
  firebaseUser: User | null;
  pendingMember?: Member | null;
  joinRequest: JoinRequest | null;
  appConfig: AppConfig;
  isDark: boolean;
  onToggleTheme: () => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (payload: {
    fullName: string;
    email: string;
    password: string;
    birthYear?: number;
    relation: string;
    branch: string;
    inviteCode: string;
  }) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onMembershipActivated: () => Promise<void>;
  onRequestSubmitted: (req: JoinRequest) => void;
  authError: string;
}

export function AuthGate({
  firebaseUser,
  pendingMember,
  joinRequest,
  appConfig,
  isDark,
  onToggleTheme,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onSignOut,
  onMembershipActivated,
  onRequestSubmitted,
  authError,
}: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [age, setAge] = useState('');
  const [relation, setRelation] = useState('');
  const branchOptions = withGovernorateBranches(appConfig.branches);
  const [branch, setBranch] = useState(
    firebaseUser ? appConfig.defaultBranch || branchOptions[0] || 'القاهرة' : ''
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function handleEmailAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      setLocalError('يرجى إدخال بريد إلكتروني صحيح وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await onEmailSignIn(cleanEmail, password);
      } else {
        if (fullName.trim().length < 2) {
          setLocalError('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
          setBusy(false);
          return;
        }
        const ageNum = Number(age.trim());
        if (!age.trim() || !Number.isInteger(ageNum) || ageNum < 5 || ageNum > 120) {
          setLocalError('يرجى إدخال عمر صحيح بين 5 و 120 سنة.');
          setBusy(false);
          return;
        }
        if (!branch.trim()) {
          setLocalError('يرجى اختيار المحافظة.');
          setBusy(false);
          return;
        }
        const computedBirthYear = Math.min(2035, Math.max(1850, new Date().getFullYear() - ageNum));
        await onEmailSignUp({
          fullName: fullName.trim(),
          email: cleanEmail,
          password,
          birthYear: computedBirthYear,
          relation: relation.trim(),
          branch: branch.trim(),
          inviteCode: inviteCode.trim().toUpperCase(),
        });
      }
    } catch {
      // Error surfaced via authError from parent
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('يرجى إدخال بريد إلكتروني صحيح لإرسال رابط الاستعادة.');
      return;
    }
    setBusy(true);
    try {
      await onPasswordReset(cleanEmail);
      setSuccessMsg(
        'تم إرسال رابط استعادة كلمة السر إلى بريدك الإلكتروني. تفقد صندوق الوارد أو الرسائل غير المرغوب فيها واتبع الرابط لتعيين كلمة مرور جديدة.'
      );
    } catch {
      // Error surfaced via authError from parent
    } finally {
      setBusy(false);
    }
  }

  async function handleRedeemInvite(e: FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    const normalized = inviteCode.trim().toUpperCase();
    if (!normalized || !isValidFirestoreId(normalized)) {
      setLocalError('يرجى إدخال كود دعوة صالح.');
      return;
    }

    setBusy(true);
    setLocalError('');
    setSuccessMsg('');
    try {
      const codeRef = doc(db, 'invite_codes', normalized);
      const codeSnap = await getDoc(codeRef);
      if (!codeSnap.exists()) {
        setLocalError('كود الدعوة غير موجود. تأكد من كتابته بشكل صحيح.');
        setBusy(false);
        return;
      }
      const data = codeSnap.data();
      if (!data.active || data.usesCount >= data.maxUses) {
        setLocalError('كود الدعوة منتهي الصلاحية أو غير نشط حالياً.');
        setBusy(false);
        return;
      }

      if (pendingMember && pendingMember.status === 'pending') {
        await updateDoc(doc(db, 'members', firebaseUser.uid), {
          status: 'approved',
          inviteCodeUsed: normalized,
          updatedAt: serverTimestamp(),
        });
      } else {
        const displayName = (fullName.trim() || firebaseUser.displayName || 'عضو جويلي').slice(0, 100);
        const color = AVATAR_PALETTE[Math.abs(displayName.length) % AVATAR_PALETTE.length];

        await setDoc(doc(db, 'members', firebaseUser.uid), {
          familyId: FAMILY_ID,
          fullName: displayName,
          initials: getInitials(displayName),
          avatarColor: color,
          coverUrl: ASSETS.coverGarden,
          generation: 3,
          branch: (data.branch && String(data.branch).trim()) || branch.trim() || appConfig.defaultBranch || 'القاهرة',
          relationLabel: relation.trim() || 'فرد من عائلة جويلي',
          city: (branch.trim() || (data.branch && String(data.branch).trim()) || 'القاهرة').slice(0, 80),
          bio: 'انضممت حديثاً إلى شبكة عائلة جويلي الخاصة.',
          birthday: '',
          birthYear:
            Number.isInteger(Number(age.trim())) && Number(age.trim()) >= 5 && Number(age.trim()) <= 120
              ? Math.min(2035, Math.max(1850, new Date().getFullYear() - Number(age.trim())))
              : 1995,
          role: 'member',
          status: 'approved',
          isSeeded: false,
          isOnline: true,
          hasWhatsapp: false,
          inviteCodeUsed: normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'users_private', firebaseUser.uid), {
          ownerId: firebaseUser.uid,
          email: firebaseUser.email || '',
          phone: '',
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(codeRef, {
        usesCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      setSuccessMsg('تم تفعيل عضويتك بنجاح! جاري الدخول إلى بيت العيلة...');
      await onMembershipActivated();
    } catch (err) {
      console.error(err);
      setLocalError('تعذر تفعيل كود الدعوة. تأكد من صلاحية الكود والمحاولة مجدداً.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinWithoutCode(e: FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    if (fullName.trim().length < 2) {
      setLocalError('يرجى إدخال الاسم الكامل بالعربية.');
      return;
    }

    setBusy(true);
    setLocalError('');
    setSuccessMsg('');
    try {
      const cfgSnap = await getDoc(doc(db, 'app_config', 'main'));
      const cfgData = cfgSnap.exists() ? cfgSnap.data() : null;
      const autoApprove = cfgData?.autoApproveNewUsers !== false;
      const defaultBranch =
        (typeof cfgData?.defaultBranch === 'string' && cfgData.defaultBranch.trim()) ||
        appConfig.defaultBranch ||
        appConfig.branches[0] ||
        'الفرع الرئيسي - القاهرة';
      const chosenBranch = branch.trim() || defaultBranch;
      const displayName = fullName.trim().slice(0, 100);
      const relationText = relation.trim().slice(0, 120) || 'فرد من عائلة جويلي';

      await setDoc(doc(db, 'members', firebaseUser.uid), {
        familyId: FAMILY_ID,
        fullName: displayName,
        initials: getInitials(displayName),
        avatarColor: AVATAR_PALETTE[Math.abs(displayName.length) % AVATAR_PALETTE.length],
        coverUrl: ASSETS.coverGarden,
        generation: 3,
        branch: chosenBranch,
        relationLabel: relationText,
        city: chosenBranch.slice(0, 80),
        bio: 'انضممت إلى شبكة عائلة جويلي.',
        birthday: '',
        birthYear:
          Number.isInteger(Number(age.trim())) && Number(age.trim()) >= 5 && Number(age.trim()) <= 120
            ? Math.min(2035, Math.max(1850, new Date().getFullYear() - Number(age.trim())))
            : 1995,
        role: 'member',
        status: autoApprove ? 'approved' : 'pending',
        isSeeded: false,
        isOnline: true,
        hasWhatsapp: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users_private', firebaseUser.uid), {
        ownerId: firebaseUser.uid,
        email: firebaseUser.email || '',
        phone: '',
        updatedAt: serverTimestamp(),
      });

      if (autoApprove) {
        setSuccessMsg('تم تفعيل حسابك تلقائياً! جاري الدخول إلى بيت العيلة...');
        await onMembershipActivated();
      } else {
        const reqId = `req-${firebaseUser.uid}`;
        const payload = {
          familyId: FAMILY_ID as 'gweily',
          requesterId: firebaseUser.uid,
          fullName: displayName,
          relationToFamily: relationText,
          email: (firebaseUser.email || '').slice(0, 160),
          note: note.trim().slice(0, 400),
          status: 'pending' as const,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'join_requests', reqId), payload);
        onRequestSubmitted({
          id: reqId,
          familyId: FAMILY_ID,
          requesterId: firebaseUser.uid,
          fullName: payload.fullName,
          relationToFamily: payload.relationToFamily,
          email: payload.email,
          note: payload.note,
          status: 'pending',
        });
        setSuccessMsg('تم إنشاء حسابك وهو الآن بانتظار موافقة كبير العيلة.');
        await onMembershipActivated();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `members/${firebaseUser.uid}`);
      setLocalError('حدث خطأ أثناء إكمال بيانات العضوية.');
    } finally {
      setBusy(false);
    }
  }


  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F4F5F7] dark:bg-[#0D131C] text-[#182230] dark:text-[#EDF2F7] flex flex-col"
    >
      {/* Top minimal bar */}
      <header className="w-full max-w-[1280px] mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-bold tracking-tight text-[#1B2D45] dark:text-white whitespace-nowrap shrink-0">
            {appConfig.familyTitle || 'جويلي'}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs font-medium text-[#3A4757] dark:text-[#CBD5E1] hover:border-[#B38230] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#DEB05B]" /> : <Moon className="w-4 h-4 text-[#1B2D45]" />}
          <span>{isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
        </button>
      </header>

      {/* Main split showcase */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 pb-12 pt-2 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Right side (RTL primary visual) */}
        <section className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245] min-h-[300px] lg:min-h-[600px] flex items-end">
          <SafeImage
            src={ASSETS.heroGathering}
            alt="تجمع عائلة جويلي في الحديقة"
            className="absolute inset-0 w-full h-full"
            aspectClass="w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D131C]/90 via-[#0D131C]/35 to-transparent" />
          <div className="relative z-10 p-8 md:p-10 text-white max-w-xl">
            <p className="text-xs font-medium text-[#E8C882] mb-2">
              منصة عائلة {appConfig.familyTitle || 'جويلي'} · خاصة بالأعضاء
            </p>
            <h1 className="text-3xl md:text-4xl font-bold leading-snug mb-3 text-balance">
              بيت عائلة جويلي الرقمي للّمة والذكريات
            </h1>
            <p className="text-sm md:text-base text-white/85 leading-relaxed">
              مساحة خاصة وآمنة تجمع أجيال العيلة في مكان واحد؛ لمشاركة الأخبار، استعراض شجرة العيلة، حفظ ألبومات الصور، وتنظيم المناسبات والأعياد.
            </p>
          </div>
        </section>

        {/* Left side (Auth / Registration Card) */}
        <section className="lg:col-span-5 bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-7 md:p-9 flex flex-col justify-center">
          {!firebaseUser ? (
            <div>
              <div className="flex items-center gap-2 text-xs text-[#5A6778] dark:text-[#9AA8BC] mb-2">
                <Mail className="w-3.5 h-3.5 text-[#0F5C6E] dark:text-[#DEB05B]" />
                <span>تسجيل الدخول أو إنشاء حساب بالرابط</span>
              </div>
              <h2 className={`text-2xl font-bold text-[#1B2D45] dark:text-white ${mode === 'login' ? 'mb-1.5' : 'mb-5'}`}>
                {mode === 'login'
                  ? 'مرحباً بعودتك'
                  : mode === 'reset'
                    ? 'استعادة كلمة السر'
                    : 'انضم إلى عائلة جويلي'}
              </h2>
              {mode === 'login' && (
                <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mb-5 leading-relaxed">
                  سجّل الدخول بالبريد الإلكتروني وكلمة المرور أو باستخدام حساب Google.
                </p>
              )}
              {mode === 'reset' && (
                <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mb-5 leading-relaxed">
                  أدخل بريدك الإلكتروني المسجل وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور.
                </p>
              )}

              {/* Segmented mode switch */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#0D131C] rounded-xl mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLocalError('');
                      setSuccessMsg('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white dark:bg-[#1B2D45] text-[#1B2D45] dark:text-white shadow-sm'
                        : 'text-[#5A6778] dark:text-[#9AA8BC] hover:text-[#1B2D45] dark:hover:text-white'
                    }`}
                  >
                    تسجيل الدخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setLocalError('');
                      setSuccessMsg('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white dark:bg-[#1B2D45] text-[#1B2D45] dark:text-white shadow-sm'
                        : 'text-[#5A6778] dark:text-[#9AA8BC] hover:text-[#1B2D45] dark:hover:text-white'
                    }`}
                  >
                    إنشاء حساب جديد
                  </button>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 p-3 rounded-xl bg-[#EDF7F3] dark:bg-[#162C24] border border-[#B7DFCF] dark:border-[#2C5A48] text-xs text-[#1E634B] dark:text-[#86DAB8] flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {(authError || localError) && (
                <div className="mb-4 p-3 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35] text-xs text-[#9B2C2C] dark:text-[#F4A1AA]">
                  {localError || authError}
                </div>
              )}

              {mode === 'reset' ? (
                <form onSubmit={handleResetSubmit} className="space-y-3 mb-4">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني"
                    dir="ltr"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] font-semibold text-sm hover:opacity-92 disabled:opacity-60 transition-opacity cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{busy ? 'جاري الإرسال...' : 'إرسال رابط استعادة كلمة السر'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLocalError('');
                      setSuccessMsg('');
                    }}
                    className="w-full py-2.5 px-4 rounded-xl border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold text-[#3C4A5B] dark:text-[#CBD5E1] hover:bg-[#F4F5F7] dark:hover:bg-[#1E2A3A] cursor-pointer"
                  >
                    العودة لتسجيل الدخول
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmailAuthSubmit} className="space-y-3 mb-4">
                  {mode === 'signup' && (
                    <>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="الاسم الكامل بالعربية"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                      />
                      <input
                        type="number"
                        min={5}
                        max={120}
                        inputMode="numeric"
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        placeholder="العمر (مثال: 28)"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                      />
                      <select
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        aria-label="المحافظة"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                      >
                        <option value="" disabled>اختر المحافظة (فرع العيلة)</option>
                        {branchOptions.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </>
                  )}
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني"
                    dir="ltr"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                  />
                  <div className="space-y-1.5">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'كلمة المرور (6 أحرف على الأقل)' : 'كلمة المرور'}
                      dir="ltr"
                      required
                      minLength={6}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                    {mode === 'login' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setLocalError('');
                            setSuccessMsg('');
                          }}
                          className="text-xs font-medium text-[#0F5C6E] dark:text-[#DEB05B] hover:underline cursor-pointer"
                        >
                          نسيت كلمة السر؟
                        </button>
                      </div>
                    )}
                  </div>
                  {mode === 'signup' && (
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="كود الدعوة (اختياري للتفعيل الفوري)"
                      dir="ltr"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs text-center tracking-wider uppercase focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] font-semibold text-sm hover:opacity-92 disabled:opacity-60 transition-opacity cursor-pointer flex items-center justify-center gap-2"
                  >
                    {mode === 'login' ? <Mail className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                    <span>
                      {busy
                        ? 'جاري التنفيذ...'
                        : mode === 'login'
                          ? 'دخول بالبريد الإلكتروني'
                          : 'إنشاء الحساب والانضمام'}
                    </span>
                  </button>
                </form>
              )}

              <div className="relative flex py-2 items-center mb-4">
                <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
                <span className="shrink mx-3 text-xs text-[#5A6778] dark:text-[#9AA8BC]">أو</span>
                <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
              </div>

              <button
                type="button"
                onClick={onGoogleSignIn}
                className="w-full py-3 px-5 rounded-xl bg-[#1B2D45] dark:bg-[#243245] text-white font-semibold text-sm hover:opacity-92 transition-opacity cursor-pointer flex items-center justify-center gap-2.5"
              >
                <KeyRound className="w-4 h-4" />
                <span>المتابعة بحساب Google</span>
              </button>

              <div className="mt-6 pt-5 border-t border-[#E4E7EC] dark:border-[#243245] space-y-1.5 text-[11px] text-[#5A6778] dark:text-[#9AA8BC]">
                <p>خصوصية كاملة · جميع المنشورات والصور مرئية فقط للأعضاء المعتمدين.</p>
                <p>يمكن للإدارة ضبط التفعيل التلقائي أو الموافقة اليدوية من لوحة التحكم.</p>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E4E7EC] dark:border-[#243245]">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[#1B2D45] dark:text-white">
                    {pendingMember?.status === 'pending' ? 'حسابك قيد المراجعة' : 'إكمال الانضمام للعيلة'}
                  </h2>
                  <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5 truncate">
                    {firebaseUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A6778] dark:text-[#9AA8BC] hover:text-[#9B2C2C] dark:hover:text-[#F4A1AA] cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج</span>
                </button>
              </div>

              {(pendingMember?.status === 'pending' || joinRequest?.status === 'pending') && (
                <div className="mb-5 p-4 rounded-xl bg-[#FEF9EC] dark:bg-[#292214] border border-[#EED79C] dark:border-[#5C4920]">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#8A6115] dark:text-[#F2CE7E] mb-1">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>تم تسجيل حسابك وبانتظار اعتماد كبير العيلة</span>
                  </div>
                  <p className="text-xs text-[#70531A] dark:text-[#E0C78B] leading-relaxed">
                    الاسم: {pendingMember?.fullName || joinRequest?.fullName} · الفرع:{' '}
                    {pendingMember?.branch || appConfig.defaultBranch || 'الفرع الرئيسي - القاهرة'}.
                    يمكنك أيضاً إدخال كود دعوة أدناه للدخول الفوري.
                  </p>
                </div>
              )}

              {joinRequest?.status === 'rejected' && (
                <div className="mb-5 p-4 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35]">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#9B2C2C] dark:text-[#F4A1AA]">
                    <XCircle className="w-4 h-4" />
                    <span>لم تتم الموافقة على الطلب السابق</span>
                  </div>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 p-3 rounded-xl bg-[#EDF7F3] dark:bg-[#162C24] border border-[#B7DFCF] dark:border-[#2C5A48] text-xs text-[#1E634B] dark:text-[#86DAB8] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {(localError || authError) && (
                <div className="mb-4 p-3 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35] text-xs text-[#9B2C2C] dark:text-[#F4A1AA]">
                  {localError || authError}
                </div>
              )}

              {/* Option 1: Optional Invite Code */}
              <form onSubmit={handleRedeemInvite} className="space-y-3 mb-6">
                <h3 className="text-sm font-semibold text-[#1B2D45] dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
                  <span>لديك كود دعوة؟ (اختياري للتفعيل الفوري)</span>
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="GWEILY-2026"
                    dir="ltr"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-center font-medium uppercase tracking-wider focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    تفعيل
                  </button>
                </div>
              </form>

              {!pendingMember && (
                <>
                  <div className="relative flex py-2 items-center mb-5">
                    <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
                    <span className="shrink mx-3 text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                      أو أكمل بياناتك بدون كود
                    </span>
                    <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
                  </div>

                  <form onSubmit={handleJoinWithoutCode} className="space-y-3">
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="الاسم الكامل بالعربية"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                    <input
                      type="number"
                      min={5}
                      max={120}
                      inputMode="numeric"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="العمر (مثال: 28)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm text-right focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                    <input
                      type="text"
                      value={relation}
                      onChange={(e) => setRelation(e.target.value)}
                      placeholder="صلة القرابة بالعيلة (اختياري)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    />
                    <select
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      aria-label="فرع العيلة"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                    >
                      {branchOptions.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="ملاحظة اختيارية لكبير العيلة"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B] resize-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#1B2D45] dark:bg-[#243245] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>إرسال بيانات العضوية</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
