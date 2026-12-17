"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Activity, ArrowDownRight, ArrowUpRight, BatteryFull, Bell, CheckCircle2, ChevronDown, Clock3, Cloud, CloudOff, Leaf, MapPin, Menu, Radio, RefreshCw, Recycle, ShieldCheck, Signal, Sparkles, Trash2, TrendingUp, Wifi, WifiOff, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";

const MapView = dynamic(() => import("./map-view"), { ssr: false, loading: () => <div className="map-loading">Loading map…</div> });

type Bin = { id: string; bin_code: string; name: string; latitude: number | null; longitude: number | null; location_label: string | null; fill_percent: number; battery_percent: number | null; rssi: number | null; received_at: string | null };
type Reading = { fill_percent: number; received_at: string };
const demoBins: Bin[] = [
  { id: "demo-1", bin_code: "BIN-01", name: "Smart Bin 01", latitude: null, longitude: null, location_label: "Vasai–Virar · Sample location", fill_percent: 64, battery_percent: 92, rssi: -83, received_at: new Date(Date.now()-2*60000).toISOString() },
  { id: "demo-2", bin_code: "BIN-02", name: "Smart Bin 02", latitude: null, longitude: null, location_label: "Vasai–Virar · Sample location", fill_percent: 31, battery_percent: 86, rssi: -91, received_at: new Date(Date.now()-4*60000).toISOString() }
];

