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
2. Configure invite codes and email settings as described below. Create the first Admin account through **Create account** with the Admin invite code.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel and create a new deployment. For local development, copy `.env.example` to `.env.local` and set both values there.

With both variables configured, the dashboard requires an approved account. Admins can create and edit shipments and maintain guarantee cheques. Demo records stay in the demo workspace.

The `workspace_settings_and_cheques` migration adds shared Manage Inputs and Cheque Tracking data and creates a private bucket for shipment originals. Apply it to an existing CargoTrack project before editing shared lists and cheques.

## Create a shipment

Open **Shipments → New Shipment**. Enter shipment details or upload a B/L, invoice or VIN list and apply the fields you approve. The source files are used for reading in the browser. Save Shipment writes the selected fields and searchable VINs and container numbers to Supabase.

Shipment Excel exports contain values for the entire register, with extra invoice lines in **Additional Invoices**. The master template has an optional Notes column. VINs, container numbers and intermediate stops are operational fields for the website. Apply the search-identifiers migration before replacing a register by deleting and re-importing it. Keep the original Shipment IDs in the workbook so the database can restore VINs and container numbers.

**Received Vehicles** groups actual received vehicles by brand and model from the shipments register. **Cheque Tracking** stores cheque records and replacement history in Supabase. Admins can scan, edit, replace, delete or preview an Excel import. The export includes replacement history on a second sheet.

### Manage invite codes

In the dedicated CargoTrack project's Auth settings, enable new user sign-ups and turn off **Confirm email** before sharing invite codes. Users create an account with their chosen username and password and the code. CargoTrack uses `username@aha-app.com` internally and does not send mail for this flow. A Supabase Auth account requires a CargoTrack membership to use the workspace.

In **SQL Editor**, set one reusable code for each role. Each code stays valid until you replace it. Share the corresponding code privately. The code determines the account's role and the invitee chooses any available username.

```sql
select cargotrack_private.set_invite_code('user', 'replace-with-your-user-code');
select cargotrack_private.set_invite_code('admin', 'replace-with-your-admin-code');
```

To replace a single code, call `cargotrack_private.set_invite_code` with that role and its new code. Rotation invalidates the previous code for new sign-ups. Existing members keep their roles and sign in with their username and password.

## Product decisions

See [the workflow decisions](docs/product-decisions.md) for the agreed shipment, document, tracking and clearance rules.
