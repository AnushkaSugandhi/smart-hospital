"""CascadeFlow service — simulates cross-department operational strain propagation.
Supports multiple surge/shortage drivers: admissions, emergency, doctors, staff.
"""

DRIVER_DEPENDENCIES = {
    "admissions": [
        {
            "source": "admissions",
            "target": "bed_demand",
            "factor": 0.75,
            "reason": "Admissions increase expected inpatient bed demand.",
        },
        {
            "source": "bed_demand",
            "target": "bed_occupancy",
            "factor": 0.90,
            "reason": "Higher bed demand raises general ward occupancy.",
        },
        {
            "source": "bed_occupancy",
            "target": "icu_pressure",
            "factor": 0.20,
            "reason": "High ward occupancy increases overflow pressure on ICU.",
        },
        {
            "source": "admissions",
            "target": "doctor_workload",
            "factor": 0.60,
            "reason": "Higher admission volume increases physician patient loads.",
        },
        {
            "source": "doctor_workload",
            "target": "staff_workload",
            "factor": 0.50,
            "reason": "Higher physician load intensifies nurse and care team strain.",
        },
    ],
    "emergency": [
        {
            "source": "emergency_surge",
            "target": "triage_backlog",
            "factor": 0.85,
            "reason": "Sudden emergency intake surges congest acute triage bays.",
        },
        {
            "source": "triage_backlog",
            "target": "bed_demand",
            "factor": 0.80,
            "reason": "Unadmitted emergency cases generate immediate acute bed demand.",
        },
        {
            "source": "bed_demand",
            "target": "icu_pressure",
            "factor": 0.35,
            "reason": "Severe emergency presentations require immediate intensive care step-ups.",
        },
        {
            "source": "emergency_surge",
            "target": "doctor_workload",
            "factor": 0.75,
            "reason": "Critical emergency resuscitations require dedicated physician presence.",
        },
        {
            "source": "doctor_workload",
            "target": "staff_workload",
            "factor": 0.65,
            "reason": "Emergency stabilization requires continuous one-on-one nursing support.",
        },
    ],
    "doctors": [
        {
            "source": "doctor_shortage",
            "target": "doctor_workload",
            "factor": 1.25,
            "reason": "Physician absences proportionally increase patient-to-doctor ratios.",
        },
        {
            "source": "doctor_workload",
            "target": "patient_wait_time",
            "factor": 0.85,
            "reason": "Overloaded doctors take longer to review test results and round.",
        },
        {
            "source": "patient_wait_time",
            "target": "discharge_delay",
            "factor": 0.70,
            "reason": "Rounds and discharge summaries are delayed, keeping beds occupied.",
        },
        {
            "source": "discharge_delay",
            "target": "bed_occupancy",
            "factor": 0.60,
            "reason": "Delayed discharges prevent new admissions from entering beds.",
        },
        {
            "source": "doctor_shortage",
            "target": "staff_workload",
            "factor": 0.55,
            "reason": "Nursing staff take on additional communication and coordination burden.",
        },
    ],
    "staff": [
        {
            "source": "staff_shortage",
            "target": "staff_workload",
            "factor": 1.30,
            "reason": "Reduced nurse headcount directly inflates nurse-to-patient ratios.",
        },
        {
            "source": "staff_workload",
            "target": "bed_turnover_slowdown",
            "factor": 0.85,
            "reason": "Bed sanitization, transport, and handovers take substantially longer.",
        },
        {
            "source": "bed_turnover_slowdown",
            "target": "emergency_boarding",
            "factor": 0.75,
            "reason": "Emergency patients wait in corridors because inpatient beds are unready.",
        },
        {
            "source": "staff_workload",
            "target": "medication_administration_delay",
            "factor": 0.60,
            "reason": "High staff strain increases rounds time for time-critical medications.",
        },
        {
            "source": "staff_shortage",
            "target": "icu_pressure",
            "factor": 0.40,
            "reason": "Specialized ICU nurse ratios drop below critical 1:1 guidelines.",
        },
    ],
}

# Backward compatibility alias
DEPENDENCIES = DRIVER_DEPENDENCIES["admissions"]


def analyze_cascade(change_pct: float, driver: str = "admissions") -> list[dict]:
    driver_key = driver.lower() if driver else "admissions"
    if driver_key not in DRIVER_DEPENDENCIES:
        driver_key = "admissions"

    deps = DRIVER_DEPENDENCIES[driver_key]
    results = []
    for dep in deps:
        propagated = change_pct * dep["factor"]
        results.append({
            "source": dep["source"],
            "target": dep["target"],
            "factor": dep["factor"],
            "change_pct": round(propagated, 2),
            "reason": dep["reason"],
        })
    return results
