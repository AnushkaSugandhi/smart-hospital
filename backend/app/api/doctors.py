"""Doctor CRUD API — full create/read/update/delete with RBAC and audit logging."""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.security import CurrentUser, analyst, admin, viewer
from app.db.database import get_db
from app.db.models import Doctor, Patient

from app.services import audit_service

router = APIRouter(prefix="/api/v1/doctors", tags=["doctors"])

SHIFT_STATUSES = ["On-Duty", "Off-Duty", "On-Call"]
AVAILABILITY = ["Available", "Busy", "On-Leave"]


class DoctorCreate(BaseModel):
    name: str
    specialty: str
    department: str = "Emergency"
    contact: Optional[str] = ""
    shift_status: str = "On-Duty"
    shift_timing: Optional[str] = "08:00 - 20:00"
    availability: str = "Available"
    username: Optional[str] = None  # links to User account for Doctor login


class DoctorUpdate(BaseModel):
    name: Optional[str] = None
    specialty: Optional[str] = None
    department: Optional[str] = None
    contact: Optional[str] = None
    shift_status: Optional[str] = None
    shift_timing: Optional[str] = None
    availability: Optional[str] = None
    username: Optional[str] = None


def _next_doctor_id(db: Session) -> str:
    last = db.query(Doctor).order_by(Doctor.id.desc()).first()
    num = (last.id + 1 + 100) if last else 101
    return f"DOC-{num}"


@router.get("")
def list_doctors(
    department: Optional[str] = None,
    shift_status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(viewer),
):
    """List all doctors with current workload calculated from assigned patients."""
    q = db.query(Doctor)
    if department:
        q = q.filter(Doctor.department == department)
    if shift_status:
        q = q.filter(Doctor.shift_status == shift_status)
    if search:
        q = q.filter(Doctor.name.ilike(f"%{search}%") | Doctor.specialty.ilike(f"%{search}%"))

    doctors = q.all()

    # Recalculate active_patients from actual DB records
    for doc in doctors:
        actual = db.query(Patient).filter(
            Patient.assigned_doctor_id == doc.doctor_id,
            Patient.status == "Admitted"
        ).count()
        if actual != doc.active_patients:
            doc.active_patients = actual
            doc.workload_score = round(actual * 1.1, 1)

    db.commit()
    return [d.to_dict() for d in doctors]


@router.get("/me")
def get_my_profile(db: Session = Depends(get_db), user: CurrentUser = Depends(viewer)):
    """Doctor: get own profile by linked username."""
    doc = db.query(Doctor).filter(Doctor.username == user.username).first()
    if not doc:
        raise HTTPException(status_code=404, detail="No doctor profile linked to your account.")
    data = doc.to_dict()
    # Attach assigned patients
    patients = db.query(Patient).filter(
        Patient.assigned_doctor_id == doc.doctor_id,
        Patient.status == "Admitted"
    ).all()
    data["assigned_patients"] = [
        {"patient_id": p.patient_id, "name": p.name, "department": p.department,
         "triage_priority": p.triage_priority, "recovery_status": p.recovery_status or "Stable",
         "admission_date": p.admission_date}
        for p in patients
    ]
    return data


@router.get("/{doctor_id}")
def get_doctor(doctor_id: str, db: Session = Depends(get_db), user: CurrentUser = Depends(viewer)):
    doc = db.query(Doctor).filter(Doctor.doctor_id == doctor_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    return doc.to_dict()


@router.post("", status_code=201)
def create_doctor(payload: DoctorCreate, db: Session = Depends(get_db), user: CurrentUser = Depends(admin)):
    """Add a new doctor. Admin only."""
    doctor_id = _next_doctor_id(db)
    doctor = Doctor(
        doctor_id=doctor_id,
        name=payload.name,
        specialty=payload.specialty,
        department=payload.department,
        contact=payload.contact,
        shift_status=payload.shift_status,
        shift_timing=payload.shift_timing,
        availability=payload.availability,
        active_patients=0,
        workload_score=0.0,
        username=payload.username,
    )
    db.add(doctor)
    db.commit()
    db.refresh(doctor)
    audit_service.record(db, user, "doctor_create", "doctor", doctor_id,
                         {"name": payload.name, "department": payload.department})
    return {"status": "created", "doctor": doctor.to_dict()}


@router.patch("/{doctor_id}")
def update_doctor(doctor_id: str, payload: DoctorUpdate, db: Session = Depends(get_db),
                  user: CurrentUser = Depends(analyst)):
    """Update a doctor record. Analyst+ for shift status; Admin for all fields."""
    doc = db.query(Doctor).filter(Doctor.doctor_id == doctor_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Doctor not found.")

    update_data = payload.model_dump(exclude_none=True)

    # Analyst may only change shift_status and availability
    if not user.has_role("Admin"):
        allowed = {"shift_status", "availability"}
        update_data = {k: v for k, v in update_data.items() if k in allowed}

    for field, value in update_data.items():
        setattr(doc, field, value)

    db.commit()
    db.refresh(doc)
    audit_service.record(db, user, "doctor_update", "doctor", doctor_id,
                         {"fields": list(update_data.keys())})
    return {"status": "updated", "doctor": doc.to_dict()}


@router.delete("/{doctor_id}")
def delete_doctor(doctor_id: str, db: Session = Depends(get_db), user: CurrentUser = Depends(admin)):
    """Remove a doctor. Admin only. Unassigns patients first."""
    doc = db.query(Doctor).filter(Doctor.doctor_id == doctor_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    # Unassign all patients
    db.query(Patient).filter(Patient.assigned_doctor_id == doctor_id).update(
        {"assigned_doctor_id": None}
    )
    db.delete(doc)
    db.commit()
    audit_service.record(db, user, "doctor_delete", "doctor", doctor_id, {})
    return {"status": "deleted", "doctor_id": doctor_id}
