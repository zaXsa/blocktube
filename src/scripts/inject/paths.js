  const has = Object.prototype.hasOwnProperty;
  // !! Utils

  function flattenRuns(arr) {
    if (arr === null || arr === undefined) return undefined;
    if (arr.simpleText !== undefined) return arr.simpleText;
    if (!Array.isArray(arr.runs)) return arr;
    // Plain loop: this runs for every field of every renderer, so avoid the
    // per-call reduce/closure allocation.
    const texts = [];
    for (let i = 0; i < arr.runs.length; i += 1) {
      const run = arr.runs[i];
      if (has.call(run, 'text')) texts.push(run.text);
    }
    return texts.join(' ');
  }

  function getFlattenByPath(obj, filterPath) {
    if (filterPath === undefined) return;
    // Function-valued rule paths (e.g. lockupViewModel.channelName): called
    // with the renderer, flattened the same way so runs-shaped text still
    // joins. Lets a rule express "the part that looks like X" where no static
    // dotted path can (see lockupChannelName).
    if (typeof filterPath === 'function') {
      return flattenRuns(filterPath(obj));
    }
    const filterPathArr = filterPath instanceof Array ? filterPath : [filterPath];
    let value;
    for (let idx = 0; idx < filterPathArr.length; idx += 1) {
      const candidate = filterPathArr[idx];
      // Function entries inside an alternative list: resolve on the renderer,
      // then fall through to the next (usually legacy static) candidate.
      if (typeof candidate === 'function') {
        value = candidate(obj);
        if (value !== undefined) return flattenRuns(value);
        continue;
      }
      value = getObjectByPath(obj, candidate);
      if (value !== undefined) return flattenRuns(value);
    }
  }

  // Plain token fan-out: every array element owning the key contributes its
  // value; a plain object contributes its own-key value. Misses add nothing.
  function collectPlainKey(cur, key, next) {
    if (cur instanceof Array) {
      for (let k = 0; k < cur.length; k += 1) {
        const el = cur[k];
        if (el && typeof el === 'object' && has.call(el, key)) next.push(el[key]);
      }
    } else if (typeof cur === 'object' && has.call(cur, key)) {
      next.push(cur[key]);
    }
  }

  // Walk one numeric index across every candidate array, collecting hits.
  // Out-of-range/non-array candidates contribute nothing.
  function collectIndexStep(arr, idx) {
    const collected = [];
    for (let a = 0; a < arr.length; a += 1) {
      const av = arr[a];
      if (Array.isArray(av) && idx >= 0 && idx < av.length) collected.push(av[idx]);
    }
    return collected;
  }

  // Indexed token fan-out: own-key lookup on the token (when present), then
  // indices in order. An empty intermediate set is a miss (adds nothing).
  function collectIndexedKey(cur, seg, next) {
    let base = cur;
    if (seg.key !== undefined) {
      if (!base || typeof base !== 'object' || !has.call(base, seg.key)) return;
      base = base[seg.key];
    }
    let arr = [base];
    for (let k = 0; k < seg.indices.length; k += 1) {
      arr = collectIndexStep(arr, seg.indices[k]);
      if (arr.length === 0) return;
    }
    for (let a = 0; a < arr.length; a += 1) next.push(arr[a]);
  }

  // One compiled-segment step: fan every current value out into `next`
  // through the plain or indexed collector above.
  function stepPathValues(values, seg) {
    const next = [];
    for (let v = 0; v < values.length; v += 1) {
      const cur = values[v];
      if (cur === undefined || cur === null) continue;
      if (seg.indices === undefined) collectPlainKey(cur, seg.key, next);
      else collectIndexedKey(cur, seg, next);
    }
    return next;
  }

  // Collect EVERY value at a dotted path, not just the first. getObjectByPath
  // resolves an ARRAY node to its first element owning the key, so a second
  // collaborator id in a byline/dialog list is invisible to it. This walker
  // fans out across all array elements instead (numeric [idx] segments still
  // select one element). Used by getFlattenByPathAll for channelId/channelName,
  // where ANY listed channel may match (see upstream PR #674).
  function getAllByPath(obj, path) {
    const compiled = compiledPath(path);
    let values = [obj];
    for (let i = 0; i < compiled.length; i += 1) {
      values = stepPathValues(values, compiled[i]);
      if (values.length === 0) return values;
    }
    return values;
  }

  // Like getFlattenByPath, but returns every flattened value across every
  // path in the array — so a blocked collaborator listed second still matches.
  function getFlattenByPathAll(obj, filterPath) {
    if (filterPath === undefined) return [];
    if (typeof filterPath === 'function') {
      const single = flattenRuns(filterPath(obj));
      return single === undefined ? [] : [single];
    }
    const filterPathArr = filterPath instanceof Array ? filterPath : [filterPath];
    const out = [];
    for (let i = 0; i < filterPathArr.length; i += 1) {
      const vals = getAllByPath(obj, filterPathArr[i]);
      for (let j = 0; j < vals.length; j += 1) {
        const flat = flattenRuns(vals[j]);
        if (flat !== undefined) out.push(flat);
      }
    }
    return out;
  }
  // Shared suffix of a "Collaborators" dialog: every listItemViewModel holds
  // one channel (id under rendererContext.onTap, display name under title).
  // COLLAB_DIALOG_LIST_ITEMS_SUFFIX and lockupStackDialog are declared in
  // rules.js (which loads first) so both fragments read the same path.

  // Watch-page videoOwnerRenderer: on a collaboration video the byline's own
  // navigationEndpoint and its attributedTitle both open the same
  // "Collaborators" dialog. The player payload only carries the first channel,
  // so these lists are the sole source for every creator. Both paths are read
  // because YouTube has shipped each shape.
  const OWNER_COLLAB_LIST_ITEMS_PATHS = [
    `navigationEndpoint.${COLLAB_DIALOG_LIST_ITEMS_SUFFIX}`,
    `attributedTitle.commandRuns.onTap.innertubeCommand.${COLLAB_DIALOG_LIST_ITEMS_SUFFIX}`,
  ];

  // Gather every listItemViewModel from one or more dialog list paths. Paths
  // are walked with getAllByPath so arrays along the way (commandRuns) fan
  // out; duplicate lists are harmless because ids/names dedupe downstream.
  function collabListItems(obj, listItemsPaths) {
    const paths = listItemsPaths instanceof Array ? listItemsPaths : [listItemsPaths];
    const items = [];
    for (let p = 0; p < paths.length; p += 1) {
      const lists = getAllByPath(obj, paths[p]);
      for (let l = 0; l < lists.length; l += 1) {
        const list = lists[l];
        if (!(list instanceof Array)) continue;
        for (let i = 0; i < list.length; i += 1) items.push(list[i]);
      }
    }
    return items;
  }

  // Where a dialog listItemViewModel keeps its channel link. Search-result and
  // lockup dialogs use rendererContext.onTap; the watch-page owner dialog has
  // no rendererContext command, carrying the id on the title's commandRuns and
  // on the leading avatar instead. Read all shapes and keep the first per item.
  const COLLAB_ITEM_ID_PATHS = [
    'listItemViewModel.rendererContext.commandContext.onTap.innertubeCommand.browseEndpoint.browseId',
    'listItemViewModel.title.commandRuns.onTap.innertubeCommand.browseEndpoint.browseId',
    'listItemViewModel.leadingAccessory.avatarViewModel.endpoint.innertubeCommand.browseEndpoint.browseId',
  ];

  // Collect every collaborator channel id from a collaborator dialog. Defaults
  // to the lockupViewModel avatar stack; callers on the watch page pass
  // OWNER_COLLAB_LIST_ITEMS_PATHS. Collab videos list one channel per creator,
  // and getFlattenByPath only returns the first channelId it resolves.
  function getCollaboratorChannelIds(obj, listItemsPaths) {
    const listItems = collabListItems(
      obj,
      listItemsPaths === undefined ? lockupStackDialog : listItemsPaths,
    );
    const ids = [];
    const seen = new Set();
    for (let i = 0; i < listItems.length; i += 1) {
      const candidates = getFlattenByPathAll(listItems[i], COLLAB_ITEM_ID_PATHS);
      for (let c = 0; c < candidates.length; c += 1) {
        const id = candidates[c];
        if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  }

  // Collect every collaborator channel NAME from a collaborator dialog. The
  // channelName rule is a single-name function (lockupChannelName), so without
  // this a blocked name listed second never matches — the channelName half of
  // the collab gap (channelId is covered by getCollaboratorChannelIds above).
  // Display name from a collaborator dialog item title: `content` first,
  // runs-joined text second. Undefined when the title carries no name.
  function collabNameOf(title) {
    if (title && typeof title === 'object') {
      if (typeof title.content === 'string' && title.content.length > 0) return title.content;
      const flat = flattenRuns(title);
      if (typeof flat === 'string' && flat.length > 0) return flat;
      return undefined;
    }
    if (typeof title === 'string' && title.length > 0) return title;
    return undefined;
  }

  function getCollaboratorChannelNames(obj, listItemsPaths) {
    const listItems = collabListItems(
      obj,
      listItemsPaths === undefined ? lockupStackDialog : listItemsPaths,
    );
    const names = [];
    const seen = new Set();
    for (let i = 0; i < listItems.length; i += 1) {
      const item = listItems[i] && listItems[i].listItemViewModel;
      if (!item || typeof item !== 'object') continue;
      const name = collabNameOf(item.title);
      if (name === undefined || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
    return names;
  }

  // Every collaborator as an id/name PAIR, read from the same dialog item so
  // an individual "Block <creator>" menu entry targets exactly that channel.
  // The helpers above collect ids and names separately because matching only
  // needs one field; menu entries need the pairing, and index-zipping two
  // independently deduped lists would misattribute creators. Items without an
  // id are skipped (nothing to block); a missing name stays undefined and the
  // label falls back to the id.
  function getCollaboratorChannels(obj, listItemsPaths) {
    const listItems = collabListItems(
      obj,
      listItemsPaths === undefined ? lockupStackDialog : listItemsPaths,
    );
    const channels = [];
    const seenIds = new Set();
    for (let i = 0; i < listItems.length; i += 1) {
      const item = listItems[i];
      const candidates = getFlattenByPathAll(item, COLLAB_ITEM_ID_PATHS);
      let id;
      for (let c = 0; c < candidates.length; c += 1) {
        if (typeof candidates[c] === 'string' && candidates[c].length > 0) {
          id = candidates[c];
          break;
        }
      }
      if (id === undefined || seenIds.has(id)) continue;
      seenIds.add(id);
      const name = collabNameOf(item && item.listItemViewModel && item.listItemViewModel.title);
      channels.push({ id, text: name });
    }
    return channels;
  }

  const pathCache = new Map();

  function compilePathSegment(v) {
    if (!/\[.*\]/.test(v)) return { key: v };
    const indices = [];
    const re = /\[(\d+)\]/g;
    let m;
    while ((m = re.exec(v)) !== null) indices.push(parseInt(m[1], 10));
    const baseMatch = v.match(/^([^[]+)/);
    return { key: baseMatch && baseMatch[1] ? baseMatch[1] : undefined, indices };
  }

  function compiledPath(path) {
    if (path instanceof Array) {
      const out = [];
      for (let i = 0; i < path.length; i += 1) out.push(compilePathSegment(path[i]));
      return out;
    }
    let compiled = pathCache.get(path);
    if (compiled === undefined) {
      compiled = path.split('.').map(compilePathSegment);
      pathCache.set(path, compiled);
    }
    return compiled;
  }

  // THE canonical dotted-path walker (options.js `get` mirrors for options page
  // — cannot import this bundle — MUST stay in sync). Plain tokens own-key lookup
  // (at ARRAY node: FIRST element owning key); token[idx..] lookups then numeric
  // indices in order. Miss returns `def`, so typos/shape changes fail silently.
  // String paths compiled once and cached (see compiledPath/pathCache). Miss
  // sentinel is JSON-impossible reference, so explicit `undefined` still hits.
  const PATH_MISS = {};

  // Plain token (no brackets): own-key lookup, or first array element owning
  // the key. Returns PATH_MISS on a miss, the value (possibly undefined) on
  // a hit.
  function readPlainKey(node, key) {
    if (node instanceof Array) {
      // Manual scan (not .find) — this is the hottest path segment walker.
      for (let i = 0; i < node.length; i += 1) {
        const el = node[i];
        if (el !== null && el !== undefined && has.call(el, key)) return el[key];
      }
      return PATH_MISS;
    }
    if (!node || !has.call(node, key)) return PATH_MISS;
    return node[key];
  }

  // Token with numeric indices: own-key lookup on the token (when present),
  // then indices in order. Out-of-range/negative/non-array reads are misses.
  function readIndexedKey(node, key, indices) {
    let base = node;
    if (key !== undefined) {
      if (!base || !has.call(base, key)) return PATH_MISS;
      base = base[key];
    }
    for (let k = 0; k < indices.length; k += 1) {
      const idx = indices[k];
      if (!Array.isArray(base) || idx < 0 || idx >= base.length) return PATH_MISS;
      base = base[idx];
    }
    return base;
  }

  function getObjectByPath(obj, path, def = undefined) {
    const compiled = compiledPath(path);
    let nextObj = obj;
    for (let i = 0; i < compiled.length; i += 1) {
      const seg = compiled[i];
      nextObj =
        seg.indices === undefined
          ? readPlainKey(nextObj, seg.key)
          : readIndexedKey(nextObj, seg.key, seg.indices);
      if (nextObj === PATH_MISS) return def;
    }
    return nextObj;
  }

  const BROWSE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  // Shared Shorts identity: the /shorts/<id> URL owns the id on every Shorts
  // surface (player responses, reel menus, overlay lifecycle). One regex and
  // two helpers here so custom-filters.js, context-menu.js and
  // shorts-overlay.js cannot drift apart. Defined early (paths.js loads
  // before all three) — later fragments must reuse these, not redeclare.
  const SHORTS_ID_RE = /^\/shorts\/([A-Za-z0-9_-]{11})/;

  // The short on screen, from the /shorts/<id> URL. Undefined off-shorts.
  // Never throws (exotic realms, missing location).
  function currentShortsId() {
    try {
      const match = document.location.pathname.match(SHORTS_ID_RE);
      return match ? match[1] : undefined;
    } catch (e) {
      return undefined;
    }
  }

  // The playing Short: id from the URL above, name from the document title
  // ("<title> - YouTube"). Both missing off-shorts. Fail-open throughout.
  function currentShortsVideo() {
    let id;
    let text;
    try {
      id = currentShortsId();
    } catch (e) {}
    try {
      const title = typeof document.title === 'string' ? document.title : '';
      const name = title.replace(/\s*-\s*YouTube\s*$/, '').trim();
      text = name.length > 0 ? name : undefined;
    } catch (e) {}
    return { id, text };
  }
  // lockupMetadataContent / lockupTitlePath come from rules.js (loaded first).
  const PART_LINK_PATH = 'text.commandRuns.onTap.innertubeCommand.browseEndpoint.browseId';

  // A metadata text node -> channel name, or undefined. Prefers `content`,
  // falls back to runs-joined text (flattenRuns also covers simpleText).
  function channelTextOf(text) {
    if (!text || typeof text !== 'object') return undefined;
    if (typeof text.content === 'string' && text.content.length > 0) return text.content;
    const runs = flattenRuns(text);
    if (typeof runs === 'string' && runs.length > 0) return runs;
    return undefined;
  }

  // New search-result byline (first seen 2026-12-02, captured response): the
  // channel part is an `avatarStack` whose visible name lives on
  // `avatarStackViewModel.text`, not on `part.text`. The legacy text part still
  // ships beside it for view count/age, so the name must be read from the
  // stack first or the channel is misattributed.
  const AVATAR_STACK_LINK_PATHS = [
    'avatarStack.avatarStackViewModel.text.commandRuns.onTap.innertubeCommand.browseEndpoint.browseId',
    'avatarStack.avatarStackViewModel.avatars.decoratedAvatarViewModel.rendererContext.commandContext.onTap.innertubeCommand.browseEndpoint.browseId',
  ];

  // A metadata part's channel name: the avatar-stack byline when present,
  // otherwise the legacy `text` part.
  function partChannelText(part) {
    const stack = getObjectByPath(part, 'avatarStack.avatarStackViewModel');
    const stackName = channelTextOf(stack && stack.text);
    if (stackName !== undefined) return stackName;
    return channelTextOf(part.text);
  }

  // Precise channel signal: the part links to the channel (same browseId path
  // the channelId rule reads), so it survives accessibilityLabel changes.
  function partHasChannelLink(part) {
    if (getObjectByPath(part, 'avatarStack.avatarStackViewModel') !== undefined) {
      for (let i = 0; i < AVATAR_STACK_LINK_PATHS.length; i += 1) {
        const stackLinkId = getObjectByPath(part, AVATAR_STACK_LINK_PATHS[i]);
        if (typeof stackLinkId === 'string' && BROWSE_ID_RE.test(stackLinkId)) return true;
      }
    }
    const linkId = getObjectByPath(part, PART_LINK_PATH);
    return typeof linkId === 'string' && BROWSE_ID_RE.test(linkId);
  }

  // Legacy heuristic: a part with neither accessibilityLabel nor leadingIcon.
  function isBarePart(part) {
    return part.accessibilityLabel === undefined && part.leadingIcon === undefined;
  }

  // Rows a channel name may live in. New search lockups tag every row with a
  // content type (`BYLINE`, `SPACER`, `DESCRIPTION`, ...); only BYLINE is
  // channel attribution, and a DESCRIPTION row is a bare part that the legacy
  // heuristics would otherwise read as the channel name (the reported
  // "channel label shows the video title/description" bug). Rows without the
  // extension predate it, so they stay candidates for older shapes.
  const LOCKUP_CHANNEL_ROW_TYPES = new Set(['METADATA_ROW_CONTENT_TYPE_BYLINE']);

  function lockupRowIsChannelCandidate(row) {
    const contentType = getObjectByPath(row, 'lockupContentMetadataRowExtension.contentType');
    if (typeof contentType !== 'string') return true;
    return LOCKUP_CHANNEL_ROW_TYPES.has(contentType);
  }

  function lockupChannelRows(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i += 1) {
      if (lockupRowIsChannelCandidate(rows[i])) out.push(rows[i]);
    }
    return out;
  }

  // Shared metadataRows walker: first part (in row order) matching `isMatch`
  // that yields text wins.
  function findPartName(rows, isMatch) {
    for (let i = 0; i < rows.length; i += 1) {
      const parts = rows[i] && rows[i].metadataParts;
      if (!Array.isArray(parts)) continue;
      for (let j = 0; j < parts.length; j += 1) {
        const part = parts[j];
        if (!part || typeof part !== 'object' || !isMatch(part)) continue;
        const name = partChannelText(part);
        if (name !== undefined) return name;
      }
    }
    return undefined;
  }

  // Pass 1: the linked channel part (see partHasChannelLink).
  function lockupLinkedChannelName(rows) {
    return findPartName(rows, partHasChannelLink);
  }

  // Pass 1b: link-less channel rows (home-feed/continuation lockups omit the
  // browseEndpoint link). Like NewPipe, read index-first: with 2+ rows the
  // first row's first part is the channel by position. Single-row cards stay
  // undefined — on a channel's own tabs that row is only views/date, and
  // returning it would misread the view count as the channel.
  function lockupFirstRowChannelName(rows) {
    const partRows = [];
    for (let i = 0; i < rows.length; i += 1) {
      const parts = rows[i] && rows[i].metadataParts;
      if (Array.isArray(parts)) partRows.push(parts);
    }
    if (partRows.length < 2) return undefined;
    const first = partRows[0][0];
    if (!first || typeof first !== 'object') return undefined;
    return partChannelText(first);
  }

  // Pass 2: legacy bare-label heuristic (see isBarePart), gated on >= 2 rows
  // so single-row cards can never misread the view count.
  function lockupBareChannelName(rows) {
    if (rows.length < 2) return undefined;
    return findPartName(rows, isBarePart);
  }

  // Pass 3: channel-type lockups (LOCKUP_CONTENT_TYPE_CHANNEL) have no channel
  // row at all — the channel name IS the card title.
  function lockupTitleChannelName(renderer) {
    const contentType = getObjectByPath(renderer, 'contentType');
    if (typeof contentType !== 'string' || !contentType.includes('CHANNEL')) return undefined;
    const title = getObjectByPath(renderer, lockupTitlePath);
    if (typeof title === 'string') return title.length > 0 ? title : undefined;
    return channelTextOf(title);
  }

  // Channel a lockupViewModel card attributes to, or undefined. No static path:
  // channel-less cards (own /videos tab, "From <channel>" shelves) drop channel
  // row, so naive metadataRows path resolves to VIEW COUNT — wrong annotation,
  // false channelName hits. Tries linked -> positional -> bare -> stack -> title
  // in order. Stack is explicit attribution (not positional), so never misreads
  // view count; without it link-less collab rows yield undefined, skipping channelName, letting collaborators through.
  function lockupChannelName(renderer) {
    const rows = getObjectByPath(renderer, lockupMetadataContent);
    if (Array.isArray(rows)) {
      const channelRows = lockupChannelRows(rows);
      const linked = lockupLinkedChannelName(channelRows);
      if (linked !== undefined) return linked;
      const positional = lockupFirstRowChannelName(channelRows);
      if (positional !== undefined) return positional;
      const bare = lockupBareChannelName(channelRows);
      if (bare !== undefined) return bare;
    }
    const stackNames = getCollaboratorChannelNames(renderer);
    if (stackNames.length > 0) return stackNames[0];
    return lockupTitleChannelName(renderer);
  }

  // Index of the metadata part carrying the view count in one row, or -1.
  // Only explicit view signals are trusted: the play-arrow leading icon
  // (current design) or a "views"/"watching" accessibility label (older
  // variants, localized English labels). A channel-less single-row card must
  // never fall back to position — its only part is the age.
  function lockupViewPartIndex(parts) {
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part || typeof part !== 'object') continue;
      const iconName = part.leadingIcon && part.leadingIcon.name;
      if (iconName === 'PLAY_ARROW_OUTLINED') return i;
      const label = part.accessibilityLabel;
      if (typeof label === 'string' && /\bviews?\b|\bwatching\b/i.test(label)) return i;
    }
    return -1;
  }

  // View count of a lockupViewModel card, or undefined. The new home feed
  // collapsed channel + views + age into ONE metadata row (first seen
  // 2026-10-29, home feed), so the legacy `${rows}[1]` position no longer
  // resolves there. The watch rail still ships the 2-row shape; both are
  // walked the same way.
  function lockupViewCount(renderer) {
    const rows = getObjectByPath(renderer, lockupMetadataContent);
    if (!Array.isArray(rows)) return undefined;
    for (let i = 0; i < rows.length; i += 1) {
      const parts = rows[i] && rows[i].metadataParts;
      if (!Array.isArray(parts)) continue;
      const idx = lockupViewPartIndex(parts);
      if (idx !== -1) return channelTextOf(parts[idx].text);
    }
    return undefined;
  }

  // Publish time ("1y ago") sits immediately after the view-count part in the
  // same row, in both the legacy 2-row and the new single-row shape. No view
  // part means no anchor, so return undefined rather than guessing.
  function lockupPublishTime(renderer) {
    const rows = getObjectByPath(renderer, lockupMetadataContent);
    if (!Array.isArray(rows)) return undefined;
    for (let i = 0; i < rows.length; i += 1) {
      const parts = rows[i] && rows[i].metadataParts;
      if (!Array.isArray(parts)) continue;
      const idx = lockupViewPartIndex(parts);
      if (idx === -1) continue;
      const next = parts[idx + 1];
      return next && typeof next === 'object' ? channelTextOf(next.text) : undefined;
    }
    return undefined;
  }

  // Durations are `m:ss` / `h:mm:ss`. Status labels ("New", "LIVE",
  // "Members only") share the badge slots and must never be read as a length.
  const LOCKUP_DURATION_RE = /^\d+(?::\d+){1,2}$/;

  // First duration-shaped badge text under one overlay container shape.
  function lockupDurationIn(overlays, viewModelKey, badgesKey) {
    for (let i = 0; i < overlays.length; i += 1) {
      const viewModel = overlays[i] && overlays[i][viewModelKey];
      const badges = viewModel && viewModel[badgesKey];
      if (!Array.isArray(badges)) continue;
      for (let j = 0; j < badges.length; j += 1) {
        const badge = badges[j] && badges[j].thumbnailBadgeViewModel;
        const text = badge && badge.text;
        if (typeof text === 'string' && LOCKUP_DURATION_RE.test(text)) return text;
      }
    }
    return undefined;
  }

  // Video length of a lockupViewModel card, or undefined. The current design
  // moved it to thumbnailBottomOverlayViewModel.badges[]. The legacy
  // thumbnailOverlayBadgeViewModel.thumbnailBadges[] slot survives on some
  // cards but may hold a top-start status badge ("New"), hence the time-shape
  // guard on both. Both shapes are scanned: fixtures for each are live.
  function lockupVidLength(renderer) {
    const overlays = getObjectByPath(renderer, 'contentImage.thumbnailViewModel.overlays');
    if (!Array.isArray(overlays)) return undefined;
    const bottom = lockupDurationIn(overlays, 'thumbnailBottomOverlayViewModel', 'badges');
    if (bottom !== undefined) return bottom;
    return lockupDurationIn(overlays, 'thumbnailOverlayBadgeViewModel', 'thumbnailBadges');
  }

  // structuredDescriptionVideoLockupRenderer (watch-page description
  // infocards, first seen 2026-10-29) packs views AND age into one string
  // ("71K views · 2 weeks ago"), so neither parseViewCount nor an exact age
  // match works on the raw field. Split once on the separator; each half is
  // returned as-is (undefined when absent), so an unknown locale simply
  // yields undefined instead of mis-parsing.
  function descriptionMetadataParts(renderer) {
    const text = flattenRuns(getObjectByPath(renderer, 'metadataDetails'));
    if (typeof text !== 'string') return undefined;
    const sep = text.search(/[·•]/);
    const views = (sep === -1 ? text : text.slice(0, sep)).trim();
    const age = sep === -1 ? undefined : text.slice(sep + 1).trim();
    return { views: views || undefined, age: age || undefined };
  }

  function descriptionViews(renderer) {
    const parts = descriptionMetadataParts(renderer);
    return parts && parts.views;
  }

  function descriptionPublishTime(renderer) {
    const parts = descriptionMetadataParts(renderer);
    return parts && parts.age;
  }

  // Channel a shortsLockupViewModel card attributes to, or undefined. No
  // byline/avatar link — only signal is protobuf in
  // onTap.innertubeCommand.reelWatchEndpoint.params (URL-encoded base64 embedding
  // UC-prefixed id). Decoded as latin1 and scanned for id, so framing changes
  // outside id bytes cannot break read. No channel name on card (overlayMetadata
  // title + view count only). Minimal base64->latin1 (no atob/Buffer shared);
  // undefined on bad input.
  function base64ToLatin1(input) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const clean = String(input).replace(/[^A-Za-z0-9+/=]/g, '');
    if (clean.length === 0 || clean.length % 4 !== 0) return undefined;
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const a = alphabet.indexOf(clean[i]);
      const b = alphabet.indexOf(clean[i + 1]);
      const c = clean[i + 2] === '=' ? 0 : alphabet.indexOf(clean[i + 2]);
      const d = clean[i + 3] === '=' ? 0 : alphabet.indexOf(clean[i + 3]);
      if (a < 0 || b < 0 || c < 0 || d < 0) return undefined;
      const triple = (a << 18) | (b << 12) | (c << 6) | d;
      out += String.fromCharCode((triple >> 16) & 0xff);
      if (clean[i + 2] !== '=') out += String.fromCharCode((triple >> 8) & 0xff);
      if (clean[i + 3] !== '=') out += String.fromCharCode(triple & 0xff);
    }
    return out;
  }

  // Protobuf params (Shorts reel + live-chat menus) are base64 with either
  // alphabet; normalize URL-safe characters and percent-encoding first.
  function normalizeBase64Params(params) {
    let encoded = params;
    try {
      encoded = decodeURIComponent(params);
    } catch (e) {}
    return encoded.replace(/-/g, '+').replace(/_/g, '/');
  }

  const UC_CHANNEL_ID_RE = /UC[A-Za-z0-9_-]{22}/;

  // First UC-prefixed id inside decoded base64 text, or undefined.
  function ucChannelIdFromText(text) {
    if (typeof text !== 'string') return undefined;
    const match = text.match(UC_CHANNEL_ID_RE);
    return match ? match[0] : undefined;
  }

  function shortsLockupChannelId(renderer) {
    const params = getObjectByPath(
      renderer,
      'onTap.innertubeCommand.reelWatchEndpoint.params',
    );
    if (typeof params !== 'string' || params.length === 0) return undefined;
    return ucChannelIdFromText(base64ToLatin1(normalizeBase64Params(params)));
  }

  // Channel owning current page (channel pages only), remembered from last
  // payload carrying page metadata. Cards on channel's own tabs omit per-card
  // attribution (no avatar/channel row), so without this neither filtering nor
  // context menu can tell they belong to page's channel. Continuations carry
  // no metadata, hence cache; cleared on navigation (see hooks.js
  // yt-navigate-start), set only from real channelMetadataRenderer.
  let pageChannel = null;

  function rememberPageChannel(root) {
    if (!root || typeof root !== 'object') return;
    const md = getObjectByPath(root, 'metadata.channelMetadataRenderer');
    if (!md || typeof md !== 'object') return;
    if (typeof md.externalId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(md.externalId)) return;
    const title = typeof md.title === 'string' ? md.title : flattenRuns(md.title);
    pageChannel = {
      id: md.externalId,
      name: typeof title === 'string' && title.length > 0 ? title : undefined,
    };
  }

  // parseTime() sentinel values:
  //   -1 = time string could not be parsed (matchFilterProperties treats any
  //        vidLen <= 0 as "no duration constraint", so -1 just never matches)
  //   -2 = the literal 'SHORTS' marker YouTube uses as duration text; a Short
  //        has no real time, so the shorts option decides on its own
  const INVALID_TIME = -1;
  const SHORTS_TIME = -2;

  function parseTime(timeStr) {
    if (timeStr === BLOCKTUBE_CONSTS.SHORTS.MARKER) {
      return SHORTS_TIME;
    }
    const parts = String(timeStr)
      .split(':')
      .map((x) => parseInt(x, 10));
    switch (parts.length) {
      case 3: {
        return parts[0] * 60 * 60 + parts[1] * 60 + parts[2];
      }
      case 2: {
        return parts[0] * 60 + parts[1];
      }
      case 1: {
        return parts[0];
      }
      default: {
        return INVALID_TIME;
      }
    }
  }

