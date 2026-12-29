import { gitVersion, type Version } from "../../git-version.ts";

/** Filled in by `vite.config.ts`: the version a build was made from, null in development. */
declare const __BUILD_INFO__: Version | null;

/**
 * Returns the full build information for the currently running server.
 * Includes the commit hash, version number, uncommitted changes,
 * and whether it is running from a build or in development.
 */
export async function fullBuildInfo() {
  return __BUILD_INFO__
    ? { ...__BUILD_INFO__, runs: "build" }
    : { ...(await gitVersion()), runs: "development" }
}

/**
 * Returns the running version of the server, including the commit hash,
 * uncommitted changes, and whether it is running from a build or in development.
 *
 * Use {@link fullBuildInfo} to get the complete build information.
 */
export async function runningVersion() {
  const { commit, uncommittedChanges, runs } = await fullBuildInfo();
  return { commit, uncommittedChanges, runs };
}
