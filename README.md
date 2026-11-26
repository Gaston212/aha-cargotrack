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

With both variables configured, the dashboard requires an approved account. Admins can create shipment drafts and edit saved shipments. Demo records stay in the demo workspace.

The `workspace_settings_and_cheques` migration adds shared Manage Inputs and Cheque Tracking data and creates a private bucket for shipment originals. Apply it to an existing CargoTrack project before attaching originals or editing shared lists and cheques.

## Create a shipment

Open **Shipments → New Shipment**. Enter cargo and arrival data, or upload the bill of lading, invoice or VIN list. Review the extracted fields before applying them. PDF and OCR files are processed on the device. Once the shipment is saved, Supabase stores the originals privately. The browser keeps the unfinished form and queued originals for the signed-in account on that device.

**Save Draft** saves a shipment with the details entered so far. **Save Shipment** requires the cargo type, brand and quantity, plus the model for a vehicle shipment. Continue a saved draft from its details and select **Confirm Shipment** when it is ready. ETA alerts apply to both.

`GET /api/health/supabase` checks whether the configured Supabase Auth API responds. It returns only a connection status.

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
