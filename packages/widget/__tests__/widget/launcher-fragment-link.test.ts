// @vitest-environment jsdom

import { MemoryStore } from "@siteping/adapter-memory";
import type { FeedbackStatus, SitepingStoreConfig } from "@siteping/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockMatchMedia, mockMediaQueries, PHONE_MEDIA } from "../helpers.js";

mockMatchMedia(false);

// `deepLink` through the URL's fragment, end to end: the real launcher, panel and markers over a
// MemoryStore. Only the anchor's resolution is stubbed, which needs a layout.
vi.mock(new URL("../../src/dom/resolver.js", import.meta.url).pathname, () => ({
  resolveAnnotation: () => ({
    element: document.body,
    rect: new DOMRect(100, 100, 200, 100),
    confidence: 1,
    strategy: "css" as const,
  }),
}));

if (typeof globalThis.CSS === "undefined") {
  (globalThis as Record<string, unknown>).CSS = { escape: (s: string) => s };
} else if (!CSS.escape) {
  CSS.escape = (s: string) => s;
}
Element.prototype.scrollIntoView = () => {};

import { launch } from "../../src/launcher.js";

async function seed(store: MemoryStore, name: string, url: string, status: FeedbackStatus = "open"): Promise<string> {
  const { id } = await store.createFeedback({
    projectName: "demo",
    type: "bug",
    message: `feedback ${name}`,
    status,
    url,
    viewport: "1920x1080",
    userAgent: "test",
    authorName: "Alice",
    authorEmail: "alice@example.com",
    clientId: name,
    annotations: [
      {
        cssSelector: "div.hero",
        xpath: "/html/body/div",
        textSnippet: "hero",
        elementTag: "DIV",
        textPrefix: "",
        textSuffix: "",
        fingerprint: "0:0:0",
        neighborText: "",
        xPct: 0.1,
        yPct: 0.1,
        wPct: 0.5,
        hPct: 0.5,
        scrollX: 0,
        scrollY: 0,
        viewportW: 1920,
        viewportH: 1080,
        devicePixelRatio: 1,
      },
    ],
  });
  return id;
}

const shadow = () => document.querySelector("siteping-widget")!.shadowRoot!;
const panelOpen = () => shadow().querySelector(".sp-panel--open") !== null;
const detailText = () => shadow().querySelector(".sp-detail--visible")?.textContent ?? "";
/** Highlights on the page, those fading out left aside. */
const highlights = () =>
  [...document.querySelectorAll<HTMLElement>("#siteping-markers > div:not([data-feedback-id])")].filter(
    (h) => h.style.opacity !== "0",
  );
const pin = (id: string) => document.querySelector(`#siteping-markers [data-feedback-id="${id}"]`);

