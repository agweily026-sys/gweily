import { useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CalendarDays, Clock, MapPin, Plus, Trash2, Users } from 'lucide-react';
import { ASSETS, FAMILY_ID } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { EventType, FamilyEvent, Member, RsvpStatus } from '../types/gweily';
import { SafeImage } from './Avatar';

interface EventsPageProps {
  events: FamilyEvent[];
  currentMember: Member;
  isAdmin: boolean;
  onRefreshEvents: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const TYPE_LABELS: Record<EventType, string> = {
  wedding: 'فرح / خطوبة',
  birthday: 'عيد ميلاد',
  reunion: 'لمة عائلية',
  gathering: 'لقاء عام',
};

const TYPE_COVERS: Record<EventType, string> = {
  wedding: ASSETS.weddingCelebration,
  birthday: ASSETS.coffeeMorning,
  reunion: ASSETS.heroGathering,
  gathering: ASSETS.coverGarden,
};

export function EventsPage({
  events,
  currentMember,
  isAdmin,
  onRefreshEvents,
  onNotify,
}: EventsPageProps) {
  const [filterType, setFilterType] = useState<'all' | EventType>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<EventType>('gathering');
  const [eventDate, setEventDate] = useState('2027-01-15');
  const [eventTime, setEventTime] = useState('19:00');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [myRsvps, setMyRsvps] = useState<Record<string, RsvpStatus>>({});

  const visibleEvents = [...events]
    .filter((ev) => filterType === 'all' || ev.eventType === filterType)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !location.trim()) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'events'), {
        familyId: FAMILY_ID,
        title: title.trim().slice(0, 140),
        description: description.trim().slice(0, 600),
        eventType,
        eventDate,
        eventTime,
        location: location.trim().slice(0, 160),
        coverUrl: TYPE_COVERS[eventType],
        createdBy: currentMember.id,
        createdByName: currentMember.fullName,
        goingCount: 1,
        maybeCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setLocation('');
      setDescription('');
      setShowCreate(false);
      onNotify('تمت إضافة المناسبة إلى تقويم العيلة.');
      await onRefreshEvents();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'events');
    } finally {
      setSaving(false);
    }
  }

  async function handleRsvp(event: FamilyEvent, status: RsvpStatus) {
    const rsvpRef = doc(db, 'events', event.id, 'rsvps', currentMember.id);
    const eventRef = doc(db, 'events', event.id);
    try {
      const prevSnap = await getDoc(rsvpRef);
      const prevStatus = prevSnap.exists() ? (prevSnap.data().status as RsvpStatus) : null;

      await setDoc(rsvpRef, {
        eventId: event.id,
        userId: currentMember.id,
        userName: currentMember.fullName,
        status,
        updatedAt: serverTimestamp(),
      });

      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (prevStatus !== status) {
        if (prevStatus === 'going') updates.goingCount = increment(-1);
        if (prevStatus === 'maybe') updates.maybeCount = increment(-1);
        if (status === 'going') updates.goingCount = increment(1);
        if (status === 'maybe') updates.maybeCount = increment(1);
        await updateDoc(eventRef, updates);
      }

      setMyRsvps((prev) => ({ ...prev, [event.id]: status }));
      onNotify('تم تسجيل ردك على الدعوة بنجاح.');
      await onRefreshEvents();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `events/${event.id}/rsvps`);
    }
  }

  async function handleDelete(ev: FamilyEvent) {
    try {
      await deleteDoc(doc(db, 'events', ev.id));
      onNotify('تم حذف المناسبة.');
      await onRefreshEvents();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${ev.id}`);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & filter */}
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
            <span>المناسبات والأعياد</span>
          </h1>
          <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1 tabular-nums">
            {events.length} مناسبات عائلية مسجلة
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="px-4 py-2 rounded-xl bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>مناسبة جديدة</span>
        </button>
      </section>

      {/* Interactive Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'الكل' },
            { id: 'reunion', label: 'لمة عائلية' },
            { id: 'wedding', label: 'أفراح' },
            { id: 'birthday', label: 'أعياد ميلاد' },
            { id: 'gathering', label: 'لقاءات' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filterType === tab.id
                ? 'bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                : 'bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] text-[#4F5D6E] dark:text-[#CBD5E1]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Create form */}
      {showCreate && (
        <form
          onSubmit={handleCreateEvent}
          className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white">
            إضافة مناسبة جديدة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان المناسبة"
              required
              className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as EventType)}
              className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            >
              <option value="gathering">لقاء عام</option>
              <option value="reunion">لمة عائلية</option>
              <option value="wedding">فرح / خطوبة</option>
              <option value="birthday">عيد ميلاد</option>
            </select>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              required
              dir="ltr"
              className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
            <input
              type="time"
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              dir="ltr"
              className="px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
            />
          </div>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="المكان (مثال: حديقة بيت الجد - مصر الجديدة)"
            required
            className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="تفاصيل المناسبة..."
            className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs resize-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs text-[#5A6778] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold cursor-pointer"
            >
              {saving ? 'جاري الحفظ...' : 'نشر المناسبة'}
            </button>
          </div>
        </form>
      )}

      {/* Events List */}
      <div className="space-y-4">
        {visibleEvents.length === 0 ? (
          <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-10 text-center text-xs text-[#5A6778] dark:text-[#9AA8BC]">
            لا توجد مناسبات في هذا التصنيف حالياً.
          </div>
        ) : (
          visibleEvents.map((ev) => {
            const currentRsvp = myRsvps[ev.id];
            return (
              <article
                key={ev.id}
                className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch"
              >
                <div className="md:col-span-4 relative min-h-[170px]">
                  <SafeImage
                    src={ev.coverUrl || TYPE_COVERS[ev.eventType]}
                    alt={ev.title}
                    className="w-full h-full object-cover"
                    aspectClass="h-full w-full"
                    zoomable
                  />
                </div>
                <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-[#0F5C6E] dark:text-[#DEB05B] mb-1">
                          {TYPE_LABELS[ev.eventType]} · نظمها {ev.createdByName}
                        </p>
                        <h2 className="text-lg font-bold text-[#1B2D45] dark:text-white">
                          {ev.title}
                        </h2>
                      </div>
                      {(isAdmin || ev.createdBy === currentMember.id) && (
                        <button
                          type="button"
                          onClick={() => handleDelete(ev)}
                          aria-label="حذف المناسبة"
                          className="p-2 text-[#7A889B] hover:text-[#9B2C2C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {ev.description && (
                      <p className="text-xs text-[#4F5D6E] dark:text-[#A3B1C6] mt-2 leading-relaxed">
                        {ev.description}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#5A6778] dark:text-[#9AA8BC] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="w-3.5 h-3.5" />
                        <span>{ev.eventDate}</span>
                      </span>
                      {ev.eventTime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{ev.eventTime}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{ev.location}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>{ev.goingCount} سأحضر · {ev.maybeCount} ربما</span>
                      </span>
                    </div>
                  </div>

                  {/* RSVP Actions */}
                  <div className="pt-3 border-t border-[#F0F2F5] dark:border-[#223042] flex flex-wrap items-center gap-2">
                    {(
                      [
                        { status: 'going', label: 'سأحضر' },
                        { status: 'maybe', label: 'ربما' },
                        { status: 'not_going', label: 'لن أتمكن' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.status}
                        type="button"
                        onClick={() => handleRsvp(ev, opt.status)}
                        className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          currentRsvp === opt.status
                            ? opt.status === 'going'
                              ? 'bg-[#1E634B] text-white'
                              : opt.status === 'maybe'
                                ? 'bg-[#B38230] text-white'
                                : 'bg-[#64748B] text-white'
                            : 'bg-[#F2F4F7] dark:bg-[#1E2A3A] text-[#3C4A5B] dark:text-[#CBD5E1] hover:bg-[#E4E8EE] dark:hover:bg-[#28384D]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
