# Security Specification — Etapas E1 (v5/v6 160 Casas) & E2 (Clubes de Aventura)

## Etapa E1 — Login Google e Salvamento na Nuvem (v6 Grande Expedição + Transição v5)

### 1. Data Invariants (E1)
1. **Owner-Only Cloud Save**: A document at `/users/{userId}` can ONLY be read (`get`), created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`. Collection `list` and document `delete` are explicitly denied.
2. **PII Isolation**: Sensitive account metadata (`email`) is isolated in `/users/{userId}/private/account` and is readable/writable strictly by `request.auth.uid == userId`.
3. **Immutable Ownership & Server Timestamps**: `uid` and `createdAt` must match `request.auth.uid` and `request.time` on creation and cannot be modified afterward. `updatedAt` must always equal `request.time`.
4. **Strict Schema v5/v6 & Bounds (Coordinated Beta Transition)**:
   - Top-level `GameSaveData` stays strictly at 19 keys (`save.size() == 19`). Unknown/shadow keys are rejected (`hasOnly`).
   - `saveVersion` accepts `6` (Grande Expedição 160 casas) or `5` (legacy beta clients during coordinated rollout), and `saveData.version == saveVersion`.
   - For `v5`: `board.currentTile` and `board.previousTile` are bounded `1..40`.
   - For `v6`: `board.currentTile` and `board.previousTile` are bounded `1..160`, `board.routeVersion == 'expedition_160'`, `board.boardLength == 160`, `board.expeditionSteps` is bounded `0..160`, and `board.completedTerritoriesThisLap.size() <= 4`.
   - Engineered well within Firestore's 1,000-expression runtime ceiling.
5. **Monotonic Schema Version (Anti-Downgrade) & Optimistic Concurrency (`revision`)**:
   - `revision == 1` on create, `revision == existing().revision + 1` on update.
   - `incoming.saveVersion >= existing.saveVersion` on update: an outdated published beta v5 client can NEVER downgrade or overwrite an account already migrated to v6.
   - Schema upgrade `v5 -> v6` cannot reduce `totalSteps` (`incoming.totalSteps >= existing.totalSteps`) and preserves `migratedFromLocal` monotonicity.
6. **Leitura Livre Progressive Stopwatch Integrity (v6-Compatible, Zero Extra Top-Level Keys)**:
   - Stored inside existing `activeMission` and `missionHistory` (`mode: 'free_reading'`), preserving the 19-key `GameSaveData` schema and staying strictly within Firestore's 1,000-expression ceiling.
   - Non-cumulative milestones (`10m -> +1` .. `115m -> +8`, hard-capped at `+8` steps per session) share `dailyProgress.rewardedQuickMissionsCount` and `processedOperationIds` (`complete_mission:<id>`) with Roulette so alternating modes or double-submitting cannot bypass daily limits or duplicate rewards.
   - Bounded `sessionIntegrity` metadata (`startedAtMs`, `endedAtMs`, `pauseCount`, max 100 `segments`, `clientClockDriftSuspected`, `validationSource: 'client_local'`) guards against backward/forward clock tampering and prepares a clean migration path for future Cloud Functions server-side verification.
7. **Estante Virtual — Private Book Metadata & Cover Hygiene (v6-Compatible, Zero Club Leakage)**:
   - Optional per-book fields (`coverUrl`, `rating`, `updatedAt`) live strictly inside `users/{userId}.saveData.books[]` (max 300 items, owner-only `isOwner(userId)`).
   - `coverUrl` is strictly sanitized to `null` or an `https://` URL ≤ 500 characters; `data:`/Base64, `http://`, `javascript:`, `blob:`, and `file:` URIs are rejected in both `gameEngine.ts` and `payloadSanitizer.ts` to stay within Spark plan limits and prevent document bloat or unsafe schemes.
   - `rating` is bounded to `null | 1 | 2 | 3 | 4 | 5`, is purely personal (grants zero steps, trophies, or Bingo stamps), and is never copied into `/clubs/{clubId}` or `/clubInvites/{inviteToken}`.

---

## Etapa E2 — Clubes de Aventura e Convites Privados (Plano Spark)

### 2. Data Invariants (E2)
1. **Private Club Master Gate**: `/clubs/{clubId}` and `/clubs/{clubId}/members/{memberUid}` are strictly private. `list` on `/clubs` is denied. Only verified users with an existing `/clubs/{clubId}/members/{uid}` document can read club metadata or the member roster. Removing or deleting a member document synchronously revokes all read/write access.
2. **Hard 6-Member Capacity + Atomic Transactions**:
   - `clubs/{clubId}.maxMembers` is fixed at `6` and `memberCount` is bounded `0..6`.
   - Every member approval atomically updates `clubs/{clubId}` (`memberCount + 1 <= 6`, `revision + 1`), creates `clubs/{clubId}/members/{uid}`, updates `clubs/{clubId}/joinRequests/{uid}` (`pending -> approved`), and updates `users/{uid}/clubMembership/current`.
   - Simultaneous approvals contend on `clubs/{clubId}` via Firestore transactions and rules (`existing().memberCount < 6 && getAfter(club).memberCount == get(club).memberCount + 1`), making a 7th member impossible.
