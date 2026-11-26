# AHA CargoTrack

An English-language shipment dashboard with search, status filters, and shipment details.

## Run locally

```sh
npm ci
npm run dev
```

Run `npm run build` for a production build. Run `npm run typecheck` after building to check TypeScript.

Without Supabase configuration, the dashboard runs in demo mode with sample records from `app/shipments.ts`.

## Supabase connection

1. Apply the SQL files in `supabase/migrations/` in filename order to the intended Supabase project.
2. Under **Authentication → Users → Add user → Create new user**, create the first account with an internal address such as `yourusername@aha-app.com`, a password, and **Auto Confirm User** enabled. In **SQL Editor**, insert that account's user UUID into `public.workspace_members` with role `admin`. Sign in with `yourusername`.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel and create a new deployment. For local development, copy `.env.example` to `.env.local` and set both values there.

With both variables configured, the dashboard requires an approved account. Admins can create shipment drafts and edit saved shipments. Demo records stay in the demo workspace.

`GET /api/health/supabase` checks whether the configured Supabase Auth API responds. It returns only a connection status.

### Manage invite codes

In the dedicated CargoTrack project's Auth settings, enable new user sign-ups and turn off **Confirm email** before sharing invite codes. Users create an account with their chosen username and password and the code. CargoTrack uses `username@aha-app.com` internally and does not send mail for this flow. A Supabase Auth account requires a CargoTrack membership to use the workspace.

In **SQL Editor**, set one reusable code for each role. Each code stays valid until you replace it. Use distinct codes and approve the intended usernames with their roles before sharing the corresponding code.

```sql
select cargotrack_private.set_invite_code('user', 'replace-with-your-user-code');
select cargotrack_private.set_invite_code('admin', 'replace-with-your-admin-code');

insert into cargotrack_private.approved_signups (username, role)
values ('friend.username', 'user')
on conflict (username) do update set role = excluded.role;
```

To replace a single code, call `cargotrack_private.set_invite_code` with that role and its new code. Rotation invalidates the previous code for new sign-ups. Existing members keep their roles. Each username approval is consumed when its account is created. Delete an unused approval to revoke it, or change the role in `public.workspace_members` for an existing account.

## Product decisions

See [the workflow decisions](docs/product-decisions.md) for the agreed shipment, document, tracking and clearance rules.
