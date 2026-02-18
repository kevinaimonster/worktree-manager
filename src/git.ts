import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { homedir } from "node:os";

const execFileAsync = promisify(execFile);

const WORKTREE_BASE = join(homedir(), ".worktrees");

/**
 * Detect whether the remote default branch is main or master.
 * Tries origin/main first, then origin/master. Throws if neither exists.
 */
export async function detectDefaultBranch(repoPath: string): Promise<string> {
  try {
    await execFileAsync("git", ["-C", repoPath, "rev-parse", "--verify", "origin/main"]);
    return "main";
  } catch {
    // origin/main does not exist, try origin/master
  }

  try {
    await execFileAsync("git", ["-C", repoPath, "rev-parse", "--verify", "origin/master"]);
    return "master";
  } catch {
    throw new Error(
      "Could not detect default branch: neither origin/main nor origin/master exists"
    );
  }
}

/**
 * Fetch from origin with pruning.
 */
export async function fetchOrigin(repoPath: string): Promise<void> {
  await execFileAsync("git", ["-C", repoPath, "fetch", "origin", "--prune"]);
}

/**
 * Create a new worktree at ~/.worktrees/<repoName>-<branch>-<YYYYMMDD>.
 *
 * A local branch `wt/<wtName>` is created from `origin/<branch>`.
 * Returns the absolute path to the new worktree directory.
 */
export async function createWorktree(
  repoPath: string,
  branch: string,
  name?: string
): Promise<string> {
  if (!existsSync(WORKTREE_BASE)) {
    await mkdir(WORKTREE_BASE, { recursive: true });
  }

  const repoName = basename(repoPath);
  const today = new Date();
  const dateStr =
    String(today.getFullYear()) +
    String(today.getMonth() + 1).padStart(2, "0") +
    String(today.getDate()).padStart(2, "0");

  const wtName = name ?? `${repoName}-${branch}-${dateStr}`;
  const wtPath = join(WORKTREE_BASE, wtName);
  const localBranch = `wt/${wtName}`;

  await execFileAsync("git", [
    "-C",
    repoPath,
    "worktree",
    "add",
    "-b",
    localBranch,
    wtPath,
    `origin/${branch}`,
  ]);

  return wtPath;
}

/**
 * List all worktrees for the given repository.
 * Parses the porcelain output of `git worktree list --porcelain`.
 */
export async function listWorktrees(
  repoPath: string
): Promise<Array<{ path: string; branch: string; head: string }>> {
  const { stdout } = await execFileAsync("git", [
    "-C",
    repoPath,
    "worktree",
    "list",
    "--porcelain",
  ]);

  const results: Array<{ path: string; branch: string; head: string }> = [];
  const blocks = stdout.split("\n\n");

  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length === 0 || lines[0] === "") continue;

    let path = "";
    let head = "";
    let branch = "";

    for (const line of lines) {
      if (line.startsWith("worktree ")) {
        path = line.slice("worktree ".length);
      } else if (line.startsWith("HEAD ")) {
        head = line.slice("HEAD ".length);
      } else if (line.startsWith("branch ")) {
        branch = line.slice("branch ".length);
      }
    }

    if (path) {
      results.push({ path, branch, head });
    }
  }

  return results;
}

/**
 * Check whether a worktree has uncommitted changes.
 */
export async function isWorktreeDirty(wtPath: string): Promise<boolean> {
  const { stdout } = await execFileAsync("git", [
    "-C",
    wtPath,
    "status",
    "--porcelain",
  ]);
  return stdout.trim().length > 0;
}

/**
 * Count the number of commits ahead of upstream that have not been pushed.
 * Returns 0 if there is no upstream or on any error.
 */
export async function unpushedCommits(wtPath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync("git", [
      "-C",
      wtPath,
      "rev-list",
      "--count",
      "@{upstream}..HEAD",
    ]);
    return parseInt(stdout.trim(), 10) || 0;
  } catch {
    return 0;
  }
}

/**
 * Remove a worktree. Pass `force: true` to force removal even if dirty.
 */
export async function removeWorktree(
  repoPath: string,
  wtPath: string,
  force?: boolean
): Promise<void> {
  const args = ["-C", repoPath, "worktree", "remove", wtPath];
  if (force) {
    args.push("--force");
  }
  await execFileAsync("git", args);
}

/**
 * Find the main (non-worktree) repository directory for a given worktree path.
 * Uses `git rev-parse --git-common-dir` and resolves to the repo root.
 */
export async function findMainRepo(wtPath: string): Promise<string> {
  const { stdout } = await execFileAsync("git", [
    "-C",
    wtPath,
    "rev-parse",
    "--git-common-dir",
  ]);

  const gitCommonDir = stdout.trim();
  // --git-common-dir returns the path to the shared .git directory.
  // For a worktree this is typically <main-repo>/.git, so the parent is the repo root.
  // The path may be relative to wtPath, so resolve it first.
  const resolved = resolve(wtPath, gitCommonDir);
  // resolved points to <repo>/.git — go up one level
  return resolve(resolved, "..");
}
