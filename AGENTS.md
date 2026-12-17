# AGENTS.md

- One repository, npm workspaces: `packages/zzmind` (the editor and its core), `apps/desktop` (Tauri), `apps/obsidian` (Obsidian plugin). The apps import the editor only through its public entry (`packages/zzmind/src/index.ts`).
- Inside `packages/zzmind/src`, keep the layers apart: `core` (document, commands, history, file format) does not import the UI; `layout`, `render`, `camera` do not import `editor`; host-specific code stays in `apps/`.
- User-facing text lives in the dictionaries (`src/i18n`, `ja.ts` defines the shape, `en.ts` follows it). `core` and the Rust side hold no words.
- One version for both apps: `package.json`, `apps/desktop/src-tauri/tauri.conf.json`, `Cargo.toml`, the root `manifest.json` and `versions.json` move together. The release tag is the version without `v`.
- The root `manifest.json` is the Obsidian plugin's: Obsidian reads it from the repository root.
- A release: the version in all five files (`node scripts/check-version.mjs`), a `## <version>` section in `CHANGELOG.md`, then push the tag. The Release workflow builds a draft release with the setup, the plugin's three files and their SHA-256; publish it by hand after checking it.
- The file format (front matter `mindmap`, `<!-- mm ... -->` attributes) is a contract with users' files: change it only with a version bump in the format and a note in `docs/file-format.md`.
- Documents here are for users: what ZZMind does and how to use it. Design history and decision records are kept outside this repository.
- Before a commit: `npm run check`, `npm test`, and `cargo check` in `apps/desktop/src-tauri` when Rust changed.
- Obsidian's review lints the whole repository, the editor and the desktop app too: keep `npm run lint:reviewbot` at no errors. It refuses disable comments for `obsidianmd/*`, `no-alert`, `no-console` and `@typescript-eslint/no-deprecated`: fix the code instead. Its tools live in `scripts/obsidian-lint`, outside the workspaces (typescript-eslint needs TypeScript below 6.1).
- Run `cargo` and `tauri` in the Visual Studio developer shell (`apps/desktop/README.md`, Requirements), never in a bare shell: `LNK1104 msvcrt.lib` means the shell is missing, not a broken install.
- After a dependency change: `npm run notices` (the third-party notices) and `cargo deny check` in `apps/desktop/src-tauri`.
