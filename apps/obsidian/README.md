# ZZMind for Obsidian

The Obsidian plugin (desktop only). Its `manifest.json` is at the repository root, where Obsidian reads it.

## Build

Needs Node.js and npm. From the repository root (in `apps/obsidian` the same script is `npm run build`):

```
npm install
npm run build:obsidian
```

`main.js`, `styles.css` and `manifest.json` are written to `apps/obsidian/dist`.

## Install

1. Copy the three files into `<vault>/.obsidian/plugins/zzmind/` (make the folder).
2. In Obsidian: Settings > Community plugins, turn on community plugins, then turn on ZZMind. After a new build, turn it off and on again, or restart Obsidian.

To build straight into a vault instead of `dist`, set `ZZMIND_VAULT` to the vault folder:

```
$env:ZZMIND_VAULT = "C:\path\to\vault"
npm run build:obsidian
```
