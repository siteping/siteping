import { Z_INDEX_MAX } from "../constants.js";
import { ANIMATION_CSS } from "./animations.js";
import { MOBILE_CSS } from "./mobile.js";
import { cssVariables, type ThemeColors } from "./theme.js";

/**
 * Build the Shadow DOM stylesheet of the first load: the tokens, the shared
 * controls, the FAB, its speed dial and the identity form. The panel brings its
 * own with its lazy chunk (`PANEL_CSS`, styles/panel.ts).
 *
 * Design: native, after Apple's system UI. The panel is a floating sheet of
 * thick translucent material, lists are inset grouped rows, and controls are
 * the system ones: filled search field, segmented control, tinted capsules,
 * filled buttons. Surfaces read the `--sp-*` tokens of styles/theme.ts.
 *
 * Principles:
 * - :host uses `all: initial` to block inherited styles
 * - All classes prefixed with sp- (defense in depth)
 * - CSS custom properties for theming, resolved per scheme in JS (no
 *   light-dark(), which browsers before 2024 drop)
 * - No external fonts: the system face (San Francisco on Apple, Inter if available)
 * - :focus-visible on all interactive elements
 * - prefers-reduced-motion support
 */
export function buildStyles(colors: ThemeColors): string {
  const dark = colors.scheme === "dark";
  return /* css */ `
    :host {
      all: initial;
      position: fixed;
      z-index: ${Z_INDEX_MAX};
      font-family: var(--sp-font);
      font-size: 14px;
      line-height: 1.5;
      color: var(--sp-text);
      /* Match native sub-controls (autofill, scrollbars, etc.) to the resolved theme */
      color-scheme: ${colors.scheme};
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      ${cssVariables(colors)}

      /* Motion tokens (Emil Kowalski's curves): enter and answer the user with
         ease-out, move across the screen with ease-in-out, slide panels with
         the drawer curve. styles/animations.ts holds the shared rules. */
      --sp-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --sp-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
      --sp-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
      /* The one transition of controls: colours ease, the press answers fast. */
      --sp-tr: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease, transform 0.16s var(--sp-ease-out);

      /* Neutral dims behind the confirm and shortcuts dialogs, the identity
         form, and (phones) the bottom sheets and the speed dial. */
      --sp-backdrop: ${dark ? "rgba(0, 0, 0, 0.45)" : "rgba(0, 0, 0, 0.2)"};
      --sp-identity-overlay: ${dark ? "rgba(0, 0, 0, 0.5)" : "rgba(0, 0, 0, 0.2)"};
      --sp-scrim: ${dark ? "rgba(0, 0, 0, 0.55)" : "rgba(0, 0, 0, 0.24)"};
    }

    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    /* ============================
       Focus visible (accessibility)
       ============================ */

    :focus-visible {
      outline: 2px solid var(--sp-accent);
      outline-offset: 2px;
      /* Double-ring against any background colour: the bg-coloured halo
         separates the accent ring from busy host-page surfaces. */
      box-shadow: 0 0 0 4px var(--sp-bg);
    }

    /* ============================
       Touch and press (every control)
       ============================ */

    /* No double-tap delay, no text selection on a long press: controls answer
       the finger like native ones. Content stays selectable. */
    button,
    [role="button"],
    [role="tab"],
    [role="menuitem"],
    [role="option"] {
      touch-action: manipulation;
      -webkit-user-select: none;
      user-select: none;
    }

    /* The press is felt on pointer-down, at once (zero specificity: a control
       that positions itself with transform keeps it). */
    :where(
      .sp-btn-danger,
      .sp-btn-primary,
      .sp-btn-ghost
    ):not(:disabled):active {
      transform: scale(0.97);
    }

    /* ============================
       FAB (Floating Action Button)
       ============================ */

    /* Flat accent, a top sheen and a coloured drop shadow, like a system button. */
    .sp-fab {
      position: fixed;
      width: 54px;
      height: 54px;
      border-radius: var(--sp-radius-full);
      background: var(--sp-accent);
      color: #fff;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.22),
        0 8px 24px color-mix(in srgb, var(--sp-accent) 36%, transparent),
        0 2px 6px rgba(0, 0, 0, 0.12);
      transition:
        transform 0.16s var(--sp-ease-out),
        opacity 0.2s ease,
        box-shadow 0.2s ease;
      outline: none;
      touch-action: manipulation;
      -webkit-user-select: none;
      user-select: none;
    }

    .sp-fab:focus-visible {
      outline: 2px solid var(--sp-accent);
      outline-offset: 3px;
    }

    @media (hover: hover) and (pointer: fine) {
      .sp-fab:hover {
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.22),
          0 12px 32px color-mix(in srgb, var(--sp-accent) 46%, transparent),
          0 3px 8px rgba(0, 0, 0, 0.14);
      }
    }

    .sp-fab:active {
      transform: scale(0.97);
    }

    /* The open sheet covers the button: it steps back instead of glowing
       through the material. */
    div:has(> .sp-fab):has(~ .sp-panel.sp-panel--open) > .sp-fab {
      opacity: 0;
      transform: scale(0.9);
      pointer-events: none;
    }

    .sp-fab--bottom-right {
      bottom: 24px;
      right: 24px;
    }

    .sp-fab--bottom-left {
      bottom: 24px;
      left: 24px;
    }

    .sp-fab svg {
      width: 23px;
      height: 23px;
      fill: currentColor;
    }

    /* ---- FAB Badge ---- */

    .sp-fab-badge {
      position: absolute;
      top: -3px;
      right: -3px;
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: var(--sp-radius-full);
      background: var(--sp-danger);
      color: #fff;
      font: 600 11px/1 var(--sp-font);
      display: flex;
      align-items: center;
      justify-content: center;
      /* Cut out of the button by a ring of the page-facing background. */
      border: 2px solid var(--sp-bg);
      pointer-events: none;
    }

    /* ---- Submission outcome toast: a material capsule ---- */

    .sp-toast {
      position: fixed;
      left: 50%;
      bottom: 96px;
      transform: translateX(-50%);
      max-width: min(360px, calc(100vw - 32px));
      padding: 11px 18px;
      border-radius: 20px;
      background: var(--sp-material-thick);
      -webkit-backdrop-filter: var(--sp-material-blur);
      backdrop-filter: var(--sp-material-blur);
      color: var(--sp-text);
      font: 500 14px/1.35 var(--sp-font);
      letter-spacing: -0.01em;
      box-shadow: inset 0 0.5px 0 var(--sp-edge), var(--sp-shadow-float);
      cursor: pointer;
      animation: sp-toast-in 0.2s var(--sp-ease-out);
      transition: opacity 0.15s ease;
    }

    .sp-toast--leaving {
      opacity: 0;
    }

    .sp-toast[hidden] {
      display: none;
    }

    /* A failure carries a red dot before its text. */
    .sp-toast--error::before {
      content: "";
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 8px;
      border-radius: 50%;
      background: var(--sp-type-bug);
      vertical-align: 1px;
    }

    @keyframes sp-toast-in {
      from { opacity: 0; transform: translate(-50%, 8px); }
    }

    /* ============================
       Radial Menu
       ============================ */

    .sp-radial {
      position: fixed;
      pointer-events: none;
      width: 54px;
      height: 54px;
    }

    .sp-radial--bottom-right {
      bottom: 24px;
      right: 24px;
    }

    .sp-radial--bottom-left {
      bottom: 24px;
      left: 24px;
    }

    /* Material buttons and labels: the bright top edge catches the light. */
    .sp-radial-item {
      position: absolute;
      left: 5px;
      bottom: 5px;
      width: 44px;
      height: 44px;
      border-radius: var(--sp-radius-full);
      background: var(--sp-material-thick);
      -webkit-backdrop-filter: var(--sp-material-blur);
      backdrop-filter: var(--sp-material-blur);
      color: var(--sp-text);
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: inset 0 0.5px 0 var(--sp-edge), var(--sp-shadow-float);
      font-size: 12px;
      font-weight: 600;
    }

    .sp-radial-item:focus-visible {
      background: var(--sp-row);
      color: var(--sp-accent-ink);
      box-shadow: var(--sp-shadow-float), var(--sp-ring);
      outline: none;
    }

    @media (hover: hover) and (pointer: fine) {
      .sp-radial-item:hover {
        background: var(--sp-row);
        color: var(--sp-accent-ink);
      }
    }

    .sp-radial-item svg {
      width: 19px;
      height: 19px;
      flex-shrink: 0;
      stroke: currentColor;
      fill: none;
    }

    .sp-radial-label {
      position: absolute;
      top: 50%;
      white-space: nowrap;
      font-size: 13px;
      font-weight: 500;
      letter-spacing: -0.01em;
      color: var(--sp-text);
      pointer-events: none;
      opacity: 0;
      padding: 6px 12px;
      border-radius: var(--sp-radius-full);
      background: var(--sp-material-thick);
      -webkit-backdrop-filter: var(--sp-material-blur);
      backdrop-filter: var(--sp-material-blur);
      box-shadow: inset 0 0.5px 0 var(--sp-edge), var(--sp-shadow-float);
      transform: translate(4px, -50%);
      transition:
        opacity 0.18s ease,
        transform 0.2s var(--sp-ease-out);
    }

    .sp-radial--bottom-right .sp-radial-label {
      right: calc(100% + 12px);
    }

    .sp-radial--bottom-left .sp-radial-label {
      left: calc(100% + 12px);
      transform: translate(-4px, -50%);
    }

    .sp-radial-item:focus-visible .sp-radial-label {
      opacity: 1;
      transform: translate(0, -50%);
    }

    @media (hover: hover) and (pointer: fine) {
      .sp-radial-item:hover .sp-radial-label {
        opacity: 1;
        transform: translate(0, -50%);
      }
    }

    /* ============================
       Identity Form
       ============================ */

    .sp-identity-backdrop {
      position: fixed;
      inset: 0;
      background: var(--sp-identity-overlay);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: ${Z_INDEX_MAX};
      opacity: 0;
      transition: opacity 0.2s ease;
    }

    /* Material, radius and depth are shared with the confirm dialog. */
    .sp-confirm-dialog,
    .sp-identity-modal {
      border-radius: var(--sp-radius-xl);
      background: var(--sp-material-thick);
      -webkit-backdrop-filter: var(--sp-material-blur);
      backdrop-filter: var(--sp-material-blur);
      box-shadow: inset 0 0.5px 0 var(--sp-edge), var(--sp-shadow-sheet);
    }

    .sp-identity-modal {
      width: 340px;
      max-width: calc(100vw - 32px);
      padding: 24px 20px 18px;
      color: var(--sp-text);
      transform: translateY(12px) scale(0.97);
      transition: transform 0.2s var(--sp-ease-out);
    }

    .sp-identity--open {
      opacity: 1;
    }

    .sp-identity--open .sp-identity-modal {
      transform: none;
    }

    .sp-confirm-actions > button,
    .sp-identity-actions > button {
      flex: 1 1 0;
      height: 44px;
    }

    .sp-identity-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      margin-top: 20px;
    }

    .sp-identity-title {
      font-family: var(--sp-font-display);
      font-size: 20px;
      font-weight: 700;
      color: var(--sp-text);
      letter-spacing: -0.022em;
    }

    /* Filled fields: focus lifts them to the row colour inside the accent ring. */
    .sp-input {
      width: 100%;
      height: 40px;
      padding: 0 12px;
      border-radius: var(--sp-radius);
      border: none;
      background: var(--sp-fill);
      color: var(--sp-text);
      font-family: var(--sp-font);
      font-size: 15px;
      letter-spacing: -0.01em;
      outline: none;
      transition: var(--sp-tr);
    }

    .sp-input::placeholder {
      color: var(--sp-text-secondary);
    }

    .sp-input:focus {
      background: var(--sp-row);
      box-shadow: var(--sp-ring);
    }

    .sp-input-label {
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.02em;
      color: var(--sp-text-secondary);
      margin: 0 0 6px 4px;
      display: block;
    }

    /* ============================
       Buttons: filled, flat, rounded rectangles
       ============================ */

    .sp-btn-primary,
    .sp-btn-ghost,
    .sp-btn-danger {
      height: 40px;
      padding: 0 18px;
      border-radius: 12px;
      border: none;
      color: #fff;
      font-family: var(--sp-font);
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
      cursor: pointer;
      transition: var(--sp-tr);
    }

    .sp-btn-primary {
      background: var(--sp-accent);
    }

    /* Secondary: a grey fill, the text colour. */
    .sp-btn-ghost {
      background: var(--sp-fill);
      color: var(--sp-text);
      font-weight: 500;
    }

    /* White reads 4.5:1 or more on the system red of either scheme. */
    .sp-btn-danger {
      background: var(--sp-danger);
    }

    @media (hover: hover) and (pointer: fine) {
      .sp-btn-primary:hover {
        background: var(--sp-accent-dark);
      }

      .sp-btn-ghost:hover {
        background: var(--sp-fill-strong);
      }

      .sp-btn-danger:hover {
        background: var(--sp-danger-press);
      }
    }

    .sp-btn-primary:disabled {
      opacity: 0.4;
      cursor: not-allowed;
      transform: none;
    }

    /* ============================
       Forced Colors / High Contrast
       ============================ */

    @media (forced-colors: active) {
      .sp-fab,
      .sp-radial-item,
      .sp-btn-primary,
      .sp-btn-ghost,
      .sp-btn-danger,
      .sp-input {
        border: 2px solid ButtonText !important;
        background: Canvas !important;
        color: ButtonText !important;
      }

      .sp-fab:focus-visible,
      .sp-radial-item:focus-visible,
      .sp-btn-primary:focus-visible,
      .sp-btn-ghost:focus-visible,
      .sp-btn-danger:focus-visible,
      .sp-input:focus-visible {
        outline: 3px solid Highlight !important;
      }

      .sp-fab-badge {
        border: 2px solid ButtonText !important;
        background: Canvas !important;
        color: ButtonText !important;
      }
    }

    ${ANIMATION_CSS}
    ${MOBILE_CSS}
  `;
}
