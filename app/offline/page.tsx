import Link from "next/link";
export default function OfflinePage() {
  return <main className="auth-shell"><section className="auth-card"><div className="brand-mark">↯</div><p className="auth-kicker">SWACCHCONNECT · OFFLINE</p><h1>You're offline.</h1><p className="auth-subtitle">The network connection is unavailable. Reconnect to refresh sensor readings. Your bins continue communicating over LoRa independently of this website.</p><Link className="primary-button auth-submit" href="/">Try dashboard again</Link></section></main>;
}
