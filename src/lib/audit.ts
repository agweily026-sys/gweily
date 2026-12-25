import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { FAMILY_ID } from './assets';
import { db } from './firebase';
import type { Member } from '../types/gweily';

export async function logAuditAction(
  actor: Member,
  action: string,
  targetType: string,
  targetId: string,
  details?: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'audit_logs'), {
      familyId: FAMILY_ID,
      actorId: actor.id,
      actorName: actor.fullName.slice(0, 100),
      actorRole: actor.role,
      action: action.slice(0, 100),
      targetType: targetType.slice(0, 60),
      targetId: targetId.slice(0, 128),
      ...(details ? { details: details.slice(0, 400) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Keep audit logging non-blocking if transient, while surfacing console trace
    console.error('Audit log error:', err);
  }
}
