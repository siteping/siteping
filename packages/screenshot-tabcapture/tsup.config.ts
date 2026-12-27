import { defineConfig } from "tsup";
import { sitepingLibrary } from "../../tsup.preset.js";

// Minified like the widget, which loads this package in the visitor's browser.
export default defineConfig(sitepingLibrary({ platform: "browser", minify: true }));
