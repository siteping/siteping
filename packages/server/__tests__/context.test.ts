import { MemoryStore } from "@siteping/adapter-memory";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { createSitepingHandler, type SitepingApiKeyHandlerOptions } from "../src/index.js";
import { createContextLimitedStore, validPayloadNoAnnotations } from "./fixtures.js";

const SENT = { version: "4.2.0", admin: true, nested: { id: 1, extra: "x" } };

/** A handler over a new store, and what it stores for each `context` posted. */
function setup(options: Partial<SitepingApiKeyHandlerOptions> = {}) {
  const store = options.store ?? new MemoryStore();
  const logger = { error: vi.fn(), warn: vi.fn() };
  const handler = createSitepingHandler({ logger, ...options, store });
  let count = 0;
  const post = async (context?: unknown) => {
    const clientId = `context-${++count}`;
    const response = await handler.POST(
      new Request("http://localhost/api/siteping", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-release": "2026-12" },
        body: JSON.stringify({ ...validPayloadNoAnnotations, clientId, context }),
      }),
    );
    return { status: response.status, stored: (await store.findByClientId(clientId))?.context };
  };
  return { post, logger };
}

afterEach(() => vi.restoreAllMocks());

describe("createSitepingHandler — the `context` option", () => {
  it("stores no context without it, and warns once", async () => {
    const { post, logger } = setup();

    expect(await post()).toEqual({ status: 201, stored: null });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(await post(SENT)).toEqual({ status: 201, stored: null });
    expect(await post(SENT)).toEqual({ status: 201, stored: null });

    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("`context` option"), {
      projectName: "test-project",
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("warns on the console when the logger has no `warn`", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { post } = setup({ logger: { error: vi.fn() } });

    await post(SENT);

    expect(warn).toHaveBeenCalledOnce();
  });

  it("stores a schema's output: declared keys only, without the undefined ones", async () => {
    const { post, logger } = setup({
      context: z.object({
        version: z.string().transform((version) => `v${version}`),
        tenant: z.string().optional(),
        note: z
          .string()
          .optional()
          .transform(() => undefined),
        nested: z.object({ id: z.number() }),
      }),
    });

    const { stored } = await post(SENT);

    expect(stored).toStrictEqual({ version: "v4.2.0", nested: { id: 1 } });
    // Nothing was sent, so there is nothing to refuse.
    expect(await post()).toEqual({ status: 201, stored: null });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("keeps the feedback, drops the context and logs why when the schema refuses it", async () => {
    const { post, logger } = setup({ context: z.object({ nested: z.object({ id: z.string() }) }) });

    expect(await post(SENT)).toEqual({ status: 201, stored: null });

    expect(logger.error).toHaveBeenCalledWith(
      "[siteping] Dropped a feedback's context: its filter failed",
      expect.objectContaining({
        error: expect.objectContaining({ message: expect.stringContaining("nested.id: ") }),
        projectName: "test-project",
      }),
    );
  });

  it("accepts a schema that is itself a function, and an async one", async () => {
    const callable = Object.assign(() => ({ called: true }), {
      "~standard": { version: 1 as const, vendor: "test", validate: async () => ({ value: { validated: true } }) },
    });

    expect((await setup({ context: callable }).post(SENT)).stored).toEqual({ validated: true });
  });

  it("stores what a function returns, for every submission", async () => {
    const { post } = setup({
      context: async (clientContext, { request, principal }) => ({
        sent: typeof clientContext?.version === "string" ? clientContext.version : null,
        release: request.headers.get("x-release"),
        principal,
      }),
    });

    expect((await post(SENT)).stored).toEqual({ sent: "4.2.0", release: "2026-12", principal: null });
    expect((await post()).stored).toEqual({ sent: null, release: "2026-12", principal: null });
  });

  it.each([
    ["throws", () => Promise.reject(new Error("git is missing"))],
    ["returns no object", () => ["a"] as never],
  ])("keeps the feedback when the function %s", async (_, context) => {
    const { post, logger } = setup({ context });

    expect(await post(SENT)).toEqual({ status: 201, stored: null });
    expect(logger.error).toHaveBeenCalledOnce();
  });

  it('stores anything with "unchecked"', async () => {
    const { post, logger } = setup({ context: "unchecked" });

    expect((await post(SENT)).stored).toEqual(SENT);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("runs before beforeCreate and before the store's limit", async () => {
    const { post } = setup({
      store: createContextLimitedStore(60),
      context: z.object({ version: z.string() }),
      beforeCreate: (input) => ({ ...input, context: { ...input.context, seen: Object.keys(input.context ?? {}) } }),
    });

    expect(await post({ version: "4.2.0", log: "x".repeat(1000) })).toEqual({
      status: 201,
      stored: { version: "4.2.0", seen: ["version"] },
    });
    expect((await post({ version: "x".repeat(100) })).status).toBe(422);
  });
});
