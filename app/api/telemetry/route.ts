import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const preferredRegion = "bom1";

function validToken(received: string | null, expected: string | undefined) {
  if (!received || !expected) return false;
  const a = Buffer.from(received), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function validNumber(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}
const bssidPattern = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

export async function POST(req: NextRequest) {
  if (!validToken(req.headers.get("x-gateway-token"), process.env.GATEWAY_INGEST_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized gateway" }, { status: 401 });
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > 8192) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });
  const data = body as Record<string, unknown>;
  if (!["BIN-01", "BIN-02"].includes(String(data.bin_code)) ||
      !validNumber(data.fill_percent, 0, 100) ||
      (data.distance_cm != null && !validNumber(data.distance_cm, 0, 10000)) ||
      (data.battery_percent != null && !validNumber(data.battery_percent, 0, 100)) ||
      (data.rssi != null && (!validNumber(data.rssi, -200, 0) || !Number.isInteger(data.rssi))) ||
      (data.snr != null && !validNumber(data.snr, -50, 50))) {
    return NextResponse.json({ error: "Invalid telemetry fields or ranges." }, { status: 400 });
  }
  const networks = data.wifi_networks === undefined ? [] : data.wifi_networks;
  if (!Array.isArray(networks) || networks.length > 20 || networks.some((n) =>
    !n || typeof n !== "object" || !bssidPattern.test(String((n as Record<string, unknown>).bssid ?? "")) ||
    !validNumber((n as Record<string, unknown>).rssi, -100, -20) || !Number.isInteger((n as Record<string, unknown>).rssi)
  )) return NextResponse.json({ error: "wifi_networks must contain at most 20 {bssid,rssi} observations." }, { status: 400 });
  const fillPercent = data.fill_percent as number;
  const distanceCm = data.distance_cm == null ? null : data.distance_cm as number;
  const batteryPercent = data.battery_percent == null ? null : data.battery_percent as number;
  const loraRssi = data.rssi == null ? null : data.rssi as number;
  const loraSnr = data.snr == null ? null : data.snr as number;
  const calibrationId = data.calibration_point_id;
  if (calibrationId !== undefined && (typeof calibrationId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(calibrationId))) {
    return NextResponse.json({ error: "Invalid calibration_point_id." }, { status: 400 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "Server is not configured" }, { status: 503 });
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: bin, error: binError } = await db.from("bins").select("id,bin_code").eq("bin_code", data.bin_code).eq("is_active", true).maybeSingle();
  if (binError || !bin) return NextResponse.json({ error: "Bin not registered or inactive" }, { status: 404 });

  if (networks.length && calibrationId) {
    const { data: point, error: pointError } = await db.from("wifi_reference_points").select("id").eq("id", calibrationId).maybeSingle();
    if (pointError || !point) return NextResponse.json({ error: "Calibration point not found" }, { status: 404 });
    const samples = networks.map((n) => ({ reference_point_id: calibrationId, bssid: String((n as Record<string, unknown>).bssid).toLowerCase(), rssi: (n as Record<string, unknown>).rssi }));
    const { error } = await db.from("wifi_fingerprint_samples").insert(samples);
    if (error) return NextResponse.json({ error: "Could not store calibration fingerprint" }, { status: 500 });
  } else if (networks.length) {
    const observations = networks.map((n) => ({ bin_id: bin.id, bssid: String((n as Record<string, unknown>).bssid).toLowerCase(), rssi: (n as Record<string, unknown>).rssi }));
    const { error } = await db.from("bin_wifi_observations").insert(observations);
    if (error) return NextResponse.json({ error: "Could not store Wi-Fi observations" }, { status: 500 });
  }

  const { error: telemetryError } = await db.from("telemetry").insert({
    bin_id: bin.id, fill_percent: fillPercent, distance_cm: distanceCm,
    battery_percent: batteryPercent, rssi: loraRssi, snr: loraSnr
  });
  if (telemetryError) return NextResponse.json({ error: "Could not store telemetry" }, { status: 500 });

  let estimate: { latitude: number; longitude: number; match_score: number; reference_label: string } | null = null;
  if (networks.length && !calibrationId) {
    const { data: points } = await db.from("wifi_reference_points").select("id,label,latitude,longitude");
    const { data: samples } = await db.from("wifi_fingerprint_samples").select("reference_point_id,bssid,rssi");
    const current = new Map<string, number>();
    for (const n of networks as Array<{bssid:string;rssi:number}>) current.set(n.bssid.toLowerCase(), n.rssi);
    const candidates = (points ?? []).map((point: any) => {
      const grouped = new Map<string, number[]>();
      for (const sample of samples ?? []) if (sample.reference_point_id === point.id && current.has(sample.bssid)) {
        const values = grouped.get(sample.bssid) ?? []; values.push(Number(sample.rssi)); grouped.set(sample.bssid, values);
      }
      const differences: number[] = [];
      for (const [bssid, values] of grouped) {
        const referenceRssi = values.reduce((a, b) => a + b, 0) / values.length;
        differences.push(Math.abs(current.get(bssid)! - referenceRssi));
      }
      return { point, matches: differences.length, score: differences.length ? differences.reduce((a,b)=>a+b,0)/differences.length : Infinity };
    }).filter((x) => x.matches >= 3).sort((a,b) => a.score-b.score);
    const best = candidates[0];
    if (best && best.score <= 25) {
      const match_score = Math.max(1, Math.min(95, Math.round(100 - best.score * 3)));
      estimate = { latitude: Number(best.point.latitude), longitude: Number(best.point.longitude), match_score, reference_label: best.point.label };
      await db.from("bins").update({
        estimated_latitude: estimate.latitude, estimated_longitude: estimate.longitude,
        location_match_score: match_score, location_method: "wifi_fingerprint", location_updated_at: new Date().toISOString()
      }).eq("id", bin.id);
    }
  }
  const { error: gatewayError } = await db.from("gateway_status").upsert({
    gateway_code: "GATEWAY-01", online: true, rssi: loraRssi, snr: loraSnr,
    last_seen_at: new Date().toISOString(),
    details: { last_bin_code: data.bin_code, transport: "LoRa SX1278", wifi_network_count: networks.length, calibration_mode: Boolean(calibrationId) }
  }, { onConflict: "gateway_code" });
  if (gatewayError) return NextResponse.json({ error: "Telemetry stored, but gateway status update failed" }, { status: 500 });
  return NextResponse.json({ ok: true, bin_code: data.bin_code, wifi_networks_received: networks.length, location_estimate: estimate, received_at: new Date().toISOString() }, { status: 201 });
}
