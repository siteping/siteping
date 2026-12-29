import { describe, expect, it, vi } from "vitest";
import {
  createContextFilter,
  createContextGuard,
  DEFAULT_MAX_CONTEXT_BYTES,
  type FeedbackContext,
  type FeedbackContextSchema,
  type FeedbackContextSchemaResult,
  isStoreValueTooLong,
  MAX_CONTEXT_DEPTH,
  toFeedbackContext,
} from "../src/index.js";

/** A context whose JSON takes exactly `bytes` bytes. */
const ofSize = (bytes: number): FeedbackContext => ({ a: "x".repeat(bytes - '{"a":""}'.length) });

/** A context of `levels` nested objects, itself included. */
const nested = (levels: number): FeedbackContext =>
  JSON.parse(`${'{"a":'.repeat(levels - 1)}{}${"}".repeat(levels - 1)}`) as FeedbackContext;

function refusal(check: () => void): unknown {
  try {
    check();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("createContextGuard", () => {
  it("accepts no context, and one of exactly the default limit, but not a byte more", () => {
    const check = createContextGuard();

    expect(() => {
      check(undefined);
      check(null);
      check({});
      check(ofSize(DEFAULT_MAX_CONTEXT_BYTES));
    }).not.toThrow();
    expect(refusal(() => check(ofSize(DEFAULT_MAX_CONTEXT_BYTES + 1)))).toSatisfy(isStoreValueTooLong);
  });

  it("counts UTF-8 bytes, not characters", () => {
    const check = createContextGuard(20);

    expect(() => check({ a: "eeeeeeeeeeee" })).not.toThrow();
    expect(refusal(() => check({ a: "éééééééééééé" }))).toMatchObject({
      message: expect.stringMatching(/takes 32 bytes.*`maxContextBytes` \(20\)/),
    });
  });

  it("bounds the nesting whatever the size limit, without overflowing the stack", () => {
    const check = createContextGuard(Number.POSITIVE_INFINITY);

    expect(() => {
      check(ofSize(1_000_000));
      check(nested(MAX_CONTEXT_DEPTH));
    }).not.toThrow();
    expect(refusal(() => check(nested(MAX_CONTEXT_DEPTH + 1)))).toSatisfy(isStoreValueTooLong);
    expect(refusal(() => check(nested(200_000)))).toSatisfy(isStoreValueTooLong);
  });

  it.each([Number.NaN, 0, -1, 1.5, Number.NEGATIVE_INFINITY, "16384" as unknown as number])(
    "refuses %s as a limit, rather than run without one",
    (limit) => {
      expect(() => createContextGuard(limit)).toThrow(RangeError);
    },
  );
});

describe("createContextFilter", () => {
  const schema = (validate: () => FeedbackContextSchemaResult<{ version: string }>): FeedbackContextSchema => ({
    "~standard": { version: 1, vendor: "test", validate },
  });

  it("gives the schema's output, and null for no context without asking the schema", async () => {
    const validate = vi.fn(() => ({ value: { version: "1" } }));
    const filter = createContextFilter(schema(validate));

    expect(await filter(null)).toBeNull();
    expect(await filter(undefined)).toBeNull();
    expect(validate).not.toHaveBeenCalled();
    expect(await filter({ version: "1", admin: true })).toEqual({ version: "1" });
  });

  it("gives null for a context the schema refuses, and reports a bounded error", async () => {
    const onInvalid = vi.fn();
    const issues = [{ message: "Required", path: ["a", { key: 0 }, "b"] }, { message: "x".repeat(10_000) }];

    expect(
      await createContextFilter(
        schema(() => ({ issues })),
        { onInvalid },
      )({}),
    ).toBeNull();
    expect(await createContextFilter(schema(() => ({ issues })))({})).toBeNull();

    const message = String((onInvalid.mock.calls[0] as [Error])[0].message);
    expect(message).toContain("a.0.b: Required; xxx");
    expect(message).toHaveLength(500);
  });

  it("gives null and reports the error when the schema throws", async () => {
    const onInvalid = vi.fn();
    const error = new Error("broken schema");
    const filter = createContextFilter(
      schema(() => {
        throw error;
      }),
      { onInvalid },
    );

    expect(await filter({})).toBeNull();
    expect(onInvalid).toHaveBeenCalledWith(error);
  });
});

describe("toFeedbackContext", () => {
  it("leaves out undefined keys, and keeps a `__proto__` key as data", () => {
    const context = toFeedbackContext({ a: 1, b: undefined, ...{ c: { d: undefined } } });
    expect(context).toStrictEqual({ a: 1, c: {} });

    const odd = JSON.parse('{"__proto__":{"admin":true}}') as FeedbackContext;
    expect(Object.keys(toFeedbackContext(odd) ?? {})).toEqual(["__proto__"]);
  });

  it("hands one nested too deep on, for the store's guard to refuse", () => {
    const deep = nested(100_000);
    expect(toFeedbackContext(deep)).toBe(deep);
  });
});
