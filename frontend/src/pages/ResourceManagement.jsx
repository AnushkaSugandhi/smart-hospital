import React, { useEffect, useState } from "react";
import { Sliders, Bed, Activity, Plus, Trash2, Edit2, Save, X, RefreshCw } from "lucide-react";
import {
  getDepartments,
  updateDepartment,
  getBeds,
  createBed,
  updateBed,
  deleteBed,
  getCurrentResources,
  updateCurrentResources,
} from "../services/api";
import { useApp } from "../context/AppContext";
import PageHeader from "../components/PageHeader";
import { Skeleton } from "../components/Skeleton";

export default function ResourceManagement() {
  const { can, notify, refresh } = useApp();
  const [departments, setDepartments] = useState([]);
  const [beds, setBeds] = useState([]);
  const [bedsSummary, setBedsSummary] = useState(null);
  const [resources, setResources] = useState({});
  const [loading, setLoading] = useState(true);

  // Department edit modal
  const [editDept, setEditDept] = useState(null);
  const [deptForm, setDeptForm] = useState({
    total_beds: 0,
    total_icu: 0,
    total_doctors: 0,
    total_staff: 0,
  });

  // Bed add modal
  const [addBedOpen, setAddBedOpen] = useState(false);
  const [bedForm, setBedForm] = useState({
    bed_number: "",
    department: "Emergency",
    bed_type: "Regular",
  });

  // Consumables edit state
  const [editingConsumables, setEditingConsumables] = useState(false);
  const [consumablesForm, setConsumablesForm] = useState({});

  async function loadData() {
    setLoading(true);
    try {
      const [deptRes, bedRes, resRes] = await Promise.all([
        getDepartments(),
        getBeds(),
        getCurrentResources().catch(() => ({})),
      ]);
      setDepartments(deptRes || []);
      setBeds(bedRes?.beds || []);
      setBedsSummary({
        total: bedRes?.total || 0,
        occupied: bedRes?.occupied || 0,
        available: bedRes?.available || 0,
        occupancy_rate: bedRes?.occupancy_rate || 0,
      });
      setResources(resRes || {});
      setConsumablesForm({
        ventilators_total: resRes?.ventilators_total || 25,
        ventilators_in_use: resRes?.ventilators_in_use || 16,
        oxygen_stock_hours: resRes?.oxygen_stock_hours || 48,
        blood_o_pos: resRes?.blood_o_pos || 24,
        blood_o_neg: resRes?.blood_o_neg || 8,
        blood_a_pos: resRes?.blood_a_pos || 18,
        blood_b_pos: resRes?.blood_b_pos || 15,
      });
    } catch (err) {
      notify("Failed to load resource data: " + err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleSaveDepartment(e) {
    e.preventDefault();
    if (!editDept) return;
    try {
      await updateDepartment(editDept.id, {
        total_beds: Number(deptForm.total_beds),
        total_icu: Number(deptForm.total_icu),
        total_doctors: Number(deptForm.total_doctors),
        total_staff: Number(deptForm.total_staff),
      });
      notify(`${editDept.name} capacity updated`);
      setEditDept(null);
      loadData();
      refresh();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function handleAddBed(e) {
    e.preventDefault();
    try {
      await createBed(bedForm);
      notify(`Bed ${bedForm.bed_number} created`);
      setAddBedOpen(false);
      setBedForm({ bed_number: "", department: "Emergency", bed_type: "Regular" });
      loadData();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function handleDeleteBed(bedNumber) {
    if (!window.confirm(`Are you sure you want to delete bed ${bedNumber}?`)) return;
    try {
      await deleteBed(bedNumber);
      notify(`Bed ${bedNumber} removed`);
      loadData();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function handleSaveConsumables(e) {
    e.preventDefault();
    try {
      await updateCurrentResources({
        department: "Emergency",
        ventilators_total: Number(consumablesForm.ventilators_total),
        ventilators_in_use: Number(consumablesForm.ventilators_in_use),
        oxygen_stock_hours: Number(consumablesForm.oxygen_stock_hours),
        blood_o_pos: Number(consumablesForm.blood_o_pos),
        blood_o_neg: Number(consumablesForm.blood_o_neg),
        blood_a_pos: Number(consumablesForm.blood_a_pos),
        blood_b_pos: Number(consumablesForm.blood_b_pos),
      });
      notify("Critical supplies and equipment updated");
      setEditingConsumables(false);
      loadData();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <div className="page">
      <PageHeader page="overview">
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-ghost" onClick={loadData}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </PageHeader>

      {/* Top Banner */}
      <section className="card" style={{ borderLeft: "4px solid var(--primary, #173B57)" }}>
        <div className="spread">
          <div>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Hospital Resource &amp; Capacity Control</h2>
            <p className="card-sub" style={{ margin: "4px 0 0" }}>
              Configure operational bed baselines, departmental staffing allocations, and critical consumables.
            </p>
          </div>
          {can("Admin") && (
            <button className="btn btn-primary" onClick={() => setAddBedOpen(true)}>
              <Plus size={14} style={{ marginRight: 4 }} /> Add New Bed
            </button>
          )}
        </div>
      </section>

      {/* Department Capacity Table */}
      <section className="card">
        <div className="card-title">
          <Sliders size={18} style={{ marginRight: 6 }} /> Department Capacity &amp; Resource Allocation
        </div>
        {loading ? (
          <Skeleton height={140} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Total Beds</th>
                  <th>Occupied Beds</th>
                  <th>Available Beds</th>
                  <th>ICU Beds</th>
                  <th>Target Doctors</th>
                  <th>Target Staff</th>
                  {can("Admin") && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.name}</strong> ({d.code})
                    </td>
                    <td className="num">{Math.round(d.total_beds)}</td>
                    <td className="num">{Math.round(d.occupied_beds ?? 0)}</td>
                    <td className="num" style={{ color: "var(--success, #249B68)", fontWeight: 600 }}>
                      {Math.round(d.available_beds ?? d.total_beds)}
                    </td>
                    <td className="num">{Math.round(d.total_icu)}</td>
                    <td className="num">{Math.round(d.total_doctors)}</td>
                    <td className="num">{Math.round(d.total_staff)}</td>
                    {can("Admin") && (
                      <td>
                        <button
                          className="btn btn-sm btn-ghost"
                          onClick={() => {
                            setEditDept(d);
                            setDeptForm({
                              total_beds: d.total_beds,
                              total_icu: d.total_icu,
                              total_doctors: d.total_doctors,
                              total_staff: d.total_staff,
                            });
                          }}
                        >
                          <Edit2 size={13} style={{ marginRight: 4 }} /> Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Critical Consumables & Equipment */}
      <section className="card">
        <div className="spread" style={{ marginBottom: 12 }}>
          <div className="card-title" style={{ margin: 0 }}>
            <Activity size={18} style={{ marginRight: 6 }} /> Critical Supplies &amp; Medical Gas Reserve
          </div>
          {can("Analyst") && !editingConsumables && (
            <button className="btn btn-sm btn-ghost" onClick={() => setEditingConsumables(true)}>
              <Edit2 size={13} style={{ marginRight: 4 }} /> Edit Supplies
            </button>
          )}
        </div>

        {editingConsumables ? (
          <form onSubmit={handleSaveConsumables}>
            <div className="grid grid-4" style={{ marginBottom: 16 }}>
              <label>
                Total Ventilators:
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.ventilators_total}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, ventilators_total: e.target.value })
                  }
                />
              </label>
              <label>
                Ventilators In Use:
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.ventilators_in_use}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, ventilators_in_use: e.target.value })
                  }
                />
              </label>
              <label>
                Oxygen Reserve (Hours):
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.oxygen_stock_hours}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, oxygen_stock_hours: e.target.value })
                  }
                />
              </label>
              <label>
                Blood O-Negative (Units):
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.blood_o_neg}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, blood_o_neg: e.target.value })
                  }
                />
              </label>
              <label>
                Blood O-Positive (Units):
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.blood_o_pos}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, blood_o_pos: e.target.value })
                  }
                />
              </label>
              <label>
                Blood A-Positive (Units):
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.blood_a_pos}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, blood_a_pos: e.target.value })
                  }
                />
              </label>
              <label>
                Blood B-Positive (Units):
                <input
                  type="number"
                  min="0"
                  value={consumablesForm.blood_b_pos}
                  onChange={(e) =>
                    setConsumablesForm({ ...consumablesForm, blood_b_pos: e.target.value })
                  }
                />
              </label>
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingConsumables(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Supplies
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-4">
            <div className="inset">
              <span className="eyebrow">Ventilators Active</span>
              <strong style={{ fontSize: "1.4rem" }}>
                {Math.round(resources.ventilators_in_use ?? 16)} / {Math.round(resources.ventilators_total ?? 25)}
              </strong>
              <small className="muted">Units in service</small>
            </div>
            <div className="inset">
              <span className="eyebrow">Oxygen Autonomy</span>
              <strong style={{ fontSize: "1.4rem", color: "var(--info, #3986C8)" }}>
                {Math.round(resources.oxygen_stock_hours ?? 48)} Hours
              </strong>
              <small className="muted">Liquid O2 manifold reserve</small>
            </div>
            <div className="inset">
              <span className="eyebrow">Universal Blood (O-)</span>
              <strong style={{ fontSize: "1.4rem", color: "var(--danger, #DC4C4C)" }}>
                {Math.round(resources.blood_o_neg ?? 8)} Units
              </strong>
              <small className="muted">Emergency crossmatch stock</small>
            </div>
            <div className="inset">
              <span className="eyebrow">Type O+ Stock</span>
              <strong style={{ fontSize: "1.4rem" }}>
                {Math.round(resources.blood_o_pos ?? 24)} Units
              </strong>
              <small className="muted">Standard blood bank reserve</small>
            </div>
          </div>
        )}
      </section>

      {/* Bed Registry List */}
      <section className="card">
        <div className="spread" style={{ marginBottom: 12 }}>
          <div className="card-title" style={{ margin: 0 }}>
            <Bed size={18} style={{ marginRight: 6 }} /> Bed Registry ({bedsSummary?.occupied ?? 0} occupied of {bedsSummary?.total ?? 0} beds — {bedsSummary?.occupancy_rate ?? 0}% occupancy)
          </div>
        </div>

        <div className="table-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Bed Number</th>
                <th>Department</th>
                <th>Type</th>
                <th>Status</th>
                <th>Patient ID</th>
                {can("Admin") && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {beds.map((b) => (
                <tr key={b.bed_number}>
                  <td><strong>{b.bed_number}</strong></td>
                  <td>{b.department}</td>
                  <td>{b.bed_type}</td>
                  <td>
                    <span
                      className="pill"
                      style={{
                        background: b.is_occupied ? "rgba(220, 76, 76, 0.12)" : "rgba(36, 155, 104, 0.12)",
                        color: b.is_occupied ? "var(--danger, #DC4C4C)" : "var(--success, #249B68)",
                        fontWeight: 600,
                      }}
                    >
                      {b.is_occupied ? "Occupied" : "Available"}
                    </span>
                  </td>
                  <td>{b.patient_id || "—"}</td>
                  {can("Admin") && (
                    <td>
                      {!b.is_occupied && (
                        <button
                          className="btn btn-sm btn-ghost"
                          style={{ color: "var(--danger)" }}
                          onClick={() => handleDeleteBed(b.bed_number)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Department Modal */}
      {editDept && (
        <div className="modal-overlay" onClick={() => setEditDept(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Edit Capacity — {editDept.name}</h3>
              <button className="btn btn-sm btn-ghost" onClick={() => setEditDept(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveDepartment}>
              <label>
                Total Inpatient Beds:
                <input
                  type="number"
                  min="0"
                  required
                  value={deptForm.total_beds}
                  onChange={(e) => setDeptForm({ ...deptForm, total_beds: e.target.value })}
                />
              </label>
              <label>
                Total ICU Beds:
                <input
                  type="number"
                  min="0"
                  required
                  value={deptForm.total_icu}
                  onChange={(e) => setDeptForm({ ...deptForm, total_icu: e.target.value })}
                />
              </label>
              <label>
                Target Doctor Staffing:
                <input
                  type="number"
                  min="0"
                  required
                  value={deptForm.total_doctors}
                  onChange={(e) => setDeptForm({ ...deptForm, total_doctors: e.target.value })}
                />
              </label>
              <label>
                Target Nursing / Care Staff:
                <input
                  type="number"
                  min="0"
                  required
                  value={deptForm.total_staff}
                  onChange={(e) => setDeptForm({ ...deptForm, total_staff: e.target.value })}
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setEditDept(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Bed Modal */}
      {addBedOpen && (
        <div className="modal-overlay" onClick={() => setAddBedOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Register New Bed</h3>
              <button className="btn btn-sm btn-ghost" onClick={() => setAddBedOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddBed}>
              <label>
                Bed Identifier / Number:
                <input
                  type="text"
                  required
                  placeholder="e.g. ED-41, ICU-21, GM-46"
                  value={bedForm.bed_number}
                  onChange={(e) => setBedForm({ ...bedForm, bed_number: e.target.value })}
                />
              </label>
              <label>
                Department:
                <select
                  value={bedForm.department}
                  onChange={(e) => setBedForm({ ...bedForm, department: e.target.value })}
                >
                  <option value="Emergency">Emergency</option>
                  <option value="ICU">ICU</option>
                  <option value="General Medicine">General Medicine</option>
                  <option value="Surgical Inpatient">Surgical Inpatient</option>
                </select>
              </label>
              <label>
                Bed Type:
                <select
                  value={bedForm.bed_type}
                  onChange={(e) => setBedForm({ ...bedForm, bed_type: e.target.value })}
                >
                  <option value="Regular">Regular Ward Bed</option>
                  <option value="ICU">Intensive Care Unit (ICU)</option>
                  <option value="Step-Down">Step-Down / HDU</option>
                </select>
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setAddBedOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Create Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
