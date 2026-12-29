import {
  createContextFilter,
  type FeedbackContext,
  isFeedbackContextSchema,
  SitepingConfigError,
  type SitepingLogger,
  type SitepingWarnLogger,
  toFeedbackContext,
  warnSafely,
} from "@siteping/core";
import type { SitepingHandlerBaseOptions } from "./options.js";
import type { Pipeline, Scope } from "./pipeline.js";

/** Decides which part of a submission's `context` is kept. Never rejects. */
export type FilterContext<Principal> = (
  scope: Scope<Principal>,
  clientContext: FeedbackContext | null,
  projectName: string,
) => Promise<FeedbackContext | null>;

/**
 * The `context` option as one function. The client's context is dropped
 * unless the option says what to keep; one that fails it costs the feedback
 * its context, never the feedback.
 */
export function createContextStep<Principal>(
  filter: SitepingHandlerBaseOptions<Principal>["context"],
  pipeline: Pipeline<Principal>,
  logger: SitepingLogger | undefined,
): FilterContext<Principal> {
  if (filter === undefined) {
    let warned = false;
    return async (_scope, clientContext, projectName) => {
      if (clientContext && !warned) {
        warned = true;
        warnSafely(
          logger?.warn ? (logger as SitepingWarnLogger) : console,
          "[siteping] A feedback's `context` was dropped: createSitepingHandler stores none unless its `context` " +
            "option says what to keep. Pass a schema or a function, or `() => null` to silence this warning.",
          { projectName },
        );
      }
      return null;
    };
  }

  if (filter === "unchecked") return async (_scope, clientContext) => clientContext;

  const report = (scope: Scope<Principal>, projectName: string, error: unknown): void =>
    pipeline.logError(scope, "[siteping] Dropped a feedback's context: its filter failed", { error, projectName });

  // Before the function: a schema may be callable (arktype).
  if (isFeedbackContextSchema(filter)) {
    return (scope, clientContext, projectName) =>
      createContextFilter(filter, { onInvalid: (error) => report(scope, projectName, error) })(clientContext);
  }

  if (typeof filter === "function") {
    return async (scope, clientContext, projectName) => {
      try {
        return toFeedbackContext(await filter(clientContext, scope.context));
      } catch (error) {
        report(scope, projectName, error);
        return null;
      }
    };
  }

  throw new SitepingConfigError(
    "CONFIG_CONTEXT_INVALID",
    '[siteping] createSitepingHandler: `context` must be a Standard Schema (zod 3.24+, valibot…), a function or "unchecked".',
  );
}
