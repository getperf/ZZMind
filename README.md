# ZZMind

A keyboard-first mind map editor. Maps are plain Markdown lists, so they stay readable in any editor and in Obsidian.

| The whole map (Shift+Z) | A branch, fitted with Z |
|---|---|
| ![The whole of data/sample.md in the ZZMind desktop app](docs/images/desktop.png) | ![The Summer branch of the same map, fitted with Z](docs/images/desktop-zoom.png) |

A large map fits the window whole. Select a branch and press Z to zoom in until its text is readable; Shift+Z shows the whole map again.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 400}}}%%
flowchart TD
  A["See the whole map<br>main branch titles as landmarks"] -->|Arrow keys| B["Select near the branch you want"]
  B -->|Z| C["Zoom in on that branch<br>until its text is readable"]
  C -->|Arrow keys| D["Read on"]
  D -->|Shift+Z| A
  D -->|"Tab, Enter, Shift+Tab: add<br>F2, Ctrl+Enter: edit"| E["Write or fix in place"]
  E -->|"Enter: confirm / Esc: cancel"| D
  D -->|"Space, Shift+Space, 1–9"| F["Fold to narrow what is open"]
  F -->|Z| C
```

The whole round stays on the keyboard. Changing the view keeps the selection, so the arrow keys go on working; if a view or a fold went wrong, Ctrl+Z takes it back, in the order it happened along with your edits.

- **Desktop app** for Windows (Tauri)
- **Obsidian plugin**: edit map notes, and show `zzmind` code blocks as maps

> The desktop app is for Windows only; the plugin is for desktop Obsidian.

## In Obsidian

| The whole map | A branch, fitted with Z |
|---|---|
| ![A map note opened in Obsidian, the whole map in view](docs/images/obsidian.png) | ![The Summer branch of the same map, fitted with Z](docs/images/obsidian-zoom.png) |

- **Make a map**: the ribbon's mind map button, "New mind map" in a folder's menu, or the command of the same name. The map is an ordinary note, with `mindmap` in its front matter.
- **Edit it**: the note opens as a map. Tab adds a child, Enter a sibling, F2 edits the text, and the arrow keys move; press `?` for [all the keys](docs/keys.md).
- **Switch to the text and back**: the commands to open the note as Markdown or as a mind map, also in the note's menu.
- **Show a map inside another note**: a `zzmind` code block is drawn as a map to look at and fold. The note's text is not changed.

![A zzmind code block shown as a map inside a note](docs/images/obsidian-block.png)

The plugin works on the notes in your vault and does not use the network.

## Install

**Desktop app**: from [Releases](https://github.com/getperf/ZZMind/releases), download `ZZMind_<version>_x64-setup.exe` and run it. It installs for your user, with a ZZMind folder in the Start menu. Windows SmartScreen may warn, since the setup is not signed yet: choose "More info", then "Run anyway". If Windows has no Microsoft Edge WebView2 Runtime, the setup downloads it.

**Obsidian plugin** (desktop Obsidian, 1.5.7 or later):

1. In Obsidian: Settings > Community plugins, and turn on community plugins if they are off.
2. Select Browse, search for ZZMind, then Install and Enable.

Or open [ZZMind in the community directory](https://community.obsidian.md/plugins/zzmind) and select "Add to Obsidian". Obsidian finds later versions with "Check for updates".

To install it by hand instead:

1. Download `main.js`, `manifest.json` and `styles.css` from the [release](https://github.com/getperf/ZZMind/releases).
2. Put them in `<vault>/.obsidian/plugins/zzmind/` (make the folder).
3. In Obsidian: Settings > Community plugins, turn on community plugins, then turn on ZZMind.

Each release lists the SHA-256 of its files, to check a download.

Maps are notes with `mindmap` in their front matter; the ribbon's mind map button makes a new one. [Keys](docs/keys.md) lists what the keyboard does.

## Build from source

On Windows, with Node.js; the desktop app also needs Rust and the MSVC build tools. From the repository root:

| | |
|---|---|
| `npm install` | once, and after a pull that changes the packages |
| `npm run dev` | the editor alone in a browser |
| `npm run dev:desktop` | the desktop app, reloading on changes |
| `npm run build:desktop` | the Windows setup EXE |
| `npm run build:obsidian` | the Obsidian plugin's files |
| `npm run lint:reviewbot` | the lint Obsidian's review runs on the plugin, over the whole repository |

How to set up, build and install each: [desktop app](apps/desktop/README.md), [Obsidian plugin](apps/obsidian/README.md).

## Documents

- [Keys](docs/keys.md)
- [File format](docs/file-format.md)
- [Changelog](CHANGELOG.md)

## Repository layout

```
packages/zzmind/   the editor and its core (document, layout, rendering)
apps/desktop/      the Windows desktop app (Tauri)
apps/obsidian/     the Obsidian plugin
data/              a sample map
docs/              documents for users
```

## Privacy

ZZMind does not connect to the internet and collects nothing. Maps are read from and written to the files you choose; the desktop app keeps its settings, unsaved drafts and the list of recent files on your computer.

One exception, at install time only: if Windows has no Microsoft Edge WebView2 Runtime, the desktop setup downloads it from Microsoft.

## Code signing policy

The Windows setup is not signed yet. Until it is, Windows SmartScreen may warn when you run it: choose "More info", then "Run anyway". The SHA-256 of each file is given with its release, to check the download.

The policy for signed releases will be written here.

## License

[MIT](LICENSE). The libraries the apps include are listed with their licenses in [apps/desktop/THIRD_PARTY_NOTICES.md](apps/desktop/THIRD_PARTY_NOTICES.md) and [apps/obsidian/THIRD_PARTY_NOTICES.md](apps/obsidian/THIRD_PARTY_NOTICES.md); the desktop app installs its list next to the program, and the Obsidian plugin carries its list at the top of `main.js`. `npm run notices` writes both lists again after the dependencies change.

---

## 日本語

キーボードで操作するマインドマップのエディターです。マップは Markdown の箇条書きのファイルなので、ほかのエディターや Obsidian でもそのまま読めます。Windows のデスクトップ版と、Obsidian プラグインがあります。

| 全体（Shift+Z） | 枝に合わせる（Z） |
|---|---|
| ![ZZMind のデスクトップ版で data/sample.md の全体を表示したところ](docs/images/desktop-ja.png) | ![同じマップの Summer の枝を Z で合わせたところ](docs/images/desktop-zoom-ja.png) |

大きなマップも全体をウィンドウに収めます。枝を選んで Z を押すと文字が読める大きさまで寄り、Shift+Z で全体に戻ります。

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 400}}}%%
flowchart TD
  A["マップ全体を見る<br>太い枝の見出しが目印"] -->|矢印キー| B["読みたい枝の近くを選ぶ"]
  B -->|Z| C["その枝に寄る<br>文字が読める大きさに"]
  C -->|矢印キー| D["読み進める"]
  D -->|Shift+Z| A
  D -->|"Tab・Enter・Shift+Tab：追加<br>F2・Ctrl+Enter：編集"| E["その場で書く・直す"]
  E -->|"Enter：確定 / Esc：取り消し"| D
  D -->|"Space・Shift+Space・1〜9"| F["開く枝を絞る"]
  F -->|Z| C
```

