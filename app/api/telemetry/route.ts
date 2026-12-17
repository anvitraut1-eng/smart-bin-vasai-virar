import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const token = req.headers.get("x-gateway-token");
  if (!process.env.GATEWAY_INGEST_TOKEN || token !== process.env.GATEWAY_INGEST_TOKEN) {
    return NextResponse.json({ error: "Unauthorized gateway" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "Server is not configured" }, { status: 503 });

  const body = await req.json().catch(() => null);
  if (!body || !["BIN-01", "BIN-02"].includes(body.bin_code) ||
      typeof body.fill_percent !== "number" || body.fill_percent < 0 || body.fill_percent > 100) {
    return NextResponse.json({ error: "Expected bin_code BIN-01/BIN-02 and fill_percent 0–100" }, { status: 400 });
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: bin, error: binError } = await db.from("bins").select("id").eq("bin_code", body.bin_code).single();
  if (binError || !bin) return NextResponse.json({ error: "Bin not registered" }, { status: 404 });

  const { error } = await db.from("telemetry").insert({
    bin_id: bin.id, fill_percent: body.fill_percent,
    distance_cm: typeof body.distance_cm === "number" ? body.distance_cm : null,
    battery_percent: typeof body.battery_percent === "number" ? body.battery_percent : null,
    rssi: Number.isInteger(body.rssi) ? body.rssi : null,
    snr: typeof body.snr === "number" ? body.snr : null
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await db.from("gateway_status").insert({
    gateway_code: "GATEWAY-01", online: true,
    rssi: Number.isInteger(body.rssi) ? body.rssi : null,
    snr: typeof body.snr === "number" ? body.snr : null,
    last_seen_at: new Date().toISOString()
  });
  return NextResponse.json({ ok: true, bin_code: body.bin_code });
}