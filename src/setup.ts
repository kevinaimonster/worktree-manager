import { existsSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

/**
 * Detect the package manager used in a worktree by checking for lock files.
 *
 * Check order: pnpm-lock.yaml, bun.lockb/bun.lock, yarn.lock,
 * package-lock.json, then fall back to npm if package.json exists.
 * Returns null when no package.json is present.
 */
export function detectPackageManager(wtPath: string): PackageManager | null {
  if (existsSync(join(wtPath, "pnpm-lock.yaml"))) {
    return "pnpm";
  }

  if (
    existsSync(join(wtPath, "bun.lockb")) ||
    existsSync(join(wtPath, "bun.lock"))
  ) {
    return "bun";
  }

  if (existsSync(join(wtPath, "yarn.lock"))) {
    return "yarn";
  }

  if (existsSync(join(wtPath, "package-lock.json"))) {
    return "npm";
  }

  // Fallback: if package.json exists, assume npm
  if (existsSync(join(wtPath, "package.json"))) {
    return "npm";
  }

  return null;
}

/**
 * Install dependencies in the given worktree directory using the detected
 * package manager.
 *
 * Runs `<pm> install` with a 120-second timeout.
 * Returns the package manager name on success, or null if none was detected.
 */
export async function installDeps(wtPath: string): Promise<string | null> {
  const pm = detectPackageManager(wtPath);
  if (pm === null) {
    return null;
  }

  await execFileAsync(pm, ["install"], {
    cwd: wtPath,
    timeout: 120_000,
  });

  return pm;
}

const ENV_FILES = [
  ".env",
  ".env.local",
  ".env.development",
  ".env.development.local",
] as const;

/**
 * Copy common environment files from the original repository into a new
 * worktree. A file is only copied when it exists in the source and does
 * **not** already exist in the destination.
 *
 * Returns the list of filenames that were actually copied.
 */
export async function copyEnvFiles(
  originalRepoPath: string,
  wtPath: string,
): Promise<string[]> {
  const copied: string[] = [];

  for (const file of ENV_FILES) {
    const src = join(originalRepoPath, file);
    const dest = join(wtPath, file);

    if (existsSync(src) && !existsSync(dest)) {
      await copyFile(src, dest);
      copied.push(file);
    }
  }

  return copied;
}
