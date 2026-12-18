"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MapPin, Radio, Wifi } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Point = { id:string; label:string; latitude:number; longitude:number; created_at:string };
type Bin = { id:string; bin_code:string; estimated_latitude:number|null; estimated_longitude:number|null; location_match_score:number|null; location_updated_at:string|null };

export default function LocationSetupPage() {
  const router=useRouter();
  const [ready,setReady]=useState(false);
  const [allowed,setAllowed]=useState(false);
  const [points,setPoints]=useState<Point[]>([]);
  const [bins,setBins]=useState<Bin[]>([]);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [label,setLabel]=useState("");
  const [latitude,setLatitude]=useState("");
  const [longitude,setLongitude]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  async function load() {
    if(!supabase)return;
    const {data:{user}}=await supabase.auth.getUser();
    if(!user){router.replace("/login");return;}
    const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
    if(profile?.role!=="admin"){setAllowed(false);setReady(true);return;}
    setAllowed(true);
    const [{data:refs,error:refError},{data:binRows,error:binError}]=await Promise.all([
      supabase.from("wifi_reference_points").select("id,label,latitude,longitude,created_at").order("created_at"),
      supabase.from("bins").select("id,bin_code,estimated_latitude,estimated_longitude,location_match_score,location_updated_at").order("bin_code")
    ]);
    if(refError||binError){setError(refError?.message||binError?.message||"Could not load location data.");setReady(true);return;}
    const next=refs??[];setPoints(next);setBins(binRows??[]);
    if(next.length){
      const {data:samples}=await supabase.from("wifi_fingerprint_samples").select("reference_point_id");
      const totals:Record<string,number>={};for(const s of samples??[])totals[s.reference_point_id]=(totals[s.reference_point_id]??0)+1;setCounts(totals);
    }
    setReady(true);
  }
  useEffect(()=>{void load();},[]);

  async function createPoint(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    const lat=Number(latitude),lon=Number(longitude);
    if(!Number.isFinite(lat)||lat < -90||lat > 90||!Number.isFinite(lon)||lon < -180||lon > 180){setError("Enter valid latitude and longitude values.");return;}
    setBusy(true);setError("");setMessage("");
    const {data:{user}}=await supabase.auth.getUser();
    const {error:insertError}=await supabase.from("wifi_reference_points").insert({label:label.trim(),latitude:lat,longitude:lon,created_by:user?.id??null});
    if(insertError)setError(insertError.message);
    else{setLabel("");setLatitude("");setLongitude("");setMessage("Reference point saved. It becomes usable after a calibration scan is received from a bin.");await load();}
    setBusy(false);
  }

  if(!ready)return <main className="auth-shell"><section className="auth-card"><h1>Loading location setup…</h1></section></main>;
  if(!allowed)return <main className="auth-shell"><section className="auth-card"><h1>Administrator access required</h1><p className="auth-subtitle">Sign in with the project administrator account to configure location estimation.</p><Link href="/" className="primary-button auth-submit">Back to dashboard</Link></section></main>;

  return <main className="citizen-shell"><header className="citizen-top"><div className="auth-brand"><div className="brand-mark"><Wifi size={20}/></div><div><b>SwacchConnect</b><span>LOCATION ESTIMATION SETUP</span></div></div><Link href="/" className="text-button"><ArrowLeft size={15}/> Dashboard</Link></header>
    <section className="citizen-content">
      <div className="citizen-welcome"><div><p className="eyebrow">GPS-FREE LOCATION SYSTEM</p><h1>Wi-Fi fingerprint setup</h1><p>Create known reference points. Later, the ESP32 nodes will scan nearby access points and send BSSID + RSSI observations over LoRa.</p></div><div className="points-card"><Radio size={20}/><span>GPS MODULES</span><b>0</b><small>REQUIRED</small></div></div>
      <div className="panel" style={{padding:24,marginBottom:20}}><div className="panel-heading"><div><h3>Add a reference point</h3><p>Use a known map coordinate for a fixed calibration location. This is setup data, not a GPS reading from the bin.</p></div><MapPin size={20}/></div>
        <form onSubmit={createPoint} className="admin-award">
          <label>Point label<input value={label} onChange={e=>setLabel(e.target.value)} required minLength={2} maxLength={80} placeholder="e.g. Municipal office gate"/></label>
          <label>Latitude<input inputMode="decimal" value={latitude} onChange={e=>setLatitude(e.target.value)} required placeholder="19.4550"/></label>
          <label>Longitude<input inputMode="decimal" value={longitude} onChange={e=>setLongitude(e.target.value)} required placeholder="72.8050"/></label>
          <button className="reward-button" disabled={busy}>{busy?"Saving…":"Save reference point"}</button>
        </form>
        {error&&<p className="auth-error" role="alert">{error}</p>}{message&&<p className="auth-message" role="status">{message}</p>}
      </div>
      <div className="panel" style={{padding:24,marginBottom:20}}><div className="panel-heading"><div><h3>Calibration reference points</h3><p>Each point needs several Wi-Fi access points recorded by the ESP32 during calibration.</p></div><span className="chart-period">{points.length} POINTS</span></div>
        {points.length?points.map(p=><div className="ledger-row" key={p.id}><div><b>{p.label}</b><span>{p.latitude.toFixed(6)}, {p.longitude.toFixed(6)} · {counts[p.id]??0} Wi-Fi samples</span><small>{p.id}</small></div><span>{(counts[p.id]??0)>=3?"Fingerprint started":"Awaiting scan"}</span></div>):<p className="empty-note">No reference points yet. Add at least three known locations to build a useful fingerprint map.</p>}
      </div>
      <div className="panel" style={{padding:24}}><div className="panel-heading"><div><h3>Current bin estimates</h3><p>Estimates appear only after matching at least three access points.</p></div></div>
        {bins.map(b=><div className="ledger-row" key={b.id}><div><b>{b.bin_code}</b><span>{b.estimated_latitude==null?"No estimate yet":b.estimated_latitude.toFixed(6)+", "+(b.estimated_longitude??0).toFixed(6)+" · "+(b.location_match_score??0)+"/100 match score"}</span></div><span>{b.location_updated_at?new Date(b.location_updated_at).toLocaleString("en-IN"):"Awaiting observations"}</span></div>)}
      </div>
      <p className="citizen-foot">Wi-Fi fingerprint matching is approximate, not GPS. LoRa RSSI/SNR describe radio-link quality and do not independently provide coordinates.</p>
    </section>
  </main>;
}
