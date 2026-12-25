import { useEffect, useState, type FormEvent } from 'react';
import {
  addDoc,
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
  ClipboardPlus,
  Eye,
  EyeOff,
  History,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { FAMILY_ID } from '../lib/assets';
import { logAuditAction } from '../lib/audit';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ROLE_LABELS,
  type AppConfig,
  type ChangelogEntry,
  type CustomModule,
  type CustomModuleField,
  type FieldDefinition,
  type Member,
  type ReactionType,
  type UserRole,
} from '../types/gweily';

interface ConfigPanelProps {
  appConfig: AppConfig;
  currentMember: Member;
  fieldDefinitions: FieldDefinition[];
  onRefreshConfig: () => Promise<void>;
  onRefreshFields: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function AdminConfigPanel({
  appConfig,
  currentMember,
  fieldDefinitions,
  onRefreshConfig,
  onRefreshFields,
  onNotify,
}: ConfigPanelProps) {
  const [draft, setDraft] = useState<AppConfig>(appConfig);
  const [newBranch, setNewBranch] = useState('');
  const [newGenLabel, setNewGenLabel] = useState('');
  const [saving, setSaving] = useState(false);

  // New custom profile field state
  const [fieldKey, setFieldKey] = useState('');
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldDefinition['fieldType']>('text');
  const [fieldOptions, setFieldOptions] = useState('');

  useEffect(() => {
    setDraft(appConfig);
  }, [appConfig]);

  async function saveConfig() {
    setSaving(true);
    try {
      await setDoc(doc(db, 'app_config', 'main'), {
        familyId: FAMILY_ID,
        familyTitle: draft.familyTitle.trim().slice(0, 60) || 'جويلي',
        branches: draft.branches.slice(0, 60),
        generationLabels: draft.generationLabels.slice(0, 10),
        activeReactions: draft.activeReactions.length ? draft.activeReactions : ['like'],
        reactionLabels: draft.reactionLabels,
        roleLabels: {
          ...ROLE_LABELS,
          ...(draft.roleLabels || {}),
          admin: (draft.roleLabels?.super_admin ?? draft.roleLabels?.admin ?? ROLE_LABELS.super_admin).trim().slice(0, 60) || ROLE_LABELS.super_admin,
          super_admin: (draft.roleLabels?.super_admin ?? ROLE_LABELS.super_admin).trim().slice(0, 60) || ROLE_LABELS.super_admin,
          branch_admin: (draft.roleLabels?.branch_admin ?? ROLE_LABELS.branch_admin).trim().slice(0, 60) || ROLE_LABELS.branch_admin,
          moderator: (draft.roleLabels?.moderator ?? ROLE_LABELS.moderator).trim().slice(0, 60) || ROLE_LABELS.moderator,
          member: (draft.roleLabels?.member ?? ROLE_LABELS.member).trim().slice(0, 60) || ROLE_LABELS.member,
        },
        features: draft.features,
        announcement: draft.announcement,
        navItems: draft.navItems,
        storageLimitMb: Number(draft.storageLimitMb) || 500,
        openSignup: draft.openSignup !== false,
        autoApproveNewUsers: Boolean(draft.autoApproveNewUsers),
        defaultBranch: (draft.defaultBranch || draft.branches[0] || 'الفرع الرئيسي - القاهرة').slice(0, 80),
        updatedBy: currentMember.id,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(currentMember, 'تحديث إعدادات التطبيق الديناميكية', 'app_config', 'main');
      onNotify('تم حفظ الإعدادات وتطبيقها فوراً على كل أفراد العيلة.');
      await onRefreshConfig();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_config/main');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddField(e: FormEvent) {
    e.preventDefault();
    const safeKey = fieldKey.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (!safeKey || !fieldLabel.trim()) return;
    try {
      await addDoc(collection(db, 'field_definitions'), {
        familyId: FAMILY_ID,
        key: safeKey,
        label: fieldLabel.trim().slice(0, 100),
        fieldType,
        options:
          fieldType === 'select'
            ? fieldOptions.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20)
            : [],
        visible: true,
        required: false,
        order: fieldDefinitions.length,
        createdBy: currentMember.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(currentMember, 'إضافة حقل ملف شخصي ديناميكي', 'field_definitions', safeKey, fieldLabel);
      setFieldKey('');
      setFieldLabel('');
      setFieldOptions('');
      onNotify('تمت إضافة الحقل الجديد إلى صفحات الأعضاء.');
      await onRefreshFields();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'field_definitions');
    }
  }

  async function toggleFieldVisible(f: FieldDefinition) {
    try {
      await updateDoc(doc(db, 'field_definitions', f.id), {
        visible: !f.visible,
        updatedAt: serverTimestamp(),
      });
      await onRefreshFields();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `field_definitions/${f.id}`);
    }
  }

  async function deleteField(f: FieldDefinition) {
    try {
      await deleteDoc(doc(db, 'field_definitions', f.id));
      await logAuditAction(currentMember, 'حذف حقل ملف شخصي', 'field_definitions', f.id, f.label);
      await onRefreshFields();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `field_definitions/${f.id}`);
    }
  }

  const allReactionKeys: ReactionType[] = ['like', 'love', 'haha', 'support', 'congrats'];

  return (
    <div className="space-y-5">
      {/* Banner & Title */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            الهوية وشريط الإعلانات المباشر
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={saveConfig}
            className="px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ ونشر الإعدادات'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">اسم العيلة / العنوان</label>
            <input
              type="text"
              value={draft.familyTitle}
              onChange={(e) => setDraft({ ...draft, familyTitle: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">سقف التخزين (ميجابايت)</label>
            <input
              type="number"
              min={50}
              max={50000}
              value={draft.storageLimitMb}
              onChange={(e) => setDraft({ ...draft, storageLimitMb: Number(e.target.value) })}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs tabular-nums"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F8F9FB] dark:bg-[#0D131C] space-y-2.5">
          <p className="text-xs font-bold text-[#1B2D45] dark:text-white">
            تعديل مسميات الأدوار والصفات (مثل: كبير العيلة)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { key: 'super_admin' as UserRole, label: 'مسمى المدير العام' },
                { key: 'branch_admin' as UserRole, label: 'مسمى مدير الفرع' },
                { key: 'moderator' as UserRole, label: 'مسمى مشرف المحتوى' },
                { key: 'member' as UserRole, label: 'مسمى العضو العادي' },
              ]
            ).map((roleItem) => (
              <div key={roleItem.key}>
                <label className="block text-[11px] font-semibold text-[#5A6778] dark:text-[#9AA8BC] mb-1">
                  {roleItem.label}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.roleLabels?.[roleItem.key] ?? ROLE_LABELS[roleItem.key]}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft({
                      ...draft,
                      roleLabels: {
                        ...ROLE_LABELS,
                        ...(draft.roleLabels || {}),
                        [roleItem.key]: value,
                        ...(roleItem.key === 'super_admin' ? { admin: value } : {}),
                      },
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F8F9FB] dark:bg-[#0D131C] space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={draft.announcement.enabled}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  announcement: { ...draft.announcement, enabled: e.target.checked },
                })
              }
            />
            <span>إظهار شريط إعلان عائلي في أعلى الصفحة</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={draft.announcement.text}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  announcement: { ...draft.announcement, text: e.target.value },
                })
              }
              placeholder="مثال: موعد لمة العيلة القادمة يوم الجمعة الساعة 7 مساءً"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
            />
            <select
              value={draft.announcement.tone}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  announcement: {
                    ...draft.announcement,
                    tone: e.target.value as 'info' | 'gold' | 'success',
                  },
                })
              }
              className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
            >
              <option value="gold">ذهبي دافئ</option>
              <option value="info">أزرق هادئ</option>
              <option value="success">أخضر مناسبة</option>
            </select>
          </div>
        </div>
      </section>

      {/* Registration Policy */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white">
              سياسة التسجيل والانضمام بالرابط
            </h2>
            <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC] mt-0.5">
              تحكم في حالة الحسابات الجديدة التي تسجل عبر البريد الإلكتروني أو جوجل بدون كود دعوة.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 text-xs p-3 rounded-xl bg-[#F8F9FB] dark:bg-[#0D131C] cursor-pointer">
              <span className="font-medium text-[#1B2D45] dark:text-white">
                السماح بإنشاء حسابات جديدة لكل من يملك الرابط
              </span>
              <input
                type="checkbox"
                checked={draft.openSignup !== false}
                onChange={(e) => setDraft({ ...draft, openSignup: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs p-3 rounded-xl bg-[#F8F9FB] dark:bg-[#0D131C] cursor-pointer">
              <div>
                <p className="font-medium text-[#1B2D45] dark:text-white">
                  تفعيل الأعضاء الجدد تلقائياً (Approved)
                </p>
                <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC]">
                  عند الإيقاف، تدخل الحسابات الجديدة بحالة قيد المراجعة حتى يعتمدها المدير.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(draft.autoApproveNewUsers)}
                onChange={(e) => setDraft({ ...draft, autoApproveNewUsers: e.target.checked })}
              />
            </label>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#1B2D45] dark:text-white">
              الفرع الافتراضي للمسجلين الجدد
            </label>
            <select
              value={draft.defaultBranch || draft.branches[0] || ''}
              onChange={(e) => setDraft({ ...draft, defaultBranch: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            >
              {(draft.branches.length > 0 ? draft.branches : ['الفرع الرئيسي - القاهرة']).map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Feature Flags & Nav Items */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            تفعيل وإخفاء المزايا (Feature Flags)
          </h3>
          {(
            [
              { key: 'tree', label: 'شجرة العيلة' },
              { key: 'albums', label: 'ألبومات الذكريات' },
              { key: 'events', label: 'المناسبات والأعياد' },
              { key: 'chat', label: 'الرسائل الخاصة' },
              { key: 'groupChat', label: 'الرسائل الجماعية (مجموعة العيلة)' },
              { key: 'invites', label: 'أكواد الدعوة' },
              { key: 'modules', label: 'الاستطلاعات والوحدات المخصصة' },
            ] as const
          ).map((item) => (
            <label key={item.key} className="flex items-center justify-between text-xs py-1 cursor-pointer">
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={draft.features[item.key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    features: { ...draft.features, [item.key]: e.target.checked },
                  })
                }
              />
            </label>
          ))}
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            تعديل أسماء عناصر القائمة الرئيسية
          </h3>
          {draft.navItems.map((nav, idx) => (
            <div key={nav.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={nav.visible}
                onChange={(e) => {
                  const next = [...draft.navItems];
                  next[idx] = { ...nav, visible: e.target.checked };
                  setDraft({ ...draft, navItems: next });
                }}
              />
              <input
                type="text"
                value={nav.label}
                onChange={(e) => {
                  const next = [...draft.navItems];
                  next[idx] = { ...nav, label: e.target.value };
                  setDraft({ ...draft, navItems: next });
                }}
                className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Branches, Generations & Reactions */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">فروع العيلة</h3>
          <div className="space-y-1.5">
            {draft.branches.map((b, i) => (
              <div key={b} className="flex items-center justify-between text-xs bg-[#F4F6F9] dark:bg-[#0D131C] px-3 py-1.5 rounded-lg">
                <span>{b}</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, branches: draft.branches.filter((_, idx) => idx !== i) })
                  }
                  className="text-[#9B2C2C] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newBranch}
              onChange={(e) => setNewBranch(e.target.value)}
              placeholder="فرع جديد..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!newBranch.trim()) return;
                setDraft({ ...draft, branches: [...draft.branches, newBranch.trim()] });
                setNewBranch('');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">أسماء الأجيال</h3>
          <div className="space-y-1.5">
            {draft.generationLabels.map((g, i) => (
              <input
                key={i}
                type="text"
                value={g}
                onChange={(e) => {
                  const next = [...draft.generationLabels];
                  next[i] = e.target.value;
                  setDraft({ ...draft, generationLabels: next });
                }}
                className="w-full px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
              />
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newGenLabel}
              onChange={(e) => setNewGenLabel(e.target.value)}
              placeholder="جيل إضافي..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!newGenLabel.trim()) return;
                setDraft({
                  ...draft,
                  generationLabels: [...draft.generationLabels, newGenLabel.trim()],
                });
                setNewGenLabel('');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">أنواع التفاعلات</h3>
          {allReactionKeys.map((rk) => (
            <div key={rk} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.activeReactions.includes(rk)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...new Set([...draft.activeReactions, rk])]
                    : draft.activeReactions.filter((k) => k !== rk);
                  setDraft({ ...draft, activeReactions: next.length ? next : ['like'] });
                }}
              />
              <input
                type="text"
                value={draft.reactionLabels[rk] || ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    reactionLabels: { ...draft.reactionLabels, [rk]: e.target.value },
                  })
                }
                className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Custom Profile Field Definitions */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white">
          حقول الملف الشخصي المخصصة (Dynamic Schema)
        </h3>
        <form onSubmit={handleAddField} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={fieldKey}
            onChange={(e) => setFieldKey(e.target.value)}
            placeholder="مفتاح إنجليزي (job_title)"
            dir="ltr"
            required
            className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          />
          <input
            type="text"
            value={fieldLabel}
            onChange={(e) => setFieldLabel(e.target.value)}
            placeholder="الاسم بالعربية (المهنة)"
            required
            className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          />
          <select
            value={fieldType}
            onChange={(e) => setFieldType(e.target.value as FieldDefinition['fieldType'])}
            className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          >
            <option value="text">نص قصير</option>
            <option value="textarea">نص طويل</option>
            <option value="date">تاريخ</option>
            <option value="number">رقم</option>
            <option value="select">قائمة خيارات</option>
          </select>
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer">
            إضافة حقل
          </button>
          {fieldType === 'select' && (
            <input
              type="text"
              value={fieldOptions}
              onChange={(e) => setFieldOptions(e.target.value)}
              placeholder="الخيارات مفصولة بفاصلة: طبيب, مهندس, معلم"
              className="sm:col-span-4 px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
          )}
        </form>

        <div className="divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {fieldDefinitions.length === 0 ? (
            <p className="py-4 text-xs text-[#6B7A8D] text-center">لا توجد حقول إضافية بعد.</p>
          ) : (
            fieldDefinitions.map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#1B2D45] dark:text-white">{f.label}</span>
                  <span className="text-[#6B7A8D] mx-2">·</span>
                  <span className="font-mono text-[#5A6778]">{f.key}</span>
                  <span className="text-[#6B7A8D] mx-2">·</span>
                  <span>{f.fieldType}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => toggleFieldVisible(f)} className="p-1.5 rounded-lg hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] cursor-pointer">
                    {f.visible ? <Eye className="w-3.5 h-3.5 text-[#1E634B]" /> : <EyeOff className="w-3.5 h-3.5 text-[#7A889B]" />}
                  </button>
                  <button type="button" onClick={() => deleteField(f)} className="p-1.5 rounded-lg text-[#9B2C2C] hover:bg-[#FDF2F2] dark:hover:bg-[#2F1A1E] cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

interface ExtensionStudioProps {
  currentMember: Member;
  onNotify: (msg: string) => void;
}

export function ExtensionStudioPanel({ currentMember, onNotify }: ExtensionStudioProps) {
  const [modules, setModules] = useState<CustomModule[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [moduleType, setModuleType] = useState<CustomModule['moduleType']>('poll');
  const [fields, setFields] = useState<CustomModuleField[]>([
    { id: 'q1', label: 'ما رأيك في موعد المصيف القادم؟', type: 'select', options: ['يوليو', 'أغسطس', 'سبتمبر'] },
  ]);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<CustomModuleField['type']>('text');
  const [newFieldOpts, setNewFieldOpts] = useState('');

  async function loadModules() {
    const snap = await getDocs(
      query(collection(db, 'custom_modules'), where('familyId', '==', FAMILY_ID), limit(40))
    );
    setModules(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomModule, 'id'>) })));
  }

  useEffect(() => {
    loadModules();
  }, []);

  function addBuilderField() {
    if (!newFieldLabel.trim()) return;
    setFields((prev) => [
      ...prev,
      {
        id: `f_${Date.now()}`,
        label: newFieldLabel.trim(),
        type: newFieldType,
        ...(newFieldType === 'select'
          ? { options: newFieldOpts.split(',').map((s) => s.trim()).filter(Boolean) }
          : {}),
      },
    ]);
    setNewFieldLabel('');
    setNewFieldOpts('');
  }

  async function handlePublishModule(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || fields.length === 0) return;
    try {
      await addDoc(collection(db, 'custom_modules'), {
        familyId: FAMILY_ID,
        title: title.trim().slice(0, 140),
        description: description.trim().slice(0, 400),
        moduleType,
        fields,
        active: true,
        createdBy: currentMember.id,
        createdByName: currentMember.fullName,
        responseCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(currentMember, 'إنشاء وحدة/استطلاع جديد', 'custom_modules', title);
      setTitle('');
      setDescription('');
      onNotify('تم نشر الاستطلاع/النموذج وأصبح ظاهراً للأعضاء فوراً.');
      await loadModules();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'custom_modules');
    }
  }

  async function toggleActive(m: CustomModule) {
    await updateDoc(doc(db, 'custom_modules', m.id), {
      active: !m.active,
      updatedAt: serverTimestamp(),
    });
    await loadModules();
  }

  async function removeModule(m: CustomModule) {
    await deleteDoc(doc(db, 'custom_modules', m.id));
    await logAuditAction(currentMember, 'حذف وحدة مخصصة', 'custom_modules', m.id, m.title);
    await loadModules();
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={handlePublishModule}
        className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-4"
      >
        <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
          <ClipboardPlus className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
          <span>استوديو التوسعة الذاتية (بناء استطلاع / نموذج بدون كود)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="عنوان الاستطلاع أو النموذج"
            className="sm:col-span-2 px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          />
          <select
            value={moduleType}
            onChange={(e) => setModuleType(e.target.value as CustomModule['moduleType'])}
            className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          >
            <option value="poll">تصويت سريع</option>
            <option value="survey">استبيان عائلي</option>
            <option value="profile_section">قسم إضافي</option>
          </select>
        </div>

        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="وصف اختياري..."
          className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
        />

        {/* Fields List */}
        <div className="space-y-2 p-3.5 rounded-xl bg-[#F4F6F9] dark:bg-[#0D131C]">
          <p className="text-[11px] font-semibold text-[#5A6778]">حقول النموذج ({fields.length})</p>
          {fields.map((f) => (
            <div key={f.id} className="flex items-center justify-between text-xs bg-white dark:bg-[#151E2B] px-3 py-2 rounded-lg">
              <span>{f.label} · {f.type} {f.options?.length ? `(${f.options.join(' / ')})` : ''}</span>
              <button
                type="button"
                onClick={() => setFields((prev) => prev.filter((item) => item.id !== f.id))}
                className="text-[#9B2C2C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
            <input
              type="text"
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
              placeholder="سؤال أو حقل جديد..."
              className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
            />
            <select
              value={newFieldType}
              onChange={(e) => setNewFieldType(e.target.value as CustomModuleField['type'])}
              className="px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
            >
              <option value="text">نص</option>
              <option value="textarea">فقرة</option>
              <option value="number">رقم</option>
              <option value="select">اختيارات</option>
            </select>
            <button type="button" onClick={addBuilderField} className="px-3 py-1.5 rounded-lg bg-[#1B2D45] dark:bg-[#243245] text-white text-xs cursor-pointer">
              + إضافة سؤال
            </button>
            {newFieldType === 'select' && (
              <input
                type="text"
                value={newFieldOpts}
                onChange={(e) => setNewFieldOpts(e.target.value)}
                placeholder="خيارات مفصولة بفاصلة: اختيار 1, اختيار 2"
                className="sm:col-span-4 px-3 py-1.5 rounded-lg border border-[#DCE1E8] dark:border-[#243245] bg-white dark:bg-[#151E2B] text-xs"
              />
            )}
          </div>
        </div>

        <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer">
          نشر الوحدة للأعضاء
        </button>
      </form>

      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
        {modules.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#6B7A8D]">لا توجد وحدات مخصصة منشورة بعد.</p>
        ) : (
          modules.map((m) => (
            <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-[#1B2D45] dark:text-white">{m.title}</p>
                <p className="text-[#5A6778] tabular-nums">
                  {m.moduleType} · {m.responseCount} إجابة · {m.active ? 'نشط' : 'موقوف'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => toggleActive(m)} className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#1E2A3A] cursor-pointer">
                  {m.active ? 'إيقاف' : 'تفعيل'}
                </button>
                <button type="button" onClick={() => removeModule(m)} className="p-1.5 rounded-lg text-[#9B2C2C] hover:bg-[#FDF2F2] cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

export function ChangelogPanel({ currentMember, onNotify }: ExtensionStudioProps) {
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ChangelogEntry['category']>('feature');
  const [status, setStatus] = useState<ChangelogEntry['status']>('done');
  const [notes, setNotes] = useState('');

  async function loadEntries() {
    const snap = await getDocs(
      query(collection(db, 'changelog_entries'), where('familyId', '==', FAMILY_ID), limit(40))
    );
    setEntries(
      snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChangelogEntry, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    );
  }

  useEffect(() => {
    loadEntries();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    await addDoc(collection(db, 'changelog_entries'), {
      familyId: FAMILY_ID,
      title: title.trim().slice(0, 160),
      category,
      status,
      notes: notes.trim().slice(0, 600),
      createdBy: currentMember.id,
      createdByName: currentMember.fullName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setTitle('');
    setNotes('');
    onNotify('تم تسجيل التحديث في سجل التغييرات.');
    await loadEntries();
  }

  const securityChecklist = [
    'التحقق من الهوية وحالة الاعتماد (status == approved) في جميع القراءات والكتابات.',
    'حصر تعديل app_config و field_definitions والأدوار بالمدير العام فقط.',
    'سجل audit_logs للقراءة والإضافة فقط (ممنوع التعديل أو الحذف).',
    'فصل بيانات البريد والهاتف داخل users_private.',
    'قواعد Storage للصور فقط وبحد أقصى 5 ميجابايت مع ضغط تلقائي في المتصفح.',
  ];

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-2.5">
        <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1E634B]" />
          <span>قائمة مراجعة قواعد الأمان (Firestore & Storage Rules)</span>
        </h2>
        <ul className="space-y-1.5 text-xs text-[#3C4A5B] dark:text-[#CBD5E1]">
          {securityChecklist.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#1E634B] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={handleAdd} className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
          <History className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
          <span>سجل المزايا وطلبات التطوير</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="عنوان التحديث أو الطلب..." className="sm:col-span-1 px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs" />
          <select value={category} onChange={(e) => setCategory(e.target.value as ChangelogEntry['category'])} className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs">
            <option value="feature">ميزة جديدة</option>
            <option value="security">أمان وقواعد</option>
            <option value="schema">قاعدة البيانات</option>
            <option value="ui">تصميم وواجهة</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as ChangelogEntry['status'])} className="px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs">
            <option value="done">مكتمل</option>
            <option value="planned">مخطط له</option>
            <option value="review">قيد المراجعة</option>
          </select>
        </div>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات أو وصف الأمر..." className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs resize-none" />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer">
          إضافة للسجل
        </button>
      </form>

      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl divide-y divide-[#F0F2F5] dark:divide-[#223042]">
        {entries.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#6B7A8D]">السجل فارغ حالياً.</p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[#1B2D45] dark:text-white">{entry.title}</p>
                <span className="text-[#5A6778]">
                  {entry.category} · {entry.status === 'done' ? 'مكتمل' : entry.status === 'planned' ? 'مخطط' : 'مراجعة'}
                </span>
              </div>
              {entry.notes && <p className="text-[#4F5D6E] dark:text-[#A3B1C6] mt-1">{entry.notes}</p>}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
