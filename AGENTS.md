<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Access is role-based via `public.user_roles` and invite-only. Only the admin can open the people page, send invites, assign roles, or remove people. Admin stays with the admin already chosen. Performer, manager, and announcer can be combined. Performers and managers shape the program; an announcer writes the opening words. The admin (and managers) can also edit any performer’s piece list — titles, composers, notes, and AI name checks — so new features can be tried without waiting for each owner. Uninvited sign-ins are rejected and the account is deleted; the admin can also remove signed-in people or purge everyone without a role. Why: the admin decides who plans the concert.
- An invite stores the email and one role for the signup trigger, and the server also creates the account, keeps the invited name, and sends a sign-in email. Before that mail goes out, the admin sees the invitation letter, including the landing-page address, and can cancel or send. The same letter is sent to the invited person and copied to the admin. Extra roles are stored on the account and applied when they sign in. Each invited person also gets an 8–10 character access code (stored in auth app_metadata and as their Auth password). Invitation letters include `/auth?id=CODE`; that link signs them in without OAuth. A yellow warning on the people page marks codes not yet included in a sent letter. Why: the admin invites by name and email, and people who struggle with OAuth can still join.
- Named program versions and named opening-word versions are separate JSON files in the private `audio` bucket under `program-versions/`. Saving or paging one leaves the other as it is. The person who created a version, or the admin, can discard it. The active program version is mirrored into `program_items`, and the visible opening text is mirrored into `concert_settings`. Why: several orders and several openings can be compared without a schema change.
- The opening announcement is a draft until the admin makes that draft visible. A hidden draft is not shown to the rest of the program. The announcer can edit it at any time, mark it final, or return it to a draft. The draft’s author can let other planners edit it too. Why: the wording can stay private until it is ready to be seen.
- Concert timing logic lives in `src/lib/timeline.ts` with tests in `src/test/timeline.test.ts`. Why: one place for duration math.
- The admin can turn on live planning on the concert board. While it is on, manager program edits (move, add, remove) go through the server and are broadcast so every open board refreshes in real time. Why: the group can plan together while watching one shared order.
- Audio files live in the private `audio` storage bucket and play through signed URLs. Why: recordings are members-only.
- Writing help, name checks, and program-order suggestions run in server functions through Lovable's AI gateway. Why: `LOVABLE_API_KEY` stays off the browser.
