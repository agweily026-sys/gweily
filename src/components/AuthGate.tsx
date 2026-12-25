import { useState, type FormEvent } from 'react';
import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Sun,
  UserPlus,
  Clock,
  CheckCircle2,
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
import type { JoinRequest } from '../types/gweily';
import { SafeImage } from './Avatar';

interface AuthGateProps {
  firebaseUser: User | null;
  joinRequest: JoinRequest | null;
  isDark: boolean;
  onToggleTheme: () => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onMembershipActivated: () => Promise<void>;
  onRequestSubmitted: (req: JoinRequest) => void;
  authError: string;
}

export function AuthGate({
  firebaseUser,
  joinRequest,
  isDark,
  onToggleTheme,
  onGoogleSignIn,
  onSignOut,
  onMembershipActivated,
  onRequestSubmitted,
  authError,
}: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'request'>('login');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [relation, setRelation] = useState('');
  const [branch, setBranch] = useState('الفرع الرئيسي - القاهرة');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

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

      const displayName = (fullName.trim() || firebaseUser.displayName || 'عضو جويلي').slice(0, 100);
      const color = AVATAR_PALETTE[Math.abs(displayName.length) % AVATAR_PALETTE.length];

      await setDoc(doc(db, 'members', firebaseUser.uid), {
        familyId: FAMILY_ID,
        fullName: displayName,
        initials: getInitials(displayName),
        avatarColor: color,
        coverUrl: ASSETS.coverGarden,
        generation: 3,
        branch: branch.trim() || 'الفرع الرئيسي - القاهرة',
        relationLabel: relation.trim() || 'فرد من عائلة جويلي',
        city: 'القاهرة',
        bio: 'انضممت حديثاً إلى شبكة عائلة جويلي الخاصة.',
        birthday: '',
        birthYear: 1995,
        role: 'member',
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

      await updateDoc(codeRef, {
        usesCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      setSuccessMsg('تم تفعيل عضويتك بنجاح! جاري الدخول إلى بيت العيلة...');
      await onMembershipActivated();
    } catch (err) {
      console.error(err);
      setLocalError('تعذر تفعيل كود الدعوة. يرجى التأكد من أن حسابك موثق والمحاولة مجدداً.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitJoinRequest(e: FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    if (fullName.trim().length < 2 || relation.trim().length < 2) {
      setLocalError('يرجى إدخال الاسم الكامل وصلة القرابة بالعيلة.');
      return;
    }

    setBusy(true);
    setLocalError('');
    setSuccessMsg('');
    try {
      const reqId = `req-${firebaseUser.uid}`;
      const payload = {
        familyId: FAMILY_ID as 'gweily',
        requesterId: firebaseUser.uid,
        fullName: fullName.trim().slice(0, 100),
        relationToFamily: relation.trim().slice(0, 120),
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
      setSuccessMsg('تم إرسال طلب الانضمام إلى كبير العيلة للمراجعة والموافقة.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `join_requests/req-${firebaseUser.uid}`);
      setLocalError('حدث خطأ أثناء إرسال الطلب.');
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
            جويلي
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
        <section className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[#E4E7EC] dark:border-[#243245] min-h-[340px] lg:min-h-[580px] flex items-end">
          <SafeImage
            src={ASSETS.heroGathering}
            alt="تجمع عائلة جويلي في الحديقة"
            className="absolute inset-0 w-full h-full"
            aspectClass="w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D131C]/90 via-[#0D131C]/35 to-transparent" />
          <div className="relative z-10 p-8 md:p-10 text-white max-w-xl">
            <p className="text-xs font-medium text-[#E8C882] mb-2">
              منصة عائلية مغلقة · بالدعوة فقط
            </p>
            <h1 className="text-3xl md:text-4xl font-bold leading-snug mb-3 text-balance">
              بيت عائلة جويلي الرقمي للّمة والذكريات
            </h1>
            <p className="text-sm md:text-base text-white/85 leading-relaxed">
              مساحة خاصة وآمنة تجمع أجيال العيلة في مكان واحد؛ لمشاركة الأخبار، استعراض شجرة العيلة، حفظ ألبومات الصور، وتنظيم المناسبات والأعياد.
            </p>
          </div>
        </section>

        {/* Left side (Auth / Gate Card) */}
        <section className="lg:col-span-5 bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-7 md:p-9 flex flex-col justify-center">
          {!firebaseUser ? (
            <div>
              <div className="flex items-center gap-2 text-xs text-[#5A6778] dark:text-[#9AA8BC] mb-3">
                <Lock className="w-3.5 h-3.5 text-[#0F5C6E] dark:text-[#DEB05B]" />
                <span>دخول خاص لأفراد العيلة المعتمدين</span>
              </div>
              <h2 className="text-2xl font-bold text-[#1B2D45] dark:text-white mb-2">
                {mode === 'login' ? 'مرحباً بعودتك' : 'طلب انضمام لعائلة جويلي'}
              </h2>
              <p className="text-sm text-[#5A6778] dark:text-[#9AA8BC] mb-6 leading-relaxed">
                {mode === 'login'
                  ? 'التسجيل العام غير متاح. سجّل الدخول بحساب جوجل المعتمد أو استخدم كود الدعوة الخاص بك.'
                  : 'سجّل الدخول بحساب جوجل أولاً لتقديم طلب انضمام أو إدخال كود الدعوة الخاص بالعيلة.'}
              </p>

              {/* Segmented mode switch */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#0D131C] rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => setMode('login')}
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
                  onClick={() => setMode('request')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    mode === 'request'
                      ? 'bg-white dark:bg-[#1B2D45] text-[#1B2D45] dark:text-white shadow-sm'
                      : 'text-[#5A6778] dark:text-[#9AA8BC] hover:text-[#1B2D45] dark:hover:text-white'
                  }`}
                >
                  طلب انضمام
                </button>
              </div>

              {(authError || localError) && (
                <div className="mb-4 p-3 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35] text-xs text-[#9B2C2C] dark:text-[#F4A1AA]">
                  {authError || localError}
                </div>
              )}

              <button
                type="button"
                onClick={onGoogleSignIn}
                className="w-full py-3.5 px-5 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] font-semibold text-sm hover:opacity-92 transition-opacity cursor-pointer flex items-center justify-center gap-2.5"
              >
                <KeyRound className="w-4 h-4" />
                <span>المتابعة بحساب Google</span>
              </button>

              <div className="mt-8 pt-6 border-t border-[#E4E7EC] dark:border-[#243245] space-y-2 text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                <p>خصوصية كاملة · جميع المنشورات والصور مرئية فقط لأعضاء عائلة جويلي.</p>
                <p>المشرفون فقط يمكنهم إصدار أكواد الدعوة والموافقة على الطلبات الجديدة.</p>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E4E7EC] dark:border-[#243245]">
                <div>
                  <h2 className="text-lg font-bold text-[#1B2D45] dark:text-white">
                    بوابة التحقق العائلي
                  </h2>
                  <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5">
                    {firebaseUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A6778] dark:text-[#9AA8BC] hover:text-[#9B2C2C] dark:hover:text-[#F4A1AA] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج</span>
                </button>
              </div>

              {joinRequest?.status === 'pending' && (
                <div className="mb-5 p-4 rounded-xl bg-[#FEF9EC] dark:bg-[#292214] border border-[#EED79C] dark:border-[#5C4920]">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#8A6115] dark:text-[#F2CE7E] mb-1">
                    <Clock className="w-4 h-4" />
                    <span>طلبك قيد المراجعة لدى كبير العيلة</span>
                  </div>
                  <p className="text-xs text-[#70531A] dark:text-[#E0C78B] leading-relaxed">
                    الاسم المسجل: {joinRequest.fullName} · الصلة: {joinRequest.relationToFamily}. يمكنك أيضاً إدخال كود دعوة أدناه للدخول الفوري.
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

              {localError && (
                <div className="mb-4 p-3 rounded-xl bg-[#FDF2F2] dark:bg-[#2F1A1E] border border-[#F2C6C6] dark:border-[#632D35] text-xs text-[#9B2C2C] dark:text-[#F4A1AA]">
                  {localError}
                </div>
              )}

              {/* Option 1: Invite Code */}
              <form onSubmit={handleRedeemInvite} className="space-y-3 mb-7">
                <h3 className="text-sm font-semibold text-[#1B2D45] dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
                  <span>لديك كود دعوة عائلي؟</span>
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="مثال: GWEILY-2026"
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

              <div className="relative flex py-2 items-center mb-5">
                <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
                <span className="shrink mx-3 text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                  أو أرسل طلب انضمام
                </span>
                <div className="flex-grow border-t border-[#E4E7EC] dark:border-[#243245]" />
              </div>

              {/* Option 2: Request Approval */}
              <form onSubmit={handleSubmitJoinRequest} className="space-y-3">
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="الاسم الكامل بالعربية"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                />
                <input
                  type="text"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder="صلة القرابة بالعيلة (مثال: ابن عم طارق)"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                />
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="فرع العيلة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-sm focus:outline-none focus:border-[#0F5C6E] dark:focus:border-[#DEB05B]"
                />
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
                  <span>{joinRequest ? 'تحديث طلب الانضمام' : 'إرسال طلب الانضمام'}</span>
                </button>
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
