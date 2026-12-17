# CleanLoop — Smart Bin Vasai–Virar

A responsive, offline-tolerant dashboard for a two-bin LoRa smart-bin network.

## Hardware architecture
- **Bin 01 + Bin 02:** ESP32 DevKit V1 + SX1278 RA-02 each.
- **Gateway:** NodeMCU ESP8266 + SX1278 RA-02.
- No ESP32-CAM and no third bin.
- Target LoRa link distance: 100 m (actual range depends on antenna, placement and local conditions).

## Stack
Next.js 15, React 19, Supabase, Leaflet / OpenStreetMap, Vercel.

## Run locally
1. Install Node.js 20.9+.
2. Copy `.env.example` to `.env.local`.
3. Add the Supabase URL and publishable/anon key. For gateway ingestion also add the service-role key and a long random gateway token.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open http://localhost:3000.

The dashboard includes demo data when Supabase browser credentials are not configured. Live readings appear when the gateway posts telemetry.

## Deploy to Vercel
1. Open https://vercel.com/new and import `anvitraut1-eng/smart-bin-vasai-virar`.
2. Framework preset: Next.js. Keep the default build command (`npm run build`).
3. Add the environment variables below before deploying.

## Vercel environment variables
Set these in Project → Settings → Environment Variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never prefix with NEXT_PUBLIC)
- `GATEWAY_INGEST_TOKEN`

## Gateway HTTP contract
POST to `/api/telemetry` with header `x-gateway-token: <GATEWAY_INGEST_TOKEN>` and JSON:
```json
{
  "bin_code": "BIN-01",
  "fill_percent": 64,
  "distance_cm": 18.5,
  "battery_percent": 92,
  "rssi": -87,
  "snr": 7.5
}
```
Use `BIN-02` for the second bin. The gateway should send one payload per received LoRa packet. Keep the service-role key on the server only.

## Database
The Supabase project has tables for profiles, bins, telemetry, gateway status, collection events and reward transactions. See `supabase/schema.sql` for the reproducible schema. Row Level Security is enabled. The public dashboard uses read-only access; privileged writes are handled by the server route.

## Notes
- Bin coordinates are intentionally left blank until the real installation locations are known. Add coordinates in the admin workflow / Supabase table before relying on the nearby map.
- Demo mode is clearly labelled and does not pretend to be live device data.
- UPI payouts are not implemented. Keep rewards as points until an authorized, compliant payout flow is designed; never store UPI PINs or payment credentials in this app.