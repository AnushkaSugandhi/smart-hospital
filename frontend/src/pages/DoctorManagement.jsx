import React, { useEffect, useState, useMemo } from "react";
import { Users, Plus, Pencil, Trash2, Search, Stethoscope } from "lucide-react";
import { getDoctors, createDoctor, updateDoctor, deleteDoctor, getDepartments } from "../services/api";
import { useApp } from "../context/AppContext";

const SHIFT_STATUSES = ["On-Duty", "Off-Duty", "On-Call"];
const AVAILABILITIES = ["Available", "Busy", "On Leave"];

function ShiftBadge({ status }) {
  const colors = { "On-Duty": "#249B68", "Off-Duty": "#718096", "On-Call": "#E6A23C" };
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
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ width: 80, height: 8, borderRadius: 4, background: "var(--border, #e2e8f0)" }}>
        <div style={{ width: `${pct}%`, height: 8, borderRadius: 4, background: bg }} />
      </div>
      <span style={{ fontSize: 12, color: "var(--muted)" }}>{pct}%</span>
    </div>
  );
}

const EMPTY_FORM = {
  name: "", specialty: "", department: "", contact: "", shift_timing: "", username: "",
  shift_status: "On-Duty", availability: "Available",
};

export default function DoctorManagement() {
  const { can, notify } = useApp();
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [modal, setModal] = useState(null); // null | { mode: 'add' | 'edit', doctor? }
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [d, depts] = await Promise.all([getDoctors(), getDepartments()]);
      setDoctors(Array.isArray(d) ? d : []);
      setDepartments(Array.isArray(depts) ? depts : []);
    } catch {
      setDoctors([]);
      setDepartments([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    let list = doctors;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(d => d.name?.toLowerCase().includes(q) || d.doctor_id?.toLowerCase().includes(q) || d.specialty?.toLowerCase().includes(q));
    }
    if (deptFilter) {
      list = list.filter(d => d.department === deptFilter);
    }
    return list;
  }, [doctors, search, deptFilter]);

  // Stats
  const stats = useMemo(() => {
    const total = doctors.length;
    const onDuty = doctors.filter(d => d.shift_status === "On-Duty").length;
    const available = doctors.filter(d => d.availability === "Available").length;
    const avgWorkload = total > 0 ? Math.round(doctors.reduce((s, d) => s + (d.workload_score || 0), 0) / total) : 0;
    return { total, onDuty, available, avgWorkload };
  }, [doctors]);

  function openAdd() {
    setForm({ ...EMPTY_FORM });
    setModal({ mode: "add" });
  }

  function openEdit(doctor) {
    if (can("Admin")) {
      setForm({
        name: doctor.name || "", specialty: doctor.specialty || "",
        department: doctor.department || "", contact: doctor.contact || "",
        shift_timing: doctor.shift_timing || "", username: doctor.username || "",
        shift_status: doctor.shift_status || "On-Duty", availability: doctor.availability || "Available",
      });
    } else {
      // Analyst: only shift_status and availability
      setForm({
        shift_status: doctor.shift_status || "On-Duty",
        availability: doctor.availability || "Available",
      });
    }
    setModal({ mode: "edit", doctor });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (modal.mode === "add") {
        if (!form.name.trim()) { notify("Doctor name is required.", "error"); setSaving(false); return; }
        await createDoctor(form);
        notify("Doctor added successfully.");
      } else {
        const payload = can("Admin")
          ? form
          : { shift_status: form.shift_status, availability: form.availability };
        await updateDoctor(modal.doctor.doctor_id, payload);
        notify("Doctor updated successfully.");
      }
      setModal(null);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function del(doctor) {
    if (!confirm(`Permanently delete doctor ${doctor.name || doctor.doctor_id}? This cannot be undone.`)) return;
    try {
      await deleteDoctor(doctor.doctor_id);
      notify("Doctor deleted.");
      load();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <div className="page">
      {/* Stats Row */}
      <div className="grid grid-4" style={{ gap: 12 }}>
        {[
          { label: "Total Doctors", value: stats.total, icon: <Users size={18} /> },
          { label: "On-Duty", value: stats.onDuty, icon: <Stethoscope size={18} /> },
          { label: "Available", value: stats.available, icon: <Users size={18} /> },
          { label: "Avg Workload", value: `${stats.avgWorkload}%`, icon: <Stethoscope size={18} /> },
        ].map(({ label, value, icon }) => (
          <div key={label} className="card" style={{ padding: "12px 16px" }}>
            <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 6 }}>{icon} {label}</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Search + Filter + Add */}
      <section className="card" style={{ padding: "12px 16px" }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1 1 200px" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input style={{ paddingLeft: 30, width: "100%" }} placeholder="Search name, ID, or specialty…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}>
            <option value="">All departments</option>
            {departments.map(d => (
              <option key={d.department_id || d.name} value={d.name}>{d.name}</option>
            ))}
          </select>
          {can("Admin") && (
            <button className="btn btn-primary" onClick={openAdd}>
              <Plus size={15} /> Add Doctor
            </button>
          )}
        </div>
      </section>

      {/* Table */}
      <section className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          <Stethoscope size={17} /> Doctor Records
          <span className="muted" style={{ fontWeight: 400 }}> ({filtered.length})</span>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 40, color: "var(--muted)" }}>Loading…</div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 40, color: "var(--muted)" }}>No doctors found.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th><th>Name</th><th>Specialty</th><th>Department</th>
                  <th>Shift Status</th><th>Availability</th><th>Active Patients</th><th>Workload</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(d => (
                  <tr key={d.doctor_id}>
                    <td className="num" style={{ fontFamily: "monospace" }}>{d.doctor_id}</td>
                    <td><strong>{d.name}</strong></td>
                    <td>{d.specialty}</td>
                    <td>{d.department}</td>
                    <td><ShiftBadge status={d.shift_status} /></td>
                    <td>{d.availability}</td>
                    <td className="num">{d.active_patients ?? "—"}</td>
                    <td><WorkloadBar value={d.workload_score} /></td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {can("Analyst") && (
                          <button className="icon-btn" title="Edit" onClick={() => openEdit(d)}>
                            <Pencil size={14} />
                          </button>
                        )}
                        {can("Admin") && (
                          <button className="icon-btn" title="Delete" style={{ color: "var(--danger)" }} onClick={() => del(d)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal */}
      {modal && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-box" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="spread" style={{ marginBottom: 16 }}>
              <div className="card-title" style={{ margin: 0 }}>
                {modal.mode === "add" ? <><Plus size={16} /> Add New Doctor</> : <><Pencil size={16} /> Edit Doctor — {modal.doctor?.doctor_id}</>}
              </div>
              <button className="icon-btn" onClick={() => setModal(null)}>✕</button>
            </div>
            <form onSubmit={save}>
              <div className="grid grid-2" style={{ gap: 12 }}>
                {/* Admin sees all fields on add; Admin sees all on edit; Analyst sees only shift_status + availability on edit */}
                {(modal.mode === "add" || can("Admin")) && (
                  <>
                    <label className="field">Name <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
                    <label className="field">Specialty <input value={form.specialty} onChange={e => setForm(f => ({ ...f, specialty: e.target.value }))} /></label>
                    <label className="field">Department
                      <select value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))}>
                        <option value="">— Select —</option>
                        {departments.map(dep => (
                          <option key={dep.department_id || dep.name} value={dep.name}>{dep.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field">Contact <input value={form.contact} onChange={e => setForm(f => ({ ...f, contact: e.target.value }))} /></label>
                    <label className="field">Shift Timing <input value={form.shift_timing} onChange={e => setForm(f => ({ ...f, shift_timing: e.target.value }))} /></label>
                    <label className="field">Username <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} /></label>
                  </>
                )}
                <label className="field">Shift Status
                  <select value={form.shift_status} onChange={e => setForm(f => ({ ...f, shift_status: e.target.value }))}>
                    {SHIFT_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label className="field">Availability
                  <select value={form.availability} onChange={e => setForm(f => ({ ...f, availability: e.target.value }))}>
                    {AVAILABILITIES.map(a => <option key={a}>{a}</option>)}
                  </select>
                </label>
              </div>
              <div className="row" style={{ marginTop: 16, gap: 10 }}>
                <button className="btn btn-primary" disabled={saving}>
                  {saving ? "Saving…" : modal.mode === "add" ? "Add Doctor" : "Save Changes"}
                </button>
                <button type="button" className="btn" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
