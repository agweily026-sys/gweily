import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { MessageCircle, Send, Users } from 'lucide-react';
import { FAMILY_ID } from '../lib/assets';
import {
  db,
  formatRelativeArabic,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  broadcastFamilyNotifications,
  sendFamilyNotification,
} from '../lib/notifications';
import type { ChatMessage, ChatThread, Member } from '../types/gweily';
import { Avatar } from './Avatar';
import { EmojiPickerButton } from './EmojiPickerButton';

interface MessagesPageProps {
  currentMember: Member;
  members: Member[];
  initialDirectTarget?: Member | null;
  onClearInitialTarget?: () => void;
}

export function MessagesPage({
  currentMember,
  members,
  initialDirectTarget,
  onClearInitialTarget,
}: MessagesPageProps) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('family-group');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Listen to group thread + user's direct threads safely
  useEffect(() => {
    const groupQ = query(
      collection(db, 'chat_threads'),
      where('familyId', '==', FAMILY_ID),
      where('type', '==', 'group'),
      limit(10)
    );
    const directQ = query(
      collection(db, 'chat_threads'),
      where('familyId', '==', FAMILY_ID),
      where('participantIds', 'array-contains', currentMember.id),
      limit(25)
    );

    let groupList: ChatThread[] = [];
    let directList: ChatThread[] = [];

    const mergeAndSet = () => {
      const map = new Map<string, ChatThread>();
      for (const t of [...groupList, ...directList]) {
        map.set(t.id, t);
      }
      const merged = Array.from(map.values()).sort((a, b) => {
        if (a.type === 'group' && b.type !== 'group') return -1;
        if (b.type === 'group' && a.type !== 'group') return 1;
        const tA = a.updatedAt?.toMillis?.() || 0;
        const tB = b.updatedAt?.toMillis?.() || 0;
        return tB - tA;
      });
      setThreads(merged);
    };

    const unsubGroup = onSnapshot(
      groupQ,
      (snap) => {
        groupList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatThread, 'id'>),
        }));
        mergeAndSet();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chat_threads/group')
    );

    const unsubDirect = onSnapshot(
      directQ,
      (snap) => {
        directList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatThread, 'id'>),
        }));
        mergeAndSet();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chat_threads/direct')
    );

    return () => {
      unsubGroup();
      unsubDirect();
    };
  }, [currentMember.id]);

  // Open direct chat if navigated from profile or sidebar
  useEffect(() => {
    if (!initialDirectTarget) return;
    startDirectChat(initialDirectTarget);
    onClearInitialTarget?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDirectTarget?.id]);

  // Listen to messages inside active thread
  useEffect(() => {
    if (!activeThreadId) return;
    const msgQ = query(
      collection(db, 'chat_threads', activeThreadId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      msgQ,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessage, 'id'>),
          }))
        );
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `chat_threads/${activeThreadId}/messages`)
    );
    return unsub;
  }, [activeThreadId]);

  async function startDirectChat(target: Member) {
    if (target.id === currentMember.id) return;
    const sorted = [currentMember.id, target.id].sort();
    const threadId = `dm-${sorted[0].slice(0, 12)}-${sorted[1].slice(0, 12)}`;
    try {
      await setDoc(
        doc(db, 'chat_threads', threadId),
        {
          familyId: FAMILY_ID,
          type: 'direct',
          title: target.fullName,
          participantIds: sorted,
          lastMessageText: 'بدأت محادثة جديدة',
          lastSenderName: currentMember.fullName,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setActiveThreadId(threadId);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chat_threads/${threadId}`);
    }
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeThreadId) return;
    setSending(true);
    try {
      await addDoc(collection(db, 'chat_threads', activeThreadId, 'messages'), {
        threadId: activeThreadId,
        senderId: currentMember.id,
        senderName: currentMember.fullName,
        senderInitials: currentMember.initials,
        senderColor: currentMember.avatarColor,
        content: text.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chat_threads', activeThreadId), {
        lastMessageText: text.slice(0, 240),
        lastSenderName: currentMember.fullName,
        updatedAt: serverTimestamp(),
      });

      const currentThread = threads.find((t) => t.id === activeThreadId);
      if (currentThread?.type === 'direct' && currentThread.participantIds?.length) {
        const recipients = currentThread.participantIds.filter(
          (uid) => uid !== currentMember.id
        );
        for (const uid of recipients) {
          void sendFamilyNotification({
            recipientId: uid,
            actor: currentMember,
            type: 'message',
            title: `رسالة جديدة من ${currentMember.fullName}`,
            body: text.slice(0, 120),
            targetPage: 'messages',
          });
        }
      } else {
        const groupRecipients = members
          .filter((m) => m.id !== currentMember.id && m.status !== 'suspended' && !m.isSeeded)
          .map((m) => m.id);
        void broadcastFamilyNotifications({
          recipientIds: groupRecipients,
          actor: currentMember,
          type: 'message',
          title: 'رسالة جديدة في مجموعة العيلة',
          body: `${currentMember.fullName}: ${text.slice(0, 100)}`,
          targetPage: 'messages',
        });
      }

      setDraft('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chat_threads/${activeThreadId}/messages`);
    } finally {
      setSending(false);
    }
  }

  const activeThread = threads.find((t) => t.id === activeThreadId) || {
    id: 'family-group',
    familyId: FAMILY_ID as 'gweily',
    type: 'group' as const,
    title: 'مجموعة عائلة جويلي',
  };

  return (
    <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[580px]">
      {/* Thread list */}
      <div className="md:col-span-4 border-b md:border-b-0 md:border-l border-[#E4E7EC] dark:border-[#243245] flex flex-col">
        <div className="p-4 border-b border-[#E4E7EC] dark:border-[#243245]">
          <h1 className="text-base font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#0F5C6E] dark:text-[#DEB05B]" />
            <span>المحادثات</span>
          </h1>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#F0F2F5] dark:divide-[#223042]">
          {threads.map((t) => {
            const active = t.id === activeThreadId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveThreadId(t.id)}
                className={`w-full text-right p-3.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F5C6E]/8 dark:bg-[#DEB05B]/12'
                    : 'hover:bg-[#F6F8FA] dark:hover:bg-[#1C2736]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {t.type === 'group' ? (
                    <div className="w-10 h-10 rounded-full bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                  ) : (
                    <Avatar
                      initials={t.title.slice(0, 2)}
                      color="#0F5C6E"
                      src={
                        members.find(
                          (m) =>
                            m.id !== currentMember.id &&
                            (t.participantIds || []).includes(m.id)
                        )?.avatarUrl
                      }
                      name={t.title}
                      size="sm"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1B2D45] dark:text-white truncate">
                      {t.title}
                    </p>
                    <p className="text-[11px] text-[#6B7A8D] dark:text-[#9AA8BC] truncate mt-0.5">
                      {t.lastMessageText || 'ابدأ المحادثة الآن'}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}

          {/* Quick start direct chat list */}
          <div className="p-3">
            <p className="text-[11px] font-semibold text-[#6B7A8D] dark:text-[#9AA8BC] mb-2">
              محادثة خاصة مع فرد من العيلة
            </p>
            <div className="space-y-1">
              {members
                .filter((m) => m.id !== currentMember.id)
                .slice(0, 6)
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => startDirectChat(m)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] text-right cursor-pointer"
                  >
                    <Avatar initials={m.initials} color={m.avatarColor} src={m.avatarUrl} name={m.fullName} size="xs" />
                    <span className="text-xs text-[#2C3A4B] dark:text-[#E2E8F0] truncate">
                      {m.fullName}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Active chat stream */}
      <div className="md:col-span-8 flex flex-col">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#243245] flex items-center gap-3">
          {activeThread.type === 'group' ? (
            <div className="w-9 h-9 rounded-full bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          ) : (
            <Avatar
              initials={activeThread.title.slice(0, 2)}
              color="#0F5C6E"
              src={
                members.find(
                  (m) =>
                    m.id !== currentMember.id &&
                    (activeThread.participantIds || []).includes(m.id)
                )?.avatarUrl
              }
              name={activeThread.title}
              size="sm"
            />
          )}
          <div>
            <h2 className="text-sm font-bold text-[#1B2D45] dark:text-white">
              {activeThread.title}
            </h2>
            <p className="text-[11px] text-[#5A6778] dark:text-[#9AA8BC]">
              {activeThread.type === 'group' ? 'دردشة جماعية لجميع أفراد العيلة' : 'محادثة خاصة مباشرة'}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F8F9FB] dark:bg-[#0F1621] max-h-[420px]">
          {messages.length === 0 ? (
            <p className="text-xs text-center text-[#6B7A8D] dark:text-[#9AA8BC] py-12">
              لا توجد رسائل بعد. أرسل أول تحية!
            </p>
          ) : (
            messages.map((msg) => {
              const mine = msg.senderId === currentMember.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  {!mine && (
                    <Avatar
                      initials={msg.senderInitials}
                      color={msg.senderColor}
                      src={members.find((m) => m.id === msg.senderId)?.avatarUrl}
                      name={msg.senderName}
                      size="xs"
                    />
                  )}
                  <div
                    className={`max-w-[78%] rounded-2xl px-4 py-2.5 ${
                      mine
                        ? 'bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C]'
                        : 'bg-white dark:bg-[#1B2636] border border-[#E4E7EC] dark:border-[#263447] text-[#1F2D3D] dark:text-[#EDF2F7]'
                    }`}
                  >
                    {!mine && activeThread.type === 'group' && (
                      <p className="text-[10px] font-bold text-[#0F5C6E] dark:text-[#DEB05B] mb-0.5">
                        {msg.senderName}
                      </p>
                    )}
                    <p className="text-xs leading-relaxed whitespace-pre-line">{msg.content}</p>
                    <p
                      className={`text-[10px] mt-1 ${
                        mine ? 'text-white/70 dark:text-[#0D131C]/70' : 'text-[#7A889B]'
                      }`}
                    >
                      {formatRelativeArabic(msg.createdAt?.toDate?.())}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="p-4 border-t border-[#E4E7EC] dark:border-[#243245] flex items-center gap-2 bg-white dark:bg-[#151E2B]"
        >
          <EmojiPickerButton
            onSelect={(emoji) => setDraft((prev) => `${prev}${emoji}`)}
            align="right"
            placement="top"
          />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder="اكتب رسالتك هنا..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#0D131C] border border-transparent focus:border-[#0F5C6E] dark:focus:border-[#DEB05B] text-xs focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="إرسال الرسالة"
            className="px-4 py-2.5 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 rotate-180" />
            <span>إرسال</span>
          </button>
        </form>
      </div>
    </section>
  );
}
