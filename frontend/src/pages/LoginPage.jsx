import React, { useState } from "react";
import { motion } from "framer-motion";
import { Lock, ShieldCheck, User, Stethoscope, Shield } from "lucide-react";
import { login } from "../services/api";
import EcgBackground from "../components/EcgBackground";

const DEMO = [
  ["admin", "admin123", "Admin — everything, incl. rollback & audit"],
  ["doctor", "doctor123", "Doctor — physician portal, assigned patients & notes"],
  ["analyst", "analyst123", "Analyst — upload, decide, acknowledge"],
  ["viewer", "viewer123", "Viewer — read-only"],
];

export default function LoginPage({ onLogin }) {
  const [activeTab, setActiveTab] = useState("staff"); // "staff" | "doctor"
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function handleTabChange(tab) {
    setActiveTab(tab);
    setError("");
    if (tab === "doctor") {
      setUsername("doctor");
      setPassword("doctor123");
    } else {
      setUsername("admin");
      setPassword("admin123");
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await login(username, password);
      onLogin(result.user);
    } catch (err) {
      setError(
        err.status === 401
          ? "Invalid username or password."
          : "Cannot reach the server. Please try again shortly."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <EcgBackground />
      <motion.form
        className="glass login-card"
        onSubmit={submit}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        aria-labelledby="login-title"
      >
        <div className="brand login-brand">
          <div className="brand-mark">SH</div>
          <div>
            <strong>Smart Hospital</strong>
            <span>Hospital Resource Management &amp; Decision Support</span>
          </div>
        </div>

        {/* Tab Selector */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 6,
            background: "rgba(0,0,0,0.06)",
            padding: 4,
            borderRadius: 8,
            marginBottom: 20,
          }}
        >
          <button
            type="button"
            className="btn btn-sm"
            style={{
              background: activeTab === "staff" ? "var(--card, #fff)" : "transparent",
              color: activeTab === "staff" ? "var(--primary, #173B57)" : "var(--muted)",
              fontWeight: activeTab === "staff" ? 700 : 500,
              boxShadow: activeTab === "staff" ? "0 1px 4px rgba(0,0,0,0.1)" : "none",
            }}
            onClick={() => handleTabChange("staff")}
          >
            <Shield size={14} style={{ marginRight: 6 }} /> Admin / Staff
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              background: activeTab === "doctor" ? "var(--card, #fff)" : "transparent",
              color: activeTab === "doctor" ? "var(--primary, #173B57)" : "var(--muted)",
              fontWeight: activeTab === "doctor" ? 700 : 500,
              boxShadow: activeTab === "doctor" ? "0 1px 4px rgba(0,0,0,0.1)" : "none",
            }}
            onClick={() => handleTabChange("doctor")}
          >
            <Stethoscope size={14} style={{ marginRight: 6 }} /> Doctor Portal
          </button>
        </div>

        <h1 id="login-title" style={{ marginTop: 0 }}>
          {activeTab === "doctor" ? "Physician Sign In" : "Operations Sign In"}
        </h1>
        <p className="muted">
          {activeTab === "doctor"
            ? "Sign in to access your assigned patients, rounds, and clinical status updates."
            : "Use your hospital administration credentials to monitor and manage resources."}
        </p>

        <label className="field">
          <span>Username</span>
          <div className="input-icon">
            <User size={15} aria-hidden="true" />
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
        </label>
        <label className="field">
          <span>Password</span>
          <div className="input-icon">
            <Lock size={15} aria-hidden="true" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
        </label>

        {error && <div className="form-error" role="alert">{error}</div>}

        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Signing in…" : activeTab === "doctor" ? "Access Doctor Portal" : "Sign In to Operations"}
        </button>

        <details className="demo-accounts">
          <summary>Demo accounts</summary>
          <ul>
            {DEMO.map(([u, p, label]) => (
              <li key={u}>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setUsername(u);
                    setPassword(p);
                    setActiveTab(u === "doctor" ? "doctor" : "staff");
                  }}
                >
                  {u} / {p}
                </button>
                <small>{label}</small>
              </li>
            ))}
          </ul>
        </details>

        <div className="privacy-note">
          <ShieldCheck size={14} aria-hidden="true" /> Data protected · personal fields are never stored
        </div>
      </motion.form>
    </div>
  );
}
