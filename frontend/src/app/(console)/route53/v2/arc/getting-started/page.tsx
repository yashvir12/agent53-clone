"use client";

import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";

export default function ArcGettingStartedPage() {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Monitor application readiness and control traffic recovery across Availability Zones and AWS Regions."
        >
          Application Recovery Controller — Getting started
        </Header>
      }
    >
      <SpaceBetween size="l">
        <ColumnLayout columns={3} variant="text-grid">
          <Container
            header={
              <Header variant="h2">Readiness checks</Header>
            }
          >
            <SpaceBetween size="s">
              <StatusIndicator type="success">Ready (Demo)</StatusIndicator>
              <Box variant="p" color="text-body-secondary">
                Verify that capacity, routing, and DNS failover policies are
                aligned across recovery groups before an event occurs.
              </Box>
            </SpaceBetween>
          </Container>

          <Container
            header={
              <Header variant="h2">Routing control</Header>
            }
          >
            <SpaceBetween size="s">
              <StatusIndicator type="info">Cluster active</StatusIndicator>
              <Box variant="p" color="text-body-secondary">
                Shift application traffic away from impaired cells using
                highly available routing control states backed by Route 53
                health checks.
              </Box>
            </SpaceBetween>
          </Container>

          <Container
            header={
              <Header variant="h2">Zonal shift</Header>
            }
          >
            <SpaceBetween size="s">
              <StatusIndicator type="info">No active shifts</StatusIndicator>
              <Box variant="p" color="text-body-secondary">
                Quickly shift traffic away from a single Availability Zone for
                supported load balancers when isolating an AZ impairment.
              </Box>
            </SpaceBetween>
          </Container>
        </ColumnLayout>
      </SpaceBetween>
    </ContentLayout>
  );
}
