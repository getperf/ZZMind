/**
 * Every word the editor, the viewer and the settings show, in Japanese. This is the
 * original: `Messages` is its shape, and `en.ts` must have the same. A text with values is a
 * function, so each language puts them where its word order wants them.
 */
const pad = (n: number) => String(n).padStart(2, '0');

export const ja = {
  /** The text a new map, node or file starts with: it goes into the document as it is. */
  document: {
    untitled: '無題.md',
    center: '中心テーマ',
    newNode: '新しいノード',
  },

  /**
   * The map's actions: one label each for the key list, the context menu, ≡ and the hint line.
   * `short` is the hint line's, where it is narrow.
   */
  actions: {
    child: { label: '子追加', short: '子' },
    sibling: { label: '兄弟追加', short: '兄弟' },
    'sibling-before': { label: '兄弟を上に追加', short: '上に兄弟' },
    edit: { label: '編集' },
    delete: { label: '削除' },
    duplicate: { label: '枝を複製' },
    cut: { label: '切り取り' },
    copy: { label: '枝をコピー' },
    'copy-markdown': { label: 'Markdownとしてコピー' },
    'copy-block': { label: 'Obsidian コードブロックとしてコピー' },
    undo: { label: '元に戻す' },
    redo: { label: 'やり直す' },
    fold: { label: '折り畳み', short: '畳む' },
    highlight: { label: '強調' },
    focus: { label: 'ここだけ開く', short: 'ここだけ' },
    'expand-all': { label: 'その下をすべて開く' },
    root: { label: '中心へ' },
    'fit-branch': { label: '枝に合わせる（続けて広く）', short: '枝に合わせる' },
    fit: { label: '全体表示', short: '全体' },
    help: { label: 'キー一覧' },
    search: { label: 'マップ内を検索', short: '検索' },
  },
  expandTo: (levels: number) => `${levels}階層まで開く`,

  /** The file commands, as the key list has them; ≡ adds `…` to those that ask. */
  files: {
    new: '新規',
    open: '開く',
    save: '保存',
    'save-as': '名前を付けて保存',
  },

  /** Keys and gestures named in the hints, other than plain key names. */
  keys: {
    wheel: 'ホイール',
    ctrlWheel: 'Ctrl+ホイール',
    shiftWheel: 'Shift+ホイール',
    altWheel: 'Alt+ホイール',
    ctrlClick: 'Ctrl+クリック',
    click: 'クリック',
    doubleClick: 'ダブルクリック',
    rightClick: '右クリック',
    dragBackground: '背景をドラッグ',
    dragNode: 'ノードをドラッグ',
    digits: '1〜9',
    /** Through: `1〜9`. */
    upTo: '〜',
    accessKey: '頭文字',
    viewChanges: '開閉・折り返し・間隔',
  },

  /** What a key or gesture does, where it has no action of its own. */
  help: {
    move: '画面の向きに移動',
    reorder: '並べ替え',
    reorderSiblings: '兄弟の中で並べ替え',
    back: '表示を戻す',
    openLevels: 'N階層まで開く',
    openLevelsHere: 'この下をN階層まで開く',
    pasteChild: '子として貼り付け',
    addToSelection: 'ノードを足して選ぶ・外す',
    zoom: '拡大縮小',
    zoomShort: '拡大',
    wrapShort: '折り返し',
    allKeys: 'すべてのキー',
    wrapWheel: '折り返し幅（奥へ回すと広く・手前で狭く）',
    aspectWheel: '枝の間隔（奥へ回すと縦長・手前で横長）',
    commit: '確定',
    cancel: '取り消し',
    newline: '改行',
    commitAddChild: '確定して子を追加',
    commitAddAbove: '確定して上に追加',
    settings: '設定',
    menu: 'メニューを開く・閉じる',
    accessKeys: 'メニューの中で、括弧の文字の項目を実行（1〜9 は最近使ったファイル）',
    zoomAll: '拡大縮小（Ctrl+ホイール、ピンチも同じ）',
    pan: '表示を動かす',
    dragNode: '親や順番を変える',
    menuShort: 'メニュー',
    groups: {
      mouse: 'マウス',
      map: 'マップ',
      editing: '入力中',
      files: 'ファイルとメニュー',
      notKept: 'ノートには残らない',
    },
    viewer: {
      click: 'ノードを選ぶ。キーとホイールがマップに届く',
      zoom: '拡大縮小（クリックのあと。Ctrl+ホイール・ピンチはいつでも）',
      back: '表示を戻す。戻すものがなければマップから離れる',
      expand: '大きく表示（右上のボタンも同じ）',
      viewChanges: '見るための変更。ノートを開き直すと元に戻る',
    },
    close: '何かキーを押すか、クリックで閉じます',
  },

  /** ≡ and the right-click menu, besides the actions and the file commands. */
  menu: {
    button: 'メニュー',
    unsaved: '未保存の変更あり',
    openText: 'テキストを読み込む…',
    recent: '最近使ったファイル',
    actual: '等倍',
    resetLook: '間隔と折り返しを既定に戻す',
    settings: '設定…',
    /** A recent file whose name another one shares. */
    recentIn: (name: string, folder: string) => `${name}（${folder}）`,
    openLevels: '階層まで開く',
  },

  /** Names for parts of the screen, read out by screen readers. */
  screen: {
    map: 'マインドマップ',
    canvas: 'マップ描画',
    nodeText: 'ノードの本文',
    expand: '展開',
    fold: '折り畳み',
    close: '閉じる',
    closeEsc: '閉じる（Esc）',
    selected: (count: number) => `${count}件を選択`,
    nodes: 'ノード',
    viewer: 'マインドマップ（見るだけ）',
    viewerTip: 'クリックでキーとホイールが使えます（? でキー一覧）',
    enlarge: '大きく表示 (Enter)',
  },

  /** The search box over the map. */
  search: {
    box: 'マップ内を検索',
    placeholder: '検索',
    count: (at: number, total: number) => `${at}/${total}`,
    none: '0件',
    next: '次へ',
    previous: '前へ',
    back: '検索前に戻す',
    keep: 'ここで終える',
    keepKeys: 'Tab・クリック',
  },

  /** The wheel's setting while it turns. */
  hud: {
    wide: '横長',
    tall: '縦長',
    wrap: (em: number) => `折り返し ${em}字`,
  },

  /** One line on the hint bar after something happened. */
  status: {
    copied: 'コピーしました',
    copiedMarkdown: 'Markdownとしてコピーしました',
    copiedBlock: 'Obsidian コードブロックとしてコピーしました',
    copyFailed: 'コピーできませんでした',
    cutFailed: '切り取れませんでした',
    inHighlight: (text: string) => `「${text}」の枝の強調に含まれています`,
    importedText: 'タブ付きテキストを読み込みました',
    lookReset: '間隔と折り返しを既定に戻しました',
    newMap: '新しいマップを作りました',
    newMapDraft: '新しいマップを作りました。保存するまでは下書きとして残ります',
    created: (name: string) => `${name} を作りました`,
    createFailed: '作成に失敗しました',
    loadFailed: '読み込みに失敗しました',
    recentGone: (name: string) => `${name} が見つからないため、一覧から外しました`,
    alreadyOpen: (name: string) => `${name} はこのウィンドウで開いています`,
    windowFailed: '新しいウィンドウを開けませんでした',
    dropOne: (count: number) =>
      `一度に開けるファイルは1つです（${count} 個ドロップされました）。1つずつドロップしてください`,
    dropGone: (name: string) => `${name} が見つかりません`,
    dropUnsupported: (name: string) =>
      `${name} は開けません。.md か .txt のファイルをドロップしてください`,
    saved: (name: string) => `${name} に保存しました`,
    saveFailed: '保存に失敗しました',
    changedOutside: (name: string, auto: boolean) =>
      `${name} は外で変更されています。${auto ? '自動保存を止めました。' : ''}もう一度保存すると上書きします。外の変更を残すなら、名前を付けて保存するか開き直してください`,
    confirmDiscard: '保存していない変更があります。破棄して続けますか？',
    discardAndContinue: '破棄して続ける',
    keptUnsaved: '変更を保存できなかったので、このマップのままにしました',
  },

  /** Why a file opened as it did (`LoadNote`). */
  notes: {
    importedText: 'タブ付きテキストを取り込みました。保存すると Markdown のファイルを作ります',
    newerVersion: '新しい版のファイルです。上書きせず、保存するときは別の名前にします',
    importedList: '箇条書きを取り込みました。保存すると mindmap の front matter を付けます',
    opened: (name: string) => `${name} を開きました`,
    openedDownload: (name: string) =>
      `${name} を開きました。このブラウザーでは上書きできないため、保存はダウンロードになります`,
    draftRestored: (name: string) =>
      `保存されていなかった ${name} を開きました。保存するまで下書きとして残ります`,
  },

  /** What is wrong with a text read as a map (`FormatError`). */
  format: {
    'front-matter-end': 'front matter の終わりの --- がありません',
    'tab-indent': '階層にはタブを使用してください',
    'level-skip': '階層が飛んでいます',
    'one-root': '根は1つにしてください',
    'no-parent': '親ノードがありません',
    'not-list': '本文は箇条書きにしてください',
    'no-list': '箇条書きがありません',
    empty: '本文がありません',
    atLine: (line: number, text: string) => `${line}行: ${text}`,
  },

  /** Errors a host can meet, besides the format. */
  errors: {
    writeDenied: 'ファイルへの書き込みが許可されませんでした',
    startFailed: '起動に失敗しました',
  },

  /** The host's own windows: the title, the questions at start and on close, file pickers. */
  host: {
    title: (name: string, dirty: boolean, linked: boolean, app: string) =>
      `${dirty ? '● ' : ''}${name}${linked ? '' : '（下書き）'} - ${app}`,
    draft: '（下書き）',
    draftLabel: (name: string, at: Date) =>
      `${name}（${at.getMonth() + 1}/${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())}）`,
    restore: (label: string, more: number) =>
      `保存されていなかったマップがあります。\n${label}` +
      (more > 0 ? `\nほかに ${more} 件あります（次の起動で聞きます）。` : '') +
      '\n開きますか？',
    restoreButtons: { open: '開く', discard: '破棄する', later: 'あとで' },
    /** The browser has only OK and cancel: the second question of the web version. */
    discardDraft: (label: string) =>
      `${label} を破棄しますか？\nキャンセルすると、次に開いたときにまた聞きます。`,
    unsaved: (reason: string) =>
      (reason === 'changed'
        ? 'ファイルが外で変更されているため、上書きしていません。'
        : reason === 'failed'
          ? '保存に失敗しました。'
          : 'このマップには保存先のファイルがありません（下書き）。') +
      '\n保存していない変更があります。',
    unsavedButtons: {
      saveAs: '名前を付けて保存',
      discard: '保存しないで閉じる',
      cancel: 'キャンセル',
    },
    filters: {
      maps: 'マインドマップ',
      markdown: 'マインドマップ（Markdown）',
      tabText: 'タブ付きテキスト',
    },
  },

  /** The settings screen (Tauri) and the plugin's settings page (Obsidian). */
  settings: {
    title: '設定',
    heading: '表示',
    close: '閉じる',
    theme: {
      name: 'テーマ',
      description: (follows: string) => `明暗を選びます。自動は ${follows} の設定に従います`,
      choices: { auto: '自動', light: '明', dark: '暗' },
    },
    emphasisHue: {
      name: '強調の色',
      description: (_follows: string) => 'Ctrl+B で強調した枝の色です',
      choices: { yellow: '黄', orange: '橙', red: '赤', blue: '青', green: '緑' },
    },
    fontFamily: {
      name: 'フォント',
      description: (_follows: string) => 'マップの文字のフォントです。自動は画面の言語で決まります',
      choices: {
        auto: '自動',
        segoe: 'Segoe UI',
        meiryo: 'メイリオ',
        yugothic: '游ゴシック UI',
        bizud: 'BIZ UDPゴシック',
      },
    },
    language: {
      name: '言語',
      description: (follows: string) => `画面の言葉を選びます。自動は ${follows} の言語に従います`,
      // Each language in its own words, so it can be found from either.
      choices: { auto: '自動', ja: '日本語', en: 'English' },
    },
  },
};
