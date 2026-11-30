import React, { useEffect, useState, useMemo } from "react";
import { Users, Plus, Search, ChevronLeft, ChevronRight, Edit2, Trash2, X, Save, UserCheck } from "lucide-react";
import { getPatients, createPatient, updatePatient, deletePatient, getDoctors, getBeds } from "../services/api";
import { useApp } from "../context/AppContext";
import PageHeader from "../components/PageHeader";
import { EmptyState, Skeleton } from "../components/Skeleton";

const TRIAGE = ["Level 1 - Resuscitation","Level 2 - Emergent","Level 3 - Urgent","Level 4 - Less Urgent","Level 5 - Non-Urgent"];
const RECOVERY = ["Stable","Improving","Critical","Recovered"];
const STATUSES = ["Admitted","Discharged","Transferred"];
const GENDERS = ["Male","Female","Other"];
const PAGE_SIZE = 20;

const EMPTY_FORM = {
  name:"", age:"", gender:"Male", contact:"", diagnosis:"", department:"Emergency",
  assigned_doctor_id:"", triage_priority:"Level 3 - Urgent",
  admission_date: new Date().toISOString().slice(0,10),
  expected_discharge_date:"", bed_assigned:"", recovery_status:"Stable", clinical_notes:""
};

function StatusPill({ status }) {
  const colors = { Admitted:"#249B68", Discharged:"#718096", Transferred:"#E6A23C", Critical:"#DC4C4C", Improving:"#3986C8", Stable:"#249B68", Recovered:"#159A9C" };
  return <span style={{ background: colors[status] || "#718096", color:"#fff", borderRadius:12, padding:"2px 10px", fontSize:12, fontWeight:600 }}>{status}</span>;
}

function formatWhole(v) { return v != null ? Math.round(v) : "—"; }

