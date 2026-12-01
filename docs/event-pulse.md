# Event Pulse

Event Pulse adapts the uploaded CRM operations reference into Quest's existing workspace. Its wheel and panels use recorded project activity and persisted Q reviews. The reference's random traffic, fictitious integrations, load-test claims and timed automatic approvals are not part of this implementation.

## Scope and permissions

`Work → Event Pulse` is available to normal project members. Members read only projects allowed by the current `can_access_project` rules. `can_edit_project` is checked again inside each processing, review and draft-decision transaction. A view-only member can inspect permitted events, reviews and proposals. Personal-only accounts, restricted studio accounts and invited My Fragile guests have no Event Pulse access. This migration changes no membership or project grants.

Every API read and RPC uses the caller's verified Supabase JWT and the public project key. No service-role credential is used. The database exposes no direct client writes to the Pulse tables or SELECT access to private review claim tokens. Source events contain IDs, type, actor ID and processing metadata; no chat text, notes, titles or member names. The UI uses neutral attribution, and enriches task/event titles only from the current account's already-loaded records in the same project. Personal notes and private chat rooms are excluded.

## Recorded work and AI

Triggers record new project, task, calendar, project-note and expense changes in the same transaction as the original change. Rollbacks also remove their events. Review and proposal state changes are recorded too. This is future activity capture; it does not reconstruct historical changes. Project deletion cascades to its Pulse records. No retention purge is installed.

The activity recorder is an on-demand metadata queue: while an editor has Event Pulse open, it drains at most 20 events per project for up to three editable projects per refresh. Project rotation prevents older queues being starved by the latest 80 events. SQL uses row locking and `SKIP LOCKED`; repeat drains do not duplicate work. Failed attempts back off, with a dead state after five attempts. It is not an always-running delivery service and does not dispatch external messages.

The three real review types are Work, Schedule and Notes. **Run Q review** reads up to 40 recent tasks, 25 calendar events (previous seven through next 60 Johannesburg days) and 12 recent notes in one explicitly selected project. The server truncates input text, rechecks editing permission when claiming the job and makes one OpenAI Responses request with `store:false`, a 2,000 output-token cap and a 23-second model timeout. Default model: the existing `OPENAI_MODEL` or `gpt-4.1-mini`; optional override: `Q_EVENT_PULSE_MODEL`.

There are at most six new reviews per member in a rolling hour. Each saved review permits at most three attempts, with explicit retry. Stable review IDs, claim tokens and 120-second leases prevent an ordinary repeat request from starting the same job again. Interrupted jobs need an explicit retry after expiry. Model output is checked against the selected project's supplied evidence IDs and limited to six internal task, note or event drafts. Untrusted project text cannot authorize external actions. Provider failures are classified without exposing raw errors or credentials.

Drafts are proposals until an editor reviews them. Applying a draft creates a real Quest task, project note or calendar event in the same transaction as its decision record. Tasks are assigned to the editor saving them; extra task context stays in the review because the existing task table has no description field. Events need a date and preserve their selected IANA time zone; the existing calendar validation handles invalid local times. Review/decision times display in Africa/Johannesburg. A stable proposal ID and decision payload make a repeated identical save idempotent; changed decisions and stale revisions fail.

General Q chat can navigate to Event Pulse and read a current scoped summary when a question mentions Event Pulse or the outbox. Starting a review or applying its drafts happens explicitly on the page. No email/SMS delivery, purchasing, trading, permission changes or timed approvals are installed.

## Setup and release

1. First test in the separate Supabase test project with Quest's existing workspace, daily-workflow and project-editing migrations applied.
2. Run **all** of `supabase/migrations/20261201_event_pulse.sql` as postgres in a new query. Its final marker is `END QUEST EVENT PULSE SETUP`, and its result is `Quest Event Pulse storage ready`. The transaction records `20261201_event_pulse` in `quest_schema_migrations`. Rerunning preserves reviews and decisions.
3. If long copies are truncated, use `/setup/event-pulse-parts/Start-Here.html` (also delivered in a ZIP). Its eight complete blocks each have their own transaction and end marker. Every non-final block revokes Pulse RPC/table access and enables RLS before committing, including with Supabase default grants. The final block checks versioned part receipts before restoring the normal scoped grants and recording the final migration version. A missing block cannot activate the feature. All parts are repeatable.
4. The build publishes the complete migration at `/setup/event-pulse.sql`. `/setup-guide.html#event-pulse` has an end-marker-checked complete-query copy button to avoid running truncated SQL selections.
5. Keep the existing private `OPENAI_API_KEY` in Vercel. The endpoint is `/api/event-pulse`, with a 60-second maximum duration. No Render or separate worker is required.
6. After deployment, verify with an editor and a view-only account on different projects. Make a task change, observe its event, request a small review, inspect evidence, edit/apply one draft and verify the resulting Quest record. Verify an explicit event time zone, failed-save retry and account switching. Check actual provider usage separately from fixture tests. Keep the previous Vercel release available for rollback.

Rollback the frontend/API to the previous tested release; retain the new tables for review and export. To stop recording during rollback, remove only the `quest_pulse_capture` triggers from the seven tables listed in this migration. Do not drop user tasks, notes, calendar records or saved review data. Export Pulse data with the project's normal database backup/export process before any later destructive schema cleanup.

## Checks and current verification limits

```sh
node scripts/build.mjs
PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/event-pulse-db.mjs
node tests/event-pulse-server.mjs
python tests/event-pulse-browser.py
node tests/assistant-server.mjs
```

Database checks use a local PostgreSQL engine and real permission functions; API and browser checks use explicit transport/provider fixtures. Browser screenshots under `test-results` are test artifacts, not evidence of live activity or OpenAI performance. Live Supabase migration, real provider credentials/billing, production delivery and real-device behavior require separate verification. The page does not claim measured usage when the provider did not report it. SQL's scoped snapshots provide the metrics; animation is decorative.

Authenticated snapshots and draft fields are held only in memory, cleared on account/permission changes and not written to offline caches. Offline edits remain in the current browser session; closing or reloading the app can lose them. The lightweight service worker continues to cache only public static assets.
