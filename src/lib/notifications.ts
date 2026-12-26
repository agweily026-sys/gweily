import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { FAMILY_ID } from './assets';
import { db } from './firebase';
import type { AppNotification, Member } from '../types/gweily';

interface NotifyPayload {
  recipientId: string;
  actor: Member;
  type: AppNotification['type'];
  title: string;
  body?: string;
  targetPage: AppNotification['targetPage'];
  targetId?: string;
  targetAction?: AppNotification['targetAction'];
}

export async function sendFamilyNotification({
  recipientId,
  actor,
  type,
  title,
  body,
  targetPage,
  targetId,
  targetAction,
}: NotifyPayload): Promise<void> {
  if (!recipientId || recipientId === actor.id) return;
  try {
    await addDoc(collection(db, 'notifications'), {
      familyId: FAMILY_ID,
      recipientId: recipientId.slice(0, 128),
      actorId: actor.id,
      actorName: actor.fullName.slice(0, 100),
      type,
      title: title.slice(0, 140),
      ...(body ? { body: body.slice(0, 300) } : {}),
      targetPage,
      ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
      ...(targetAction ? { targetAction } : {}),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking: never prevent post/comment/message from succeeding
    console.warn('Notification send skipped:', err);
  }
}

export async function broadcastFamilyNotifications({
  recipientIds,
  actor,
  type,
  title,
  body,
  targetPage,
  targetId,
  targetAction,
}: {
  recipientIds: string[];
  actor: Member;
  type: AppNotification['type'];
  title: string;
  body?: string;
  targetPage: AppNotification['targetPage'];
  targetId?: string;
  targetAction?: AppNotification['targetAction'];
}): Promise<void> {
  const uniqueIds = Array.from(
    new Set(recipientIds.filter((id) => Boolean(id) && id !== actor.id))
  ).slice(0, 40);
  if (uniqueIds.length === 0) return;

  try {
    const batch = writeBatch(db);
    const colRef = collection(db, 'notifications');
    const safeTitle = title.slice(0, 140);
    const safeBody = body ? body.slice(0, 300) : '';
    const safeTargetId = targetId ? targetId.slice(0, 128) : '';
    for (const recipientId of uniqueIds) {
      batch.set(doc(colRef), {
        familyId: FAMILY_ID,
        recipientId: recipientId.slice(0, 128),
        actorId: actor.id,
        actorName: actor.fullName.slice(0, 100),
        type,
        title: safeTitle,
        ...(safeBody ? { body: safeBody } : {}),
        targetPage,
        ...(safeTargetId ? { targetId: safeTargetId } : {}),
        ...(targetAction ? { targetAction } : {}),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    console.warn('Broadcast notification skipped:', err);
  }
}
