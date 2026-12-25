# Security Specification — Gweily (جويلي)

## 1. Data Invariants
1. **Closed Family Network**: No unauthenticated reads or writes anywhere. Only approved family members (`members/{uid}` exists) or verified admins (`agweily026@gmail.com` with `email_verified == true` or `admins/{uid}` exists) can access family content.
2. **PII Isolation**: Raw email addresses and phone numbers live exclusively inside `users_private/{userId}` and are readable only by `userId` owner or admin.
3. **Zero Self-Assigned Roles**: A user redeeming an invite code can only create `members/{uid}` with `role: 'member'`. Only admins can assign `role: 'admin'` or create `admins/{uid}`.
4. **Master Gate on Subcollections**: Every comment, reaction, photo, RSVP, and message checks the parent document exists and caller is an active family member (and for direct chats, caller is a participant or admin).
5. **Immutable Ownership & Temporal Integrity**: `createdAt`, `authorId`, `ownerId`, and `requesterId` cannot be mutated after creation. All server timestamps strictly enforce `== request.time`.
6. **Strict List Enforcement**: Every `allow list` checks `resource.data` directly (e.g., `familyId == 'gweily'`, `recipientId == request.auth.uid`, or `requesterId == request.auth.uid`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: `members/attackerUid` created with `{ role: "admin", ... }` -> DENIED
2. **Unverified Admin Email Spoof**: Request with `email: "agweily026@gmail.com"`, `email_verified: false` -> DENIED
3. **Shadow Field Injection on Post**: `posts/p1` created with extra field `{ isPinned: true }` -> DENIED
4. **Author Impersonation on Comment**: `posts/p1/comments/c1` created with `authorId: "otherUid"` -> DENIED
5. **Cross-User PII Read**: Non-admin reading `users_private/victimUid` -> DENIED
6. **Invalid ID Poisoning**: `posts/` document created with 200-char ID or spaces -> DENIED
7. **Invite Code Bypass**: Creating `members/attackerUid` with nonexistent or inactive `inviteCodeUsed` -> DENIED
8. **Post Content Overflow**: Creating a post with `content` > 2000 characters -> DENIED
9. **Value Poisoning on Update**: Updating `events/e1` with `goingCount: "lots"` (non-number) -> DENIED
10. **Other User Notification Read**: Listing `notifications` where `recipientId != request.auth.uid` -> DENIED
11. **Direct Chat Intrusion**: Reading messages of a `direct` thread without being in `participantIds` -> DENIED
12. **Client Timestamp Forgery**: Creating a post with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED
