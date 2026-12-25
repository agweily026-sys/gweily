import { useState, type FormEvent } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { GitFork, Heart, Link2, Plus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { FAMILY_ID } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { FamilyRelationship, Member } from '../types/gweily';
import { Avatar } from './Avatar';

interface FamilyTreePageProps {
  members: Member[];
  relationships: FamilyRelationship[];
  currentMember: Member;
  onOpenProfile: (memberId: string) => void;
  onRefreshTree: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function FamilyTreePage({
  members,
  relationships,
  currentMember,
  onOpenProfile,
  onRefreshTree,
  onNotify,
}: FamilyTreePageProps) {
  const [zoom, setZoom] = useState(1);
  const [showAddEdge, setShowAddEdge] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [edgeType, setEdgeType] = useState<'parent' | 'spouse'>('parent');
  const [saving, setSaving] = useState(false);

  const generations = [1, 2, 3, 4].map((gen) => ({
    gen,
    label:
      gen === 1
        ? 'الجيل الأول · الأجداد والمؤسسون'
        : gen === 2
          ? 'الجيل الثاني · الآباء والأعمام'
          : gen === 3
            ? 'الجيل الثالث · الأبناء والأحفاد'
            : 'الجيل الرابع',
    list: members.filter((m) => m.generation === gen),
  })).filter((g) => g.list.length > 0);

  const spousePairs = new Set<string>();
  relationships
    .filter((r) => r.type === 'spouse')
    .forEach((r) => {
      spousePairs.add(`${r.fromMemberId}|${r.toMemberId}`);
      spousePairs.add(`${r.toMemberId}|${r.fromMemberId}`);
    });

  function getParentNames(memberId: string): string {
    const parentIds = relationships
      .filter((r) => r.type === 'parent' && r.toMemberId === memberId)
      .map((r) => r.fromMemberId);
    if (parentIds.length === 0) return '';
    return parentIds
      .map((id) => members.find((m) => m.id === id)?.fullName.split(' ')[0])
      .filter(Boolean)
      .join(' و');
  }

  function getSpouseName(memberId: string): string {
    const rel = relationships.find(
      (r) =>
        r.type === 'spouse' &&
        (r.fromMemberId === memberId || r.toMemberId === memberId)
    );
    if (!rel) return '';
    const otherId = rel.fromMemberId === memberId ? rel.toMemberId : rel.fromMemberId;
    return members.find((m) => m.id === otherId)?.fullName.split(' ')[0] || '';
  }

  async function handleAddRelationship(e: FormEvent) {
    e.preventDefault();
    if (!fromId || !toId || fromId === toId) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'family_relationships'), {
        familyId: FAMILY_ID,
        fromMemberId: fromId,
        toMemberId: toId,
        type: edgeType,
        createdBy: currentMember.id,
        createdAt: serverTimestamp(),
      });
      setFromId('');
      setToId('');
      setShowAddEdge(false);
      onNotify('تم إضافة صلة القرابة في شجرة العيلة.');
      await onRefreshTree();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'family_relationships');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header toolbar */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
            <GitFork className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
            <span>شجرة عائلة جويلي</span>
          </h1>
          <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1 tabular-nums">
            {members.length} فرداً · {generations.length} أجيال · {relationships.length} صلات موثقة
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#F2F4F7] dark:bg-[#0D131C] rounded-xl p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.1).toFixed(2)))}
              aria-label="تصغير الشجرة"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white dark:hover:bg-[#1B2D45] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="إعادة الضبط"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white dark:hover:bg-[#1B2D45] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.25, +(z + 0.1).toFixed(2)))}
              aria-label="تكبير الشجرة"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white dark:hover:bg-[#1B2D45] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowAddEdge((v) => !v)}
            className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>ربط قرابة</span>
          </button>
        </div>
      </section>

      {showAddEdge && (
        <form
          onSubmit={handleAddRelationship}
          className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[#3C4A5B] dark:text-[#CBD5E1]">
              العضو الأول (الأب/الأم أو الزوج)
            </label>
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            >
              <option value="">اختر عضواً...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[#3C4A5B] dark:text-[#CBD5E1]">
              نوع العلاقة
            </label>
            <select
              value={edgeType}
              onChange={(e) => setEdgeType(e.target.value as 'parent' | 'spouse')}
              className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            >
              <option value="parent">أب / أم لـ</option>
              <option value="spouse">زوج / زوجة لـ</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[#3C4A5B] dark:text-[#CBD5E1]">
              العضو الثاني
            </label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            >
              <option value="">اختر عضواً...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName}</option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="py-2 px-4 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ الصلة'}
          </button>
        </form>
      )}

      {/* Visual Tree Canvas */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-6 overflow-x-auto">
        <div
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
          className="transition-transform duration-200 min-w-[600px] space-y-0"
        >
          {generations.map((tier, idx) => (
            <div key={tier.gen}>
              <div className="text-center mb-4">
                <p className="text-xs font-semibold text-[#5A6778] dark:text-[#9AA8BC]">
                  {tier.label}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-4">
                {tier.list.map((m) => {
                  const parentLabel = getParentNames(m.id);
                  const spouseLabel = getSpouseName(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpenProfile(m.id)}
                      className="w-52 bg-[#F8F9FB] dark:bg-[#101824] border border-[#DCE1E8] dark:border-[#263447] hover:border-[#0F5C6E] dark:hover:border-[#DEB05B] rounded-2xl p-4 text-center transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col items-center gap-2"
                    >
                      <Avatar
                        initials={m.initials}
                        color={m.avatarColor}
                        src={m.avatarUrl}
                        name={m.fullName}
                        size="md"
                      />
                      <div>
                        <p className="text-sm font-bold text-[#1B2D45] dark:text-white leading-snug">
                          {m.fullName}
                        </p>
                        <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC] mt-0.5">
                          {m.relationLabel || m.branch}
                          {m.birthYear ? ` · ${m.birthYear}` : ''}
                        </p>
                      </div>
                      {(parentLabel || spouseLabel) && (
                        <div className="w-full pt-2 mt-1 border-t border-[#E4E7EC] dark:border-[#223042] flex flex-col gap-0.5 text-[10px] text-[#6B7A8D] dark:text-[#8E9EB3]">
                          {spouseLabel && (
                            <span className="inline-flex items-center justify-center gap-1">
                              <Heart className="w-2.5 h-2.5 text-[#B53D4D]" />
                              <span>شريك: {spouseLabel}</span>
                            </span>
                          )}
                          {parentLabel && (
                            <span className="inline-flex items-center justify-center gap-1">
                              <Link2 className="w-2.5 h-2.5 text-[#0F5C6E] dark:text-[#5BC0D1]" />
                              <span>ابن/ابنة: {parentLabel}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Clean SVG branch connector to next generation */}
              {idx < generations.length - 1 && (
                <div className="flex justify-center py-3" aria-hidden="true">
                  <svg width="260" height="36" viewBox="0 0 260 36" fill="none">
                    <line x1="130" y1="0" x2="130" y2="18" stroke="currentColor" strokeWidth="1.5" className="text-[#CBD5E1] dark:text-[#334155]" />
                    <line x1="30" y1="18" x2="230" y2="18" stroke="currentColor" strokeWidth="1.5" className="text-[#CBD5E1] dark:text-[#334155]" />
                    <line x1="30" y1="18" x2="30" y2="36" stroke="currentColor" strokeWidth="1.5" className="text-[#CBD5E1] dark:text-[#334155]" />
                    <line x1="130" y1="18" x2="130" y2="36" stroke="currentColor" strokeWidth="1.5" className="text-[#CBD5E1] dark:text-[#334155]" />
                    <line x1="230" y1="18" x2="230" y2="36" stroke="currentColor" strokeWidth="1.5" className="text-[#CBD5E1] dark:text-[#334155]" />
                    <circle cx="130" cy="18" r="3" className="fill-[#B38230] dark:fill-[#DEB05B]" />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
