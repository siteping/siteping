import adapter from "@sveltejs/adapter-auto";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { gitVersion } from "./src/git-version.ts";

export default defineConfig(async ({ command }) => ({
  plugins: [sveltekit({ adapter: adapter() })],
  // Stored in the build. Read by src/lib/server/version.ts.
  define: { __BUILD_INFO__: JSON.stringify(command === "build" ? await gitVersion() : null) },
}));
