# AHA CargoTrack

An English-language shipment dashboard prototype with sample records, search, status filters, and shipment details.

## Run locally

```sh
npm ci
npm run dev
```

Run `npm run build` for a production build. Run `npm run typecheck` after building to check TypeScript.

Sample records are in `app/shipments.ts`. The dashboard displays sample data.

## Supabase connection

Set the project URL and publishable key in Vercel or copy `.env.example` to `.env.local` for local development.

`GET /api/health/supabase` checks whether the configured Supabase Auth API responds. It returns only a connection status.

## Product decisions

See [the workflow decisions](docs/product-decisions.md) for the agreed shipment, document, tracking and clearance rules.