3. **Single Active Club Per Player**: `/users/{uid}/clubMembership/current` enforces at most one active club per player. Neither club creation nor founder approval can overwrite an existing non-null `activeClubId`.
4. **Invite Tokens Never Grant Club Access**:
   - `/clubInvites/{inviteToken}` uses 144-bit cryptographically random tokens (`^[a-zA-Z0-9_\-]{16,64}$`) and exposes ONLY minimal preview data (`clubName`, `clubEmblemId`, `founderNickname`, `status`, `expiresAt`).
   - `list` on `/clubInvites` is restricted to `resource.data.createdByUid == request.auth.uid`.
   - Possessing an invite token NEVER allows reading `/clubs/{clubId}` or `/clubs/{clubId}/members`.
   - Creating or re-opening a join request verifies server-side that the invite exists, matches `clubId`, has `status == 'active'`, and has `expiresAt > request.time` (server clock).
5. **Founder-Only Governance & Zero Self-Approval / Privilege Escalation**:
   - Regular members can ONLY update their own `nickname`, `pawnId`, and `sharingPreferences` or voluntarily leave (`delete` own member doc + decrement `memberCount` + clear own `clubMembership`).
   - Only `clubs/{clubId}.founderUid` can edit club name/description/emblem, create/revoke invites, list/approve/reject join requests, remove members, transfer founder role, or close the club.
   - Join requests can only be read by the requester or the founder. A requester can never transition status to `approved` or `rejected` and can never create their own `members/{uid}` doc on an existing club.
6. **Zero PII & Independence from Private Save**:
   - Club collections never store emails or `GameSaveData`.
   - No club action touches `/users/{uid}` or `gameEngine` reward ledgers.

### 3. The "Dirty Dozen" Adversarial Payloads (E2)
1. **Outsider Club Read (`get`)**: User C (non-member) attempts `getDoc(doc(db, 'clubs', clubId))` or `getDocs(collection(db, 'clubs', clubId, 'members'))` -> **PERMISSION_DENIED**.
2. **Public Club Scraping (`list`)**: Any user attempts `getDocs(collection(db, 'clubs'))` -> **PERMISSION_DENIED**.
3. **Public Invite Scraping (`list`)**: Non-creator attempts `getDocs(collection(db, 'clubInvites'))` -> **PERMISSION_DENIED**.
4. **Self-Approval Attack**: User B updates own `/clubs/{clubId}/joinRequests/{B}` to `status: 'approved'` -> **PERMISSION_DENIED**.
5. **Direct Member Injection**: User B creates `/clubs/{clubId}/members/{B}` directly without founder approval -> **PERMISSION_DENIED**.
6. **Privilege Escalation**: Member B updates own `/clubs/{clubId}/members/{B}` setting `role: 'founder'` or updates `/clubs/{clubId}` setting `founderUid: B` -> **PERMISSION_DENIED**.
7. **Expired Invite Replay**: User C creates a join request referencing an invite where `expiresAt <= request.time` -> **PERMISSION_DENIED**.
8. **Revoked Invite Replay**: User C creates a join request referencing an invite with `status: 'revoked'` -> **PERMISSION_DENIED**.
9. **7th Member Overflow**: Founder A attempts to approve a 7th member when `memberCount == 6` -> **PERMISSION_DENIED**.
10. **Member Removing Another Member**: Member B attempts to delete `/clubs/{clubId}/members/{C}` -> **PERMISSION_DENIED**.
11. **Post-Removal Read Leak**: Removed member B attempts to read `/clubs/{clubId}` or `/clubs/{clubId}/members` -> **PERMISSION_DENIED**.
12. **Shadow Field / Cross-User Membership Hijack**: Any write adding unknown keys (`isAdmin: true`) or Founder A trying to overwrite `users/{C}/clubMembership/current` when C already belongs to another active club -> **PERMISSION_DENIED**.

---

## Etapa E3A — Jornada Multiplayer Compartilhada (`clubs/{clubId}/progress/{memberUid}`)

### 4. Data Invariants (E3A)
1. **Active Club Member Gate**: Reading (`get` / `list`) `/clubs/{clubId}/progress/{memberUid}` is strictly restricted to verified users who satisfy `isClubMember(clubId)` (present in `clubs/{clubId}.memberUids` AND having `/clubs/{clubId}/members/{uid}`). Leaving or being removed immediately revokes read and write access.
2. **Owner-Only Progress Writes**: Only `request.auth.uid == memberUid` can `create` or `update` their own progress document, and only while the parent club has `status == 'active'`. No member (not even the founder) can move or overwrite another player's pawn/progress.
3. **Minimal Schema & Zero Private Leakage**: Exactly 9 allowed keys (`uid`, `clubId`, `pawnId`, `currentTile`, `lapsCompleted`, `totalSteps`, `routeVersion`, `revision`, `updatedAt`). Never stores `GameSaveData`, books, ratings, emails, or member roles/nicknames.
4. **Bounds, Route Version & Monotonic Revision**:
   - `routeVersion` must be `'expedition_160'` (`currentTile` 1..160) or `'classic_40'` (`currentTile` 1..40), with anti-downgrade blocking `expedition_160 -> classic_40`.
   - `lapsCompleted` bounded `0..2500`, `totalSteps` bounded `0..100000`.
   - `revision == 1` on create and `revision == existing.revision + 1` on update; `updatedAt == request.time`.
5. **Non-Authoritative Client Transparency**: Shared progress reflects each reader's own synced journey calculated on the client under the Spark plan (no Cloud Functions anti-cheat); UI never claims server-authoritative validation and implements no competitive rankings or collective prizes.
6. **Cleanup Without Privilege Side-Effects**: Progress writes can never touch `/clubs/{clubId}` or `/clubs/{clubId}/members/{memberUid}`. Deletion of a progress doc is permitted strictly when the corresponding `members/{memberUid}` document no longer exists after the transaction (member leaving, founder removing a member, or club dissolution).

