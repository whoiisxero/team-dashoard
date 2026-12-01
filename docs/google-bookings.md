# Private Gmail booking appointments

This milestone connects a member's own Gmail and primary Google Calendar to their private Quest calendar. It processes a selected custom Gmail label, prepares reviewable appointment suggestions and creates a private appointment in both calendars after the member reviews it. No client invitations, client emails or WhatsApp messages are sent.

Use **My calendar → Booking messages → Connect Google**. Google consent returns to the same Quest deployment, bound to the signed-in member by signed, expiring, one-use state and PKCE. Choose a custom booking label, import date and time zone, then **Check booking messages**. Each check reads up to six new selected messages, with a maximum of six checks per member per hour. This first version checks when requested; it has no unattended background Gmail worker. Initial requests are supported; cancellations and reschedules need the member's attention in Gmail. Later edits in Google and Quest are separate.

Q receives a bounded excerpt of selected booking emails to extract booking logistics. Suggestions retain an exact source excerpt. Dates, times and durations can be missing; the review form requires the member to complete them. Stored message IDs prevent reprocessing. Existing invitations or email attachments are not downloaded. Raw mailbox contents are not archived. The AI call uses `store:false`; this is not a claim about the provider's separate retention policy.

OAuth refresh/access tokens are authenticated-encrypted with AES-256-GCM using an owner-bound associated-data context and a private server key. Ciphertext has author-only RPC access; plaintext provider tokens never enter API responses or browser storage. The browser retains only a ten-minute PKCE/state record during the Google redirect. Quest permission checks still run at every database action, including callback, suggestions and appointment writes. An owner/admin cannot inspect another member's private connection or bookings.

Adding an appointment freezes the reviewed payload and takes a short database lease. Google event IDs are deterministic per member/booking, with private source/fingerprint properties; retries look up that event before creating another one. Quest's event and the imported state are saved in the same database transaction using the existing private calendar helper. Lost Google/Quest acknowledgements can be retried with the same details. A conflicting external appointment is not overwritten. Appointment instants come from PostgreSQL time-zone conversion, including its nonexistent-local-time validation; the explicit time zone is preserved in Google. Duration is reviewed, not guessed. The Google event has no attendees, no outgoing updates and no inherited reminders.

## Easy handover to Carol

Use the one-file owner guide at `/setup/google-bookings.html`. It includes the complete database query, exact Google origin/redirect copy buttons, the four Vercel variables and a browser-only encryption-key generator. Client credentials go directly from Google into private Vercel settings. The guide never sends or saves the locally generated key; copy it into Vercel and keep that value stable.

The owner completes the database, Google Cloud and Vercel setup once, then publishes the prepared release. Carol only signs into Quest, chooses **Connect Google**, grants her own consent and selects a booking label. A Gmail filter can apply the label to future booking emails. She then checks and reviews bookings in Quest. Google Testing still has the seven-day reconnection limitation described below; production verification is needed for a lasting connection.

## Owner setup

1. Run all of `supabase/migrations/20261201_google_bookings.sql` after the existing personal-calendar setup. It is repeatable and records `20261201_google_bookings`. Expected result: **Quest Google bookings storage ready**. The build provides a one-file copy page at `/setup/google-bookings.html`, to avoid copying a truncated SQL preview.
2. In [Google Cloud Console](https://console.cloud.google.com/), select/create the project and enable **Gmail API** and **Google Calendar API**.
3. In Google Auth Platform, set the app name to Quest, configure the consent screen and use **External / Testing** for the pilot. Add Carol’s Gmail address as a test user; add the owner's Google account only if testing that owner's own calendar too. Google may require additional app/domain information in the console. Requests for a public release must meet Google's current verification requirements for Gmail scopes. Testing refresh tokens may expire after seven days, requiring reconnection.
4. Create an OAuth client of type **Web application**. Add `https://team-dashoard-kvdd.vercel.app` as the JavaScript origin and the exact redirect URI `https://team-dashoard-kvdd.vercel.app/google-booking-callback.html`. Use the corresponding test/preview origin and redirect when testing a separate deployment.
5. Add these private Vercel environment variables to the appropriate deployment environment:

   - `GOOGLE_OAUTH_CLIENT_ID`: the Web application client ID.
   - `GOOGLE_OAUTH_CLIENT_SECRET`: its secret.
   - `GOOGLE_BOOKING_REDIRECT_URI`: the exact authorized redirect above.
   - `GOOGLE_BOOKING_ENCRYPTION_KEY`: a new, random 32-byte key encoded as base64. Generate it privately, for example with `openssl rand -base64 32`, and paste it only in Vercel. Keep it stable across deployments; changing it requires reconnecting stored accounts.
   - Keep Quest's existing private `OPENAI_API_KEY` / optional `OPENAI_MODEL` for Q extraction.

6. Publish the prepared Quest update using those settings, then have Carol sign into her own Quest account and use **Connect Google** herself. Request scopes: `openid`, `email`, `gmail.readonly`, and `calendar.events.owned`. Google's Gmail permission is broader than a single label; Quest's application restricts processing to the chosen custom label and rechecks every returned message's labels.
7. Carol creates/applies a Gmail label such as `Quest Bookings`, selects it in Quest and saves settings. A Gmail filter can automatically apply the label to future incoming bookings. **Check booking messages**, inspect a suggestion, complete any date/time/duration, then add it. Verify the private appointment in both Quest and Google before using real client bookings at scale.

Credentials belong in private hosting settings, never chat, source control or browser config. No additional Render service, public-mailbox forwarding address, Supabase service-role credential or client-message delivery provider is required for this milestone.

## Validation and rollout

Local SQL tests cover author-only access, anonymous denial, one-use state, sync leases/quotas, duplicate messages, frozen retry data, atomic calendar writes, exact Tokyo instants and access revocation. Provider/API tests use transport fixtures for OAuth, encryption, labels, grounded extraction, token refresh and deterministic Google/Quest recovery. Browser checks cover connection/setup states, settings, review, dates, account switching and no private offline caches. These tests do not prove real Google consent, provider verification, delivery or a live appointment save.

Keep the previous app release for rollback and preserve the new tables and appointments. Disconnecting deletes the private stored connection and attempts to revoke its Google authorization; already-saved calendar entries remain. The first client displays a setup message when credentials/storage are missing and never shows a fixture as a live connection.

The Ki Lifestyle PDF milestone remains separate and tested. The requested gold/purple/green chakra-inspired Ki Lifestyle logo was generated after the calendar implementation and local checks, and added to the PDF previews.