export default function Home() {
  const [mode, setMode] = useState<"admin"|"citizen">("admin");
  const [bins, setBins] = useState<Bin[]>(demoBins);
  const [gatewayOnline, setGatewayOnline] = useState(true);
  const [lastGateway, setLastGateway] = useState<string|null>(new Date(Date.now()-60000).toISOString());
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState(new Date());

  const refresh = useCallback(async () => {
    if (!supabase) { setConnected(false); return; }
    setLoading(true);
    const { data: binRows, error } = await supabase.from("bins").select("id,bin_code,name,latitude,longitude,location_label").eq("is_active", true).order("bin_code");
    if (!error && binRows) {
      const ids = binRows.map(b => b.id);
      const { data: readings } = ids.length ? await supabase.from("telemetry").select("bin_id,fill_percent,battery_percent,rssi,received_at").in("bin_id", ids).order("received_at", { ascending: false }).limit(30) : { data: [] as any[] };
      const latest = new Map<string, any>();
      for (const reading of readings ?? []) if (!latest.has(reading.bin_id)) latest.set(reading.bin_id, reading);
      setBins(binRows.map(b => {
        const r = latest.get(b.id);
        return { ...b, fill_percent: Number(r?.fill_percent ?? 0), battery_percent: r?.battery_percent == null ? null : Number(r.battery_percent), rssi: r?.rssi ?? null, received_at: r?.received_at ?? null };
      }));
      setConnected(true);
      const { data: gw } = await supabase.from("gateway_status").select("online,last_seen_at").order("last_seen_at", { ascending: false }).limit(1).maybeSingle();
      setGatewayOnline(Boolean(gw?.online && gw.last_seen_at && Date.now()-new Date(gw.last_seen_at).getTime() < 180000));
      setLastGateway(gw?.last_seen_at ?? null);
      setUpdated(new Date());
    } else setConnected(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const client = supabase;
    if (!client) return;
    const channel = client.channel("smart-bin-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "telemetry" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "bins" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "gateway_status" }, refresh)
      .subscribe();
    const interval = window.setInterval(refresh, 30000);
    return () => { window.clearInterval(interval); client.removeChannel(channel); };
  }, [refresh]);

  const average = bins.length ? Math.round(bins.reduce((n,b)=>n+b.fill_percent,0)/bins.length) : 0;
  const alerts = bins.filter(b=>b.fill_percent>=80).length;
  const allReadings = bins.length > 0 && bins.every(b=>b.received_at);
  const freshness = (value: string|null) => value ? Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/60000)) : null;
  const stamp = updated.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
  const chart = [36,42,39,51,46,58,55,61,56,64,60,average || 42];
  const points = chart.map((v,i)=>`${i*100/ (chart.length-1)},${90-v*0.8}`).join(" ");

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Recycle size={21}/></div><div><b>cleanloop</b><span>SMART CITY NETWORK</span></div></div>
      <div className="workspace"><span className="workspace-dot"/> VASAI–VIRAR <ChevronDown size={14}/></div>
      <div className="nav-label">WORKSPACE</div>
      <button className="nav-item active"><Activity size={18}/> Overview <span className="nav-pip"/></button>
      <button className="nav-item" onClick={()=>document.getElementById("bins")?.scrollIntoView({behavior:"smooth"})}><Trash2 size={18}/> Bin monitoring</button>
      <button className="nav-item" onClick={()=>document.getElementById("network")?.scrollIntoView({behavior:"smooth"})}><Radio size={18}/> Network health</button>
      <button className="nav-item" onClick={()=>document.getElementById("rewards")?.scrollIntoView({behavior:"smooth"})}><Sparkles size={18}/> Community rewards</button>
      <div className="nav-label second">MANAGE</div>
      <button className="nav-item" onClick={()=>setMode(mode==="admin"?"citizen":"admin")}><ShieldCheck size={18}/> Switch dashboard</button>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><Leaf size={17}/></div><b>A cleaner tomorrow.</b><p>Small actions. Smarter streets. A greener Vasai–Virar.</p><span>PROJECT CLEANLOOP · 2026</span></div><div className="profile-row"><div className="avatar">A</div><div><b>Project operator</b><span>Local preview</span></div><button className="more">···</button></div></div>
    </aside>

    <section className="main">
      <header className="topbar"><div className="crumb"><span>Workspace</span><b>/</b> Overview</div><div className="top-actions"><span className={connected?"live-pill":"demo-pill"}><i/>{connected?"LIVE DATA":"DEMO PREVIEW"}</span><button className="icon-button" aria-label="Refresh" onClick={refresh}><RefreshCw size={17} className={loading?"spin":""}/></button><button className="icon-button notification" aria-label="Notifications"><Bell size={17}/><i/></button><div className="top-avatar">A</div></div></header>

      <div className="content">
        <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> MUNICIPAL WASTE INTELLIGENCE</div><h1>Good morning<span className="heading-dot">.</span></h1><p>Your city at a glance. Here’s what’s happening across your smart-bin network.</p></div><div className="heading-right"><div className="date-chip"><span className="date-dot"/>{new Date().toLocaleDateString("en-IN",{weekday:"short",day:"2-digit",month:"short",year:"numeric"})}</div><button className="primary-button" onClick={()=>setMode(mode==="admin"?"citizen":"admin")}><ShieldCheck size={16}/>{mode==="admin"?"Admin view":"Citizen view"} <ChevronDown size={15}/></button></div></div>

        <div className="stat-grid">
          <div className="stat-card"><div className="stat-top"><span>REGISTERED BINS</span><span className="stat-icon green"><Trash2 size={17}/></span></div><div className="stat-number">{bins.length.toString().padStart(2,"0")}<small> / 02</small></div><div className="stat-foot"><span className="good-text"><CheckCircle2 size={13}/> Network capacity</span><span>2 locations planned</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>AVERAGE FILL LEVEL</span><span className="stat-icon amber"><Activity size={17}/></span></div><div className="stat-number">{average}<small>%</small></div><div className="stat-foot"><span className="muted">Across active bins</span><span className="mini-track"><i style={{width:average+"%"}}/></span></div></div>
          <div className="stat-card"><div className="stat-top"><span>COLLECTION ALERTS</span><span className="stat-icon coral"><Bell size={17}/></span></div><div className="stat-number">{alerts.toString().padStart(2,"0")}<small> active</small></div><div className="stat-foot"><span className={alerts?"warn-text":"good-text"}>{alerts?"Attention needed":"All bins below 80%"}</span><span>80% threshold</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>GATEWAY STATUS</span><span className="stat-icon blue"><Radio size={17}/></span></div><div className="stat-number status-number"><i className={gatewayOnline?"status-led":"status-led offline"}/>{gatewayOnline?"Online":"Offline"}</div><div className="stat-foot"><span className={gatewayOnline?"good-text":"warn-text"}>{gatewayOnline?"LoRa link responding":"No recent heartbeat"}</span><span>Gateway 01</span></div></div>
        </div>

        <div className="section-row"><div><h2>Network overview</h2><p>Live status of registered smart bins and LoRa coverage.</p></div><span className="subtle-label"><span className="tiny-live"/> AUTO-REFRESH · 30 SEC</span></div>
        <div className="overview-grid">
          <div className="panel map-panel"><div className="panel-heading"><div><h3>Bin locations</h3><p>Vasai–Virar municipal area</p></div><button className="small-select"><MapPin size={13}/> Map view <ChevronDown size={13}/></button></div><MapView bins={bins} demo={!connected}/><div className="map-legend"><span><i className="legend-green"/> Active bin</span><span><i className="legend-amber"/> Needs collection</span><span><i className="legend-grey"/> Gateway</span></div></div>
          <div className="panel network-panel" id="network"><div className="panel-heading"><div><h3>LoRa network</h3><p>Gateway diagnostics</p></div><span className={gatewayOnline?"online-tag":"offline-tag"}><i/>{gatewayOnline?"Operational":"Offline"}</span></div><div className="gateway-visual"><div className="gateway-rings"><div className="gateway-core"><Radio size={24}/></div></div><div className="gateway-name">GATEWAY-01</div><span className="gateway-caption">NodeMCU ESP8266 · SX1278</span></div><div className="network-metrics"><div><span>Last heartbeat</span><b>{freshness(lastGateway)===null?"—":freshness(lastGateway)===0?"Just now":freshness(lastGateway)+" min ago"}</b></div><div><span>Target range</span><b>100 metres</b></div><div><span>Connected nodes</span><b>{bins.length} / 2</b></div></div><div className="network-note"><Signal size={15}/><span>Signal strength is reported by each bin when telemetry arrives.</span></div></div>
        </div>

        <div className="section-row bins-section" id="bins"><div><h2>Smart bin monitoring</h2><p>Fill levels, device health and collection priority.</p></div><button className="text-button" onClick={refresh}>Refresh readings <RefreshCw size={14}/></button></div>
        <div className="bin-grid">{bins.map((bin)=>{const level=bin.fill_percent>=80?"high":bin.fill_percent>=60?"medium":"low";const age=freshness(bin.received_at);return <article className="bin-card" key={bin.id}><div className="bin-card-top"><div className="bin-id"><div className="bin-icon"><Trash2 size={18}/></div><div><b>{bin.bin_code}</b><span>{bin.name}</span></div></div><span className={age!==null&&age<3?"device-online":"device-muted"}><i/>{age!==null&&age<3?"Reporting":"No recent data"}</span></div><div className="fill-line"><div><span>FILL CAPACITY</span><b className={level+"-text"}>{Math.round(bin.fill_percent)}<small>%</small></b></div><div className="fill-bar"><i className={level} style={{width:Math.max(0,Math.min(100,bin.fill_percent))+"%"}}/></div></div><div className="bin-details"><div><span><BatteryFull size={14}/> Battery</span><b>{bin.battery_percent===null?"—":Math.round(bin.battery_percent)+"%"}</b></div><div><span><Signal size={14}/> LoRa RSSI</span><b>{bin.rssi===null?"—":bin.rssi+" dBm"}</b></div><div><span><Clock3 size={14}/> Last update</span><b>{age===null?"No data":age===0?"Just now":age+" min ago"}</b></div></div><div className="bin-card-bottom"><span className={level==="high"?"priority-high":level==="medium"?"priority-medium":"priority-low"}><i/>{level==="high"?"Collection needed":level==="medium"?"Monitor closely":"Normal level"}</span><button className="arrow-button" aria-label={"View "+bin.bin_code}>↗</button></div></article>})}</div>

        <div className="lower-grid"><div className="panel chart-panel"><div className="panel-heading"><div><h3>Waste fill trend</h3><p>Average fill level · illustrative until enough history is collected</p></div><span className="chart-period">12 POINTS</span></div><div className="chart-area"><div className="chart-y"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div><div className="chart-main"><div className="chart-gridlines"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Illustrative fill trend"><defs><linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#77c69a" stopOpacity=".28"/><stop offset="100%" stopColor="#77c69a" stopOpacity="0"/></linearGradient></defs><polygon points={"0,100 "+points+" 100,100"} fill="url(#areaFill)"/><polyline points={points} fill="none" stroke="#3b9c70" strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg><div className="chart-x"><span>Earlier</span><span>Recent</span></div></div></div></div>
          <div className="panel rewards-panel" id="rewards"><div className="panel-heading"><div><h3>Community rewards</h3><p>Make responsible disposal rewarding.</p></div><span className="reward-star"><Sparkles size={16}/></span></div><div className="reward-banner"><div className="reward-art"><Leaf size={27}/></div><div><b>Every good habit counts.</b><span>Reward points for verified waste deposits and community participation.</span></div></div><div className="reward-stats"><div><b>Points ledger</b><span>Supabase-backed records</span></div><div className="points-total">— <small>PTS</small></div></div><button className="reward-button" onClick={()=>alert("Rewards are in preview mode. User sign-in and verified deposit flows are the next build step.")}>Explore rewards <ArrowUpRight size={15}/></button></div></div>

        <footer><div className="footer-brand"><Recycle size={16}/> cleanloop</div><span>Built for a cleaner Vasai–Virar · Smart City initiative</span><span>Updated {stamp} IST</span></footer>
      </div>
    </section>
  </main>;
}