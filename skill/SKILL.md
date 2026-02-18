---
name: worktree-manager
description: >
  Trigger on: "add project", "open workspace for X", "add X repo",
  "/worktree", short project names needing a clean working copy,
  "list worktrees", "cleanup worktree", "worktree status",
  Chinese triggers: "加一个项目", "开一个干净工作区", "加 X 进来",
  "列出工作树", "清理工作树"
---

# Worktree Manager Skill

This skill provides a fuzzy-matching UX layer on top of the `worktree-manager`
MCP server. It resolves short or fuzzy project names into full repository paths,
then delegates to MCP tools for worktree operations.

## Project Resolution Logic

When the user gives a short or fuzzy project name (e.g. "kanban", "book",
"market"), resolve it to a full repository path before calling any MCP tool.

### Steps

1. **Scan available repos** by running `ls ~/github/` via Bash to get the list
   of directories.

2. **Fuzzy match** the user input against directory names:
   - Case-insensitive substring match. If the user input appears anywhere in a
     directory name, it counts as a match.
   - Examples:
     - `kanban` matches `vibe-kanban`
     - `book` matches `SemeBook`
     - `market` matches `SecondMeMarketPlace`

3. **Handle match results**:
   - **Exactly one match**: use it.
   - **Multiple matches**: present the list and ask the user to pick one.
   - **No matches**: ask the user for the full path to the repository.

4. **Verify** the resolved path is a git repo by checking that
   `~/github/<match>/.git` exists (use `test -d`).

## Workflows

### 1. Create a Clean Worktree

Trigger phrases: "add project", "open workspace for X", "add X repo",
"加一个项目", "开一个干净工作区", "加 X 进来"

Steps:
1. Resolve the project name to a full repo path using the fuzzy-match logic
   above.
2. **Confirm with the user** before proceeding. Show the resolved repo path and
   ask for explicit confirmation.
3. Call the MCP tool `create_clean_worktree` with `repo_path` set to the
   resolved full path (e.g. `/Users/baofangyi/github/vibe-kanban`).
4. Report the result to the user:
   - The new worktree path (under `~/.worktrees/`).
   - Whether dependencies were installed.
   - Whether environment files were copied.
5. Remind the user that they can now read and write files inside the new
   worktree path.

### 2. List Worktrees

Trigger phrases: "list worktrees", "show worktrees", "列出工作树"

Call the MCP tool `list_worktrees` directly and display the results.

### 3. Worktree Status

Trigger phrases: "worktree status", "check worktree", "工作树状态"

Call the MCP tool `worktree_status` and display the results.

### 4. Cleanup Worktree

Trigger phrases: "cleanup worktree", "remove worktree", "清理工作树"

Steps:
1. If the user specifies a worktree, resolve which one to clean up. If not,
   call `list_worktrees` first to show available worktrees and ask which one.
2. **Confirm with the user** before removing. Show the worktree path and ask
   for explicit confirmation.
3. Call the MCP tool `cleanup_worktree` with the appropriate parameters.
4. Report the result.

## Important Rules

- **ALWAYS confirm** with the user before creating or removing a worktree.
  Never proceed silently.
- The **original repo workspace is NEVER modified**. All work happens in
  worktree copies under `~/.worktrees/`.
- Worktrees are stored in `~/.worktrees/`.
- Support **both English and Chinese** trigger phrases as listed above.
- When reporting paths, always use absolute paths so the user can copy-paste
  them directly.
