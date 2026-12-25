import { useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Ban,
  CheckCircle2,
  Copy,
  Download,
  EyeOff,
  KeyRound,
  Merge,
  Pin,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ASSETS, AVATAR_PALETTE, FAMILY_ID } from '../lib/assets';
import { logAuditAction } from '../lib/audit';
import { downloadCsvFile, downloadJsonFile } from '../lib/exportUtils';
import {
  db,
  formatRelativeArabic,
  getInitials,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  getRoleLabel,
  type AppConfig,
  type AuditLog,
  type ContentReport,
  type FamilyEvent,
  type FamilyRelationship,
  type FieldDefinition,
  type InviteCode,
  type JoinRequest,
  type Member,
  type Post,
  type UserRole,
} from '../types/gweily';
import { Avatar } from './Avatar';
import {
  AdminConfigPanel,
  ChangelogPanel,
  ExtensionStudioPanel,
} from './AdminConfigStudio';

interface AdminPageProps {
  currentMember: Member;
  isSuperAdmin: boolean;
  appConfig: AppConfig;
  fieldDefinitions: FieldDefinition[];
  members: Member[];
  posts: Post[];
  relationships: FamilyRelationship[];
  events: FamilyEvent[];
  onRefreshAll: () => Promise<void>;
  onRefreshConfig: () => Promise<void>;
  onRefreshFields: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type AdminTab =
  | 'overview'
  | 'members'
  | 'invites'
  | 'moderation'
  | 'config'
  | 'studio'
  | 'audit'
  | 'backup'
  | 'changelog';

export function AdminPage({
  currentMember,
  isSuperAdmin,
  appConfig,
  fieldDefinitions,
  members,
  posts,
  relationships,
  events,
  onRefreshAll,
  onRefreshConfig,
  onRefreshFields,
  onNotify,
}: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState(5);
  const [newBranch, setNewBranch] = useState(appConfig.branches[0] || '');
  const [newExpiry, setNewExpiry] = useState('');

  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');

  async function loadAdminData() {
    setLoading(true);
    try {
      const [reqSnap, invSnap, repSnap, logSnap] = await Promise.all([
        getDocs(query(collection(db, 'join_requests'), where('familyId', '==', FAMILY_ID), limit(60))),
        getDocs(query(collection(db, 'invite_codes'), where('familyId', '==', FAMILY_ID), limit(60))),
        getDocs(query(collection(db, 'reports'), where('familyId', '==', FAMILY_ID), limit(60))),
        getDocs(query(collection(db, 'audit_logs'), where('familyId', '==', FAMILY_ID), limit(60))),
      ]);
      setRequests(reqSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<JoinRequest, 'id'>) })));
      setInvites(invSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InviteCode, 'id'>) })));
      setReports(
        repSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContentReport, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setAuditLogs(
        logSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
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
      const memRef = doc(db, 'members', req.requesterId);
      const memSnap = await getDoc(memRef);
      if (memSnap.exists()) {
        await updateDoc(memRef, {
          status: 'approved',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(memRef, {
          familyId: FAMILY_ID,
          fullName: req.fullName,
          initials: getInitials(req.fullName),
          avatarColor: AVATAR_PALETTE[Math.abs(req.fullName.length) % AVATAR_PALETTE.length],
          coverUrl: ASSETS.coverGarden,
          generation: 3,
          branch: appConfig.defaultBranch || appConfig.branches[0] || 'الفرع الرئيسي - القاهرة',
          relationLabel: req.relationToFamily,
          city: 'القاهرة',
          bio: 'فرد معتمد في شبكة عائلة جويلي.',
          birthday: '',
          role: 'member',
          status: 'approved',
          isSeeded: false,
          isOnline: false,
          hasWhatsapp: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAuditAction(currentMember, 'قبول طلب انضمام', 'join_requests', req.id, req.fullName);
      onNotify(`تم قبول عضوية ${req.fullName}.`);
      await loadAdminData();
      await onRefreshAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `join_requests/${req.id}`);
    }
  }

  async function handleApprovePendingMember(member: Member) {
    if (!isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'members', member.id), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      const reqRef = doc(db, 'join_requests', `req-${member.id}`);
      const reqSnap = await getDoc(reqRef);
      if (reqSnap.exists()) {
        await updateDoc(reqRef, {
          status: 'approved',
          updatedAt: serverTimestamp(),
        });
      }
      await logAuditAction(currentMember, 'اعتماد عضو جديد', 'members', member.id, member.fullName);
      onNotify(`تم اعتماد وتفعيل حساب ${member.fullName}.`);
      await onRefreshAll();
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    }
  }

  async function handleRejectRequest(req: JoinRequest) {
    try {
      await updateDoc(doc(db, 'join_requests', req.id), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(currentMember, 'رفض طلب انضمام', 'join_requests', req.id, req.fullName);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `join_requests/${req.id}`);
    }
  }

  async function handleRoleChange(member: Member, newRole: UserRole) {
    if (!isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'members', member.id), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        currentMember,
        'تغيير دور عضو',
        'members',
        member.id,
        `${member.fullName} → ${getRoleLabel(newRole, appConfig)}`
      );
      onNotify(`تم تحديث دور ${member.fullName}.`);
      await onRefreshAll();
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    }
  }

  async function handleToggleSuspend(member: Member) {
    if (!isSuperAdmin) return;
    const nextStatus = member.status === 'suspended' ? 'approved' : 'suspended';
    try {
      await updateDoc(doc(db, 'members', member.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        currentMember,
        nextStatus === 'suspended' ? 'تعليق عضوية' : 'استعادة عضوية',
        'members',
        member.id,
        member.fullName
      );
      onNotify(nextStatus === 'suspended' ? `تم تعليق ${member.fullName}.` : `تمت استعادة ${member.fullName}.`);
      await onRefreshAll();
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.id}`);
    }
  }

  async function handleMergeDuplicates() {
    if (!isSuperAdmin || !mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return;
    try {
      const affected = relationships.filter(
        (r) => r.fromMemberId === mergeSourceId || r.toMemberId === mergeSourceId
      );
      for (const rel of affected) {
        await updateDoc(doc(db, 'family_relationships', rel.id), {
          fromMemberId: rel.fromMemberId === mergeSourceId ? mergeTargetId : rel.fromMemberId,
          toMemberId: rel.toMemberId === mergeSourceId ? mergeTargetId : rel.toMemberId,
        });
      }
      await deleteDoc(doc(db, 'members', mergeSourceId));
      await logAuditAction(currentMember, 'دمج عضو مكرر في الشجرة', 'members', mergeSourceId, `→ ${mergeTargetId}`);
      setMergeSourceId('');
      setMergeTargetId('');
      onNotify('تم دمج العضو المكرر ونقل صلات الشجرة بنجاح.');
      await onRefreshAll();
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `members/${mergeSourceId}`);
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
        branch: newBranch || '',
        expiresAt: newExpiry || '',
        createdBy: currentMember.id,
        maxUses: Math.max(1, Math.min(500, Number(newMaxUses) || 5)),
        usesCount: 0,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(currentMember, 'توليد كود دعوة', 'invite_codes', code, `${newBranch} · حد ${newMaxUses}`);
      setNewLabel('');
      setNewExpiry('');
      onNotify(`تم توليد الكود: ${code}`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `invite_codes/${code}`);
    }
  }

  async function handleToggleInvite(inv: InviteCode) {
    await updateDoc(doc(db, 'invite_codes', inv.id), {
      active: !inv.active,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction(currentMember, inv.active ? 'إيقاف كود دعوة' : 'تفعيل كود دعوة', 'invite_codes', inv.id);
    await loadAdminData();
  }

  async function handleReportAction(rep: ContentReport, status: 'resolved' | 'dismissed') {
    await updateDoc(doc(db, 'reports', rep.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction(currentMember, status === 'resolved' ? 'معالجة بلاغ' : 'رفض بلاغ', 'reports', rep.id);
    await loadAdminData();
  }

  async function handlePostMod(p: Post, action: 'pin' | 'hide' | 'delete') {
    if (action === 'delete') {
      await deleteDoc(doc(db, 'posts', p.id));
    } else if (action === 'pin') {
      await updateDoc(doc(db, 'posts', p.id), { pinned: !p.pinned, updatedAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'posts', p.id), { hidden: !p.hidden, updatedAt: serverTimestamp() });
    }
    await logAuditAction(currentMember, `إجراء إشرافي: ${action}`, 'posts', p.id, p.authorName);
    await onRefreshAll();
    await loadAdminData();
  }

  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const activeMembersCount = members.filter((m) => m.status !== 'suspended').length;
  const suspendedCount = members.filter((m) => m.status === 'suspended').length;
  const totalInviteUses = invites.reduce((acc, inv) => acc + (inv.usesCount || 0), 0);
  const mediaPostsCount = posts.filter((p) => Boolean(p.imageUrl)).length;
  const estStorageMb = +(mediaPostsCount * 0.45).toFixed(1);
  const openReports = reports.filter((r) => r.status === 'open');

  const tabs: { id: AdminTab; label: string; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'نظرة عامة' },
    { id: 'members', label: `الأعضاء (${members.length})` },
    { id: 'invites', label: 'أكواد الدعوة' },
    { id: 'moderation', label: `الإشراف (${openReports.length})` },
    { id: 'config', label: 'الإعدادات والحقول', adminOnly: true },
    { id: 'studio', label: 'استوديو التوسعة', adminOnly: true },
    { id: 'audit', label: 'سجل النشاط' },
    { id: 'backup', label: 'نسخ احتياطي', adminOnly: true },
    { id: 'changelog', label: 'سجل التغييرات', adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isSuperAdmin);

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
              <span>مركز تحكم عائلة جويلي</span>
            </h1>
            <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1">
              دورك الحالي: {getRoleLabel(currentMember.role, appConfig)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#F0F2F5] dark:border-[#223042] pt-3">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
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

      {loading && tab !== 'config' && tab !== 'studio' && tab !== 'backup' && tab !== 'changelog' ? (
        <p className="text-xs text-center text-[#5A6778] py-8">جاري تحميل بيانات الإدارة...</p>
      ) : tab === 'overview' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'الأعضاء النشطون', val: `${activeMembersCount}`, sub: `${suspendedCount} موقوف` },
            { label: 'طلبات الانضمام المعلقة', val: `${pendingRequests.length}`, sub: `${requests.length} إجمالي` },
            { label: 'إجمالي المنشورات', val: `${posts.length}`, sub: `${openReports.length} بلاغ مفتوح` },
            { label: 'استخدام التخزين التقديري', val: `${estStorageMb} MB`, sub: `من ${appConfig.storageLimitMb} MB · ${totalInviteUses} دعوة` },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5"
            >
              <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">{kpi.label}</p>
              <p className="text-2xl font-bold text-[#1B2D45] dark:text-white mt-1.5 tabular-nums">
                {kpi.val}
              </p>
              <p className="text-[11px] text-[#6B7A8D] dark:text-[#8E9EB3] mt-1 tabular-nums">{kpi.sub}</p>
            </div>
          ))}
        </div>
      ) : tab === 'members' ? (
        <div className="space-y-4">
          {pendingRequests.length > 0 && (
            <section className="bg-white dark:bg-[#151E2B] border border-[#EED79C] dark:border-[#5C4920] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
              <div className="p-4 text-xs font-bold text-[#8A6115] dark:text-[#DEB05B]">
                طلبات الانضمام المعلقة ({pendingRequests.length})
              </div>
              {pendingRequests.map((r) => (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#1B2D45] dark:text-white">{r.fullName}</p>
                    <p className="text-xs text-[#5A6778]">{r.relationToFamily} · {r.email}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => handleApproveRequest(r)} className="px-3 py-1.5 rounded-xl bg-[#1E634B] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                      <CheckCircle2 className="w-3.5 h-3.5" /> قبول
                    </button>
                    <button type="button" onClick={() => handleRejectRequest(r)} className="px-3 py-1.5 rounded-xl border border-[#F2C6C6] text-[#9B2C2C] text-xs font-semibold flex items-center gap-1 cursor-pointer">
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
            {members.map((m) => (
              <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar initials={m.initials} color={m.avatarColor} src={m.avatarUrl} name={m.fullName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1B2D45] dark:text-white truncate">
                      {m.fullName}
                    </p>
                    <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
                      {m.branch} · الجيل {m.generation} ·{' '}
                      {m.status === 'suspended'
                        ? 'موقوف'
                        : m.status === 'pending'
                          ? 'قيد المراجعة'
                          : 'معتمد'}
                    </p>
                  </div>
                </div>

                {isSuperAdmin && m.id !== currentMember.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    {m.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleApprovePendingMember(m)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#1E634B] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>اعتماد</span>
                      </button>
                    )}
                    <select
                      value={m.role === 'admin' ? 'super_admin' : m.role}
                      onChange={(e) => handleRoleChange(m, e.target.value as UserRole)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
                    >
                      <option value="member">{getRoleLabel('member', appConfig)}</option>
                      <option value="moderator">{getRoleLabel('moderator', appConfig)}</option>
                      <option value="branch_admin">{getRoleLabel('branch_admin', appConfig)}</option>
                      <option value="super_admin">{getRoleLabel('super_admin', appConfig)}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(m)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] text-xs flex items-center gap-1 cursor-pointer"
                    >
                      {m.status === 'suspended' ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 text-[#1E634B]" />
                          <span>استعادة</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5 text-[#9B2C2C]" />
                          <span>تعليق</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>

          {isSuperAdmin && (
            <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
                <Merge className="w-4 h-4 text-[#0F5C6E]" />
                <span>دمج عضوين مكررين في شجرة العيلة</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select value={mergeSourceId} onChange={(e) => setMergeSourceId(e.target.value)} className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs">
                  <option value="">العضو المكرر (سيُحذف)...</option>
                  {members.filter((m) => m.id !== currentMember.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName}</option>
                  ))}
                </select>
                <select value={mergeTargetId} onChange={(e) => setMergeTargetId(e.target.value)} className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs">
                  <option value="">العضو الأساسي (الباقي)...</option>
                  {members.filter((m) => m.id !== mergeSourceId).map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName}</option>
                  ))}
                </select>
                <button type="button" onClick={handleMergeDuplicates} className="px-4 py-2 rounded-xl bg-[#9B2C2C] text-white text-xs font-semibold cursor-pointer">
                  تنفيذ الدمج ونقل الصلات
                </button>
              </div>
            </section>
          )}
        </div>
      ) : tab === 'invites' ? (
        <div className="space-y-4">
          <form onSubmit={handleCreateInvite} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">وصف الكود</label>
              <input type="text" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="مثال: فرع الإسكندرية" className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">الفرع</label>
              <select value={newBranch} onChange={(e) => setNewBranch(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs">
                {appConfig.branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">تاريخ الانتهاء</label>
              <input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} dir="ltr" className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
            </div>
            <div className="flex gap-2">
              <input type="number" min={1} max={500} value={newMaxUses} onChange={(e) => setNewMaxUses(Number(e.target.value))} className="w-16 px-2 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs tabular-nums" />
              <button type="submit" className="flex-1 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> توليد
              </button>
            </div>
          </form>

          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
            {invites.map((inv) => (
              <div key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <KeyRound className="w-4 h-4 text-[#B38230]" />
                  <div>
                    <p className="text-sm font-bold font-mono text-[#1B2D45] dark:text-white" dir="ltr">{inv.code}</p>
                    <p className="text-xs text-[#5A6778] tabular-nums">
                      {inv.label || 'دعوة'} · {inv.branch || 'عام'} · {inv.usesCount}/{inv.maxUses}
                      {inv.expiresAt ? ` · ينتهي ${inv.expiresAt}` : ''} · {inv.active ? 'نشط' : 'موقوف'}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inv.code);
                      onNotify(`تم نسخ ${inv.code}`);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> نسخ
                  </button>
                  <button type="button" onClick={() => handleToggleInvite(inv)} className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] text-xs cursor-pointer">
                    {inv.active ? 'إلغاء' : 'تفعيل'}
                  </button>
                </div>
              </div>
            ))}
          </section>
        </div>
      ) : tab === 'moderation' ? (
        <div className="space-y-4">
          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
            <div className="p-4 text-sm font-bold text-[#1B2D45] dark:text-white">
              قائمة البلاغات ({openReports.length} مفتوح)
            </div>
            {reports.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#6B7A8D]">لا توجد بلاغات حالياً.</p>
            ) : (
              reports.map((rep) => (
                <div key={rep.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#1B2D45] dark:text-white">{rep.reason}</p>
                    <p className="text-[#5A6778] mt-0.5">{rep.targetExcerpt}</p>
                    <p className="text-[#7A889B] mt-0.5">بلاغ من {rep.reporterName} · {rep.status}</p>
                  </div>
                  {rep.status === 'open' && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => handleReportAction(rep, 'resolved')} className="px-3 py-1.5 rounded-lg bg-[#1E634B] text-white cursor-pointer">تم الحل</button>
                      <button type="button" onClick={() => handleReportAction(rep, 'dismissed')} className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] cursor-pointer">تجاهل</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
            <div className="p-4 text-sm font-bold text-[#1B2D45] dark:text-white">إدارة المنشورات</div>
            {posts.map((p) => (
              <div key={p.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[#1B2D45] dark:text-white">
                    {p.authorName} {p.pinned ? '· مثبّت' : ''} {p.hidden ? '· مخفي' : ''}
                  </p>
                  <p className="text-[#5A6778] mt-0.5 line-clamp-2">{p.content}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => handlePostMod(p, 'pin')} className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] cursor-pointer" aria-label="تثبيت">
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => handlePostMod(p, 'hide')} className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] cursor-pointer" aria-label="إخفاء">
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => handlePostMod(p, 'delete')} className="p-1.5 rounded-lg text-[#9B2C2C] hover:bg-[#FDF2F2] cursor-pointer" aria-label="حذف">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        </div>
      ) : tab === 'config' && isSuperAdmin ? (
        <AdminConfigPanel
          appConfig={appConfig}
          currentMember={currentMember}
          fieldDefinitions={fieldDefinitions}
          onRefreshConfig={onRefreshConfig}
          onRefreshFields={onRefreshFields}
          onNotify={onNotify}
        />
      ) : tab === 'studio' && isSuperAdmin ? (
        <ExtensionStudioPanel currentMember={currentMember} onNotify={onNotify} />
      ) : tab === 'audit' ? (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {auditLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#6B7A8D]">لا توجد إجراءات إدارية مسجلة بعد.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#1B2D45] dark:text-white">{log.actorName}</span>
                  <span className="mx-1.5 text-[#6B7A8D]">·</span>
                  <span>{log.action}</span>
                  {log.details && <span className="text-[#5A6778]"> ({log.details})</span>}
                </div>
                <span className="text-[11px] text-[#7A889B] tabular-nums">
                  {formatRelativeArabic(log.createdAt?.toDate?.())}
                </span>
              </div>
            ))
          )}
        </section>
      ) : tab === 'backup' && isSuperAdmin ? (
        <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            النسخ الاحتياطي والتصدير (JSON / CSV)
          </h2>
          <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC]">
            قم بتنزيل نسخة محلية كاملة أو جداول منفصلة من بيانات العيلة في أي وقت.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                downloadJsonFile('gweily-full-backup.json', {
                  exportedAt: new Date().toISOString(),
                  appConfig,
                  members,
                  posts,
                  relationships,
                  events,
                });
                logAuditAction(currentMember, 'تصدير نسخة JSON كاملة', 'backup', 'all');
                onNotify('تم تنزيل النسخة الاحتياطية JSON.');
              }}
              className="px-4 py-3 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> نسخة كاملة (JSON)
            </button>
            <button
              type="button"
              onClick={() => downloadCsvFile('gweily-members.csv', members.map((m) => ({ id: m.id, fullName: m.fullName, branch: m.branch, generation: m.generation, role: m.role, status: m.status || 'approved', city: m.city || '' })))}
              className="px-4 py-3 rounded-xl border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> الأعضاء (CSV)
            </button>
            <button
              type="button"
              onClick={() => downloadCsvFile('gweily-posts.csv', posts.map((p) => ({ id: p.id, author: p.authorName, content: p.content, reactions: p.reactionCount, comments: p.commentCount })))}
              className="px-4 py-3 rounded-xl border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> المنشورات (CSV)
            </button>
            <button
              type="button"
              onClick={() => downloadCsvFile('gweily-tree.csv', relationships.map((r) => ({ id: r.id, from: r.fromMemberId, to: r.toMemberId, type: r.type })))}
              className="px-4 py-3 rounded-xl border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> شجرة العيلة (CSV)
            </button>
            <button
              type="button"
              onClick={() => downloadCsvFile('gweily-events.csv', events.map((e) => ({ id: e.id, title: e.title, date: e.eventDate, location: e.location, going: e.goingCount })))}
              className="px-4 py-3 rounded-xl border border-[#DCE1E8] dark:border-[#243245] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> المناسبات (CSV)
            </button>
          </div>
        </section>
      ) : tab === 'changelog' && isSuperAdmin ? (
        <ChangelogPanel currentMember={currentMember} onNotify={onNotify} />
      ) : null}
    </div>
  );
}
