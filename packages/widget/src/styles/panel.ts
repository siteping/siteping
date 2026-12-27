import { Z_INDEX_MAX } from "../constants.js";
import { BULK_CSS } from "./bulk.js";
import { DETAIL_CSS } from "./detail.js";
import { EXPORT_CSS } from "./export.js";
import { PANEL_MOBILE_CSS } from "./panel-mobile.js";
import { SHORTCUTS_CSS } from "./shortcuts.js";
import { SORT_CSS } from "./sort.js";
import { STATS_CSS } from "./stats.js";

/**
 * The panel's stylesheet. It ships in the lazily loaded panel chunk, not in
 * the first load, and the panel attaches it after the one of styles/base.ts,
 * which holds the tokens and the rules shared with the rest of the widget
 * (buttons, fields, the identity form). A rule belongs here when only the
 * panel renders the class.
 *
 * It takes no colours: everything reads the `--sp-*` tokens of `:host`, so a
 * live theme change repaints the panel without rewriting this sheet.
 */
export const PANEL_CSS = /* css */ `
  /* The press on the panel's own controls (see styles/base.ts). */
  :where(
    .sp-panel-close,
    .sp-filter-dropdown-btn,
    .sp-segmented__btn,
    .sp-btn-resolve,
    .sp-btn-delete,
    .sp-btn-delete-all,
    .sp-sort-btn,
    .sp-group-toggle,
    .sp-mine-toggle,
    .sp-export-btn,
    .sp-bulk-btn-resolve,
    .sp-bulk-btn-delete,
    .sp-bulk-btn-deselect,
    .sp-detail-back,
    .sp-detail-btn-resolve,
    .sp-detail-btn-reopen,
    .sp-detail-btn-delete,
    .sp-detail-btn-custom,
    .sp-detail-btn-goto,
    .sp-shortcuts-close
  ):not(:disabled):active {
    transform: scale(0.97);
  }

  /* ============================
     Panel: a floating inset sheet
     ============================ */

  .sp-panel {
    position: fixed;
    top: 12px;
    right: 12px;
    bottom: 12px;
    width: 380px;
    max-width: calc(100vw - 24px);
    border-radius: var(--sp-radius-xl);
    background: var(--sp-material);
    -webkit-backdrop-filter: var(--sp-material-blur);
    backdrop-filter: var(--sp-material-blur);
    /* A bright top edge, a faint inner rim, then the hairline and the drop. */
    box-shadow: inset 0 0.5px 0 var(--sp-edge), inset 0 0 0 0.5px var(--sp-sheen-soft), var(--sp-shadow-sheet);
    display: flex;
    flex-direction: column;
    /* clip, not hidden: a hidden box still scrolls under scrollIntoView and
       focus(), which shifted the header and the parked detail view. */
    overflow: clip;
  }

  /* The header and the filters sit on the sheet's own material: no bands. */
  .sp-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 16px 12px 8px 20px;
    position: relative;
    z-index: 2;
  }

  /* A large title, as at the top of a system list. */
  .sp-panel-title {
    font-family: var(--sp-font-display);
    font-size: 28px;
    font-weight: 700;
    line-height: 1.15;
    color: var(--sp-text);
    letter-spacing: -0.022em;
    /* A long translation shortens the title, never pushes the buttons out. */
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Close: a 30px filled circle inside a 44px target. */
  .sp-panel-close {
    position: relative;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: none;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--sp-text-secondary);
    transition: var(--sp-tr);
  }

  .sp-panel-close::before {
    content: "";
    position: absolute;
    inset: 7px;
    border-radius: 50%;
    background: var(--sp-fill);
    transition: background-color 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-panel-close:hover {
      color: var(--sp-text);
    }

    .sp-panel-close:hover::before {
      background: var(--sp-fill-strong);
    }
  }

  .sp-panel-close svg {
    position: relative;
    width: 13px;
    height: 13px;
    stroke-width: 2.6;
  }

  /* ============================
     Filters & Search
     ============================ */

  .sp-filters {
    padding: 2px 16px 10px;
    position: sticky;
    top: 0;
    z-index: 1;
  }

  .sp-search-wrap {
    position: relative;
    margin-bottom: 10px;
  }

  /* A filled field; focus adds the accent ring, not a border. */
  .sp-search {
    width: 100%;
    height: 36px;
    padding: 0 12px 0 34px;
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

  .sp-search::placeholder {
    color: var(--sp-text-secondary);
  }

  .sp-search:focus {
    box-shadow: var(--sp-ring);
  }

  .sp-search-icon {
    position: absolute;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--sp-text-secondary);
    width: 16px;
    height: 16px;
  }

  /* ============================
     Filter bar (type dropdown + status segmented)
     ============================ */

  .sp-filter-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    flex-wrap: wrap;
  }

  /* ============================
     Type filter dropdown
     ============================ */

  .sp-filter-dropdown {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
  }

  /* Type menu trigger: a borderless fill capsule, tinted once it filters. */
  .sp-filter-dropdown-btn {
    --sp-chip-color: var(--sp-text-secondary);

    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border-radius: var(--sp-radius-full);
    border: none;
    background: var(--sp-fill);
    color: var(--sp-text);
    font-family: var(--sp-font);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: var(--sp-tr);
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-filter-dropdown-btn:hover {
      background: var(--sp-fill-strong);
    }
  }

  .sp-filter-dropdown-btn[aria-expanded="true"] {
    background: var(--sp-fill-strong);
  }

  .sp-filter-dropdown-btn--filtered,
  .sp-filter-dropdown-btn--filtered[aria-expanded="true"] {
    background: color-mix(in srgb, var(--sp-chip-color) 14%, transparent);
  }

  .sp-filter-dropdown-btn__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    color: var(--sp-chip-color);
  }

  .sp-filter-dropdown-btn__icon svg {
    width: 14px;
    height: 14px;
  }

  .sp-filter-dropdown-btn__label {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  .sp-filter-dropdown-btn__prefix {
    color: var(--sp-text-secondary);
    font-weight: 500;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .sp-filter-dropdown-btn__value {
    color: var(--sp-text);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* The chosen type in its own colour, pushed toward the text to read on its tint. */
  .sp-filter-dropdown-btn--filtered .sp-filter-dropdown-btn__value {
    color: color-mix(in srgb, var(--sp-chip-color) var(--sp-ink-pct), var(--sp-ink-mix));
  }

  .sp-filter-dropdown-btn__chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    color: var(--sp-text-secondary);
    transition: transform 0.2s var(--sp-ease-out);
  }

  .sp-filter-dropdown-btn__chevron svg {
    width: 12px;
    height: 12px;
  }

  .sp-filter-dropdown-btn[aria-expanded="true"] .sp-filter-dropdown-btn__chevron {
    transform: rotate(180deg);
  }

  /* Menus: thick material, rounded, rows highlight with a fill. */
  .sp-filter-dropdown-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    min-width: 180px;
    padding: 6px;
    border-radius: var(--sp-radius-lg);
    background: var(--sp-material-thick);
    -webkit-backdrop-filter: var(--sp-material-blur);
    backdrop-filter: var(--sp-material-blur);
    box-shadow: inset 0 0.5px 0 var(--sp-edge), var(--sp-shadow-float);
    z-index: 10;
    transform-origin: top left;
    animation: sp-menu-in 0.15s var(--sp-ease-out) backwards;
  }

  /* Every dropdown grows out of its trigger, above it (origin set per menu). */
  @keyframes sp-menu-in {
    from { opacity: 0; transform: scale(0.96); }
  }

  .sp-filter-dropdown-option {
    --sp-chip-color: var(--sp-text-secondary);

    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 34px;
    padding: 7px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--sp-text);
    font-family: var(--sp-font);
    font-size: 13px;
    font-weight: 400;
    letter-spacing: -0.005em;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.12s ease, color 0.12s ease;
  }

  .sp-filter-dropdown-option__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 6px;
    background: color-mix(in srgb, var(--sp-chip-color) 14%, transparent);
    color: var(--sp-chip-color);
  }

  .sp-filter-dropdown-option__icon svg {
    width: 13px;
    height: 13px;
  }

  .sp-filter-dropdown-option__label {
    flex: 1;
    min-width: 0;
  }

  .sp-filter-dropdown-option__check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    color: var(--sp-accent-ink);
  }

  .sp-filter-dropdown-option__check svg {
    width: 13px;
    height: 13px;
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-filter-dropdown-option:hover {
      background: var(--sp-fill);
    }
  }

  /* The chosen row keeps the text colour: the check marks it. */
  .sp-filter-dropdown-option--active {
    font-weight: 600;
  }

  /* ============================
     Status segmented control
     ============================ */

  /* A grey track and a raised thumb; the status icons keep their colour. */
  .sp-segmented {
    display: inline-flex;
    align-items: stretch;
    padding: 2px;
    border-radius: 9px;
    background: var(--sp-fill);
    flex-shrink: 0;
  }

  .sp-segmented__btn {
    --sp-chip-color: var(--sp-text-tertiary);

    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--sp-text);
    font-family: var(--sp-font);
    font-size: 13px;
    font-weight: 500;
    letter-spacing: -0.01em;
    cursor: pointer;
    white-space: nowrap;
    transition: var(--sp-tr);
  }

  .sp-segmented__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 13px;
    height: 13px;
    flex-shrink: 0;
    color: var(--sp-chip-color);
  }

  .sp-segmented__icon svg {
    width: 13px;
    height: 13px;
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-segmented__btn:not(.sp-segmented__btn--active):hover {
      background: var(--sp-sheen);
    }
  }

  .sp-segmented__btn--active {
    background: var(--sp-thumb);
    font-weight: 600;
    box-shadow: var(--sp-shadow-thumb);
  }

  /* ============================
     Feedback Cards
     ============================ */

  /* Inset grouped list: solid rows on the material. The top edge fades so
     rows slide under the filters instead of being cut. */
  .sp-list {
    flex: 1;
    overflow-y: auto;
    padding: 8px 16px 16px;
    -webkit-mask-image: linear-gradient(to bottom, transparent, #000 8px);
    mask-image: linear-gradient(to bottom, transparent, #000 8px);
  }

  .sp-list::-webkit-scrollbar {
    width: 6px;
  }

  .sp-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .sp-list::-webkit-scrollbar-thumb {
    background: var(--sp-fill-strong);
    border-radius: var(--sp-radius-full);
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-list::-webkit-scrollbar-thumb:hover {
      background: var(--sp-text-tertiary);
    }
  }

  .sp-card {
    position: relative;
    display: flex;
    padding: 12px 14px 12px 12px;
    margin-bottom: 8px;
    cursor: pointer;
    border-radius: var(--sp-radius-lg);
    background: var(--sp-row);
    box-shadow: var(--sp-shadow-row);
    transition: var(--sp-tr);
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-card:hover {
      background: var(--sp-row-hover);
      box-shadow: var(--sp-shadow-row-hover);
    }
  }

  .sp-card:active {
    transform: scale(0.985);
  }

  /* The type as a dot beside the number, not a bar down the row. */
  .sp-card-bar {
    align-self: flex-start;
    width: 8px;
    height: 8px;
    margin: 6px 10px 0 2px;
    border-radius: 50%;
    flex-shrink: 0;
    /* Edit mode hides it under the round check (panel-bulk.ts). */
    transition: opacity 0.15s ease;
  }

  .sp-card-body {
    flex: 1;
    min-width: 0;
  }

  /* Long translated statuses (ru, fr, de) wrap the row, never a badge. */
  .sp-card-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin-bottom: 4px;
  }

  .sp-card-number {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--sp-text);
    font-variant-numeric: tabular-nums;
  }

  /* Tinted capsules. panel.ts paints each badge inline (colour and pastel
     background per type and status): the tint is drawn from that colour,
     hence !important over the inline background, and the text is the colour
     pushed toward the text so it reads on the tint. */
  .sp-badge {
    white-space: nowrap;
    padding: 2px 8px;
    border-radius: var(--sp-radius-full);
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    letter-spacing: 0.01em;
    background: color-mix(in srgb, currentColor 13%, transparent) !important;
    -webkit-text-fill-color: color-mix(in srgb, currentColor var(--sp-ink-pct-badge), var(--sp-ink-mix));
  }

  .sp-card-date {
    font-size: 12px;
    color: var(--sp-text-tertiary);
    margin-left: auto;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .sp-lost {
    font-size: 12px;
    color: var(--sp-text-tertiary);
    margin-top: 4px;
  }

  .sp-card-message {
    font-size: 14px;
    line-height: 1.43;
    letter-spacing: -0.006em;
    color: var(--sp-text);
    /* URLs and long compounds break instead of running out of the card. */
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .sp-card-message--expanded {
    -webkit-line-clamp: unset;
  }

  .sp-card-expand {
    font-size: 13px;
    font-weight: 500;
    color: var(--sp-accent-ink);
    cursor: pointer;
    background: none;
    border: none;
    padding: 4px 0;
    font-family: var(--sp-font);
    transition: opacity 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-card-expand:hover {
      opacity: 0.8;
    }
  }

  /* Card actions: tinted text buttons, aligned on the row's right edge. */
  .sp-card-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    margin-top: 6px;
    margin-right: -6px;
  }

  .sp-btn-resolve,
  .sp-btn-delete {
    height: 30px;
    padding: 0 10px;
    border-radius: 8px;
    border: none;
    background: transparent;
    font-family: var(--sp-font);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 5px;
    transition: var(--sp-tr);
  }

  .sp-btn-resolve svg,
  .sp-btn-delete svg {
    width: 14px;
    height: 14px;
  }

  /* Inks, not the raw status colours: they read 4.5:1 on the row and on
     their own hover tint. Reopening (a resolved card) is an accent action. */
  .sp-btn-resolve {
    color: var(--sp-ink-green);
  }

  .sp-card--resolved .sp-btn-resolve {
    color: var(--sp-accent-ink);
  }

  .sp-btn-delete {
    color: var(--sp-ink-red);
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-btn-resolve:hover {
      background: color-mix(in srgb, var(--sp-status-open) 10%, transparent);
    }

    .sp-card--resolved .sp-btn-resolve:hover {
      background: color-mix(in srgb, var(--sp-accent) 10%, transparent);
    }

    .sp-btn-delete:hover {
      background: color-mix(in srgb, var(--sp-type-bug) 10%, transparent);
    }
  }

  .sp-btn-resolve:disabled,
  .sp-btn-delete:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    pointer-events: none;
  }

  .sp-spinner--sm {
    width: 14px;
    height: 14px;
  }

  /* ---- Delete All (header) ---- */

  .sp-panel-header-right {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 2px;
  }

  /* Bar buttons are icons, as in a system toolbar: a translated label
     ("Tout supprimer", "Alle löschen") pushed Close out of the sheet. The
     label stays in the button, visually hidden, as its accessible name. */
  .sp-btn-delete-all {
    width: 32px;
    height: 32px;
    padding: 0;
    justify-content: center;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: var(--sp-ink-red);
    font-family: var(--sp-font);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    display: flex;
    align-items: center;
    transition: var(--sp-tr);
  }

  .sp-btn-delete-all svg {
    width: 17px;
    height: 17px;
  }

  .sp-btn-delete-all span,
  .sp-export-btn span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-btn-delete-all:hover {
      background: color-mix(in srgb, var(--sp-type-bug) 10%, transparent);
    }
  }

  .sp-btn-delete-all:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    pointer-events: none;
  }

  /* ---- Confirm Dialog ---- */

  /* ---- Confirm Dialog: a centred alert ---- */

  /* A plain dim: the sheet's own material carries the blur. */
  .sp-confirm-backdrop {
    position: fixed;
    inset: 0;
    background: var(--sp-backdrop);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: ${Z_INDEX_MAX};
    opacity: 0;
    transition: opacity 0.2s ease;
  }

  .sp-confirm-dialog {
    width: min(300px, calc(100vw - 32px));
    padding: 22px 16px 16px;
    text-align: center;
    transform: translateY(8px) scale(0.97);
    transition: transform 0.2s var(--sp-ease-out);
  }

  .sp-confirm-title {
    font-size: 17px;
    font-weight: 600;
    color: var(--sp-text);
    letter-spacing: -0.022em;
    margin-bottom: 4px;
  }

  .sp-confirm-message {
    font-size: 13px;
    color: var(--sp-text-secondary);
    line-height: 1.4;
    margin-bottom: 18px;
  }

  /* Both choices share the width, as in a system alert. */
  .sp-confirm-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  /* Closed cards stay legible: secondary text and a soft strike, not a fade. */
  .sp-card--resolved .sp-card-number,
  .sp-card--resolved .sp-card-message {
    color: var(--sp-text-secondary);
  }

  .sp-card--resolved .sp-card-message {
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--sp-text-secondary) 60%, transparent);
  }

  /* ============================
     Loading State
     ============================ */

  .sp-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 56px 24px;
  }

  /* ============================
     Empty State
     ============================ */

  .sp-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 56px 24px;
    color: var(--sp-text-secondary);
    text-align: center;
    gap: 8px;
  }

  .sp-empty-text {
    font-size: 15px;
    font-weight: 500;
    letter-spacing: -0.01em;
  }

  /* ============================
     Load More: one more row of the list
     ============================ */

  .sp-load-more-wrap {
    display: flex;
    justify-content: center;
    padding: 4px 0 0;
  }

  .sp-btn-ghost.sp-btn-load-more {
    width: 100%;
    height: 44px;
    border-radius: var(--sp-radius-lg);
    background: var(--sp-row);
    color: var(--sp-accent-ink);
    box-shadow: var(--sp-shadow-row);
  }

  @media (hover: hover) and (pointer: fine) {
    .sp-btn-ghost.sp-btn-load-more:hover {
      background: var(--sp-row-hover);
    }
  }

  /* ============================
     Forced Colors / High Contrast
     ============================ */

  @media (forced-colors: active) {
    .sp-filter-dropdown-btn,
    .sp-segmented,
    .sp-segmented__btn,
    .sp-card,
    .sp-panel-close,
    .sp-search,
    .sp-btn-resolve,
    .sp-btn-delete,
    .sp-btn-delete-all,
    .sp-card-expand,
    .sp-confirm-dialog {
      border: 2px solid ButtonText !important;
      background: Canvas !important;
      color: ButtonText !important;
    }

    .sp-segmented__btn--active {
      background: Highlight !important;
      color: HighlightText !important;
    }

    .sp-filter-dropdown-menu {
      border: 2px solid ButtonText !important;
      background: Canvas !important;
    }

    .sp-filter-dropdown-option--active {
      background: Highlight !important;
      color: HighlightText !important;
    }

    .sp-filter-dropdown-btn:focus-visible,
    .sp-segmented__btn:focus-visible,
    .sp-filter-dropdown-option:focus-visible,
    .sp-panel-close:focus-visible,
    .sp-btn-resolve:focus-visible,
    .sp-btn-delete:focus-visible,
    .sp-btn-delete-all:focus-visible,
    .sp-card-expand:focus-visible,
    .sp-search:focus-visible {
      outline: 3px solid Highlight !important;
    }

    .sp-panel {
      border: 2px solid ButtonText !important;
    }

    .sp-card-bar {
      background: ButtonText !important;
    }
  }

  /* ---- Marker click: the card it points to lights up once ---- */

  @keyframes sp-flash-bg {
    from { background-color: var(--sp-accent-light); }
  }

  .sp-anim-flash {
    animation: sp-flash-bg 0.6s var(--sp-ease-out);
  }

  /* ---- Panel: drawer curve in, a faster ease-out on the way out ---- */

  .sp-panel {
    transform: translateX(110%);
    transition: transform 0.2s var(--sp-ease-out);
  }

  .sp-panel.sp-panel--open {
    transform: translateX(0);
    transition: transform 0.3s var(--sp-ease-drawer);
  }

  /* ---- Loading spinner ---- */

  @keyframes sp-spin {
    to { transform: rotate(360deg); }
  }

  /* A neutral system spinner: grey track, secondary-text head. */
  .sp-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid var(--sp-fill-strong);
    border-top-color: var(--sp-text-secondary);
    border-radius: 50%;
    animation: sp-spin 0.6s linear infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    /* A frozen spinner reads as a hang: it keeps turning, slowly. */
    .sp-spinner {
      animation-duration: 1.2s !important;
      animation-iteration-count: infinite !important;
    }
  }

  ${STATS_CSS}
  ${SORT_CSS}
  ${BULK_CSS}
  ${EXPORT_CSS}
  ${SHORTCUTS_CSS}
  ${DETAIL_CSS}
  ${PANEL_MOBILE_CSS}
`;
