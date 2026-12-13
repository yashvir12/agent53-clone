"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Autosuggest from "@cloudscape-design/components/autosuggest";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Textarea from "@cloudscape-design/components/textarea";
import Toggle from "@cloudscape-design/components/toggle";
import {
  ALIAS_SERVICE_FILTER_OPTIONS,
  CONTINENT_OPTIONS,
  COUNTRY_OPTIONS,
  FAILOVER_OPTIONS,
  fetchAliasTargets,
  formatZoneNameDisplay,
  GEO_LOCATION_TYPE_OPTIONS,
  isAliasCapableType,
  LATENCY_REGIONS,
  RECORD_TYPE_HINTS,
  RECORD_TYPE_OPTIONS,
  RECORD_TYPE_PLACEHOLDERS,
  ROUTING_POLICY_OPTIONS,
  SOA_RECORD_TYPE_OPTION,
  TTL_PRESETS,
  type FailoverRole,
  type GeoLocationType,
  type RecordFieldErrors,
  type RecordFormState,
  type RecordType,
  type RoutingPolicy,
} from "@/lib/record-form";

export interface RecordFormProps {
  zoneName: string;
  value: RecordFormState;
  onChange: (next: RecordFormState) => void;
  errors?: RecordFieldErrors;
  isEdit?: boolean;
  lockRoutingPolicy?: boolean;
  disabled?: boolean;
  idPrefix?: string;
}