// Suffix -> multiplier table, hoisted so parseViewCount doesn't rebuild it
// for every view count it normalizes.
// prettier-ignore
const VIEW_COUNT_MULTIPLIERS = {
  k: 1e3, thousand: 1e3,
  m: 1e6, million:  1e6,
  b: 1e9, billion:  1e9,
};

/**
 * Parses a view count string (e.g., "1.5M views", "No views", "100K", "2 million views") into an integer.
 * @param {string} s - The input string to parse.
 * @returns {number|undefined} The exact view count as a number, or undefined if invalid.
 */
function parseViewCount(s) {
  if (typeof s !== 'string') return undefined;

  // Normalize spaces (including &nbsp;) and convert to lowercase
  const clean = s.replace(/\u00a0/g, ' ').trim().toLowerCase();
  if (clean === '') return undefined;

  // 1. Handle zero views case ("No views", "No view", any spacing/casing)
  if (/^no\s+views?$/.test(clean)) {
    return 0;
  }

  // 2. Match patterns like "1.5 million views", "100K views", or just "100K"
  // Group 1: The numeric part (digits, dots, commas)
  // Group 2: The multiplier suffix (thousand/million/billion or k/m/b)
  const match = clean.match(/^([\d,.]+)\s*(thousand|million|billion|[kmb])?(?:\s+views?)?$/);
  if (!match) return undefined;

  const numStr = match[1];
  const multiplierStr = match[2];

  // Reject malformed numbers ("1.2.3") that parseFloat would silently truncate
  if ((numStr.match(/\./g) || []).length > 1) return undefined;

  // Convert string to float (remove thousands-separator commas)
  const num = parseFloat(numStr.replace(/,/g, ''));
  if (Number.isNaN(num)) return undefined;

  // Map suffixes to their corresponding numeric multipliers.
  const factor = multiplierStr ? VIEW_COUNT_MULTIPLIERS[multiplierStr] : 1;
  if (factor === undefined) return undefined;

  return Math.round(num * factor);
}

  // !! Shared DOM/event helpers
  // Composed path of a press event (falls back to the target). Used by the
  // live-chat and comment anchor trackers so both read the same way.
  function eventPathOf(event) {
    if (event && typeof event.composedPath === 'function') return event.composedPath();
    return [event && event.target];
  }

  // Assign a style-property map to an element, ignoring hostile/absent nodes.
  // Shared by the shorts overlay and the comment/live-chat dialogs (both used
  // to carry their own copy of this loop).
  function assignStyleProps(el, props) {
    try {
      const style = el.style;
      for (const key of Object.keys(props)) style[key] = props[key];
    } catch (e) {}
  }

  // Page theme probe: YouTube's `dark` attribute first, then the OS setting.
  // Shared by the live-chat and comment fallback menus (previously duplicated).
  function pagePrefersDark() {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        if (typeof document.documentElement.hasAttribute === 'function') {
          if (document.documentElement.hasAttribute('dark')) return true;
        }
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    } catch (e) {}
    return false;
  }

  const MENU_LABEL_RE = /more|action|menu/i;

  // True when a node's aria-label marks it as a menu/`...` control.
  function hasMenuLabel(node) {
    if (!node || typeof node.getAttribute !== 'function') return false;
    return MENU_LABEL_RE.test(node.getAttribute('aria-label') || '');
  }
