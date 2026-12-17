import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function validToken(received: string | null, expected: string | undefined) {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function optionalNumber(value: unknown, min: number, max: number) {
  if (value === undefined || value === null) return true;
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export async function POST(req: NextRequest) {
  if (!validToken(req.headers.get("x-gateway-token"), process.env.GATEWAY_INGEST_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized gateway" }, { status: 401 });
  }
  const length = Number(req.headers.get("content-length") || 0);
  if (length > 4096) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "Server is not configured" }, { status: 503 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  if (!["BIN-01", "BIN-02"].includes(String(data.bin_code)) ||
      typeof data.fill_percent !== "number" || !Number.isFinite(data.fill_percent) || data.fill_percent < 0 || data.fill_percent > 100 ||
      !optionalNumber(data.distance_cm, 0, 10000) ||
      !optionalNumber(data.battery_percent, 0, 100) ||
      !optionalNumber(data.rssi, -200, 0) || (data.rssi !== undefined && data.rssi !== null && !Number.isInteger(data.rssi)) ||
      !optionalNumber(data.snr, -50, 50)) {
    return NextResponse.json({ error: "Invalid telemetry. Check bin_code, fill_percent, distance_cm, battery_percent, RSSI and SNR ranges." }, { status: 400 });
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: bin, error: binError } = await db.from("bins")
    .select("id").eq("bin_code", data.bin_code).eq("is_active", true).maybeSingle();
  if (binError || !bin) return NextResponse.json({ error: "Bin not registered or inactive" }, { status: 404 });

  const { error: telemetryError } = await db.from("telemetry").insert({
    bin_id: bin.id,
    fill_percent: data.fill_percent,
    distance_cm: data.distance_cm ?? null,
    battery_percent: data.battery_percent ?? null,
    rssi: data.rssi ?? null,
    snr: data.snr ?? null
  });
  if (telemetryError) return NextResponse.json({ error: "Could not store telemetry" }, { status: 500 });

  const { error: gatewayError } = await db.from("gateway_status").upsert({
    gateway_code: "GATEWAY-01",
    online: true,
    rssi: data.rssi ?? null,
    snr: data.snr ?? null,
    last_seen_at: new Date().toISOString(),
    details: { last_bin_code: data.bin_code, transport: "LoRa SX1278" }
  }, { onConflict: "gateway_code" });
  if (gatewayError) return NextResponse.json({ error: "Telemetry stored, but gateway status update failed" }, { status: 500 });

  return NextResponse.json({ ok: true, bin_code: data.bin_code, received_at: new Date().toISOString() }, { status: 201 });
}
