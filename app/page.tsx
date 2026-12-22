"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import dynamic from "next/dynamic";
import { Activity, BatteryFull, Bell, CheckCircle2, Clock3, Leaf, LogOut, MapPin, Moon, Radio, RefreshCw, Recycle, ShieldCheck, Signal, Sparkles, Sun, Trash2, Wifi, WifiOff } from "lucide-react";
import { supabase } from "@/lib/supabase";

const MapView = dynamic(() => import("./map-view"), { ssr: false, loading: () => <div className="map-loading">Loading map…</div> });

type Bin = { id: string; bin_code: string; name: string; latitude: number | null; longitude: number | null; estimated_latitude?: number | null; estimated_longitude?: number | null; location_match_score?: number | null; location_method?: string | null; location_updated_at?: string | null; location_label: string | null; fill_percent: number | null; battery_percent: number | null; rssi: number | null; received_at: string | null };
type Reading = { bin_id: string; fill_percent: number; received_at: string };
type Reward = { points: number; reason: string; created_at: string };
type Person = { id: string; display_name: string | null };

const minsAgo = (value: string | null) => value ? Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000)) : null;
const dateTime = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<"admin" | "civilian">("civilian");
  const [profileName, setProfileName] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [bins, setBins] = useState<Bin[]>([]);
  const [history, setHistory] = useState<Reading[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedUser, setSelectedUser] = useState("");
  const [awardPoints, setAwardPoints] = useState("10");
  const [awardReason, setAwardReason] = useState("Verified community contribution");
  const [gatewayOnline, setGatewayOnline] = useState(false);
  const [lastGateway, setLastGateway] = useState<string | null>(null);
  const [gatewayMetrics, setGatewayMetrics] = useState<{rssi:number|null;snr:number|null}>({rssi:null,snr:null});
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [userPosition, setUserPosition] = useState<{latitude:number;longitude:number}|null>(null);
  const [locationMessage, setLocationMessage] = useState("");
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("swacchconnect-theme");
    const dark = saved === "dark";
    setDarkMode(dark);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);

  function toggleTheme() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("swacchconnect-theme", next ? "dark" : "light");
  }

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    updateOnline();
    return () => { window.removeEventListener("online", updateOnline); window.removeEventListener("offline", updateOnline); };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) { setAuthReady(true); router.replace("/login"); return; }
    let alive = true;
    const loadProfile = async (activeUser: User) => {
      const { data } = await client.from("profiles").select("role,display_name").eq("id", activeUser.id).maybeSingle();
      if (!alive) return;
      setUser(activeUser);
      setRole(data?.role === "admin" ? "admin" : "civilian");
      setProfileName(data?.display_name || activeUser.email || "SwacchConnect member");
      setAuthReady(true);
    };
    client.auth.getSession().then(({ data }) => {
      if (!alive) return;
      if (data.session?.user) void loadProfile(data.session.user);
      else { setAuthReady(true); router.replace("/login"); }
    });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (session?.user) void loadProfile(session.user);
      else if (alive) { setUser(null); setRole("civilian"); setAuthReady(true); router.replace("/login"); }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [router]);

  const refresh = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true); setError("");
    try {
      const { data: binRows, error: binError } = await supabase.from("bins")
        .select("id,bin_code,name,latitude,longitude,estimated_latitude,estimated_longitude,location_match_score,location_method,location_updated_at,location_label").eq("is_active", true).order("bin_code");
      if (binError) throw binError;
      const ids = (binRows ?? []).map((b: any) => b.id);
      const { data: readings, error: readingError } = ids.length
        ? await supabase.from("telemetry").select("bin_id,fill_percent,battery_percent,rssi,received_at").in("bin_id", ids).order("received_at", { ascending: false }).limit(100)
        : { data: [], error: null };
      if (readingError) throw readingError;
      const latest = new Map<string, any>();
      for (const r of readings ?? []) if (!latest.has(r.bin_id)) latest.set(r.bin_id, r);
      setBins((binRows ?? []).map((b: any) => {
        const r = latest.get(b.id);
        return { ...b, fill_percent: r ? Number(r.fill_percent) : null, battery_percent: r?.battery_percent == null ? null : Number(r.battery_percent), rssi: r?.rssi ?? null, received_at: r?.received_at ?? null };
      }));
      setHistory([...(readings ?? [])].reverse().map((r: any) => ({ ...r, fill_percent: Number(r.fill_percent) })));
      const { data: gw } = await supabase.from("gateway_status").select("online,last_seen_at,rssi,snr").order("last_seen_at", { ascending: false }).limit(1).maybeSingle();
      setGatewayOnline(Boolean(gw?.online && gw.last_seen_at && Date.now() - new Date(gw.last_seen_at).getTime() < 180000));
      setLastGateway(gw?.last_seen_at ?? null);
      setGatewayMetrics({rssi:gw?.rssi ?? null,snr:gw?.snr == null ? null : Number(gw.snr)});
      const { data: rewardRows } = await supabase.from("reward_transactions").select("points,reason,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
      setRewards(rewardRows ?? []);
      if (role === "admin") {
        const [{ data: events }, { data: members }] = await Promise.all([
          supabase.from("collection_events").select("id,bin_id,collected_at,fill_percent_before,notes,bins(bin_code,name)").order("collected_at", { ascending: false }).limit(20),
          supabase.from("profiles").select("id,display_name").order("display_name")
        ]);
        setCollections(events ?? []);
        setPeople(members ?? []);
        if (!selectedUser && members?.[0]?.id) setSelectedUser(members[0].id);
      }
      setConnected(true); setUpdated(new Date());
    } catch (e) {
      setConnected(false);
      try {
        const cached = localStorage.getItem("swacchconnect-public-cache");
        if (cached) {
          const snapshot = JSON.parse(cached);
          if (Array.isArray(snapshot.bins) && Array.isArray(snapshot.history)) {
            setBins(snapshot.bins);
            setHistory(snapshot.history);
            setGatewayOnline(Boolean(snapshot.gatewayOnline));
            setLastGateway(snapshot.lastGateway ?? null);
            setGatewayMetrics(snapshot.gatewayMetrics ?? {rssi:null,snr:null});
          }
        }
      } catch { /* Ignore invalid or unavailable local cache. */ }
      setError(online ? (e instanceof Error ? e.message : "Could not load the database.") : "Offline — showing the last saved public sensor snapshot.");
    } finally { setLoading(false); }
  }, [user, role, selectedUser]);

  useEffect(() => {
    if (!authReady || !user) return;
    void refresh();
    const client = supabase;
    if (!client) return;
    const channel = client.channel("swacchconnect-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "telemetry" }, () => void refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "bins" }, () => void refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "gateway_status" }, () => void refresh())
      .subscribe();
    const interval = window.setInterval(() => void refresh(), 30000);
    return () => { window.clearInterval(interval); void client.removeChannel(channel); };
  }, [authReady, user, refresh]);

  useEffect(() => {
    if (!connected || !bins.length) return;
    try {
      localStorage.setItem("swacchconnect-public-cache", JSON.stringify({
        bins, history, gatewayOnline, lastGateway, gatewayMetrics, savedAt: Date.now()
      }));
    } catch { /* Storage may be unavailable or full; live dashboard still works. */ }
  }, [connected, bins, history, gatewayOnline, lastGateway, gatewayMetrics]);

  const average = useMemo(() => {
    const measured = bins.filter(b => b.fill_percent !== null);
    return measured.length ? Math.round(measured.reduce((sum, b) => sum + (b.fill_percent ?? 0), 0) / measured.length) : null;
  }, [bins]);
  const alerts = bins.filter(b => (b.fill_percent ?? 0) >= 80).length;
  const rewardBalance = rewards.reduce((sum, r) => sum + r.points, 0);
  const chartReadings = history.slice(-12);
  const chartPoints = chartReadings.map((r, i) => `${chartReadings.length <= 1 ? 50 : i * 100 / (chartReadings.length - 1)},${90 - r.fill_percent * 0.8}`).join(" ");
  const stamp = updated?.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) ?? "—";

  function findNearbyBins() {
    if (!navigator.geolocation) { setLocationMessage("Location is not supported by this browser."); return; }
    setLocationMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      position => {
        setUserPosition({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocationMessage("Your location is shown on this map only; it is not saved.");
      },
      () => setLocationMessage("Location permission was unavailable. You can still browse registered bins."),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }
  async function signOut() {
    if (supabase) await supabase.auth.signOut();
    router.replace("/login");
  }
  async function recordCollection(bin: Bin) {
    if (!supabase || !user || role !== "admin") return;
    const { error } = await supabase.from("collection_events").insert({ bin_id: bin.id, collected_by: user.id, fill_percent_before: bin.fill_percent, notes: "Collection recorded by municipal operator" });
    if (error) window.alert(error.message); else await refresh();
  }
  async function editLocation(bin: Bin) {
    if (!supabase || role !== "admin") return;
    const latText = window.prompt(`Latitude for ${bin.bin_code} (leave blank to cancel)`, bin.latitude?.toString() ?? "");
    if (latText === null || !latText.trim()) return;
    const lonText = window.prompt(`Longitude for ${bin.bin_code}`, bin.longitude?.toString() ?? "");
    if (lonText === null || !lonText.trim()) return;
    const latitude = Number(latText), longitude = Number(lonText);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      window.alert("Enter valid latitude (-90 to 90) and longitude (-180 to 180)."); return;
    }
    const location_label = window.prompt("Location label (e.g. street / landmark)", bin.location_label ?? "") ?? bin.location_label;
    const { error } = await supabase.from("bins").update({ latitude, longitude, location_label }).eq("id", bin.id);
    if (error) window.alert(error.message); else await refresh();
  }
  async function award() {
    if (!supabase || role !== "admin" || !selectedUser) return;
    const points = Number(awardPoints);
    if (!Number.isInteger(points) || points < 1 || points > 5000) { window.alert("Enter points between 1 and 5000."); return; }
    const { error } = await supabase.from("reward_transactions").insert({ user_id: selectedUser, points, reason: awardReason.trim() || "Community contribution" });
    if (error) window.alert(error.message); else { window.alert("Reward points recorded."); await refresh(); }
  }

  if (!authReady || !user) return <main className="auth-shell"><section className="auth-card"><div className="brand-mark"><Recycle size={22}/></div><h1>Loading SwacchConnect…</h1><p>Checking your secure session.</p></section></main>;

  if (role === "civilian") return <main className="citizen-shell">
    <header className="citizen-top"><div className="auth-brand"><div className="brand-mark"><Recycle size={20}/></div><div><b>SwacchConnect</b><span>COMMUNITY DASHBOARD</span></div></div><div className="citizen-user"><span>{profileName}</span><button className="icon-button" onClick={toggleTheme} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title={darkMode ? "Light mode" : "Dark mode"}>{darkMode ? <Sun size={17}/> : <Moon size={17}/>}</button><button className="icon-button" onClick={signOut} aria-label="Sign out"><LogOut size={17}/></button></div></header>
    <section className="citizen-content">
      <div className="citizen-welcome"><div><p className="eyebrow">VASAI–VIRAR · COMMUNITY NETWORK</p><h1>Small actions. Cleaner streets.</h1><p>Check registered smart bins and keep track of your verified community reward points.</p></div><div className="points-card"><Sparkles size={20}/><span>YOUR POINT BALANCE</span><b>{rewardBalance.toLocaleString("en-IN")}</b><small>POINTS</small></div></div>
      <div className="citizen-stats"><div className="stat-card"><span>REGISTERED BINS</span><b>{bins.length} / 2</b></div><div className="stat-card"><span>NETWORK STATUS</span><b>{gatewayOnline ? "Online" : "No recent heartbeat"}</b></div><div className="stat-card"><span>DATA CONNECTION</span><b>{connected ? "Connected" : "Unavailable"}</b></div></div>
      <div className="panel citizen-map"><div className="panel-heading"><div><h3>Registered smart bins</h3><p>Only verified installation coordinates are shown.</p></div><div className="citizen-map-actions"><button className="text-button" onClick={findNearbyBins}><MapPin size={13}/> Find nearby</button><button className="icon-button" onClick={()=>void refresh()} aria-label="Refresh"><RefreshCw size={16}/></button></div></div><MapView bins={bins as any} demo={false} userPosition={userPosition}/>{locationMessage&&<p className="empty-note">{locationMessage}</p>}</div>
      <div className="citizen-columns"><section className="panel"><div className="panel-heading"><div><h3>Bin status</h3><p>Most recent sensor reading, if available.</p></div></div>{bins.map(bin=><div className="citizen-bin" key={bin.id}><div><b>{bin.bin_code}</b><span>{bin.location_label || "Location not published yet"}</span></div><strong>{bin.fill_percent === null ? "Awaiting data" : `${Math.round(bin.fill_percent)}% full`}</strong></div>)}</section><section className="panel"><div className="panel-heading"><div><h3>Your reward history</h3><p>Points credited by the project operator.</p></div></div>{rewards.length ? rewards.map((r,i)=><div className="ledger-row" key={i}><div><b>{r.reason}</b><span>{dateTime(r.created_at)}</span></div><strong className={r.points>0?"good-text":"warn-text"}>{r.points>0?"+":""}{r.points} pts</strong></div>) : <p className="empty-note">No reward transactions yet. Points will appear here after a verified contribution is recorded.</p>}</section></div>
      <p className="citizen-foot">SwacchConnect · Vasai–Virar · {online ? "You are online" : "Offline — showing the last loaded view"} <span>Updated {stamp}</span></p>
    </section>
  </main>;

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Recycle size={21}/></div><div><b>swacchconnect</b><span>SMART CITY NETWORK</span></div></div>
      <div className="workspace"><span className="workspace-dot"/> VASAI–VIRAR <ShieldCheck size={14}/></div>
      <div className="nav-label">ADMIN WORKSPACE</div>
      <button className="nav-item active"><Activity size={18}/> Overview <span className="nav-pip"/></button>
      <button className="nav-item" onClick={()=>document.getElementById("bins")?.scrollIntoView({behavior:"smooth"})}><Trash2 size={18}/> Bin monitoring</button>
      <button className="nav-item" onClick={()=>document.getElementById("network")?.scrollIntoView({behavior:"smooth"})}><Radio size={18}/> Network health</button>
      <Link className="nav-item" href="/location"><MapPin size={18}/> Wi-Fi location setup</Link>
      <button className="nav-item" onClick={()=>document.getElementById("rewards")?.scrollIntoView({behavior:"smooth"})}><Sparkles size={18}/> Rewards management</button>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><Leaf size={17}/></div><b>Municipal operator</b><p>Manage the two-bin LoRa network and community rewards.</p><span>PROJECT SWACCHCONNECT · 2026</span></div><div className="profile-row"><div className="avatar">{profileName.slice(0,1).toUpperCase()}</div><div><b>{profileName}</b><span>Administrator</span></div><button className="more" onClick={signOut} aria-label="Sign out"><LogOut size={15}/></button></div></div>
    </aside>
    <section className="main">
      <header className="topbar"><div className="crumb"><span>Admin</span><b>/</b> Overview</div><div className="top-actions"><span className={connected?"live-pill":"demo-pill"}><i/>{connected?"DATABASE CONNECTED":"DATABASE UNAVAILABLE"}</span><span className="subtle-label">{online?<Wifi size={13}/> : <WifiOff size={13}/>} {online?"ONLINE":"OFFLINE"}</span><button className="icon-button" aria-label="Refresh" onClick={()=>void refresh()}><RefreshCw size={17} className={loading?"spin":""}/></button><button className="icon-button" onClick={toggleTheme} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title={darkMode ? "Light mode" : "Dark mode"}>{darkMode ? <Sun size={17}/> : <Moon size={17}/>}</button><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={17}/></button></div></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> MUNICIPAL WASTE INTELLIGENCE</div><h1>Network overview<span className="heading-dot">.</span></h1><p>Live operational data for the two registered SwacchConnect bins.</p></div><div className="heading-right"><div className="date-chip"><span className="date-dot"/>{new Date().toLocaleDateString("en-IN",{weekday:"short",day:"2-digit",month:"short",year:"numeric"})}</div><button className="primary-button" onClick={()=>void refresh()}><RefreshCw size={15}/> Refresh data</button></div></div>
        {error && <div className="error-banner" role="alert">{error}</div>}
        {!online && <div className="offline-banner"><WifiOff size={15}/> Offline — live data is paused. Reconnect to sync the dashboard.</div>}
        <div className="stat-grid">
          <div className="stat-card"><div className="stat-top"><span>REGISTERED BINS</span><span className="stat-icon green"><Trash2 size={17}/></span></div><div className="stat-number">{bins.length.toString().padStart(2,"0")}<small> / 02</small></div><div className="stat-foot"><span className="good-text"><CheckCircle2 size={13}/> Registered devices</span><span>2 configured</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>AVERAGE FILL LEVEL</span><span className="stat-icon amber"><Activity size={17}/></span></div><div className="stat-number">{average===null?"—":average}<small>{average===null?"":"%"}</small></div><div className="stat-foot"><span className="muted">{average===null?"Waiting for telemetry":"Measured bins only"}</span><span className="mini-track"><i style={{width:(average??0)+"%"}}/></span></div></div>
          <div className="stat-card"><div className="stat-top"><span>COLLECTION ALERTS</span><span className="stat-icon coral"><Bell size={17}/></span></div><div className="stat-number">{alerts.toString().padStart(2,"0")}<small> active</small></div><div className="stat-foot"><span className={alerts?"warn-text":"good-text"}>{alerts?"Attention needed":"No urgent alerts"}</span><span>80% threshold</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>GATEWAY STATUS</span><span className="stat-icon blue"><Radio size={17}/></span></div><div className="stat-number status-number"><i className={gatewayOnline?"status-led":"status-led offline"}/>{gatewayOnline?"Online":"Offline"}</div><div className="stat-foot"><span className={gatewayOnline?"good-text":"warn-text"}>{gatewayOnline?"Heartbeat received":"No recent heartbeat"}</span><span>GATEWAY-01</span></div></div>
        </div>
        <div className="section-row"><div><h2>Network map</h2><p>Actual bin positions are shown once installation coordinates are saved.</p></div><span className="subtle-label">VASAI–VIRAR MUNICIPAL AREA</span></div>
        <div className="overview-grid">
          <div className="panel map-panel"><div className="panel-heading"><div><h3>Registered bin locations</h3><p>OpenStreetMap · verified coordinates only</p></div><span className="subtle-label">2 BINS MAX</span></div><MapView bins={bins as any} demo={false}/><div className="map-legend"><span><i className="legend-green"/> Normal</span><span><i className="legend-amber"/> Monitor</span><span><i className="legend-grey"/> Gateway</span></div></div>
          <div className="panel network-panel" id="network"><div className="panel-heading"><div><h3>LoRa network</h3><p>Gateway diagnostics</p></div><span className={gatewayOnline?"online-tag":"offline-tag"}><i/>{gatewayOnline?"Operational":"Offline"}</span></div><div className="gateway-visual"><div className="gateway-rings"><div className="gateway-core"><Radio size={24}/></div></div><div className="gateway-name">GATEWAY-01</div><span className="gateway-caption">NodeMCU ESP8266 · SX1278</span></div><div className="network-metrics"><div><span>Last heartbeat</span><b>{minsAgo(lastGateway)===null?"No data":minsAgo(lastGateway)===0?"Just now":minsAgo(lastGateway)+" min ago"}</b></div><div><span>Gateway RSSI</span><b>{gatewayMetrics.rssi===null?"—":gatewayMetrics.rssi+" dBm"}</b></div><div><span>Gateway SNR</span><b>{gatewayMetrics.snr===null?"—":gatewayMetrics.snr+" dB"}</b></div><div><span>Reporting bins</span><b>{bins.filter(b=>minsAgo(b.received_at)!==null&&minsAgo(b.received_at)!<3).length} / 2</b></div></div><div className="network-note"><Signal size={15}/><span>RSSI and SNR are taken from the latest received telemetry packets.</span></div></div>
        </div>
        <div className="section-row bins-section" id="bins"><div><h2>Smart bin monitoring</h2><p>Sensor readings, device health and municipal collection actions.</p></div><span className="subtle-label">AUTO-REFRESH · 30 SEC</span></div>
        <div className="bin-grid">{bins.map(bin=>{const age=minsAgo(bin.received_at);const fill=bin.fill_percent;const level=fill===null?"unknown":fill>=80?"high":fill>=60?"medium":"low";return <article className="bin-card" key={bin.id}><div className="bin-card-top"><div className="bin-id"><div className="bin-icon"><Trash2 size={18}/></div><div><b>{bin.bin_code}</b><span>{bin.name}</span></div></div><span className={age!==null&&age<3?"device-online":"device-muted"}><i/>{age!==null&&age<3?"Reporting":"No recent data"}</span></div><div className="fill-line"><div><span>FILL CAPACITY</span><b className={level+"-text"}>{fill===null?"—":Math.round(fill)}<small>{fill===null?"":"%"}</small></b></div><div className="fill-bar"><i className={level==="unknown"?"low":level} style={{width:Math.max(0,Math.min(100,fill??0))+"%"}}/></div></div><div className="bin-details"><div><span><BatteryFull size={14}/> Battery</span><b>{bin.battery_percent===null?"—":Math.round(bin.battery_percent)+"%"}</b></div><div><span><Signal size={14}/> LoRa RSSI</span><b>{bin.rssi===null?"—":bin.rssi+" dBm"}</b></div><div><span><Clock3 size={14}/> Last update</span><b>{age===null?"No data":age===0?"Just now":age+" min ago"}</b></div></div><div className="bin-card-bottom"><span className={level==="high"?"priority-high":level==="medium"?"priority-medium":"priority-low"}><i/>{level==="high"?"Collection needed":level==="medium"?"Monitor closely":fill===null?"Awaiting sensor":"Normal level"}</span><div className="bin-actions"><button className="text-button" onClick={()=>void editLocation(bin)}><MapPin size={13}/> Set location</button><button className="arrow-button" onClick={()=>void recordCollection(bin)} title="Record collection"><CheckCircle2 size={15}/></button></div></div><small className="bin-location">{bin.location_label||"No installation location saved"}</small></article>})}</div>
        <div className="lower-grid"><div className="panel chart-panel"><div className="panel-heading"><div><h3>Recent sensor history</h3><p>Actual readings received from both bins · newest 100 stored</p></div><span className="chart-period">{history.length} READINGS</span></div>{chartReadings.length?<div className="chart-area"><div className="chart-y"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div><div className="chart-main"><div className="chart-gridlines"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Recent actual sensor readings"><polyline points={chartPoints} fill="none" stroke="#3b9c70" strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg><div className="chart-x"><span>{dateTime(chartReadings[0].received_at)}</span><span>{dateTime(chartReadings[chartReadings.length-1].received_at)}</span></div></div></div>:<p className="empty-note">No telemetry history yet. This chart will populate automatically when the gateway sends readings.</p>}</div>
          <div className="panel rewards-panel" id="rewards"><div className="panel-heading"><div><h3>Community rewards</h3><p>Issue points for verified participation.</p></div><span className="reward-star"><Sparkles size={16}/></span></div><div className="reward-banner"><div className="reward-art"><Leaf size={27}/></div><div><b>Transparent points ledger.</b><span>Every credit is recorded against a registered civilian account.</span></div></div><div className="reward-stats"><div><b>Registered member accounts</b><span>Profiles from Supabase Auth</span></div><div className="points-total">{people.length}<small> USERS</small></div></div><div className="admin-award"><label>Member<select value={selectedUser} onChange={e=>setSelectedUser(e.target.value)}><option value="">Select member</option>{people.filter(p=>p.id!==user.id).map(p=><option key={p.id} value={p.id}>{p.display_name||p.id.slice(0,8)}</option>)}</select></label><label>Points<input type="number" min="1" max="5000" value={awardPoints} onChange={e=>setAwardPoints(e.target.value)}/></label><label>Reason<input value={awardReason} onChange={e=>setAwardReason(e.target.value)} maxLength={120}/></label><button className="reward-button" onClick={()=>void award()} disabled={!selectedUser}>Credit reward points <Sparkles size={15}/></button></div></div></div>
        <div className="panel history-panel"><div className="panel-heading"><div><h3>Collection history</h3><p>Municipal collection records.</p></div><span className="chart-period">{collections.length} EVENTS</span></div>{collections.length?collections.map(event=><div className="ledger-row" key={event.id}><div><b>{event.bins?.bin_code||"Smart bin"} · Collection recorded</b><span>{dateTime(event.collected_at)}{event.fill_percent_before===null?"":` · ${Math.round(Number(event.fill_percent_before))}% before collection`}</span></div><span>{event.notes||"Completed"}</span></div>):<p className="empty-note">No collections recorded yet. Use the check button on a bin card after the physical bin has been emptied.</p>}</div>
        <footer><div className="footer-brand"><Recycle size={16}/> swacchconnect</div><span>Built for a cleaner Vasai–Virar · Two-bin LoRa network</span><span>Updated {stamp} IST</span></footer>
      </div>
    </section>
  </main>;
}
