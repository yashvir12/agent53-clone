from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.schemas.record_set import (
    RecordSetBatchCreate,
    RecordSetBatchDelete,
    RecordSetCreate,
    RecordSetListResponse,
    RecordSetOut,
)
from app.security import get_current_user
from app.services.records import (
    create_record,
    create_records_batch,
    delete_record,
    delete_records_batch,
    get_record,
    list_records,
    update_record,
)

router = APIRouter(prefix="/api/v1/hostedzones/{zid}/records", tags=["records"])


@router.get("", response_model=RecordSetListResponse)
def list_records_endpoint(
    zid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    q: str | None = Query(default=None),
    record_type: Annotated[list[str] | None, Query(alias="type")] = None,
    routing_policy: str | None = Query(default=None),
    alias: Literal["yes", "no"] | None = Query(default=None),
    sort: Literal["name", "type", "ttl"] | None = Query(default=None),
    order: Literal["asc", "desc"] = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> RecordSetListResponse:
    """List DNS record sets in a hosted zone."""
    return list_records(
        db,
        current_user,
        zid,
        q=q,
        types=record_type,
        routing_policy=routing_policy,
        alias=alias,
        sort=sort,
        order=order,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=RecordSetOut, status_code=status.HTTP_201_CREATED)
def create_record_endpoint(
    zid: str,
    payload: RecordSetCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> RecordSetOut:
    """Create a single DNS record set."""
    return create_record(db, current_user, zid, payload)


@router.post(":batch", response_model=list[RecordSetOut], status_code=status.HTTP_201_CREATED)
def batch_create_records_endpoint(
    zid: str,
    payload: RecordSetBatchCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[RecordSetOut]:
    """Create multiple DNS record sets atomically."""
    return create_records_batch(db, current_user, zid, payload.records)


@router.post(":batch-delete", status_code=status.HTTP_204_NO_CONTENT)
def batch_delete_records_endpoint(
    zid: str,
    payload: RecordSetBatchDelete,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    """Delete multiple DNS record sets atomically."""
    delete_records_batch(db, current_user, zid, payload.ids)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{rid}", response_model=RecordSetOut)
def get_record_endpoint(
    zid: str,
    rid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> RecordSetOut:
    """Get a single DNS record set."""
    return get_record(db, current_user, zid, rid)


@router.put("/{rid}", response_model=RecordSetOut)
def update_record_endpoint(
    zid: str,
    rid: str,
    payload: RecordSetCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> RecordSetOut:
    """Update a DNS record set (name and type are immutable)."""
    return update_record(db, current_user, zid, rid, payload)


@router.delete("/{rid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_record_endpoint(
    zid: str,
    rid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    """Delete a single non-system DNS record set."""
    delete_record(db, current_user, zid, rid)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
