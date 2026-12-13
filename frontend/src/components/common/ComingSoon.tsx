"use client";

import { useRouter } from "next/navigation";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";

export interface ComingSoonProps {
  title: string;
  description: string;
}

export function ComingSoon({ title, description }: ComingSoonProps) {
  const router = useRouter();

  return (
    <ContentLayout header={<Header variant="h1">{title}</Header>}>
      <Container header={<Header variant="h2">Coming soon</Header>}>
        <SpaceBetween size="m">
          <Box variant="p" color="text-body-secondary">
            {description}
          </Box>
          <Button
            variant="primary"
            onClick={() => router.push("/route53/v2/hostedzones")}
          >
            Go to Hosted zones
          </Button>
        </SpaceBetween>
      </Container>
    </ContentLayout>
  );
}
