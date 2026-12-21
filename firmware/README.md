# SwacchConnect firmware

This folder contains firmware for the agreed two-bin network:
- BIN-01: ESP32 DevKit V1 + SX1278 RA-02 + HC-SR04.
- BIN-02: ESP32 DevKit V1 + SX1278 RA-02 + HC-SR04.
- Gateway: NodeMCU ESP8266 + SX1278 RA-02.

## Pin wiring

### Each ESP32 bin

| RA-02 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SCK | GPIO18 |
| MISO | GPIO19 |
| MOSI | GPIO23 |
| NSS/CS | GPIO15 |
| RESET | GPIO22 |
| DIO0 | GPIO26 |

| HC-SR04 | ESP32 |
|---|---|
| TRIG | GPIO5 |
| ECHO | GPIO4 through a 5V-to-3.3V divider |
| VCC | 5V/VIN |
| GND | GND |

Use the same bin_node.ino sketch for both ESP32 boards. Upload it once with BIN_CODE set to BIN-01, then change only that define to BIN-02 and upload it to the second board. Set BIN_DEPTH_CM to the actual inside depth of each bin.

### NodeMCU gateway

| RA-02 | NodeMCU |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SCK | D5 / GPIO14 |
| MISO | D6 / GPIO12 |
| MOSI | D7 / GPIO13 |
| NSS/CS | D8 / GPIO15 |
| RESET | D0 / GPIO16 |
| DIO0 | D2 / GPIO4 |

RA-02 is a 3.3V module. Use a stable 3.3V supply that can handle radio transmit-current peaks. Keep the antenna connected.

## Arduino IDE

Install these libraries:
- LoRa by Sandeep Mistry.
- ArduinoJson 6.x by Benoit Blanchon (gateway only).

Install board packages:
- ESP32 by Espressif Systems.
- ESP8266 by ESP8266 Community.

For each bin, open bin_node/bin_node.ino, select ESP32 Dev Module, and upload. Change BIN_CODE for the second board.

For the gateway, copy gateway/secrets.example.h to gateway/secrets.h. Enter the Wi-Fi SSID, Wi-Fi password, and the same GATEWAY_INGEST_TOKEN configured in Vercel. Select NodeMCU 1.0 (ESP-12E Module) and upload. The secrets.h file is excluded from git.

## Radio settings and legal note

The three sketches use matching settings: 433 MHz, SF7, 125 kHz bandwidth, coding rate 4/5, sync word 0x34, and CRC enabled. The SX1278-based RA-02 is a 433 MHz-class module and cannot tune to India's 865–867 MHz LoRa band. Confirm the permitted frequency, transmit power, and antenna rules for your location before operating it outside a controlled, authorized test. Do not assume that 433 MHz is automatically license-free.

## Data and offline operation

- Each bin measures fill level every 60 seconds.
- Each bin refreshes a Wi-Fi fingerprint scan every five minutes and sends up to six strongest BSSID/RSSI pairs. SSID names are not collected.
- A bin retries a reading up to three times until the gateway acknowledges it.
- The gateway acknowledges only after saving the JSON record to LittleFS.
- When internet is unavailable, the gateway queues readings in flash and forwards them after Wi-Fi/internet returns. Queue capacity is finite (about 28 KB).
- The gateway sends bin_code, fill_percent, distance_cm, battery-independent radio RSSI/SNR, and optional wifi_networks to the existing telemetry API.

## Before field testing

- Confirm the live Vercel URL and change TELEMETRY_URL in gateway.ino if needed.
- Set the actual bin depth on each ESP32.
- Add the gateway token to Vercel as GATEWAY_INGEST_TOKEN and to the private gateway secrets.h.
- Ensure Vercel has the server-side SUPABASE_SERVICE_ROLE_KEY. Never put this key in ESP32 or gateway firmware.
- Rotate any service-role secret previously exposed in chat.
- The prototype gateway currently uses TLS with certificate verification disabled for compatibility. Replace this with CA certificate validation before production.
- Queue delivery is at-least-once. If the gateway loses the HTTP response after the server has stored a reading, that reading may be sent twice; the current API does not deduplicate by bin and sequence number.

## Sensor/electrical notes

- HC-SR04 ECHO is 5V logic. A divider or level shifter is required before ESP32 GPIO4.
- Set bin depth accurately or fill percentage will be inaccurate.

## Wi-Fi fingerprint calibration
1. Sign in as the project admin and open the Wi-Fi location setup page.
2. Create a reference point and copy its UUID.
3. Put that UUID in CALIBRATION_POINT_ID in the bin_node.ino sketch for the bin being calibrated, then upload that sketch. Leave it as an empty string for normal operation.
4. Collect calibration scans at that reference point, then clear CALIBRATION_POINT_ID and upload again for normal operation.
5. Repeat at each reference point. The gateway forwards the UUID to the API so calibration scans are stored as reference samples.
- Keep RA-02 wiring short, power stable, and do not hot-plug the radio.
