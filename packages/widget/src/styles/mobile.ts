import { COMPACT_MEDIA } from "../constants.js";

/**
 * Phone, touch and accessibility-preference layer of the first-load rules:
 * the FAB, the speed dial, the identity form and the shared controls. It
 * comes last in the stylesheet so it wins over the desktop rules it adapts.
 * Four independent axes (the panel has the same ones, in
 * styles/panel-mobile.ts):
 *
 * - no fine hover (touch screens, styluses): the exact complement of the
 *   `(hover: hover) and (pointer: fine)` query every `:hover` rule sits behind,
 *   so a tap never leaves a hover look stuck, and hover-revealed affordances
 *   (speed-dial labels, bulk checkboxes) become permanent: invisible elements
 *   must never be tappable.
 * - `pointer: coarse`: 40px targets at least, and 16px form fields: iOS
 *   Safari zooms the whole page into any input under 16px on focus.
 * - `COMPACT_MEDIA` (up to 640px wide, or a touch screen up to 500px tall: a
 *   phone held sideways): the panel and the identity form become bottom
 *   sheets. Materials turn solid there: translucent sheets are hard to read
 *   on a busy page, and backdrop blur is the most expensive paint on low-end
 *   phones.
 * - reduced transparency and increased contrast: solid materials, and under
 *   increased contrast stronger separators and outlined rows. Media queries,
 *   so they follow the OS setting live.
 *
 * Surfaces that live on `document.body` (popup, annotator toolbar, markers)
 * cannot see this sheet: they adapt in JS through `viewport.ts`. The CSS
 * string below is minified at build time, like the rest of the stylesheet.
 */
export const MOBILE_CSS = /* css */ `
  :host {
    -webkit-tap-highlight-color: transparent;
  }

  .sp-scrim {
    display: none;
  }

  @media not all and (hover: hover) and (pointer: fine) {
    .sp-radial-item--open .sp-radial-label {
      opacity: 1;
      transform: translate(0, -50%);
    }
  }

  @media (pointer: coarse) {
    .sp-radial-item {
      width: 48px;
      height: 48px;
      left: 3px;
      bottom: 3px;
    }

    .sp-radial-item svg {
      width: 20px;
      height: 20px;
    }

    .sp-radial-label {
      font-size: 14px;
      padding: 8px 14px;
    }

    .sp-input {
      font-size: 16px;
    }

    .sp-btn-primary,
    .sp-btn-ghost,
    .sp-btn-danger {
      height: 44px;
    }
  }

  @media ${COMPACT_MEDIA} {
    .sp-fab--bottom-right,
    .sp-radial--bottom-right {
      right: calc(16px + env(safe-area-inset-right, 0px));
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    }

    .sp-fab--bottom-left,
    .sp-radial--bottom-left {
      left: calc(16px + env(safe-area-inset-left, 0px));
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    }

    .sp-scrim {
      display: block;
      position: fixed;
      inset: 0;
      background: var(--sp-scrim);
      opacity: 0;
      pointer-events: none;
      touch-action: none;
      transition: opacity 0.2s ease;
    }

    .sp-scrim--open {
      opacity: 1;
      pointer-events: auto;
    }

    .sp-identity-backdrop {
      align-items: flex-end;
    }

    .sp-identity-modal {
      width: 100%;
      max-width: none;
      margin-bottom: var(--sp-kb, 0px);
      padding: 22px 20px calc(20px + env(safe-area-inset-bottom, 0px));
      border-radius: 16px 16px 0 0;
      background: var(--sp-grouped);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      transform: translateY(100%);
    }

    /* Fields on the grouped sheet take the row colour, as in a system form. */
    .sp-identity-modal .sp-input {
      background: var(--sp-row);
    }

    .sp-identity-actions button {
      height: 50px;
    }

    .sp-identity-actions .sp-btn-primary {
      flex: 2;
    }
  }

  /* ---- Accessibility preferences ----
     The tokens (solid materials; under increased contrast denser fills and
     secondary-text separators and hairlines) are swapped in theme.ts. */

  /* Solid surfaces asked for: the blur would only cost paint. */
  @media (prefers-reduced-transparency: reduce) {
    * {
      -webkit-backdrop-filter: none !important;
      backdrop-filter: none !important;
    }
  }
`;
