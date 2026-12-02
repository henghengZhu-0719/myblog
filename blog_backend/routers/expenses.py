from datetime import date
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import BigInteger, Column, Date, ForeignKey, Index, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from database import Base, get_db
from utils.owner import get_owner_id

router = APIRouter()

class Expense(Base):
    __tablename__ = "personal_expense"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("user.id"), nullable=False)
    amount = Column(Numeric(12, 2), nullable=False)
    subject = Column(String(120), nullable=False)
    spent_on = Column(Date, nullable=False)
    __table_args__ = (Index("ix_personal_expense_user_date", "user_id", "spent_on"),)

class ExpenseBudget(Base):
    __tablename__ = "personal_expense_budget"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("user.id"), nullable=False)
    month = Column(Date, nullable=False)
    opening_amount = Column(Numeric(12, 2), nullable=False)
    __table_args__ = (UniqueConstraint("user_id", "month", name="uq_expense_budget_user_month"),)

class RecurringExpense(Base):
    __tablename__ = "personal_expense_recurring"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("user.id"), nullable=False)
    amount = Column(Numeric(12, 2), nullable=False)
    subject = Column(String(120), nullable=False)
    starts_on = Column(Date, nullable=False)
    months = Column(BigInteger, nullable=True)

class RecurringPosting(Base):
    __tablename__ = "personal_expense_recurring_posting"
    user_id = Column(BigInteger, ForeignKey("user.id"), primary_key=True)
    rule_id = Column(BigInteger, primary_key=True)
    month = Column(Date, primary_key=True)

