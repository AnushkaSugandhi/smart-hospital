"""Patient CRUD API — full create/read/update/delete with RBAC and audit logging."""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.security import CurrentUser, doctor, analyst, admin, viewer
from app.db.database import get_db
from app.db.models import Patient, Doctor, Bed
from app.services import audit_service
from app.services.upload_service import mask_value

router = APIRouter(prefix="/api/v1/patients", tags=["patients"])

TRIAGE_LEVELS = ["Level 1 - Resuscitation", "Level 2 - Emergent", "Level 3 - Urgent", "Level 4 - Less Urgent", "Level 5 - Non-Urgent"]
STATUSES = ["Admitted", "Discharged", "Transferred"]
RECOVERY_STATUSES = ["Stable", "Improving", "Critical", "Recovered"]


class PatientCreate(BaseModel):
    name: str
    age: int
    gender: str
    contact: Optional[str] = ""
    diagnosis: Optional[str] = ""
    department: str = "Emergency"
    assigned_doctor_id: Optional[str] = ""
    triage_priority: str = "Level 3 - Urgent"
    admission_date: str
    expected_discharge_date: Optional[str] = ""
    bed_assigned: Optional[str] = ""
    recovery_status: str = "Stable"
    clinical_notes: Optional[str] = ""


class PatientUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    contact: Optional[str] = None
    diagnosis: Optional[str] = None
    department: Optional[str] = None
    assigned_doctor_id: Optional[str] = None
    triage_priority: Optional[str] = None
    admission_date: Optional[str] = None
    expected_discharge_date: Optional[str] = None
    actual_discharge_date: Optional[str] = None
    bed_assigned: Optional[str] = None
    status: Optional[str] = None
    recovery_status: Optional[str] = None
    clinical_notes: Optional[str] = None


def _mask(patient_dict: dict) -> dict:
    patient_dict["name"] = mask_value(patient_dict["name"])
    if patient_dict.get("contact"):
        patient_dict["contact"] = "***"
    return patient_dict


def _next_patient_id(db: Session) -> str:
    last = db.query(Patient).order_by(Patient.id.desc()).first()
    num = (last.id + 1) if last else 1
    return f"PT-{num:04d}"


@router.get("")
def list_patients(
    department: Optional[str] = None,
    status: Optional[str] = None,
    doctor_id: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(viewer),
):
    """List patients. Analyst+ sees full names; Viewers and Doctors see masked names.
    Doctors only see patients assigned to them."""
    q = db.query(Patient)
    if department:
        q = q.filter(Patient.department == department)
    if status:
        q = q.filter(Patient.status == status)
    if doctor_id:
        q = q.filter(Patient.assigned_doctor_id == doctor_id)
    if search:
        q = q.filter(Patient.name.ilike(f"%{search}%") | Patient.patient_id.ilike(f"%{search}%"))

    # Doctors: restrict to their own patients
    if user.role == "Doctor":
        # find their doctor_id by username
        doc = db.query(Doctor).filter(Doctor.username == user.username).first()
        if doc:
            q = q.filter(Patient.assigned_doctor_id == doc.doctor_id)
        else:
            return {"total": 0, "page": page, "page_size": page_size, "patients": []}

    total = q.count()
    patients = q.offset((page - 1) * page_size).limit(page_size).all()
    result = [p.to_dict() for p in patients]

    if not user.has_role("Analyst"):
        result = [_mask(p) for p in result]

    return {"total": total, "page": page, "page_size": page_size, "patients": result}