export function RecordForm({
  zoneName,
  value,
  onChange,
  errors,
  isEdit = false,
  lockRoutingPolicy = false,
  disabled = false,
  idPrefix = "record",
}: RecordFormProps) {
  const [aliasServiceFilter, setAliasServiceFilter] = useState<string>("all");

  const displayZone = formatZoneNameDisplay(zoneName);
  const aliasCapable = isAliasCapableType(value.type);
  const showAliasFields = value.is_alias && aliasCapable;

  const aliasTargetsQuery = useQuery({
    queryKey: ["meta", "alias-targets", aliasServiceFilter],
    queryFn: () => fetchAliasTargets(aliasServiceFilter),
    enabled: showAliasFields,
    staleTime: 60_000,
  });

  const typeOptions = useMemo<SelectProps.Option[]>(() => {
    const base = RECORD_TYPE_OPTIONS.map((item) => ({
      value: item.value,
      label: item.label,
    }));
    if (value.type === "SOA") {
      return [...base, SOA_RECORD_TYPE_OPTION];
    }
    return base;
  }, [value.type]);

  const selectedTypeOption = useMemo(
    () => typeOptions.find((opt) => opt.value === value.type) ?? null,
    [typeOptions, value.type],
  );

  const routingPolicyOptions = useMemo<SelectProps.Option[]>(
    () =>
      ROUTING_POLICY_OPTIONS.map((item) => ({
        value: item.value,
        label: item.label,
        description: item.description,
      })),
    [],
  );

  const selectedPolicyOption = useMemo(
    () =>
      routingPolicyOptions.find((opt) => opt.value === value.routing_policy) ??
      null,
    [routingPolicyOptions, value.routing_policy],
  );

  const aliasTargetOptions = useMemo(
    () =>
      (aliasTargetsQuery.data ?? []).map((item) => ({
        value: item.target,
        label: item.target,
        description: item.label,
        labelTag: item.region ?? "Global",
      })),
    [aliasTargetsQuery.data],
  );

  const selectedAliasServiceOption = useMemo(
    () =>
      ALIAS_SERVICE_FILTER_OPTIONS.find(
        (opt) => opt.value === aliasServiceFilter,
      ) ?? ALIAS_SERVICE_FILTER_OPTIONS[0],
    [aliasServiceFilter],
  );

  const selectedRegionOption = useMemo(
    () =>
      LATENCY_REGIONS.find((opt) => opt.value === value.latency_region) ?? null,
    [value.latency_region],
  );

  const selectedFailoverOption = useMemo(
    () => FAILOVER_OPTIONS.find((opt) => opt.value === value.failover) ?? null,
    [value.failover],
  );

  const selectedGeoTypeOption = useMemo(
    () =>
      GEO_LOCATION_TYPE_OPTIONS.find(
        (opt) => opt.value === value.geo_location_type,
      ) ?? GEO_LOCATION_TYPE_OPTIONS[0],
    [value.geo_location_type],
  );

  const selectedContinentOption = useMemo(
    () =>
      CONTINENT_OPTIONS.find((opt) => opt.value === value.geo_continent) ??
      null,
    [value.geo_continent],
  );

  const selectedCountryOption = useMemo(
    () =>
      COUNTRY_OPTIONS.find((opt) => opt.value === value.geo_country) ?? null,
    [value.geo_country],
  );

  const handleTypeChange = (nextType: RecordType) => {
    const nextAlias = isAliasCapableType(nextType) ? value.is_alias : false;
    const nextPolicy =
      nextType === "NS" && value.routing_policy !== "simple"
        ? "simple"
        : value.routing_policy;
    onChange({
      ...value,
      type: nextType,
      is_alias: nextAlias,
      routing_policy: nextPolicy,
      set_identifier: nextPolicy === "simple" ? "" : value.set_identifier,
    });
  };

  const handleAliasTargetSelectOrChange = (nextTarget: string) => {
    const normalizedInput = nextTarget.trim().toLowerCase();
    const matched = (aliasTargetsQuery.data ?? []).find((item) => {
      const targetLower = item.target.toLowerCase();
      return (
        targetLower === normalizedInput ||
        targetLower.replace(/\.$/, "") === normalizedInput
      );
    });
    onChange({
      ...value,
      alias_target: nextTarget,
      alias_hosted_zone_id:
        matched?.hosted_zone_id ?? value.alias_hosted_zone_id,
    });
  };

  const handleRoutingPolicyChange = (nextPolicy: RoutingPolicy) => {
    onChange({
      ...value,
      routing_policy: nextPolicy,
      set_identifier: nextPolicy === "simple" ? "" : value.set_identifier,
    });
  };

  const handleGeoTypeChange = (nextGeoType: GeoLocationType) => {
    if (nextGeoType === "default") {
      onChange({
        ...value,
        geo_location_type: "default",
        geo_continent: "",
        geo_country: "*",
        geo_subdivision: "",
      });
    } else if (nextGeoType === "continent") {
      onChange({
        ...value,
        geo_location_type: "continent",
        geo_continent: value.geo_continent || "NA",
        geo_country: "",
        geo_subdivision: "",
      });
    } else {
      onChange({
        ...value,
        geo_location_type: "country",
        geo_continent: "",
        geo_country:
          value.geo_country && value.geo_country !== "*"
            ? value.geo_country
            : "US",
        geo_subdivision: value.geo_subdivision,
      });
    }
  };

  return (
    <SpaceBetween size="m">
      <ColumnLayout columns={2}>
        <FormField
          label="Record name"
          description="Leave blank to route traffic for the hosted zone apex." // UNVERIFIED-UI
          errorText={errors?.name}
          controlId={`${idPrefix}-name`}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <div style={{ flex: 1 }}>
              <Input
                controlId={`${idPrefix}-name`}
                value={value.name}
                onChange={({ detail }) =>
                  onChange({ ...value, name: detail.value })
                }
                placeholder={isEdit && !value.name ? "(apex)" : "subdomain"}
                disabled={disabled || isEdit}
                ariaLabel="Record name"
              />
            </div>
            <span style={{ whiteSpace: "nowrap" }}>
              <Box variant="span" color="text-body-secondary">
                .{displayZone}
              </Box>
            </span>
          </div>
        </FormField>

        <FormField
          label="Record type"
          errorText={errors?.type}
          constraintText={
            value.type === "NS"
              ? "NS records support simple routing only."
              : undefined
          }
          controlId={`${idPrefix}-type`}
        >
          <Select
            controlId={`${idPrefix}-type`}
            selectedOption={selectedTypeOption}
            onChange={({ detail }) => {
              if (detail.selectedOption.value) {
                handleTypeChange(detail.selectedOption.value as RecordType);
              }
            }}
            options={typeOptions}
            disabled={disabled || isEdit}
            ariaLabel="Record type"
          />
        </FormField>
      </ColumnLayout>

      <FormField
        constraintText={
          aliasCapable
            ? "Route traffic to an AWS resource such as a CloudFront distribution or load balancer." // UNVERIFIED-UI
            : "Alias is only available for A, AAAA, and CNAME records."
        }
      >
        <Toggle
          checked={showAliasFields}
          disabled={disabled || !aliasCapable}
          onChange={({ detail }) =>
            onChange({ ...value, is_alias: detail.checked })
          }
        >
          Alias
        </Toggle>
      </FormField>

      {showAliasFields ? (
        <SpaceBetween size="m">
          <FormField
            label="Route traffic to" // UNVERIFIED-UI
            description="Filter mocked AWS alias endpoints by resource type."
            controlId={`${idPrefix}-alias-service`}
          >
            <Select
              controlId={`${idPrefix}-alias-service`}
              selectedOption={selectedAliasServiceOption}
              onChange={({ detail }) => {
                if (detail.selectedOption.value) {
                  setAliasServiceFilter(detail.selectedOption.value);
                }
              }}
              options={ALIAS_SERVICE_FILTER_OPTIONS}
              disabled={disabled}
              ariaLabel="Alias resource type"
            />
          </FormField>

          <ColumnLayout columns={2}>
            <FormField
              label="Alias target" // UNVERIFIED-UI
              constraintText="Select a suggested AWS endpoint or enter a *.amazonaws.com or *.cloudfront.net hostname."
              errorText={errors?.alias_target}
              controlId={`${idPrefix}-alias-target`}
            >
              <Autosuggest
                controlId={`${idPrefix}-alias-target`}
                value={value.alias_target}
                options={aliasTargetOptions}
                onChange={({ detail }) =>
                  handleAliasTargetSelectOrChange(detail.value)
                }
                onSelect={({ detail }) =>
                  handleAliasTargetSelectOrChange(detail.value)
                }
                statusType={
                  aliasTargetsQuery.isLoading
                    ? "loading"
                    : aliasTargetsQuery.isError
                      ? "error"
                      : "finished"
                }
                loadingText="Loading alias targets..."
                errorText="Unable to load alias targets."
                empty="No matching alias targets."
                placeholder="d111111abcdef8.cloudfront.net"
                disabled={disabled}
                ariaLabel="Alias target"
                i18nStrings={{
                  enteredTextLabel: (enteredValue) => `Use "${enteredValue}"`,
                }}
              />
            </FormField>

            <FormField
              label="Alias hosted zone ID" // UNVERIFIED-UI
              constraintText="Automatically filled for known AWS endpoints."
              errorText={errors?.alias_hosted_zone_id}
              controlId={`${idPrefix}-alias-zone-id`}
            >
              <Input
                controlId={`${idPrefix}-alias-zone-id`}
                value={value.alias_hosted_zone_id}
                onChange={({ detail }) =>
                  onChange({ ...value, alias_hosted_zone_id: detail.value })
                }
                placeholder="Z2FDTNDATAQYW2"
                disabled={disabled}
                ariaLabel="Alias hosted zone ID"
              />
            </FormField>
          </ColumnLayout>

          <FormField>
            <Toggle
              checked={value.evaluate_target_health}
              disabled={disabled}
              onChange={({ detail }) =>
                onChange({ ...value, evaluate_target_health: detail.checked })
              }
            >
              Evaluate target health
            </Toggle>
          </FormField>
        </SpaceBetween>
      ) : (
        <SpaceBetween size="m">
          <FormField
            label="Value"
            constraintText={RECORD_TYPE_HINTS[value.type]}
            errorText={errors?.valuesText}
            controlId={`${idPrefix}-value`}
          >
            <Textarea
              controlId={`${idPrefix}-value`}
              value={value.valuesText}
              onChange={({ detail }) =>
                onChange({ ...value, valuesText: detail.value })
              }
              placeholder={RECORD_TYPE_PLACEHOLDERS[value.type]}
              rows={value.type === "CNAME" ? 2 : 4}
              disabled={disabled}
              ariaLabel="Value"
            />
          </FormField>

          <FormField
            label="TTL (seconds)"
            constraintText="Time to live in seconds (0 – 2,147,483,647)."
            errorText={errors?.ttl}
            controlId={`${idPrefix}-ttl`}
          >
            <SpaceBetween direction="horizontal" size="xs" alignItems="center">
              <Input
                controlId={`${idPrefix}-ttl`}
                value={value.ttl}
                type="number"
                inputMode="numeric"
                onChange={({ detail }) =>
                  onChange({ ...value, ttl: detail.value })
                }
                placeholder="300"
                disabled={disabled}
                ariaLabel="TTL (seconds)"
              />
              <SpaceBetween direction="horizontal" size="xxs">
                {TTL_PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    formAction="none"
                    disabled={disabled}
                    variant={
                      value.ttl.trim() === preset.seconds ? "primary" : "normal"
                    }
                    onClick={() => onChange({ ...value, ttl: preset.seconds })}
                  >
                    {preset.label}
                  </Button>
                ))}
              </SpaceBetween>
            </SpaceBetween>
          </FormField>
        </SpaceBetween>
      )}

      <FormField
        label="Routing policy"
        errorText={errors?.routing_policy}
        controlId={`${idPrefix}-routing-policy`}
      >
        <Select
          controlId={`${idPrefix}-routing-policy`}
          selectedOption={selectedPolicyOption}
          onChange={({ detail }) => {
            if (detail.selectedOption.value) {
              handleRoutingPolicyChange(
                detail.selectedOption.value as RoutingPolicy,
              );
            }
          }}
          options={routingPolicyOptions}
          disabled={disabled || lockRoutingPolicy}
          ariaLabel="Routing policy"
        />
      </FormField>

      {value.routing_policy !== "simple" && (
        <SpaceBetween size="m">
          {value.routing_policy === "weighted" && (
            <FormField
              label="Weight"
              constraintText="Enter an integer from 0 to 255."
              errorText={errors?.weight}
              controlId={`${idPrefix}-weight`}
            >
              <Input
                controlId={`${idPrefix}-weight`}
                value={value.weight}
                type="number"
                inputMode="numeric"
                onChange={({ detail }) =>
                  onChange({ ...value, weight: detail.value })
                }
                placeholder="100"
                disabled={disabled}
                ariaLabel="Weight"
              />
            </FormField>
          )}

          {value.routing_policy === "latency" && (
            <FormField
              label="Region"
              errorText={errors?.latency_region}
              controlId={`${idPrefix}-latency-region`}
            >
              <Select
                controlId={`${idPrefix}-latency-region`}
                selectedOption={selectedRegionOption}
                onChange={({ detail }) => {
                  if (detail.selectedOption.value) {
                    onChange({
                      ...value,
                      latency_region: detail.selectedOption.value,
                    });
                  }
                }}
                options={LATENCY_REGIONS}
                placeholder="Choose an AWS Region"
                disabled={disabled}
                ariaLabel="Region"
              />
            </FormField>
          )}

          {value.routing_policy === "failover" && (
            <FormField
              label="Failover record type"
              errorText={errors?.failover}
              controlId={`${idPrefix}-failover`}
            >
              <Select
                controlId={`${idPrefix}-failover`}
                selectedOption={selectedFailoverOption}
                onChange={({ detail }) => {
                  if (detail.selectedOption.value) {
                    onChange({
                      ...value,
                      failover: detail.selectedOption.value as FailoverRole,
                    });
                  }
                }}
                options={FAILOVER_OPTIONS}
                disabled={disabled}
                ariaLabel="Failover record type"
              />
            </FormField>
          )}

          {value.routing_policy === "geolocation" && (
            <SpaceBetween size="s">
              <FormField
                label="Location"
                errorText={errors?.routing_config}
                controlId={`${idPrefix}-geo-type`}
              >
                <Select
                  controlId={`${idPrefix}-geo-type`}
                  selectedOption={selectedGeoTypeOption}
                  onChange={({ detail }) => {
                    if (detail.selectedOption.value) {
                      handleGeoTypeChange(
                        detail.selectedOption.value as GeoLocationType,
                      );
                    }
                  }}
                  options={GEO_LOCATION_TYPE_OPTIONS}
                  disabled={disabled}
                  ariaLabel="Location"
                />
              </FormField>

              {value.geo_location_type === "continent" && (
                <FormField
                  label="Continent"
                  controlId={`${idPrefix}-geo-continent`}
                >
                  <Select
                    controlId={`${idPrefix}-geo-continent`}
                    selectedOption={selectedContinentOption}
                    onChange={({ detail }) => {
                      if (detail.selectedOption.value) {
                        onChange({
                          ...value,
                          geo_continent: detail.selectedOption.value,
                        });
                      }
                    }}
                    options={CONTINENT_OPTIONS}
                    placeholder="Choose a continent"
                    disabled={disabled}
                    ariaLabel="Continent"
                  />
                </FormField>
              )}

              {value.geo_location_type === "country" && (
                <ColumnLayout columns={2}>
                  <FormField
                    label="Country"
                    controlId={`${idPrefix}-geo-country`}
                  >
                    <Select
                      controlId={`${idPrefix}-geo-country`}
                      selectedOption={selectedCountryOption}
                      onChange={({ detail }) => {
                        if (detail.selectedOption.value) {
                          onChange({
                            ...value,
                            geo_country: detail.selectedOption.value,
                          });
                        }
                      }}
                      options={COUNTRY_OPTIONS}
                      placeholder="Choose a country"
                      disabled={disabled}
                      ariaLabel="Country"
                    />
                  </FormField>

                  <FormField
                    label="Subdivision - optional"
                    constraintText="State or province code (e.g. CA, NY)."
                    controlId={`${idPrefix}-geo-subdivision`}
                  >
                    <Input
                      controlId={`${idPrefix}-geo-subdivision`}
                      value={value.geo_subdivision}
                      onChange={({ detail }) =>
                        onChange({ ...value, geo_subdivision: detail.value })
                      }
                      placeholder="CA"
                      disabled={disabled}
                      ariaLabel="Subdivision"
                    />
                  </FormField>
                </ColumnLayout>
              )}
            </SpaceBetween>
          )}

          <FormField
            label="Record ID"
            description="Differentiator that uniquely identifies this record among records with the same name and type." // UNVERIFIED-UI
            constraintText="Maximum 128 characters."
            errorText={errors?.set_identifier}
            controlId={`${idPrefix}-set-identifier`}
          >
            <Input
              controlId={`${idPrefix}-set-identifier`}
              value={value.set_identifier}
              onChange={({ detail }) =>
                onChange({ ...value, set_identifier: detail.value })
              }
              placeholder="e.g. us-east-1-primary"
              disabled={disabled}
              ariaLabel="Record ID"
            />
          </FormField>
        </SpaceBetween>
      )}
    </SpaceBetween>
  );
}
