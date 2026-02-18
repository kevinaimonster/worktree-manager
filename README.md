# worktree-manager

MCP Server + Claude Code Skill for managing clean git worktrees across repos.

When using Claude Code across multiple projects, the target repo's workspace may be dirty. This tool creates a clean worktree from master/main without affecting the existing workspace.

## Features

- **Clean worktree creation** — Fetches latest, creates worktree from master/main, installs deps, copies .env files
- **Fuzzy project matching** — Say "add kanban" and it resolves to `vibe-kanban`
- **Safe cleanup** — Checks for uncommitted/unpushed changes before removing
- **Status checking** — See dirty/clean state and unpushed commits

## Quick Install

### 1. Register the MCP Server

```bash
# Clone and build
git clone https://github.com/kevinaimonster/worktree-manager.git
cd worktree-manager
npm install && npm run build

# Register with Claude Code
claude mcp add -s user worktree-manager -- node $(pwd)/build/index.js
```

Or use npx (no clone needed):

```bash
claude mcp add -s user worktree-manager -- npx -y worktree-manager-mcp
```

### 2. Install the Skill (optional, for fuzzy matching)

```bash
# Copy skill to Claude Code skills directory
mkdir -p ~/.claude/skills/worktree-manager
cp skill/SKILL.md ~/.claude/skills/worktree-manager/SKILL.md
```

Or with a one-liner:

```bash
mkdir -p ~/.claude/skills/worktree-manager && curl -fsSL https://raw.githubusercontent.com/kevinaimonster/worktree-manager/main/skill/SKILL.md -o ~/.claude/skills/worktree-manager/SKILL.md
```

### 3. Restart Claude Code

The tools will be available in your next session.

## Usage

### In Claude Code (with Skill installed)

Just talk naturally:

```
"帮我加一下 kanban"          → fuzzy matches → creates clean worktree for vibe-kanban
"add the book project"      → fuzzy matches → creates clean worktree for SemeBook
"list worktrees"            → shows all worktrees
"cleanup the kanban tree"   → safely removes worktree
```

### MCP Tools

| Tool | Description |
|------|-------------|
| `create_clean_worktree` | Create a clean worktree from master/main. Fetches latest, installs deps, copies .env |
| `list_worktrees` | List all worktrees for a repo or scan ~/.worktrees/ |
| `worktree_status` | Check dirty/clean status and unpushed commits |
| `cleanup_worktree` | Safely remove a worktree (checks for uncommitted changes) |

### How it works

```
Your repo (dirty):  ~/github/vibe-kanban    ← untouched
Clean worktree:     ~/.worktrees/vibe-kanban-main-20260218  ← new, clean
```

The original workspace is **never modified**. All worktrees are stored in `~/.worktrees/`.

## Skill Customization

The skill scans `~/github/` by default for fuzzy matching. To change the scan directory, edit `skill/SKILL.md` and update the scan path.

## Requirements

- Node.js >= 18
- Git >= 2.5 (for worktree support)
- Claude Code

## License

MIT
