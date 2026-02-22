# Rollback Plan – Restore to State Before Audit Fixes

Use this if changes made from the code audit break the app. The goal is to return the repo to the exact state it was in **before** any audit-related edits.

---

## Option A: Git (recommended)

### Before making any audit fixes

1. **Commit any uncommitted work** (so you have a clean “current” state):
   ```bash
   git status
   git add -A
   git commit -m "Pre-audit: current working state"
   ```

2. **Create a rollback tag** (easy to remember and revert to):
   ```bash
   git tag rollback/pre-audit-YYYY-MM-DD
   ```
   Example: `git tag rollback/pre-audit-2026-02-21`

3. **Optional: push the tag** (if you use a remote):
   ```bash
   git push origin rollback/pre-audit-YYYY-MM-DD
   ```

### If you need to roll back later

1. **See what you’d be reverting:**
   ```bash
   git log --oneline rollback/pre-audit-YYYY-MM-DD..HEAD
   ```

2. **Roll back the working tree and index to that tag** (keeps history; you can commit “revert” if you want):
   ```bash
   git checkout rollback/pre-audit-YYYY-MM-DD -- .
   ```
   This restores all tracked files to the state at that tag. Then:
   ```bash
   git status
   git diff --staged
   ```
   If it looks correct, commit the rollback:
   ```bash
   git commit -m "Rollback: restore to pre-audit state (rollback/pre-audit-YYYY-MM-DD)"
   ```

3. **Alternative: hard reset to the tag** (discards all commits and changes after the tag; use only if you’re sure):
   ```bash
   git reset --hard rollback/pre-audit-YYYY-MM-DD
   ```
   Warning: uncommitted changes and commits after that tag will be lost.

### If you never created a tag

- Find the last “good” commit (e.g. “Pre-audit: current working state” or the commit before you started audit fixes).
- Use that commit hash instead of the tag in the commands above, e.g.:
  ```bash
  git checkout <commit-hash> -- .
  ```
  or
  ```bash
  git reset --hard <commit-hash>
  ```

---

## Option B: Backup folder (no Git or extra safety)

### Before making any audit fixes

1. Copy the entire project folder to a safe location, e.g.:
   - `Academy of Heroes - Backup 2026-02-21`
   - Or a zip: `Academy of Heroes - Backup 2026-02-21.zip`

2. Prefer including:
   - All source (`src/`)
   - Config files: `next.config.js`, `tsconfig.json`, `package.json`, `.env.local` (if present)
   - So you can restore exact versions and env.

### If you need to roll back later

1. Close the dev server and any editors using the project.
2. Replace the project folder with the backup (or copy the contents from the backup over the current folder).
3. Reinstall deps if you restored to a different machine or a clean copy:
   ```bash
   npm install
   ```
4. Restore `.env.local` from the backup if you use one.
5. Run the app again:
   ```bash
   npm run dev
   ```

---

## After rollback

1. **Restart the dev server** (stop with Ctrl+C, then `npm run dev`).
2. **Clear browser cache** or do a hard refresh (Ctrl+Shift+R) so old chunks don’t cause 404s.
3. **Smoke-test**: open the app (e.g. http://localhost:9002), try login (student and teacher), and one main flow (e.g. dashboard) to confirm behavior matches the pre-audit state.

---

## Quick reference

| Step              | When        | Action |
|-------------------|------------|--------|
| Create tag/backup | Before fixes | `git tag rollback/pre-audit-YYYY-MM-DD` or copy project folder |
| Roll back (Git)   | After fixes  | `git checkout rollback/pre-audit-YYYY-MM-DD -- .` then commit |
| Roll back (copy)  | After fixes  | Replace project with backup folder; `npm install` if needed |
| Verify            | After rollback | Restart dev server, hard refresh, smoke-test login and one flow |
