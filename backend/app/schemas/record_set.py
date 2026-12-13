from typing import Any

from pydantic import BaseModel, Field


class AliasInput(BaseModel):
    """Alias target configuration for a record set."""

    target: str = Field(..., min_length=1, max_length=255)
    hosted_zone_id: str = Field(default="Z2FDTNDATAQYW2", min_length=1, max_length=64)
    evaluate_target_health: bool = False


class RecordSetCreate(BaseModel):
    """Request body for creating or replacing a DNS record set."""

    name: str = Field(default="", max_length=255)
    type: str = Field(..., min_length=1, max_length=16)
    routing_policy: str = Field(default="simple")
    set_identifier: str = Field(default="", max_length=128)
    routing_config: dict[str, Any] | None = None
    ttl: int | None = None
    values: list[str] = Field(default_factory=list)
    alias: AliasInput | None = None
    health_check_id: str | None = Field(default=None, max_length=64)


class RecordSetBatchCreate(BaseModel):
    """Request body for atomic batch creation of record sets."""

    records: list[RecordSetCreate] = Field(..., min_length=1, max_length=100)


class RecordSetBatchDelete(BaseModel):
    """Request body for atomic batch deletion of record sets."""

    ids: list[str] = Field(..., min_length=1, max_length=500)


class RecordSetOut(BaseModel):
    """DNS record set response model."""

    id: str
    zone_id: str
    name: str
    fqdn: str
    type: str
    routing_policy: str
    set_identifier: str
    routing_config: dict[str, Any] | None
    ttl: int | None
    values: list[str]
    alias: AliasInput | None
    health_check_id: str | None
    is_system: bool
    created_at: str
    updated_at: str


class RecordSetListResponse(BaseModel):
    """Paginated list of DNS record sets."""

    items: list[RecordSetOut]
    total: int
    page: int
    page_size: int