describe("launcher: fragment links", () => {
  let store: MemoryStore;
  let first: string;
  let second: string;
  let elsewhere: string;
  let closed: string;
  let instance: ReturnType<typeof launch> | undefined;
  /** Ids of the pins scrolled to, in order. Read as they scroll: a refresh replaces the pins. */
  let pinScrolls: (string | undefined)[];

  const start = (options: Partial<Omit<SitepingStoreConfig, "endpoint">> = {}) => {
    instance = launch({ store, projectName: "demo", forceShow: true, deepLink: { fragment: true }, ...options });
  };
  const idle = () => new Promise((resolve) => setTimeout(resolve, 50));

  beforeEach(async () => {
    localStorage.clear();
    pinScrolls = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      // A panel card scrolls too: leave it out
      if (this.closest("#siteping-markers")) pinScrolls.push((this as HTMLElement).dataset.feedbackId);
    });
    store = new MemoryStore();
    first = await seed(store, "first", "/");
    second = await seed(store, "second", "/");
    elsewhere = await seed(store, "elsewhere", "/pricing");
    closed = await seed(store, "closed", "/", "resolved");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    instance?.destroy();
    instance = undefined;
    for (const el of document.querySelectorAll("siteping-widget, #siteping-markers")) el.remove();
    window.history.replaceState(null, "", "/");
  });

  it("focuses the annotation and opens its detail view on load", async () => {
    window.history.replaceState(null, "", `/#siteping=${first}`);
    start();

    // The file's first render of the panel: over a second on a busy machine
    await vi.waitFor(() => expect(detailText()).toContain("feedback first"), { timeout: 5000 });
    expect(pinScrolls).toEqual([first]);
    // Still there once the panel has loaded its list, and the pins with it
    expect(highlights()).toHaveLength(1);
  });

  it("drops the highlight on a client-side navigation to another page", async () => {
    window.history.replaceState(null, "", `/#siteping=${closed}`);
    start({ showClosedMarkers: false });
    await vi.waitFor(() => expect(detailText()).toContain("feedback closed"));
    expect(highlights()).toHaveLength(1);

    window.history.pushState(null, "", "/pricing");
    await vi.waitFor(() => expect(pin(elsewhere)).not.toBeNull());
    expect(highlights()).toHaveLength(0);
  });

  it("leaves the panel closed with panel=0, among other parameters and under a custom name", async () => {
    window.history.replaceState(null, "", `/#tab=2&fb=${first},panel=0`);
    start({ deepLink: { fragment: { param: "fb" } } });

    await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
    await idle();
    expect(panelOpen()).toBe(false);
  });

  const both = { query: "siteping", fragment: "siteping" };
  const queryOnly = { query: "siteping", fragment: null };
  const fragmentOnly = { query: null, fragment: "siteping" };
  it.each<[SitepingStoreConfig["deepLink"], { query: string | null; fragment: string | null }]>([
    [true, both],
    [{}, both],
    [{ param: "siteping" }, both],
    [{ query: true, fragment: true, param: "siteping" }, both],
    [{ query: { param: "siteping" }, fragment: { param: "siteping" } }, both],
    [{ fragment: false }, queryOnly],
    [{ query: true }, queryOnly],
    [{ query: true, fragment: false }, queryOnly],
    [{ query: false }, fragmentOnly],
    [{ fragment: true }, fragmentOnly],
    [{ query: false, fragment: true }, fragmentOnly],
    [{ param: "fb" }, { query: "fb", fragment: "fb" }],
    [
      { param: "fb", query: {}, fragment: { param: "f" } },
      { query: "fb", fragment: "f" },
    ],
    [{ query: { param: "q" } }, { query: "q", fragment: null }],
    [undefined, { query: null, fragment: null }],
    [false, { query: null, fragment: null }],
    [
      { query: false, fragment: false },
      { query: null, fragment: null },
    ],
  ])("deepLink: %j reads %j", async (deepLink, params) => {
    for (const [sign, param] of [
      ["?", params.query],
      ["#", params.fragment],
    ] as const) {
      pinScrolls = [];
      window.history.replaceState(null, "", `/${sign}${param ?? "siteping"}=${first},panel=0`);
      start({ deepLink });
      await vi.waitFor(() => expect(pin(first)).not.toBeNull());
      await idle();
      expect(pinScrolls).toEqual(param ? [first] : []);
      instance?.destroy();
      for (const el of document.querySelectorAll("siteping-widget, #siteping-markers")) el.remove();
    }
  });

  it("wins over the query's link", async () => {
    window.history.replaceState(null, "", `/?siteping=${first}#siteping=${second},panel=0`);
    start({ deepLink: true });

    await vi.waitFor(() => expect(pinScrolls).toEqual([second]));
    await idle();
    expect(pinScrolls).toEqual([second]);
  });

  it.each([true, false])(
    "follows a fragment that changes on the page (watchNavigation: %s)",
    async (watchNavigation) => {
      start({ watchNavigation });
      await vi.waitFor(() => expect(pin(first)).not.toBeNull());

      window.location.hash = `siteping=${first},panel=0`;
      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));

      window.location.hash = `siteping=${second},panel=1`;
      await vi.waitFor(() => expect(detailText()).toContain("feedback second"));
      expect(pinScrolls).toEqual([first, second]);
    },
  );

  it("follows a client-side navigation to another page's annotation, once its markers are in", async () => {
    start();
    await vi.waitFor(() => expect(pin(first)).not.toBeNull());

    window.history.pushState(null, "", `/pricing#siteping=${elsewhere},panel=0`);
    // A router's own effect often refreshes too, which supersedes the watcher's load
    void instance!.refresh();

    await vi.waitFor(() => expect(pinScrolls).toEqual([elsewhere]));
    await idle();
    expect(pinScrolls).toEqual([elsewhere]);
  });

  it("doesn't scroll again while the fragment stays the same", async () => {
    window.history.replaceState(null, "", `/#siteping=${first},panel=0`);
    start();
    await vi.waitFor(() => expect(pinScrolls).toEqual([first]));

    window.history.replaceState(null, "", `/?tab=2#siteping=${first},panel=0`);
    await instance!.refresh();
    await idle();
    expect(pinScrolls).toEqual([first]);
  });

  it("shows a closed feedback without a marker in the panel already open", async () => {
    start({ showClosedMarkers: false });
    instance!.open();
    await vi.waitFor(() => expect(shadow().querySelector(`.sp-card[data-feedback-id="${closed}"]`)).not.toBeNull());

    window.location.hash = `siteping=${closed}`;
    await vi.waitFor(() => expect(detailText()).toContain("feedback closed"));
    expect(highlights()).toHaveLength(1);
  });

  describe("once followed", () => {
    it.each([
      { hash: "#siteping=ID", left: "" },
      { hash: "#tab=a%20b&siteping=ID,panel=0&x", left: "#tab=a%20b&x" },
    ])("is removed from the URL, in place: $hash", async ({ hash, left }) => {
      const entries = window.history.length;
      window.history.replaceState({ router: 1 }, "", `/?q=a%20b${hash.replace("ID", first)}`);
      start();

      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      const { pathname, search, hash: now, href } = window.location;
      expect(pathname + search + now).toBe(`/?q=a%20b${left}`);
      expect(href.endsWith("#")).toBe(false);
      expect(window.history.state).toEqual({ router: 1 });
      expect(window.history.length).toBe(entries);
    });

    it("is removed for a closed feedback without a marker too", async () => {
      window.history.replaceState(null, "", `/#siteping=${closed}`);
      start({ showClosedMarkers: false });
      await vi.waitFor(() => expect(window.location.hash).toBe(""));
    });

    it("stays when it matches no feedback", async () => {
      window.history.replaceState(null, "", "/#siteping=nope");
      start();
      await vi.waitFor(() => expect(pin(first)).not.toBeNull());
      await idle();
      expect(window.location.hash).toBe("#siteping=nope");
    });

    it("leaves the query's link in place", async () => {
      window.history.replaceState(null, "", `/?siteping=${first}#top`);
      start({ deepLink: true });
      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      expect(window.location.search + window.location.hash).toBe(`?siteping=${first}#top`);
    });

    it.each([
      { url: "/?a=b%20c&siteping=ID,strip-param=1&d#top", left: "/?a=b%20c&d#top" },
      { url: "/?siteping=ID,panel=0,strip-param=1", left: "/" },
      { url: "/?siteping=ID,strip-param=0", left: "/?siteping=ID,strip-param=0" },
      { url: "/?siteping=ID,strip-param=other", left: "/?siteping=ID,strip-param=other" },
      { url: "/?q=1#siteping=ID,strip-param=1", left: "/?q=1" },
      { url: "/#siteping=ID,strip-param=0,panel=0", left: "/#siteping=ID,strip-param=0,panel=0" },
      { url: "/#siteping=ID,strip-param=other", left: "/" },
      // Only the link that was followed
      { url: "/?siteping=nope,strip-param=1#siteping=ID", left: "/?siteping=nope,strip-param=1" },
    ])("leaves $left of $url", async ({ url, left }) => {
      const entries = window.history.length;
      window.history.replaceState({ router: 1 }, "", url.replace("ID", first));
      start({ deepLink: true });

      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      await idle();
      expect(pinScrolls).toEqual([first]);
      expect(window.location.href).toBe(new URL(left.replace("ID", first), window.location.origin).href);
      expect(window.history.state).toEqual({ router: 1 });
      expect(window.history.length).toBe(entries);
    });

    it.each([
      ",panel=0,navigate=1,strip-param=1",
      ",panel=0,strip-param=1,navigate=1",
      ",navigate=1,panel=0,strip-param=1",
      ",navigate=1,strip-param=1,panel=0",
      ",strip-param=1,panel=0,navigate=1",
      ",strip-param=1,navigate=1,panel=0",
    ])("reads the suffixes in any order: %s", async (suffixes) => {
      window.history.replaceState(null, "", `/?siteping=${first}${suffixes}`);
      start({ deepLink: true });
      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      await idle();
      // `panel` wins over `navigate`, which would open it on desktop
      expect(panelOpen()).toBe(false);
      expect(window.location.search).toBe("");
    });

    it("strips the query's link of a closed feedback without a marker, and not of an unknown one", async () => {
      window.history.replaceState(null, "", `/?siteping=${closed},strip-param=1`);
      start({ showClosedMarkers: false, deepLink: true });
      await vi.waitFor(() => expect(window.location.search).toBe(""));
      await vi.waitFor(() => expect(detailText()).toContain("feedback closed"));
      expect(highlights()).toHaveLength(1);
      instance!.destroy();

      window.history.replaceState(null, "", "/?siteping=nope,strip-param=1");
      start({ deepLink: true });
      await idle();
      expect(window.location.search).toBe("?siteping=nope,strip-param=1");
    });

    it("follows the next fragment link after a kept one", async () => {
      start();
      await vi.waitFor(() => expect(pin(first)).not.toBeNull());
      for (const id of [first, second]) {
        window.location.hash = `siteping=${id},panel=0,strip-param=0`;
        await vi.waitFor(() => expect(pinScrolls.at(-1)).toBe(id));
        await idle();
        expect(window.location.hash).toBe(`#siteping=${id},panel=0,strip-param=0`);
      }
      expect(pinScrolls).toEqual([first, second]);
    });

    it.each([true, false])("can be followed again, once per click (watchNavigation: %s)", async (watchNavigation) => {
      start({ watchNavigation });
      await vi.waitFor(() => expect(pin(first)).not.toBeNull());

      for (const scrolls of [[first], [first, first]]) {
        window.location.hash = `siteping=${first},panel=0`;
        await vi.waitFor(() => expect(pinScrolls).toEqual(scrolls));
        await idle();
        expect(pinScrolls).toEqual(scrolls);
        expect(window.location.hash).toBe("");
      }
    });

    it("is followed again through a client-side router's pushState", async () => {
      window.history.replaceState(null, "", `/#siteping=${first},panel=0`);
      start();
      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      window.history.pushState(null, "", `/#siteping=${first},panel=0`);
      await vi.waitFor(() => expect(pinScrolls).toEqual([first, first]));
    });
  });

  describe.each(["?", "#"])("with a highlight suffix, in a %s link", (sign) => {
    it.each([
      { suffix: ",highlight=0", count: 0 },
      { suffix: ",highlight=1", count: 1 },
      { suffix: ",highlight=0,panel=1", count: 0 },
      { suffix: ",panel=1,highlight=0,strip-param=1", count: 0 },
      { suffix: ",strip-param=0,highlight=1,navigate=1", count: 1 },
    ])("$suffix leaves $count highlight(s) once the panel is open", async ({ suffix, count }) => {
      window.history.replaceState(null, "", `/${sign}siteping=${first}${suffix}`);
      start({ deepLink: true });
      await vi.waitFor(() => expect(detailText()).toContain("feedback first"));
      expect(pinScrolls).toEqual([first]);
      expect(highlights()).toHaveLength(count);
    });

    it.each([0, 1])("highlight=%i applies to a closed feedback without a marker", async (count) => {
      window.history.replaceState(null, "", `/${sign}siteping=${closed},highlight=${count}`);
      start({ showClosedMarkers: false, deepLink: true });
      await vi.waitFor(() => expect(detailText()).toContain("feedback closed"));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
      expect(highlights()).toHaveLength(count);
    });
  });

  it("highlight=0 takes over from the highlight of an earlier link", async () => {
    window.history.replaceState(null, "", `/#siteping=${first},panel=0`);
    start();
    await vi.waitFor(() => expect(highlights()).toHaveLength(1));
    window.location.hash = `siteping=${second},panel=0,highlight=0`;
    await vi.waitFor(() => expect(pinScrolls).toEqual([first, second]));
    expect(highlights()).toHaveLength(0);
  });

  describe("with navigate=1", () => {
    afterEach(() => mockMatchMedia(false));

    it("opens the detail view on desktop", async () => {
      window.history.replaceState(null, "", `/#siteping=${first},navigate=1`);
      start();

      await vi.waitFor(() => expect(detailText()).toContain("feedback first"));
      expect(pinScrolls).toEqual([first]);
    });

    it("leaves the panel closed on phones", async () => {
      mockMediaQueries(PHONE_MEDIA);
      window.history.replaceState(null, "", `/#siteping=${first},navigate=1`);
      start();

      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      await idle();
      expect(panelOpen()).toBe(false);
    });

    it.each(["open", "closed"])("hides a panel already open on phones (%s feedback)", async (status) => {
      mockMediaQueries(PHONE_MEDIA);
      const id = status === "open" ? first : closed;
      start({ showClosedMarkers: false });
      instance!.open();
      await vi.waitFor(() => expect(shadow().querySelector(`.sp-card[data-feedback-id="${id}"]`)).not.toBeNull());

      window.location.hash = `siteping=${id},navigate=1`;
      await vi.waitFor(() => expect(panelOpen()).toBe(false));
    });

    it("leaves a panel already open alone when the link says panel=0, or matches nothing", async () => {
      mockMediaQueries(PHONE_MEDIA);
      start();
      instance!.open();
      await vi.waitFor(() => expect(shadow().querySelector(".sp-card")).not.toBeNull());

      window.location.hash = `siteping=${first},panel=0,navigate=1`;
      await vi.waitFor(() => expect(pinScrolls).toEqual([first]));
      window.location.hash = "siteping=nope,navigate=1";
      await idle();
      expect(panelOpen()).toBe(true);
    });
  });

  it("stops following after destroy()", async () => {
    start();
    await vi.waitFor(() => expect(pin(first)).not.toBeNull());
    instance!.destroy();

    window.location.hash = `siteping=${first}`;
    await idle();
    expect(pinScrolls).toEqual([]);
  });
});
