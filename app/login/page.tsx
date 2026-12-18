"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Recycle, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [resending, setResending] = useState(false);
  const productionUrl = "https://smart-bin-vasai-virar.vercel.app";
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    if (!supabase) {
      setError("The app is missing its Supabase browser configuration. Check the Vercel environment variables.");
      setBusy(false); return;
    }
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace("/");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: productionUrl }
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setMessage("Account created. Check your email to confirm your address, then sign in. If the link has expired, resend it below.");
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed. Please try again.");
    } finally { setBusy(false); }
  }

  async function resendConfirmation() {
    if (!supabase || !email.trim()) {
      setError("Enter the email address you used to register.");
      return;
    }
    setResending(true); setError(""); setMessage("");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: productionUrl }
    });
    if (error) setError(error.message);
    else setMessage("A fresh confirmation email has been requested. Use the newest email link.");
    setResending(false);
  }

  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand"><div className="brand-mark"><Recycle size={22}/></div><div><b>SwacchConnect</b><span>VASAI–VIRAR SMART BIN NETWORK</span></div></div>
      <div className="auth-icon"><ShieldCheck size={22}/></div>
      <p className="auth-kicker">COMMUNITY WASTE INTELLIGENCE</p>
      <h1>{mode === "login" ? "Welcome back." : "Join the community."}</h1>
      <p className="auth-subtitle">{mode === "login" ? "Sign in to access your SwacchConnect dashboard." : "Create a civilian account to track rewards and nearby bins."}</p>
      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && <label>Display name<input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required maxLength={60} placeholder="Your name"/></label>}
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@example.com"/></label>
        <label>Password<input type="password" autoComplete={mode==="login"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters"/></label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-message" role="status">{message}</p>}
        {mode === "signup" && <button type="button" className="text-button" onClick={()=>void resendConfirmation()} disabled={resending}>{resending ? "Sending…" : "Resend confirmation email"}</button>}
        <button className="primary-button auth-submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <p className="auth-switch">{mode === "login" ? "New to SwacchConnect?" : "Already have an account?"} <button onClick={()=>{setMode(mode==="login"?"signup":"login");setError("");setMessage("");}}>{mode==="login"?"Create an account":"Sign in"}</button></p>
      <Link className="auth-back" href="/">← Back to dashboard</Link>
      <p className="auth-foot">Your account is protected by Supabase authentication. Admin access is assigned separately by the project operator.</p>
    </section>
  </main>;
}
