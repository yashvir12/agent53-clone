import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  clearChangedFieldErrors,
  createEmptyRecordFormState,
  DEFAULT_ALIAS_HOSTED_ZONE_ID,
  formatZoneNameDisplay,
  formStateToPayload,
  mapRecordServerErrors,
  RECORD_TYPE_HINTS,
  RECORD_TYPE_PLACEHOLDERS,
  RECORD_TYPES,
  recordItemToFormState,
  validateDraftRecordClient,
  type RecordSetItem,
} from "./record-form";

describe("record-form", () => {
  describe("constants and helpers", () => {
    it("provides placeholders and hints for all 11 creatable record types", () => {
      for (const rtype of RECORD_TYPES) {
        expect(RECORD_TYPE_PLACEHOLDERS[rtype]).toBeTruthy();
        expect(RECORD_TYPE_HINTS[rtype]).toBeTruthy();
      }
      expect(RECORD_TYPE_PLACEHOLDERS.A).toBe("192.0.2.235");
      expect(RECORD_TYPE_PLACEHOLDERS.AAAA).toBe("2001:db8::1");
      expect(RECORD_TYPE_PLACEHOLDERS.CNAME).toBe("www.example.com");
      expect(RECORD_TYPE_PLACEHOLDERS.MX).toBe("10 mail.example.com");
      expect(RECORD_TYPE_PLACEHOLDERS.CAA).toBe('0 issue "letsencrypt.org"');
    });

    it("strips trailing dots for zone name display", () => {
      expect(formatZoneNameDisplay("example.com.")).toBe("example.com");
      expect(formatZoneNameDisplay("  sub.example.org.. ")).toBe(
        "sub.example.org",
      );
    });

    it("creates expected default empty form state", () => {
      expect(createEmptyRecordFormState()).toEqual({
        name: "",
        type: "A",
        is_alias: false,
        valuesText: "",
        ttl: "300",
        alias_target: "",
        alias_hosted_zone_id: DEFAULT_ALIAS_HOSTED_ZONE_ID,
        evaluate_target_health: false,
        routing_policy: "simple",
        set_identifier: "",
        weight: "",
        latency_region: "us-east-1",
        failover: "PRIMARY",
        geo_location_type: "default",
        geo_continent: "",
        geo_country: "",
        geo_subdivision: "",
      });
    });
  });

  describe("formStateToPayload", () => {
    it("normalizes apex whitespace to empty string and splits multiline values", () => {
      const state = createEmptyRecordFormState({
        name: "   ",
        type: "A",
        ttl: "600",
        valuesText: "  192.0.2.1 \r\n\n  192.0.2.2\n   \n192.0.2.3  ",
      });

      expect(formStateToPayload(state)).toEqual({
        name: "",
        type: "A",
        routing_policy: "simple",
        set_identifier: "",
        routing_config: null,
        ttl: 600,
        values: ["192.0.2.1", "192.0.2.2", "192.0.2.3"],
        alias: null,
      });
    });

    it("handles TXT multiline records and trims record name", () => {
      const state = createEmptyRecordFormState({
        name: " _dmarc ",
        type: "TXT",
        ttl: "3600",
        valuesText:
          '"v=DMARC1; p=none;"\nv=spf1 include:_spf.example.com ~all',
      });

      expect(formStateToPayload(state)).toEqual({
        name: "_dmarc",
        type: "TXT",
        routing_policy: "simple",
        set_identifier: "",
        routing_config: null,
        ttl: 3600,
        values: [
          '"v=DMARC1; p=none;"',
          "v=spf1 include:_spf.example.com ~all",
        ],
        alias: null,
      });
    });

    it("omits TTL and values when alias is enabled on alias-capable type", () => {
      const state = createEmptyRecordFormState({
        name: "cdn",
        type: "A",
        is_alias: true,
        ttl: "300",
        valuesText: "192.0.2.1",
        alias_target: " d111111abcdef8.cloudfront.net. ",
        alias_hosted_zone_id: "Z2FDTNDATAQYW2",
        evaluate_target_health: true,
      });

      expect(formStateToPayload(state)).toEqual({
        name: "cdn",
        type: "A",
        routing_policy: "simple",
        set_identifier: "",
        routing_config: null,
        ttl: null,
        values: [],
        alias: {
          target: "d111111abcdef8.cloudfront.net.",
          hosted_zone_id: "Z2FDTNDATAQYW2",
          evaluate_target_health: true,
        },
      });
    });

    it("treats non-alias-capable types as standard records even if is_alias is true", () => {
      const state = createEmptyRecordFormState({
        name: "",
        type: "MX",
        is_alias: true,
        ttl: "300",
        valuesText: "10 mail.example.com",
        alias_target: "d111111abcdef8.cloudfront.net.",
      });

      const payload = formStateToPayload(state);
      expect(payload.alias).toBeNull();
      expect(payload.ttl).toBe(300);
      expect(payload.values).toEqual(["10 mail.example.com"]);
    });

    it("builds routing_config for weighted, latency, failover, geolocation, and multivalue", () => {
      const weighted = formStateToPayload(
        createEmptyRecordFormState({
          name: "app",
          valuesText: "192.0.2.1",
          routing_policy: "weighted",
          set_identifier: "w-1",
          weight: "75",
        }),
      );
      expect(weighted.set_identifier).toBe("w-1");
      expect(weighted.routing_config).toEqual({ weight: 75 });

      const weightedBlank = formStateToPayload(
        createEmptyRecordFormState({
          name: "app",
          valuesText: "192.0.2.1",
          routing_policy: "weighted",
          set_identifier: "w-empty",
          weight: "",
        }),
      );
      expect(weightedBlank.routing_config).toEqual({ weight: null });

      const latency = formStateToPayload(
        createEmptyRecordFormState({
          name: "api",
          valuesText: "192.0.2.2",
          routing_policy: "latency",
          set_identifier: "eu",
          latency_region: "eu-west-1",
        }),
      );
      expect(latency.routing_config).toEqual({ region: "eu-west-1" });

      const failover = formStateToPayload(
        createEmptyRecordFormState({
          name: "db",
          valuesText: "192.0.2.3",
          routing_policy: "failover",
          set_identifier: "secondary",
          failover: "SECONDARY",
        }),
      );
      expect(failover.routing_config).toEqual({ failover: "SECONDARY" });

      const geoDefault = formStateToPayload(
        createEmptyRecordFormState({
          name: "geo",
          valuesText: "192.0.2.4",
          routing_policy: "geolocation",
          set_identifier: "default",
          geo_location_type: "default",
        }),
      );
      expect(geoDefault.routing_config).toEqual({ country: "*" });

      const geoCountry = formStateToPayload(
        createEmptyRecordFormState({
          name: "geo",
          valuesText: "192.0.2.5",
          routing_policy: "geolocation",
          set_identifier: "us-ca",
          geo_location_type: "country",
          geo_country: "US",
          geo_subdivision: "CA",
        }),
      );
      expect(geoCountry.routing_config).toEqual({
        country: "US",
        subdivision: "CA",
      });

      const multivalue = formStateToPayload(
        createEmptyRecordFormState({
          name: "mv",
          valuesText: "192.0.2.6",
          routing_policy: "multivalue",
          set_identifier: "mv-1",
        }),
      );
      expect(multivalue.set_identifier).toBe("mv-1");
      expect(multivalue.routing_config).toBeNull();
    });
  });

  describe("recordItemToFormState", () => {
    it("converts an API record item with geolocation and values", () => {
      const item: RecordSetItem = {
        id: "abc123",
        zone_id: "Z0123456789ABC",
        name: "www",
        fqdn: "www.example.com.",
        type: "A",
        routing_policy: "geolocation",
        set_identifier: "us-west",
        routing_config: { country: "US", subdivision: "WA" },
        ttl: 60,
        values: ["192.0.2.10", "192.0.2.11"],
        alias: null,
        is_system: false,
        created_at: "2026-12-12T00:00:00Z",
        updated_at: "2026-12-12T00:00:00Z",
      };

      const state = recordItemToFormState(item);
      expect(state.name).toBe("www");
      expect(state.valuesText).toBe("192.0.2.10\n192.0.2.11");
      expect(state.ttl).toBe("60");
      expect(state.geo_location_type).toBe("country");
      expect(state.geo_country).toBe("US");
      expect(state.geo_subdivision).toBe("WA");
      expect(formStateToPayload(state)).toEqual({
        name: "www",
        type: "A",
        routing_policy: "geolocation",
        set_identifier: "us-west",
        routing_config: { country: "US", subdivision: "WA" },
        ttl: 60,
        values: ["192.0.2.10", "192.0.2.11"],
        alias: null,
      });
    });

    it("converts an API alias record item", () => {
      const item: RecordSetItem = {
        id: "def456",
        zone_id: "Z0123456789ABC",
        name: "",
        fqdn: "example.com.",
        type: "A",
        routing_policy: "weighted",
        set_identifier: "cf-primary",
        routing_config: { weight: 90 },
        ttl: null,
        values: [],
        alias: {
          target: "d111111abcdef8.cloudfront.net.",
          hosted_zone_id: "Z2FDTNDATAQYW2",
          evaluate_target_health: true,
        },
        is_system: false,
        created_at: "2026-12-12T00:00:00Z",
        updated_at: "2026-12-12T00:00:00Z",
      };

      const state = recordItemToFormState(item);
      expect(state.is_alias).toBe(true);
      expect(state.alias_target).toBe("d111111abcdef8.cloudfront.net.");
      expect(state.evaluate_target_health).toBe(true);
      expect(state.weight).toBe("90");
    });
  });

  describe("mapRecordServerErrors", () => {
    it("maps batch records[2].value and other indexed fields per card", () => {
      const err = new ApiError(
        "InvalidChangeBatch",
        "Validation failed for batch.",
        400,
        [
          { field: "records[2].value", message: "Invalid IPv4 address." },
          { field: "records[0].name", message: "CNAME not allowed at apex." },
          {
            field: "records[1].routing_config.weight",
            message: "Weight must be 0..255.",
          },
          {
            field: "records[3].alias.target",
            message: "Invalid alias target.",
          },
          {
            field: "records[4].set_identifier",
            message: "Differentiator required.",
          },
        ],
      );

      const mapped = mapRecordServerErrors(err);
      expect(mapped.formError).toBe("Validation failed for batch.");
      expect(mapped.byIndex[2]).toEqual({
        valuesText: "Invalid IPv4 address.",
      });
      expect(mapped.byIndex[0]).toEqual({
        name: "CNAME not allowed at apex.",
      });
      expect(mapped.byIndex[1]).toEqual({
        weight: "Weight must be 0..255.",
      });
      expect(mapped.byIndex[3]).toEqual({
        alias_target: "Invalid alias target.",
      });
      expect(mapped.byIndex[4]).toEqual({
        set_identifier: "Differentiator required.",
      });
    });

    it("maps single-record server errors including body.-prefixed Pydantic fields", () => {
      const err = new ApiError("ValidationError", "Invalid request", 422, [
        { field: "body.ttl", message: "Input should be a valid integer" },
        { field: "values", message: "At least one value is required." },
        { field: "routing_config.region", message: "Invalid region." },
        { field: "routing_config.failover", message: "Invalid failover role." },
      ]);

      const mapped = mapRecordServerErrors(err);
      expect(mapped.single).toEqual({
        ttl: "Input should be a valid integer",
        valuesText: "At least one value is required.",
        latency_region: "Invalid region.",
        failover: "Invalid failover role.",
      });
    });

    it("handles non-ApiError values gracefully", () => {
      expect(mapRecordServerErrors(new Error("Network down"))).toEqual({
        byIndex: {},
        single: {},
        formError: "Network down",
      });
    });
  });

  describe("clearChangedFieldErrors & validateDraftRecordClient", () => {
    it("clears errors only for modified fields", () => {
      const prev = createEmptyRecordFormState({ name: "a", valuesText: "bad" });
      const next = { ...prev, valuesText: "192.0.2.1" };
      const cleared = clearChangedFieldErrors(prev, next, {
        name: "Bad name",
        valuesText: "Bad IP",
      });
      expect(cleared).toEqual({ name: "Bad name" });
    });

    it("validates draft record client rules for wizard modal", () => {
      const apexCname = createEmptyRecordFormState({
        name: "",
        type: "CNAME",
        valuesText: "www.example.com\nother.example.com",
      });
      expect(validateDraftRecordClient(apexCname)).toEqual({
        name: "CNAME records cannot be created at the zone apex.",
        valuesText: "CNAME records must have exactly one value.",
      });

      const weightedNoId = createEmptyRecordFormState({
        name: "app",
        valuesText: "192.0.2.1",
        routing_policy: "weighted",
        set_identifier: "",
        weight: "300",
      });
      expect(validateDraftRecordClient(weightedNoId)).toEqual({
        set_identifier:
          "Record ID (Differentiator) is required for non-simple routing.",
        weight: "Weight must be an integer between 0 and 255.",
      });
    });
  });
});
