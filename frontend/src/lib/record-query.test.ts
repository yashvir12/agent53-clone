import { describe, expect, it } from "vitest";
import type { PropertyFilterProps } from "@cloudscape-design/components/property-filter";
import {
  DEFAULT_RECORD_PAGE_SIZE,
  parseRecordUrlState,
  RECORD_TYPES,
  recordUrlStateToApiParams,
  serializeRecordUrlState,
  tokensToRecordApiParams,
  type RecordUrlState,
} from "./record-query";

describe("record-query", () => {
  describe("tokensToRecordApiParams", () => {
    it("maps free-text, name, multiple types, routing_policy, and alias tokens", () => {
      const query: PropertyFilterProps.Query = {
        operation: "and",
        tokens: [
          { propertyKey: "name", operator: ":", value: "api" },
          { propertyKey: "type", operator: "=", value: "a" },
          { propertyKey: "type", operator: "=", value: "AAAA" },
          { propertyKey: "routing_policy", operator: "=", value: "Weighted" },
          { propertyKey: "alias", operator: "=", value: "Yes" },
        ],
      };

      expect(tokensToRecordApiParams(query)).toEqual({
        q: "api",
        type: ["A", "AAAA"],
        routing_policy: "weighted",
        alias: "yes",
      });
    });

    it("deduplicates repeated type tokens and preserves free-text q", () => {
      const query: PropertyFilterProps.Query = {
        operation: "or",
        tokens: [
          { operator: ":", value: "192.0.2" },
          { propertyKey: "type", operator: "=", value: "A" },
          { propertyKey: "type", operator: "=", value: "a" },
        ],
      };

      expect(tokensToRecordApiParams(query)).toEqual({
        q: "192.0.2",
        type: ["A"],
      });
    });

    it("handles != operator for alias and type", () => {
      expect(
        tokensToRecordApiParams({
          operation: "and",
          tokens: [{ propertyKey: "alias", operator: "!=", value: "Yes" }],
        }),
      ).toEqual({ alias: "no" });

      expect(
        tokensToRecordApiParams({
          operation: "and",
          tokens: [{ propertyKey: "alias", operator: "!=", value: "No" }],
        }),
      ).toEqual({ alias: "yes" });

      expect(
        tokensToRecordApiParams({
          operation: "and",
          tokens: [{ propertyKey: "type", operator: "!=", value: "SOA" }],
        }),
      ).toEqual({
        type: RECORD_TYPES.filter((t) => t !== "SOA"),
      });
    });

    it("ignores empty whitespace values and unknown routing policies", () => {
      expect(
        tokensToRecordApiParams({
          operation: "and",
          tokens: [
            { propertyKey: "name", operator: ":", value: "   " },
            {
              propertyKey: "routing_policy",
              operator: "=",
              value: "nonexistent",
            },
          ],
        }),
      ).toEqual({});
    });
  });

  describe("parseRecordUrlState & serializeRecordUrlState", () => {
    it("returns defaults for empty URLSearchParams", () => {
      const state = parseRecordUrlState(new URLSearchParams());
      expect(state).toEqual({
        page: 1,
        pageSize: DEFAULT_RECORD_PAGE_SIZE,
        sort: undefined,
        order: "asc",
        query: { tokens: [], operation: "and" },
      });
      expect(serializeRecordUrlState(state).toString()).toBe("");
    });

    it("round-trips full state including tokens, sort, order, page, pageSize", () => {
      const original: RecordUrlState = {
        page: 3,
        pageSize: 20,
        sort: "ttl",
        order: "desc",
        query: {
          operation: "or",
          tokens: [
            { propertyKey: "type", operator: "=", value: "A" },
            { propertyKey: "alias", operator: "=", value: "no" },
            { operator: ":", value: "record1" },
          ],
        },
      };

      const serialized = serializeRecordUrlState(original);
      const parsed = parseRecordUrlState(serialized);
      expect(parsed).toEqual(original);
    });

    it("falls back safely on invalid sort, order, page, page_size, and malformed tokens", () => {
      const sp = new URLSearchParams({
        page: "0",
        page_size: "250",
        sort: "invalid_field",
        order: "random",
        tokens: "{broken-json",
        op: "invalid",
      });

      expect(parseRecordUrlState(sp)).toEqual({
        page: 1,
        pageSize: DEFAULT_RECORD_PAGE_SIZE,
        sort: undefined,
        order: "asc",
        query: { tokens: [], operation: "and" },
      });
    });

    it("filters malformed entries out of valid token array", () => {
      const sp = new URLSearchParams({
        tokens: JSON.stringify([
          null,
          { operator: "=", value: 42 },
          { propertyKey: "type", operator: "=", value: "TXT" },
        ]),
      });

      const parsed = parseRecordUrlState(sp);
      expect(parsed.query.tokens).toEqual([
        { propertyKey: "type", operator: "=", value: "TXT" },
      ]);
    });
  });

  describe("recordUrlStateToApiParams", () => {
    it("omits sort and order when no explicit sort column is chosen", () => {
      const state: RecordUrlState = {
        page: 1,
        pageSize: 50,
        sort: undefined,
        order: "asc",
        query: {
          operation: "and",
          tokens: [{ propertyKey: "name", operator: ":", value: "www" }],
        },
      };

      expect(recordUrlStateToApiParams(state)).toEqual({
        q: "www",
        page: 1,
        page_size: 50,
      });
    });

    it("includes sort, order, filters, and pagination when sort is chosen", () => {
      const state: RecordUrlState = {
        page: 2,
        pageSize: 10,
        sort: "name",
        order: "desc",
        query: {
          operation: "and",
          tokens: [
            { propertyKey: "type", operator: "=", value: "A" },
            { propertyKey: "alias", operator: "=", value: "no" },
          ],
        },
      };

      expect(recordUrlStateToApiParams(state)).toEqual({
        type: ["A"],
        alias: "no",
        sort: "name",
        order: "desc",
        page: 2,
        page_size: 10,
      });
    });
  });
});
