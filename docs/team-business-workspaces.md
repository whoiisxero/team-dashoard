# Team members with their own business tools

The `20261202_team_business_workspaces` migration adds an owner-controlled `personal_workspace_enabled` capability and a display-only `role_label`. An eligible team member can retain shared project access while using the existing private profiles, notes, calendar, quotes, invoices and Google booking components. Personal-only clients such as Carol keep their existing restricted layout. Ordinary members gain no additional access by default.

This does not make a member an owner. Members, permission controls, the owner's My Fragile, diary and owner-only previews keep their existing restrictions. Personal record policies still require the caller to own the record, including for admins. A business document uses its saved business name; Ki Lifestyle documents use its logo, while other businesses receive a text wordmark with the same itemised PDF layout.

## Existing-Auth account setup

Run `node scripts/build-team-workspace-setup.mjs EMAIL NAME test-results/Member-Setup.html` to produce a private, self-contained guide and matching complete SQL file. Do not publish generated files containing personal email addresses. The query checks the existing Quest foundations, installs missing workspace/calendar/quote/Google-booking prerequisites in order, restores the studio and private-Fragile permission guards, then applies the team-workspace migration and account assignment in one transaction. Installed foundations are retained; existing data and membership assignments are preserved. It rejects absent Auth users and existing owner accounts. Create or invite an absent Auth account through Supabase's supported Auth controls first.

Enrollment defaults to the display title Manager & CEO, the Fragile business name, the standard Home layout, all shared projects including future shared projects, explicit Fragile access, and an owner/member private room. Private project exceptions require a separate owner assignment. It clears only the target member's old project overrides and restrictive studio/guest mode; it does not change other memberships or read/copy client records. Existing notes, appointments, documents, personal profile settings and existing room history are retained on repeated setup.

The member can test the same quote/invoice and booking components using their own sample clients and appointments. Changing their own business name to a Ki Lifestyle test name exercises its PDF branding without accessing Carol's documents or Google account. Gmail import still requires Google Cloud/Vercel setup, test-user eligibility where applicable, and each member's own OAuth consent. Publishing app code or running the migration does not supply those credentials or connect any mailbox.

The optional fourth CLI argument `studios` also installs cryptink and groundxero as private workstations for the existing owner and supplied member. That path preserves the member's existing project overrides. See [private-business-studios.md](private-business-studios.md) for the exact scope and activation checks.

## Validation

The database check verifies repeatable enrollment, shared/Fragile access, private project exclusion, no owner privileges, record and credential isolation between owner/Carol/member, revocation, and rollback for a missing Auth user. The browser check exercises the standard Home/globe, navigation, private notes/calendar/documents, both PDF branding paths, setup states, account switching, mobile widths and capability revocation. Provider tests remain fixtures; a real Google booking round trip is a separate deployment check.
