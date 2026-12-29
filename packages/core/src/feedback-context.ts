/**
 * The `context` of a feedback: a JSON object the host application attaches.
 *
 * SitePing gives it no meaning and never reads it. Over HTTP, anyone who can
 * post a feedback chooses its content, so the stores bound it before they
 * process or write any of it.
 */

import { StoreValueTooLongError } from "./types.js";

/** Any value JSON can hold. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** Application-specific data of a feedback, such as the app's version: any JSON object. */
export type FeedbackContext = { [key: string]: JsonValue };

/** Default `maxContextBytes` of the stores: 16 KiB of serialized JSON. */
export const DEFAULT_MAX_CONTEXT_BYTES = 16 * 1024;

/**
 * Most levels of objects and arrays a context may nest, itself included.
 * 16 KiB fit thousands, which overflow the stack of code that walks them, and
 * databases bound the depth of JSON too.
 */
export const MAX_CONTEXT_DEPTH = 64;

/** Whether `value` nests more than `levels` levels of objects and arrays. Never goes deeper than that. */
function isDeeperThan(value: unknown, levels: number): boolean {
  if (typeof value !== "object" || value === null) return false;
  if (levels === 0) return true;
  return Object.values(value).some((item) => isDeeperThan(item, levels - 1));
}

/**
 * The check a store runs on `FeedbackCreateInput.context` before anything
 * else touches it: throws `StoreValueTooLongError` (HTTP 422, so no client
 * retries it) when the context takes more than `maxContextBytes` as UTF-8
 * JSON, or nests more than {@link MAX_CONTEXT_DEPTH} levels.
 *
 * @param maxContextBytes - {@link DEFAULT_MAX_CONTEXT_BYTES} by default;
 *   `Infinity` lifts the size limit, never the depth limit.
 * @throws `RangeError` when `maxContextBytes` is neither a positive integer
 *   nor `Infinity`: a `NaN` read from the environment would lift the limit.
 */
export function createContextGuard(
  maxContextBytes: number = DEFAULT_MAX_CONTEXT_BYTES,
): (context: FeedbackContext | null | undefined) => void {
  if (maxContextBytes !== Number.POSITIVE_INFINITY && !(Number.isSafeInteger(maxContextBytes) && maxContextBytes > 0)) {
    throw new RangeError(
      `[siteping] \`maxContextBytes\` must be a positive integer or Infinity, got ${maxContextBytes}`,
    );
  }
  return (context) => {
    if (!context) return;
    if (isDeeperThan(context, MAX_CONTEXT_DEPTH)) {
      throw new StoreValueTooLongError(`The feedback's context nests more than ${MAX_CONTEXT_DEPTH} levels`);
    }
    if (maxContextBytes === Number.POSITIVE_INFINITY) return;
    const bytes = new TextEncoder().encode(JSON.stringify(context)).byteLength;
    if (bytes > maxContextBytes) {
      throw new StoreValueTooLongError(
        `The feedback's context takes ${bytes} bytes, more than the store's \`maxContextBytes\` (${maxContextBytes})`,
      );
    }
  };
}

/** JSON whose optional keys may be `undefined`, as a schema or a spread leaves them. */
type JsonOutput = string | number | boolean | null | readonly JsonOutput[] | FeedbackContextOutput;

/**
 * What a filter of the `context` may return: a JSON object, whose optional
 * keys may be `undefined`. Those keys are left out of what is stored.
 */
export type FeedbackContextOutput = { readonly [key: string]: JsonOutput | undefined };

/** Outcome of a {@link FeedbackContextSchema}: the value it lets through, or what is wrong. */
export type FeedbackContextSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | {
      readonly issues: ReadonlyArray<{
        readonly message: string;
        readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
      }>;
    };

/**
 * A schema that says which `context` is kept: any
 * [Standard Schema](https://standardschema.dev) (zod, valibot, arktype…)
 * whose output is a JSON object.
 *
 * Its output is stored, so whether unknown keys are stripped is the schema's
 * decision: `z.object` strips them, `z.looseObject` and arktype's default
 * keep them.
 */
export interface FeedbackContextSchema<Output extends FeedbackContextOutput | null = FeedbackContextOutput | null> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => FeedbackContextSchemaResult<Output> | Promise<FeedbackContextSchemaResult<Output>>;
    readonly types?: { readonly input: unknown; readonly output: Output } | undefined;
  };
}

/** Whether `value` is a Standard Schema. A schema may be a function too (arktype). */
export function isFeedbackContextSchema(value: unknown): value is FeedbackContextSchema {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) return false;
  const standard = (value as Partial<FeedbackContextSchema>)["~standard"];
  return typeof standard === "object" && standard !== null && typeof standard.validate === "function";
}

/**
 * The context to store for what a filter returned: plain JSON, without the
 * keys left `undefined`.
 *
 * @throws `TypeError` when `output` isn't a JSON object — an untyped caller's.
 */
export function toFeedbackContext(output: FeedbackContextOutput | null | undefined): FeedbackContext | null {
  if (output === null || output === undefined) return null;
  if (typeof output !== "object" || Array.isArray(output)) {
    throw new TypeError("The context's filter must return a JSON object or null");
  }
  // Serializing it could overflow the stack: the store's guard refuses it.
  if (isDeeperThan(output, MAX_CONTEXT_DEPTH)) return output as FeedbackContext;
  return JSON.parse(JSON.stringify(output)) as FeedbackContext;
}

/** Issues named in the error of an invalid context, and the longest message it gets: the client chose the content. */
const MAX_REPORTED_ISSUES = 5;
const MAX_REPORT_LENGTH = 500;

function invalidContextError(issues: Extract<FeedbackContextSchemaResult<never>, { issues: object }>["issues"]): Error {
  const reasons = issues.slice(0, MAX_REPORTED_ISSUES).map(({ message, path }) => {
    const field = path?.map((segment) => String(typeof segment === "object" ? segment.key : segment)).join(".");
    return field ? `${field}: ${message}` : message;
  });
  return new Error(
    `The feedback's context doesn't match its schema: ${reasons.join("; ")}`.slice(0, MAX_REPORT_LENGTH),
  );
}

/**
 * Keep of a client's `context` only what `schema` lets through.
 *
 * `createSitepingHandler` runs this for its `context` option. Call it in an
 * HTTP route of your own that hands submissions straight to a store: the
 * stores save the context they are given.
 *
 * The returned function never rejects because of the client's data. A context
 * the schema refuses gives `null`, so the feedback can still be stored, and is
 * reported to `onInvalid`. An absent context gives `null` without asking the
 * schema.
 *
 * @example
 * ```ts
 * const filterContext = createContextFilter(z.object({ version: z.string().max(50) }), { onInvalid: console.error });
 * await store.createFeedback({ ...input, context: await filterContext(body.context) });
 * ```
 */
export function createContextFilter(
  schema: FeedbackContextSchema,
  { onInvalid }: { onInvalid?: ((error: unknown) => void) | undefined } = {},
): (clientContext: unknown) => Promise<FeedbackContext | null> {
  return async (clientContext) => {
    if (clientContext === null || clientContext === undefined) return null;
    let failure: unknown;
    try {
      const result = await schema["~standard"].validate(clientContext);
      if (!result.issues) return toFeedbackContext(result.value);
      failure = invalidContextError(result.issues);
    } catch (error) {
      failure = error;
    }
    onInvalid?.(failure);
    return null;
  };
}