一巡がキーだけで閉じます。表示を変えても選択はマップに残り、続けて矢印キーで動けます。表示や開閉を間違えたら、Ctrl+Z で編集と起きた順に戻せます。

Obsidian プラグインでは、次のことができます。

| 全体 | 枝に合わせる（Z） |
|---|---|
| ![Obsidian でマップのノートを開き、全体を表示したところ](docs/images/obsidian.png) | ![同じマップの Summer の枝を Z で合わせたところ](docs/images/obsidian-zoom.png) |

- **マップを作る**: リボンのマインドマップのボタン、フォルダーのメニュー、コマンドから作ります。マップは、フロントマターに `mindmap` がある普通のノートです
- **編集する**: ノートがマップとして開きます。Tab で子、Enter で兄弟を追加し、F2 で文字を編集し、矢印キーで移動します。`?` でキーの一覧が出ます
- **テキストと切り替える**: コマンドかノートのメニューで、Markdown とマップを切り替えます
- **ほかのノートにマップを表示する**: `zzmind` のコードブロックが、見て開閉できるマップになります。ノートの文字は変わりません

![ノートの中の zzmind コードブロックがマップになったところ](docs/images/obsidian-block.png)

インストールの方法は次のとおりです。

- デスクトップ版: [Releases](https://github.com/getperf/ZZMind/releases) の `ZZMind_<version>_x64-setup.exe` を実行します。署名していないため、SmartScreen の警告が出たときは「詳細情報」→「実行」を選びます
- Obsidian プラグイン（デスクトップ版の Obsidian 1.5.7 以降）: 設定の「コミュニティプラグイン」の「閲覧」で ZZMind を検索し、インストールして有効化します。[コミュニティディレクトリーのページ](https://community.obsidian.md/plugins/zzmind)の「Add to Obsidian」からも入れられます
  - 手動で入れるときは、Releases の `main.js`・`manifest.json`・`styles.css` を `<vault>/.obsidian/plugins/zzmind/` に置き、設定のコミュニティプラグインで ZZMind をオンにします

ソースからのビルドと起動は「Build from source」の表と、各アプリの README を参照してください。

ZZMind はインターネットに接続せず、情報を収集しません（WebView2 がない Windows では、インストール時だけ Microsoft から取得します）。利用しているライブラリとそのライセンスは、各アプリの THIRD_PARTY_NOTICES.md にあります。
