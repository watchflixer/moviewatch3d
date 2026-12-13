# AllFlix Firestore Security Specification

## 1. Data Invariants
1. User account documents (`/users/{userId}`) and all nested subcollections (`profiles`, `myList`, `progress`, `blocked`) may only be read or written by the authenticated owner whose `request.auth.uid == userId`.
2. Every document ID variable (`userId`, `profileId`, `movieId`, `blockedUserId`, `reportId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
3. Every string field enforces strict `.size()` bounds; enum fields (`avatarKey`, `language`) validate against an explicit allowlist.
4. Timestamps (`createdAt`, `updatedAt`, `addedAt`) must equal `request.time`. Immutable owner fields (`uid`, `ownerId`, `createdAt`) cannot be reassigned on update.
5. Moderation reports (`/reports/{reportId}`) can only be created by verified authenticated users with `reporterId == request.auth.uid`, and cannot be listed, read, modified, or deleted by regular users.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/user123`
2. Cross-user read of `/users/victimUid` by `attackerUid`
3. Cross-user write to `/users/victimUid/profiles/p1` with `ownerId: victimUid`
4. Shadow field injection (`isAdmin: true`) in `/users/user123`
5. Self-assigned privilege escalation (`role: 'admin'`) in `/users/user123/profiles/p1`
6. Oversized string DoS (`name` > 32 chars) in `/users/user123/profiles/p1`
7. Invalid document ID (`../etc/passwd`) in `/users/user123/myList/..%2Fetc`
8. Spoofed timestamp (`createdAt: '2020-01-01'`) instead of `request.time`
9. Mutating immutable `uid` on `/users/user123` update
10. Unverified email user attempting write to `/reports/r1`
11. Reading `/reports` collection as a non-admin user (`allow list` denied)
12. Spoofing `reporterId` as another user in `/reports/r1`
