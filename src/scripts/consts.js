// BLOCKTUBE_CONSTS — single authored source for the cross-boundary strings
  // (message types, chrome.storage keys, from-markers). Loaded by every realm;
  // build-inject.js also embeds this file (code only, header stripped) into
  // inject.js. Keep the injection-boundary check in sync when adding a key.
  const BLOCKTUBE_CONSTS = Object.freeze({
    MESSAGES: Object.freeze({
      // chrome.storage.local keys
      STORAGE_KEY: 'storageData',
      ENABLED_KEY: 'enabled',

      // window.postMessage framing
      FROM_PAGE: 'blockTubePage', // page -> content: postMessage from the inject bundle
      FROM_CONTENT: 'blockTubeContent', // content -> page: sendStorage / sendReload
      STORAGE: 'storageData', // content -> page: compiled storage snapshot
      RELOAD: 'reloadRequired', // bg->content (port) or content->page: extension updated, hard-reload
      FILTERS: 'filtersData', // bg -> content (port): {storage, compiledStorage, enabled}
      CONTEXT_BLOCK_DATA: 'contextBlockData', // page -> content: block from context menu
      CONTEXT_BLOCK: 'contextBlock', // content -> bg (port): {type, entries}
      READY: 'ready', // page -> content: hooks booted, re-send storage
    }),
    // storage.options keys referenced across realms (bg / options / inject).
    OPTIONS: Object.freeze({
      TRENDING: 'trending',
      MIXES: 'mixes',
      CHIPS_SHELVES: 'chips_shelves',
      SHORTS: 'shorts',
      SHORTS_SKIP_BLOCKED: 'shorts_skip_blocked',
      MOVIES: 'movies',
      SUGGESTIONS_ONLY: 'suggestions_only',
      AUTOPLAY: 'autoplay',
      ENABLE_JAVASCRIPT: 'enable_javascript', // custom JS filter opt-in switch
      BLOCK_MESSAGE: 'block_message',
      BLOCK_FEEDBACK: 'block_feedback',
      DISABLE_DB_NORMALIZE: 'disable_db_normalize',
      DISABLE_YOU_THERE: 'disable_you_there',
      DISABLE_ON_HISTORY: 'disable_on_history',
      VIDLENGTH_TYPE: 'vidLength_type',
      PERCENT_WATCHED_HIDE: 'percent_watched_hide',
      WHITELIST_MODE: 'whitelist_mode',
      HIDE_POPUP_SWITCHES: 'hide_popup_switches',
      MENU_ALLOW_CHANNEL: 'menu_allow_channel',
      MENU_BLOCK_CHANNEL: 'menu_block_channel',
      MENU_BLOCK_VIDEO: 'menu_block_video',
      MENU_BLOCK_COMMENT: 'menu_block_comment',
      MENU_COLLAB_INDIVIDUAL: 'menu_collab_individual',
      SAVE_SHORTCUT: 'save_shortcut',
    }),
    // Block-list types the CONTEXT_BLOCK path may write (page -> content ->
    // background). Channel/video are blacklist targets, allow/unallow drive
    // the allowlist, comment carries free-text comment rules. Single source
    // for every `type` comparison/return on that path — filterData keys and
    // YouTube renderer names/paths stay as-is (see STRING_CONSTS_PLAN.md).
    BLOCK_TYPES: Object.freeze({
      CHANNEL: 'channelId',
      VIDEO: 'videoId',
      ALLOW: 'whitelist',
      UNALLOW: 'unwhitelist',
      COMMENT: 'comment',
    }),
    // Provenance `via` tags on CONTEXT_BLOCK_DATA info: which surface a tap
    // came from. Read by the content script to annotate the stored entry.
    // Distinct from OPTIONS.SHORTS (the `shorts` option key) — DO NOT merge.
    VIA: Object.freeze({
      SHORTS: 'shorts',
      COMMENT: 'comment',
      LIVE_CHAT: 'liveChat',
    }),
    // Provenance verbs for stored annotation lines (`// <Verb> by <origin>
    // (<text>) (<date>)`). Single source for the writer (content script),
    // the parser prefixes (options-page annotations) and the Add-box lines.
    // User-visible placeholder/toast wording stays as-is — only the
    // annotation verbs live here.
    VERBS: Object.freeze({
      ALLOW: 'Allowlisted',
      REMOVE: 'Removed from whitelist',
      BLOCK: 'Blocked',
    }),
    // Page-side toast wording for the extension-updated guard (the inject
    // bundle is stale until the tab reloads). Shared by every menu path so the
    // message cannot drift between live chat, comments and desktop menus.
    TOASTS: Object.freeze({
      RELOAD_REQUIRED: 'BlockTube was updated, this tab needs to be reloaded to use this function',
      RELOAD_PAGE: 'BlockTube was updated, Please reload this tab to reactivate it',
    }),
    // Origin phrases for the same annotation lines: where a block came from.
    // Single source for the writer (content script), the parser (options-page
    // annotations) and the filter tags (options page).
    ORIGINS: Object.freeze({
      CONTEXT: 'context menu',
      SHORT: 'short context menu',
      COMMENT: 'comment menu',
      LIVE_CHAT: 'live chat menu',
      DIRECT: 'direct add',
    }),
    // Shorts route constants. PATH_PREFIX is the `/shorts/` URL prefix every
    // Shorts surface keys off (pathname checks + link selectors); MARKER is
    // the literal 'SHORTS' duration text YouTube uses (a Short has no real
    // time). Three meanings, three consts — do NOT merge with OPTIONS.SHORTS
    // (the `shorts` option key) or VIA.SHORTS (the `shorts` provenance tag).
    // NOTE: seed.js keeps its own '/shorts/' literals — it runs before this
    // embed is available in the MAIN world, so it cannot reference them.
    SHORTS: Object.freeze({
      PATH_PREFIX: '/shorts/',
      MARKER: 'SHORTS',
    }),
  });

  // filterData keys the CONTEXT_BLOCK path may write to; enforced in both the
  // content script and the background (page scripts can forge the type field).
  // `unwhitelist` removes ids from the allowlist instead of adding them.
  // `comment` carries free-text comment rules (sanitized per-type in the
  // background: single line, capped, never a `//` annotation line).
  // Derived from BLOCKTUBE_CONSTS.BLOCK_TYPES above so the two cannot drift apart.
  const CONTEXT_BLOCK_TYPES = Object.freeze([
    BLOCKTUBE_CONSTS.BLOCK_TYPES.CHANNEL,
    BLOCKTUBE_CONSTS.BLOCK_TYPES.VIDEO,
    BLOCKTUBE_CONSTS.BLOCK_TYPES.ALLOW,
    BLOCKTUBE_CONSTS.BLOCK_TYPES.UNALLOW,
    BLOCKTUBE_CONSTS.BLOCK_TYPES.COMMENT,
  ]);

  globalThis.BLOCKTUBE_CONSTS = BLOCKTUBE_CONSTS;
  globalThis.CONTEXT_BLOCK_TYPES = CONTEXT_BLOCK_TYPES;