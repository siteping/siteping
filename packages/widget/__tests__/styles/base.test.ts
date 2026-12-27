import { describe, expect, it } from "vitest";
import { buildStyles } from "../../src/styles/base.js";
import { PANEL_CSS } from "../../src/styles/panel.js";
import { buildThemeColors } from "../../src/styles/theme.js";

describe("buildStyles", () => {
  // Regression for #157: interactive states (`.sp-input:focus`, `.sp-search:focus`,
  // `.sp-card:hover`) hardcoded `background: #fff` while the text color stayed
  // `var(--sp-text)`. In the dark palette that token is near-white (#f1f5f9), so a
  // focused/hovered surface became white-on-white and unreadable while typing.
  it("never hardcodes a white background — interactive surfaces stay theme-aware", () => {
    for (const theme of ["light", "dark"] as const) {
      const css = buildStyles(buildThemeColors("#0066ff", theme)) + PANEL_CSS;
      // `#fff` (background) is forbidden; `#ffffff` (the light `--sp-bg` token value)
      // and `color: #fff` (white text on accent surfaces) remain legitimate.
      expect(css).not.toMatch(/background:\s*#fff\b/i);
    }
  });

  it("makes focus/hover surfaces follow the resolved theme via surface tokens", () => {
    const dark = buildStyles(buildThemeColors("#0066ff", "dark")) + PANEL_CSS;
    for (const [block, token] of [
      [".sp-input:focus", "--sp-row"],
      [".sp-search", "--sp-fill"],
      [".sp-card:hover", "--sp-row-hover"],
    ] as const) {
      const rule = dark.slice(dark.indexOf(`${block} {`), dark.indexOf("}", dark.indexOf(`${block} {`)));
      expect(rule, `${block} should set a theme-aware background`).toContain(`background: var(${token})`);
    }
  });

  it("declares a theme-aware color-scheme on the host so native sub-controls match", () => {
    expect(buildStyles(buildThemeColors("#0066ff", "dark"))).toContain("color-scheme: dark");
    expect(buildStyles(buildThemeColors("#0066ff", "light"))).toContain("color-scheme: light");
  });

  // The phone layer overrides desktop rules of equal specificity, so it only
  // works while it comes last — e.g. the sheet's translateY must beat the
  // drawer's translateX from the animation layer.
  it("appends the phone layer after the desktop rules it overrides", () => {
    expect(PANEL_CSS.lastIndexOf("transform: translateY(105%)")).toBeGreaterThan(
      PANEL_CSS.lastIndexOf("transform: translateX(110%)"),
    );
    expect(PANEL_CSS.indexOf("@media (max-width: 640px)")).toBeGreaterThan(
      PANEL_CSS.lastIndexOf(".sp-detail-btn-goto"),
    );
    const css = buildStyles(buildThemeColors());
    expect(css.indexOf("@media (max-width: 640px)")).toBeGreaterThan(css.lastIndexOf(".sp-btn-ghost:hover"));
  });

  // The first load carries `buildStyles`, the lazy panel chunk `PANEL_CSS`: a
  // panel rule left in the former is downloaded by visitors who never open it.
  it("leaves the panel's rules to the panel's own stylesheet", () => {
    const classes = (css: string) =>
      new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(sp-[\w-]+)/g)].map(([, name]) => name));
    const base = classes(buildStyles(buildThemeColors()));
    const shared = [...classes(PANEL_CSS)].filter((name) => base.has(name));
    // Hooks of the shared controls, and the open panel the FAB steps back from.
    expect(shared.sort()).toEqual([
      "sp-btn-ghost",
      "sp-btn-primary",
      "sp-confirm-actions",
      "sp-confirm-dialog",
      "sp-input",
      "sp-panel",
      "sp-panel--open",
    ]);
  });

  it("dims the page behind phone sheets with a theme-aware scrim", () => {
    expect(buildStyles(buildThemeColors("#0066ff", "light"))).toContain("--sp-scrim: rgba(0, 0, 0, 0.24)");
    expect(buildStyles(buildThemeColors("#0066ff", "dark"))).toContain("--sp-scrim: rgba(0, 0, 0, 0.55)");
  });
});