@router.get("/{patient_id}")
def get_patient(patient_id: str, db: Session = Depends(get_db), user: CurrentUser = Depends(viewer)):
    """Get a single patient record."""
    p = db.query(Patient).filter(Patient.patient_id == patient_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Patient not found.")
    # Doctors: only own patients
    if user.role == "Doctor":
        doc = db.query(Doctor).filter(Doctor.username == user.username).first()
        if not doc or p.assigned_doctor_id != doc.doctor_id:
            raise HTTPException(status_code=403, detail="You can only view your assigned patients.")
    data = p.to_dict()
    if not user.has_role("Analyst"):
        data = _mask(data)
    return data


@router.post("", status_code=201)
def create_patient(payload: PatientCreate, db: Session = Depends(get_db), user: CurrentUser = Depends(analyst)):
    """Admit a new patient. Analyst+ required."""
    if payload.age < 0 or payload.age > 150:
        raise HTTPException(status_code=422, detail="Invalid age.")
    patient_id = _next_patient_id(db)
    assigned_doc = None
    if payload.assigned_doctor_id:
        assigned_doc = db.query(Doctor).filter(Doctor.doctor_id == payload.assigned_doctor_id).first()
        if not assigned_doc:
            raise HTTPException(status_code=404, detail=f"Assigned doctor '{payload.assigned_doctor_id}' not found.")
    patient = Patient(
        patient_id=patient_id,
        name=payload.name,
        age=payload.age,
        gender=payload.gender,
        contact=payload.contact,
        diagnosis=payload.diagnosis,
        department=payload.department,
        assigned_doctor_id=payload.assigned_doctor_id or None,
        triage_priority=payload.triage_priority,
        admission_date=payload.admission_date,
        expected_discharge_date=payload.expected_discharge_date or None,
        bed_assigned=payload.bed_assigned or None,
        status="Admitted",
        recovery_status=payload.recovery_status,
        clinical_notes=payload.clinical_notes,
    )
    db.add(patient)
    # update bed occupied if assigned
    if payload.bed_assigned:
        bed = db.query(Bed).filter(Bed.bed_number == payload.bed_assigned).first()
        if bed:
            bed.is_occupied = True
            bed.patient_id = patient_id
    # increment doctor active_patients
    if assigned_doc:
        assigned_doc.active_patients = (assigned_doc.active_patients or 0) + 1
        assigned_doc.workload_score = round(assigned_doc.active_patients * 1.1, 1)
    db.commit()
    db.refresh(patient)
    audit_service.record(db, user, "patient_admit", "patient", patient_id,
                         {"name": payload.name[:30], "department": payload.department})
    return {"status": "admitted", "patient": patient.to_dict()}


@router.patch("/{patient_id}")
def update_patient(patient_id: str, payload: PatientUpdate, db: Session = Depends(get_db),
                   user: CurrentUser = Depends(doctor)):
    """Update a patient record. Analyst+ for most fields; Doctor for clinical_notes + recovery_status of own patients."""
    p = db.query(Patient).filter(Patient.patient_id == patient_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Patient not found.")

    # Doctors may only update clinical notes and recovery status for their own patients
    if user.role == "Doctor":
        doc = db.query(Doctor).filter(Doctor.username == user.username).first()
        if not doc or p.assigned_doctor_id != doc.doctor_id:
            raise HTTPException(status_code=403, detail="You can only update your assigned patients.")
        # Only allow clinical notes + recovery_status for Doctors
        allowed_fields = {"clinical_notes", "recovery_status"}
        raw_payload = payload.model_dump(exclude_none=True)
        disallowed = set(raw_payload) - allowed_fields
        if disallowed:
            raise HTTPException(
                status_code=403,
                detail=f"Doctors may only update clinical_notes and recovery_status (not: {', '.join(sorted(disallowed))}).",
            )
        payload_dict = {k: v for k, v in raw_payload.items() if k in allowed_fields}
    else:
        payload_dict = payload.model_dump(exclude_none=True)
        if "assigned_doctor_id" in payload_dict:
            payload_dict["assigned_doctor_id"] = payload_dict["assigned_doctor_id"] or None
            if payload_dict["assigned_doctor_id"]:
                if not db.query(Doctor).filter(Doctor.doctor_id == payload_dict["assigned_doctor_id"]).first():
                    raise HTTPException(
                        status_code=404,
                        detail=f"Assigned doctor '{payload_dict['assigned_doctor_id']}' not found.",
                    )

    old_bed = p.bed_assigned
    old_doctor = p.assigned_doctor_id

    for field, value in payload_dict.items():
        setattr(p, field, value)

    # Handle bed re-assignment
    if "bed_assigned" in payload_dict and payload_dict["bed_assigned"] != old_bed:
        if old_bed:
            old_b = db.query(Bed).filter(Bed.bed_number == old_bed).first()
            if old_b:
                old_b.is_occupied = False
                old_b.patient_id = None
        if payload_dict["bed_assigned"]:
            new_b = db.query(Bed).filter(Bed.bed_number == payload_dict["bed_assigned"]).first()
            if new_b:
                new_b.is_occupied = True
                new_b.patient_id = patient_id

    # Handle doctor re-assignment workload
    if "assigned_doctor_id" in payload_dict and payload_dict["assigned_doctor_id"] != old_doctor:
        if old_doctor:
            od = db.query(Doctor).filter(Doctor.doctor_id == old_doctor).first()
            if od and od.active_patients > 0:
                od.active_patients -= 1
                od.workload_score = round(od.active_patients * 1.1, 1)
        if payload_dict["assigned_doctor_id"]:
            nd = db.query(Doctor).filter(Doctor.doctor_id == payload_dict["assigned_doctor_id"]).first()
            if nd:
                nd.active_patients = (nd.active_patients or 0) + 1
                nd.workload_score = round(nd.active_patients * 1.1, 1)

    # Handle discharge
    if payload_dict.get("status") == "Discharged" and not p.actual_discharge_date:
        from datetime import date
        p.actual_discharge_date = str(date.today())
        if p.bed_assigned:
            b = db.query(Bed).filter(Bed.bed_number == p.bed_assigned).first()
            if b:
                b.is_occupied = False
                b.patient_id = None
        p.bed_assigned = None

    db.commit()
    db.refresh(p)
    audit_service.record(db, user, "patient_update", "patient", patient_id,
                         {"fields": list(payload_dict.keys())})
    data = p.to_dict()
    if not user.has_role("Analyst"):
        data = _mask(data)
    return {"status": "updated", "patient": data}


@router.delete("/{patient_id}")
def delete_patient(patient_id: str, db: Session = Depends(get_db), user: CurrentUser = Depends(admin)):
    """Remove a patient record. Admin only."""
    p = db.query(Patient).filter(Patient.patient_id == patient_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Patient not found.")
    if p.bed_assigned:
        b = db.query(Bed).filter(Bed.bed_number == p.bed_assigned).first()
        if b:
            b.is_occupied = False
            b.patient_id = None
    if p.assigned_doctor_id:
        doc = db.query(Doctor).filter(Doctor.doctor_id == p.assigned_doctor_id).first()
        if doc and doc.active_patients > 0:
            doc.active_patients -= 1
            doc.workload_score = round(doc.active_patients * 1.1, 1)
    db.delete(p)
    db.commit()
    audit_service.record(db, user, "patient_delete", "patient", patient_id, {})
    return {"status": "deleted", "patient_id": patient_id}
