import { fullBuildInfo } from "#lib/server/version.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({ build: await fullBuildInfo() });
