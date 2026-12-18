"use client";

import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, MapPin } from "lucide-react";

type Bin = { id:string; bin_code:string; name:string; latitude:number|null; longitude:number|null; estimated_latitude?:number|null; estimated_longitude?:number|null; location_match_score?:number|null; location_method?:string|null; fill_percent:number|null; location_label:string|null };
const binIcon = (level:number) => L.divIcon({
  className: "swacchconnect-marker-wrap",
  html: `<div class="swacchconnect-marker ${level>=80?"marker-alert":level>=60?"marker-warn":"marker-ok"}"><span></span></div>`,
  iconSize:[28,28], iconAnchor:[14,14]
});
function Recenter({ bins, userPosition }:{bins:Bin[];userPosition?:{latitude:number;longitude:number}|null}) {
  const map=useMap();
  useEffect(()=>{
    const located=bins.flatMap(b=>b.latitude!==null&&b.longitude!==null?[[b.latitude,b.longitude] as [number,number]]:b.estimated_latitude!=null&&b.estimated_longitude!=null?[[b.estimated_latitude,b.estimated_longitude] as [number,number]]:[]);
    if(userPosition) located.push([userPosition.latitude,userPosition.longitude]);
    if(located.length===1)map.setView(located[0],14);
    else if(located.length>1)map.fitBounds(located,{padding:[40,40],maxZoom:14});
  },[bins,map,userPosition]);
  return null;
}
function ResizeMapOnFullscreen() {
  const map = useMap();
  useEffect(() => {
    const resize = () => window.requestAnimationFrame(() => map.invalidateSize());
    document.addEventListener("fullscreenchange", resize);
    return () => document.removeEventListener("fullscreenchange", resize);
  }, [map]);
  return null;
}

export default function MapView({bins,demo,userPosition}:{bins:Bin[];demo:boolean;userPosition?:{latitude:number;longitude:number}|null}) {
  const center:[number,number]=[19.455,72.805];
  const wrapRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  async function toggleFullscreen() {
    if (!wrapRef.current) return;
    try {
      if (document.fullscreenElement === wrapRef.current) await document.exitFullscreen();
      else await wrapRef.current.requestFullscreen();
    } catch (error) {
      console.error("Could not change map fullscreen mode", error);
    }
  }
  return <div className="map-wrap" ref={wrapRef}><MapContainer center={center} zoom={12} scrollWheelZoom={true} zoomControl={true}>
    <ResizeMapOnFullscreen/>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
    <Recenter bins={bins} userPosition={userPosition}/>
    {userPosition&&<CircleMarker center={[userPosition.latitude,userPosition.longitude]} radius={8} pathOptions={{color:"#ffffff",weight:3,fillColor:"#397bd8",fillOpacity:1}}><Popup>Your current location</Popup></CircleMarker>}
    {bins.filter(b=>b.latitude!==null&&b.longitude!==null).map(b=><Marker key={b.id} position={[b.latitude!,b.longitude!]} icon={binIcon(b.fill_percent ?? 0)}><Popup><b>{b.bin_code}</b><br/>Verified installation location<br/>Fill: {b.fill_percent===null?"No reading":`${Math.round(b.fill_percent)}%`}</Popup></Marker>)}
    {bins.filter(b=>b.latitude===null&&b.longitude===null&&b.estimated_latitude!=null&&b.estimated_longitude!=null).map(b=><CircleMarker key={b.id} center={[b.estimated_latitude!,b.estimated_longitude!]} radius={10} pathOptions={{color:"#8b6ad9",weight:2,dashArray:"4 4",fillColor:"#a78bfa",fillOpacity:.35}}><Popup><b>{b.bin_code}</b><br/>Approximate Wi-Fi fingerprint estimate<br/>Confidence: {b.location_match_score ?? "—"}%<br/>Not GPS-verified</Popup></CircleMarker>)}
  </MapContainer><button type="button" className="map-fullscreen-button" onClick={toggleFullscreen} aria-label={isFullscreen ? "Exit fullscreen map" : "View fullscreen map"} title={isFullscreen ? "Exit fullscreen" : "Fullscreen map"}>{isFullscreen ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}<span>{isFullscreen ? "Exit fullscreen" : "Fullscreen"}</span></button>{bins.every(b=>(b.latitude===null||b.longitude===null)&&(b.estimated_latitude==null||b.estimated_longitude==null))&&<div className="map-empty"><div className="map-empty-icon"><MapPin size={19}/></div><b>Location estimates pending</b><span>Add Wi-Fi reference points and collect calibration scans. No GPS hardware is required.</span></div>}{demo&&<span className="map-demo-tag">DEMO MAP · VASAI–VIRAR</span>}</div>;
}