export default function PatientManagement() {
  const { can, notify, user } = useApp();
  const [data, setData] = useState(null);
  const [doctors, setDoctors] = useState([]);
  const [beds, setBeds] = useState([]);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ department:"", status:"", search:"" });
  const [modal, setModal] = useState(null); // null | "create" | patient object
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);

  async function load(pg = page) {
    try {
      const params = { page: pg, page_size: PAGE_SIZE };
      if (filters.department) params.department = filters.department;
      if (filters.status) params.status = filters.status;
      if (filters.search) params.search = filters.search;
      setData(await getPatients(params));
    } catch { setData({ total:0, patients:[] }); }
  }

  async function loadSupport() {
    try { const d = await getDoctors(); setDoctors(Array.isArray(d) ? d : []); } catch {}
    try { const b = await getBeds(); setBeds(b.beds || []); } catch {}
  }

  useEffect(() => { load(1); setPage(1); }, [filters]);
  useEffect(() => { load(); }, [page]);
  useEffect(() => { loadSupport(); }, []);

  function openCreate() { setForm(EMPTY_FORM); setModal("create"); }
  function openEdit(p) {
    setForm({ name:p.name, age:p.age, gender:p.gender, contact:p.contact||"", diagnosis:p.diagnosis||"",
      department:p.department, assigned_doctor_id:p.assigned_doctor_id||"",
      triage_priority:p.triage_priority, admission_date:p.admission_date,
      expected_discharge_date:p.expected_discharge_date||"", bed_assigned:p.bed_assigned||"",
      recovery_status:p.recovery_status||"Stable", clinical_notes:p.clinical_notes||"",
      status:p.status });
    setModal(p);
  }

  async function save(e) {
    e.preventDefault();
    if (!form.name.trim()) { notify("Patient name is required.", "error"); return; }
    if (!form.age || form.age < 0 || form.age > 150) { notify("Invalid age (0–150).", "error"); return; }
    setSaving(true);
    try {
      if (modal === "create") {
        await createPatient(form);
        notify("Patient admitted successfully.");
      } else {
        await updatePatient(modal.patient_id, form);
        notify("Patient record updated.");
      }
      setModal(null);
      load();
    } catch (err) { notify(err.message, "error"); }
    finally { setSaving(false); }
  }

  async function discharge(p) {
    if (!confirm(`Discharge ${p.name || "this patient"}?`)) return;
    try {
      await updatePatient(p.patient_id, { status:"Discharged" });
      notify("Patient discharged.");
      load();
    } catch (err) { notify(err.message, "error"); }
  }

  async function del(p) {
    if (!confirm(`Permanently delete patient ${p.patient_id}? This cannot be undone.`)) return;
    setDeleting(p.patient_id);
    try { await deletePatient(p.patient_id); notify("Patient record deleted."); load(); }
    catch (err) { notify(err.message, "error"); }
    finally { setDeleting(null); }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  // Doctor can only view, not create/delete
  const canEdit = can("Analyst");
  const canDelete = can("Admin");

  return (
    <div className="page">
      <PageHeader page="patients" />

      {/* Filters */}
      <section className="card" style={{ padding:"12px 16px" }}>
        <div className="row" style={{ gap:10, flexWrap:"wrap" }}>
          <div style={{ position:"relative", flex:"1 1 200px" }}>
            <Search size={14} style={{ position:"absolute", left:10, top:"50%", transform:"translateY(-50%)", color:"var(--muted)" }} />
            <input style={{ paddingLeft:30, width:"100%" }} placeholder="Search name or ID…"
              value={filters.search} onChange={e => setFilters(f=>({...f, search:e.target.value}))} />
          </div>
          <select value={filters.status} onChange={e => setFilters(f=>({...f, status:e.target.value}))}>
            <option value="">All statuses</option>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={filters.department} onChange={e => setFilters(f=>({...f, department:e.target.value}))}>
            <option value="">All departments</option>
            {["Emergency","ICU","General Medicine","Surgical Inpatient","Cardiology","Neurology"].map(d=>
              <option key={d}>{d}</option>)}
          </select>
          {canEdit && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} /> Admit patient
            </button>
          )}
        </div>
      </section>

      {/* Stats row */}
      {data && (
        <div className="grid grid-4" style={{ gap:12 }}>
          {[
            { label:"Total patients", value: data.total },
            { label:"Admitted", value: (data.patients||[]).filter(p=>p.status==="Admitted").length },
            { label:"Discharged", value: (data.patients||[]).filter(p=>p.status==="Discharged").length },
            { label:"Critical", value: (data.patients||[]).filter(p=>p.recovery_status==="Critical").length },
          ].map(({ label, value }) => (
            <div key={label} className="card" style={{ padding:"12px 16px" }}>
              <div className="eyebrow">{label}</div>
              <div style={{ fontSize:28, fontWeight:700 }}>{formatWhole(value)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Table */}
      <section className="card">
        <div className="spread" style={{ marginBottom:10 }}>
          <div className="card-title" style={{ margin:0 }}>
            <Users size={17} /> Patient records {data && <span className="muted" style={{ fontWeight:400 }}>({data.total})</span>}
          </div>
          <div className="row" style={{ gap:8 }}>
            <button className="btn" disabled={page <= 1} onClick={() => setPage(p=>p-1)}><ChevronLeft size={15}/></button>
            <span style={{ fontSize:13, lineHeight:"30px" }}>Page {page} / {totalPages}</span>
            <button className="btn" disabled={page >= totalPages} onClick={() => setPage(p=>p+1)}><ChevronRight size={15}/></button>
          </div>
        </div>

        {!data ? <Skeleton height={200} /> : data.patients.length === 0 ? (
          <EmptyState icon={Users} title="No patients found" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>ID</th><th>Name</th><th>Age</th><th>Department</th>
                <th>Triage</th><th>Assigned Doctor</th><th>Bed</th>
                <th>Recovery</th><th>Status</th><th>Admitted</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {data.patients.map(p => (
                  <tr key={p.patient_id}>
                    <td className="num" style={{ fontFamily:"monospace" }}>{p.patient_id}</td>
                    <td><strong>{p.name}</strong></td>
                    <td className="num">{formatWhole(p.age)}</td>
                    <td>{p.department}</td>
                    <td style={{ fontSize:12 }}>{p.triage_priority}</td>
                    <td>{doctors.find(d=>d.doctor_id===p.assigned_doctor_id)?.name || p.assigned_doctor_id || <span className="muted">—</span>}</td>
                    <td>{p.bed_assigned || <span className="muted">—</span>}</td>
                    <td><StatusPill status={p.recovery_status || "Stable"} /></td>
                    <td><StatusPill status={p.status} /></td>
                    <td className="num">{p.admission_date}</td>
                    <td>
                      <div className="row" style={{ gap:4 }}>
                        {canEdit && <button className="icon-btn" title="Edit" onClick={() => openEdit(p)}><Edit2 size={14}/></button>}
                        {canEdit && p.status === "Admitted" && (
                          <button className="icon-btn" title="Discharge" onClick={() => discharge(p)}><UserCheck size={14}/></button>
                        )}
                        {canDelete && (
                          <button className="icon-btn" title="Delete" disabled={deleting === p.patient_id}
                            style={{ color:"var(--danger)" }} onClick={() => del(p)}>
                            <Trash2 size={14}/>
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
          <div className="modal-box" style={{ maxWidth:620 }} onClick={e => e.stopPropagation()}>
            <div className="spread" style={{ marginBottom:16 }}>
              <div className="card-title" style={{ margin:0 }}>
                {modal === "create" ? <><Plus size={16}/> Admit New Patient</> : <><Edit2 size={16}/> Edit Patient — {modal.patient_id}</>}
              </div>
              <button className="icon-btn" onClick={() => setModal(null)}><X size={18}/></button>
            </div>
            <form onSubmit={save}>
              <div className="grid grid-2" style={{ gap:12 }}>
                <label className="field">Name <input required value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} /></label>
                <label className="field">Age <input required type="number" min="0" max="150" value={form.age} onChange={e=>setForm(f=>({...f,age:e.target.value}))} /></label>
                <label className="field">Gender
                  <select value={form.gender} onChange={e=>setForm(f=>({...f,gender:e.target.value}))}>
                    {GENDERS.map(g=><option key={g}>{g}</option>)}
                  </select>
                </label>
                <label className="field">Contact <input value={form.contact} onChange={e=>setForm(f=>({...f,contact:e.target.value}))} /></label>
                <label className="field">Diagnosis <input value={form.diagnosis} onChange={e=>setForm(f=>({...f,diagnosis:e.target.value}))} /></label>
                <label className="field">Department
                  <select value={form.department} onChange={e=>setForm(f=>({...f,department:e.target.value}))}>
                    {["Emergency","ICU","General Medicine","Surgical Inpatient","Cardiology","Neurology"].map(d=><option key={d}>{d}</option>)}
                  </select>
                </label>
                <label className="field">Assigned Doctor
                  <select value={form.assigned_doctor_id} onChange={e=>setForm(f=>({...f,assigned_doctor_id:e.target.value}))}>
                    <option value="">— Unassigned —</option>
                    {doctors.filter(d=>d.shift_status!=="Off-Duty").map(d=>
                      <option key={d.doctor_id} value={d.doctor_id}>{d.name} ({d.specialty})</option>)}
                  </select>
                </label>
                <label className="field">Bed
                  <select value={form.bed_assigned} onChange={e=>setForm(f=>({...f,bed_assigned:e.target.value}))}>
                    <option value="">— No bed —</option>
                    {beds.filter(b=>!b.is_occupied || b.bed_number===form.bed_assigned).map(b=>
                      <option key={b.bed_number} value={b.bed_number}>{b.bed_number} ({b.bed_type}, {b.department})</option>)}
                  </select>
                </label>
                <label className="field">Triage Priority
                  <select value={form.triage_priority} onChange={e=>setForm(f=>({...f,triage_priority:e.target.value}))}>
                    {TRIAGE.map(t=><option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className="field">Recovery Status
                  <select value={form.recovery_status} onChange={e=>setForm(f=>({...f,recovery_status:e.target.value}))}>
                    {RECOVERY.map(r=><option key={r}>{r}</option>)}
                  </select>
                </label>
                <label className="field">Admission Date <input type="date" required value={form.admission_date} onChange={e=>setForm(f=>({...f,admission_date:e.target.value}))} /></label>
                <label className="field">Expected Discharge <input type="date" value={form.expected_discharge_date} onChange={e=>setForm(f=>({...f,expected_discharge_date:e.target.value}))} /></label>
                {modal !== "create" && (
                  <label className="field">Status
                    <select value={form.status} onChange={e=>setForm(f=>({...f,status:e.target.value}))}>
                      {STATUSES.map(s=><option key={s}>{s}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <label className="field" style={{ marginTop:12 }}>Clinical Notes
                <textarea rows={3} value={form.clinical_notes} onChange={e=>setForm(f=>({...f,clinical_notes:e.target.value}))}
                  style={{ width:"100%", resize:"vertical" }} />
              </label>
              <div className="row" style={{ marginTop:16, gap:10 }}>
                <button className="btn btn-primary" disabled={saving}>
                  <Save size={15} /> {saving ? "Saving…" : modal === "create" ? "Admit Patient" : "Save Changes"}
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
