# SwacchConnect — Smart Waste Management & Community Rewards

**SwacchConnect** is an IoT-enabled smart waste-management and community-participation project designed to help communities monitor public waste bins, coordinate collection, and encourage responsible disposal through a transparent points-based reward system.

The project is designed for a two-bin pilot in the Vasai–Virar area. It combines embedded sensors, ESP32 microcontrollers, long-range LoRa communication, an internet-connected gateway, a web dashboard, and a Supabase-backed data platform.

## Project overview

Traditional public bins are often checked manually. This can lead to overflowing bins, unnecessary collection trips, delayed response, and limited visibility for residents and municipal operators. SwacchConnect aims to improve this process by reporting bin fill levels to a shared dashboard.

Each smart bin measures its fill level and sends a compact wireless reading to a central gateway. The gateway forwards readings to the cloud dashboard whenever an internet connection is available. When internet access is interrupted, the gateway can temporarily queue readings in local flash storage and forward them after connectivity returns.

The dashboard is designed for two user roles:
- **Civilians:** view registered bins and their latest reported fill levels, find nearby bins where location data is available, and review their own community reward points.
- **Administrators:** monitor both bins and gateway health, review sensor history, manage registered bin locations, record collections, and credit reward points for verified participation.

## Main objectives

1. **Reduce overflow:** make recent bin fill-level information visible so collection can be prioritised.
2. **Improve collection coordination:** provide operators with a shared view of bin status and collection history.
3. **Support connectivity gaps:** use LoRa between bins and the gateway so the bins do not each need direct internet access.
4. **Encourage participation:** provide a transparent points ledger for community contributions.
5. **Make information accessible:** provide a responsive web dashboard for both phones and computers.

## System architecture

The current pilot uses exactly two smart bins and one gateway.

| Unit | Hardware | Role |
|---|---|---|
| BIN-01 | ESP32 DevKit V1, SX1278 RA-02, fill-level sensor | Measures and reports the first bin's fill level |
| BIN-02 | ESP32 DevKit V1, SX1278 RA-02, fill-level sensor | Measures and reports the second bin's fill level |
| Gateway | NodeMCU ESP8266 and SX1278 RA-02 | Receives LoRa packets, queues readings during internet outages, and forwards data to the server |

The current firmware assumes an HC-SR04 ultrasonic sensor on each bin. Confirm the actual sensor model and wiring before uploading the sketches. ESP32-CAM is not part of this design.

### Data flow

1. The ultrasonic sensor measures the distance from the sensor to the waste surface.
2. The ESP32 converts that distance into an estimated fill percentage using the configured internal bin depth.
3. The bin node sends its reading to the gateway over LoRa.
4. The gateway stores received packets in its local LittleFS queue before acknowledging them.
5. When internet access is available, the gateway posts queued readings to the SwacchConnect API.
6. The web application stores and displays telemetry, bin status, gateway status, and collection/reward records.

The target communication distance for the pilot is approximately 100 metres. Actual range depends on the radio module, antenna, installation height, obstacles, interference, power supply, and applicable radio regulations; it must be tested at the installation site.

## Dashboard and software

The web application is built with:
- **Next.js 15, React 19 and TypeScript** for the responsive website.
- **Supabase Auth** for account sign-in and registration.
- **Supabase Postgres and Row Level Security** for application data and role-protected operations.
- **Leaflet and OpenStreetMap** for map views.
- **Vercel** for web hosting and the telemetry API.
- **Progressive Web App features** for an installable app shell and limited offline viewing.

### Civilian dashboard
- View registered smart bins and their latest available fill levels.
- View verified installation positions on the map.
- Use the device's location permission to see their position on the map without saving it.
- Review their own reward balance and transaction history.

### Administrator dashboard
- Monitor both registered bins and recent sensor readings.
- Review gateway heartbeat and radio link diagnostics.
- View recent fill-level history and collection records.
- Edit verified installation coordinates and location labels.
- Record a collection after a physical bin has been emptied.
- Credit points to civilian accounts for verified contributions.
- Configure reference points for experimental Wi-Fi fingerprint location estimation.

## Location without a dedicated GPS module

The current design can optionally estimate a bin's location by comparing nearby Wi-Fi access-point fingerprints with samples collected at known reference points. The ESP32 records BSSID and signal-strength (RSSI) pairs; it does not need to save Wi-Fi network names.

This is an approximate fingerprint-matching technique, not GPS and not LoRa triangulation. Its usefulness depends on stable nearby access points, calibration coverage, and environmental changes. If there is no sufficiently close match, the dashboard should leave the estimate blank rather than invent a location. Verified installation coordinates remain separate from estimated coordinates.

## Connectivity and offline behaviour

- Bin nodes communicate with the gateway over LoRa and do not require their own internet connection to take measurements.
- The gateway can queue readings in local flash while its internet connection is unavailable, then forward them after connectivity returns.
- The queue has finite capacity; prolonged outages can fill it.
- The website can cache its app shell and a previously loaded view, but live cloud updates, sign-in, and synchronisation require internet access.
- Offline website access does not mean the cloud dashboard is fully operational without connectivity.

## Community rewards

SwacchConnect includes a points ledger intended to recognise verified community participation. Administrators can credit points to registered civilian accounts, and each civilian can view their own balance and transaction history.

The current implementation records **points only**. It does not make cash payments, process UPI transfers, or store UPI PINs or payment credentials.

## Security and access control

- Civilian accounts receive the civilian role by default.
- Administrator permissions are assigned separately and must be protected by server-side checks and database Row Level Security.
- The designated project administrator account is `anvitraut1@gmail.com`.
- Supabase service-role credentials and the gateway ingestion token must remain server-side or in private device configuration. They must never be committed to the public repository or embedded in browser code.
- Any credential previously exposed in a chat or public location should be rotated.

## Current implementation status and limitations

This repository contains the web application, database schema, telemetry API, and prototype Arduino firmware. The firmware source has **not yet been compiled against the selected board packages or tested on the physical hardware**. The full radio-to-dashboard path therefore still requires bench testing and field validation.

The firmware currently uses SX1278 RA-02 modules configured for the 433 MHz-class band. These modules cannot tune to India's 865–867 MHz band. Confirm the currently permitted frequency, power, and equipment requirements with the applicable Indian radio regulations before any field transmission. Do not assume 433 MHz operation is automatically licence-exempt. If the compliant operating band requires different hardware, replace all three radio modules with mutually compatible modules for the permitted band.

Other prototype limitations:
- The firmware assumes HC-SR04 sensors until the actual sensor model is confirmed.
- Bin depth values must be calibrated to the real interior dimensions.
- Gateway queue delivery is at-least-once; duplicate telemetry may occur if a server stores a reading but the gateway does not receive the response.
- The prototype gateway currently disables TLS certificate verification; this must be replaced with certificate validation before production use.
- Actual radio range, sensor accuracy, power endurance, and location-estimation accuracy have not yet been validated in the field.

## Repository structure

- `app/` — Next.js pages, dashboard, map, login, and telemetry API.
- `firmware/bin_node/` — ESP32 firmware for each smart bin.
- `firmware/gateway/` — NodeMCU gateway firmware and example private configuration.
- `supabase/schema.sql` — database tables and security policies.
- `supabase/bootstrap-admin.sql` — administrator bootstrap SQL.

## Intended impact

SwacchConnect aims to help residents and municipal operators make better-informed waste-management decisions. By improving visibility into bin status, supporting collection planning, and recognising community participation, the project demonstrates how accessible IoT systems can contribute to cleaner and more responsive neighbourhoods.
