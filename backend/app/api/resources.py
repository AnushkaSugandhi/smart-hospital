"""Beds & Resources management API."""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.security import CurrentUser, analyst, admin, viewer
from app.db.database import get_db
from app.db.models import Bed, Patient, Department
from app.services import audit_service

router = APIRouter(prefix="/api/v1/beds", tags=["beds"])


class BedCreate(BaseModel):
    bed_number: str
    department: str = "Emergency"
    bed_type: str = "Regular"  # Regular, ICU, Step-Down


class BedUpdate(BaseModel):
    department: Optional[str] = None
    bed_type: Optional[str] = None
    is_occupied: Optional[bool] = None
    patient_id: Optional[str] = None


@router.get("")
def list_beds(
    department: Optional[str] = None,
    bed_type: Optional[str] = None,
    occupied: Optional[bool] = None,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(viewer),
):
    q = db.query(Bed)
    if department:
        q = q.filter(Bed.department == department)
    if bed_type:
        q = q.filter(Bed.bed_type == bed_type)
    if occupied is not None:
        q = q.filter(Bed.is_occupied == occupied)
    beds = q.all()

    # Compute summary
    total = len(beds)
    occupied_count = sum(1 for b in beds if b.is_occupied)
    return {
        "total": total,
        "occupied": occupied_count,
        "available": total - occupied_count,
        "occupancy_rate": round(occupied_count / total * 100, 1) if total else 0.0,
        "beds": [b.to_dict() for b in beds],
    }


@router.post("", status_code=201)
def create_bed(payload: BedCreate, db: Session = Depends(get_db), user: CurrentUser = Depends(admin)):
    existing = db.query(Bed).filter(Bed.bed_number == payload.bed_number).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Bed {payload.bed_number} already exists.")
    bed = Bed(
        bed_number=payload.bed_number,
        department=payload.department,
        bed_type=payload.bed_type,
        is_occupied=False,
        patient_id=None,
    )
    db.add(bed)
    db.commit()
    db.refresh(bed)
    audit_service.record(db, user, "bed_create", "bed", payload.bed_number,
                         {"department": payload.department, "type": payload.bed_type})
    return {"status": "created", "bed": bed.to_dict()}


@router.patch("/{bed_number}")
def update_bed(bed_number: str, payload: BedUpdate, db: Session = Depends(get_db),
               user: CurrentUser = Depends(analyst)):
    bed = db.query(Bed).filter(Bed.bed_number == bed_number).first()
    if not bed:
        raise HTTPException(status_code=404, detail="Bed not found.")
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(bed, field, value)
    db.commit()
    db.refresh(bed)
    audit_service.record(db, user, "bed_update", "bed", bed_number,
                         {"occupied": bed.is_occupied, "patient": bed.patient_id})
    return {"status": "updated", "bed": bed.to_dict()}


@router.delete("/{bed_number}")
def delete_bed(bed_number: str, db: Session = Depends(get_db), user: CurrentUser = Depends(admin)):
    bed = db.query(Bed).filter(Bed.bed_number == bed_number).first()
    if not bed:
        raise HTTPException(status_code=404, detail="Bed not found.")
    if bed.is_occupied:
        raise HTTPException(status_code=409, detail="Cannot remove an occupied bed. Discharge patient first.")
    db.delete(bed)
    db.commit()
    audit_service.record(db, user, "bed_delete", "bed", bed_number, {})
    return {"status": "deleted", "bed_number": bed_number}


# --- Department capacity management ---
dept_router = APIRouter(prefix="/api/v1/departments", tags=["departments"])


class DepartmentUpdate(BaseModel):
    total_beds: Optional[int] = None
    total_icu: Optional[int] = None
    total_doctors: Optional[int] = None
    total_staff: Optional[int] = None


@dept_router.get("")
def list_departments(db: Session = Depends(get_db), user: CurrentUser = Depends(viewer)):
    depts = db.query(Department).all()
    result = []
    for d in depts:
        data = d.to_dict()
        # live counts
        occ_beds = db.query(Bed).filter(Bed.department == d.name, Bed.is_occupied == True).count()  # noqa
        total_beds = db.query(Bed).filter(Bed.department == d.name).count()
        patients = db.query(Patient).filter(Patient.department == d.name, Patient.status == "Admitted").count()
        data["occupied_beds"] = occ_beds
        data["available_beds"] = max(0, total_beds - occ_beds) if total_beds else d.total_beds
        data["admitted_patients"] = patients
        result.append(data)
    return result


@dept_router.patch("/{dept_id}")
def update_department(dept_id: int, payload: DepartmentUpdate, db: Session = Depends(get_db),
                      user: CurrentUser = Depends(admin)):
    dept = db.query(Department).filter(Department.id == dept_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found.")
    updates = payload.model_dump(exclude_none=True)
    for field, value in updates.items():
        if value < 0:
            raise HTTPException(status_code=422, detail=f"{field} cannot be negative.")
        setattr(dept, field, value)
    db.commit()
    db.refresh(dept)
    audit_service.record(db, user, "department_update", "department", dept_id, updates)
    return {"status": "updated", "department": dept.to_dict()}


# --- Current Resources Management (Ventilators, Oxygen, Blood) ---
from app.db.models import ResourceSnapshot

resource_router = APIRouter(prefix="/api/v1/resources", tags=["resources"])


class ResourceCurrentUpdate(BaseModel):
    department: str = "Emergency"
    ventilators_total: Optional[float] = None
    ventilators_in_use: Optional[float] = None
    ot_total: Optional[float] = None
    ot_in_use: Optional[float] = None
    oxygen_stock_hours: Optional[float] = None
    blood_a_pos: Optional[float] = None
    blood_a_neg: Optional[float] = None
    blood_b_pos: Optional[float] = None
    blood_b_neg: Optional[float] = None
    blood_o_pos: Optional[float] = None
    blood_o_neg: Optional[float] = None
    blood_ab_pos: Optional[float] = None
    blood_ab_neg: Optional[float] = None


@resource_router.get("/current")
def get_current_resources(department: str = "Emergency", db: Session = Depends(get_db),
                          user: CurrentUser = Depends(viewer)):
    latest = db.query(ResourceSnapshot).filter(ResourceSnapshot.department == department).order_by(ResourceSnapshot.id.desc()).first()
    if not latest:
        latest = db.query(ResourceSnapshot).order_by(ResourceSnapshot.id.desc()).first()
    return latest.to_dict() if latest else {}


@resource_router.patch("/current")
def update_current_resources(payload: ResourceCurrentUpdate, db: Session = Depends(get_db),
                             user: CurrentUser = Depends(analyst)):
    latest = db.query(ResourceSnapshot).filter(ResourceSnapshot.department == payload.department).order_by(ResourceSnapshot.id.desc()).first()
    if not latest:
        latest = db.query(ResourceSnapshot).order_by(ResourceSnapshot.id.desc()).first()
    if not latest:
        raise HTTPException(status_code=404, detail="No resource snapshot found to update.")

    updates = payload.model_dump(exclude_none=True)
    updates.pop("department", None)
    for field, value in updates.items():
        if value < 0:
            raise HTTPException(status_code=422, detail=f"{field} cannot be negative.")
        setattr(latest, field, value)
    db.commit()
    db.refresh(latest)
    audit_service.record(db, user, "resource_update", "resource_snapshot", latest.id, updates)
    return {"status": "updated", "snapshot": latest.to_dict()}
