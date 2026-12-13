import { describe, expect, it } from "vitest";
import type { PropertyFilterProps } from "@cloudscape-design/components/property-filter";
import {
  DEFAULT_ZONE_PAGE_SIZE,
  parseZoneUrlState,
  serializeZoneUrlState,
  tokensToApiParams,
  zoneUrlStateToApiParams,
  type ZoneUrlState,
} from "./zone-query";

describe("zone-query", () => {
  describe("tokensToApiParams", () => {
    it("maps name, type, and free-text/id/comment tokens", () => {
      const query: PropertyFilterProps.Query = {
        operation: "and",
        tokens: [
          { propertyKey: "name", operator: ":", value: "example.com" },
          { propertyKey: "type", operator: "=", value: "Private" },
          { operator: ":", value: "Z1234" },
        ],
      };

      expect(tokensToApiParams(query)).toEqual({
        name: "example.com",
        type: "private",
        q: "Z1234",
      });
    });

    it("handles != operator for type by inverting public/private", () => {
      expect(
        tokensToApiParams({
          operation: "and",
          tokens: [{ propertyKey: "type", operator: "!=", value: "public" }],
        }),
      ).toEqual({ type: "private" });

      expect(
        tokensToApiParams({
          operation: "and",
          tokens: [{ propertyKey: "type", operator: "!=", value: "private" }],
        }),
      ).toEqual({ type: "public" });
    });

    it("maps comment and id tokens to q and ignores empty values", () => {
      expect(
        tokensToApiParams({
          operation: "and",
          tokens: [
            { propertyKey: "comment", operator: ":", value: "  prod  " },
            { propertyKey: "name", operator: ":", value: "   " },
          ],
        }),
      ).toEqual({ q: "prod" });
    });
  });

  describe("parseZoneUrlState & serializeZoneUrlState", () => {
    it("returns defaults for empty URLSearchParams", () => {
      const state = parseZoneUrlState(new URLSearchParams());
      expect(state).toEqual({
        page: 1,
        pageSize: DEFAULT_ZONE_PAGE_SIZE,
        sort: "name",
        order: "asc",
        query: { tokens: [], operation: "and" },
      });
      expect(serializeZoneUrlState(state).toString()).toBe("");
    });

    it("round-trips full state including tokens, sort, order, page, pageSize", () => {
      const original: ZoneUrlState = {
        page: 3,
        pageSize: 10,
        sort: "record_count",
        order: "desc",
        query: {
          operation: "or",
          tokens: [
            { propertyKey: "name", operator: ":", value: "shop" },
            { propertyKey: "type", operator: "=", value: "public" },
            { operator: ":", value: "billing" },
          ],
        },
      };

      const serialized = serializeZoneUrlState(original);
      const parsed = parseZoneUrlState(serialized);
      expect(parsed).toEqual(original);
    });

    it("falls back safely on invalid sort, order, page, page_size, and malformed tokens", () => {
      const sp = new URLSearchParams({
        page: "-5",
        page_size: "999",
        sort: "unknown_col",
        order: "sideways",
        tokens: "{not-valid-json",
        op: "xor",
      });

      expect(parseZoneUrlState(sp)).toEqual({
        page: 1,
        pageSize: DEFAULT_ZONE_PAGE_SIZE,
        sort: "name",
        order: "asc",
        query: { tokens: [], operation: "and" },
      });
    });

    it("filters out malformed token entries inside valid JSON array", () => {
      const sp = new URLSearchParams({
        tokens: JSON.stringify([
          null,
          { operator: ":", value: 123 },
          { propertyKey: "name", operator: "=", value: "acme.org" },
        ]),
      });

      const parsed = parseZoneUrlState(sp);
      expect(parsed.query.tokens).toEqual([
        { propertyKey: "name", operator: "=", value: "acme.org" },
      ]);
    });
  });

  describe("zoneUrlStateToApiParams", () => {
    it("combines filter tokens, sorting, and pagination", () => {
      const state: ZoneUrlState = {
        page: 2,
        pageSize: 50,
        sort: "id",
        order: "desc",
        query: {
          operation: "and",
          tokens: [{ propertyKey: "type", operator: "=", value: "public" }],
        },
      };

      expect(zoneUrlStateToApiParams(state)).toEqual({
        type: "public",
        sort: "id",
        order: "desc",
        page: 2,
        page_size: 50,
      });
    });
  });
});
