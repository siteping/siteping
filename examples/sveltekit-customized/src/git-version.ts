import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** What is running. Null where it can't be told, such as without git. */
export type Version = {
  commit: string | null;
  version: string | null;
  date: string | null;
  uncommittedChanges: boolean | null;
};

const run = promisify(execFile);
const git = (...args: string[]) =>
  run("git", args).then(
    ({ stdout }) => stdout.trim(),
    () => null,
  );

/** Get the current version of the repository, including commit, version, date, and uncommitted changes */
export async function gitVersion(): Promise<Version> {
  // GIT_COMMIT is for builds without the repository, such as in a Docker image.
  if (process.env.GIT_COMMIT || process.env.GIT_VERSION || process.env.GIT_DATE) {
    return {
      commit: process.env.GIT_COMMIT || null,
      version: process.env.GIT_VERSION || null,
      date: process.env.GIT_DATE || null,
      uncommittedChanges: null,
    };
  }

  const [commit, version, date, changes] = await Promise.all([
    git("rev-parse", "HEAD"),
    git('describe', '--tags', '--always', '--dirty'),
    git('show', '-s', '--format=%cI', 'HEAD'),
    git("status", "--porcelain"),
  ]);

  return {
    commit: commit || null,
    version: version || null,
    date: date || null,
    uncommittedChanges: changes === null ? null : changes !== "",
  };
}
