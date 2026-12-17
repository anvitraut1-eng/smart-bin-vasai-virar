# CleanLoop — Smart Bin Vasai–Virar

CleanLoop is the web control plane for a two-bin LoRa smart-waste network.

## Fixed hardware architecture
- **Bin 01:** ESP32 DevKit V1 + SX1278 RA-02.
- **Bin 02:** ESP32 DevKit V1 + SX1278 RA-02.
- **Gateway:** NodeMCU ESP8266 + SX1278 RA-02.
- Exactly two bins and three RA-02 modules. ESP32-CAM is not part of this build.
- Target radio distance: 100 m; actual range depends on antenna, mounting, obstructions and local radio conditions.
- Bin nodes communicate over LoRa; they do not require Wi-Fi to measure and transmit sensor readings.

## Application stack
- Next.js 15 / React 19 / TypeScript
- Supabase Auth + Postgres + Row Level Security + Realtime
- Leaflet / OpenStreetMap
- Vercel deployment
- Installable web app shell with offline fallback and cached static assets

## Production features
- Email/password sign-in and civilian registration.
- Separate citizen and administrator portals, selected by the protected `profiles.role` value.
- Real registered-bin locations and telemetry only; no generated demo readings.
- Gateway heartbeat and radio diagnostics.
- Recent telemetry history based on actual database records.
- Administrator collection log and reward-point crediting.
- Citizen's own reward balance and ledger.
- Admin-only GPS editing, collection records and reward credits enforced by RLS.
- Gateway ingestion endpoint validates packet fields and authenticates with a server-only token.

## First administrator setup
1. Register the administrator account through `/login`.
2. In Supabase Dashboard → SQL Editor, run the statement below after replacing the email with the exact address used for that account:
   ```sql
   update public.profiles p
   set role = 'admin'
   from auth.users u
   where p.id = u.id
     and lower(u.email) = lower('REPLACE_WITH_ADMIN_EMAIL');
   ```
3. Sign out and sign back in. The admin portal will now load.
4. Do not give administrator privileges to ordinary civilian accounts.

New signups default to `civilian`. The browser cannot change its own role. The admin authorization helper is kept in the non-exposed `private` schema.

## Local development
1. Install Node.js 20.9+.
2. Copy `.env.example` to `.env.local`.
3. Add the Supabase URL and publishable key. For gateway ingestion, add the server-only service key and a long random gateway token.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open http://localhost:3000.

## Vercel environment variables
Set all environments as appropriate in Project → Settings → Environment Variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase publishable key (browser-safe).
- `SUPABASE_SERVICE_ROLE_KEY` — server only. Never prefix with `NEXT_PUBLIC_`, commit it, or put it in client code.
- `GATEWAY_INGEST_TOKEN` — long random gateway-to-server authentication token.

After changing environment variables, redeploy the project.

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
Use `BIN-02` for the second node. Send one packet per received LoRa reading. Accepted ranges are checked by the API. The service key stays on the server.

## Database
The live database has six public tables: `profiles`, `bins`, `telemetry`, `gateway_status`, `collection_events`, and `reward_transactions`. RLS is enabled on all six. Public access is read-only for bin positions, sensor telemetry and gateway status; profiles, collection events and reward records are restricted to their intended signed-in users/admins. See `supabase/schema.sql` for the schema and policy definitions.

## Firmware
The Arduino firmware is in [firmware/](firmware/README.md). It includes the two ESP32 bin-node sketch and the NodeMCU ESP8266 gateway sketch, matching the telemetry API. Wiring, library setup, calibration configuration, and radio notes are documented there. The sketches are source code only; they have not been compiled against or tested on the physical boards yet.

Before a field test, enter the real coordinates for both bins, set each bin's measured depth, configure private gateway Wi-Fi/token settings, and verify the live API URL. Test radio coverage at the installation site rather than assuming the nominal 100 m target.

## Offline behaviour and limitations
- The ESP32 bin nodes communicate with the gateway over LoRa and can keep collecting measurements without internet.
- The web app caches its shell and last successfully loaded page for offline access. Live database updates, account sign-in and cloud sync require connectivity.
- The gateway firmware now includes a finite LittleFS queue for internet outages. Queue delivery is at-least-once, so a rare duplicate can occur if a server response is lost.
- Coordinates remain blank until the actual installation points are supplied; no locations are fabricated.
- Rewards are points only. No UPI payout integration is enabled.

## Security
- Never expose the service-role key or gateway token in browser code, public repository files, screenshots or messages.
- Rotate any secret that has been pasted into a chat or otherwise exposed.


## GPS-free Wi-Fi location estimation
The web app includes an administrator-only **Wi-Fi location setup** page. Add known reference points with their map coordinates, then collect Wi-Fi fingerprints at those points. The ESP32 scan payload contains BSSID and RSSI pairs only; raw SSID names are not stored. The gateway forwards the scan over the existing LoRa link.

The telemetry endpoint accepts an optional `wifi_networks` array (up to 20 entries), where each item is `{ "bssid": "aa:bb:cc:dd:ee:ff", "rssi": -62 }`. During calibration it also accepts `calibration_point_id` (the reference-point UUID). During normal operation omit that field and the server compares the scan with stored reference fingerprints. A match requires at least three shared access points and an average RSSI difference no greater than 25 dB. The resulting map marker is explicitly approximate and is kept separately from verified installation coordinates.

This is fingerprint matching, not GPS or true LoRa triangulation. LoRa RSSI/SNR are retained as link diagnostics; they do not independently produce coordinates. Accuracy depends on stable access points, repeated calibration samples and the environment. If no good match exists, the dashboard leaves the estimate blank rather than inventing a position.
