import { useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { ASSETS, AVATAR_PALETTE, FAMILY_ID } from '../lib/assets';
import {
  db,
  getInitials,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { InviteCode, JoinRequest, Member, Post } from '../types/gweily';
import { Avatar } from './Avatar';

interface AdminPageProps {
  currentMember: Member;
  members: Member[];
  posts: Post[];
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function AdminPage({
  currentMember,
  members,
  posts,
  onRefreshAll,
  onNotify,
}: AdminPageProps) {
  const [tab, setTab] = useState<'requests' | 'invites' | 'members' | 'moderation'>('requests');
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState(5);
  const [loading, setLoading] = useState(true);

  async function loadAdminData() {
    setLoading(true);
    try {
      const [reqSnap, invSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'join_requests'),
            where('familyId', '==', FAMILY_ID),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, 'invite_codes'),
            where('familyId', '==', FAMILY_ID),
            limit(50)
          )
        ),
      ]);
      setRequests(
        reqSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<JoinRequest, 'id'>),
        }))
      );
      setInvites(
        invSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InviteCode, 'id'>),
        }))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleApproveRequest(req: JoinRequest) {
    try {
      await updateDoc(doc(db, 'join_requests', req.id), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'members', req.requesterId), {
        familyId: FAMILY_ID,
        fullName: req.fullName,
        initials: getInitials(req.fullName),
        avatarColor: AVATAR_PALETTE[Math.abs(req.fullName.length) % AVATAR_PALETTE.length],
        coverUrl: ASSETS.coverGarden,
        generation: 3,
        branch: 'الفرع الرئيسي - القاهرة',
        relationLabel: req.relationToFamily,
        city: 'القاهرة',
        bio: 'فرد معتمد في شبكة عائلة جويلي.',
        birthday: '',
        role: 'member',
        isSeeded: false,
        isOnline: false,
        hasWhatsapp: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onNotify(`تم قبول عضوية ${req.fullName} بنجاح.`);
      await loadAdminData();
      await onRefreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `join_requests/${req.id}`);
    }
  }

  async function handleRejectRequest(req: JoinRequest) {
    try {
      await updateDoc(doc(db, 'join_requests', req.id), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      onNotify('تم رفض طلب الانضمام.');
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `join_requests/${req.id}`);
    }
  }

  async function handleCreateInvite(e: FormEvent) {
    e.preventDefault();
    const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = `GWEILY-${randomPart}`;
    try {
      await setDoc(doc(db, 'invite_codes', code), {
        familyId: FAMILY_ID,
        code,
        label: newLabel.trim().slice(0, 100) || 'دعوة عائلية',
        createdBy: currentMember.id,
        maxUses: Math.max(1, Math.min(200, Number(newMaxUses) || 5)),
        usesCount: 0,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewLabel('');
      onNotify(`تم توليد كود الدعوة: ${code}`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `invite_codes/${code}`);
    }
  }

  async function handleToggleInvite(inv: InviteCode) {
    try {
      await updateDoc(doc(db, 'invite_codes', inv.id), {
        active: !inv.active,
        updatedAt: serverTimestamp(),
      });
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invite_codes/${inv.id}`);
    }
  }

  async function handleDeletePost(postId: string) {
    try {
      await deleteDoc(doc(db, 'posts', postId));
      onNotify('تم حذف المنشور من لوحة التحكم.');
      await onRefreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`تم نسخ الكود ${code}`);
    } catch {
      onNotify(`كود الدعوة: ${code}`);
    }
  }

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
        <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
          <span>لوحة تحكم كبير العيلة</span>
        </h1>
        <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1 tabular-nums">
          {pendingRequests.length} طلبات معلقة · {members.length} عضو · {invites.filter((i) => i.active).length} أكواد نشطة
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#F0F2F5] dark:border-[#223042] pt-3">
          {(
            [
              { id: 'requests', label: `طلبات الانضمام (${pendingRequests.length})` },
              { id: 'invites', label: 'أكواد الدعوة' },
              { id: 'members', label: `الأعضاء (${members.length})` },
              { id: 'moderation', label: 'إدارة المنشورات' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                  : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <p className="text-xs text-center text-[#5A6778] py-8">جاري تحميل بيانات الإدارة...</p>
      ) : tab === 'requests' ? (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {requests.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#6B7A8D]">لا توجد طلبات انضمام مسجلة حالياً.</p>
          ) : (
            requests.map((r) => (
              <div key={r.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#1B2D45] dark:text-white">{r.fullName}</p>
                  <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-0.5">
                    {r.relationToFamily} · {r.email} ·{' '}
                    {r.status === 'pending' ? 'بانتظار الموافقة' : r.status === 'approved' ? 'مقبول' : 'مرفوض'}
                  </p>
                  {r.note && <p className="text-xs text-[#6B7A8D] mt-1">{r.note}</p>}
                </div>
                {r.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApproveRequest(r)}
                      className="px-3.5 py-2 rounded-xl bg-[#1E634B] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>قبول</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectRequest(r)}
                      className="px-3.5 py-2 rounded-xl border border-[#F2C6C6] text-[#9B2C2C] dark:text-[#F4A1AA] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>رفض</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      ) : tab === 'invites' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateInvite}
            className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs font-semibold mb-1.5">وصف الكود</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="مثال: دعوة أبناء العم"
                className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
              />
            </div>
            <div className="w-28">
              <label className="block text-xs font-semibold mb-1.5">الحد الأقصى</label>
              <input
                type="number"
                min={1}
                max={200}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>توليد كود</span>
            </button>
          </form>

          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
            {invites.map((inv) => (
              <div key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <KeyRound className="w-4 h-4 text-[#B38230] dark:text-[#DEB05B]" />
                  <div>
                    <p className="text-sm font-bold text-[#1B2D45] dark:text-white font-mono" dir="ltr">
                      {inv.code}
                    </p>
                    <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] tabular-nums">
                      {inv.label || 'دعوة'} · استُخدم {inv.usesCount} من {inv.maxUses} ·{' '}
                      {inv.active ? 'نشط' : 'موقوف'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyCode(inv.code)}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleInvite(inv)}
                    className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] text-xs font-medium cursor-pointer"
                  >
                    {inv.active ? 'إيقاف' : 'تفعيل'}
                  </button>
                </div>
              </div>
            ))}
          </section>
        </div>
      ) : tab === 'members' ? (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {members.map((m) => (
            <div key={m.id} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar initials={m.initials} color={m.avatarColor} name={m.fullName} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1B2D45] dark:text-white truncate">{m.fullName}</p>
                  <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] truncate">
                    {m.branch} · الجيل {m.generation} · {m.role === 'admin' ? 'مدير' : 'عضو'}
                  </p>
                </div>
              </div>
              <Users className="w-4 h-4 text-[#7A889B] shrink-0" />
            </div>
          ))}
        </section>
      ) : (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {posts.map((p) => (
            <div key={p.id} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1B2D45] dark:text-white">{p.authorName}</p>
                <p className="text-xs text-[#4F5D6E] dark:text-[#A3B1C6] mt-1 line-clamp-2">
                  {p.content}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeletePost(p.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#9B2C2C] dark:text-[#F4A1AA] hover:bg-[#FDF2F2] dark:hover:bg-[#2F1A1E] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
