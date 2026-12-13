from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.security import get_current_user
from app.services.importexport import (
    BindImportRequest,
    BindImportResult,
    export_zone,
    import_bind_zone,
)

router = APIRouter(prefix="/api/v1/hostedzones/{zid}", tags=["import-export"])


@router.post("/import", response_model=BindImportResult)
def import_zone_endpoint(
    zid: str,
    payload: BindImportRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    mode: Literal["skip", "overwrite"] = Query(default="skip"),
    dry_run: bool = Query(default=False),
) -> BindImportResult:
    """Import records from a BIND zone file (supports dry_run and skip/overwrite modes)."""
    return import_bind_zone(
        db,
        current_user,
        zid,
        payload.content,
        mode=mode,
        dry_run=dry_run,
    )


@router.get("/export")
def export_zone_endpoint(
    zid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    fmt: Annotated[Literal["bind", "json"], Query(alias="format")] = "bind",
) -> Response:
    """Export a hosted zone as a downloadable BIND zone file or JSON document."""
    content, media_type, filename = export_zone(db, current_user, zid, fmt=fmt)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
