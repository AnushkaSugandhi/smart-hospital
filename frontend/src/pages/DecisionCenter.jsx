import React, { useEffect, useMemo, useState } from "react";
import { ClipboardList, Save, CheckCircle, Edit3, X } from "lucide-react";
import { getDecisions, recordDecision, updateDecisionOutcome, createHindsightEvent } from "../services/api";
import { useApp } from "../context/AppContext";
import PageHeader from "../components/PageHeader";
import NextActions from "../components/NextActions";
import { EmptyState, Skeleton } from "../components/Skeleton";

export default function DecisionCenter() {
  const { summary, can, notify, user } = useApp();
  const [decisions, setDecisions] = useState(null);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState({
    issue: "",
    recommendation: "",
    administrator_action: "",
    department: summary?.department === "All departments" ? "Emergency" : summary?.department || "Emergency",
  });
  const [saving, setSaving] = useState(false);
  const [outcomeModal, setOutcomeModal] = useState(null); // decision object
  const [modalOutcome, setModalOutcome] = useState("resolved");
  const [modalDetails, setModalDetails] = useState("");
  const [saveToHindsight, setSaveToHindsight] = useState(false);

  const load = () => getDecisions().then(setDecisions).catch(() => setDecisions([]));
  useEffect(() => { load(); }, []);

  const topAlert = summary?.alerts?.[0];
  useEffect(() => {
    if (topAlert && !form.issue) {
      setForm((f) => ({
        ...f,
        issue: topAlert.reason.split(". ")[0],
        recommendation: topAlert.suggested_action,
      }));
    }
  }, [topAlert?.id]);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await recordDecision({
        ...form,
        outcome: "pending",
        outcome_details: "Monitoring 48h resolution metrics.",
      });
      notify("Decision recorded in the audit trail");
      setForm((f) => ({ ...f, administrator_action: "" }));
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateOutcome(e) {
    e.preventDefault();
    if (!outcomeModal) return;
    try {
      await updateDecisionOutcome(outcomeModal.id, modalOutcome, modalDetails);
      if (saveToHindsight && modalOutcome === "resolved") {
        await createHindsightEvent({
          department: outcomeModal.department || "Emergency",
          situation: outcomeModal.issue,
          previous_action: outcomeModal.administrator_action,
          outcome: modalDetails || "Operational metrics returned to safe thresholds.",
          outcome_status: "resolved",
          admissions: summary?.snapshot?.admissions || 75.0,
          emergency_cases: summary?.snapshot?.emergency_cases || 15.0,
          bed_occupancy: summary?.snapshot?.bed_occupancy || 0.85,
          icu_occupancy: summary?.snapshot?.icu_occupancy || 0.80,
          doctor_workload: summary?.snapshot?.doctor_workload || 11.0,
          staff_workload: summary?.snapshot?.staff_workload || 8.5,
        });
        notify("Outcome updated and saved to Hindsight library!");
      } else {
        notify("Decision outcome updated");
      }
      setOutcomeModal(null);
      load();
    } catch (err) {
      notify(err.message, "error");
    }
  }

  const shown = useMemo(
    () =>
      (decisions || []).filter(
        (d) =>
          !filter ||
          `${d.issue} ${d.administrator_action} ${d.recorded_by} ${d.outcome}`
            .toLowerCase()
            .includes(filter.toLowerCase())
      ),
    [decisions, filter]
  );

  const situation = [
    [
      "Current situation",
      summary?.risk
        ? `Risk ${summary.risk.score}/100 (${summary.risk.level_label}); top driver: ${summary.risk.top_driver}.`
        : "Operational state normal.",
    ],
    [
      "Historical memory",
      summary?.hindsight
        ? `${summary.hindsight.similarity_score}% similar to ${summary.hindsight.date}: ${summary.hindsight.previous_action}`
        : "No historical match.",
    ],
    [
      "Active alerts",
      summary?.alerts?.length
        ? summary.alerts.slice(0, 2).map((a) => a.reason.split(". ")[0]).join(" · ")
        : "None",
    ],
  ];

  return (
    <div className="page">
      <PageHeader page="decision" />
      <div className="grid grid-2">
        <section className="card">
          <div className="card-title">Situation summary</div>
          <div className="stack">
            {situation.map(([k, v]) => (
              <div className="inset" key={k}>
                <span className="eyebrow">{k}</span>
                <p style={{ margin: "4px 0 0", color: "var(--text)" }}>{v}</p>
              </div>
            ))}
          </div>
        </section>
        <NextActions />
      </div>

      {can("Analyst") ? (
        <form className="card" onSubmit={save} aria-labelledby="record-title">
          <div className="card-title" id="record-title">
            <Save size={17} aria-hidden="true" /> Record a decision
          </div>
          <div className="grid grid-2">
            <label className="field">
              Issue
              <input
                type="text"
                required
                value={form.issue}
                onChange={(e) => setForm({ ...form, issue: e.target.value })}
              />
            </label>
            <label className="field">
              Recommendation considered
              <input
                type="text"
                required
                value={form.recommendation}
                onChange={(e) => setForm({ ...form, recommendation: e.target.value })}
              />
            </label>
            <label className="field">
              Action taken
              <input
                type="text"
                required
                placeholder="e.g. Activated discharge lounge and called 2 on-call doctors"
                value={form.administrator_action}
                onChange={(e) => setForm({ ...form, administrator_action: e.target.value })}
              />
            </label>
            <label className="field">
              Department
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </label>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : "Record decision"}
            </button>
            <small>Recorded as {user.full_name || user.username} ({user.role}).</small>
          </div>
        </form>
      ) : (
        <p className="muted">You have view-only access. Analysts and Admins can record decisions.</p>
      )}

      <section className="card">
        <div className="spread" style={{ marginBottom: 10 }}>
          <div className="card-title" style={{ margin: 0 }}>
            <ClipboardList size={17} aria-hidden="true" /> Decision history
          </div>
          <input
            type="search"
            placeholder="Filter decisions"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ maxWidth: 240 }}
            aria-label="Filter decisions"
          />
        </div>
        {decisions == null ? (
          <Skeleton height={160} />
        ) : shown.length === 0 ? (
          <EmptyState icon={ClipboardList} title={filter ? "No matching decisions" : "No decisions yet"} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Department</th>
                  <th>Issue</th>
                  <th>Action</th>
                  <th>Status</th>
                  <th>By</th>
                  {can("Analyst") && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.id}>
                    <td className="num">{d.timestamp}</td>
                    <td>{d.department}</td>
                    <td>{d.issue}</td>
                    <td style={{ color: "var(--text)" }}>{d.administrator_action}</td>
                    <td>
                      <span
                        className="pill"
                        style={{
                          background:
                            d.outcome === "resolved"
                              ? "rgba(36, 155, 104, 0.15)"
                              : d.outcome === "failed"
                              ? "rgba(220, 76, 76, 0.15)"
                              : "rgba(230, 162, 60, 0.15)",
                          color:
                            d.outcome === "resolved"
                              ? "var(--success, #249B68)"
                              : d.outcome === "failed"
                              ? "var(--danger, #DC4C4C)"
                              : "var(--warning, #E6A23C)",
                          fontWeight: 600,
                        }}
                      >
                        {d.outcome}
                      </span>
                    </td>
                    <td>{d.recorded_by}</td>
                    {can("Analyst") && (
                      <td>
                        <button
                          className="btn btn-sm btn-ghost"
                          title="Update post-intervention outcome"
                          onClick={() => {
                            setOutcomeModal(d);
                            setModalOutcome(d.outcome || "resolved");
                            setModalDetails(d.outcome_details || "");
                            setSaveToHindsight(false);
                          }}
                        >
                          <Edit3 size={13} style={{ marginRight: 4 }} />
                          Update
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

      {/* Outcome Modal */}
      {outcomeModal && (
        <div className="modal-overlay" onClick={() => setOutcomeModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="spread" style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Update Decision Outcome</h3>
              <button className="btn btn-sm btn-ghost" onClick={() => setOutcomeModal(null)}>
                <X size={16} />
              </button>
            </div>
            <p className="card-sub" style={{ marginBottom: 14 }}>
              <b>Issue:</b> {outcomeModal.issue}<br />
              <b>Action Taken:</b> {outcomeModal.administrator_action}
            </p>
            <form onSubmit={handleUpdateOutcome}>
              <label>
                Evaluation Outcome:
                <select value={modalOutcome} onChange={(e) => setModalOutcome(e.target.value)}>
                  <option value="resolved">Resolved — Operational pressure relieved</option>
                  <option value="partially_resolved">Partially Resolved — Marginal improvement</option>
                  <option value="pending">Pending — Still monitoring metrics</option>
                  <option value="failed">Failed — Pressure persisted or escalated</option>
                </select>
              </label>

              <label>
                Post-Intervention Details & Metric Changes:
                <textarea
                  value={modalDetails}
                  placeholder="e.g. Bed occupancy dropped by 12% over 36h. No patient diversions required."
                  onChange={(e) => setModalDetails(e.target.value)}
                />
              </label>

              {modalOutcome === "resolved" && (
                <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={saveToHindsight}
                    onChange={(e) => setSaveToHindsight(e.target.checked)}
                    style={{ width: "auto", margin: 0 }}
                  />
                  <span>Save this resolved intervention to Hindsight knowledgebase</span>
                </label>
              )}

              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setOutcomeModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Outcome
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
