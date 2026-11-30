import React, { useEffect, useState } from "react";
import { Activity, Bed, Users, Stethoscope, AlertTriangle, ClipboardList, ArrowRight } from "lucide-react";
import { getDashboardSummary, getAlerts, getDepartments, getDecisions, getBeds } from "../services/api";
import { useApp } from "../context/AppContext";

function SeverityBadge({ severity }) {
  const colors = { critical: "#DC4C4C", high: "#E6A23C", medium: "#ECC94B" };
  return (
    <span style={{ background: colors[severity] || "#718096", color: severity === "medium" ? "#744210" : "#fff", borderRadius: 12, padding: "2px 10px", fontSize: 12, fontWeight: 600 }}>
      {severity}
    </span>
  );
}

function OutcomeBadge({ outcome }) {
  const colors = { success: "#249B68", positive: "#249B68", pending: "#E6A23C", failed: "#DC4C4C", negative: "#DC4C4C" };
  return (
    <span style={{ background: colors[outcome?.toLowerCase()] || "#718096", color: "#fff", borderRadius: 12, padding: "2px 10px", fontSize: 12, fontWeight: 600 }}>
      {outcome || "—"}
    </span>
  );
}

export default function AdminDashboard() {
  const { navigate, notify } = useApp();
  const [summary, setSummary] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [beds, setBeds] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [s, a, dep, dec, b] = await Promise.all([
          getDashboardSummary(),
          getAlerts(true),
          getDepartments(),
          getDecisions(),
          getBeds(),
        ]);
        setSummary(s);
        setAlerts(Array.isArray(a) ? a : []);
        setDepartments(Array.isArray(dep) ? dep : []);
        setDecisions(Array.isArray(dec) ? dec : []);
        setBeds(b?.beds || (Array.isArray(b) ? b : []));
      } catch (err) {
        notify("Failed to load dashboard data.", "error");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="page">
        <div style={{ textAlign: "center", padding: 60, color: "var(--muted)" }}>Loading dashboard…</div>
      </div>
    );
  }

  // Compute KPIs
  const totalPatients = summary?.total_admitted ?? summary?.total_patients ?? 0;
  const totalBeds = summary?.total_beds ?? beds.length ?? 0;
  const occupiedBeds = summary?.occupied_beds ?? beds.filter(b => b.is_occupied).length ?? 0;
  const availableBeds = totalBeds - occupiedBeds;
  const icuCapacity = summary?.icu_capacity_pct ?? (summary?.icu_occupied != null && summary?.icu_total ? Math.round((summary.icu_occupied / summary.icu_total) * 100) : 0);
  const totalDoctors = summary?.total_doctors ?? 0;
  const availableDoctors = summary?.available_doctors ?? 0;

  const activeAlerts = alerts.filter(a => a.state === "active").slice(0, 5);
  const recentDecisions = (Array.isArray(decisions) ? decisions : []).slice(0, 5);

  return (
    <div className="page">
      {/* KPI Cards */}
      <div className="grid grid-4" style={{ gap: 12 }}>
        {[
          { label: "Total Patients", value: Math.round(totalPatients), icon: <Users size={18} /> },
          { label: "Total Beds", value: Math.round(totalBeds), icon: <Bed size={18} /> },
          { label: "Occupied Beds", value: Math.round(occupiedBeds), icon: <Bed size={18} /> },
          { label: "Available Beds", value: Math.round(availableBeds), icon: <Bed size={18} /> },
          { label: "ICU Capacity", value: `${Math.round(icuCapacity)}%`, icon: <Activity size={18} /> },
          { label: "Total Doctors", value: Math.round(totalDoctors), icon: <Stethoscope size={18} /> },
          { label: "Available Doctors", value: Math.round(availableDoctors), icon: <Stethoscope size={18} /> },
        ].map(({ label, value, icon }) => (
          <div key={label} className="card" style={{ padding: "12px 16px" }}>
            <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 6 }}>{icon} {label}</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Active Alerts */}
      <section className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          <AlertTriangle size={17} /> Active Alerts
        </div>
        {activeAlerts.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>No active alerts.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Alert</th><th>Severity</th><th>Department</th><th>Time</th></tr>
              </thead>
              <tbody>
                {activeAlerts.map(a => (
                  <tr key={a.alert_id || a.id}>
                    <td>{a.message || a.title}</td>
                    <td><SeverityBadge severity={a.severity} /></td>
                    <td>{a.department || "—"}</td>
                    <td className="num">{a.created_at ? new Date(a.created_at).toLocaleString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Department Summary */}
      <section className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          <ClipboardList size={17} /> Department Summary
        </div>
        {departments.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>No department data.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Department</th><th>Occupied Beds</th><th>Available Beds</th><th>Admitted Patients</th></tr>
              </thead>
              <tbody>
                {departments.map(d => (
                  <tr key={d.department_id || d.name}>
                    <td><strong>{d.name}</strong></td>
                    <td className="num">{d.occupied_beds ?? "—"}</td>
                    <td className="num">{d.available_beds ?? "—"}</td>
                    <td className="num">{d.admitted_patients ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Decisions */}
      <section className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          <ClipboardList size={17} /> Recent Decisions
        </div>
        {recentDecisions.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>No decisions recorded yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Issue</th><th>Action</th><th>Outcome</th><th>Time</th></tr>
              </thead>
              <tbody>
                {recentDecisions.map((d, i) => (
                  <tr key={d.decision_id || i}>
                    <td>{d.issue || d.trigger || "—"}</td>
                    <td>{d.action || d.decision || "—"}</td>
                    <td><OutcomeBadge outcome={d.outcome} /></td>
                    <td className="num">{d.created_at ? new Date(d.created_at).toLocaleString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quick Links */}
      <div className="grid grid-2" style={{ gap: 12 }}>
        <button className="card btn" style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 10, justifyContent: "center", fontSize: 15, fontWeight: 600 }}
          onClick={() => navigate("patients")}>
          <Users size={18} /> Manage Patients <ArrowRight size={16} />
        </button>
        <button className="card btn" style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 10, justifyContent: "center", fontSize: 15, fontWeight: 600 }}
          onClick={() => navigate("doctors")}>
          <Stethoscope size={18} /> Manage Doctors <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
