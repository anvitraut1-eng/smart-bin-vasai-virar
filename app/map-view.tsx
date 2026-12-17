"use client";

import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import { MapPin } from "lucide-react";

type Bin = { id:string; bin_code:string; name:string; latitude:number|null; longitude:number|null; fill_percent:number|null; location_label:string|null };
const binIcon = (level:number) => L.divIcon({
  className: "cleanloop-marker-wrap",
  html: `<div class="cleanloop-marker ${level>=80?"marker-alert":level>=60?"marker-warn":"marker-ok"}"><span></span></div>`,
  iconSize:[28,28], iconAnchor:[14,14]
});
function Recenter({ bins, userPosition }:{bins:Bin[];userPosition?:{latitude:number;longitude:number}|null}) {
  const map=useMap();
  useEffect(()=>{
    const located=bins.filter(b=>b.latitude!==null&&b.longitude!==null).map(b=>[b.latitude!,b.longitude!] as [number,number]);
    if(userPosition) located.push([userPosition.latitude,userPosition.longitude]);
    if(located.length===1)map.setView(located[0],14);
    else if(located.length>1)map.fitBounds(located,{padding:[40,40],maxZoom:14});
  },[bins,map,userPosition]);
  return null;
}
export default function MapView({bins,demo,userPosition}:{bins:Bin[];demo:boolean;userPosition?:{latitude:number;longitude:number}|null}) {
  const center:[number,number]=[19.455,72.805];
  return <div className="map-wrap"><MapContainer center={center} zoom={12} scrollWheelZoom={false} zoomControl={true}>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
    <Recenter bins={bins} userPosition={userPosition}/>
    {userPosition&&<CircleMarker center={[userPosition.latitude,userPosition.longitude]} radius={8} pathOptions={{color:"#ffffff",weight:3,fillColor:"#397bd8",fillOpacity:1}}><Popup>Your current location</Popup></CircleMarker>}
    {bins.filter(b=>b.latitude!==null&&b.longitude!==null).map(b=><Marker key={b.id} position={[b.latitude!,b.longitude!]} icon={binIcon(b.fill_percent ?? 0)}><Popup><b>{b.bin_code}</b><br/>Fill: {b.fill_percent===null?"No reading":`${Math.round(b.fill_percent)}%`}</Popup></Marker>)}
  </MapContainer>{bins.every(b=>b.latitude===null||b.longitude===null)&&<div className="map-empty"><div className="map-empty-icon"><MapPin size={19}/></div><b>Bin coordinates pending</b><span>Add the real installation GPS coordinates to show both bins on the map.</span></div>}{demo&&<span className="map-demo-tag">DEMO MAP · VASAI–VIRAR</span>}</div>;
}