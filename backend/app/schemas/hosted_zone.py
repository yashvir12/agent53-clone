from pydantic import BaseModel, ConfigDict, Field


class VpcInput(BaseModel):
    """VPC association for a private hosted zone."""

    vpc_id: str = Field(..., min_length=1, max_length=64)
    region: str = Field(..., min_length=1, max_length=64)


class TagItem(BaseModel):
    """Key-value tag on a hosted zone."""

    key: str = Field(..., min_length=1, max_length=128)
    value: str = Field(default="", max_length=256)


class HostedZoneCreate(BaseModel):
    """Request body for creating a hosted zone."""

    name: str = Field(..., min_length=1, max_length=255)
    comment: str = Field(default="", max_length=256)
    is_private: bool = False
    vpc: VpcInput | None = None
    tags: list[TagItem] = Field(default_factory=list, max_length=50)


class HostedZonePatch(BaseModel):
    """Request body for updating a hosted zone (comment only)."""

    model_config = ConfigDict(extra="forbid")

    comment: str = Field(..., max_length=256)


class HostedZoneSummary(BaseModel):
    """Hosted zone item returned in list responses."""

    id: str
    name: str
    is_private: bool
    comment: str
    created_by: str
    record_count: int
    created_at: str
    updated_at: str


class HostedZoneDetail(HostedZoneSummary):
    """Full hosted zone detail including name servers, tags, and VPCs."""

    name_servers: list[str]
    tags: list[TagItem]
    vpcs: list[VpcInput]


class HostedZoneListResponse(BaseModel):
    """Paginated list of hosted zones."""

    items: list[HostedZoneSummary]
    total: int
    page: int
    page_size: int


class MockVpcItem(BaseModel):
    """Mocked VPC metadata item."""

    vpc_id: str
    region: str
    name: str


class MockAliasTargetItem(BaseModel):
    """Mocked AWS alias target metadata item."""

    type: str
    label: str
    target: str
    hosted_zone_id: str
    region: str | None = None