class RecurringInput(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    subject: str = Field(min_length=1, max_length=120)
    starts_on: date
    months: Optional[int] = Field(default=None, ge=1, le=120)

def materialize_recurring(db, owner_id, day):
    month = day.replace(day=1)
    rules = db.query(RecurringExpense).filter_by(user_id=owner_id).all()
    for rule in rules:
        start = rule.starts_on
        offset = (month.year - start.year) * 12 + month.month - start.month
        if offset < 0 or (rule.months is not None and offset >= rule.months):
            continue
        if db.query(RecurringPosting).filter_by(user_id=owner_id, rule_id=rule.id, month=month).first():
            continue
        try:
            with db.begin_nested():
                db.add(RecurringPosting(user_id=owner_id, rule_id=rule.id, month=month))
                db.flush()
                cents = int(rule.amount * 100)
                if rule.months is not None:
                    base, extra = divmod(cents, rule.months)
                    cents = base + int(offset < extra)
                if cents:
                    db.add(Expense(user_id=owner_id, subject=rule.subject, amount=Decimal(cents)/100, spent_on=month))
                db.flush()
        except IntegrityError:
            if not db.query(RecurringPosting).filter_by(user_id=owner_id, rule_id=rule.id, month=month).first():
                raise
    db.commit()

@router.get("/expenses/recurring")
def list_recurring(db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    return [{"id": r.id, "subject": r.subject, "amount": str(r.amount), "starts_on": r.starts_on.isoformat(), "months": r.months}
            for r in db.query(RecurringExpense).filter_by(user_id=owner_id).order_by(RecurringExpense.id).all()]

@router.post("/expenses/recurring", status_code=201)
def create_recurring(payload: RecurringInput, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    subject = payload.subject.strip()
    if not subject:
        raise HTTPException(422, "请输入消费对象")
    row = RecurringExpense(user_id=owner_id, subject=subject, amount=payload.amount,
                           starts_on=payload.starts_on.replace(day=1), months=payload.months)
    db.add(row)
    db.commit()
    return {"id": row.id}

@router.delete("/expenses/recurring/{rule_id}")
def delete_recurring(rule_id: int, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    row = db.query(RecurringExpense).filter_by(user_id=owner_id, id=rule_id).first()
    if not row:
        raise HTTPException(404, "规则不存在")
    db.delete(row)
    db.commit()
    return {"ok": True}

class BudgetInput(BaseModel):
    opening_amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)

@router.put("/expenses/budget")
def set_budget(payload: BudgetInput, month: str = Query(..., pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    try:
        start = date.fromisoformat(month + "-01")
    except ValueError:
        raise HTTPException(422, "月份无效")
    query = db.query(ExpenseBudget).filter_by(user_id=owner_id, month=start)
    row = query.first()
    if row is None:
        db.add(ExpenseBudget(user_id=owner_id, month=start, opening_amount=payload.opening_amount))
    else:
        row.opening_amount = payload.opening_amount
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        row = query.first()
        if row is None:
            raise
        row.opening_amount = payload.opening_amount
        db.commit()
    return {"opening_amount": str(payload.opening_amount)}


class ExpenseInput(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    subject: str = Field(min_length=1, max_length=120)
    spent_on: Optional[date] = None

def serialize(row):
    return {"id": row.id, "amount": str(row.amount), "subject": row.subject, "spent_on": row.spent_on.isoformat()}

def values(payload):
    subject = payload.subject.strip()
    if not subject:
        raise HTTPException(422, "请输入消费对象")
    return dict(amount=payload.amount, subject=subject, spent_on=payload.spent_on or date.today())

@router.get("/expenses")
def list_expenses(month: str = Query(..., pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    try:
        start = date.fromisoformat(month + "-01")
        end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    except ValueError:
        raise HTTPException(422, "月份无效")
    rows = db.query(Expense).filter(Expense.user_id == owner_id, Expense.spent_on >= start, Expense.spent_on < end).order_by(Expense.spent_on.desc(), Expense.id.desc()).all()
    total = sum((row.amount for row in rows), Decimal("0.00"))
    budget = db.query(ExpenseBudget).filter_by(user_id=owner_id, month=start).first()
    return {"items": [serialize(row) for row in rows], "total": str(total),
            "opening_amount": str(budget.opening_amount) if budget else None,
            "remaining": str(budget.opening_amount - total) if budget else None}

@router.get("/expenses/overview")
def overview(day: date, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    base = db.query(Expense).filter(Expense.user_id == owner_id)
    recent = base.order_by(Expense.spent_on.desc(), Expense.id.desc()).limit(100).all()
    subjects = list(dict.fromkeys(row.subject for row in recent))[:8]
    today_total = base.filter(Expense.spent_on == day).with_entities(func.sum(Expense.amount)).scalar()
    return {"subjects": subjects, "today_total": str(today_total or Decimal("0.00"))}

@router.get("/expenses/trend")
def trend(month: str = Query(..., pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    try:
        end = date.fromisoformat(month + "-01")
        start = date(end.year - (end.month <= 5), (end.month - 6) % 12 + 1, 1)
        stop = date(end.year + (end.month == 12), end.month % 12 + 1, 1)
    except ValueError:
        raise HTTPException(422, "月份无效")
    rows = db.query(Expense.spent_on, func.sum(Expense.amount)).filter(Expense.user_id == owner_id, Expense.spent_on >= start, Expense.spent_on < stop).group_by(Expense.spent_on).all()
    totals = {}
    cursor = start
    while cursor < stop:
        totals[cursor.strftime("%Y-%m")] = Decimal("0.00")
        cursor = date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)
    for day, amount in rows:
        totals[day.strftime("%Y-%m")] += amount
    return {"items": [{"month": key, "total": str(value)} for key, value in totals.items()]}

@router.post("/expenses", status_code=201)
def create_expense(payload: ExpenseInput, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    data = values(payload)
    materialize_recurring(db, owner_id, date.today())
    row = Expense(user_id=owner_id, **data)
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)

@router.post("/expenses/batch", status_code=201)
def create_batch(payload: list[ExpenseInput], db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    if not 1 <= len(payload) <= 30:
        raise HTTPException(422, "每次录入 1 至 30 笔")
    entries = [values(item) for item in payload]
    materialize_recurring(db, owner_id, date.today())
    rows = [Expense(user_id=owner_id, **entry) for entry in entries]
    db.add_all(rows)
    db.commit()
    return {"count": len(rows)}

def owned(db, owner_id, expense_id):
    row = db.query(Expense).filter(Expense.id == expense_id, Expense.user_id == owner_id).first()
    if not row:
        raise HTTPException(404, "记录不存在")
    return row

@router.put("/expenses/{expense_id}")
def edit_expense(expense_id: int, payload: ExpenseInput, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    row = owned(db, owner_id, expense_id)
    for key, value in values(payload).items():
        setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return serialize(row)

@router.delete("/expenses/{expense_id}")
def delete_expense(expense_id: int, db: Session = Depends(get_db), owner_id: int = Depends(get_owner_id)):
    db.delete(owned(db, owner_id, expense_id))
    db.commit()
    return {"ok": True}
