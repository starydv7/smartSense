# Sync and recovery

## Lifecycle of a survey on the phone

1. **Open.** `survey.tsx` resumes the most recent CHW v2 draft (`findLatestDraft`) with its saved conversation (`getConversation` → `restoreConversation`), or creates a new draft.
2. **Each confirmed change** (and each change of position, open list, partial matches or retry counters) goes to `createDraftAutosave` with a 0 ms delay. That runs `saveDraft`, which writes the answers and the conversation in one transaction. Saves are serialised, and the newest value wins. A failed save keeps the value and retries on the next change, and a banner is shown.
3. **Complete.** The survey screen:
   - flushes the autosave (completion is refused if the save failed);
   - runs `completeResponse` (full validation; inapplicable answers stored separately);
   - runs `buildSubmission`;
   - runs `outbox.enqueue`.

   If completion fails, nothing is queued and the draft is unchanged.

4. **Send.** `outbox.process(transport)` sends due `pending` items one at a time, one pass at a time. **There is no transport yet** (API_CONTRACT.md), so items stay `pending`.

## Outbox states

```mermaid
stateDiagram-v2
  [*] --> pending: enqueue
  pending --> sending: process
  sending --> synced: ok
  sending --> pending: network / timeout / server / attachment (backoff)
  sending --> failed: maxAttempts reached
  sending --> auth_required: auth
  sending --> rejected: rejected
  sending --> pending: recoverInterrupted (after a crash)
  failed --> pending: retry
  auth_required --> pending: retry (after login)
  rejected --> pending: retry (after correction)
  synced --> pending: enqueue again after a correction
```

- **Backoff:** 30 s, doubling, capped at 1 h (configurable). The default `maxAttempts` is 5.
- **Timeout:** 60 s per item (configurable). The request is aborted through `AbortSignal`.
- **Idempotency:** the outbox row `id` identifies the submission. Each record carries a stable `id`, kept per `individual_code` across corrections. The backend upserts on `id`, so a resend after a timeout (where the server may already have stored the data) updates instead of duplicating. This depends on OQ-2.
- **Conflicts:** `enqueue` while an item is `sending` is refused (`version_conflict`). After a correction, the item returns to `pending` with the same record ids. The server has no version field, so last write wins on the server.
- **Never deleted:** a network failure never deletes anything. `synced` rows are kept. A queued response cannot be deleted (FK `RESTRICT`).
- **Attachments:** only file URIs are stored. Files are read at send time. A missing or unreadable file is an `attachment` failure, retried with backoff and then `failed`. Nothing is deleted.

## Recovery checklist at app start (to wire when the transport exists)

1. `database.open()` (done in `initializeApp`).
2. `outbox.recoverInterrupted()`: sets `sending` → `pending` after a crash.
3. `outbox.process(transport)` when connectivity is available (`useConnectivitySync` exists).

Steps 2 and 3 are not wired at start-up yet, because without a transport there is nothing to send.
