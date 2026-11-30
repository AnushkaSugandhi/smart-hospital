import React, { useEffect, useState } from "react";
import { User, Stethoscope, Clock, Activity, FileText } from "lucide-react";
import { getMyDoctorProfile, updatePatient } from "../services/api";
import { useApp } from "../context/AppContext";

const RECOVERY_OPTIONS = ["Stable", "Improving", "Critical", "Recovered"];

function TriageBadge({ priority }) {
  const colors = {
    "Level 1 - Resuscitation": "#DC4C4C",
    "Level 2 - Emergent": "#E6A23C",
    "Level 3 - Urgent": "#ECC94B",
    "Level 4 - Less Urgent": "#3986C8",
    "Level 5 - Non-Urgent": "#249B68",
  };
  return (
    <span style={{ background: colors[priority] || "#718096", color: priority === "Level 3 - Urgent" ? "#744210" : "#fff", borderRadius: 12, padding: "2px 10px", fontSize: 12, fontWeight: 600 }}>
      {priority}
    </span>
  );
}

function RecoveryBadge({ status }) {
  const colors = { Stable: "#249B68", Improving: "#3986C8", Critical: "#DC4C4C", Recovered: "#159A9C" };
  return (
    <span style={{ background: colors[status] || "#718096", color: "#fff", borderRadius: 12, padding: "2px 10px", fontSize: 12, fontWeight: 600 }}>
      {status}
    </span>
  );
}

function WorkloadBar({ value }) {
  const pct = Math.min(100, Math.max(0, Math.round(value || 0)));
  const bg = pct >= 80 ? "#DC4C4C" : pct >= 50 ? "#E6A23C" : "#249B68";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
      <div style={{ width: 120, height: 8, borderRadius: 4, background: "var(--border, #e2e8f0)" }}>
        <div style={{ width: `${pct}%`, height: 8, borderRadius: 4, background: bg }} />
      </div>
      <span style={{ fontSize: 13 }}>{pct}%</span>
    </div>
  );
}

export default function DoctorDashboard() {
  const { notify } = useApp();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // patient_id being edited
  const [editForm, setEditForm] = useState({ recovery_status: "", clinical_notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await getMyDoctorProfile();
        setProfile(data);
      } catch (err) {
        setError(err.status === 404 ? "No doctor profile linked to your account." : err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  function startEdit(patient) {
    setEditing(patient.patient_id);
    setEditForm({
      recovery_status: patient.recovery_status || "Stable",
      clinical_notes: patient.clinical_notes || "",
    });
  }

  function cancelEdit() {
    setEditing(null);
    setEditForm({ recovery_status: "", clinical_notes: "" });
  }

  async function saveUpdate(patientId) {
    setSaving(true);
    try {
      await updatePatient(patientId, {
        recovery_status: editForm.recovery_status,
        clinical_notes: editForm.clinical_notes,
      });
      notify("Patient updated successfully.");
      // Reload profile to get fresh data
      const data = await getMyDoctorProfile();
      setProfile(data);
      setEditing(null);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div style={{ textAlign: "center", padding: 60, color: "var(--muted)" }}>Loading your dashboard…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card" style={{ padding: 40, textAlign: "center" }}>
          <User size={40} style={{ color: "var(--muted)", marginBottom: 12 }} />
          <h3 style={{ marginBottom: 8 }}>Profile Not Found</h3>
          <p style={{ color: "var(--muted)" }}>{error}</p>
        </div>
      </div>
    );
  }

  const patients = profile?.assigned_patients || [];

  return (
    <div className="page">
      {/* Profile Card */}
      <section className="card" style={{ padding: "20px 24px" }}>
        <div className="card-title" style={{ marginBottom: 16 }}>
          <Stethoscope size={18} /> My Profile
        </div>
        <div className="grid grid-4" style={{ gap: 16 }}>
          <div>
            <div className="eyebrow">Name</div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{profile.name}</div>
          </div>
          <div>
            <div className="eyebrow">Specialty</div>
            <div>{profile.specialty}</div>
          </div>
          <div>
            <div className="eyebrow">Department</div>
            <div>{profile.department}</div>
          </div>
          <div>
            <div className="eyebrow">Shift Status</div>
            <div>
              <span style={{
                background: profile.shift_status === "On-Duty" ? "#249B68" : profile.shift_status === "On-Call" ? "#E6A23C" : "#718096",
                color: "#fff", borderRadius: 12, padding: "2px 10px", fontSize: 12, fontWeight: 600,
              }}>
                {profile.shift_status}
              </span>
            </div>
          </div>
          <div>
            <div className="eyebrow"><Clock size={13} /> Shift Timing</div>
            <div>{profile.shift_timing || "—"}</div>
          </div>
          <div>
            <div className="eyebrow">Availability</div>
            <div>{profile.availability}</div>
          </div>
          <div>
            <div className="eyebrow"><Activity size={13} /> Active Patients</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{profile.active_patients ?? 0}</div>
          </div>
          <div>
            <div className="eyebrow">Workload</div>
            <WorkloadBar value={profile.workload_score} />
          </div>
        </div>
      </section>

      {/* Assigned Patients */}
      <section className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          <FileText size={17} /> Assigned Patients
          <span className="muted" style={{ fontWeight: 400 }}> ({patients.length})</span>
        </div>

        {patients.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--muted)" }}>No patients currently assigned.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th><th>Name</th><th>Department</th><th>Triage</th>
                  <th>Recovery</th><th>Admission Date</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {patients.map(p => (
                  <React.Fragment key={p.patient_id}>
                    <tr>
                      <td className="num" style={{ fontFamily: "monospace" }}>{p.patient_id}</td>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.department}</td>
                      <td><TriageBadge priority={p.triage_priority} /></td>
                      <td><RecoveryBadge status={p.recovery_status || "Stable"} /></td>
                      <td className="num">{p.admission_date}</td>
                      <td>
                        {editing === p.patient_id ? (
                          <button className="btn" style={{ fontSize: 12 }} onClick={cancelEdit}>Cancel</button>
                        ) : (
                          <button className="btn btn-primary" style={{ fontSize: 12 }} onClick={() => startEdit(p)}>Update</button>
                        )}
                      </td>
                    </tr>
                    {editing === p.patient_id && (
                      <tr>
                        <td colSpan={7} style={{ background: "var(--surface, #f7fafc)", padding: "12px 16px" }}>
                          <div style={{ display: "flex", gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
                            <label className="field" style={{ flex: "0 0 200px" }}>
                              Recovery Status
                              <select value={editForm.recovery_status} onChange={e => setEditForm(f => ({ ...f, recovery_status: e.target.value }))}>
                                {RECOVERY_OPTIONS.map(r => <option key={r}>{r}</option>)}
                              </select>
                            </label>
                            <label className="field" style={{ flex: "1 1 300px" }}>
                              Clinical Notes
                              <textarea rows={2} value={editForm.clinical_notes} onChange={e => setEditForm(f => ({ ...f, clinical_notes: e.target.value }))}
                                style={{ width: "100%", resize: "vertical" }} />
                            </label>
                            <button className="btn btn-primary" disabled={saving} onClick={() => saveUpdate(p.patient_id)}>
                              {saving ? "Saving…" : "Save"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
