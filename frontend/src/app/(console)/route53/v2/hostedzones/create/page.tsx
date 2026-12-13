"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import {
  createHostedZone,
  listVpcs,
  type HostedZoneCreateRequest,
  type TagItem,
} from "@/lib/zones-api";

interface EditableTag extends TagItem {
  uid: number;
}

interface FieldErrors {
  name?: string;
  comment?: string;
  vpc?: string;
}

function validateDomainName(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Domain name is required.";
  }
  const withoutTrailingDot = trimmed.endsWith(".")
    ? trimmed.slice(0, -1)
    : trimmed;
  if (!withoutTrailingDot || withoutTrailingDot.includes("*")) {
    return "Enter a valid domain name (for example, example.com).";
  }
  if (withoutTrailingDot.length > 253) {
    return "Domain name must be 253 characters or fewer.";
  }
  const labels = withoutTrailingDot.split(".");
  if (labels.length < 2) {
    return "Enter a domain or subdomain name (top-level domains alone are not allowed).";
  }
  const labelPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
  for (const label of labels) {
    if (!label || label.length > 63 || !labelPattern.test(label)) {
      return "Each domain label must be 1-63 characters using letters, numbers, or hyphens.";
    }
  }
  return undefined;
}

export default function CreateHostedZonePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [domainName, setDomainName] = useState("");
  const [comment, setComment] = useState("");
  const [zoneType, setZoneType] = useState<"public" | "private">("public");
  const [selectedVpcValue, setSelectedVpcValue] = useState<string | null>(null);
  const [tags, setTags] = useState<EditableTag[]>([]);
  const [nextTagUid, setNextTagUid] = useState(1);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [tagErrors, setTagErrors] = useState<
    Record<number, { key?: string; value?: string }>
  >({});
  const [formError, setFormError] = useState<string | undefined>();

  const vpcsQuery = useQuery({
    queryKey: ["meta", "vpcs"],
    queryFn: listVpcs,
    enabled: zoneType === "private",
  });

  const vpcOptions = useMemo<SelectProps.Option[]>(() => {
    return (vpcsQuery.data ?? []).map((vpc) => ({
      value: `${vpc.vpc_id}|${vpc.region}`,
      label: `${vpc.vpc_id} (${vpc.region}) - ${vpc.name}`,
    }));
  }, [vpcsQuery.data]);

  const selectedVpcOption = useMemo(
    () => vpcOptions.find((opt) => opt.value === selectedVpcValue) ?? null,
    [selectedVpcValue, vpcOptions],
  );

  const createMutation = useMutation({
    mutationFn: (payload: HostedZoneCreateRequest) => createHostedZone(payload),
    onSuccess: (zone) => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully created hosted zone ${zone.name}`,
      });
      router.push(`/route53/v2/hostedzones/${zone.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextFieldErrors: FieldErrors = {};
        const nextTagErrors: Record<number, { key?: string; value?: string }> =
          {};
        let hasMappedField = false;

        for (const f of err.fields ?? []) {
          if (f.field === "name") {
            nextFieldErrors.name = f.message;
            hasMappedField = true;
          } else if (f.field === "comment") {
            nextFieldErrors.comment = f.message;
            hasMappedField = true;
          } else if (f.field === "vpc" || f.field.startsWith("vpc.")) {
            nextFieldErrors.vpc = f.message;
            hasMappedField = true;
          } else {
            const tagMatch = /^tags\[(\d+)\]\.(key|value)$/.exec(f.field);
            if (tagMatch) {
              const idx = Number.parseInt(tagMatch[1], 10);
              const prop = tagMatch[2] as "key" | "value";
              nextTagErrors[idx] = {
                ...nextTagErrors[idx],
                [prop]: f.message,
              };
              hasMappedField = true;
            }
          }
        }

        setFieldErrors(nextFieldErrors);
        setTagErrors(nextTagErrors);
        setFormError(hasMappedField ? undefined : err.message);
      } else {
        setFormError("Failed to create hosted zone.");
      }
    },
  });

  const handleAddTag = () => {
    if (tags.length >= 50) return;
    setTags((prev) => [...prev, { uid: nextTagUid, key: "", value: "" }]);
    setNextTagUid((prev) => prev + 1);
  };

  const handleRemoveTag = (uid: number) => {
    setTags((prev) => prev.filter((t) => t.uid !== uid));
    setTagErrors({});
  };

  const handleTagChange = (
    uid: number,
    prop: "key" | "value",
    nextVal: string,
  ) => {
    setTags((prev) =>
      prev.map((t) => (t.uid === uid ? { ...t, [prop]: nextVal } : t)),
    );
    setTagErrors({});
  };

  const handleSubmit = () => {
    const nextFieldErrors: FieldErrors = {};
    const nextTagErrors: Record<number, { key?: string; value?: string }> = {};

    const nameError = validateDomainName(domainName);
    if (nameError) {
      nextFieldErrors.name = nameError;
    }

    if (comment.length > 256) {
      nextFieldErrors.comment = "Description must be 256 characters or fewer.";
    }

    let vpcPayload: { vpc_id: string; region: string } | null = null;
    if (zoneType === "private") {
      if (!selectedVpcValue) {
        nextFieldErrors.vpc =
          "Select a VPC to associate with the private hosted zone.";
      } else {
        const [vpc_id, region] = selectedVpcValue.split("|");
        vpcPayload = { vpc_id, region };
      }
    }

    const nonEmptyTags: TagItem[] = [];
    const seenKeys = new Set<string>();
    tags.forEach((tag, idx) => {
      const trimmedKey = tag.key.trim();
      const trimmedValue = tag.value.trim();
      if (!trimmedKey && !trimmedValue) {
        return;
      }
      if (!trimmedKey) {
        nextTagErrors[idx] = { key: "Tag key is required." };
        return;
      }
      if (trimmedKey.length > 128) {
        nextTagErrors[idx] = {
          key: "Tag key must be 128 characters or fewer.",
        };
        return;
      }
      if (trimmedValue.length > 256) {
        nextTagErrors[idx] = {
          value: "Tag value must be 256 characters or fewer.",
        };
        return;
      }
      if (seenKeys.has(trimmedKey)) {
        nextTagErrors[idx] = { key: "Duplicate tag key." };
        return;
      }
      seenKeys.add(trimmedKey);
      nonEmptyTags.push({ key: trimmedKey, value: trimmedValue });
    });

    setFieldErrors(nextFieldErrors);
    setTagErrors(nextTagErrors);
    setFormError(undefined);

    if (
      Object.keys(nextFieldErrors).length > 0 ||
      Object.keys(nextTagErrors).length > 0
    ) {
      return;
    }

    createMutation.mutate({
      name: domainName.trim(),
      comment: comment.trim(),
      is_private: zoneType === "private",
      vpc: vpcPayload,
      tags: nonEmptyTags,
    });
  };

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="A hosted zone is a container for records, and records contain information about how you want to route traffic for a specific domain."
        >
          Create hosted zone
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleSubmit();
        }}
      >
        <Form
          errorText={formError}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                formAction="none"
                onClick={() => router.push("/route53/v2/hostedzones")}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                formAction="submit"
                loading={createMutation.isPending}
              >
                Create hosted zone
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            <Container
              header={<Header variant="h2">Hosted zone configuration</Header>}
            >
              <SpaceBetween size="m">
                <FormField
                  label="Domain name"
                  description="Specify the name of the domain that you want to route traffic for."
                  errorText={fieldErrors.name}
                >
                  <Input
                    value={domainName}
                    onChange={({ detail }) => {
                      setDomainName(detail.value);
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    placeholder="example.com"
                    ariaLabel="Domain name"
                  />
                </FormField>

                <FormField
                  label="Description - optional"
                  constraintText="Maximum 256 characters."
                  errorText={fieldErrors.comment}
                >
                  <Input
                    value={comment}
                    onChange={({ detail }) => {
                      setComment(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        comment: undefined,
                      }));
                    }}
                    placeholder="Enter a description" // UNVERIFIED-UI
                    ariaLabel="Description"
                  />
                </FormField>

                <FormField label="Type">
                  <RadioGroup
                    value={zoneType}
                    onChange={({ detail }) => {
                      setZoneType(detail.value as "public" | "private");
                      setFieldErrors((prev) => ({ ...prev, vpc: undefined }));
                    }}
                    items={[
                      {
                        value: "public",
                        label: "Public hosted zone",
                        description: "Routes traffic on the internet",
                      },
                      {
                        value: "private",
                        label: "Private hosted zone",
                        description: "Routes traffic in an Amazon VPC",
                      },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>

            {zoneType === "private" && (
              <Container
                header={<Header variant="h2">VPCs to associate</Header>}
              >
                <FormField
                  label="VPC ID"
                  description="Choose the VPC that you want to associate with this private hosted zone."
                  errorText={fieldErrors.vpc}
                >
                  <Select
                    selectedOption={selectedVpcOption}
                    onChange={({ detail }) => {
                      setSelectedVpcValue(detail.selectedOption.value ?? null);
                      setFieldErrors((prev) => ({ ...prev, vpc: undefined }));
                    }}
                    options={vpcOptions}
                    placeholder="Select a VPC"
                    statusType={
                      vpcsQuery.isLoading
                        ? "loading"
                        : vpcsQuery.isError
                          ? "error"
                          : "finished"
                    }
                    loadingText="Loading VPCs"
                    errorText="Unable to load VPCs."
                    recoveryText="Retry"
                    onLoadItems={() => {
                      if (vpcsQuery.isError) {
                        void vpcsQuery.refetch();
                      }
                    }}
                    ariaLabel="VPC ID"
                  />
                </FormField>
              </Container>
            )}

            <Container
              header={
                <Header
                  variant="h2"
                  description="Tags are key-value pairs that help you identify and organize your hosted zones."
                >
                  Tags - optional
                </Header>
              }
            >
              <SpaceBetween size="m">
                {tags.length === 0 ? (
                  <Box variant="p" color="text-body-secondary">
                    No tags added.
                  </Box>
                ) : (
                  tags.map((tag, index) => (
                    <ColumnLayout
                      key={tag.uid}
                      columns={3}
                      variant="text-grid"
                    >
                      <FormField
                        label={index === 0 ? "Key" : undefined}
                        errorText={tagErrors[index]?.key}
                      >
                        <Input
                          value={tag.key}
                          onChange={({ detail }) =>
                            handleTagChange(tag.uid, "key", detail.value)
                          }
                          placeholder="Key"
                          ariaLabel={`Tag ${index + 1} key`}
                        />
                      </FormField>

                      <FormField
                        label={index === 0 ? "Value - optional" : undefined}
                        errorText={tagErrors[index]?.value}
                      >
                        <Input
                          value={tag.value}
                          onChange={({ detail }) =>
                            handleTagChange(tag.uid, "value", detail.value)
                          }
                          placeholder="Value"
                          ariaLabel={`Tag ${index + 1} value`}
                        />
                      </FormField>

                      <Box padding={index === 0 ? { top: "l" } : undefined}>
                        <Button
                          formAction="none"
                          onClick={() => handleRemoveTag(tag.uid)}
                        >
                          Remove
                        </Button>
                      </Box>
                    </ColumnLayout>
                  ))
                )}

                <Box>
                  <Button
                    formAction="none"
                    onClick={handleAddTag}
                    disabled={tags.length >= 50}
                  >
                    Add tag
                  </Button>
                </Box>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
