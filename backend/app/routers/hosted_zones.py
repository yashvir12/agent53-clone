from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.schemas.hosted_zone import (
    HostedZoneCreate,
    HostedZoneDetail,
    HostedZoneListResponse,
    HostedZonePatch,
    TagItem,
)
from app.security import get_current_user
from app.services.zones import (
    create_hosted_zone,
    delete_hosted_zone,
    get_hosted_zone_detail,
    list_hosted_zones,
    replace_hosted_zone_tags,
    update_hosted_zone,
)

router = APIRouter(prefix="/api/v1/hostedzones", tags=["hostedzones"])


@router.get("", response_model=HostedZoneListResponse)
def list_zones_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    q: str | None = Query(default=None),
    zone_type: Annotated[Literal["public", "private"] | None, Query(alias="type")] = None,
    name: str | None = Query(default=None),
    sort: Literal["name", "type", "record_count", "created_by", "comment", "id"] = Query(
        default="name"
    ),
    order: Literal["asc", "desc"] = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> HostedZoneListResponse:
    """List hosted zones belonging to the authenticated user."""
    return list_hosted_zones(
        db,
        current_user,
        q=q,
        zone_type=zone_type,
        name=name,
        sort=sort,
        order=order,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=HostedZoneDetail, status_code=status.HTTP_201_CREATED)
def create_zone_endpoint(
    payload: HostedZoneCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HostedZoneDetail:
    """Create a new public or private hosted zone."""
    return create_hosted_zone(db, current_user, payload)


@router.get("/{zid}", response_model=HostedZoneDetail)
def get_zone_endpoint(
    zid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HostedZoneDetail:
    """Get details for a specific hosted zone."""
    return get_hosted_zone_detail(db, current_user, zid)


@router.patch("/{zid}", response_model=HostedZoneDetail)
def patch_zone_endpoint(
    zid: str,
    payload: HostedZonePatch,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HostedZoneDetail:
    """Update mutable hosted zone attributes (comment only)."""
    return update_hosted_zone(db, current_user, zid, payload)


@router.delete("/{zid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_zone_endpoint(
    zid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    """Delete a hosted zone if it contains no non-required records."""
    delete_hosted_zone(db, current_user, zid)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{zid}/tags", response_model=list[TagItem])
def replace_zone_tags_endpoint(
    zid: str,
    tags: Annotated[list[TagItem], Body(max_length=50)],
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[TagItem]:
    """Replace the full set of tags on a hosted zone."""
    return replace_hosted_zone_tags(db, current_user, zid, tags)
