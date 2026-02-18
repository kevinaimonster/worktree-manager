#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  fetchOrigin,
  detectDefaultBranch,
  createWorktree,
  listWorktrees,
  isWorktreeDirty,
  unpushedCommits,
  removeWorktree,
  findMainRepo,
} from "./git.js";
import { installDeps, copyEnvFiles, detectPackageManager } from "./setup.js";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

const server = new McpServer({
  name: "worktree-manager",
  version: "0.1.0",
});

// Tool 1: create_clean_worktree
server.tool(
  "create_clean_worktree",
  "Create a clean git worktree from master/main for a repo. Does NOT affect the repo's current dirty workspace. Fetches latest, creates worktree, installs deps, copies .env files.",
  {
    repo_path: z.string().describe("Absolute path to the git repository"),
    branch: z.string().optional().describe("Branch to base worktree on (default: auto-detect main/master)"),
    name: z.string().optional().describe("Custom name for the worktree directory"),
  },
  async ({ repo_path, branch, name }) => {
    try {
      const repoPath = repo_path.replace(/^~/, homedir());

      if (!existsSync(repoPath)) {
        return { content: [{ type: "text" as const, text: `Error: ${repoPath} does not exist` }] };
      }

      await fetchOrigin(repoPath);

      const targetBranch = branch || (await detectDefaultBranch(repoPath));

      const wtPath = await createWorktree(repoPath, targetBranch, name);

      const copied = await copyEnvFiles(repoPath, wtPath);
      let pmMsg = "";
      try {
        const pm = await installDeps(wtPath);
        if (pm) pmMsg = `Dependencies installed via ${pm}`;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        pmMsg = `Warning: dependency install failed: ${msg}`;
      }

      const envMsg = copied.length > 0 ? `Copied env files: ${copied.join(", ")}` : "";

      return {
        content: [{
          type: "text" as const,
          text: [
            `Worktree created successfully!`,
            ``,
            `  Repo:     ${repoPath}`,
            `  Branch:   origin/${targetBranch}`,
            `  Worktree: ${wtPath}`,
            envMsg ? `  ${envMsg}` : null,
            pmMsg ? `  ${pmMsg}` : null,
            ``,
            `You can now read/write files in ${wtPath}`,
          ].filter(Boolean).join("\n"),
        }],
      };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text" as const, text: `Error: ${msg}` }] };
    }
  }
);

// Tool 2: list_worktrees
server.tool(
  "list_worktrees",
  "List all worktrees for a repo, or scan ~/.worktrees/ if no repo specified. Shows path, branch, and dirty status.",
  {
    repo_path: z.string().optional().describe("Repo path. If omitted, scans ~/.worktrees/"),
  },
  async ({ repo_path }) => {
    try {
      if (repo_path) {
        const repoPath = repo_path.replace(/^~/, homedir());
        const wts = await listWorktrees(repoPath);
        const lines = await Promise.all(
          wts.map(async (wt) => {
            const dirty = await isWorktreeDirty(wt.path).catch(() => false);
            return `  ${wt.path}\n    branch: ${wt.branch}  ${dirty ? "[DIRTY]" : "[clean]"}`;
          })
        );
        return { content: [{ type: "text" as const, text: `Worktrees for ${repoPath}:\n\n${lines.join("\n\n")}` }] };
      }

      const base = join(homedir(), ".worktrees");
      if (!existsSync(base)) {
        return { content: [{ type: "text" as const, text: "No worktrees found in ~/.worktrees/" }] };
      }
      const entries = await readdir(base, { withFileTypes: true });
      const dirs = entries.filter((e) => e.isDirectory());
      if (dirs.length === 0) {
        return { content: [{ type: "text" as const, text: "~/.worktrees/ is empty" }] };
      }

      const lines = await Promise.all(
        dirs.map(async (d) => {
          const p = join(base, d.name);
          const dirty = await isWorktreeDirty(p).catch(() => false);
          return `  ${d.name}  ${dirty ? "[DIRTY]" : "[clean]"}\n    path: ${p}`;
        })
      );
      return { content: [{ type: "text" as const, text: `Worktrees in ~/.worktrees/:\n\n${lines.join("\n\n")}` }] };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text" as const, text: `Error: ${msg}` }] };
    }
  }
);

// Tool 3: worktree_status
server.tool(
  "worktree_status",
  "Check a worktree's status: dirty/clean, unpushed commits, branch info.",
  {
    worktree_path: z.string().describe("Absolute path to the worktree"),
  },
  async ({ worktree_path }) => {
    try {
      const wtPath = worktree_path.replace(/^~/, homedir());
      const dirty = await isWorktreeDirty(wtPath);
      const unpushed = await unpushedCommits(wtPath);
      const pm = detectPackageManager(wtPath);

      return {
        content: [{
          type: "text" as const,
          text: [
            `Worktree: ${wtPath}`,
            `Status:   ${dirty ? "DIRTY (uncommitted changes)" : "clean"}`,
            `Unpushed: ${unpushed} commit(s)`,
            pm ? `Pkg mgr:  ${pm}` : null,
          ].filter(Boolean).join("\n"),
        }],
      };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text" as const, text: `Error: ${msg}` }] };
    }
  }
);

// Tool 4: cleanup_worktree
server.tool(
  "cleanup_worktree",
  "Safely remove a worktree. Checks for uncommitted/unpushed changes first. Use force=true to skip checks.",
  {
    worktree_path: z.string().describe("Absolute path to the worktree to remove"),
    force: z.boolean().optional().describe("Force removal even if dirty (default: false)"),
  },
  async ({ worktree_path, force }) => {
    try {
      const wtPath = worktree_path.replace(/^~/, homedir());
      const dirty = await isWorktreeDirty(wtPath);
      const unpushed = await unpushedCommits(wtPath);

      if ((dirty || unpushed > 0) && !force) {
        return {
          content: [{
            type: "text" as const,
            text: [
              `Cannot remove worktree (has uncommitted/unpushed changes):`,
              dirty ? `  - Uncommitted changes detected` : null,
              unpushed > 0 ? `  - ${unpushed} unpushed commit(s)` : null,
              ``,
              `Use force=true to remove anyway.`,
            ].filter(Boolean).join("\n"),
          }],
        };
      }

      const mainRepo = await findMainRepo(wtPath);
      await removeWorktree(mainRepo, wtPath, force || false);

      return { content: [{ type: "text" as const, text: `Worktree removed: ${wtPath}` }] };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text" as const, text: `Error: ${msg}` }] };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
