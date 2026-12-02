# cryptink and groundxero

Two workstations use Quest's existing project data and permission rules. cryptink is a creative space for tattoo design ideas and references; groundxero supports event planning and production. Each has task/status and date panels, a project conversation, a reference board, and shortcuts to project notes/budget, private project files and the member's own business documents. Their accents are local to their headers and do not change the member's selected app theme.

For the owner's existing Ako account, generate the private activation guide with:

```sh
node scripts/build-team-workspace-setup.mjs EMAIL NAME test-results/Member-Studios-Setup.html studios
```

This produces one complete SQL file and an offline HTML copy/download guide. Keep generated personal-email files private. Run the entire query as `postgres` in the correct Supabase project. It includes the missing-foundation recovery used for the member business workspace setup, and applies `20261202_private_studios`. Repeated setup retains project IDs, work records, personal settings and private records. It retains the target member's existing project overrides when adding studios; unrelated members' grants are preserved. The two named workstations become restricted projects with explicit grants for the existing owner and supplied member, removing other explicit grants only for those two projects. No invitations or messages are sent.

The migration adds `quest_private_studio_members(uuid)` for the two workstations. It requires current caller project access and returns only current project participants; anonymous callers cannot execute it. Project/chat/moodboard/file permissions remain enforced by the existing database and storage policies. The front end restricts navigation to accessible projects and clears studio data/drafts on account changes or access revocation. A business document still belongs only to its author, even when its business name matches a shared workstation.

The local Postgres test verifies complete base-schema setup, repeated IDs, owner/member-only reading/editing, scoped names, revocation, anonymous denial and preservation of unrelated access. Browser tests cover tasks, dates/zone labels, assignments, conversations, safe reference text, document links, page finder/Q shortcuts, theme consistency, member switching and 320/390px layouts. These are local/fixture tests and do not confirm production activation; the owner-run database query is a separate step.
