from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.models.user import User
from app.schemas.hosted_zone import MockAliasTargetItem, MockVpcItem
from app.security import get_current_user

router = APIRouter(prefix="/api/v1/meta", tags=["meta"])

MOCK_VPCS: list[MockVpcItem] = [
    MockVpcItem(vpc_id="vpc-0a1b2c3d4e5f00001", region="us-east-1", name="prod-vpc-us-east-1"),
    MockVpcItem(vpc_id="vpc-0a1b2c3d4e5f00002", region="us-east-1", name="staging-vpc-us-east-1"),
    MockVpcItem(vpc_id="vpc-0a1b2c3d4e5f00003", region="us-west-2", name="prod-vpc-us-west-2"),
    MockVpcItem(vpc_id="vpc-0a1b2c3d4e5f00004", region="eu-west-1", name="eu-app-vpc"),
    MockVpcItem(vpc_id="vpc-0a1b2c3d4e5f00005", region="ap-southeast-1", name="apac-core-vpc"),
]

MOCK_ALIAS_TARGETS: list[MockAliasTargetItem] = [
    MockAliasTargetItem(
        type="cloudfront",
        label="CloudFront distribution (d111111abcdef8.cloudfront.net)",
        target="d111111abcdef8.cloudfront.net.",
        hosted_zone_id="Z2FDTNDATAQYW2",
    ),
    MockAliasTargetItem(
        type="cloudfront",
        label="CloudFront distribution (d222222ghijkl9.cloudfront.net)",
        target="d222222ghijkl9.cloudfront.net.",
        hosted_zone_id="Z2FDTNDATAQYW2",
    ),
    MockAliasTargetItem(
        type="elb",
        label="Application Load Balancer (my-alb-123456.us-east-1.elb.amazonaws.com)",
        target="my-alb-123456.us-east-1.elb.amazonaws.com.",
        hosted_zone_id="Z35SXDOTRQ7X7K",
        region="us-east-1",
    ),
    MockAliasTargetItem(
        type="elb",
        label="Application Load Balancer (eu-alb-654321.eu-west-1.elb.amazonaws.com)",
        target="eu-alb-654321.eu-west-1.elb.amazonaws.com.",
        hosted_zone_id="Z32O12XQLNTSW2",
        region="eu-west-1",
    ),
    MockAliasTargetItem(
        type="s3",
        label="S3 website endpoint (s3-website-us-east-1.amazonaws.com)",
        target="s3-website-us-east-1.amazonaws.com.",
        hosted_zone_id="Z3AQBSTGFYJSTF",
        region="us-east-1",
    ),
    MockAliasTargetItem(
        type="s3",
        label="S3 website endpoint (s3-website.eu-west-1.amazonaws.com)",
        target="s3-website.eu-west-1.amazonaws.com.",
        hosted_zone_id="Z1BKCTXD74EZPE",
        region="eu-west-1",
    ),
    MockAliasTargetItem(
        type="apigateway",
        label="API Gateway custom domain (d-abc123456.execute-api.us-east-1.amazonaws.com)",
        target="d-abc123456.execute-api.us-east-1.amazonaws.com.",
        hosted_zone_id="Z1UJRXOUMOOFQ8",
        region="us-east-1",
    ),
]


@router.get("/vpcs", response_model=list[MockVpcItem])
def list_vpcs_endpoint(
    _current_user: Annotated[User, Depends(get_current_user)],
) -> list[MockVpcItem]:
    """Return mocked VPCs available for private hosted zone association."""
    return MOCK_VPCS


@router.get("/alias-targets", response_model=list[MockAliasTargetItem])
def list_alias_targets_endpoint(
    _current_user: Annotated[User, Depends(get_current_user)],
    target_type: Annotated[str | None, Query(alias="type")] = None,
) -> list[MockAliasTargetItem]:
    """Return mocked AWS alias targets, optionally filtered by service type."""
    if target_type:
        norm = target_type.strip().lower()
        return [item for item in MOCK_ALIAS_TARGETS if item.type == norm]
    return MOCK_ALIAS_TARGETS
