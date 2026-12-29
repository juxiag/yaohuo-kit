// ==UserScript==
// @name         Yaohuo Kit 妖火增强脚本 [Beta]
// @namespace    https://github.com/juxiag/yaohuo-kit/beta
// @version      1.11.16-beta.63
// @author       juxiag
// @description  妖火网轻量增强脚本：多套楼中楼视觉风格切换（经典默认/Reddit/精致卡片/极简阅读）、重复/复读回复智能聚合折叠、PC/移动端全适配、弹框秒开看帖、100%原版回复框、一键保存帖子（MD/PDF/HTML/长图）、类TG多图宫格、代码一键复制、更新检查（零外部CDN依赖，绝不自动回复）
// @license      GPL-3.0
// @icon         https://yaohuo.me/favicon.ico
// @homepage     https://github.com/juxiag/yaohuo-kit
// @homepageURL  https://github.com/juxiag/yaohuo-kit
// @supportURL   https://github.com/juxiag/yaohuo-kit/issues
// @downloadURL  https://raw.githubusercontent.com/juxiag/yaohuo-kit/beta/yaohuo-kit.beta.user.js
// @updateURL    https://raw.githubusercontent.com/juxiag/yaohuo-kit/beta/yaohuo-kit.beta.user.js
// @match        https://yaohuo.me/*
// @match        https://*.yaohuo.me/*
// @grant        GM_addStyle
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  if (window.__YAOHUO_NEXT_LOADED__) return;
  window.__YAOHUO_NEXT_LOADED__ = true;

  // ==================== 常量与枚举 ====================
  const PageType = {
    Home: 'Home',
    ForumIndex: 'ForumIndex',
    List: 'List',
    Post: 'Post',
    Replies: 'Replies',
    Member: 'Member',
    Inbox: 'Inbox',
    MyFile: 'MyFile'
  };

  const CommentDisplayType = {
    FloorInFloorNoCallUser: 0, // 楼中楼（隐藏重复引用）
    FloorInFloor: 1,           // 楼中楼（保留引用）
    FloorInFloorNested: 2,     // 冗余楼中楼
    New: 3,                    // 最新（倒序）
    OnlyOp: 4,                 // 只看楼主
    Origin: 5                  // 妖火原版（正序）
  };

  const SCRIPT_VERSION = (typeof GM_info !== 'undefined' && GM_info && GM_info.script && GM_info.script.version) || '1.11.16-beta.63';
  const IS_UNREAD_LIST_PAGE = (() => {
    try {
      return location.pathname.toLowerCase().includes('/bbs/book_list.aspx') &&
        new URLSearchParams(location.search).get('yhn_unread') === '1';
    } catch (_) { return false; }
  })();
  if (IS_UNREAD_LIST_PAGE && document.documentElement) {
    document.documentElement.classList.add('yhn-unread-page-mode');
  }
  const RAW_SCRIPT_URL = 'https://raw.githubusercontent.com/juxiag/yaohuo-kit/beta/yaohuo-kit.beta.user.js';
  const FAB_LABEL = '⚙ Yaohuo Kit Beta';
  const STORAGE_PREFIX = 'yaohuo-beta-';

  const STORAGE_KEYS = {
    CONFIG: STORAGE_PREFIX + 'config-v1',
    TAGS: STORAGE_PREFIX + 'tags-v1',
    CACHE: STORAGE_PREFIX + 'post-cache-v1',
    UPDATE: STORAGE_PREFIX + 'update-v1',
    QUICK_REPLIES: STORAGE_PREFIX + 'quick-replies-v1',
    RANDOM_EMOJI_POOL: STORAGE_PREFIX + 'random-emoji-pool-v1',
    NATIVE_EMOJI_CACHE: STORAGE_PREFIX + 'native-emoji-cache-v1',
    UID: STORAGE_PREFIX + 'uid',
    USERNAME: STORAGE_PREFIX + 'uname'
  };
  const DEFAULT_QUICK_REPLIES = [
    { text: '已阅' },
    { text: '又偷撸' },
    { text: '牛逼' },
    { text: '插眼cy' },
    { text: '我有一个朋友' },
    { text: '+30' },
    { text: '谢谢分享' },
    { text: '射射谢了' }
  ];
  const FAV_STORAGE_KEY = STORAGE_PREFIX + 'favs-v1';

  function loadFavIds() {
    try {
      const raw = localStorage.getItem(FAV_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.map(String));
      }
    } catch (e) {}
    return new Set();
  }

  function saveFavIds(set) {
    try {
      const arr = Array.from(set).slice(-500);
      localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(arr));
    } catch (e) {}
  }

  // ==================== GM 兼容包装 ====================
  const gmAddStyle = (css) => {
    try {
      if (typeof GM_addStyle === 'function') {
        GM_addStyle(css);
        return;
      }
    } catch (e) {}
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };

  const gmOpenInTab = (url, active = false) => {
    try {
      if (typeof GM_openInTab === 'function') {
        GM_openInTab(url, { active });
        return;
      }
    } catch (e) {}
    window.open(url, '_blank', 'noopener');
  };

  const gmRegisterMenu = (name, fn) => {
    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(name, fn);
      }
    } catch (e) {}
  };

  // ==================== 工具函数 ====================
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const escHtml = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const stopEvent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const parseHtmlToDoc = (htmlText) => new DOMParser().parseFromString(htmlText, 'text/html');

  function getDefaultConfig() {
    return {
      showToolbar: true,
      showTopNav: true,
      enableHomeAssetBar: true,
      enableHomeWorkbench: true,
      enableReadMarks: true,
      enableReadFloorProgress: false,
      unreadListSource: 'all', // all | hot
      autoOpenDetail: true,
      openTag: true,
      closePostDetailBySpace: true,
      contentAutoCollapse: true,
      autoCollapseImages: true,
      groupDuplicateReplies: true,
      collapseEatMeatReplies: true,
      detectKfcCrazyThursday: true,
      enableBlessingFx: true,
      enablePlus1: true,
      enableQuickReply: true,
      quickReplyPosition: 'replyBox', // replyBox | postBottom | both
      quickReplyInstantSend: false,
      quickReplyRandomEmoji: true,
      quickReplyAutoSort: true,
      voteAutoPreview: false,
      voteAutoSort: true,
      autoRefreshReplies: true,
      openMode: 'modal', // modal | newTab | default
      commentDisplayType: CommentDisplayType.FloorInFloorNoCallUser,
      commentSortDesc: false,
      newTabOpenActive: false,
      base64: true,
      postWidth: '',
      customBgColor: '',
      maxAutoFetchPages: 4,
      takeOverInbox: true,
      uiStyle: 'default', // default | reddit | card | minimal
      redditLineMode: 'pair', // default | pair
      themeMode: 'auto', // auto | light | dark
      fontSize: 'normal', // compact | normal | comfort | large
      replyTimeFormat: 'relative' // exact | relative
    };
  }

  function loadConfig() {
    const def = getDefaultConfig();
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = Object.assign(def, parsed);
        // 迁移旧版互斥的「最新/只看楼主」枚举到正交配置
        if (merged.commentDisplayType === CommentDisplayType.New) {
          merged.commentDisplayType = CommentDisplayType.FloorInFloorNoCallUser;
          if (parsed.commentSortDesc === undefined) merged.commentSortDesc = true;
        } else if (merged.commentDisplayType === CommentDisplayType.OnlyOp) {
          merged.commentDisplayType = CommentDisplayType.FloorInFloorNoCallUser;
        }
        // 兼容旧版开关配置自动迁移为 openMode
        if (!parsed.openMode) {
          if (parsed.clickPostItemOpenDetail === false) {
            merged.openMode = parsed.newTabOpen ? 'newTab' : 'default';
          } else {
            merged.openMode = 'modal';
          }
        }
        return merged;
      }
    } catch (e) {}
    return def;
  }

  function saveConfig(cfg) {
    try { localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(cfg)); } catch (e) {}
  }

  function normalizeQuickReplyItem(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const text = raw.trim().slice(0, 60);
      return text ? { text } : null;
    }
    const text = String(raw.text || '').trim().slice(0, 60);
    const ubb = String(raw.ubb || '').trim().slice(0, 600);
    const thumb = String(raw.thumb || '').trim().slice(0, 500);
    if (!text && !ubb) return null;
    const item = { text };
    if (ubb && ubb !== text) item.ubb = ubb;
    if (thumb) item.thumb = thumb;
    const hits = Number(raw.hits);
    if (Number.isFinite(hits) && hits > 0) item.hits = Math.floor(hits);
    const lastUsed = Number(raw.lastUsed);
    if (Number.isFinite(lastUsed) && lastUsed > 0) item.lastUsed = Math.floor(lastUsed);
    return item;
  }

  function loadQuickReplies() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.QUICK_REPLIES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clean = parsed.map(normalizeQuickReplyItem).filter(Boolean);
          if (clean.length) return clean;
        }
      }
    } catch (e) {}
    return DEFAULT_QUICK_REPLIES.map((x) => ({ ...x }));
  }

  function saveQuickReplies(list) {
    try {
      const clean = (Array.isArray(list) ? list : []).map(normalizeQuickReplyItem).filter(Boolean).slice(0, 50);
      localStorage.setItem(STORAGE_KEYS.QUICK_REPLIES, JSON.stringify(clean));
    } catch (e) {}
  }

  function loadRandomEmojiPool() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.RANDOM_EMOJI_POOL);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((x) => x && typeof x.ubb === 'string' && x.ubb.trim())
            .map((x) => ({
              ubb: x.ubb.trim().slice(0, 500),
              thumb: String(x.thumb || '').trim().slice(0, 500),
              label: String(x.label || '').trim().slice(0, 40)
            }))
            .slice(0, 120);
        }
      }
    } catch (e) {}
    return [];
  }

  function saveRandomEmojiPool(list) {
    try {
      const clean = (Array.isArray(list) ? list : [])
        .filter((x) => x && x.ubb)
        .slice(0, 120);
      localStorage.setItem(STORAGE_KEYS.RANDOM_EMOJI_POOL, JSON.stringify(clean));
    } catch (e) {}
  }

  function loadTags() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TAGS);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {};
  }

  function saveTags(tags) {
    const clean = {};
    Object.keys(tags).forEach((k) => {
      if (Array.isArray(tags[k]) && tags[k].length) clean[k] = tags[k];
    });
    try { localStorage.setItem(STORAGE_KEYS.TAGS, JSON.stringify(clean)); } catch (e) {}
  }

  const cacheCutoff = () => Date.now() - 3 * 24 * 3600 * 1000;

  function loadPostCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      const cutoff = cacheCutoff();
      const out = {};
      Object.keys(parsed).forEach((k) => {
        if (parsed[k] && parsed[k].ts > cutoff) out[k] = parsed[k];
      });
      return out;
    } catch (e) {
      return {};
    }
  }

  function savePostCache(cache) {
    try {
      const cutoff = cacheCutoff();
      const keys = Object.keys(cache).filter((k) => {
        if (cache[k].ts > cutoff) return true;
        delete cache[k];
        return false;
      });
      if (keys.length > 120) {
        keys.sort((a, b) => cache[b].ts - cache[a].ts);
        keys.slice(100).forEach((k) => delete cache[k]);
      }
      localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(cache));
    } catch (e) {}
  }

  function getDefaultPost(extra = {}) {
    return Object.assign({
      id: '',
      classid: '',
      siteid: '1000',
      href: '',
      title: '',
      contentHtml: '',
      endNotice: '',
      unavailableNotice: '',
      unavailableBackUrl: '',
      paibiHtml: '',
      xuanshangHtml: '',
      vote: null,
      createDate: '',
      rewardTotal: '',
      clickCount: 0,
      replyCount: 0,
      totalReplies: 0,
      totalPages: 1,
      loadedPages: 1,
      hasMorePages: false,
      nextPageToLoad: 2,
      node: { title: '', url: '' },
      member: { username: '', uid: '', level: '', isOnline: false, medalsHtml: '' },
      actions: { reportUrl: '', rewardUrl: '', adminUrl: '', allRepliesUrl: '', favForm: null, replyForm: null },
      isFavorite: false,
      replyList: [],
      nestedReplies: [],
      byFloor: new Map(),
      completedAhead: new Set()
    }, extra);
  }

  function detectPageType(loc = window.location) {
    const pathname = (loc.pathname || '').toLowerCase();
    const params = new URLSearchParams(loc.search || '');
    if (pathname === '/' || pathname === '/default.aspx') return { pageType: PageType.Home, pageData: {} };
    if (pathname === '/bbs/' || pathname === '/bbs/default.aspx') return { pageType: PageType.ForumIndex, pageData: {} };
    const bbsMatch = pathname.match(/^\/bbs-(\d+)\.html$/i);
    if (bbsMatch) return { pageType: PageType.Post, pageData: { id: bbsMatch[1], classid: params.get('classid') || '' } };
    if (pathname.includes('/bbs/book_view.aspx')) return { pageType: PageType.Post, pageData: { id: params.get('id') || '', classid: params.get('classid') || '' } };
    if (pathname.includes('/bbs/book_list')) return { pageType: PageType.List, pageData: { classid: params.get('classid') || '0' } };
    if (pathname.includes('/bbs/book_re.aspx')) return { pageType: PageType.Replies, pageData: { id: params.get('id') || '', classid: params.get('classid') || '' } };
    if (pathname.includes('/bbs/userinfo.aspx')) return { pageType: PageType.Member, pageData: { uid: params.get('touserid') || '' } };
    if (pathname.includes('/bbs/messagelist.aspx')) return { pageType: PageType.Inbox, pageData: {} };
    if (pathname.includes('/myfile.aspx')) return { pageType: PageType.MyFile, pageData: {} };
    return { pageType: null, pageData: {} };
  }

  function safeResolveUrl(raw, base = location.origin) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      return new URL(trimmed, base).href;
    } catch (_) {
      return '';
    }
  }

  function parseTopicLink(a) {
    if (!a || !a.href) return null;
    try {
      const u = new URL(a.href, location.origin);
      if (u.origin !== location.origin) return null;
      const m = u.pathname.match(/^\/bbs-(\d+)\.html$/i);
      if (m) return { id: m[1], href: u.href, title: (a.textContent || '').trim() };
      if (u.pathname.toLowerCase().includes('/bbs/book_view.aspx')) {
        const id = u.searchParams.get('id');
        if (id) return { id, href: u.href, title: (a.textContent || '').trim() };
      }
    } catch (e) {}
    return null;
  }

  const TOOL_ICON_REPLY = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  const TOOL_ICON_STAR = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
  const TOOL_ICON_STAR_FILLED = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
  const TOOL_ICON_REWARD = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.8 9A2 2 0 0 0 13 8h-2a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-2a2 2 0 0 1-1.8-1"/><path d="M12 6v2m0 8v2"/></svg>';
  const TOOL_ICON_MANAGE = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
  const TOOL_ICON_LINK = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  const TOOL_ICON_SAVE = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>';
  const TOOL_ICON_REPORT = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  const TOOL_ICON_ORIGIN = '<svg class="yhn-tool-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';

  function renderFavToolInnerHtml(post) {
    if (!post || !post.isFavorite) {
      return `${TOOL_ICON_STAR}<span>收藏</span>`;
    }
    const label = post.favCatName
      ? escHtml(post.favCatName)
      : (post.actions && post.actions.favForm && post.actions.favForm.canUnfav ? '取消收藏' : '已收藏');
    return `${TOOL_ICON_STAR_FILLED}<span>${label}</span>`;
  }

  function getListPageTopics() {
    const seen = new Set();
    const list = [];
    const anchors = document.querySelectorAll('a[href]');
    for (const a of anchors) {
      if (a.closest('#yh-next-app, #yh-dock, #yhn-dock, .yh-dock, #yh-setting-overlay')) continue;
      const t = parseTopicLink(a);
      if (!t || seen.has(t.id)) continue;
      seen.add(t.id);
      list.push(t);
    }
    return list;
  }

  function navigateAdjacentListPost(delta) {
    if (!state.showDetail || state.isStandalone || !state.post || !state.post.id) return false;
    const topics = getListPageTopics();
    if (!topics.length) return false;
    const curId = String(state.post.id);
    const idx = topics.findIndex((t) => String(t.id) === curId);
    if (idx < 0) {
      showToast('当前帖子不在本页列表中', 'info');
      return false;
    }
    const nextIdx = idx + delta;
    if (nextIdx < 0) {
      showToast('已经是本页第一帖', 'info');
      return true;
    }
    if (nextIdx >= topics.length) {
      showToast('已经是本页最后一帖', 'info');
      return true;
    }
    const target = topics[nextIdx];
    openPostDetail(target.id, target.href, target.title, false);
    return true;
  }

  function detectCurrentUser() {
    const user = { isLogin: false, uid: '', username: '' };
    const spaceLink = document.querySelector('a[href*="/bbs/userinfo.aspx?touserid="]');
    const myFileLink = document.querySelector('a[href="/myfile.aspx"], a[href*="/bbs/messagelist.aspx"]');
    if (spaceLink && (document.querySelector('div.top2') || myFileLink)) {
      const m = spaceLink.getAttribute('href').match(/touserid=(\d+)/i);
      if (m) user.uid = m[1];
      user.isLogin = true;
    }
    const welcome = document.querySelector('div.welcome');
    if (welcome && welcome.textContent.includes('欢迎您：')) {
      const m = welcome.textContent.match(/欢迎您：([^\s]+)/);
      if (m) user.username = m[1];
      user.isLogin = true;
    }
    if (document.querySelector('form[name="f"][action*="book_re.aspx"]')) {
      user.isLogin = true;
    }
    if (user.uid) {
      try { localStorage.setItem(STORAGE_KEYS.UID, user.uid); } catch (e) {}
    } else {
      try { user.uid = localStorage.getItem(STORAGE_KEYS.UID) || ''; } catch (e) {}
    }
    if (user.username) {
      try { localStorage.setItem(STORAGE_KEYS.USERNAME, user.username); } catch (e) {}
    } else {
      try { user.username = localStorage.getItem(STORAGE_KEYS.USERNAME) || ''; } catch (e) {}
    }
    return user;
  }

  function isDarkMode(themeMode) {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function isContentImage(img) {
    if (!img || img.tagName !== 'IMG') return false;
    if (img.closest('.CopyButton, .CopyIcon')) return false;
    const src = img.getAttribute('src') || '';
    if (img.classList.contains('ubbemoji')) return false;
    if (/(^|\/)(face|NetCSS\/Emoji|NetCSS\/SVG|NetImages|XinZhang|bbs\/medal)\//i.test(src)) return false;
    const w = Number(img.getAttribute('width') || 0);
    if (w > 0 && w <= 64) return false;
    return true;
  }

  // 将连续多图（含 UBB 直出图、<a>包图、以及 .attachment-plain 附件图）整理为类 TG 横排宫格
  function buildTelegramImageAlbums(container) {
    if (!container || !state.config.autoCollapseImages) return;
    const MAX_VISIBLE = 6;

    const createAlbumNode = (imgEntries, opts = {}) => {
      const { allowPortraitAuto = true, forceFoldBar = false } = opts;
      const total = imgEntries.length;
      const hiddenCount = Math.max(0, total - MAX_VISIBLE);
      const visibleCount = Math.min(total, MAX_VISIBLE);
      const gridClass = (total === 2 || total === 4) ? 'cols-2' : 'cols-3';
      const isSmallSet = allowPortraitAuto && total <= 3;

      const album = document.createElement('div');
      album.className = `yhn-tg-album ${hiddenCount > 0 || forceFoldBar ? 'is-collapsed has-footer' : ''} ${total >= 2 ? 'is-swipeable' : ''} ${isSmallSet ? 'is-natural' : ''}`;
      album.dataset.total = String(total);
      album.dataset.albumId = `alb_${Math.random().toString(36).slice(2, 9)}`;

      const grid = document.createElement('div');
      grid.className = `yhn-tg-grid ${gridClass}`;

      const ratios = new Array(total).fill(null);
      const dims = new Array(total).fill(null);
      const tiles = [];
      // 智能适配多图展示：
      // 1) 2~3张图默认进入自然比例模式（is-natural），保留完整画面不强裁（二维码/手机截图/小图均不截半），仅对超长拼接长图（高宽比>=2.8）单张封顶并标「长图」
      // 2) 4张及以上多图若全部为竖图（高宽比>=1.15且<=3.5），也进入自然竖图模式，否则保持紧凑宫格
      // 3) 若自然模式中包含表情/小图标（<=120x120），自动切换紧凑流式排列避免强行拉大
      const syncAlbumPortraitMode = () => {
        const visibleRatios = ratios.slice(0, visibleCount);
        const allLoaded = visibleCount > 0 && visibleRatios.every((r) => typeof r === 'number');
        let portrait = false;
        let natural = isSmallSet;
        if (allowPortraitAuto && allLoaded) {
          const minR = Math.min(...visibleRatios);
          const maxR = Math.max(...visibleRatios);
          portrait = minR >= 1.15 && maxR <= 3.5;
          if (portrait) natural = true;
        }
        const hasSmallImg = natural && dims.slice(0, visibleCount).some((d) => d && d.w <= 120 && d.h <= 120);
        album.classList.toggle('is-portrait', portrait);
        album.classList.toggle('is-natural', natural);
        album.classList.toggle('has-small-img', hasSmallImg);
        tiles.forEach((tile, idx) => {
          const ratio = ratios[idx];
          const isUltraLong = natural && typeof ratio === 'number' && ratio >= 2.8;
          tile.classList.toggle('is-long-tile', isUltraLong);
          const wantBadge = (isUltraLong) || (!natural && typeof ratio === 'number' && ratio >= 2.2);
          const existing = tile.querySelector('.yhn-tg-long-badge');
          if (wantBadge && !existing) {
            const badge = document.createElement('span');
            badge.className = 'yhn-tg-long-badge';
            badge.textContent = '长图';
            tile.appendChild(badge);
          } else if (!wantBadge && existing) {
            existing.remove();
          }
        });
      };

      imgEntries.forEach((entry, idx) => {
        const tile = document.createElement('div');
        tile.className = `yhn-tg-tile ${idx >= MAX_VISIBLE ? 'yhn-tg-extra' : ''}`;
        tile.dataset.albumIndex = String(idx);

        const cleanImg = document.createElement('img');
        cleanImg.src = entry.src;
        cleanImg.setAttribute('referrerpolicy', 'no-referrer');
        cleanImg.setAttribute('loading', 'lazy');
        cleanImg.setAttribute('decoding', 'async');
        cleanImg.className = 'yhn-tg-img';
        tile.appendChild(cleanImg);
        tiles[idx] = tile;
        if (allowPortraitAuto) {
          const onLoad = () => {
            if (!cleanImg.naturalWidth || !cleanImg.naturalHeight) return;
            dims[idx] = { w: cleanImg.naturalWidth, h: cleanImg.naturalHeight };
            ratios[idx] = cleanImg.naturalHeight / Math.max(1, cleanImg.naturalWidth);
            syncAlbumPortraitMode();
          };
          if (cleanImg.complete && cleanImg.naturalWidth > 0) onLoad();
          else cleanImg.addEventListener('load', onLoad, { once: true });
        }

        if (entry.note) {
          const cap = document.createElement('div');
          cap.className = 'yhn-tg-cap';
          cap.textContent = entry.note;
          tile.appendChild(cap);
        }

        if (hiddenCount > 0 && idx === MAX_VISIBLE - 1) {
          const moreOverlay = document.createElement('div');
          moreOverlay.className = 'yhn-tg-more-mask';
          moreOverlay.textContent = `+${hiddenCount}`;
          moreOverlay.dataset.tgExpand = '1';
          tile.appendChild(moreOverlay);
        }
        grid.appendChild(tile);
      });

      album.appendChild(grid);

      if (hiddenCount > 0) {
        const footer = document.createElement('div');
        footer.className = 'yhn-tg-footer';
        footer.innerHTML = `<span class="yhn-tg-count">🖼️ 共 ${total} 张图片（已折叠 ${hiddenCount} 张）</span><span class="yhn-tg-toggle" data-tg-toggle="1">展开全部 ▾</span>`;
        album.appendChild(footer);
      }
      return album;
    };

    // 1. 先处理妖火附件图片容器 .attachment-plain（如 bbs-1617027.html 的多张竖长截图）
    container.querySelectorAll('.attachment-plain').forEach((plain) => {
      const infos = Array.from(plain.querySelectorAll('.attachmentinfo'));
      const entries = [];
      infos.forEach((info) => {
        const im = info.querySelector('.attachmentimage img, img');
        if (im && isContentImage(im)) {
          const noteEl = info.querySelector('.attachmentNote');
          entries.push({
            src: im.getAttribute('src') || im.src,
            isPortrait: im.classList.contains('yh-portrait'),
            note: noteEl ? noteEl.textContent.trim() : ''
          });
        }
      });
      if (entries.length >= 2) {
        const album = createAlbumNode(entries);
        plain.parentNode.insertBefore(album, plain);
        plain.remove();
      }
    });

    // 2. 再处理连续的直出 <img> 或 <a><img></a> 节点（允许中间间隔空白文本或 <br>）
    const extractDirectImg = (node) => {
      if (node.nodeType !== 1) return null;
      if (isContentImage(node)) return node;
      if (node.tagName === 'A' && node.children.length === 1 && isContentImage(node.children[0])) {
        return node.children[0];
      }
      return null;
    };

    const children = Array.from(container.childNodes);
    const runs = [];
    let currentRun = [];

    const flushRun = () => {
      const imgs = currentRun.map((n) => extractDirectImg(n)).filter(Boolean);
      if (imgs.length >= 2) {
        runs.push({ nodes: currentRun.slice(), imgs });
      }
      currentRun = [];
    };

    children.forEach((node) => {
      if (extractDirectImg(node)) {
        currentRun.push(node);
      } else if (
        currentRun.length > 0 &&
        ((node.nodeType === 3 && !node.textContent.trim()) ||
         (node.nodeType === 1 && node.tagName === 'BR'))
      ) {
        currentRun.push(node);
      } else {
        flushRun();
      }
    });
    flushRun();

    runs.forEach(({ nodes, imgs }) => {
      const entries = imgs.map((im) => ({
        src: im.getAttribute('src') || im.src,
        isPortrait: im.classList.contains('yh-portrait'),
        note: ''
      }));
      const album = createAlbumNode(entries);
      const firstNode = nodes[0];
      if (firstNode && firstNode.parentNode) {
        firstNode.parentNode.insertBefore(album, firstNode);
        nodes.forEach((n) => n.remove());
      }
    });

  }

  // 主帖正文单图/穿插大图：标记独立块级排版，并在图片加载后识别竖屏图（原版前端动态加 .yh-portrait，fetch 的静态 HTML 没有）
  function enhancePostBodyImages(container) {
    if (!container) return;
    container.querySelectorAll('img').forEach((im) => {
      if (im.closest('.yhn-tg-album') || !isContentImage(im)) return;
      im.classList.add('yhn-article-img');
      if (im.hasAttribute('width') || im.hasAttribute('height')) return;
      const syncPortrait = () => {
        if (!im.naturalWidth || !im.naturalHeight) return;
        im.classList.toggle('yh-portrait', im.naturalHeight > im.naturalWidth);
      };
      if (im.complete && im.naturalWidth > 0) syncPortrait();
      else im.addEventListener('load', syncPortrait, { once: true });
    });
  }

  function prepareImages(dom) {
    if (!dom) return;
    dom.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (a.children.length === 0 && a.textContent.trim() === href && /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(href)) {
        const img = document.createElement('img');
        img.src = href;
        img.setAttribute('referrerpolicy', 'no-referrer');
        a.textContent = '';
        a.appendChild(img);
      }
    });
    dom.querySelectorAll('img').forEach((im) => {
      if (!im.getAttribute('loading')) im.setAttribute('loading', 'lazy');
      if (!im.getAttribute('decoding')) im.setAttribute('decoding', 'async');
    });
  }

  // ==================== 妖火解析器 ====================
  const YaohuoParser = {
    parsePostDocument(doc, post) {
      const titleBar = doc.querySelector('div.title');
      if (titleBar) {
        const boardLinks = titleBar.querySelectorAll('a[href*="book_list.aspx"]');
        if (boardLinks.length) {
          const lastBoard = boardLinks[boardLinks.length - 1];
          post.node.title = lastBoard.textContent.trim();
          post.node.url = lastBoard.getAttribute('href') || '/bbs/';
          const cm = post.node.url.match(/classid=(\d+)/i);
          if (cm && !post.classid) post.classid = cm[1];
        }
      }

      const contentBox = doc.querySelector('#book-view-content') || doc.querySelector('div.content');
      if (!contentBox && !doc.querySelector('.bbscontent')) {
        const titleEl = doc.querySelector('div.title');
        const titleText = titleEl ? titleEl.textContent.trim() : '';
        const tipEl = doc.querySelector('.tip') || Array.from(doc.querySelectorAll('.tipmini'))
          .find((el) => !el.closest('.viewContent, .recontent, .reline, .forum-post'));
        const tipText = tipEl ? tipEl.textContent.trim() : '';
        const titleHint = /温馨提示|提示信息/.test(titleText);
        const tipHint = /已删除|没有权限|不存在|已被删除|无法查看|审核中|无权/.test(tipText);
        if (tipEl && tipText && (titleHint || tipHint)) {
          post.unavailableNotice = tipText;
          const backLink = doc.querySelector('.btBox a[href*="book_list.aspx"]');
          if (backLink) post.unavailableBackUrl = backLink.getAttribute('href') || '';
          if (!post.title || /^(提示信息|温馨提示)(?:\s*-\s*妖火茶馆)?$/.test(post.title.trim())) {
            post.title = '帖子已删除或无权限';
          }
          post.contentHtml = '';
          return [];
        }
      }
      if (contentBox) {
        const paibi = contentBox.querySelector('.paibi');
        post.paibiHtml = paibi ? paibi.outerHTML : '';
        const xuanshang = contentBox.querySelector('.xuanshang');
        post.xuanshangHtml = xuanshang ? xuanshang.outerHTML : '';

        const postInfo = contentBox.querySelector('.Postinfo');
        if (postInfo) {
          const cloneInfo = postInfo.cloneNode(true);
          const yue = cloneInfo.querySelector('.yueduliang');
          if (yue) {
            const m = yue.textContent.match(/(\d+)/);
            if (m) post.clickCount = Number(m[1]);
            yue.remove();
          }
          const pTime = cloneInfo.querySelector('.Postime');
          if (pTime) {
            const pTimeText = pTime.textContent || '';
            const rm = pTimeText.match(/获赏\s*(\d[\d,]*)/);
            if (rm) post.rewardTotal = rm[1];
            const dt = pTime.querySelector('.DateAndTime');
            post.createDate = (dt ? dt.textContent : pTimeText.replace('[时间]', ''))
              .replace(/获赏\s*\d[\d,]*/g, '')
              .trim();
            pTime.remove();
          }
          // 兜底：若「获赏」节点位于 .Postime 之外（直接挂在 .Postinfo 下），提取后清理以免污染标题
          const rewardNodes = Array.from(cloneInfo.querySelectorAll('*')).filter((el) => /获赏\s*\d/.test(el.textContent || '') && el.children.length === 0);
          rewardNodes.forEach((el) => {
            const rm = (el.textContent || '').match(/获赏\s*(\d[\d,]*)/);
            if (rm && !post.rewardTotal) post.rewardTotal = rm[1];
            el.remove();
          });
          if (!post.rewardTotal) {
            const rm = (cloneInfo.textContent || '').match(/获赏\s*(\d[\d,]*)/);
            if (rm) post.rewardTotal = rm[1];
          }
          const biao = cloneInfo.querySelector('.biaotiwenzi');
          if (biao) biao.remove();
          const parsedTitle = cloneInfo.textContent
            .replace(/^\[标题\]\s*/, '')
            .replace(/获赏\s*\d[\d,]*/g, '')
            .trim();
          if (parsedTitle) post.title = parsedTitle;
        }

        const bbscontent = contentBox.querySelector('.bbscontent');
        const body = (bbscontent || contentBox).cloneNode(true);
        if (!bbscontent) body.querySelectorAll('.Postinfo, .paibi, .xuanshang').forEach((el) => el.remove());
        prepareImages(body);
        post.contentHtml = body.innerHTML;
      }

      const opBox = doc.querySelector('div.louzhuxinxi');
      if (opBox) {
        const nickLink = opBox.querySelector('.louzhunicheng a');
        if (nickLink) {
          post.member.username = nickLink.textContent.trim();
          const um = (nickLink.getAttribute('href') || '').match(/touserid=(\d+)/i);
          if (um) post.member.uid = um[1];
        } else {
          const nickSpan = opBox.querySelector('.louzhunicheng');
          if (nickSpan) post.member.username = nickSpan.textContent.trim();
        }
        const levelEl = opBox.querySelector('.dengji');
        if (levelEl) post.member.level = levelEl.textContent.trim();
        post.member.isOnline = !!opBox.querySelector('.online img[alt="ONLINE"]');

        const reportA = opBox.querySelector('a[href*="Report_add.aspx"]');
        if (reportA) post.actions.reportUrl = reportA.getAttribute('href');
        const rewardA = opBox.querySelector('a.showReward, a[href*="SendMoney"]');
        if (rewardA) post.actions.rewardUrl = rewardA.getAttribute('href');
        const adminA = opBox.querySelector('a[href*="book_view_admin.aspx" i]')
          || doc.querySelector('a[href*="book_view_admin.aspx" i]');
        if (adminA) post.actions.adminUrl = adminA.getAttribute('href');

        const favParsed = extractFavFormFromDoc(opBox);
        if (favParsed) {
          const favIds = loadFavIds();
          post.isFavorite = favParsed.isFavorite || (!!post.id && favIds.has(String(post.id)));
          if (favParsed.isFavorite && post.id) {
            favIds.add(String(post.id));
            saveFavIds(favIds);
          }
          post.actions.favForm = favParsed.favForm;
        }
      }

      // 已结束帖子提示：原版在 #book-view-content 之后、.louzhuxinxi 之前输出 .tipmini（仅保留已结束，过滤已编辑提示）
      const endNotices = new Set();
      doc.querySelectorAll('.tipmini').forEach((tip) => {
        if (tip.closest('.viewContent, .recontent, .reline, .forum-post')) return;
        const raw = (tip.textContent || '').trim();
        if (!raw) return;
        if (!/结束原因|已结束|结帖|锁帖|已锁|帖子已关闭/.test(raw)) return;
        endNotices.add(raw);
      });
      post.endNotice = endNotices.size ? Array.from(endNotices)[0] : '';
      post.vote = parseVoteFromDoc(doc);

      const replyForm = doc.querySelector('form[name="f"][action*="book_re.aspx"]');
      if (replyForm) {
        const fields = {};
        replyForm.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) fields[inp.name] = inp.value;
        });
        if (fields.classid && !post.classid) post.classid = fields.classid;
        if (fields.siteid) post.siteid = fields.siteid;
        const fileReplyA = doc.querySelector('a.reply-file-link, a[href*="book_re_addfile.aspx"]');
        const stickyWrap = replyForm.closest('.sticky') || replyForm.parentElement;
        let srcdocParts = null;
        if (stickyWrap) {
          // 过滤掉 Style-Dark.css（原站靠 media="(prefers-color-scheme: dark)" 挂载，不带 media 会强制在浅色下把 .ulselect 染成 #000 并给文字加黑阴影）
          const linksHtml = Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'))
            .filter((l) => !/Style-Dark\.css/i.test(l.getAttribute('href') || ''))
            .map((l) => `<link rel="stylesheet" href="${escHtml(l.getAttribute('href'))}">`)
            .join('\n');
          const scriptsHtml = Array.from(doc.querySelectorAll('script'))
            .filter((s) => {
              const src = s.getAttribute('src') || '';
              if (src) {
                if (/VoteOptimize|ImageStyle|hm\.baidu|gtag|analytics|adsbygoogle/i.test(src)) return false;
                return /NetCSS|ubb|reply|emoticon|face|jquery|bookview|book_re/i.test(src);
              }
              const txt = s.textContent || '';
              return /ubb|emoticon|face|reply|book_re|__CSRFToken|addText/i.test(txt) && txt.length < 12000;
            })
            .map((s) => s.outerHTML)
            .join('\n');
          srcdocParts = {
            baseHref: post.href || `${location.origin}/bbs-${post.id}.html`,
            linksHtml,
            scriptsHtml,
            stickyHtml: stickyWrap.outerHTML,
          };
        }
        post.actions.replyForm = {
          action: replyForm.getAttribute('action') || `/bbs/book_re.aspx?siteid=${post.siteid}&classid=${post.classid}&id=${post.id}`,
          fileReplyUrl: fileReplyA ? fileReplyA.getAttribute('href') : `/bbs/book_re_addfile.aspx?action=class&siteid=${post.siteid || '1000'}&classid=${post.classid || '0'}&id=${post.id}`,
          fields,
          srcdocParts
        };
      }

      const allReLink = doc.querySelector('a.noafter[href*="book_re.aspx"], a[href*="book_re.aspx"][href*="getTotal="]');
      if (allReLink) {
        post.actions.allRepliesUrl = allReLink.getAttribute('href');
        const hrefTotal = post.actions.allRepliesUrl.match(/getTotal=(\d+)/i);
        const textTotal = allReLink.textContent.match(/(\d+)/);
        if (hrefTotal) post.totalReplies = Math.max(post.totalReplies, Number(hrefTotal[1]));
        else if (textTotal) post.totalReplies = Math.max(post.totalReplies, Number(textTotal[1]));
        const cm = post.actions.allRepliesUrl.match(/classid=(\d+)/i);
        if (cm && !post.classid) post.classid = cm[1];
      }

      if (!post.classid) {
        const anyClassLink = doc.querySelector('a[href*="classid="]');
        if (anyClassLink) {
          const cm = (anyClassLink.getAttribute('href') || '').match(/classid=(\d+)/i);
          if (cm) post.classid = cm[1];
        }
      }

      const loadMoreTip = doc.querySelector('#ual_status_text, #KL_show_tip, .showpage');
      if (loadMoreTip) {
        const pm = loadMoreTip.textContent.match(/(\d+)\s*\/\s*(\d+)/);
        if (pm) post.totalPages = Math.max(post.totalPages || 1, Number(pm[2]));
      }

      const pageReplies = this.parseRepliesFromDoc(doc, post.member.uid);
      // 重要：fetch 静态 HTML 时妖火前端的 #ual_status_text 尚未注入，需根据 totalReplies / 当页条数兜底计算总页数
      if (post.totalReplies > pageReplies.length && pageReplies.length > 0) {
        post.totalPages = Math.max(post.totalPages || 1, Math.ceil(post.totalReplies / pageReplies.length));
      }
      return pageReplies;
    },

    parseRepliesFromDoc(doc, opUid) {
      const items = [];
      const calcSigFromNode = (el) => {
        if (!el) return '';
        const text = (el.textContent || '')
          .toLowerCase()
          .replace(/\s+/g, '')
          .replace(/[！!。.~～,，…、？?·\-_=+]+$/g, '');
        const imgs = Array.from(el.querySelectorAll('img'))
          .map((im) => (im.getAttribute('src') || '').trim())
          .filter(Boolean);
        if (!text && !imgs.length) return '';
        return `${text}||${imgs.join(',')}`;
      };
      doc.querySelectorAll('div.forum-post').forEach((node) => {
        const floorAttr = node.getAttribute('data-floor');
        const floorNumEl = node.querySelector('.floor-number');
        const floor = Number(floorAttr || (floorNumEl ? floorNumEl.textContent.trim() : 0));
        if (!floor) return;

        const id = node.getAttribute('data-reply-id') || `f_${floor}`;
        const nickLink = node.querySelector('.user-nick a');
        const username = nickLink
          ? nickLink.textContent.trim()
          : (node.querySelector('.user-nick') ? node.querySelector('.user-nick').textContent.trim() : '匿名');
        let uid = '';
        if (nickLink) {
          const m = (nickLink.getAttribute('href') || '').match(/touserid=(\d+)/i);
          if (m) uid = m[1];
        }
        if (!uid) {
          const idLink = node.querySelector('.user-id a');
          if (idLink) {
            const m = (idLink.getAttribute('href') || '').match(/mainuserid=(\d+)/i);
            if (m) uid = m[1];
          }
        }
        const dateEl = node.querySelector('.post-date');
        const date = dateEl ? dateEl.textContent.trim() : '';

        const contentEl = node.querySelector('.post-content');
        let replyContentHtml = '';
        let hideCallHtml = '';
        let dupSig = '';
        let replyFloor = -1;
        let replyUsers = [];

        if (contentEl) {
          const cClone = contentEl.cloneNode(true);
          // 清理妖火原版无作用的“查看对话”按钮（本脚本已自带上下文抽屉）
          cClone.querySelectorAll('.reply-quote-chat').forEach((el) => el.remove());
          prepareImages(cClone);
          replyContentHtml = cClone.innerHTML;

          const replayOther = contentEl.querySelector('.replay-other');
          if (replayOther) {
            const a = replayOther.querySelector('a');
            if (a) {
              const fm = (a.getAttribute('href') || '').match(/tofloor=(\d+)/i) || a.textContent.match(/(\d+)\s*楼/);
              if (fm) replyFloor = Number(fm[1]);
            }
          }
          const qNick = contentEl.querySelector('.reply-quote-nick');
          if (qNick && qNick.textContent.trim()) replyUsers.push(qNick.textContent.trim());

          const retext = cClone.querySelector('.retext');
          if (retext) {
            hideCallHtml = retext.innerHTML;
            dupSig = calcSigFromNode(retext);
          } else {
            cClone.querySelectorAll('.reply-quote, .replay-other, .recolon').forEach((el) => el.remove());
            hideCallHtml = cClone.innerHTML.trim() || replyContentHtml;
            dupSig = calcSigFromNode(cClone);
          }
        }

        items.push({
          id,
          floor,
          username,
          uid,
          date,
          isOp: !!(opUid && uid && String(opUid) === String(uid)),
          isDup: false,
          level: 0,
          replyCount: 0,
          replyFloor,
          replyUsers,
          reply_content: replyContentHtml,
          hideCallUserReplyContent: hideCallHtml || replyContentHtml,
          _dupSig: dupSig,
          children: []
        });
      });

      // 兼容妖火旧版/经典回帖模式（div.reline.list-reply 结构：.floornumber / .renick / .reother / .retext / .retime）
      if (items.length === 0) {
        const legacyNodes = doc.querySelectorAll('div.reline, div.list-reply');
        let fallbackIdx = 0;
        legacyNodes.forEach((node) => {
          fallbackIdx++;
          const rawText = node.textContent || '';
          const floorNumEl = node.querySelector('.floornumber');
          const replyLink = node.querySelector('a.replyicon, a[href*="book_re.aspx"][href*="reply="]');
          const floorMatch =
            (floorNumEl && floorNumEl.textContent.trim() ? [null, floorNumEl.textContent.trim()] : null) ||
            (node.getAttribute('data-floor') ? [null, node.getAttribute('data-floor')] : null) ||
            (replyLink ? (replyLink.getAttribute('href') || '').match(/[?&]reply=(\d+)/i) : null) ||
            rawText.match(/\[(\d+)\s*楼\]/) ||
            rawText.match(/(?:^|\s)(\d+)\s*楼/);
          const floor = floorMatch ? Number(floorMatch[1]) : fallbackIdx;
          if (!floor) return;

          const nickLink = node.querySelector('.renick a, a[href*="userinfo.aspx?touserid="], a[href*="mainuserid="]');
          const nickSpan = node.querySelector('.renick');
          const username = nickLink
            ? nickLink.textContent.trim()
            : (nickSpan ? nickSpan.textContent.trim() : '妖友');
          let uid = '';
          if (nickLink) {
            const um = (nickLink.getAttribute('href') || '').match(/(?:touserid|mainuserid)=(\d+)/i);
            if (um) uid = um[1];
          }
          const timeEl = node.querySelector('.retime');
          const dateMatch = rawText.match(/(\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}|\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/);
          const date = timeEl ? timeEl.textContent.trim() : (dateMatch ? dateMatch[1] : '');

          let replyFloor = -1;
          const replyUsers = [];
          const reotherEl = node.querySelector('.reother');
          if (reotherEl) {
            const qn = (reotherEl.getAttribute('data-qn') || '').trim();
            if (qn) replyUsers.push(qn);
            const toFloorLink = reotherEl.querySelector('a[href*="tofloor="]');
            if (toFloorLink) {
              const tfm = (toFloorLink.getAttribute('href') || '').match(/tofloor=(\d+)/i);
              if (tfm) replyFloor = Number(tfm[1]);
            } else {
              const rfm = reotherEl.textContent.match(/(\d+)\s*楼/);
              if (rfm) replyFloor = Number(rfm[1]);
            }
          } else {
            const toFloorLink = node.querySelector('a[href*="tofloor="]');
            if (toFloorLink) {
              const tfm = (toFloorLink.getAttribute('href') || '').match(/tofloor=(\d+)/i);
              if (tfm) replyFloor = Number(tfm[1]);
            }
          }

          let hideCallHtml = '';
          let fullReplyHtml = '';
          let dupSig = '';
          const retextEl = node.querySelector('.retext');
          if (retextEl) {
            const rClone = retextEl.cloneNode(true);
            prepareImages(rClone);
            hideCallHtml = rClone.innerHTML.trim();
            dupSig = calcSigFromNode(rClone);
            if (reotherEl) {
              const qn = (reotherEl.getAttribute('data-qn') || '').trim();
              const qt = (reotherEl.getAttribute('data-qt') || '').trim();
              const quoteBlock = (qn || qt)
                ? `<div class="reply-quote"><span class="reply-quote-nick">${escHtml(qn || (replyFloor > 0 ? replyFloor + '楼' : ''))}</span><span class="reply-quote-colon">:</span><span class="reply-quote-text">${escHtml(qt)}</span></div>`
                : '';
              const callPrefix = replyFloor > 0 ? `<span class="replay-other">回复${replyFloor}楼</span><span class="recolon">:</span>` : '';
              fullReplyHtml = `${quoteBlock}${callPrefix}${hideCallHtml}`;
            } else {
              fullReplyHtml = hideCallHtml;
            }
          } else {
            const cClone = node.cloneNode(true);
            cClone.querySelectorAll('.floornumber, .replyicon, .renick, .reother, .recolon, .view-reply-time, .redate, .retime, a[href*="book_re.aspx"], a[href*="SendMoney"], a[href*="userinfo.aspx"]').forEach((el) => el.remove());
            prepareImages(cClone);
            hideCallHtml = cClone.innerHTML
              .replace(/^\s*(?:\[\s*\d*\s*楼?\s*\]|\[\s*\]|\(\s*:?\s*|:\s*)+/g, '')
              .replace(/\(\s*\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?\s*\)\s*$/g, '')
              .replace(/\(\s*\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}\s*\)\s*$/g, '')
              .trim() || node.innerHTML;
            fullReplyHtml = hideCallHtml;
            dupSig = calcSigFromNode(cClone);
          }

          items.push({
            id: node.getAttribute('data-reply-id') || `legacy_${floor}`,
            floor,
            username,
            uid,
            date,
            isOp: !!(opUid && uid && String(opUid) === String(uid)),
            isDup: false,
            level: 0,
            replyCount: 0,
            replyFloor,
            replyUsers,
            reply_content: fullReplyHtml || hideCallHtml,
            hideCallUserReplyContent: hideCallHtml || fullReplyHtml,
            _dupSig: dupSig,
            children: []
          });
        });
      }
      return items;
    },

    async fetchReplyPage(post, pageNo, signal) {
      const url = `${location.origin}/bbs/book_re.aspx?action=class&siteid=${post.siteid || '1000'}&classid=${post.classid || '0'}&id=${post.id}&ot=0&page=${pageNo}`;
      const html = await fetchTextWithTimeout(url, { signal, timeoutMs: 12000 });
      const doc = parseHtmlToDoc(html);
      let totalPages = post.totalPages;
      const tip = doc.querySelector('#KL_show_tip, .showpage');
      if (tip) {
        const m = tip.textContent.match(/(\d+)\s*\/\s*(\d+)/);
        if (m) totalPages = Math.max(totalPages, Number(m[2]));
      }
      const replies = this.parseRepliesFromDoc(doc, post.member.uid);
      if (!replies.length) throw new Error(`第 ${pageNo} 页未解析到回复`);
      return { replies, totalPages };
    },

    buildReplyTrees(post, rawReplies) {
      // 导出与平铺用原始楼层；展示树只复制结构，重复楼号保留先到的版本。
      const byFloor = new Map();
      for (const r of rawReplies) if (!byFloor.has(r.floor)) byFloor.set(r.floor, r);
      const sorted = Array.from(byFloor.values()).sort((a, b) => a.floor - b.floor);
      const roots = [];
      let maxLevel = 0;
      for (const r of sorted) {
        const ref = r.replyFloor > 0 && byFloor.get(r.replyFloor);
        if (ref && !r.replyUsers.length) r.replyUsers = [ref.username];
        const parent = r.replyFloor < r.floor && ref;
        const item = { ...r, children: [], level: parent ? parent.level + 1 : 0, replyCount: 0, latestFloor: r.floor };
        byFloor.set(r.floor, item);
        maxLevel = Math.max(maxLevel, item.level);
        if (parent) {
          parent.children.push(item);
        } else {
          roots.push(item);
        }
      }
      // 父楼号严格小于子楼号，逆序时子树计数与最新活跃楼层均已完整。
      for (let i = sorted.length - 1; i >= 0; i--) {
        const item = byFloor.get(sorted[i].floor);
        if (item.level) {
          const pNode = byFloor.get(item.replyFloor);
          pNode.replyCount += item.replyCount + 1;
          if (item.latestFloor > pNode.latestFloor) pNode.latestFloor = item.latestFloor;
        }
      }
      return Object.assign(post, { replyList: sorted, replyCount: sorted.length, nestedReplies: roots, byFloor, maxLevel });
    }
  };

  // ==================== 全局应用状态 ====================
  const state = {
    config: loadConfig(),
    tags: loadTags(),
    cache: loadPostCache(),
    user: detectCurrentUser(),
    pageInfo: detectPageType(),
    post: getDefaultPost(),
    showDetail: false,
    isStandalone: false,
    detailLoading: false,
    bgFetchingPages: false,
    loadingMore: false,
    fetchController: null, // 当前帖子拉取与分页的 AbortController，切帖/关闭时立即中止释放会话锁
    ignoreNextPopstate: false,
    modalDeck: [],          // [{ id: string, href: string, title: string, scrollTop: number }]，最多 6 篇
    modalActiveIdx: -1,     // 当前正在查看的帖子在 modalDeck 中的索引
    modalHistoryDepth: 0,   // 本次弹窗会话向 window.history 压入的次数（用于一键关闭精准退回原列表）
    deckSheetOpen: false,   // 移动端底部多帖切换抽屉是否展开
    showRelation: false,
    relationTarget: null,
    isSticky: false,
    collapsedFloors: new Set(),
    hiddenFloors: new Set(),
    expandedDupGroups: new Set(),
    plus1SentKeys: new Set(),
    dupCollapsedCount: 0,
    eatMeatItems: [],
    eatMeatExpanded: false,
    quickReplies: loadQuickReplies(),
    randomEmojiPool: loadRandomEmojiPool(),
    qrEditorOpen: false,
    qrMobileExpandedByPos: { replyBox: false, postBottom: false },
    quickSendCooldownUntil: 0,
    nativeStickyEl: null,
    nativeReplyAnchor: null,
    replyIframeEl: null,
    replyIframeUrl: '',
    iframeSubmitted: false,
    replyTarget: null, // { floor, username, uid }
    updateInfo: null, // { latest, hasUpdate, checkedAt }
    settingTab: 0
  };

  // ==================== UI 根容器 ====================
  let appRoot, bottomNavBar, modalOverlay, settingOverlay, inboxOverlay, tagOverlay, saveOverlay, previewOverlay, favPickerOverlay, toastBox, b64Box;

  function showToast(text, type = 'info') {
    if (!toastBox) return;
    // 同类普通提示直接替换，避免连续操作堆叠遮挡视线
    toastBox.querySelectorAll('.yhn-msg').forEach((old) => old.remove());
    const iconMap = {
      success: '<svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.6 7.4L5.6 10.4L11.4 3.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      warning: '<svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 3.2V7.8M7 10.5H7.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
      error: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
      info: '<svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 6.2V10.6M7 3.6H7.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
    };
    const kind = iconMap[type] ? type : 'info';
    const el = document.createElement('div');
    el.className = `yhn-msg ${kind}`;
    el.innerHTML = `<span class="yhn-msg-icon">${iconMap[kind]}</span><span class="yhn-msg-text">${escHtml(text)}</span>`;
    toastBox.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    }, 2200);
  }

  function parseReplyRewards(rawText = '', payload = null) {
    const pieces = [];
    if (rawText) pieces.push(String(rawText));
    if (payload && typeof payload === 'object') {
      ['toast', 'message', 'msg', 'tip', 'notice', 'reward'].forEach((k) => {
        if (typeof payload[k] === 'string' && payload[k].trim()) pieces.push(payload[k]);
      });
    }
    const cleanText = pieces
      .join(' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const chips = [];
    const seen = new Set();
    const pushChip = (kind, label, amount) => {
      const key = `${kind}:${amount}`;
      if (seen.has(key)) return;
      seen.add(key);
      chips.push({ kind, label, amount });
    };

    // 结构化数字字段优先（精准兼容妖火 QuickReplyAjax JSON：earnedExperience / earnedMoney）
    if (payload && typeof payload === 'object') {
      const moneyVal = Number(payload.earnedMoney ?? payload.money ?? payload.yaojing ?? payload.addMoney ?? payload.rewardMoney ?? 0);
      if (moneyVal > 0) pushChip('coin', '妖晶', `+${moneyVal}`);
      const expVal = Number(payload.earnedExperience ?? payload.exp ?? payload.addExp ?? payload.experience ?? 0);
      if (expVal > 0) pushChip('exp', '经验', `+${expVal}`);
    }

    // 文本正则提取（兼容原版回帖提示：经验+30 / 获得经验30 / 妖晶+50 / 抢到50妖晶 / 礼金+20 等）
    const expRe = /(?:经验(?:值)?\s*[+＋加]\s*(\d+)|获得\s*(\d+)\s*点?经验|经验\s*[:：]?\s*\+?(\d+))/g;
    let m;
    while ((m = expRe.exec(cleanText))) {
      const n = m[1] || m[2] || m[3];
      if (n && Number(n) > 0) pushChip('exp', '经验', `+${n}`);
    }
    const coinRe = /(?:(?:妖晶|礼金|肉|金币)\s*[+＋加]\s*(\d+)|(?:获得|抢到|收到)\s*(\d+)\s*(?:个|枚)?(?:妖晶|礼金|肉|金币))/g;
    while ((m = coinRe.exec(cleanText))) {
      const n = m[1] || m[2];
      const unit = /礼金/.test(m[0]) ? '礼金' : '妖晶';
      if (n && Number(n) > 0) pushChip('coin', unit, `+${n}`);
    }

    // 若文本中未匹配到数值奖励，但带有简洁有意义的提示语，保留为附加说明
    let extraNote = '';
    if (!chips.length && cleanText) {
      const stripped = cleanText
        .replace(/回复成功[!！。，,\s]*/g, '')
        .replace(/返回主题|查看回复|正在跳转.*/g, '')
        .trim();
      if (stripped && stripped.length <= 36) extraNote = stripped;
    }
    return { chips, extraNote };
  }

  function showReplyRewardToast(floor, rawText = '', payload = null) {
    if (!toastBox) return;
    const { chips, extraNote } = parseReplyRewards(rawText, payload);
    const el = document.createElement('div');
    el.className = 'yhn-reward-toast';
    const checkSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
    const chipsHtml = chips.map((c) => `
      <span class="yhn-reward-chip is-${c.kind}">
        <span class="yhn-reward-chip-label">${escHtml(c.label)}</span>
        <span class="yhn-reward-chip-val">${escHtml(c.amount)}</span>
      </span>
    `).join('');

    el.innerHTML = `
      <span class="yhn-reward-check">${checkSvg}</span>
      <span class="yhn-reward-title">回复成功</span>
      ${floor ? `<span class="yhn-reward-floor">#${escHtml(floor)}楼</span>` : ''}
      ${chipsHtml ? `<span class="yhn-reward-chips">${chipsHtml}</span>` : ''}
      ${extraNote ? `<span class="yhn-reward-note">${escHtml(extraNote)}</span>` : ''}
    `;
    toastBox.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function applyThemeAndStyle() {
    if (!appRoot) return;
    const dark = isDarkMode(state.config.themeMode);
    appRoot.classList.toggle('yhn-dark', dark);
    ['default', 'reddit', 'card', 'minimal'].forEach((s) => {
      appRoot.classList.toggle(`yhn-style-${s}`, (state.config.uiStyle || 'default') === s);
    });
    const fontScaleMap = { compact: '0.93', normal: '1', comfort: '1.07', large: '1.15' };
    const fontPxMap = {
      compact: { title: '19px', body: '15px', comment: '14px', mbTitle: '18px', mbBody: '15px', mbComment: '14px' },
      normal:  { title: '21px', body: '16px', comment: '15px', mbTitle: '19px', mbBody: '16px', mbComment: '15px' },
      comfort: { title: '22px', body: '17px', comment: '16px', mbTitle: '20px', mbBody: '17px', mbComment: '16px' },
      large:   { title: '24px', body: '18px', comment: '17px', mbTitle: '22px', mbBody: '18px', mbComment: '17px' }
    };
    const fp = fontPxMap[state.config.fontSize] || fontPxMap.normal;
    appRoot.style.setProperty('--yhn-font-scale', fontScaleMap[state.config.fontSize] || '1');
    appRoot.style.setProperty('--yhn-fs-title', fp.title);
    appRoot.style.setProperty('--yhn-fs-body', fp.body);
    appRoot.style.setProperty('--yhn-fs-comment', fp.comment);
    appRoot.style.setProperty('--yhn-fs-mb-title', fp.mbTitle);
    appRoot.style.setProperty('--yhn-fs-mb-body', fp.mbBody);
    appRoot.style.setProperty('--yhn-fs-mb-comment', fp.mbComment);
    if (state.config.customBgColor) {
      document.body.style.backgroundColor = state.config.customBgColor;
    }
    if (state.replyIframeEl) {
      styleReplyIframeDoc(state.replyIframeEl);
    }
  }

  // 智能聚合重复/复读回复（保留 OP、保留有子回复的讨论楼；同内容 ≥ 3 条时折叠归组）
  function groupDuplicateNodes(nodes) {
    state.dupCollapsedCount = 0;
    if (!state.config.groupDuplicateReplies || nodes.length < 3) return nodes;

    const sigCounts = new Map();
    nodes.forEach((n) => {
      const hasChildren = visibleChildren(n).length > 0;
      if (n.isOp || hasChildren) return;
      const sig = n._dupSig;
      if (!sig) return;
      sigCounts.set(sig, (sigCounts.get(sig) || 0) + 1);
    });

    const groupsBySig = new Map();
    const result = [];

    nodes.forEach((n) => {
      const hasChildren = visibleChildren(n).length > 0;
      if (n.isOp || hasChildren) {
        result.push(n);
        return;
      }
      const sig = n._dupSig;
      if (!sig || (sigCounts.get(sig) || 0) < 3) {
        result.push(n);
        return;
      }
      if (!groupsBySig.has(sig)) {
        const cloneHead = { ...n, _dupGroupKey: `dg_${n.floor}`, _dupItems: [] };
        groupsBySig.set(sig, cloneHead);
        result.push(cloneHead);
      } else {
        groupsBySig.get(sig)._dupItems.push(n);
        state.dupCollapsedCount++;
      }
    });

    return result;
  }

  // ==================== 帖子详情渲染 ====================
  const visible = (r) => !state.hiddenFloors.has(r.floor);
  const visibleChildren = (r) => state.hiddenFloors.size ? r.children.filter(visible) : r.children;

  const EAT_MEAT_WORDS = new Set([
    '吃', '吃吃', '吃吃吃', '吃了', '吃肉', '来吃肉', '先吃肉', '吃一口', '吃口肉', '吃个肉',
    '吃到了', '吃完了', '已吃', '开吃', '吃上', '吃上了',
    '口乞', '口乞了', '口乞肉', '口乞口乞', 'chile', '7肉', '7了', '777', '肉', '肉肉', '肉肉肉', '肉肉肉肉',
    '干饭', '水', '水水', '水水水', '水一个', '水一下', '水贴', '水帖',
    '领了', '已领', '谢谢老板', '感谢老板', '感谢分享', '谢谢分享', '感谢', '谢谢', '多谢', '谢了',
    '好人一生平安', '来晚了', '没了'
  ]);
  const EAT_MEAT_FALLBACK_RE = /^(?:(?:吃|肉|口乞|7|水|了|来|先|干饭){1,8}|7+|(?:吃|肉|口乞|水|吃肉|来吃肉|先吃肉)+\d{1,6})$/;
  const EAT_MEAT_PLUS_NUM_RE = /^\+\s*\d{1,6}[.。,，!！?？~～…]*$/;
  const EAT_QUOTE_HEAD_RE = /<([a-z][a-z0-9]*)\b[^>]*\bclass\s*=\s*(?:"[^"]*\b(?:replay-other|reother)\b[^"]*"|'[^']*\b(?:replay-other|reother)\b[^']*')[^>]*>[\s\S]*?<\/\1>/gi;

  function stripEatMeatQuoteHeads(html) {
    return String(html == null ? '' : html).replace(EAT_QUOTE_HEAD_RE, '');
  }

  function decodeEatMeatEntities(text) {
    return String(text == null ? '' : text)
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
        try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return m; }
      })
      .replace(/&#(\d+);/g, (m, d) => {
        try { return String.fromCodePoint(Number(d)); } catch (e) { return m; }
      })
      .replace(/&amp;/gi, '&');
  }

  function normalizeEatMeatText(html) {
    let text = stripEatMeatQuoteHeads(html);
    text = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]*>/g, '');
    text = decodeEatMeatEntities(text)
      .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/\u3000/g, ' ')
      .toLowerCase();
    return text.replace(/[\s.。,，!！?？~～…·、;；:：()（）\[\]【】_\-+\/]/g, '');
  }

  function eatMeatPlainText(html) {
    const text = stripEatMeatQuoteHeads(html)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]*>/g, '');
    return decodeEatMeatEntities(text).replace(/\s+/g, ' ').trim();
  }

  function hasEatMeatContentImage(html) {
    const re = /<img\b[^>]*>/gi;
    let m;
    while ((m = re.exec(html))) {
      const tag = m[0];
      if (/ubbemoji/i.test(tag)) continue;
      const srcMatch = tag.match(/\b(?:data-)?src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const src = srcMatch ? (srcMatch[1] || srcMatch[2] || srcMatch[3] || '') : '';
      if (!src) return true;
      if (/face\//i.test(src) || /NetCSS\/Emoji/i.test(src)) continue;
      return true;
    }
    return false;
  }

  function hasEatMeatExternalLink(html) {
    const clean = stripEatMeatQuoteHeads(html);
    const re = /<a\b([^>]*)>/gi;
    let m;
    while ((m = re.exec(clean))) {
      const attrs = m[1];
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      if (!hrefMatch) continue;
      const href = hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || '';
      if (/tofloor=/i.test(href)) continue;
      return true;
    }
    return false;
  }

  function isEatMeatReply(node) {
    if (!node) return false;
    if (!state.config.collapseEatMeatReplies) return false;
    if (!state.post.paibiHtml) return false;
    const dt = state.config.commentDisplayType;
    if (state.commentFilter || dt === CommentDisplayType.Origin) return false;
    if (node.isOp) return false;
    if (visibleChildren(node).length > 0) return false;
    const rawHtml = String(node.hideCallUserReplyContent || node.reply_content || '');
    if (hasEatMeatContentImage(rawHtml)) return false;
    if (hasEatMeatExternalLink(rawHtml)) return false;
    const plain = eatMeatPlainText(rawHtml).replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    if (EAT_MEAT_PLUS_NUM_RE.test(plain)) return true;
    const norm = normalizeEatMeatText(rawHtml);
    if (!norm || norm.length > 12) return false;
    return EAT_MEAT_WORDS.has(norm) || EAT_MEAT_FALLBACK_RE.test(norm);
  }

  function getDisplayReplies() {
    const dt = state.config.commentDisplayType;
    const sortDesc = !!state.config.commentSortDesc;
    const filter = state.commentFilter || null;
    const { replyList, nestedReplies, byFloor, member } = state.post;
    state.eatMeatItems = [];

    if (filter && filter.type === 'op') {
      state.dupCollapsedCount = 0;
      const list = replyList.filter((r) => visible(r) && (r.isOp || (member.username && r.username === member.username)));
      return sortDesc ? list.slice().sort((a, b) => (b.floor || 0) - (a.floor || 0)) : list;
    }
    if (filter && filter.type === 'user') {
      state.dupCollapsedCount = 0;
      const targetUid = String(filter.uid || '');
      const targetName = String(filter.username || '');
      const list = replyList.filter((r) => visible(r) && (
        (targetUid && String(r.uid || '') === targetUid) ||
        (!targetUid && targetName && r.username === targetName)
      ));
      return sortDesc ? list.slice().sort((a, b) => (b.floor || 0) - (a.floor || 0)) : list;
    }
    if (filter && filter.type === 'unread') {
      state.dupCollapsedCount = 0;
      const afterFloor = Number(filter.afterFloor) || 0;
      const list = replyList.filter((r) => visible(r) && (Number(r.floor) || 0) > afterFloor);
      return sortDesc ? list.slice().sort((a, b) => (b.floor || 0) - (a.floor || 0)) : list;
    }

    let out = replyList;
    if (dt === CommentDisplayType.FloorInFloorNoCallUser || dt === CommentDisplayType.FloorInFloor) {
      out = sortDesc
        ? nestedReplies.slice().sort((a, b) => ((b.latestFloor || b.floor) - (a.latestFloor || a.floor)) || (b.floor - a.floor))
        : nestedReplies;
    } else if (dt === CommentDisplayType.FloorInFloorNested) {
      out = replyList.map((r) => {
        const node = byFloor.get(r.floor);
        return node.level ? { ...r, isDup: true } : node;
      });
      if (sortDesc) out = out.slice().sort((a, b) => (b.floor || 0) - (a.floor || 0));
    } else if (dt === CommentDisplayType.Origin) {
      out = sortDesc ? replyList.slice().sort((a, b) => (b.floor || 0) - (a.floor || 0)) : replyList;
    }

    out = state.hiddenFloors.size ? out.filter(visible) : out;
    if (dt !== CommentDisplayType.Origin &&
      state.config.collapseEatMeatReplies && state.post.paibiHtml) {
      const eatMeatItems = [];
      const normalItems = [];
      out.forEach((n) => {
        if (isEatMeatReply(n)) eatMeatItems.push(n);
        else normalItems.push(n);
      });
      state.eatMeatItems = eatMeatItems;
      out = normalItems;
    }
    return groupDuplicateNodes(out);
  }

  function getDisplayModeLabel(dt) {
    switch (dt) {
      case CommentDisplayType.FloorInFloorNoCallUser: return '楼中楼';
      case CommentDisplayType.FloorInFloor: return '楼中楼(含引用)';
      case CommentDisplayType.FloorInFloorNested: return '冗余楼中楼';
      case CommentDisplayType.Origin: return '妖火原版';
      default: return '楼中楼';
    }
  }

  function renderUserTagsHtml(key, name) {
    if (!state.config.openTag || !key) return '';
    const arr = state.tags[key] || [];
    const pills = arr.map((t) =>
      `<span class="yhn-user-tag">${escHtml(t)}<span class="yhn-tag-del" data-del-tag-key="${escHtml(key)}" data-del-tag-val="${escHtml(t)}">×</span></span>`
    ).join('');
    return `${pills}<span class="yhn-add-tag" data-add-tag-key="${escHtml(key)}" data-add-tag-name="${escHtml(name || key)}" title="给用户打标签">+标签</span>`;
  }

  const RD_DOT_COLORS = [
    '#2563eb', '#059669', '#d97706', '#7c3aed',
    '#db2777', '#0891b2', '#dc2626', '#4f46e5',
    '#16a34a', '#ea580c', '#9333ea', '#0d9488',
    '#e11d48', '#0284c7', '#65a30d', '#b45309'
  ];

  // 柔和且色相拉开的对话色板：与冷灰公共主干明显区分，同时不刺眼
  const RD_PAIR_COLORS = [
    '#5b8fd9', '#4da885', '#8b74d6', '#d47392',
    '#42a3b8', '#d98b54', '#6d9c52'
  ];

  function hashAvatarSeed(seed) {
    const s = String(seed || '0');
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  function getRdDotColor(seed) {
    return RD_DOT_COLORS[hashAvatarSeed(seed) % RD_DOT_COLORS.length];
  }

  function getThreadRootNode(node) {
    let cur = node;
    const seen = new Set();
    while (cur && cur.level > 0 && cur.replyFloor > 0 && !seen.has(cur)) {
      seen.add(cur);
      const parent = state.post && state.post.byFloor ? state.post.byFloor.get(cur.replyFloor) : null;
      if (!parent || parent === cur) break;
      cur = parent;
    }
    return cur || node;
  }

  // 同一棵楼中楼树内为每位参与者分配互不冲突的头像色，哈希撞色时顺延到下一个空闲色槽
  function buildThreadAvatarColorMap(rootNode) {
    const map = new Map();
    if (!rootNode) return map;
    const keys = [];
    const seenKeys = new Set();
    const seenNodes = new Set();
    const stack = [rootNode];
    while (stack.length) {
      const node = stack.pop();
      if (!node || seenNodes.has(node)) continue;
      seenNodes.add(node);
      const key = String(node.uid || node.username || '').trim();
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        keys.push(key);
      }
      const kids = visibleChildren(node);
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
    const count = RD_DOT_COLORS.length;
    const used = new Set();
    for (const key of keys) {
      let idx = hashAvatarSeed(key) % count;
      if (used.size < count) {
        let step = 0;
        while (used.has(idx) && step < count) {
          idx = (idx + 1) % count;
          step++;
        }
      }
      used.add(idx);
      map.set(key, RD_DOT_COLORS[idx]);
    }
    return map;
  }

  // Reddit 风格楼中楼连线色：同一对讨论者 (A, B) 无论谁回谁共用同一种颜色，不同人连接用不同颜色
  function getRdPairColor(userA, userB) {
    const a = String(userA || '').trim();
    const b = String(userB || '').trim();
    const key = [a, b].sort().join('|');
    let h = 0;
    for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
    return RD_PAIR_COLORS[Math.abs(h) % RD_PAIR_COLORS.length];
  }

  function parseYaohuoDate(raw, now = new Date()) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) return null;
    const base = now instanceof Date ? now : new Date(now);
    if (isNaN(base.getTime())) return null;
    const nowMs = base.getTime();
    const mk = (y, m, d, hh = 0, mm = 0, ss = 0) => {
      const dt = new Date(y, m - 1, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt;
    };
    let m;
    if ((m = text.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      return mk(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
    }
    if ((m = text.match(/^(\d{1,2})[-\/](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      let dt = mk(base.getFullYear(), +m[1], +m[2], +m[3], +m[4], +(m[5] || 0));
      if (dt && dt.getTime() - nowMs > 24 * 3600 * 1000) {
        dt = mk(base.getFullYear() - 1, +m[1], +m[2], +m[3], +m[4], +(m[5] || 0));
      }
      return dt;
    }
    if ((m = text.match(/^(今天|昨天|前天)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      const offset = m[1] === '今天' ? 0 : (m[1] === '昨天' ? 1 : 2);
      const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset);
      return mk(day.getFullYear(), day.getMonth() + 1, day.getDate(), +m[2], +m[3], +(m[4] || 0));
    }
    if ((m = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      const dt = mk(base.getFullYear(), base.getMonth() + 1, base.getDate(), +m[1], +m[2], +(m[3] || 0));
      if (dt && dt.getTime() - nowMs > 24 * 3600 * 1000) dt.setDate(dt.getDate() - 1);
      return dt;
    }
    return null;
  }

  function formatReplyDate(raw, mode = state.config.replyTimeFormat, now = new Date()) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) return raw == null ? '' : raw;
    if (mode !== 'relative') return raw;
    if (/刚刚|分钟前|小时前|天前|个月前|年前/.test(text)) return text;
    const dt = parseYaohuoDate(text, now);
    if (!dt) return raw;
    const base = now instanceof Date ? now : new Date(now);
    const diffSec = Math.floor((base.getTime() - dt.getTime()) / 1000);
    if (diffSec < 0) return diffSec > -120 ? '刚刚' : raw;
    if (diffSec < 60) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
    if (diffSec < 30 * 86400) return `${Math.floor(diffSec / 86400)}天前`;
    if (diffSec < 365 * 86400) return `${Math.floor(diffSec / (30 * 86400))}个月前`;
    return `${Math.floor(diffSec / (365 * 86400))}年前`;
  }

  function renderReplyDateHtml(raw, cls = 'yhn-date') {
    const text = formatReplyDate(raw);
    const title = state.config.replyTimeFormat === 'relative' && text !== raw && raw != null
      ? ` title="${escHtml(raw)}"` : '';
    return `<span class="${cls}"${title}>${escHtml(text)}</span>`;
  }

  function renderCommentNode(c, colorMap) {
    return renderComment(c, null, colorMap);
  }

  function renderComment(c, view, colorMap) {
    const collapsed = state.collapsedFloors.has(c.floor);
    const useClean = state.config.commentDisplayType === CommentDisplayType.FloorInFloorNoCallUser;
    const html = useClean ? c.hideCallUserReplyContent : c.reply_content;
    const tagKey = c.uid || c.username;
    const children = visibleChildren(c);
    // 分段解析深链，避免浏览器在 HTML 嵌套上限处把子楼提升为兄弟楼。
    const childrenHtml = (!collapsed && children.length)
      ? ((c.level + 1) % 64 === 0
        ? `<div class="yhn-children" data-next-tree="${c.floor}"></div>`
        : `<div class="yhn-children">${children.map((ch) => renderCommentNode(ch, colorMap)).join('')}</div>`)
      : '';

    const level = c.level || 0;
    const depth = Math.min(level, 5);
    const hasChildren = children.length > 0;
    const childCount = c.replyCount || children.length;
    const firstChar = escHtml((Array.from(String(c.username || '?').trim())[0] || '?').toUpperCase());
    const dotKey = String(c.uid || c.username || '').trim();
    const dotBg = (colorMap && colorMap.get(dotKey)) || getRdDotColor(dotKey);
    const selfKey = c.uid || c.username || String(c.floor);
    // 同一父楼下若只有一对讨论者（如 A <-> B），整条竖线 + 圆弧分支统一用该讨论对的柔和莫兰迪色；
    // 若父楼下有多位不同人回复，则该层公共竖线与其直接圆弧统一保持柔和中性色（杜绝一段一段拼接感），
    // 各自继续展开的两人讨论子支线再使用各自讨论对的柔和专属色。
    const calcTrunkColor = (node) => {
      if (!node) return '';
      const ch = visibleChildren(node);
      if (!ch.length) return '';
      const nk = node.uid || node.username || String(node.floor);
      const pairColors = new Set(ch.map((x) => getRdPairColor(nk, x.uid || x.username || String(x.floor))));
      return pairColors.size === 1 ? Array.from(pairColors)[0] : '';
    };
    const usePairColors = state.config.redditLineMode !== 'default';
    const parentNode = usePairColors && c.level > 0 && c.replyFloor > 0 ? state.post.byFloor.get(c.replyFloor) : null;
    const rdBranchColor = parentNode ? calcTrunkColor(parentNode) : '';
    const rdTrunkColor = usePairColors && hasChildren ? calcTrunkColor(c) : '';
    const rdStyleParts = [];
    if (rdBranchColor) rdStyleParts.push(`--yhn-rd-branch:${rdBranchColor}`);
    if (rdTrunkColor) rdStyleParts.push(`--yhn-rd-trunk:${rdTrunkColor}`);
    const rdStyleAttr = rdStyleParts.length ? ` style="${rdStyleParts.join(';')}"` : '';

    const dupItems = c._dupItems || [];
    const dupGroupKey = c._dupGroupKey || '';
    const dupExpanded = dupGroupKey && state.expandedDupGroups.has(dupGroupKey);
    const repeatCheck = extractRepeatablePayload(c);
    const plus1Key = dupGroupKey || `floor-${c.floor}`;
    const plus1Done = state.plus1SentKeys.has(plus1Key);
    // 「收」按钮暂时隐藏，保留底层逻辑以便后续需要时恢复
    const stealBtnHtml = '';
    const copyFloorBtnHtml = `<span class="yhn-tool yhn-copy-floor-btn" data-copy-floor="${c.floor}" title="复制该楼纯文本">复制</span>`;
    const mbCopyFloorBtnHtml = `<span class="yhn-mb-act yhn-copy-floor-btn" data-copy-floor="${c.floor}">复制</span>`;
    const plus1BtnHtml = repeatCheck.ok
      ? `<button type="button" class="yhn-plus1-btn ${plus1Done ? 'is-done' : ''}" data-plus1-key="${escHtml(plus1Key)}" data-plus1-floor="${c.floor}" ${plus1Done ? 'disabled' : ''} title="${plus1Done ? '已复读发送' : '直接发送同样回复'}">${plus1Done ? `${QR_ICON_CHECK}<span>已+1</span>` : '+1'}</button>`
      : '';
    const dupPlus1BtnHtml = repeatCheck.ok
      ? `<button type="button" class="yhn-plus1-btn in-dup ${plus1Done ? 'is-done' : ''}" data-plus1-key="${escHtml(plus1Key)}" data-plus1-floor="${c.floor}" ${plus1Done ? 'disabled' : ''} title="${plus1Done ? '已复读发送' : '直接发送同样回复'}">${plus1Done ? `${QR_ICON_CHECK}<span>已+1</span>` : '+1'}</button>`
      : '';
    let dupBarHtml = '';
    if (!collapsed && dupItems.length) {
      const sampleNames = Array.from(new Set(dupItems.map((d) => d.username))).slice(0, 3).join('、');
      const moreTail = dupItems.length > 3 ? ` 等 ${dupItems.length} 人` : '';
      dupBarHtml = `
        <div class="yhn-dup-box ${dupExpanded ? 'is-open' : ''}">
          <div class="yhn-dup-bar" data-toggle-dup="${escHtml(dupGroupKey)}">
            <span class="yhn-dup-badge">🔁 +${dupItems.length} 条相同回复</span>
            ${dupPlus1BtnHtml}
            <span class="yhn-dup-names">${escHtml(sampleNames)}${escHtml(moreTail)}</span>
            <span class="yhn-dup-toggle">${dupExpanded ? '收起 ▴' : '展开全部 ▾'}</span>
          </div>
          ${dupExpanded ? `
            <div class="yhn-dup-list">
              ${dupItems.map((d) => `
                <div class="yhn-dup-row yhn-floor-${d.floor}">
                  <a class="yhn-username" href="${d.uid ? '/bbs/userinfo.aspx?touserid=' + escHtml(d.uid) : 'javascript:void(0)'}" target="_blank">${escHtml(d.username)}</a>
                  ${renderReplyDateHtml(d.date)}
                  <span class="yhn-floor">#${d.floor}</span>
                  ${state.user.isLogin ? `<span class="yhn-tool yhn-dup-reply" data-reply-floor="${d.floor}">回复</span>` : ''}
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    const isNewUnreadFloor = !!(state.config.enableReadFloorProgress && state.post && state.post._prevSeenFloor > 0 && (Number(c.floor) || 0) > state.post._prevSeenFloor);
    const classes = `yhn-comment yhn-floor-${c.floor} ${c.level === 0 ? 'yhn-level-0' : 'yhn-level-sub'} ${c.isOp ? 'is-op-comment' : ''} ${isNewUnreadFloor ? 'is-new-unread' : ''} ${hasChildren ? 'has-children' : 'no-children'} ${collapsed ? 'is-collapsed' : ''} ${level >= 3 ? 'yhn-cap-mb' : ''} ${level >= 4 ? 'yhn-deep-mb' : ''} ${level >= 5 ? 'yhn-cap-pc' : ''} ${level >= 6 ? 'yhn-deep-pc' : ''}`;
    const replyParent = (level >= 4 || state.commentFilter?.type === 'unread') && c.replyFloor > 0 ? state.post.byFloor.get(c.replyFloor) : null;
    const replyToTagHtml = replyParent
      ? `<span class="yhn-reply-to-tag" title="回复 #${replyParent.floor}楼">↪ ${escHtml(replyParent.username || '')} #${replyParent.floor}</span>`
      : '';
    const inner = `
        <div class="yhn-author">
          <div class="yhn-author-left">
            <span class="yhn-rd-dot" style="background:${dotBg}" aria-hidden="true">${firstChar}</span>
            ${collapsed ? `<span class="yhn-expand-tag" data-toggle-collapse="${c.floor}" title="展开"><span class="yhn-rd-plus">⊕</span> 展开${childCount ? ` (${childCount + 1} 条)` : ''}</span>` : ''}
            <a class="yhn-username ${c.isOp ? 'is-op' : ''}" href="${c.uid ? '/bbs/userinfo.aspx?touserid=' + escHtml(c.uid) : 'javascript:void(0)'}" target="_blank">${escHtml(c.username)}</a>
            ${c.isOp ? `<span class="yhn-badge op">楼主</span>` : ''}
            ${c.isDup ? `<span class="yhn-badge dup">DUP</span>` : ''}
            ${replyToTagHtml}
            ${renderReplyDateHtml(c.date)}
            ${renderUserTagsHtml(tagKey, c.username)}
          </div>
          <div class="yhn-author-right">
            <div class="yhn-author-tools ${plus1Done ? 'keep-visible' : ''}">
              ${c.uid ? `<span class="yhn-tool" data-filter-uid="${escHtml(c.uid)}" data-filter-name="${escHtml(c.username || '')}" title="只看此人在本帖的全部回复">只看TA</span>` : ''}
              ${copyFloorBtnHtml}
              ${stealBtnHtml}
              ${plus1BtnHtml}
              ${state.user.isLogin ? `<span class="yhn-tool" data-reply-floor="${c.floor}">回复</span>` : ''}
            </div>
            <span class="yhn-floor">${isNewUnreadFloor ? `<span class="yhn-floor-new-pill">新</span>` : ''}#${c.floor}</span>
          </div>
        </div>
        ${!collapsed ? `
          <div class="yhn-comment-body">
            <div class="yhn-expand-line" data-toggle-collapse="${c.floor}" title="点击折叠/展开此楼"></div>
            <div class="yhn-comment-main">
              <div class="yhn-html-wrap"><div class="yhn-html-body">${html}</div></div>
              <div class="yhn-mb-meta-bar">
                ${renderReplyDateHtml(c.date, 'yhn-mb-date')}
                <span class="yhn-mb-acts">
                  ${mbCopyFloorBtnHtml}
                  ${stealBtnHtml}
                  ${plus1BtnHtml}
                  ${state.user.isLogin ? `<span class="yhn-mb-act primary" data-reply-floor="${c.floor}">回复</span>` : ''}
                </span>
              </div>
              ${dupBarHtml}
              ${childrenHtml}
            </div>
          </div>
        ` : ''}
      `;
    if (view) {
      view.className = classes;
      view.dataset.level = String(level);
      if (rdBranchColor) view.style.setProperty('--yhn-rd-branch', rdBranchColor);
      else view.style.removeProperty('--yhn-rd-branch');
      if (rdTrunkColor) view.style.setProperty('--yhn-rd-trunk', rdTrunkColor);
      else view.style.removeProperty('--yhn-rd-trunk');
      view.innerHTML = inner;
      if (!collapsed) enhanceContent(view);
      return;
    }
    return `
      <div class="${classes}" data-floor="${c.floor}" data-depth="${depth}" data-level="${level}"${rdStyleAttr}>${inner}</div>
    `;
  }

  function renderRelationPanelHtml() {
    if (!state.showRelation || !state.relationTarget) return '';
    const { replyList, byFloor } = state.post;
    const chain = new Set();
    const todo = [state.relationTarget.floor];
    // 树只收录向前引用；单独保留异常逆向边，环由集合截断。
    const reverse = new Map();
    for (const r of replyList) {
      if (r.replyFloor <= r.floor) continue;
      if (!reverse.has(r.replyFloor)) reverse.set(r.replyFloor, []);
      reverse.get(r.replyFloor).push(r.floor);
    }
    while (todo.length) {
      const r = byFloor.get(todo.pop());
      if (!r || chain.has(r.floor)) continue;
      chain.add(r.floor);
      if (r.replyFloor > 0) todo.push(r.replyFloor);
      for (const child of r.children) todo.push(child.floor);
      for (const f of reverse.get(r.floor) || []) todo.push(f);
    }
    const list = replyList.filter((r) => chain.has(r.floor));

    return `
      <div class="yhn-relation-panel">
        <div class="yhn-cell yhn-flex-between">
          <b>上下文对话 (${list.length})</b>
          <span class="yhn-close-x" data-close-relation="1">✕</span>
        </div>
        <div class="yhn-relation-list">
          ${list.map((r) => `
            <div class="yhn-single-comment ${r.username === state.relationTarget.username ? 'right' : ''}">
              <div class="yhn-sc-head">
                <span class="yhn-username ${r.isOp ? 'is-op' : ''}">${escHtml(r.username)}</span>
                ${r.isOp ? `<span class="yhn-badge op">楼主</span>` : ''}
                ${renderReplyDateHtml(r.date)}
                <span class="yhn-floor yhn-clickable" data-jump-floor="${r.floor}" title="跳转到此楼">#${r.floor}</span>
              </div>
              <div class="yhn-html-body">${r.reply_content}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function updateRelationPanel(target = null) {
    state.relationTarget = target;
    state.showRelation = !!target;
    const main = modalOverlay.firstElementChild;
    if (!main) return;
    const actions = main.lastElementChild;
    const old = actions.previousElementSibling;
    if (old?.classList.contains('yhn-relation-panel')) old.remove();
    if (target) {
      actions.insertAdjacentHTML('beforebegin', renderRelationPanelHtml().trim());
      enhanceContent(actions.previousElementSibling);
    }
  }

  let displayedRoots = [];
  function renderEatMeatCardHtml() {
    const items = state.eatMeatItems || [];
    if (!items.length) return '';
    const sampleNames = Array.from(new Set(items.map((d) => d.username).filter(Boolean))).slice(0, 3).join('、');
    const moreTail = items.length > 3 ? ` 等 ${items.length} 人` : '';
    const expanded = state.eatMeatExpanded === true;
    return `
      <div class="yhn-eat-box ${expanded ? 'is-open' : ''}">
        <div class="yhn-eat-bar" data-toggle-eat-card="1">
          <span class="yhn-eat-badge">🍖 已折叠 ${items.length} 条吃肉回复</span>
          <span class="yhn-eat-names">${escHtml(sampleNames)}${escHtml(moreTail)}</span>
          <span class="yhn-eat-toggle">${expanded ? '收起 ▴' : '展开全部 ▾'}</span>
        </div>
        ${expanded ? `
          <div class="yhn-eat-list">
            ${items.map((d) => {
              const word = Array.from(eatMeatPlainText(d.hideCallUserReplyContent || d.reply_content || '')).slice(0, 16).join('');
              return `
                <div class="yhn-eat-row yhn-floor-${d.floor}">
                  <a class="yhn-username" href="${d.uid ? '/bbs/userinfo.aspx?touserid=' + escHtml(d.uid) : 'javascript:void(0)'}" target="_blank">${escHtml(d.username)}</a>
                  <span class="yhn-eat-word">${escHtml(word)}</span>
                  ${renderReplyDateHtml(d.date)}
                  <span class="yhn-floor">#${d.floor}</span>
                  ${state.user.isLogin ? `<span class="yhn-tool yhn-dup-reply" data-reply-floor="${d.floor}">回复</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderCommentBoxInnerHtml() {
    const p = state.post;
    flushPages(p);
    const dt = state.config.commentDisplayType;
    const sortDesc = !!state.config.commentSortDesc;
    const filter = state.commentFilter || null;
    const replies = getDisplayReplies();
    displayedRoots = replies;
    const filterChipHtml = filter && filter.type === 'user'
      ? `<span class="yhn-filter-chip" data-clear-comment-filter="1" title="点击取消只看此人">仅看 ${escHtml(filter.username || ('ID:' + filter.uid))} (${replies.length}条) <b>×</b></span>`
      : (filter && filter.type === 'unread'
        ? `<span class="yhn-filter-chip" data-clear-comment-filter="1" title="点击返回完整楼中楼">仅看未读新回复 (${replies.length}条) <b>×</b></span>`
        : '');

    return `
      <div class="yhn-cell yhn-flex-between">
        <div class="yhn-reply-header-left">
          <b>${p.totalReplies || p.replyCount}</b> 条回复
          ${filterChipHtml}
          ${state.bgFetchingPages
            ? `<span class="yhn-sub-hint">（正在后台补全其余楼层...）</span>`
            : (p.replyCount < p.totalReplies ? `<span class="yhn-sub-hint">（已加载 ${p.replyCount} 条，第 ${p.loadedPages}/${p.totalPages} 页）</span>` : '')}
          ${state.dupCollapsedCount > 0
            ? `<span class="yhn-dup-summary" data-toggle-group-dup="1" title="点击临时切换是否展开全部重复回复">重复 ${state.dupCollapsedCount} 条</span>`
            : (!state.config.groupDuplicateReplies ? `<span class="yhn-dup-summary muted" data-toggle-group-dup="1" title="点击开启重复回复聚合">已关闭复读</span>` : '')}
          ${state.eatMeatItems.length > 0
            ? `<span class="yhn-eat-summary" data-toggle-eat-meat-cfg="1" title="点击临时切换是否展开全部吃肉回复">🍖 吃肉 ${state.eatMeatItems.length} 条</span>`
            : (p.paibiHtml && !state.config.collapseEatMeatReplies
              ? `<span class="yhn-eat-summary muted" data-toggle-eat-meat-cfg="1" title="点击开启派币帖吃肉回复折叠">已关闭吃肉</span>`
              : '')}
        </div>
        ${state.config.showToolbar ? `
          <div class="yhn-display-type">
            <div class="yhn-dt-btn ${sortDesc ? 'active' : ''}" data-toggle-sort-desc="1" title="${sortDesc ? '当前：最新优先（点击切回正序）' : '当前：正序（点击切换最新优先）'}">最新</div>
            <div class="yhn-dt-drop-wrap">
              <div class="yhn-dt-btn ${!filter ? 'active' : ''}" data-toggle-dt-menu="1" title="切换回复排版结构（可与「最新」叠加）">${getDisplayModeLabel(dt)} ▾</div>
              <div class="yhn-dt-menu" style="display:none">
                <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloorNoCallUser ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloorNoCallUser}">楼中楼</div>
                <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloor ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloor}">楼中楼(含引用)</div>
                <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloorNested ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloorNested}">冗余楼中楼</div>
                <div class="yhn-dt-item ${dt === CommentDisplayType.Origin ? 'active' : ''}" data-set-dt="${CommentDisplayType.Origin}">妖火原版</div>
              </div>
            </div>
            <div class="yhn-dt-btn ${filter?.type === 'op' ? 'active' : ''}" data-toggle-only-op="1" title="可与「最新」叠加使用">只看楼主</div>
          </div>
        ` : ''}
      </div>

      ${(state.config.enableReadFloorProgress && p._newRepliesDelta > 0 && p._prevSeenFloor > 0) ? (() => {
        const unreadList = (p.replyList || []).filter((r) => (Number(r.floor) || 0) > p._prevSeenFloor);
        const unreadCnt = unreadList.length || p._newRepliesDelta;
        const isOnlyUnread = filter && filter.type === 'unread';
        const stepIdx = Number(p._unreadStepIdx) || 0;
        const stepLabel = stepIdx > 0 ? `下一条 (${Math.min(stepIdx, unreadCnt)}/${unreadCnt}) ↓` : `逐条定位 ↓`;
        return `
          <div class="yhn-new-jump-bar">
            <span class="yhn-new-jump-info">上次看到 #${p._prevSeenFloor} 楼 · 新增 <b>${unreadCnt}</b> 条</span>
            <span class="yhn-new-jump-acts">
              <button type="button" class="yhn-new-jump-btn ${isOnlyUnread ? 'is-active' : ''}" data-filter-unread="${p._prevSeenFloor}">${isOnlyUnread ? '查看全部' : `只看这${unreadCnt}条`}</button>
              <button type="button" class="yhn-new-jump-btn is-primary" data-jump-new-replies="${p._prevSeenFloor}">${stepLabel}</button>
            </span>
          </div>
        `;
      })() : ''}

      ${state.detailLoading || (state.bgFetchingPages && replies.length === 0)
        ? `<div class="yhn-center-pad"><div class="yhn-loading large"></div></div>`
        : (replies.length
            ? `<div class="yhn-comments">${replies.map((r) => renderCommentNode(r, buildThreadAvatarColorMap(r))).join('')}</div>`
            : (state.eatMeatItems.length > 0
                ? ''
                : (p.totalReplies > 0 && p.actions.allRepliesUrl
                    ? `<div class="yhn-empty">未能自动解析当前皮肤的回复结构，<a href="${escHtml(p.actions.allRepliesUrl)}" target="_blank" style="color:var(--yhn-primary)">点击查看原版全部 ${p.totalReplies} 条回复 ↗</a></div>`
                    : `<div class="yhn-empty">目前尚无回复</div>`)))}

      ${renderEatMeatCardHtml()}

      ${p.hasMorePages && !state.detailLoading ? `
        <div class="yhn-load-more-bar">
          <button type="button" class="yhn-btn small" data-load-more="1" ${state.loadingMore || state.bgFetchingPages ? 'disabled' : ''}>
            ${state.loadingMore ? '加载中...' : `加载下一页（${p.nextPageToLoad}/${p.totalPages}）`}
          </button>
          <button type="button" class="yhn-btn link small" data-load-all="1" ${state.loadingMore ? 'disabled' : ''} style="margin-left:8px">
            加载全部剩余页（完善楼中楼）
          </button>
        </div>
      ` : ''}
    `;
  }

  // 根据待定位的 UID 或楼层号自动定位到目标回复（支持自动展开吃肉/复读/折叠父楼并高亮）
  function tryResolvePendingScroll(post, isFinal = false) {
    if (!post || !isCurrent(post) || !modalOverlay) return false;
    const pendingUid = String(post._pendingScrollUid || '').trim();
    if (pendingUid) {
      const matches = (post.replyList || []).filter((r) => String(r.uid || r.member?.uid || '') === pendingUid);
      if (matches.length) {
        let best = matches[0];
        const targetTime = String(post._pendingScrollTime || '').trim();
        const timeMatched = targetTime
          ? matches.find((r) => {
              const rt = String(r.time || r.createDate || '').trim();
              if (!rt) return false;
              const shortT = targetTime.replace(/^\d{4}-/, '');
              return rt.includes(targetTime) || rt.includes(shortT) || targetTime.includes(rt);
            })
          : null;
        if (timeMatched) {
          best = timeMatched;
        } else {
          for (const r of matches) {
            if ((Number(r.floor) || 0) > (Number(best.floor) || 0)) best = r;
          }
        }
        const targetFloor = Number(best.floor) || 0;
        post._pendingScrollUid = '';
        post._pendingScrollTime = '';
        post._pendingScrollFloor = targetFloor;
        post._pendingScrollTs = Date.now();
        if (targetFloor) {
          jumpToFloor(targetFloor);
          const isSelf = state.user.uid && String(state.user.uid) === pendingUid;
          const who = isSelf ? '你的' : `${best.username || best.member?.username || 'TA'} 的`;
          const extra = matches.length > 1 ? `（共 ${matches.length} 条）` : '';
          showToast(`已定位到${who}回复 #${targetFloor} 楼${extra}`, 'success');
          return true;
        }
      }
      if (isFinal) {
        post._pendingScrollUid = '';
        post._pendingScrollTime = '';
        showToast('未在已加载回复中找到该用户的回复', 'warning');
      }
      return false;
    }

    const pendingFloor = Number(post._pendingScrollFloor) || 0;
    if (pendingFloor) {
      const hasFloor = !!(post.byFloor && post.byFloor.has(pendingFloor))
        || (post.replyList || []).some((r) => Number(r.floor) === pendingFloor);
      if (hasFloor) {
        const alreadyHighlighted = post._lastResolvedFloor === pendingFloor;
        post._lastResolvedFloor = pendingFloor;
        if (!alreadyHighlighted) {
          jumpToFloor(pendingFloor);
        } else {
          const targetEl = modalOverlay.querySelector(`.yhn-floor-${pendingFloor}`);
          if (targetEl) {
            if (state.isStandalone) {
              const top = (window.scrollY || document.documentElement.scrollTop || 0) + targetEl.getBoundingClientRect().top - 72;
              window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
            } else {
              const base = modalOverlay.getBoundingClientRect().top;
              const top = modalOverlay.scrollTop + targetEl.getBoundingClientRect().top - base - 72;
              modalOverlay.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
            }
          }
        }
        if (isFinal) {
          post._pendingScrollFloor = 0;
          post._pendingScrollTs = 0;
        }
        return true;
      }
      if (isFinal) {
        post._pendingScrollFloor = 0;
        post._pendingScrollTs = 0;
        showToast(`未在已加载回复中找到 #${pendingFloor} 楼`, 'warning');
      }
    }
    return false;
  }

  // 仅局部刷新评论区，不重绘主帖卡片、图片与底部原版回复框（避免闪烁、二次加载与补页跳偏）
  function renderCommentsOnly() {
    if (!modalOverlay || !state.showDetail) return;
    const commentBox = modalOverlay.querySelector('.yhn-comment-box');
    if (!commentBox) return renderPostDetail();

    const p = state.post;
    const skipAnchor = !!(p && p._skipScrollAnchorOnce);
    if (p && p._skipScrollAnchorOnce) p._skipScrollAnchorOnce = false;
    const now = Date.now();
    const pendingFresh = !!(p && (state.bgFetchingPages || (p._pendingScrollTs && (now - p._pendingScrollTs) < 4000)));
    const pendingReply = !!(p && p._pendingScrollTarget === 'reply');
    const pendingUid = !!(p && p._pendingScrollUid);
    const pendingFloor = pendingFresh && p._pendingScrollFloor ? Number(p._pendingScrollFloor) : 0;

    // 若用户当前正在看回复框（或已滚动到底部准备回复），以回复框自身作为视觉锚点，防止上方补页插楼把回复框顶出屏幕
    const replyBox = modalOverlay.querySelector('.yhn-reply-box');
    const viewTop = state.isStandalone ? 0 : modalOverlay.getBoundingClientRect().top;
    const viewBottom = state.isStandalone ? window.innerHeight : modalOverlay.getBoundingClientRect().bottom;
    const replyRectBefore = replyBox ? replyBox.getBoundingClientRect() : null;
    const replyInViewBefore = !skipAnchor && !!(replyRectBefore && replyRectBefore.top < viewBottom - 40 && replyRectBefore.bottom > viewTop + 40);
    const replyAnchorTop = replyRectBefore ? (replyRectBefore.top - viewTop) : 0;

    // 若用户已主动滚动阅读评论区，记录当前视口顶部可见楼层及偏移，重绘后做像素级锚点补偿
    let anchorFloor = 0;
    let anchorOffset = 0;
    const curScrollTop = state.isStandalone
      ? (window.scrollY || document.documentElement.scrollTop || 0)
      : modalOverlay.scrollTop;
    if (!skipAnchor && !pendingReply && !pendingFloor && !pendingUid && !replyInViewBefore && p && p._userScrolled && curScrollTop > 80) {
      const nodes = commentBox.querySelectorAll('.yhn-comment[data-floor]');
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.bottom > viewTop + 20) {
          anchorFloor = Number(node.dataset.floor) || 0;
          anchorOffset = rect.top - viewTop;
          break;
        }
      }
    }

    commentBox.innerHTML = renderCommentBoxInnerHtml();
    enhanceContent(commentBox);
    syncProgressRail();
    if (state.showRelation) updateRelationPanel(state.relationTarget);

    // 恢复或锁定用户刚才的定位目标，避免后台分页插楼把回复框/目标楼层顶偏
    if (pendingReply) {
      scrollReplyBoxIntoFullView(false);
      updateProgressRail();
    } else if (pendingUid || pendingFloor) {
      tryResolvePendingScroll(p, !state.bgFetchingPages);
      updateProgressRail();
    } else if (replyInViewBefore && replyBox) {
      const curViewTop = state.isStandalone ? 0 : modalOverlay.getBoundingClientRect().top;
      const delta = (replyBox.getBoundingClientRect().top - curViewTop) - replyAnchorTop;
      if (Math.abs(delta) > 2) {
        if (state.isStandalone) window.scrollBy(0, delta);
        else modalOverlay.scrollTop += delta;
      }
      updateProgressRail();
    } else if (anchorFloor) {
      const anchorEl = commentBox.querySelector(`.yhn-floor-${anchorFloor}`);
      if (anchorEl) {
        const curViewTop = state.isStandalone ? 0 : modalOverlay.getBoundingClientRect().top;
        const delta = (anchorEl.getBoundingClientRect().top - curViewTop) - anchorOffset;
        if (Math.abs(delta) > 2) {
          if (state.isStandalone) window.scrollBy(0, delta);
          else modalOverlay.scrollTop += delta;
        }
      }
      updateProgressRail();
    }
  }

  function updateComment(button) {
    const current = button.closest('.yhn-comment');
    const floor = Number(current?.dataset.floor);
    if (!floor) return renderCommentsOnly();
    // 冗余模式同一楼既可能是独立根，也可能在另一棵子树中。
    const views = state.config.commentDisplayType === CommentDisplayType.FloorInFloorNested
      ? modalOverlay.querySelectorAll(`.yhn-comment.yhn-floor-${floor}`) : [current];
    for (const view of views) {
      const node = view.classList.contains('yhn-level-0')
        ? displayedRoots.find((r) => r.floor === floor) : state.post.byFloor.get(floor);
      if (!node) return renderCommentsOnly();
      renderComment(node, view, buildThreadAvatarColorMap(getThreadRootNode(node)));
    }
  }

  let replyIframeObserver = null;
  function scheduleLazyReplyIframe() {
    if (replyIframeObserver) {
      replyIframeObserver.disconnect();
      replyIframeObserver = null;
    }
    const mount = document.getElementById('yhn-native-reply-mount');
    if (!mount) return;
    const url = getReplyIframeUrl();
    if (state.replyIframeEl && (state.replyIframeEl.dataset.yhnSrcdoc === '1' || state.replyIframeUrl === url)) {
      mountNativeReplyIframe();
      return;
    }
    // 若已从帖子 HTML 中提取到原版表单，srcdoc 零网络请求不占会话锁，0ms 立即挂载与评论同帧秒出
    if (state.post.actions.replyForm?.srcdocParts || !state.bgFetchingPages) {
      mountNativeReplyIframe();
      return;
    }
    mount.innerHTML = '<div class="yhn-sub-hint" style="padding:18px 0;text-align:center;">回复框将在浏览到底部或分页加载完成后自动就绪...</div>';
    if (typeof IntersectionObserver !== 'undefined') {
      replyIframeObserver = new IntersectionObserver((entries) => {
        if (mount.isConnected && entries.some((e) => e.isIntersecting)) {
          if (replyIframeObserver) {
            replyIframeObserver.disconnect();
            replyIframeObserver = null;
          }
          if (state.showDetail && !state.isStandalone) mountNativeReplyIframe();
        }
      }, { root: modalOverlay, rootMargin: '360px 0px' });
      replyIframeObserver.observe(mount);
    }
  }

  // ==================== +1 复读机直发、偷词 & 自定义快捷回复 ====================
  const QR_ICON_BOLT = '<svg class="yhn-qr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>';
  const QR_ICON_GEAR = '<svg class="yhn-qr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
  const QR_ICON_CHECK = '<svg class="yhn-qr-ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const QR_ICON_STEAL = '<svg class="yhn-qr-ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>';
  const QR_ICON_LEFT = '<svg class="yhn-qr-ico xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
  const QR_ICON_RIGHT = '<svg class="yhn-qr-ico xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';
  const QR_ICON_CLOSE = '<svg class="yhn-qr-ico xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  const QR_ICON_SMILE = '<svg class="yhn-qr-ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>';
  const QR_ICON_PLUS = '<svg class="yhn-qr-ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
  const QR_ICON_DOWN = '<svg class="yhn-qr-ico xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  const QR_ICON_UP = '<svg class="yhn-qr-ico xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>';

  function isCurrentUserComment(c) {
    if (!c || !state.user || !state.user.isLogin) return false;
    if (state.user.uid && c.uid && String(state.user.uid) === String(c.uid)) return true;
    if (state.user.username && c.username && String(state.user.username).trim() === String(c.username).trim()) return true;
    return false;
  }

  function isYaohuoEmojiImg(img) {
    if (!img) return false;
    const src = String(img.getAttribute('data-src') || img.getAttribute('src') || '').trim();
    if (/face\/|emoji|emoticon/i.test(src)) return true;
    if (img.classList && (img.classList.contains('ubbemoji') || img.classList.contains('is-inline') || img.classList.contains('yhn-emoji'))) return true;
    return false;
  }

  function normalizeImgSrcForUbb(rawSrc) {
    const s = String(rawSrc || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
    if (/^face\//i.test(s)) return s;
    if (/^\/face\//i.test(s)) return s.slice(1);
    try {
      const u = new URL(s, location.origin);
      if (u.origin === location.origin && /^\/face\//i.test(u.pathname)) {
        return u.pathname.slice(1) + (u.search || '');
      }
      return u.href;
    } catch (_) {
      return s;
    }
  }

  function extractRepeatablePayload(c) {
    const empty = { ok: false, ubb: '', mediaUbb: '', text: '', thumb: '', hasMedia: false };
    if (!c || state.config.enablePlus1 === false) return empty;
    if (!state.user || !state.user.isLogin || !state.post || !state.post.actions || !state.post.actions.replyForm) return empty;
    if (isCurrentUserComment(c)) return empty;

    const rawHtml = c.hideCallUserReplyContent || c.reply_content || '';
    if (!rawHtml) return empty;
    if (c._repeatCacheHtml === rawHtml && c._repeatCacheRes) return c._repeatCacheRes;

    const box = document.createElement('div');
    box.innerHTML = rawHtml;
    box.querySelectorAll('.reply-quote, .replay-other, .recolon, .reply-quote-chat, script, style').forEach((el) => el.remove());
    if (box.querySelector('.CodeContainer, pre, .yhn-attach-card, .yhn-attach-list')) return empty;

    let plainText = '';
    let ubbParts = [];
    let mediaUbbParts = [];
    let emojiCount = 0;
    let stickerCount = 0;
    let firstThumb = '';

    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const t = node.nodeValue || '';
        if (t) {
          plainText += t;
          ubbParts.push(t);
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === 'BR') {
        plainText += '\n';
        ubbParts.push('\n');
        return;
      }
      if (tag === 'IMG') {
        const rawSrc = node.getAttribute('data-orig-src') || node.getAttribute('data-src') || node.getAttribute('src') || '';
        const ubbAttr = (node.getAttribute('data-u') || '').trim();
        const normSrc = normalizeImgSrcForUbb(rawSrc);
        if (!ubbAttr && !normSrc) return;
        const isEmoji = isYaohuoEmojiImg(node);
        if (isEmoji) emojiCount += 1;
        else stickerCount += 1;
        if (!firstThumb) {
          try {
            firstThumb = new URL(rawSrc, location.origin).href;
          } catch (_) {
            firstThumb = rawSrc;
          }
        }
        const imgUbb = ubbAttr || `[img]${normSrc}[/img]`;
        ubbParts.push(imgUbb);
        mediaUbbParts.push(imgUbb);
        return;
      }
      for (let child = node.firstChild; child; child = child.nextSibling) {
        walk(child);
      }
    };
    walk(box);

    const cleanText = plainText.replace(/\s+/g, ' ').trim();
    const ubb = ubbParts.join('').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

    if (stickerCount > 2 || cleanText.length > 100 || !ubb) {
      c._repeatCacheHtml = rawHtml;
      c._repeatCacheRes = empty;
      return empty;
    }

    const res = {
      ok: true,
      ubb,
      mediaUbb: mediaUbbParts.join(' ').trim(),
      text: cleanText.slice(0, 60),
      thumb: firstThumb,
      hasMedia: (emojiCount + stickerCount) > 0
    };
    c._repeatCacheHtml = rawHtml;
    c._repeatCacheRes = res;
    return res;
  }

  function quickReplySig(item) {
    if (!item) return '';
    const u = String(item.ubb || item.text || '').trim();
    return u.toLowerCase();
  }

  function isQuickReplyStolen(payload) {
    if (!payload || !payload.ubb) return false;
    const sig = String(payload.ubb).trim().toLowerCase();
    return state.quickReplies.some((q) => quickReplySig(q) === sig);
  }

  function collectYaohuoEmojiPool() {
    const pool = [];
    const seen = new Set();
    const pushCode = (code) => {
      const c = String(code || '').trim();
      if (c && !seen.has(c) && !/data:|blob:/i.test(c)) {
        seen.add(c);
        pool.push(c);
      }
    };
    const scanDoc = (doc) => {
      if (!doc || !doc.querySelectorAll) return;
      doc.querySelectorAll('.ubb-pop.emoji img[data-u], #emoticon-container img, .emoticon-popup img').forEach((img) => {
        const entry = extractNativeEmojiEntry(img, 'ubb');
        if (entry && entry.ubb) pushCode(entry.ubb);
      });
    };
    try { scanDoc(document); } catch (_) {}
    try { if (state.replyIframeEl && state.replyIframeEl.contentDocument) scanDoc(state.replyIframeEl.contentDocument); } catch (_) {}
    if (pool.length) {
      try { localStorage.setItem(STORAGE_KEYS.NATIVE_EMOJI_CACHE, JSON.stringify(pool.slice(0, 80))); } catch (_) {}
      return pool;
    }
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.NATIVE_EMOJI_CACHE) || '[]');
      if (Array.isArray(cached) && cached.length) return cached;
    } catch (_) {}
    return [];
  }

  function pickRandomYaohuoEmoji() {
    if (state.randomEmojiPool && state.randomEmojiPool.length) {
      const picked = state.randomEmojiPool[Math.floor(Math.random() * state.randomEmojiPool.length)];
      if (picked && picked.ubb) return picked.ubb;
    }
    const pool = collectYaohuoEmojiPool();
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
    // 绝不兜底伪造不存在的 face/1.gif 导致手机端出现 404 裂图
    return '';
  }

  function extractNativeEmojiEntry(nativeItem, mode) {
    if (!nativeItem) return null;
    const img = nativeItem.tagName === 'IMG' ? nativeItem : nativeItem.querySelector('img');
    if (!img) return null;
    const rawSrc = (img.getAttribute('src') || '').trim();
    const lazySrc = (img.dataset?.src || img.getAttribute('data-original') || '').trim();
    const dataU = (img.dataset && img.dataset.u ? String(img.dataset.u).trim() : '');
    // 优先拿到真实可用的图片 URL（跳过 data: 占位图）
    const pickUrl = (candidates) => {
      for (const c of candidates) {
        const s = String(c || '').trim();
        if (s && !s.startsWith('data:') && !s.startsWith('blob:')) return s;
      }
      return '';
    };
    const dataUInner = dataU.replace(/^\[img\]/i, '').replace(/\[\/img\]$/i, '').trim();
    const thumb = pickUrl([rawSrc, lazySrc, dataUInner, img.currentSrc]);
    let ubb = '';
    if (dataU && /^\[img\].+\[\/img\]$/i.test(dataU)) {
      ubb = dataU;
    } else if (dataUInner && !dataUInner.startsWith('data:')) {
      const norm = normalizeImgSrcForUbb(dataUInner);
      ubb = norm ? `[img]${norm}[/img]` : '';
    } else if (thumb) {
      const norm = normalizeImgSrcForUbb(thumb);
      ubb = norm ? `[img]${norm}[/img]` : '';
    }
    if (!ubb) return null;
    const rawAlt = (nativeItem.querySelector && nativeItem.querySelector('div')?.getAttribute('title')) || img.getAttribute('alt') || img.getAttribute('title') || '';
    const label = String(rawAlt).replace(/\.[a-z0-9]+$/i, '').trim().slice(0, 24);
    let absThumb = thumb;
    try { absThumb = new URL(thumb, location.origin).href; } catch (_) {}
    return { ubb, thumb: absThumb, label };
  }

  function toggleRandomEmojiPoolItem(entry) {
    if (!entry || !entry.ubb) return false;
    const key = entry.ubb.trim().toLowerCase();
    const idx = state.randomEmojiPool.findIndex((x) => String(x.ubb || '').trim().toLowerCase() === key);
    if (idx >= 0) {
      state.randomEmojiPool.splice(idx, 1);
      saveRandomEmojiPool(state.randomEmojiPool);
      updateQuickReplySlot();
      return false;
    }
    state.randomEmojiPool.push(entry);
    saveRandomEmojiPool(state.randomEmojiPool);
    updateQuickReplySlot();
    return true;
  }

  function isInRandomEmojiPool(ubb) {
    if (!ubb) return false;
    const key = String(ubb).trim().toLowerCase();
    return state.randomEmojiPool.some((x) => String(x.ubb || '').trim().toLowerCase() === key);
  }

  async function openNativeEmojiPickerForMode(mode = 'insert') {
    emojiStudioPickMode = mode;
    emojiStudioPendingQuick = null;
    if (!state.isStandalone && state.user.isLogin && state.post && state.post.actions && state.post.actions.replyForm) {
      mountNativeReplyIframe();
    }
    const findTrigger = () => {
      try {
        let doc = null;
        if (state.isStandalone) {
          doc = document;
        } else if (state.replyIframeEl && state.replyIframeEl.contentDocument) {
          doc = state.replyIframeEl.contentDocument;
        }
        if (!doc) return null;
        const root = state.isStandalone ? (document.getElementById('yhn-native-reply-mount') || doc) : doc;
        const ubbBtn = root.querySelector('.ubb-btn[data-k="emoji"]');
        if (ubbBtn) return { doc, root, kind: 'ubb', btn: ubbBtn };
        const classicBtn = root.querySelector('.ulselect .select_label, #emoticon-btn, a[onclick*="emoticon"]');
        if (classicBtn) return { doc, root, kind: 'classic', btn: classicBtn };
      } catch (_) {}
      return null;
    };

    let found = findTrigger();
    if (!found) {
      showToast('正在加载回复框表情面板…', 'info');
      const deadline = Date.now() + 2800;
      while (Date.now() < deadline && !found) {
        await sleep(90);
        found = findTrigger();
      }
    }
    if (!found) {
      showToast('当前回复框未检测到表情面板', 'error');
      return;
    }

    const { doc, root, kind, btn } = found;
    const iframeEl = state.isStandalone ? null : state.replyIframeEl;
    if (kind === 'ubb') {
      const ubbPop = root.querySelector('.ubb-pop.emoji');
      if (!ubbPop || !ubbPop.classList.contains('show')) {
        try { btn.click(); } catch (_) {}
      }
      setTimeout(() => syncEmojiStudioFromDoc(doc, iframeEl), 40);
      setTimeout(() => syncEmojiStudioFromDoc(doc, iframeEl), 220);
      return;
    }
    try { btn.click(); } catch (_) {}
    setTimeout(() => syncEmojiStudioFromDoc(doc, iframeEl), 40);
    setTimeout(() => syncEmojiStudioFromDoc(doc, iframeEl), 220);
  }

  function getActiveReplyFormContext() {
    let liveForm = null;
    try {
      if (state.isStandalone && state.nativeStickyEl) {
        liveForm = state.nativeStickyEl.querySelector('form[name="f"]');
      } else if (state.replyIframeEl && state.replyIframeEl.contentDocument) {
        liveForm = state.replyIframeEl.contentDocument.querySelector('form[name="f"]');
      }
    } catch (_) {}

    const baseForm = state.post && state.post.actions && state.post.actions.replyForm;
    const ajaxAttr = liveForm && (liveForm.getAttribute('data-ajax-url') || liveForm.getAttribute('data-quick-reply-url') || liveForm.getAttribute('data-ajax-action'));
    const action = ajaxAttr || (liveForm && liveForm.getAttribute('action')) || (baseForm && baseForm.action) || '';
    const fields = Object.assign({}, (baseForm && baseForm.fields) || {});
    if (liveForm) {
      liveForm.querySelectorAll('input[type="hidden"]').forEach((inp) => {
        if (inp.name) fields[inp.name] = inp.value;
      });
      // 保留原版表单提交按钮参数（如 g=快速回复）与通知勾选状态，100% 贴近原版 AJAX 回帖请求
      const submitInp = liveForm.querySelector('input[type="submit"][name], button[type="submit"][name]');
      if (submitInp && submitInp.name && !fields[submitInp.name]) {
        fields[submitInp.name] = submitInp.value || '快速回复';
      }
      const sendmsgInp = liveForm.querySelector('input[name="sendmsg"]');
      if (sendmsgInp) {
        if (sendmsgInp.type === 'checkbox') {
          if (sendmsgInp.checked) fields.sendmsg = sendmsgInp.value || '1';
          else delete fields.sendmsg;
        } else if (sendmsgInp.value) {
          fields.sendmsg = sendmsgInp.value;
        }
      }
    }
    return { action, fields };
  }

  async function silentRefreshAfterDirectReply(post, baseMaxFloor, jumpToNewFloor = false, rewardHint = '') {
    try {
      const p = post;
      if (!p || !p.id || !isCurrent(p)) return false;
      const url = p.classid
        ? `${location.origin}/bbs/book_re.aspx?action=class&siteid=${p.siteid || '1000'}&classid=${p.classid}&id=${p.id}&ot=0&page=1&_yhn_ts=${Date.now()}`
        : `${p.href || `${location.origin}/bbs-${p.id}.html`}${(p.href || '').includes('?') ? '&' : '?'}_yhn_ts=${Date.now()}`;
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok || !isCurrent(p)) return false;
      const doc = parseHtmlToDoc(await res.text());
      if (!isCurrent(p)) return false;
      const freshPage1 = YaohuoParser.parseRepliesFromDoc(doc, p.member.uid);
      if (!freshPage1.length) return false;
      const merged = freshPage1.concat(p.replyList);
      YaohuoParser.buildReplyTrees(p, merged);
      p.totalReplies = Math.max(p.totalReplies, p.replyList.length);
      const newMaxFloor = p.replyList.length ? Math.max(...p.replyList.map((r) => r.floor)) : 0;
      if (newMaxFloor > baseMaxFloor) {
        renderCommentsOnly();
        if (rewardHint !== null) {
          showReplyRewardToast(newMaxFloor, rewardHint || '', null);
        }
        if (jumpToNewFloor) {
          setTimeout(() => isCurrent(p) && jumpToFloor(newMaxFloor), 120);
        }
        return true;
      }
    } catch (_) {}
    return false;
  }

  function restoreReplyDraftAfterDirect(pending) {
    if (!pending || !pending.doc) return;
    try {
      const root = pending.root || pending.doc;
      const ta = root.querySelector('textarea[name="content"], textarea');
      const wys = root.querySelector('.ubb-wys');
      if (pending.origTaVal || pending.origWysHtml) {
        if (ta) {
          ta.value = pending.origTaVal || '';
          try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        }
        if (wys) {
          wys.innerHTML = pending.origWysHtml || '';
          wys.classList.toggle('is-empty', !pending.origWysHtml);
          try { wys.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        }
      }
      if (pending.restoreTarget) {
        state.replyTarget = pending.origReplyTarget || null;
        const sticky = root.closest ? (root.closest('.sticky') || root.querySelector('.sticky')) : root.querySelector('.sticky');
        if (sticky) syncNativeReplyTargetInputs(sticky);
      }
    } catch (_) {}
  }

  async function waitForLiveReplyForm(timeoutMs = 1400) {
    const pickLive = () => {
      try {
        if (state.isStandalone) {
          const root = document.getElementById('yhn-native-reply-mount') || state.nativeStickyEl;
          const form = root && root.querySelector('form[name="f"]');
          const submitBtn = form && form.querySelector('input[type="submit"], button[type="submit"]');
          if (form && submitBtn) return { doc: document, root, form, submitBtn };
        } else if (state.replyIframeEl && state.replyIframeEl.contentDocument) {
          const doc = state.replyIframeEl.contentDocument;
          const form = doc.querySelector('form[name="f"]');
          const submitBtn = form && form.querySelector('input[type="submit"], button[type="submit"]');
          if (form && submitBtn) return { doc, root: doc, form, submitBtn };
        }
      } catch (_) {}
      return null;
    };
    const immediate = pickLive();
    if (immediate) return immediate;
    if (!state.isStandalone && state.user.isLogin && state.post && state.post.actions && state.post.actions.replyForm) {
      mountNativeReplyIframe();
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(80);
      const found = pickLive();
      if (found) return found;
    }
    return null;
  }

  async function submitViaNativeQuickReply(ubbContent, opts = {}) {
    const { replyTarget = null, jumpToNewFloor = false } = opts;
    const live = await waitForLiveReplyForm(1400);
    if (!live) return null;

    const { doc, root, form, submitBtn } = live;
    if (submitBtn.disabled) return null;

    const ta = root.querySelector('textarea[name="content"], textarea');
    const wys = root.querySelector('.ubb-wys');
    const origTaVal = ta ? (ta.value || '') : '';
    const origWysHtml = wys ? (wys.innerHTML || '') : '';
    const origReplyTarget = state.replyTarget;
    const restoreTarget = replyTarget !== state.replyTarget;

    // 临时同步目标楼层与要发送的 UBB 内容到原版表单，100% 走妖火官方 QuickReplyAjax 通道
    const sticky = form.closest('.sticky') || root.querySelector('.sticky') || form;
    if (restoreTarget) {
      state.replyTarget = replyTarget;
      syncNativeReplyTargetInputs(sticky);
    }
    // 直接写入纯文本 UBB 到 .ubb-wys 和 textarea，绝不伪造 <img> 节点（防止 UbbToolbar.js 序列化时把未知 <img> 过滤清空导致图片发不出去）
    if (wys) {
      wys.textContent = ubbContent;
      wys.classList.remove('is-empty');
      try { wys.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    }
    if (ta) {
      ta.value = ubbContent;
      try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { ta.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (state.directReplyPending && state.directReplyPending.finish === finish) {
          state.directReplyPending = null;
        }
        resolve(res);
      };
      const timer = setTimeout(() => {
        // 超时未收到 yh:reply-posted：检查原版 #retip 是否有错误提示
        let errTxt = '';
        try {
          const tip = doc.getElementById('retip');
          if (tip && tip.textContent) errTxt = tip.textContent.replace(/\s+/g, ' ').trim();
        } catch (_) {}
        restoreReplyDraftAfterDirect({ doc, root, origTaVal, origWysHtml, origReplyTarget, restoreTarget });
        if (errTxt) showToast(errTxt, 'error');
        finish({ ok: false, reason: errTxt || 'timeout' });
      }, 6500);

      state.directReplyPending = {
        finish,
        jumpToNewFloor,
        doc,
        root,
        origTaVal,
        origWysHtml,
        origReplyTarget,
        restoreTarget
      };
      try {
        submitBtn.click();
      } catch (e) {
        restoreReplyDraftAfterDirect(state.directReplyPending);
        finish(null);
      }
    });
  }

  // ==================== 祝福回复彩蛋（方案 B：高空烟花 + 礼花彩带，零外链原生 Canvas） ====================
  let blessingFxCanvas = null;
  let blessingFxRaf = 0;
  let blessingFxShells = [];
  let blessingFxSparks = [];
  let blessingFxConfettis = [];
  let lastBlessingFxAt = 0;

  const BLESSING_NEG_RE = /(?:不恭喜|没恭喜|别恭喜|没中奖|未中奖|不祝贺|没上岸)/;
  const BLESSING_CONFETTI_RE = /(?:恭喜发财|恭喜|祝贺|生日快乐|新婚快乐|百年好合|早生贵子|金榜题名|升职加薪|乔迁之喜|前程似锦|喜提|中奖|上岸)/;
  const BLESSING_FIREWORK_RE = /(?:平安顺利|一路平安|平安喜乐|顺顺利利|万事如意|心想事成|身体健康|阖家幸福|好运连连|步步高升|一切顺利|大吉大利|财源广进|新年快乐|新春快乐|春节快乐|元旦快乐|跨年快乐|除夕快乐|过年好|拜年|20\d{2}快乐|元宵快乐|端午安康|端午快乐|七夕快乐|中秋快乐|花好月圆|重阳安康|冬至快乐|腊八快乐|国庆快乐|五一快乐|劳动节快乐|圣诞快乐|平安夜快乐|情人节快乐|儿童节快乐|母亲节快乐|父亲节快乐|教师节快乐)/;

  function captureElementCenter(el) {
    if (!el || !el.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return null;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || x > window.innerWidth || y < 0 || y > window.innerHeight) return null;
    return { x, y };
  }

  function matchBlessingReply(raw) {
    const clean = String(raw || '')
      .replace(/\[quote\][\s\S]*?\[\/quote\]/gi, ' ')
      .replace(/\[img\][\s\S]*?\[\/img\]/gi, ' ')
      .replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length > 120) return null;
    if (BLESSING_NEG_RE.test(clean)) return null;
    const fw = clean.match(BLESSING_FIREWORK_RE);
    if (fw) return { kind: 'firework', keyword: fw[0] };
    const cf = clean.match(BLESSING_CONFETTI_RE);
    if (cf) return { kind: 'confetti', keyword: cf[0] };
    return null;
  }

  function getPostStageBounds() {
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 720;
    const wrap = modalOverlay && modalOverlay.querySelector('.yhn-main-wrap');
    if (wrap) {
      const r = wrap.getBoundingClientRect();
      if (r.width >= 240) {
        return {
          left: Math.max(0, r.left),
          right: Math.min(vw, r.right),
          width: Math.min(vw, r.right) - Math.max(0, r.left),
          vw,
          vh
        };
      }
    }
    return { left: 0, right: vw, width: vw, vw, vh };
  }

  function ensureBlessingFxCanvas() {
    if (blessingFxCanvas && blessingFxCanvas.isConnected) return blessingFxCanvas;
    const c = document.createElement('canvas');
    c.id = 'yhn-blessing-fx-canvas';
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:100220;';
    document.body.appendChild(c);
    blessingFxCanvas = c;
    return c;
  }

  function startBlessingFxLoop() {
    if (blessingFxRaf) return;
    const tick = () => {
      if (!blessingFxCanvas || !blessingFxCanvas.isConnected) {
        blessingFxRaf = 0;
        return;
      }
      const vw = window.innerWidth || 390;
      const vh = window.innerHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(vw * dpr);
      const targetH = Math.round(vh * dpr);
      if (blessingFxCanvas.width !== targetW || blessingFxCanvas.height !== targetH) {
        blessingFxCanvas.width = targetW;
        blessingFxCanvas.height = targetH;
      }
      const ctx = blessingFxCanvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      const dark = isDarkMode(state.config.themeMode);
      ctx.save();
      if (dark) ctx.globalCompositeOperation = 'lighter';

      for (let i = blessingFxShells.length - 1; i >= 0; i--) {
        const s = blessingFxShells[i];
        s.px = s.x; s.py = s.y;
        s.x += s.vx; s.y += s.vy; s.vy += 0.16;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        if (s.vy >= -0.4 || s.y <= s.targetY) {
          const isMb = isMobileViewport();
          const count = isMb ? 34 : 52;
          const palette = dark
            ? ['#ffd166', '#ff6b6b', '#4cc9f0', '#a78bfa', '#34d399', '#fb923c', '#f472b6']
            : ['#d97706', '#dc2626', '#2563eb', '#7c3aed', '#059669', '#ea580c', '#db2777'];
          const secColor = palette[Math.floor(Math.random() * palette.length)];
          for (let k = 0; k < count; k++) {
            const ang = (Math.PI * 2 * k) / count + (Math.random() - 0.5) * 0.15;
            const spd = (isMb ? 2.1 : 2.6) + Math.random() * (isMb ? 3.2 : 4.2);
            const inner = k % 3 === 0;
            blessingFxSparks.push({
              x: s.x, y: s.y, px: s.x, py: s.y,
              vx: Math.cos(ang) * spd * (inner ? 0.58 : 1),
              vy: Math.sin(ang) * spd * (inner ? 0.58 : 1),
              alpha: 1,
              decay: 0.013 + Math.random() * 0.011,
              size: inner ? 1.9 : (1.7 + Math.random() * 1.4),
              color: inner ? secColor : s.color,
              twinkle: Math.random() < 0.35
            });
          }
          blessingFxShells.splice(i, 1);
        }
      }

      for (let i = blessingFxSparks.length - 1; i >= 0; i--) {
        const p = blessingFxSparks[i];
        p.px = p.x; p.py = p.y;
        p.vx *= 0.966; p.vy *= 0.966; p.vy += 0.055;
        p.x += p.vx; p.y += p.vy;
        p.alpha -= p.decay;
        if (p.alpha <= 0.02) { blessingFxSparks.splice(i, 1); continue; }
        const a = p.twinkle ? p.alpha * (0.55 + Math.random() * 0.45) : p.alpha;
        ctx.globalAlpha = Math.max(0, Math.min(1, a));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.restore();

      for (let i = blessingFxConfettis.length - 1; i >= 0; i--) {
        const c = blessingFxConfettis[i];
        c.vx *= 0.982;
        c.vy = Math.min(c.vy + 0.14, 3.4);
        c.sway += 0.09;
        c.x += c.vx + Math.sin(c.sway) * 0.7;
        c.y += c.vy;
        c.rot += c.vrot;
        c.tilt += c.vtilt;
        if (c.y > vh + 24) c.alpha -= 0.14;
        else if (c.vy > 0.5) c.alpha -= 0.007;
        if (c.alpha <= 0.02) { blessingFxConfettis.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = Math.max(0, c.alpha);
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(c.tilt))));
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      if (blessingFxShells.length || blessingFxSparks.length || blessingFxConfettis.length) {
        blessingFxRaf = requestAnimationFrame(tick);
      } else {
        blessingFxRaf = 0;
        if (blessingFxCanvas) {
          blessingFxCanvas.remove();
          blessingFxCanvas = null;
        }
      }
    };
    blessingFxRaf = requestAnimationFrame(tick);
  }

  function maybeTriggerBlessingFx(rawText, originPoint = null) {
    if (state.config.enableBlessingFx === false) return;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (_) {}
    const now = Date.now();
    if (now - lastBlessingFxAt < 1500) return;
    const match = matchBlessingReply(rawText);
    if (!match) return;
    lastBlessingFxAt = now;

    // 延迟 100ms 起飞，衔接奖励提示弹出且避开跳楼滚动首帧
    setTimeout(() => {
      ensureBlessingFxCanvas();
      const dark = isDarkMode(state.config.themeMode);
      const palette = dark
        ? ['#ffd166', '#ff6b6b', '#4cc9f0', '#a78bfa', '#34d399', '#fb923c', '#f472b6']
        : ['#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6', '#10b981', '#f97316', '#ec4899'];
      const pick = () => palette[Math.floor(Math.random() * palette.length)];
      const bounds = getPostStageBounds();
      const isMb = isMobileViewport();

      if (match.kind === 'firework') {
        // 节日 / 平安祝福：高空烟花锁在帖子主列正上方绽放
        const relSpots = [0.22, 0.5, 0.78, 0.36];
        const total = isMb ? 3 : 4;
        for (let i = 0; i < total; i++) {
          setTimeout(() => {
            ensureBlessingFxCanvas();
            const x = bounds.left + bounds.width * (relSpots[i % relSpots.length] + (Math.random() - 0.5) * 0.08);
            const targetY = bounds.vh * (0.22 + Math.random() * 0.24);
            blessingFxShells.push({
              x, y: bounds.vh + 8, px: x, py: bounds.vh + 8,
              vx: (Math.random() - 0.5) * 1.1,
              vy: -(Math.sqrt(2 * 0.16 * (bounds.vh - targetY)) + 0.5),
              targetY,
              color: pick()
            });
            startBlessingFxLoop();
          }, i * 210 + Math.random() * 90);
        }
        return;
      }

      // 恭喜 / 生日 / 中奖等：礼花彩带
      if (originPoint) {
        // 快捷回复胶囊 / +1 按钮：就近从按钮中心向上扇形喷发
        const count = isMb ? 36 : 52;
        for (let i = 0; i < count; i++) {
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.35;
          const speed = 4.6 + Math.random() * 5.2;
          const isRibbon = i % 3 === 0;
          blessingFxConfettis.push({
            x: originPoint.x + (Math.random() - 0.5) * 18,
            y: originPoint.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            w: isRibbon ? (11 + Math.random() * 5) : (6.5 + Math.random() * 4),
            h: isRibbon ? (3.5 + Math.random() * 1.5) : (5 + Math.random() * 3),
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.24,
            tilt: Math.random() * Math.PI * 2,
            vtilt: 0.14 + Math.random() * 0.14,
            sway: Math.random() * Math.PI * 2,
            alpha: 1,
            color: pick()
          });
        }
      } else {
        // 回复框发送：从帖子主列底部左右两角向帖子中央交汇喷射双礼炮
        const pad = Math.min(42, bounds.width * 0.08);
        const cannons = [
          { x: bounds.left + pad, y: bounds.vh - 36, baseAngle: -Math.PI * 0.32 },
          { x: bounds.right - pad, y: bounds.vh - 36, baseAngle: -Math.PI * 0.68 }
        ];
        const perCannon = isMb ? 28 : 42;
        const speedScale = Math.max(0.75, Math.min(1.2, bounds.width / 680));
        cannons.forEach((cn) => {
          for (let i = 0; i < perCannon; i++) {
            const angle = cn.baseAngle + (Math.random() - 0.5) * 0.52;
            const speed = (6.2 + Math.random() * 5.6) * speedScale;
            const isRibbon = i % 3 === 0;
            blessingFxConfettis.push({
              x: cn.x, y: cn.y,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed * 1.15,
              w: isRibbon ? (11 + Math.random() * 5) : (6.5 + Math.random() * 4),
              h: isRibbon ? (3.5 + Math.random() * 1.5) : (5 + Math.random() * 3),
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 0.24,
              tilt: Math.random() * Math.PI * 2,
              vtilt: 0.14 + Math.random() * 0.14,
              sway: Math.random() * Math.PI * 2,
              alpha: 1,
              color: pick()
            });
          }
        });
      }
      startBlessingFxLoop();
    }, 100);
  }

  async function sendDirectReply(ubbContent, opts = {}) {
    const { replyTarget = null, label = '已发送', jumpToNewFloor = false, originEl = null } = opts;
    const originPoint = captureElementCenter(originEl);
    const left = Math.ceil((state.quickSendCooldownUntil - Date.now()) / 1000);
    if (left > 0) {
      showToast(`发帖冷却中，请 ${left} 秒后再发`, 'error');
      return { ok: false, reason: 'cooldown' };
    }

    const post = state.post;
    if (!post || !post.id || !state.user.isLogin) {
      showToast('请先登录妖火网', 'error');
      return { ok: false, reason: 'unauth' };
    }

    // 优先走妖火原版 QuickReplyAjax 提交通道，确保经验/妖晶奖励提示与普通回复 100% 一致
    const nativeRes = await submitViaNativeQuickReply(ubbContent, { replyTarget, jumpToNewFloor });
    if (nativeRes !== null) {
      if (nativeRes.ok) {
        state.quickSendCooldownUntil = Date.now() + 5000;
        maybeTriggerBlessingFx(ubbContent, originPoint);
        scheduleHomeDashboardRefresh();
      }
      return nativeRes;
    }

    const { action, fields } = getActiveReplyFormContext();
    if (!action) {
      showToast('当前帖子无法回复或已关闭', 'error');
      return { ok: false, reason: 'no_form' };
    }

    const params = new URLSearchParams();
    Object.entries(fields).forEach(([k, v]) => {
      if (k === 'reply' || k === 'touserid' || k === 'content') return;
      params.set(k, v == null ? '' : String(v));
    });
    if (!params.has('siteid')) params.set('siteid', String(post.siteid || '1000'));
    if (!params.has('classid')) params.set('classid', String(post.classid || '0'));
    if (!params.has('id')) params.set('id', String(post.id));
    if (!params.has('action')) params.set('action', 'add');
    if (replyTarget && replyTarget.floor > 0) {
      params.set('reply', String(replyTarget.floor));
      if (replyTarget.uid) params.set('touserid', String(replyTarget.uid));
    }
    params.set('content', ubbContent);

    const baseMaxFloor = post.replyList.length ? Math.max(...post.replyList.map((r) => r.floor)) : 0;
    try {
      const targetUrl = safeResolveUrl(action, location.origin);
      const res = await fetch(targetUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: params.toString()
      });
      const rawText = await res.text();
      if (!res.ok) {
        showToast(`发送失败 (HTTP ${res.status})`, 'error');
        return { ok: false, reason: 'http' };
      }

      // 优先解析妖火 AJAX JSON 响应
      let jsonPayload = null;
      const trimmed = rawText.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try { jsonPayload = JSON.parse(trimmed); } catch (_) {}
      }

      if (jsonPayload) {
        if (jsonPayload.success === false || jsonPayload.ok === false || jsonPayload.code === 0) {
          const errMsg = String(jsonPayload.message || jsonPayload.msg || jsonPayload.toast || '发送失败').replace(/<[^>]+>/g, '').trim();
          showToast(errMsg || '发送失败', 'error');
          return { ok: false, reason: errMsg };
        }
        state.quickSendCooldownUntil = Date.now() + 5000;
        const replyHtml = jsonPayload.reply && jsonPayload.reply.html;
        if (replyHtml && isCurrent(post)) {
          const fragDoc = parseHtmlToDoc(replyHtml);
          const parsed = YaohuoParser.parseRepliesFromDoc(fragDoc, post.member.uid);
          if (parsed.length) {
            const existingFloors = new Set(post.replyList.map((r) => r.floor));
            const newItems = parsed.filter((r) => !existingFloors.has(r.floor));
            const merged = parsed.concat(post.replyList);
            YaohuoParser.buildReplyTrees(post, merged);
            post.totalReplies = Math.max(post.totalReplies + newItems.length, post.replyList.length);
            renderCommentsOnly();
            const rewardMsg = String(jsonPayload.toast || jsonPayload.message || '').replace(/<[^>]+>/g, '').trim();
            showReplyRewardToast(parsed[0].floor, rewardMsg, jsonPayload);
            maybeTriggerBlessingFx(ubbContent, originPoint);
            if (jumpToNewFloor) {
              setTimeout(() => isCurrent(post) && jumpToFloor(parsed[0].floor), 120);
            }
            return { ok: true, floor: parsed[0].floor };
          }
        }
        const rewardMsg = String(jsonPayload.toast || jsonPayload.message || '').replace(/<[^>]+>/g, '').trim();
        showReplyRewardToast(jsonPayload.reply?.floor || '', rewardMsg, jsonPayload);
        setTimeout(() => silentRefreshAfterDirectReply(post, baseMaxFloor, jumpToNewFloor, null), 700);
        return { ok: true };
      }

      // 兼容传统 HTML 响应：合并页面所有提示区域提取完整妖晶/经验奖励与错误信息
      const respDoc = parseHtmlToDoc(rawText);
      const tipPieces = [];
      respDoc.querySelectorAll('.tip, .error, .warning, #retip, .showtip, .content').forEach((el) => {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) tipPieces.push(t);
      });
      const bodyAll = (respDoc.body?.textContent || '').replace(/\s+/g, ' ').trim();
      const tipText = (tipPieces.join(' ') || bodyAll).trim();
      const rewardRawText = `${tipText} ${bodyAll}`.trim();
      const errMatch = tipText.match(/(说话太快[^。！!]*|请\d+秒后再[^。！!]*|不能重复[^。！!]*|内容不能为空[^。！!]*|已结帖[^。！!]*|已锁[^。！!]*|未登录[^。！!]*|请先登录[^。！!]*|权限不足[^。！!]*|字数[^。！!]*|回复失败[^。！!]*)/);
      if (errMatch && !/回复成功|发表成功|成功！|获得/.test(rewardRawText)) {
        showToast(errMatch[1].trim(), 'error');
        return { ok: false, reason: errMatch[1].trim() };
      }

      state.quickSendCooldownUntil = Date.now() + 5000;
      // 与正常回复完全一致：先拉取拿到真实楼层号再弹标准奖励胶囊；若超时未拉到则兜底弹奖励胶囊
      setTimeout(async () => {
        const refreshed = await silentRefreshAfterDirectReply(post, baseMaxFloor, jumpToNewFloor, rewardRawText);
        if (!refreshed) {
          setTimeout(async () => {
            const refreshed2 = await silentRefreshAfterDirectReply(post, baseMaxFloor, jumpToNewFloor, rewardRawText);
            if (!refreshed2 && isCurrent(post)) {
              showReplyRewardToast('', rewardRawText, null);
            }
          }, 1100);
        }
      }, 650);
      return { ok: true };
    } catch (err) {
      showToast('网络异常，发送失败', 'error');
      return { ok: false, reason: 'network' };
    }
  }

  async function handlePlus1Click(key, floorNum, originBtn = null) {
    if (!key || state.plus1SentKeys.has(key)) return;
    const target = state.post && state.post.byFloor ? state.post.byFloor.get(floorNum) : null;
    if (!target) return;
    const payload = extractRepeatablePayload(target);
    if (!payload.ok) {
      showToast('该楼层内容不支持 +1 复读', 'error');
      return;
    }

    const selector = `[data-plus1-key="${key.replace(/["\\]/g, '\\$&')}"]`;
    const allBtns = modalOverlay ? Array.from(modalOverlay.querySelectorAll(selector)) : [];
    allBtns.forEach((b) => {
      b.disabled = true;
      b.classList.add('is-sending');
      b.textContent = '…';
    });

    const res = await sendDirectReply(payload.ubb, {
      replyTarget: null,
      label: `已 +1 复读${payload.text ? `「${payload.text.slice(0, 14)}」` : '表情包'}`,
      jumpToNewFloor: true,
      originEl: originBtn || allBtns[0] || null
    });

    if (res.ok) {
      state.plus1SentKeys.add(key);
      const freshBtns = modalOverlay ? Array.from(modalOverlay.querySelectorAll(selector)) : [];
      freshBtns.forEach((b) => {
        b.disabled = true;
        b.classList.remove('is-sending');
        b.classList.add('is-done');
        b.innerHTML = `${QR_ICON_CHECK}<span>已+1</span>`;
        const tools = b.closest('.yhn-author-tools');
        if (tools) tools.classList.add('keep-visible');
      });
    } else {
      allBtns.forEach((b) => {
        if (!b.isConnected) return;
        b.disabled = false;
        b.classList.remove('is-sending');
        b.textContent = '+1';
      });
    }
  }

  let stealSheetEl = null;
  let stealSheetCtx = null; // { floorNum, payload, mode: 'both' | 'text' | 'media' }

  function closeStealSheet() {
    stealSheetCtx = null;
    if (stealSheetEl) {
      stealSheetEl.classList.remove('is-open');
      stealSheetEl.style.display = 'none';
    }
  }

  function commitStealQuickReply(floorNum, itemObj, toastPrefix = '已收到快捷回复') {
    const newItem = normalizeQuickReplyItem(itemObj);
    if (!newItem) return false;
    if (state.quickReplies.some((q) => quickReplySig(q) === quickReplySig(newItem))) {
      showToast('快捷回复里已经有这条了', 'info');
      return false;
    }
    state.quickReplies.push(newItem);
    saveQuickReplies(state.quickReplies);
    updateQuickReplySlot();
    if (modalOverlay) {
      modalOverlay.querySelectorAll(`[data-steal-floor="${floorNum}"]`).forEach((btn) => {
        btn.disabled = true;
        btn.classList.add('is-stolen');
        btn.innerHTML = `${QR_ICON_CHECK}<span>已收</span>`;
      });
    }
    showToast(`${toastPrefix}：「${newItem.text || '表情'}」`, 'success');
    return true;
  }

  function renderStealSheet() {
    if (!stealSheetCtx || !appRoot) return;
    if (!stealSheetEl || !stealSheetEl.isConnected) {
      stealSheetEl = document.createElement('div');
      stealSheetEl.id = 'yhn-steal-sheet';
      stealSheetEl.className = 'yhn-qr-sheet yhn-steal-sheet';
      stealSheetEl.style.display = 'none';
      stealSheetEl.addEventListener('click', (e) => {
        if (e.target.closest('[data-steal-close]')) {
          stopEvent(e);
          closeStealSheet();
          return;
        }
        const modeBtn = e.target.closest('[data-steal-mode]');
        if (modeBtn && stealSheetCtx) {
          stopEvent(e);
          stealSheetCtx.mode = modeBtn.dataset.stealMode;
          renderStealSheet();
          const inp = stealSheetEl.querySelector('.yhn-steal-inp');
          if (inp) { inp.focus(); inp.select(); }
          return;
        }
        if (e.target.closest('[data-steal-save]') && stealSheetCtx) {
          stopEvent(e);
          const inp = stealSheetEl.querySelector('.yhn-steal-inp');
          const nameVal = (inp ? inp.value : '').trim().slice(0, 60);
          const { floorNum, payload, mode } = stealSheetCtx;
          if (!nameVal) {
            showToast(mode === 'text' ? '文案不能为空' : '请先起一个纯文字名称', 'error');
            if (inp) inp.focus();
            return;
          }
          if (mode === 'text') {
            commitStealQuickReply(floorNum, { text: nameVal }, '已收进文字快捷回复');
          } else if (mode === 'media') {
            commitStealQuickReply(floorNum, { text: nameVal.slice(0, 24), ubb: payload.mediaUbb || payload.ubb, thumb: payload.thumb }, '已收进表情快捷回复');
          } else {
            commitStealQuickReply(floorNum, { text: nameVal.slice(0, 24), ubb: payload.ubb, thumb: payload.thumb }, '已收进表情快捷回复');
          }
          closeStealSheet();
        }
      });
      stealSheetEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeStealSheet();
        } else if (e.key === 'Enter' && e.target && e.target.classList.contains('yhn-steal-inp')) {
          e.preventDefault();
          const saveBtn = stealSheetEl.querySelector('[data-steal-save]');
          if (saveBtn) saveBtn.click();
        }
      });
      appRoot.appendChild(stealSheetEl);
    }

    const { payload, mode } = stealSheetCtx;
    const isMixed = !!(payload.text && payload.hasMedia);
    const defaultVal = mode === 'text' ? payload.text : (payload.text ? payload.text.slice(0, 24) : '');
    const placeholder = mode === 'text' ? '可微调要收录的纯文字' : '起个纯文字快捷名字（如：你不是我们兄弟）';

    stealSheetEl.innerHTML = `
      <div class="yhn-qr-sheet-backdrop" data-steal-close="1"></div>
      <div class="yhn-qr-sheet-dialog yhn-steal-dialog" role="dialog" aria-label="收到快捷回复">
        <div class="yhn-qr-sheet-handle" aria-hidden="true"></div>
        <div class="yhn-qr-sheet-nav">
          <button type="button" class="yhn-ios-nav-btn muted" data-steal-close="1">取消</button>
          <span class="yhn-ios-nav-title">收到快捷回复</span>
          <button type="button" class="yhn-ios-nav-btn primary" data-steal-save="1">收录</button>
        </div>
        <div class="yhn-qr-sheet-body">
          <div class="yhn-steal-preview">
            ${payload.thumb ? `<img class="yhn-steal-preview-img" src="${escHtml(payload.thumb)}" alt="" referrerpolicy="no-referrer" />` : ''}
            <div class="yhn-steal-preview-meta">
              <div class="yhn-steal-preview-txt">${payload.text ? escHtml(payload.text) : '纯图片 / 表情包回复'}</div>
              <div class="yhn-ios-row-sub">${isMixed ? '此楼包含文字与图片，可按需选择收录方式' : '快捷栏将以纯文字展示，悬停可预览原图'}</div>
            </div>
          </div>
          ${isMixed ? `
            <div class="yhn-ios-seg yhn-steal-seg">
              <button type="button" class="yhn-ios-seg-btn ${mode === 'both' ? 'is-active' : ''}" data-steal-mode="both">整条(文+图)</button>
              <button type="button" class="yhn-ios-seg-btn ${mode === 'text' ? 'is-active' : ''}" data-steal-mode="text">仅收文字</button>
              <button type="button" class="yhn-ios-seg-btn ${mode === 'media' ? 'is-active' : ''}" data-steal-mode="media">仅收表情图</button>
            </div>
          ` : ''}
          <div class="yhn-ios-card">
            <input type="text" class="yhn-qr-input yhn-steal-inp" maxlength="${mode === 'text' ? 60 : 24}" value="${escHtml(defaultVal)}" placeholder="${escHtml(placeholder)}" />
          </div>
        </div>
      </div>
    `;
    stealSheetEl.style.display = 'flex';
    requestAnimationFrame(() => stealSheetEl.classList.add('is-open'));
  }

  function stealCommentToQuickReply(floorNum) {
    const target = state.post && state.post.byFloor ? state.post.byFloor.get(floorNum) : null;
    if (!target) return;
    const payload = extractRepeatablePayload(target);
    if (!payload.ok) {
      showToast('该楼层内容无法收进快捷回复', 'error');
      return;
    }
    // 纯文字楼层：零打扰一键直收进「文字快捷回复」
    if (!payload.hasMedia && payload.text) {
      commitStealQuickReply(floorNum, { text: payload.text }, '已收进文字快捷回复');
      return;
    }
    // 纯图片/表情 或 文字+图片混合：弹出精致的 Apple HIG 分类收纳轻卡片
    stealSheetCtx = {
      floorNum,
      payload,
      mode: payload.text ? 'both' : 'media'
    };
    renderStealSheet();
    const inp = stealSheetEl && stealSheetEl.querySelector('.yhn-steal-inp');
    if (inp && !isMobileViewport()) setTimeout(() => { inp.focus(); inp.select(); }, 40);
  }

  function fillQuickReplyIntoEditor(ubbContent) {
    const content = String(ubbContent || '').trim();
    if (!content) return false;

    let doc = null;
    if (state.isStandalone) {
      doc = document;
    } else if (state.replyIframeEl && state.replyIframeEl.contentDocument && state.replyIframeEl.contentDocument.querySelector('form[name="f"]')) {
      doc = state.replyIframeEl.contentDocument;
    } else {
      if (state.post) state.post._pendingQuickFill = content;
      mountNativeReplyIframe();
      scrollReplyBoxIntoFullView(true);
      showToast('正在加载回复框，稍后自动填入…', 'info');
      return false;
    }

    const root = state.isStandalone ? (document.getElementById('yhn-native-reply-mount') || doc) : doc;
    const wys = root.querySelector('.ubb-wys');
    const ta = root.querySelector('textarea[name="content"], textarea');
    if (!wys && !ta) return false;

    const getCur = () => {
      if (ta && ta.value) return ta.value;
      if (wys) return wys.textContent || '';
      return '';
    };
    const curVal = getCur().trim();
    let nextVal = content;
    if (curVal) {
      if (curVal === content) {
        showToast('回复框已有相同内容', 'info');
        if (!isMobileViewport()) focusReplyEditorNow();
        return true;
      }
      nextVal = `${curVal} ${content}`;
    }

    // 先写 .ubb-wys 纯文本 UBB 再同步 textarea，确保原版 UbbToolbar.js 提交时 100% 完整保留图片 UBB 码
    if (wys) {
      wys.textContent = nextVal;
      wys.classList.remove('is-empty');
      try { wys.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    }
    if (ta) {
      ta.value = nextVal;
      try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { ta.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }

    if (isMobileViewport()) {
      // 移动端填入后不弹软键盘，直接露出「快速回复」按钮
      blurActiveEditor(doc);
      scrollReplyBoxIntoFullView(true);
    } else {
      const ed = wys || ta;
      if (ed) {
        try { ed.focus({ preventScroll: true }); } catch (_) { try { ed.focus(); } catch (__) {} }
        if (ed === ta && typeof ta.setSelectionRange === 'function') {
          try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (_) {}
        } else if (ed === wys && doc.defaultView) {
          try {
            const range = doc.createRange();
            range.selectNodeContents(wys);
            range.collapse(false);
            const sel = doc.defaultView.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          } catch (_) {}
        }
      }
    }
    return true;
  }

  function recordQuickReplyUsage(item) {
    if (!item) return;
    item.hits = (Number(item.hits) > 0 ? Math.floor(Number(item.hits)) : 0) + 1;
    item.lastUsed = Date.now();
    // 仅静默持久化计数，不在当前帖内立刻重排，避免连续点击时按钮跳位
    saveQuickReplies(state.quickReplies);
  }

  function getQuickReplyFrecencyScore(item, nowTs) {
    const hits = Number(item && item.hits) || 0;
    if (hits <= 0) return 0;
    const lastUsed = Number(item && item.lastUsed) || 0;
    const ageDays = lastUsed > 0 ? Math.max(0, (nowTs - lastUsed) / 86400000) : 30;
    const recencyBoost = 1 + 2.5 * Math.exp(-ageDays / 7);
    return hits * recencyBoost;
  }

  async function handleQuickReplyChipClick(idx, chipEl) {
    const item = state.quickReplies[idx];
    if (!item) return;

    const baseUbb = String(item.ubb || item.text || '').trim();
    if (!baseUbb) return;
    const hasOwnMedia = /\[img\]/i.test(baseUbb) || !!item.thumb;
    const appendEmoji = !hasOwnMedia && state.config.quickReplyRandomEmoji !== false;
    const randEmojiCode = appendEmoji ? pickRandomYaohuoEmoji() : '';
    const finalUbb = randEmojiCode ? `${baseUbb} ${randEmojiCode}` : baseUbb;

    if (state.config.quickReplyInstantSend) {
      if (!chipEl || chipEl.classList.contains('is-sending')) return;
      const origHtml = chipEl.innerHTML;
      chipEl.classList.add('is-sending');
      chipEl.textContent = '…';
      const res = await sendDirectReply(finalUbb, {
        replyTarget: state.replyTarget,
        label: `快捷直发「${item.text || '表情包'}」`,
        jumpToNewFloor: true,
        originEl: chipEl
      });
      if (!chipEl.isConnected) return;
      chipEl.classList.remove('is-sending');
      if (res.ok) {
        recordQuickReplyUsage(item);
        if (state.replyTarget) {
          state.replyTarget = null;
          updateReplyBox();
        }
        chipEl.classList.add('is-sent');
        chipEl.innerHTML = `${QR_ICON_CHECK}<span>已发</span>`;
        setTimeout(() => {
          if (chipEl.isConnected) {
            chipEl.classList.remove('is-sent');
            chipEl.innerHTML = origHtml;
          }
        }, 1200);
      } else {
        chipEl.innerHTML = origHtml;
      }
      return;
    }

    recordQuickReplyUsage(item);
    fillQuickReplyIntoEditor(finalUbb);
  }

  function isMediaQuickReplyItem(item) {
    if (!item) return false;
    return !!(item.thumb || /\[img\]/i.test(String(item.ubb || '')));
  }

  function shouldRenderQrAt(placement) {
    if (state.config.enableQuickReply === false) return false;
    if (!state.user.isLogin || !state.post || !state.post.actions || !state.post.actions.replyForm) return false;
    const pos = state.config.quickReplyPosition || 'replyBox';
    if (pos === 'both') {
      // 回复较少（≤5条）时主帖与回复框几乎同屏可见，只在回复框上方显示 1 份，避免上下重复占屏
      if (placement === 'postBottom' && (!state.post.replyList || state.post.replyList.length <= 5)) {
        return false;
      }
      return true;
    }
    return pos === placement;
  }

  function renderQuickReplyBarHtml(placement = 'replyBox') {
    if (!shouldRenderQrAt(placement)) return '';
    const list = state.quickReplies || [];
    const instant = !!state.config.quickReplyInstantSend;
    const randEmoji = state.config.quickReplyRandomEmoji !== false;
    const curPos = state.config.quickReplyPosition || 'replyBox';
    // both 模式下编辑面板仅在当前触发或首选位置展开，避免上下同时出现两个重复编辑面板
    const showEditorHere = state.qrEditorOpen && (curPos !== 'both' || (state.qrEditorAnchor || 'replyBox') === placement);

    const textEntries = [];
    const emojiEntries = [];
    list.forEach((item, idx) => {
      if (isMediaQuickReplyItem(item)) emojiEntries.push({ item, idx });
      else textEntries.push({ item, idx });
    });
    if (state.config.quickReplyAutoSort !== false) {
      const nowTs = Date.now();
      const sortByFrecency = (a, b) => {
        const diff = getQuickReplyFrecencyScore(b.item, nowTs) - getQuickReplyFrecencyScore(a.item, nowTs);
        return Math.abs(diff) > 0.001 ? diff : (a.idx - b.idx);
      };
      textEntries.sort(sortByFrecency);
      emojiEntries.sort(sortByFrecency);
    }

    const renderTextChip = ({ item, idx }) => {
      const label = item.text ? escHtml(item.text) : '快捷';
      return `<button type="button" class="yhn-qr-chip" data-qr-idx="${idx}" title="${instant ? '点击直接发送' : '点击填入回复框'}"><span>${label}</span></button>`;
    };
    const renderEmojiChip = ({ item, idx }) => {
      const label = item.text ? escHtml(item.text) : '表情';
      const thumbAttr = item.thumb ? ` data-qr-thumb="${escHtml(item.thumb)}"` : '';
      return `<button type="button" class="yhn-qr-chip is-emoji-chip" data-qr-idx="${idx}"${thumbAttr} title="${instant ? '点击直接发送表情' : '点击填入表情'}"><span>${label}</span></button>`;
    };
    const textChipsHtml = textEntries.map(renderTextChip).join('');
    const emojiChipsHtml = emojiEntries.map(renderEmojiChip).join('');
    const isMbExpanded = !!(state.qrMobileExpandedByPos && state.qrMobileExpandedByPos[placement]);

    const textRowHtml = textEntries.length ? `
      <div class="yhn-qr-group-row">
        <span class="yhn-qr-group-label">文字</span>
        <div class="yhn-qr-track-wrap">
          <div class="yhn-qr-track" data-qr-track="text">${textChipsHtml}</div>
        </div>
      </div>
    ` : '';

    const emojiRowHtml = emojiEntries.length ? `
      <div class="yhn-qr-group-row is-emoji-group">
        <span class="yhn-qr-group-label">图片</span>
        <div class="yhn-qr-track-wrap">
          <div class="yhn-qr-track" data-qr-track="emoji">${emojiChipsHtml}</div>
        </div>
      </div>
    ` : '';

    const mbToggleBtnHtml = isMobileViewport() ? `
      <button type="button" class="yhn-qr-mb-expand ${isMbExpanded ? 'is-open' : ''}" data-qr-mb-toggle="${placement}" title="${isMbExpanded ? '收起为双行横滑' : '展开全部快捷回复'}" aria-expanded="${isMbExpanded ? 'true' : 'false'}"><span>${isMbExpanded ? '收起' : '展开'}</span>${QR_ICON_DOWN}</button>
    ` : '';

    const postHeaderHtml = placement === 'postBottom' ? `
      <div class="yhn-qr-post-head">
        <span class="yhn-qr-post-title">快捷回复</span>
        <div class="yhn-head-controls">
          <button type="button" class="yhn-head-chip ${instant ? 'is-on' : ''}" data-qr-toggle-cfg="quickReplyInstantSend" title="一键切换：快捷回复点击是填入还是直接发送">${QR_ICON_BOLT}<span>${instant ? '直发中' : '直发'}</span></button>
          <button type="button" class="yhn-head-icon-btn ${state.qrEditorOpen ? 'is-on' : ''}" data-qr-gear="postBottom" title="自定义快捷回复与随机表情">${QR_ICON_GEAR}</button>
          ${mbToggleBtnHtml}
        </div>
      </div>
    ` : '';

    return `
      <div class="yhn-qr-wrap ${placement === 'postBottom' ? 'is-post-bottom' : ''} ${instant ? 'is-instant' : ''} ${isMbExpanded ? 'is-mb-expanded' : ''}" data-qr-placement="${placement}">
        ${postHeaderHtml}
        ${textRowHtml}
        ${emojiRowHtml}
      </div>
    `;
  }

  let qrSheetEl = null;
  let qrInlineEditIdx = -1;

  function ensureQrSheetEl() {
    if (qrSheetEl && qrSheetEl.isConnected) return qrSheetEl;
    if (!appRoot) return null;
    const el = document.createElement('div');
    el.id = 'yhn-qr-sheet';
    el.className = 'yhn-qr-sheet';
    el.style.display = 'none';
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-qr-sheet-close]')) {
        stopEvent(e);
        closeQrSheetModal();
        return;
      }
      const btn = e.target.closest('[data-qr-add],[data-qr-del],[data-qr-move],[data-qr-edit],[data-qr-reset],[data-qr-done],[data-qr-toggle-cfg],[data-qr-set-pos],[data-qr-open-emoji],[data-qr-rm-pool],[data-qr-clear-pool]');
      if (!btn) return;
      stopEvent(e);

      if (btn.dataset.qrDone) {
        closeQrSheetModal();
        return;
      }
      if (btn.dataset.qrAdd) {
        addQuickReplyFromEditorInput();
        return;
      }
      if (btn.dataset.qrDel !== undefined) {
        const idx = Number(btn.dataset.qrDel);
        if (idx >= 0 && idx < state.quickReplies.length) {
          state.quickReplies.splice(idx, 1);
          if (qrInlineEditIdx === idx) qrInlineEditIdx = -1;
          saveQuickReplies(state.quickReplies);
          updateQuickReplySlot();
          renderCommentsOnly();
        }
        return;
      }
      if (btn.dataset.qrMove !== undefined) {
        const idx = Number(btn.dataset.qrMove);
        const dir = Number(btn.dataset.dir || 0);
        if (idx >= 0 && idx < state.quickReplies.length && (dir === -1 || dir === 1)) {
          const isMedia = isMediaQuickReplyItem(state.quickReplies[idx]);
          let targetIdx = -1;
          for (let i = idx + dir; i >= 0 && i < state.quickReplies.length; i += dir) {
            if (isMediaQuickReplyItem(state.quickReplies[i]) === isMedia) {
              targetIdx = i;
              break;
            }
          }
          if (targetIdx >= 0) {
            const tmp = state.quickReplies[idx];
            state.quickReplies[idx] = state.quickReplies[targetIdx];
            state.quickReplies[targetIdx] = tmp;
            qrInlineEditIdx = -1;
            saveQuickReplies(state.quickReplies);
            updateQuickReplySlot();
          }
        }
        return;
      }
      if (btn.dataset.qrEdit !== undefined) {
        qrInlineEditIdx = Number(btn.dataset.qrEdit);
        renderQrSheetModal();
        const inlineInp = qrSheetEl && qrSheetEl.querySelector('.yhn-qr-inline-inp');
        if (inlineInp) {
          inlineInp.focus();
          inlineInp.select();
        }
        return;
      }
      if (btn.dataset.qrReset) {
        state.quickReplies = DEFAULT_QUICK_REPLIES.map((x) => ({ ...x }));
        qrInlineEditIdx = -1;
        saveQuickReplies(state.quickReplies);
        updateQuickReplySlot();
        renderCommentsOnly();
        showToast('已恢复默认 8 条快捷回复', 'success');
        return;
      }
      if (btn.dataset.qrToggleCfg) {
        const key = btn.dataset.qrToggleCfg;
        state.config[key] = !state.config[key];
        saveConfig(state.config);
        updateQuickReplySlot();
        if (key === 'quickReplyInstantSend') {
          showToast(state.config[key] ? '已开启快捷回复「点击直接发送」' : '已切换为「点击填入回复框」', 'info');
        } else if (key === 'quickReplyRandomEmoji') {
          showToast(state.config[key] ? '已开启「快捷回复附带随机表情」' : '已关闭随机表情', 'info');
        } else if (key === 'quickReplyAutoSort') {
          showToast(state.config[key] ? '已开启「常用快捷回复自动前置」' : '已关闭自动前置，恢复手动排序', 'info');
        }
        return;
      }
      if (btn.dataset.qrSetPos) {
        const nextPos = btn.dataset.qrSetPos;
        state.config.quickReplyPosition = nextPos;
        saveConfig(state.config);
        closeQrSheetModal();
        const posLabel = nextPos === 'postBottom' ? '主帖下方' : (nextPos === 'both' ? '两处都显示' : '回复框上方');
        showToast(`快捷回复位置已切换为「${posLabel}」`, 'info');
        if (nextPos === 'postBottom') {
          const postSlot = modalOverlay && modalOverlay.querySelector('#yhn-qr-post-slot');
          if (postSlot) postSlot.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (nextPos === 'replyBox') {
          scrollReplyBoxIntoFullView(true);
        }
        return;
      }
      if (btn.dataset.qrOpenEmoji) {
        openNativeEmojiPickerForMode(btn.dataset.qrOpenEmoji);
        return;
      }
      if (btn.dataset.qrRmPool !== undefined) {
        const idx = Number(btn.dataset.qrRmPool);
        if (idx >= 0 && idx < state.randomEmojiPool.length) {
          state.randomEmojiPool.splice(idx, 1);
          saveRandomEmojiPool(state.randomEmojiPool);
          updateQuickReplySlot();
        }
        return;
      }
      if (btn.dataset.qrClearPool) {
        state.randomEmojiPool = [];
        saveRandomEmojiPool(state.randomEmojiPool);
        updateQuickReplySlot();
        showToast('已清空随机表情池', 'info');
      }
    });

    const commitInlineRename = (inp) => {
      if (!inp || qrInlineEditIdx < 0) return;
      const idx = qrInlineEditIdx;
      qrInlineEditIdx = -1;
      const item = state.quickReplies[idx];
      if (item) {
        const clean = (inp.value || '').trim().slice(0, 60);
        if (clean || item.thumb) {
          if (!item.thumb && (!item.ubb || item.ubb === item.text)) item.ubb = clean;
          item.text = clean;
          saveQuickReplies(state.quickReplies);
          renderCommentsOnly();
        }
      }
      updateQuickReplySlot();
    };

    el.addEventListener('keydown', (e) => {
      if (e.target && e.target.id === 'yhn-qr-new-input') {
        if (e.key === 'Enter') {
          e.preventDefault();
          addQuickReplyFromEditorInput();
        }
        return;
      }
      if (e.target && e.target.classList.contains('yhn-qr-inline-inp')) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitInlineRename(e.target);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          qrInlineEditIdx = -1;
          renderQrSheetModal();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeQrSheetModal();
      }
    });
    el.addEventListener('focusout', (e) => {
      if (e.target && e.target.classList.contains('yhn-qr-inline-inp')) {
        commitInlineRename(e.target);
      }
    });
    appRoot.appendChild(el);
    qrSheetEl = el;
    return el;
  }

  function openQrSheetModal() {
    state.qrEditorOpen = true;
    qrInlineEditIdx = -1;
    const el = ensureQrSheetEl();
    if (!el) return;
    renderQrSheetModal();
    el.style.display = 'flex';
    requestAnimationFrame(() => el.classList.add('is-open'));
    updateQuickReplySlot();
  }

  function closeQrSheetModal() {
    state.qrEditorOpen = false;
    qrInlineEditIdx = -1;
    if (qrSheetEl) {
      qrSheetEl.classList.remove('is-open');
      qrSheetEl.style.display = 'none';
    }
    updateQuickReplySlot();
  }

  function renderQrSheetModal() {
    if (!state.qrEditorOpen) return;
    const el = ensureQrSheetEl();
    if (!el) return;
    const prevBody = el.querySelector('.yhn-qr-sheet-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const list = state.quickReplies || [];
    const instant = !!state.config.quickReplyInstantSend;
    const randEmoji = state.config.quickReplyRandomEmoji !== false;
    const curPos = state.config.quickReplyPosition || 'replyBox';
    const textEntries = [];
    const emojiEntries = [];
    list.forEach((item, idx) => {
      if (isMediaQuickReplyItem(item)) emojiEntries.push({ item, idx });
      else textEntries.push({ item, idx });
    });
    if (state.config.quickReplyAutoSort !== false) {
      const nowTs = Date.now();
      const sortByFrecency = (a, b) => {
        const diff = getQuickReplyFrecencyScore(b.item, nowTs) - getQuickReplyFrecencyScore(a.item, nowTs);
        return Math.abs(diff) > 0.001 ? diff : (a.idx - b.idx);
      };
      textEntries.sort(sortByFrecency);
      emojiEntries.sort(sortByFrecency);
    }

    const renderManageGroup = (entries, emptyTip, showThumb) => {
      if (!entries.length) return `<div class="yhn-rand-pool-empty">${emptyTip}</div>`;
      return `<div class="yhn-qr-manage-list">${entries.map(({ item, idx }, pos) => {
        const isEditing = qrInlineEditIdx === idx;
        const thumbHtml = (showThumb && item.thumb)
          ? `<img class="yhn-qr-manage-thumb" src="${escHtml(item.thumb)}" alt="" referrerpolicy="no-referrer" />`
          : '';
        return `
          <span class="yhn-qr-manage-item ${isEditing ? 'is-editing' : ''}">
            ${thumbHtml}
            ${isEditing
              ? `<input type="text" class="yhn-qr-inline-inp" maxlength="60" value="${escHtml(item.text || '')}" />`
              : `<span class="yhn-qr-manage-text" data-qr-edit="${idx}" title="点击直接改名">${escHtml(item.text || '表情')}</span>`}
            <button type="button" class="yhn-qr-mini-act" data-qr-move="${idx}" data-dir="-1" title="左移" ${pos === 0 ? 'disabled' : ''}>${QR_ICON_LEFT}</button>
            <button type="button" class="yhn-qr-mini-act" data-qr-move="${idx}" data-dir="1" title="右移" ${pos === entries.length - 1 ? 'disabled' : ''}>${QR_ICON_RIGHT}</button>
            <button type="button" class="yhn-qr-mini-act del" data-qr-del="${idx}" title="删除">${QR_ICON_CLOSE}</button>
          </span>
        `;
      }).join('')}</div>`;
    };

    const pool = state.randomEmojiPool || [];
    const poolCount = pool.length;
    const poolPreviewHtml = poolCount
      ? `<div class="yhn-rand-pool-grid">${pool.map((ep, i) => `
          <span class="yhn-rand-pool-chip" title="${escHtml(ep.label || '点击移除')}">
            <img src="${escHtml(ep.thumb || '')}" alt="${escHtml(ep.label || '')}" loading="lazy" referrerpolicy="no-referrer" />
            <button type="button" class="yhn-rand-pool-rm" data-qr-rm-pool="${i}" title="从随机池移除">${QR_ICON_CLOSE}</button>
          </span>
        `).join('')}</div>`
      : `<div class="yhn-rand-pool-empty">尚未勾选随机表情，点击右侧按钮即可从回复框表情面板自由勾选</div>`;

    el.innerHTML = `
      <div class="yhn-qr-sheet-backdrop" data-qr-sheet-close="1"></div>
      <div class="yhn-qr-sheet-dialog" role="dialog" aria-label="快捷回复设置">
        <div class="yhn-qr-sheet-handle" aria-hidden="true"></div>
        <div class="yhn-qr-sheet-nav">
          <button type="button" class="yhn-ios-nav-btn muted" data-qr-reset="1">恢复默认</button>
          <span class="yhn-ios-nav-title">快捷回复设置</span>
          <button type="button" class="yhn-ios-nav-btn primary" data-qr-done="1">完成</button>
        </div>
        <div class="yhn-qr-sheet-body">
          <!-- 分组 1：偏好与显示位置（标准 iOS Inset Grouped 列表） -->
          <div class="yhn-ios-section-hd">通用设置</div>
          <div class="yhn-ios-list">
            <div class="yhn-ios-list-row is-col-mb">
              <span class="yhn-ios-row-label">显示位置</span>
              <div class="yhn-ios-seg">
                <button type="button" class="yhn-ios-seg-btn ${curPos === 'postBottom' ? 'is-active' : ''}" data-qr-set-pos="postBottom">主帖下方</button>
                <button type="button" class="yhn-ios-seg-btn ${curPos === 'replyBox' ? 'is-active' : ''}" data-qr-set-pos="replyBox">回复框上方</button>
                <button type="button" class="yhn-ios-seg-btn ${curPos === 'both' ? 'is-active' : ''}" data-qr-set-pos="both">两处显示</button>
              </div>
            </div>
            <div class="yhn-ios-list-row" data-qr-toggle-cfg="quickReplyInstantSend" style="cursor:pointer">
              <div class="yhn-ios-row-text">
                <span class="yhn-ios-row-label">点击直接发送</span>
                <span class="yhn-ios-row-sub">关闭则点击填入回复框，开启后点击即刻直发</span>
              </div>
              <span class="yhn-switch ${instant ? 'active' : ''}"></span>
            </div>
            <div class="yhn-ios-list-row" data-qr-toggle-cfg="quickReplyRandomEmoji" style="cursor:pointer">
              <div class="yhn-ios-row-text">
                <span class="yhn-ios-row-label">纯文字附带随机表情</span>
                <span class="yhn-ios-row-sub">从下方随机池自动抽取表情拼接在文字末尾</span>
              </div>
              <span class="yhn-switch ${randEmoji ? 'active' : ''}"></span>
            </div>
            <div class="yhn-ios-list-row" data-qr-toggle-cfg="quickReplyAutoSort" style="cursor:pointer">
              <div class="yhn-ios-row-text">
                <span class="yhn-ios-row-label">常用自动前置</span>
                <span class="yhn-ios-row-sub">按近期点击热度把常用词与表情排到前排（切帖生效，不破坏手动排序）</span>
              </div>
              <span class="yhn-switch ${state.config.quickReplyAutoSort !== false ? 'active' : ''}"></span>
            </div>
          </div>

          <!-- 分组 2：文字快捷回复 -->
          <div class="yhn-ios-section-hd">文字快捷回复 (${textEntries.length}) · 点击名称可就地改名</div>
          <div class="yhn-ios-card">
            <div class="yhn-qr-add-row">
              <input id="yhn-qr-new-input" class="yhn-qr-input" type="text" maxlength="60" placeholder="添加新的纯文字快捷回复（回车添加）" />
              <button type="button" class="yhn-qr-btn primary" data-qr-add="1">添加</button>
            </div>
            ${renderManageGroup(textEntries, '暂无文字快捷回复', false)}
          </div>

          <!-- 分组 3：图片表情快捷回复 -->
          <div class="yhn-ios-section-hd-row">
            <span class="yhn-ios-section-hd">图片表情快捷回复 (${emojiEntries.length})</span>
            <button type="button" class="yhn-ios-pill-act" data-qr-open-emoji="addQuick">${QR_ICON_PLUS}<span>从表情面板挑图</span></button>
          </div>
          <div class="yhn-ios-card">
            ${renderManageGroup(emojiEntries, '暂无图片表情，点右上角「从表情面板挑图」或在楼层点「偷」', true)}
          </div>

          <!-- 分组 4：随机表情池 -->
          <div class="yhn-ios-section-hd-row">
            <span class="yhn-ios-section-hd">随机表情池 (${poolCount})</span>
            <div class="yhn-qr-foot-btns">
              <button type="button" class="yhn-ios-pill-act" data-qr-open-emoji="randomPool">${QR_ICON_SMILE}<span>从表情面板勾选</span></button>
              ${poolCount ? `<button type="button" class="yhn-ios-pill-act danger" data-qr-clear-pool="1">清空</button>` : ''}
            </div>
          </div>
          <div class="yhn-ios-card">
            ${poolPreviewHtml}
          </div>
        </div>
      </div>
    `;
    const nextBody = el.querySelector('.yhn-qr-sheet-body');
    if (nextBody && prevScrollTop > 0) nextBody.scrollTop = prevScrollTop;
  }

  function syncQrMobileOverflow(targetPlacement = '') {
    if (!modalOverlay) return;
    const isMb = isMobileViewport();
    const wraps = targetPlacement
      ? modalOverlay.querySelectorAll(`.yhn-qr-wrap[data-qr-placement="${targetPlacement}"]`)
      : modalOverlay.querySelectorAll('.yhn-qr-wrap[data-qr-placement]');
    wraps.forEach((wrap) => {
      const placement = wrap.dataset.qrPlacement || 'replyBox';
      const isExpanded = wrap.classList.contains('is-mb-expanded');
      let anyOverflow = false;
      wrap.querySelectorAll('.yhn-qr-track-wrap').forEach((tw) => {
        const track = tw.querySelector('.yhn-qr-track');
        const ov = isMb && !isExpanded && !!track && (track.scrollWidth > track.clientWidth + 4);
        tw.classList.toggle('is-overflow', ov);
        if (ov) anyOverflow = true;
      });
      const toggleBtn = modalOverlay.querySelector(`[data-qr-mb-toggle="${placement}"]`);
      if (toggleBtn) {
        toggleBtn.style.display = (isMb && (anyOverflow || isExpanded)) ? '' : 'none';
      }
    });
  }

  function scheduleSyncQrMobileOverflow(targetPlacement = '') {
    requestAnimationFrame(() => syncQrMobileOverflow(targetPlacement));
  }

  function toggleQuickReplyMobileExpand(placement = 'replyBox', triggerBtn = null) {
    if (!modalOverlay) return;
    const pos = placement === 'postBottom' ? 'postBottom' : 'replyBox';
    const wrap = modalOverlay.querySelector(`.yhn-qr-wrap[data-qr-placement="${pos}"]`);
    const btn = triggerBtn || modalOverlay.querySelector(`[data-qr-mb-toggle="${pos}"]`);
    if (!wrap) return;
    if (!state.qrMobileExpandedByPos) state.qrMobileExpandedByPos = { replyBox: false, postBottom: false };

    const scroller = state.isStandalone ? (document.scrollingElement || document.documentElement) : modalOverlay;
    const anchorEl = btn || wrap;
    const beforeTop = anchorEl.getBoundingClientRect().top;

    const next = !state.qrMobileExpandedByPos[pos];
    state.qrMobileExpandedByPos[pos] = next;

    // 原地切换 class 与按钮态，零 DOM 销毁、零闪烁
    wrap.classList.toggle('is-mb-expanded', next);
    if (btn) {
      btn.classList.toggle('is-open', next);
      btn.setAttribute('aria-expanded', next ? 'true' : 'false');
      btn.title = next ? '收起为双行横滑' : '展开全部快捷回复';
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = next ? '收起' : '展开';
    }

    // 锚定按钮原始视口位置，避免展开/收起跳屏
    const afterTop = anchorEl.getBoundingClientRect().top;
    const delta = afterTop - beforeTop;
    if (scroller && Math.abs(delta) > 1) {
      scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
    }

    // 若展开后底部新增行超出视口底边，仅做最小增量平滑微滚让展开内容完整露出
    if (next && scroller) {
      const wrapRect = wrap.getBoundingClientRect();
      const viewBottom = (window.innerHeight || 0) - 16;
      if (wrapRect.bottom > viewBottom) {
        const maxSafeShift = Math.max(0, anchorEl.getBoundingClientRect().top - 56);
        const shift = Math.min(wrapRect.bottom - viewBottom, maxSafeShift);
        if (shift > 4) {
          if (state.isStandalone) window.scrollBy({ top: shift, behavior: 'smooth' });
          else modalOverlay.scrollBy({ top: shift, behavior: 'smooth' });
        }
      }
    }

    scheduleSyncQrMobileOverflow(pos);
  }

  function updateQuickReplySlot() {
    if (!modalOverlay) return;
    const slot = modalOverlay.querySelector('#yhn-qr-slot');
    if (slot) slot.innerHTML = renderQuickReplyBarHtml('replyBox');
    const postSlot = modalOverlay.querySelector('#yhn-qr-post-slot');
    if (postSlot) postSlot.innerHTML = renderQuickReplyBarHtml('postBottom');
    const box = modalOverlay.querySelector('.yhn-reply-box');
    if (box && box.firstElementChild) box.firstElementChild.innerHTML = replyHeading();
    if (state.qrEditorOpen) renderQrSheetModal();
    scheduleSyncQrMobileOverflow();
  }

  function addQuickReplyFromEditorInput() {
    const inp = (qrSheetEl && qrSheetEl.querySelector('#yhn-qr-new-input')) || (modalOverlay && modalOverlay.querySelector('#yhn-qr-new-input'));
    if (!inp) return;
    const val = inp.value.trim().slice(0, 60);
    if (!val) return;
    const newItem = normalizeQuickReplyItem({ text: val });
    if (!newItem) return;
    if (state.quickReplies.some((q) => quickReplySig(q) === quickReplySig(newItem))) {
      showToast('该快捷回复已存在', 'error');
      return;
    }
    state.quickReplies.push(newItem);
    saveQuickReplies(state.quickReplies);
    updateQuickReplySlot();
    const nextInp = (qrSheetEl && qrSheetEl.querySelector('#yhn-qr-new-input')) || (modalOverlay && modalOverlay.querySelector('#yhn-qr-new-input'));
    if (nextInp && !isMobileViewport()) nextInp.focus();
    showToast(`已添加「${val}」`, 'success');
  }

  function replyHeading() {
    const target = state.replyTarget;
    const showQrCtrl = shouldRenderQrAt('replyBox');
    const instant = !!state.config.quickReplyInstantSend;
    const isMbExpanded = !!(state.qrMobileExpandedByPos && state.qrMobileExpandedByPos.replyBox);
    const mbToggleHtml = (showQrCtrl && isMobileViewport()) ? `
      <button type="button" class="yhn-qr-mb-expand ${isMbExpanded ? 'is-open' : ''}" data-qr-mb-toggle="replyBox" title="${isMbExpanded ? '收起为双行横滑' : '展开全部快捷回复'}" aria-expanded="${isMbExpanded ? 'true' : 'false'}"><span>${isMbExpanded ? '收起' : '展开'}</span>${QR_ICON_DOWN}</button>
    ` : '';
    const qrCtrlHtml = showQrCtrl ? `
      <button type="button" class="yhn-head-chip ${instant ? 'is-on' : ''}" data-qr-toggle-cfg="quickReplyInstantSend" title="一键切换：快捷回复点击是填入还是直接发送">${QR_ICON_BOLT}<span>${instant ? '直发中' : '直发'}</span></button>
      <button type="button" class="yhn-head-icon-btn ${state.qrEditorOpen ? 'is-on' : ''}" data-qr-gear="replyBox" title="自定义快捷回复与随机表情">${QR_ICON_GEAR}</button>
      ${mbToggleHtml}
    ` : '';
    return `<span>${target
      ? `正在回复 <b>${escHtml(target.username || '')}</b> (#${target.floor}楼) <span class="yhn-link-btn" data-clear-reply-target="1" style="margin-left:8px">取消回复此楼</span>`
      : '回复本帖'}</span>
      <div class="yhn-head-controls">
        ${qrCtrlHtml}
        ${state.isSticky ? `<span class="yhn-link-btn" data-toggle-sticky="1">取消停靠</span>` : ''}
        <span class="yhn-link-btn yhn-head-top-link" data-scroll-top="1">回到顶部</span>
      </div>`;
  }

  function updateReplyBox() {
    const box = modalOverlay.querySelector('.yhn-reply-box');
    if (!box) return;
    box.classList.toggle('sticky', state.isSticky);
    box.firstElementChild.innerHTML = replyHeading();
    scheduleSyncQrMobileOverflow('replyBox');
    if (state.isStandalone) {
      syncNativeReplyTargetInputs(state.nativeStickyEl);
      const mount = document.getElementById('yhn-native-reply-mount');
      if (!mount || !state.nativeStickyEl || !mount.contains(state.nativeStickyEl)) {
        mountNativeReplyBox();
      }
    } else {
      const mount = document.getElementById('yhn-native-reply-mount');
      if (state.replyIframeEl && state.replyIframeEl.isConnected &&
        state.replyIframeEl.dataset.yhnSrcdoc === '1' &&
        mount && mount.contains(state.replyIframeEl)) {
        // srcdoc 模式下切换回复楼层直接同步隐藏字段，0ms 无需重载 iframe
        try {
          const sticky = state.replyIframeEl.contentDocument?.querySelector('.sticky');
          if (sticky) syncNativeReplyTargetInputs(sticky);
        } catch (_) {}
      } else if (!state.replyIframeEl || !state.replyIframeEl.isConnected ||
        !mount || !mount.contains(state.replyIframeEl) ||
        state.replyIframeUrl !== getReplyIframeUrl()) {
        mountNativeReplyIframe();
      }
    }
  }

  function keepNativeReplyBoxAlive(reusedIframe = true) {
    if (state.isStandalone) {
      const mount = document.getElementById('yhn-native-reply-mount');
      if (!mount) return;
      if (!state.nativeStickyEl || !mount.contains(state.nativeStickyEl)) {
        mountNativeReplyBox();
      }
      const sticky = state.nativeStickyEl;
      if (!sticky) return;
      sticky.style.display = '';
      const form = sticky.querySelector('form[name="f"]');
      if (form) form.style.display = '';
      const replyBox = sticky.querySelector('.ubb-box.reply');
      if (replyBox) replyBox.style.display = '';
    } else if (reusedIframe && state.replyIframeEl) {
      const iframe = state.replyIframeEl;
      const doc = iframe.contentDocument;
      const form = doc ? doc.querySelector('form[name="f"]') : null;
      const formHeight = form ? Math.max(form.getBoundingClientRect().height || 0, form.scrollHeight || 0) : 0;
      if (!iframe.isConnected || !form || formHeight <= 40) {
        mountNativeReplyIframe(true);
      } else if (typeof iframe.__yhnSyncHeight === 'function') {
        iframe.__yhnSyncHeight();
      }
    }
  }

  function updateTags(key) {
    modalOverlay.querySelectorAll('.yhn-add-tag').forEach((btn) => {
      if (btn.dataset.addTagKey !== key) return;
      while (btn.previousElementSibling?.classList.contains('yhn-user-tag')) btn.previousElementSibling.remove();
      btn.outerHTML = renderUserTagsHtml(key, btn.dataset.addTagName);
    });
  }

  function updateDetailOptions(key) {
    if (!state.showDetail) return;
    if (key === 'postWidth') modalOverlay.querySelector('.yhn-main-wrap').style.width = state.config.postWidth;
    if (key === 'openTag') {
      const { uid, username } = state.post.member;
      const meta = modalOverlay.querySelector('.yhn-post-meta');
      meta.querySelectorAll('.yhn-user-tag,.yhn-add-tag').forEach((el) => el.remove());
      meta.insertAdjacentHTML('beforeend', renderUserTagsHtml(uid || username, username));
    }
    if (key === 'contentAutoCollapse' || key === 'autoCollapseImages') {
      const body = modalOverlay.querySelector('.yhn-post-content-body');
      if (body) {
        const wrap = body.parentElement;
        wrap.querySelector('.yhn-expand-btn')?.remove();
        body.classList.remove('yhn-collapse-mask');
        body.innerHTML = state.post.contentHtml || '<i>（暂无正文）</i>';
        enhanceContent(wrap);
      }
    }
    if (key === 'autoRefreshReplies') {
      if (state.config.autoRefreshReplies && (state.showDetail || state.isStandalone) && state.post.id) {
        scheduleAutoReplyPolling(state.post);
      } else {
        stopAutoReplyPolling();
      }
    }
    if (key === 'voteAutoPreview' || key === 'voteAutoSort') {
      if (state.post.vote) {
        if (key === 'voteAutoPreview' && !state.post.vote.hasVoted) {
          state.post.vote.previewMode = state.post.vote.totalVotes > 0 && !!state.config.voteAutoPreview;
        }
        if (key === 'voteAutoSort') {
          state.post.vote.sortByVotes = !!state.config.voteAutoSort;
        }
        updateVoteSlot();
      }
    }
    if (['postWidth','openTag','contentAutoCollapse','autoCollapseImages','groupDuplicateReplies','collapseEatMeatReplies','enablePlus1','showToolbar','commentDisplayType','replyTimeFormat','redditLineMode'].includes(key)) {
      renderCommentsOnly();
      if (key === 'replyTimeFormat' && state.showRelation && state.relationTarget) {
        updateRelationPanel(state.relationTarget);
      }
    }
    if (['enableQuickReply', 'quickReplyPosition', 'quickReplyInstantSend', 'quickReplyRandomEmoji', 'quickReplyAutoSort'].includes(key)) {
      updateQuickReplySlot();
    }
    if (key === 'detectKfcCrazyThursday' && modalOverlay && state.showDetail && state.post) {
      const slot = modalOverlay.querySelector('#yhn-kfc-notice-slot');
      if (slot) slot.innerHTML = renderKfcNoticeHtml(state.post);
      if (state.config.detectKfcCrazyThursday === false) {
        clearKfcMarksInBody(modalOverlay);
      } else {
        highlightKfcKeywordsInBody(modalOverlay, state.post);
      }
    }
  }

  function parseVoteFromDoc(doc) {
    if (!doc || !doc.querySelector) return null;
    const voteBox = doc.querySelector('.vote-container');
    if (!voteBox) return null;

    const url = voteBox.getAttribute('data-vote-url') || '/bbs/book_view_toVote.aspx';
    const csrf = voteBox.getAttribute('data-vote-csrf') || '';
    const titleEl = voteBox.querySelector('.vote-title');
    const title = ((titleEl && (titleEl.getAttribute('data-title') || titleEl.textContent)) || '投票').trim();
    const message = (voteBox.querySelector('.vote-message')?.textContent || '').trim();
    const optionRows = Array.from(voteBox.querySelectorAll('.vote-option-row'));
    const resultRows = Array.from(voteBox.querySelectorAll('.vote-option-result'));
    const hasVoted = doc.body?.getAttribute('data-has-voted') === 'true' || (resultRows.length > 0 && optionRows.length === 0);

    const options = [];
    if (optionRows.length) {
      optionRows.forEach((row, idx) => {
        const textEl = row.querySelector('.vote-option-text');
        let text = '';
        if (textEl) {
          const clone = textEl.cloneNode(true);
          clone.querySelectorAll('.vote-option-number, [class*="VON"]').forEach((el) => el.remove());
          text = (clone.textContent || '').trim();
        }
        const countEl = row.querySelector(`.VON${idx + 1}`) || row.querySelector('[class*="VON"]');
        const cm = (countEl?.textContent || '').match(/(\d+)/);
        const votes = cm ? Number(cm[1]) : 0;
        const btn = row.querySelector('.vote-button');
        const params = btn ? {
          siteid: btn.getAttribute('data-siteid') || '',
          classid: btn.getAttribute('data-classid') || '',
          id: btn.getAttribute('data-id') || '',
          vid: btn.getAttribute('data-vid') || '',
          vpage: btn.getAttribute('data-vpage') || '1',
          lpage: btn.getAttribute('data-lpage') || '1',
        } : null;
        options.push({
          index: idx + 1,
          text: text || `选项 ${idx + 1}`,
          votes,
          percent: 0,
          params,
        });
      });
    } else if (resultRows.length) {
      resultRows.forEach((row, idx) => {
        const text = (row.querySelector('.vote-option-label')?.textContent || '').trim() || `选项 ${idx + 1}`;
        const chartText = (row.querySelector('.vote-chart-text')?.textContent || '').trim();
        const vm = chartText.match(/\((\d+)\)/);
        const votes = vm ? Number(vm[1]) : 0;
        const bar = row.querySelector('.vote-chart-bar');
        const pm = (chartText.match(/([\d.]+)%/) || (bar?.getAttribute('data-width') || '').match(/([\d.]+)%/));
        const percent = pm ? Number(pm[1]) : 0;
        options.push({
          index: idx + 1,
          text,
          votes,
          percent,
          params: null,
        });
      });
    }

    if (!options.length) return null;

    const sumVotes = options.reduce((acc, o) => acc + (o.votes || 0), 0);
    const titleCountMatch = title.match(/(\d+)\s*人/);
    const totalVotes = sumVotes || (titleCountMatch ? Number(titleCountMatch[1]) : 0);
    options.forEach((o) => {
      if (!o.percent && sumVotes > 0) {
        o.percent = Number(((o.votes / sumVotes) * 100).toFixed(2));
      }
    });

    return {
      url,
      csrf,
      title,
      hasVoted,
      message,
      totalVotes,
      options,
      previewMode: !hasVoted && totalVotes > 0 && !!state.config.voteAutoPreview,
      sortByVotes: !!state.config.voteAutoSort,
      submitting: false,
    };
  }

  function renderVoteCardHtml(vote) {
    if (!vote || !vote.options || !vote.options.length) return '';
    const showResult = vote.hasVoted || vote.previewMode;
    const rawTitle = String(vote.title || '投票').trim();
    const titleParts = rawTitle.split(/[:：]/);
    const mainTitle = (titleParts[0] || '投票').trim();
    const subMeta = titleParts.length > 1
      ? titleParts.slice(1).join('：').trim()
      : (vote.totalVotes > 0 ? `共 ${vote.totalVotes} 人参与` : '');

    const headActions = [];
    if (!vote.hasVoted && vote.totalVotes > 0) {
      headActions.push(`<button type="button" class="yhn-vote-pill-btn ${vote.previewMode ? 'is-active' : ''}" data-vote-preview="1">${vote.previewMode ? '去投票' : '查看结果'}</button>`);
    }
    if (showResult && vote.options.length > 1) {
      headActions.push(`<button type="button" class="yhn-vote-pill-btn ${vote.sortByVotes ? 'is-active' : ''}" data-vote-sort="1">${vote.sortByVotes ? '默认顺序' : '按票数'}</button>`);
    }

    let listHtml = '';
    if (showResult) {
      const displayOpts = vote.sortByVotes
        ? vote.options.slice().sort((a, b) => (b.votes - a.votes) || (a.index - b.index))
        : vote.options;
      const maxVotes = Math.max(0, ...displayOpts.map((o) => o.votes || 0));

      listHtml = displayOpts.map((opt) => {
        const pct = Math.max(0, Math.min(100, Number(opt.percent || 0)));
        const pctStr = pct.toFixed(pct % 1 === 0 ? 0 : 1);
        const isLeading = maxVotes > 0 && opt.votes === maxVotes;
        return `
          <div class="yhn-vote-res-row ${isLeading ? 'is-leading' : ''}">
            <div class="yhn-vote-res-fill" style="width:${pct}%"></div>
            <div class="yhn-vote-res-inner">
              <div class="yhn-vote-res-left">
                <span class="yhn-vote-idx">${opt.index}.</span>
                <span class="yhn-vote-label">${escHtml(opt.text)}</span>
              </div>
              <div class="yhn-vote-res-right">
                <span class="yhn-vote-pct">${pctStr}%</span>
                <span class="yhn-vote-cnt">${opt.votes} 票</span>
              </div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      listHtml = vote.options.map((opt) => `
        <div class="yhn-vote-opt-row">
          <span class="yhn-vote-radio" aria-hidden="true"></span>
          <span class="yhn-vote-label">${escHtml(opt.text)}</span>
          ${opt.params ? `<button type="button" class="yhn-vote-submit-btn" data-vote-submit="${opt.index}" ${vote.submitting ? 'disabled' : ''}>${vote.submitting ? '提交中' : '投票'}</button>` : ''}
        </div>
      `).join('');
    }

    const footText = vote.previewMode && !vote.hasVoted
      ? '预览结果 · 尚未参与投票'
      : vote.message;

    return `
      <div class="yhn-vote-card">
        <div class="yhn-vote-head">
          <div class="yhn-vote-head-text">
            <div class="yhn-vote-title">${escHtml(mainTitle)}</div>
            ${subMeta ? `<div class="yhn-vote-sub">${escHtml(subMeta)}</div>` : ''}
          </div>
          ${headActions.length ? `<div class="yhn-vote-head-actions">${headActions.join('')}</div>` : ''}
        </div>
        <div class="yhn-vote-list">${listHtml}</div>
        ${footText ? `<div class="yhn-vote-foot">${escHtml(footText)}</div>` : ''}
      </div>
    `;
  }

  function updateVoteSlot() {
    if (!modalOverlay) return;
    const slot = modalOverlay.querySelector('#yhn-vote-slot');
    if (!slot) return;
    slot.innerHTML = state.post.vote ? renderVoteCardHtml(state.post.vote) : '';
  }

  async function submitVoteOption(optIndex) {
    const vote = state.post.vote;
    if (!vote || vote.submitting || vote.hasVoted) return;
    const opt = vote.options.find((o) => o.index === Number(optIndex));
    if (!opt || !opt.params) return;

    if (!vote.csrf) {
      showToast('投票令牌缺失，请刷新帖子重试', 'error');
      return;
    }

    vote.submitting = true;
    updateVoteSlot();
    try {
      const form = new URLSearchParams();
      form.append('__CSRFToken', vote.csrf);
      form.append('siteid', opt.params.siteid || state.post.siteid || '1000');
      form.append('classid', opt.params.classid || state.post.classid || '');
      form.append('id', opt.params.id || state.post.id || '');
      form.append('vid', opt.params.vid || '');
      form.append('vpage', opt.params.vpage || '1');
      form.append('lpage', opt.params.lpage || '1');

      const postUrl = new URL(vote.url || '/bbs/book_view_toVote.aspx', location.origin).href;
      const res = await fetch(postUrl, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body: form,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const respText = await res.text();

      const isSuccess = /投票成功/.test(respText);
      const isAlready = /你投过票了|已经投过票|已投过票/.test(respText);
      if (!isSuccess && !isAlready) {
        const tmpDoc = new DOMParser().parseFromString(respText, 'text/html');
        const tip = (tmpDoc.querySelector('.tip, .tipmini')?.textContent || '').trim();
        throw new Error(tip || '服务器未返回成功状态');
      }

      const freshUrl = state.post.href || `${location.origin}/bbs-${state.post.id}.html`;
      const html = await fetchPostHtmlClean(freshUrl);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const freshVote = parseVoteFromDoc(doc);
      if (freshVote) {
        freshVote.hasVoted = true;
        state.post.vote = freshVote;
      } else {
        vote.hasVoted = true;
        vote.submitting = false;
      }
      updateVoteSlot();
      showToast(isAlready ? '您已经投过票了' : '投票成功', 'success');
    } catch (err) {
      vote.submitting = false;
      updateVoteSlot();
      showToast(`投票失败：${err.message || '请稍后重试'}`, 'error');
    }
  }

  function parseEndNotice(raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) return null;
    let cleaned = text;
    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    if (!cleaned) return null;
    if (!/结束原因|已结束|结帖|锁帖|已锁|帖子已关闭/.test(cleaned)) return null;
    const m = cleaned.match(/^(.*?)\s*结束原因\s*[:：]\s*([\s\S]*?)(?:\s+(\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}|\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}))?$/);
    if (m) {
      return {
        kind: 'ended',
        matched: true,
        operator: (m[1] || '').trim(),
        reason: (m[2] || '').trim(),
        time: (m[3] || '').trim()
      };
    }
    return { kind: 'ended', matched: false, operator: '', reason: cleaned, time: '' };
  }

  function detectKfcCrazyThursday(post) {
    if (!post || state.config.detectKfcCrazyThursday === false) return null;
    if (post._kfcDismissed) return null;
    const rawHtml = post.contentHtml || '';
    const title = post.title || '';
    if (!rawHtml && !title) return null;
    // 提取纯文本并清理零宽字符，防止用隐藏字符绕过
    const plainBody = rawHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const full = `${title} ${plainBody}`.trim();
    if (!full) return null;
    const compact = full.replace(/[\s·•.,，。!！?？、~～\-_\/\\|]+/g, '');

    const hits = [];
    const addHit = (label) => {
      if (label && !hits.includes(label)) hits.push(label);
    };

    // 1. 高置信度直接命中（含空格/谐音/错字变体）
    const directRules = [
      { re: /疯狂(?:星期四|星期4|礼拜四|周四|周4)/i, label: '疯狂星期四' },
      { re: /疯[四4](?:文案|文学|段子|了|来|请|v|微|转|给我|发我|吃)/i, label: '疯四' },
      { re: /crazy\s*thursday/i, label: 'Crazy Thursday' },
      { re: /[v微威薇喂维伟卫]\s*我\s*(?:5\s*0|6\s*0|五十|六十|半百)/i, matchLabel: true },
      { re: /(?:转我|发我|打我|给我|请我|赏我)\s*(?:50|60|五十|六十)(?:块|元|r|rmb)?\s*(?:吃|买|恰|啃|点)?\s*(?:肯德基|kfc|疯四|疯狂星期四)/i, label: '转我50吃肯德基' },
      { re: /(?:50|60|五十|六十)(?:块|元|r|rmb)?(?:吃|买|恰|啃|点)(?:肯德基|kfc|疯四|疯狂星期四)/i, label: '50吃肯德基' },
      { re: /(?:肯德基|kfc).{0,18}(?:[v微威薇喂维伟卫]我|转我|发我|请我|50|60|五十|六十)/i, label: '肯德基+V我50' },
      { re: /(?:[v微威薇喂维伟卫]我|转我|发我|请我).{0,18}(?:肯德基|kfc)/i, label: 'V我+肯德基' }
    ];
    for (const r of directRules) {
      const m = full.match(r.re) || compact.match(r.re);
      if (m) addHit(r.matchLabel ? m[0].replace(/\s+/g, '') : r.label);
    }

    // 2. 独立 V50 / v50 检测（排除手机/家电/数码型号如 vivo V50、荣耀V50、LG V50、戴森V50）
    const v50Re = /(?:^|[^a-z0-9])(v\s*50)(?:[^0-9]|$)/gi;
    const devicePrefixRe = /(?:vivo|荣耀|honor|lg|华为|huawei|oppo|红米|redmi|一加|oneplus|moto|摩托罗拉|联想|thinkpad|戴森|dyson|吸尘器|显卡|路由|电池|相机|镜头|手机|平板|耳机|音箱|型号|主板|芯片|pro|max|plus|ultra)\s*$/i;
    let vm;
    while ((vm = v50Re.exec(full)) !== null) {
      const prefix = full.slice(Math.max(0, vm.index - 24), vm.index + 1);
      if (!devicePrefixRe.test(prefix)) {
        addHit(vm[1].replace(/\s+/g, '').toUpperCase());
        break;
      }
    }

    // 3. 上下文组合检测：提到肯德基/KFC 且同时含星期四/周四/鸡翅蛋挞/50等反转要素（避免误报普通外卖优惠帖）
    if (!hits.length && /(?:肯德基|kfc)/i.test(compact)) {
      if (/(?:星期四|星期4|礼拜四|周四|周4|原味鸡|香辣鸡翅|黄金鸡块|葡式蛋挞|吮指原味鸡|请我吃|v我|微我|威我|薇我|喂我|五十|50块|50元|60块|60元)/i.test(compact)) {
        addHit('肯德基');
      }
    }

    if (!hits.length) return null;
    return { hits: hits.slice(0, 3) };
  }

  function renderKfcNoticeHtml(post) {
    const res = detectKfcCrazyThursday(post);
    if (!res) return '';
    return `<div class="yhn-end-notice is-kfc" role="status"><span class="yhn-end-badge">疯四预警</span><div class="yhn-kfc-text" data-scroll-kfc="1" title="点击定位原文高亮处" style="cursor:pointer">检测到疑似疯狂星期四段子，谨慎投入真情实感</div><button type="button" class="yhn-kfc-close" data-dismiss-kfc="1" title="本次隐藏提醒">✕</button></div>`;
  }

  function clearKfcMarksInBody(root) {
    if (!root) return;
    root.querySelectorAll('mark.yhn-kfc-mark').forEach((m) => {
      const parent = m.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(m.textContent || ''), m);
      parent.normalize();
    });
  }

  function highlightKfcKeywordsInBody(root, post) {
    if (!root || !post) return;
    const body = root.querySelector('.yhn-post-content-body');
    if (!body) return;
    clearKfcMarksInBody(body);
    const res = detectKfcCrazyThursday(post);
    if (!res) return;

    const devicePrefixRe = /(?:vivo|荣耀|honor|lg|华为|huawei|oppo|红米|redmi|一加|oneplus|moto|摩托罗拉|联想|thinkpad|戴森|dyson|吸尘器|显卡|路由|电池|相机|镜头|手机|平板|耳机|音箱|型号|主板|芯片|pro|max|plus|ultra)\s*$/i;
    const highlightRe = /(疯狂(?:星期四|星期4|礼拜四|周四|周4)|crazy\s*thursday|疯[四4]|(?:[v微威薇喂维伟卫]\s*我\s*(?:5\s*0|6\s*0|五十|六十|半百))|(?:(?:转我|发我|打我|给我|请我|赏我)\s*(?:50|60|五十|六十)(?:块|元|r|rmb)?\s*(?:吃|买|恰|啃|点)?\s*(?:肯德基|kfc))|(?:肯德基|kfc)|(?<![a-z0-9])v\s*50(?![0-9]))/gi;

    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p || p.closest('script,style,code,pre,mark,button,input,textarea,a.yhn-attach-btn')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) textNodes.push(cur);

    for (const node of textNodes) {
      const text = node.nodeValue;
      highlightRe.lastIndex = 0;
      let match;
      let lastIdx = 0;
      let frag = null;
      while ((match = highlightRe.exec(text)) !== null) {
        const matchedStr = match[0];
        if (/^v\s*50$/i.test(matchedStr)) {
          const prefix = text.slice(Math.max(0, match.index - 24), match.index);
          if (devicePrefixRe.test(prefix)) continue;
        }
        if (!frag) frag = document.createDocumentFragment();
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        }
        const mark = document.createElement('mark');
        mark.className = 'yhn-kfc-mark';
        mark.textContent = matchedStr;
        frag.appendChild(mark);
        lastIdx = match.index + matchedStr.length;
      }
      if (frag) {
        if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        node.parentNode.replaceChild(frag, node);
      }
    }
  }

  function renderEndNoticeHtml(raw) {
    const info = parseEndNotice(raw);
    if (!info) return '';
    const safe = (v) => escHtml(v == null ? '' : String(v));
    const reason = safe(info.reason);
    const operator = safe(info.operator);
    const time = safe(info.time);
    let detail;
    if (info.matched) {
      const meta = [operator ? `操作人：${operator}` : '', time].filter(Boolean).join(' · ');
      detail = `<div class="yhn-end-reason">结束原因：${reason}</div>${meta ? `<div class="yhn-end-meta">${meta}</div>` : ''}`;
    } else {
      detail = `<div class="yhn-end-reason">${reason}</div>`;
    }
    return `<div class="yhn-end-notice is-ended" role="status"><span class="yhn-end-badge">已结束</span><div class="yhn-end-detail">${detail}</div></div>`;
  }

  function renderMobileDeckSideBtnHtml() {
    if (state.isStandalone || state.modalDeck.length < 2) return '';
    return `<div class="yhn-side-btn yhn-side-deck-btn" data-deck-sheet="1" title="切换已打开的帖子 (${state.modalDeck.length} 篇)">${state.modalDeck.length} 篇</div>`;
  }

  function renderModalDeckLayersHtml() {
    if (state.isStandalone || state.modalDeck.length < 2) return '';
    const prevIdx = state.modalActiveIdx > 0 ? state.modalActiveIdx - 1 : state.modalDeck.length - 1;
    const prevTab = state.modalDeck[prevIdx];
    const prevTip = prevTab && prevTab.title ? `切回上一篇：${prevTab.title}` : '切回上一篇帖子';
    const layersHtml = state.modalDeck.length >= 3
      ? `<div class="yhn-deck-edge is-back2" data-deck-prev="1" title="${escHtml(prevTip)}"></div>
         <div class="yhn-deck-edge is-back1" data-deck-prev="1" title="${escHtml(prevTip)}"></div>`
      : `<div class="yhn-deck-edge is-back1" data-deck-prev="1" title="${escHtml(prevTip)}"></div>`;
    return `<div class="yhn-deck-layers">${layersHtml}</div>`;
  }

  function renderModalDeckHeaderHtml() {
    if (state.isStandalone || state.modalDeck.length < 2) return '';
    const hasPrev = state.modalActiveIdx > 0;
    const prevIdx = hasPrev ? state.modalActiveIdx - 1 : 0;
    const prevTab = state.modalDeck[prevIdx];
    const prevLabel = hasPrev && prevTab && prevTab.title ? prevTab.title : '返回列表';
    const backSvg = '<svg class="yhn-ios-chev-back" width="8" height="14" viewBox="0 0 8 14" fill="none" aria-hidden="true"><path d="M6.8 1.4L1.4 7L6.8 12.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const downSvg = '<svg width="9" height="6" viewBox="0 0 9 6" fill="none" aria-hidden="true"><path d="M1.3 1.4L4.5 4.6L7.7 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const closeSvg = '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.1 2.1L7.9 7.9M7.9 2.1L2.1 7.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
    const tabsHtml = state.modalDeck.map((tab, i) => {
      const isActive = i === state.modalActiveIdx;
      return `
        <div class="yhn-deck-tab ${isActive ? 'is-active' : ''}" data-deck-switch="${i}" title="${escHtml(tab.title || '帖子 #' + tab.id)}">
          <span class="yhn-deck-tab-title">${escHtml(tab.title || '加载中...')}</span>
          <button type="button" class="yhn-deck-tab-x" data-deck-close="${i}" aria-label="关闭此帖" title="关闭此帖">${closeSvg}</button>
        </div>
      `;
    }).join('');
    return `
      <div class="yhn-deck-header">
        <div class="yhn-deck-bar" role="tablist" aria-label="已打开的帖子">
          <button type="button" class="yhn-deck-back-ios" data-deck-prev="1" title="${hasPrev ? '返回：' + escHtml(prevLabel) : '关闭全部返回列表'}">
            ${backSvg}
            <span class="yhn-deck-back-ios-text">${hasPrev ? '上一篇' : '返回列表'}</span>
          </button>
          <div class="yhn-deck-seg-wrap">
            <div class="yhn-deck-tabs">${tabsHtml}</div>
          </div>
          <button type="button" class="yhn-deck-close-all" data-close-modal="1" title="关闭全部返回列表">全部关闭</button>
        </div>
        <div class="yhn-deck-mb-bar">
          <button type="button" class="yhn-deck-mb-prev" data-deck-prev="1" aria-label="${hasPrev ? '上一篇' : '返回列表'}">
            ${backSvg}
            <span>${hasPrev ? '上一篇' : '返回列表'}</span>
          </button>
          <button type="button" class="yhn-deck-mb-pill" data-deck-sheet="1" aria-label="切换已打开的帖子">
            <span>第 ${state.modalActiveIdx + 1} / ${state.modalDeck.length} 篇</span>
            <span class="yhn-deck-mb-badge">${downSvg}</span>
          </button>
          <button type="button" class="yhn-deck-mb-close" data-close-modal="1">全部关闭</button>
        </div>
      </div>
    `;
  }

  function renderModalDeckSheetHtml() {
    if (state.isStandalone || state.modalDeck.length < 2) return '';
    const checkSvg = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.5 7.4L5.6 10.5L11.5 3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const closeSvg = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 2L8 8M8 2L2 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
    const rowsHtml = state.modalDeck.map((tab, i) => {
      const isActive = i === state.modalActiveIdx;
      return `
        <div class="yhn-deck-sheet-row ${isActive ? 'is-active' : ''}" data-deck-switch="${i}">
          <span class="yhn-deck-sheet-idx">${isActive ? checkSvg : (i + 1)}</span>
          <div class="yhn-deck-sheet-info">
            <div class="yhn-deck-sheet-row-title">${escHtml(tab.title || '加载中...')}</div>
            <div class="yhn-deck-sheet-row-sub">${isActive ? '正在阅读' : `帖子 #${escHtml(tab.id)}`}</div>
          </div>
          <button type="button" class="yhn-deck-sheet-row-x" data-deck-close="${i}" aria-label="关闭此帖" title="关闭此帖">${closeSvg}</button>
        </div>
      `;
    }).join('');
    return `
      <div class="yhn-deck-sheet-backdrop ${state.deckSheetOpen ? 'is-open' : ''}" data-deck-sheet-close="1">
        <div class="yhn-deck-sheet" role="dialog" aria-label="已打开的帖子">
          <div class="yhn-deck-sheet-grabber"></div>
          <div class="yhn-deck-sheet-head">
            <div class="yhn-deck-sheet-title-wrap">
              <span class="yhn-deck-sheet-title">已打开的帖子</span>
              <span class="yhn-deck-sheet-count">${state.modalDeck.length} / 6</span>
            </div>
            <button type="button" class="yhn-deck-sheet-done" data-deck-sheet-close="1" aria-label="关闭切换面板">${closeSvg}</button>
          </div>
          <div class="yhn-deck-sheet-list">${rowsHtml}</div>
          <div class="yhn-deck-sheet-foot">
            <button type="button" class="yhn-deck-sheet-close-all" data-close-modal="1">全部关闭并返回列表</button>
          </div>
        </div>
      </div>
    `;
  }

  function syncActiveDeckTitle(post) {
    if (!post || state.isStandalone || state.modalActiveIdx < 0) return;
    const tab = state.modalDeck[state.modalActiveIdx];
    if (!tab || String(tab.id) !== String(post.id) || !post.title) return;
    tab.title = post.title;
    if (!modalOverlay) return;
    const tabEl = modalOverlay.querySelector(`.yhn-deck-tab[data-deck-switch="${state.modalActiveIdx}"]`);
    if (tabEl) {
      const titleEl = tabEl.querySelector('.yhn-deck-tab-title');
      if (titleEl) titleEl.textContent = post.title;
      tabEl.title = post.title;
    }
    const rowEl = modalOverlay.querySelector(`.yhn-deck-sheet-row[data-deck-switch="${state.modalActiveIdx}"] .yhn-deck-sheet-row-title`);
    if (rowEl) rowEl.textContent = post.title;
  }

  function refreshModalDeckUI() {
    if (!modalOverlay) return;
    const mainWrap = modalOverlay.querySelector('.yhn-main-wrap');
    const postCard = mainWrap && mainWrap.querySelector('.yhn-post-card');
    if (!mainWrap || !postCard) return;
    const existingLayers = mainWrap.querySelector('.yhn-deck-layers');
    const existingHeader = postCard.querySelector('.yhn-deck-header');
    const prevTabs = existingHeader && existingHeader.querySelector('.yhn-deck-tabs');
    const prevTabsScroll = prevTabs ? prevTabs.scrollLeft : 0;
    const layersHtml = renderModalDeckLayersHtml();
    const headerHtml = renderModalDeckHeaderHtml();
    if (!headerHtml) {
      state.deckSheetOpen = false;
      if (existingLayers) existingLayers.remove();
      if (existingHeader) existingHeader.remove();
      modalOverlay.querySelectorAll('.yhn-deck-sheet-backdrop, .yhn-side-deck-btn').forEach((el) => el.remove());
      return;
    }
    if (existingLayers) existingLayers.outerHTML = layersHtml;
    else mainWrap.insertAdjacentHTML('afterbegin', layersHtml);
    if (existingHeader) existingHeader.outerHTML = headerHtml;
    else postCard.insertAdjacentHTML('afterbegin', headerHtml);
    const newTabs = postCard.querySelector('.yhn-deck-header .yhn-deck-tabs');
    if (newTabs && prevTabsScroll) newTabs.scrollLeft = prevTabsScroll;

    const sideActions = modalOverlay.querySelector('.yhn-side-actions');
    if (sideActions) {
      const existingSideBtn = sideActions.querySelector('.yhn-side-deck-btn');
      const sideBtnHtml = renderMobileDeckSideBtnHtml();
      if (existingSideBtn) existingSideBtn.outerHTML = sideBtnHtml;
      else {
        const closeBtn = sideActions.querySelector('[data-close-modal]');
        if (closeBtn) closeBtn.insertAdjacentHTML('afterend', sideBtnHtml);
        else sideActions.insertAdjacentHTML('afterbegin', sideBtnHtml);
      }
    }

    const existingSheet = modalOverlay.querySelector('.yhn-deck-sheet-backdrop');
    const sheetHtml = renderModalDeckSheetHtml();
    if (existingSheet) existingSheet.outerHTML = sheetHtml;
    else if (sheetHtml) modalOverlay.insertAdjacentHTML('beforeend', sheetHtml);
  }

  function setDeckSheetOpen(open) {
    if (state.isStandalone || state.modalDeck.length < 2) {
      state.deckSheetOpen = false;
      return;
    }
    state.deckSheetOpen = !!open;
    if (!modalOverlay) return;
    const backdrop = modalOverlay.querySelector('.yhn-deck-sheet-backdrop');
    if (backdrop) backdrop.classList.toggle('is-open', state.deckSheetOpen);
  }

  function renderThemeToggleIcon(dark) {
    return dark
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  }

  function renderPostDetail() {
    if (!modalOverlay) return;
    if (replyIframeObserver) {
      replyIframeObserver.disconnect();
      replyIframeObserver = null;
    }

    // 仅在切换整帖时重建外壳，阅读操作不移动原生编辑器。
    if (state.nativeStickyEl && modalOverlay.contains(state.nativeStickyEl)) {
      state.nativeStickyEl.remove();
    }

    if (!state.showDetail) {
      modalOverlay.style.display = 'none';
      modalOverlay.innerHTML = '';
      if (!state.isStandalone) document.body.style.overflow = '';
      return;
    }

    const p = state.post;
    if (p.unavailableNotice) {
      const isDeleted = /删除/.test(p.unavailableNotice);
      const statusTitle = isDeleted ? '帖子已删除或无权限查看' : '无法查看该帖子';
      const unavailableActions = state.isStandalone
        ? `<a class="yhn-btn primary" href="${escHtml(p.unavailableBackUrl || '/bbs/')}">返回板块</a>
           <a class="yhn-btn" href="/">返回首页</a>
           <button type="button" class="yhn-btn" data-exit-standalone="1">查看原版提示</button>`
        : `<button type="button" class="yhn-btn primary" data-close-modal="1">关闭弹窗</button>
           ${p.unavailableBackUrl ? `<a class="yhn-btn" href="${escHtml(p.unavailableBackUrl)}">返回板块</a>` : ''}`;
      modalOverlay.className = `yhn-post-detail ${state.isStandalone ? 'yhn-standalone' : ''}`;
      modalOverlay.style.display = 'flex';
      if (!state.isStandalone) document.body.style.overflow = 'hidden';
      modalOverlay.innerHTML = `
        <div class="yhn-main">
          <div class="yhn-main-wrap" style="${state.config.postWidth ? 'width:' + escHtml(state.config.postWidth) : ''}">
            ${renderModalDeckLayersHtml()}
            <div class="yhn-box yhn-post-card">
              ${renderModalDeckHeaderHtml()}
              <div class="yhn-post-header">
                <div class="yhn-breadcrumb">
                  <a href="/">妖火</a>
                  <span>›</span>
                  <a href="${escHtml(p.node.url || '/bbs/')}">${escHtml(p.node.title || '论坛')}</a>
                  ${state.isStandalone ? `<span class="yhn-back-origin" data-exit-standalone="1">切换回妖火原版</span>` : ''}
                </div>
              </div>
              <div class="yhn-unavailable-card">
                <div class="yhn-unavailable-icon">🚫</div>
                <div class="yhn-unavailable-title">${escHtml(statusTitle)}</div>
                <div class="yhn-unavailable-msg">${escHtml(p.unavailableNotice)}</div>
                <div class="yhn-unavailable-actions">${unavailableActions}</div>
              </div>
            </div>
          </div>
          <div class="yhn-side-actions">
            ${!state.isStandalone ? `<div class="yhn-side-btn" data-close-modal="1" title="关闭 (ESC)">✕</div>` : ''}
            ${renderMobileDeckSideBtnHtml()}
            ${!state.isStandalone ? `<div class="yhn-side-btn" data-open-newtab="1" title="新标签打开原帖">↗</div>` : ''}
            <div class="yhn-side-btn" data-refresh-post="1" title="刷新帖子">↻</div>
            <div class="yhn-side-btn" data-toggle-theme="1" title="切换深色/浅色模式">${renderThemeToggleIcon(isDarkMode(state.config.themeMode))}</div>
            <div class="yhn-side-btn" data-scroll-top="1" title="回到顶部">↑</div>
          </div>
        </div>
        ${renderModalDeckSheetHtml()}
      `;
      enhanceContent(modalOverlay);
      return;
    }
    const opTagKey = p.member.uid || p.member.username;

    modalOverlay.className = `yhn-post-detail ${state.isStandalone ? 'yhn-standalone' : ''}`;
    modalOverlay.style.display = 'flex';
    if (!state.isStandalone) document.body.style.overflow = 'hidden';

    modalOverlay.innerHTML = `
      ${renderMobileProgressLineHtml()}
      <div class="yhn-main">
        <div class="yhn-main-wrap" style="${state.config.postWidth ? 'width:' + escHtml(state.config.postWidth) : ''}">
          ${renderModalDeckLayersHtml()}
          <!-- 帖子主卡片 -->
          <div class="yhn-box yhn-post-card">
            ${renderModalDeckHeaderHtml()}
            <div class="yhn-post-header">
              <div class="yhn-breadcrumb">
                <a href="/">妖火</a>
                <span>›</span>
                <a href="${escHtml(p.node.url || '/bbs/')}">${escHtml(p.node.title || '论坛')}</a>
                ${state.isStandalone ? `<span class="yhn-back-origin" data-exit-standalone="1">切换回妖火原版</span>` : ''}
              </div>
              <h1 class="yhn-post-title">${escHtml(p.title || '加载中...')}</h1>
              <div class="yhn-post-meta">
                <a class="yhn-username is-op" href="${p.member.uid ? '/bbs/userinfo.aspx?touserid=' + escHtml(p.member.uid) : 'javascript:void(0)'}" target="_blank">${escHtml(p.member.username || '楼主')}</a>
                <span class="yhn-badge op">楼主</span>
                ${p.member.level ? `<span class="yhn-badge level">${escHtml(p.member.level)}</span>` : ''}
                ${p.member.isOnline ? `<span class="yhn-badge online">在线</span>` : ''}
                ${p.rewardTotal ? `<span class="yhn-badge reward" title="本帖累计获赏妖晶">获赏 ${escHtml(p.rewardTotal)}</span>` : ''}
                ${(p.createDate || p.clickCount) ? `<span class="yhn-post-meta-stats">${p.createDate ? `<span>${escHtml(p.createDate)}</span>` : ''}${p.createDate && p.clickCount ? `<span>·</span>` : ''}${p.clickCount ? `<span>${escHtml(p.clickCount)} 阅</span>` : ''}</span>` : ''}
                ${renderUserTagsHtml(opTagKey, p.member.username)}
              </div>
              ${p.paibiHtml ? `<div class="yhn-banner">${p.paibiHtml}</div>` : ''}
              ${p.xuanshangHtml ? `<div class="yhn-banner">${p.xuanshangHtml}</div>` : ''}
            </div>

            <div class="yhn-post-body">
              <div id="yhn-kfc-notice-slot">${renderKfcNoticeHtml(p)}</div>
              ${p.endNotice ? renderEndNoticeHtml(p.endNotice) : ''}
              ${state.detailLoading && !p.contentHtml
                ? `<div class="yhn-center-pad"><div class="yhn-loading large"></div></div>`
                : `<div class="yhn-html-wrap"><div class="yhn-html-body yhn-post-content-body">${p.contentHtml || '<i>（暂无正文）</i>'}</div></div>`}
              <div id="yhn-vote-slot">${p.vote ? renderVoteCardHtml(p.vote) : ''}</div>
            </div>

            <div id="yhn-qr-post-slot">${renderQuickReplyBarHtml('postBottom')}</div>

            <div class="yhn-toolbar">
              ${state.user.isLogin ? `<span class="yhn-tool" data-focus-reply="1" title="快捷回复 (R)">${TOOL_ICON_REPLY}<span>回复</span></span>` : ''}
              ${p.actions.favForm ? `<span class="yhn-tool ${p.isFavorite ? 'is-faved' : ''}" data-toggle-fav="1">${renderFavToolInnerHtml(p)}</span>` : ''}
              ${p.actions.rewardUrl ? `<a class="yhn-tool" href="${escHtml(p.actions.rewardUrl)}" target="_blank">${TOOL_ICON_REWARD}<span>打赏</span></a>` : ''}
              ${(p.actions.adminUrl && state.user.uid && p.member.uid && String(p.member.uid) === String(state.user.uid)) ? `<a class="yhn-tool" href="${escHtml(p.actions.adminUrl)}" target="_blank" title="管理帖子（修改/续帖/附件/结帖/删除）">${TOOL_ICON_MANAGE}<span>管理</span></a>` : ''}
              <div class="yhn-tool-more-wrap">
                <span class="yhn-tool yhn-tool-more-btn" data-toggle-post-more="1" title="更多操作">···</span>
                <div class="yhn-tool-more-menu" style="display:none">
                  <span class="yhn-tool-more-item" data-copy-link="1">${TOOL_ICON_LINK}<span>复制链接</span></span>
                  <span class="yhn-tool-more-item" data-open-save="1">${TOOL_ICON_SAVE}<span>保存帖子</span></span>
                  ${(p.actions.adminUrl && (!state.user.uid || !p.member.uid || String(p.member.uid) !== String(state.user.uid))) ? `<a class="yhn-tool-more-item" href="${escHtml(p.actions.adminUrl)}" target="_blank">${TOOL_ICON_MANAGE}<span>管理帖子</span></a>` : ''}
                  ${p.actions.reportUrl ? `<a class="yhn-tool-more-item" href="${escHtml(p.actions.reportUrl)}" target="_blank">${TOOL_ICON_REPORT}<span>举报</span></a>` : ''}
                  ${p.actions.allRepliesUrl ? `<a class="yhn-tool-more-item" href="${escHtml(p.actions.allRepliesUrl)}" target="_blank">${TOOL_ICON_ORIGIN}<span>原版全部回复</span></a>` : ''}
                </div>
              </div>
            </div>
          </div>

          <!-- 回复区 -->
          <div class="yhn-box yhn-comment-box">
            ${renderCommentBoxInnerHtml()}
          </div>

          <!-- 底部回复框：100% 复用妖火原版回复框（独立页直接挂载原版 DOM；弹框页同源内嵌原版回复框并美化样式） -->
          ${state.user.isLogin && p.actions.replyForm ? `
            <div class="yhn-box yhn-reply-box ${state.isSticky ? 'sticky' : ''}">
              <div class="yhn-cell yhn-flex-between">${replyHeading()}</div>
              <div id="yhn-qr-slot">${renderQuickReplyBarHtml('replyBox')}</div>
              <div class="yhn-pad" id="yhn-reply-slot">
                <div id="yhn-native-reply-mount"></div>
              </div>
            </div>
          ` : ''}
        </div>

        ${renderRelationPanelHtml()}

        <!-- 右侧悬浮工具 -->
        <div class="yhn-side-actions">
          ${!state.isStandalone ? `<div class="yhn-side-btn" data-close-modal="1" title="关闭 (ESC)">✕</div>` : ''}
          ${renderMobileDeckSideBtnHtml()}
          ${!state.isStandalone ? `<div class="yhn-side-btn" data-open-newtab="1" title="新标签打开原帖">↗</div>` : ''}
          <div class="yhn-side-btn" data-refresh-post="1" title="刷新帖子">↻</div>
          ${renderProgressRailHtml()}
          ${renderMobileProgressPillHtml()}
          <div class="yhn-side-btn" data-toggle-theme="1" title="切换深色/浅色模式">${renderThemeToggleIcon(isDarkMode(state.config.themeMode))}</div>
          <div class="yhn-side-btn" data-scroll-top="1" title="回到顶部">↑</div>
        </div>
      </div>
      ${renderMobileScrubberHtml()}
      ${renderModalDeckSheetHtml()}
    `;

    // 挂载妖火原版回复框（独立页挂载原版 div.sticky；弹框页按需延迟挂载同源美化 iframe，避免与分页抢占服务端会话锁）
    if (state.user.isLogin && state.post.actions.replyForm) {
      if (state.isStandalone) {
        mountNativeReplyBox();
      } else {
        scheduleLazyReplyIframe();
      }
    }

    enhanceContent(modalOverlay);
    highlightKfcKeywordsInBody(modalOverlay, p);
    syncProgressRail();
    scheduleSyncQrMobileOverflow();
  }

  // 主流网盘官方 App 图标（来源：豌豆荚市场，本地 72x72 WebP 内嵌零外链依赖）
  const ATTACH_APP_ICONS = {
    alipan: "data:image/webp;base64,UklGRmAIAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSEQEAAABCUVtG0ly29/yZ3xgiOj/BPgtG9pjG2ktIYncRg8bWnw8GQratmES/rjbHQQRMQG0DgGV9NhsJBnov2af2lgSMQET4Om2teWNbdtqz/sJzEyDmSk9xsTfzswcNHgM28MQaFmf9D4tIcccn5SdmYiYgCyv0gp89qVrm+tLPnz0YLzyJlBdNLPh5Nbas7tNO60apek9Ofv7n6cUF6xw8u/Xns3xJAlRMpve8x/l7wkXKYNbrz87HhVCUQHN64e83tyiuDhc9J5vxz1QlBnFCJ+U54+JxTk9YFwiVAEFTDANr9a8Wpi6jgGCoIIiKsqk9NPFKNQAAoSKOhMzpmLWFecX7j1qmAFNBwMk0fE4UFGZ1mLMqeT+KQoEYR0Ov/2qXVqOq+v+4WFrms6SK8wLKsHNxsbdk9c+5uZv7242kYJmNmcvO5/iu18sORPYq7/48MfUpzRcXTzpgZmSw+ODLCBy514/AQRGX/yUGs1TzGZl83GmCtlcvmYAmovXJwUIIpslpqXwv0ZlsySKTDbvBvSfz48CIOryNQTfM+T+ygSVcn14WkIsGwqRS1d0/GBYBZns3GOBr19oA6AZvXHSZBc2l4fjECBbBvh8awIS7dG/g26Nv+2PEZluXLW4mwwravPog1tRu8n47PmRAHX52wKWp6GQK+2koePC2XIiTJfvi/VpAGX05m/JrpKfvYCKw7HYrM5SEruaVUAr0d1aMpMUOpcGA0SZY1EQ6XcXCKIQ82hBAafdQZ1mCtqbx5MiIDklumNltWca7XAe90MVakPnwQd/v/tguNSUJ9s5h4c9ma3btXS3++MfP3//3oNmulcaa3Y06aUg7d5dsyOwuvvBT656y3/607fRlI5WHxWQmGx/G3YGWH9wd3i4Vb77ee69Uzp57aKvaDw5vF/sLsI3HzftiOFz5K9+2MnON4NUYPzCXyOjs+Kz3y0ZQY5cntJtP4SUMnr+pOlO9q+D2cJ4rxvfvbVUE6Hdv5M1OkpeuhgAQg6Of9BNrl8MDMDy6P2fFbrNWL3uyaw2g9JN+P7nwypgPP6gUOygNigQM/3jj4xOijtnA0GFa3MS5PfIiIt/RHCjNCurSdfTBs0UdPXWzpuYETGjluBP7gne9CCxqyxfPnuFgqnD8b1n3wQSiAD+c/ICYwhm6+pZkTker00QTcgyuPq6HB2tADw8Po2D4cjgxqgrJ8w1aYf5FM0yLPcfjavRG6yvtW0GEhA4eIRzsaSVTEWUtPQa0TqpAYjcWJl7FKbgLCAqyY0is5YMwnkBvet+lRkRREREEOldDyGYv2yeNqUGoKCAggLaNI92WcyAl+6PBqOEEBEUFMkyfJwvsLCy8dw3Ly23rYGAImo0/auLl/sscEm4/fX2br+tNROBEqU3vn/94gvUWCACCk9uPVheHfb7Cu24fTLdfWNIRrDgSQGOT0aTJEp/fe8ASAr/bwlWUDgg9gMAAFAUAJ0BKkgASAA+LRCGQqGhDcIADAFiWYA0mRCeX+aVX/7H978mb53f2X25do37gPU56SvmA/Zn9Ofeq9D/oAfz7/X9YX6AH6wemH+4vwc/tv6R94Q+DAZs8/ug8CdJHMw8fX0gVhvjV/bFStUbuEyy9LIo680VobjYm0CvIdGq2YLI5Jab6qzKrOS3b+BipFTeHMasXT+nOg277V+JW7L8LNdzFbrsbywyYAD+/okataI5AQAOrxAdc1gNNdjOFlQ5+InVtwS2i21kr3FUDNyBL/3Vu6FTKjhzf+b9KNOOYJPtCIatCwpyO/S1bhoZHklgjA+F9XhWEKNJ4cS3q8poD/bUISSP9+E/wy1HpRpDT5SFkxxcoOJUzQhl5eAlFutFRCAOfm39ydHivmr2fiewAmpZ1alk8nMGyxYAe79lYdWPOmE9nEFjnTJZEXPDAH77n4fpsT3qs9IUQ4OSbQXodLBIpdPBtjN/mtt/+UcbBd7vS9mHhW/dj2Opx35rhIW8zBtA8K9bQeWQDE26ILE9mGfr658c3QLe8t5tBixhpl7KnNZYS5kBc9/2utVWnj0jl7qPV46gGpccP2qgbZaL92LI8C0mVl6PSwu1KC038FoESMN/BdxXZ94Lh/mkPyviOR8u1XCwQHXU45QJ/q3eTfFo4HL3LIVLAh5osm0Ezv4nTkrNWXszRopjWBTnrTz5uHJ2w5ct0fZ17tMiE/bSqyNB45v8CViB6wXQOKyQ8GFt/pDsv670Iac0WbrsAVLSzmMuSZKnf5/MjqwR+7ruqDMj+b/a2g8EC90YUWPlfSeqVvuv85IZKCUzY2LuLS8u7uhvZF6V+A0VDC8jcpdkU8cOeOmTzFNHcRfiakZDKUVIC8hZ1q0jHiRKUeSu57sZ+F3hbsVitRZoaRr6OEl2GERdR84kB2enroNdlkkhDbFS55r2DWxG/T+NDDwkWZlkPTUe81l4lUmFcubh/+z9UqTmeyMpgpv7AEUAdUOM1h5JF8wrK+LgDHfbnkTADS7DKsZWddVeKSM+KI7NVwP+VZctgRqYsfkCV8DoXw5HLojJssFcGfnuoTLbHIfFRGxu9NqlvzL8/1/yUVe7D6fidtLrDfIb71mkLsIyQCYHeL6v+oTMV8t9W8nyfiHzgougOMvaAEXJDN7nafuKJh4zpDfjdcLYzpraLXf6OHF2dJ4u1xkUoOz5YeLKFqC9ldwbU0kSmuW8ATlVkg/+iG9fVUkLhKIesOWZICi9Ofv946q9mDOTIUZkkpu4ADb33KGE/Jre2xxaKkHCg0/fpImKwDPNUJcT8sq3wKU7U3jHd5vD2jhmau3BgJ9C5zZjXsAAAAAAAA==",
    lanzou: "data:image/webp;base64,UklGRqgEAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSE0BAAABkGzbdtpI//9VVjMzM3MXK7bk9949zf2ihlENImICONbdDI6e0/SjBgXoGk0LnCrTDv4Th4ulPEB9HEkINjdmEk9+JDSKemv9yDn1ksyjy42uMVz88PQtvK76NV8qTDdn+QiCvZ2d9zt399gEiXMwQR8gKnb+3u17956Ak7nwXdveGjyd+KEbqa75/OndpWlLMmohNu7mZKvz4TW+pajE2R1kERF5jU8VbOnKW8XLAjXYqszeltPnAEUevaDGkO+fLEdkR4VTH5GPwY2rp8Vhiok3BWowoPpiQHlPaicm6AyrBiUyDuHke2TjxAqvLmbw6STUYGQ1ckvQ+RuefQ42XFgGNPFfafG3+P9s9idYywCNJ5JNo8lyyjWijaS1BtdKBudeggb6/uU5UtuNRtdQy40lZYbTl10+hpydqZyCOYONU6AN0nh+BOYcow4AVlA4IDQDAADQEwCdASpIAEgAPi0QhkKhoQ1qAAwBYlkANW1wLSvkGNie72Tr80P5H7ju0B9oHqS/4DqAeYD+Af1n9dveq6QD9ZusA9AD9dPSZ/Zb4LP2k/4X+U9yP+r0r56bj8f3HhB13skg9jbYFMf8oX0X7AZVVVUdftt+2bM+g2nc1QRdtyi+R2Sg2fcf9AWx6fsuE4ZAtlbXx5G9kVEfTdxjMKuAoeSxi/zLAAD+/okYBy+8423Jw8GOIlkXH4vIT/JMKSWlsT01/31pEr/zxMGBN8lmobLecOHQx+eMxJBjpp3+kFzvOhCMTnyDJzMUyMmZawShvnm/9ddRa2sC0FxIUgG2WG7H10XPln/6umfCnv/cBxD447MiEye+fZ9Ob3FTiVhnE5b/spaTdy7mpv+J5rXPX4AfC0JwED5BCaWNS6eIEqWmAwe46R4h1ACLLHOdsjHS7JOymlrpVCb8KiK39IDYA8Jw+lyRv6CbnZxbo54A7JM7EZtYM5c6c4JhhXZBQ09GWIgFEB7HyWnW2Ir42MEWrQZOe29qBv2qIeRJnrjkrLLsbeEeua6E049/ILxWHXyfZL3LG/Kn9zdVG4R6kvMFCIiuz5yu709YN380SVfGR/RbQJj+TbysicPnDogx7R2xKbhxMGci3SuzQppLxgdhfKNEcwEeZ4YAaTj/h1JSgLxn/UZydNQk2V0D700K+okrkFHFf2wU/SLxh1LaYXZIvw+89rsMVJQb5lJq45iBH6ORssDhAybeJhAxj9YvxbcaKh7KUQx8TE0rqgDJdf0Zf9062ufxzmGW/j4egS/txkQoFDQcz16XJEbxFKKXddFTH7Iz8zaAI518u9T5dE4oPf20wMykFqRt8LtNGLE9fsAxZcI+Do5xN4g/fQM1//MmG84hvW/iUailriH/5cUz/5KtwcpRrOwKb/6xxSd/o/o6u2xVsVpJ6Z//oIj6NJh+XCOvJB235EQ9hebGsDu3lIn/8vOlqDPziTWKd1tat+v8oy9/hC6zU1T1kPFHG8IC8uuCd9aZ/An/hRSDk5vAtXlWo6bcs7VGx2cxleqLErdyfqLRjkFfvRYJIy1hDoOGAAAA",
    quark: "data:image/webp;base64,UklGRlYFAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSHsBAAABkCPZtmo3+54X+ys3ZoLIbM+DPSWxlBlnwRMQpJQypawP9569DeJzY1dETABOTQbceTP2Y2lnv5OdumJ6bu/vLH4ffXUbsITzGvDs85YCbn58Ctg5GrSm2pLcyetDuktqT7bQnNFgaE4qpK49WaSZQTSnGO6vKlNBmbVyHwbA0L+qosBFK/0wpNSaV1Hoovm+lAyTygqeNQXD47YzGr3zFPigovBFX3Bzkx7PuXX7JcV4FF8Py1VB1/j3WvxcEGtALW3XYndPldw/qUU71yJ7Lcha/Icja0Gvheda5HYtTvZrsbcr1oDaXqrFwk95DVzfxmsx/JpiPIovb2/R4zk3b+KLSryiD8DTjjMavf0YhinlaFmTsJT65lViFc23UoKhf0UlUtFqPwyA4f6KMqMwa/U+DP82GJyRCnn9yCLNDaHB6Q1uTJxIcievD+kuqTPdQoOzDXj8fl0Bt788BwznTQbcfDH8dWF7r52dV+a5s7+7/Gvi3T3AEk4FAFZQOCC0AwAAcBQAnQEqSABIAD5BGIlDoqGhG4QAKAQEtgBo17M+Y/HTlheFu/fCYmn67/2nSA8wD9J+kB5gPO39AHoAft51jXoMeXB7F/7Z+kv//84A/t3a//crIV9iUwb+VbuwMFMS/Xbz4/U3oweiAYKF4vTlu31Jkn44wUShEy29XwWYUnP9PqMYRe546avOp/Ow0PsyPvjdZkc82j8UCyPu7UKmq2MteO4zhwIwWl/SIAD+/XZz4EIMroCYFc98Xa5P30XQ2pFAT4rKP1i83skcg+ws98f4VaJRKGfIg854j+UOQMbVi5PcvS+A1OBkH2QVJNh8t8p3ttVEum481jeTFop6XIz/+n5/QdCFsOvSR0syMKYHfkXe9gzex+/opUhzE/f/v5A3kutd61P/Q7pPXudJRcGiu4IgIV/MRCru6CRyRwsIHSPhYmeOerP2gZ5ce2nOpCJW0XRkrymG+urAdwwX4wqrU/ZraCQnRhaOmTfzrygTkRqRsCXjjhctAVFaNv1ag3esNQfA+LkQedkIlzMSI1KbxN2cVLvarXNhnInLMXP43C9B6dDf6brkzx6lpyI0n9eUrZS2aO3tqtWTACc71AeWgNXZpRhjAfBnNc30mhSROTlu+G6gqlUjeBb5EE/ZuNYccNVwCIBK+6haCVRCfhr4/7KRh+FxTNc00/r//wR/PPPUbMAGBMjfrqxF0jV822QLdKqqNlP67OwqwUd+npRpJhwQ5oiCIMIN7zqVj9Q+9/zuKSWYVYPIqzfNYOwN5zrs+3LbKOfzJqCLUGEVJdWKuJDc2HA7fdwfirHpSoVSM+KE+9rO5eT2YuSwBsbaSiNekdnfjc/BqK6puPR5PORLnhpo/u16MMA8eWlxjFCo8DRdKqvWjI4O39ZgzhSk1mFud/pJ8ebq85XSCEio+/HVvncSwhetwEn51J7KOCo90C43b4/7J1bEVXYKz9Ph5P+EIBM9A5P4V+9g9xMCwjlV/LYgchbrvDP4MBKE0t0mMW3M3Y5qGDNO38lGLY/Vc9PJekMXRz2Xxq7OFy2nzksH3jqE6C8N2W9eEm+o0k/RSMqFf3D4Iopi8H9B40q2cwVNyccIL4qg1uddC3c1VPNlQIe7CrZL3f43heUWs9g14SxnslFIvsRnpDpEE7QeH8GRMb6vLe3QeyW1/8RUtm2SXN+yHYBCML6yBIe6DLLWjA4EMiC6nsxKNk6P769d9WCiVc2RWxq5UZiOjsYC0Tkn5HI/ILNwStbA0/l9FQAAAAAA",
    baidu: "data:image/webp;base64,UklGRt4GAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSPkAAAABgBvJtqvovBsAKgVIAayfA4Ty7Q+B/DR+AmiIRHrC594Dq3ffsbciQmHbto2V1Q9qn4CPJAPaRVk389UfMW/qsmgDlvA1Bgyq3Y1/zG1XDQD7pruzA9+IP4VvHGZd2Jc92pDuwT8m3MnNCPZFTy50ZxbceZnAPvX4Smc2nNcx7EMPz3wwIw+ehzCk1Nu9d97a9VIyTN87d01h6B8icivi0AcqOrPjrNDah4Ji3yrujPwK3ouSIpQ1XUHOunl/KzybuYrmKxWt/s+Uzn9b5/+v40d0/JGOX9Pxjzp+Vsdf6/h9nfxBJg+RyWdk8iKZ/EomTxPL92TyRgAAVlA4IL4FAABQHgCdASpIAEgAPjUSh0OiIQ9YEAGiWwA0XKgfir7L1bfmf3Q/ITYV+Urxn/hvuZ9+H9y9gHmAfph/qOof+wHqF/lP96/ZT3s/QB6AH9a/xfozewB6AH7Gelr+2XwX/tR+4HtJf+689fyHDHZXT9LXP+090ziS0pUy7yGfmH+Q/7vuE/y3+uf5v1sfYd6JJsFN3G/3zbxD68uJmgGIluwKbjkqIpnZGEff5ku5pHLReJY0A2O0cIijAwbmkjc4qYCnk5tbD1bTly6if5zOYdEJGOOy6mlIzBWC3/Jfn6MOZcSfZgxFKsk/AoA3OmG/sVO10dH9oNx1Iz4eAAD+/u03tNAqbGUgrj497YMl+X713+WCJJBhrjgQnvqOVTRnk1MDd5D9ItWs6bK5I/P3Jy4+nfX8RGsMDA9SWrnQzg8G2fs8xVMrXn4f6zpOjtetchjR2SQI2h7KvAywX0DDBXmEWKKPnWC3Di3OU7S3XZx4OqgcPfzQX/8a+oS1T2gasBdmYJoAGODB5jyOaQqFfazhkGmOiDPmDnyzl9TlHxpui9cVnIDwviZdxXq02lVWEYIyAe0YCK60pe2cjQAa1iR22FwbT8BTKI22VG57htb+AmfoklVk2Yn/6+IrnuEoHxjfews0YL8LsRHA9iNKUd6a8AqB/z8oH+wL4FYgqb+ZtzBW3BMHrZts9C/8fmIh9jn/l+ZIMdPevWW1qlcngvUadGXXCFXLMoSpu/4odbm5tHujj9IRE6UoKaFoBNwMg1MeU20TPokppGq0kbUd4A8ZoDt7PWCcT5akCtG5lHjna8HRsDAMOs0iyKnC/D078ysPaAB4RfcJgDd+NjywOGU2F25Q3AKoA+/ji9RuTvl/xt2IEOafhkdfppsTmW7R3tvOqvN//1+Nz8r611HbsY7v1vNv0UWWIMK2JnEq6VhnhpkksjDYlNcKjsYy+6OR788opsIRP11Zxl8vPODp319Ku7t3/eJc8/D1mCbxv+F5i2lfM1f2Y/+xczEPUZsRft+lF2dDBCuUontfjBkFEkthQLEfC7pda+czKokob9WcIBF5vsXnQW3VT//kgy3mag7g/KQ79R8Jfz48JXduHfzR4BeSf8g//uX6P5vHIJSz0HhgPRHNs+JCvz5qnMpJTGP++7mIFaUR094vGOD0+kvfeShEcv4kEkxwFimjUnP7Nld/pEL0dOg7vI+DtWj7t1JxpFncFV3aFnFBM1fZgZy+iCwxftGtfeT8i2gpvvLSP0ryJjpl3AhpHzkww1AkhhDNp/86sqXBLvLG+7iL+a+wkpWgc66L7OYen06A/9DqUaRnovmHf5j+vYbl/zwzjkmrG2iqosk3r4Sc2mtTs9HTpi2mCfTQVbLt9/JMrmP6BVipF25ju+WTRunWfscEf+EEWEfiICC+YM9emI33Eo4NTo9YL3ibJ7AIZ2aML6FbPuJw3oV9CHQdY5DqsfEV7PROB0JTWOL/0kxAsu3naIuC84GQpErwgxu11QDLfUCxtGCNgT//jJWhS+H72BH6IhCqI7AQSABL0UkPQPZnVJVqmE5c9slRBF1UA/bT70PbfmFLLprk/bh0iwKmemLSDiPafVjsqzJgTeaMWYcOYVEBfaDob4CYPpAdMiaRQOTPaFDBp5Y/KZzz9AVmQ1S25csUM5tiCXkepQ0m+Rn0jvLWUCR/QDUAhJ6KgMXEbOXtsXRDcHYEUz+gCNHqzh9hpn8b7u9UKILQPM/J8kDjg670yjn7Lt6m2T/tWfz37j19UqpYIijKoOiwT19r4s/gFp3scx+afl+29BMSA4ZhGQGnwul0u2bnFc7n0dg+EIDng0SJ5K+nrvn8QODjGp8AKy4ehO43ReFw9Wh29Zgh0fOxvQoRn6lt0qLTSd5ciL5Vb8Ps6NGw4H4NyerZzvJF/hdcqxkCUyEVmX90TEjg8lk+BObTa6XRWa/o04gYAAA=",
    xunlei: "data:image/webp;base64,UklGRoYGAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSE0BAAABgJxtk5vm3ymA1ILVgrN6QJ0gHyXoA7kMVAAZGsmndNfskNOOsw8RwTZg2zaEmN7GkCfgEENAzn97T1vtG9FKk/A1B5DBaQjwosFKbsxqEHsAnXGxOpYd9qbIjlG1cHII9z0RZis3xjKLdO9PDKE8l4zFCcwyD0DHXkomzshkUQYdnp3t7XJm+5PGlAZ7u51+0RhCdW/XUwXhbmyta1k79oBYWJzDEiM3tBpkBzl/Jda9rKz8UJRQSYQ1iCVJ9/sadtOmFrXaWtT5Nqv9/dHnc9v/Z/28/k/0/G83dIglVZNH6qEoIdSS19a+nvyISEueVZKvJx4IsZK8b0ypr6B/KBkDwoP7PuThqFgJFpK59PJU0RPMhV31RbvtIx9WPV2H/dXu7Jk+bXT4Sbfu08a1IkhZv3emb6wkjWa73e4c0b6Mg8/ptBr10D/ZNwIAVlA4IBIFAADwGgCdASpIAEgAPj0Wh0OiIQ5nyBAB4lqAMCXk0KXpn4s/lp05XHvib8buYgojy2+Wv9f9u3wg9Ynie/hv2evMv+u/7Fe7Z/iP7d7PP8j6gH966mb0AP2j9Lz9fPgz/bP9lPa6eVZkDYcvxgaVmZr4/fn72B/1d6GYnSJpXDUvW40fWs3bcT3zqJCIkL1/D9hHRym5SNglxkLKcDRoYNY87cTBT5TiS8qy7/67HtD1eKojVDveK5j3k3YqLxiyy72GeqGDKc0OrB0F3Z8dXpavd8izII2GQNTz3K9kENSOgAD+40+qvxxsUr7CxUqTVLmyJzqHANSD57qxr16rD0L2WjEBLXebCoRBp88Al9V1P/9K6sC7mpf5R9MdE5s9Hodf/5UqdS8z3b9wlF/vp0Tb0SX6bae1eL3/oyu91avDp5TWAz6e83u/EPcWZBMNQhgGpZDQTILAeT5mnpv8a4xLX8yN1ROzHet33LMuIlFXzcjENWauV0jTGICNhmSFBliNGKZsR0YwlelVo9w/X34s0ZFbPajVxf0YLEWGJFzpKWzZnWZdOR1xggh5jp8VqkHz5J0MnHxHdwFjV3Xx8wXklFbbz383rAPMvRZilJB5nn8PNXjd/GIiK81EuQTk+pnW/aHeAr85rpUSTMc0/EGHvTYk0ulwUchazvSRRtOBvOSLaVpPGVuc6a3k99rnsmd/G9cMUEdef1LrxEH4fFisr48uAzT2s6v20q8pQSuQEDSFbX/kTszQ3Gw39WsXJJ8QqlID19DAII41jyBjTk4HGy+/aJAt2t8gDJ4KyzoezK8ax/yxyf6UcrPq/avrCRdjBhtnZZqqYgMv67JzBsnLJaNcr3TgIfI4WSXyDWaOxEnNHThkTQa/7l5SctDwBq6i4bsrabMAMh0jS0StXhCyKLVLXhSmJm+OoU9D+19L0LYvmB5sKFy9ZGF7jKYtwcnOFLPpv8j89Y5Krwcad6Ap9Cs0me3mCMS6SOhrOIZy8inUQEl0PJupX0SJg8QMYR6NI6m2a7PJfJDLWdjZeKo9daBNEZxT9uBmZxfkms9ni1LvhS/QhxB42ORHiBMn+2P0BVrqddFACtiUJljUWRextixeFpBqIk0Zc0qfw7J7fA6PivPAhv80FQz1RX7s26GV139BYAeafzA1JxfM395v58eOb6UtjWDFgNo/qL0wR5fZAEWc6lwOx9vu8bOvTHjkUySWpcoDJJG1sLxjtOEvW1WA/uz83ypxcAb+y4MFa34S4AAC5vTnmsQ8QUUAG1v4Szn4yI3r5O2IjXb5WceIoyGz7nM1KUT2OsAIxZS+y2HYAv8/WxuVdwwEk/KsTLPLVvoAQo3naz21vqR5cYjs02HB/+lnFbnX9bH1/mSzMABDUtToHKiPM32/DnECGt+d70UZ0kkGOn8/evm5NSL4lJkULAHrOUMnws94OD49bbtsQDPVFLXRlSmW3wAnZjRJL5/E8o2Imd1s67h2aofv8AK4azUKbKQ4BX6qbYRXeDhVzVVPYbitGWvuB/5DxXxbjnPQoMNavy1GJ06POlOJwHxk4ZMCQRVLvP5XGA4HFGK7ubP0j/W2bL1OxUzoOf92ebqrK6fbdzuaxjnyFpchXZqk+i90kOktl4PzmidDiNBsy+qcSv+jaTA7Vn/T3RW8JIdDf4f6cnh8rcS/s4j3oRsmCdgl7PbiPMkeTCJsEX45brLhX2HpzrqR/CR4EqQAAA==",
    cmcc: "data:image/webp;base64,UklGRooGAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSGsAAAABcBxJktR0sGawGHR5xWLijSQ/9mwDpv+KCLIBijDbOwEOPuyRholH8HDoMD80z7OgwxhZmi2tMI7ovyw0T+HPr6wUSGU4mwbtihSJzPgPPjJEmen4GR1f1P9U/JWMT1Pyew4+HNH2aBvgAABWUDgg+AUAAJAdAJ0BKkgASAA+ORKHQ6IhD1gQAcJbADRudFb/kn9a/Ir2Y6Z/P/vnyc5reqTyd+OXvk/unsA/GH9j9wD9J/7T+mfsk/rN7oPMB/KP8H+wHvJegv/F+oB/bv8z1gHoAeWP+4HwT/tb+1PtR3fB+K6NT2sfwRArWf9p4Aet/jH/Ov87xo/UvWBjB+gH8v/yPsI/rV/0DtlwvGGqAkii+aoxuif0xyiMYy1drzrEpxIcwMBUDWSYyLqMrWXsk9plvWczk3F0ixo8/Vtm7yQZqBzk4LwYOqhhtoSy+JTK9lne4hDSUDugdzA+jHbfntI+glMHVBnQAP79wImtjpMCdXOdJNQWgtZuOievgNcnuNovaUg5sN6uix5Zs3zOXvs/hy9s7Cv1q++zGGn9n/jDSoHtLtF0anXiHKGg1AX1KXtrqlZw6496n05t6PX5nfbRmZZpBlYkGtzxdItAvDvq59HIrYzogZrL/g4wGZ4M/3xTW7CdPx1rCKfiozP+iiNF06Cxg3ezA9kktrgcBqCpyaJ3fp9f0xLBfLWdwvCwIAiZTzOqzhncKfxw4qtEI/h7h/0driHx0qijsdEpNd598FsKKdP2EQrcIZzRgGCoYak2H+YU0Gv8sW4PmDt46j7EnzXDE6QNFz/k/hDhFMHOQH7in/VU4sQgnntp7fGq9oerwHTnU2/73BTrJgLecpdN1lE3Pl7oeea8SX+zpg8b63Cn2xkJBCO/L0JrUWbZC0u4gjLGxD/MCZt1CMmjCzrHXO71iETEC9T7Yx5qfUyqNchok8n+59iIO6v/IDJeBaGVeLnpb+MtQe7OOWiFvUzeQFcsdD9RUXZtHAVV5OdP5tgV9AucKAu26Bh+uk0A+r7Olg+i8z/YK612njfaG8YQUiaX+tEeySCjFG4ibFL4ABLkhP8Zis/S6ul5X4PR6rI824vVWriJL6APPLU2D8rdqh4dDw7Bp+TON0icILsRISiz36sfR1Nd/Ci2T/QyMAilr0krCdlwFENfBfg3WyYcMGrpSxL+B++2vsldIyJfFLAdF209T4aozrjBCYe48lSPVJMNpU1oJh6qH+FXE9q7g903gNOrsaG7kAmmy+u4SIE16WPoIIeXXUo0wLLlxuwHYwiMj73RVrdYiOTwJHZyrHxqYAUZMN4b6drF+F5cLWsSgMcfLJxEGtFDmSQdwXqVJrhIb3dgWW+jQ2nYCebGGRuB6IfBIi7DC+RqomMtpcXTgJzyHZde2GtH/UOnnrFoqgFUlfT1U+yEDFkGPHyod/cq0TdbKLjRtpVn7iZKyhwiYPx8UtJqb04Hr6HrB89YlKZNdZAdAHUF7yZ4TTn1sT8TPJ4LyeDyUPZs5TTDFJ7vrouOOdgeQRDXNz7MB2nhIWb7bcJuZfZ4F9lyluVbjNalF/AGRgE/dVcbvz1rxQOr4DMQojzx0gs1VfrgonMlz5+iznC6+cEWCKdkvxOsT8mxM/+mcLnKJ2mMscuWMb1l7G2QztjR8waJ9LZlS0F8URCs9uBj7W2+DhsExOHGG8tadXPZX8/bwwOjuyAWkZS1ApDC6RKhkkhwDMTrYrU5sfbchaLvVrnSz72YI3XE0z8G0q6TFKRnNyFgEXvbts1tly2dOQFyDzBkke+t3tfZ9gDQY12/P1Wk9JAB46yhmuvEGROIeBp9LSDN0N88ibcCVdQqDgVvvbKbgx3wph8WIFKWqssMKG3/Dofr5vvEpBMYVZ4q2PiL88j/XdYRJlpFGm7RndQRX5wYLO3sjqMh8JYbkKSy/Wm9/bnLVIFd/V/PeLw1EXbQBiwoP2iVe+ZCwd9/1gMFHxqtz4psqF27tNydPtxkIz0p0PUFNytLH6i7zDNbHcbAc+pprqME/o9b7nX+kepVPkV817Uiuv+29RGLz+830lbSDe748nDoNg119stqDb4Yv4Rcdk+wbArT+n6heIC8sINzQ1SvLamEK+Zm9oqKKnaX7/UT407U9Kmf7gIJUPADTc5wd4t7XYAt2JiMK1Vqh9RnAWMPKd8QeNHIrS4AAAA=",
    pan123: "data:image/webp;base64,UklGRkYGAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSPkAAAABgBvJtqvovBsAKgVIAayfA4Ty7Q+B/DR+AmiIRHrC594Dq3ffsbciQmHbto2V1Q9qn4CPJAPaRVk389UfMW/qsmgDlvA1Bgyq3Y1/zG1XDQD7pruzA9+IP4VvHGZd2Jc92pDuwT8m3MnNCPZFTy50ZxbceZnAPvX4Smc2nNcx7EMPz3wwIw+ehzCk1Nu9d97a9VIyTN87d01h6B8icivi0AcqOrPjrNDah4Ji3yrujPwK3ouSIpQ1XUHOunl/KzybuYrmKxWt/s+Uzn9b5/+v40d0/JGOX9Pxjzp+Vsdf6/h9nfxBJg+RyWdk8iKZ/EomTxPL92TyRgAAVlA4ICYFAADwGwCdASpIAEgAPjkUh0OiIQ6wEAHCWwAyMxHvOe8/jn+Ufyn2F+w/g78cOcWMN2Ofr/P36kvMA/QrzYP1m91HmA/ZP9gPdz/0f6q+7D0AP6r/gOtd9BH9gPTG/ZX4Vv7n/rfTQzTfsS/0tdy/gSs1C79SH589D35V/jfYM/Vb/i7yqXBmbouaW2donPZBhcO5pqvOBiUDi4XslXIPJocDksK3cVZvjLctw/jLxJ8jveEE6jBsldks3Cc2fgGV3TlvqFnZbBZZI8bX7DU27QNy37q6i+QYhgMe+Xu/QlO42XPxTX1tsx8AAP2zxVjZREJm1B6V5l4I/+An+BjLjv7K1gpC9o/6AczOvpQDvJx/bBDIRlwu5K3hXRIk//Q829LB7qnPYSYOzLF++v/yAspAL5oPFiCIyeHM/lzCALqWpyKITcJ+qMaalp49eHaMIErbspETvTIpU7mnj7pxjew4j0vuqb14Fya7IMVXynxmBJuUyG1vUv7IrAThMy4fPwTQlRT099KSZvZFMlY3RFpBNerj9PfN7jYFP2dhTfA3g8khhzwueVgJgWPN1khkr/W7FxYbZ2n6TDhP0F48Q4iLeklLd0gAwGP8zzO8HMytHzmdTe8tRFOU8ZcD24SOkEhuaaxTtdXUw1S95sSiGSTSRTfll3D74Dk26la+TFSkK5DxNa8PXtS8aTQ3ZeNTJoWzCd13+J/aVdPZiotzgVgGz2tNWQzqzkT187AZApPMb/4c8JUnME608lPgFDA2pXL6YA/c9rZYN2reXbmyKVWgRJIiM8mpX2vuWWvG0Hi2LIz9Hdd9POPeFIgrxok032NHY3/R19hHAI68lCSBWGXGAZThf9FlNFc2kgpSkytUIYIV2SbmfY6PuoDlSpzQQehdfvsu6Rhub5m/kxhsQOusEy58aVVKTIwEB0sZqUdgblve6R7ojXOht63F67ly0v2rhKN0BCPfP8/CfAzWQdkKhhYRI6L/MWe1nH2WihWvnq6xcHeAc4SfN58VKv/HfrbRAUizboYvW4Kgtpkv7um22VhK5PfcNuE+7xFK0ga+lmN8NxlfjmFoKacQh5AWCeIuBJjORlYYNF/obF1nC5hFKApKySVvI26kV3ff/0P4Ey0E16KbFHrF3BzxzYPI3zHI/oVvfcEWIL1ox9+1hXJUUVMRIb4ybEfNCzYRawjkON3X159/F3W9Kad76IeBgYtntuvk+enu+/68gletbqDdRblt0Pn92vq84ziQ2mqQ+36fKzvT1URX7N/6Pozo5+w//Frrzw3SAoIMBRKHRA0YjAm2WgiuiAsqDzFvNAgHSOWzn/MFrLsWfgVUADWCJF2sEqQItsIYd/nR16+x167n/4LHdU1HLizjzX+eeuqm4/rPehawIdaq3z+pcFDcntPQm2cv1UcRibvUYMnALioyyBiaBoNc41p6sYIwcszWmOVcPlqyldlby5pXDCvw2Y35SM2Xts3Hr8ricaABOjzThuvTcMwDNwhmYAKkAYA2eI8uixj9V36qfXsO1JxvwHleWz1X43x79VFGlfM9h/iZE3LenCG3Q9H3xgEa88wy7yo72qimbqD3Y4m5Xi6vIHWL1oxkqqWbAo8c1dQhzsi6Tm6VenfnVNBohD86ACTEjBFeszQB8a/Z4lzzUWgXlHfnzfr/zk/7lkfg7XFqbZfIS8hhXavupjBhCkwcPwvDrcR+1Q10W3WiTJWug9Wp4Jl7hRR6T82KU4m9SkKV17oWFXar9gAA",
    tianyi: "data:image/webp;base64,UklGRjQHAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSEABAAABkBtJkmpbs6u9ZwB6yOAQS8+CDxJp3wNmCSX+Z6f6MpyZOF+NiAkwK8X2zh99VtDPj873rBQzK2bHrxX69bFZsWqbN5I7UXCXbjat1nKr5grtTbel2qE6FJxOh7bzHld45/3OmVwJus6ekgNPP4slwAmAPmvh1iR3RUcCSRBNaLq5ojMrweGhPAY0aUiCLIYpIFKYSxqDlAhMsVRkCAULSIRS1pBF/5kigyFPGhmSRrqkEbYtQiyxwEzieLdE6NbEPEKB0v3bkug6/ReThbcsSEOeCxkwNZNgy5LGWvFoPif+P/3rSbc2yXvyVaytl+j7QzwD59mpSEGne+/weM6nLTtRRzQ67Vut12q+MvrhTXdWq23cSO6sBIf1uUsXG6VYsXrwWium9UF6fmxWzKwU2z59+LVbRR/5ce9kz0oxA1ZQOCDOBQAAkBsAnQEqSABIAD45FIdDoiEPX9AQAcJbADElDAHZ7T+QHsgVb+q/hLkiC49wWO//Fe0P8wehX/e+pN+0vqA/ln97/5n+A963+zeo30AP5x/qvRm9gD9gPYP/Wv0xf25+DH9tf3I9rj//3Zjhh5plvbvWsYFM98jH0n7AX6wf8zgYP2ANv4kT23LA4Vlr77KcuqoJk0jNd2B8ua/Kip2hvUVLUqAB1oG4mA+CjfmA97RW0XudYCrmGVjfV6yNnoCzpOEsgVy1thyc+hofL5kGevx8belB9CLDUKLrsXyjx/5PUpX7oAD+/0eWNfVQ7Adel3hJk/1//Gr5fP/xLcrTmGQ2qYiD/po2yVpH092Kn3cP/+THvvBxjQr+NP9w+KHHi/VfBp0j6s8s7oQ2O8OMndJRAycld/9S4V0VUIpBm/XzSeP9kPuC52uIP5kMji4O5oo58+bf4rctuSoQEHl/cSFNa7AcKrxT9vqjJlUt2woqyaGDMyIE7q47wAeZn/i77SvrdHefE+gO/yK/rLt7oObduJu3NUL80H5Qcg6YSkFfH97qbLIvIJNPZJu6wTDlvN3r2VpWDOb6/MQemYKZ/67LHh3v5/PSp0ZvvEaRLFDwh5pP7WinKJWhVwPnm8AU0+qp2R7Wn/3A1Y5mrvSoyx+XiRET0dYn7/qhzbULagIlJmX9keIFITA932W1iEImsbmZ1TYFKq/I//RqxhfWd0jvkJyHCKQhZEPaLujcPrY8H7GngOcsrK5pxJQjNUOXCehka4Jz79voQOORTSJMpJMH4kXLiOPLh1B28CixS/12eMmqJK/YpsnJpy9vTkc67aztl9xGsUxd0udA4Vq0LZdHatZU7mIXBFy5LTbkAt4wEx81exX2gjaP0qSJf29mEomw5ERU8krgYo6kMnbp35249uwcY/eliOqCCCVT2Z3kLpB+KAYPebtW7hw2u6UAYIjLvA/w4rDD55C1uDjYlEpbjOgp7nTGmFtfx/mqsHJr3NnZA/TGzueXmYxRu19tpulNk/JspnzlBB33OqqmEJL5hQ64jkT+dyAHvhun92YvXr6jS/E43mr1+IvaFaNu/wHk27h8OYygC/uUMSZyY4Gh9aXNQV1KGG5gnv8Br772CEUKikr9AeP9A47bQXN18lnPRrLQyPHixtwnI/W6Rutjdu/EiO7vdhSFKVA0we0Qbvcm0yjukMLqSHUuFuus76D1zBFzHZn8TYtW3NLbb1Saeeq/wC4xxEHXimGLuroNIPCxunYVjD3fA74GW76yf+xPkv5uyH0m4AG5T/PIkqDn7X9UyUuQyQdLO2VEg7hFy1Am4McCbiXtWmVQpbNBxSxJ9sLF/HbDYvZODgPzmfdKMgeyQCvk6OKzq8kWXCDakkKk0rurLz7uH4ebkDgoq0fMXct+1xjl9AVTRKJWOWy+f2kT5Ks9EDZVsEnIbA2C9glbzCVhf7dQPxuMmJfCmAzyE/bFASn3pczCk2vv3Zf9nyN9fCKs8T/6W1s/T78a+hS+3bu2PYVxYt9/OwN68tUO2XqLMnWO6gQWW/g6sUrEpeVfONtCKP9jKkwg3S4P2fV1vB2R8//8iQzFJCVuwnK9HL8TbPx0lUycBRdakr7duuWb1bsUHf6NP0XWxlcUZpxCp1HMECUtn4XsiWjKpTHheT6f7W7GXEHqahnj5T8xBZUqJHAQPiUh45tJgsn70np0ziXotKb+3rlynhRo5ilq4KAGvl3i96KLwtzHs59lKRtSAdWFo6YIc2uDvxPeyKIXRUS6t7BlrrgOOH7/GXT97AWErbv8FyG2zrW4eKrJBOGB5cm/Uyl8YtWsDx/F/6hl0h7k/ce3G5YEsM2ROXfTK1cefMLM7P6UmQZzEccfDUh8frmm9O+NoeX427wocdulDVl0aBWfMct7uvPNMwpPaX9nTPD7PvRruW3csDArleNlbrEseo7frzF6TgSYzgIBea2dy74hmNNAAA==",
    pan115: "data:image/webp;base64,UklGRsAIAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSOQBAAABoFzbthpJkrK5HShwsJnbnwJD0I3GGVZbkPH3GUihDFDjKCImYJrmaXrw7Yvfus7x+tkXD6d5nqZpnt745Ieu+oePp2mebua3H9cYrsUY9fT96ebmjScdRlc9Dj2ab6aPu9WVu+3D6d7PRutcS8PPD79KO6gvXxl7MLz4JRtUTuCOJ9JrOq5rHoW1kwsKOd3qcBata5VzNJxHqETn5mQsLvl0RRc+TteFj04rXfjotLq8Uy/sQoodUMj1pShXJ0pFzucMq9Kqs10ipFxdUWknlV0g7SOVPUjKHiSxA8QuRNpFiiuxLbmau9I+UNqFwh4U7aG0D5XsgrSH0i5qH9gJ/W10xNX9nxOy+QrcNWR5STa2YZkW4iLGMFZC0ipVqrTqLJZZLzrpkTMyhtaS1WNOYjV3sL2jVothQ1lrhVj7M+st0kYd1VIWWVjP0f586VZaSYaNdzm+TZIOXn7RIBHSJgqbRseJCEZf3P/JIWQ160laaatNcvTgp/vTh92ONhASbbSNGpbHxm0fTDfz0w4HiKznzg3rQcjxw6Gn883N9M6TOhygJKcfggZCMcaoJ+9MN9M8zR9935Is06JFWktaEURUfffxPM3TNM3z9ODLF68PCrIMQmtJiGy9ff3iiwfTPE8TVlA4ILYGAACQHgCdASpIAEgAPjkSh0OiIQ9YEAHCWwAwyvRBy+s/jx+Kvy71f/AfibjHzc9YWQf1AfcB7gH6P/ql1l/MJ+yH7Ae9R/kv6r7E/8f6gH9a/1XWEegj+0fpwfuN8Gv9v/137l+zh/9s476iXRY+UpSFLO+X8LsjvfV7dfkH9h/2GJAeFBFx57/0v59Pzf/H/+P3Cf5l/Zv+L2Hikx3rn94DCrEEJt4fZBQu8zU/EOe+g066c4uwIa25chujmUHC6JaSRznItMgBgo9/9cYzCFtLTbtsnlI4UjkWo8Wi3jbBAjC9MgnPeFxxP/IJOAJnN3XA6pxuqjW0cWSq2AkeAP6OepHojFF8G+oY0JYD+a+af9EFDyBsciAdu0DTWzMxaf/FwUA7CYe5FlQeprYDF/AkHx/DOrJZ0OvvRj7hFbEeyRC/zMq/zsdPpW4OS5Xb3qTjmgVPirBIv5qTf/sFxJT6G3KHh/F+K0zZGLdwm29f/vhvr1/jeqUtUyVvMU5S1eh6eZe6md0poWtcMj81j/6M75FxaE9VKRzfPIGFCS79hO8/MIIbF6xVNzjtDHLAir7+deNaXQSVbgUS9z+QxxXO4skW3ClaCSLmfJKgAsq8aurbpJHjx/L8h85zZk16a8n+uy03/MabNGd3fCw9cdGPy/4MvNhnAUcf8uPU9OPWhzAWpKfl/7gWFSsQpEe1WC+xkHJOANPF3+7hRn9GugK8uXJ5EE3pF6MQSgEbJlHI2HaeC8l/6uJfEIm8JyPpSDLsHxLE9yLNv4M7hu4R+n+4uV7GqaxiofIrMxhwdwIjNCEs8G8M6mqjDwk9ZyONW98ewd0qNH0IfPBf0hYbpguqj27DU09+17m6x+QsDeOpfFBjq/j42VBZWux8mhaR7G1uvQaqrP/ZFWKXnEt9LeRIfPFbp++6a5d7RoCwUFDImu31tEF89TX/qek/MFK9xOZd3as6AU/rZJmxd+8PiCOhyDpX90kZrMNEMGIz3C8bgdO5p7VAMv8OcPfzTXh1zpDW1JCvLoo1c1P47MRF69TMqjipO/6eiay5uP/7zE7hyHtSpF2M3IqKQUcg6zo9oDdOb0AXMS9hLfEUDMSM8nuQSkHVzCfI8tjmo3ObXhHTx7/cuq9D5uXRfTIm4ArMfqQoEFj3SRSyAsZLei+etJR71yVW2nG7aSeClIKq1Ylrfv5PhXgbG6xQxO2I7u+onw7VM+8CGP+FNbCoCDqEm084FpBsacHxg5I/OAR0kmXPjd22ZgsmjKJmxB/lDercPV2bqf4DgHiFr6FUoNZfjZ2CQywwq1xdua3YWufKqOIqSCaPAC7pJu9iBMUJXYWj2up7OcSd0dWx3n0lIxQ+pQIMcSZasurIXIVkoUi9Lc3ESEX+xhYEKa33/4NbnEgwxtBy8+Ns7T++aOsddFEvmf/8BqxVH2/Z9/Xpa8c/acKGhsJfAGiouCKpn/GN34DfuxnJDGoZFwC1USmyc9rQ+5lEZNtBLMdcv1P7ysUI6E/8xV6r/uixaVdAUtpjOdzHbOSWHOGCLC2O8zMbMiVWF8IDnMLF29/Ye81I6QW5zDzZVgUP4Z52SDe0Q10uoSoXRcoq9AMY6CoY7XKqNtkZQooMgIT6J5lGWjcP3NC3v+nXvvXbDzVJ4qwSgNPb3cHiDpMN7T6LGZszhdt1Q2IF/UnYpfsCSnDBvkG1oNLewfyN68EqAKAHBKb7dGDBu/5/OerOZ2wavTpoR/5ZZ3idsMZKCjmKiXT+JaBbPV4ip4mDlo/39bl+1fMsPpH7QVWqFmyO1InI+TtR5CYy6LuhX9T0WuGcPHq3/2Ii6KpG7u9r/d3O8Luf50onmyUXalk3NQ5K+nsi1WrPcEua+w7v3MPKZp0AaIbpdtYAFSwaX2twxA9msa46tDoNK4rcEYq40PdrVud2bBATPFnynQVdN5LAbQRSGz3o59QDfeKQU9gyl6lccR1HUDaHqjqzxo8kqZGQFDbXzl1BHGgZAbMD7cElKXXH+82CY2oYz4hjwW8Qop82DnB9oJa/DJaqmdRU+/UYWSkEUHfGOAkyGN08jykzq4/o8RZF6Sy3Tgb6X/oi9LUbOhtboqcmA8/ZfOb3p/UafEgFj0wEepYUW72ho0x5OosK2qqKxU4YPwbNzTTpy7MdWkoFx6W37taK+Uv6GzZr0qGU5k6/TfBUJ4AJGjYDQZshOmdn9jYAvu72C4Y0FVIa7+GMiwXDsSVNX9YRJw5lQos7H9PjHH4B/VS+RzVSNTURx9Us9gN/unUo3/iDHdM+F/AAAA==",
    uc: "data:image/webp;base64,UklGRsYFAABXRUJQVlA4WAoAAAAQAAAARwAARwAAQUxQSGAAAAABcBvbtqqcIr57WR+nF3cKc6cA9xfiHr6TExETAEDJNE8vmYcVB7/h6iW9iAMIXxTjUGYchJF5kWw0WQxvLP7+Z3yj0WQxzLBoKCsOIkDIIQ4g3Mkn0vhVCt2bVNNGAABWUDggQAUAAJAZAJ0BKkgASAA+PRaIQ6IhIRzPNMwgA8S2AF2cgB+AHYbTB6X+QHslVx+g/fjKJ+b/9P9x3sq+x7zAP0c/WL1QP0A91fmA/Zj/S/4z3gP0A9h3oAfyL/J9YB6AH60+lv+2PwV/tR+03s4//J5uuB6rAla4yPx6fUREci8cDy2KPMc55Q7TdH2jXsrAgfJv8U6tK6xEjutGX74hhv64OJPcLmKu3OvhzeR1rm97klbRIdTzkB9on3hYS8lSSYijNSaCBcMRSdKOpB4BoGha4oMey3JFXAD+roXc4UH1XbQ3GZ3KNhBf/P7oK6LLz9mPtzPbmZS8gfXEf51cjvtSs+/vo3wEmKzxLjYgcW2Pi25zvKoECuuMN8ZoC6o9f7gGeTMHIxADxRpFA5cLPbz0ult+Acy3/w5S6lrh3q3Zt6y7eouf7IolJAmqsay6Cg0PpsCEejJfaKIAf5lTKTCXbZXw2W8MuIvSt7cMpZpN1PPBeVe9b7dLiQCcAiqKSaPYTmRnJ4Ag3aKthWikUMREg/wpf9na6AvPes8f8LAqIuvDPykiqqgDxl5Xx5RM8+93Zn+iKTV0LR0fvS6/bIS80bbGt4680qLXvW7Kbl4kLcqNzQ4XEIhMSuQ92jlCLTtqJ3GFlccKxyPMONLQHSVAsqAOsrzQbTL6ROHUW78iWSPeHPKQrdy7godwe3w56IGZeJ0+jsQ2aXnCbrgy4Zy6PJS/IsZAFGOWw2XGqaYMzOUZozkdw4Hj6JX6UAaK4/MLs/uXd8f7f8OxBKNBreQnYiMgjsAlDnWXkZSEGjtApQz6LjgWcdVcNj+LGN7ZOgjGZFkI2jX4qztIaNl1CqFSSqBR2ng6mGQPIELvpxtF2d7Q1GFCy553v2HfPxXc2G/5EYtho9gOw1UxrDuV4L0Vb6vVmgFkl1TkqBZUAdZXhkWMw+ujJKq1D6NNxgcIEhTHFHNCg6/QTvHF67dHvGCmroWUIj9mj3Kb20JpPlUZdFIyTZxG1nQHhBAft7hPNIEupFKZ//Is5jZSH9b28u0D4wVF8XpYKFOeqGyLcJuF7dOWXaKTT7DjrDkZg477T8fr35i5zuyfaic9SLrasEnMWyZ4eCAXmljLgl+Yz6KCIiw8T2Kbr/iQl8XVH5MBftXeud5o5nP4R/PipqEiqvp+r1gxEhvyVtHH81deE3++RVLf6h3+2KfoOyiB6ELjFJcI7pMQUtOoNeeJqZ724O1xJbxG1Q0xz6Q+O+ISHtQKsTbB7i2xhrfcgieGYF3S9p8jC6kYw3W9eBkHB7ptcqZ6aZga/tLoYJssQPsLdgOao1TA2niFBFhjozJe/1rQ60zazWLLeA6GChbeLxcTUzDsc2Cs7x2x2QcG6g4nMxgBBo+OcfO2R+EoDpcLLSCmPRzc3ndbRLTtgsP8xxsNCk5kdAFgTfLPK+ZusuXomwaBelF13OEaKBysfNU3LhgyxDMV7WfEp2Zd1eccl7kuwvWuNDWyJHo3E27K9eJfXBXiPACLIlf8U181/IxTkkuXWKULpALxbhUXb9R6KpmKCON+C/xxOqKIsFrv69NHYLSs1LDE/nyK3x28TJc9UPuSMf4XvidT4REkODmm3qf15CSsVUCSJ5dWoJBu5Wfix1BJ+/GhD4KdU4vac4AXtxHZpuITGJbSxs5gOwxVn1E/XmU1VPnhNqc9eNo9G/Sxivcv1kmIXZjC0OeaF4oJaP0Qou/cgAnO1iIIz6VFtc839deepErIw8k/ZAteQ9rOwZNyv8B/iXJt3ghH/DeoPHz8aCAAAA==",
  };

  function getAttachmentIconMeta(ext, btnText, title, btnHref) {
    const clean = String(ext || '').replace(/^\./, '').toLowerCase();
    const linkSignal = `${btnText || ''} ${btnHref || ''}`;
    const allSignal = clean ? linkSignal : `${title || ''} ${linkSignal}`;
    const svgWrap = (inner) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    const brandSvg = (inner) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${inner}</svg>`;
    const appImg = (key, alt) => `<img class="yhn-attach-app-img" src="${ATTACH_APP_ICONS[key]}" alt="${alt}" width="40" height="40" decoding="async">`;

    // 主流网盘与代码托管官方风格 SVG 图标（纯内联零外链）
    if (/夸克|quark/i.test(allSignal)) {
      return {
        cls: 'is-quark',
        badge: '夸克网盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('quark', '夸克网盘'),
      };
    }
    if (/百度|pan\.baidu|baidupan|bdpan/i.test(allSignal)) {
      return {
        cls: 'is-baidu',
        badge: '百度网盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('baidu', '百度网盘'),
      };
    }
    if (/迅雷|xunlei/i.test(allSignal)) {
      return {
        cls: 'is-xunlei',
        badge: '迅雷云盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('xunlei', '迅雷云盘'),
      };
    }
    if (/移动云盘|中国移动|和彩云|caiyun|yun\.139|139\.com|移动网盘|移动/i.test(allSignal)) {
      return {
        cls: 'is-cmcc',
        badge: '移动云盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('cmcc', '中国移动云盘'),
      };
    }
    if (/蓝奏|lanzou/i.test(allSignal)) {
      return {
        cls: 'is-lanzou',
        badge: '蓝奏云',
        isExternal: true,
        hasImg: true,
        svg: appImg('lanzou', '蓝奏云'),
      };
    }
    if (/阿里|alipan|aliyundrive/i.test(allSignal)) {
      return {
        cls: 'is-alipan',
        badge: '阿里云盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('alipan', '阿里云盘'),
      };
    }
    if (/123云盘|123网盘|123pan|123684|123865|123912/i.test(allSignal)) {
      return {
        cls: 'is-123pan',
        badge: '123云盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('pan123', '123云盘'),
      };
    }
    if (/天翼|189\.cn|cloud\.189/i.test(allSignal)) {
      return {
        cls: 'is-tianyi',
        badge: '天翼云盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('tianyi', '天翼云盘'),
      };
    }
    if (/115网盘|115云盘|115\.com|115cdn/i.test(allSignal)) {
      return {
        cls: 'is-115',
        badge: '115网盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('pan115', '115网盘'),
      };
    }
    if (/uc网盘|uc云盘|drive\.uc\.cn/i.test(allSignal)) {
      return {
        cls: 'is-uc',
        badge: 'UC网盘',
        isExternal: true,
        hasImg: true,
        svg: appImg('uc', 'UC网盘'),
      };
    }
    if (/github/i.test(allSignal)) {
      return {
        cls: 'is-github',
        badge: 'GitHub',
        isExternal: true,
        svg: brandSvg('<path fill="currentColor" d="M12 2.5A9.5 9.5 0 0 0 9 21c.48.09.65-.2.65-.46v-1.6c-2.64.57-3.2-1.27-3.2-1.27-.43-1.1-1.06-1.4-1.06-1.4-.86-.59.07-.58.07-.58.95.07 1.46.98 1.46.98.85 1.45 2.22 1.03 2.76.79.09-.62.33-1.03.6-1.27-2.11-.24-4.33-1.05-4.33-4.69 0-1.04.37-1.88.98-2.55-.1-.24-.42-1.21.09-2.52 0 0 .8-.25 2.61.97a9.1 9.1 0 0 1 4.76 0c1.81-1.22 2.61-.97 2.61-.97.51 1.31.19 2.28.09 2.52.61.67.98 1.51.98 2.55 0 3.65-2.22 4.45-4.34 4.68.34.3.65.88.65 1.77v2.62c0 .26.17.55.66.46A9.5 9.5 0 0 0 12 2.5z"/>'),
      };
    }

    if (/^(apk|app|xapk|ipa)$/.test(clean)) {
      return {
        cls: 'is-apk',
        isExternal: false,
        svg: svgWrap('<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M12 18h.01"/><path d="M9.5 9.5 12 12l2.5-2.5"/><path d="M12 7v5"/>'),
      };
    }
    if (/^(zip|rar|7z|tar|gz|xz)$/.test(clean)) {
      return {
        cls: 'is-zip',
        isExternal: false,
        svg: svgWrap('<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>'),
      };
    }
    if (/^(mp4|mkv|avi|mov|webm|mp3|flac|wav|m4a|ogg)$/.test(clean)) {
      return {
        cls: 'is-media',
        isExternal: false,
        svg: svgWrap('<circle cx="12" cy="12" r="9"/><polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="currentColor" stroke="none"/>'),
      };
    }
    if (/^(txt|md|pdf|doc|docx|xls|xlsx|csv|json|js|ts|py|sh|ini|xml|html|css)$/.test(clean)) {
      return {
        cls: 'is-doc',
        isExternal: false,
        svg: svgWrap('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>'),
      };
    }
    if (/网盘|云盘/i.test(allSignal)) {
      return {
        cls: 'is-cloud',
        badge: '网盘',
        isExternal: true,
        svg: svgWrap('<path d="M17.5 19H7a5 5 0 0 1-.5-9.97A7 7 0 0 1 19.6 10.5 4.2 4.2 0 0 1 17.5 19z"/><path d="M12 11v5"/><path d="m9.5 13.5 2.5 2.5 2.5-2.5"/>'),
      };
    }
    if (/链接|直链|跳转|访问|官网/i.test(allSignal)) {
      return {
        cls: 'is-link',
        isExternal: true,
        svg: svgWrap('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
      };
    }
    return {
      cls: 'is-file',
      isExternal: false,
      svg: svgWrap('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 11v6"/><path d="m9.5 14.5 2.5 2.5 2.5-2.5"/>'),
    };
  }

  // 归一化妖火文件附件（兼容有无文件大小两种服务端嵌套结构，保护混排图片附件 .attachmentimage）
  function enhanceAttachments(root) {
    if (!root || !root.querySelectorAll) return;
    const downloadSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    const externalSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
    const clipSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';

    root.querySelectorAll('.yhn-html-body .attachment:not(.attachment-plain)').forEach((box) => {
      const cards = [];
      box.querySelectorAll('.attachmentinfo').forEach((info) => {
        if (info.dataset.yhnAttachEnhanced || info.querySelector('.attachmentimage')) return;
        const link = info.querySelector('a.urlbtn');
        if (!link) return;
        info.dataset.yhnAttachEnhanced = '1';

        const title = (info.querySelector('.attachmentitle')?.textContent || '').trim() || '未命名附件';
        const extRaw = (info.querySelector('.FileExtension')?.textContent || '').trim();
        const extClean = extRaw.replace(/^\./, '').toUpperCase();
        const sizeRaw = (info.querySelector('.attachmentsize')?.textContent || '').trim().replace(/^\(|\)$/g, '').trim();
        const countRaw = (info.querySelector('.downloadcount')?.textContent || '').trim().replace(/^\(|\)$/g, '').trim();
        const chargeRaw = (info.querySelector('.attachmentCharge')?.textContent || '').trim();
        const noteRaw = (info.querySelector('.attachmentNote')?.textContent || '').trim();
        const btnText = (link.textContent || '点击下载').trim();
        const btnHref = link.getAttribute('href') || '#';
        const iconMeta = getAttachmentIconMeta(extRaw, btnText, title, btnHref);

        info.classList.add('yhn-attach-card');
        info.textContent = '';

        const iconEl = document.createElement('div');
        iconEl.className = `yhn-attach-icon ${iconMeta.cls}${iconMeta.hasImg ? ' has-img' : ''}`;
        iconEl.innerHTML = iconMeta.svg;

        const bodyEl = document.createElement('div');
        bodyEl.className = 'yhn-attach-body';

        const titleEl = document.createElement('div');
        titleEl.className = 'yhn-attach-title';
        titleEl.textContent = title;
        bodyEl.appendChild(titleEl);

        const metaTexts = [];
        if (sizeRaw) metaTexts.push(sizeRaw);
        if (countRaw) metaTexts.push(/下载/.test(countRaw) ? countRaw : `${countRaw}下载`);
        const badgeLabel = extClean ? extClean.slice(0, 6) : (iconMeta.badge || '');

        if (badgeLabel || metaTexts.length || chargeRaw) {
          const metaEl = document.createElement('div');
          metaEl.className = 'yhn-attach-meta';
          if (badgeLabel) {
            const extEl = document.createElement('span');
            extEl.className = `yhn-attach-ext ${iconMeta.cls}`;
            extEl.textContent = badgeLabel;
            metaEl.appendChild(extEl);
          }
          if (metaTexts.length) {
            const infoSpan = document.createElement('span');
            infoSpan.className = 'yhn-attach-meta-text';
            infoSpan.textContent = metaTexts.join(' · ');
            metaEl.appendChild(infoSpan);
          }
          if (chargeRaw) {
            const chargeEl = document.createElement('span');
            chargeEl.className = 'yhn-attach-charge';
            chargeEl.textContent = chargeRaw;
            metaEl.appendChild(chargeEl);
          }
          bodyEl.appendChild(metaEl);
        }

        if (noteRaw) {
          const noteEl = document.createElement('div');
          noteEl.className = 'yhn-attach-note';
          const noteTextEl = document.createElement('span');
          noteTextEl.className = 'yhn-attach-note-text';
          noteTextEl.textContent = noteRaw;
          noteEl.appendChild(noteTextEl);

          const pwdMatch = noteRaw.match(/(?:解压密码|提取码|访问码|密码|密)[:：\s=]*([A-Za-z0-9._-]{2,24})/);
          if (pwdMatch && pwdMatch[1]) {
            const code = pwdMatch[1];
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'yhn-attach-copy';
            copyBtn.textContent = '复制';
            copyBtn.title = `复制 ${code}`;
            copyBtn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              const done = () => {
                copyBtn.textContent = '已复制';
                copyBtn.classList.add('is-copied');
                setTimeout(() => {
                  copyBtn.textContent = '复制';
                  copyBtn.classList.remove('is-copied');
                }, 1500);
              };
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(code).then(done).catch(() => {});
              } else {
                const ta = document.createElement('textarea');
                ta.value = code;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                try { document.execCommand('copy'); done(); } catch (_) {}
                ta.remove();
              }
            });
            noteEl.appendChild(copyBtn);
          }
          bodyEl.appendChild(noteEl);
        }

        const btnEl = document.createElement('a');
        btnEl.className = 'yhn-attach-btn';
        btnEl.href = btnHref;
        if (link.target) btnEl.target = link.target;
        btnEl.innerHTML = iconMeta.isExternal ? externalSvg : downloadSvg;
        const btnLabel = document.createElement('span');
        btnLabel.textContent = btnText;
        btnEl.appendChild(btnLabel);

        info.append(iconEl, bodyEl, btnEl);
        cards.push(info);
      });

      if (cards.length && !box.querySelector('.yhn-attach-group')) {
        const group = document.createElement('div');
        group.className = 'yhn-attach-group';
        const head = document.createElement('div');
        head.className = 'yhn-attach-group-head';
        head.innerHTML = `${clipSvg}<span>附件下载</span>${cards.length > 1 ? `<span class="yhn-attach-group-count">${cards.length} 项</span>` : ''}`;
        const list = document.createElement('div');
        list.className = 'yhn-attach-list';
        cards[0].parentNode.insertBefore(group, cards[0]);
        cards.forEach((c) => list.appendChild(c));
        group.append(head, list);
      }
    });
  }

  // 拓展纯文本域名/链接自动识别（支持 .ai/.shop/.cc/.xyz 等新顶级域名及 赔钱.com 等中文域名）
  const YHN_AUTO_LINK_RE = (() => {
    const asciiTlds = [
      'com\\.cn', 'net\\.cn', 'org\\.cn', 'gov\\.cn', 'edu\\.cn', 'co\\.uk', 'com\\.hk', 'com\\.tw', 'co\\.jp',
      'com', 'net', 'org', 'edu', 'gov', 'info', 'biz', 'name', 'pro', 'mobi', 'asia', 'me', 'co', 'io', 'ai', 'app', 'dev',
      'shop', 'store', 'vip', 'top', 'xyz', 'site', 'online', 'club', 'fun', 'icu', 'live', 'life', 'work', 'world', 'space',
      'link', 'click', 'page', 'blog', 'news', 'media', 'studio', 'design', 'art', 'game', 'games', 'chat', 'social', 'wiki',
      'one', 'plus', 'best', 'cool', 'love', 'lol', 'wtf', 'moe', 'win', 'bid', 'red', 'kim', 'pub', 'ink', 'ltd', 'inc', 'group',
      'team', 'zone', 'today', 'center', 'company', 'agency', 'email', 'host', 'press', 'website', 'download', 'stream', 'video',
      'music', 'pics', 'show', 'watch', 'play', 'bet', 'cash', 'money', 'pay', 'trade', 'market', 'sale', 'deals', 'free', 'gift',
      'gold', 'box', 'diy', 'fit', 'bio', 'eco', 'cat', 'dog', 'pet', 'cafe', 'bar', 'fan', 'fans', 'ren', 'wang', 'xin',
      'tech', 'cloud', 'code', 'codes', 'software', 'systems', 'network', 'digital', 'tools', 'bot', 'api', 'run', 'gg', 'tv', 'cc',
      'im', 'fm', 'am', 'ly', 'gl', 'ws', 'bz', 'la', 'pw', 'cx', 'gs', 'vc', 'ac', 'li', 'ms', 'su', 'nu', 'st', 'sx', 'tc', 'vg', 'gd',
      'cn', 'hk', 'tw', 'jp', 'kr', 'sg', 'my', 'th', 'vn', 'id', 'ph', 'in', 'au', 'nz', 'uk', 'de', 'fr', 'es', 'pt', 'nl', 'be', 'ch',
      'at', 'se', 'no', 'dk', 'fi', 'cz', 'ru', 'ua', 'tr', 'br', 'mx', 'ar', 'cl', 'ca', 'us', 'eu', 'za', 'il', 'ae', 'sa', 'ie', 'gr',
      'hu', 'ro', 'sk', 'bg', 'hr', 'si', 'lt', 'lv', 'ee', 'kz', 'by', 'do', 'to', 'so', 'is', 'it', 'ml', 'tk', 'ga', 'cf', 'gq'
    ];
    const cnTlds = ['中国', '公司', '网络', '集团', '在线', '商城', '网址'];
    const tldPat = asciiTlds.concat(cnTlds).join('|');
    const pathPat = '(?::\\d{2,5})?(?:\\/[a-zA-Z0-9._~:/?#\\[\\]@!$&\'()*+,;=%-]*)?';
    return new RegExp(
      '(https?:\\/\\/[^\\s<>"\'\\u3000-\\u303F\\uFF00-\\uFFEF]+)' +
      '|((?<![a-zA-Z0-9._%+-@\\/])(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\\.)+(?:' + tldPat + ')' + pathPat + '(?![a-zA-Z0-9-]))' +
      '|((?:^|[\\s:：,，、。；;!?！？()（）\\[\\]【】<>《》"\'“”‘’|/\\-])([\\u4e00-\\u9fa5][\\u4e00-\\u9fa50-9-]{0,11}\\.(?:' + tldPat + ')' + pathPat + ')(?![a-zA-Z0-9-]))',
      'gi'
    );
  })();

  function linkifyPlainDomains(root) {
    if (!root) return;
    const bodies = root.matches && root.matches('.yhn-html-body')
      ? [root]
      : Array.from(root.querySelectorAll('.yhn-html-body'));
    for (const body of bodies) {
      if (body.dataset.yhnDomainsLinked === '1') continue;
      body.dataset.yhnDomainsLinked = '1';
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const val = node.nodeValue;
          if (!val || val.indexOf('.') === -1) return NodeFilter.FILTER_REJECT;
          const p = node.parentElement;
          if (!p || p.closest('a, script, style, code, pre, textarea, input, button, select, .yhn-attach-card, .yhn-kfc-notice, .yhn-end-notice')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      const textNodes = [];
      let cur;
      while ((cur = walker.nextNode())) textNodes.push(cur);
      for (const node of textNodes) {
        const text = node.nodeValue;
        YHN_AUTO_LINK_RE.lastIndex = 0;
        let match;
        let lastIdx = 0;
        let frag = null;
        while ((match = YHN_AUTO_LINK_RE.exec(text)) !== null) {
          const full = match[0];
          const rawUrl = match[1] || match[2] || match[4];
          if (!rawUrl) continue;
          const prefixLen = match[4] ? (full.length - rawUrl.length) : 0;
          const urlStart = match.index + prefixLen;
          const cleanUrl = rawUrl.replace(/[.,;:!?)\]}]+$/, '');
          if (!cleanUrl || cleanUrl.indexOf('.') === -1) continue;
          const urlEnd = urlStart + cleanUrl.length;
          if (!frag) frag = document.createDocumentFragment();
          if (urlStart > lastIdx) {
            frag.appendChild(document.createTextNode(text.slice(lastIdx, urlStart)));
          }
          const a = document.createElement('a');
          a.className = 'yhn-auto-link';
          a.href = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = cleanUrl;
          frag.appendChild(a);
          lastIdx = urlEnd;
        }
        if (frag) {
          if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
          node.parentNode.replaceChild(frag, node);
        }
      }
    }
  }

  function enhanceContent(root) {
    if (state.post.maxLevel >= 64) {
      const pending = Array.from(root.querySelectorAll('.yhn-children[data-next-tree]'));
      while (pending.length) {
        const box = pending.pop();
        const parent = state.post.byFloor.get(Number(box.dataset.nextTree));
        delete box.dataset.nextTree;
        if (!parent || box.closest('.yhn-html-body')) continue;
        const colorMap = buildThreadAvatarColorMap(getThreadRootNode(parent));
        box.innerHTML = visibleChildren(parent).map((ch) => renderCommentNode(ch, colorMap)).join('');
        box.querySelectorAll('.yhn-children[data-next-tree]').forEach((el) => pending.push(el));
      }
    }
    if (state.config.autoCollapseImages) {
      root.querySelectorAll('.yhn-html-body').forEach((body) => {
        if (!body.querySelector('img')) return;
        buildTelegramImageAlbums(body);
        body.querySelectorAll('.retext').forEach((rt) => buildTelegramImageAlbums(rt));
      });
    }
    root.querySelectorAll('.yhn-post-content-body').forEach((body) => enhancePostBodyImages(body));
    enhanceAttachments(root);
    linkifyPlainDomains(root);
    // 复刻妖火原版 ImageStyle.js 的视频比例识别：竖屏视频自动加 .yh-portrait 以 400px 宽按原比例展示，避免弹框拉满变形
    root.querySelectorAll('.yhn-html-body video').forEach((v) => {
      if (v.dataset.yhnVideoBound) return;
      v.dataset.yhnVideoBound = '1';
      v.removeAttribute('height');
      if (!v.hasAttribute('playsinline')) v.setAttribute('playsinline', '');
      const checkPortrait = () => {
        if (v.videoWidth > 0 && v.videoHeight > 1.05 * v.videoWidth) {
          v.classList.add('yh-portrait');
        }
      };
      if (v.readyState >= 1) checkPortrait();
      else v.addEventListener('loadedmetadata', checkPortrait, { once: true });
    });

    // 超长正文智能折叠：仅当高度 > 1500px 时才折叠到 900px（至少节省 600px，绝不只折一点点），展开后支持一键收起
    if (state.config.contentAutoCollapse) {
      const long = Array.from(root.querySelectorAll('.yhn-html-wrap > .yhn-html-body'))
        .filter((body) => body.getBoundingClientRect().height > 1500);
      for (const body of long) {
        if (body.parentElement && body.parentElement.querySelector('.yhn-expand-btn')) continue;
        body.classList.add('yhn-collapse-mask');
        const btn = document.createElement('div');
        btn.className = 'yhn-expand-btn';
        btn.textContent = '展开全文';
        btn.onclick = (ev) => {
          ev.stopPropagation();
          const isCollapsed = body.classList.contains('yhn-collapse-mask');
          if (isCollapsed) {
            body.classList.remove('yhn-collapse-mask');
            btn.classList.add('is-expanded');
            btn.textContent = '收起正文';
          } else {
            body.classList.add('yhn-collapse-mask');
            btn.classList.remove('is-expanded');
            btn.textContent = '展开全文';
            const wrapTop = body.parentElement ? body.parentElement.getBoundingClientRect().top : 0;
            if (wrapTop < 0) {
              if (state.isStandalone) {
                window.scrollTo({ top: Math.max(0, (window.scrollY || 0) + wrapTop - 72), behavior: 'smooth' });
              } else if (modalOverlay) {
                const base = modalOverlay.getBoundingClientRect().top;
                modalOverlay.scrollTo({ top: Math.max(0, modalOverlay.scrollTop + wrapTop - base - 72), behavior: 'smooth' });
              }
            }
          }
        };
        body.parentElement.appendChild(btn);
      }
    }
  }

  function gmFetchText(url, timeoutMs = 8000) {
    if (typeof GM_xmlhttpRequest !== 'function') {
      return Promise.reject(new Error('GM_xmlhttpRequest 不可用'));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(tid);
        fn(val);
      };
      const tid = setTimeout(() => done(reject, new Error('备用通道请求超时')), timeoutMs + 500);
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          anonymous: false,
          timeout: timeoutMs,
          headers: { 'Cache-Control': 'no-cache' },
          onload: (res) => {
            if (res.status >= 200 && res.status < 300) done(resolve, res.responseText || '');
            else done(reject, new Error('HTTP ' + res.status));
          },
          onerror: () => done(reject, new Error('备用通道网络错误')),
          ontimeout: () => done(reject, new Error('备用通道请求超时'))
        });
      } catch (err) {
        done(reject, err);
      }
    });
  }

  function fetchTextWithTimeout(url, { signal, timeoutMs = 8000, cache } = {}) {
    const ac = new AbortController();
    const onParentAbort = () => ac.abort();
    if (signal) {
      if (signal.aborted) {
        ac.abort();
      } else {
        signal.addEventListener('abort', onParentAbort, { once: true });
      }
    }
    const opts = { credentials: 'same-origin', signal: ac.signal };
    if (cache) opts.cache = cache;

    // 使用 Promise.race 硬超时，防止闲置页面死连接导致 fetch 忽略 abort 无限挂起
    let tid;
    const timeoutPromise = new Promise((_, reject) => {
      tid = setTimeout(() => {
        try { ac.abort(); } catch (e) {}
        const e = new Error('请求超时');
        e.isTimeout = true;
        reject(e);
      }, timeoutMs);
    });

    const fetchPromise = fetch(url, opts).then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });

    return Promise.race([fetchPromise, timeoutPromise]).finally(() => {
      clearTimeout(tid);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    });
  }

  async function fetchPostHtmlClean(url, signal = null) {
    const t0 = Date.now();
    if (signal && signal.aborted) throw new Error('已取消');
    try {
      return await fetchTextWithTimeout(url, { signal, timeoutMs: 8000, cache: 'no-store' });
    } catch (err) {
      if (signal && signal.aborted) throw err;
      console.warn(`[YaohuoKit] 主 fetch 失败 (${Date.now() - t0}ms)，切备用通道:`, err);
      return await gmFetchText(url, 8000);
    }
  }

  // 一次打开只属于一个 post 对象；同帖刷新也会使旧任务失效。
  const isCurrent = (post) => state.showDetail && state.post === post;

  let slowLoadingTimer = null;
  let ignorePopstateTimer = null;

  let autoReplyPollTimer = null;
  let autoReplyPolling = false;

  function stopAutoReplyPolling() {
    clearTimeout(autoReplyPollTimer);
    autoReplyPollTimer = null;
    autoReplyPolling = false;
  }

  function scheduleAutoReplyPolling(post) {
    clearTimeout(autoReplyPollTimer);
    autoReplyPollTimer = null;
    if (!state.config.autoRefreshReplies || !post || !post.id || !post.classid) return;
    if (!isCurrent(post) || (!state.showDetail && !state.isStandalone)) return;
    autoReplyPollTimer = setTimeout(() => pollNewReplies(post), 20000);
  }

  async function pollNewReplies(post) {
    if (!state.config.autoRefreshReplies || !isCurrent(post) || (!state.showDetail && !state.isStandalone)) {
      stopAutoReplyPolling();
      return;
    }
    if (document.hidden || state.detailLoading || state.bgFetchingPages || state.loadingMore || autoReplyPolling) {
      scheduleAutoReplyPolling(post);
      return;
    }
    autoReplyPolling = true;
    try {
      const { replies, totalPages } = await YaohuoParser.fetchReplyPage(post, 1, state.fetchController?.signal);
      if (!isCurrent(post)) return;
      flushPages(post);
      const newReplies = replies.filter((r) => !post.byFloor.has(r.floor));
      if (newReplies.length) {
        YaohuoParser.buildReplyTrees(post, post.replyList.concat(newReplies));
        post.totalPages = Math.max(post.totalPages, totalPages || 1);
        post.totalReplies = Math.max(post.totalReplies, post.replyCount);
        renderCommentsOnly();
        if (modalOverlay) {
          newReplies.forEach((nr) => {
            const el = modalOverlay.querySelector(`.yhn-comment[data-floor="${nr.floor}"]`);
            if (el) {
              el.classList.add('yhn-new-reply-flash');
              setTimeout(() => el.classList.remove('yhn-new-reply-flash'), 2400);
            }
          });
        }
        showToast(`已自动加载 ${newReplies.length} 条新回复`, 'success');
      }
    } catch (_) {
      // 静默忽略后台轮询偶发超时，等待下轮
    } finally {
      autoReplyPolling = false;
      if (isCurrent(post) && state.config.autoRefreshReplies && (state.showDetail || state.isStandalone)) {
        scheduleAutoReplyPolling(post);
      }
    }
  }

  function resetDetailJobs() {
    stopReplyBoxLock();
    closeEmojiStudio(false);
    closeQrSheetModal();
    closeStealSheet();
    closeFavPicker();
    mobileKbEditorFocused = false;
    setMobileKeyboardState(false);
    stopAutoReplyPolling();
    replyRefreshTimers.forEach(clearTimeout);
    replyRefreshTimers = [];
    clearTimeout(slowLoadingTimer);
    slowLoadingTimer = null;
    if (state.fetchController) {
      try { state.fetchController.abort(); } catch (e) {}
      state.fetchController = null;
    }
    if (state.replyIframeEl) {
      try { state.replyIframeEl.src = 'about:blank'; } catch (e) {}
      try { state.replyIframeEl.remove(); } catch (e) {}
    }
    state.bgFetchingPages = state.loadingMore = state.iframeSubmitted = false;
    state.showRelation = false;
    state.qrEditorOpen = false;
    state.qrMobileExpandedByPos = { replyBox: false, postBottom: false };
    state.plus1SentKeys.clear();
    state.relationTarget = state.replyTarget = state.replyIframeEl = null;
    state.replyIframeUrl = '';
    displayedRoots = [];
  }

  function resetPostScrollTop(post) {
    if (!post || post._userScrolled) return;
    if (state.isStandalone) {
      if (!/^#floor-\d+$/i.test(location.hash || '')) {
        window.scrollTo(0, 0);
      }
    } else if (modalOverlay) {
      modalOverlay.scrollTop = 0;
      requestAnimationFrame(() => {
        if (isCurrent(post) && !post._userScrolled && !state.isStandalone && modalOverlay) {
          modalOverlay.scrollTop = 0;
          updateProgressRail();
        }
      });
    }
  }

  async function openPostDetail(id, href, title = '', fromCurrentDoc = false, isRefresh = false, navOpts = {}) {
    if (!state.isStandalone) {
      const curTab = state.modalActiveIdx >= 0 ? state.modalDeck[state.modalActiveIdx] : null;
      if (curTab && state.post && String(curTab.id) === String(state.post.id)) {
        curTab.scrollTop = modalOverlay ? modalOverlay.scrollTop : 0;
        if (state.post.title) curTab.title = state.post.title;
      }
      if (navOpts.pushToStack) {
        const existIdx = state.modalDeck.findIndex((t) => String(t.id) === String(id));
        if (existIdx >= 0) {
          state.modalActiveIdx = existIdx;
        } else {
          if (state.modalDeck.length >= 6) {
            const removeIdx = state.modalActiveIdx === 0 ? 1 : 0;
            state.modalDeck.splice(removeIdx, 1);
            if (removeIdx < state.modalActiveIdx) state.modalActiveIdx -= 1;
          }
          state.modalDeck.push({ id: String(id), href: href || `${location.origin}/bbs-${id}.html`, title: title || '加载中...', scrollTop: 0 });
          state.modalActiveIdx = state.modalDeck.length - 1;
        }
      } else if (typeof navOpts.switchDeckIdx === 'number') {
        state.modalActiveIdx = navOpts.switchDeckIdx;
      } else if (navOpts.fromHistoryBack) {
        if (state.modalActiveIdx < 0 || state.modalActiveIdx >= state.modalDeck.length) {
          state.modalActiveIdx = Math.max(0, state.modalDeck.length - 1);
        }
      } else if (!isRefresh) {
        state.modalDeck = [{ id: String(id), href: href || `${location.origin}/bbs-${id}.html`, title: title || '加载中...', scrollTop: 0 }];
        state.modalActiveIdx = 0;
        if (!window.history.state?.yhnModal) state.modalHistoryDepth = 0;
      }
    }
    resetDetailJobs();
    const ac = new AbortController();
    state.fetchController = ac;
    state.eatMeatItems = [];
    state.eatMeatExpanded = false;
    const cached = !isRefresh && state.cache[id]?.ts > cacheCutoff() ? state.cache[id] : null;
    const post = getDefaultPost({
      id, href: href || `${location.origin}/bbs-${id}.html`,
      title: cached?.title || title, contentHtml: cached?.contentHtml || ''
    });
    post._userScrolled = false;
    const rawLocateStr = `${href || ''} ${fromCurrentDoc ? (location.search + ' ' + location.hash) : ''}`;
    const uidHashM = rawLocateStr.match(/#yhn-uid=(\d+)/i);
    const floorParamM = rawLocateStr.match(/(?:[?&]tofloor=|#floor-)(\d+)/i);
    const initLocateUid = String(navOpts.locateUid || (uidHashM ? uidHashM[1] : '') || '').trim();
    const initLocateTime = String(navOpts.locateTime || '').trim();
    const initLocateFloor = Number(navOpts.locateFloor || (floorParamM ? floorParamM[1] : 0)) || 0;
    if (initLocateUid) {
      post._pendingScrollUid = initLocateUid;
      post._pendingScrollTime = initLocateTime;
      post._pendingScrollTs = Date.now();
      post._userScrolled = true;
    } else if (initLocateFloor) {
      post._pendingScrollFloor = initLocateFloor;
      post._pendingScrollTs = Date.now();
      post._userScrolled = true;
    }
    state.post = post;
    state.showDetail = true;
    state.detailLoading = !fromCurrentDoc && !cached;
    state.collapsedFloors.clear();
    state.hiddenFloors.clear();
    state.expandedDupGroups.clear();
    state.commentFilter = null;
    state._preFilterFloor = 0;
    state._preFilterScrollTop = 0;
    if (!state.isStandalone && !navOpts.fromHistoryBack) {
      state.ignoreNextPopstate = false;
      clearTimeout(ignorePopstateTimer);
      if (!window.history.state?.yhnModal || navOpts.pushToStack) {
        state.modalHistoryDepth += 1;
        window.history.pushState({ yhnModal: true, postId: String(id), depth: state.modalHistoryDepth }, '', post.href);
      } else {
        window.history.replaceState({ yhnModal: true, postId: String(id), depth: state.modalHistoryDepth }, '', post.href);
      }
    }
    const restoreDeckScroll = () => {
      if (typeof navOpts.restoreScrollTop === 'number' && navOpts.restoreScrollTop > 0) {
        post._userScrolled = true;
        if (modalOverlay) modalOverlay.scrollTop = navOpts.restoreScrollTop;
      }
    };
    try {
      let doc = document;
      if (!fromCurrentDoc) {
        renderPostDetail();
        if (typeof navOpts.restoreScrollTop === 'number' && navOpts.restoreScrollTop > 0) {
          restoreDeckScroll();
        } else if (modalOverlay) {
          modalOverlay.scrollTop = 0;
        }
        // 超过 3.5 秒仍未返回时在转圈下方提示，允许随时重试或新标签直达
        slowLoadingTimer = setTimeout(() => {
          if (!isCurrent(post) || !state.detailLoading) return;
          const wrap = modalOverlay && modalOverlay.querySelector('.yhn-post-body .yhn-center-pad');
          if (wrap && !wrap.querySelector('.yhn-slow-tip')) {
            const tip = document.createElement('div');
            tip.className = 'yhn-slow-tip';
            tip.style.cssText = 'margin-top:12px;font-size:12px;color:var(--yhn-text-muted);display:flex;gap:10px;justify-content:center;align-items:center;';
            tip.innerHTML = '<span>加载较慢...</span><button type="button" class="yhn-btn small" data-refresh-post="1">重试</button><button type="button" class="yhn-btn link small" data-open-newtab="1">新标签打开 ↗</button>';
            wrap.appendChild(tip);
          }
        }, 3500);
        const html = await fetchPostHtmlClean(post.href, ac.signal);
        clearTimeout(slowLoadingTimer);
        if (!isCurrent(post)) return;
        doc = parseHtmlToDoc(html);
      }
      const replies = YaohuoParser.parsePostDocument(doc, post);
      syncActiveDeckTitle(post);
      if (post.actions.replyForm || post.actions.favForm) state.user.isLogin = true;
      if (!post.unavailableNotice && post.id && typeof recordPostRead === 'function') {
        const curTotal = Number(post.totalReplies) || replies.length || 0;
        let curMaxFloor = 0;
        for (const r of replies) {
          const f = Number(r.floor) || 0;
          if (f > curMaxFloor) curMaxFloor = f;
        }
        const rec = recordPostRead(post.id, curTotal, curMaxFloor);
        if (rec && rec.delta > 0 && rec.prevFloor > 0) {
          post._prevSeenFloor = rec.prevFloor;
          post._newRepliesDelta = rec.delta;
        }
      }
      if (post.unavailableNotice) {
        if (state.cache[id]) { delete state.cache[id]; savePostCache(state.cache); }
      } else if (!fromCurrentDoc && post.contentHtml) {
        state.cache[id] = { title: post.title, contentHtml: post.contentHtml, ts: Date.now() };
        savePostCache(state.cache);
      }
      const missingFirst = !replies.length && post.totalReplies > 0 && !!post.classid;
      post.loadedPages = missingFirst ? 0 : 1;
      post.nextPageToLoad = post.loadedPages + 1;
      post.hasMorePages = post.loadedPages < post.totalPages;
      YaohuoParser.buildReplyTrees(post, replies);
      state.detailLoading = false;
      const hasPendingLocate = !!(post._pendingScrollUid || post._pendingScrollFloor);
      state.bgFetchingPages = !!post.classid && post.hasMorePages && (missingFirst || autoLimit() > 1 || hasPendingLocate);
      renderPostDetail();
      restoreDeckScroll();
      if (hasPendingLocate) {
        tryResolvePendingScroll(post, !state.bgFetchingPages);
      } else {
        resetPostScrollTop(post);
      }
      scheduleAutoReplyPolling(post);
      if (state.bgFetchingPages) return loadPages('auto');
    } catch (err) {
      if (!isCurrent(post)) return;
      console.warn('[YaohuoKit] openPostDetail failed:', err);
      state.detailLoading = state.bgFetchingPages = false;
      post.contentHtml = `<div class="yhn-empty" style="padding:24px 12px;">帖子加载失败（${escHtml(err && err.message ? err.message : '网络异常')}）<div style="margin-top:12px;display:flex;gap:10px;justify-content:center;"><button type="button" class="yhn-btn small" data-refresh-post="1">重新加载</button><button type="button" class="yhn-btn link small" data-open-newtab="1">新标签打开原帖 ↗</button></div></div>`;
      showToast('帖子加载失败：' + (err && err.message ? err.message : '网络异常'), 'error');
      renderPostDetail();
    }
  }

  const autoLimit = () => Math.max(1, Number(state.config.maxAutoFetchPages) || 4);

  // 装载途中仅积累增量。显示、导出或任务结束时，合并到最新楼层，避免覆盖新内容。
  function flushPages(post) {
    if (!post.pendingReplies?.length) return;
    YaohuoParser.buildReplyTrees(post, post.replyList.concat(post.pendingReplies));
    post.pendingReplies = null;
  }

  function acceptPage(post, page, { replies, totalPages }) {
    post.totalPages = Math.max(post.totalPages, totalPages || 1);
    if (page === 1) post.totalPages = Math.max(post.totalPages, Math.ceil(post.totalReplies / replies.length));
    if (!post.pendingReplies) post.pendingReplies = [];
    for (const r of replies) post.pendingReplies.push(r);
    // 只推进连续成功的页码；乱序成功的页跨过缺口后立即释放。
    post.completedAhead.add(page);
    while (post.completedAhead.delete(post.nextPageToLoad)) post.nextPageToLoad++;
    post.loadedPages = post.nextPageToLoad - 1;
    post.hasMorePages = post.loadedPages < post.totalPages;
  }

  async function loadPages(mode) {
    const post = state.post;
    const auto = mode === 'auto';
    if (!isCurrent(post) || state.loadingMore || !post.hasMorePages) {
      if (auto && isCurrent(post)) {
        state.bgFetchingPages = false;
        renderCommentsOnly();
      }
      return;
    }
    if (!auto && state.bgFetchingPages) {
      if (mode === 'all') post.loadAllAfterAuto = true;
      return;
    }
    if (!auto) {
      state.loadingMore = true;
      const bar = modalOverlay.querySelector('.yhn-load-more-bar');
      if (bar) {
        bar.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        bar.firstElementChild.textContent = '加载中...';
      }
    }
    const limit = autoLimit();
    let cursor = post.nextPageToLoad;
    let failed = false;
    try {
      while (isCurrent(post) && post.hasMorePages) {
        const searchingTarget = !!(post._pendingScrollUid || (post._pendingScrollFloor && !(post.byFloor && post.byFloor.has(post._pendingScrollFloor))));
        const effectiveLimit = searchingTarget ? Math.min(post.totalPages, 15) : limit;
        const page = auto ? cursor : post.nextPageToLoad;
        if (auto && page > Math.min(effectiveLimit, post.totalPages)) break;
        const batch = [page];
        if (auto && page > 1 && page < Math.min(limit, post.totalPages)) batch.push(page + 1);
        cursor += batch.length;
        const results = await Promise.allSettled(batch.map((n) => YaohuoParser.fetchReplyPage(post, n, state.fetchController?.signal)));
        if (!isCurrent(post)) return;
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') acceptPage(post, batch[i], result.value);
          else failed = true;
        });
        if (searchingTarget && post.pendingReplies?.length) {
          const hitUid = post._pendingScrollUid && post.pendingReplies.some((r) => String(r.uid || r.member?.uid || '') === String(post._pendingScrollUid));
          const hitFloor = post._pendingScrollFloor && post.pendingReplies.some((r) => Number(r.floor) === Number(post._pendingScrollFloor));
          if (hitUid || hitFloor) {
            flushPages(post);
            renderCommentsOnly();
          }
        }
        if (mode === 'next' || (failed && (!auto || page === 1))) break;
        if (auto && page === 1 && post.hasMorePages && limit > 1) renderCommentsOnly();
        if (!auto && post.hasMorePages) await sleep(220);
      }
    } finally {
      if (isCurrent(post)) {
        state.bgFetchingPages = state.loadingMore = false;
        renderCommentsOnly();
        if (auto && !state.isStandalone && state.user.isLogin && post.actions.replyForm && !state.replyIframeEl) {
          mountNativeReplyIframe();
        }
      }
    }
    if (!isCurrent(post)) return;
    if (auto && post.loadAllAfterAuto && post.hasMorePages) return loadPages('all');
    if (failed) showToast(`第 ${post.nextPageToLoad} 页加载失败，可点击加载下一页重试`, 'error');
    else if (mode === 'all') showToast(`已加载全部 ${post.totalPages} 页回复`, 'success');
  }

  function switchModalDeckTab(idx) {
    state.deckSheetOpen = false;
    if (idx < 0 || idx >= state.modalDeck.length || idx === state.modalActiveIdx) {
      setDeckSheetOpen(false);
      return;
    }
    const tab = state.modalDeck[idx];
    if (!tab) return;
    openPostDetail(tab.id, tab.href, tab.title, false, false, { switchDeckIdx: idx, restoreScrollTop: tab.scrollTop });
  }

  function closeModalDeckTab(idx) {
    if (state.modalDeck.length <= 1) {
      closePostDetail();
      return;
    }
    if (idx < 0 || idx >= state.modalDeck.length) return;
    const wasActive = idx === state.modalActiveIdx;
    state.modalDeck.splice(idx, 1);
    if (!wasActive) {
      if (idx < state.modalActiveIdx) state.modalActiveIdx -= 1;
      refreshModalDeckUI();
      return;
    }
    state.deckSheetOpen = false;
    const nextIdx = Math.min(idx, state.modalDeck.length - 1);
    const nextTab = state.modalDeck[nextIdx];
    if (!nextTab) {
      closePostDetail();
      return;
    }
    openPostDetail(nextTab.id, nextTab.href, nextTab.title, false, false, { switchDeckIdx: nextIdx, restoreScrollTop: nextTab.scrollTop });
  }

  function closePostDetail(fromHistory = false) {
    if (state.isStandalone || !state.showDetail) return;
    const stepsBack = state.modalHistoryDepth || (window.history.state?.yhnModal ? 1 : 0);
    state.modalDeck = [];
    state.modalActiveIdx = -1;
    state.modalHistoryDepth = 0;
    state.deckSheetOpen = false;
    state.showDetail = false;
    resetDetailJobs();
    if (typeof closeUserCard === 'function') closeUserCard(true);
    document.getElementById('yhn-sel-copy-bar')?.remove();
    if (modalOverlay) modalOverlay.scrollTop = 0;
    renderPostDetail();
    if (!fromHistory && stepsBack > 0 && window.history.state?.yhnModal) {
      state.ignoreNextPopstate = true;
      clearTimeout(ignorePopstateTimer);
      ignorePopstateTimer = setTimeout(() => { state.ignoreNextPopstate = false; }, 400);
      window.history.go(-stepsBack);
    }
  }

  function getNativeStickyBox() {
    if (state.nativeStickyEl) return state.nativeStickyEl;
    const form = document.querySelector('form[name="f"]');
    const box = form ? (form.closest('div.sticky') || form.parentElement) : null;
    if (box) state.nativeStickyEl = box;
    return box;
  }

  function mountNativeReplyBox() {
    const mount = document.getElementById('yhn-native-reply-mount');
    const sticky = getNativeStickyBox();
    if (!mount || !sticky) return;
    if (!state.nativeReplyAnchor && sticky.parentNode) {
      const anchor = document.createComment('yhn-native-reply-anchor');
      sticky.parentNode.insertBefore(anchor, sticky);
      state.nativeReplyAnchor = anchor;
    }
    sticky.classList.add('yhn-native-mounted');
    mount.appendChild(sticky);
    syncNativeReplyTargetInputs(sticky);

    // 监听妖火官方 AJAX 回帖成功事件 yh:reply-posted（0ms 瞬间插入自己的新回复）
    bindNativeReplyPostedListener(document);
    watchNativeEmojiPopups(document, null);
  }

  function handleNativeReplyPostedEvent(ev) {
    if (!state.showDetail || ev.currentTarget !== (state.isStandalone ? document : state.replyIframeEl?.contentDocument)) return;
    const payload = ev && ev.detail && ev.detail.payload;
    const replyHtml = payload && payload.reply && payload.reply.html;
    const directPending = state.directReplyPending;
    state.directReplyPending = null;
    state.iframeSubmitted = false;
    state.replyTarget = null;
    const shouldJump = directPending ? !!directPending.jumpToNewFloor : true;

    if (replyHtml) {
      const p = state.post;
      const fragDoc = parseHtmlToDoc(replyHtml);
      const parsed = YaohuoParser.parseRepliesFromDoc(fragDoc, p.member.uid);
      if (parsed.length) {
        // 合并新回复并重建楼中楼树
        const existingFloors = new Set(p.replyList.map((r) => r.floor));
        const newItems = parsed.filter((r) => !existingFloors.has(r.floor));
        const merged = parsed.concat(p.replyList);
        YaohuoParser.buildReplyTrees(p, merged);
        p.totalReplies = Math.max(p.totalReplies + newItems.length, p.replyList.length);
        renderCommentsOnly();
        const prevIframeUrl = state.replyIframeUrl;
        updateReplyBox();
        keepNativeReplyBoxAlive(state.replyIframeUrl === prevIframeUrl);
        if (directPending) {
          restoreReplyDraftAfterDirect(directPending);
          directPending.finish({ ok: true, floor: parsed[0].floor });
        }
        const newestFloor = parsed[0].floor;
        const rewardMsg = (payload.toast || payload.message || '').replace(/<[^>]+>/g, '').trim();
        // 清理原版 #retip 避免与美化奖励胶囊重复弹出
        try {
          const nativeTip = ev.currentTarget && ev.currentTarget.getElementById && ev.currentTarget.getElementById('retip');
          if (nativeTip) nativeTip.remove();
        } catch (_) {}
        showReplyRewardToast(newestFloor, rewardMsg, payload);
        if (!directPending) {
          maybeTriggerBlessingFx(parsed[0].contentHtml || replyHtml || '', null);
          scheduleHomeDashboardRefresh();
        }
        if (shouldJump) {
          setTimeout(() => isCurrent(p) && jumpToFloor(newestFloor), 120);
        }
        return;
      }
    }
    if (directPending) {
      restoreReplyDraftAfterDirect(directPending);
      directPending.finish({ ok: true });
    }
    // 兜底：若事件中未带 reply.html（如审核中/特殊形态），依然先展示奖励提示再拉取最新第 1 页
    if (payload && (Number(payload.earnedMoney) > 0 || Number(payload.earnedExperience) > 0 || payload.message)) {
      const floorHint = payload.reply && payload.reply.floor ? payload.reply.floor : '';
      showReplyRewardToast(floorHint, (payload.message || '').replace(/<[^>]+>/g, '').trim(), payload);
    }
    schedulePostReplyRefresh();
  }

  function bindNativeReplyPostedListener(targetDoc) {
    if (!targetDoc || targetDoc.__yhnPostedEventBound) return;
    targetDoc.__yhnPostedEventBound = true;
    targetDoc.addEventListener('yh:reply-posted', handleNativeReplyPostedEvent);
  }

  function restoreNativeReplyBox() {
    const sticky = getNativeStickyBox();
    if (sticky && state.nativeReplyAnchor && state.nativeReplyAnchor.parentNode) {
      sticky.classList.remove('yhn-native-mounted');
      state.nativeReplyAnchor.parentNode.insertBefore(sticky, state.nativeReplyAnchor);
      state.nativeReplyAnchor.remove();
      state.nativeReplyAnchor = null;
    }
  }

  function scrollReplyBoxIntoFullView(smooth = true) {
    if (!modalOverlay) return;
    const box = modalOverlay.querySelector('.yhn-reply-box');
    if (!box) return;
    // 预留 84px 底部留白，完整露出「快速回复」按钮并避开底部悬浮导航 Dock
    const bottomGap = 84;
    if (state.isStandalone) {
      const rect = box.getBoundingClientRect();
      // 若回复框已经完整落在视口内，绝不重复触发滚动（消除连续抖动）
      if (rect.top >= 16 && rect.bottom <= window.innerHeight - 20) return;
      const curTop = window.scrollY || document.documentElement.scrollTop || 0;
      const targetTop = Math.max(0, curTop + rect.bottom - window.innerHeight + bottomGap);
      if (Math.abs(targetTop - curTop) <= 8) return;
      const behavior = (smooth && Math.abs(targetTop - curTop) <= 1800) ? 'smooth' : 'auto';
      window.scrollTo({ top: targetTop, behavior });
    } else {
      const overlayRect = modalOverlay.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      if (boxRect.top >= overlayRect.top + 16 && boxRect.bottom <= overlayRect.bottom - 20) return;
      const curTop = modalOverlay.scrollTop;
      const maxTop = Math.max(0, modalOverlay.scrollHeight - modalOverlay.clientHeight);
      const targetTop = Math.max(0, Math.min(maxTop, curTop + (boxRect.bottom - overlayRect.bottom) + bottomGap));
      if (Math.abs(targetTop - curTop) <= 8) return;
      const behavior = (smooth && Math.abs(targetTop - curTop) <= 1800) ? 'smooth' : 'auto';
      modalOverlay.scrollTo({ top: targetTop, behavior });
    }
  }

  let replyBoxLockRO = null;
  let replyBoxLockTimer = 0;

  function stopReplyBoxLock() {
    if (replyBoxLockRO) {
      try { replyBoxLockRO.disconnect(); } catch (_) {}
      replyBoxLockRO = null;
    }
    if (replyBoxLockTimer) {
      clearTimeout(replyBoxLockTimer);
      replyBoxLockTimer = 0;
    }
  }

  function startReplyBoxLock(post) {
    stopReplyBoxLock();
    if (!modalOverlay || !post) return;
    const scheduleRelease = () => {
      clearTimeout(replyBoxLockTimer);
      replyBoxLockTimer = setTimeout(() => {
        if (!isCurrent(post) || post._pendingScrollTarget !== 'reply') {
          stopReplyBoxLock();
          return;
        }
        if (state.bgFetchingPages) {
          scheduleRelease();
          return;
        }
        post._pendingScrollTarget = '';
        stopReplyBoxLock();
      }, 1800);
    };
    if (typeof ResizeObserver === 'function') {
      const commentBox = modalOverlay.querySelector('.yhn-comment-box');
      const replyBox = modalOverlay.querySelector('.yhn-reply-box');
      const mainWrap = modalOverlay.querySelector('.yhn-main-wrap');
      replyBoxLockRO = new ResizeObserver(() => {
        if (!isCurrent(post) || post._pendingScrollTarget !== 'reply') {
          stopReplyBoxLock();
          return;
        }
        scrollReplyBoxIntoFullView(false);
        scheduleRelease();
      });
      if (commentBox) replyBoxLockRO.observe(commentBox);
      if (replyBox) replyBoxLockRO.observe(replyBox);
      if (mainWrap) replyBoxLockRO.observe(mainWrap);
    }
    scheduleRelease();
  }

  function focusReplyEditorNow() {
    const safeFocus = (el) => {
      if (!el) return false;
      try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) {} }
      return true;
    };
    if (state.isStandalone) {
      return safeFocus(modalOverlay && modalOverlay.querySelector('#yhn-native-reply-mount .ubb-wys, #yhn-native-reply-mount textarea'));
    }
    if (state.replyIframeEl && state.replyIframeEl.contentDocument) {
      return safeFocus(state.replyIframeEl.contentDocument.querySelector('.ubb-wys, textarea'));
    }
    return false;
  }

  function scrollToAndFocusReplyBox() {
    const post = state.post;
    if (post) {
      post._userScrolled = true;
      post._pendingScrollTarget = 'reply';
      post._pendingScrollFloor = 0;
      post._pendingScrollTs = Date.now();
      post._wantReplyFocus = true;
    }
    if (!state.isStandalone && state.user.isLogin && state.post.actions.replyForm) {
      mountNativeReplyIframe();
    }
    // 后台仍在补页时直接瞬时定位，避免平滑滚动动画被异步插入的楼层和冷加载图片/编辑器打断
    scrollReplyBoxIntoFullView(!state.bgFetchingPages);
    startReplyBoxLock(post);
    setTimeout(() => {
      if (!isCurrent(post) || post._pendingScrollTarget !== 'reply') return;
      scrollReplyBoxIntoFullView(false);
      if (focusReplyEditorNow()) post._wantReplyFocus = false;
    }, 340);
  }

  function syncNativeReplyTargetInputs(sticky) {
    const form = sticky && sticky.querySelector('form[name="f"]');
    if (!form) return;
    const setHidden = (name, val) => {
      let inp = form.querySelector(`input[name="${name}"]`);
      if (val) {
        if (!inp) {
          inp = document.createElement('input');
          inp.type = 'hidden';
          inp.name = name;
          form.appendChild(inp);
        }
        inp.value = String(val);
      } else if (inp) {
        inp.remove();
      }
    };
    if (state.replyTarget) {
      setHidden('reply', state.replyTarget.floor);
      setHidden('touserid', state.replyTarget.uid || '');
    } else {
      setHidden('reply', '');
      setHidden('touserid', '');
    }
  }

  function getReplyIframeUrl() {
    const p = state.post;
    const siteid = p.siteid || '1000';
    const classid = p.classid || '0';
    if (state.replyTarget && state.replyTarget.floor > 0) {
      return `${location.origin}/bbs/Book_re.aspx?siteid=${siteid}&classid=${classid}&lpage=1&page=1&reply=${state.replyTarget.floor}&id=${p.id}&touserid=${state.replyTarget.uid || ''}&ot=0`;
    }
    return `${location.origin}/bbs/book_re.aspx?siteid=${siteid}&classid=${classid}&id=${p.id}&ot=0`;
  }

  let replyRefreshTimers = [];
  function schedulePostReplyRefresh() {
    const post = state.post;
    replyRefreshTimers.forEach((t) => clearTimeout(t));
    replyRefreshTimers = [];
    const baseMaxFloor = state.post.replyList.length ? Math.max(...state.post.replyList.map((r) => r.floor)) : 0;
    let found = false;
    [700, 1800, 3200].forEach((delay) => {
      const tid = setTimeout(async () => {
        if (found || !isCurrent(post)) return;
        const ok = await refreshLatestReplies(true, baseMaxFloor);
        if (ok && isCurrent(post)) {
          found = true;
          replyRefreshTimers.forEach((t) => clearTimeout(t));
          replyRefreshTimers = [];
        }
      }, delay);
      replyRefreshTimers.push(tid);
    });
  }

  async function refreshLatestReplies(highlightNewest = false, expectedBaseFloor = null, rewardText = '') {
    const p = state.post;
    if (!p || !p.id) return false;
    const prevMaxFloor = expectedBaseFloor !== null
      ? expectedBaseFloor
      : (p.replyList.length ? Math.max(...p.replyList.map((r) => r.floor)) : 0);
    try {
      // 直接请求动态 book_re.aspx 第 1 页（绕过 .html 静态缓存，确保立刻拿到自己刚发的回复）
      const url = p.classid
        ? `${location.origin}/bbs/book_re.aspx?action=class&siteid=${p.siteid || '1000'}&classid=${p.classid}&id=${p.id}&ot=0&page=1&_yhn_ts=${Date.now()}`
        : `${p.href || `${location.origin}/bbs-${p.id}.html`}${(p.href || '').includes('?') ? '&' : '?'}_yhn_ts=${Date.now()}`;
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return false;
      const doc = parseHtmlToDoc(await res.text());
      if (!isCurrent(p)) return false;
      const freshPage1 = YaohuoParser.parseRepliesFromDoc(doc, p.member.uid);
      if (!freshPage1.length) return false;
      const merged = freshPage1.concat(p.replyList);
      YaohuoParser.buildReplyTrees(p, merged);
      p.totalReplies = Math.max(p.totalReplies, p.replyList.length);
      const newMaxFloor = p.replyList.length ? Math.max(...p.replyList.map((r) => r.floor)) : 0;
      if (newMaxFloor > prevMaxFloor) {
        state.replyTarget = null;
        renderCommentsOnly();
        const prevIframeUrl = state.replyIframeUrl;
        updateReplyBox();
        keepNativeReplyBoxAlive(state.replyIframeUrl === prevIframeUrl);
        if (highlightNewest) {
          showReplyRewardToast(newMaxFloor, rewardText);
          setTimeout(() => isCurrent(p) && jumpToFloor(newMaxFloor), 140);
        }
        return true;
      }
    } catch (e) {}
    return false;
  }

  function getReplyIframeSkinCss(dark) {
    return `
        html {
          color-scheme: ${dark ? 'dark' : 'light'} !important;
        }
        html, body {
          margin: 0 !important;
          padding: 4px 4px !important;
          width: 100% !important;
          max-width: none !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
          background: ${dark ? '#161618' : '#ffffff'} !important;
          background-color: ${dark ? '#161618' : '#ffffff'} !important;
          box-shadow: none !important;
          border: none !important;
          color: ${dark ? '#e4e4e7' : '#111827'} !important;
          text-shadow: none !important;
          overflow: hidden !important;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Segoe UI", "Microsoft YaHei", sans-serif !important;
          -webkit-font-smoothing: auto;
          -moz-osx-font-smoothing: auto;
          text-rendering: auto;
        }
        @supports (-webkit-touch-callout: none) {
          html, body {
            -webkit-font-smoothing: antialiased;
          }
        }
        button, input, select, textarea, .ubb-wys, .select_label {
          font-family: inherit !important;
        }
        body > *:not(.viewContent):not(#emoticon-container),
        .viewContent > *:not(.sticky),
        .sticky .reply-order-slot,
        .sticky .replyother {
          display: none !important;
        }
        .viewContent,
        .sticky {
          position: relative !important;
          width: 100% !important;
          max-width: none !important;
          box-sizing: border-box !important;
          margin: 0 !important;
          padding: 0 !important;
          background: transparent !important;
          box-shadow: none !important;
          border: none !important;
          overflow: visible !important;
          color: ${dark ? '#f8fafc' : '#111827'} !important;
        }
        .sticky form {
          width: 100% !important;
          max-width: none !important;
          box-sizing: border-box !important;
        }
        .sticky form,
        .sticky form > div,
        .sticky label,
        .sticky span {
          color: ${dark ? '#f1f5f9' : '#111827'} !important;
          opacity: 1 !important;
        }
        /* 顶部「表情 + 通知楼主」撑满整行宽度，避免内部悬浮表情面板被 inline-flex 宽度挤成窄条 */
        .newselect {
          position: relative !important;
          display: flex !important;
          width: 100% !important;
          flex-wrap: nowrap !important;
          align-items: center !important;
          gap: 14px !important;
          margin: 0 0 10px 0 !important;
          padding: 0 !important;
        }
        .ulselect {
          position: relative !important;
          margin: 0 !important;
          width: 84px !important;
          height: 28px !important;
          flex-shrink: 0 !important;
          background-color: ${dark ? '#1e2530' : '#f8fafc'} !important;
          border-radius: 8px !important;
          transition: background-color 0.15s ease !important;
        }
        .ulselect:hover {
          background-color: ${dark ? '#263040' : '#f1f5f9'} !important;
        }
        .select_items {
          background-color: transparent !important;
          border: 1px solid ${dark ? '#334155' : '#cbd5e1'} !important;
          border-radius: 8px !important;
          padding-top: 28px !important;
          box-sizing: border-box !important;
        }
        .select_label {
          background-color: ${dark ? '#1e2530' : '#ffffff'} !important;
          color: ${dark ? '#f1f5f9' : '#111827'} !important;
          font-size: 13px !important;
          opacity: 1 !important;
        }
        .select_label.select_label-placeholder {
          height: 28px !important;
          line-height: 28px !important;
          padding: 0 24px 0 10px !important;
          background-color: transparent !important;
          color: ${dark ? '#f1f5f9' : '#111827'} !important;
          font-size: 13px !important;
          font-weight: 500 !important;
          opacity: 1 !important;
        }
        .select_expand,
        .select_expandLabel {
          height: 28px !important;
        }
        .select_expand::after {
          top: 50% !important;
          right: 8px !important;
          line-height: 1 !important;
          color: ${dark ? '#cbd5e1' : '#334155'} !important;
          opacity: 1 !important;
        }
        .tongzhi {
          display: inline-flex !important;
          align-items: center !important;
          flex-shrink: 0 !important;
          white-space: nowrap !important;
          margin: 0 !important;
        }
        .tongzhi .cbx {
          display: inline-flex !important;
          align-items: center !important;
          gap: 6px !important;
          white-space: nowrap !important;
          font-size: 14px !important;
          font-weight: 500 !important;
          color: ${dark ? '#f1f5f9' : '#111827'} !important;
          cursor: pointer !important;
        }
        .sticky select,
        .sticky select[name="face"] {
          height: 28px !important;
          background: ${dark ? '#1f1f23' : '#f8fafc'} !important;
          color: ${dark ? '#e4e4e7' : '#111827'} !important;
          border: 1px solid ${dark ? 'rgba(255, 255, 255, 0.10)' : '#cbd5e1'} !important;
          border-radius: 8px !important;
          padding: 0 10px !important;
          font-size: 14px !important;
          font-weight: 500 !important;
          opacity: 1 !important;
          vertical-align: middle !important;
          outline: none !important;
        }
        .sticky input[type="checkbox"] {
          accent-color: ${dark ? '#3b82f6' : '#007aff'} !important;
          width: 15px !important;
          height: 15px !important;
          vertical-align: middle !important;
          cursor: pointer !important;
        }
        /* 编辑区主卡片 */
        .sticky form > div:not(.newselect):not(.kuaisuhuifu):not(#replyActions),
        .sticky .retextarea,
        .ubb-wrap {
          margin-left: 0 !important;
          margin-right: 0 !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
          width: 100% !important;
          max-width: none !important;
          box-sizing: border-box !important;
        }
        .ubb-box.reply {
          position: relative !important;
          width: 100% !important;
          box-sizing: border-box !important;
          margin: 0 !important;
          border-radius: 12px !important;
          border: 1px solid ${dark ? 'rgba(255, 255, 255, 0.09)' : '#cbd5e1'} !important;
          background: ${dark ? '#1b1b1e' : '#ffffff'} !important;
          box-shadow: ${dark ? 'inset 0 1px 0 rgba(255, 255, 255, 0.04)' : '0 1px 2px rgba(15, 23, 42, 0.03)'} !important;
          overflow: visible !important;
          transition: border-color 0.16s ease, box-shadow 0.16s ease !important;
        }
        .ubb-box.reply:focus-within {
          border-color: ${dark ? 'rgba(59, 130, 246, 0.65)' : '#007aff'} !important;
          box-shadow: 0 0 0 3px ${dark ? 'rgba(59, 130, 246, 0.16)' : 'rgba(0, 122, 255, 0.11)'} !important;
        }
        .ubb-bar,
        .ubb-toolbar {
          background: ${dark ? '#1b1b1e' : '#f8fafc'} !important;
          border-bottom: 1px solid ${dark ? 'rgba(255, 255, 255, 0.07)' : '#e2e8f0'} !important;
          border-radius: 12px 12px 0 0 !important;
          padding: 5px 10px !important;
          gap: 2px !important;
        }
        .ubb-bar button,
        .ubb-toolbar button,
        .ubb-btn {
          color: ${dark ? '#a1a1aa' : '#1e293b'} !important;
          border-radius: 7px !important;
          opacity: 1 !important;
          transition: background 0.14s ease, color 0.14s ease !important;
        }
        .ubb-bar button:hover,
        .ubb-toolbar button:hover,
        .ubb-btn:hover {
          background: ${dark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 122, 255, 0.08)'} !important;
          color: ${dark ? '#f4f4f5' : '#007aff'} !important;
        }
        .ubb-wys,
        .sticky textarea {
          min-height: 112px !important;
          padding: 12px 14px !important;
          color: ${dark ? '#e4e4e7' : '#111827'} !important;
          background: transparent !important;
          font-size: 15px !important;
          line-height: 1.65 !important;
        }
        .ubb-wys.is-empty::before {
          left: 14px !important;
          top: 12px !important;
          right: 14px !important;
          color: ${dark ? '#71717a' : '#64748b'} !important;
          opacity: 1 !important;
        }
        .ubb-wys:empty::before,
        .sticky textarea::placeholder {
          color: ${dark ? '#71717a' : '#64748b'} !important;
          opacity: 1 !important;
        }
        /* 底部提交操作行：Apple HIG 左右对称布局（左：次要文件回帖，右：主操作快速回复） */
        #replyActions,
        .kuaisuhuifu {
          margin: 12px 0 2px 0 !important;
          padding: 0 !important;
          display: flex !important;
          flex-direction: row-reverse !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 10px !important;
        }
        .reply-submit-btn,
        .sticky input[type="submit"],
        .sticky button[type="submit"] {
          margin: 0 !important;
          height: 34px !important;
          padding: 0 20px !important;
          border-radius: 9px !important;
          border: none !important;
          background: ${dark ? '#0a84ff' : '#007aff'} !important;
          color: #ffffff !important;
          font-size: 14px !important;
          font-weight: 600 !important;
          letter-spacing: 0 !important;
          text-shadow: none !important;
          background-image: none !important;
          transform: none !important;
          cursor: pointer !important;
          box-shadow: 0 1px 3px ${dark ? 'rgba(10, 132, 255, 0.32)' : 'rgba(0, 122, 255, 0.24)'}, inset 0 1px 0 rgba(255, 255, 255, 0.16) !important;
          transition: background 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease !important;
        }
        .reply-submit-btn:hover,
        .sticky input[type="submit"]:hover,
        .sticky button[type="submit"]:hover {
          background: ${dark ? '#409cff' : '#0066d6'} !important;
          box-shadow: 0 3px 10px ${dark ? 'rgba(10, 132, 255, 0.36)' : 'rgba(0, 122, 255, 0.28)'} !important;
        }
        .reply-submit-btn:active,
        .sticky input[type="submit"]:active,
        .sticky button[type="submit"]:active {
          transform: scale(0.97) !important;
        }
        .reply-file-link,
        .sticky a[href*="book_re_addfile"] {
          display: inline-flex !important;
          align-items: center !important;
          gap: 5px !important;
          height: 34px !important;
          padding: 0 13px !important;
          border-radius: 9px !important;
          border: 1px solid ${dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.10)'} !important;
          background: ${dark ? 'rgba(255, 255, 255, 0.05)' : '#f8fafc'} !important;
          color: ${dark ? '#cbd5e1' : '#334155'} !important;
          font-size: 13px !important;
          font-weight: 500 !important;
          text-decoration: none !important;
          box-sizing: border-box !important;
          transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease !important;
        }
        .reply-file-link::before,
        .sticky a[href*="book_re_addfile"]::before {
          content: "" !important;
          width: 14px !important;
          height: 14px !important;
          flex-shrink: 0 !important;
          background: currentColor !important;
          opacity: 0.78 !important;
          -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'/%3E%3C/svg%3E") no-repeat center / contain !important;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'/%3E%3C/svg%3E") no-repeat center / contain !important;
        }
        .reply-file-link:hover,
        .sticky a[href*="book_re_addfile"]:hover {
          background: ${dark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(0, 122, 255, 0.08)'} !important;
          border-color: ${dark ? 'rgba(96, 165, 250, 0.35)' : 'rgba(0, 122, 255, 0.25)'} !important;
          color: ${dark ? '#93c5fd' : '#007aff'} !important;
          text-decoration: none !important;
        }
        /* 原版表情浮层移至屏外，由主页面顶层 Apple HIG 悬浮大视野表情工作室接管（零 iframe 裁切、不挡回复框） */
        #emoticon-container,
        .emoticon-popup,
        .ubb-pop.emoji {
          position: fixed !important;
          left: -99999px !important;
          top: 0 !important;
          width: 400px !important;
          height: 200px !important;
          opacity: 0 !important;
          overflow: hidden !important;
        }
        @keyframes yhnPopIn {
          0% { opacity: 0; transform: translateY(-6px) scale(0.985); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        /* 工具栏其余轻量浮层（上传菜单 / 链接与@输入框 / 更多菜单） */
        .ubb-pop:not(.emoji) {
          position: absolute !important;
          top: 44px !important;
          left: 0 !important;
          right: auto !important;
          bottom: auto !important;
          max-width: 100% !important;
          max-height: none !important;
          overflow: visible !important;
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
          margin: 0 !important;
          box-sizing: border-box !important;
          border-radius: 14px !important;
          background: ${dark ? 'rgba(24, 32, 42, 0.96)' : 'rgba(255, 255, 255, 0.97)'} !important;
          backdrop-filter: blur(18px) saturate(165%) !important;
          -webkit-backdrop-filter: blur(18px) saturate(165%) !important;
          border: 1px solid ${dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.09)'} !important;
          box-shadow: 0 12px 30px ${dark ? 'rgba(0, 0, 0, 0.50)' : 'rgba(15, 23, 42, 0.14)'} !important;
          animation: yhnPopIn 0.16s cubic-bezier(0.22, 1, 0.36, 1) both !important;
          z-index: 99999 !important;
        }
        .ubb-pop.pick {
          width: max-content !important;
          min-width: 156px !important;
          padding: 6px !important;
          border-radius: 13px !important;
        }
        .ubb-pop.pick a {
          color: ${dark ? '#e2e8f0' : '#1e293b'} !important;
          border-radius: 8px !important;
          font-weight: 500 !important;
        }
        .ubb-pop.pick a:hover {
          background: ${dark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(0, 122, 255, 0.08)'} !important;
          color: ${dark ? '#60a5fa' : '#007aff'} !important;
        }
        .ubb-pop.dlg {
          width: min(336px, 100%) !important;
          padding: 14px !important;
          border-radius: 14px !important;
        }
        .ubb-pop.dlg input[type="text"],
        .ubb-pop.dlg input[type="url"],
        .ubb-pop.dlg input:not([type="checkbox"]):not([type="radio"]) {
          width: 100% !important;
          box-sizing: border-box !important;
          height: 34px !important;
          padding: 0 11px !important;
          border-radius: 9px !important;
          border: 1px solid ${dark ? '#334155' : '#cbd5e1'} !important;
          background: ${dark ? '#11161d' : '#f8fafc'} !important;
          color: ${dark ? '#f8fafc' : '#111827'} !important;
          font-size: 14px !important;
          outline: none !important;
        }
        .ubb-pop.dlg input:focus {
          border-color: ${dark ? '#60a5fa' : '#007aff'} !important;
          box-shadow: 0 0 0 3px ${dark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(0, 122, 255, 0.11)'} !important;
        }
        .ubb-pop .row button {
          border-radius: 999px !important;
          padding: 6px 15px !important;
          background: ${dark ? '#253041' : '#f1f5f9'} !important;
          color: ${dark ? '#e2e8f0' : '#334155'} !important;
          font-weight: 500 !important;
        }
        .ubb-pop .row button.ok {
          background: ${dark ? '#0a84ff' : '#007aff'} !important;
          color: #ffffff !important;
        }
        .ubb-pop.ubb-more {
          left: auto !important;
          right: 0 !important;
          width: min(260px, 100%) !important;
          border-radius: 14px !important;
        }
        @media (max-width: 640px) {
          .newselect { gap: 10px !important; margin-bottom: 8px !important; }
          .ubb-bar,
          .ubb-toolbar {
            display: flex !important;
            flex-wrap: nowrap !important;
            overflow-x: auto !important;
            -webkit-overflow-scrolling: touch !important;
            scrollbar-width: none !important;
            padding: 5px 8px !important;
            gap: 4px !important;
          }
          .ubb-bar::-webkit-scrollbar,
          .ubb-toolbar::-webkit-scrollbar { display: none !important; }
          .ubb-bar button,
          .ubb-toolbar button,
          .ubb-btn {
            min-width: 34px !important;
            height: 34px !important;
            flex-shrink: 0 !important;
          }
          .ubb-wys,
          .sticky textarea {
            min-height: 92px !important;
            max-height: 34vh !important;
            padding: 10px 12px !important;
            font-size: 16px !important;
            line-height: 1.55 !important;
          }
          .ubb-wys.is-empty::before {
            left: 12px !important;
            top: 10px !important;
            right: 12px !important;
            font-size: 15px !important;
          }
          #replyActions,
          .kuaisuhuifu {
            margin: 10px 0 2px 0 !important;
            gap: 10px !important;
          }
          .reply-submit-btn,
          .sticky input[type="submit"],
          .sticky button[type="submit"] {
            height: 38px !important;
            padding: 0 22px !important;
            border-radius: 10px !important;
            font-size: 14px !important;
          }
          .reply-file-link,
          .sticky a[href*="book_re_addfile"] {
            height: 38px !important;
            padding: 0 14px !important;
            border-radius: 10px !important;
            font-size: 14px !important;
          }
        }
      `;
  }

  function styleReplyIframeDoc(iframe) {
    if (iframe !== state.replyIframeEl || !iframe.isConnected) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) return;

      const hasForm = !!doc.querySelector('form[name="f"]');
      const bodyText = doc.body.textContent || '';
      const isSuccessPage = !hasForm && (bodyText.includes('回复成功') || bodyText.includes('返回主题'));

      // 只要刚才用户手动提交过回复（无论妖火跳转到提示页还是直接重定向回 book_re.aspx），都立刻刷新最新回复！
      if (state.iframeSubmitted || isSuccessPage) {
        const needReload = isSuccessPage || (state.iframeSubmitted && !hasForm);
        const rewardHint = isSuccessPage ? bodyText.slice(0, 260) : '';
        state.iframeSubmitted = false;
        state.replyTarget = null;
        refreshLatestReplies(true, null, rewardHint);
        if (needReload) {
          iframe.classList.remove('is-ready');
          mountNativeReplyIframe(true);
          return;
        }
      }

      // 绑定妖火官方 AJAX 回帖成功事件 yh:reply-posted（0ms 直接解析 payload.reply.html 插入楼中楼）
      bindNativeReplyPostedListener(doc);

      // 兼容非 AJAX 同步表单提交跳转
      const form = doc.querySelector('form[name="f"]');
      if (form && !form.__yhnBound) {
        form.__yhnBound = true;
        form.addEventListener('submit', () => {
          state.iframeSubmitted = true;
        }, true);
      }

      // 「文件回帖」链接强制在新标签打开，避免在狭小的回复 iframe 内跳转后因非 .sticky 结构导致回复框整块消失
      doc.querySelectorAll('a[href*="book_re_addfile"], a.reply-file-link').forEach((a) => {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      });

      const dark = isDarkMode(state.config.themeMode);
      if (doc.documentElement) {
        doc.documentElement.classList.toggle('yh-theme-dark', dark);
        doc.documentElement.classList.toggle('yh-theme-light', !dark);
      }
      let styleEl = doc.getElementById('yhn-iframe-skin');
      if (!styleEl) {
        styleEl = doc.createElement('style');
        styleEl.id = 'yhn-iframe-skin';
        (doc.head || doc.documentElement).appendChild(styleEl);
      }

      styleEl.textContent = getReplyIframeSkinCss(dark);

      let lastIframeH = 0;
      const syncHeight = () => {
        const prevTop = (!state.isStandalone && modalOverlay) ? modalOverlay.scrollTop : 0;
        const bodyH = doc.body ? Math.ceil(doc.body.scrollHeight + 12) : 240;
        const sticky = doc.querySelector('.sticky');
        const stickyH = sticky ? Math.ceil(sticky.getBoundingClientRect().height + 16) : 240;
        // 仅对轻量菜单浮层预留高度（表情已由主页面顶层工作室接管，不撑动 iframe）
        let popBottom = 0;
        doc.querySelectorAll('.ubb-pop:not(.emoji)').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.height > 12 && r.width > 12) popBottom = Math.max(popBottom, Math.ceil(r.bottom + 28));
        });
        const nextH = Math.max(bodyH, stickyH, popBottom, 230);
        const grew = nextH > lastIframeH + 2;
        if (Math.abs(nextH - lastIframeH) > 2) {
          lastIframeH = nextH;
          iframe.style.height = nextH + 'px';
        }
        // 仅当 iframe 实际撑高且处于点击回复的定位窗口内，才补齐一次滚动（避免 MutationObserver 反复抖动）
        const pendingReply = !!(state.post && state.post._pendingScrollTarget === 'reply');
        if (pendingReply && grew) {
          scrollReplyBoxIntoFullView(false);
        } else if (!pendingReply && !state.isStandalone && modalOverlay && state.post && !state.post._userScrolled && prevTop <= 40) {
          modalOverlay.scrollTop = 0;
        } else if (!pendingReply && !state.isStandalone && modalOverlay && Math.abs(modalOverlay.scrollTop - prevTop) > 120) {
          modalOverlay.scrollTop = prevTop;
        }
      };
      iframe.__yhnSyncHeight = syncHeight;
      syncHeight();
      iframe.classList.add('is-ready');
      const mountBox = iframe.parentElement;
      if (mountBox) mountBox.classList.remove('is-loading');
      setTimeout(syncHeight, 250);

      if (!doc.__yhnObs) {
        doc.__yhnObs = true;
        const mo = new MutationObserver(() => requestAnimationFrame(syncHeight));
        mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
        doc.addEventListener('click', (e) => {
          if (e.target && e.target.closest && e.target.closest('.ubb-btn, .ubb-bar, .ubb-toolbar')) {
            setTimeout(syncHeight, 30);
            setTimeout(syncHeight, 140);
          }
        }, true);
        doc.addEventListener('click', () => {
          setTimeout(syncHeight, 30);
          setTimeout(syncHeight, 150);
        }, true);
        doc.addEventListener('input', () => setTimeout(syncHeight, 50), true);
      }
      watchNativeEmojiPopups(doc, iframe);
    } catch (e) {}
  }

  // ==================== 主页面顶层 Apple HIG 悬浮表情工作室 & 移动端键盘协同 ====================
  let emojiStudioEl = null;
  let emojiStudioCtx = null; // { doc, iframeEl, mode: 'ubb' | 'classic', nativeTabs, nativeItems, renderKey }
  let emojiStudioKeepOpen = false;
  let emojiStudioPickMode = 'insert'; // 'insert' | 'randomPool' | 'addQuick'
  let emojiStudioPendingQuick = null; // { ubb, thumb, label }
  let emojiStudioHintTimer = 0;
  let mobileKbBlurTimer = 0;
  let mobileKbScrollTimer = 0;
  let mobileKbInited = false;
  let mobileKbEditorFocused = false;
  let mobileKbBaseHeight = window.innerHeight || document.documentElement.clientHeight || 0;

  function isMobileViewport() {
    return (window.innerWidth || document.documentElement.clientWidth || 1024) <= 640;
  }

  function isEditableEl(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden', 'range', 'color'].includes(t);
    }
    return false;
  }

  function blurActiveEditor(doc) {
    try {
      if (doc && doc.activeElement && isEditableEl(doc.activeElement)) {
        doc.activeElement.blur();
      }
    } catch (_) {}
    try {
      if (document.activeElement && (isEditableEl(document.activeElement) || document.activeElement.tagName === 'IFRAME')) {
        document.activeElement.blur();
      }
    } catch (_) {}
    mobileKbEditorFocused = false;
    setMobileKeyboardState(false);
  }

  function setMobileKeyboardState(open) {
    if (!appRoot) return;
    const active = !!(open && isMobileViewport());
    appRoot.classList.toggle('yhn-kb-open', active);
  }

  function scrollReplyBoxForMobileKeyboard() {
    if (!isMobileViewport() || !state.showDetail || !modalOverlay) return;
    const box = modalOverlay.querySelector('.yhn-reply-box');
    if (!box) return;
    const vv = window.visualViewport;
    const viewH = vv ? vv.height : (window.innerHeight || document.documentElement.clientHeight || 640);
    const viewTop = vv ? vv.offsetTop : 0;
    const boxRect = box.getBoundingClientRect();
    const visibleBottom = viewTop + viewH;
    // 确保回复输入框与「快速回复」按钮完整露出在软键盘上方，不被键盘遮挡
    const margin = 12;
    if (boxRect.bottom > visibleBottom - margin) {
      const delta = boxRect.bottom - (visibleBottom - margin);
      if (state.isStandalone) {
        window.scrollBy({ top: delta, behavior: 'auto' });
      } else {
        modalOverlay.scrollTop += delta;
      }
    } else if (boxRect.top < viewTop + 8) {
      const delta = boxRect.top - (viewTop + 8);
      if (state.isStandalone) {
        window.scrollBy({ top: delta, behavior: 'auto' });
      } else {
        modalOverlay.scrollTop += delta;
      }
    }
  }

  function initMobileKeyboardManager() {
    if (mobileKbInited) return;
    mobileKbInited = true;
    const vv = window.visualViewport;
    if (!vv) return;
    const onVvChange = () => {
      if (!isMobileViewport()) {
        setMobileKeyboardState(false);
        return;
      }
      const winH = window.innerHeight || document.documentElement.clientHeight || 0;
      if (winH > mobileKbBaseHeight) mobileKbBaseHeight = winH;
      const baseH = Math.max(mobileKbBaseHeight, winH);
      const shrink = baseH - vv.height;
      const kbLikelyOpen = shrink > 110 || (mobileKbEditorFocused && shrink > 40);
      setMobileKeyboardState(kbLikelyOpen || mobileKbEditorFocused);
      if (kbLikelyOpen && state.showDetail && !emojiStudioCtx) {
        clearTimeout(mobileKbScrollTimer);
        mobileKbScrollTimer = setTimeout(scrollReplyBoxForMobileKeyboard, 60);
      }
    };
    vv.addEventListener('resize', onVvChange, { passive: true });
    vv.addEventListener('scroll', onVvChange, { passive: true });
  }

  function isTouchMobileEnv() {
    return isMobileViewport() || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function applyMobileSendKeyboardAttrs(doc) {
    if (!doc || !doc.querySelectorAll) return;
    try {
      doc.querySelectorAll('.ubb-wys, [contenteditable="true"], textarea[name="content"], textarea').forEach((el) => {
        if (el.getAttribute('enterkeyhint') !== 'send') {
          el.setAttribute('enterkeyhint', 'send');
        }
        try {
          if ('enterKeyHint' in el && el.enterKeyHint !== 'send') el.enterKeyHint = 'send';
        } catch (_) {}
        if (el.isContentEditable && !el.getAttribute('inputmode')) {
          el.setAttribute('inputmode', 'text');
        }
      });
    } catch (_) {}
  }

  function bindReplyDocKeyboardEvents(doc) {
    if (!doc || !doc.body || doc.__yhnMobileKbBound) return;
    doc.__yhnMobileKbBound = true;
    applyMobileSendKeyboardAttrs(doc);
    // UbbToolbar.js 会异步创建 .ubb-wys，提前在首次点击唤起软键盘之前补齐 enterkeyhint="send"
    setTimeout(() => applyMobileSendKeyboardAttrs(doc), 150);
    setTimeout(() => applyMobileSendKeyboardAttrs(doc), 550);
    setTimeout(() => applyMobileSendKeyboardAttrs(doc), 1300);
    const ensureBeforeFocus = (e) => {
      if (isEditableEl(e.target)) applyMobileSendKeyboardAttrs(doc);
    };
    doc.addEventListener('touchstart', ensureBeforeFocus, { capture: true, passive: true });
    doc.addEventListener('pointerdown', ensureBeforeFocus, { capture: true, passive: true });
    doc.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isEditableEl(e.target)) {
        const form = (e.target.closest && e.target.closest('form')) || doc.querySelector('form[name="f"]');
        const submitBtn = form && form.querySelector('input[type="submit"], button[type="submit"]');
        if (submitBtn && !submitBtn.disabled) {
          e.preventDefault();
          e.stopPropagation();
          submitBtn.click();
        }
        return;
      }
      // 移动端软键盘按下「发送」键（Enter 且非 Shift/输入法拼字中）直接提交回复
      if (isTouchMobileEnv() && e.key === 'Enter' && !e.shiftKey && !e.isComposing && isEditableEl(e.target)) {
        const form = (e.target.closest && e.target.closest('form')) || doc.querySelector('form[name="f"]');
        const submitBtn = form && form.querySelector('input[type="submit"], button[type="submit"]');
        const ta = form && form.querySelector('textarea[name="content"], textarea');
        const wys = form && form.querySelector('.ubb-wys');
        const hasContent = !!((ta && ta.value && ta.value.trim()) || (wys && (wys.textContent.trim() || wys.querySelector('img'))));
        if (submitBtn && !submitBtn.disabled && hasContent) {
          e.preventDefault();
          e.stopPropagation();
          submitBtn.click();
          return;
        }
      }
      if (e.key === 'Escape') {
        if (previewOverlay && previewOverlay.style.display !== 'none') {
          e.preventDefault();
          e.stopPropagation();
          closeImagePreview();
          return;
        }
        if (emojiStudioCtx) {
          e.preventDefault();
          e.stopPropagation();
          closeEmojiStudio(true);
          return;
        }
        if (doc !== document && isEditableEl(e.target)) {
          try { e.target.blur(); } catch (_) {}
        }
      }
    }, true);
    doc.addEventListener('focusin', (e) => {
      if (!isMobileViewport() || !isEditableEl(e.target)) return;
      applyMobileSendKeyboardAttrs(doc);
      clearTimeout(mobileKbBlurTimer);
      // 移动端点击输入框唤起软键盘时，若表情抽屉开着则自动收起，避免键盘与表情面板互相打架
      if (emojiStudioCtx) closeEmojiStudio(true);
      mobileKbEditorFocused = true;
      setMobileKeyboardState(true);
      clearTimeout(mobileKbScrollTimer);
      mobileKbScrollTimer = setTimeout(() => {
        scrollReplyBoxForMobileKeyboard();
        setTimeout(scrollReplyBoxForMobileKeyboard, 220);
      }, 110);
    }, true);
    doc.addEventListener('focusout', (e) => {
      if (!isMobileViewport() || !isEditableEl(e.target)) return;
      clearTimeout(mobileKbBlurTimer);
      mobileKbBlurTimer = setTimeout(() => {
        const active = doc.activeElement;
        if (isEditableEl(active)) return;
        mobileKbEditorFocused = false;
        const vv = window.visualViewport;
        const baseH = Math.max(mobileKbBaseHeight, window.innerHeight || 0);
        if (!vv || (baseH - vv.height) <= 110) {
          setMobileKeyboardState(false);
        }
      }, 150);
    }, true);
  }

  function ensureEmojiStudioEl() {
    if (emojiStudioEl && emojiStudioEl.isConnected) return emojiStudioEl;
    if (!appRoot) return null;
    const el = document.createElement('div');
    el.id = 'yhn-emoji-studio';
    el.className = 'yhn-emoji-studio';
    el.style.display = 'none';
    el.innerHTML = `
      <div class="yhn-es-backdrop" data-es-close="1"></div>
      <div class="yhn-es-card" role="dialog" aria-label="表情选择器">
        <div class="yhn-es-handle" aria-hidden="true"></div>
        <div class="yhn-es-head">
          <div class="yhn-es-tabs"></div>
          <div class="yhn-es-head-actions">
            <button type="button" class="yhn-es-kb-btn" data-es-keyboard="1" title="切回键盘">⌨</button>
            <button type="button" class="yhn-es-close" data-es-close="1" title="关闭 (Esc)">✕</button>
          </div>
        </div>
        <div class="yhn-es-body">
          <div class="yhn-es-grid"></div>
        </div>
        <div class="yhn-es-name-bar" style="display:none">
          <img class="yhn-es-name-thumb" src="" alt="" />
          <input type="text" class="yhn-es-name-input" maxlength="24" placeholder="输入纯文字快捷名称（如：你不是我们兄弟）" />
          <button type="button" class="yhn-qr-btn primary" data-es-name-save="1">保存</button>
          <button type="button" class="yhn-qr-btn" data-es-name-cancel="1">取消</button>
        </div>
        <div class="yhn-es-foot">
          <div class="yhn-es-foot-left">
            <span class="yhn-es-hint">点击表情直接插入</span>
            <button type="button" class="yhn-es-clear-pool" data-es-clear-pool="1" style="display:none">清空</button>
          </div>
          <div class="yhn-es-foot-right">
            <button type="button" class="yhn-es-mode-btn" data-es-mode="randomPool" title="勾选表情作为快捷回复随机表情池">${QR_ICON_SMILE}<span>随机池</span></button>
            <button type="button" class="yhn-es-mode-btn" data-es-mode="addQuick" title="挑选表情包命名后加入快捷回复">${QR_ICON_PLUS}<span>加快捷</span></button>
            <button type="button" role="switch" aria-checked="${emojiStudioKeepOpen ? 'true' : 'false'}" class="yhn-es-keep ${emojiStudioKeepOpen ? 'is-on' : ''}" data-es-keep="1">
              <span class="yhn-es-switch" aria-hidden="true"></span>
              <span>连续</span>
            </button>
          </div>
        </div>
      </div>
    `;
    // 阻断事件冒泡到 document，防止主文档挂载模式下触发 UbbToolbar.js(mousedown) / BookView/Emoji.js(click) 的外部点击自动关闭逻辑
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.yhn-es-card')) e.stopPropagation();
    });
    el.addEventListener('mousedown', (e) => {
      if (e.target.closest('.yhn-es-card')) {
        e.stopPropagation();
        if (!e.target.closest('input, textarea')) e.preventDefault();
      }
    });
    const savePendingQuickEmoji = () => {
      if (!emojiStudioPendingQuick) return;
      const inp = el.querySelector('.yhn-es-name-input');
      const label = (inp ? inp.value : '').trim().slice(0, 24);
      if (!label) {
        showToast('请输入纯文字名称', 'error');
        if (inp) inp.focus();
        return;
      }
      const newItem = normalizeQuickReplyItem({
        text: label,
        ubb: emojiStudioPendingQuick.ubb,
        thumb: emojiStudioPendingQuick.thumb
      });
      if (!newItem) return;
      if (state.quickReplies.some((q) => quickReplySig(q) === quickReplySig(newItem))) {
        showToast('快捷回复里已经有这个表情了', 'info');
      } else {
        state.quickReplies.push(newItem);
        saveQuickReplies(state.quickReplies);
        updateQuickReplySlot();
        showToast(`已添加到快捷回复：「${label}」`, 'success');
      }
      emojiStudioPendingQuick = null;
      const nameBar = el.querySelector('.yhn-es-name-bar');
      if (nameBar) nameBar.style.display = 'none';
      if (emojiStudioCtx) syncEmojiStudioFromDoc(emojiStudioCtx.doc, emojiStudioCtx.iframeEl);
    };
    el.addEventListener('keydown', (e) => {
      if (e.target && e.target.classList.contains('yhn-es-name-input')) {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          savePendingQuickEmoji();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          emojiStudioPendingQuick = null;
          const nameBar = el.querySelector('.yhn-es-name-bar');
          if (nameBar) nameBar.style.display = 'none';
        }
      }
    });
    el.addEventListener('click', (e) => {
      if (e.target.closest('.yhn-es-card')) e.stopPropagation();
      if (e.target.closest('[data-es-name-save]')) {
        savePendingQuickEmoji();
        return;
      }
      if (e.target.closest('[data-es-name-cancel]')) {
        emojiStudioPendingQuick = null;
        const nameBar = el.querySelector('.yhn-es-name-bar');
        if (nameBar) nameBar.style.display = 'none';
        return;
      }
      if (e.target.closest('[data-es-clear-pool]')) {
        state.randomEmojiPool = [];
        saveRandomEmojiPool(state.randomEmojiPool);
        updateQuickReplySlot();
        el.querySelectorAll('.yhn-es-item.is-picked').forEach((it) => {
          it.classList.remove('is-picked');
          const bd = it.querySelector('.yhn-es-picked-badge');
          if (bd) bd.remove();
        });
        updateEmojiStudioModeUi(el);
        showToast('已清空随机表情池', 'info');
        return;
      }
      const modeBtn = e.target.closest('[data-es-mode]');
      if (modeBtn) {
        const nextMode = modeBtn.dataset.esMode;
        emojiStudioPickMode = emojiStudioPickMode === nextMode ? 'insert' : nextMode;
        emojiStudioPendingQuick = null;
        const nameBar = el.querySelector('.yhn-es-name-bar');
        if (nameBar) nameBar.style.display = 'none';
        if (emojiStudioCtx) syncEmojiStudioFromDoc(emojiStudioCtx.doc, emojiStudioCtx.iframeEl);
        return;
      }
      if (e.target.closest('[data-es-keyboard]')) {
        const targetDoc = emojiStudioCtx && emojiStudioCtx.doc;
        closeEmojiStudio(true);
        if (targetDoc) {
          setTimeout(() => {
            const ed = targetDoc.querySelector('.ubb-wys, textarea');
            if (ed) {
              try { ed.focus(); } catch (_) {}
            }
          }, 30);
        }
        return;
      }
      if (e.target.closest('[data-es-close]')) {
        closeEmojiStudio(true);
        return;
      }
      const keepBtn = e.target.closest('[data-es-keep]');
      if (keepBtn) {
        emojiStudioKeepOpen = !emojiStudioKeepOpen;
        keepBtn.classList.toggle('is-on', emojiStudioKeepOpen);
        keepBtn.setAttribute('aria-checked', emojiStudioKeepOpen ? 'true' : 'false');
        const hintEl = el.querySelector('.yhn-es-hint');
        if (hintEl && emojiStudioCtx && emojiStudioCtx.mode === 'ubb') {
          hintEl.textContent = emojiStudioKeepOpen ? '连续插入已开启，点击表情不会关闭' : '点击表情直接插入';
        }
        return;
      }
      const tabBtn = e.target.closest('[data-es-tab]');
      if (tabBtn && emojiStudioCtx) {
        const idx = Number(tabBtn.dataset.esTab);
        const { doc, iframeEl, nativeTabs } = emojiStudioCtx;
        const nativeTab = nativeTabs[idx];
        if (nativeTab) {
          try { nativeTab.click(); } catch (_) {}
          syncEmojiStudioFromDoc(doc, iframeEl);
          setTimeout(() => emojiStudioCtx && syncEmojiStudioFromDoc(doc, iframeEl), 40);
          setTimeout(() => emojiStudioCtx && syncEmojiStudioFromDoc(doc, iframeEl), 180);
          setTimeout(() => emojiStudioCtx && syncEmojiStudioFromDoc(doc, iframeEl), 450);
        }
        return;
      }
      const itemBtn = e.target.closest('[data-es-item]');
      if (itemBtn && emojiStudioCtx) {
        const idx = Number(itemBtn.dataset.esItem);
        const { doc, iframeEl, mode, nativeItems } = emojiStudioCtx;
        const nativeItem = nativeItems[idx];

        if (emojiStudioPickMode === 'randomPool') {
          const entry = extractNativeEmojiEntry(nativeItem, mode);
          if (entry) {
            const added = toggleRandomEmojiPoolItem(entry);
            // 原地局部更新选中态与角标，绝不重写整个 gridEl 导致闪烁和滚动条跳动
            itemBtn.classList.toggle('is-picked', added);
            const oldBadge = itemBtn.querySelector('.yhn-es-picked-badge');
            if (added && !oldBadge) {
              itemBtn.insertAdjacentHTML('beforeend', `<span class="yhn-es-picked-badge">${QR_ICON_CHECK}</span>`);
            } else if (!added && oldBadge) {
              oldBadge.remove();
            }
            updateEmojiStudioModeUi(el);
          }
          return;
        }
        if (emojiStudioPickMode === 'addQuick') {
          const entry = extractNativeEmojiEntry(nativeItem, mode);
          if (entry) {
            emojiStudioPendingQuick = entry;
            const nameBar = el.querySelector('.yhn-es-name-bar');
            const thumbEl = el.querySelector('.yhn-es-name-thumb');
            const inpEl = el.querySelector('.yhn-es-name-input');
            if (nameBar && thumbEl && inpEl) {
              thumbEl.src = entry.thumb;
              inpEl.value = entry.label || '';
              nameBar.style.display = 'flex';
              setTimeout(() => { inpEl.focus(); inpEl.select(); }, 20);
            }
          }
          return;
        }

        const keepOpen = mode === 'ubb' && emojiStudioKeepOpen;
        if (nativeItem) {
          if (mode === 'classic') {
            // BookView/Emoji.js 把点击监听器绑在 td.emoji-grid-cell 内部全覆盖透明 div 上
            const hitDiv = nativeItem.querySelector('div') || nativeItem;
            try { hitDiv.click(); } catch (_) {}
          } else {
            // UbbToolbar.js 把点击监听器直接绑在 img[data-u] 上，触发后会同步调用 Q() 关闭 .ubb-pop.emoji 并调用 e.focus()
            const imgEl = nativeItem.tagName === 'IMG' ? nativeItem : (nativeItem.querySelector('img') || nativeItem);
            try { imgEl.click(); } catch (_) {}
            if (isMobileViewport()) {
              // 移动端插入表情后立刻 blur，阻止 UbbToolbar.js 内部的 e.focus() 把软键盘顶出来遮住表情面板或发送按钮
              blurActiveEditor(doc);
              requestAnimationFrame(() => blurActiveEditor(doc));
            }
            if (keepOpen && doc && doc.body) {
              // 必须在当前同步栈立刻恢复 .show，赶在下一帧 MutationObserver 触发关闭之前保活
              const pop = doc.querySelector('.ubb-pop.emoji');
              if (pop) pop.classList.add('show');
              const btn = doc.querySelector('.ubb-btn[data-k="emoji"]');
              if (btn) btn.classList.add('on');
            }
          }
        }
        if (keepOpen) {
          const hintEl = el.querySelector('.yhn-es-hint');
          if (hintEl) {
            hintEl.textContent = '已插入 ✓ 可继续点击';
            hintEl.classList.add('is-flash');
            clearTimeout(emojiStudioHintTimer);
            emojiStudioHintTimer = setTimeout(() => {
              if (hintEl.isConnected) {
                hintEl.classList.remove('is-flash');
                hintEl.textContent = emojiStudioKeepOpen ? '连续插入已开启，点击表情不会关闭' : '点击表情直接插入';
              }
            }, 900);
          }
          setTimeout(() => {
            if (!doc || !doc.body || !emojiStudioCtx) return;
            syncEmojiStudioFromDoc(doc, iframeEl);
          }, 30);
        } else {
          closeEmojiStudio(true);
        }
      }
    });
    appRoot.appendChild(el);
    emojiStudioEl = el;
    return el;
  }

  function closeEmojiStudio(alsoCloseNative = true) {
    if (alsoCloseNative && emojiStudioCtx && emojiStudioCtx.doc) {
      try {
        const doc = emojiStudioCtx.doc;
        doc.querySelectorAll('.ubb-pop.emoji.show').forEach((p) => p.classList.remove('show'));
        doc.querySelectorAll('.ubb-btn.on').forEach((b) => b.classList.remove('on'));
        const opener = doc.querySelector('#emotion-opener');
        if (opener && opener.checked) opener.checked = false;
        const faceSel = doc.querySelector('#faceselect');
        if (faceSel) {
          faceSel.classList.remove('emoji-panel-open');
          faceSel.classList.add('emoji-panel-closed');
        }
        const emo = doc.querySelector('#emoticon-container, .emoticon-popup');
        if (emo) emo.style.display = 'none';
      } catch (_) {}
    }
    emojiStudioCtx = null;
    emojiStudioPickMode = 'insert';
    emojiStudioPendingQuick = null;
    if (emojiStudioEl) {
      const nameBar = emojiStudioEl.querySelector('.yhn-es-name-bar');
      if (nameBar) nameBar.style.display = 'none';
      emojiStudioEl.classList.remove('is-open');
      emojiStudioEl.style.display = 'none';
    }
  }

  function positionEmojiStudioCard(card) {
    if (!card) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    const vh = window.innerHeight || document.documentElement.clientHeight || 768;
    if (vw <= 640) {
      card.style.left = '';
      card.style.top = '';
      card.style.bottom = '';
      return;
    }
    const cardW = Math.min(580, vw - 32);
    const cardH = Math.min(400, vh - 40);
    const box = (modalOverlay && modalOverlay.querySelector('.yhn-reply-box')) || document.querySelector('.yhn-native-mounted .ubb-box.reply') || document.querySelector('.yhn-native-mounted');
    const rect = box ? box.getBoundingClientRect() : null;
    const boxVisible = !!(rect && rect.width > 40 && rect.bottom > 40 && rect.top < vh - 20);
    // 若回复框不在当前视口内（如在主帖下方或独立设置弹窗中打开表情面板），直接优雅居中弹出
    if (!boxVisible || state.qrEditorOpen) {
      card.style.left = `${Math.round((vw - cardW) / 2)}px`;
      card.style.bottom = `${Math.max(16, Math.round((vh - cardH) / 2))}px`;
      card.style.top = 'auto';
      return;
    }
    let left = Math.max(16, Math.min(vw - cardW - 16, rect.left));
    // 优先在回复框上方弹出（绝不遮挡输入框和「快速回复」按钮）；若上方空间不足则优雅居中偏上
    let bottom = vh - rect.top + 12;
    if (vh - bottom - cardH < 16) {
      bottom = Math.max(16, Math.round((vh - cardH) / 2));
    }
    card.style.left = `${Math.round(left)}px`;
    card.style.bottom = `${Math.round(bottom)}px`;
    card.style.top = 'auto';
  }

  function updateEmojiStudioModeUi(studio) {
    if (!studio) return;
    const poolCount = state.randomEmojiPool.length;
    const clearPoolBtn = studio.querySelector('.yhn-es-clear-pool');
    const hintEl = studio.querySelector('.yhn-es-hint');
    const keepWrap = studio.querySelector('.yhn-es-keep');
    const nextClearDisp = (emojiStudioPickMode === 'randomPool' && poolCount > 0) ? 'inline-flex' : 'none';
    if (clearPoolBtn && clearPoolBtn.style.display !== nextClearDisp) clearPoolBtn.style.display = nextClearDisp;
    studio.querySelectorAll('.yhn-es-mode-btn').forEach((b) => {
      const m = b.dataset.esMode;
      b.classList.toggle('is-active', emojiStudioPickMode === m);
      if (m === 'randomPool') {
        const sp = b.querySelector('span');
        const nextTxt = poolCount ? `随机池(${poolCount})` : '随机池';
        if (sp && sp.textContent !== nextTxt) sp.textContent = nextTxt;
      }
    });
    if (hintEl && !hintEl.classList.contains('is-flash')) {
      let nextHint = emojiStudioKeepOpen ? '连续插入已开启，点击表情不会关闭' : '点击表情直接插入';
      if (emojiStudioPickMode === 'randomPool') {
        nextHint = poolCount ? `已勾选 ${poolCount} 个随机表情` : '点击表情勾选进随机池';
      } else if (emojiStudioPickMode === 'addQuick') {
        nextHint = '点选表情并命名，变为纯文字快捷回复';
      }
      if (hintEl.textContent !== nextHint) hintEl.textContent = nextHint;
    }
    if (keepWrap) {
      const nextKeepDisp = emojiStudioPickMode === 'insert' ? '' : 'none';
      if (keepWrap.style.display !== nextKeepDisp) keepWrap.style.display = nextKeepDisp;
    }
  }

  function syncEmojiStudioFromDoc(doc, iframeEl) {
    if (!doc || !doc.body || !state.showDetail) return;
    const ubbPop = doc.querySelector('.ubb-pop.emoji.show');
    const emoBox = doc.querySelector('#emoticon-container, .emoticon-popup');
    const emoVisible = !!(emoBox && emoBox.querySelector('img') && getComputedStyle(emoBox).display !== 'none');

    if (!ubbPop && !emoVisible) {
      if (emojiStudioCtx && emojiStudioCtx.doc === doc) closeEmojiStudio(false);
      return;
    }

    const studio = ensureEmojiStudioEl();
    if (!studio) return;
    const card = studio.querySelector('.yhn-es-card');
    const tabsEl = studio.querySelector('.yhn-es-tabs');
    const gridEl = studio.querySelector('.yhn-es-grid');
    const hintEl = studio.querySelector('.yhn-es-hint');
    const keepWrap = studio.querySelector('.yhn-es-keep');

    const mode = ubbPop ? 'ubb' : 'classic';
    let nativeTabs = [];
    let nativeItems = [];
    let activeTabIdx = -1;
    let emptyText = '加载中...';

    if (mode === 'ubb') {
      nativeTabs = Array.from(ubbPop.querySelectorAll('.ubb-emoji-tab'));
      activeTabIdx = nativeTabs.findIndex((t) => t.classList.contains('on'));
      // 仅读取当前未隐藏的 .ubb-emoji-pane，避免把 hidden 面板里的「最近」混入其它分类
      const activePane = ubbPop.querySelector('.ubb-emoji-pane:not([hidden])') || ubbPop.querySelector('.ubb-emoji-body') || ubbPop;
      const paneImgs = Array.from(activePane.querySelectorAll('img'));
      // UbbToolbar.js 用 IntersectionObserver 懒加载，首屏外的 img 只有在触发 _start() 后才会写入 src 和 dataset.u（且支持多源自动容错）
      paneImgs.forEach((img) => {
        if (typeof img._start === 'function' && !img.getAttribute('src') && !img.dataset.u) {
          try { img._start(); } catch (_) {}
        }
      });
      nativeItems = paneImgs.filter((img) => img.style.display !== 'none');
      if (!nativeItems.length) {
        const paneTxt = (activePane.textContent || '').trim();
        emptyText = paneTxt || (activeTabIdx === 0 ? '暂无最近使用的表情' : '表情加载中...');
      }
      if (hintEl && !hintEl.classList.contains('is-flash')) {
        hintEl.textContent = emojiStudioKeepOpen ? '连续插入已开启，点击表情不会关闭' : '点击表情直接插入';
      }
      if (keepWrap) {
        keepWrap.classList.remove('is-hidden');
        keepWrap.classList.toggle('is-on', emojiStudioKeepOpen);
        keepWrap.setAttribute('aria-checked', emojiStudioKeepOpen ? 'true' : 'false');
      }
    } else {
      const seen = new Set();
      Array.from(emoBox.querySelectorAll('td.emoji-grid-cell')).forEach((td) => {
        if (td.querySelector('img') && !seen.has(td)) {
          seen.add(td);
          nativeItems.push(td);
        }
      });
      if (!nativeItems.length) {
        Array.from(emoBox.querySelectorAll('img')).forEach((img) => {
          const holder = img.closest('td, a, button, li') || img;
          if (!seen.has(holder)) {
            seen.add(holder);
            nativeItems.push(holder);
          }
        });
      }
      if (hintEl) hintEl.textContent = '点击选择本条回复的经典表情';
      if (keepWrap) keepWrap.classList.add('is-hidden');
    }

    const getNativeImgUrl = (img) => {
      if (!img) return '';
      const attrSrc = (img.getAttribute('src') || '').trim();
      const lazySrc = (img.dataset?.src || img.dataset?.u || img.getAttribute('data-original') || '').trim();
      if (attrSrc && !attrSrc.startsWith('data:image/')) return attrSrc;
      if (lazySrc) return lazySrc;
      return attrSrc || img.currentSrc || '';
    };
    const itemSig = nativeItems.map((item) => {
      const img = item.tagName === 'IMG' ? item : item.querySelector('img');
      return getNativeImgUrl(img);
    }).join('|');
    // renderKey 不再包含 poolSig：勾选随机池走原地局部 DOM 更新，绝不整块重写网格造成闪烁跳动
    const renderKey = `${mode}#${activeTabIdx}#${emojiStudioPickMode}#${itemSig}#${emptyText}`;
    const needRender = !emojiStudioCtx || emojiStudioCtx.doc !== doc || emojiStudioCtx.renderKey !== renderKey;

    if (needRender) {
      updateEmojiStudioModeUi(studio);

      if (mode === 'ubb') {
        tabsEl.innerHTML = nativeTabs.map((t, i) => `
          <button type="button" class="yhn-es-tab ${t.classList.contains('on') ? 'is-active' : ''}" data-es-tab="${i}">${escHtml((t.textContent || '').trim())}</button>
        `).join('');
        gridEl.className = 'yhn-es-grid is-sticker';
      } else {
        tabsEl.innerHTML = '<span class="yhn-es-title">经典表情</span>';
        gridEl.className = 'yhn-es-grid is-classic';
      }

      if (nativeItems.length) {
        const pickedSet = emojiStudioPickMode === 'randomPool'
          ? new Set(state.randomEmojiPool.map((x) => String(x.ubb || '').trim().toLowerCase()))
          : null;
        const cacheCodes = [];
        gridEl.innerHTML = nativeItems.map((item, i) => {
          const img = item.tagName === 'IMG' ? item : item.querySelector('img');
          if (!img) return '';
          const src = getNativeImgUrl(img);
          const alt = (item.querySelector('div')?.getAttribute('title')) || img.getAttribute('alt') || img.getAttribute('title') || '';
          const entry = extractNativeEmojiEntry(item, mode);
          if (entry && entry.ubb && cacheCodes.length < 80) cacheCodes.push(entry.ubb);
          const picked = !!(pickedSet && entry && pickedSet.has(String(entry.ubb || '').trim().toLowerCase()));
          return `<button type="button" class="yhn-es-item ${picked ? 'is-picked' : ''}" data-es-item="${i}" title="${escHtml(alt)}"><img src="${escHtml(src)}" alt="${escHtml(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${picked ? `<span class="yhn-es-picked-badge">${QR_ICON_CHECK}</span>` : ''}</button>`;
        }).join('');
        if (cacheCodes.length) {
          try { localStorage.setItem(STORAGE_KEYS.NATIVE_EMOJI_CACHE, JSON.stringify(cacheCodes)); } catch (_) {}
        }
      } else {
        gridEl.innerHTML = `<div class="yhn-es-empty">${escHtml(emptyText)}</div>`;
      }
    }

    const wasOpen = studio.style.display === 'block' && studio.classList.contains('is-open');
    emojiStudioCtx = { doc, iframeEl, mode, nativeTabs, nativeItems, renderKey };
    if (!wasOpen && isMobileViewport()) {
      // 移动端弹出表情抽屉前先收起软键盘，避免键盘与底部表情抽屉重叠挤压
      blurActiveEditor(doc);
    }
    studio.style.display = 'block';
    if (!wasOpen) {
      positionEmojiStudioCard(card);
      requestAnimationFrame(() => studio.classList.add('is-open'));
    }
  }

  function watchNativeEmojiPopups(doc, iframeEl) {
    if (!doc || !doc.body || doc.__yhnEmojiStudioWatched) return;
    doc.__yhnEmojiStudioWatched = true;
    initMobileKeyboardManager();
    bindReplyDocKeyboardEvents(doc);
    let rafId = 0;
    const triggerSync = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncEmojiStudioFromDoc(doc, iframeEl);
      });
    };
    const isIgnoredMutationTarget = (node) => {
      const el = node && (node.nodeType === 1 ? node : node.parentElement);
      if (!el || !el.closest) return false;
      return !!el.closest('#yhn-emoji-studio, #yhn-qr-sheet, #yhn-steal-sheet, #yhn-qr-slot, #yhn-qr-post-slot, .yhn-qr-hover-pop, .yhn-toast');
    };
    const obs = new MutationObserver((records) => {
      if (records.every((r) => isIgnoredMutationTarget(r.target))) return;
      triggerSync();
    });
    obs.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'src'] });
    doc.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('#yhn-emoji-studio')) return;
      setTimeout(triggerSync, 35);
    }, true);
  }

  function buildReplyIframeSrcdoc(parts) {
    if (!parts || !parts.stickyHtml) return '';
    const dark = isDarkMode(state.config.themeMode);
    return `<!DOCTYPE html>
<html class="${dark ? 'yh-theme-dark' : 'yh-theme-light'}">
<head>
<meta charset="utf-8">
<base href="${escHtml(parts.baseHref || location.origin + '/')}">
${parts.linksHtml || ''}
<style id="yhn-iframe-skin">${getReplyIframeSkinCss(dark)}</style>
</head>
<body>
<div class="viewContent">${parts.stickyHtml}</div>
${parts.scriptsHtml || ''}
</body>
</html>`;
  }

  function mountNativeReplyIframe(forceReload = false) {
    const mount = document.getElementById('yhn-native-reply-mount');
    if (!mount) return;
    const url = getReplyIframeUrl();
    const srcdocParts = !forceReload && state.post.actions.replyForm && state.post.actions.replyForm.srcdocParts;
    if (!forceReload && state.replyIframeEl && state.replyIframeEl.parentNode === mount &&
      (state.replyIframeEl.dataset.yhnSrcdoc === '1' || state.replyIframeUrl === url)) {
      if (state.replyIframeEl.dataset.yhnSrcdoc === '1') {
        try {
          const sticky = state.replyIframeEl.contentDocument?.querySelector('.sticky');
          if (sticky) syncNativeReplyTargetInputs(sticky);
        } catch (_) {}
      }
      return;
    }
    if (forceReload || !state.replyIframeEl || (state.replyIframeEl.dataset.yhnSrcdoc !== '1' && state.replyIframeUrl !== url)) {
      if (forceReload) state.iframeSubmitted = false;
      const iframe = document.createElement('iframe');
      iframe.className = 'yhn-reply-iframe';
      const finishReady = () => {
        iframe.classList.add('is-ready');
        if (mount.isConnected) mount.classList.remove('is-loading');
      };
      iframe.onload = () => {
        styleReplyIframeDoc(iframe);
        if (iframe.dataset.yhnSrcdoc === '1') {
          try {
            const sticky = iframe.contentDocument?.querySelector('.sticky');
            if (sticky) syncNativeReplyTargetInputs(sticky);
          } catch (_) {}
        }
        if (state.post && state.post._pendingQuickFill) {
          const pendingFill = state.post._pendingQuickFill;
          state.post._pendingQuickFill = '';
          setTimeout(() => fillQuickReplyIntoEditor(pendingFill), 60);
        }
        if (state.post && state.post._pendingEmojiMode) {
          const pendingMode = state.post._pendingEmojiMode;
          state.post._pendingEmojiMode = '';
          setTimeout(() => openNativeEmojiPickerForMode(pendingMode), 90);
        }
        if (state.post && state.post._wantReplyFocus) {
          setTimeout(() => {
            if (state.post && state.post._wantReplyFocus && focusReplyEditorNow()) {
              state.post._wantReplyFocus = false;
            }
          }, 40);
        }
      };
      iframe.onerror = finishReady;
      if (srcdocParts) {
        iframe.dataset.yhnSrcdoc = '1';
        iframe.srcdoc = buildReplyIframeSrcdoc(srcdocParts);
      } else {
        iframe.src = forceReload ? `${url}${url.includes('?') ? '&' : '?'}_yhn_r=${Date.now()}` : url;
      }
      state.replyIframeEl = iframe;
      state.replyIframeUrl = url;

      // 抢在 onload 前：只要 iframe 内回复表单 DOM 一出现，立刻注入样式并显示
      let earlyChecks = 0;
      const tryEarlyStyle = () => {
        if (iframe !== state.replyIframeEl || !iframe.isConnected || iframe.classList.contains('is-ready')) return;
        earlyChecks += 1;
        try {
          const doc = iframe.contentDocument;
          if (doc && (iframe.dataset.yhnSrcdoc === '1' || (doc.location && doc.location.href !== 'about:blank')) && doc.querySelector('form[name="f"]')) {
            styleReplyIframeDoc(iframe);
            if (iframe.dataset.yhnSrcdoc === '1') {
              const sticky = doc.querySelector('.sticky');
              if (sticky) syncNativeReplyTargetInputs(sticky);
            }
            return;
          }
        } catch (_) {}
        if (earlyChecks < 90) setTimeout(tryEarlyStyle, 20);
      };
      setTimeout(tryEarlyStyle, 16);
    } else {
      styleReplyIframeDoc(state.replyIframeEl);
    }
    mount.innerHTML = '';
    if (!state.replyIframeEl.classList.contains('is-ready')) mount.classList.add('is-loading');
    mount.appendChild(state.replyIframeEl);
  }

  function jumpToFloor(floorVal, relationPanel = null) {
    const list = state.post.replyList;
    if (!list.length) return showToast('暂无回复可跳转', 'warning');
    let target = Number(floorVal);
    if (!target || isNaN(target)) target = list[list.length - 1].floor;
    stopReplyBoxLock();
    if (state.post) {
      state.post._userScrolled = true;
      state.post._pendingScrollTarget = '';
      state.post._pendingScrollFloor = target;
      state.post._pendingScrollTs = Date.now();
    }
    let el = modalOverlay.querySelector(`.yhn-floor-${target}`);
    if (!el) {
      let needReRender = false;
      // 1. 若目标楼层被折叠进派币「吃肉」卡片（如 +30 / 吃肉 / 谢谢），自动展开吃肉卡
      if (state.eatMeatItems && state.eatMeatItems.some((item) => Number(item.floor) === target)) {
        if (!state.eatMeatExpanded) {
          state.eatMeatExpanded = true;
          needReRender = true;
        }
      }
      // 2. 若目标楼层被折叠进相同/复读回复聚合组（如多条 +30 / 谢谢分享），自动展开对应复读组
      const dupSources = Array.isArray(displayedRoots) && displayedRoots.length ? displayedRoots : list;
      const walkDup = (nodes) => {
        if (!Array.isArray(nodes)) return false;
        for (const item of nodes) {
          if (item._dupGroupKey && Array.isArray(item._dupItems) && item._dupItems.some((d) => Number(d.floor) === target)) {
            if (!state.expandedDupGroups.has(item._dupGroupKey)) {
              state.expandedDupGroups.add(item._dupGroupKey);
              needReRender = true;
            }
            return true;
          }
          if (item.children && item.children.length && walkDup(item.children)) return true;
        }
        return false;
      };
      walkDup(dupSources);
      // 3. 若当前处于「只看楼主 / 只看TA」筛选态导致目标楼层被隐藏，自动解除筛选
      if (state.commentFilter && list.some((r) => Number(r.floor) === target)) {
        state.commentFilter = null;
        needReRender = true;
      }
      // 4. 若目标楼层的祖先楼层处于手动折叠态，一并展开
      if (state.collapsedFloors.size && state.post && state.post.byFloor) {
        let cur = state.post.byFloor.get(target);
        const guard = new Set();
        while (cur && cur.replyFloor > 0 && !guard.has(cur.replyFloor)) {
          guard.add(cur.replyFloor);
          if (state.collapsedFloors.has(cur.replyFloor)) {
            state.collapsedFloors.delete(cur.replyFloor);
            needReRender = true;
          }
          cur = state.post.byFloor.get(cur.replyFloor);
        }
      }
      if (needReRender) {
        renderCommentsOnly();
        el = modalOverlay.querySelector(`.yhn-floor-${target}`);
      }
    }
    if (!el) return showToast(`未在已加载回复中找到 #${target} 楼`, 'warning');
    let anchor = el;
    if (relationPanel && getComputedStyle(relationPanel).position === 'fixed') {
      updateRelationPanel();
      // 父楼包含整棵回复树，居中楼头才能看到目标正文。
      anchor = el.querySelector('.yhn-author') || el;
    }
    anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('yhn-ding');
    setTimeout(() => el.classList.remove('yhn-ding'), 2000);
  }

  let progressRailRaf = 0;
  function progressRailEligible() {
    const p = state.post;
    return !!(p && !p.unavailableNotice && !state.detailLoading && p.replyList && p.replyList.length >= 20);
  }

  function renderProgressRailHtml() {
    if (!progressRailEligible()) return '';
    const list = state.post.replyList;
    const firstFloor = list[0] && list[0].floor ? list[0].floor : 1;
    const hasReply = !!(state.user.isLogin && state.post && state.post.actions && state.post.actions.replyForm);
    return `
      <div class="yhn-progress-rail" title="悬停预览楼层，拖动或点击精准定位">
        <div class="yhn-pr-popover" aria-hidden="true"></div>
        <div class="yhn-jump-pop" aria-hidden="true">
          <div class="yhn-jump-pop-row">
            <input type="text" inputmode="numeric" class="yhn-jump-input" placeholder="输入楼层号" />
            <button type="button" class="yhn-jump-go" data-jump-input="1">跳转</button>
          </div>
          ${hasReply ? `<button type="button" class="yhn-jump-quick" data-jump-reply="1">直达底部回复</button>` : ''}
        </div>
        <div class="yhn-pr-count" data-toggle-jump-pop="1" title="点击输入楼层号或直达回复区">1 / ${list.length}</div>
        <div class="yhn-pr-track" data-progress-track="1">
          <div class="yhn-pr-fill"></div>
          <div class="yhn-pr-thumb"></div>
        </div>
        <div class="yhn-pr-floor">#${firstFloor}</div>
      </div>
    `;
  }

  function closeJumpPopover() {
    const pop = modalOverlay && modalOverlay.querySelector('.yhn-jump-pop.is-open');
    if (!pop) return false;
    pop.classList.remove('is-open');
    pop.setAttribute('aria-hidden', 'true');
    return true;
  }

  function toggleJumpPopover() {
    if (!modalOverlay) return;
    const pop = modalOverlay.querySelector('.yhn-jump-pop');
    if (!pop) return;
    const willOpen = !pop.classList.contains('is-open');
    hideProgressPopover();
    pop.classList.toggle('is-open', willOpen);
    pop.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
    if (willOpen) {
      const inp = pop.querySelector('.yhn-jump-input');
      if (inp) {
        setTimeout(() => {
          try { inp.focus({ preventScroll: true }); inp.select(); } catch (_) { inp.focus(); }
        }, 20);
      }
    }
  }

  function renderMobileProgressLineHtml() {
    if (!progressRailEligible()) return '';
    return `<div class="yhn-mb-progress-line" aria-hidden="true"><div class="yhn-mb-progress-fill"></div></div>`;
  }

  function renderMobileProgressPillHtml() {
    if (!progressRailEligible()) return '';
    const total = state.post.replyList.length;
    return `<div class="yhn-side-btn yhn-mb-progress-pill" data-open-mb-scrubber="1" title="点击快速定位楼层">1 / ${total}</div>`;
  }

  function renderMobileScrubberHtml() {
    if (!progressRailEligible()) return '';
    const list = state.post.replyList;
    const total = list.length;
    const firstFloor = list[0] && list[0].floor ? list[0].floor : 1;
    return `
      <div class="yhn-mb-scrubber-mask" data-close-mb-scrubber="1" style="display:none">
        <div class="yhn-mb-scrubber" role="dialog" aria-label="快速定位楼层">
          <div class="yhn-mb-scrubber-head">
            <span class="yhn-mb-scrubber-title">楼层进度</span>
            <span class="yhn-mb-scrubber-info">第 1 / ${total} 条 · #${firstFloor}楼</span>
            <span class="yhn-close-x" data-close-mb-scrubber="1">✕</span>
          </div>
          <div class="yhn-mb-scrubber-body">
            <input type="range" class="yhn-mb-scrubber-range" min="0" max="${Math.max(0, total - 1)}" value="0" />
          </div>
          <div class="yhn-mb-scrubber-foot">
            <button type="button" class="yhn-btn small" data-mb-scrub-edge="top">回到顶部</button>
            <button type="button" class="yhn-btn small" data-mb-scrub-edge="bottom">直达底部</button>
          </div>
        </div>
      </div>
    `;
  }

  function getProgressCommentNodes() {
    return modalOverlay ? Array.from(modalOverlay.querySelectorAll('.yhn-comments .yhn-comment[data-floor]')) : [];
  }

  let mbScrubDragging = false;
  let mbScrubTimer = 0;
  let progressRailDragging = false;
  let progressDragTargetIdx = -1;

  function resolveProgressTrackClientY(clientY) {
    const rail = modalOverlay && modalOverlay.querySelector('.yhn-progress-rail');
    const track = rail && rail.querySelector('.yhn-pr-track');
    const nodes = getProgressCommentNodes();
    if (!rail || !track || !nodes.length) return null;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    let targetIdx = Math.round(ratio * (nodes.length - 1));
    if (ratio <= 0.001) targetIdx = 0;
    if (ratio >= 0.999) targetIdx = nodes.length - 1;
    return { rail, track, nodes, ratio, targetIdx, node: nodes[targetIdx] };
  }

  function showProgressPopover(info, updateThumb = false) {
    if (!info) return;
    const { rail, nodes, ratio, targetIdx, node } = info;
    const pop = rail.querySelector('.yhn-pr-popover');
    const floor = Number(node.dataset.floor) || (targetIdx + 1);
    const data = state.post.byFloor && state.post.byFloor.get(floor);
    const author = (data && data.username) || '';
    const timeStr = (data && data.date) ? formatReplyDate(data.date) : '';
    const visibleTotal = nodes.length;

    if (pop) {
      pop.innerHTML = `
        <div class="yhn-pr-pop-top"><b>#${floor}楼</b>${author ? `<span>${escHtml(author)}</span>` : ''}</div>
        <div class="yhn-pr-pop-sub">第 ${targetIdx + 1} / ${visibleTotal} 条${timeStr ? ` · ${escHtml(timeStr)}` : ''}</div>
      `;
      const trackEl = rail.querySelector('.yhn-pr-track');
      const railRect = rail.getBoundingClientRect();
      const trackRect = trackEl.getBoundingClientRect();
      const relTop = (trackRect.top - railRect.top) + ratio * (trackRect.height || 132);
      pop.style.top = `${Math.round(relTop)}px`;
      pop.classList.add('is-visible');
    }
    if (updateThumb) {
      const pctNum = Math.round(ratio * 100);
      const pct = `${(ratio * 100).toFixed(1)}%`;
      const fillEl = rail.querySelector('.yhn-pr-fill');
      const thumbEl = rail.querySelector('.yhn-pr-thumb');
      const countEl = rail.querySelector('.yhn-pr-count');
      const floorEl = rail.querySelector('.yhn-pr-floor');
      const pctEl = rail.querySelector('.yhn-pr-pct');
      if (fillEl) fillEl.style.height = pct;
      if (thumbEl) thumbEl.style.top = pct;
      if (countEl) countEl.textContent = `${targetIdx + 1} / ${visibleTotal}`;
      if (floorEl) floorEl.textContent = `#${floor}`;
      if (pctEl) pctEl.textContent = `${pctNum}%`;
    }
  }

  function hideProgressPopover() {
    if (!modalOverlay) return;
    const pop = modalOverlay.querySelector('.yhn-pr-popover');
    if (pop) pop.classList.remove('is-visible');
  }

  let progressRailLastTextAt = 0;
  let progressRailTextTimer = 0;

  function updateProgressRail(forceText = false) {
    if (progressRailDragging) return;
    if (!modalOverlay || !state.showDetail) return;
    if (!progressRailEligible()) {
      modalOverlay.querySelectorAll('.yhn-progress-rail, .yhn-mb-progress-pill, .yhn-mb-progress-line, .yhn-mb-scrubber-mask').forEach((el) => el.remove());
      return;
    }
    const rail = modalOverlay.querySelector('.yhn-progress-rail');
    const nodes = getProgressCommentNodes();
    const visibleTotal = nodes.length;
    const countEl = rail && rail.querySelector('.yhn-pr-count');
    const floorEl = rail && rail.querySelector('.yhn-pr-floor');
    const pctEl = rail && rail.querySelector('.yhn-pr-pct');
    const fillEl = rail && rail.querySelector('.yhn-pr-fill');
    const thumbEl = rail && rail.querySelector('.yhn-pr-thumb');
    const mbFillEl = modalOverlay.querySelector('.yhn-mb-progress-fill');
    const mbPillEl = modalOverlay.querySelector('.yhn-mb-progress-pill');
    const mbRangeEl = modalOverlay.querySelector('.yhn-mb-scrubber-range');
    const mbInfoEl = modalOverlay.querySelector('.yhn-mb-scrubber-info');
    if (mbPillEl) {
      const digits = String(Math.max(1, visibleTotal)).length;
      const fixedW = digits <= 2 ? '64px' : (digits === 3 ? '78px' : '92px');
      if (mbPillEl.style.width !== fixedW) mbPillEl.style.width = fixedW;
    }
    if (!visibleTotal) {
      if (countEl && countEl.textContent !== '0 / 0') countEl.textContent = '0 / 0';
      if (pctEl && pctEl.textContent !== '0%') pctEl.textContent = '0%';
      if (fillEl) fillEl.style.height = '0%';
      if (thumbEl) thumbEl.style.top = '0%';
      if (mbFillEl) mbFillEl.style.width = '0%';
      if (mbPillEl && mbPillEl.textContent !== '0 / 0') mbPillEl.textContent = '0 / 0';
      if (!mbScrubDragging) {
        if (mbRangeEl) mbRangeEl.value = '0';
        if (mbInfoEl && mbInfoEl.textContent !== '第 0 / 0 条') mbInfoEl.textContent = '第 0 / 0 条';
      }
      return;
    }
    const isStandalone = state.isStandalone;
    const scrollTop = isStandalone
      ? (window.scrollY || document.documentElement.scrollTop || 0)
      : modalOverlay.scrollTop;
    const scrollMax = isStandalone
      ? Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      : Math.max(1, modalOverlay.scrollHeight - modalOverlay.clientHeight);
    const viewHeight = isStandalone ? window.innerHeight : modalOverlay.clientHeight;
    const topOffset = isStandalone ? 0 : modalOverlay.getBoundingClientRect().top;
    const refY = topOffset + Math.min(viewHeight * 0.38, 220);
    // 按 DOM 顺序单调扫描 r.top <= refY，彻底避免楼中楼嵌套间隙回跳父楼导致数字闪烁
    let idx = 0;
    for (let i = 0; i < nodes.length; i++) {
      const r = nodes[i].getBoundingClientRect();
      if (r.top <= refY) idx = i;
      else break;
    }
    if (scrollTop <= 2) idx = 0;
    else if (scrollTop >= scrollMax - 2) idx = nodes.length - 1;
    // 进度条保持 60/120fps 顺滑跟随
    const frac = Math.max(0, Math.min(1, scrollTop / scrollMax));
    const pctStr = `${(frac * 100).toFixed(1)}%`;
    if (fillEl) fillEl.style.height = pctStr;
    if (thumbEl) thumbEl.style.top = pctStr;
    if (mbFillEl) mbFillEl.style.width = pctStr;

    // 楼层数字做 90ms 节流 + 停滚尾帧校正，避免快速滑动时高频闪烁
    const now = performance.now ? performance.now() : Date.now();
    if (!forceText && now - progressRailLastTextAt < 90) {
      if (!progressRailTextTimer) {
        progressRailTextTimer = setTimeout(() => {
          progressRailTextTimer = 0;
          updateProgressRail(true);
        }, 100);
      }
      return;
    }
    progressRailLastTextAt = now;
    if (progressRailTextTimer) {
      clearTimeout(progressRailTextTimer);
      progressRailTextTimer = 0;
    }

    const pctNum = Math.round(frac * 100);
    const floor = nodes[idx].dataset.floor || String(idx + 1);
    const curIdx = Math.max(0, Math.min(idx, visibleTotal - 1));
    const countText = `${curIdx + 1} / ${visibleTotal}`;
    const floorText = `#${floor}`;
    const pctText = `${pctNum}%`;
    if (countEl && countEl.textContent !== countText) countEl.textContent = countText;
    if (floorEl && floorEl.textContent !== floorText) floorEl.textContent = floorText;
    if (pctEl && pctEl.textContent !== pctText) pctEl.textContent = pctText;
    if (mbPillEl && mbPillEl.textContent !== countText) mbPillEl.textContent = countText;
    if (!mbScrubDragging) {
      if (mbRangeEl) {
        const maxStr = String(Math.max(0, visibleTotal - 1));
        const valStr = String(curIdx);
        if (mbRangeEl.max !== maxStr) mbRangeEl.max = maxStr;
        if (mbRangeEl.value !== valStr) mbRangeEl.value = valStr;
      }
      const infoText = `第 ${curIdx + 1} / ${visibleTotal} 条 · #${floor}楼`;
      if (mbInfoEl && mbInfoEl.textContent !== infoText) mbInfoEl.textContent = infoText;
    }
  }

  function syncProgressRail() {
    if (!modalOverlay) return;
    if (!state.showDetail || !progressRailEligible()) {
      modalOverlay.querySelectorAll('.yhn-progress-rail, .yhn-mb-progress-pill, .yhn-mb-progress-line, .yhn-mb-scrubber-mask').forEach((el) => el.remove());
      return;
    }
    const side = modalOverlay.querySelector('.yhn-side-actions');
    if (!side) return;
    let rail = side.querySelector('.yhn-progress-rail');
    if (!rail) {
      const anchor = side.querySelector('[data-toggle-theme]') || side.querySelector('[data-scroll-top]');
      if (anchor) anchor.insertAdjacentHTML('beforebegin', renderProgressRailHtml());
      else side.insertAdjacentHTML('beforeend', renderProgressRailHtml());
      rail = side.querySelector('.yhn-progress-rail');
    }
    let pill = side.querySelector('.yhn-mb-progress-pill');
    if (!pill) {
      const pillHtml = renderMobileProgressPillHtml();
      if (pillHtml) {
        if (rail) rail.insertAdjacentHTML('afterend', pillHtml);
        else side.insertAdjacentHTML('beforeend', pillHtml);
        pill = side.querySelector('.yhn-mb-progress-pill');
      }
    }
    if (!modalOverlay.querySelector('.yhn-mb-progress-line')) {
      const lineHtml = renderMobileProgressLineHtml();
      if (lineHtml) modalOverlay.insertAdjacentHTML('afterbegin', lineHtml);
    }
    if (!modalOverlay.querySelector('.yhn-mb-scrubber-mask')) {
      const maskHtml = renderMobileScrubberHtml();
      if (maskHtml) modalOverlay.insertAdjacentHTML('beforeend', maskHtml);
    }
    updateProgressRail();
  }

  function seekProgressIndex(targetIdx, smooth = true, highlight = false) {
    const nodes = getProgressCommentNodes();
    if (!nodes.length) return;
    const clamped = Math.max(0, Math.min(nodes.length - 1, Number(targetIdx) || 0));
    const target = nodes[clamped];
    if (state.post) {
      state.post._userScrolled = true;
      state.post._pendingScrollTarget = '';
      state.post._pendingScrollFloor = Number(target.dataset.floor) || 0;
      state.post._pendingScrollTs = Date.now();
    }
    const behavior = smooth ? 'smooth' : 'auto';
    if (state.isStandalone) {
      const top = (window.scrollY || document.documentElement.scrollTop || 0) + target.getBoundingClientRect().top - 72;
      window.scrollTo({ top: Math.max(0, top), behavior });
    } else {
      const base = modalOverlay.getBoundingClientRect().top;
      const top = modalOverlay.scrollTop + target.getBoundingClientRect().top - base - 72;
      modalOverlay.scrollTo({ top: Math.max(0, top), behavior });
    }
    if (highlight) {
      target.classList.remove('yhn-ding');
      void target.offsetWidth;
      target.classList.add('yhn-ding');
      setTimeout(() => target.classList.remove('yhn-ding'), 1600);
    }
    updateProgressRail();
  }

  function seekProgressRailByClientY(clientY, smooth = true) {
    const rail = modalOverlay.querySelector('.yhn-progress-rail');
    const track = rail && rail.querySelector('.yhn-pr-track');
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const nodes = getProgressCommentNodes();
    if (!nodes.length) return;
    let targetIdx = Math.round(ratio * (nodes.length - 1));
    if (ratio <= 0.001) targetIdx = 0;
    if (ratio >= 0.999) targetIdx = nodes.length - 1;
    seekProgressIndex(targetIdx, smooth);
  }

  function openMobileScrubber() {
    if (!modalOverlay) return;
    const mask = modalOverlay.querySelector('.yhn-mb-scrubber-mask');
    if (!mask) return;
    mbScrubDragging = false;
    if (mbScrubTimer) {
      clearTimeout(mbScrubTimer);
      mbScrubTimer = 0;
    }
    mask.style.display = 'flex';
    mask.classList.add('is-open');
    updateProgressRail();
  }

  function closeMobileScrubber() {
    if (!modalOverlay) return false;
    const mask = modalOverlay.querySelector('.yhn-mb-scrubber-mask');
    if (!mask) return false;
    const wasOpen = mask.classList.contains('is-open') || mask.style.display === 'flex';
    mask.style.display = 'none';
    mask.classList.remove('is-open');
    mbScrubDragging = false;
    if (mbScrubTimer) {
      clearTimeout(mbScrubTimer);
      mbScrubTimer = 0;
    }
    return wasOpen;
  }

  function handleMobileScrubberInput(range) {
    if (!modalOverlay || !range) return;
    const nodes = getProgressCommentNodes();
    const total = state.post && state.post.replyList ? state.post.replyList.length : 0;
    const max = Math.max(0, Number(range.max) || 0);
    const raw = Math.max(0, Math.min(max, Number(range.value) || 0));
    const targetIdx = nodes.length > 1 && max > 0
      ? Math.round((raw / max) * (nodes.length - 1))
      : 0;
    const nodeIdx = Math.max(0, Math.min(nodes.length - 1, targetIdx));
    const infoEl = modalOverlay.querySelector('.yhn-mb-scrubber-info');
    if (infoEl && nodes[nodeIdx]) {
      const floor = nodes[nodeIdx].dataset.floor || String(nodeIdx + 1);
      infoEl.textContent = `第 ${nodeIdx + 1} / ${total} 条 · #${floor}楼`;
    }
    mbScrubDragging = true;
    if (mbScrubTimer) clearTimeout(mbScrubTimer);
    mbScrubTimer = setTimeout(() => {
      mbScrubDragging = false;
      mbScrubTimer = 0;
      updateProgressRail();
    }, 500);
    if (nodes.length) seekProgressIndex(nodeIdx, true);
  }

  function scrollMobileScrubberEdge(edge) {
    if (state.post) state.post._userScrolled = true;
    const behavior = 'smooth';
    if (state.isStandalone) {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: edge === 'bottom' ? max : 0, behavior });
    } else if (modalOverlay) {
      const max = Math.max(0, modalOverlay.scrollHeight - modalOverlay.clientHeight);
      modalOverlay.scrollTo({ top: edge === 'bottom' ? max : 0, behavior });
    }
    closeMobileScrubber();
    scheduleProgressRailUpdate();
  }

  function scheduleProgressRailUpdate() {
    if (progressRailRaf) return;
    progressRailRaf = requestAnimationFrame(() => {
      progressRailRaf = 0;
      updateProgressRail();
    });
  }

  function extractFavFormFromDoc(root) {
    if (!root) return null;
    const favForm = root.querySelector('form.fav-form') || root.querySelector('form[action*="Share.aspx"]');
    if (!favForm) return null;
    const fields = {};
    favForm.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.name) return;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
      fields[el.name] = el.value != null ? String(el.value) : (el.getAttribute('value') || '');
    });
    const btn = favForm.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
    if (btn && btn.name && !(btn.name in fields)) {
      fields[btn.name] = btn.value != null ? String(btn.value) : (btn.getAttribute('value') || '');
    }
    const btnText = btn ? (btn.textContent || btn.value || '').trim() : '收藏';
    const canUnfav = btnText.includes('取消');
    const isFavorite = canUnfav || btnText.includes('已收藏');
    return {
      isFavorite,
      canUnfav,
      favForm: {
        action: favForm.getAttribute('action') || '/bbs/Share.aspx',
        method: (favForm.getAttribute('method') || 'POST').toUpperCase(),
        canUnfav,
        fields
      }
    };
  }

  async function submitFavFormRequest(favForm) {
    const baseAction = new URL(favForm.action || '/bbs/Share.aspx', location.origin);
    baseAction.searchParams.set('format', 'json');
    const params = new URLSearchParams(favForm.fields || {});
    const res = await fetch(baseAction.href, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json'
      },
      body: params.toString()
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const json = await res.json();
      return { ok: res.ok, isJson: true, json };
    }
    const text = await res.text();
    const doc = parseHtmlToDoc(text);
    const tipEl = doc.querySelector('.tip, .tipmini');
    const tipText = (tipEl ? tipEl.textContent : '').replace(/\s+/g, ' ').trim();
    return { ok: res.ok, isJson: false, text, doc, tipText };
  }

  async function refreshPostFavForm(post) {
    try {
      const base = post.href || `${location.origin}/bbs-${post.id}.html`;
      const url = `${base}${base.includes('?') ? '&' : '?'}_yhn_fav=${Date.now()}`;
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return null;
      const doc = parseHtmlToDoc(await res.text());
      return extractFavFormFromDoc(doc.querySelector('div.louzhuxinxi') || doc);
    } catch (e) {
      return null;
    }
  }

  const FAV_LAST_CAT_KEY = STORAGE_PREFIX + 'fav-last-cat';
  let favPickerPost = null;
  let favPickerBusy = false;
  let favPickerJustAdded = false;
  let favPickerVvCleanup = null;
  let favPickerSavedScroll = null;

  function getLastFavCatId() {
    try { return localStorage.getItem(FAV_LAST_CAT_KEY) || ''; } catch (e) { return ''; }
  }

  function setLastFavCatId(id) {
    try {
      if (id && String(id) !== '0') localStorage.setItem(FAV_LAST_CAT_KEY, String(id));
      else localStorage.removeItem(FAV_LAST_CAT_KEY);
    } catch (e) {}
  }

  function syncFavToolbarBtn(post, loadingText = '') {
    const b = modalOverlay && modalOverlay.querySelector('[data-toggle-fav]');
    if (!b) return;
    if (loadingText) {
      b.innerHTML = `${TOOL_ICON_STAR}<span>${escHtml(loadingText.replace(/^[☆★]\s*/, ''))}</span>`;
      return;
    }
    b.classList.toggle('is-faved', !!post.isFavorite);
    b.innerHTML = renderFavToolInnerHtml(post);
  }

  async function fetchFavListCsrfToken(siteid = '1000') {
    const res = await fetch(`/bbs/favlist.aspx?action=csrftoken&siteid=${encodeURIComponent(siteid)}&_=${Date.now()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return '';
    try {
      const json = await res.json();
      return (json && json.token) ? String(json.token) : '';
    } catch (e) {
      return '';
    }
  }

  async function postFavListAction(params, favMeta) {
    const siteid = (favMeta && favMeta.siteid) || '1000';
    let token = favMeta && favMeta.moveToken ? String(favMeta.moveToken) : '';
    let usedMoveToken = !!token;
    if (favMeta && usedMoveToken) favMeta.moveToken = '';
    if (!token) token = await fetchFavListCsrfToken(siteid);
    if (!token) return { ok: false, message: '获取校验令牌失败，请刷新重试' };

    const sendReq = async (csrfToken) => {
      const body = new URLSearchParams({
        ...params,
        siteid: String(siteid),
        ajax: '1',
        __CSRFToken: csrfToken
      });
      const res = await fetch('/bbs/favlist.aspx', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json'
        },
        body: body.toString()
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('application/json')) {
        const json = await res.json();
        const ok = Boolean(json && (json.success === true || json.ok === true));
        return { ok, json, message: (json && (json.message || json.msg)) || '' };
      }
      const text = await res.text();
      return { ok: res.ok && /成功/.test(text), text, message: '' };
    };

    let ret = await sendReq(token);
    if (!ret.ok && usedMoveToken) {
      const freshToken = await fetchFavListCsrfToken(siteid);
      if (freshToken) ret = await sendReq(freshToken);
    }
    return ret;
  }

  function syncFavPickerViewport() {
    if (!favPickerOverlay || favPickerOverlay.style.display === 'none') return;
    if (!favPickerOverlay.classList.contains('is-mobile')) return;
    const vv = window.visualViewport;
    if (vv) {
      favPickerOverlay.style.top = `${Math.max(0, Math.round(vv.offsetTop))}px`;
      favPickerOverlay.style.height = `${Math.max(200, Math.round(vv.height))}px`;
      favPickerOverlay.style.bottom = 'auto';
    } else {
      favPickerOverlay.style.top = '0';
      favPickerOverlay.style.height = '100%';
      favPickerOverlay.style.bottom = '0';
    }
  }

  function closeFavPicker(silent = false) {
    if (favPickerVvCleanup) {
      favPickerVvCleanup();
      favPickerVvCleanup = null;
    }
    if (favPickerOverlay && favPickerOverlay.contains(document.activeElement) && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (e) {}
    }
    const saved = favPickerSavedScroll;
    const wasJustAdded = favPickerJustAdded;
    favPickerSavedScroll = null;
    favPickerPost = null;
    favPickerBusy = false;
    favPickerJustAdded = false;
    if (favPickerOverlay) {
      favPickerOverlay.style.display = 'none';
      favPickerOverlay.style.top = '';
      favPickerOverlay.style.height = '';
      favPickerOverlay.style.bottom = '';
      favPickerOverlay.innerHTML = '';
    }
    if (modalOverlay && modalOverlay.dataset.favLockedScroll) {
      modalOverlay.style.overflowY = '';
      delete modalOverlay.dataset.favLockedScroll;
    }
    if (saved) {
      if (saved.isStandalone) document.body.style.overflow = '';
      requestAnimationFrame(() => {
        if (saved.isStandalone) window.scrollTo(0, saved.top);
        else if (modalOverlay && state.showDetail) modalOverlay.scrollTop = saved.top;
      });
    }
    if (wasJustAdded && !silent) {
      showToast('已收藏至「未分类」', 'success');
    }
  }

  function openFavPicker(post, anchorEl, justAdded = false) {
    if (!favPickerOverlay || !post || !post.favMeta) return;
    const meta = post.favMeta;
    const cats = Array.isArray(meta.categories) ? meta.categories : [];
    if (!cats.length) return; // 无分类绝不弹窗
    if (favPickerVvCleanup) {
      favPickerVvCleanup();
      favPickerVvCleanup = null;
    }
    favPickerPost = post;
    favPickerBusy = false;
    favPickerJustAdded = !!justAdded;
    favPickerSavedScroll = {
      isStandalone: !!state.isStandalone,
      top: state.isStandalone ? window.scrollY : (modalOverlay ? modalOverlay.scrollTop : 0)
    };

    const currentTypeId = String(meta.typeId || '0');
    const lastCatId = getLastFavCatId();
    const sortedCats = cats.slice().sort((a, b) => {
      if (lastCatId && String(a.id) === lastCatId && String(b.id) !== lastCatId) return -1;
      if (lastCatId && String(b.id) === lastCatId && String(a.id) !== lastCatId) return 1;
      return 0;
    });

    const checkSvg = '<svg class="yhn-fav-check" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.5 7.4L5.6 10.5L11.5 3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const closeSvg = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 2L8 8M8 2L2 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
    const plusSvg = '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2.2V11.8M2.2 7H11.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const backSvg = '<svg width="7" height="12" viewBox="0 0 8 14" fill="none" aria-hidden="true"><path d="M6.8 1.4L1.4 7L6.8 12.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    const items = [{ id: '0', name: '未分类', isUncat: true }, ...sortedCats.map((c) => ({
      id: String(c.id),
      name: String(c.name || ''),
      isRecent: lastCatId && String(c.id) === lastCatId
    }))];

    const rowsHtml = items.map((item) => {
      const isActive = String(item.id) === currentTypeId;
      return `
        <button type="button" class="yhn-fav-pick-row ${isActive ? 'is-active' : ''}" data-fav-move-id="${escHtml(item.id)}" data-fav-move-name="${escHtml(item.name)}">
          <span class="yhn-fav-pick-name">${escHtml(item.name)}${item.isRecent ? '<span class="yhn-fav-recent-tag">上次</span>' : ''}</span>
          <span class="yhn-fav-pick-mark">${isActive ? checkSvg : ''}</span>
        </button>
      `;
    }).join('');

    const curCatObj = items.find((it) => String(it.id) === currentTypeId);
    const curLabel = curCatObj ? curCatObj.name : '未分类';
    const isMobile = window.innerWidth <= 768;

    const cardHtml = `
      <div class="yhn-fav-picker-card ${isMobile ? 'is-sheet' : 'is-popover'}" role="dialog" aria-label="选择收藏分类">
        ${isMobile ? '<div class="yhn-fav-picker-grabber"></div>' : ''}
        <div class="yhn-fav-picker-head">
          <button type="button" class="yhn-fav-create-back" data-fav-create-cancel="1" style="display:none">${backSvg}<span>返回</span></button>
          <div class="yhn-fav-picker-title-wrap">
            <span class="yhn-fav-picker-title" data-fav-picker-heading="1">选择收藏分类</span>
            <span class="yhn-fav-picker-sub" data-fav-picker-sub="1">当前：${escHtml(curLabel)}</span>
          </div>
          <button type="button" class="yhn-fav-picker-close" data-fav-picker-close="1" aria-label="关闭">${closeSvg}</button>
        </div>
        <div class="yhn-fav-picker-list">${rowsHtml}</div>
        <div class="yhn-fav-picker-create-wrap">
          <button type="button" class="yhn-fav-create-toggle" data-fav-create-toggle="1">${plusSvg}<span>新建分类并移入</span></button>
          <div class="yhn-fav-create-form" data-fav-create-form="1" style="display:none">
            <div class="yhn-fav-create-field">
              <input type="text" class="yhn-fav-create-input" maxlength="6" enterkeyhint="done" placeholder="输入分类名称" autocomplete="off" />
              <span class="yhn-fav-create-count" data-fav-create-count="1">0/6</span>
            </div>
            ${isMobile ? '<div class="yhn-fav-create-hint">最多 6 个字，创建后自动归入此帖</div>' : ''}
            <button type="button" class="yhn-fav-create-submit" data-fav-create-submit="1" disabled>${isMobile ? '新建并移入' : '创建'}</button>
          </div>
        </div>
        <div class="yhn-fav-picker-foot">
          <button type="button" class="yhn-fav-unfav-btn" data-fav-unfav="1">取消收藏</button>
        </div>
      </div>
    `;

    favPickerOverlay.className = `yhn-fav-picker-layer ${isMobile ? 'is-mobile' : 'is-desktop'}`;
    favPickerOverlay.innerHTML = cardHtml;
    favPickerOverlay.style.display = isMobile ? 'flex' : 'block';

    if (isMobile) {
      if (state.isStandalone) {
        document.body.style.overflow = 'hidden';
      } else if (modalOverlay) {
        modalOverlay.style.overflowY = 'hidden';
        modalOverlay.dataset.favLockedScroll = '1';
      }
      syncFavPickerViewport();
      if (window.visualViewport) {
        const onVv = () => syncFavPickerViewport();
        window.visualViewport.addEventListener('resize', onVv);
        window.visualViewport.addEventListener('scroll', onVv);
        favPickerVvCleanup = () => {
          window.visualViewport.removeEventListener('resize', onVv);
          window.visualViewport.removeEventListener('scroll', onVv);
        };
      }
    } else {
      const card = favPickerOverlay.querySelector('.yhn-fav-picker-card');
      if (card) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const cardW = 288;
        const rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
        let left = rect ? rect.left : Math.round((vw - cardW) / 2);
        left = Math.max(12, Math.min(left, vw - cardW - 12));
        card.style.left = `${Math.round(left)}px`;
        const cardH = Math.min(card.offsetHeight || 320, vh - 24);
        let top = rect ? rect.bottom + 8 : Math.round((vh - cardH) / 2);
        if (rect && top + cardH > vh - 14 && rect.top - cardH - 8 >= 12) {
          top = rect.top - cardH - 8;
        } else if (top + cardH > vh - 14) {
          top = Math.max(12, vh - cardH - 14);
        }
        card.style.top = `${Math.round(top)}px`;
      }
    }
  }

  function setFavCreateMode(active) {
    if (!favPickerOverlay) return;
    const card = favPickerOverlay.querySelector('.yhn-fav-picker-card');
    if (!card) return;
    const isMobile = card.classList.contains('is-sheet');
    const toggleBtn = card.querySelector('[data-fav-create-toggle]');
    const form = card.querySelector('[data-fav-create-form]');
    const backBtn = card.querySelector('[data-fav-create-cancel]');
    const heading = card.querySelector('[data-fav-picker-heading]');
    const sub = card.querySelector('[data-fav-picker-sub]');
    const inp = form && form.querySelector('.yhn-fav-create-input');

    card.classList.toggle('is-creating', !!active);
    if (toggleBtn) toggleBtn.style.display = active ? 'none' : '';
    if (form) form.style.display = active ? 'flex' : 'none';
    if (backBtn) backBtn.style.display = (active && isMobile) ? 'inline-flex' : 'none';
    if (heading) heading.textContent = (active && isMobile) ? '新建分类' : '选择收藏分类';
    if (sub) sub.style.display = (active && isMobile) ? 'none' : '';
    if (active && inp) {
      const cnt = form && form.querySelector('[data-fav-create-count]');
      const submitBtn = form && form.querySelector('[data-fav-create-submit]');
      const len = (inp.value || '').trim().length;
      if (cnt) cnt.textContent = `${(inp.value || '').length}/6`;
      if (submitBtn) submitBtn.disabled = len === 0;
      setTimeout(() => {
        try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
        if (isMobile) setTimeout(syncFavPickerViewport, 120);
      }, 30);
    } else if (!active && inp) {
      try { inp.blur(); } catch (e) {}
      if (isMobile) setTimeout(syncFavPickerViewport, 120);
    }
  }

  async function handleFavMove(catId, catName) {
    const post = favPickerPost;
    if (!post || !post.favMeta || favPickerBusy) return;
    const meta = post.favMeta;
    const nextId = String(catId || '0');
    if (nextId === String(meta.typeId || '0')) {
      closeFavPicker(true);
      showToast(nextId === '0' ? '已收藏至「未分类」' : `已收藏至「${catName}」`, 'success');
      return;
    }
    favPickerBusy = true;
    try {
      const ret = await postFavListAction({ action: 'move', id: meta.favId, typeid: nextId }, meta);
      if (!ret.ok) {
        showToast(ret.message || '移动分类失败，请重试', 'error');
        favPickerBusy = false;
        return;
      }
      meta.typeId = nextId;
      post.favCatName = nextId === '0' ? '' : (catName || '');
      if (nextId !== '0') setLastFavCatId(nextId);
      if (isCurrent(post)) syncFavToolbarBtn(post);
      closeFavPicker(true);
      showToast(nextId === '0' ? '已移至「未分类」' : `已移入「${catName}」`, 'success');
    } catch (e) {
      favPickerBusy = false;
      showToast('移动分类失败：网络异常', 'error');
    }
  }

  async function handleFavCreateMove(rawName) {
    const post = favPickerPost;
    if (!post || !post.favMeta || favPickerBusy) return;
    const name = String(rawName || '').trim();
    if (!name) return showToast('请输入分类名称', 'warning');
    if (name.length > 6) return showToast('分类名称最多 6 个字', 'warning');
    const meta = post.favMeta;
    const submitBtn = favPickerOverlay && favPickerOverlay.querySelector('[data-fav-create-submit]');
    const inp = favPickerOverlay && favPickerOverlay.querySelector('.yhn-fav-create-input');
    if (inp) {
      try { inp.blur(); } catch (e) {}
    }
    const prevBtnText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '新建中...';
    }
    favPickerBusy = true;
    try {
      const ret = await postFavListAction({ action: 'createmove', id: meta.favId, name }, meta);
      if (!ret.ok) {
        showToast(ret.message || '新建分类失败，请重试', 'error');
        favPickerBusy = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = prevBtnText;
        }
        return;
      }
      const j = ret.json || {};
      const newId = String(j.typeid || j.typeId || j.id || (j.data && (j.data.typeId || j.data.typeid || j.data.id)) || '');
      if (newId) {
        if (!meta.categories.some((c) => String(c.id) === newId)) {
          meta.categories.push({ id: newId, name });
        }
        meta.typeId = newId;
        setLastFavCatId(newId);
      }
      post.favCatName = name;
      if (isCurrent(post)) syncFavToolbarBtn(post);
      closeFavPicker(true);
      showToast(`已新建并移入「${name}」`, 'success');
    } catch (e) {
      favPickerBusy = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevBtnText;
      }
      showToast('新建分类失败：网络异常', 'error');
    }
  }

  async function handleFavUnfav(targetPost) {
    const post = targetPost || favPickerPost || state.post;
    if (!post || !post.favMeta || !post.favMeta.favId || favPickerBusy) return;
    const meta = post.favMeta;
    favPickerBusy = true;
    try {
      const ret = await postFavListAction({ action: 'delete', id: meta.favId }, meta);
      if (!ret.ok) {
        showToast(ret.message || '取消收藏失败，请重试', 'error');
        favPickerBusy = false;
        return;
      }
      const deletedFavId = String(meta.favId);
      post.isFavorite = false;
      post.favCatName = '';
      post.favMeta = null;
      const favIds = loadFavIds();
      if (post.id && favIds.has(String(post.id))) {
        favIds.delete(String(post.id));
        saveFavIds(favIds);
      }
      // 若当前是从收藏夹页弹窗打开，顺手同步移除背景列表中的该条收藏
      if (location.pathname.toLowerCase().includes('/bbs/favlist.aspx')) {
        const bgItem = document.querySelector(`.modern-list-item[data-fav-id="${CSS.escape(deletedFavId)}"]`);
        if (bgItem) bgItem.remove();
      }
      if (isCurrent(post)) syncFavToolbarBtn(post);
      closeFavPicker(true);
      showToast('已取消收藏', 'success');
    } catch (e) {
      favPickerBusy = false;
      showToast('取消收藏失败：网络异常', 'error');
    }
  }

  async function toggleFavorite() {
    const post = state.post;
    let favForm = post.actions && post.actions.favForm;
    if (!favForm) return showToast('未找到收藏表单', 'warning');
    const anchorEl = modalOverlay && modalOverlay.querySelector('[data-toggle-fav]');

    // 已收藏且已拿到元数据：有分类直接弹分类面板，无分类直接取消收藏（绝不弹窗）
    if (post.isFavorite && post.favMeta && post.favMeta.favId) {
      if (Array.isArray(post.favMeta.categories) && post.favMeta.categories.length > 0) {
        if (favPickerOverlay && favPickerOverlay.style.display !== 'none' && favPickerPost === post) {
          closeFavPicker();
        } else {
          openFavPicker(post, anchorEl);
        }
        return;
      }
      return handleFavUnfav(post);
    }

    if (state.favSubmitting) return;
    state.favSubmitting = true;
    syncFavToolbarBtn(post, '☆ 收藏中...');
    try {
      let result = await submitFavFormRequest(favForm);
      if (!isCurrent(post)) return;

      // 若 JSON 返回 CSRF_EXPIRED，拉取最新原帖令牌后自动重试一次
      if (result.isJson && result.json && result.json.code === 'CSRF_EXPIRED') {
        const fresh = await refreshPostFavForm(post);
        if (!isCurrent(post)) return;
        if (fresh && fresh.favForm) {
          post.actions.favForm = fresh.favForm;
          favForm = fresh.favForm;
          result = await submitFavFormRequest(favForm);
          if (!isCurrent(post)) return;
        }
      }

      if (result.isJson && result.json && typeof result.json.ok === 'boolean') {
        const r = result.json;
        if (r.data && r.data.token && favForm.fields) {
          favForm.fields.__CSRFToken = r.data.token;
        }
        if (r.code === 'NEED_LOGIN') {
          syncFavToolbarBtn(post);
          return showToast('请先登录后再收藏', 'warning');
        }
        if (r.ok) {
          const d = r.data || {};
          const categories = Array.isArray(d.categories) ? d.categories : [];
          const typeId = String(d.typeId != null ? d.typeId : '0');
          const hit = typeId !== '0' ? categories.find((c) => String(c.id) === typeId) : null;
          const catName = hit && hit.name ? String(hit.name) : '';

          post.isFavorite = true;
          post.favCatName = catName;
          post.favMeta = {
            favId: d.favId != null ? String(d.favId) : '',
            typeId,
            categories: categories.map((c) => ({ id: String(c.id), name: String(c.name || '') })),
            moveToken: d.moveToken ? String(d.moveToken) : '',
            siteid: (favForm.fields && favForm.fields.siteid) || '1000'
          };
          const favIds = loadFavIds();
          if (post.id) { favIds.add(String(post.id)); saveFavIds(favIds); }
          syncFavToolbarBtn(post);

          if (categories.length > 0 && post.favMeta.favId) {
            openFavPicker(post, modalOverlay && modalOverlay.querySelector('[data-toggle-fav]'), r.code !== 'REPEAT');
            return;
          }
          // 没有自定义分类：绝不弹窗，仅轻量提示
          const msg = r.code === 'REPEAT' ? '已在收藏夹中' : '已收藏';
          return showToast(msg, 'success');
        }
        syncFavToolbarBtn(post);
        return showToast(r.message || '收藏失败，请稍后重试', 'error');
      }

      // 非 JSON 兜底
      const tip = result.tipText || '';
      const checkText = tip || (result.text || '');
      if (/收藏成功|已收藏|已经收藏|收藏过/.test(checkText) && !/失败|错误|登录/.test(tip)) {
        post.isFavorite = true;
        const favIds = loadFavIds();
        if (post.id) { favIds.add(String(post.id)); saveFavIds(favIds); }
        syncFavToolbarBtn(post);
        return showToast(tip || '已收藏', 'success');
      }
      syncFavToolbarBtn(post);
      showToast(tip ? `收藏失败：${tip}` : '收藏失败，请刷新后重试', 'error');
    } catch (e) {
      if (isCurrent(post)) {
        syncFavToolbarBtn(post);
        showToast('收藏操作失败：' + (e && e.message ? e.message : '网络异常'), 'error');
      }
    } finally {
      state.favSubmitting = false;
    }
  }

  // ==================== 设置弹窗 ====================
  function openSettingModal() {
    renderSettingModal(true);
  }

  function renderSettingModal(show) {
    if (!show) {
      settingOverlay.style.display = 'none';
      settingOverlay.innerHTML = '';
      return;
    }
    const c = state.config;
    const t = state.settingTab;
    const sw = (key, val) => `<div class="yhn-switch ${val ? 'active' : ''}" data-cfg-toggle="${key}"></div>`;

    let bodyHtml = '';
    if (t === 0) {
      const openDesc = c.openMode === 'modal'
        ? '在当前列表直接弹出楼中楼卡片，不跳转页面'
        : (c.openMode === 'newTab' ? '点击帖子时在浏览器新标签页打开' : '保持妖火原版当前页直接跳转');
      bodyHtml = `
        <div class="yhn-row">
          <div>
            <div>帖子打开方式</div>
            <div class="yhn-row-desc">${openDesc}</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${c.openMode === 'modal' ? 'active' : ''}" data-cfg-set="openMode" data-val="modal">弹窗打开</span>
            <span class="${c.openMode === 'newTab' ? 'active' : ''}" data-cfg-set="openMode" data-val="newTab">新标签页</span>
            <span class="${c.openMode === 'default' ? 'active' : ''}" data-cfg-set="openMode" data-val="default">当前页</span>
          </div>
        </div>
        ${c.openMode === 'newTab' ? `
          <div class="yhn-row">
            <div>
              <div>打开后立即切换过去</div>
              <div class="yhn-row-desc">关闭则在后台静默打开新标签页</div>
            </div>
            ${sw('newTabOpenActive', c.newTabOpenActive)}
          </div>
        ` : ''}
        <div class="yhn-row">
          <div>
            <div>底部悬浮快捷导航栏</div>
            <div class="yhn-row-desc">在页面底部居中悬浮显示「首页 / 新帖 / 热门 / 收藏 / 板块 / 我的」，避开顶部圆角挖孔</div>
          </div>
          ${sw('showTopNav', c.showTopNav !== false)}
        </div>
        <div class="yhn-row">
          <div>
            <div>首页顶部个人资产与经验条</div>
            <div class="yhn-row-desc">在首页 Logo 右侧显示等级进度条、妖晶、帖子、回复与信箱，支持实时刷新</div>
          </div>
          ${sw('enableHomeAssetBar', c.enableHomeAssetBar !== false)}
        </div>
        <div class="yhn-row">
          <div>
            <div>首页双栏（热门 / 未读榜 / 我回 / 足迹）</div>
            <div class="yhn-row-desc">利用首页帖子右侧空白展示热门榜单、未读热门、我的回复与浏览足迹</div>
          </div>
          ${sw('enableHomeWorkbench', c.enableHomeWorkbench !== false)}
        </div>
        <div class="yhn-row">
          <div>
            <div>云端已读标记与未读榜</div>
            <div class="yhn-row-desc">同步云端浏览足迹，双端准确标记已读帖并在首页展示「未读榜」</div>
          </div>
          ${sw('enableReadMarks', c.enableReadMarks !== false)}
        </div>
        ${c.enableReadMarks !== false ? `
          <div class="yhn-row">
            <div>
              <div>首页「未读榜」内容来源</div>
              <div class="yhn-row-desc">选择未读榜展示全站所有未读新帖，或仅筛选热门榜单里的未读帖</div>
            </div>
            <div class="yhn-radio-group">
              <span class="${(c.unreadListSource || 'all') === 'all' ? 'active' : ''}" data-cfg-set="unreadListSource" data-val="all">全部未读</span>
              <span class="${c.unreadListSource === 'hot' ? 'active' : ''}" data-cfg-set="unreadListSource" data-val="hot">仅热门未读</span>
            </div>
          </div>
        ` : ''}
        <div class="yhn-row">
          <div>
            <div>楼层阅读进度与 +N 新回复直达 <span class="yhn-beta-tag">Beta</span></div>
            <div class="yhn-row-desc">默认关闭：本机记录上次看到的楼层，显示 +N 新回复、楼层「新」标与直达新楼（手机与电脑端暂不同步进度）</div>
          </div>
          ${sw('enableReadFloorProgress', !!c.enableReadFloorProgress)}
        </div>
      `;
    } else if (t === 1) {
      const styleDescMap = {
        default: '经典默认：保留原版柔和钢蓝与清爽单色引导线',
        reddit: 'Reddit 风格：彩虹层级引导竖线 + 紧凑社区对话树 + 橙红点缀',
        card: '精致卡片：每条主楼独立微浮卡片，子回复柔和内嵌，层次分明',
        minimal: '极简阅读：去边框大留白与轻虚线引导，长时间刷帖更护眼'
      };
      const curStyle = c.uiStyle || 'default';
      bodyHtml = `
        <div class="yhn-row">
          <div>
            <div>楼中楼视觉风格</div>
            <div class="yhn-row-desc">${styleDescMap[curStyle] || styleDescMap.default}</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${curStyle === 'default' ? 'active' : ''}" data-cfg-set="uiStyle" data-val="default">经典默认</span>
            <span class="${curStyle === 'reddit' ? 'active' : ''}" data-cfg-set="uiStyle" data-val="reddit">Reddit</span>
            <span class="${curStyle === 'card' ? 'active' : ''}" data-cfg-set="uiStyle" data-val="card">精致卡片</span>
            <span class="${curStyle === 'minimal' ? 'active' : ''}" data-cfg-set="uiStyle" data-val="minimal">极简阅读</span>
          </div>
        </div>
        <div class="yhn-row">
          <div>
            <div>阅读字号大小</div>
            <div class="yhn-row-desc">统一缩放主帖标题、正文与回复字号，即时生效</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${(c.fontSize || 'normal') === 'compact' ? 'active' : ''}" data-cfg-set="fontSize" data-val="compact">紧凑</span>
            <span class="${(c.fontSize || 'normal') === 'normal' ? 'active' : ''}" data-cfg-set="fontSize" data-val="normal">标准</span>
            <span class="${(c.fontSize || 'normal') === 'comfort' ? 'active' : ''}" data-cfg-set="fontSize" data-val="comfort">舒适</span>
            <span class="${(c.fontSize || 'normal') === 'large' ? 'active' : ''}" data-cfg-set="fontSize" data-val="large">大号</span>
          </div>
        </div>
        <div class="yhn-row">
          <div>
            <div>Reddit 楼中楼连线</div>
            <div class="yhn-row-desc">仅 Reddit 风格生效：默认单色连线，或按两人讨论对区分多彩连线</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${c.redditLineMode === 'default' ? 'active' : ''}" data-cfg-set="redditLineMode" data-val="default">默认连线</span>
            <span class="${(c.redditLineMode || 'pair') === 'pair' ? 'active' : ''}" data-cfg-set="redditLineMode" data-val="pair">多彩连线</span>
          </div>
        </div>
        <div class="yhn-row">
          <div>
            <div>回复时间显示格式</div>
            <div class="yhn-row-desc">切换显示具体时间或「几分钟前 / 几天前」相对时间（悬停可看完整时间）</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${(c.replyTimeFormat || 'relative') === 'exact' ? 'active' : ''}" data-cfg-set="replyTimeFormat" data-val="exact">具体时间</span>
            <span class="${c.replyTimeFormat === 'relative' ? 'active' : ''}" data-cfg-set="replyTimeFormat" data-val="relative">相对时间</span>
          </div>
        </div>
        <div class="yhn-row">
          <span>默认回复展示方式</span>
          <select class="yhn-input" data-cfg-select="commentDisplayType">
            <option value="${CommentDisplayType.FloorInFloorNoCallUser}" ${c.commentDisplayType === 0 ? 'selected' : ''}>楼中楼</option>
            <option value="${CommentDisplayType.FloorInFloor}" ${c.commentDisplayType === 1 ? 'selected' : ''}>楼中楼(含引用)</option>
            <option value="${CommentDisplayType.FloorInFloorNested}" ${c.commentDisplayType === 2 ? 'selected' : ''}>冗余楼中楼</option>
            <option value="${CommentDisplayType.New}" ${c.commentDisplayType === 3 ? 'selected' : ''}>最新</option>
            <option value="${CommentDisplayType.OnlyOp}" ${c.commentDisplayType === 4 ? 'selected' : ''}>只看楼主</option>
            <option value="${CommentDisplayType.Origin}" ${c.commentDisplayType === 5 ? 'selected' : ''}>妖火原版</option>
          </select>
        </div>
        <div class="yhn-row"><span>详情页显示回复切换栏</span>${sw('showToolbar', c.showToolbar)}</div>
        <div class="yhn-row"><span>单独打开帖子页时默认使用增强视图</span>${sw('autoOpenDetail', c.autoOpenDetail)}</div>
        <div class="yhn-row"><span>点击两侧空白处关闭弹框</span>${sw('closePostDetailBySpace', c.closePostDetailBySpace)}</div>
        <div class="yhn-row"><span>正文超长自动折叠（仅超长帖生效）</span>${sw('contentAutoCollapse', c.contentAutoCollapse)}</div>
        <div class="yhn-row"><span>多图自动折叠为类 TG 宫格（支持灯箱切图）</span>${sw('autoCollapseImages', c.autoCollapseImages)}</div>
        <div class="yhn-row"><span>相同/复读回复自动聚合折叠（≥3条生效）</span>${sw('groupDuplicateReplies', c.groupDuplicateReplies)}</div>
        <div class="yhn-row"><span>派币帖自动折叠「吃肉」灌水回复</span>${sw('collapseEatMeatReplies', c.collapseEatMeatReplies)}</div>
        <div class="yhn-row">
          <div>
            <div>疯狂星期四（V我50）帖子预警</div>
            <div class="yhn-row-desc">识别段子帖中的疯四/肯德基/V我50等变体关键词，在正文开头提前提醒</div>
          </div>
          ${sw('detectKfcCrazyThursday', c.detectKfcCrazyThursday !== false)}
        </div>
        <div class="yhn-row">
          <div>
            <div>祝福回复触发烟花彩蛋</div>
            <div class="yhn-row-desc">发送新年/端午/平安顺利等放高空烟花，发送恭喜/生日/中奖等放礼花彩带</div>
          </div>
          ${sw('enableBlessingFx', c.enableBlessingFx !== false)}
        </div>
        <div class="yhn-row"><span>显示楼层「+1」复读与「偷」快捷回复按钮</span>${sw('enablePlus1', c.enablePlus1 !== false)}</div>
        <div class="yhn-row"><span>回复框顶部显示快捷回复栏</span>${sw('enableQuickReply', c.enableQuickReply !== false)}</div>
        <div class="yhn-row">
          <div>
            <div>快捷回复显示位置</div>
            <div class="yhn-row-desc">自由设置在主帖底部、回复框上方，或两处同时显示</div>
          </div>
          <div class="yhn-radio-group">
            <span class="${c.quickReplyPosition === 'postBottom' ? 'active' : ''}" data-cfg-set="quickReplyPosition" data-val="postBottom">主帖下方</span>
            <span class="${(c.quickReplyPosition || 'replyBox') === 'replyBox' ? 'active' : ''}" data-cfg-set="quickReplyPosition" data-val="replyBox">回复框上方</span>
            <span class="${c.quickReplyPosition === 'both' ? 'active' : ''}" data-cfg-set="quickReplyPosition" data-val="both">两处都显示</span>
          </div>
        </div>
        <div class="yhn-row"><span>快捷回复点击直接发送</span>${sw('quickReplyInstantSend', !!c.quickReplyInstantSend)}</div>
        <div class="yhn-row"><span>快捷回复自动附带随机表情</span>${sw('quickReplyRandomEmoji', c.quickReplyRandomEmoji !== false)}</div>
        <div class="yhn-row"><span>常用快捷回复自动前置（按点击热度排序）</span>${sw('quickReplyAutoSort', c.quickReplyAutoSort !== false)}</div>
        <div class="yhn-row"><span>投票帖未投票时默认预览结果</span>${sw('voteAutoPreview', c.voteAutoPreview)}</div>
        <div class="yhn-row"><span>投票结果默认按票数从多到少排序</span>${sw('voteAutoSort', c.voteAutoSort)}</div>
        <div class="yhn-row"><span>打开帖子时自动刷新新回复</span>${sw('autoRefreshReplies', c.autoRefreshReplies)}</div>
        <div class="yhn-row">
          <span>单次自动拉取最大页数（防频控）</span>
          <input type="number" min="1" max="15" class="yhn-input small" data-cfg-input="maxAutoFetchPages" value="${c.maxAutoFetchPages}" />
        </div>
        <div class="yhn-row">
          <span>主题宽度（如 860px / 68vw）</span>
          <input type="text" class="yhn-input" data-cfg-input="postWidth" value="${escHtml(c.postWidth)}" placeholder="默认 820px" />
        </div>
      `;
    } else if (t === 2) {
      bodyHtml = `
        <div class="yhn-row"><span>开启用户标签（本地保存）</span>${sw('openTag', c.openTag)}</div>
        <div class="yhn-row"><span>划词显示 Base64 解码框</span>${sw('base64', c.base64)}</div>
        <div class="yhn-row"><span>点击信箱时以弹框查看</span>${sw('takeOverInbox', c.takeOverInbox)}</div>
        <div class="yhn-row">
          <span>主题配色</span>
          <div class="yhn-radio-group">
            <span class="${c.themeMode === 'auto' ? 'active' : ''}" data-cfg-set="themeMode" data-val="auto">跟随系统</span>
            <span class="${c.themeMode === 'light' ? 'active' : ''}" data-cfg-set="themeMode" data-val="light">浅色</span>
            <span class="${c.themeMode === 'dark' ? 'active' : ''}" data-cfg-set="themeMode" data-val="dark">深色</span>
          </div>
        </div>
        <div class="yhn-row">
          <span>自定义页面背景色</span>
          <input type="text" class="yhn-input" data-cfg-input="customBgColor" value="${escHtml(c.customBgColor)}" placeholder="如 #f5f7fa" />
        </div>
        <div class="yhn-row">
          <span>清理本地预览缓存</span>
          <button type="button" class="yhn-btn small" data-clear-cache="1">清理缓存</button>
        </div>
      `;
    } else {
      const u = state.updateInfo;
      const updateStatusHtml = !RAW_SCRIPT_URL
        ? '<div class="yhn-update-banner">本地测试版，更新已关闭</div>'
        : u
        ? (u.hasUpdate
            ? `<div class="yhn-update-banner has-new"><span>🎉 发现新版本 <b>v${escHtml(u.latest)}</b>（当前 v${SCRIPT_VERSION}）</span><button type="button" class="yhn-btn small" data-install-update="1">一键更新</button></div>`
            : `<div class="yhn-update-banner"><span>✅ 当前已是最新版本 v${SCRIPT_VERSION}</span><button type="button" class="yhn-btn link small" data-check-update="1">重新检查</button></div>`)
        : `<div class="yhn-update-banner"><span>当前版本：<b>v${SCRIPT_VERSION}</b></span><button type="button" class="yhn-btn small" data-check-update="1">检查更新</button></div>`;
      bodyHtml = `
        <div class="yhn-about">
          <h3>Yaohuo Kit v${SCRIPT_VERSION} (妖火增强脚本)</h3>
          ${updateStatusHtml}
          <p>纯原生零外部 CDN 依赖实现，适配妖火网 PC/移动端浏览器（<a href="https://github.com/juxiag/yaohuo-kit" target="_blank" style="color:var(--yhn-primary)">GitHub 仓库</a>）：</p>
          <ul>
            <li>弹框快速看帖，支持悬浮预加载、渐进秒开与 ESC / 返回键关闭</li>
            <li>基于妖火精确楼层引用构建楼中楼嵌套与上下文对话抽屉，支持 4 套视觉风格切换</li>
            <li>图片点击灯箱缩放、多图类 TG 宫格自动折叠、一键保存帖子（MD/PDF/HTML/长图）</li>
            <li><b>安全声明：</b>绝不包含任何自动回复、自动发帖或自动刷楼逻辑。</li>
          </ul>
        </div>
      `;
    }

    settingOverlay.style.display = 'flex';
    settingOverlay.innerHTML = `
      <div class="yhn-setting-box">
        <div class="yhn-setting-head">
          <span>Yaohuo Kit 脚本设置</span>
          <span class="yhn-close-x" data-close-setting="1">✕</span>
        </div>
        <div class="yhn-setting-body">
          <div class="yhn-setting-tabs">
            <div class="yhn-tab ${t === 0 ? 'active' : ''}" data-setting-tab="0">列表</div>
            <div class="yhn-tab ${t === 1 ? 'active' : ''}" data-setting-tab="1">主题</div>
            <div class="yhn-tab ${t === 2 ? 'active' : ''}" data-setting-tab="2">其他</div>
            <div class="yhn-tab ${t === 3 ? 'active' : ''}" data-setting-tab="3">关于</div>
          </div>
          <div class="yhn-setting-content">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  // ==================== 飞鸽传书（信箱弹框：Modern UI 统一会话架构 + 智能系统通知解析 + 弹框内写信/回信 + 底部 Dock 未读联动） ====================
  const inboxState = {
    view: 'list',      // 'list' | 'detail' | 'compose'
    tab: 'all',        // 'all' 全部 | 'chat' 私信(收发聚合) | 'notice' 通知 | 'sent' 已发
    types: '0',        // 兼容映射：'0' 收件箱 | '2' 发件箱
    issystem: '',      // 兼容映射：'' 全部 | '1' 系统 | '0' 聊天
    key: '',           // 搜索关键词
    searchOpen: false,
    managing: false,
    selectedIds: new Set(),
    confirmAction: null, // { kind: 'delSome'|'clearList'|'clearChat', label: string, payload?: any }
    confirmSingleDelId: '',
    activeMsgIdx: -1,
    detailFilter: 'all', // 'all' | 'chat' | 'notice'（管理员 Clover(1000) 等混合会话分流）
    draftText: '',
    listScrollTop: 0,
    scrollMode: 'keep', // 'keep' | 'anchor' | 'bottom' | 'prepend'
    prevScrollHeight: 0,
    prevScrollTop: 0,
    transitionDir: '',  // '' | 'push' | 'pop'
    clearLabel: '收件箱',
    page: 1,
    totalPages: 1,
    unreadCount: 0,
    items: [],
    recentPartners: [], // [{ uid, name }] 从收/发件箱自动提取，供写信页一键选择
    detail: null,
    compose: { to: '', content: '', fields: null, action: '/bbs/messagelist_add.aspx', loading: false },
    loading: false,
    busy: false
  };

  const INBOX_ICONS = {
    search: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>',
    compose: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/></svg>',
    external: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="M6 6l12 12"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    bellSm: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    paperPlane: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/></svg>',
    outArrow: '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>',
    doc: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    emptyMail: '<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="11" width="36" height="26" rx="6"/><path d="M9 15l15 11 15-11"/></svg>',
    emptySearch: '<svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="21" cy="21" r="12"/><path d="M38 38l-8.5-8.5"/></svg>'
  };

  function mapInboxSendError(code) {
    const c = String(code || '').trim().toUpperCase();
    const map = {
      REPEAT: '请勿重复发送相同内容',
      NULL: '消息内容不能为空',
      WAITING: '发送太快了，请稍后再试',
      MAX1: '消息内容超出字数限制',
      MAX: '已达发送上限，请稍后再试',
      LOCK: '对方已关闭私信或账号受限',
      BLOCKED: '对方已将你拉黑，无法发送',
      NOTEXSIT: '收件人 ID 不存在，请核对后重试',
      ALLERR: '当前账号无权群发消息',
      CSRFERR: '安全校验已过期，请重试'
    };
    return map[c] || (code && code.length < 80 ? code : '发送失败，请重试');
  }

  function parseSystemRowSummary(text) {
    const t = String(text || '').trim();
    const m = t.match(/^([^\s]{1,24})\s+(回复了你的.+|评论了.+|赞了.+|打赏了.+|送给你.+|艾特了.+|@了.+|关注了你.*)$/);
    if (!m) return null;
    const actor = m[1];
    const action = m[2];
    let tag = '通知';
    let tone = 'is-info';
    if (/回复|评论/.test(action)) { tag = '回复'; tone = 'is-info'; }
    else if (/打赏|送给|妖晶|礼金|红包/.test(action)) { tag = '打赏'; tone = 'is-warm'; }
    else if (/赞/.test(action)) { tag = '点赞'; tone = 'is-ok'; }
    else if (/关注/.test(action)) { tag = '关注'; tone = 'is-ok'; }
    else if (/艾特|@/.test(action)) { tag = '提及'; tone = 'is-info'; }
    return { actor, action, tag, tone };
  }

  function recordInboxPartners(items) {
    if (!Array.isArray(items) || !items.length) return;
    const map = new Map();
    inboxState.recentPartners.forEach((p) => { if (p && p.uid) map.set(p.uid, p); });
    items.forEach((it) => {
      if (!it || it.isSystem || !it.uidNum || !it.from) return;
      if (!map.has(it.uidNum)) map.set(it.uidNum, { uid: it.uidNum, name: it.from });
    });
    inboxState.recentPartners = Array.from(map.values()).slice(0, 10);
  }

  function isInboxAdminAccount(uidNum, name) {
    return String(uidNum || '') === '1000' || String(name || '').trim().toLowerCase() === 'clover';
  }

  // 与官方 UI-Switcher.js 一致：写入 ui_preference=1（默认版 / 新版 UI）
  function ensureYaohuoModernUiCookie() {
    try {
      const exp = new Date(Date.now() + 31536e6).toUTCString();
      document.cookie = `ui_preference=1; path=/; expires=${exp}; SameSite=Lax`;
    } catch (_) {}
  }

  // 将任意站内信箱 / 帖子 / 用户链接规范化为新版简洁路径（去除怀旧版 siteid/classid 冗余参数）
  function normalizeModernInboxUrl(rawHref) {
    if (!rawHref) return '';
    try {
      const u = new URL(rawHref, location.origin);
      if (u.origin !== location.origin) return rawHref;
      const p = u.pathname.toLowerCase();
      if (p.endsWith('/bbs/book_view.aspx')) {
        const id = u.searchParams.get('id');
        if (id) return `/bbs-${id}.html`;
      }
      if (p.endsWith('/bbs/messagelist.aspx')) {
        const qs = new URLSearchParams();
        const types = u.searchParams.get('types');
        const issystem = u.searchParams.get('issystem');
        const key = u.searchParams.get('key');
        const page = u.searchParams.get('page');
        if (types === '0' || types === '2') qs.set('types', types);
        if (types !== '2' && (issystem === '0' || issystem === '1')) qs.set('issystem', issystem);
        if (key) qs.set('key', key);
        if (page && Number(page) > 1) qs.set('page', page);
        const s = qs.toString();
        return s ? `/bbs/messagelist.aspx?${s}` : '/bbs/messagelist.aspx';
      }
      if (p.endsWith('/bbs/messagelist_view.aspx')) {
        const qs = new URLSearchParams();
        const types = u.searchParams.get('types');
        const id = u.searchParams.get('id');
        const issystem = u.searchParams.get('issystem');
        if (types) qs.set('types', types);
        if (id) qs.set('id', id);
        if (issystem !== null && issystem !== '') qs.set('issystem', issystem);
        const s = qs.toString();
        return s ? `/bbs/messagelist_view.aspx?${s}` : '/bbs/messagelist_view.aspx';
      }
      if (p.endsWith('/bbs/messagelist_add.aspx')) {
        const to = u.searchParams.get('touserid') || u.searchParams.get('toid');
        return to ? `/bbs/messagelist_add.aspx?touserid=${encodeURIComponent(to)}` : '/bbs/messagelist_add.aspx';
      }
      if (p.endsWith('/bbs/userinfo.aspx')) {
        const to = u.searchParams.get('touserid');
        return to ? `/bbs/userinfo.aspx?touserid=${encodeURIComponent(to)}` : '/bbs/userinfo.aspx';
      }
      return u.pathname + u.search + u.hash;
    } catch (_) {
      return rawHref;
    }
  }

  // 非管理态下按真实联系人聚合重复消息（1 个妖友 = 1 条会话，系统通知保持独立条目）
  function groupInboxConversationRows(items) {
    const result = [];
    const byPartner = new Map();
    items.forEach((m, origIdx) => {
      if (m.isSystem) {
        result.push({ ...m, _origIdx: origIdx, _groupedCount: m.msgCount || 1 });
        return;
      }
      const pKey = m.uidNum
        ? `uid:${m.uidNum}`
        : (m.from ? `name:${m.from.trim().toLowerCase()}` : `id:${m.id || origIdx}`);
      const prev = byPartner.get(pKey);
      if (!prev) {
        const entry = { ...m, _origIdx: origIdx, _groupedCount: Math.max(1, m.msgCount || 1) };
        byPartner.set(pKey, entry);
        result.push(entry);
      } else {
        prev._groupedCount += Math.max(1, m.msgCount || 1);
        if (m.unread) prev.unread = true;
        if (m.uidNum && !prev.uidNum) {
          prev.uidNum = m.uidNum;
          prev.uid = m.uid || `(${m.uidNum})`;
        }
      }
    });
    return result;
  }

  function filterInboxDetailEntries(entries, mode) {
    if (!Array.isArray(entries)) return [];
    if (!mode || mode === 'all') return entries.map((e, origIdx) => ({ e, origIdx }));
    const kept = [];
    let pendingDate = null;
    entries.forEach((e, origIdx) => {
      if (e.kind === 'date') {
        pendingDate = { e, origIdx };
        return;
      }
      const isNoticeEntry = e.kind === 'notice' || !!e.isNoticePlain;
      const match = mode === 'notice' ? isNoticeEntry : !isNoticeEntry;
      if (match) {
        if (pendingDate) {
          kept.push(pendingDate);
          pendingDate = null;
        }
        kept.push({ e, origIdx });
      }
    });
    return kept;
  }

  // 组合 API 标题缓存：用列表页(messagelist.aspx)里的真实标题补全 #chatList 中缺失标题的旧版「原因：」系统气泡
  const inboxTitleCache = new Map();

  function upgradePlainNoticeWithTitle(entry, title) {
    const t = String(title || '').trim();
    if (!t) return entry;
    const rawBody = String(entry.plainText || '').trim();
    const reasonMatch = rawBody.match(/^原因[:：]\s*([\s\S]*)$/);
    const reason = reasonMatch ? reasonMatch[1].trim() : rawBody;
    let headName = '';
    let headAction = '';
    let head = t;
    const rewardM = t.match(/^(?:恭喜[，,]?\s*)?([^\s，,]+?)\s*奖励(?:了您)?\s*(\d+)\s*个?妖晶/);
    const rmbM = t.match(/系统向您入款\s*RMB[:：]?\s*([0-9.]+)/i);
    if (rewardM) {
      headName = rewardM[1];
      headAction = `奖励了您 ${rewardM[2]} 妖晶`;
      head = `${headName} ${headAction}`;
    } else if (rmbM) {
      headName = '系统';
      headAction = `入款 RMB ${rmbM[1]}`;
      head = `系统入款 RMB ${rmbM[1]}`;
    } else {
      const sp = parseSystemRowSummary(t);
      if (sp) {
        headName = sp.actor;
        headAction = sp.action;
      }
    }
    const rows = [];
    if (reason) rows.push({ k: '说明', vHtml: escHtml(reason) });
    return {
      kind: 'notice',
      id: entry.id,
      sender: entry.sender,
      dateKey: entry.dateKey,
      minute: entry.minute,
      readonly: entry.readonly,
      head,
      headName,
      headAction,
      postTitle: '',
      quoteHtml: '',
      leadHtml: '',
      subHtml: '',
      bodyHtml: !reason && !reasonMatch && rawBody && rawBody !== t ? entry.html : '',
      opponentHtml: '',
      rows,
      actions: [],
      bodyFallback: '',
      plainText: reason ? `${head}（${reason}）` : head,
      time: entry.time,
      isAnchor: entry.isAnchor
    };
  }

  function applyCachedTitlesToDetail(detail) {
    if (!detail || !Array.isArray(detail.entries)) return false;
    let changed = false;
    detail.entries = detail.entries.map((en) => {
      if (en.kind === 'bubble' && en.isNoticePlain && en.id) {
        const cached = inboxTitleCache.get(String(en.id));
        if (cached) {
          changed = true;
          return upgradePlainNoticeWithTitle(en, cached);
        }
      }
      return en;
    });
    return changed;
  }

  async function hydrateInboxNoticeEntries(detail) {
    if (!detail || !Array.isArray(detail.entries) || !detail.partnerId) return;
    const missing = detail.entries.filter((en) => en.kind === 'bubble' && en.isNoticePlain && en.id && !inboxTitleCache.has(String(en.id)));
    if (!missing.length) return;
    const missingSet = new Set(missing.map((en) => String(en.id)));
    const keyParam = isInboxAdminAccount(detail.partnerId, detail.partnerName) ? '1000' : detail.partnerId;
    try {
      // 并行最多查前 3 页带 key 的收件箱列表，为裸露的「原因：」系统消息补齐真实标题
      for (let p = 1; p <= 3 && missingSet.size > 0; p++) {
        const parsed = await fetchInboxPageRaw('0', '', p, keyParam);
        parsed.items.forEach((it) => {
          if (it.id && it.text) {
            inboxTitleCache.set(String(it.id), it.text);
            missingSet.delete(String(it.id));
          }
        });
        if (p >= parsed.totalPages) break;
      }
      if (inboxState.detail === detail && applyCachedTitlesToDetail(detail)) {
        renderInboxModal();
      }
    } catch (_) {}
  }

  async function inboxPostAction(url, params = {}) {
    const tokenRes = await fetch(`${location.origin}/bbs/messagelist_del.aspx?action=csrftoken`, {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    const tokenJson = await tokenRes.json();
    if (!tokenJson || !tokenJson.success || !tokenJson.token) {
      throw new Error((tokenJson && tokenJson.message) || '获取安全令牌失败');
    }
    const body = new URLSearchParams();
    Object.keys(params).forEach((k) => {
      if (params[k] !== undefined && params[k] !== null) body.set(k, String(params[k]));
    });
    body.set('ajax', '1');
    body.set('__CSRFToken', tokenJson.token);
    const res = await fetch(`${location.origin}${url}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: body.toString()
    });
    const data = await res.json();
    if (!data || !data.success) {
      throw new Error((data && data.message) || '操作失败，请重试');
    }
    return data;
  }

  const INBOX_UNREAD_SESSION_KEY = STORAGE_PREFIX + 'inbox-unread';

  function detectPageInboxUnread() {
    try {
      const countEl = document.querySelector('.msglist-tabs .msglist-count');
      if (countEl) {
        const n = parseInt(countEl.textContent, 10);
        if (!isNaN(n)) return Math.max(0, n);
      }
      // 优先精准识别妖火经典页/列表页顶部的「收到X封飞鸽传书」提醒条（数字在「飞鸽」之前！）
      const bannerNodes = document.querySelectorAll('.newMessage, a[href*="/bbs/messagelist.aspx"]');
      for (const el of bannerNodes) {
        if (el.closest('#yh-next-app')) continue;
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt) continue;
        const m =
          txt.match(/收到\s*(\d+)\s*(?:封|条)?\s*(?:飞鸽|新消息|短消息|站内信)/) ||
          txt.match(/(\d+)\s*(?:封|条)\s*(?:飞鸽|未读|新消息)/) ||
          txt.match(/[(（]\s*(\d+)\s*[)）]/) ||
          txt.match(/(?:新消息|未读|信箱|飞鸽)[^\d]{0,3}(\d+)/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n) && n > 0) return n;
        }
        if (el.classList && el.classList.contains('newMessage') && /飞鸽|新消息|未读/.test(txt)) {
          return 1;
        }
      }
      const cached = JSON.parse(sessionStorage.getItem(INBOX_UNREAD_SESSION_KEY) || 'null');
      if (cached && typeof cached.n === 'number' && (Date.now() - cached.ts) < 180000) {
        return Math.max(0, cached.n);
      }
    } catch (_) {}
    return typeof state.inboxUnread === 'number' ? state.inboxUnread : 0;
  }

  function updateDockInboxBadge(count) {
    const n = Math.max(0, Number(count) || 0);
    state.inboxUnread = n;
    try { sessionStorage.setItem(INBOX_UNREAD_SESSION_KEY, JSON.stringify({ n, ts: Date.now() })); } catch (_) {}
    const scope = appRoot || bottomNavBar;
    if (scope) {
      scope.querySelectorAll('[data-dock-inbox]').forEach((el) => {
        let badge = el.querySelector('.yhn-dock-badge');
        if (n > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'yhn-dock-badge';
            el.appendChild(badge);
          }
          badge.textContent = n > 99 ? '99+' : String(n);
        } else if (badge) {
          badge.remove();
        }
      });
    }
    // 当用户在弹框里把未读清零后，顺手隐藏原站顶部的旧「收到X封飞鸽传书」提示条
    if (n === 0) {
      document.querySelectorAll('.newMessage').forEach((el) => {
        if (!el.closest('#yh-next-app')) el.style.display = 'none';
      });
    }
  }

  function parseInboxListDoc(doc, types) {
    const items = [];
    let unreadCount = 0;
    const countEl = doc.querySelector('.msglist-tabs .msglist-count');
    if (countEl) {
      const n = parseInt(countEl.textContent, 10);
      if (!isNaN(n)) unreadCount = Math.max(0, n);
    }

    const clearLabel = doc.querySelector('#msglistPage')?.getAttribute('data-clear-label') || (types === '2' ? '发件箱' : '收件箱');

    // 1) 新版 Modern UI (a.msglist-row)：收件箱(types=0)与发件箱(types=2)共享同一套结构（.msglist-from + .msglist-uid）
    const srcTypes = String(types || '0');
    doc.querySelectorAll('a.msglist-row').forEach((a) => {
      const href = a.getAttribute('href') || '';
      const id = a.getAttribute('data-message-id') || ((href.match(/[?&]id=(\d+)/) || [])[1] || '');
      const text = (a.querySelector('.msglist-text') || a).textContent.trim();
      const from = a.querySelector('.msglist-from') ? a.querySelector('.msglist-from').textContent.trim() : '';
      const uidRaw = a.querySelector('.msglist-uid') ? a.querySelector('.msglist-uid').textContent.trim() : '';
      const uidNum = (uidRaw.match(/(\d+)/) || [])[1] || '';
      const timeEl = a.querySelector('.msglist-time');
      const time = timeEl ? timeEl.textContent.trim() : '';
      const fullTime = timeEl ? (timeEl.getAttribute('title') || time) : '';
      const unread = a.classList.contains('is-unread');
      const isSystem = srcTypes !== '2' && (from === '系统' || !uidRaw);
      const sysParsed = isSystem ? parseSystemRowSummary(text) : null;
      const msgCount = parseInt(a.getAttribute('data-message-count') || '1', 10) || 1;
      if (text) {
        if (id && isSystem) inboxTitleCache.set(String(id), text);
        items.push({
          id, href, text,
          from: from || (isSystem ? '系统' : ''),
          uid: uidRaw, uidNum, time, fullTime, unread, isSystem, sysParsed,
          msgCount, sourceTypes: srcTypes, isSentLatest: srcTypes === '2'
        });
      }
    });

    // 2) 经典版兜底解析（仅在服务端返回怀旧 HTML 时生效，绝不把发件箱人名兜底为“发件”）
    if (!items.length) {
      const seen = new Set();
      doc.querySelectorAll('a[href*="messagelist_view.aspx"]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        if (!href || seen.has(href)) return;
        seen.add(href);
        const id = (href.match(/[?&]id=(\d+)/) || [])[1] || '';
        const text = (a.textContent || '').trim();
        if (!text) return;
        const row = a.closest('.line1, .line2, .listdata, li, tr, div') || a.parentElement;
        const rowTxt = row ? (row.textContent || '').replace(/\s+/g, ' ').trim() : '';
        const unread = srcTypes !== '2' && (/未读|\bnew\b|新/i.test(rowTxt) || !!(row && row.querySelector('img[src*="new"], .unread, b, strong')));
        const timeMatch = rowTxt.match(/\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}|\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}|\d+(?:分钟|小时|天)前/);
        const time = timeMatch ? timeMatch[0] : '';
        const userAnchor = row && row.querySelector('a[href*="userinfo.aspx"], a[href*="touserid="]');
        const uidFromLink = userAnchor ? ((userAnchor.getAttribute('href') || '').match(/touserid=(\d+)/i) || [])[1] || '' : '';
        const fromMatch = rowTxt.match(/(?:来自|发信人|收信人|收件人|发给|给)[:：]?\s*([^\s(（]+)/);
        const rawFrom = (userAnchor && userAnchor.textContent.trim())
          || (fromMatch ? fromMatch[1] : (/系统/.test(rowTxt) && srcTypes !== '2' ? '系统' : ''));
        const from = rawFrom.replace(/\d{4}[/-]\d{1,2}[/-]\d{1,2}.*$/, '').trim();
        const uidNum = uidFromLink || ((rowTxt.match(/[(（](\d{3,10})[)）]/) || [])[1] || '');
        const isSystem = srcTypes !== '2' && from === '系统';
        const sysParsed = isSystem ? parseSystemRowSummary(text) : null;
        items.push({
          id, href, text, from,
          uid: uidNum ? `(${uidNum})` : '', uidNum,
          time, fullTime: time, unread, isSystem, sysParsed,
          msgCount: 1, sourceTypes: srcTypes, isSentLatest: srcTypes === '2'
        });
      });
    }

    if (!countEl && types === '0') {
      unreadCount = items.filter((it) => it.unread).length;
    }

    let page = 1;
    let totalPages = 1;
    const curEl = doc.querySelector('.modern-pagination-page-display');
    const totEl = doc.querySelector('.modern-pagination-total');
    if (curEl) {
      const p = parseInt(curEl.textContent, 10);
      if (!isNaN(p) && p > 0) page = p;
    }
    if (totEl) {
      const m = (totEl.textContent || '').match(/(\d+)/);
      if (m) totalPages = Math.max(1, parseInt(m[1], 10));
    } else {
      const bodyTxt = (doc.body && doc.body.textContent) || '';
      const pm = bodyTxt.match(/(\d+)\s*\/\s*(\d+)\s*页/);
      if (pm) {
        page = Math.max(1, parseInt(pm[1], 10));
        totalPages = Math.max(1, parseInt(pm[2], 10));
      }
    }
    return { items, unreadCount, page, totalPages, clearLabel };
  }

  function sanitizeInboxHtml(container) {
    if (!container) return '';
    const clone = container.cloneNode(true);
    clone.querySelectorAll('script, style, iframe, form').forEach((n) => n.remove());
    // 修复妖火通知预览截断导致的残缺 [img]<a href="...png">...</a>… 显示
    clone.querySelectorAll('a').forEach((a) => {
      const prev = a.previousSibling;
      const href = (a.getAttribute('href') || '').trim();
      if (prev && prev.nodeType === 3 && /\[img\]\s*$/i.test(prev.nodeValue || '')) {
        prev.nodeValue = prev.nodeValue.replace(/\[img\]\s*$/i, '');
        const next = a.nextSibling;
        if (next && next.nodeType === 3 && /^\s*[…\.]{1,3}\s*$/.test(next.nodeValue || '')) {
          next.nodeValue = '';
        }
        if (/^https?:\/\/.+\.(?:png|jpe?g|gif|webp|bmp|avif)(?:[?#].*)?$/i.test(href)) {
          const img = document.createElement('img');
          img.src = href;
          img.referrerPolicy = 'no-referrer';
          img.className = 'yhn-ic-pic';
          img.setAttribute('loading', 'lazy');
          a.replaceWith(img);
        } else {
          const tag = document.createElement('span');
          tag.className = 'yhn-ic-img-tag';
          tag.textContent = '[图片]';
          a.replaceWith(tag);
        }
        return;
      }
      if (/^javascript:/i.test(href)) {
        a.removeAttribute('href');
      } else if (href) {
        a.setAttribute('href', href.startsWith('http') ? href : (href.startsWith('/') ? href : `/${href}`));
        a.setAttribute('data-inbox-link', '1');
      }
    });
    clone.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (!img.getAttribute('referrerpolicy')) img.setAttribute('referrerpolicy', 'no-referrer');
      if (/face\/|emoji|emoticon/i.test(src) || img.classList.contains('is-inline') || img.classList.contains('is-face')) {
        img.classList.add('yhn-ic-inline-img');
      } else {
        img.classList.add('yhn-ic-pic');
        img.setAttribute('loading', 'lazy');
      }
    });
    return clone.innerHTML;
  }

  function parseInboxDetailDoc(doc, fallbackTitle, url) {
    const pageEl = doc.querySelector('#msgviewPage');
    const messageId = pageEl?.getAttribute('data-message-id') || ((String(url || '').match(/[?&]id=(\d+)/) || [])[1] || '');
    const partnerName = doc.querySelector('.msgview-name')?.textContent.trim() || pageEl?.getAttribute('data-partner-name') || fallbackTitle || '消息详情';
    const partnerUid = doc.querySelector('.msgview-uid')?.textContent.trim() || '';
    const partnerHref = doc.querySelector('.msgview-partner')?.getAttribute('href') || '';
    const entries = [];

    const chatList = doc.querySelector('#chatList');
    if (chatList) {
      let lastDateKey = '';
      let pendingDateEntry = null;
      Array.from(chatList.children).forEach((el) => {
        if (el.classList.contains('chat-date')) {
          const dt = (el.textContent || '').trim();
          const dk = el.getAttribute('data-date') || dt;
          if (dt && dk !== lastDateKey) {
            pendingDateEntry = { kind: 'date', key: dk, text: dt };
          }
          return;
        }
        if (!el.classList.contains('chat-msg')) return;
        const msgDateKey = el.getAttribute('data-date') || '';
        if (pendingDateEntry) {
          entries.push(pendingDateEntry);
          lastDateKey = pendingDateEntry.key;
          pendingDateEntry = null;
        } else if (msgDateKey && msgDateKey !== lastDateKey) {
          lastDateKey = msgDateKey;
        }
        const msgId = el.getAttribute('data-message-id') || '';
        const sender = el.getAttribute('data-sender') || '';
        const minute = parseInt(el.getAttribute('data-minute') || '0', 10) || 0;
        const readonly = el.getAttribute('data-readonly') === '1';
        const time = el.querySelector('.chat-time')?.textContent.trim() || '';
        const isOut = el.classList.contains('chat-msg--out');
        const isNoticePlain = el.classList.contains('chat-msg--notice') && !el.classList.contains('chat-msg--card');
        const isAnchor = el.classList.contains('is-anchor') || el.classList.contains('is-highlighted');
        const noticeCard = el.querySelector('.notice-card');
        if (noticeCard) {
          const headEl = noticeCard.querySelector('.notice-card-head');
          const headName = headEl?.querySelector('.notice-card-name')?.textContent.trim() || '';
          const headAction = headEl?.querySelector('.notice-card-action')?.textContent.trim() || '';
          const head = headEl ? headEl.textContent.trim() : '';
          const postTitle = noticeCard.querySelector('.notice-card-post')?.textContent.trim() || '';
          const quoteEl = noticeCard.querySelector('.notice-card-quote');
          const quoteHtml = quoteEl ? sanitizeInboxHtml(quoteEl) : '';
          const leadEl = noticeCard.querySelector('.notice-card-lead');
          const leadHtml = leadEl ? sanitizeInboxHtml(leadEl) : '';
          const subEl = noticeCard.querySelector('.notice-card-sub');
          const subHtml = subEl ? sanitizeInboxHtml(subEl) : '';
          const bodyEl = noticeCard.querySelector('.notice-card-body');
          const bodyHtml = bodyEl ? sanitizeInboxHtml(bodyEl) : '';
          const opponentEl = noticeCard.querySelector('.notice-card-opponent');
          const opponentHtml = opponentEl ? sanitizeInboxHtml(opponentEl) : '';
          const rows = [];
          noticeCard.querySelectorAll('.notice-card-rows dt').forEach((dt) => {
            const dd = dt.nextElementSibling;
            rows.push({ k: dt.textContent.trim(), vHtml: dd ? sanitizeInboxHtml(dd) : '' });
          });
          const actions = [];
          noticeCard.querySelectorAll('.notice-card-actions a').forEach((a) => {
            actions.push({ text: a.textContent.trim(), href: a.getAttribute('href') || '' });
          });
          const hasStructured = !!(postTitle || quoteHtml || leadHtml || subHtml || bodyHtml || opponentHtml || rows.length);
          const mainEl = noticeCard.querySelector('.notice-card-main');
          const bodyFallback = !hasStructured ? sanitizeInboxHtml(mainEl || noticeCard) : '';
          const plainText = noticeCard.textContent.replace(/\s+/g, ' ').trim();
          entries.push({
            kind: 'notice', id: msgId, sender, dateKey: msgDateKey, minute, readonly, head, headName, headAction,
            postTitle, quoteHtml, leadHtml, subHtml, bodyHtml, opponentHtml,
            rows, actions, bodyFallback, plainText, time, isAnchor
          });
        } else {
          const bubble = el.querySelector('.chat-bubble') || el;
          const plainText = bubble.textContent.replace(/\s+/g, ' ').trim();
          entries.push({ kind: 'bubble', id: msgId, sender, dateKey: msgDateKey, minute, readonly, isOut, isNoticePlain, html: sanitizeInboxHtml(bubble), plainText, time, isAnchor });
        }
      });
      // 对齐原版 MessageView.js 的 5 分钟连续同发信人聚合（短信/iMessage 连发气泡分组）
      const sameGroup = (a, b) => !!(
        a && b && a.kind === 'bubble' && b.kind === 'bubble' &&
        !a.isNoticePlain && !b.isNoticePlain &&
        a.sender && a.sender === b.sender &&
        a.dateKey && a.dateKey === b.dateKey &&
        b.minute - a.minute >= 0 && b.minute - a.minute <= 5
      );
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].kind !== 'bubble') continue;
        entries[i].runStart = !sameGroup(entries[i - 1], entries[i]);
        entries[i].runEnd = !sameGroup(entries[i], entries[i + 1]);
      }
    }

    const isClassicFallback = !chatList || !entries.length;
    const formEl = doc.querySelector('#msgviewForm, form[action*="messagelist_add"]');
    let composerAction = '';
    let composerFields = null;
    if (formEl) {
      composerAction = formEl.getAttribute('action') || '/bbs/messagelist_add.aspx';
      composerFields = {};
      formEl.querySelectorAll('input[type="hidden"][name]').forEach((inp) => {
        composerFields[inp.name] = inp.value || '';
      });
    }

    let partnerId = pageEl?.getAttribute('data-partner-id') || '';
    let finalPartnerName = partnerName;
    let finalPartnerUid = partnerUid;
    let finalPartnerHref = partnerHref;

    // 无论新版还是怀旧版，统一尽可能提取对方 partnerId / 主页链接，保证双向加载与回信框可用
    const anyUserLink = doc.querySelector('.msgview-partner, .content a[href*="touserid="], a[href*="userinfo.aspx?touserid="], a[href*="messagelist_add.aspx?touserid="]');
    if (anyUserLink) {
      const um = (anyUserLink.getAttribute('href') || '').match(/touserid=(\d+)/i);
      if (um && !partnerId) partnerId = um[1];
      if (!finalPartnerHref && /userinfo\.aspx/i.test(anyUserLink.getAttribute('href') || '')) {
        finalPartnerHref = anyUserLink.getAttribute('href') || '';
      }
    }
    if (!partnerId && composerFields) {
      partnerId = composerFields.toid || composerFields.touseridlist || '';
    }
    if (!partnerId && finalPartnerUid) {
      const uidm = finalPartnerUid.match(/(\d+)/);
      if (uidm) partnerId = uidm[1];
    }
    if (partnerId && !finalPartnerUid) finalPartnerUid = `(${partnerId})`;

    // 经典版详情兜底：提取干净的发件人/UID/时间/纯正文（剔除冗余“发件人/时间/内容”元信息）
    if (isClassicFallback) {
      const userLink = doc.querySelector('.content a[href*="touserid="], a[href*="userinfo.aspx?touserid="]');
      if (userLink) {
        const linkName = (userLink.textContent || '').trim();
        if (linkName) finalPartnerName = linkName;
        if (!finalPartnerHref) finalPartnerHref = userLink.getAttribute('href') || '';
      }

      const contentEl = doc.querySelector('.content, .msgview-page, .listdata, .bbscontent') || doc.body;
      if (contentEl) {
        const rawHtml = sanitizeInboxHtml(contentEl);
        const rawTxt = contentEl.textContent || '';
        const timeMatch = rawTxt.match(/时间[:：]\s*(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/);
        const classicTime = timeMatch ? timeMatch[1].replace(/^\d{4}[/-]/, '') : '';
        // 只保留「内容：」后面的纯对话正文，去掉顶部的标题/发件人/时间头
        let cleanHtml = rawHtml;
        const bodySplit = rawHtml.match(/内容[:：]\s*([\s\S]*)$/);
        if (bodySplit && bodySplit[1].trim()) {
          cleanHtml = bodySplit[1].trim();
        }
        const isOutClassic = /[?&]types=2\b/.test(String(url || ''));
        const plainText = parseHtmlToDoc(`<div>${cleanHtml}</div>`).body.textContent.replace(/\s+/g, ' ').trim();
        entries.push({
          kind: 'bubble',
          id: messageId,
          readonly: true,
          isOut: isOutClassic,
          isNoticePlain: false,
          runStart: true,
          runEnd: true,
          html: cleanHtml,
          plainText,
          time: classicTime,
          isAnchor: true
        });
      }
    }

    // 只要是真实用户（非系统号 0），即使怀旧版/发件箱页面未输出 #msgviewForm，也自动构造官方写信字段展示回信框
    const canReply = !!(composerFields || (partnerId && partnerId !== '0' && finalPartnerName !== '系统'));
    if (canReply && !composerFields) {
      composerAction = '/bbs/messagelist_add.aspx';
      composerFields = { action: 'gomod', touseridlist: partnerId, toid: partnerId, types: '0', issystem: '0' };
    }

    const startEl = doc.querySelector('#msgviewStart');
    const olderEl = doc.querySelector('#msgviewOlder');
    const newerEl = doc.querySelector('#msgviewNewer');
    const hasOlder = !!(olderEl && !olderEl.hidden);
    const hasNewer = !!(newerEl && !newerEl.hidden);
    const reachedStart = !hasOlder && !!(startEl && !startEl.hidden);

    return {
      messageId, partnerId,
      partnerName: finalPartnerName,
      partnerUid: finalPartnerUid,
      partnerHref: finalPartnerHref,
      url, entries, reachedStart, hasOlder, hasNewer,
      isClassicFallback, canReply, composerAction, composerFields
    };
  }

  async function sendInboxChatReply(content) {
    const d = inboxState.detail;
    const text = String(content || '').trim();
    if (!d || !d.composerFields || !text || inboxState.busy) return;
    inboxState.busy = true;
    renderInboxModal();
    const fetchFreshToken = async () => {
      const tokenRes = await fetch(`${location.origin}/bbs/messagelist_del.aspx?action=csrftoken`, {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const tokenJson = await tokenRes.json();
      return (tokenJson && tokenJson.success && tokenJson.token) ? tokenJson.token : '';
    };
    const doPost = async (csrfOverride = '') => {
      const body = new URLSearchParams();
      Object.keys(d.composerFields).forEach((k) => body.set(k, d.composerFields[k]));
      if (csrfOverride) body.set('__CSRFToken', csrfOverride);
      body.set('content', text);
      body.set('ajax', '1');
      const actionUrl = (d.composerAction || '/bbs/messagelist_add.aspx').startsWith('http')
        ? d.composerAction
        : `${location.origin}${(d.composerAction || '/bbs/messagelist_add.aspx').startsWith('/') ? '' : '/'}${d.composerAction || '/bbs/messagelist_add.aspx'}`;
      const res = await fetch(actionUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: body.toString()
      });
      return (await res.text()).trim();
    };
    try {
      if (!d.composerFields.__CSRFToken) {
        const tok = await fetchFreshToken();
        if (tok) d.composerFields.__CSRFToken = tok;
      }
      let respText = await doPost();
      if (/CSRFERR/i.test(respText)) {
        const tok = await fetchFreshToken();
        if (tok) {
          d.composerFields.__CSRFToken = tok;
          respText = await doPost(tok);
        }
      }
      if (/^OK$/i.test(respText) || respText.includes('发送成功')) {
        inboxState.busy = false;
        inboxState.draftText = '';
        showToast('发送成功', 'success');
        await openInboxConversation({ href: d.url, from: d.partnerName, uidNum: d.partnerId, unread: false }, true);
      } else {
        throw new Error(mapInboxSendError(respText));
      }
    } catch (err) {
      inboxState.busy = false;
      showToast(err.message || '发送失败', 'error');
      renderInboxModal();
    }
  }

  async function openInboxCompose(prefillUid = '') {
    const listBody = inboxOverlay && inboxOverlay.querySelector('.yhn-inbox-body');
    if (listBody && inboxState.view === 'list') inboxState.listScrollTop = listBody.scrollTop;
    inboxState.view = 'compose';
    inboxState.transitionDir = 'push';
    inboxState.confirmAction = null;
    inboxState.confirmSingleDelId = '';
    inboxState.compose = {
      to: String(prefillUid || '').trim(),
      content: '',
      fields: null,
      action: '/bbs/messagelist_add.aspx',
      loading: true
    };
    renderInboxModal();
    setTimeout(() => {
      const target = prefillUid
        ? inboxOverlay.querySelector('.yhn-ic-compose-body')
        : inboxOverlay.querySelector('.yhn-ic-compose-to');
      target?.focus();
    }, 40);
    try {
      const res = await fetch(`${location.origin}/bbs/messagelist_add.aspx`, { credentials: 'same-origin', cache: 'no-store' });
      const doc = parseHtmlToDoc(await res.text());
      const formEl = doc.querySelector('#msgaddForm, form[action*="messagelist_add"]');
      const fields = {};
      if (formEl) {
        inboxState.compose.action = formEl.getAttribute('action') || '/bbs/messagelist_add.aspx';
        formEl.querySelectorAll('input[type="hidden"][name]').forEach((inp) => {
          fields[inp.name] = inp.value || '';
        });
      }
      if (!fields.action) fields.action = 'gomod';
      inboxState.compose.fields = fields;
      inboxState.compose.loading = false;
    } catch (err) {
      inboxState.compose.loading = false;
      showToast('初始化写信表单失败，可点击右上角在原页写信', 'warning');
    }
    if (inboxState.view === 'compose') renderInboxModal();
  }

  async function sendInboxNewMessage() {
    const c = inboxState.compose;
    const rawTo = String(c.to || '').trim();
    const text = String(c.content || '').trim();
    if (!rawTo) return showToast('请填写收件人 ID', 'warning');
    if (!text) return showToast('请输入消息内容', 'warning');
    if (inboxState.busy) return;
    const normalizedTo = rawTo.toLowerCase() === 'all'
      ? 'all'
      : rawTo.split(/[\s\u3000.,，、;；]+/).filter(Boolean).join(',');
    if (!normalizedTo) return showToast('收件人 ID 格式无效', 'warning');

    inboxState.busy = true;
    renderInboxModal();
    const doPost = async (csrfOverride = '') => {
      const body = new URLSearchParams();
      const fields = c.fields || { action: 'gomod' };
      Object.keys(fields).forEach((k) => body.set(k, fields[k]));
      if (csrfOverride) body.set('__CSRFToken', csrfOverride);
      body.set('touseridlist', normalizedTo);
      body.set('content', text);
      body.set('ajax', '1');
      const actionUrl = c.action.startsWith('http')
        ? c.action
        : `${location.origin}${c.action.startsWith('/') ? '' : '/'}${c.action}`;
      const res = await fetch(actionUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: body.toString()
      });
      return (await res.text()).trim();
    };
    try {
      let respText = await doPost();
      if (/CSRFERR/i.test(respText) || !c.fields || !c.fields.__CSRFToken) {
        const tokenRes = await fetch(`${location.origin}/bbs/messagelist_del.aspx?action=csrftoken`, {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const tokenJson = await tokenRes.json();
        if (tokenJson && tokenJson.success && tokenJson.token) {
          if (!c.fields) c.fields = { action: 'gomod' };
          c.fields.__CSRFToken = tokenJson.token;
          respText = await doPost(tokenJson.token);
        }
      }
      if (/^OK$/i.test(respText) || respText.includes('发送成功')) {
        inboxState.busy = false;
        inboxState.compose.to = '';
        inboxState.compose.content = '';
        showToast('发送成功', 'success');
        inboxState.transitionDir = 'pop';
        await fetchInboxTab('chat', 1, '');
      } else {
        throw new Error(mapInboxSendError(respText));
      }
    } catch (err) {
      inboxState.busy = false;
      showToast(err.message || '发送失败', 'error');
      renderInboxModal();
    }
  }

  function getInboxAvatarColor(name) {
    const palette = [
      'linear-gradient(180deg, #38a0ff, #007aff)',
      'linear-gradient(180deg, #4cd964, #28b946)',
      'linear-gradient(180deg, #ffad33, #ff8f00)',
      'linear-gradient(180deg, #c66ef0, #a343d6)',
      'linear-gradient(180deg, #ff5c7c, #ff2d55)',
      'linear-gradient(180deg, #7472e8, #5856d6)',
      'linear-gradient(180deg, #2ed8d0, #00b8af)'
    ];
    let hash = 0;
    const s = String(name || '妖');
    for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
    return palette[Math.abs(hash) % palette.length];
  }

  function getInboxNoticeTone(label) {
    const t = String(label || '');
    if (/打赏|妖晶|礼金|获胜|中奖|奖励|红包|金币/.test(t)) return 'is-warm';
    if (/删|警告|禁言|封禁|扣除|违规|拒绝/.test(t)) return 'is-alert';
    if (/通过|成功|好友|关注|同意/.test(t)) return 'is-ok';
    return 'is-info';
  }

  function renderInboxListSkeleton() {
    return `<div class="yhn-inbox-skel-list" aria-hidden="true">${Array.from({ length: 6 }, (_, i) => `
      <div class="yhn-inbox-skel-row">
        <span class="yhn-skel-ava"></span>
        <span class="yhn-skel-col">
          <span class="yhn-skel-line" style="width:${34 + (i % 3) * 14}%"></span>
          <span class="yhn-skel-line is-sub" style="width:${72 + (i % 2) * 18}%"></span>
        </span>
      </div>
    `).join('')}</div>`;
  }

  function renderInboxChatSkeleton() {
    return `<div class="yhn-inbox-skel-chat" aria-hidden="true">
      <div class="yhn-skel-bbl is-in" style="width:62%"></div>
      <div class="yhn-skel-bbl is-out" style="width:48%"></div>
      <div class="yhn-skel-bbl is-in" style="width:74%"></div>
      <div class="yhn-skel-bbl is-out" style="width:54%"></div>
    </div>`;
  }

  function closeInboxModal() {
    if (!inboxOverlay || inboxOverlay.style.display === 'none') return;
    inboxOverlay.classList.remove('is-open');
    inboxOverlay.style.display = 'none';
    inboxState.confirmAction = null;
    inboxState.confirmSingleDelId = '';
    inboxState.activeMsgIdx = -1;
    inboxState.transitionDir = '';
    const sheet = inboxOverlay.querySelector('.yhn-inbox-sheet');
    if (sheet) {
      sheet.style.transform = '';
      sheet.style.maxHeight = '';
      sheet.style.height = '';
    }
  }

  function handleInboxEscape() {
    if (inboxState.confirmAction) {
      inboxState.confirmAction = null;
      renderInboxModal();
      return;
    }
    if (inboxState.activeMsgIdx !== -1 || inboxState.confirmSingleDelId) {
      inboxState.activeMsgIdx = -1;
      inboxState.confirmSingleDelId = '';
      renderInboxModal();
      return;
    }
    if (inboxState.view === 'detail' || inboxState.view === 'compose') {
      inboxState.view = 'list';
      inboxState.transitionDir = 'pop';
      renderInboxModal();
      return;
    }
    if (inboxState.searchOpen && !inboxState.key) {
      inboxState.searchOpen = false;
      renderInboxModal();
      return;
    }
    closeInboxModal();
  }

  function syncInboxViewport() {
    if (!inboxOverlay || inboxOverlay.style.display === 'none') return;
    const sheet = inboxOverlay.querySelector('.yhn-inbox-sheet');
    if (!sheet) return;
    if (window.innerWidth > 640 || !window.visualViewport) {
      sheet.style.height = '';
      sheet.style.maxHeight = '';
      return;
    }
    const vv = window.visualViewport;
    const kbOpen = window.innerHeight - vv.height > 110;
    if (kbOpen) {
      const avail = Math.max(280, Math.floor(vv.height - 12));
      sheet.style.height = `${avail}px`;
      sheet.style.maxHeight = `${avail}px`;
    } else {
      sheet.style.height = '';
      sheet.style.maxHeight = '';
    }
  }

  function renderInboxConfirmBar() {
    const c = inboxState.confirmAction;
    if (!c) return '';
    return `
      <div class="yhn-inbox-confirm">
        <span class="yhn-inbox-confirm-txt">${escHtml(c.label)}</span>
        <div class="yhn-inbox-confirm-acts">
          <button type="button" class="yhn-inbox-foot-btn" data-inbox-confirm-cancel="1" ${inboxState.busy ? 'disabled' : ''}>取消</button>
          <button type="button" class="yhn-inbox-danger-btn" data-inbox-confirm-ok="1" ${inboxState.busy ? 'disabled' : ''}>${inboxState.busy ? '处理中...' : '确认'}</button>
        </div>
      </div>
    `;
  }

  function renderInboxModal() {
    if (!inboxOverlay) return;
    const wasHidden = inboxOverlay.style.display === 'none' || !inboxOverlay.style.display;
    const prevBody = inboxOverlay.querySelector('.yhn-inbox-body');
    const prevInput = inboxOverlay.querySelector('.yhn-ic-input');
    const prevInputFocused = !!(prevInput && document.activeElement === prevInput);
    if (prevInput) inboxState.draftText = prevInput.value;
    const prevComposeTo = inboxOverlay.querySelector('.yhn-ic-compose-to');
    const prevComposeBody = inboxOverlay.querySelector('.yhn-ic-compose-body');
    if (prevComposeTo) inboxState.compose.to = prevComposeTo.value;
    if (prevComposeBody) inboxState.compose.content = prevComposeBody.value;
    const prevDetailScroll = prevBody && inboxState.view === 'detail' ? prevBody.scrollTop : 0;
    if (prevBody && inboxState.view === 'list' && !inboxState.loading) {
      inboxState.listScrollTop = prevBody.scrollTop;
    }

    inboxOverlay.style.display = 'flex';
    const fullUrl = normalizeModernInboxUrl(`/bbs/messagelist.aspx?types=${inboxState.types}${inboxState.issystem !== '' ? `&issystem=${inboxState.issystem}` : ''}${inboxState.key ? `&key=${encodeURIComponent(inboxState.key)}` : ''}`);
    const viewAnimCls = inboxState.transitionDir ? `yhn-inbox-anim-${inboxState.transitionDir}` : '';
    inboxState.transitionDir = '';

    if (inboxState.view === 'compose') {
      const c = inboxState.compose;
      const canSend = !inboxState.busy && !c.loading && !!c.to.trim() && !!c.content.trim();
      const composeExtUrl = normalizeModernInboxUrl(c.to.trim() && /^\d+$/.test(c.to.trim()) ? `/bbs/messagelist_add.aspx?touserid=${c.to.trim()}` : '/bbs/messagelist_add.aspx');
      const chipsHtml = inboxState.recentPartners.length
        ? `<div class="yhn-ic-compose-chips">
            <span class="yhn-ic-compose-chips-lbl">最近联系</span>
            <div class="yhn-ic-compose-chips-list">${inboxState.recentPartners.map((p) => {
              const active = c.to.split(/[\s\u3000.,，、;；]+/).includes(p.uid);
              return `<button type="button" class="yhn-ic-partner-chip ${active ? 'is-active' : ''}" data-inbox-pick-uid="${escHtml(p.uid)}"><span class="yhn-ic-chip-ava" style="background:${getInboxAvatarColor(p.name)}">${escHtml(p.name.slice(0, 1))}</span><span>${escHtml(p.name)}</span></button>`;
            }).join('')}</div>
          </div>`
        : '';
      inboxOverlay.innerHTML = `
        <div class="yhn-inbox-box yhn-inbox-sheet">
          <div class="yhn-inbox-handle" aria-hidden="true"></div>
          <div class="yhn-inbox-head">
            <button type="button" class="yhn-inbox-back" data-inbox-back="1">${INBOX_ICONS.back}<span>取消</span></button>
            <div class="yhn-inbox-title-wrap"><span class="yhn-inbox-title">新信息</span></div>
            <div class="yhn-inbox-head-acts">
              <a class="yhn-inbox-icon-btn" href="${escHtml(composeExtUrl)}" target="_blank" data-inbox-modern-link="1" title="在新版原页写信（支持传图）">${INBOX_ICONS.external}</a>
              <button type="button" class="yhn-inbox-icon-btn" data-close-inbox="1" title="关闭">${INBOX_ICONS.close}</button>
            </div>
          </div>
          <form class="yhn-ic-compose-form ${viewAnimCls}" data-inbox-compose-form="1">
            <div class="yhn-ic-compose-row">
              <label class="yhn-ic-compose-lbl" for="yhnInboxComposeTo">收件人</label>
              <input id="yhnInboxComposeTo" type="text" class="yhn-ic-compose-to" value="${escHtml(c.to)}" placeholder="输入对方 ID（多个用空格或逗号隔开）" inputmode="numeric" autocomplete="off" ${inboxState.busy ? 'disabled' : ''}>
            </div>
            ${chipsHtml}
            <div class="yhn-ic-compose-body-wrap">
              <textarea class="yhn-ic-compose-body" placeholder="写点什么…" maxlength="2000" ${inboxState.busy ? 'disabled' : ''}>${escHtml(c.content)}</textarea>
            </div>
            <div class="yhn-inbox-foot yhn-ic-compose-foot">
              <span class="yhn-ic-compose-cnt">${c.loading ? '准备中...' : `${c.content.length} / 2000`}</span>
              <button type="submit" class="yhn-ic-compose-submit" ${canSend ? '' : 'disabled'}>${inboxState.busy ? '发送中...' : '发送'}</button>
            </div>
          </form>
        </div>
      `;
      if (wasHidden) requestAnimationFrame(() => inboxOverlay.classList.add('is-open'));
      syncInboxViewport();
      return;
    }

    if (inboxState.view === 'detail') {
      const d = inboxState.detail;
      const isSysPartner = !d || d.partnerName === '系统' || (!d.partnerUid && !d.composerFields && d.entries.every((en) => en.kind === 'notice' || en.kind === 'date' || en.isNoticePlain));
      const isAdminPartner = !!(d && !isSysPartner && isInboxAdminAccount(d.partnerId, d.partnerName));
      const partnerAvaBg = d && !isSysPartner ? getInboxAvatarColor(d.partnerName) : '';
      const partnerAvaInner = isSysPartner ? INBOX_ICONS.bellSm : escHtml((d?.partnerName || '妖').slice(0, 1));
      const chatCount = d ? d.entries.filter((en) => en.kind === 'bubble' && !en.isNoticePlain).length : 0;
      const noticeCount = d ? d.entries.filter((en) => en.kind === 'notice' || en.isNoticePlain).length : 0;
      const isMixedThread = chatCount > 0 && noticeCount > 0;
      const activeDetailFilter = isMixedThread ? (inboxState.detailFilter || 'all') : 'all';
      const visibleEntries = d ? filterInboxDetailEntries(d.entries, activeDetailFilter) : [];
      const detailFilterBarHtml = isMixedThread
        ? `
          <div class="yhn-ic-detail-bar">
            <div class="yhn-inbox-seg yhn-inbox-seg-3" role="tablist">
              <button type="button" class="yhn-inbox-seg-btn ${activeDetailFilter === 'chat' ? 'is-active' : ''}" data-inbox-detail-filter="chat">私信 (${chatCount})</button>
              <button type="button" class="yhn-inbox-seg-btn ${activeDetailFilter === 'notice' ? 'is-active' : ''}" data-inbox-detail-filter="notice">系统通知 (${noticeCount})</button>
              <button type="button" class="yhn-inbox-seg-btn ${activeDetailFilter === 'all' ? 'is-active' : ''}" data-inbox-detail-filter="all">全部</button>
            </div>
          </div>
        `
        : '';
      const startBadgeHtml = d
        ? (d.hasOlder && d.partnerId && d.entries.some((en) => en.id)
          ? `<div class="yhn-ic-start"><button type="button" class="yhn-ic-load-more" data-inbox-load-older="1" ${inboxState.busy ? 'disabled' : ''}>${inboxState.busy ? '加载中...' : '加载更早消息'}</button></div>`
          : (d.reachedStart ? `<div class="yhn-ic-start"><span>已到达对话开头</span></div>` : ''))
        : '';
      const newerBadgeHtml = d && d.hasNewer && d.partnerId && d.entries.some((en) => en.id)
        ? `<div class="yhn-ic-start"><button type="button" class="yhn-ic-load-more" data-inbox-load-newer="1" ${inboxState.busy ? 'disabled' : ''}>${inboxState.busy ? '加载中...' : '加载更新消息'}</button></div>`
        : '';
      const bodyHtml = inboxState.loading || !d
        ? renderInboxChatSkeleton()
        : `<div class="yhn-inbox-chat ${viewAnimCls}">${startBadgeHtml}${visibleEntries.map(({ e, origIdx: idx }) => {
            if (e.kind === 'date') return `<div class="yhn-ic-date"><span>${escHtml(e.text)}</span></div>`;
            const isDelConfirm = e.id && inboxState.confirmSingleDelId === e.id;
            const msgTools = `
              <span class="yhn-ic-tools">
                <button type="button" class="yhn-ic-tool-btn" data-inbox-copy="${idx}" title="复制内容">复制</button>
                ${e.id && !e.readonly ? `<button type="button" class="yhn-ic-tool-btn ${isDelConfirm ? 'is-danger' : ''}" data-inbox-del-one="${escHtml(e.id)}">${isDelConfirm ? '确认删除' : '删除'}</button>` : ''}
              </span>
            `;
            if (e.kind === 'notice') {
              const isNoticeSelected = inboxState.activeMsgIdx === idx || isDelConfirm;
              const postLinkAct = e.actions.find((a) => /bbs-\d+\.html|book_view\.aspx/i.test(a.href || '')) || e.actions[0];
              const noticeAvatarBg = e.headName ? getInboxAvatarColor(e.headName) : '';
              const noticeAvatarInner = e.headName ? escHtml(e.headName.slice(0, 1)) : INBOX_ICONS.bellSm;
              const pillLabel = e.headAction || '系统通知';
              const pillTone = getInboxNoticeTone(pillLabel || e.head);
              return `
                <div class="yhn-ic-notice ${e.isAnchor ? 'is-anchor' : ''} ${isNoticeSelected ? 'is-selected' : ''}" data-inbox-msg-idx="${idx}">
                  <div class="yhn-ic-notice-top">
                    <span class="yhn-ic-notice-ava ${e.headName ? '' : 'is-sys'}" ${noticeAvatarBg ? `style="background:${noticeAvatarBg}"` : ''}>${noticeAvatarInner}</span>
                    <div class="yhn-ic-notice-head-col">
                      ${(e.headName || e.headAction)
                        ? `<div class="yhn-ic-notice-head"><span class="yhn-ic-notice-name">${escHtml(e.headName)}</span><span class="yhn-ic-notice-pill ${pillTone}">${escHtml(pillLabel)}</span></div>`
                        : (e.head ? `<div class="yhn-ic-notice-head"><span class="yhn-ic-notice-title">${escHtml(e.head)}</span></div>` : '')}
                    </div>
                    <span class="yhn-ic-time">${escHtml(e.time)}</span>
                  </div>
                  <div class="yhn-ic-notice-inner">
                    ${e.postTitle
                      ? (postLinkAct
                        ? `<a class="yhn-ic-notice-post is-link" href="${escHtml(postLinkAct.href)}" data-inbox-link="1"><span class="yhn-ic-post-ico">${INBOX_ICONS.doc}</span><span class="yhn-ic-post-txt">${escHtml(e.postTitle)}</span><span class="yhn-ic-post-arrow">${INBOX_ICONS.chevronRight}</span></a>`
                        : `<div class="yhn-ic-notice-post"><span class="yhn-ic-post-ico">${INBOX_ICONS.doc}</span><span class="yhn-ic-post-txt">${escHtml(e.postTitle)}</span></div>`)
                      : ''}
                    ${e.quoteHtml ? `<div class="yhn-ic-notice-quote">${e.quoteHtml}</div>` : ''}
                    ${e.leadHtml ? `<div class="yhn-ic-notice-lead">${e.leadHtml}</div>` : ''}
                    ${e.subHtml ? `<div class="yhn-ic-notice-sub">${e.subHtml}</div>` : ''}
                    ${e.opponentHtml ? `<div class="yhn-ic-notice-sub">${e.opponentHtml}</div>` : ''}
                    ${e.bodyHtml ? `<div class="yhn-ic-notice-body">${e.bodyHtml}</div>` : ''}
                    ${e.rows.length ? `<dl class="yhn-ic-notice-rows">${e.rows.map((r) => `<div class="yhn-ic-notice-row"><dt>${escHtml(r.k)}</dt><dd>${r.vHtml}</dd></div>`).join('')}</dl>` : ''}
                    ${e.bodyFallback ? `<div class="yhn-ic-notice-body">${e.bodyFallback}</div>` : ''}
                  </div>
                  ${e.actions.length ? `
                    <div class="yhn-ic-notice-bar">
                      ${e.actions.map((act, ai) => {
                        const isReplyAct = /book_re\.aspx/i.test(act.href || '') || /回复/.test(act.text || '');
                        return `<a class="yhn-ic-bar-btn ${ai === 0 ? 'is-primary' : ''}" href="${escHtml(act.href)}" data-inbox-link="1">${escHtml(isReplyAct && act.text === '查看回复' ? '定位到回复' : act.text)}</a>`;
                      }).join('')}
                    </div>
                  ` : ''}
                  <div class="yhn-ic-notice-tools-row">${msgTools}</div>
                </div>
              `;
            }
            const isSelected = inboxState.activeMsgIdx === idx || isDelConfirm;
            const runCls = `${e.runStart !== false ? 'is-run-start' : ''} ${e.runEnd !== false ? 'is-run-end' : ''}`;
            return `
              <div class="yhn-ic-msg ${e.isNoticePlain ? 'is-sys-note' : (e.isOut ? 'is-out' : 'is-in')} ${runCls} ${e.isAnchor ? 'is-anchor' : ''} ${isSelected ? 'is-selected' : ''}" data-inbox-msg-idx="${idx}">
                <div class="yhn-ic-bubble">${e.html}</div>
                ${(e.runEnd !== false || isSelected) ? `<div class="yhn-ic-meta-row"><span class="yhn-ic-time">${escHtml(e.time)}</span>${msgTools}</div>` : ''}
              </div>
            `;
          }).join('')}${newerBadgeHtml}</div>`;

      const detailModernUrl = d && d.url ? normalizeModernInboxUrl(d.url) : '';
      const partnerModernHref = d && d.partnerHref ? normalizeModernInboxUrl(d.partnerHref) : '';
      const hasDraft = !!String(inboxState.draftText || '').trim();
      // 浏览「系统通知」子视图时不展示私信框，避免把回复系统通知误发给管理员 Clover(1000)
      const showComposer = !!(d && d.composerFields && activeDetailFilter !== 'notice');
      const detailFootHtml = renderInboxConfirmBar() || (showComposer
        ? `
          <form class="yhn-ic-composer" data-inbox-send-form="1">
            <div class="yhn-ic-composer-pill">
              <textarea class="yhn-ic-input" rows="1" placeholder="发消息给 ${escHtml(d.partnerName || '对方')}..." maxlength="2000" ${inboxState.busy ? 'disabled' : ''}></textarea>
              <button type="submit" class="yhn-ic-send-btn ${hasDraft ? 'is-ready' : ''}" aria-label="发送" title="发送消息" ${inboxState.busy || !hasDraft ? 'disabled' : ''}>${inboxState.busy ? '<span class="yhn-ic-send-spin"></span>' : INBOX_ICONS.send}</button>
            </div>
          </form>
        `
        : `
          <div class="yhn-inbox-foot">
            <button type="button" class="yhn-inbox-foot-btn" data-inbox-back="1">${INBOX_ICONS.back}<span>消息列表</span></button>
            <div class="yhn-inbox-manage-right">
              ${isMixedThread && d && d.composerFields ? `<button type="button" class="yhn-inbox-foot-btn" data-inbox-detail-filter="chat">给 ${escHtml(d.partnerName)} 发私信</button>` : ''}
              ${detailModernUrl ? `<a class="yhn-inbox-foot-primary" href="${escHtml(detailModernUrl)}" target="_blank" data-inbox-modern-link="1"><span>新版原页</span>${INBOX_ICONS.external}</a>` : ''}
            </div>
          </div>
        `);

      const adminHeadBadge = isAdminPartner ? '<span class="yhn-inbox-admin-tag">管理员</span>' : '';
      inboxOverlay.innerHTML = `
        <div class="yhn-inbox-box yhn-inbox-sheet">
          <div class="yhn-inbox-handle" aria-hidden="true"></div>
          <div class="yhn-inbox-head">
            <button type="button" class="yhn-inbox-back" data-inbox-back="1">${INBOX_ICONS.back}<span>返回</span></button>
            <div class="yhn-inbox-title-wrap">
              ${partnerModernHref
                ? `<a class="yhn-inbox-identity is-link" href="${escHtml(partnerModernHref)}" target="_blank" data-inbox-modern-link="1"><span class="yhn-inbox-head-ava ${isSysPartner ? 'is-sys' : ''}" ${partnerAvaBg ? `style="background:${partnerAvaBg}"` : ''}>${partnerAvaInner}</span><span class="yhn-inbox-identity-txt"><span class="yhn-inbox-title">${escHtml(d.partnerName)}${adminHeadBadge}</span>${d.partnerUid ? `<span class="yhn-inbox-uid-sub">${escHtml(d.partnerUid)}</span>` : ''}</span></a>`
                : `<span class="yhn-inbox-identity"><span class="yhn-inbox-head-ava ${isSysPartner ? 'is-sys' : ''}" ${partnerAvaBg ? `style="background:${partnerAvaBg}"` : ''}>${partnerAvaInner}</span><span class="yhn-inbox-identity-txt"><span class="yhn-inbox-title">${escHtml(d ? d.partnerName : '消息详情')}${adminHeadBadge}</span>${d && d.partnerUid ? `<span class="yhn-inbox-uid-sub">${escHtml(d.partnerUid)}</span>` : ''}</span></span>`}
            </div>
            <div class="yhn-inbox-head-acts">
              ${detailModernUrl ? `<a class="yhn-inbox-icon-btn" href="${escHtml(detailModernUrl)}" target="_blank" data-inbox-modern-link="1" title="在新版原页打开（支持传图）">${INBOX_ICONS.external}</a>` : ''}
              ${d && d.messageId ? `<button type="button" class="yhn-inbox-icon-btn is-danger-ghost" data-inbox-clear-chat="1" title="清空此对话">${INBOX_ICONS.trash}</button>` : ''}
              <button type="button" class="yhn-inbox-icon-btn" data-close-inbox="1" title="关闭">${INBOX_ICONS.close}</button>
            </div>
          </div>
          ${detailFilterBarHtml}
          <div class="yhn-inbox-body">${bodyHtml}</div>
          ${detailFootHtml}
        </div>
      `;
      if (wasHidden) requestAnimationFrame(() => inboxOverlay.classList.add('is-open'));
      const newInput = inboxOverlay.querySelector('.yhn-ic-input');
      if (newInput && inboxState.draftText) {
        newInput.value = inboxState.draftText;
        newInput.style.height = 'auto';
        newInput.style.height = Math.min(96, newInput.scrollHeight) + 'px';
        if (prevInputFocused) {
          newInput.focus();
          newInput.selectionStart = newInput.selectionEnd = newInput.value.length;
        }
      }
      const bodyEl = inboxOverlay.querySelector('.yhn-inbox-body');
      const mode = inboxState.scrollMode || 'keep';
      inboxState.scrollMode = 'keep';
      if (bodyEl) {
        if (mode === 'anchor') {
          const anchor = bodyEl.querySelector('.is-anchor');
          requestAnimationFrame(() => {
            if (anchor) {
              anchor.scrollIntoView({ block: 'center', behavior: 'auto' });
              anchor.classList.add('yhn-ic-anchor-pulse');
              setTimeout(() => anchor.classList.remove('yhn-ic-anchor-pulse'), 1400);
            } else {
              bodyEl.scrollTop = bodyEl.scrollHeight;
            }
          });
        } else if (mode === 'bottom') {
          requestAnimationFrame(() => { bodyEl.scrollTop = bodyEl.scrollHeight; });
        } else if (mode === 'prepend') {
          requestAnimationFrame(() => {
            const delta = bodyEl.scrollHeight - (inboxState.prevScrollHeight || 0);
            bodyEl.scrollTop = Math.max(0, (inboxState.prevScrollTop || 0) + delta);
          });
        } else {
          bodyEl.scrollTop = prevDetailScroll;
        }
      }
      syncInboxViewport();
      return;
    }

    const selectableIds = inboxState.items.map((m) => m.id).filter(Boolean);
    const allSelected = selectableIds.length > 0 && selectableIds.every((id) => inboxState.selectedIds.has(id));
    const selectedCount = inboxState.selectedIds.size;

    const groupedPreview = groupInboxConversationRows(inboxState.items);
    const hasUnfolded = inboxState.managing && inboxState.items.length > groupedPreview.length;
    const displayItems = inboxState.managing
      ? inboxState.items.map((m, i) => ({ ...m, _origIdx: i, _groupedCount: m.msgCount || 1 }))
      : groupedPreview;
    const manageTipHtml = hasUnfolded
      ? `<div class="yhn-inbox-manage-tip">已展开全部 ${inboxState.items.length} 条单条记录，可精准勾选删除</div>`
      : '';

    const listHtml = inboxState.loading
      ? renderInboxListSkeleton()
      : (displayItems.length
        ? `<div class="yhn-inbox-list ${viewAnimCls}">${displayItems.map((m) => {
            const idx = m._origIdx;
            const checked = m.id && inboxState.selectedIds.has(m.id);
            const isSentRow = !!m.isSentLatest;
            const sysActor = m.isSystem && m.sysParsed ? m.sysParsed : null;
            const displayName = sysActor
              ? sysActor.actor
              : (m.from || (m.isSystem ? '系统通知' : (isSentRow ? '已发送消息' : '站内信')));
            const useMonogram = !!(sysActor || (!m.isSystem && m.from));
            const isAdminRow = !m.isSystem && isInboxAdminAccount(m.uidNum, m.from);
            const avatarBg = useMonogram ? getInboxAvatarColor(displayName) : '';
            const avatarInner = useMonogram
              ? escHtml(displayName.slice(0, 1))
              : (m.isSystem ? INBOX_ICONS.bell : INBOX_ICONS.paperPlane);
            const cornerBadge = isSentRow && useMonogram
              ? `<span class="yhn-inbox-ava-sub is-sent" title="我发出的消息">${INBOX_ICONS.outArrow}</span>`
              : '';
            const previewStr = sysActor ? sysActor.action : m.text;
            const badgeCnt = m._groupedCount || m.msgCount || 1;
            return `
              <button type="button" class="yhn-inbox-row ${m.unread ? 'is-unread' : ''} ${checked ? 'is-selected' : ''}" data-inbox-open="${idx}">
                <span class="yhn-inbox-lead-slot">
                  ${inboxState.managing
                    ? `<span class="yhn-inbox-chk ${checked ? 'is-checked' : ''}" aria-hidden="true">${checked ? INBOX_ICONS.check : ''}</span>`
                    : (m.unread ? '<span class="yhn-inbox-dot" aria-label="未读"></span>' : '')}
                </span>
                <span class="yhn-inbox-ava-wrap">
                  <span class="yhn-inbox-avatar ${useMonogram ? '' : 'is-sys'}" ${avatarBg ? `style="background:${avatarBg}"` : ''}>${avatarInner}</span>
                  ${cornerBadge}
                </span>
                <span class="yhn-inbox-row-main">
                  <span class="yhn-inbox-row-top">
                    <span class="yhn-inbox-from">
                      ${escHtml(displayName)}${!sysActor && m.uid ? `<span class="yhn-inbox-uid">${escHtml(m.uid)}</span>` : ''}${isAdminRow ? '<span class="yhn-inbox-admin-tag">管理员</span>' : ''}${sysActor ? `<span class="yhn-inbox-row-tag ${sysActor.tone}">${escHtml(sysActor.tag)}</span>` : ''}${badgeCnt > 1 ? `<span class="yhn-inbox-msgcnt">${badgeCnt}</span>` : ''}
                    </span>
                    <span class="yhn-inbox-time-wrap" title="${escHtml(m.fullTime)}"><span class="yhn-inbox-time">${escHtml(m.time)}</span>${INBOX_ICONS.chevronRight}</span>
                  </span>
                  <span class="yhn-inbox-preview"><span class="yhn-inbox-text">${isSentRow ? '<span class="yhn-inbox-me-prefix">我：</span>' : ''}${escHtml(previewStr)}</span></span>
                </span>
              </button>
            `;
          }).join('')}</div>`
        : `<div class="yhn-inbox-empty">
            <div class="yhn-inbox-empty-ico">${inboxState.key ? INBOX_ICONS.emptySearch : INBOX_ICONS.emptyMail}</div>
            <div class="yhn-inbox-empty-title">${inboxState.key ? `未找到「${escHtml(inboxState.key)}」` : '暂无消息'}</div>
            <div class="yhn-inbox-empty-sub">${inboxState.key ? '换个关键词试试，或清除搜索条件' : '收到新的站内私信或系统提醒会在这里显示'}</div>
          </div>`);

    const clearText = inboxState.tab === 'sent'
      ? '发件箱'
      : (inboxState.tab === 'notice' ? '系统通知' : (inboxState.tab === 'chat' ? '收件私信' : inboxState.clearLabel || '收件箱'));

    let footHtml = renderInboxConfirmBar();
    if (!footHtml && inboxState.managing) {
      footHtml = `
        <div class="yhn-inbox-foot yhn-inbox-manage-foot">
          <button type="button" class="yhn-inbox-foot-btn" data-inbox-select-all="1">${allSelected ? '取消全选' : '全选本页'}</button>
          <div class="yhn-inbox-manage-right">
            <button type="button" class="yhn-inbox-foot-btn is-danger-text" data-inbox-clear-list="${escHtml(clearText)}">清空${escHtml(clearText)}</button>
            <button type="button" class="yhn-inbox-danger-btn" data-inbox-del-selected="1" ${selectedCount === 0 ? 'disabled' : ''}>删除所选${selectedCount > 0 ? ` (${selectedCount})` : ''}</button>
          </div>
        </div>
      `;
    } else if (!footHtml && inboxState.totalPages > 1) {
      footHtml = `
        <div class="yhn-inbox-foot yhn-inbox-pager">
          <button type="button" class="yhn-inbox-foot-btn" data-inbox-page="${inboxState.page - 1}" ${inboxState.page <= 1 ? 'disabled' : ''}>上一页</button>
          <span class="yhn-inbox-page-info">${inboxState.page} / ${inboxState.totalPages}</span>
          <button type="button" class="yhn-inbox-foot-btn" data-inbox-page="${inboxState.page + 1}" ${inboxState.page >= inboxState.totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      `;
    }

    inboxOverlay.innerHTML = `
      <div class="yhn-inbox-box yhn-inbox-sheet">
        <div class="yhn-inbox-handle" aria-hidden="true"></div>
        <div class="yhn-inbox-head">
          <div class="yhn-inbox-brand">
            <span class="yhn-inbox-brand-title">信息</span>
            ${inboxState.unreadCount > 0 ? `<span class="yhn-inbox-cnt">${inboxState.unreadCount > 99 ? '99+' : inboxState.unreadCount}</span>` : ''}
          </div>
          <div class="yhn-inbox-head-acts">
            <button type="button" class="yhn-inbox-icon-btn ${inboxState.searchOpen || inboxState.key ? 'is-on' : ''}" data-inbox-toggle-search="1" title="搜索消息">${INBOX_ICONS.search}</button>
            <button type="button" class="yhn-inbox-icon-btn" data-inbox-compose="1" title="写新私信">${INBOX_ICONS.compose}</button>
            <button type="button" class="yhn-inbox-icon-btn ${inboxState.loading ? 'is-spin' : ''}" data-inbox-refresh="1" title="刷新">${INBOX_ICONS.refresh}</button>
            <button type="button" class="yhn-inbox-icon-btn" data-close-inbox="1" title="关闭">${INBOX_ICONS.close}</button>
          </div>
        </div>
        ${inboxState.searchOpen || inboxState.key ? `
          <form class="yhn-inbox-search-bar" data-inbox-search-form="1">
            <div class="yhn-inbox-search-field">
              <span class="yhn-inbox-search-ico">${INBOX_ICONS.search}</span>
              <input type="search" class="yhn-inbox-search-input" value="${escHtml(inboxState.key)}" placeholder="搜索消息、昵称或 ID" autocomplete="off">
              ${inboxState.key ? `<button type="button" class="yhn-inbox-search-clear" data-inbox-search-clear="1" title="清除搜索">${INBOX_ICONS.close}</button>` : ''}
            </div>
            <button type="submit" class="yhn-inbox-search-go">搜索</button>
          </form>
        ` : ''}
        <div class="yhn-inbox-subbar">
          <div class="yhn-inbox-seg yhn-inbox-seg-4" role="tablist">
            <button type="button" class="yhn-inbox-seg-btn ${inboxState.tab === 'all' ? 'is-active' : ''}" data-inbox-tab="all">全部</button>
            <button type="button" class="yhn-inbox-seg-btn ${inboxState.tab === 'chat' ? 'is-active' : ''}" data-inbox-tab="chat">私信</button>
            <button type="button" class="yhn-inbox-seg-btn ${inboxState.tab === 'notice' ? 'is-active' : ''}" data-inbox-tab="notice">通知</button>
            <button type="button" class="yhn-inbox-seg-btn ${inboxState.tab === 'sent' ? 'is-active' : ''}" data-inbox-tab="sent">已发</button>
          </div>
          <div class="yhn-inbox-subacts">
            ${inboxState.tab !== 'sent' && inboxState.unreadCount > 0 && !inboxState.managing
              ? `<button type="button" class="yhn-inbox-text-btn" data-inbox-read-all="1" ${inboxState.busy ? 'disabled' : ''}>全部已读</button>`
              : ''}
            <button type="button" class="yhn-inbox-text-btn ${inboxState.managing ? 'is-done' : ''}" data-inbox-toggle-manage="1">${inboxState.managing ? '完成' : '管理'}</button>
            ${!inboxState.managing ? `<a class="yhn-inbox-ext-link" href="${escHtml(fullUrl)}" target="_blank" data-inbox-modern-link="1" title="在新版原页打开完整信箱">${INBOX_ICONS.external}</a>` : ''}
          </div>
        </div>
        ${manageTipHtml}
        <div class="yhn-inbox-body">${listHtml}</div>
        ${footHtml}
      </div>
    `;
    if (wasHidden) requestAnimationFrame(() => inboxOverlay.classList.add('is-open'));
    const bodyEl = inboxOverlay.querySelector('.yhn-inbox-body');
    if (bodyEl && !inboxState.loading && inboxState.listScrollTop > 0) {
      bodyEl.scrollTop = inboxState.listScrollTop;
    }
    syncInboxViewport();
  }

  async function fetchInboxPageRaw(types, issystem, page, key) {
    const qs = new URLSearchParams();
    qs.set('types', String(types || '0'));
    if (issystem !== '' && String(types || '0') === '0') qs.set('issystem', String(issystem));
    if (key) qs.set('key', key);
    if (page > 1) qs.set('page', String(page));
    const res = await fetch(`${location.origin}/bbs/messagelist.aspx?${qs.toString()}`, { credentials: 'same-origin' });
    const doc = parseHtmlToDoc(await res.text());
    return parseInboxListDoc(doc, String(types || '0'));
  }

  async function fetchInboxTab(tab = inboxState.tab, page = 1, key = inboxState.key) {
    const t = ['all', 'chat', 'notice', 'sent'].includes(tab) ? tab : 'all';
    inboxState.view = 'list';
    inboxState.tab = t;
    inboxState.types = t === 'sent' ? '2' : '0';
    inboxState.issystem = t === 'notice' ? '1' : (t === 'chat' ? '0' : '');
    inboxState.page = Math.max(1, Number(page) || 1);
    inboxState.key = String(key ?? '').trim();
    inboxState.selectedIds.clear();
    inboxState.confirmAction = null;
    inboxState.confirmSingleDelId = '';
    inboxState.activeMsgIdx = -1;
    inboxState.listScrollTop = 0;
    inboxState.loading = true;
    renderInboxModal();
    try {
      if (t === 'chat' && inboxState.page === 1 && !inboxState.key) {
        // 组合 API：并行拉取收件私信(types=0&issystem=0) + 发件箱(types=2)，按联系人去重并按最新消息 ID 排序
        const [inChat, outChat] = await Promise.all([
          fetchInboxPageRaw('0', '0', 1, ''),
          fetchInboxPageRaw('2', '', 1, '').catch(() => ({ items: [] }))
        ]);
        recordInboxPartners(inChat.items);
        recordInboxPartners(outChat.items);
        const byPartner = new Map();
        const mergeItem = (it) => {
          const pKey = it.uidNum ? `uid:${it.uidNum}` : (it.from ? `name:${it.from}` : `id:${it.id}`);
          const prev = byPartner.get(pKey);
          if (!prev) {
            byPartner.set(pKey, { ...it });
            return;
          }
          const curId = Number(it.id) || 0;
          const prevId = Number(prev.id) || 0;
          const unread = !!(prev.unread || it.unread);
          const msgCount = Math.max(prev.msgCount || 1, it.msgCount || 1);
          if (curId > prevId) {
            byPartner.set(pKey, { ...it, unread, msgCount });
          } else {
            prev.unread = unread;
            prev.msgCount = msgCount;
          }
        };
        inChat.items.forEach(mergeItem);
        outChat.items.forEach(mergeItem);
        const merged = Array.from(byPartner.values()).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        inboxState.items = merged;
        inboxState.page = inChat.page;
        inboxState.totalPages = inChat.totalPages;
        inboxState.clearLabel = inChat.clearLabel || '聊天消息';
      } else {
        const parsed = await fetchInboxPageRaw(inboxState.types, inboxState.issystem, inboxState.page, inboxState.key);
        recordInboxPartners(parsed.items);
        inboxState.items = parsed.items;
        inboxState.page = parsed.page;
        inboxState.totalPages = parsed.totalPages;
        inboxState.clearLabel = parsed.clearLabel || (inboxState.types === '2' ? '发件箱' : '收件箱');
        if (t === 'all' && !inboxState.key) {
          inboxState.unreadCount = parsed.unreadCount;
          updateDockInboxBadge(parsed.unreadCount);
        }
      }
      inboxState.loading = false;
      renderInboxModal();
    } catch (e) {
      console.error('[Yaohuo Kit] fetchInboxTab error:', e);
      inboxState.loading = false;
      showToast('加载信箱失败', 'error');
      closeInboxModal();
    }
  }

  function fetchInboxList(types = inboxState.types, issystem = inboxState.issystem, page = 1, key = inboxState.key) {
    const tab = String(types) === '2' ? 'sent' : (String(issystem) === '1' ? 'notice' : (String(issystem) === '0' ? 'chat' : 'all'));
    return fetchInboxTab(tab, page, key);
  }

  async function openInboxConversation(item, scrollToBottom = false) {
    if (!item || !item.href) return;
    if (!scrollToBottom) {
      const listBody = inboxOverlay && inboxOverlay.querySelector('.yhn-inbox-body');
      if (listBody && inboxState.view === 'list') inboxState.listScrollTop = listBody.scrollTop;
      inboxState.draftText = '';
      inboxState.activeMsgIdx = -1;
      inboxState.confirmSingleDelId = '';
      inboxState.confirmAction = null;
      inboxState.transitionDir = 'push';
    }
    inboxState.view = 'detail';
    inboxState.scrollMode = scrollToBottom ? 'bottom' : 'anchor';
    if (!scrollToBottom) {
      inboxState.detail = null;
      inboxState.loading = true;
      renderInboxModal();
    }
    try {
      const absUrl = item.href.startsWith('http') ? item.href : `${location.origin}${item.href.startsWith('/') ? '' : '/'}${item.href}`;
      const res = await fetch(absUrl, { credentials: 'same-origin' });
      const doc = parseHtmlToDoc(await res.text());
      const detail = parseInboxDetailDoc(doc, item.from, item.href);
      // 兜底继承列表项已知的对方 UID，确保怀旧版/发件箱也必有 partnerId 与回信框
      if (!detail.partnerId && item.uidNum) {
        detail.partnerId = item.uidNum;
        if (!detail.partnerUid) detail.partnerUid = `(${item.uidNum})`;
      }
      if (!detail.composerFields && detail.partnerId && detail.partnerId !== '0' && detail.partnerName !== '系统') {
        detail.canReply = true;
        detail.composerAction = '/bbs/messagelist_add.aspx';
        detail.composerFields = { action: 'gomod', touseridlist: detail.partnerId, toid: detail.partnerId, types: '0', issystem: '0' };
      }
      // 若移动端/怀旧版 GET 只返回了单条经典页面，自动通过官方 loadLatest JSON 接口（含 CSRF 令牌）拉取完整双方聊天记录与新版通知卡
      if (detail.isClassicFallback && detail.partnerId) {
        const classicAnchor = detail.entries.find((en) => en.kind === 'bubble') || null;
        try {
          const histData = await inboxPostAction('/bbs/messagelist_view.aspx', {
            action: 'loadLatest',
            partnerId: detail.partnerId
          });
          if (histData && histData.html) {
            const fragDoc = parseHtmlToDoc(`<div id="chatList">${histData.html}</div>`);
            const fullParsed = parseInboxDetailDoc(fragDoc, detail.partnerName, detail.url);
            if (fullParsed.entries.length) {
              const targetId = String(item.id || detail.messageId || '');
              const matched = targetId && fullParsed.entries.find((en) => String(en.id) === targetId);
              if (matched) {
                fullParsed.entries.forEach((en) => { en.isAnchor = String(en.id) === targetId; });
                detail.entries = fullParsed.entries;
              } else if (classicAnchor) {
                // 防止管理员 Clover(1000) 等高频账号的新近系统通知把点击的历史私信顶出首屏：保留当前锚点消息置顶展示
                fullParsed.entries.forEach((en) => { en.isAnchor = false; });
                detail.entries = [{ ...classicAnchor, isAnchor: true }, ...fullParsed.entries];
              } else {
                detail.entries = fullParsed.entries;
              }
              detail.isClassicFallback = false;
              detail.hasOlder = !!histData.hasOlder;
              detail.hasNewer = false;
              detail.reachedStart = !histData.hasOlder;
            }
          }
        } catch (_) {}
      }
      // 同步命中已有缓存标题（秒级将「原因：感谢支持 / 原因：」升级为完整通知卡）
      applyCachedTitlesToDetail(detail);
      // 精准锚定用户点击的该条消息
      const clickedId = String(item.id || detail.messageId || '');
      if (clickedId && detail.entries.some((en) => String(en.id) === clickedId)) {
        detail.entries.forEach((en) => { en.isAnchor = String(en.id) === clickedId; });
      }
      inboxState.detail = detail;
      const hasChatBbl = detail.entries.some((en) => en.kind === 'bubble' && !en.isNoticePlain);
      const hasNoticeEn = detail.entries.some((en) => en.kind === 'notice' || en.isNoticePlain);
      if (!scrollToBottom) {
        if (hasChatBbl && hasNoticeEn) {
          inboxState.detailFilter = item.isSystem ? 'notice' : 'chat';
        } else {
          inboxState.detailFilter = 'all';
        }
      } else if (hasChatBbl && hasNoticeEn) {
        inboxState.detailFilter = 'chat';
      }
      if (item.unread) {
        item.unread = false;
        if (inboxState.unreadCount > 0) {
          inboxState.unreadCount -= 1;
          updateDockInboxBadge(inboxState.unreadCount);
        }
      }
      inboxState.loading = false;
      inboxState.scrollMode = scrollToBottom ? 'bottom' : 'anchor';
      renderInboxModal();
      // 后台静默组合查询列表标题接口，补全尚未命中的旧版系统通知卡片
      hydrateInboxNoticeEntries(detail);
    } catch (e) {
      console.error('[Yaohuo Kit] openInboxConversation error:', e);
      inboxState.loading = false;
      showToast('加载消息详情失败', 'error');
      inboxState.view = 'list';
      renderInboxModal();
    }
  }

  async function openInboxModal(initialHref = '') {
    let types = '0';
    let issystem = '';
    let page = 1;
    let key = '';
    if (initialHref) {
      try {
        const u = new URL(initialHref, location.origin);
        const tParam = u.searchParams.get('types');
        if (tParam === '0' || tParam === '2') types = tParam;
        if (types !== '2' && u.searchParams.has('issystem')) issystem = u.searchParams.get('issystem') || '';
        const pParam = parseInt(u.searchParams.get('page') || '1', 10);
        if (!isNaN(pParam) && pParam > 0) page = pParam;
        if (u.searchParams.get('key')) key = u.searchParams.get('key').trim();
      } catch (_) {}
    }
    return fetchInboxList(types, issystem, page, key);
  }

  // ==================== 保存帖子（Markdown / PDF / HTML / 长图 PNG） ====================
  function sanitizeFilename(name) {
    return String(name || 'yaohuo-post')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim()
      .slice(0, 60) || 'yaohuo-post';
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function htmlToMarkdown(html) {
    if (!html) return '';
    const doc = parseHtmlToDoc(`<div>${html}</div>`);
    const root = doc.body.firstChild;

    const walk = (node) => {
      if (node.nodeType === 3) {
        return node.textContent;
      }
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toUpperCase();

      if (node.classList.contains('CopyButton') || node.classList.contains('reply-quote-chat')) return '';
      if (tag === 'BR') return '\n';
      if (tag === 'HR') return '\n---\n';

      if (tag === 'PRE') {
        const codeEl = node.querySelector('code') || node;
        const codeText = codeEl.textContent.replace(/\n$/, '');
        return `\n\`\`\`\n${codeText}\n\`\`\`\n\n`;
      }
      if (tag === 'CODE') {
        return '`' + node.textContent + '`';
      }
      if (tag === 'IMG') {
        const src = node.getAttribute('src') || '';
        const absUrl = safeResolveUrl(src);
        if (!absUrl) return '';
        const alt = node.getAttribute('alt') || '图片';
        return `![${alt}](${absUrl})`;
      }
      if (tag === 'A') {
        const href = node.getAttribute('href') || '';
        const inner = Array.from(node.childNodes).map(walk).join('').trim();
        if (!href || href.startsWith('javascript:')) return inner;
        const absUrl = safeResolveUrl(href);
        if (!absUrl) return inner;
        return inner ? `[${inner}](${absUrl})` : absUrl;
      }
      if (tag === 'STRONG' || tag === 'B') {
        const inner = Array.from(node.childNodes).map(walk).join('').trim();
        return inner ? `**${inner}**` : '';
      }
      if (tag === 'EM' || tag === 'I') {
        const inner = Array.from(node.childNodes).map(walk).join('').trim();
        if (node.classList.contains('rq-ph')) return `[${inner}] `;
        return inner ? `*${inner}*` : '';
      }
      if (tag === 'BLOCKQUOTE' || node.classList.contains('reply-quote')) {
        const inner = Array.from(node.childNodes).map(walk).join('').trim().replace(/\n/g, '\n> ');
        return inner ? `\n> ${inner}\n\n` : '';
      }
      if (/^H[1-6]$/.test(tag)) {
        const lv = Number(tag[1]);
        const inner = Array.from(node.childNodes).map(walk).join('').trim();
        return `\n${'#'.repeat(lv)} ${inner}\n\n`;
      }
      if (tag === 'LI') {
        const inner = Array.from(node.childNodes).map(walk).join('').trim();
        return `- ${inner}\n`;
      }

      const inner = Array.from(node.childNodes).map(walk).join('');
      if (['P', 'DIV', 'SECTION', 'UL', 'OL'].includes(tag)) {
        return inner.trim() ? `${inner.trim()}\n\n` : '';
      }
      return inner;
    };

    return walk(root).replace(/\n{3,}/g, '\n\n').trim();
  }

  function exportPostAsMarkdown(includeReplies) {
    const p = state.post;
    flushPages(p);
    const lines = [
      `# ${p.title || '妖火帖子'}`,
      '',
      `- **板块**：${p.node.title || '妖火论坛'}`,
      `- **楼主**：${p.member.username || '未知'}${p.member.uid ? ` (ID:${p.member.uid})` : ''}`,
      `- **时间**：${p.createDate || '未知'}`,
      `- **阅读**：${p.clickCount || 0}  |  **回复**：${p.totalReplies || p.replyCount}`,
      `- **原帖链接**：${p.href || `${location.origin}/bbs-${p.id}.html`}`,
      '',
      '---',
      '',
      htmlToMarkdown(p.contentHtml) || '（无正文内容）',
      ''
    ];

    if (includeReplies && p.replyList.length) {
      lines.push('---', '', `## 回复列表（共 ${p.replyList.length} 条已加载）`, '');
      p.replyList.forEach((r) => {
        const opMark = r.isOp ? ' [楼主]' : '';
        const refMark = r.replyFloor > 0 ? `（回复 #${r.replyFloor}楼）` : '';
        lines.push(`### #${r.floor}楼 ${r.username}${r.uid ? ` (#${r.uid})` : ''}${opMark} · ${r.date}${refMark}`);
        lines.push('');
        lines.push(htmlToMarkdown(r.hideCallUserReplyContent || r.reply_content) || '（空）');
        lines.push('');
      });
    }

    const md = lines.join('\n');
    const filename = `${sanitizeFilename(p.title)}_bbs-${p.id}.md`;
    downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), filename);
    showToast(`已导出 Markdown：${filename}`, 'success');
  }

  function buildPrintableHtml(includeReplies, forPrint = false) {
    const p = state.post;
    flushPages(p);
    const repliesHtml = (includeReplies && p.replyList.length)
      ? `<section class="replies"><h2>回复列表（共 ${p.replyList.length} 条）</h2>${p.replyList.map((r) => `
          <article class="reply">
            <div class="reply-head">
              <span class="nick ${r.isOp ? 'op' : ''}">${escHtml(r.username)}</span>
              ${r.uid ? `<span class="meta">#${escHtml(r.uid)}</span>` : ''}
              ${r.isOp ? `<span class="badge">楼主</span>` : ''}
              <span class="meta">${escHtml(r.date)}</span>
              <span class="floor">#${r.floor}楼</span>
            </div>
            <div class="reply-body">${r.reply_content}</div>
          </article>
        `).join('')}</section>`
      : '';

    const endNoticeHtml = p.endNotice ? renderEndNoticeHtml(p.endNotice) : '';
    const endNoticeStyle = p.endNotice ? `
  .yhn-end-notice { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; padding: 9px 14px; margin-bottom: 14px; border-radius: 10px; font-size: 13px; line-height: 1.5; border: 1px solid #e2e8f0; background: #f8fafc; color: #1e293b; }
  .yhn-end-notice.is-ended { align-items: flex-start; background: linear-gradient(90deg, rgba(245,158,11,0.11), rgba(245,158,11,0.04)); border-color: rgba(217,119,6,0.24); color: #78350f; }
  .yhn-end-notice.is-edited { background: linear-gradient(90deg, rgba(37,99,235,0.065), rgba(37,99,235,0.02)); border-color: rgba(37,99,235,0.18); color: #1e293b; }
  .yhn-end-badge { flex-shrink: 0; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; letter-spacing: 0; white-space: nowrap; background: #f1f5f9; color: #64748b; }
  .yhn-end-notice.is-ended .yhn-end-badge { background: #d97706; color: #fff; margin-top: 1px; }
  .yhn-end-notice.is-edited .yhn-end-badge { background: rgba(37,99,235,0.12); color: #2563eb; }
  .yhn-end-detail { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .yhn-end-reason { font-weight: 600; word-break: break-word; }
  .yhn-end-meta { font-size: 12px; opacity: 0.82; word-break: break-word; }
  .yhn-end-inline { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 5px; min-width: 0; }
  .yhn-end-actor { font-weight: 600; color: #1e293b; }
  .yhn-end-action { color: #64748b; }
  .yhn-end-time { margin-left: auto; font-size: 12px; color: #94a3b8; font-variant-numeric: tabular-nums; white-space: nowrap; }
` : '';

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="referrer" content="no-referrer" />
<title>${escHtml(p.title || '妖火帖子')}</title>
<style>
  @page { margin: 14mm; }
  body {
    max-width: 820px; margin: 0 auto; padding: 24px 18px 48px;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Segoe UI", "Microsoft YaHei", sans-serif;
    font-size: 15px; line-height: 1.75; color: #1e293b; background: #fff;
  }
  h1 { font-size: 22px; margin: 0 0 10px; line-height: 1.4; }
  .post-meta { font-size: 13px; color: #64748b; padding-bottom: 14px; border-bottom: 1px solid #e2e8f0; margin-bottom: 18px; }
  .post-meta a { color: #2563eb; text-decoration: none; }
  .post-body img, .reply-body img { max-width: 100%; height: auto; border-radius: 5px; }
  .post-body img.ubbemoji, .reply-body img.ubbemoji { display: inline; vertical-align: middle; }
  pre.CodeContainer, pre {
    background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px;
    overflow-x: auto; font-size: 13px; line-height: 1.55; white-space: pre-wrap; word-break: break-all;
    break-inside: avoid;
  }
  .CopyButton, .reply-quote-chat { display: none !important; }
  .replies { margin-top: 28px; border-top: 2px solid #e2e8f0; padding-top: 14px; }
  .replies h2 { font-size: 16px; margin: 0 0 12px; color: #334155; }
  .reply { padding: 12px 0; border-bottom: 1px solid #f1f5f9; break-inside: avoid; }
  .reply-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; margin-bottom: 4px; }
  .nick { font-weight: 600; color: #2b6cb0; }
  .nick.op { color: #1d4ed8; }
  .meta { font-size: 12px; color: #94a3b8; }
  .badge { font-size: 11px; padding: 0 5px; border-radius: 4px; background: rgba(37,99,235,0.12); color: #2563eb; font-weight: 600; }
  .floor { margin-left: auto; font-size: 12px; color: #64748b; background: #f1f5f9; padding: 1px 7px; border-radius: 10px; }
  .reply-quote { background: #f8fafc; border-left: 3px solid #2563eb; padding: 5px 10px; margin: 0 0 6px; font-size: 13px; color: #64748b; }
  .rq-ph { font-style: normal; font-size: 11px; padding: 0 4px; margin-right: 4px; border-radius: 3px; background: rgba(37,99,235,0.1); color: #2563eb; }
${endNoticeStyle}</style>
</head>
<body>
  <header>
    <h1>${escHtml(p.title || '妖火帖子')}</h1>
    <div class="post-meta">
      板块：${escHtml(p.node.title || '妖火论坛')} · 楼主：<b>${escHtml(p.member.username || '未知')}</b>${p.member.uid ? ` (ID:${escHtml(p.member.uid)})` : ''} · ${escHtml(p.createDate || '')} · 阅 ${p.clickCount || 0} · <a href="${escHtml(p.href || `${location.origin}/bbs-${p.id}.html`)}" target="_blank">原帖链接</a>
    </div>
  </header>
  <main class="post-body">${endNoticeHtml}${p.contentHtml || ''}</main>
  ${repliesHtml}
  ${forPrint ? `<script>window.addEventListener('load', () => { setTimeout(() => window.print(), 350); });</script>` : ''}
</body>
</html>`;
  }

  function exportPostAsHtml(includeReplies) {
    const html = buildPrintableHtml(includeReplies, false);
    const filename = `${sanitizeFilename(state.post.title)}_bbs-${state.post.id}.html`;
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), filename);
    showToast(`已导出离线网页：${filename}`, 'success');
  }

  function exportPostAsPdf(includeReplies) {
    const html = buildPrintableHtml(includeReplies, true);
    const win = window.open('', '_blank');
    if (!win) {
      return showToast('浏览器拦截了打印窗口，请允许弹窗后重试', 'warning');
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    showToast('已打开打印预览，请选择「另存为 PDF」', 'success');
  }

  function fetchImageAsBitmap(url) {
    return new Promise((resolve) => {
      const absUrl = safeResolveUrl(url);
      if (!absUrl) return resolve(null);
      const loadFromBlob = (blob) => {
        const objUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(objUrl); resolve(null); };
        img.src = objUrl;
      };
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET',
          url: absUrl,
          responseType: 'blob',
          headers: { Referer: '' },
          onload: (res) => {
            if (res.status >= 200 && res.status < 300 && res.response) loadFromBlob(res.response);
            else resolve(null);
          },
          onerror: () => resolve(null)
        });
      } else {
        fetch(absUrl).then((r) => r.ok ? r.blob() : null).then((b) => b ? loadFromBlob(b) : resolve(null)).catch(() => resolve(null));
      }
    });
  }

  async function exportPostAsImage(includeReplies) {
    showToast('正在生成高清长图，请稍候...', 'info');
    const p = state.post;
    flushPages(p);
    const width = 820;
    const padX = 36;
    const contentW = width - padX * 2;
    const dpr = Math.min(window.devicePixelRatio || 2, 2);

    // 临时 canvas 用于测量文本换行
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');

    const wrapLines = (text, font, maxW) => {
      mCtx.font = font;
      const out = [];
      String(text || '').split('\n').forEach((para) => {
        if (!para) { out.push(''); return; }
        let line = '';
        for (const ch of Array.from(para)) {
          if (mCtx.measureText(line + ch).width > maxW && line) {
            out.push(line);
            line = ch;
          } else {
            line += ch;
          }
        }
        if (line) out.push(line);
      });
      return out;
    };

    const blocks = [];
    let y = 36;

    // 标题
    const titleFont = 'bold 24px "PingFang SC","Microsoft YaHei",sans-serif';
    const titleLines = wrapLines(p.title || '妖火帖子', titleFont, contentW);
    blocks.push({ type: 'text', lines: titleLines, font: titleFont, color: '#0f172a', lh: 34, y });
    y += titleLines.length * 34 + 10;

    // 元信息
    const metaFont = '13px "PingFang SC","Microsoft YaHei",sans-serif';
    const metaStr = `${p.node.title || '妖火论坛'} · 楼主：${p.member.username || '未知'}${p.member.uid ? ` (#${p.member.uid})` : ''} · ${p.createDate || ''} · ${p.clickCount || 0}阅`;
    const metaLines = wrapLines(metaStr, metaFont, contentW);
    blocks.push({ type: 'text', lines: metaLines, font: metaFont, color: '#64748b', lh: 20, y });
    y += metaLines.length * 20 + 16;
    blocks.push({ type: 'hr', y });
    y += 18;

    // 解析正文文本与图片（最多嵌入 10 张正文图避免 canvas 超限）
    const bodyDoc = parseHtmlToDoc(`<div>${p.contentHtml || ''}</div>`);
    bodyDoc.querySelectorAll('.CopyButton').forEach((el) => el.remove());
    const bodyFont = '15px "PingFang SC","Microsoft YaHei",sans-serif';
    const bodyText = (bodyDoc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    if (bodyText) {
      const bLines = wrapLines(bodyText, bodyFont, contentW);
      blocks.push({ type: 'text', lines: bLines, font: bodyFont, color: '#1e293b', lh: 26, y });
      y += bLines.length * 26 + 14;
    }

    const imgEls = Array.from(bodyDoc.querySelectorAll('img')).filter((im) => isContentImage(im)).slice(0, 10);
    for (const im of imgEls) {
      const src = im.getAttribute('src');
      if (!src) continue;
      const bmp = await fetchImageAsBitmap(src);
      if (bmp && bmp.width > 0 && bmp.height > 0) {
        const scale = Math.min(1, contentW / bmp.width, 460 / bmp.height);
        const dw = Math.round(bmp.width * scale);
        const dh = Math.round(bmp.height * scale);
        blocks.push({ type: 'img', img: bmp, x: padX, y, w: dw, h: dh });
        y += dh + 14;
      }
    }

    // 回复区（最多绘制前 30 条避免超出浏览器 Canvas 最大高度限制）
    if (includeReplies && p.replyList.length) {
      const maxReplies = Math.min(p.replyList.length, 30);
      y += 8;
      blocks.push({ type: 'hr', y });
      y += 20;
      const secFont = 'bold 16px "PingFang SC","Microsoft YaHei",sans-serif';
      blocks.push({ type: 'text', lines: [`回复精选（展示 ${maxReplies}/${p.replyList.length} 条）`], font: secFont, color: '#334155', lh: 24, y });
      y += 32;

      const nickFont = 'bold 13px "PingFang SC","Microsoft YaHei",sans-serif';
      const repFont = '14px "PingFang SC","Microsoft YaHei",sans-serif';
      for (let i = 0; i < maxReplies; i++) {
        const r = p.replyList[i];
        const head = `#${r.floor}楼 ${r.username}${r.isOp ? ' [楼主]' : ''} · ${r.date}`;
        blocks.push({ type: 'text', lines: [head], font: nickFont, color: r.isOp ? '#1d4ed8' : '#2b6cb0', lh: 20, y });
        y += 22;
        const rDoc = parseHtmlToDoc(`<div>${r.hideCallUserReplyContent || r.reply_content || ''}</div>`);
        const rText = (rDoc.body.textContent || '').trim() || '[图片/表情]';
        const rLines = wrapLines(rText, repFont, contentW - 12);
        blocks.push({ type: 'text', lines: rLines, font: repFont, color: '#1e293b', lh: 23, y, indent: 12 });
        y += rLines.length * 23 + 14;
        if (y > 12000) break;
      }
    }

    // 底部水印
    y += 8;
    blocks.push({ type: 'hr', y });
    y += 18;
    blocks.push({ type: 'text', lines: [`保存自妖火网 · ${p.href || `${location.origin}/bbs-${p.id}.html`}`], font: metaFont, color: '#94a3b8', lh: 18, y });
    y += 34;

    const finalH = Math.min(y, 14000);
    const canvas = document.createElement('canvas');
    canvas.width = width * dpr;
    canvas.height = finalH * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // 白底
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, finalH);

    blocks.forEach((b) => {
      if (b.type === 'hr') {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, b.y);
        ctx.lineTo(width - padX, b.y);
        ctx.stroke();
      } else if (b.type === 'text') {
        ctx.font = b.font;
        ctx.fillStyle = b.color;
        ctx.textBaseline = 'top';
        const x = padX + (b.indent || 0);
        b.lines.forEach((line, idx) => {
          ctx.fillText(line, x, b.y + idx * b.lh);
        });
      } else if (b.type === 'img') {
        ctx.drawImage(b.img, b.x, b.y, b.w, b.h);
      }
    });

    canvas.toBlob((blob) => {
      if (!blob) return showToast('长图生成失败，请改用 PDF 或 Markdown 导出', 'error');
      const filename = `${sanitizeFilename(p.title)}_bbs-${p.id}.png`;
      downloadBlob(blob, filename);
      showToast(`已保存长图：${filename}`, 'success');
    }, 'image/png');
  }

  function openSaveModal() {
    const p = state.post;
    flushPages(p);
    if (!p || !p.id) return showToast('当前没有可保存的帖子', 'warning');
    saveOverlay.style.display = 'flex';
    saveOverlay.innerHTML = `
      <div class="yhn-confirm-card yhn-save-card">
        <div class="yhn-setting-head" style="padding:0 0 12px;margin-bottom:12px">
          <span>💾 保存帖子</span>
          <span class="yhn-close-x" data-close-save="1">✕</span>
        </div>
        <div class="yhn-save-title">${escHtml(p.title || '妖火帖子')}</div>
        <label class="yhn-save-opt">
          <input type="checkbox" class="yhn-save-with-replies" checked />
          <span>同时包含已加载的回复（当前 ${p.replyList.length}/${p.totalReplies || p.replyList.length} 条）</span>
        </label>
        <div class="yhn-save-grid">
          <button type="button" class="yhn-save-item" data-export-fmt="md">
            <b>📝 Markdown (.md)</b>
            <span>适合 Obsidian / Notion / 笔记归档</span>
          </button>
          <button type="button" class="yhn-save-item" data-export-fmt="pdf">
            <b>📄 导出 PDF</b>
            <span>高清排版、文字可选、图片零跨域</span>
          </button>
          <button type="button" class="yhn-save-item" data-export-fmt="html">
            <b>🌐 离线网页 (.html)</b>
            <span>单文件归档，保留完整样式与代码块</span>
          </button>
          <button type="button" class="yhn-save-item" data-export-fmt="png">
            <b>🖼️ 分享长图 (.png)</b>
            <span>生成高清卡片长图，方便转发留档</span>
          </button>
        </div>
      </div>
    `;
  }

  // ==================== 更新检查（每 12 小时自动静默检查 + 手动检查） ====================
  function compareSemver(a, b) {
    const split = (v) => {
      const s = String(v || '0').trim();
      const idx = s.indexOf('-');
      return {
        core: (idx >= 0 ? s.slice(0, idx) : s).split('.').map((n) => Number(n) || 0),
        pre: idx >= 0 ? s.slice(idx + 1).split('.') : []
      };
    };
    const va = split(a);
    const vb = split(b);
    const coreLen = Math.max(va.core.length, vb.core.length);
    for (let i = 0; i < coreLen; i++) {
      const ca = va.core[i] || 0;
      const cb = vb.core[i] || 0;
      if (ca !== cb) return ca > cb ? 1 : -1;
    }
    if (!va.pre.length && !vb.pre.length) return 0;
    if (!va.pre.length) return 1;
    if (!vb.pre.length) return -1;
    const preLen = Math.max(va.pre.length, vb.pre.length);
    for (let i = 0; i < preLen; i++) {
      const pa = va.pre[i];
      const pb = vb.pre[i];
      if (pa === undefined) return -1;
      if (pb === undefined) return 1;
      const na = /^\d+$/.test(pa) ? Number(pa) : null;
      const nb = /^\d+$/.test(pb) ? Number(pb) : null;
      if (na !== null && nb !== null) {
        if (na !== nb) return na > nb ? 1 : -1;
      } else if (pa !== pb) {
        return pa > pb ? 1 : -1;
      }
    }
    return 0;
  }

  function updateFabBadge() {
    const btn = document.getElementById('yhn-setting-fab');
    const hasNew = !!(state.updateInfo && state.updateInfo.hasUpdate);
    if (bottomNavBar) {
      bottomNavBar.querySelectorAll('[data-dock-setting], [data-dock-toggle="more"]').forEach((el) => {
        el.classList.toggle('has-update', hasNew);
      });
    }
    if (!btn) return;
    btn.classList.toggle('has-update', hasNew);
    if (hasNew) {
      const ver = state.updateInfo.latest ? ` v${escHtml(state.updateInfo.latest)}` : '';
      btn.innerHTML = `${escHtml(FAB_LABEL)}<span class="yhn-fab-update-pill"><span class="yhn-fab-dot"></span>更新${ver}</span>`;
      btn.title = `发现新版本${ver}，点击前往更新`;
    } else {
      btn.textContent = FAB_LABEL;
      btn.title = '打开 Yaohuo Kit 脚本设置';
    }
  }

  function positionFabGroup() {
    const group = appRoot && appRoot.querySelector('.yhn-fab-group');
    if (!group) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    if (document.body.classList.contains('yhn-hide-origin-post') || vw <= 768) {
      group.style.right = '';
      return;
    }
    const rect = document.body.getBoundingClientRect();
    if (rect.width > 0 && rect.width < vw - 40) {
      const rightOffset = Math.max(16, Math.round(vw - rect.right + 14));
      group.style.right = `${rightOffset}px`;
    } else {
      group.style.right = '';
    }
  }

  function checkForUpdates(manual = false) {
    if (!RAW_SCRIPT_URL) return;
    const CACHE_TTL = 12 * 3600 * 1000;
    if (!manual) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.UPDATE);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && Date.now() - saved.checkedAt < CACHE_TTL) {
            state.updateInfo = {
              latest: saved.latest,
              hasUpdate: compareSemver(saved.latest, SCRIPT_VERSION) > 0,
              checkedAt: saved.checkedAt
            };
            updateFabBadge();
            return;
          }
        }
      } catch (e) {}
    } else {
      showToast('正在检查 GitHub 最新版本...', 'info');
    }

    const handleText = (text) => {
      const m = String(text || '').match(/^\/\/\s+@version\s+(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)[ \t]*\r?$/m);
      if (!m) {
        if (manual) showToast('检查更新失败：未解析到版本号', 'error');
        return;
      }
      const latest = m[1].trim();
      const hasUpdate = compareSemver(latest, SCRIPT_VERSION) > 0;
      state.updateInfo = { latest, hasUpdate, checkedAt: Date.now() };
      try { localStorage.setItem(STORAGE_KEYS.UPDATE, JSON.stringify(state.updateInfo)); } catch (e) {}
      updateFabBadge();
      if (settingOverlay && settingOverlay.style.display !== 'none') renderSettingModal(true);
      if (hasUpdate) {
        showToast(`发现 Yaohuo Kit 新版本 v${latest}，可在「设置 → 关于」一键更新`, 'success');
      } else if (manual) {
        showToast(`当前已是最新版本 v${SCRIPT_VERSION}`, 'success');
      }
    };

    const url = `${RAW_SCRIPT_URL}?t=${Date.now()}`;
    if (typeof GM_xmlhttpRequest === 'function') {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        headers: { 'Cache-Control': 'no-cache' },
        timeout: 8000,
        onload: (res) => {
          if (res.status >= 200 && res.status < 300) handleText(res.responseText);
          else if (manual) showToast(`检查更新失败（HTTP ${res.status}）`, 'error');
        },
        onerror: () => { if (manual) showToast('检查更新失败，请检查网络连接', 'error'); },
        ontimeout: () => { if (manual) showToast('检查更新超时，请稍后再试', 'warning'); }
      });
    } else {
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
        .then(handleText)
        .catch(() => { if (manual) showToast('检查更新失败，请检查网络连接', 'error'); });
    }
  }

  // ==================== 添加用户标签弹窗 ====================
  function openTagModal(key, name) {
    tagOverlay.style.display = 'flex';
    tagOverlay.innerHTML = `
      <div class="yhn-confirm-card">
        <h3>添加用户标签</h3>
        <p style="margin:6px 0">用户：<b>${escHtml(name || key)}</b></p>
        <input type="text" class="yhn-input full yhn-tag-input" placeholder="输入标签内容，回车确认" />
        <div class="yhn-confirm-btns">
          <button type="button" class="yhn-btn link small" data-close-tag="1">取消</button>
          <button type="button" class="yhn-btn small" data-save-tag="1">确定</button>
        </div>
      </div>
    `;
    const inp = tagOverlay.querySelector('.yhn-tag-input');
    inp.focus();
    const save = () => {
      const val = inp.value.trim();
      if (!val) return showToast('请输入标签内容', 'warning');
      const arr = state.tags[key] || [];
      if (arr.includes(val)) return showToast('标签已存在', 'warning');
      arr.push(val);
      state.tags[key] = arr;
      saveTags(state.tags);
      tagOverlay.style.display = 'none';
      if (state.showDetail) updateTags(key);
      enhanceMemberPage();
      showToast('标签已添加', 'success');
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    tagOverlay.querySelector('[data-save-tag]').onclick = save;
  }

  // ==================== 图片灯箱（支持相册左右切图、长图适宽滚动与缩放） ====================
  const previewState = {
    list: [],
    index: 0,
    scale: 1,
    mode: 'fit', // fit | width
    isLong: false,
    naturalWidth: 0,
    naturalHeight: 0,
    prevBodyOverflow: null,
    isSwapping: false
  };
  let lastPreviewCloseAt = 0;
  let previewSwipedAt = 0;
  let previewSwapToken = 0;
  let previewPreloadNodes = [];
  let resetPreviewPinch = () => {};

  function preloadPreviewNeighbors() {
    previewPreloadNodes = [];
    const total = previewState.list.length;
    if (total <= 1) return;
    const seen = new Set();
    [(previewState.index - 1 + total) % total, (previewState.index + 1) % total].forEach((idx) => {
      const src = previewState.list[idx];
      if (!src || seen.has(src)) return;
      seen.add(src);
      const im = new Image();
      im.referrerPolicy = 'no-referrer';
      im.decoding = 'async';
      im.src = src;
      previewPreloadNodes.push(im);
    });
  }

  function closeImagePreview() {
    resetPreviewPinch();
    lastPreviewCloseAt = Date.now();
    previewSwapToken++;
    previewState.isSwapping = false;
    previewPreloadNodes = [];
    previewState.list = [];
    previewState.index = 0;
    previewState.scale = 1;
    previewState.mode = 'fit';
    previewState.isLong = false;
    previewState.naturalWidth = 0;
    previewState.naturalHeight = 0;
    previewOverlay.style.display = 'none';
    previewOverlay.innerHTML = '';
    if (previewState.prevBodyOverflow !== null) {
      document.body.style.overflow = previewState.prevBodyOverflow;
      previewState.prevBodyOverflow = null;
    }
  }

  function applyPreviewImageLayout(resetScroll = false) {
    if (!previewOverlay) return;
    const stage = previewOverlay.querySelector('.yhn-preview-stage');
    const img = previewOverlay.querySelector('.yhn-preview-img');
    if (!stage || !img) return;
    const preservedTransform = previewState.isSwapping ? img.style.transform : null;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    const vh = window.innerHeight || document.documentElement.clientHeight || 768;
    const nw = img.naturalWidth || previewState.naturalWidth || 0;
    const nh = img.naturalHeight || previewState.naturalHeight || 0;
    if (nw > 0 && nh > 0) {
      previewState.naturalWidth = nw;
      previewState.naturalHeight = nh;
    }
    const scale = Math.max(0.3, Math.min(5, previewState.scale || 1));
    previewState.scale = scale;
    let scrollable = false;
    if (previewState.mode === 'width' && nw > 0) {
      const mobile = vw <= 768;
      const baseW = mobile
        ? Math.round(vw * 0.96)
        : Math.min(vw * 0.9, 760, Math.max(nw, 420));
      img.style.maxWidth = 'none';
      img.style.maxHeight = 'none';
      img.style.width = Math.round(baseW * scale) + 'px';
      img.style.height = 'auto';
      img.style.transform = '';
      scrollable = true;
    } else if (scale !== 1 && nw > 0) {
      const maxW = vw * 0.9;
      const maxH = vh * 0.84;
      const ratio = Math.min(1, maxW / nw, maxH / nh);
      const baseW = Math.max(1, nw * ratio);
      img.style.maxWidth = 'none';
      img.style.maxHeight = 'none';
      img.style.width = Math.round(baseW * scale) + 'px';
      img.style.height = 'auto';
      img.style.transform = '';
      scrollable = scale > 1;
    } else {
      img.style.width = '';
      img.style.height = '';
      img.style.maxWidth = '';
      img.style.maxHeight = '';
      img.style.transform = '';
      scrollable = false;
    }
    if (preservedTransform !== null) img.style.transform = preservedTransform;
    stage.classList.toggle('is-scrollable', scrollable);
    const modeBtn = previewOverlay.querySelector('[data-preview-fit]');
    if (modeBtn) modeBtn.textContent = previewState.mode === 'width' ? '适宽' : '完整';
    const scaleEl = previewOverlay.querySelector('[data-preview-reset]');
    if (scaleEl) scaleEl.textContent = Math.round(scale * 100) + '%';
    if (resetScroll) {
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
    }
  }

  function updatePreviewCounter() {
    const counter = previewOverlay.querySelector('.yhn-pv-counter');
    if (counter) counter.textContent = `${previewState.index + 1} / ${previewState.list.length}`;
  }

  function bindPreviewImageLoad(img) {
    const onLoad = () => {
      if (img !== previewOverlay.querySelector('.yhn-preview-img')) return;
      previewState.naturalWidth = img.naturalWidth || 0;
      previewState.naturalHeight = img.naturalHeight || 0;
      const ratio = previewState.naturalHeight / Math.max(1, previewState.naturalWidth);
      previewState.isLong = previewState.naturalWidth > 0 && ratio >= 2.8;
      // 默认始终「完整一屏显示（fit）」，不再把手机 20:9 截图自动拉成 760px 宽的适宽大图；看不清可自行滚轮/双指/点击「＋」或切「适宽」放大
      applyPreviewImageLayout(true);
    };
    img.addEventListener('load', onLoad);
    if (img.complete && img.naturalWidth) onLoad();
  }

  function renderImagePreview() {
    if (!previewState.list.length) {
      previewOverlay.style.display = 'none';
      previewOverlay.innerHTML = '';
      return;
    }
    const src = previewState.list[previewState.index];
    const multi = previewState.list.length > 1;
    previewOverlay.style.display = 'flex';
    previewOverlay.innerHTML = `
      <div class="yhn-preview-stage">
        <img class="yhn-preview-img" src="${escHtml(src)}" referrerpolicy="no-referrer" />
      </div>
      ${multi ? `<div class="yhn-preview-nav prev" data-preview-step="-1" title="上一张 (←)">‹</div>` : ''}
      ${multi ? `<div class="yhn-preview-nav next" data-preview-step="1" title="下一张 (→)">›</div>` : ''}
      <div class="yhn-preview-toolbar">
        <button type="button" class="yhn-pv-btn" data-preview-zoom="-0.25" title="缩小">－</button>
        <span class="yhn-pv-scale" data-preview-reset="1" title="重置缩放">100%</span>
        <button type="button" class="yhn-pv-btn" data-preview-zoom="0.25" title="放大">＋</button>
        <button type="button" class="yhn-pv-btn yhn-pv-mode" data-preview-fit="1" title="切换适宽/完整显示">适宽</button>
        ${multi ? `<span class="yhn-pv-counter">${previewState.index + 1} / ${previewState.list.length}</span>` : ''}
      </div>
      <span class="yhn-preview-close" title="关闭 (ESC)">✕</span>
    `;
    const img = previewOverlay.querySelector('.yhn-preview-img');
    bindPreviewImageLoad(img);
    applyPreviewImageLayout(true);
    updatePreviewCounter();
    preloadPreviewNeighbors();
  }

  function openImagePreview(src, list = null, index = 0) {
    try { if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur(); } catch (_) {}
    previewSwapToken++;
    previewState.isSwapping = false;
    if (previewOverlay.style.display === 'none') {
      previewState.prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    previewState.list = (Array.isArray(list) && list.length) ? list : [src];
    previewState.index = Math.max(0, Math.min(index, previewState.list.length - 1));
    previewState.scale = 1;
    previewState.mode = 'fit';
    previewState.isLong = false;
    previewState.naturalWidth = 0;
    previewState.naturalHeight = 0;
    renderImagePreview();
  }

  function stepImagePreview(delta) {
    resetPreviewPinch();
    if (previewState.list.length <= 1) return;
    const img = previewOverlay.querySelector('.yhn-preview-img');
    if (!img) {
      previewState.index = (previewState.index + delta + previewState.list.length) % previewState.list.length;
      renderImagePreview();
      return;
    }
    const token = ++previewSwapToken;
    const outX = delta > 0 ? -70 : 70;
    const inX = delta > 0 ? 70 : -70;
    img.style.transition = 'transform 110ms ease-in, opacity 110ms ease-in';
    img.style.transform = `translate3d(${outX}px, 0, 0)`;
    img.style.opacity = '0.35';
    setTimeout(() => {
      if (token !== previewSwapToken || previewOverlay.style.display === 'none') return;
      if (img !== previewOverlay.querySelector('.yhn-preview-img')) return;
      previewState.index = (previewState.index + delta + previewState.list.length) % previewState.list.length;
      previewState.scale = 1;
      previewState.mode = 'fit';
      previewState.isLong = false;
      previewState.naturalWidth = 0;
      previewState.naturalHeight = 0;
      img.style.transition = 'none';
      img.style.transform = '';
      img.style.opacity = '0.35';
      img.src = previewState.list[previewState.index];
      applyPreviewImageLayout(true);
      img.style.transform = `translate3d(${inX}px, 0, 0)`;
      previewState.isSwapping = true;
      updatePreviewCounter();
      void img.offsetWidth;
      img.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out';
      img.style.transform = 'translate3d(0, 0, 0)';
      img.style.opacity = '1';
      preloadPreviewNeighbors();
      setTimeout(() => {
        if (token === previewSwapToken) previewState.isSwapping = false;
      }, 180);
    }, 110);
  }

  // ==================== 空间页用户标签增强 ====================
  function enhanceMemberPage() {
    if (state.pageInfo.pageType !== PageType.Member || !state.config.openTag) return;
    const card = document.querySelector('.uinfo-profile-card');
    if (!card) return;
    let wrap = card.querySelector('.yhn-member-tags');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'yhn-member-tags';
      card.appendChild(wrap);
    }
    const uid = state.pageInfo.pageData.uid;
    const nick = ((card.querySelector('.uinfo-nickname') || {}).textContent || uid).trim();
    const arr = state.tags[uid] || [];
    wrap.innerHTML = `<span>标签：</span>` +
      arr.map((t) => `<span class="yhn-user-tag">${escHtml(t)}</span>`).join('') +
      `<span class="yhn-add-tag visible" style="margin-left:6px;cursor:pointer">+ 添加标签</span>`;
    wrap.querySelector('.yhn-add-tag').onclick = () => openTagModal(uid, nick);
  }

  function enterStandalonePost() {
    state.isStandalone = true;
    if ('scrollRestoration' in history) {
      try { history.scrollRestoration = 'manual'; } catch (e) {}
    }
    document.body.classList.add('yhn-hide-origin-post');
    positionFabGroup();
    openPostDetail(state.pageInfo.pageData.id, location.href, document.title, true);
  }

  function exitStandalonePost() {
    restoreNativeReplyBox();
    state.isStandalone = false;
    state.showDetail = false;
    resetDetailJobs();
    document.body.classList.remove('yhn-hide-origin-post');
    positionFabGroup();
    renderPostDetail();
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => copyTextFallback(text));
    }
    return Promise.resolve(copyTextFallback(text));
  }

  function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function toggleTelegramAlbum(album) {
    if (!album) return;
    const collapsed = album.classList.toggle('is-collapsed');
    const total = Number(album.dataset.total || 0);
    const hidden = Math.max(0, total - 6);
    const countEl = album.querySelector('.yhn-tg-count');
    const toggleEl = album.querySelector('.yhn-tg-toggle');
    if (countEl) {
      countEl.textContent = collapsed
        ? `🖼️ 共 ${total} 张图片（已折叠 ${hidden} 张）`
        : `🖼️ 共 ${total} 张图片（已全部展开）`;
    }
    if (toggleEl) {
      toggleEl.textContent = collapsed ? '展开全部 ▾' : '收起图片 ▴';
    }
  }

  // ==================== 事件委托 ====================
  function bindEvents() {
    // 帖子详情弹框内点击委托
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) {
        if (Date.now() - lastPreviewCloseAt < 350) return;
        if (state.config.closePostDetailBySpace) closePostDetail();
        return;
      }

      const target = e.target;

      // 帖子正文与评论区中指向其他帖子的链接：严格遵循 openMode（弹窗模式压栈并在弹窗内打开，新窗口模式新标签打开）
      const contentLink = target.closest('.yhn-post-content-body a[href], .yhn-comment-text a[href], .yhn-single-comment a[href]');
      if (contentLink && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
        const linkedTopic = parseTopicLink(contentLink);
        if (linkedTopic) {
          if (state.config.openMode === 'modal' && !state.isStandalone) {
            stopEvent(e);
            if (String(linkedTopic.id) === String(state.post?.id)) {
              if (modalOverlay) modalOverlay.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              openPostDetail(linkedTopic.id, linkedTopic.href, linkedTopic.title, false, false, { pushToStack: true });
            }
            return;
          }
          if (state.config.openMode === 'newTab') {
            stopEvent(e);
            gmOpenInTab(linkedTopic.href, state.config.newTabOpenActive);
            return;
          }
        }
      }

      // 手机端底部快捷跳楼滑块
      const mbScrubOpen = target.closest('[data-open-mb-scrubber]');
      if (mbScrubOpen) {
        stopEvent(e);
        openMobileScrubber();
        return;
      }
      const mbScrubEdge = target.closest('[data-mb-scrub-edge]');
      if (mbScrubEdge) {
        stopEvent(e);
        scrollMobileScrubberEdge(mbScrubEdge.dataset.mbScrubEdge === 'bottom' ? 'bottom' : 'top');
        return;
      }
      const mbScrubMask = target.closest('.yhn-mb-scrubber-mask');
      if (mbScrubMask) {
        if (target === mbScrubMask || target.closest('.yhn-close-x')) {
          stopEvent(e);
          closeMobileScrubber();
        }
        return;
      }

      // 主帖操作栏「···」更多菜单：点击菜单外或菜单项时自动收起
      const postMoreWrap = target.closest('.yhn-tool-more-wrap');
      if (!postMoreWrap || target.closest('.yhn-tool-more-item')) {
        modalOverlay.querySelectorAll('.yhn-tool-more-menu').forEach((m) => { m.style.display = 'none'; });
      }
      const postMoreToggle = target.closest('[data-toggle-post-more]');
      if (postMoreToggle) {
        stopEvent(e);
        const wrap = postMoreToggle.closest('.yhn-tool-more-wrap');
        const menu = wrap && wrap.querySelector('.yhn-tool-more-menu');
        if (menu) menu.style.display = menu.style.display === 'none' ? 'flex' : 'none';
        return;
      }
      const progressTrack = target.closest('[data-progress-track]');
      if (progressTrack) {
        stopEvent(e);
        // 进度条定位已由 pointerdown / pointermove 统一处理，此处仅拦截冒泡避免重复触发两次滚动
        return;
      }
      const themeToggle = target.closest('[data-toggle-theme]');
      if (themeToggle) {
        stopEvent(e);
        const nextDark = !isDarkMode(state.config.themeMode);
        state.config.themeMode = nextDark ? 'dark' : 'light';
        saveConfig(state.config);
        applyThemeAndStyle();
        modalOverlay.querySelectorAll('[data-toggle-theme]').forEach((el) => { el.innerHTML = renderThemeToggleIcon(nextDark); });
        showToast(nextDark ? '已切换深色模式' : '已切换浅色模式', 'info');
        return;
      }

      // 妖火原版回复框内部交互完全交还给原版 JS，避免脚本拦截点击/聚焦/表情弹出
      if (target.closest('#yhn-native-reply-mount')) {
        return;
      }

      // 代码块复制按钮（适配妖火 .CodeContainer > .CopyButton）
      const copyBtn = target.closest('.CopyButton');
      if (copyBtn) {
        stopEvent(e);
        const container = copyBtn.closest('.CodeContainer') || copyBtn.closest('pre');
        const codeEl = container && (container.querySelector('.CodeSnippet') || container.querySelector('code'));
        const codeText = codeEl ? codeEl.textContent : '';
        if (!codeText) return showToast('未找到可复制的代码内容', 'warning');
        copyTextSafe(codeText).then(() => {
          showToast('代码已复制', 'success');
          const img = copyBtn.querySelector('img');
          if (img) {
            const origSrc = img.getAttribute('src') || '/NetCSS/SVG/Code/Copy.svg';
            img.src = '/NetCSS/SVG/Code/Copied.svg';
            img.classList.add('checkmark');
            setTimeout(() => {
              img.classList.remove('checkmark');
              img.src = origSrc;
            }, 1200);
          }
        });
        return;
      }

      // 类 TG 多图相册：展开/收起按钮与 +N 遮罩
      if (target.dataset && (target.dataset.tgToggle || target.dataset.tgExpand)) {
        stopEvent(e);
        toggleTelegramAlbum(target.closest('.yhn-tg-album'));
        return;
      }

      // 图片放大仅作用于正文与回复内容区域（绝不拦截编辑器/表情面板内的图片）
      if (target.tagName === 'IMG' && !target.closest('.yhn-editor') && target.closest('.yhn-html-body, .yhn-tg-album') && isContentImage(target)) {
        stopEvent(e);
        const album = target.closest('.yhn-tg-album');
        if (album) {
          const allImgs = Array.from(album.querySelectorAll('img.yhn-tg-img')).map((im) => im.src);
          const idx = Number((target.closest('.yhn-tg-tile') || {}).dataset?.albumIndex || 0);
          openImagePreview(target.src, allImgs, idx);
        } else {
          const postBody = target.closest('.yhn-post-content-body');
          if (postBody) {
            const postImgs = Array.from(postBody.querySelectorAll('img')).filter((im) => isContentImage(im));
            const srcs = postImgs.map((im) => im.src);
            const idx = Math.max(0, postImgs.indexOf(target));
            openImagePreview(target.src, srcs, idx);
          } else {
            openImagePreview(target.src);
          }
        }
        return;
      }

      // 移动端「···」按钮：一键展开/收起该楼次级操作（隐藏/上下文/+标签）
      if (target.closest('[data-toggle-tools]')) {
        stopEvent(e);
        const commentEl = target.closest('.yhn-comment');
        if (commentEl) {
          const wasOpen = commentEl.classList.contains('is-tools-open');
          modalOverlay.querySelectorAll('.yhn-comment.is-tools-open').forEach((el) => el.classList.remove('is-tools-open'));
          if (!wasOpen) commentEl.classList.add('is-tools-open');
        }
        return;
      }

      const btn = target.closest('[data-close-modal],[data-modal-back],[data-deck-switch],[data-deck-close],[data-deck-prev],[data-deck-sheet],[data-deck-sheet-close],[data-exit-standalone],[data-open-newtab],[data-open-save],[data-refresh-post],[data-scroll-top],[data-toggle-sticky],[data-focus-reply],[data-toggle-fav],[data-copy-link],[data-copy-floor],[data-load-more],[data-load-all],[data-set-dt],[data-toggle-dt-menu],[data-toggle-sort-desc],[data-toggle-only-op],[data-filter-uid],[data-filter-unread],[data-clear-comment-filter],[data-toggle-collapse],[data-toggle-dup],[data-toggle-group-dup],[data-toggle-eat-card],[data-toggle-eat-meat-cfg],[data-hide-floor],[data-context-floor],[data-reply-floor],[data-plus1-key],[data-steal-floor],[data-qr-idx],[data-qr-gear],[data-qr-mb-toggle],[data-qr-add],[data-qr-del],[data-qr-move],[data-qr-edit],[data-qr-reset],[data-qr-done],[data-qr-toggle-cfg],[data-qr-set-pos],[data-qr-open-emoji],[data-qr-rm-pool],[data-qr-clear-pool],[data-clear-reply-target],[data-close-relation],[data-jump-floor],[data-jump-new-replies],[data-jump-input],[data-toggle-jump-pop],[data-jump-reply],[data-dismiss-kfc],[data-scroll-kfc],[data-add-tag-key],[data-del-tag-key],[data-vote-preview],[data-vote-sort],[data-vote-submit]');
      if (!btn) {
        modalOverlay.querySelectorAll('.yhn-dt-menu').forEach((m) => { m.style.display = 'none'; });
        // 移动端/触屏点击楼层头部或楼层号时，切换展开该楼操作项（避免常驻占两行）
        const authorEl = target.closest('.yhn-author');
        if (authorEl && !target.closest('a')) {
          const commentEl = authorEl.closest('.yhn-comment');
          if (commentEl) {
            const wasOpen = commentEl.classList.contains('is-tools-open');
            modalOverlay.querySelectorAll('.yhn-comment.is-tools-open').forEach((el) => el.classList.remove('is-tools-open'));
            if (!wasOpen) commentEl.classList.add('is-tools-open');
          }
        }
        return;
      }

      if (btn.dataset.deckClose !== undefined) {
        stopEvent(e);
        closeModalDeckTab(Number(btn.dataset.deckClose));
        return;
      }
      if (btn.dataset.deckSwitch !== undefined) {
        stopEvent(e);
        switchModalDeckTab(Number(btn.dataset.deckSwitch));
        return;
      }
      if (btn.dataset.deckSheet !== undefined) {
        stopEvent(e);
        setDeckSheetOpen(!state.deckSheetOpen);
        return;
      }
      if (btn.dataset.deckSheetClose !== undefined) {
        if (btn.classList.contains('yhn-deck-sheet-backdrop') && target !== btn) return;
        stopEvent(e);
        setDeckSheetOpen(false);
        return;
      }
      if (btn.dataset.deckPrev !== undefined || btn.dataset.modalBack !== undefined) {
        stopEvent(e);
        if (state.modalActiveIdx > 0) {
          switchModalDeckTab(state.modalActiveIdx - 1);
        } else {
          closePostDetail();
        }
        return;
      }
      if (btn.dataset.plus1Key) {
        stopEvent(e);
        handlePlus1Click(btn.dataset.plus1Key, Number(btn.dataset.plus1Floor), btn);
        return;
      }
      if (btn.dataset.stealFloor) {
        stopEvent(e);
        stealCommentToQuickReply(Number(btn.dataset.stealFloor));
        return;
      }
      if (btn.dataset.qrIdx !== undefined) {
        stopEvent(e);
        handleQuickReplyChipClick(Number(btn.dataset.qrIdx), btn);
        return;
      }
      if (btn.dataset.qrMbToggle) {
        stopEvent(e);
        toggleQuickReplyMobileExpand(btn.dataset.qrMbToggle, btn);
        return;
      }
      if (btn.dataset.qrGear) {
        stopEvent(e);
        if (state.qrEditorOpen) closeQrSheetModal();
        else openQrSheetModal();
        return;
      }
      if (btn.dataset.qrSetPos) {
        stopEvent(e);
        const nextPos = btn.dataset.qrSetPos;
        state.config.quickReplyPosition = nextPos;
        state.qrEditorOpen = false;
        if (nextPos !== 'both') state.qrEditorAnchor = nextPos;
        saveConfig(state.config);
        updateQuickReplySlot();
        const posLabel = nextPos === 'postBottom' ? '主帖下方' : (nextPos === 'both' ? '两处都显示' : '回复框上方');
        showToast(`快捷回复位置已切换为「${posLabel}」`, 'info');
        if (nextPos === 'postBottom') {
          const postSlot = modalOverlay.querySelector('#yhn-qr-post-slot');
          if (postSlot) postSlot.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (nextPos === 'replyBox') {
          scrollReplyBoxIntoFullView(true);
        }
        return;
      }
      if (btn.dataset.qrDone) {
        stopEvent(e);
        state.qrEditorOpen = false;
        updateQuickReplySlot();
        return;
      }
      if (btn.dataset.qrAdd) {
        stopEvent(e);
        addQuickReplyFromEditorInput();
        return;
      }
      if (btn.dataset.qrDel !== undefined) {
        stopEvent(e);
        const idx = Number(btn.dataset.qrDel);
        if (idx >= 0 && idx < state.quickReplies.length) {
          state.quickReplies.splice(idx, 1);
          saveQuickReplies(state.quickReplies);
          updateQuickReplySlot();
          renderCommentsOnly();
        }
        return;
      }
      if (btn.dataset.qrMove !== undefined) {
        stopEvent(e);
        const idx = Number(btn.dataset.qrMove);
        const dir = Number(btn.dataset.dir || 0);
        if (idx >= 0 && idx < state.quickReplies.length && (dir === -1 || dir === 1)) {
          const isMedia = isMediaQuickReplyItem(state.quickReplies[idx]);
          // 仅在同分组（文字组或表情组）内左右调序，不跨组串行
          let targetIdx = -1;
          for (let i = idx + dir; i >= 0 && i < state.quickReplies.length; i += dir) {
            if (isMediaQuickReplyItem(state.quickReplies[i]) === isMedia) {
              targetIdx = i;
              break;
            }
          }
          if (targetIdx >= 0) {
            const tmp = state.quickReplies[idx];
            state.quickReplies[idx] = state.quickReplies[targetIdx];
            state.quickReplies[targetIdx] = tmp;
            saveQuickReplies(state.quickReplies);
            updateQuickReplySlot();
          }
        }
        return;
      }
      if (btn.dataset.qrEdit !== undefined) {
        stopEvent(e);
        const idx = Number(btn.dataset.qrEdit);
        const item = state.quickReplies[idx];
        if (item) {
          const updated = window.prompt('修改快捷回复文字：', item.text || '');
          if (updated !== null) {
            const clean = updated.trim().slice(0, 60);
            if (clean || item.thumb) {
              if (!item.thumb && item.ubb === item.text) delete item.ubb;
              item.text = clean;
              if (!item.ubb) item.ubb = clean;
              saveQuickReplies(state.quickReplies);
              updateQuickReplySlot();
              renderCommentsOnly();
            }
          }
        }
        return;
      }
      if (btn.dataset.qrReset) {
        stopEvent(e);
        state.quickReplies = DEFAULT_QUICK_REPLIES.map((x) => ({ ...x }));
        saveQuickReplies(state.quickReplies);
        updateQuickReplySlot();
        renderCommentsOnly();
        showToast('已恢复默认 8 条快捷回复', 'success');
        return;
      }
      if (btn.dataset.qrOpenEmoji) {
        stopEvent(e);
        openNativeEmojiPickerForMode(btn.dataset.qrOpenEmoji);
        return;
      }
      if (btn.dataset.qrRmPool !== undefined) {
        stopEvent(e);
        const idx = Number(btn.dataset.qrRmPool);
        if (idx >= 0 && idx < state.randomEmojiPool.length) {
          state.randomEmojiPool.splice(idx, 1);
          saveRandomEmojiPool(state.randomEmojiPool);
          updateQuickReplySlot();
        }
        return;
      }
      if (btn.dataset.qrClearPool) {
        stopEvent(e);
        state.randomEmojiPool = [];
        saveRandomEmojiPool(state.randomEmojiPool);
        updateQuickReplySlot();
        showToast('已清空随机表情池', 'info');
        return;
      }
      if (btn.dataset.qrToggleCfg) {
        stopEvent(e);
        const key = btn.dataset.qrToggleCfg;
        state.config[key] = !state.config[key];
        saveConfig(state.config);
        updateQuickReplySlot();
        if (key === 'quickReplyInstantSend') {
          showToast(state.config[key] ? '已开启快捷回复「点击直接发送」' : '已切换为「点击填入回复框」', 'info');
        } else if (key === 'quickReplyRandomEmoji') {
          showToast(state.config[key] ? '已开启「快捷回复附带随机表情」' : '已关闭随机表情', 'info');
        } else if (key === 'quickReplyAutoSort') {
          showToast(state.config[key] ? '已开启「常用快捷回复自动前置」' : '已关闭自动前置，恢复手动排序', 'info');
        }
        return;
      }
      if (btn.dataset.closeModal) return closePostDetail();
      if (btn.dataset.exitStandalone) return exitStandalonePost();
      if (btn.dataset.openNewtab) return gmOpenInTab(state.post.href || `${location.origin}/bbs-${state.post.id}.html`, state.config.newTabOpenActive);
      if (btn.dataset.openSave) return openSaveModal();
      if (btn.dataset.refreshPost) return openPostDetail(state.post.id, state.post.href, state.post.title, false, true);
      if (btn.dataset.scrollTop) {
        if (state.isStandalone) window.scrollTo({ top: 0, behavior: 'smooth' });
        else modalOverlay.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (btn.dataset.toggleSticky) {
        state.isSticky = !state.isSticky;
        return updateReplyBox();
      }
      if (btn.dataset.focusReply) {
        return scrollToAndFocusReplyBox();
      }
      if (btn.dataset.toggleFav) return toggleFavorite();
      if (btn.dataset.votePreview) {
        if (state.post.vote) {
          state.post.vote.previewMode = !state.post.vote.previewMode;
          updateVoteSlot();
        }
        return;
      }
      if (btn.dataset.voteSort) {
        if (state.post.vote) {
          state.post.vote.sortByVotes = !state.post.vote.sortByVotes;
          updateVoteSlot();
        }
        return;
      }
      if (btn.dataset.voteSubmit) return submitVoteOption(btn.dataset.voteSubmit);
      if (btn.dataset.copyLink) {
        const url = state.post.href || `${location.origin}/bbs-${state.post.id}.html`;
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        return showToast('帖子链接已复制', 'success');
      }
      if (btn.dataset.loadMore) return loadPages('next');
      if (btn.dataset.loadAll) return loadPages('all');
      if (btn.dataset.toggleDtMenu) {
        const menu = btn.parentElement.querySelector('.yhn-dt-menu');
        if (menu) menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
        return;
      }
      const applyCommentFilter = (nextFilter, originFloor = 0) => {
        const hadFilter = !!state.commentFilter;
        if (!hadFilter && nextFilter) {
          let f = Number(originFloor) || 0;
          if (!f && modalOverlay) {
            const viewTop = state.isStandalone ? 0 : modalOverlay.getBoundingClientRect().top;
            const nodes = modalOverlay.querySelectorAll('.yhn-comment[data-floor]');
            for (const n of nodes) {
              if (n.getBoundingClientRect().bottom > viewTop + 30) {
                f = Number(n.dataset.floor) || 0;
                break;
              }
            }
          }
          state._preFilterFloor = f;
          state._preFilterScrollTop = state.isStandalone
            ? (window.scrollY || document.documentElement.scrollTop || 0)
            : (modalOverlay ? modalOverlay.scrollTop : 0);
        }
        state.commentFilter = nextFilter;
        if (state.post) state.post._skipScrollAnchorOnce = true;
        renderCommentsOnly();
        if (nextFilter) {
          const cb = modalOverlay && modalOverlay.querySelector('.yhn-comment-box');
          if (cb) {
            if (state.isStandalone) {
              const top = (window.scrollY || document.documentElement.scrollTop || 0) + cb.getBoundingClientRect().top - 16;
              window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            } else {
              const base = modalOverlay.getBoundingClientRect().top;
              const top = modalOverlay.scrollTop + cb.getBoundingClientRect().top - base - 16;
              modalOverlay.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            }
          }
        } else if (hadFilter) {
          const backFloor = Number(state._preFilterFloor) || 0;
          const backScroll = Number(state._preFilterScrollTop) || 0;
          state._preFilterFloor = 0;
          state._preFilterScrollTop = 0;
          const backEl = backFloor && modalOverlay ? modalOverlay.querySelector(`.yhn-floor-${backFloor}`) : null;
          if (backEl) {
            jumpToFloor(backFloor);
          } else if (backScroll > 0) {
            if (state.isStandalone) window.scrollTo({ top: backScroll, behavior: 'auto' });
            else if (modalOverlay) modalOverlay.scrollTo({ top: backScroll, behavior: 'auto' });
          } else {
            const cb = modalOverlay && modalOverlay.querySelector('.yhn-comment-box');
            if (cb) cb.scrollIntoView({ behavior: 'auto', block: 'start' });
          }
        }
      };

      if (btn.dataset.copyFloor) {
        const floorNum = Number(btn.dataset.copyFloor) || 0;
        const item = state.post && state.post.byFloor ? state.post.byFloor.get(floorNum) : null;
        const commentEl = btn.closest('.yhn-comment');
        let txt = '';
        if (commentEl) {
          const bodyEl = commentEl.querySelector('.yhn-comment-main > .yhn-html-wrap .yhn-html-body');
          if (bodyEl) {
            const clone = bodyEl.cloneNode(true);
            clone.querySelectorAll('.yhn-code-copy, .reply-quote, blockquote, .yhn-img-badge').forEach((n) => n.remove());
            txt = (clone.innerText || clone.textContent || '').replace(/\u200B/g, '').trim();
          }
        }
        if (!txt && item) {
          const tmp = document.createElement('div');
          tmp.innerHTML = item.hideCallUserReplyContent || item.reply_content || '';
          txt = (tmp.innerText || tmp.textContent || '').replace(/\u200B/g, '').trim();
        }
        if (!txt) return showToast('该楼层暂无可复制文字', 'warning');
        copyTextSafe(txt).then(() => showToast(`已复制 #${floorNum} 楼内容`, 'success'));
        return;
      }
      if (btn.dataset.toggleSortDesc) {
        state.config.commentSortDesc = !state.config.commentSortDesc;
        saveConfig(state.config);
        return renderCommentsOnly();
      }
      if (btn.dataset.toggleOnlyOp) {
        const next = (state.commentFilter && state.commentFilter.type === 'op') ? null : { type: 'op' };
        return applyCommentFilter(next, 0);
      }
      if (btn.dataset.filterUid) {
        const uid = btn.dataset.filterUid;
        const username = btn.dataset.filterName || '';
        const same = state.commentFilter && state.commentFilter.type === 'user' && String(state.commentFilter.uid) === String(uid);
        const commentEl = btn.closest('.yhn-comment');
        const floorM = commentEl ? (commentEl.className.match(/yhn-floor-(\d+)/) || [])[1] : 0;
        applyCommentFilter(same ? null : { type: 'user', uid, username }, Number(floorM) || 0);
        if (!same) showToast(`已筛选：仅看 ${username || ('ID:' + uid)} 的回复`, 'info');
        return;
      }
      if (btn.dataset.filterUnread) {
        const afterFloor = Number(btn.dataset.filterUnread) || 0;
        const same = state.commentFilter && state.commentFilter.type === 'unread';
        return applyCommentFilter(same ? null : { type: 'unread', afterFloor }, 0);
      }
      if (btn.dataset.clearCommentFilter) {
        return applyCommentFilter(null, 0);
      }
      if (btn.dataset.setDt !== undefined) {
        state.config.commentDisplayType = Number(btn.dataset.setDt);
        saveConfig(state.config);
        if (state.commentFilter) return applyCommentFilter(null, 0);
        return renderCommentsOnly();
      }
      if (btn.dataset.toggleCollapse) {
        if ((state.config.uiStyle || 'default') === 'reddit') return;
        const f = Number(btn.dataset.toggleCollapse);
        if (state.collapsedFloors.has(f)) state.collapsedFloors.delete(f);
        else state.collapsedFloors.add(f);
        return updateComment(btn);
      }
      if (btn.dataset.toggleDup) {
        const k = btn.dataset.toggleDup;
        if (state.expandedDupGroups.has(k)) state.expandedDupGroups.delete(k);
        else state.expandedDupGroups.add(k);
        return updateComment(btn);
      }
      if (btn.dataset.toggleGroupDup) {
        state.config.groupDuplicateReplies = !state.config.groupDuplicateReplies;
        saveConfig(state.config);
        showToast(state.config.groupDuplicateReplies ? '已开启重复回复聚合折叠' : '已临时展开全部重复回复', 'info');
        return renderCommentsOnly();
      }
      if (btn.dataset.toggleEatCard) {
        state.eatMeatExpanded = !state.eatMeatExpanded;
        return renderCommentsOnly();
      }
      if (btn.dataset.toggleEatMeatCfg) {
        state.config.collapseEatMeatReplies = !state.config.collapseEatMeatReplies;
        saveConfig(state.config);
        showToast(state.config.collapseEatMeatReplies ? '已开启派币帖吃肉回复折叠' : '已临时展开全部吃肉回复', 'info');
        return renderCommentsOnly();
      }
      if (btn.dataset.hideFloor) {
        const f = Number(btn.dataset.hideFloor);
        state.hiddenFloors.add(f);
        showToast(`已临时隐藏 #${f} 楼`, 'success');
        return renderCommentsOnly();
      }
      if (btn.dataset.contextFloor) {
        const f = Number(btn.dataset.contextFloor);
        const found = state.post.byFloor.get(f);
        if (found) updateRelationPanel(found);
        return;
      }
      if (btn.dataset.closeRelation) return updateRelationPanel();
      if (btn.dataset.dismissKfc) {
        stopEvent(e);
        if (state.post) state.post._kfcDismissed = true;
        const slot = modalOverlay && modalOverlay.querySelector('#yhn-kfc-notice-slot');
        if (slot) slot.innerHTML = '';
        clearKfcMarksInBody(modalOverlay);
        return;
      }
      if (btn.dataset.scrollKfc) {
        stopEvent(e);
        const postBody = modalOverlay && modalOverlay.querySelector('.yhn-post-content-body');
        if (postBody && postBody.classList.contains('yhn-collapse-mask')) {
          const expBtn = postBody.parentElement && postBody.parentElement.querySelector('.yhn-expand-btn');
          if (expBtn) expBtn.click();
        }
        const mark = modalOverlay && modalOverlay.querySelector('.yhn-post-content-body mark.yhn-kfc-mark');
        if (mark) {
          mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
          mark.classList.remove('is-pulse');
          void mark.offsetWidth;
          mark.classList.add('is-pulse');
        }
        return;
      }
      if (btn.dataset.toggleJumpPop) {
        stopEvent(e);
        return toggleJumpPopover();
      }
      if (btn.dataset.jumpReply) {
        stopEvent(e);
        closeJumpPopover();
        return scrollToAndFocusReplyBox();
      }
      if (btn.dataset.jumpNewReplies) {
        const prevFloor = Number(btn.dataset.jumpNewReplies) || 0;
        const list = (state.post && state.post.replyList) || [];
        const newFloors = list
          .map((r) => Number(r.floor) || 0)
          .filter((f) => f > prevFloor)
          .sort((a, b) => a - b);
        if (!newFloors.length) {
          if (list.length) return jumpToFloor(list[list.length - 1].floor);
          return showToast('暂无已加载的新回复', 'warning');
        }
        const curIdx = Number(state.post._unreadStepIdx) || 0;
        const nextIdx = curIdx % newFloors.length;
        const targetFloor = newFloors[nextIdx];
        state.post._unreadStepIdx = nextIdx + 1;
        // 若处于「只看未读」模式则保留，若在完整楼中楼则直接跳转并自动展开折叠/复读/吃肉
        jumpToFloor(targetFloor);
        const stepBtn = modalOverlay && modalOverlay.querySelector('[data-jump-new-replies]');
        if (stepBtn) stepBtn.textContent = `下一条 (${nextIdx + 1}/${newFloors.length}) ↓`;
        return;
      }
      if (btn.dataset.jumpFloor) return jumpToFloor(btn.dataset.jumpFloor, btn.closest('.yhn-relation-panel'));
      if (btn.dataset.jumpInput) {
        const inp = modalOverlay.querySelector('.yhn-jump-input');
        const val = inp ? inp.value : '';
        closeJumpPopover();
        return jumpToFloor(val);
      }
      if (btn.dataset.replyFloor) {
        const f = Number(btn.dataset.replyFloor);
        const found = state.post.byFloor.get(f);
        state.replyTarget = found ? { floor: f, username: found.username, uid: found.uid } : { floor: f, username: '', uid: '' };
        updateReplyBox();
        scrollToAndFocusReplyBox();
        return;
      }
      if (btn.dataset.clearReplyTarget) {
        state.replyTarget = null;
        return updateReplyBox();
      }
      if (btn.dataset.addTagKey) {
        return openTagModal(btn.dataset.addTagKey, btn.dataset.addTagName);
      }
      if (btn.dataset.delTagKey) {
        const k = btn.dataset.delTagKey;
        const v = btn.dataset.delTagVal;
        if (state.tags[k]) {
          state.tags[k] = state.tags[k].filter((x) => x !== v);
          if (!state.tags[k].length) delete state.tags[k];
          saveTags(state.tags);
          updateTags(k);
        }
      }
    });

    // 弹框内楼层跳转回车 / ESC 关闭气泡 / 快捷回复回车添加
    modalOverlay.addEventListener('keydown', (e) => {
      if (e.target && e.target.id === 'yhn-qr-new-input') {
        if (e.key === 'Enter') {
          e.preventDefault();
          addQuickReplyFromEditorInput();
        }
        return;
      }
      if (e.target.classList.contains('yhn-jump-input')) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const val = e.target.value;
          closeJumpPopover();
          jumpToFloor(val);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeJumpPopover();
        }
      }
    });

    // 阅读进度条：滚动实时跟随（rAF 节流）+ 点击/拖动快跳
    modalOverlay.addEventListener('scroll', () => {
      scheduleProgressRailUpdate();
      if (favPickerOverlay && favPickerOverlay.style.display !== 'none' && window.innerWidth > 768) {
        closeFavPicker();
      }
    }, { passive: true });
    window.addEventListener('scroll', scheduleProgressRailUpdate, { passive: true });
    window.addEventListener('resize', scheduleProgressRailUpdate);
    // 右侧时间轴进度条：悬停实时预览楼层与作者，拖动 60fps 跟手不抖动，松手精准落点并高亮目标楼
    const onProgressDragMove = (ev) => {
      if (!progressRailDragging) return;
      ev.preventDefault();
      const info = resolveProgressTrackClientY(ev.clientY);
      if (info) {
        progressDragTargetIdx = info.targetIdx;
        showProgressPopover(info, true);
      }
    };
    const endProgressDrag = () => {
      if (!progressRailDragging) return;
      progressRailDragging = false;
      const rail = modalOverlay && modalOverlay.querySelector('.yhn-progress-rail');
      if (rail) rail.classList.remove('is-dragging');
      hideProgressPopover();
      window.removeEventListener('pointermove', onProgressDragMove);
      window.removeEventListener('pointerup', endProgressDrag);
      window.removeEventListener('pointercancel', endProgressDrag);
      if (progressDragTargetIdx >= 0) {
        const targetIdx = progressDragTargetIdx;
        progressDragTargetIdx = -1;
        seekProgressIndex(targetIdx, false, true);
      }
    };
    modalOverlay.addEventListener('pointermove', (e) => {
      if (progressRailDragging) return;
      const track = e.target.closest && e.target.closest('[data-progress-track]');
      if (!track) {
        hideProgressPopover();
        return;
      }
      const info = resolveProgressTrackClientY(e.clientY);
      if (info) showProgressPopover(info, false);
    });
    modalOverlay.addEventListener('pointerdown', (e) => {
      const track = e.target.closest && e.target.closest('[data-progress-track]');
      if (!track) return;
      stopEvent(e);
      progressRailDragging = true;
      window.addEventListener('pointermove', onProgressDragMove, { passive: false });
      window.addEventListener('pointerup', endProgressDrag);
      window.addEventListener('pointercancel', endProgressDrag);
      const info = resolveProgressTrackClientY(e.clientY);
      if (info) {
        info.rail.classList.add('is-dragging');
        progressDragTargetIdx = info.targetIdx;
        showProgressPopover(info, true);
      }
    });

    // 手机端底部跳楼滑块：拖动/输入实时定位，结束后恢复滚动同步
    modalOverlay.addEventListener('input', (e) => {
      const range = e.target && e.target.closest && e.target.closest('.yhn-mb-scrubber-range');
      if (range) handleMobileScrubberInput(range);
    });
    const finishMbScrubDrag = (e) => {
      const range = e.target && e.target.closest && e.target.closest('.yhn-mb-scrubber-range');
      if (!range) return;
      if (mbScrubTimer) clearTimeout(mbScrubTimer);
      mbScrubTimer = setTimeout(() => {
        mbScrubDragging = false;
        mbScrubTimer = 0;
        updateProgressRail();
      }, 180);
    };
    modalOverlay.addEventListener('pointerdown', (e) => {
      const range = e.target && e.target.closest && e.target.closest('.yhn-mb-scrubber-range');
      if (!range) return;
      mbScrubDragging = true;
      if (mbScrubTimer) {
        clearTimeout(mbScrubTimer);
        mbScrubTimer = 0;
      }
    });
    modalOverlay.addEventListener('touchstart', (e) => {
      const range = e.target && e.target.closest && e.target.closest('.yhn-mb-scrubber-range');
      if (!range) return;
      mbScrubDragging = true;
      if (mbScrubTimer) {
        clearTimeout(mbScrubTimer);
        mbScrubTimer = 0;
      }
    }, { passive: true });
    modalOverlay.addEventListener('change', finishMbScrubDrag);
    modalOverlay.addEventListener('pointerup', finishMbScrubDrag);
    modalOverlay.addEventListener('touchend', finishMbScrubDrag, { passive: true });
    modalOverlay.addEventListener('pointercancel', finishMbScrubDrag);

    // PC 端纯文字图片快捷回复悬停轻预览（不破坏快捷栏纯文字极简展示）
    let qrHoverPop = null;
    let qrHoverTimer = 0;
    const hideQrHoverPreview = () => {
      clearTimeout(qrHoverTimer);
      qrHoverTimer = 0;
      if (qrHoverPop) qrHoverPop.classList.remove('is-show');
    };
    modalOverlay.addEventListener('mouseover', (e) => {
      if (isMobileViewport()) return;
      const chip = e.target && e.target.closest && e.target.closest('[data-qr-thumb]');
      if (!chip) return;
      const thumb = chip.dataset.qrThumb;
      if (!thumb) return;
      clearTimeout(qrHoverTimer);
      qrHoverTimer = setTimeout(() => {
        if (!chip.isConnected) return;
        if (!qrHoverPop && appRoot) {
          qrHoverPop = document.createElement('div');
          qrHoverPop.className = 'yhn-qr-hover-pop';
          qrHoverPop.innerHTML = '<img alt="" referrerpolicy="no-referrer" />';
          appRoot.appendChild(qrHoverPop);
        }
        if (!qrHoverPop) return;
        const img = qrHoverPop.querySelector('img');
        if (img) img.src = thumb;
        const r = chip.getBoundingClientRect();
        const left = Math.max(12, Math.min((window.innerWidth || 1024) - 108, r.left + r.width / 2 - 48));
        const top = Math.max(12, r.top - 102);
        qrHoverPop.style.left = `${Math.round(left)}px`;
        qrHoverPop.style.top = `${Math.round(top)}px`;
        qrHoverPop.classList.add('is-show');
      }, 180);
    });
    modalOverlay.addEventListener('mouseout', (e) => {
      const chip = e.target && e.target.closest && e.target.closest('[data-qr-thumb]');
      if (!chip) return;
      if (e.relatedTarget && chip.contains(e.relatedTarget)) return;
      hideQrHoverPreview();
    });
    modalOverlay.addEventListener('scroll', hideQrHoverPreview, { passive: true });
    modalOverlay.addEventListener('click', hideQrHoverPreview);

    // 划词 Base64 解码
    modalOverlay.addEventListener('mouseup', (e) => {
      if (!state.config.base64) return;
      const sel = window.getSelection().toString().trim();
      if (sel && sel.length >= 4) {
        const m = sel.match(/([A-Za-z0-9+/=]{4,})/);
        if (m) {
          b64Box.dataset.raw = m[1];
          b64Box.style.left = Math.min(window.innerWidth - 240, Math.max(10, e.clientX)) + 'px';
          b64Box.style.top = Math.min(window.innerHeight - 80, e.clientY + 18) + 'px';
          b64Box.innerHTML = `Base64 解码：${escHtml(m[1].slice(0, 24))}${m[1].length > 24 ? '...' : ''}`;
          b64Box.style.display = 'block';
        }
      }
    });

    b64Box.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = b64Box.dataset.raw || '';
      if (!raw) return;
      try {
        const bin = window.atob(raw);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const text = new TextDecoder('utf-8').decode(bytes);
        b64Box.innerHTML = `<div class="yhn-b64-res"><div>${escHtml(text)}</div><button type="button" class="yhn-btn small" data-copy-b64="1">复制</button></div>`;
        b64Box.querySelector('[data-copy-b64]').onclick = (ev) => {
          ev.stopPropagation();
          if (navigator.clipboard) navigator.clipboard.writeText(text);
          showToast('解码结果已复制', 'success');
          b64Box.style.display = 'none';
        };
      } catch (err) {
        showToast('不是有效的 Base64 字符串', 'error');
      }
    });

    // 设置弹窗事件
    settingOverlay.addEventListener('click', (e) => {
      if (e.target === settingOverlay || e.target.closest('[data-close-setting]')) {
        return renderSettingModal(false);
      }
      const tabEl = e.target.closest('[data-setting-tab]');
      if (tabEl) {
        state.settingTab = Number(tabEl.dataset.settingTab);
        return renderSettingModal(true);
      }
      const toggleEl = e.target.closest('[data-cfg-toggle]');
      if (toggleEl) {
        const k = toggleEl.dataset.cfgToggle;
        state.config[k] = !state.config[k];
        saveConfig(state.config);
        applyThemeAndStyle();
        if (k === 'showTopNav') renderBottomNav();
        if (k === 'enableHomeAssetBar' || k === 'enableHomeWorkbench') syncHomeDashboard();
        if (k === 'enableReadMarks' || k === 'enableReadFloorProgress') {
          if (state.config.enableReadMarks === false && homeDashState.curTab === 'unread') homeDashState.curTab = 'hot';
          if (state.config.enableReadMarks !== false && typeof syncCloudReadHistory === 'function') syncCloudReadHistory(false);
          renderBottomNav();
          if (typeof applyReadMarksToPage === 'function') applyReadMarksToPage();
          if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
          if (state.showDetail) renderCommentsOnly();
        }
        updateDetailOptions(k);
        return renderSettingModal(true);
      }
      const setEl = e.target.closest('[data-cfg-set]');
      if (setEl) {
        const k = setEl.dataset.cfgSet;
        const v = setEl.dataset.val;
        state.config[k] = v;
        saveConfig(state.config);
        applyThemeAndStyle();
        updateDetailOptions(k);
        if (k === 'takeOverInbox') renderBottomNav();
        if (k === 'unreadListSource') {
          homeDashState.tabs.unread = null;
          homeDashState.tabTs.unread = 0;
          if (homeDashState.curTab === 'unread' && state.config.enableReadMarks !== false) {
            renderHomeWorkbenchList();
            fetchHomeTabData('unread').then((td) => {
              homeDashState.tabs.unread = td;
              homeDashState.tabTs.unread = Date.now();
              renderHomeWorkbenchList();
            }).catch(() => {});
          }
        }
        return renderSettingModal(true);
      }
      if (e.target.closest('[data-clear-cache]')) {
        state.cache = {};
        localStorage.removeItem(STORAGE_KEYS.CACHE);
        showToast('已清理本地帖子预览缓存', 'success');
        return;
      }
      if (RAW_SCRIPT_URL && e.target.closest('[data-check-update]')) {
        checkForUpdates(true);
        return;
      }
      if (RAW_SCRIPT_URL && e.target.closest('[data-install-update]')) {
        try { localStorage.removeItem(STORAGE_KEYS.UPDATE); } catch (err) {}
        gmOpenInTab(RAW_SCRIPT_URL, true);
      }
    });

    settingOverlay.addEventListener('change', (e) => {
      if (e.target.dataset.cfgSelect) {
        state.config[e.target.dataset.cfgSelect] = Number(e.target.value);
        saveConfig(state.config);
        updateDetailOptions(e.target.dataset.cfgSelect);
      } else if (e.target.dataset.cfgInput) {
        const k = e.target.dataset.cfgInput;
        state.config[k] = k === 'maxAutoFetchPages' ? Math.max(1, Number(e.target.value) || 4) : e.target.value.trim();
        saveConfig(state.config);
        applyThemeAndStyle();
        updateDetailOptions(k);
      }
    });

    inboxOverlay.addEventListener('submit', (e) => {
      const searchForm = e.target && e.target.closest && e.target.closest('[data-inbox-search-form]');
      if (searchForm) {
        stopEvent(e);
        const inp = searchForm.querySelector('.yhn-inbox-search-input');
        const kw = inp ? inp.value.trim() : '';
        fetchInboxTab(inboxState.tab, 1, kw);
        return;
      }
      const sendForm = e.target && e.target.closest && e.target.closest('[data-inbox-send-form]');
      if (sendForm) {
        stopEvent(e);
        const ta = sendForm.querySelector('.yhn-ic-input');
        const text = ta ? ta.value.trim() : '';
        if (!text) return;
        sendInboxChatReply(text);
        return;
      }
      const composeForm = e.target && e.target.closest && e.target.closest('[data-inbox-compose-form]');
      if (composeForm) {
        stopEvent(e);
        const toInp = composeForm.querySelector('.yhn-ic-compose-to');
        const bodyTa = composeForm.querySelector('.yhn-ic-compose-body');
        if (toInp) inboxState.compose.to = toInp.value;
        if (bodyTa) inboxState.compose.content = bodyTa.value;
        sendInboxNewMessage();
      }
    });
    inboxOverlay.addEventListener('input', (e) => {
      const ta = e.target && e.target.closest && e.target.closest('.yhn-ic-input');
      if (ta) {
        inboxState.draftText = ta.value;
        ta.style.height = 'auto';
        ta.style.height = Math.min(96, ta.scrollHeight) + 'px';
        const btn = ta.closest('.yhn-ic-composer')?.querySelector('.yhn-ic-send-btn');
        if (btn && !inboxState.busy) {
          const ready = !!ta.value.trim();
          btn.disabled = !ready;
          btn.classList.toggle('is-ready', ready);
        }
        return;
      }
      const cForm = e.target && e.target.closest && e.target.closest('[data-inbox-compose-form]');
      if (cForm) {
        const toInp = cForm.querySelector('.yhn-ic-compose-to');
        const bodyTa = cForm.querySelector('.yhn-ic-compose-body');
        if (toInp) inboxState.compose.to = toInp.value;
        if (bodyTa) inboxState.compose.content = bodyTa.value;
        const cntEl = cForm.querySelector('.yhn-ic-compose-cnt');
        if (cntEl && !inboxState.compose.loading) cntEl.textContent = `${inboxState.compose.content.length} / 2000`;
        const subBtn = cForm.querySelector('.yhn-ic-compose-submit');
        if (subBtn && !inboxState.busy) {
          subBtn.disabled = inboxState.compose.loading || !inboxState.compose.to.trim() || !inboxState.compose.content.trim();
        }
      }
    });
    inboxOverlay.addEventListener('keydown', (e) => {
      const ta = e.target && e.target.closest && e.target.closest('.yhn-ic-input');
      if (ta) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (!isMobileViewport() || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          const text = ta.value.trim();
          if (text) sendInboxChatReply(text);
        }
        return;
      }
      const cTa = e.target && e.target.closest && e.target.closest('.yhn-ic-compose-body');
      if (cTa && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault();
        inboxState.compose.content = cTa.value;
        sendInboxNewMessage();
      }
    });

    // 移动端抽屉下拉关闭手势（拖拽顶部 handle 或顶栏）
    let inboxDragStartY = 0;
    let inboxDragDeltaY = 0;
    let inboxDragging = false;
    inboxOverlay.addEventListener('touchstart', (e) => {
      if (window.innerWidth > 640 || e.touches.length !== 1) return;
      if (!e.target.closest('.yhn-inbox-handle, .yhn-inbox-head') || e.target.closest('button, a, input')) return;
      inboxDragStartY = e.touches[0].clientY;
      inboxDragDeltaY = 0;
      inboxDragging = true;
      const sheet = inboxOverlay.querySelector('.yhn-inbox-sheet');
      if (sheet) sheet.style.transition = 'none';
    }, { passive: true });
    inboxOverlay.addEventListener('touchmove', (e) => {
      if (!inboxDragging || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - inboxDragStartY;
      if (dy > 0) {
        inboxDragDeltaY = dy;
        const sheet = inboxOverlay.querySelector('.yhn-inbox-sheet');
        if (sheet) sheet.style.transform = `translateY(${Math.round(dy)}px)`;
      }
    }, { passive: true });
    const finishInboxDrag = () => {
      if (!inboxDragging) return;
      inboxDragging = false;
      const sheet = inboxOverlay.querySelector('.yhn-inbox-sheet');
      if (sheet) sheet.style.transition = '';
      if (inboxDragDeltaY > 90) {
        closeInboxModal();
      } else if (sheet) {
        sheet.style.transform = '';
      }
      inboxDragDeltaY = 0;
    };
    inboxOverlay.addEventListener('touchend', finishInboxDrag, { passive: true });
    inboxOverlay.addEventListener('touchcancel', finishInboxDrag, { passive: true });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncInboxViewport);
      window.visualViewport.addEventListener('scroll', syncInboxViewport);
    }

    inboxOverlay.addEventListener('click', async (e) => {
      if (e.target === inboxOverlay || e.target.closest('[data-close-inbox]')) {
        closeInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-compose]')) {
        openInboxCompose();
        return;
      }
      const pickUidBtn = e.target.closest('[data-inbox-pick-uid]');
      if (pickUidBtn && inboxState.view === 'compose') {
        const uid = pickUidBtn.dataset.inboxPickUid || '';
        const list = inboxState.compose.to.split(/[\s\u3000.,，、;；]+/).filter(Boolean);
        const idx = list.indexOf(uid);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(uid);
        inboxState.compose.to = list.join(', ');
        renderInboxModal();
        setTimeout(() => inboxOverlay.querySelector('.yhn-ic-compose-body')?.focus(), 20);
        return;
      }
      if (e.target.closest('[data-inbox-toggle-search]')) {
        inboxState.searchOpen = !inboxState.searchOpen;
        if (!inboxState.searchOpen && inboxState.key) {
          fetchInboxTab(inboxState.tab, 1, '');
        } else {
          renderInboxModal();
          if (inboxState.searchOpen) {
            setTimeout(() => inboxOverlay.querySelector('.yhn-inbox-search-input')?.focus(), 30);
          }
        }
        return;
      }
      if (e.target.closest('[data-inbox-search-clear]')) {
        inboxState.searchOpen = false;
        fetchInboxTab(inboxState.tab, 1, '');
        return;
      }
      if (e.target.closest('[data-inbox-toggle-manage]')) {
        inboxState.managing = !inboxState.managing;
        inboxState.selectedIds.clear();
        inboxState.confirmAction = null;
        renderInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-read-all]')) {
        if (inboxState.busy) return;
        inboxState.busy = true;
        renderInboxModal();
        try {
          await inboxPostAction('/bbs/messagelist_del.aspx', { action: 'goreadall' });
          inboxState.items.forEach((it) => { it.unread = false; });
          inboxState.unreadCount = 0;
          updateDockInboxBadge(0);
          showToast('已全部标记为已读', 'success');
        } catch (err) {
          showToast(err.message || '操作失败', 'error');
        } finally {
          inboxState.busy = false;
          renderInboxModal();
        }
        return;
      }
      if (e.target.closest('[data-inbox-select-all]')) {
        const ids = inboxState.items.map((m) => m.id).filter(Boolean);
        const allSel = ids.length > 0 && ids.every((id) => inboxState.selectedIds.has(id));
        inboxState.selectedIds.clear();
        if (!allSel) ids.forEach((id) => inboxState.selectedIds.add(id));
        renderInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-del-selected]')) {
        const ids = Array.from(inboxState.selectedIds);
        if (!ids.length) return;
        inboxState.confirmAction = { kind: 'delSome', label: `确认删除选中的 ${ids.length} 条消息？`, payload: ids };
        renderInboxModal();
        return;
      }
      const clearListBtn = e.target.closest('[data-inbox-clear-list]');
      if (clearListBtn) {
        const lbl = clearListBtn.dataset.inboxClearList || '当前列表';
        inboxState.confirmAction = { kind: 'clearList', label: `确认清空全部「${lbl}」？此操作不可恢复` };
        renderInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-load-older]') || e.target.closest('[data-inbox-load-newer]')) {
        const isOlder = !!e.target.closest('[data-inbox-load-older]');
        const d = inboxState.detail;
        const msgEntries = d ? d.entries.filter((en) => en.id) : [];
        const edgeMsg = isOlder ? msgEntries[0] : msgEntries[msgEntries.length - 1];
        if (!d || !d.partnerId || !edgeMsg || inboxState.busy) return;
        const bodyBefore = inboxOverlay.querySelector('.yhn-inbox-body');
        if (bodyBefore) {
          inboxState.prevScrollHeight = bodyBefore.scrollHeight;
          inboxState.prevScrollTop = bodyBefore.scrollTop;
        }
        inboxState.busy = true;
        renderInboxModal();
        try {
          const data = await inboxPostAction('/bbs/messagelist_view.aspx', {
            action: 'loadMore',
            direction: isOlder ? 'up' : 'down',
            lastMessageId: edgeMsg.id,
            partnerId: d.partnerId,
            format: 'html'
          });
          const html = (data && data.html) || '';
          const fragDoc = parseHtmlToDoc(`<div id="chatList">${html}</div>`);
          const parsed = parseInboxDetailDoc(fragDoc, d.partnerName, d.url);
          if (parsed.entries.length) {
            d.entries = isOlder ? parsed.entries.concat(d.entries) : d.entries.concat(parsed.entries);
          }
          const hasMore = !!(data && data.hasMore && Number(data.count) > 0);
          if (isOlder) {
            d.hasOlder = hasMore;
            if (!hasMore) d.reachedStart = true;
            inboxState.scrollMode = 'prepend';
          } else {
            d.hasNewer = hasMore;
            inboxState.scrollMode = 'bottom';
          }
        } catch (err) {
          showToast(err.message || '加载历史消息失败', 'error');
        } finally {
          inboxState.busy = false;
          renderInboxModal();
        }
        return;
      }
      if (e.target.closest('[data-inbox-modern-link]')) {
        ensureYaohuoModernUiCookie();
        return;
      }
      if (e.target.closest('[data-inbox-clear-chat]')) {
        const d = inboxState.detail;
        if (!d || !d.messageId) return;
        const isAdmin = isInboxAdminAccount(d.partnerId, d.partnerName);
        inboxState.confirmAction = {
          kind: 'clearChat',
          label: isAdmin
            ? `⚠️ ${d.partnerName}(1000) 含系统通知与站长私信，清空将一并删除，确认继续？`
            : `确认清空与「${d.partnerName}」的聊天记录？`,
          payload: d.messageId
        };
        renderInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-confirm-cancel]')) {
        inboxState.confirmAction = null;
        renderInboxModal();
        return;
      }
      if (e.target.closest('[data-inbox-confirm-ok]')) {
        const act = inboxState.confirmAction;
        if (!act || inboxState.busy) return;
        inboxState.busy = true;
        renderInboxModal();
        try {
          if (act.kind === 'delSome') {
            const byTypes = new Map();
            act.payload.forEach((id) => {
              const found = inboxState.items.find((it) => it.id === id);
              const t = (found && found.sourceTypes) || inboxState.types || '0';
              if (!byTypes.has(t)) byTypes.set(t, []);
              byTypes.get(t).push(id);
            });
            for (const [t, idList] of byTypes.entries()) {
              await inboxPostAction('/bbs/messagelist_del.aspx', {
                action: 'godelsome',
                ids: idList.join(','),
                types: t
              });
            }
            showToast(`已删除 ${act.payload.length} 条消息`, 'success');
            inboxState.managing = false;
            inboxState.busy = false;
            return fetchInboxTab(inboxState.tab, inboxState.page, inboxState.key);
          }
          if (act.kind === 'clearList') {
            await inboxPostAction('/bbs/messagelist_del.aspx', {
              action: 'godelall',
              types: inboxState.types,
              issystem: inboxState.issystem
            });
            showToast('已清空当前列表', 'success');
            inboxState.managing = false;
            inboxState.busy = false;
            return fetchInboxTab(inboxState.tab, 1, '');
          }
          if (act.kind === 'clearChat') {
            await inboxPostAction('/bbs/messagelist_del.aspx', {
              action: 'godelother',
              id: act.payload
            });
            showToast('已清空该对话', 'success');
            inboxState.busy = false;
            return fetchInboxTab(inboxState.tab, inboxState.page, inboxState.key);
          }
        } catch (err) {
          showToast(err.message || '操作失败', 'error');
        } finally {
          inboxState.busy = false;
          inboxState.confirmAction = null;
          renderInboxModal();
        }
        return;
      }
      const copyBtn = e.target.closest('[data-inbox-copy]');
      if (copyBtn && inboxState.detail) {
        const entry = inboxState.detail.entries[Number(copyBtn.dataset.inboxCopy)];
        const txt = entry ? (entry.plainText || '') : '';
        if (txt && navigator.clipboard) {
          try { await navigator.clipboard.writeText(txt); showToast('消息内容已复制', 'success'); } catch (_) {}
        }
        return;
      }
      const delOneBtn = e.target.closest('[data-inbox-del-one]');
      if (delOneBtn && inboxState.detail) {
        const id = delOneBtn.dataset.inboxDelOne;
        if (!id || inboxState.busy) return;
        if (inboxState.confirmSingleDelId !== id) {
          inboxState.confirmSingleDelId = id;
          renderInboxModal();
          return;
        }
        inboxState.busy = true;
        renderInboxModal();
        try {
          await inboxPostAction('/bbs/messagelist_del.aspx', { action: 'godel', id });
          inboxState.detail.entries = inboxState.detail.entries.filter((en) => en.id !== id);
          inboxState.confirmSingleDelId = '';
          showToast('已删除该条消息', 'success');
        } catch (err) {
          showToast(err.message || '删除失败', 'error');
        } finally {
          inboxState.busy = false;
          renderInboxModal();
        }
        return;
      }
      const detailFilterBtn = e.target.closest('[data-inbox-detail-filter]');
      if (detailFilterBtn && inboxState.view === 'detail') {
        inboxState.detailFilter = detailFilterBtn.dataset.inboxDetailFilter || 'all';
        inboxState.activeMsgIdx = -1;
        inboxState.confirmSingleDelId = '';
        // 切换子视图时，若目标视图包含当前锚点消息则居中定位，否则自动定位到最新一条（底部）
        inboxState.scrollMode = 'anchor';
        renderInboxModal();
        return;
      }
      const tabBtn = e.target.closest('[data-inbox-tab]');
      if (tabBtn) {
        inboxState.managing = false;
        fetchInboxTab(tabBtn.dataset.inboxTab, 1, inboxState.key);
        return;
      }
      if (e.target.closest('[data-inbox-refresh]')) {
        fetchInboxTab(inboxState.tab, inboxState.page, inboxState.key);
        return;
      }
      const pageBtn = e.target.closest('[data-inbox-page]');
      if (pageBtn && !pageBtn.disabled) {
        fetchInboxTab(inboxState.tab, Number(pageBtn.dataset.inboxPage) || 1, inboxState.key);
        return;
      }
      if (e.target.closest('[data-inbox-back]')) {
        inboxState.view = 'list';
        inboxState.confirmAction = null;
        inboxState.confirmSingleDelId = '';
        inboxState.activeMsgIdx = -1;
        inboxState.transitionDir = 'pop';
        renderInboxModal();
        return;
      }
      const openBtn = e.target.closest('[data-inbox-open]');
      if (openBtn) {
        const item = inboxState.items[Number(openBtn.dataset.inboxOpen)];
        if (!item) return;
        if (inboxState.managing) {
          if (!item.id) return showToast('该条消息不支持批量选择', 'warning');
          if (inboxState.selectedIds.has(item.id)) inboxState.selectedIds.delete(item.id);
          else inboxState.selectedIds.add(item.id);
          renderInboxModal();
          return;
        }
        openInboxConversation(item);
        return;
      }
      const msgBubble = e.target.closest('.yhn-ic-bubble, .yhn-ic-notice-top, .yhn-ic-notice-quote');
      if (msgBubble && !e.target.closest('a, button, img.yhn-ic-pic')) {
        const msgWrap = msgBubble.closest('[data-inbox-msg-idx]');
        if (msgWrap) {
          const idx = Number(msgWrap.dataset.inboxMsgIdx);
          inboxState.activeMsgIdx = inboxState.activeMsgIdx === idx ? -1 : idx;
          inboxState.confirmSingleDelId = '';
          renderInboxModal();
          return;
        }
      }
      if (inboxState.view === 'detail' && (inboxState.activeMsgIdx !== -1 || inboxState.confirmSingleDelId) && e.target.closest('.yhn-inbox-chat') && !e.target.closest('button, a')) {
        inboxState.activeMsgIdx = -1;
        inboxState.confirmSingleDelId = '';
        renderInboxModal();
        return;
      }
      const picImg = e.target.closest('.yhn-ic-pic');
      if (picImg && picImg.src) {
        stopEvent(e);
        openImagePreview(picImg.src, [picImg.src]);
        return;
      }
      const innerLink = e.target.closest('a[data-inbox-link]');
      if (innerLink) {
        const rawHref = innerLink.getAttribute('href') || '';
        const topic = parseTopicLink(innerLink);
        const reMatch = rawHref.match(/\/bbs\/book_re\.aspx\?[^#]*\bid=(\d+)/i);
        const floorMatch = rawHref.match(/[?&]tofloor=(\d+)/i);
        const targetId = topic ? topic.id : (reMatch ? reMatch[1] : '');
        if (targetId && state.config.openMode === 'modal') {
          stopEvent(e);
          closeInboxModal();
          const targetHref = topic ? topic.href : `${location.origin}/bbs-${targetId}.html`;
          const targetFloor = floorMatch ? (Number(floorMatch[1]) || 0) : 0;
          openPostDetail(targetId, targetHref, topic ? topic.title : '', false, false, targetFloor ? { locateFloor: targetFloor } : {});
        } else {
          ensureYaohuoModernUiCookie();
          const modernHref = normalizeModernInboxUrl(rawHref);
          if (modernHref && modernHref !== rawHref) innerLink.setAttribute('href', modernHref);
          innerLink.setAttribute('target', '_blank');
        }
      }
    });

    tagOverlay.addEventListener('click', (e) => {
      if (e.target === tagOverlay || e.target.closest('[data-close-tag]')) {
        tagOverlay.style.display = 'none';
      }
    });

    saveOverlay.addEventListener('click', (e) => {
      if (e.target === saveOverlay || e.target.closest('[data-close-save]')) {
        saveOverlay.style.display = 'none';
        return;
      }
      const fmtBtn = e.target.closest('[data-export-fmt]');
      if (fmtBtn) {
        const fmt = fmtBtn.dataset.exportFmt;
        const withReplies = !!(saveOverlay.querySelector('.yhn-save-with-replies') && saveOverlay.querySelector('.yhn-save-with-replies').checked);
        saveOverlay.style.display = 'none';
        if (fmt === 'md') exportPostAsMarkdown(withReplies);
        else if (fmt === 'pdf') exportPostAsPdf(withReplies);
        else if (fmt === 'html') exportPostAsHtml(withReplies);
        else if (fmt === 'png') exportPostAsImage(withReplies);
      }
    });

    favPickerOverlay.addEventListener('click', (e) => {
      if (e.target === favPickerOverlay || e.target.closest('[data-fav-picker-close]')) {
        stopEvent(e);
        closeFavPicker();
        return;
      }
      const moveBtn = e.target.closest('[data-fav-move-id]');
      if (moveBtn) {
        stopEvent(e);
        handleFavMove(moveBtn.dataset.favMoveId, moveBtn.dataset.favMoveName || '');
        return;
      }
      if (e.target.closest('[data-fav-create-toggle]')) {
        stopEvent(e);
        setFavCreateMode(true);
        return;
      }
      if (e.target.closest('[data-fav-create-cancel]')) {
        stopEvent(e);
        setFavCreateMode(false);
        return;
      }
      if (e.target.closest('[data-fav-create-submit]')) {
        stopEvent(e);
        const inp = favPickerOverlay.querySelector('.yhn-fav-create-input');
        handleFavCreateMove(inp ? inp.value : '');
        return;
      }
      if (e.target.closest('[data-fav-unfav]')) {
        stopEvent(e);
        handleFavUnfav();
      }
    });

    favPickerOverlay.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target && e.target.classList && e.target.classList.contains('yhn-fav-create-input')) {
        stopEvent(e);
        handleFavCreateMove(e.target.value);
      }
    });

    favPickerOverlay.addEventListener('touchmove', (e) => {
      if (!favPickerOverlay.classList.contains('is-mobile')) return;
      const list = e.target && e.target.closest ? e.target.closest('.yhn-fav-picker-list') : null;
      if (!list || list.scrollHeight <= list.clientHeight + 1) {
        e.preventDefault();
      }
    }, { passive: false });

    favPickerOverlay.addEventListener('input', (e) => {
      if (!e.target || !e.target.classList || !e.target.classList.contains('yhn-fav-create-input')) return;
      const val = e.target.value || '';
      const cnt = favPickerOverlay.querySelector('[data-fav-create-count]');
      const submitBtn = favPickerOverlay.querySelector('[data-fav-create-submit]');
      if (cnt) cnt.textContent = `${val.length}/6`;
      if (submitBtn && !favPickerBusy) submitBtn.disabled = val.trim().length === 0;
    });

    previewOverlay.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-preview-step]');
      if (nav) {
        e.preventDefault();
        e.stopPropagation();
        stepImagePreview(Number(nav.dataset.previewStep));
        return;
      }
      const zoomBtn = e.target.closest('[data-preview-zoom]');
      if (zoomBtn) {
        e.preventDefault();
        e.stopPropagation();
        previewState.scale = Math.min(5, Math.max(0.3, previewState.scale + Number(zoomBtn.dataset.previewZoom || 0)));
        applyPreviewImageLayout();
        return;
      }
      if (e.target.closest('[data-preview-reset]')) {
        e.preventDefault();
        e.stopPropagation();
        previewState.scale = 1;
        applyPreviewImageLayout();
        return;
      }
      if (e.target.closest('[data-preview-fit]')) {
        e.preventDefault();
        e.stopPropagation();
        previewState.mode = previewState.mode === 'width' ? 'fit' : 'width';
        previewState.scale = 1;
        applyPreviewImageLayout(true);
        return;
      }
      const blank = e.target === previewOverlay ||
        e.target.classList.contains('yhn-preview-stage') ||
        e.target.closest('.yhn-preview-close');
      if (blank) {
        if (Date.now() - previewSwipedAt < 350) return;
        e.preventDefault();
        e.stopPropagation();
        closeImagePreview();
      }
    });
    previewOverlay.addEventListener('wheel', (e) => {
      const zoomWheel = e.ctrlKey || e.metaKey || (!previewState.isLong && previewState.scale <= 1);
      if (!zoomWheel) return;
      e.preventDefault();
      previewState.scale = Math.min(5, Math.max(0.3, previewState.scale + (e.deltaY < 0 ? 0.15 : -0.15)));
      applyPreviewImageLayout();
    }, { passive: false });

    // 移动端灯箱：GPU 双指捏合缩放（零回流 60fps）+ 轴向锁定左右滑图 + 双击缩放
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let touchAxis = '';
    let touchDeltaX = 0;
    let lastTapTime = 0;
    let pinching = false;
    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let pinchTargetScale = 1;
    let pinchStartMidX = 0;
    let pinchStartMidY = 0;
    let pinchOriginX = 0;
    let pinchOriginY = 0;
    let pinchStartRectLeft = 0;
    let pinchStartRectTop = 0;
    let pinchMoveDx = 0;
    let pinchMoveDy = 0;
    let pinchRaf = 0;
    let pinchPending = null;
    let suppressSingleUntilAllUp = false;

    // 关闭/切图时彻底清理捏合状态与挂起帧，避免旧 rAF 写入新图或残留变换
    resetPreviewPinch = () => {
      pinching = false;
      pinchPending = null;
      pinchMoveDx = 0;
      pinchMoveDy = 0;
      pinchTargetScale = previewState.scale || 1;
      suppressSingleUntilAllUp = false;
      touchAxis = '';
      touchDeltaX = 0;
      lastTapTime = 0;
      if (pinchRaf) { cancelAnimationFrame(pinchRaf); pinchRaf = 0; }
      const img = previewOverlay.querySelector('.yhn-preview-img');
      if (img) {
        img.style.transition = 'none';
        img.style.transform = '';
        img.style.transformOrigin = '';
        img.style.opacity = '1';
      }
    };

    // 阻止 iOS Safari 原生手势抢占整页缩放
    ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
      previewOverlay.addEventListener(type, (e) => { e.preventDefault(); }, { passive: false });
    });

    const getTouchPairMetrics = (touches) => {
      const t0 = touches[0];
      const t1 = touches[1];
      return {
        dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
        midX: (t0.clientX + t1.clientX) / 2,
        midY: (t0.clientY + t1.clientY) / 2
      };
    };

    const flushPinchFrame = () => {
      pinchRaf = 0;
      if (!pinching || !pinchPending) return;
      const { scale, dx, dy } = pinchPending;
      pinchPending = null;
      const img = previewOverlay.querySelector('.yhn-preview-img');
      if (img) {
        const relScale = scale / Math.max(0.1, pinchStartScale);
        img.style.transition = 'none';
        img.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${relScale})`;
      }
      const scaleEl = previewOverlay.querySelector('[data-preview-reset]');
      if (scaleEl) scaleEl.textContent = Math.round(scale * 100) + '%';
    };

    const finishPinch = () => {
      if (!pinching) return;
      pinching = false;
      suppressSingleUntilAllUp = true;
      pinchPending = null;
      if (pinchRaf) { cancelAnimationFrame(pinchRaf); pinchRaf = 0; }
      previewSwipedAt = Date.now();
      lastTapTime = 0;
      const stage = previewOverlay.querySelector('.yhn-preview-stage');
      const img = previewOverlay.querySelector('.yhn-preview-img');
      const nextScale = (!previewState.isLong && pinchTargetScale < 1.04 && pinchTargetScale > 0.85)
        ? 1
        : Math.max(0.5, Math.min(5, pinchTargetScale));
      const ratio = nextScale / Math.max(0.1, pinchStartScale);
      const targetX = pinchStartRectLeft + pinchOriginX + pinchMoveDx;
      const targetY = pinchStartRectTop + pinchOriginY + pinchMoveDy;
      previewState.scale = nextScale;
      if (img) {
        img.style.transition = 'none';
        img.style.transform = '';
        img.style.transformOrigin = '';
        img.style.opacity = '1';
      }
      applyPreviewImageLayout(false);
      // 按最终实际比例回填滚动位置，将双指锚点稳定在松手前的视觉位置
      if (img && stage && stage.classList.contains('is-scrollable')) {
        const newRect = img.getBoundingClientRect();
        const deltaLeft = newRect.left + pinchOriginX * ratio - targetX;
        const deltaTop = newRect.top + pinchOriginY * ratio - targetY;
        stage.scrollLeft = Math.max(0, Math.round(stage.scrollLeft + deltaLeft));
        stage.scrollTop = Math.max(0, Math.round(stage.scrollTop + deltaTop));
      }
      pinchMoveDx = 0;
      pinchMoveDy = 0;
    };

    previewOverlay.addEventListener('touchstart', (e) => {
      const img = previewOverlay.querySelector('.yhn-preview-img');
      if (e.touches.length === 2) {
        pinching = true;
        suppressSingleUntilAllUp = true;
        touchAxis = '';
        touchDeltaX = 0;
        previewSwipedAt = Date.now();
        if (pinchRaf) { cancelAnimationFrame(pinchRaf); pinchRaf = 0; }
        pinchPending = null;
        const m = getTouchPairMetrics(e.touches);
        pinchStartDist = Math.max(10, m.dist);
        pinchStartScale = previewState.scale || 1;
        pinchTargetScale = pinchStartScale;
        pinchStartMidX = m.midX;
        pinchStartMidY = m.midY;
        pinchMoveDx = 0;
        pinchMoveDy = 0;
        if (img) {
          img.style.transition = 'none';
          img.style.transform = '';
          img.style.opacity = '1';
          const rect = img.getBoundingClientRect();
          pinchStartRectLeft = rect.left;
          pinchStartRectTop = rect.top;
          pinchOriginX = Math.max(0, Math.min(rect.width, m.midX - rect.left));
          pinchOriginY = Math.max(0, Math.min(rect.height, m.midY - rect.top));
          img.style.transformOrigin = `${pinchOriginX}px ${pinchOriginY}px`;
        }
        return;
      }
      if (pinching || e.touches.length !== 1 || suppressSingleUntilAllUp) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
      touchAxis = '';
      touchDeltaX = 0;
      if (img) img.style.transition = 'none';
    }, { passive: true });
    previewOverlay.addEventListener('touchmove', (e) => {
      if (pinching && e.touches.length === 2) {
        e.preventDefault();
        previewSwipedAt = Date.now();
        const m = getTouchPairMetrics(e.touches);
        const nextScale = Math.max(0.5, Math.min(5, pinchStartScale * (m.dist / pinchStartDist)));
        pinchTargetScale = nextScale;
        pinchMoveDx = Math.round((m.midX - pinchStartMidX) * 0.6);
        pinchMoveDy = Math.round((m.midY - pinchStartMidY) * 0.6);
        pinchPending = { scale: nextScale, dx: pinchMoveDx, dy: pinchMoveDy };
        if (!pinchRaf) pinchRaf = requestAnimationFrame(flushPinchFrame);
        return;
      }
      if (pinching || e.touches.length !== 1 || suppressSingleUntilAllUp) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (!touchAxis) {
        if (Math.abs(dx) <= 8 && Math.abs(dy) <= 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1 && previewState.list.length > 1 && previewState.scale <= 1.05) {
          touchAxis = 'x';
        } else {
          touchAxis = 'y';
        }
      }
      if (touchAxis !== 'x') return;
      e.preventDefault();
      if (Math.abs(dx) > 8) previewSwipedAt = Date.now();
      touchDeltaX = dx;
      const img = previewOverlay.querySelector('.yhn-preview-img');
      if (img) {
        img.style.transition = 'none';
        img.style.transform = `translate3d(${dx}px, 0, 0)`;
        img.style.opacity = String(Math.max(0.45, 1 - Math.abs(dx) / 360));
      }
    }, { passive: false });
    previewOverlay.addEventListener('touchend', (e) => {
      if (pinching) {
        if (e.touches.length < 2) finishPinch();
        return;
      }
      if (suppressSingleUntilAllUp) {
        touchAxis = '';
        touchDeltaX = 0;
        if (e.touches.length === 0) suppressSingleUntilAllUp = false;
        return;
      }
      const img = previewOverlay.querySelector('.yhn-preview-img');
      if (touchAxis === 'x') {
        const dx = touchDeltaX;
        const velocity = Math.abs(dx) / Math.max(1, Date.now() - touchStartTime);
        touchAxis = '';
        touchDeltaX = 0;
        previewSwipedAt = Date.now();
        if (Math.abs(dx) > 42 || (Math.abs(dx) > 22 && velocity > 0.35)) {
          stepImagePreview(dx < 0 ? 1 : -1);
        } else if (img) {
          img.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
          img.style.transform = 'translate3d(0, 0, 0)';
          img.style.opacity = '1';
        }
        return;
      }
      if (touchAxis === 'y') {
        touchAxis = '';
        touchDeltaX = 0;
        return;
      }
      touchAxis = '';
      touchDeltaX = 0;
      // 双击图片切换缩放（长图保持适宽阅读：1x <-> 1.6x，普通图 1x <-> 2x）
      if (e.target && e.target.tagName === 'IMG') {
        const now = Date.now();
        if (now - lastTapTime < 280) {
          const canZoom = previewState.scale > 1.2;
          previewState.scale = canZoom ? 1 : (previewState.isLong ? 1.6 : 2);
          applyPreviewImageLayout();
          lastTapTime = 0;
        } else {
          lastTapTime = now;
        }
      }
    }, { passive: true });
    previewOverlay.addEventListener('touchcancel', () => {
      if (pinching) finishPinch();
      suppressSingleUntilAllUp = false;
      touchAxis = '';
      touchDeltaX = 0;
    }, { passive: true });

    // 记录用户主动滚动意图：未主动滚动前禁止 iframe 挂载或浏览器滚动恢复把视口拉到评论区
    const markUserScrolled = () => {
      stopReplyBoxLock();
      if (state.showDetail && state.post) {
        state.post._userScrolled = true;
        state.post._pendingScrollTarget = '';
        state.post._pendingScrollFloor = 0;
        state.post._pendingScrollTs = 0;
      }
    };
    modalOverlay.addEventListener('wheel', markUserScrolled, { passive: true });
    modalOverlay.addEventListener('touchmove', markUserScrolled, { passive: true });
    // 拖拽弹窗右侧原生滚动条时也立刻标记为主动滚动，避免回复框加载后弹回顶部
    modalOverlay.addEventListener('pointerdown', (e) => {
      if (e.target === modalOverlay && e.offsetX > modalOverlay.clientWidth) markUserScrolled();
    }, { passive: true });
    window.addEventListener('wheel', markUserScrolled, { passive: true });
    window.addEventListener('touchmove', markUserScrolled, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!state.showDetail) return;
      if (['PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) {
        const tag = (e.target && e.target.tagName) || '';
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && !(e.target && e.target.isContentEditable)) {
          markUserScrolled();
        }
      }
    }, { passive: true });
    window.addEventListener('load', () => {
      if (state.isStandalone && state.showDetail && state.post && !state.post._userScrolled) {
        resetPostScrollTop(state.post);
      }
    });

    // 全局点击拦截（底部胶囊菜单、帖子弹框、信箱弹框、隐藏 Base64 提示、关闭主帖操作菜单）
    document.addEventListener('click', (e) => {
      const dockSetting = e.target.closest ? e.target.closest('[data-dock-setting]') : null;
      if (dockSetting) {
        stopEvent(e);
        closeAllDockMenus();
        if (state.updateInfo && state.updateInfo.hasUpdate) state.settingTab = 3;
        openSettingModal();
        return;
      }
      const dockToggle = e.target.closest ? e.target.closest('[data-dock-toggle]') : null;
      if (dockToggle) {
        e.preventDefault();
        e.stopPropagation();
        const key = dockToggle.dataset.dockToggle;
        const menu = key === 'more'
          ? document.querySelector('.yhn-dock-more-pop')
          : (key === 'search'
              ? document.querySelector('.yhn-dock-search-pop')
              : (dockToggle.closest('.yhn-dock') ? dockToggle.closest('.yhn-dock').querySelector(`[data-dock-menu="${key}"]`) : null));
        if (!menu) return;
        const willOpen = !menu.classList.contains('is-open');
        closeAllDockMenus();
        if (willOpen) {
          menu.classList.add('is-open');
          dockToggle.setAttribute('aria-expanded', 'true');
          if (key === 'search') {
            const inp = menu.querySelector('input[type="search"]');
            if (inp) setTimeout(() => inp.focus(), 40);
          }
        }
        return;
      }
      const dockInbox = e.target.closest ? e.target.closest('[data-dock-inbox]') : null;
      if (dockInbox) {
        if (state.config.takeOverInbox) {
          stopEvent(e);
          closeAllDockMenus();
          openInboxModal(state.pageInfo.pageType === PageType.Inbox ? location.href : '/bbs/messagelist.aspx');
        } else {
          ensureYaohuoModernUiCookie();
          closeAllDockMenus();
        }
        return;
      }
      if (!e.target.closest || (!e.target.closest('.yhn-dock') && !e.target.closest('.yhn-dock-more-pop') && !e.target.closest('.yhn-dock-search-pop'))) {
        closeAllDockMenus();
      }
      if (!e.target.closest || !e.target.closest('.yhn-tool-more-wrap')) {
        modalOverlay.querySelectorAll('.yhn-tool-more-menu').forEach((m) => { m.style.display = 'none'; });
      }
      if (!e.target.closest || (!e.target.closest('.yhn-jump-pop') && !e.target.closest('[data-toggle-jump-pop]'))) {
        closeJumpPopover();
      }
      if (b64Box.style.display !== 'none' && !b64Box.contains(e.target)) {
        b64Box.style.display = 'none';
      }
      if (favPickerOverlay && favPickerOverlay.style.display !== 'none' && !favPickerOverlay.contains(e.target) && (!e.target.closest || !e.target.closest('[data-toggle-fav]'))) {
        closeFavPicker();
      }
      const a = e.target.closest ? e.target.closest('a') : null;
      if (!a || a.closest('#yh-next-app')) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;

      const href = a.getAttribute('href') || '';
      if (state.config.takeOverInbox && href && !/^javascript:/i.test(href)) {
        try {
          const u = new URL(href, location.origin);
          if (u.origin === location.origin) {
            const p = u.pathname.toLowerCase();
            if (p.endsWith('/bbs/messagelist.aspx') && state.pageInfo.pageType !== PageType.Inbox) {
              stopEvent(e);
              openInboxModal(u.href);
              return;
            }
            if (p.endsWith('/bbs/messagelist_add.aspx')) {
              stopEvent(e);
              const toUid = u.searchParams.get('touserid') || u.searchParams.get('toid') || '';
              openInboxCompose(toUid);
              return;
            }
            if (p.endsWith('/bbs/messagelist_view.aspx') && u.searchParams.get('id') && state.pageInfo.pageType !== PageType.Inbox) {
              stopEvent(e);
              openInboxConversation({ href: u.pathname + u.search, from: (a.textContent || '').trim(), unread: false });
              return;
            }
          }
        } catch (_) {}
      }

      const topic = parseTopicLink(a);
      if (topic && state.pageInfo.pageType !== PageType.Post) {
        let locateUid = a.dataset.locateUid || '';
        let locateTime = '';
        if (!locateUid && /\/bbs\/book_list_log\.aspx/i.test(location.pathname)) {
          const row = a.closest('.booklog-item, li, div, p');
          const isReplyLog = !!(row && (row.querySelector('.booklog-kind--reply') || /回复了帖子/.test(row.textContent || '')));
          if (isReplyLog) {
            const pageParams = new URLSearchParams(location.search || '');
            locateUid = pageParams.get('touserid') || state.user.uid || '';
          }
        } else if (!locateUid && /\/bbs\/book_re_my\.aspx/i.test(location.pathname)) {
          const pageParams = new URLSearchParams(location.search || '');
          locateUid = pageParams.get('touserid') || pageParams.get('key') || state.user.uid || '';
          const metaEl = a.closest('.reply-meta, li, div, p');
          const tm = (metaEl?.textContent || '').match(/(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}|\d{2}-\d{2}\s+\d{2}:\d{2})/);
          if (tm) locateTime = tm[1];
        }
        if (state.config.openMode === 'modal') {
          stopEvent(e);
          openPostDetail(topic.id, topic.href, topic.title, false, false, locateUid ? { locateUid, locateTime } : {});
          return;
        }
        if (state.config.openMode === 'newTab') {
          stopEvent(e);
          const targetUrl = locateUid && !topic.href.includes('#')
            ? `${topic.href}#yhn-uid=${encodeURIComponent(locateUid)}`
            : topic.href;
          gmOpenInTab(targetUrl, state.config.newTabOpenActive);
          return;
        }
        if (locateUid && !(a.getAttribute('href') || '').includes('#')) {
          a.setAttribute('href', `${topic.href}#yhn-uid=${encodeURIComponent(locateUid)}`);
        }
      }
    }, true);

    // 全局 ESC、灯箱左右切图、弹窗快捷键与浏览器返回键
    window.addEventListener('keydown', (e) => {
      if (previewOverlay.style.display !== 'none') {
        if (e.key === 'ArrowLeft') { e.preventDefault(); return stepImagePreview(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); return stepImagePreview(1); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeImagePreview(); return; }
      }
      if (e.key === 'Escape') {
        if (document.getElementById('yhn-user-card-pop') || document.getElementById('yhn-user-card-mask')) {
          if (typeof closeUserCard === 'function') closeUserCard(true);
          return;
        }
        if (document.getElementById('yhn-home-bank-pop') || document.getElementById('yhn-home-bank-mask')) {
          if (typeof hideHomeBankPopover === 'function') hideHomeBankPopover(true);
          if (typeof closeHomeBankSheet === 'function') closeHomeBankSheet();
          return;
        }
        if (document.getElementById('yhn-sel-copy-bar')) {
          document.getElementById('yhn-sel-copy-bar').remove();
          return;
        }
        if (emojiStudioCtx) { closeEmojiStudio(true); return; }
        if (favPickerOverlay && favPickerOverlay.style.display !== 'none') { closeFavPicker(); return; }
        if (closeJumpPopover()) return;
        if (closeAllDockMenus()) return;
        if (settingOverlay.style.display !== 'none') renderSettingModal(false);
        else if (saveOverlay.style.display !== 'none') saveOverlay.style.display = 'none';
        else if (inboxOverlay.style.display !== 'none') handleInboxEscape();
        else if (tagOverlay.style.display !== 'none') tagOverlay.style.display = 'none';
        else if (closeMobileScrubber()) { /* 关闭底部跳楼滑块 */ }
        else if (state.deckSheetOpen) setDeckSheetOpen(false);
        else if (state.showRelation) updateRelationPanel();
        else if (state.showDetail && !state.isStandalone) closePostDetail();
        return;
      }
      if (!state.showDetail || e.ctrlKey || e.metaKey || e.altKey || isEditableEl(e.target)) return;
      if (settingOverlay.style.display !== 'none' || saveOverlay.style.display !== 'none' || inboxOverlay.style.display !== 'none' || tagOverlay.style.display !== 'none' || (favPickerOverlay && favPickerOverlay.style.display !== 'none') || emojiStudioCtx || state.deckSheetOpen) return;
      if (modalOverlay && modalOverlay.querySelector('.yhn-jump-pop.is-open')) return;
      if (e.key === 'ArrowLeft' && !state.isStandalone) {
        e.preventDefault();
        navigateAdjacentListPost(-1);
        return;
      }
      if (e.key === 'ArrowRight' && !state.isStandalone) {
        e.preventDefault();
        navigateAdjacentListPost(1);
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && state.user.isLogin && state.post && state.post.actions && state.post.actions.replyForm) {
        e.preventDefault();
        scrollToAndFocusReplyBox();
        return;
      }
      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        const curDt = state.config.commentDisplayType;
        if (curDt === CommentDisplayType.OnlyOp) {
          state.config.commentDisplayType = (typeof state._prevCommentDt === 'number' && state._prevCommentDt !== CommentDisplayType.OnlyOp)
            ? state._prevCommentDt
            : CommentDisplayType.FloorInFloorNoCallUser;
          showToast('已切换：全部回复', 'info');
        } else {
          state._prevCommentDt = curDt;
          state.config.commentDisplayType = CommentDisplayType.OnlyOp;
          showToast('已切换：只看楼主', 'info');
        }
        saveConfig(state.config);
        renderCommentsOnly();
      }
    });

    window.addEventListener('popstate', (e) => {
      if (state.ignoreNextPopstate) {
        state.ignoreNextPopstate = false;
        return;
      }
      if (previewOverlay.style.display !== 'none') {
        closeImagePreview();
        return;
      }
      if (state.showDetail && !state.isStandalone) {
        state.modalHistoryDepth = Math.max(0, state.modalHistoryDepth - 1);
        if (e.state && e.state.yhnModal && state.modalDeck.length > 1) {
          const curTab = state.modalActiveIdx >= 0 ? state.modalDeck[state.modalActiveIdx] : null;
          if (curTab && state.post && String(curTab.id) === String(state.post.id)) {
            curTab.scrollTop = modalOverlay ? modalOverlay.scrollTop : 0;
            if (state.post.title) curTab.title = state.post.title;
          }
          let targetIdx = state.modalDeck.findIndex((t) => String(t.id) === String(e.state.postId));
          if (targetIdx < 0) targetIdx = state.modalActiveIdx > 0 ? state.modalActiveIdx - 1 : 0;
          if (targetIdx < state.modalActiveIdx && state.modalActiveIdx < state.modalDeck.length) {
            state.modalDeck.splice(state.modalActiveIdx, 1);
          }
          if (targetIdx < 0 || targetIdx >= state.modalDeck.length) targetIdx = Math.max(0, state.modalDeck.length - 1);
          state.modalActiveIdx = targetIdx;
          const tab = state.modalDeck[targetIdx];
          if (tab) {
            openPostDetail(tab.id, tab.href, tab.title, false, false, { fromHistoryBack: true, restoreScrollTop: tab.scrollTop });
            return;
          }
        }
        closePostDetail(true);
      }
    });

    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyThemeAndStyle);
    }
  }

  // ==================== 样式注入 ====================
  gmAddStyle(`
    #yh-next-app {
      --yhn-bg: #f1f5f9;
      --yhn-card: #ffffff;
      --yhn-card-alt: #f8fafc;
      --yhn-text: #1d1d1f;
      --yhn-text-body: #1d1d1f;
      --yhn-text-sub: #52525b;
      --yhn-text-muted: #71717a;
      --yhn-nick: #2b6cb0;
      --yhn-nick-op: #1d4ed8;
      --yhn-border: #e2e8f0;
      --yhn-guide: #dbe4ef;
      --yhn-primary: #2563eb;
      --yhn-danger: #ef4444;
      --yhn-floor-bg: #f1f5f9;
      --yhn-quote-bg: #f8fafc;
      --yhn-shadow: 0 2px 12px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.03);
      --yhn-font-scale: 1;
      --yhn-fs-title: 21px;
      --yhn-fs-body: 16px;
      --yhn-fs-comment: 15px;
      --yhn-fs-mb-title: 19px;
      --yhn-fs-mb-body: 16px;
      --yhn-fs-mb-comment: 15px;
      --yhn-font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Segoe UI", "Microsoft YaHei", sans-serif;
      font-family: var(--yhn-font-sans);
      font-size: 14px;
      line-height: 1.65;
      color: var(--yhn-text);
      -webkit-font-smoothing: auto;
      -moz-osx-font-smoothing: auto;
      text-rendering: auto;
      font-kerning: normal;
    }
    @supports (-webkit-touch-callout: none) {
      #yh-next-app {
        -webkit-font-smoothing: antialiased;
      }
    }
    /* 全站统一原站与 Modern 页字体及清晰度（覆盖首页/新帖/板块/收藏/我的地盘/信箱，不触碰图标字体与 code/pre） */
    :root {
      --font-body: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Segoe UI", "Microsoft YaHei", sans-serif;
      --c-text-3: #6e6e73;
    }
    @media (prefers-color-scheme: dark) {
      html.yh-theme-system { --c-text-3: #98989d; }
    }
    html.yh-theme-dark { --c-text-3: #98989d; }
    #yh-next-app, #yh-next-app * { box-sizing: border-box; }
    #yh-next-app a { font-size: inherit; }
    #yh-next-app.yhn-dark {
      --yhn-bg: #0c0c0e;
      --yhn-card: #161618;
      --yhn-card-alt: #1e1e21;
      --yhn-text: #f4f4f5;
      --yhn-text-body: #e4e4e7;
      --yhn-text-sub: #a1a1aa;
      --yhn-text-muted: #71717a;
      --yhn-nick: #e4e4e7;
      --yhn-nick-op: #60a5fa;
      --yhn-border: rgba(255, 255, 255, 0.07);
      --yhn-guide: rgba(255, 255, 255, 0.11);
      --yhn-primary: #3b82f6;
      --yhn-floor-bg: #202024;
      --yhn-quote-bg: #1b1b1f;
      --yhn-shadow: 0 8px 30px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.055);
    }
    #yh-next-app.yhn-dark .yhn-post-detail::before {
      background: rgba(6, 6, 8, 0.72);
    }
    #yh-next-app.yhn-dark .yhn-box {
      border-color: rgba(255, 255, 255, 0.075);
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.055);
    }
    #yh-next-app.yhn-dark .yhn-toolbar {
      background: #161618;
      border-top-color: rgba(255, 255, 255, 0.06);
    }
    #yh-next-app.yhn-dark .yhn-tool-more-btn {
      color: #a1a1aa;
      padding: 4px 10px;
      font-weight: 700;
      letter-spacing: 1px;
    }
    #yh-next-app.yhn-dark .yhn-tool-more-btn:hover {
      background: rgba(255, 255, 255, 0.08);
      color: #f4f4f5;
    }
    #yh-next-app.yhn-dark .yhn-avatar,
    #yh-next-app.yhn-dark .yhn-rd-dot {
      filter: saturate(0.62) brightness(0.84);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
    }
    #yh-next-app.yhn-dark .yhn-badge.op {
      background: rgba(59, 130, 246, 0.14);
      color: #93c5fd;
    }
    #yh-next-app.yhn-dark .yhn-badge.online {
      background: rgba(34, 197, 94, 0.12);
      color: #86efac;
    }
    #yh-next-app.yhn-dark .yhn-badge.level {
      background: rgba(255, 255, 255, 0.06);
      color: #a1a1aa;
    }
    #yh-next-app.yhn-dark .yhn-badge.reward {
      background: rgba(248, 113, 113, 0.12);
      color: #fca5a5;
      border-color: rgba(248, 113, 113, 0.24);
    }
    #yh-next-app.yhn-dark .yhn-side-btn {
      background: rgba(24, 24, 27, 0.92);
      border-color: rgba(255, 255, 255, 0.08);
      color: #a1a1aa;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }
    #yh-next-app.yhn-dark .yhn-side-btn:hover {
      color: #f4f4f5;
      border-color: rgba(255, 255, 255, 0.18);
      background: rgba(34, 34, 38, 0.96);
    }
    #yh-next-app.yhn-dark .yhn-dock,
    #yh-next-app.yhn-dark .yhn-dock-pop {
      background: rgba(24, 24, 27, 0.92);
      border-color: rgba(255, 255, 255, 0.09);
      box-shadow: 0 10px 32px rgba(0, 0, 0, 0.50), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }
    body.yhn-hide-origin-post {
      max-width: none !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    body.yhn-hide-origin-post > *:not(#yh-next-app):not(#emoticon-container):not(.emoticon-popup) { display: none !important; }
    /* 独立楼中楼视图隐藏悬浮设置胶囊，底部按钮与弹窗打开保持 100% 一致 */
    body.yhn-hide-origin-post .yhn-fab-group { display: none !important; }

    /* 底部居中悬浮毛玻璃胶囊快捷导航 */
    body.yhn-has-bottomnav {
      padding-bottom: calc(68px + env(safe-area-inset-bottom, 0px)) !important;
    }
    body.yhn-has-bottomnav .yhn-fab-group {
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    }
    .yhn-dock {
      position: fixed;
      left: 0;
      right: 0;
      margin: 0 auto;
      width: max-content;
      bottom: calc(12px + env(safe-area-inset-bottom, 0px));
      z-index: 99980;
      display: none;
      align-items: center;
      gap: 2px;
      padding: 5px 8px;
      max-width: calc(100vw - 16px);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(14px) saturate(160%);
      -webkit-backdrop-filter: blur(14px) saturate(160%);
      border: 1px solid rgba(15, 23, 42, 0.09);
      box-shadow: 0 8px 28px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.05);
    }
    #yh-next-app .yhn-dock .yhn-dock-item {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 2px;
      height: 32px !important;
      min-height: 32px !important;
      margin: 0 !important;
      padding: 0 11px !important;
      border-radius: 999px !important;
      color: var(--yhn-text);
      font-family: inherit !important;
      font-size: 13px !important;
      line-height: 1 !important;
      font-weight: 500;
      vertical-align: middle !important;
      text-decoration: none !important;
      background: transparent;
      border: none !important;
      outline: none !important;
      appearance: none !important;
      -webkit-appearance: none !important;
      -webkit-tap-highlight-color: transparent;
      cursor: pointer;
      white-space: nowrap;
      user-select: none;
      transition: background 0.15s ease, color 0.15s ease, transform 0.12s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    #yh-next-app .yhn-dock .yhn-dock-item:focus-visible {
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.30);
    }
    #yh-next-app .yhn-dock .yhn-dock-item:hover {
      background: rgba(15, 23, 42, 0.055);
      color: var(--yhn-primary);
    }
    #yh-next-app.yhn-dark .yhn-dock .yhn-dock-item:hover {
      background: rgba(255, 255, 255, 0.08);
      color: var(--yhn-nick);
    }
    #yh-next-app .yhn-dock .yhn-dock-item:active {
      transform: scale(0.93);
      background: rgba(37, 99, 235, 0.14);
      color: var(--yhn-primary);
    }
    #yh-next-app .yhn-dock .yhn-dock-item.active,
    #yh-next-app .yhn-dock .yhn-dock-item[aria-expanded="true"] {
      background: rgba(37, 99, 235, 0.11);
      color: var(--yhn-primary);
      font-weight: 600;
    }
    #yh-next-app.yhn-dark .yhn-dock .yhn-dock-item.active,
    #yh-next-app.yhn-dark .yhn-dock .yhn-dock-item[aria-expanded="true"] {
      background: rgba(88, 166, 255, 0.16);
      color: var(--yhn-nick);
    }
    #yh-next-app .yhn-dock .yhn-dock-item.has-update { position: relative; color: var(--yhn-primary); }
    #yh-next-app .yhn-dock .yhn-dock-item.has-update::after {
      content: '';
      position: absolute;
      top: 5px;
      right: 5px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #ef4444;
    }
    /* 底部胶囊开启时，把设置入口收进胶囊内部，隐藏多余的独立“⚙ Yaohuo Kit”悬浮球 */
    body.yhn-has-bottomnav:not(.yhn-hide-origin-post) #yhn-setting-fab { display: none !important; }
    @media (min-width: 769px) {
      body.yhn-has-bottomnav #yhn-setting-fab { display: none !important; }
    }
    .yhn-dock-sep {
      width: 1px;
      height: 16px;
      background: var(--yhn-border);
      margin: 0 3px;
      flex-shrink: 0;
    }
    .yhn-dock-drop {
      position: relative;
      display: inline-flex;
      align-items: center;
      height: 32px;
      margin: 0;
      padding: 0;
    }
    #yh-next-app .yhn-dock .yhn-dock-mb-only { display: none !important; }
    .yhn-dock-pop {
      position: absolute;
      bottom: calc(100% + 10px);
      right: 0;
      min-width: 132px;
      padding: 6px;
      border-radius: 12px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: 0 12px 34px rgba(15, 23, 42, 0.18);
      z-index: 99985;
      display: none;
      flex-direction: column;
      gap: 2px;
    }
    @keyframes yhnDockPopIn {
      from { opacity: 0; transform: translateY(6px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .yhn-dock-pop.is-open {
      display: flex;
      animation: yhnDockPopIn 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .yhn-dock-pop a {
      display: flex;
      align-items: center;
      padding: 6px 9px;
      border-radius: 7px;
      color: var(--yhn-text);
      text-decoration: none !important;
      font-size: 13px !important;
      line-height: 1.5;
      white-space: nowrap;
      outline: none;
      -webkit-tap-highlight-color: transparent;
      transition: background 0.12s, color 0.12s, transform 0.1s;
    }
    .yhn-dock-pop a:active, .yhn-dock-more-grid a:active {
      transform: scale(0.95);
    }
    .yhn-dock-pop a:hover {
      background: var(--yhn-card-alt);
      color: var(--yhn-primary);
    }
    .yhn-dock-search {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .yhn-dock-search input[type="search"] {
      width: 148px;
      height: 28px;
      padding: 0 9px;
      border-radius: 999px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      color: var(--yhn-text);
      font-family: inherit;
      font-size: 13px;
      outline: none;
      box-sizing: border-box;
    }
    .yhn-dock-search input[type="search"]:focus {
      border-color: var(--yhn-primary);
    }
    .yhn-dock-search button {
      height: 28px;
      padding: 0 10px;
      border: none;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.11);
      color: var(--yhn-primary);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .yhn-dock-search button:hover { background: rgba(37, 99, 235, 0.18); }
    .yhn-dock-search-pop {
      position: fixed;
      left: 0;
      right: 0;
      margin: 0 auto;
      bottom: calc(62px + env(safe-area-inset-bottom, 0px));
      width: min(360px, calc(100vw - 24px));
      padding: 10px;
      z-index: 99995;
    }
    .yhn-dock-search-pop .yhn-dock-search { width: 100%; }
    .yhn-dock-search-pop input[type="search"] { width: auto; flex: 1; min-width: 0; }
    .yhn-dock-more-pop {
      position: fixed;
      left: 0;
      right: 0;
      margin: 0 auto;
      bottom: calc(62px + env(safe-area-inset-bottom, 0px));
      width: min(320px, calc(100vw - 24px));
      min-width: 0;
      padding: 12px;
      gap: 10px;
    }
    .yhn-dock-more-search { width: 100%; }
    .yhn-dock-more-search input[type="search"] { width: auto; flex: 1; min-width: 0; }
    .yhn-dock-more-sec { display: flex; flex-direction: column; gap: 6px; }
    .yhn-dock-more-title {
      font-size: 11px;
      font-weight: 600;
      color: var(--yhn-text-muted);
      letter-spacing: 0;
      padding: 0 2px;
    }
    .yhn-dock-more-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .yhn-dock-more-grid a {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 32px;
      padding: 4px 6px;
      border-radius: 8px;
      background: var(--yhn-card-alt);
      border: 1px solid transparent;
      color: var(--yhn-text);
      font-size: 12px !important;
      line-height: 1.3;
      text-decoration: none !important;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background 0.12s, color 0.12s, border-color 0.12s;
    }
    .yhn-dock-more-grid a:hover {
      background: rgba(37, 99, 235, 0.08);
      border-color: rgba(37, 99, 235, 0.18);
      color: var(--yhn-primary);
    }
    @media (min-width: 769px) {
      .yhn-dock-more-pop { display: none !important; }
    }
    @media (max-width: 768px) {
      #yh-next-app .yhn-dock .yhn-dock-pc-only { display: none !important; }
      #yh-next-app .yhn-dock .yhn-dock-mb-only { display: inline-flex !important; }
      .yhn-dock { gap: 1px; padding: 4px 5px; max-width: calc(100vw - 12px); }
      #yh-next-app .yhn-dock .yhn-dock-item {
        height: 30px !important;
        min-height: 30px !important;
        padding: 0 7px !important;
        font-size: 12.5px !important;
      }
      .yhn-dock-drop { height: 30px; }
      /* 手机端搜索框浮在屏幕顶部居中，彻底避开软键盘与左右边缘裁切 */
      .yhn-dock-search-pop {
        top: calc(16px + env(safe-area-inset-top, 0px));
        bottom: auto;
        width: min(340px, calc(100vw - 24px));
      }
      body.yhn-hide-origin-post .yhn-dock { display: none !important; }
    }

    .yhn-fab-group {
      position: fixed; right: 16px; bottom: 20px; z-index: 99990;
      display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
    }
    .yhn-fab {
      border: 1px solid var(--yhn-border); background: var(--yhn-card); color: var(--yhn-text);
      padding: 7px 13px; border-radius: 20px; font-size: 13px; cursor: pointer;
      box-shadow: var(--yhn-shadow); transition: transform 0.15s;
    }
    .yhn-fab:hover { transform: translateY(-1px); }
    .yhn-fab.primary { background: var(--yhn-primary); color: #fff; border-color: transparent; }

    .yhn-post-detail {
      position: fixed; inset: 0; z-index: 100010;
      background: transparent;
      overflow-y: auto; overflow-anchor: none; display: none; justify-content: center; align-items: flex-start;
      padding: 24px 16px 80px; box-sizing: border-box;
    }
    /* 将毛玻璃背景抽离到 ::before，采用亮色冰雾玻璃（仿 macOS 亮色磨砂），同时避免父容器建立 fixed 包含块与动画合成层 */
    .yhn-post-detail::before {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
      background: rgba(248, 250, 252, 0.52);
      backdrop-filter: blur(6px) saturate(170%);
      -webkit-backdrop-filter: blur(6px) saturate(170%);
      animation: yhn-fade-in 0.16s ease-out;
    }
    #yh-next-app.yhn-dark .yhn-post-detail::before {
      background: rgba(6, 6, 8, 0.72);
      backdrop-filter: blur(8px) saturate(120%);
      -webkit-backdrop-filter: blur(8px) saturate(120%);
    }
    .yhn-post-detail:not(.yhn-standalone) .yhn-box {
      box-shadow: 0 16px 44px rgba(15, 23, 42, 0.12), 0 2px 8px rgba(15, 23, 42, 0.05);
    }
    #yh-next-app.yhn-dark .yhn-post-detail:not(.yhn-standalone) .yhn-box {
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }
    .yhn-post-detail.yhn-standalone {
      position: static;
      overflow-y: visible;
      overflow-x: clip;
      background: var(--yhn-bg) !important;
      min-height: 100vh;
      animation: none;
    }
    .yhn-post-detail.yhn-standalone::before {
      display: none;
    }
    @keyframes yhn-fade-in { from { opacity: 0; } to { opacity: 1; } }
    .yhn-main { position: relative; display: flex; align-items: flex-start; gap: 16px; max-width: 100%; }
    .yhn-main-wrap { width: min(820px, 92vw); max-width: 100%; min-width: 0; display: flex; flex-direction: column; gap: 16px; padding-bottom: 84px; box-sizing: border-box; }
    .yhn-box {
      background: var(--yhn-card); color: var(--yhn-text); border-radius: 14px;
      box-shadow: var(--yhn-shadow); border: 1px solid var(--yhn-border); overflow: visible;
    }
    .yhn-post-card { overflow: visible; }
    .yhn-post-card > .yhn-post-header { border-radius: 14px 14px 0 0; }
    .yhn-post-card > .yhn-toolbar { border-radius: 0 0 14px 14px; }
    .yhn-post-header { padding: 20px 24px 16px; border-bottom: 1px solid var(--yhn-border); }
    .yhn-breadcrumb { font-size: 13px; color: var(--yhn-text-sub); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .yhn-breadcrumb a { color: var(--yhn-primary); text-decoration: none; }
    .yhn-modal-back-btn {
      display: inline-flex;
      align-items: center;
      height: 24px;
      padding: 0 9px;
      margin-right: 4px;
      border-radius: 999px;
      border: none;
      background: rgba(0, 122, 255, 0.10);
      color: var(--yhn-primary);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.14s ease;
    }
    .yhn-modal-back-btn:hover { background: rgba(0, 122, 255, 0.18); }
    /* 原生 iOS 18 层叠 Sheet + UINavigationBar / UISegmentedControl 质感 */
    .yhn-deck-layers {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      margin-bottom: -16px;
      pointer-events: auto;
    }
    .yhn-deck-edge {
      flex: none;
      cursor: pointer;
      transition: background 0.18s ease, opacity 0.18s ease;
    }
    .yhn-deck-edge.is-back2 {
      width: calc(100% - 64px);
      height: 8px;
      border-radius: 14px 14px 0 0;
      background: #e5e5ea;
      border: 1px solid rgba(60, 60, 67, 0.08);
      border-bottom: none;
      opacity: 0.85;
    }
    .yhn-deck-edge.is-back1 {
      width: calc(100% - 30px);
      height: 11px;
      border-radius: 16px 16px 0 0;
      background: #f2f2f7;
      border: 1px solid rgba(60, 60, 67, 0.09);
      border-bottom: none;
      box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    .yhn-deck-edge:hover {
      background: #ffffff;
      opacity: 1;
    }
    #yh-next-app.yhn-dark .yhn-deck-edge.is-back2 {
      background: #1c1c1e;
      border-color: rgba(255, 255, 255, 0.07);
    }
    #yh-next-app.yhn-dark .yhn-deck-edge.is-back1 {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.10);
      box-shadow: 0 -2px 14px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.07);
    }
    #yh-next-app.yhn-dark .yhn-deck-edge:hover {
      background: #3a3a3c;
    }

    .yhn-deck-header {
      border-radius: 14px 14px 0 0;
      background: rgba(255, 255, 255, 0.94);
      border-bottom: 0.5px solid rgba(60, 60, 67, 0.14);
    }
    #yh-next-app.yhn-dark .yhn-deck-header {
      background: rgba(28, 28, 30, 0.94);
      border-bottom-color: rgba(84, 84, 88, 0.48);
    }
    .yhn-deck-header + .yhn-post-header {
      border-radius: 0 !important;
      padding-top: 16px;
    }
    .yhn-deck-bar {
      width: 100%;
      height: 50px;
      padding: 0 16px 0 18px;
      display: flex;
      align-items: center;
      gap: 14px;
      box-sizing: border-box;
    }
    .yhn-ios-chev-back {
      flex-shrink: 0;
      display: block;
    }
    .yhn-deck-back-ios {
      flex: 0 1 auto;
      max-width: 148px;
      height: 32px;
      padding: 0 6px 0 4px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #007aff;
      font-size: 14px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      transition: opacity 0.14s ease, background 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-deck-back-ios { color: #0a84ff; }
    .yhn-deck-back-ios:hover {
      background: rgba(0, 122, 255, 0.08);
    }
    .yhn-deck-back-ios-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .yhn-deck-seg-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      justify-content: center;
    }
    .yhn-deck-tabs {
      max-width: 100%;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 10px;
      background: rgba(118, 118, 128, 0.11);
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      box-sizing: border-box;
    }
    #yh-next-app.yhn-dark .yhn-deck-tabs {
      background: rgba(118, 118, 128, 0.24);
    }
    .yhn-deck-tabs::-webkit-scrollbar { display: none; }
    .yhn-deck-tab {
      position: relative;
      flex: 0 1 auto;
      max-width: 210px;
      min-width: 84px;
      height: 28px;
      padding: 0 7px 0 12px;
      border-radius: 7.5px;
      color: rgba(60, 60, 67, 0.72);
      font-size: 13px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
      box-sizing: border-box;
    }
    #yh-next-app.yhn-dark .yhn-deck-tab {
      color: rgba(235, 235, 245, 0.65);
    }
    .yhn-deck-tab:hover {
      color: #1c1c1e;
    }
    #yh-next-app.yhn-dark .yhn-deck-tab:hover {
      color: #ffffff;
    }
    .yhn-deck-tab.is-active {
      background: #ffffff;
      color: #1c1c1e;
      font-weight: 600;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.10), 0 1px 1px rgba(0, 0, 0, 0.04);
    }
    #yh-next-app.yhn-dark .yhn-deck-tab.is-active {
      background: #636366;
      color: #ffffff;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.36), 0 1px 1px rgba(0, 0, 0, 0.18);
    }
    .yhn-deck-tab-title {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .yhn-deck-tab-x {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: currentColor;
      opacity: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      transition: opacity 0.14s ease, background 0.14s ease;
    }
    .yhn-deck-tab.is-active .yhn-deck-tab-x { opacity: 0.45; }
    .yhn-deck-tab:hover .yhn-deck-tab-x { opacity: 0.78; }
    .yhn-deck-tab-x:hover {
      opacity: 1 !important;
      background: rgba(118, 118, 128, 0.18);
    }
    .yhn-deck-close-all {
      flex-shrink: 0;
      border: none;
      background: transparent;
      color: rgba(60, 60, 67, 0.62);
      font-size: 13px;
      font-weight: 500;
      height: 30px;
      padding: 0 8px;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
      transition: color 0.14s ease, background 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-deck-close-all { color: rgba(235, 235, 245, 0.58); }
    .yhn-deck-close-all:hover {
      color: #ff3b30;
      background: rgba(255, 59, 48, 0.09);
    }
    #yh-next-app.yhn-dark .yhn-deck-close-all:hover {
      color: #ff453a;
      background: rgba(255, 69, 58, 0.15);
    }
    .yhn-deck-mb-bar { display: none; }
    .yhn-side-deck-btn { display: none; }

    /* 移动端 iOS Bottom Sheet 多帖切换抽屉 */
    .yhn-deck-sheet-backdrop {
      position: fixed;
      inset: 0;
      z-index: 100045;
      background: rgba(0, 0, 0, 0.36);
      display: none;
      align-items: flex-end;
      justify-content: center;
      padding: 0;
    }
    .yhn-deck-sheet-backdrop.is-open { display: flex; }
    .yhn-deck-sheet {
      width: 100%;
      max-width: 520px;
      max-height: 74dvh;
      display: flex;
      flex-direction: column;
      background: #f2f2f7;
      color: var(--yhn-text);
      border-radius: 20px 20px 0 0;
      box-shadow: 0 -8px 32px rgba(0, 0, 0, 0.18);
      padding: 8px 14px calc(14px + env(safe-area-inset-bottom, 0px));
      box-sizing: border-box;
    }
    #yh-next-app.yhn-dark .yhn-deck-sheet {
      background: #1c1c1e;
      box-shadow: 0 -8px 36px rgba(0, 0, 0, 0.55);
    }
    .yhn-deck-sheet-grabber {
      width: 36px;
      height: 4px;
      border-radius: 999px;
      background: rgba(60, 60, 67, 0.25);
      margin: 2px auto 10px;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-deck-sheet-grabber { background: rgba(235, 235, 245, 0.28); }
    .yhn-deck-sheet-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px 10px;
      flex-shrink: 0;
    }
    .yhn-deck-sheet-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .yhn-deck-sheet-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--yhn-text);
    }
    .yhn-deck-sheet-count {
      font-size: 13px;
      font-weight: 500;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .yhn-deck-sheet-done {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: none;
      background: rgba(120, 120, 128, 0.16);
      color: var(--yhn-text-sub);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .yhn-deck-sheet-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      background: var(--yhn-card);
      border-radius: 14px;
      border: 1px solid var(--yhn-border);
    }
    .yhn-deck-sheet-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 12px 12px 14px;
      min-height: 56px;
      box-sizing: border-box;
      cursor: pointer;
      border-bottom: 1px solid var(--yhn-border);
      transition: background 0.12s ease;
    }
    .yhn-deck-sheet-row:last-child { border-bottom: none; }
    .yhn-deck-sheet-row:active { background: var(--yhn-card-alt); }
    .yhn-deck-sheet-row.is-active {
      background: rgba(0, 122, 255, 0.06);
    }
    #yh-next-app.yhn-dark .yhn-deck-sheet-row.is-active {
      background: rgba(10, 132, 255, 0.14);
    }
    .yhn-deck-sheet-idx {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--yhn-card-alt);
      color: var(--yhn-text-muted);
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .yhn-deck-sheet-row.is-active .yhn-deck-sheet-idx {
      background: rgba(0, 122, 255, 0.14);
      color: #007aff;
    }
    #yh-next-app.yhn-dark .yhn-deck-sheet-row.is-active .yhn-deck-sheet-idx {
      background: rgba(10, 132, 255, 0.22);
      color: #0a84ff;
    }
    .yhn-deck-sheet-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .yhn-deck-sheet-row-title {
      font-size: 15px;
      font-weight: 600;
      line-height: 1.35;
      color: var(--yhn-text);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }
    .yhn-deck-sheet-row.is-active .yhn-deck-sheet-row-title {
      color: var(--yhn-primary);
    }
    .yhn-deck-sheet-row-sub {
      font-size: 12px;
      color: var(--yhn-text-muted);
    }
    .yhn-deck-sheet-row-x {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: none;
      background: rgba(120, 120, 128, 0.12);
      color: var(--yhn-text-sub);
      font-size: 13px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    .yhn-deck-sheet-row-x:active {
      background: rgba(255, 59, 48, 0.16);
      color: #ff3b30;
    }
    .yhn-deck-sheet-foot {
      margin-top: 10px;
      flex-shrink: 0;
    }
    .yhn-deck-sheet-close-all {
      width: 100%;
      height: 46px;
      border-radius: 13px;
      border: none;
      background: rgba(255, 59, 48, 0.11);
      color: #ff3b30;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }
    #yh-next-app.yhn-dark .yhn-deck-sheet-close-all {
      background: rgba(255, 69, 58, 0.16);
      color: #ff453a;
    }
    /* iOS 风格收藏分类选择器（桌面无遮罩锚定 Popover / 手机端 Bottom Sheet） */
    .yhn-fav-picker-layer.is-desktop {
      position: fixed;
      inset: 0;
      z-index: 100050;
      pointer-events: none;
    }
    .yhn-fav-picker-layer.is-mobile {
      position: fixed;
      inset: 0;
      z-index: 100050;
      background: rgba(0, 0, 0, 0.34);
      display: flex;
      align-items: flex-end;
      justify-content: center;
      overscroll-behavior: contain;
      touch-action: none;
    }
    .yhn-fav-picker-card.is-popover {
      position: fixed;
      width: 288px;
      pointer-events: auto;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.96);
      color: #1c1c1e;
      border: 0.5px solid rgba(60, 60, 67, 0.14);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.06);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      overflow: hidden;
      box-sizing: border-box;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-popover {
      background: rgba(36, 36, 40, 0.96);
      color: #f5f5f7;
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.48), 0 2px 8px rgba(0, 0, 0, 0.24);
    }
    .yhn-fav-picker-card.is-sheet {
      width: 100%;
      max-width: 520px;
      max-height: 76dvh;
      display: flex;
      flex-direction: column;
      background: #f2f2f7;
      color: #1c1c1e;
      border-radius: 20px 20px 0 0;
      box-shadow: 0 -8px 32px rgba(0, 0, 0, 0.18);
      padding: 8px 14px calc(14px + env(safe-area-inset-bottom, 0px));
      box-sizing: border-box;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-sheet {
      background: #1c1c1e;
      color: #f5f5f7;
      box-shadow: 0 -8px 36px rgba(0, 0, 0, 0.55);
    }
    .yhn-fav-picker-grabber {
      width: 36px;
      height: 4px;
      border-radius: 999px;
      background: rgba(60, 60, 67, 0.24);
      margin: 2px auto 10px;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-grabber { background: rgba(235, 235, 245, 0.28); }
    .yhn-fav-picker-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 12px 10px 14px;
      border-bottom: 0.5px solid rgba(60, 60, 67, 0.12);
      flex-shrink: 0;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-picker-head {
      padding: 0 4px 10px;
      border-bottom: none;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-head { border-bottom-color: rgba(84, 84, 88, 0.45); }
    .yhn-fav-picker-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .yhn-fav-picker-title {
      font-size: 14px;
      font-weight: 600;
      line-height: 1.3;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-picker-title { font-size: 16px; font-weight: 700; }
    .yhn-fav-picker-sub {
      font-size: 12px;
      color: rgba(60, 60, 67, 0.62);
      line-height: 1.3;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-sub { color: rgba(235, 235, 245, 0.58); }
    .yhn-fav-picker-close {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: none;
      background: rgba(118, 118, 128, 0.12);
      color: rgba(60, 60, 67, 0.72);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-close {
      background: rgba(118, 118, 128, 0.26);
      color: rgba(235, 235, 245, 0.76);
    }
    .yhn-fav-picker-list {
      max-height: 236px;
      overflow-y: auto;
      padding: 4px 0;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-picker-list {
      flex: 1;
      min-height: 0;
      max-height: 46dvh;
      padding: 0;
      background: var(--yhn-card);
      border-radius: 14px;
      border: 0.5px solid rgba(60, 60, 67, 0.12);
      overscroll-behavior: contain;
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-sheet .yhn-fav-picker-list {
      border-color: rgba(84, 84, 88, 0.45);
    }
    .yhn-fav-pick-row {
      width: 100%;
      border: none;
      background: transparent;
      color: inherit;
      font-size: 14px;
      font-weight: 500;
      height: 40px;
      padding: 0 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      box-sizing: border-box;
      transition: background 0.12s ease;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-pick-row {
      height: 50px;
      font-size: 15px;
      border-bottom: 0.5px solid rgba(60, 60, 67, 0.10);
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-pick-row:last-child { border-bottom: none; }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-sheet .yhn-fav-pick-row {
      border-bottom-color: rgba(84, 84, 88, 0.42);
    }
    .yhn-fav-pick-row:hover { background: rgba(118, 118, 128, 0.08); }
    .yhn-fav-pick-row.is-active { color: #007aff; font-weight: 600; }
    #yh-next-app.yhn-dark .yhn-fav-pick-row.is-active { color: #0a84ff; }
    .yhn-fav-pick-name {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .yhn-fav-recent-tag {
      font-size: 11px;
      font-weight: 500;
      color: #007aff;
      background: rgba(0, 122, 255, 0.10);
      padding: 1px 6px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-fav-recent-tag {
      color: #0a84ff;
      background: rgba(10, 132, 255, 0.18);
    }
    .yhn-fav-pick-mark {
      width: 18px;
      height: 18px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: #007aff;
    }
    #yh-next-app.yhn-dark .yhn-fav-pick-mark { color: #0a84ff; }
    .yhn-fav-picker-create-wrap {
      padding: 8px 12px;
      border-top: 0.5px solid rgba(60, 60, 67, 0.10);
      flex-shrink: 0;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-picker-create-wrap {
      padding: 10px 0 0;
      border-top: none;
    }
    #yh-next-app.yhn-dark .yhn-fav-picker-create-wrap { border-top-color: rgba(84, 84, 88, 0.42); }
    .yhn-fav-create-toggle {
      width: 100%;
      height: 36px;
      border-radius: 10px;
      border: none;
      background: rgba(0, 122, 255, 0.08);
      color: #007aff;
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      cursor: pointer;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-create-toggle { height: 44px; font-size: 15px; border-radius: 13px; background: var(--yhn-card); }
    #yh-next-app.yhn-dark .yhn-fav-create-toggle { color: #0a84ff; background: rgba(10, 132, 255, 0.16); }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-sheet .yhn-fav-create-toggle { background: #2c2c2e; }
    .yhn-fav-create-form {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .yhn-fav-create-field {
      position: relative;
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
    }
    .yhn-fav-create-input {
      width: 100%;
      min-width: 0;
      height: 36px;
      padding: 0 40px 0 12px;
      border-radius: 10px;
      border: 1px solid rgba(60, 60, 67, 0.14);
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-size: 13px;
      outline: none;
      box-sizing: border-box;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    #yh-next-app.yhn-dark .yhn-fav-create-input {
      border-color: rgba(255, 255, 255, 0.14);
      background: #2c2c2e;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-create-input {
      height: 48px;
      padding: 0 46px 0 14px;
      font-size: 16px;
      border-radius: 13px;
      border-color: transparent;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    }
    .yhn-fav-create-input:focus {
      border-color: #007aff;
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.14);
    }
    #yh-next-app.yhn-dark .yhn-fav-create-input:focus {
      border-color: #0a84ff;
      box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.22);
    }
    .yhn-fav-create-count {
      position: absolute;
      right: 11px;
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: rgba(60, 60, 67, 0.48);
      pointer-events: none;
    }
    #yh-next-app.yhn-dark .yhn-fav-create-count { color: rgba(235, 235, 245, 0.45); }
    .yhn-fav-create-hint {
      font-size: 12px;
      line-height: 1.4;
      color: rgba(60, 60, 67, 0.56);
      padding: 0 4px;
    }
    #yh-next-app.yhn-dark .yhn-fav-create-hint { color: rgba(235, 235, 245, 0.50); }
    .yhn-fav-create-submit {
      height: 36px;
      padding: 0 14px;
      border-radius: 10px;
      border: none;
      background: #007aff;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
      transition: opacity 0.15s ease, background 0.15s ease;
    }
    #yh-next-app.yhn-dark .yhn-fav-create-submit { background: #0a84ff; }
    .yhn-fav-create-submit:disabled { opacity: 0.42; cursor: default; }
    .yhn-fav-picker-card.is-sheet .yhn-fav-create-submit { height: 48px; padding: 0 18px; font-size: 16px; border-radius: 13px; }
    .yhn-fav-create-back {
      height: 30px;
      padding: 0 6px 0 2px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #007aff;
      font-size: 15px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-fav-create-back { color: #0a84ff; }
    /* 手机端进入新建分类模式时：标准 iOS 居中导航头 + 紧凑贴键盘输入卡片 */
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-picker-head {
      position: relative;
      min-height: 36px;
      padding: 0 2px 12px;
    }
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-picker-title-wrap {
      position: absolute;
      left: 50%;
      margin-left: -60px;
      width: 120px;
      text-align: center;
      align-items: center;
      pointer-events: none;
    }
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-picker-list,
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-picker-foot {
      display: none;
    }
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-picker-create-wrap {
      padding: 4px 0 4px;
    }
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-create-form {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }
    .yhn-fav-picker-card.is-sheet.is-creating .yhn-fav-create-submit {
      width: 100%;
      margin-top: 2px;
    }
    .yhn-fav-picker-foot {
      padding: 6px 12px 10px;
      flex-shrink: 0;
    }
    .yhn-fav-picker-card.is-sheet .yhn-fav-picker-foot { padding: 10px 0 0; }
    .yhn-fav-unfav-btn {
      width: 100%;
      height: 34px;
      border-radius: 10px;
      border: none;
      background: transparent;
      color: #ff3b30;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .yhn-fav-unfav-btn:hover { background: rgba(255, 59, 48, 0.09); }
    .yhn-fav-picker-card.is-sheet .yhn-fav-unfav-btn {
      height: 46px;
      border-radius: 13px;
      font-size: 15px;
      font-weight: 600;
      background: rgba(255, 59, 48, 0.11);
    }
    #yh-next-app.yhn-dark .yhn-fav-unfav-btn { color: #ff453a; }
    #yh-next-app.yhn-dark .yhn-fav-picker-card.is-sheet .yhn-fav-unfav-btn { background: rgba(255, 69, 58, 0.16); }
    .yhn-back-origin {
      margin-left: auto; cursor: pointer; color: var(--yhn-primary); font-size: 12px;
      padding: 2px 8px; border-radius: 4px; background: var(--yhn-card-alt);
    }
    .yhn-post-title { margin: 10px 0 8px; font-size: var(--yhn-fs-title, 21px); font-weight: 700; line-height: 1.38; letter-spacing: 0; color: var(--yhn-text); }
    .yhn-post-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; color: var(--yhn-text-sub); }
    .yhn-post-meta-stats { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
    .yhn-banner { margin-top: 10px; padding: 8px 12px; border-radius: 6px; background: var(--yhn-card-alt); font-size: 13px; }
    .yhn-post-body { padding: 22px 24px; font-size: var(--yhn-fs-body, 16px); line-height: 1.78; letter-spacing: 0; word-break: break-word; color: var(--yhn-text); background: var(--yhn-card); }
    .yhn-post-content-body p { margin: 0 0 0.75em; }
    .yhn-post-content-body p:last-child { margin-bottom: 0; }
    .yhn-end-notice {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 10px;
      padding: 9px 14px;
      margin-bottom: 14px;
      border-radius: 10px;
      font-size: 13px;
      line-height: 1.5;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      color: var(--yhn-text);
    }
    .yhn-end-notice.is-ended {
      align-items: flex-start;
      background: linear-gradient(90deg, rgba(245, 158, 11, 0.11), rgba(245, 158, 11, 0.04));
      border-color: rgba(217, 119, 6, 0.24);
      color: #78350f;
    }
    #yh-next-app.yhn-dark .yhn-end-notice.is-ended {
      background: linear-gradient(90deg, rgba(245, 158, 11, 0.15), rgba(245, 158, 11, 0.06));
      border-color: rgba(245, 158, 11, 0.28);
      color: #fef3c7;
    }
    .yhn-end-notice.is-edited {
      background: linear-gradient(90deg, rgba(37, 99, 235, 0.065), rgba(37, 99, 235, 0.02));
      border-color: rgba(37, 99, 235, 0.18);
      color: var(--yhn-text);
    }
    #yh-next-app.yhn-dark .yhn-end-notice.is-edited {
      background: linear-gradient(90deg, rgba(96, 165, 250, 0.10), rgba(96, 165, 250, 0.04));
      border-color: rgba(96, 165, 250, 0.22);
    }
    .yhn-end-badge {
      flex-shrink: 0;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 6px;
      letter-spacing: 0;
      white-space: nowrap;
      background: var(--yhn-floor-bg);
      color: var(--yhn-text-sub);
    }
    .yhn-end-notice.is-ended .yhn-end-badge {
      background: #d97706;
      color: #fff;
      margin-top: 1px;
    }
    #yh-next-app.yhn-dark .yhn-end-notice.is-ended .yhn-end-badge {
      background: rgba(245, 158, 11, 0.25);
      color: #fbbf24;
    }
    .yhn-end-notice.is-edited .yhn-end-badge {
      background: rgba(37, 99, 235, 0.12);
      color: var(--yhn-primary);
    }
    #yh-next-app.yhn-dark .yhn-end-notice.is-edited .yhn-end-badge {
      background: rgba(96, 165, 250, 0.20);
      color: #93c5fd;
    }
    #yhn-kfc-notice-slot:empty { display: none; }
    .yhn-end-notice.is-kfc {
      align-items: center;
      flex-wrap: nowrap;
      gap: 9px;
      padding: 8px 12px;
      background: linear-gradient(90deg, rgba(220, 38, 38, 0.085), rgba(245, 158, 11, 0.04));
      border-color: rgba(220, 38, 38, 0.22);
      color: #7f1d1d;
    }
    .yhn-kfc-text {
      flex: 1;
      min-width: 0;
      display: block;
      font-size: 13px;
      line-height: 1.55;
      word-break: break-word;
    }
    .yhn-kfc-hit {
      display: inline-flex;
      align-items: center;
      vertical-align: baseline;
      margin: 0 3px;
      padding: 1px 7px;
      border-radius: 6px;
      border: 1px solid rgba(220, 38, 38, 0.28);
      background: rgba(220, 38, 38, 0.12);
      color: #b91c1c;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.35;
      cursor: pointer;
      transition: background 0.14s ease, transform 0.12s ease;
    }
    .yhn-kfc-hit:hover { background: rgba(220, 38, 38, 0.20); }
    .yhn-kfc-hit:active { transform: scale(0.95); }
    mark.yhn-kfc-mark {
      background: linear-gradient(180deg, rgba(254, 202, 202, 0.72), rgba(254, 215, 170, 0.85));
      color: #991b1b;
      font-weight: 700;
      padding: 1px 5px;
      margin: 0 1px;
      border-radius: 5px;
      box-shadow: inset 0 0 0 1px rgba(220, 38, 38, 0.22);
    }
    @keyframes yhnKfcPulse {
      0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); }
      70% { box-shadow: 0 0 0 8px rgba(220, 38, 38, 0); }
      100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0); }
    }
    mark.yhn-kfc-mark.is-pulse { animation: yhnKfcPulse 0.9s ease-out 2; }
    .yhn-end-notice.is-kfc .yhn-end-badge {
      background: #dc2626;
      color: #fff;
    }
    .yhn-kfc-close {
      flex-shrink: 0;
      width: 22px;
      height: 22px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: inherit;
      opacity: 0.55;
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      margin: 0;
    }
    .yhn-kfc-close:hover { opacity: 1; background: rgba(220, 38, 38, 0.12); }
    #yh-next-app.yhn-dark .yhn-end-notice.is-kfc {
      background: linear-gradient(90deg, rgba(239, 68, 68, 0.14), rgba(245, 158, 11, 0.05));
      border-color: rgba(239, 68, 68, 0.28);
      color: #fecaca;
    }
    #yh-next-app.yhn-dark .yhn-end-notice.is-kfc .yhn-end-badge {
      background: rgba(239, 68, 68, 0.28);
      color: #fca5a5;
    }
    #yh-next-app.yhn-dark .yhn-kfc-hit {
      background: rgba(239, 68, 68, 0.24);
      border-color: rgba(248, 113, 113, 0.36);
      color: #fecaca;
    }
    #yh-next-app.yhn-dark .yhn-kfc-hit:hover { background: rgba(239, 68, 68, 0.34); }
    #yh-next-app.yhn-dark mark.yhn-kfc-mark {
      background: rgba(239, 68, 68, 0.28);
      color: #fecaca;
      box-shadow: inset 0 0 0 1px rgba(248, 113, 113, 0.38);
    }
    #yh-next-app.yhn-dark .yhn-kfc-close:hover { background: rgba(255, 255, 255, 0.10); }
    .yhn-end-detail {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .yhn-end-reason {
      font-weight: 600;
      word-break: break-word;
    }
    .yhn-end-meta {
      font-size: 12px;
      opacity: 0.82;
      word-break: break-word;
    }
    .yhn-end-inline {
      display: inline-flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 5px;
      min-width: 0;
    }
    .yhn-end-actor { font-weight: 600; color: var(--yhn-text); }
    .yhn-end-action { color: var(--yhn-text-sub); }
    .yhn-end-time {
      margin-left: auto;
      font-size: 12px;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .yhn-html-body img { max-width: 100%; height: auto; border-radius: 5px; }
    .yhn-html-body img:not([width]):not(.ubbemoji):not([src^="face/"]):not([src*="/face/"]) { max-height: 440px; object-fit: contain; cursor: zoom-in; }
    .yhn-comment-main .yhn-html-body img:not([width]):not(.ubbemoji):not([src^="face/"]):not([src*="/face/"]) { max-height: 280px; }
    .yhn-html-body img.ubbemoji { display: inline; max-height: 240px; vertical-align: middle; border-radius: 3px; cursor: default; }
    .yhn-html-body img[src^="face/"], .yhn-html-body img[src*="/face/"] {
      display: inline;
      width: auto;
      height: auto;
      max-height: 120px;
      max-width: 100%;
      vertical-align: middle;
      border-radius: 3px;
      cursor: default;
    }
    .yhn-comment-main .retext { font-size: var(--yhn-fs-comment, 15px) !important; line-height: 1.68 !important; }
    .yhn-html-body .replay-other { font-size: 13px !important; color: var(--yhn-primary); margin-right: 4px; }
    .yhn-html-body .replay-other a { font-size: 13px !important; color: var(--yhn-primary); text-decoration: none; font-weight: 500; }
    .yhn-html-body .recolon { font-size: 13px; color: var(--yhn-text-muted); margin-right: 4px; }

    /* 妖火代码块与复制按钮样式（兼容列表页弹框无 ALL.css 场景） */
    .yhn-html-body pre.CodeContainer {
      position: relative;
      margin: 10px 0;
      padding: 12px 42px 12px 14px;
      border-radius: 8px;
      background: var(--yhn-card-alt);
      border: 1px solid var(--yhn-border);
      overflow-x: auto;
      font-size: 13px;
      line-height: 1.6;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .yhn-html-body pre.CodeContainer code.CodeSnippet {
      background: transparent;
      color: var(--yhn-text);
      white-space: pre;
      font-family: inherit;
    }
    .yhn-html-body pre.CodeContainer .CopyButton {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 28px;
      height: 28px;
      padding: 4px;
      border: 1px solid var(--yhn-border);
      border-radius: 6px;
      background: var(--yhn-card);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      opacity: 0.85;
      transition: opacity 0.15s, border-color 0.15s;
    }
    .yhn-html-body pre.CodeContainer .CopyButton:hover {
      opacity: 1;
      border-color: var(--yhn-primary);
    }
    .yhn-html-body pre.CodeContainer .CopyButton img {
      width: 16px !important;
      height: 16px !important;
      max-height: none !important;
      cursor: pointer !important;
      display: block;
    }

    /* 附件下载卡片（DOM 归一化 + 零红橙清爽设计，保护混排图片附件） */
    #yh-next-app .yhn-html-body .attachment:not(.attachment-plain) {
      margin: 14px 0;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      box-shadow: none !important;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    #yh-next-app .yhn-html-body .attachment:not(.attachment-plain) > br {
      display: none;
    }
    .yhn-attach-group {
      border-radius: 14px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.03);
      overflow: hidden;
    }
    #yh-next-app.yhn-dark .yhn-attach-group {
      box-shadow: 0 2px 14px rgba(0, 0, 0, 0.22);
    }
    .yhn-attach-group-head {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      background: var(--yhn-card-alt);
      border-bottom: 1px solid var(--yhn-border);
      font-size: 12px;
      font-weight: 600;
      color: var(--yhn-text-sub);
      letter-spacing: 0;
      user-select: none;
    }
    .yhn-attach-group-head svg {
      color: var(--yhn-text-muted);
      flex-shrink: 0;
    }
    .yhn-attach-group-count {
      margin-left: auto;
      font-size: 11px;
      font-weight: 500;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .yhn-attach-list {
      display: flex;
      flex-direction: column;
    }
    #yh-next-app .yhn-html-body .attachmentinfo.yhn-attach-card {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0 !important;
      padding: 13px 15px !important;
      border: none !important;
      border-radius: 0 !important;
      background: transparent !important;
      box-shadow: none !important;
      transition: background 0.16s ease;
    }
    #yh-next-app .yhn-html-body .attachmentinfo.yhn-attach-card + .attachmentinfo.yhn-attach-card {
      border-top: 1px solid var(--yhn-border) !important;
    }
    #yh-next-app .yhn-html-body .attachmentinfo.yhn-attach-card:hover {
      background: rgba(37, 99, 235, 0.03) !important;
    }
    #yh-next-app.yhn-dark .yhn-html-body .attachmentinfo.yhn-attach-card:hover {
      background: rgba(96, 165, 250, 0.05) !important;
    }
    .yhn-attach-icon {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      user-select: none;
      transition: transform 0.16s ease;
    }
    .yhn-attach-icon.has-img {
      padding: 0;
      overflow: hidden;
      background: transparent !important;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12), inset 0 0 0 1px rgba(15, 23, 42, 0.06) !important;
    }
    #yh-next-app.yhn-dark .yhn-attach-icon.has-img {
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.10) !important;
    }
    #yh-next-app .yhn-html-body .yhn-attach-icon.has-img img.yhn-attach-app-img {
      width: 100% !important;
      height: 100% !important;
      max-width: none !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border-radius: inherit !important;
      object-fit: cover !important;
      display: block !important;
      cursor: default !important;
      pointer-events: none;
    }
    #yh-next-app .yhn-html-body .attachmentinfo.yhn-attach-card:hover .yhn-attach-icon {
      transform: translateY(-1px);
    }
    .yhn-attach-icon.is-quark { background: rgba(79, 70, 229, 0.10); color: #4338ca; box-shadow: inset 0 0 0 1px rgba(79, 70, 229, 0.18); }
    .yhn-attach-icon.is-baidu { background: rgba(6, 167, 255, 0.11); color: #0284c7; box-shadow: inset 0 0 0 1px rgba(6, 167, 255, 0.22); }
    .yhn-attach-icon.is-xunlei { background: rgba(0, 145, 255, 0.10); color: #0369a1; box-shadow: inset 0 0 0 1px rgba(0, 145, 255, 0.20); }
    .yhn-attach-icon.is-cmcc { background: rgba(13, 148, 136, 0.10); color: #0f766e; box-shadow: inset 0 0 0 1px rgba(13, 148, 136, 0.18); }
    .yhn-attach-icon.is-lanzou { background: rgba(14, 165, 233, 0.11); color: #0284c7; box-shadow: inset 0 0 0 1px rgba(14, 165, 233, 0.20); }
    .yhn-attach-icon.is-alipan { background: rgba(99, 102, 241, 0.10); color: #4f46e5; box-shadow: inset 0 0 0 1px rgba(99, 102, 241, 0.18); }
    .yhn-attach-icon.is-123pan { background: rgba(37, 99, 235, 0.10); color: #2563eb; box-shadow: inset 0 0 0 1px rgba(37, 99, 235, 0.18); }
    .yhn-attach-icon.is-tianyi { background: rgba(3, 105, 161, 0.10); color: #0369a1; box-shadow: inset 0 0 0 1px rgba(3, 105, 161, 0.18); }
    .yhn-attach-icon.is-115 { background: rgba(29, 78, 216, 0.10); color: #1d4ed8; box-shadow: inset 0 0 0 1px rgba(29, 78, 216, 0.18); }
    .yhn-attach-icon.is-uc { background: rgba(2, 132, 199, 0.10); color: #0284c7; box-shadow: inset 0 0 0 1px rgba(2, 132, 199, 0.18); }
    .yhn-attach-icon.is-github { background: rgba(30, 41, 59, 0.08); color: #1e293b; box-shadow: inset 0 0 0 1px rgba(30, 41, 59, 0.14); }
    .yhn-attach-icon.is-apk { background: rgba(13, 148, 136, 0.10); color: #0f766e; box-shadow: inset 0 0 0 1px rgba(13, 148, 136, 0.16); }
    .yhn-attach-icon.is-zip { background: rgba(79, 70, 229, 0.09); color: #4f46e5; box-shadow: inset 0 0 0 1px rgba(79, 70, 229, 0.15); }
    .yhn-attach-icon.is-media { background: rgba(8, 145, 178, 0.10); color: #0e7490; box-shadow: inset 0 0 0 1px rgba(8, 145, 178, 0.16); }
    .yhn-attach-icon.is-doc { background: rgba(100, 116, 139, 0.11); color: #475569; box-shadow: inset 0 0 0 1px rgba(100, 116, 139, 0.16); }
    .yhn-attach-icon.is-cloud { background: rgba(37, 99, 235, 0.09); color: #2563eb; box-shadow: inset 0 0 0 1px rgba(37, 99, 235, 0.15); }
    .yhn-attach-icon.is-link { background: rgba(2, 132, 199, 0.10); color: #0369a1; box-shadow: inset 0 0 0 1px rgba(2, 132, 199, 0.16); }
    .yhn-attach-icon.is-file { background: rgba(59, 130, 246, 0.09); color: #2563eb; box-shadow: inset 0 0 0 1px rgba(59, 130, 246, 0.15); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-quark { background: rgba(129, 140, 248, 0.16); color: #a5b4fc; box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.26); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-baidu { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.26); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-xunlei { background: rgba(56, 189, 248, 0.15); color: #38bdf8; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.26); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-cmcc { background: rgba(45, 212, 191, 0.14); color: #5eead4; box-shadow: inset 0 0 0 1px rgba(45, 212, 191, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-lanzou { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.25); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-alipan { background: rgba(129, 140, 248, 0.15); color: #a5b4fc; box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.25); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-123pan { background: rgba(96, 165, 250, 0.15); color: #93c5fd; box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.25); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-tianyi { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-115 { background: rgba(96, 165, 250, 0.15); color: #93c5fd; box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.25); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-uc { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-github { background: rgba(226, 232, 240, 0.12); color: #e2e8f0; box-shadow: inset 0 0 0 1px rgba(226, 232, 240, 0.22); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-apk { background: rgba(45, 212, 191, 0.13); color: #5eead4; box-shadow: inset 0 0 0 1px rgba(45, 212, 191, 0.22); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-zip { background: rgba(129, 140, 248, 0.14); color: #a5b4fc; box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-media { background: rgba(34, 211, 238, 0.13); color: #67e8f9; box-shadow: inset 0 0 0 1px rgba(34, 211, 238, 0.22); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-doc { background: rgba(148, 163, 184, 0.14); color: #cbd5e1; box-shadow: inset 0 0 0 1px rgba(148, 163, 184, 0.22); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-cloud { background: rgba(96, 165, 250, 0.14); color: #93c5fd; box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-link { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.24); }
    #yh-next-app.yhn-dark .yhn-attach-icon.is-file { background: rgba(96, 165, 250, 0.14); color: #93c5fd; box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.24); }
    .yhn-attach-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .yhn-attach-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--yhn-text);
      line-height: 1.4;
      word-break: break-word;
    }
    .yhn-attach-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 12px;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
      line-height: 1.3;
    }
    .yhn-attach-ext {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
      color: #475569;
      background: rgba(100, 116, 139, 0.10);
      flex-shrink: 0;
    }
    .yhn-attach-ext.is-quark, .yhn-attach-ext.is-alipan { color: #4338ca; background: rgba(79, 70, 229, 0.10); }
    .yhn-attach-ext.is-baidu, .yhn-attach-ext.is-xunlei, .yhn-attach-ext.is-lanzou, .yhn-attach-ext.is-123pan, .yhn-attach-ext.is-tianyi, .yhn-attach-ext.is-115, .yhn-attach-ext.is-uc { color: #0369a1; background: rgba(2, 132, 199, 0.10); }
    .yhn-attach-ext.is-cmcc { color: #0f766e; background: rgba(13, 148, 136, 0.10); }
    .yhn-attach-ext.is-github { color: #1e293b; background: rgba(30, 41, 59, 0.09); }
    .yhn-attach-ext.is-apk { color: #0f766e; background: rgba(13, 148, 136, 0.10); }
    .yhn-attach-ext.is-zip { color: #4f46e5; background: rgba(79, 70, 229, 0.10); }
    .yhn-attach-ext.is-media { color: #0e7490; background: rgba(8, 145, 178, 0.10); }
    #yh-next-app.yhn-dark .yhn-attach-ext { color: #cbd5e1; background: rgba(148, 163, 184, 0.16); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-quark, #yh-next-app.yhn-dark .yhn-attach-ext.is-alipan { color: #a5b4fc; background: rgba(129, 140, 248, 0.16); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-baidu, #yh-next-app.yhn-dark .yhn-attach-ext.is-xunlei, #yh-next-app.yhn-dark .yhn-attach-ext.is-lanzou, #yh-next-app.yhn-dark .yhn-attach-ext.is-123pan, #yh-next-app.yhn-dark .yhn-attach-ext.is-tianyi, #yh-next-app.yhn-dark .yhn-attach-ext.is-115, #yh-next-app.yhn-dark .yhn-attach-ext.is-uc { color: #7dd3fc; background: rgba(56, 189, 248, 0.15); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-cmcc { color: #5eead4; background: rgba(45, 212, 191, 0.15); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-github { color: #e2e8f0; background: rgba(226, 232, 240, 0.15); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-apk { color: #5eead4; background: rgba(45, 212, 191, 0.15); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-zip { color: #a5b4fc; background: rgba(129, 140, 248, 0.16); }
    #yh-next-app.yhn-dark .yhn-attach-ext.is-media { color: #67e8f9; background: rgba(34, 211, 238, 0.15); }
    .yhn-attach-charge {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 11px;
      font-weight: 600;
      color: #0369a1;
      background: rgba(2, 132, 199, 0.10);
    }
    #yh-next-app.yhn-dark .yhn-attach-charge {
      color: #7dd3fc;
      background: rgba(56, 189, 248, 0.14);
    }
    .yhn-attach-note {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      align-self: flex-start;
      margin-top: 2px;
      padding: 3px 8px;
      border-radius: 7px;
      font-size: 12px;
      line-height: 1.45;
      color: var(--yhn-text-sub);
      background: var(--yhn-card-alt);
      border: 1px solid var(--yhn-border);
      word-break: break-word;
    }
    .yhn-attach-copy {
      border: 1px solid rgba(37, 99, 235, 0.22);
      background: rgba(37, 99, 235, 0.08);
      color: #2563eb;
      border-radius: 5px;
      padding: 1px 6px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.4;
      cursor: pointer;
      transition: background 0.15s, color 0.15s, border-color 0.15s;
    }
    .yhn-attach-copy:hover {
      background: #2563eb;
      border-color: #2563eb;
      color: #fff;
    }
    .yhn-attach-copy.is-copied {
      background: rgba(13, 148, 136, 0.12);
      border-color: rgba(13, 148, 136, 0.28);
      color: #0f766e;
    }
    #yh-next-app.yhn-dark .yhn-attach-copy {
      border-color: rgba(96, 165, 250, 0.28);
      background: rgba(96, 165, 250, 0.14);
      color: #93c5fd;
    }
    #yh-next-app.yhn-dark .yhn-attach-copy.is-copied {
      background: rgba(45, 212, 191, 0.16);
      border-color: rgba(45, 212, 191, 0.30);
      color: #5eead4;
    }
    #yh-next-app .yhn-html-body .yhn-attach-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 32px;
      padding: 0 13px;
      border-radius: 9px;
      background: rgba(37, 99, 235, 0.08) !important;
      border: 1px solid rgba(37, 99, 235, 0.18) !important;
      color: #1d4ed8 !important;
      font-size: 13px !important;
      font-weight: 600;
      text-decoration: none !important;
      white-space: nowrap;
      flex-shrink: 0;
      -webkit-tap-highlight-color: transparent;
      transition: background 0.15s, color 0.15s, border-color 0.15s, box-shadow 0.15s, transform 0.12s;
    }
    #yh-next-app .yhn-html-body .yhn-attach-btn svg {
      flex-shrink: 0;
    }
    #yh-next-app .yhn-html-body .yhn-attach-btn:hover {
      background: #2563eb !important;
      border-color: #2563eb !important;
      color: #fff !important;
      box-shadow: 0 3px 10px rgba(37, 99, 235, 0.22);
    }
    #yh-next-app.yhn-dark .yhn-html-body .yhn-attach-btn {
      background: rgba(96, 165, 250, 0.12) !important;
      border-color: rgba(96, 165, 250, 0.24) !important;
      color: #93c5fd !important;
    }
    #yh-next-app.yhn-dark .yhn-html-body .yhn-attach-btn:hover {
      background: #3b82f6 !important;
      border-color: #3b82f6 !important;
      color: #fff !important;
      box-shadow: 0 3px 12px rgba(59, 130, 246, 0.28);
    }
    #yh-next-app .yhn-html-body .yhn-attach-btn:active { transform: scale(0.96); }

    /* 投票卡片（Apple HIG 极简克制美学：单一系统蓝聚焦领先项 + 无框柔和轨道 + 充裕留白） */
    .yhn-vote-card {
      margin: 18px 0 8px;
      border-radius: 16px;
      border: 1px solid rgba(15, 23, 42, 0.08);
      background: var(--yhn-card);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03), 0 6px 20px rgba(15, 23, 42, 0.04);
      overflow: hidden;
    }
    #yh-next-app.yhn-dark .yhn-vote-card {
      border-color: rgba(255, 255, 255, 0.09);
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.28);
    }
    .yhn-vote-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px 10px;
    }
    .yhn-vote-head-text {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .yhn-vote-title {
      font-size: 15px;
      font-weight: 600;
      letter-spacing: 0;
      color: var(--yhn-text);
      line-height: 1.3;
    }
    .yhn-vote-sub {
      font-size: 12px;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
      line-height: 1.3;
    }
    .yhn-vote-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .yhn-vote-pill-btn {
      border: none;
      background: rgba(118, 118, 128, 0.10);
      color: var(--yhn-text-sub);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease;
    }
    .yhn-vote-pill-btn:hover {
      background: rgba(118, 118, 128, 0.16);
      color: var(--yhn-text);
    }
    .yhn-vote-pill-btn.is-active {
      background: rgba(0, 122, 255, 0.12);
      color: #007aff;
      font-weight: 600;
    }
    .yhn-vote-pill-btn:active { transform: scale(0.96); }
    #yh-next-app.yhn-dark .yhn-vote-pill-btn {
      background: rgba(255, 255, 255, 0.08);
      color: #cbd5e1;
    }
    #yh-next-app.yhn-dark .yhn-vote-pill-btn:hover {
      background: rgba(255, 255, 255, 0.14);
      color: #f8fafc;
    }
    #yh-next-app.yhn-dark .yhn-vote-pill-btn.is-active {
      background: rgba(10, 132, 255, 0.22);
      color: #60a5fa;
    }
    .yhn-vote-list {
      padding: 4px 18px 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    /* 未投票选项行：无硬边框、44px 舒适触控区 */
    .yhn-vote-opt-row {
      display: flex;
      align-items: center;
      gap: 11px;
      min-height: 44px;
      padding: 9px 10px 9px 14px;
      border-radius: 12px;
      background: rgba(118, 118, 128, 0.06);
      transition: background 0.16s ease;
    }
    .yhn-vote-opt-row:hover {
      background: rgba(0, 122, 255, 0.08);
    }
    #yh-next-app.yhn-dark .yhn-vote-opt-row {
      background: rgba(255, 255, 255, 0.05);
    }
    #yh-next-app.yhn-dark .yhn-vote-opt-row:hover {
      background: rgba(10, 132, 255, 0.14);
    }
    .yhn-vote-radio {
      width: 17px;
      height: 17px;
      border-radius: 50%;
      border: 1.5px solid rgba(118, 118, 128, 0.42);
      flex-shrink: 0;
      transition: border-color 0.16s ease;
    }
    .yhn-vote-opt-row:hover .yhn-vote-radio {
      border-color: #007aff;
    }
    #yh-next-app.yhn-dark .yhn-vote-opt-row:hover .yhn-vote-radio {
      border-color: #0a84ff;
    }
    /* 结果/预览选项行：单层丝滑全行填充条 */
    .yhn-vote-res-row {
      position: relative;
      border-radius: 12px;
      background: rgba(118, 118, 128, 0.06);
      overflow: hidden;
    }
    #yh-next-app.yhn-dark .yhn-vote-res-row {
      background: rgba(255, 255, 255, 0.05);
    }
    .yhn-vote-res-fill {
      position: absolute;
      inset: 0 auto 0 0;
      border-radius: 12px;
      background: rgba(118, 118, 128, 0.13);
      pointer-events: none;
      transition: width 0.55s cubic-bezier(0.25, 1, 0.5, 1);
    }
    #yh-next-app.yhn-dark .yhn-vote-res-fill {
      background: rgba(255, 255, 255, 0.10);
    }
    .yhn-vote-res-row.is-leading .yhn-vote-res-fill {
      background: rgba(0, 122, 255, 0.15);
    }
    #yh-next-app.yhn-dark .yhn-vote-res-row.is-leading .yhn-vote-res-fill {
      background: rgba(10, 132, 255, 0.25);
    }
    .yhn-vote-res-inner {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 10px 14px;
    }
    .yhn-vote-res-left {
      display: flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .yhn-vote-idx {
      font-size: 13px;
      font-weight: 500;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .yhn-vote-res-row.is-leading .yhn-vote-idx {
      color: #007aff;
      font-weight: 600;
    }
    #yh-next-app.yhn-dark .yhn-vote-res-row.is-leading .yhn-vote-idx {
      color: #60a5fa;
    }
    .yhn-vote-label {
      flex: 1;
      min-width: 0;
      font-size: 14px;
      font-weight: 450;
      color: var(--yhn-text);
      line-height: 1.42;
      word-break: break-word;
    }
    .yhn-vote-res-row.is-leading .yhn-vote-label {
      font-weight: 600;
    }
    .yhn-vote-res-right {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .yhn-vote-pct {
      font-size: 14px;
      font-weight: 600;
      color: var(--yhn-text);
      font-variant-numeric: tabular-nums;
    }
    .yhn-vote-res-row.is-leading .yhn-vote-pct {
      color: #007aff;
      font-weight: 700;
    }
    #yh-next-app.yhn-dark .yhn-vote-res-row.is-leading .yhn-vote-pct {
      color: #60a5fa;
    }
    .yhn-vote-cnt {
      font-size: 12px;
      color: var(--yhn-text-muted);
      min-width: 34px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .yhn-vote-submit-btn {
      height: 30px;
      padding: 0 14px;
      border-radius: 999px;
      border: none;
      background: #007aff;
      color: #fff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.15s ease, transform 0.12s ease, opacity 0.15s ease;
    }
    .yhn-vote-submit-btn:hover:not(:disabled) {
      background: #0066d6;
    }
    .yhn-vote-submit-btn:active:not(:disabled) {
      transform: scale(0.95);
    }
    .yhn-vote-submit-btn:disabled {
      opacity: 0.55;
      cursor: wait;
    }
    #yh-next-app.yhn-dark .yhn-vote-submit-btn {
      background: #0a84ff;
    }
    #yh-next-app.yhn-dark .yhn-vote-submit-btn:hover:not(:disabled) {
      background: #409cff;
    }
    .yhn-vote-foot {
      padding: 0 18px 14px;
      font-size: 12px;
      color: var(--yhn-text-muted);
    }
    @keyframes yhnNewReplyPulse {
      0% { background: rgba(0, 122, 255, 0.14); }
      100% { background: transparent; }
    }
    .yhn-comment.yhn-new-reply-flash {
      border-radius: 10px;
      animation: yhnNewReplyPulse 2.2s ease-out;
    }

    /* 类 Telegram 多图宫格自动折叠（含竖长图横排并列优化） */
    .yhn-tg-album {
      margin: 10px 0 6px;
      max-width: 640px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
    }
    .yhn-tg-album.is-swipeable {
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-x: contain;
    }
    .yhn-tg-album.is-portrait,
    .yhn-tg-album.is-natural {
      max-width: 680px;
    }
    .yhn-tg-album.is-natural:not(.has-footer) {
      border: none;
      background: transparent;
      border-radius: 0;
      overflow: visible;
    }
    .yhn-tg-grid {
      display: grid;
      gap: 4px;
      background: var(--yhn-border);
    }
    .yhn-tg-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .yhn-tg-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .yhn-tg-tile {
      position: relative;
      aspect-ratio: 1 / 1;
      overflow: hidden;
      background: var(--yhn-card-alt);
    }
    .yhn-tg-grid.cols-2 .yhn-tg-tile { aspect-ratio: 4 / 3; }
    /* 2~3张图及竖屏截图自然比例展示：不强裁、不拉伸小图，完整显示二维码与手机截图 */
    .yhn-tg-album.is-portrait .yhn-tg-grid,
    .yhn-tg-album.is-natural .yhn-tg-grid {
      align-items: start;
      background: transparent;
      gap: 10px;
      padding: 6px;
    }
    .yhn-tg-album.is-natural:not(.has-footer) .yhn-tg-grid {
      padding: 0;
    }
    .yhn-tg-album.is-natural.has-small-img .yhn-tg-grid {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 10px;
    }
    .yhn-tg-album.is-natural.has-small-img .yhn-tg-tile {
      flex: 0 1 auto;
      max-width: 100%;
    }
    .yhn-tg-album.is-portrait .yhn-tg-tile,
    .yhn-tg-album.is-natural .yhn-tg-tile {
      aspect-ratio: auto !important;
      max-height: none !important;
      height: auto !important;
      border-radius: 8px;
      overflow: hidden;
      background: transparent;
      display: flex;
      align-items: flex-start;
      justify-content: flex-start;
    }
    .yhn-tg-album.is-portrait .yhn-tg-tile img.yhn-tg-img,
    .yhn-tg-album.is-natural .yhn-tg-tile img.yhn-tg-img {
      width: auto !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      object-fit: contain !important;
      border-radius: 8px !important;
      border: 1px solid var(--yhn-border) !important;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06) !important;
    }
    .yhn-tg-album.is-natural .yhn-tg-tile:hover img.yhn-tg-img {
      transform: none;
    }
    /* 仅对超长拼接长图（高宽比>=2.8）单张封顶，避免拉垮整页同时保留点击看全图 */
    .yhn-tg-album.is-natural .yhn-tg-tile.is-long-tile {
      max-height: 480px !important;
      border-radius: 8px;
      border: 1px solid var(--yhn-border);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
    }
    .yhn-tg-album.is-natural .yhn-tg-tile.is-long-tile::after {
      content: '';
      position: absolute;
      left: 0; right: 0; bottom: 0;
      height: 44px;
      background: linear-gradient(transparent, rgba(15, 23, 42, 0.28));
      pointer-events: none;
    }
    .yhn-tg-album.is-natural .yhn-tg-tile.is-long-tile img.yhn-tg-img {
      width: 100% !important;
      height: 100% !important;
      max-height: 480px !important;
      object-fit: cover !important;
      object-position: top center !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
    }
    .yhn-tg-tile img.yhn-tg-img {
      display: block !important;
      width: 100% !important;
      height: 100% !important;
      max-width: 100% !important;
      max-height: none !important;
      object-fit: cover !important;
      object-position: top center !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      cursor: zoom-in;
      transition: transform 0.2s ease;
    }
    .yhn-tg-long-badge {
      position: absolute;
      right: 6px;
      bottom: 6px;
      padding: 1px 6px;
      border-radius: 4px;
      background: rgba(15, 23, 42, 0.72);
      backdrop-filter: blur(4px);
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.5;
      pointer-events: none;
      letter-spacing: 0;
    }
    .yhn-tg-cap {
      position: absolute;
      left: 0; right: 0; bottom: 0;
      padding: 4px 8px;
      font-size: 12px;
      color: #fff;
      background: linear-gradient(transparent, rgba(0, 0, 0, 0.65));
      pointer-events: none;
    }
    .yhn-tg-tile:hover img.yhn-tg-img { transform: scale(1.03); }
    .yhn-tg-album.is-collapsed .yhn-tg-extra { display: none; }
    .yhn-tg-album:not(.is-collapsed) .yhn-tg-more-mask { display: none; }
    .yhn-tg-more-mask {
      position: absolute;
      inset: 0;
      background: rgba(15, 23, 42, 0.56);
      backdrop-filter: blur(2px);
      color: #fff;
      font-size: 24px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      user-select: none;
      letter-spacing: 0;
    }
    .yhn-tg-more-mask:hover { background: rgba(15, 23, 42, 0.68); }
    .yhn-tg-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 7px 12px;
      font-size: 13px;
      color: var(--yhn-text-sub);
      background: var(--yhn-card-alt);
    }
    .yhn-tg-footer-compact { display: none; }
    .yhn-tg-mb-tip, .yhn-tg-mb-only { display: none; }
    .yhn-tg-toggle {
      color: var(--yhn-primary);
      font-weight: 600;
      cursor: pointer;
      user-select: none;
    }
    .yhn-html-body img.yh-zoomable { cursor: zoom-in; }
    /* 杂志阅读风：正文穿插非表情大图独立成行 + 上紧下松留白 + 质感边框（绝不折叠裁剪） */
    .yhn-post-content-body img.yhn-article-img {
      display: block !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      margin: 10px 0 22px !important;
      border-radius: 8px !important;
      border: 1px solid var(--yhn-border) !important;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08) !important;
      cursor: zoom-in !important;
    }
    .yhn-post-content-body img.yhn-article-img:not([width]):not([height]) {
      width: auto !important;
    }
    @media (hover: hover) and (pointer: fine) {
      .yhn-post-content-body img.yhn-article-img.yh-portrait:not([width]):not([height]) {
        max-width: min(100%, 400px) !important;
        width: auto !important;
        height: auto !important;
      }
    }
    .yhn-post-content-body a:has(> img.yhn-article-img) {
      display: block;
    }
    /* 视频展示对齐妖火原版（Style-Light.css）：横屏适配容器、竖屏 400px 宽自适应高度不撑爆 */
    .yhn-html-body video {
      display: block;
      max-width: 100%;
      height: auto !important;
      margin: 10px 0 18px;
      border-radius: 10px;
      background: #000;
    }
    .yhn-html-body video.ubbvideo {
      width: 100%;
      max-height: 75vh;
    }
    .yhn-html-body video.ubbvideo.yh-portrait {
      width: min(400px, 100%) !important;
      height: auto !important;
      max-height: 78vh;
    }
    .yhn-tg-toggle:hover { text-decoration: underline; }
    .yhn-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px;
      border-top: 1px solid var(--yhn-border); background: var(--yhn-card-alt); font-size: 13px;
    }
    .yhn-tool, .yhn-tool:hover, .yhn-tool:visited, .yhn-tool:focus, .yhn-toolbar a, .yhn-toolbar a:hover { text-decoration: none !important; }
    .yhn-tool { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; padding: 4px 8px; border-radius: 6px; color: var(--yhn-text-sub); text-decoration: none !important; user-select: none; transition: background 0.15s, color 0.15s; }
    .yhn-tool-ico { width: 15px; height: 15px; flex-shrink: 0; display: block; }
    .yhn-tool:hover { background: var(--yhn-border); color: var(--yhn-text); }
    .yhn-tool.is-faved { color: #d97706; font-weight: 600; }
    #yh-next-app.yhn-dark .yhn-tool.is-faved { color: #f59e0b; }
    .yhn-tool-more-wrap { position: relative; margin-left: auto; }
    .yhn-tool-more-menu {
      position: absolute; bottom: calc(100% + 6px); right: 0; z-index: 30;
      min-width: 152px; padding: 5px; display: flex; flex-direction: column; gap: 2px;
      background: var(--yhn-card); border: 1px solid var(--yhn-border);
      border-radius: 10px; box-shadow: var(--yhn-shadow);
    }
    .yhn-tool-more-item {
      display: flex; align-items: center; gap: 6px; padding: 7px 10px; border-radius: 7px;
      cursor: pointer; font-size: 13px; color: var(--yhn-text); text-decoration: none;
      white-space: nowrap; user-select: none;
    }
    .yhn-tool-more-item:hover { background: var(--yhn-card-alt); color: var(--yhn-primary); }

    .yhn-cell { padding: 12px 18px; border-bottom: 1px solid var(--yhn-border); font-size: 14px; }
    .yhn-flex-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .yhn-sub-hint { font-size: 12px; color: var(--yhn-text-sub); }
    .yhn-comment { padding: 8px 0 4px; transition: background 0.2s; }
    .yhn-comment.yhn-level-0 { padding: 16px 22px; border-bottom: 1px solid var(--yhn-border); }
    .yhn-comment.yhn-level-0:last-child { border-bottom: none; }
    .yhn-comment-box { overflow: visible; }
    .yhn-comment-box > .yhn-cell:first-child { border-radius: 14px 14px 0 0; }
    .yhn-comment-box > .yhn-comments > .yhn-comment.yhn-level-0:last-child,
    .yhn-comment-box > .yhn-empty:last-child,
    .yhn-comment-box > .yhn-load-more-bar:last-child { border-radius: 0 0 14px 14px; }
    .yhn-html-body a.yhn-auto-link { color: var(--yhn-primary); text-decoration: none; word-break: break-all; }
    .yhn-html-body a.yhn-auto-link:hover { text-decoration: underline; }
    .yhn-comment.yhn-level-0:hover { background: rgba(37, 99, 235, 0.02); }
    .yhn-comment.yhn-ding { background: rgba(255, 215, 0, 0.28) !important; }
    .yhn-author { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; margin-bottom: 4px; }
    .yhn-author-left { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .yhn-author-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .yhn-author-tools { display: inline-flex; align-items: center; gap: 4px; opacity: 0; transition: opacity 0.15s; }
    .yhn-comment:hover > .yhn-author .yhn-author-tools { opacity: 1; }
    .yhn-username { font-size: 13px; font-weight: 600; color: var(--yhn-nick); text-decoration: none; letter-spacing: 0; }
    .yhn-username.is-op { color: var(--yhn-nick-op); }
    .yhn-username:hover { text-decoration: underline; }
    .yhn-uid, .yhn-date { font-size: 12px; color: var(--yhn-text-muted); font-variant-numeric: tabular-nums; }
    .yhn-badge { font-size: 11px; padding: 1px 6px; border-radius: 4px; font-weight: 600; line-height: 1.3; white-space: nowrap; flex-shrink: 0; }
    .yhn-badge.op { color: var(--yhn-primary); background: rgba(37, 99, 235, 0.12); }
    .yhn-badge.dup { color: #ef4444; background: rgba(239, 68, 68, 0.12); }
    .yhn-badge.level { background: var(--yhn-floor-bg); color: var(--yhn-text-sub); }
    .yhn-badge.online { background: rgba(22, 163, 74, 0.15); color: #16a34a; }
    .yhn-badge.reward {
      color: #dc2626;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.34);
      font-variant-numeric: tabular-nums;
    }
    #yh-next-app.yhn-dark .yhn-badge.reward {
      color: #f87171;
      background: rgba(248, 113, 113, 0.12);
      border-color: rgba(248, 113, 113, 0.36);
    }
    .yhn-floor {
      display: inline-flex;
      align-items: center;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--yhn-floor-bg);
      color: var(--yhn-text-sub);
      border: 1px solid var(--yhn-border);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .yhn-clickable { cursor: pointer; }
    .yhn-expand-tag {
      cursor: pointer; color: var(--yhn-primary); font-weight: 600; font-size: 12px;
      padding: 0 6px; border-radius: 4px; background: rgba(37, 99, 235, 0.1);
    }
    .yhn-reply-to-tag {
      display: none;
      align-items: center;
      font-size: 11px;
      line-height: 1.3;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--yhn-card-alt);
      color: var(--yhn-text-sub);
      border: 1px solid var(--yhn-border);
      max-width: 150px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex-shrink: 1;
    }
    .yhn-comment-body { display: flex; margin-top: 2px; }
    .yhn-expand-line { width: 18px; flex-shrink: 0; cursor: pointer; position: relative; }
    .yhn-expand-line::after {
      content: ""; position: absolute; left: 6px; top: 2px; bottom: 2px; width: 2px; border-radius: 2px;
      background: var(--yhn-guide); transition: background 0.15s;
    }
    .yhn-expand-line:hover::after { background: var(--yhn-primary); }
    .yhn-comment-main, .yhn-comment-text { flex: 1; min-width: 0; word-break: break-word; font-size: var(--yhn-fs-comment, 15px); line-height: 1.68; letter-spacing: 0; color: var(--yhn-text-body, var(--yhn-text)); padding: 2px 0; }
    .yhn-children { margin-top: 6px; padding-left: 4px; }
    .yhn-comment-main .reply-quote {
      background: var(--yhn-quote-bg) !important;
      border: none !important;
      border-left: 3px solid var(--yhn-primary) !important;
      padding: 6px 10px !important;
      margin: 0 0 8px 0 !important;
      border-radius: 4px !important;
      font-size: 13px !important;
      line-height: 1.6 !important;
      color: var(--yhn-text-sub) !important;
    }
    .yhn-comment-main .reply-quote-text {
      display: block !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .yhn-comment-main .reply-quote-nick {
      font-weight: 600;
      color: var(--yhn-nick);
    }
    .yhn-comment-main .reply-quote-colon {
      margin: 0 4px 0 1px;
      color: var(--yhn-text-muted);
    }
    .yhn-comment-main .reply-quote .rq-ph {
      display: inline-block;
      font-style: normal !important;
      font-size: 11px !important;
      line-height: 1.4;
      padding: 0 5px;
      margin: 0 4px 0 1px;
      border-radius: 3px;
      background: rgba(37, 99, 235, 0.1);
      color: var(--yhn-primary);
      vertical-align: 1px;
    }

    .yhn-user-tag { font-size: 12px; padding: 0 6px; border-radius: 4px; background: rgba(245, 74, 69, 0.12); color: var(--yhn-danger); }
    .yhn-tag-del { margin-left: 4px; cursor: pointer; font-weight: bold; }
    .yhn-add-tag { font-size: 12px; color: var(--yhn-text-muted); cursor: pointer; opacity: 0; transition: opacity 0.15s, color 0.15s; }
    .yhn-add-tag:hover { color: var(--yhn-primary); }
    .yhn-add-tag.visible, .yhn-author:hover .yhn-add-tag, .yhn-post-meta:hover .yhn-add-tag { opacity: 1; }
    .yhn-member-tags {
      margin-top: 10px; padding: 8px 10px; border-radius: 6px; background: rgba(127, 127, 127, 0.08);
      font-size: 13px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    }

    .yhn-html-wrap { position: relative; }
    .yhn-collapse-mask { max-height: 900px; overflow: hidden; -webkit-mask-image: linear-gradient(180deg, #000 84%, transparent); }

    /* 相同/复读回复智能聚合胶囊 */
    .yhn-reply-header-left { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .yhn-dup-summary {
      font-size: 12px; padding: 2px 8px; border-radius: 12px;
      background: rgba(37, 99, 235, 0.1); color: var(--yhn-primary);
      cursor: pointer; user-select: none; font-weight: 500;
    }
    .yhn-dup-summary.muted { background: var(--yhn-card-alt); color: var(--yhn-text-sub); }
    .yhn-dup-box {
      margin-top: 8px; border-radius: 8px; border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt); overflow: hidden;
    }
    .yhn-dup-bar {
      display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
      padding: 6px 10px; font-size: 12px; cursor: pointer; user-select: none;
      transition: background 0.15s;
    }
    .yhn-dup-bar:hover { background: rgba(37, 99, 235, 0.05); }
    .yhn-dup-badge {
      font-weight: 600; color: var(--yhn-primary);
      background: rgba(37, 99, 235, 0.1); padding: 1px 7px; border-radius: 10px;
    }
    .yhn-dup-names { color: var(--yhn-text-sub); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-dup-toggle { color: var(--yhn-primary); font-weight: 600; flex-shrink: 0; }
    .yhn-dup-list {
      border-top: 1px solid var(--yhn-border);
      padding: 4px 10px 6px;
      max-height: 260px; overflow-y: auto;
      display: flex; flex-direction: column; gap: 4px;
    }
    .yhn-dup-row {
      display: flex; align-items: center; gap: 8px; padding: 4px 2px;
      font-size: 13px; border-bottom: 1px dashed var(--yhn-border);
    }
    .yhn-dup-row:last-child { border-bottom: none; }
    .yhn-dup-row .yhn-floor { margin-left: auto; }
    .yhn-dup-reply { font-size: 12px; padding: 1px 6px; }

    /* +1 复读按钮、偷词按钮与快捷回复栏 */
    .yhn-qr-ico { width: 13px; height: 13px; display: block; flex-shrink: 0; }
    .yhn-qr-ico.sm { width: 11px; height: 11px; }
    .yhn-qr-ico.xs { width: 11px; height: 11px; }
    .yhn-author-tools.keep-visible { opacity: 1 !important; visibility: visible !important; }
    .yhn-mb-acts { display: inline-flex; align-items: center; gap: 6px; }
    .yhn-steal-btn,
    .yhn-plus1-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      height: 22px;
      margin: 0;
      padding: 0 7px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1;
      vertical-align: middle;
      box-sizing: border-box;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      transition: transform 0.12s ease, background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
      flex-shrink: 0;
    }
    .yhn-steal-btn {
      border: none;
      background: transparent;
      color: var(--yhn-text-muted);
      opacity: 0.62;
      padding: 0 4px;
      height: 20px;
      font-size: 11.5px;
      font-weight: 400;
    }
    .yhn-steal-btn:hover:not(:disabled) {
      background: transparent;
      color: var(--yhn-primary);
      opacity: 1;
    }
    .yhn-steal-btn.is-stolen {
      border: none;
      background: transparent;
      color: #16a34a;
      opacity: 0.85;
      cursor: default;
    }
    #yh-next-app.yhn-dark .yhn-steal-btn.is-stolen {
      background: transparent;
      color: #4ade80;
    }
    .yhn-plus1-btn {
      min-width: 30px;
      padding: 0 8px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      color: var(--yhn-text-sub);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .yhn-plus1-btn:hover:not(:disabled) {
      border-color: rgba(37, 99, 235, 0.35);
      background: rgba(37, 99, 235, 0.08);
      color: var(--yhn-primary);
    }
    .yhn-plus1-btn:active:not(:disabled),
    .yhn-steal-btn:active:not(:disabled) { transform: scale(0.95); }
    .yhn-plus1-btn.is-sending {
      opacity: 0.72;
      cursor: wait;
      border-color: var(--yhn-primary);
      color: var(--yhn-primary);
    }
    .yhn-plus1-btn.is-done {
      border-color: transparent;
      background: rgba(22, 163, 74, 0.10);
      color: #16a34a;
      cursor: default;
    }
    #yh-next-app.yhn-dark .yhn-plus1-btn.is-done {
      background: rgba(34, 197, 94, 0.14);
      color: #4ade80;
    }
    .yhn-plus1-btn.in-dup {
      height: 21px;
      border-radius: 999px;
      border-color: transparent;
      background: rgba(37, 99, 235, 0.10);
      color: var(--yhn-primary);
      padding: 0 9px;
    }
    .yhn-plus1-btn.in-dup:hover:not(:disabled) {
      background: rgba(37, 99, 235, 0.16);
    }
    .yhn-plus1-btn.in-dup.is-done {
      background: rgba(22, 163, 74, 0.10);
      color: #16a34a;
    }
    #yh-next-app.yhn-dark .yhn-plus1-btn.in-dup.is-done {
      background: rgba(34, 197, 94, 0.14);
      color: #4ade80;
    }

    /* 回复框标题栏控制区（直发一键切换 + 自定义齿轮） */
    .yhn-head-controls {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .yhn-head-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 24px;
      margin: 0;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      color: var(--yhn-text-sub);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1;
      cursor: pointer;
      user-select: none;
      transition: all 0.14s ease;
    }
    .yhn-head-chip:hover {
      border-color: rgba(37, 99, 235, 0.42);
      color: var(--yhn-primary);
    }
    .yhn-head-chip.is-on {
      border-color: transparent;
      background: rgba(37, 99, 235, 0.10);
      color: var(--yhn-primary);
      font-weight: 600;
    }
    #yh-next-app.yhn-dark .yhn-head-chip.is-on {
      background: rgba(59, 130, 246, 0.16);
    }
    .yhn-head-icon-btn {
      width: 24px;
      height: 24px;
      margin: 0;
      padding: 0;
      border-radius: 6px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      color: var(--yhn-text-sub);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.14s ease;
    }
    .yhn-head-icon-btn:hover,
    .yhn-head-icon-btn.is-on {
      border-color: transparent;
      background: rgba(37, 99, 235, 0.10);
      color: var(--yhn-primary);
    }
    #yh-next-app.yhn-dark .yhn-head-icon-btn:hover,
    #yh-next-app.yhn-dark .yhn-head-icon-btn.is-on {
      background: rgba(59, 130, 246, 0.16);
    }

    /* iOS 风格快捷触发区（文字与表情平等美观、自然换行） */
    .yhn-qr-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 11px 14px;
      border-bottom: 1px solid var(--yhn-border);
      background: #f5f5f7;
    }
    .yhn-qr-wrap.is-post-bottom {
      border-top: 1px solid var(--yhn-border);
      border-bottom: none;
      padding: 10px 24px 12px;
    }
    .yhn-qr-post-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 2px;
    }
    .yhn-qr-post-title {
      font-size: 12px;
      font-weight: 600;
      color: #8e8e93;
      letter-spacing: 0.02em;
    }
    /* iOS 分段控制器（位置切换） */
    .yhn-ios-seg {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 9px;
      background: rgba(118, 118, 128, 0.12);
      gap: 2px;
    }
    #yh-next-app.yhn-dark .yhn-ios-seg {
      background: rgba(118, 118, 128, 0.24);
    }
    .yhn-ios-seg-btn {
      border: none;
      margin: 0;
      padding: 0 10px;
      height: 24px;
      border-radius: 7px;
      background: transparent;
      color: var(--yhn-text-sub);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s ease;
    }
    .yhn-ios-seg-btn.is-active {
      background: #ffffff;
      color: #1d1d1f;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.10);
    }
    #yh-next-app.yhn-dark .yhn-ios-seg-btn.is-active {
      background: #3a3a3c;
      color: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.30);
    }
    #yh-next-app.yhn-dark .yhn-qr-wrap {
      background: #18181b;
    }
    .yhn-qr-group-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      min-width: 0;
    }
    .yhn-qr-group-row.is-emoji-group {
      padding-top: 9px;
      border-top: 1px solid rgba(60, 60, 67, 0.08);
    }
    #yh-next-app.yhn-dark .yhn-qr-group-row.is-emoji-group {
      border-top-color: rgba(255, 255, 255, 0.07);
    }
    .yhn-qr-group-label {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 28px;
      min-width: 30px;
      font-size: 11.5px;
      font-weight: 600;
      color: #8e8e93;
      letter-spacing: 0.02em;
      flex-shrink: 0;
      user-select: none;
    }
    .yhn-qr-track-wrap {
      position: relative;
      flex: 1;
      min-width: 0;
    }
    .yhn-qr-track {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }
    /* iOS 设置分组卡片（用于自定义管理面板） */
    .yhn-ios-card {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 13px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid rgba(60, 60, 67, 0.08);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
    }
    #yh-next-app.yhn-dark .yhn-ios-card {
      background: #1f1f23;
      border-color: rgba(255, 255, 255, 0.07);
      box-shadow: none;
    }
    .yhn-ios-card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .yhn-ios-card-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--yhn-text);
      letter-spacing: -0.01em;
    }
    .yhn-rand-pool-grid {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }
    .yhn-rand-pool-chip {
      position: relative;
      width: 38px;
      height: 38px;
      padding: 4px;
      border-radius: 10px;
      border: 1px solid rgba(60, 60, 67, 0.10);
      background: #f5f5f7;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.12s ease;
    }
    #yh-next-app.yhn-dark .yhn-rand-pool-chip {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.08);
    }
    .yhn-rand-pool-chip img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 6px;
      display: block;
    }
    .yhn-rand-pool-rm {
      position: absolute;
      top: -5px;
      right: -5px;
      width: 16px;
      height: 16px;
      padding: 0;
      margin: 0;
      border: none;
      border-radius: 50%;
      background: rgba(28, 28, 30, 0.82);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0;
      transition: opacity 0.14s ease, background 0.14s ease;
    }
    .yhn-rand-pool-chip:hover .yhn-rand-pool-rm { opacity: 1; }
    .yhn-rand-pool-rm:hover { background: #ff3b30; }
    .yhn-rand-pool-empty {
      font-size: 12px;
      color: #8e8e93;
      line-height: 1.5;
    }
    /* iOS 纯白全圆角微浮胶囊（文字与表情完全平等） */
    .yhn-qr-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      margin: 0;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid rgba(60, 60, 67, 0.10);
      background: #ffffff;
      color: #1d1d1f;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.045);
      cursor: pointer;
      user-select: none;
      flex-shrink: 0;
      touch-action: manipulation;
      transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.15s ease, color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
    }
    #yh-next-app.yhn-dark .yhn-qr-chip {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.08);
      color: #f5f5f7;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    }
    .yhn-qr-chip:hover {
      border-color: rgba(0, 122, 255, 0.35);
      background: rgba(0, 122, 255, 0.08);
      color: #007aff;
      box-shadow: 0 2px 6px rgba(0, 122, 255, 0.12);
    }
    #yh-next-app.yhn-dark .yhn-qr-chip:hover {
      border-color: rgba(10, 132, 255, 0.45);
      background: rgba(10, 132, 255, 0.18);
      color: #0a84ff;
      box-shadow: none;
    }
    .yhn-qr-chip:active { transform: scale(0.95); }
    .yhn-qr-chip.is-sending { opacity: 0.65; pointer-events: none; }
    .yhn-qr-chip.is-sent {
      border-color: transparent;
      background: rgba(52, 199, 89, 0.14);
      color: #248a3d;
      box-shadow: none;
    }
    #yh-next-app.yhn-dark .yhn-qr-chip.is-sent {
      background: rgba(48, 209, 88, 0.18);
      color: #30d158;
    }
    .yhn-qr-chip-thumb {
      width: 17px;
      height: 17px;
      border-radius: 4px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .yhn-qr-gear {
      width: 26px;
      height: 26px;
      margin: 0;
      border-radius: 7px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: var(--yhn-text-sub);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      transition: all 0.15s ease;
    }
    #yh-next-app.yhn-dark .yhn-qr-gear {
      background: rgba(255, 255, 255, 0.05);
      border-color: rgba(255, 255, 255, 0.09);
      box-shadow: none;
    }
    .yhn-qr-gear:hover,
    .yhn-qr-gear.active {
      border-color: rgba(37, 99, 235, 0.42);
      background: rgba(37, 99, 235, 0.08);
      color: var(--yhn-primary);
    }
    .yhn-qr-editor {
      padding: 12px 14px;
      background: #f2f2f7;
      border-bottom: 1px solid var(--yhn-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    #yh-next-app.yhn-dark .yhn-qr-editor {
      background: #141416;
    }
    .yhn-qr-add-row { display: flex; gap: 8px; }
    .yhn-qr-input {
      flex: 1;
      min-width: 0;
      height: 32px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid rgba(60, 60, 67, 0.14);
      background: #f5f5f7;
      color: var(--yhn-text);
      font-family: inherit;
      font-size: 12.5px;
      outline: none;
      box-sizing: border-box;
      transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-qr-input {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.10);
    }
    .yhn-qr-input:focus {
      background: var(--yhn-card);
      border-color: #007aff;
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.14);
    }
    .yhn-qr-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 30px;
      margin: 0;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid rgba(60, 60, 67, 0.12);
      background: #f5f5f7;
      color: var(--yhn-text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-qr-btn {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.10);
      color: #f5f5f7;
    }
    .yhn-qr-btn:hover { border-color: rgba(0, 122, 255, 0.35); color: #007aff; background: rgba(0, 122, 255, 0.08); }
    .yhn-qr-btn.primary {
      background: #007aff;
      border-color: #007aff;
      color: #fff;
      box-shadow: 0 1px 3px rgba(0, 122, 255, 0.26);
    }
    #yh-next-app.yhn-dark .yhn-qr-btn.primary { background: #0a84ff; border-color: #0a84ff; }
    .yhn-qr-btn.primary:hover { opacity: 0.92; color: #fff; background: #0066d6; }
    .yhn-qr-manage-list { display: flex; flex-wrap: wrap; gap: 7px; }
    .yhn-qr-manage-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 30px;
      padding: 0 6px 0 11px;
      border-radius: 999px;
      border: 1px solid rgba(60, 60, 67, 0.10);
      background: #f5f5f7;
      font-size: 12.5px;
      color: var(--yhn-text);
      transition: border-color 0.14s ease, background 0.14s ease;
    }
    .yhn-qr-manage-item.is-editing {
      padding-left: 8px;
      border-color: #007aff;
      background: var(--yhn-card);
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.14);
    }
    .yhn-qr-manage-thumb {
      width: 20px;
      height: 20px;
      border-radius: 5px;
      object-fit: contain;
      flex-shrink: 0;
      margin-left: -3px;
    }
    .yhn-qr-inline-inp {
      width: 112px;
      height: 22px;
      border: none;
      background: transparent;
      color: var(--yhn-text);
      font-family: inherit;
      font-size: 12.5px;
      outline: none;
      padding: 0 2px;
    }
    /* Apple HIG 独立快捷回复设置弹窗（PC 居中毛玻璃 / 移动端底部 Sheet） */
    .yhn-qr-sheet {
      position: fixed;
      inset: 0;
      z-index: 100300;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .yhn-qr-sheet-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.34);
      backdrop-filter: blur(4px);
      opacity: 0;
      transition: opacity 0.2s ease;
    }
    .yhn-qr-sheet.is-open .yhn-qr-sheet-backdrop { opacity: 1; }
    .yhn-qr-sheet-dialog {
      position: relative;
      z-index: 1;
      width: min(560px, 100%);
      max-height: min(82vh, 720px);
      display: flex;
      flex-direction: column;
      border-radius: 18px;
      background: #f2f2f7;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.24), 0 0 0 1px rgba(60, 60, 67, 0.10);
      overflow: hidden;
      opacity: 0;
      transform: translateY(12px) scale(0.97);
      transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #yh-next-app.yhn-dark .yhn-qr-sheet-dialog {
      background: #141416;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(255, 255, 255, 0.10);
    }
    .yhn-qr-sheet.is-open .yhn-qr-sheet-dialog {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .yhn-qr-sheet-handle {
      display: none;
      width: 36px;
      height: 4px;
      border-radius: 999px;
      background: rgba(60, 60, 67, 0.26);
      margin: 8px auto 0;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-qr-sheet-handle { background: rgba(255, 255, 255, 0.24); }
    .yhn-qr-sheet-nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 13px 16px;
      background: rgba(255, 255, 255, 0.86);
      backdrop-filter: blur(18px);
      border-bottom: 1px solid rgba(60, 60, 67, 0.10);
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-qr-sheet-nav {
      background: rgba(28, 28, 30, 0.88);
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }
    .yhn-ios-nav-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--yhn-text);
      letter-spacing: -0.01em;
    }
    .yhn-ios-nav-btn {
      border: none;
      background: transparent;
      padding: 4px 6px;
      margin: 0;
      font-family: inherit;
      font-size: 14px;
      cursor: pointer;
      border-radius: 7px;
      transition: opacity 0.14s ease, background 0.14s ease;
    }
    .yhn-ios-nav-btn.primary { color: #007aff; font-weight: 600; }
    #yh-next-app.yhn-dark .yhn-ios-nav-btn.primary { color: #0a84ff; }
    .yhn-ios-nav-btn.muted { color: #8e8e93; font-weight: 500; }
    .yhn-ios-nav-btn:hover { background: rgba(118, 118, 128, 0.10); }
    .yhn-qr-sheet-body {
      padding: 14px 16px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      -webkit-overflow-scrolling: touch;
    }
    .yhn-ios-section-hd {
      flex-shrink: 0;
      font-size: 12px;
      font-weight: 500;
      color: #8e8e93;
      padding: 6px 6px 2px;
      letter-spacing: 0.01em;
    }
    .yhn-ios-section-hd-row {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 6px;
    }
    .yhn-ios-section-hd-row .yhn-ios-section-hd { padding: 0 6px; }
    .yhn-ios-pill-act {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 10px;
      border: none;
      border-radius: 999px;
      background: rgba(0, 122, 255, 0.11);
      color: #007aff;
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.14s ease, transform 0.12s ease;
    }
    #yh-next-app.yhn-dark .yhn-ios-pill-act {
      background: rgba(10, 132, 255, 0.18);
      color: #0a84ff;
    }
    .yhn-ios-pill-act:hover { background: rgba(0, 122, 255, 0.18); }
    .yhn-ios-pill-act:active { transform: scale(0.96); }
    .yhn-ios-pill-act.danger { background: rgba(255, 59, 48, 0.11); color: #ff3b30; }
    .yhn-ios-pill-act.danger:hover { background: rgba(255, 59, 48, 0.18); }
    .yhn-ios-list {
      flex-shrink: 0;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid rgba(60, 60, 67, 0.08);
      overflow: hidden;
    }
    #yh-next-app.yhn-dark .yhn-ios-list {
      background: #1f1f23;
      border-color: rgba(255, 255, 255, 0.07);
    }
    .yhn-ios-list-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 14px;
      border-bottom: 1px solid rgba(60, 60, 67, 0.08);
    }
    #yh-next-app.yhn-dark .yhn-ios-list-row { border-bottom-color: rgba(255, 255, 255, 0.07); }
    .yhn-ios-list-row:last-child { border-bottom: none; }
    .yhn-ios-row-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .yhn-ios-row-label { font-size: 13.5px; font-weight: 500; color: var(--yhn-text); }
    .yhn-ios-row-sub { font-size: 11.5px; color: #8e8e93; line-height: 1.35; }
    /* 轻收纳浮层（纯表情命名 / 混合图文分选） */
    .yhn-steal-dialog { width: min(390px, 100%); }
    .yhn-steal-preview {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid rgba(60, 60, 67, 0.08);
    }
    #yh-next-app.yhn-dark .yhn-steal-preview {
      background: #1f1f23;
      border-color: rgba(255, 255, 255, 0.07);
    }
    .yhn-steal-preview-img {
      width: 52px;
      height: 52px;
      border-radius: 9px;
      object-fit: contain;
      background: #f5f5f7;
      border: 1px solid rgba(60, 60, 67, 0.08);
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-steal-preview-img { background: #2c2c2e; border-color: rgba(255, 255, 255, 0.08); }
    .yhn-steal-preview-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .yhn-steal-preview-txt {
      font-size: 13px;
      font-weight: 500;
      color: var(--yhn-text);
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .yhn-steal-seg { flex-shrink: 0; width: 100%; }
    .yhn-steal-seg .yhn-ios-seg-btn { flex: 1; height: 28px; }
    /* 移动端单行折叠态（方案 C：零压迫感，常用词 1 步直达，点展开看全部） */
    .yhn-qr-wrap.is-mb-compact {
      padding: 7px 10px !important;
      gap: 0 !important;
    }
    .yhn-qr-mb-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .yhn-qr-mb-strip {
      position: relative;
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
      -webkit-overflow-scrolling: touch;
      padding: 1px 2px;
    }
    .yhn-qr-mb-strip::-webkit-scrollbar { display: none; }
    .yhn-qr-mb-tail {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
      padding-left: 4px;
      border-left: 1px solid rgba(60, 60, 67, 0.10);
    }
    #yh-next-app.yhn-dark .yhn-qr-mb-tail { border-left-color: rgba(255, 255, 255, 0.10); }
    .yhn-qr-mb-expand {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      height: 24px;
      padding: 0 8px;
      margin: 0;
      border: none;
      border-radius: 999px;
      background: rgba(0, 122, 255, 0.11);
      color: #007aff;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      flex-shrink: 0;
      touch-action: manipulation;
      transition: background 0.16s ease, color 0.16s ease;
    }
    .yhn-qr-mb-expand svg {
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-qr-mb-expand.is-open svg {
      transform: rotate(180deg);
    }
    #yh-next-app.yhn-dark .yhn-qr-mb-expand {
      background: rgba(10, 132, 255, 0.18);
      color: #0a84ff;
    }
    .yhn-qr-mb-expand.is-open {
      background: rgba(118, 118, 128, 0.14);
      color: var(--yhn-text-sub);
    }
    #yh-next-app.yhn-dark .yhn-qr-mb-expand.is-open {
      background: rgba(255, 255, 255, 0.10);
      color: #d1d1d6;
    }
    #yh-next-app.yhn-dark .yhn-qr-manage-item {
      background: #2c2c2e;
      border-color: rgba(255, 255, 255, 0.08);
    }
    .yhn-qr-manage-text {
      cursor: pointer;
      max-width: 150px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .yhn-qr-manage-text:hover { color: var(--yhn-primary); text-decoration: underline; }
    .yhn-qr-mini-act {
      width: 18px;
      height: 18px;
      margin: 0;
      border-radius: 5px;
      border: none;
      background: transparent;
      color: var(--yhn-text-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .yhn-qr-mini-act:disabled { opacity: 0.28; cursor: default; }
    .yhn-qr-mini-act:hover:not(:disabled) { background: var(--yhn-card-alt); color: var(--yhn-primary); }
    .yhn-qr-mini-act.del:hover { color: #ef4444; }
    .yhn-qr-switches {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-top: 8px;
      border-top: 1px dashed var(--yhn-border);
    }
    .yhn-qr-sw-group { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
    .yhn-qr-sw-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--yhn-text-sub);
      cursor: pointer;
      user-select: none;
    }
    .yhn-qr-foot-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    /* 纯文字图片快捷回复悬停轻预览气泡 */
    .yhn-qr-hover-pop {
      position: fixed;
      z-index: 2147483500;
      width: 96px;
      height: 96px;
      padding: 6px;
      border-radius: 12px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px) scale(0.96);
      transition: opacity 0.14s ease, transform 0.14s ease;
    }
    .yhn-qr-hover-pop.is-show {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .yhn-qr-hover-pop img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 6px;
      display: block;
    }
    /* 表情工作室双模式（选随机池 / 表情加快捷） */
    .yhn-es-item { position: relative; }
    .yhn-es-item.is-picked {
      background: rgba(37, 99, 235, 0.10) !important;
      box-shadow: inset 0 0 0 1.5px var(--yhn-primary);
    }
    .yhn-es-picked-badge {
      position: absolute;
      top: 3px;
      right: 3px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--yhn-primary);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
    }
    .yhn-es-foot-left,
    .yhn-es-foot-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .yhn-es-clear-pool {
      border: none;
      background: transparent;
      color: var(--yhn-text-muted);
      font-size: 11px;
      cursor: pointer;
      padding: 2px 5px;
      border-radius: 5px;
    }
    .yhn-es-clear-pool:hover { color: #ef4444; background: rgba(239, 68, 68, 0.08); }
    .yhn-es-mode-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 24px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: var(--yhn-text-sub);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.14s ease;
    }
    .yhn-es-mode-btn:hover,
    .yhn-es-mode-btn.is-active {
      border-color: rgba(37, 99, 235, 0.45);
      background: rgba(37, 99, 235, 0.10);
      color: var(--yhn-primary);
    }
    .yhn-es-name-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-top: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
    }
    .yhn-es-name-thumb {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      object-fit: contain;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-es-name-input {
      flex: 1;
      min-width: 0;
      height: 28px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-family: inherit;
      font-size: 12px;
      outline: none;
    }
    .yhn-es-name-input:focus { border-color: var(--yhn-primary); }
    @media (max-width: 640px) {
      .yhn-qr-wrap { padding: 8px 11px 9px; gap: 6px; }
      .yhn-qr-wrap.is-post-bottom { padding: 8px 12px 10px; }
      .yhn-qr-wrap.is-mb-expanded { padding: 9px 11px 10px; gap: 8px; }
      .yhn-qr-group-row { flex-direction: row; align-items: center; gap: 7px; }
      .yhn-qr-wrap.is-mb-expanded .yhn-qr-group-row { align-items: flex-start; }
      .yhn-qr-group-row.is-emoji-group { padding-top: 6px; }
      .yhn-qr-wrap.is-mb-expanded .yhn-qr-group-row.is-emoji-group { padding-top: 8px; }
      .yhn-qr-group-label {
        height: 28px;
        min-width: 26px;
        justify-content: flex-start;
        font-size: 11px;
        line-height: 1;
        padding-left: 1px;
      }
      .yhn-qr-track-wrap.is-overflow {
        -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 22px), transparent 100%);
        mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 22px), transparent 100%);
      }
      .yhn-qr-track {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        -ms-overflow-style: none;
        -webkit-overflow-scrolling: touch;
        gap: 6px;
        padding: 1px 0;
      }
      .yhn-qr-track::-webkit-scrollbar { display: none; }
      .yhn-qr-wrap.is-mb-expanded .yhn-qr-track {
        flex-wrap: wrap;
        overflow-x: visible;
      }
      .yhn-qr-chip {
        height: 28px;
        padding: 0 12px;
        font-size: 12.5px;
      }
      .yhn-qr-editor { padding: 10px 12px; gap: 9px; }
      .yhn-ios-card { padding: 11px 12px; border-radius: 13px; }
      .yhn-ios-seg { width: 100%; }
      .yhn-ios-seg-btn { flex: 1; height: 26px; padding: 0 6px; font-size: 12px; }
      .yhn-qr-btn { height: 31px; padding: 0 11px; font-size: 12px; }
      .yhn-qr-input { height: 34px; font-size: 13px; }
      .yhn-rand-pool-chip { width: 42px; height: 42px; }
      .yhn-rand-pool-rm { opacity: 1; width: 17px; height: 17px; }
      .yhn-qr-sheet { align-items: flex-end; padding: 0; }
      .yhn-qr-sheet-dialog {
        width: 100%;
        max-height: 86vh;
        border-radius: 20px 20px 0 0;
        transform: translateY(28px);
      }
      .yhn-qr-sheet.is-open .yhn-qr-sheet-dialog { transform: translateY(0); }
      .yhn-qr-sheet-handle { display: block; }
      .yhn-qr-sheet-nav { padding: 10px 14px 12px; }
      .yhn-qr-sheet-body { padding: 10px 12px calc(18px + env(safe-area-inset-bottom, 0px)); }
      .yhn-ios-list-row.is-col-mb { flex-direction: column; align-items: stretch; gap: 8px; }
      .yhn-head-top-link { display: none; }
      .yhn-plus1-btn, .yhn-steal-btn { height: 25px; padding: 0 9px; }
    }
    .yhn-eat-summary {
      font-size: 12px;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(118, 118, 128, 0.11);
      color: var(--yhn-text-sub);
      cursor: pointer;
      user-select: none;
      font-weight: 500;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .yhn-eat-summary:hover {
      background: rgba(0, 122, 255, 0.10);
      color: var(--yhn-primary);
    }
    #yh-next-app.yhn-dark .yhn-eat-summary {
      background: rgba(255, 255, 255, 0.09);
      color: var(--yhn-text-sub);
    }
    .yhn-eat-summary.muted {
      background: var(--yhn-card-alt);
      color: var(--yhn-text-muted);
      font-weight: 500;
    }
    .yhn-eat-box {
      margin: 12px 16px 14px;
      border-radius: 12px;
      border: 1px solid var(--yhn-border);
      background: rgba(118, 118, 128, 0.06);
      overflow: hidden;
    }
    #yh-next-app.yhn-dark .yhn-eat-box {
      border-color: rgba(255, 255, 255, 0.10);
      background: rgba(255, 255, 255, 0.045);
    }
    .yhn-eat-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 14px;
      cursor: pointer;
      user-select: none;
      font-size: 13px;
      transition: background 0.14s ease;
    }
    .yhn-eat-bar:hover { background: rgba(118, 118, 128, 0.08); }
    #yh-next-app.yhn-dark .yhn-eat-bar:hover { background: rgba(255, 255, 255, 0.06); }
    .yhn-eat-badge {
      flex-shrink: 0;
      font-size: 12px;
      font-weight: 600;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(118, 118, 128, 0.12);
      color: var(--yhn-text-sub);
      white-space: nowrap;
    }
    #yh-next-app.yhn-dark .yhn-eat-badge {
      background: rgba(255, 255, 255, 0.10);
      color: var(--yhn-text-sub);
    }
    .yhn-eat-names {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
      color: var(--yhn-text-muted);
    }
    .yhn-eat-toggle {
      flex-shrink: 0;
      font-size: 13px;
      font-weight: 500;
      color: var(--yhn-primary);
      white-space: nowrap;
    }
    .yhn-eat-list {
      border-top: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      max-height: 360px;
      overflow-y: auto;
    }
    .yhn-eat-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-bottom: 1px solid var(--yhn-border);
      font-size: 13px;
    }
    .yhn-eat-row:last-child { border-bottom: none; }
    .yhn-eat-word {
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--yhn-card-alt);
      color: var(--yhn-text-sub);
      font-size: 12px;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .yhn-eat-row .yhn-date { margin-left: auto; }
    .yhn-expand-btn {
      position: absolute; left: 0; right: 0; margin: 0 auto; width: max-content; bottom: 12px;
      padding: 4px 16px; border-radius: 16px; background: var(--yhn-card);
      border: 1px solid var(--yhn-primary); color: var(--yhn-primary); cursor: pointer; font-size: 13px;
      box-shadow: var(--yhn-shadow); user-select: none;
    }
    .yhn-expand-btn.is-expanded {
      position: static; display: block; margin: 14px auto 0;
      border-color: var(--yhn-border); color: var(--yhn-text-sub); box-shadow: none;
    }
    .yhn-expand-btn.is-expanded:hover {
      border-color: var(--yhn-primary); color: var(--yhn-primary);
    }

    .yhn-display-type { display: flex; align-items: center; background: var(--yhn-card-alt); padding: 3px; border-radius: 8px; gap: 2px; font-size: 13px; }
    .yhn-dt-btn { padding: 4px 10px; border-radius: 6px; cursor: pointer; color: var(--yhn-text-sub); user-select: none; }
    .yhn-dt-btn.active { background: var(--yhn-card); color: var(--yhn-text); font-weight: 600; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .yhn-dt-drop-wrap { position: relative; }
    .yhn-dt-menu {
      position: absolute; right: 0; top: calc(100% + 4px); background: var(--yhn-card);
      border: 1px solid var(--yhn-border); border-radius: 8px; box-shadow: var(--yhn-shadow);
      z-index: 40; min-width: 125px; overflow: hidden;
    }
    .yhn-dt-item { padding: 8px 12px; cursor: pointer; white-space: nowrap; }
    .yhn-dt-item:hover, .yhn-dt-item.active { background: var(--yhn-card-alt); color: var(--yhn-primary); }

    .yhn-reply-box.sticky { position: sticky; bottom: 0; z-index: 10; }
    .yhn-pad { padding: 12px 16px; }
    #yhn-native-reply-mount { position: relative; min-height: 220px; }
    @keyframes yhnReplyShimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    #yhn-native-reply-mount.is-loading::before {
      content: "";
      position: absolute;
      inset: 6px 0 10px;
      border-radius: 10px;
      background: linear-gradient(90deg, var(--yhn-card-alt) 25%, rgba(148, 163, 184, 0.16) 50%, var(--yhn-card-alt) 75%);
      background-size: 200% 100%;
      animation: yhnReplyShimmer 1.3s ease-in-out infinite;
      pointer-events: none;
    }
    .yhn-reply-iframe {
      width: 100%;
      min-height: 235px;
      border: none;
      background: var(--yhn-card);
      display: block;
      background: transparent;
      overflow: hidden;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.12s ease;
    }
    .yhn-reply-iframe.is-ready {
      opacity: 1;
      visibility: visible;
    }
    .yhn-native-mounted {
      position: static !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important;
      background: transparent !important; overflow: visible !important; border: none !important;
    }
    .yhn-native-mounted .reply-order-slot { display: none !important; }
    .yhn-native-mounted form,
    .yhn-native-mounted label,
    .yhn-native-mounted span { color: var(--yhn-text) !important; opacity: 1 !important; }
    .yhn-native-mounted select {
      height: 30px !important;
      padding: 0 10px !important;
      border-radius: 8px !important;
      border: 1px solid var(--yhn-border) !important;
      background: var(--yhn-card) !important;
      color: var(--yhn-text) !important;
      font-size: 13px !important;
      font-weight: 500 !important;
    }
    .yhn-native-mounted input[type="checkbox"] {
      accent-color: #007aff !important;
      width: 15px !important;
      height: 15px !important;
      vertical-align: middle !important;
    }
    .yhn-native-mounted .newselect {
      position: relative !important;
      display: flex !important;
      width: 100% !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
      gap: 14px !important;
      margin: 0 0 10px 0 !important;
    }
    .yhn-native-mounted .ulselect {
      position: relative !important;
      margin: 0 !important;
      width: 84px !important;
      height: 28px !important;
      flex-shrink: 0 !important;
      background-color: var(--yhn-card-soft, #f8fafc) !important;
      border-radius: 8px !important;
    }
    .yhn-native-mounted .select_items {
      background-color: transparent !important;
      border: 1px solid var(--yhn-border) !important;
      border-radius: 8px !important;
      padding-top: 28px !important;
      box-sizing: border-box !important;
    }
    .yhn-native-mounted .select_label.select_label-placeholder {
      height: 28px !important;
      line-height: 28px !important;
      padding: 0 24px 0 10px !important;
      background-color: transparent !important;
      font-size: 14px !important;
      font-weight: 500 !important;
    }
    .yhn-native-mounted .select_expand,
    .yhn-native-mounted .select_expandLabel {
      height: 28px !important;
    }
    .yhn-native-mounted .select_expand::after {
      top: 50% !important;
      right: 8px !important;
      line-height: 1 !important;
      opacity: 1 !important;
    }
    .yhn-native-mounted .tongzhi,
    .yhn-native-mounted .tongzhi .cbx { white-space: nowrap !important; flex-shrink: 0 !important; }
    .yhn-native-mounted form > div:not(.newselect):not(.kuaisuhuifu):not(#replyActions),
    .yhn-native-mounted .retextarea,
    .yhn-native-mounted .ubb-wrap {
      margin-left: 0 !important;
      margin-right: 0 !important;
      padding-left: 0 !important;
      padding-right: 0 !important;
      width: 100% !important;
      max-width: none !important;
      box-sizing: border-box !important;
    }
    .yhn-native-mounted .ubb-box.reply {
      position: relative !important;
      width: 100% !important;
      box-sizing: border-box !important;
      margin: 0 !important;
      border-radius: 12px !important;
      border: 1px solid var(--yhn-border) !important;
      background: var(--yhn-card) !important;
      overflow: visible !important;
    }
    .yhn-native-mounted .ubb-box.reply:focus-within {
      border-color: #007aff !important;
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.12) !important;
    }
    .yhn-native-mounted .ubb-wys {
      pointer-events: auto !important;
      user-select: text !important;
      color: var(--yhn-text) !important;
      font-size: 15px !important;
      padding: 12px 14px !important;
      line-height: 1.65 !important;
    }
    .yhn-native-mounted .ubb-wys.is-empty::before {
      left: 14px !important;
      top: 12px !important;
      right: 14px !important;
      opacity: 1 !important;
    }
    .yhn-native-mounted #replyActions,
    .yhn-native-mounted .kuaisuhuifu {
      margin: 12px 0 2px 0 !important;
      padding: 0 !important;
      display: flex !important;
      flex-direction: row-reverse !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 10px !important;
    }
    .yhn-native-mounted input[type="submit"],
    .yhn-native-mounted button[type="submit"],
    .yhn-native-mounted .reply-submit-btn {
      margin: 0 !important;
      height: 34px !important;
      padding: 0 20px !important;
      border-radius: 9px !important;
      border: none !important;
      background: #007aff !important;
      color: #ffffff !important;
      font-size: 14px !important;
      font-weight: 600 !important;
      letter-spacing: 0 !important;
      text-shadow: none !important;
      background-image: none !important;
      transform: none !important;
      cursor: pointer !important;
      box-shadow: 0 1px 3px rgba(0, 122, 255, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.16) !important;
      transition: background 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease !important;
    }
    .yhn-native-mounted input[type="submit"]:hover,
    .yhn-native-mounted button[type="submit"]:hover,
    .yhn-native-mounted .reply-submit-btn:hover {
      background: #0066d6 !important;
      box-shadow: 0 3px 10px rgba(0, 122, 255, 0.28) !important;
    }
    .yhn-native-mounted input[type="submit"]:active,
    .yhn-native-mounted button[type="submit"]:active,
    .yhn-native-mounted .reply-submit-btn:active {
      transform: scale(0.97) !important;
    }
    #yh-next-app.yhn-dark .yhn-native-mounted input[type="submit"],
    #yh-next-app.yhn-dark .yhn-native-mounted button[type="submit"],
    #yh-next-app.yhn-dark .yhn-native-mounted .reply-submit-btn {
      background: #0a84ff !important;
      box-shadow: 0 1px 3px rgba(10, 132, 255, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
    }
    .yhn-native-mounted a[href*="book_re_addfile"],
    .yhn-native-mounted .reply-file-link {
      display: inline-flex !important;
      align-items: center !important;
      gap: 5px !important;
      height: 34px !important;
      padding: 0 13px !important;
      border-radius: 9px !important;
      border: 1px solid rgba(15, 23, 42, 0.10) !important;
      background: #f8fafc !important;
      color: #334155 !important;
      font-size: 13px !important;
      font-weight: 500 !important;
      text-decoration: none !important;
      box-sizing: border-box !important;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease !important;
    }
    .yhn-native-mounted a[href*="book_re_addfile"]::before,
    .yhn-native-mounted .reply-file-link::before {
      content: "" !important;
      width: 14px !important;
      height: 14px !important;
      flex-shrink: 0 !important;
      background: currentColor !important;
      opacity: 0.78 !important;
      -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'/%3E%3C/svg%3E") no-repeat center / contain !important;
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'/%3E%3C/svg%3E") no-repeat center / contain !important;
    }
    .yhn-native-mounted a[href*="book_re_addfile"]:hover,
    .yhn-native-mounted .reply-file-link:hover {
      background: rgba(0, 122, 255, 0.08) !important;
      border-color: rgba(0, 122, 255, 0.25) !important;
      color: #007aff !important;
      text-decoration: none !important;
    }
    #yh-next-app.yhn-dark .yhn-native-mounted a[href*="book_re_addfile"],
    #yh-next-app.yhn-dark .yhn-native-mounted .reply-file-link {
      border-color: rgba(148, 163, 184, 0.22) !important;
      background: rgba(255, 255, 255, 0.05) !important;
      color: #cbd5e1 !important;
    }
    #yh-next-app.yhn-dark .yhn-native-mounted a[href*="book_re_addfile"]:hover,
    #yh-next-app.yhn-dark .yhn-native-mounted .reply-file-link:hover {
      background: rgba(96, 165, 250, 0.14) !important;
      border-color: rgba(96, 165, 250, 0.35) !important;
      color: #93c5fd !important;
    }
    .yhn-native-mounted #emoticon-container,
    .yhn-native-mounted .emoticon-popup,
    .yhn-native-mounted .ubb-pop.emoji {
      position: fixed !important;
      left: -99999px !important;
      top: 0 !important;
      width: 400px !important;
      height: 200px !important;
      opacity: 0 !important;
      overflow: hidden !important;
    }
    .yhn-native-mounted .ubb-pop:not(.emoji) {
      position: absolute !important;
      top: 42px !important;
      left: 0 !important;
      right: auto !important;
      bottom: auto !important;
      transform: none !important;
      max-width: 100% !important;
      max-height: none !important;
      overflow: visible !important;
      margin: 0 !important;
      border-radius: 14px !important;
      background: var(--yhn-card) !important;
      border: 1px solid var(--yhn-border) !important;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16) !important;
      z-index: 100250 !important;
    }
    .yhn-native-mounted .ubb-pop.pick { width: max-content !important; min-width: 156px !important; padding: 6px !important; border-radius: 13px !important; }
    .yhn-native-mounted .ubb-pop.dlg { width: min(336px, 100%) !important; padding: 14px !important; border-radius: 14px !important; }
    .yhn-native-mounted .ubb-pop.ubb-more { left: auto !important; right: 0 !important; width: min(260px, 100%) !important; border-radius: 14px !important; }

    /* 主页面顶层 Apple HIG 悬浮大视野表情工作室（完全跳出 iframe 限制） */
    .yhn-emoji-studio {
      position: fixed;
      inset: 0;
      z-index: 100350;
      pointer-events: none;
    }
    .yhn-emoji-studio.is-open { pointer-events: auto; }
    .yhn-es-backdrop {
      position: fixed;
      inset: 0;
      background: transparent;
    }
    .yhn-es-card {
      position: fixed;
      width: min(580px, calc(100vw - 32px));
      max-height: min(410px, calc(100vh - 48px));
      display: flex;
      flex-direction: column;
      border-radius: 20px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(28px) saturate(180%);
      -webkit-backdrop-filter: blur(28px) saturate(180%);
      border: 1px solid rgba(15, 23, 42, 0.09);
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18), 0 4px 14px rgba(15, 23, 42, 0.06);
      overflow: hidden;
      opacity: 0;
      transform: translateY(10px) scale(0.975);
      transition: opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1), transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-emoji-studio.is-open .yhn-es-card {
      opacity: 1;
      transform: none;
    }
    #yh-next-app.yhn-dark .yhn-es-card {
      background: rgba(24, 28, 36, 0.92);
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.58);
    }
    .yhn-es-handle { display: none; }
    .yhn-es-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 14px 10px;
      border-bottom: 1px solid rgba(15, 23, 42, 0.06);
    }
    #yh-next-app.yhn-dark .yhn-es-head { border-bottom-color: rgba(255, 255, 255, 0.08); }
    .yhn-es-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 3px;
      border-radius: 11px;
      background: rgba(15, 23, 42, 0.05);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .yhn-es-tabs::-webkit-scrollbar { display: none; }
    #yh-next-app.yhn-dark .yhn-es-tabs { background: rgba(255, 255, 255, 0.07); }
    .yhn-es-title {
      padding: 4px 10px;
      font-size: 14px;
      font-weight: 600;
      color: var(--yhn-text);
    }
    .yhn-es-tab {
      flex: none;
      border: none;
      background: transparent;
      color: var(--yhn-text-sub);
      border-radius: 8px;
      padding: 5px 13px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
    }
    .yhn-es-tab:hover { color: var(--yhn-text); background: rgba(255, 255, 255, 0.65); }
    #yh-next-app.yhn-dark .yhn-es-tab:hover { background: rgba(255, 255, 255, 0.08); }
    .yhn-es-tab.is-active {
      background: #007aff;
      color: #fff;
      font-weight: 600;
      box-shadow: 0 2px 6px rgba(0, 122, 255, 0.28);
    }
    #yh-next-app.yhn-dark .yhn-es-tab.is-active { background: #0a84ff; }
    .yhn-es-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .yhn-es-kb-btn {
      display: none;
      height: 28px;
      padding: 0 9px;
      border-radius: 999px;
      border: none;
      background: rgba(0, 122, 255, 0.10);
      color: #007aff;
      font-size: 14px;
      cursor: pointer;
      align-items: center;
      justify-content: center;
      transition: background 0.14s ease, transform 0.12s ease;
    }
    .yhn-es-kb-btn:active { transform: scale(0.94); background: rgba(0, 122, 255, 0.18); }
    #yh-next-app.yhn-dark .yhn-es-kb-btn { background: rgba(10, 132, 255, 0.18); color: #60a5fa; }
    .yhn-es-close {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: none;
      background: rgba(15, 23, 42, 0.06);
      color: var(--yhn-text-sub);
      font-size: 13px;
      cursor: pointer;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .yhn-es-close:hover { background: rgba(15, 23, 42, 0.12); color: var(--yhn-text); }
    #yh-next-app.yhn-dark .yhn-es-close { background: rgba(255, 255, 255, 0.09); }
    #yh-next-app.yhn-dark .yhn-es-close:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }
    .yhn-es-body {
      flex: 1;
      overflow-y: auto;
      padding: 14px 16px 18px;
      scrollbar-width: none;
      -ms-overflow-style: none;
      -webkit-mask-image: linear-gradient(to bottom, #000 92%, transparent 100%);
      mask-image: linear-gradient(to bottom, #000 92%, transparent 100%);
    }
    .yhn-es-body::-webkit-scrollbar { display: none; }
    .yhn-es-grid { display: grid; }
    .yhn-es-grid.is-sticker {
      grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
      gap: 10px;
    }
    .yhn-es-grid.is-classic {
      grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
      gap: 8px;
    }
    .yhn-es-item {
      border: none;
      padding: 6px;
      aspect-ratio: 1 / 1;
      border-radius: 12px;
      background: rgba(15, 23, 42, 0.03);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), background 0.14s ease, box-shadow 0.16s ease;
    }
    #yh-next-app.yhn-dark .yhn-es-item { background: rgba(255, 255, 255, 0.04); }
    @media (hover: hover) {
      .yhn-es-item:hover {
        background: rgba(0, 122, 255, 0.10);
        transform: scale(1.12);
        box-shadow: 0 6px 16px rgba(15, 23, 42, 0.10);
        z-index: 2;
      }
    }
    .yhn-es-item:active { transform: scale(0.92); background: rgba(0, 122, 255, 0.14); }
    .yhn-es-item img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      border-radius: 8px;
      display: block;
      pointer-events: none;
    }
    .yhn-es-empty {
      grid-column: 1 / -1;
      padding: 48px 16px;
      text-align: center;
      font-size: 13px;
      color: var(--yhn-text-muted);
    }
    .yhn-es-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 16px;
      border-top: 1px solid rgba(15, 23, 42, 0.06);
      font-size: 12px;
      color: var(--yhn-text-muted);
    }
    #yh-next-app.yhn-dark .yhn-es-foot { border-top-color: rgba(255, 255, 255, 0.08); }
    .yhn-es-hint { transition: color 0.16s ease; }
    .yhn-es-hint.is-flash { color: #007aff; font-weight: 500; }
    #yh-next-app.yhn-dark .yhn-es-hint.is-flash { color: #0a84ff; }
    .yhn-es-keep {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 3px 6px 3px 4px;
      border: none;
      border-radius: 999px;
      background: transparent;
      cursor: pointer;
      color: var(--yhn-text-sub);
      font-size: 12px;
      font-weight: 500;
      transition: color 0.16s ease;
    }
    .yhn-es-keep:hover { color: var(--yhn-text); }
    .yhn-es-keep.is-on { color: #007aff; }
    #yh-next-app.yhn-dark .yhn-es-keep.is-on { color: #0a84ff; }
    .yhn-es-keep.is-hidden { display: none; }
    .yhn-es-switch {
      position: relative;
      width: 30px;
      height: 18px;
      border-radius: 999px;
      background: rgba(120, 120, 128, 0.28);
      transition: background 0.18s cubic-bezier(0.22, 1, 0.36, 1);
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-es-switch { background: rgba(120, 120, 128, 0.42); }
    .yhn-es-switch::after {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-es-keep.is-on .yhn-es-switch { background: #007aff; }
    #yh-next-app.yhn-dark .yhn-es-keep.is-on .yhn-es-switch { background: #0a84ff; }
    .yhn-es-keep.is-on .yhn-es-switch::after { transform: translateX(12px); }
    @media (max-width: 640px) {
      /* 移动端软键盘弹出时自动隐藏底部悬浮 Dock 与侧边浮钮，把 100% 空间留给回复框 */
      #yh-next-app.yhn-kb-open .yhn-dock,
      #yh-next-app.yhn-kb-open .yhn-side-actions,
      #yh-next-app.yhn-kb-open .yhn-mb-progress-pill {
        opacity: 0 !important;
        pointer-events: none !important;
        transform: translateY(20px) !important;
      }
      .yhn-reply-box .yhn-pad { padding: 10px 12px; }
      .yhn-native-mounted .ubb-bar,
      .yhn-native-mounted .ubb-toolbar {
        display: flex !important;
        flex-wrap: nowrap !important;
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
        scrollbar-width: none !important;
        gap: 4px !important;
      }
      .yhn-native-mounted .ubb-bar::-webkit-scrollbar { display: none !important; }
      .yhn-native-mounted .ubb-btn { min-width: 34px !important; height: 34px !important; flex-shrink: 0 !important; }
      .yhn-native-mounted .ubb-wys {
        min-height: 92px !important;
        max-height: 34vh !important;
        padding: 10px 12px !important;
        font-size: 16px !important;
        line-height: 1.55 !important;
      }
      .yhn-native-mounted .ubb-wys.is-empty::before {
        left: 12px !important;
        top: 10px !important;
        right: 12px !important;
        font-size: 15px !important;
      }
      .yhn-native-mounted .reply-submit-btn,
      .yhn-native-mounted input[type="submit"],
      .yhn-native-mounted button[type="submit"] {
        height: 38px !important;
        padding: 0 22px !important;
        border-radius: 10px !important;
        font-size: 14px !important;
      }
      .yhn-native-mounted .reply-file-link,
      .yhn-native-mounted a[href*="book_re_addfile"] {
        height: 38px !important;
        padding: 0 14px !important;
        border-radius: 10px !important;
        font-size: 14px !important;
      }
      .yhn-es-backdrop { background: rgba(15, 23, 42, 0.30); backdrop-filter: blur(2px); }
      .yhn-es-card {
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        top: auto !important;
        width: 100% !important;
        height: min(54dvh, 400px);
        max-height: 58vh;
        border-radius: 20px 20px 0 0;
        transform: translateY(24px);
      }
      .yhn-emoji-studio.is-open .yhn-es-card { transform: translateY(0); }
      .yhn-es-handle {
        display: block;
        width: 38px;
        height: 4px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.45);
        margin: 8px auto 0;
      }
      .yhn-es-head { padding: 10px 12px 8px; }
      .yhn-es-kb-btn { display: inline-flex; }
      .yhn-es-body { padding: 10px 12px 14px; }
      .yhn-es-grid.is-sticker {
        grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
        gap: 8px;
      }
      .yhn-es-grid.is-classic {
        grid-template-columns: repeat(6, 1fr);
        gap: 6px;
      }
      .yhn-es-foot {
        padding: 9px 14px calc(10px + env(safe-area-inset-bottom, 0px));
      }
    }
    #emoticon-container, .emoticon-popup { z-index: 100200 !important; }

    .yhn-relation-panel {
      position: sticky; top: 20px; width: 340px; max-height: 82vh; display: flex; flex-direction: column;
      background: var(--yhn-card); border-radius: 10px; border: 1px solid var(--yhn-border);
      box-shadow: var(--yhn-shadow); overflow: hidden;
    }
    .yhn-relation-list { overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; }
    .yhn-single-comment { padding: 10px; border-radius: 8px; background: var(--yhn-card-alt); }
    .yhn-single-comment.right { border-left: 3px solid var(--yhn-primary); }
    .yhn-sc-head { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 12px; }

    .yhn-side-actions { position: sticky; top: 20px; align-self: flex-start; flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; }
    .yhn-side-btn {
      width: 40px; min-height: 40px; border-radius: 8px; background: var(--yhn-card); color: var(--yhn-text);
      border: 1px solid var(--yhn-border); display: flex; flex-direction: column; align-items: center;
      justify-content: center; cursor: pointer; box-shadow: var(--yhn-shadow); font-size: 16px; user-select: none;
    }
    .yhn-side-btn:hover { color: var(--yhn-primary); border-color: var(--yhn-primary); }
    .yhn-jump-box { padding: 5px 3px; gap: 4px; font-size: 11px; }
    .yhn-jump-box input {
      width: 32px; height: 22px; text-align: center; border: 1px solid var(--yhn-border);
      border-radius: 5px; background: var(--yhn-card-alt); color: var(--yhn-text); font-size: 12px; padding: 0; outline: none;
    }
    .yhn-jump-box input::placeholder { color: var(--yhn-text-muted); opacity: 0.9; }
    .yhn-jump-box input:focus { border-color: var(--yhn-primary); }
    .yhn-jump-box span[data-jump-input] { font-size: 11px; font-weight: 600; color: var(--yhn-text-sub); line-height: 1.2; }
    .yhn-jump-box span[data-jump-input]:hover { color: var(--yhn-primary); }
    .yhn-progress-rail {
      position: relative;
      width: 48px;
      padding: 8px 6px;
      border-radius: 12px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: var(--yhn-shadow);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      user-select: none;
      transition: border-color 0.16s ease;
    }
    .yhn-progress-rail:hover,
    .yhn-progress-rail.is-dragging {
      border-color: rgba(0, 122, 255, 0.32);
    }
    .yhn-pr-fill,
    .yhn-pr-thumb {
      transition: height 0.22s cubic-bezier(0.22, 1, 0.36, 1), top 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-progress-rail.is-dragging .yhn-pr-fill,
    .yhn-progress-rail.is-dragging .yhn-pr-thumb {
      transition: none;
    }
    .yhn-progress-rail.is-dragging .yhn-pr-thumb {
      width: 13px;
      height: 13px;
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.24);
    }
    .yhn-pr-popover {
      position: absolute;
      right: calc(100% + 8px);
      top: 0;
      transform: translateY(-50%) translateX(5px);
      opacity: 0;
      pointer-events: none;
      min-width: 112px;
      max-width: 174px;
      padding: 6px 10px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border: 1px solid rgba(15, 23, 42, 0.09);
      box-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
      transition: opacity 0.14s ease, transform 0.14s ease;
      z-index: 30;
    }
    .yhn-pr-popover.is-visible {
      opacity: 1;
      transform: translateY(-50%);
    }
    #yh-next-app.yhn-dark .yhn-pr-popover {
      background: rgba(28, 32, 42, 0.92);
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    }
    .yhn-pr-pop-top {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      color: var(--yhn-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .yhn-pr-pop-top b {
      color: #007aff;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-pr-pop-top b { color: #60a5fa; }
    .yhn-pr-pop-top span {
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 500;
    }
    .yhn-pr-pop-sub {
      margin-top: 2px;
      font-size: 11px;
      color: var(--yhn-text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .yhn-pr-track {
      position: relative;
      width: 16px;
      height: 132px;
      display: flex;
      justify-content: center;
      cursor: pointer;
      touch-action: none;
    }
    .yhn-pr-track::before {
      content: "";
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 4px;
      transform: translateX(-50%);
      border-radius: 999px;
      background: var(--yhn-border);
    }
    .yhn-pr-fill {
      position: absolute;
      top: 0;
      left: 50%;
      width: 4px;
      height: 0;
      transform: translateX(-50%);
      border-radius: 999px;
      background: var(--yhn-primary);
      z-index: 1;
    }
    .yhn-pr-thumb {
      position: absolute;
      top: 0;
      left: 50%;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: var(--yhn-primary);
      border: 2px solid var(--yhn-card);
      box-shadow: 0 0 0 1px var(--yhn-primary);
      z-index: 2;
    }
    .yhn-pr-count,
    .yhn-pr-floor {
      font-size: 11px;
      line-height: 1.2;
      color: var(--yhn-text-sub);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .yhn-pr-count[data-toggle-jump-pop] {
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 5px;
      transition: background 0.15s, color 0.15s;
    }
    .yhn-pr-count[data-toggle-jump-pop]:hover {
      background: var(--yhn-card-alt);
      color: var(--yhn-primary);
    }
    .yhn-jump-pop {
      position: absolute;
      right: calc(100% + 10px);
      top: 0;
      width: 176px;
      padding: 10px;
      border-radius: 12px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22);
      display: none;
      flex-direction: column;
      gap: 8px;
      z-index: 40;
    }
    .yhn-jump-pop.is-open { display: flex; }
    .yhn-jump-pop-row { display: flex; align-items: center; gap: 6px; }
    .yhn-jump-pop .yhn-jump-input {
      flex: 1; min-width: 0; height: 30px; padding: 0 9px;
      border-radius: 7px; border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt); color: var(--yhn-text);
      font-size: 12px; outline: none; font-variant-numeric: tabular-nums;
    }
    .yhn-jump-pop .yhn-jump-input:focus { border-color: var(--yhn-primary); }
    .yhn-jump-go {
      height: 30px; padding: 0 10px; border-radius: 7px; border: none;
      background: var(--yhn-primary); color: #fff; font-size: 12px; font-weight: 600;
      cursor: pointer; white-space: nowrap;
    }
    .yhn-jump-go:hover { filter: brightness(1.08); }
    .yhn-jump-quick {
      width: 100%; height: 28px; border-radius: 7px;
      border: 1px solid var(--yhn-border); background: var(--yhn-card-alt);
      color: var(--yhn-text-sub); font-size: 12px; cursor: pointer;
      transition: border-color 0.15s, color 0.15s;
    }
    .yhn-jump-quick:hover { border-color: var(--yhn-primary); color: var(--yhn-primary); }
    #yh-next-app.yhn-dark .yhn-jump-pop {
      background: #1b1b1e;
      border-color: rgba(255, 255, 255, 0.1);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.52);
    }
    #yh-next-app.yhn-dark .yhn-progress-rail {
      background: var(--yhn-card);
      border-color: var(--yhn-border);
    }
    #yh-next-app.yhn-dark .yhn-pr-track::before { background: var(--yhn-border); }
    #yh-next-app.yhn-dark .yhn-pr-thumb { border-color: var(--yhn-card); }

    /* 手机端顶部零遮挡阅读进度线 + 底部快捷跳楼滑块 */
    .yhn-mb-progress-line, .yhn-mb-progress-pill { display: none; }
    .yhn-mb-progress-fill {
      height: 100%;
      width: 0%;
      background: var(--yhn-primary);
      transition: width 0.08s linear;
    }
    .yhn-mb-scrubber-mask {
      position: fixed;
      inset: 0;
      z-index: 100055;
      background: rgba(15, 23, 42, 0.42);
      backdrop-filter: blur(4px);
      display: none;
      align-items: flex-end;
      justify-content: center;
      padding: 12px;
    }
    .yhn-mb-scrubber {
      width: min(440px, 100%);
      background: var(--yhn-card);
      color: var(--yhn-text);
      border: 1px solid var(--yhn-border);
      border-radius: 16px;
      padding: 14px 16px calc(14px + env(safe-area-inset-bottom, 0px));
      box-shadow: var(--yhn-shadow);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .yhn-mb-scrubber-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .yhn-mb-scrubber-title { font-weight: 700; }
    .yhn-mb-scrubber-info {
      margin-left: auto;
      margin-right: 6px;
      font-size: 12px;
      color: var(--yhn-text-sub);
      font-variant-numeric: tabular-nums;
    }
    .yhn-mb-scrubber-range {
      width: 100%;
      height: 28px;
      accent-color: var(--yhn-primary);
      cursor: pointer;
    }
    .yhn-mb-scrubber-foot {
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
    .yhn-mb-scrubber-foot .yhn-btn { flex: 1; }

    .yhn-preview-modal {
      position: fixed; inset: 0; z-index: 100080;
      background: rgba(0, 0, 0, 0.88);
      display: none; align-items: center; justify-content: center;
      user-select: none;
      touch-action: pan-x pan-y;
      overscroll-behavior: contain;
    }
    .yhn-preview-stage {
      width: 100%; height: 100%;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden; box-sizing: border-box;
      padding: 48px 16px 72px;
      touch-action: pan-y;
    }
    .yhn-preview-stage.is-scrollable {
      display: block;
      overflow: auto;
      -webkit-overflow-scrolling: touch;
      text-align: center;
      touch-action: pan-x pan-y;
    }
    .yhn-preview-stage.is-scrollable .yhn-preview-img {
      display: inline-block;
      vertical-align: top;
      margin: 0 auto;
    }
    .yhn-preview-img {
      max-width: 90vw; max-height: 84vh;
      border-radius: 6px;
      user-select: none; -webkit-user-drag: none;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    .yhn-preview-toolbar {
      position: fixed; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); left: 0; right: 0; margin: 0 auto; width: max-content; z-index: 100065;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 10px; border-radius: 999px;
      background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(8px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #fff; font-size: 13px; user-select: none;
    }
    .yhn-pv-btn {
      background: rgba(255, 255, 255, 0.12); color: #fff; border: none;
      border-radius: 999px; padding: 3px 10px; font-size: 13px; cursor: pointer;
      line-height: 1.4;
    }
    .yhn-pv-btn:hover { background: rgba(255, 255, 255, 0.24); }
    .yhn-pv-scale { min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; cursor: pointer; }
    .yhn-pv-counter { padding-left: 6px; border-left: 1px solid rgba(255, 255, 255, 0.2); font-size: 12px; opacity: 0.9; }
    .yhn-preview-close { position: fixed; top: 20px; right: 26px; color: #fff; font-size: 28px; cursor: pointer; opacity: 0.85; z-index: 100066; }
    .yhn-preview-close:hover { opacity: 1; }
    .yhn-preview-nav {
      position: fixed; top: 50%; transform: translateY(-50%); width: 46px; height: 64px;
      border-radius: 10px; background: rgba(255, 255, 255, 0.14); color: #fff;
      font-size: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer;
      transition: background 0.15s; z-index: 100066;
    }
    .yhn-preview-nav:hover { background: rgba(255, 255, 255, 0.28); }
    .yhn-preview-nav.prev { left: 20px; }
    .yhn-preview-nav.next { right: 20px; }

    .yhn-unavailable-card {
      padding: 44px 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .yhn-unavailable-icon {
      width: 56px; height: 56px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 26px;
      background: rgba(239, 68, 68, 0.10);
      color: #dc2626;
    }
    #yh-next-app.yhn-dark .yhn-unavailable-icon {
      background: rgba(239, 68, 68, 0.16);
      color: #f87171;
    }
    .yhn-unavailable-title { font-size: 18px; font-weight: 700; color: var(--yhn-text); }
    .yhn-unavailable-msg { font-size: 14px; color: var(--yhn-text-sub); max-width: 440px; line-height: 1.6; }
    .yhn-unavailable-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 8px; }
    .yhn-unavailable-actions a.yhn-btn { text-decoration: none; display: inline-flex; align-items: center; }

    .yhn-modal-mask {
      position: fixed; inset: 0; z-index: 100040;
      background: rgba(15, 23, 42, 0.42);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      display: none; align-items: center; justify-content: center; padding: 16px;
      overscroll-behavior: contain;
      animation: yhn-fade-in 0.14s ease-out;
    }
    .yhn-setting-box, .yhn-inbox-box {
      width: min(640px, 95vw); max-height: 82vh; background: var(--yhn-card); color: var(--yhn-text);
      border-radius: 12px; box-shadow: var(--yhn-shadow); border: 1px solid var(--yhn-border);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .yhn-setting-head {
      padding: 14px 18px; border-bottom: 1px solid var(--yhn-border);
      display: flex; align-items: center; justify-content: space-between; font-size: 16px; font-weight: 700;
    }
    .yhn-close-x { cursor: pointer; font-size: 18px; color: var(--yhn-text-sub); }
    .yhn-close-x:hover { color: var(--yhn-text); }
    .yhn-setting-body { display: flex; flex: 1; min-height: 350px; overflow: hidden; }
    .yhn-setting-tabs {
      width: 105px; border-right: 1px solid var(--yhn-border); padding: 10px 8px;
      display: flex; flex-direction: column; gap: 6px; background: var(--yhn-card-alt);
    }
    .yhn-tab { padding: 8px 12px; border-radius: 6px; cursor: pointer; font-size: 14px; }
    .yhn-tab.active { background: rgba(51, 112, 255, 0.14); color: var(--yhn-primary); font-weight: 600; }
    .yhn-setting-content { flex: 1; padding: 12px 18px; overflow-y: auto; }
    .yhn-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--yhn-border); }
    .yhn-row > div:first-child { min-width: 0; flex: 1; }
    .yhn-row-desc { font-size: 12px; color: var(--yhn-text-sub); margin-top: 2px; }
    .yhn-radio-group { display: inline-flex; border: 1px solid var(--yhn-border); border-radius: 6px; overflow: hidden; flex-shrink: 0; white-space: nowrap; }
    .yhn-radio-group span { padding: 4px 10px; font-size: 13px; cursor: pointer; border-left: 1px solid var(--yhn-border); white-space: nowrap; flex-shrink: 0; }
    .yhn-radio-group span:first-child { border-left: none; }
    .yhn-radio-group span.active { background: var(--yhn-primary); color: #fff; }

    .yhn-switch {
      width: 42px; height: 22px; border-radius: 20px; background: #cbd5e1;
      position: relative; cursor: pointer; transition: background 0.2s; flex-shrink: 0;
    }
    .yhn-switch::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px;
      border-radius: 50%; background: #fff; transition: transform 0.2s;
    }
    .yhn-switch.active { background: var(--yhn-primary); }
    .yhn-switch.active::after { transform: translateX(20px); }

    .yhn-btn {
      display: inline-flex; align-items: center; justify-content: center; border: none; border-radius: 6px;
      padding: 7px 14px; font-size: 13px; cursor: pointer; background: var(--yhn-primary); color: #fff;
    }
    .yhn-btn.small { padding: 5px 12px; font-size: 12px; }
    .yhn-btn.link { background: transparent; color: var(--yhn-text-sub); }
    .yhn-btn:disabled { opacity: 0.55; cursor: not-allowed; }

    .yhn-input {
      height: 30px; padding: 0 8px; border: 1px solid var(--yhn-border); border-radius: 6px;
      background: var(--yhn-card-alt); color: var(--yhn-text); font-size: 13px; box-sizing: border-box;
    }
    .yhn-input.small { width: 70px; text-align: center; }
    .yhn-input.full { width: 100%; margin: 10px 0; }

    .yhn-loading {
      width: 22px; height: 22px; border: 2px solid var(--yhn-border); border-top-color: var(--yhn-primary);
      border-radius: 50%; animation: yhn-spin 0.8s linear infinite;
    }
    .yhn-loading.large { width: 32px; height: 32px; border-width: 3px; }
    @keyframes yhn-spin { to { transform: rotate(360deg); } }

    .yhn-center-pad { display: flex; justify-content: center; padding: 36px; }
    .yhn-empty { text-align: center; padding: 32px; color: var(--yhn-text-sub); }
    .yhn-load-more-bar { padding: 14px; text-align: center; border-top: 1px solid var(--yhn-border); }
    .yhn-link-btn { color: var(--yhn-primary); cursor: pointer; font-size: 13px; }

    .yhn-confirm-card {
      width: min(360px, 90vw); background: var(--yhn-card); color: var(--yhn-text);
      border-radius: 10px; padding: 18px 20px; box-shadow: var(--yhn-shadow);
    }
    .yhn-confirm-card h3 { margin: 0 0 10px; font-size: 16px; }
    .yhn-confirm-btns { display: flex; justify-content: flex-end; gap: 10px; margin-top: 14px; }

    @keyframes yhnInboxSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes yhnInboxPush {
      from { opacity: 0; transform: translateX(16px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @keyframes yhnInboxPop {
      from { opacity: 0; transform: translateX(-14px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @keyframes yhnInboxShimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .yhn-inbox-anim-push { animation: yhnInboxPush 0.22s cubic-bezier(0.22, 1, 0.36, 1); }
    .yhn-inbox-anim-pop { animation: yhnInboxPop 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
    .yhn-modal-mask:has(.yhn-inbox-sheet) {
      transition: background 0.22s ease;
    }
    .yhn-inbox-box.yhn-inbox-sheet {
      width: min(520px, 94vw);
      height: min(650px, 82dvh);
      max-height: min(760px, 86dvh);
      border-radius: 20px;
      background: var(--yhn-card);
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: 0 28px 68px rgba(15, 23, 42, 0.22), 0 2px 8px rgba(15, 23, 42, 0.06);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      opacity: 0;
      transform: translateY(12px) scale(0.985);
      transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-modal-mask.is-open .yhn-inbox-box.yhn-inbox-sheet {
      opacity: 1;
      transform: none;
    }
    #yh-next-app.yhn-dark .yhn-inbox-box.yhn-inbox-sheet {
      background: #1c1c1e;
      border-color: rgba(255, 255, 255, 0.11);
      box-shadow: 0 28px 68px rgba(0, 0, 0, 0.65);
    }
    .yhn-inbox-handle { display: none; }
    .yhn-inbox-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 14px;
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-inbox-brand {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding-left: 2px;
    }
    .yhn-inbox-brand-title {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 0;
      color: var(--yhn-text);
    }
    .yhn-inbox-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2.5px;
      border-radius: 10px;
      background: rgba(118, 118, 128, 0.12);
    }
    .yhn-inbox-seg-4 .yhn-inbox-seg-btn { padding: 4px 10px; font-size: 13px; }
    .yhn-inbox-seg-3 .yhn-inbox-seg-btn { padding: 4px 11px; font-size: 12px; }
    .yhn-ic-detail-bar {
      display: flex;
      justify-content: center;
      padding: 7px 14px;
      border-bottom: 1px solid var(--yhn-border);
      background: rgba(118, 118, 128, 0.03);
      flex-shrink: 0;
    }
    .yhn-inbox-admin-tag {
      display: inline-flex;
      align-items: center;
      font-size: 10px;
      font-weight: 600;
      padding: 0.5px 6px;
      border-radius: 999px;
      margin-left: 5px;
      vertical-align: 1px;
      color: #7c3aed;
      background: rgba(124, 58, 237, 0.12);
    }
    #yh-next-app.yhn-dark .yhn-inbox-admin-tag { color: #c4b5fd; background: rgba(139, 92, 246, 0.24); }
    @media (max-width: 400px) {
      .yhn-inbox-seg-4 .yhn-inbox-seg-btn { padding: 4px 8px; font-size: 12px; }
    }
    #yh-next-app.yhn-dark .yhn-inbox-seg { background: rgba(118, 118, 128, 0.24); }
    .yhn-inbox-seg-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: none;
      background: transparent;
      color: var(--yhn-text-sub);
      font-size: 14px;
      font-weight: 500;
      padding: 5px 12px;
      border-radius: 8px;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
    }
    .yhn-inbox-seg-btn.is-active {
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12), 0 1px 1px rgba(15, 23, 42, 0.04);
    }
    #yh-next-app.yhn-dark .yhn-inbox-seg-btn.is-active {
      background: rgba(99, 99, 102, 0.55);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }
    .yhn-inbox-cnt {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 17px;
      height: 17px;
      padding: 0 5px;
      border-radius: 999px;
      background: #ff3b30;
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .yhn-inbox-head-acts { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .yhn-inbox-icon-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: none;
      background: rgba(118, 118, 128, 0.10);
      color: var(--yhn-text-sub);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease, transform 0.12s ease;
    }
    .yhn-inbox-icon-btn:hover { background: rgba(0, 122, 255, 0.12); color: #007aff; }
    .yhn-inbox-icon-btn:active { transform: scale(0.92); }
    .yhn-inbox-icon-btn.is-on { background: rgba(0, 122, 255, 0.14); color: #007aff; }
    .yhn-inbox-icon-btn.is-spin svg { animation: yhnInboxSpin 0.75s linear infinite; }
    .yhn-inbox-icon-btn.is-danger-ghost:hover { background: rgba(255, 59, 48, 0.12); color: #ff3b30; }
    #yh-next-app.yhn-dark .yhn-inbox-icon-btn { background: rgba(255, 255, 255, 0.09); }
    #yh-next-app.yhn-dark .yhn-inbox-icon-btn:hover,
    #yh-next-app.yhn-dark .yhn-inbox-icon-btn.is-on { background: rgba(10, 132, 255, 0.22); color: #60a5fa; }
    .yhn-inbox-search-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-inbox-search-field {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 10px;
      border-radius: 10px;
      background: rgba(118, 118, 128, 0.12);
      transition: box-shadow 0.15s ease, background 0.15s ease;
    }
    .yhn-inbox-search-field:focus-within {
      background: rgba(118, 118, 128, 0.08);
      box-shadow: 0 0 0 2px rgba(0, 122, 255, 0.28);
    }
    #yh-next-app.yhn-dark .yhn-inbox-search-field { background: rgba(118, 118, 128, 0.24); }
    .yhn-inbox-search-ico {
      display: inline-flex;
      color: var(--yhn-text-muted);
      flex-shrink: 0;
    }
    .yhn-inbox-search-input {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: none;
      background: transparent;
      color: var(--yhn-text);
      font-size: 14px;
      outline: none;
    }
    .yhn-inbox-search-clear {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: none;
      background: rgba(118, 118, 128, 0.28);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }
    .yhn-inbox-search-clear svg { width: 10px; height: 10px; }
    .yhn-inbox-search-go {
      border: none;
      background: transparent;
      color: #007aff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 6px;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-inbox-search-go { color: #0a84ff; }
    .yhn-inbox-subbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 14px;
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-inbox-manage-tip {
      padding: 6px 14px;
      font-size: 12px;
      color: var(--yhn-text-muted);
      background: rgba(0, 122, 255, 0.05);
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-inbox-manage-tip { background: rgba(10, 132, 255, 0.10); }
    .yhn-inbox-filters { display: flex; align-items: center; gap: 6px; }
    .yhn-inbox-sublabel { font-size: 13px; color: var(--yhn-text-muted); font-weight: 500; }
    .yhn-inbox-subacts { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
    .yhn-inbox-text-btn {
      border: none;
      background: transparent;
      color: #007aff;
      font-size: 13px;
      font-weight: 500;
      padding: 2px 4px;
      border-radius: 6px;
      cursor: pointer;
      transition: opacity 0.14s ease, background 0.14s ease;
    }
    .yhn-inbox-text-btn:hover { background: rgba(0, 122, 255, 0.08); }
    .yhn-inbox-text-btn.is-done { font-weight: 600; }
    .yhn-inbox-text-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    #yh-next-app.yhn-dark .yhn-inbox-text-btn { color: #0a84ff; }
    .yhn-inbox-ext-link {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--yhn-text-muted);
      text-decoration: none;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .yhn-inbox-ext-link:hover { background: rgba(0, 122, 255, 0.10); color: #007aff; }
    .yhn-inbox-pill {
      border: none;
      background: rgba(118, 118, 128, 0.10);
      color: var(--yhn-text-sub);
      font-size: 13px;
      font-weight: 500;
      padding: 4px 12px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease, transform 0.12s ease;
    }
    .yhn-inbox-pill:active { transform: scale(0.95); }
    #yh-next-app.yhn-dark .yhn-inbox-pill { background: rgba(255, 255, 255, 0.08); }
    .yhn-inbox-pill.is-active { background: #007aff; color: #fff; font-weight: 600; }
    #yh-next-app.yhn-dark .yhn-inbox-pill.is-active { background: #0a84ff; }
    .yhn-inbox-body { overflow-y: auto; flex: 1; min-height: 0; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; }
    /* 骨架屏 */
    .yhn-inbox-skel-list { padding: 6px 0; }
    .yhn-inbox-skel-row { display: flex; align-items: center; gap: 12px; padding: 12px 16px 12px 26px; }
    .yhn-skel-ava, .yhn-skel-line, .yhn-skel-bbl {
      background: linear-gradient(90deg, rgba(118, 118, 128, 0.09) 25%, rgba(118, 118, 128, 0.18) 50%, rgba(118, 118, 128, 0.09) 75%);
      background-size: 200% 100%;
      animation: yhnInboxShimmer 1.3s ease-in-out infinite;
    }
    #yh-next-app.yhn-dark .yhn-skel-ava,
    #yh-next-app.yhn-dark .yhn-skel-line,
    #yh-next-app.yhn-dark .yhn-skel-bbl {
      background: linear-gradient(90deg, rgba(255, 255, 255, 0.06) 25%, rgba(255, 255, 255, 0.13) 50%, rgba(255, 255, 255, 0.06) 75%);
      background-size: 200% 100%;
    }
    .yhn-skel-ava { width: 42px; height: 42px; border-radius: 50%; flex-shrink: 0; }
    .yhn-skel-col { flex: 1; display: flex; flex-direction: column; gap: 8px; }
    .yhn-skel-line { height: 12px; border-radius: 6px; }
    .yhn-skel-line.is-sub { height: 10px; opacity: 0.75; }
    .yhn-inbox-skel-chat { padding: 20px 16px; display: flex; flex-direction: column; gap: 14px; }
    .yhn-skel-bbl { height: 38px; border-radius: 18px; }
    .yhn-skel-bbl.is-in { align-self: flex-start; border-bottom-left-radius: 5px; }
    .yhn-skel-bbl.is-out { align-self: flex-end; border-bottom-right-radius: 5px; }
    /* 列表行（iOS Messages 风格：左侧未读蓝点槽 + 渐变头像 + 缩进分割线 + 双行预览） */
    .yhn-inbox-row {
      position: relative;
      width: 100%;
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 11px 14px 11px 8px;
      border: none;
      background: transparent;
      text-align: left;
      color: var(--yhn-text);
      cursor: pointer;
      touch-action: pan-y;
      transition: background 0.14s ease;
    }
    .yhn-inbox-row::after {
      content: '';
      position: absolute;
      left: 72px;
      right: 0;
      bottom: 0;
      height: 1px;
      background: var(--yhn-border);
      pointer-events: none;
    }
    .yhn-inbox-row:last-child::after { display: none; }
    .yhn-inbox-row:hover { background: rgba(118, 118, 128, 0.07); }
    .yhn-inbox-row:active { background: rgba(118, 118, 128, 0.12); }
    .yhn-inbox-row.is-selected { background: rgba(0, 122, 255, 0.08); }
    #yh-next-app.yhn-dark .yhn-inbox-row:hover { background: rgba(255, 255, 255, 0.05); }
    #yh-next-app.yhn-dark .yhn-inbox-row.is-selected { background: rgba(10, 132, 255, 0.14); }
    .yhn-inbox-lead-slot {
      width: 22px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .yhn-inbox-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #007aff;
      box-shadow: 0 0 0 2px rgba(0, 122, 255, 0.14);
    }
    #yh-next-app.yhn-dark .yhn-inbox-dot { background: #0a84ff; }
    .yhn-inbox-chk {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 1.5px solid var(--yhn-text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      flex-shrink: 0;
      transition: background 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
    }
    .yhn-inbox-chk.is-checked { background: #007aff; border-color: #007aff; transform: scale(1.04); }
    .yhn-inbox-ava-wrap {
      position: relative;
      display: inline-flex;
      flex-shrink: 0;
    }
    .yhn-inbox-ava-sub {
      position: absolute;
      right: -2px;
      bottom: -2px;
      width: 17px;
      height: 17px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 2px solid var(--yhn-card);
      box-sizing: border-box;
    }
    .yhn-inbox-ava-sub.is-sent { background: #34c759; color: #fff; }
    .yhn-inbox-ava-sub.is-sys { background: #007aff; color: #fff; }
    .yhn-inbox-ava-sub.is-sys svg { width: 9px; height: 9px; }
    #yh-next-app.yhn-dark .yhn-inbox-ava-sub { border-color: #1c1c1e; }
    .yhn-inbox-row-tag {
      display: inline-flex;
      align-items: center;
      font-size: 11px;
      font-weight: 600;
      padding: 0.5px 6px;
      border-radius: 999px;
      margin-left: 5px;
      vertical-align: 1px;
      color: #007aff;
      background: rgba(0, 122, 255, 0.11);
    }
    .yhn-inbox-row-tag.is-warm { color: #d97706; background: rgba(255, 149, 0, 0.14); }
    .yhn-inbox-row-tag.is-ok { color: #16a34a; background: rgba(52, 199, 89, 0.14); }
    .yhn-inbox-row-tag.is-alert { color: #ff3b30; background: rgba(255, 59, 48, 0.13); }
    #yh-next-app.yhn-dark .yhn-inbox-row-tag { color: #60a5fa; background: rgba(10, 132, 255, 0.22); }
    #yh-next-app.yhn-dark .yhn-inbox-row-tag.is-warm { color: #fbbf24; background: rgba(255, 159, 10, 0.22); }
    #yh-next-app.yhn-dark .yhn-inbox-row-tag.is-ok { color: #4ade80; background: rgba(48, 209, 88, 0.22); }
    .yhn-inbox-me-prefix {
      color: var(--yhn-text-muted);
      font-weight: 500;
      margin-right: 1px;
    }
    /* 弹框内写新信（Apple Messages Compose View） */
    .yhn-ic-compose-form {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
    .yhn-ic-compose-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-ic-compose-lbl {
      font-size: 14px;
      font-weight: 500;
      color: var(--yhn-text-muted);
      flex-shrink: 0;
    }
    .yhn-ic-compose-to {
      flex: 1;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--yhn-text);
      font-size: 14px;
      outline: none;
    }
    .yhn-ic-compose-chips {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      border-bottom: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-ic-compose-chips-lbl {
      font-size: 12px;
      color: var(--yhn-text-muted);
      flex-shrink: 0;
    }
    .yhn-ic-compose-chips-list {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      flex: 1;
      min-width: 0;
    }
    .yhn-ic-compose-chips-list::-webkit-scrollbar { display: none; }
    .yhn-ic-partner-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px 3px 4px;
      border-radius: 999px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .yhn-ic-partner-chip:hover { border-color: rgba(0, 122, 255, 0.4); }
    .yhn-ic-partner-chip.is-active {
      background: rgba(0, 122, 255, 0.12);
      border-color: #007aff;
      color: #007aff;
    }
    #yh-next-app.yhn-dark .yhn-ic-partner-chip.is-active { background: rgba(10, 132, 255, 0.22); color: #60a5fa; }
    .yhn-ic-chip-ava {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      color: #fff;
      font-size: 10px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .yhn-ic-compose-body-wrap {
      flex: 1;
      min-height: 0;
      display: flex;
      padding: 12px 16px;
    }
    .yhn-ic-compose-body {
      width: 100%;
      height: 100%;
      border: none;
      background: transparent;
      color: var(--yhn-text);
      font-size: 15px;
      line-height: 1.6;
      resize: none;
      outline: none;
      font-family: inherit;
    }
    .yhn-ic-compose-foot { background: rgba(118, 118, 128, 0.03); }
    .yhn-ic-compose-cnt { font-size: 12px; color: var(--yhn-text-muted); }
    .yhn-ic-compose-submit {
      border: none;
      background: #007aff;
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      padding: 7px 18px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.14s ease, opacity 0.14s ease, transform 0.12s ease;
    }
    .yhn-ic-compose-submit:hover:not(:disabled) { background: #0066d6; }
    .yhn-ic-compose-submit:active:not(:disabled) { transform: scale(0.96); }
    .yhn-ic-compose-submit:disabled { opacity: 0.4; cursor: not-allowed; }
    @media (max-width: 640px) {
      .yhn-ic-compose-to, .yhn-ic-compose-body { font-size: 16px; }
    }
    .yhn-inbox-avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 16px;
      font-weight: 600;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
    }
    .yhn-inbox-avatar.is-sys {
      background: linear-gradient(180deg, rgba(0, 122, 255, 0.16), rgba(0, 122, 255, 0.10));
      color: #007aff;
      box-shadow: none;
    }
    #yh-next-app.yhn-dark .yhn-inbox-avatar.is-sys {
      background: rgba(10, 132, 255, 0.22);
      color: #60a5fa;
    }
    .yhn-inbox-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .yhn-inbox-row-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .yhn-inbox-from { font-size: 14px; font-weight: 600; color: var(--yhn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-inbox-uid { font-size: 12px; font-weight: 400; color: var(--yhn-text-muted); margin-left: 4px; }
    .yhn-inbox-msgcnt {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 16px;
      font-size: 11px;
      font-weight: 600;
      color: #007aff;
      background: rgba(0, 122, 255, 0.11);
      padding: 0 5px;
      border-radius: 999px;
      margin-left: 5px;
      vertical-align: 1px;
    }
    #yh-next-app.yhn-dark .yhn-inbox-msgcnt { color: #60a5fa; background: rgba(10, 132, 255, 0.2); }
    .yhn-inbox-time-wrap {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      color: var(--yhn-text-muted);
      flex-shrink: 0;
    }
    .yhn-inbox-time-wrap svg { opacity: 0.45; }
    .yhn-inbox-time { font-size: 12px; color: var(--yhn-text-muted); font-variant-numeric: tabular-nums; }
    .yhn-inbox-preview { display: block; font-size: 13px; line-height: 1.42; color: var(--yhn-text-sub); min-width: 0; }
    .yhn-inbox-row.is-unread .yhn-inbox-preview { color: var(--yhn-text); font-weight: 450; }
    .yhn-inbox-text {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }
    .yhn-inbox-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 64px 24px;
      text-align: center;
      gap: 8px;
    }
    .yhn-inbox-empty-ico { color: var(--yhn-text-muted); opacity: 0.45; margin-bottom: 4px; }
    .yhn-inbox-empty-title { font-size: 15px; font-weight: 600; color: var(--yhn-text); }
    .yhn-inbox-empty-sub { font-size: 13px; color: var(--yhn-text-muted); max-width: 240px; line-height: 1.5; }
    /* 详情页顶栏（iOS Messages 居中身份胶囊） */
    .yhn-inbox-back {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      border: none;
      background: transparent;
      color: #007aff;
      font-size: 14px;
      font-weight: 500;
      padding: 4px 6px 4px 2px;
      border-radius: 8px;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.14s ease;
    }
    .yhn-inbox-back:hover { background: rgba(0, 122, 255, 0.08); }
    #yh-next-app.yhn-dark .yhn-inbox-back { color: #0a84ff; }
    .yhn-inbox-title-wrap { flex: 1; min-width: 0; display: flex; justify-content: center; }
    .yhn-inbox-identity {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: 100%;
      padding: 2px 8px 2px 3px;
      border-radius: 999px;
      text-decoration: none;
      color: var(--yhn-text);
      transition: background 0.14s ease;
    }
    .yhn-inbox-identity.is-link:hover { background: rgba(118, 118, 128, 0.10); }
    .yhn-inbox-head-ava {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 12px;
      font-weight: 600;
    }
    .yhn-inbox-head-ava.is-sys { background: rgba(0, 122, 255, 0.14); color: #007aff; }
    #yh-next-app.yhn-dark .yhn-inbox-head-ava.is-sys { background: rgba(10, 132, 255, 0.22); color: #60a5fa; }
    .yhn-inbox-identity-txt {
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.15;
    }
    .yhn-inbox-title { font-size: 14px; font-weight: 600; color: var(--yhn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-inbox-uid-sub { font-size: 11px; color: var(--yhn-text-muted); margin-top: 1px; }
    /* 聊天流与 iMessage 气泡 */
    .yhn-inbox-chat { padding: 14px 16px 18px; display: flex; flex-direction: column; gap: 0; }
    .yhn-ic-date { text-align: center; margin: 14px 0 6px; }
    .yhn-ic-date span { font-size: 11px; font-weight: 500; color: var(--yhn-text-muted); background: rgba(118, 118, 128, 0.10); padding: 2px 10px; border-radius: 999px; }
    #yh-next-app.yhn-dark .yhn-ic-date span { background: rgba(255, 255, 255, 0.08); }
    @keyframes yhnInboxAnchorPulse {
      0% { box-shadow: 0 0 0 0 rgba(0, 122, 255, 0.42); }
      60% { box-shadow: 0 0 0 6px rgba(0, 122, 255, 0.14); }
      100% { box-shadow: 0 0 0 0 rgba(0, 122, 255, 0); }
    }
    .yhn-ic-msg.yhn-ic-anchor-pulse .yhn-ic-bubble,
    .yhn-ic-notice.yhn-ic-anchor-pulse {
      animation: yhnInboxAnchorPulse 1.2s ease-out;
    }
    .yhn-ic-msg { display: flex; flex-direction: column; max-width: 80%; gap: 3px; margin-top: 10px; }
    .yhn-ic-msg:not(.is-run-start) { margin-top: 3px; }
    .yhn-ic-msg.is-in { align-self: flex-start; align-items: flex-start; }
    .yhn-ic-msg.is-out { align-self: flex-end; align-items: flex-end; }
    .yhn-ic-bubble {
      padding: 9px 14px;
      border-radius: 18px;
      font-size: var(--yhn-fs-comment, 15px);
      line-height: 1.68;
      letter-spacing: 0;
      word-break: break-word;
      background: #e9e9eb;
      color: var(--yhn-text-body, var(--yhn-text));
      cursor: pointer;
      transition: filter 0.12s ease, transform 0.12s ease;
    }
    .yhn-ic-bubble:active { transform: scale(0.985); }
    #yh-next-app.yhn-dark .yhn-ic-bubble { background: #2c2c2e; color: var(--yhn-text-body, #f5f5f7); }
    .yhn-ic-msg.is-in .yhn-ic-bubble { border-bottom-left-radius: 5px; }
    .yhn-ic-msg.is-in:not(.is-run-start) .yhn-ic-bubble { border-top-left-radius: 6px; }
    .yhn-ic-msg.is-out .yhn-ic-bubble { background: #007aff; color: #fff; border-bottom-right-radius: 5px; }
    #yh-next-app.yhn-dark .yhn-ic-msg.is-out .yhn-ic-bubble { background: #0a84ff; }
    .yhn-ic-msg.is-out:not(.is-run-start) .yhn-ic-bubble { border-top-right-radius: 6px; }
    .yhn-ic-msg.is-out .yhn-ic-bubble a { color: #fff; text-decoration: underline; }
    .yhn-ic-msg.is-sys-note { align-self: center; align-items: center; max-width: 92%; }
    .yhn-ic-msg.is-sys-note .yhn-ic-bubble { background: rgba(118, 118, 128, 0.10); color: var(--yhn-text-sub); font-size: 13px; border-radius: 12px; }
    #yh-next-app.yhn-dark .yhn-ic-msg.is-sys-note .yhn-ic-bubble { background: rgba(255, 255, 255, 0.08); }
    .yhn-ic-bubble a { color: #007aff; }
    .yhn-ic-bubble img.yhn-ic-inline-img { display: inline-block; width: 22px; height: 22px; vertical-align: -4px; margin: 0 2px; border-radius: 3px; }
    .yhn-ic-bubble img.yhn-ic-pic { display: block; max-width: min(220px, 100%); max-height: 220px; border-radius: 12px; margin: 6px 0; cursor: zoom-in; object-fit: cover; }
    .yhn-ic-meta-row, .yhn-ic-meta-left { display: inline-flex; align-items: center; gap: 6px; min-height: 20px; }
    .yhn-ic-tools {
      display: none;
      align-items: center;
      gap: 2px;
      padding: 2px 4px;
      border-radius: 999px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
    }
    #yh-next-app.yhn-dark .yhn-ic-tools { background: #2c2c2e; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4); }
    .yhn-ic-msg.is-selected .yhn-ic-tools,
    .yhn-ic-notice:hover .yhn-ic-tools { display: inline-flex; }
    @media (hover: hover) {
      .yhn-ic-msg:hover .yhn-ic-tools { display: inline-flex; }
    }
    .yhn-ic-tool-btn {
      border: none;
      background: transparent;
      color: var(--yhn-text-sub);
      font-size: 11px;
      font-weight: 500;
      padding: 2px 7px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.12s ease, color 0.12s ease;
    }
    .yhn-ic-tool-btn:hover { background: rgba(118, 118, 128, 0.12); color: var(--yhn-text); }
    .yhn-ic-tool-btn.is-danger { background: rgba(255, 59, 48, 0.14); color: #ff3b30; font-weight: 600; }
    .yhn-ic-time { font-size: 11px; color: var(--yhn-text-muted); padding: 0 4px; font-variant-numeric: tabular-nums; }
    /* 系统通知卡（Apple Notification Card） */
    .yhn-ic-notice {
      width: 100%;
      margin-top: 10px;
      border-radius: 16px;
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.05);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    #yh-next-app.yhn-dark .yhn-ic-notice {
      background: rgba(44, 44, 46, 0.85);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
    }
    .yhn-ic-notice-top {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 11px 14px 9px;
      border-bottom: 1px solid var(--yhn-border);
      background: rgba(118, 118, 128, 0.03);
      cursor: pointer;
    }
    #yh-next-app.yhn-dark .yhn-ic-notice-top { background: rgba(255, 255, 255, 0.03); }
    .yhn-ic-notice-ava {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 12px;
      font-weight: 600;
    }
    .yhn-ic-notice-ava.is-sys { background: rgba(0, 122, 255, 0.14); color: #007aff; }
    #yh-next-app.yhn-dark .yhn-ic-notice-ava.is-sys { background: rgba(10, 132, 255, 0.22); color: #60a5fa; }
    .yhn-ic-notice-head-col { flex: 1; min-width: 0; }
    .yhn-ic-notice-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 14px; font-weight: 600; color: var(--yhn-text); }
    .yhn-ic-notice-name { color: var(--yhn-text); font-weight: 600; }
    .yhn-ic-notice-pill {
      font-size: 11px;
      font-weight: 500;
      color: #007aff;
      background: rgba(0, 122, 255, 0.10);
      padding: 1.5px 7px;
      border-radius: 999px;
    }
    .yhn-ic-notice-pill.is-warm { color: #d97706; background: rgba(255, 149, 0, 0.14); }
    .yhn-ic-notice-pill.is-ok { color: #16a34a; background: rgba(52, 199, 89, 0.14); }
    .yhn-ic-notice-pill.is-alert { color: #ff3b30; background: rgba(255, 59, 48, 0.13); }
    #yh-next-app.yhn-dark .yhn-ic-notice-pill { color: #60a5fa; background: rgba(10, 132, 255, 0.20); }
    #yh-next-app.yhn-dark .yhn-ic-notice-pill.is-warm { color: #fbbf24; background: rgba(255, 159, 10, 0.20); }
    #yh-next-app.yhn-dark .yhn-ic-notice-pill.is-ok { color: #4ade80; background: rgba(48, 209, 88, 0.20); }
    #yh-next-app.yhn-dark .yhn-ic-notice-pill.is-alert { color: #ff6961; background: rgba(255, 69, 58, 0.20); }
    .yhn-ic-notice-title { font-size: 14px; font-weight: 600; color: var(--yhn-text); }
    .yhn-ic-notice-inner { padding: 11px 14px 12px; display: flex; flex-direction: column; gap: 9px; }
    .yhn-ic-notice-post {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      color: var(--yhn-text-sub);
      padding: 7px 10px;
      border-radius: 10px;
      background: rgba(118, 118, 128, 0.08);
      text-decoration: none;
      line-height: 1.4;
      transition: background 0.14s ease, color 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-ic-notice-post { background: rgba(255, 255, 255, 0.06); }
    .yhn-ic-notice-post.is-link:hover { background: rgba(0, 122, 255, 0.10); color: #007aff; }
    .yhn-ic-post-ico { display: inline-flex; flex-shrink: 0; opacity: 0.7; }
    .yhn-ic-post-txt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .yhn-ic-post-arrow { display: inline-flex; flex-shrink: 0; opacity: 0.45; }
    .yhn-ic-notice-quote {
      font-size: 14px;
      line-height: 1.55;
      color: var(--yhn-text);
      padding: 8px 12px;
      border-radius: 10px;
      border-left: 3px solid #007aff;
      background: rgba(0, 122, 255, 0.05);
      word-break: break-word;
      overflow-wrap: anywhere;
      overflow: hidden;
      cursor: pointer;
    }
    .yhn-ic-notice img.yhn-ic-pic {
      display: block;
      max-width: min(240px, 100%);
      max-height: 220px;
      width: auto;
      height: auto;
      object-fit: cover;
      border-radius: 8px;
      margin-top: 6px;
      cursor: zoom-in;
    }
    .yhn-ic-img-tag {
      display: inline-block;
      font-size: 11.5px;
      line-height: 1.2;
      padding: 2px 6px;
      border-radius: 5px;
      background: rgba(0, 122, 255, 0.10);
      color: #007aff;
      margin-top: 4px;
    }
    #yh-next-app.yhn-dark .yhn-ic-img-tag { background: rgba(10, 132, 255, 0.18); color: #60a5fa; }
    #yh-next-app.yhn-dark .yhn-ic-notice-quote { background: rgba(10, 132, 255, 0.12); border-left-color: #0a84ff; }
    .yhn-ic-notice-lead { font-size: 14px; font-weight: 500; color: var(--yhn-text); line-height: 1.5; }
    .yhn-ic-notice-sub { font-size: 13px; color: var(--yhn-text-sub); line-height: 1.5; }
    .yhn-ic-notice-rows { margin: 0; display: flex; flex-direction: column; gap: 5px; }
    .yhn-ic-notice-row { display: flex; gap: 8px; font-size: 13px; }
    .yhn-ic-notice-row dt { color: var(--yhn-text-muted); flex-shrink: 0; min-width: 48px; }
    .yhn-ic-notice-row dd { margin: 0; color: var(--yhn-text); word-break: break-word; }
    .yhn-ic-notice-body { font-size: 14px; line-height: 1.55; color: var(--yhn-text); word-break: break-word; }
    .yhn-ic-notice-bar {
      display: flex;
      border-top: 1px solid var(--yhn-border);
      background: rgba(118, 118, 128, 0.02);
    }
    #yh-next-app.yhn-dark .yhn-ic-notice-bar { background: rgba(255, 255, 255, 0.02); }
    .yhn-ic-bar-btn {
      flex: 1;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      font-weight: 500;
      color: #007aff !important;
      text-decoration: none;
      transition: background 0.14s ease;
    }
    #yh-next-app.yhn-dark .yhn-ic-bar-btn { color: #0a84ff !important; }
    .yhn-ic-bar-btn + .yhn-ic-bar-btn { border-left: 1px solid var(--yhn-border); }
    .yhn-ic-bar-btn.is-primary { font-weight: 600; }
    .yhn-ic-bar-btn:hover { background: rgba(0, 122, 255, 0.08); }
    .yhn-ic-bar-btn:active { background: rgba(0, 122, 255, 0.15); }
    .yhn-ic-notice-tools-row {
      display: none;
      justify-content: flex-end;
      padding: 6px 12px;
      border-top: 1px solid var(--yhn-border);
      background: rgba(118, 118, 128, 0.04);
    }
    .yhn-ic-notice.is-selected .yhn-ic-notice-tools-row { display: flex; }
    .yhn-ic-notice.is-selected .yhn-ic-tools { display: inline-flex; }
    .yhn-inbox-manage-right { display: flex; align-items: center; gap: 8px; }
    .yhn-inbox-foot-btn.is-danger-text { color: #ff3b30; border-color: rgba(255, 59, 48, 0.3); }
    .yhn-inbox-danger-btn {
      border: none;
      background: #ff3b30;
      color: #fff;
      font-size: 13px;
      font-weight: 600;
      padding: 6px 14px;
      border-radius: 999px;
      cursor: pointer;
      transition: opacity 0.14s ease, transform 0.12s ease;
    }
    .yhn-inbox-danger-btn:active { transform: scale(0.96); }
    .yhn-inbox-danger-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .yhn-inbox-confirm {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      border-top: 1px solid rgba(255, 59, 48, 0.25);
      background: rgba(255, 59, 48, 0.07);
      flex-shrink: 0;
    }
    .yhn-inbox-confirm-txt { font-size: 13px; font-weight: 500; color: #ff3b30; }
    .yhn-inbox-confirm-acts { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .yhn-ic-start { text-align: center; padding: 2px 0 8px; font-size: 12px; color: var(--yhn-text-muted); }
    .yhn-ic-load-more {
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: #007aff;
      font-size: 12px;
      font-weight: 500;
      padding: 5px 14px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.14s ease, transform 0.12s ease;
    }
    .yhn-ic-load-more:hover { background: rgba(0, 122, 255, 0.08); }
    .yhn-ic-load-more:active { transform: scale(0.96); }
    /* iMessage 风格内嵌上箭头胶囊输入栏 */
    .yhn-ic-composer {
      padding: 9px 12px;
      border-top: 1px solid var(--yhn-border);
      background: rgba(255, 255, 255, 0.72);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-ic-composer { background: rgba(28, 28, 30, 0.85); }
    .yhn-ic-composer-pill {
      display: flex;
      align-items: flex-end;
      gap: 6px;
      padding: 4px 4px 4px 14px;
      border-radius: 22px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
      transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
    }
    .yhn-ic-composer-pill:focus-within {
      border-color: rgba(0, 122, 255, 0.65);
      background: var(--yhn-card);
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.12);
    }
    #yh-next-app.yhn-dark .yhn-ic-composer-pill { background: rgba(44, 44, 46, 0.9); }
    #yh-next-app.yhn-dark .yhn-ic-composer-pill:focus-within { border-color: rgba(10, 132, 255, 0.75); box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.18); }
    .yhn-ic-input {
      flex: 1;
      min-width: 0;
      min-height: 28px;
      max-height: 96px;
      padding: 5px 0;
      border: none;
      background: transparent;
      color: var(--yhn-text);
      font-size: 14px;
      line-height: 1.45;
      resize: none;
      outline: none;
      font-family: inherit;
    }
    .yhn-ic-send-btn {
      width: 30px;
      height: 30px;
      border: none;
      border-radius: 50%;
      background: rgba(118, 118, 128, 0.22);
      color: var(--yhn-text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: not-allowed;
      flex-shrink: 0;
      transition: background 0.16s ease, color 0.16s ease, transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-ic-send-btn.is-ready {
      background: #007aff;
      color: #fff;
      cursor: pointer;
    }
    #yh-next-app.yhn-dark .yhn-ic-send-btn.is-ready { background: #0a84ff; }
    .yhn-ic-send-btn.is-ready:hover { background: #0066d6; }
    .yhn-ic-send-btn.is-ready:active { transform: scale(0.9); }
    .yhn-ic-send-spin {
      width: 13px;
      height: 13px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      animation: yhnInboxSpin 0.7s linear infinite;
    }
    @media (max-width: 640px) {
      .yhn-ic-composer { padding-bottom: calc(9px + env(safe-area-inset-bottom, 0px)); }
      .yhn-ic-input { font-size: 16px; }
    }
    .yhn-inbox-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      border-top: 1px solid var(--yhn-border);
      flex-shrink: 0;
    }
    .yhn-inbox-foot-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-size: 13px;
      font-weight: 500;
      padding: 6px 12px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.14s ease, transform 0.12s ease;
    }
    .yhn-inbox-foot-btn:active { transform: scale(0.96); }
    .yhn-inbox-foot-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .yhn-inbox-foot-primary {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 32px;
      padding: 0 15px;
      border-radius: 999px;
      background: #007aff;
      color: #fff !important;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
    }
    .yhn-inbox-page-info { font-size: 13px; font-weight: 500; color: var(--yhn-text-muted); }
    /* 底部导航栏飞鸽未读小红点 */
    .yhn-dock-inbox-item { position: relative; }
    .yhn-dock-badge {
      position: absolute;
      top: 1px;
      right: -2px;
      min-width: 15px;
      height: 15px;
      padding: 0 4px;
      border-radius: 999px;
      background: #ff3b30;
      color: #fff;
      font-size: 10px;
      font-weight: 700;
      line-height: 15px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 1px 3px rgba(255, 59, 48, 0.4);
      pointer-events: none;
    }
    @media (max-width: 640px) {
      #yh-next-app .yhn-modal-mask:has(.yhn-inbox-sheet) { align-items: flex-end; padding: 0 !important; }
      #yh-next-app .yhn-inbox-box.yhn-inbox-sheet {
        width: 100vw !important;
        height: 82dvh;
        max-height: 86dvh;
        border-radius: 22px 22px 0 0;
        border-bottom: none;
        transform: translateY(28px);
      }
      #yh-next-app .yhn-modal-mask.is-open .yhn-inbox-box.yhn-inbox-sheet {
        transform: translateY(0);
      }
      .yhn-inbox-handle {
        display: block;
        width: 38px;
        height: 4.5px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.45);
        margin: 8px auto 0;
        flex-shrink: 0;
      }
      .yhn-inbox-foot { padding-bottom: calc(10px + env(safe-area-inset-bottom, 0px)); }
    }

    .yhn-b64-tip {
      position: fixed; z-index: 100090; max-width: 280px; padding: 8px 12px; border-radius: 8px;
      background: var(--yhn-card); color: var(--yhn-text); border: 1px solid var(--yhn-primary);
      box-shadow: var(--yhn-shadow); cursor: pointer; font-size: 13px; word-break: break-all; display: none;
    }
    .yhn-b64-res { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }

    /* 统一 iOS 18 顶部悬浮毛玻璃 HUD 提示（永不遮挡底部抽屉、工具条与评论框） */
    @keyframes yhnToastTopIn {
      0% { opacity: 0; transform: translateY(-12px) scale(0.95); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes yhnChipPop {
      0% { opacity: 0; transform: scale(0.84); }
      65% { opacity: 1; transform: scale(1.06); }
      100% { opacity: 1; transform: scale(1); }
    }
    .yhn-msgs {
      position: fixed;
      left: 0;
      right: 0;
      top: max(58px, calc(18px + env(safe-area-inset-top, 0px)));
      margin: 0 auto;
      width: max-content;
      max-width: calc(100vw - 32px);
      z-index: 100500;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      pointer-events: none;
    }
    .yhn-msg {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 15px 8px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      border: 0.5px solid rgba(60, 60, 67, 0.12);
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.05);
      color: #1c1c1e;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.35;
      text-align: left;
      word-break: break-word;
      animation: yhnToastTopIn 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    #yh-next-app.yhn-dark .yhn-msg {
      background: rgba(36, 36, 40, 0.92);
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.22);
      color: #f5f5f7;
    }
    .yhn-msg.is-leaving {
      opacity: 0;
      transform: translateY(-8px) scale(0.96);
    }
    .yhn-msg-icon {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      flex-shrink: 0;
      background: #007aff;
    }
    .yhn-msg.success .yhn-msg-icon { background: #34c759; }
    .yhn-msg.warning .yhn-msg-icon { background: #ff9500; }
    .yhn-msg.error .yhn-msg-icon { background: #ff3b30; }
    #yh-next-app.yhn-dark .yhn-msg.info .yhn-msg-icon { background: #0a84ff; }
    #yh-next-app.yhn-dark .yhn-msg.success .yhn-msg-icon { background: #30d158; }
    #yh-next-app.yhn-dark .yhn-msg.warning .yhn-msg-icon { background: #ff9f0a; }
    #yh-next-app.yhn-dark .yhn-msg.error .yhn-msg-icon { background: #ff453a; }
    .yhn-msg-text { min-width: 0; }
    /* 回帖成功奖励毛玻璃胶囊（经验+30 / 妖晶+xx 美化展示） */
    .yhn-reward-toast {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: center;
      gap: 7px;
      padding: 8px 14px 8px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      border: 0.5px solid rgba(60, 60, 67, 0.12);
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.05);
      color: #1c1c1e;
      font-size: 13px;
      line-height: 1.3;
      animation: yhnToastTopIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
      transition: opacity 0.22s ease, transform 0.22s ease;
    }
    .yhn-reward-toast.is-leaving {
      opacity: 0;
      transform: translateY(-8px) scale(0.96);
    }
    #yh-next-app.yhn-dark .yhn-reward-toast {
      background: rgba(36, 36, 40, 0.92);
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.22);
      color: #f5f5f7;
    }
    .yhn-reward-check {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #34c759;
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    #yh-next-app.yhn-dark .yhn-reward-check {
      background: #30d158;
      color: #ffffff;
    }
    .yhn-reward-title {
      font-weight: 600;
      letter-spacing: 0;
    }
    .yhn-reward-floor {
      font-size: 12px;
      font-weight: 500;
      color: rgba(60, 60, 67, 0.62);
      font-variant-numeric: tabular-nums;
    }
    #yh-next-app.yhn-dark .yhn-reward-floor { color: rgba(235, 235, 245, 0.58); }
    .yhn-reward-chips {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .yhn-reward-chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      animation: yhnChipPop 0.34s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;
    }
    .yhn-reward-chip.is-exp {
      background: rgba(0, 122, 255, 0.12);
      color: #007aff;
    }
    .yhn-reward-chip.is-coin {
      background: rgba(245, 158, 11, 0.14);
      color: #b45309;
    }
    #yh-next-app.yhn-dark .yhn-reward-chip.is-exp {
      background: rgba(10, 132, 255, 0.22);
      color: #60a5fa;
    }
    #yh-next-app.yhn-dark .yhn-reward-chip.is-coin {
      background: rgba(251, 191, 36, 0.18);
      color: #fbbf24;
    }
    .yhn-reward-note {
      font-size: 12px;
      color: #475569;
    }
    #yh-next-app.yhn-dark .yhn-reward-note { color: #cbd5e1; }

    .yhn-about ul { padding-left: 18px; margin: 8px 0; }
    .yhn-about li { margin: 6px 0; }
    .yhn-update-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; margin: 10px 0 12px; border-radius: 8px;
      background: var(--yhn-card-alt); border: 1px solid var(--yhn-border); font-size: 13px;
    }
    .yhn-update-banner.has-new {
      background: rgba(37, 99, 235, 0.08); border-color: var(--yhn-primary);
    }
    .yhn-fab.has-update {
      border-color: rgba(239, 68, 68, 0.45);
      color: var(--yhn-text);
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .yhn-fab-update-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 7px;
      border-radius: 999px;
      background: #ef4444;
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.45;
      white-space: nowrap;
    }
    .yhn-fab-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #fff;
      animation: yhn-pulse-dot 1.6s ease-in-out infinite;
    }
    @keyframes yhn-pulse-dot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.75); }
    }

    /* Reddit 专属元素默认隐藏（仅在 Reddit 风格显示，零额外网络请求） */
    .yhn-rd-dot, .yhn-rd-plus { display: none; }

    /* ==================== 风格 2：新版 Reddit (Shreddit) 圆弧支线对话树风格（Apple HIG 协调色板） ==================== */
    #yh-next-app.yhn-style-reddit {
      --yhn-primary: #007aff;
      --yhn-nick: #1d1d1f;
      --yhn-nick-op: #007aff;
      --yhn-date-rd: #86868b;
      --yhn-rd-line: #dde1e6;
    }
    #yh-next-app.yhn-style-reddit.yhn-dark {
      --yhn-bg: #0c0c0e;
      --yhn-card: #161618;
      --yhn-card-alt: #1e1e21;
      --yhn-border: rgba(255, 255, 255, 0.07);
      --yhn-primary: #3b82f6;
      --yhn-nick: #e4e4e7;
      --yhn-nick-op: #60a5fa;
      --yhn-date-rd: #71717a;
      --yhn-rd-line: #2e2e33;
    }
    #yh-next-app.yhn-style-reddit .yhn-box { border-radius: 14px; }
    #yh-next-app.yhn-style-reddit .yhn-comment.yhn-level-0 {
      padding: 16px 22px;
      border-bottom: 1px solid var(--yhn-border);
    }
    #yh-next-app.yhn-style-reddit .yhn-comment.yhn-level-0:hover { background: transparent; }
    #yh-next-app.yhn-style-reddit .yhn-comment.yhn-level-sub {
      position: relative;
      padding: 10px 0 0 0;
    }
    /* 纯本地圆点首字标识（零爬取，还原 Reddit 头像节点与支线衔接感） */
    #yh-next-app.yhn-style-reddit .yhn-rd-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      position: relative;
      z-index: 3;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
      margin-right: 2px;
      user-select: none;
    }
    #yh-next-app.yhn-style-reddit .yhn-author { margin-bottom: 0; }
    #yh-next-app.yhn-style-reddit .yhn-username { font-size: 13px; font-weight: 600; color: var(--yhn-nick); }
    #yh-next-app.yhn-style-reddit .yhn-username.is-op { color: var(--yhn-nick-op); }
    #yh-next-app.yhn-style-reddit .yhn-date { color: var(--yhn-date-rd); font-size: 12px; }
    #yh-next-app.yhn-style-reddit .yhn-date::before { content: "• "; opacity: 0.7; }
    #yh-next-app.yhn-style-reddit .yhn-badge.op {
      background: rgba(0, 122, 255, 0.12); color: #007aff; border-radius: 999px; padding: 1px 7px; font-size: 11px; font-weight: 600;
    }
    #yh-next-app.yhn-style-reddit.yhn-dark .yhn-badge.op {
      background: rgba(59, 130, 246, 0.14); color: #93c5fd;
    }
    #yh-next-app.yhn-style-reddit .yhn-floor {
      background: var(--yhn-floor-bg);
      color: var(--yhn-text-sub);
      border: 1px solid var(--yhn-border);
      font-size: 11px;
      padding: 1px 7px;
    }
    /* 左侧主干竖线：仅当有子回复（.has-children）时绘制，单条无子回复不画线，且不可折叠 */
    #yh-next-app.yhn-style-reddit .yhn-comment-body { margin-top: 0; }
    #yh-next-app.yhn-style-reddit .yhn-expand-line {
      width: 28px;
      flex-shrink: 0;
      position: relative;
      cursor: default;
    }
    #yh-next-app.yhn-style-reddit .yhn-expand-line::after {
      display: none;
    }
    #yh-next-app.yhn-style-reddit .yhn-comment.has-children > .yhn-comment-body > .yhn-expand-line::after {
      display: block;
      content: "";
      position: absolute;
      left: 11px;
      top: -2px;
      bottom: 0;
      width: 2px;
      border-radius: 0;
      background: var(--yhn-rd-trunk, var(--yhn-rd-line));
      z-index: 0;
    }
    #yh-next-app.yhn-style-reddit .yhn-expand-line:hover::after {
      background: var(--yhn-rd-trunk, var(--yhn-rd-line)) !important;
    }
    /* 核心：子回复左侧圆弧 L 形连接线 ╰─，z-index: 2 盖在截断遮罩之上，消除多余竖刺 */
    #yh-next-app.yhn-style-reddit .yhn-children {
      margin-top: 2px;
      padding-left: 0;
      position: relative;
    }
    #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub::before {
      content: "";
      position: absolute;
      box-sizing: border-box;
      left: -17px;
      top: 0;
      width: 17px;
      height: 23px;
      border-left: 2px solid var(--yhn-rd-branch, var(--yhn-rd-line));
      border-bottom: 2px solid var(--yhn-rd-branch, var(--yhn-rd-line));
      border-bottom-left-radius: 12px;
      pointer-events: none;
      z-index: 2;
    }
    /* 最后一个子回复从圆弧起点（top: 10px）开始遮盖父级竖线，彻底消除竖线出头 */
    #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub:last-child::after {
      content: "";
      position: absolute;
      left: -18px;
      top: 10px;
      bottom: -8px;
      width: 4px;
      background: var(--yhn-card);
      pointer-events: none;
      z-index: 1;
    }
    #yh-next-app.yhn-style-reddit .yhn-rd-plus { display: inline; font-weight: 700; }
    #yh-next-app.yhn-style-reddit .yhn-expand-tag {
      background: transparent;
      color: var(--yhn-primary);
      padding: 0 4px;
      font-size: 13px;
    }
    #yh-next-app.yhn-style-reddit .yhn-display-type {
      background: rgba(118, 118, 128, 0.12);
      border-radius: 10px;
      padding: 2.5px;
    }
    #yh-next-app.yhn-style-reddit.yhn-dark .yhn-display-type {
      background: rgba(118, 118, 128, 0.24);
    }
    #yh-next-app.yhn-style-reddit .yhn-display-type .yhn-dt-btn {
      border-radius: 7.5px;
      transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
    }
    #yh-next-app.yhn-style-reddit .yhn-display-type .yhn-dt-btn.active {
      background: var(--yhn-card);
      color: var(--yhn-text);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12), 0 1px 1px rgba(15, 23, 42, 0.04);
    }
    #yh-next-app.yhn-style-reddit.yhn-dark .yhn-display-type .yhn-dt-btn.active {
      background: rgba(99, 99, 102, 0.55);
      color: #f5f5f7;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }

    /* ==================== 风格 3：精致独立卡片楼中楼 ==================== */
    #yh-next-app.yhn-style-card .yhn-comment-box {
      background: transparent;
      border: none;
      box-shadow: none;
      overflow: visible;
    }
    #yh-next-app.yhn-style-card .yhn-comment-box > .yhn-cell {
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      border-radius: 10px;
      margin-bottom: 10px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
    }
    #yh-next-app.yhn-style-card .yhn-comments {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    #yh-next-app.yhn-style-card .yhn-comment.yhn-level-0 {
      background: var(--yhn-card);
      border: 1px solid var(--yhn-border);
      border-radius: 10px;
      padding: 14px 18px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
    }
    #yh-next-app.yhn-style-card .yhn-comment.yhn-level-0.is-op-comment {
      border-left: 3px solid var(--yhn-primary);
    }
    #yh-next-app.yhn-style-card .yhn-comment.yhn-level-sub {
      background: var(--yhn-card-alt);
      border-radius: 8px;
      padding: 10px 12px;
      margin-top: 8px;
      border: 1px solid var(--yhn-border);
    }
    #yh-next-app.yhn-style-card .yhn-comment.yhn-level-sub > .yhn-comment-body > .yhn-expand-line {
      width: 10px;
    }
    #yh-next-app.yhn-style-card .yhn-comment.yhn-level-sub > .yhn-comment-body > .yhn-expand-line::after {
      opacity: 0.45;
    }
    #yh-next-app.yhn-style-card .yhn-load-more-bar {
      margin-top: 10px;
      background: var(--yhn-card);
      border-radius: 10px;
      border: 1px solid var(--yhn-border);
    }

    /* ==================== 风格 4：极简护眼阅读风格 ==================== */
    #yh-next-app.yhn-style-minimal .yhn-box {
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.06);
      border-color: transparent;
    }
    #yh-next-app.yhn-style-minimal .yhn-comment.yhn-level-0 {
      padding: 16px 24px;
      border-bottom: 1px dashed var(--yhn-border);
    }
    #yh-next-app.yhn-style-minimal .yhn-comment-main {
      font-size: 15px;
      line-height: 1.85;
      letter-spacing: 0;
    }
    #yh-next-app.yhn-style-minimal .yhn-expand-line::after {
      width: 0;
      border-left: 1px dashed var(--yhn-guide);
      background: transparent;
    }
    #yh-next-app.yhn-style-minimal .yhn-expand-line:hover::after {
      border-left: 2px solid var(--yhn-primary);
    }
    #yh-next-app.yhn-style-minimal .yhn-floor {
      background: var(--yhn-floor-bg);
      color: var(--yhn-text-sub);
      border: 1px solid var(--yhn-border);
      padding: 1px 7px;
      font-size: 11px;
    }
    #yh-next-app.yhn-style-minimal .yhn-comment.yhn-level-0:hover {
      background: transparent;
    }

    /* 电脑端深层楼中楼封顶平铺：level >= 5 起不再继续向右缩进，改为轻分隔线 + 回复标签 */
    @media (min-width: 769px) {
      .yhn-comment.yhn-deep-pc > .yhn-author .yhn-reply-to-tag { display: inline-flex; }
      #yh-next-app .yhn-comment.yhn-cap-pc > .yhn-comment-body > .yhn-expand-line,
      #yh-next-app .yhn-comment.yhn-deep-pc > .yhn-comment-body > .yhn-expand-line {
        width: 0 !important;
        min-width: 0 !important;
        overflow: hidden !important;
      }
      #yh-next-app .yhn-comment.yhn-cap-pc > .yhn-comment-body > .yhn-expand-line::after,
      #yh-next-app .yhn-comment.yhn-deep-pc > .yhn-comment-body > .yhn-expand-line::after {
        display: none !important;
      }
      #yh-next-app .yhn-comment.yhn-cap-pc > .yhn-comment-body > .yhn-comment-main > .yhn-children,
      #yh-next-app .yhn-comment.yhn-deep-pc > .yhn-comment-body > .yhn-comment-main > .yhn-children {
        margin-top: 0 !important;
        margin-left: 0 !important;
        padding-left: 0 !important;
      }
      /* 被平铺的深层子楼：取消额外左缩进，改为顶部轻虚线分隔 */
      #yh-next-app .yhn-comment.yhn-deep-pc {
        margin-left: 0 !important;
        padding-left: 0 !important;
        border-top: 1px dashed var(--yhn-border);
        margin-top: 6px;
        padding-top: 8px;
      }
      #yh-next-app.yhn-style-reddit .yhn-comment.yhn-deep-pc {
        border-top: 1px dashed var(--yhn-border);
        margin-top: 8px;
        padding-top: 8px;
        margin-left: 0 !important;
        padding-left: 0 !important;
      }
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub.yhn-deep-pc::before,
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub.yhn-deep-pc:last-child::after {
        content: none !important;
        display: none !important;
      }
      #yh-next-app.yhn-style-card .yhn-comment.yhn-deep-pc {
        background: transparent !important;
        border: none !important;
        border-top: 1px dashed var(--yhn-border) !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        margin: 6px 0 0 0 !important;
        padding: 8px 0 0 0 !important;
      }
    }

    /* 保存帖子弹窗 */
    .yhn-save-card { width: min(440px, 94vw); }
    .yhn-save-title { font-size: 14px; font-weight: 600; margin-bottom: 10px; color: var(--yhn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-save-opt { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--yhn-text-sub); margin-bottom: 12px; cursor: pointer; }
    .yhn-save-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .yhn-save-item {
      display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
      padding: 10px 12px; border-radius: 8px; border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt); color: var(--yhn-text); cursor: pointer; text-align: left;
      transition: border-color 0.15s, background 0.15s;
    }
    .yhn-save-item:hover { border-color: var(--yhn-primary); background: var(--yhn-card); }
    .yhn-save-item b { font-size: 14px; color: var(--yhn-text); }
    .yhn-save-item span { font-size: 12px; color: var(--yhn-text-sub); line-height: 1.4; }

    /* 移动端正文下方元数据与操作栏（桌面端隐藏，手机端常显时间 + 回复/上下文/隐藏） */
    .yhn-mb-meta-bar { display: none; }

    /* 移动端等比缩放适配：顶部只放「头像 + 昵称 + 楼主 + #楼层」，正文下方常显「时间 + 回复/上下文/隐藏」 */
    @media (max-width: 768px) {
      .yhn-post-detail {
        padding: 12px 8px 72px;
        overflow-x: hidden;
        -webkit-overflow-scrolling: touch;
      }
      .yhn-post-detail.yhn-standalone {
        overflow-x: clip;
        overflow-y: visible;
      }
      .yhn-main {
        width: 100%;
        max-width: 100%;
        justify-content: center;
      }
      .yhn-main-wrap {
        width: 100% !important;
        max-width: 100% !important;
        gap: 10px;
      }
      .yhn-deck-layers { margin-bottom: -10px; }
      .yhn-deck-bar { display: none; }
      .yhn-deck-header + .yhn-post-header { padding-top: 12px; }
      .yhn-deck-mb-bar {
        width: 100%;
        height: 48px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 0 12px;
        box-sizing: border-box;
      }
      .yhn-deck-mb-prev {
        height: 36px;
        padding: 0 4px;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: #007aff;
        font-size: 15px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
        cursor: pointer;
      }
      #yh-next-app.yhn-dark .yhn-deck-mb-prev { color: #0a84ff; }
      .yhn-deck-mb-pill {
        height: 30px;
        padding: 0 8px 0 11px;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: #1c1c1e;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
        cursor: pointer;
      }
      #yh-next-app.yhn-dark .yhn-deck-mb-pill { color: #ffffff; }
      .yhn-deck-mb-badge {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: rgba(118, 118, 128, 0.14);
        color: rgba(60, 60, 67, 0.72);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      #yh-next-app.yhn-dark .yhn-deck-mb-badge {
        background: rgba(118, 118, 128, 0.30);
        color: rgba(235, 235, 245, 0.78);
      }
      .yhn-deck-mb-close {
        height: 36px;
        padding: 0 4px;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: rgba(60, 60, 67, 0.62);
        font-size: 14px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
      }
      #yh-next-app.yhn-dark .yhn-deck-mb-close { color: rgba(235, 235, 245, 0.60); }
      .yhn-deck-edge.is-back1 { width: calc(100% - 24px); height: 8px; border-radius: 14px 14px 0 0; }
      .yhn-deck-edge.is-back2 { width: calc(100% - 50px); height: 6px; border-radius: 12px 12px 0 0; }
      .yhn-post-header { padding: 14px 14px 10px; }
      .yhn-post-title { font-size: var(--yhn-fs-mb-title, 19px); line-height: 1.36; }
      .yhn-post-body { padding: 14px; font-size: var(--yhn-fs-mb-body, 16px); line-height: 1.72; }
      .yhn-comment-main, .yhn-comment-text, .yhn-ic-bubble { font-size: var(--yhn-fs-mb-comment, 15px); line-height: 1.65; }
      .yhn-comment-main .retext { font-size: var(--yhn-fs-mb-comment, 15px) !important; line-height: 1.65 !important; }
      .yhn-post-meta { gap: 4px 6px; font-size: 12px; }
      .yhn-post-meta-stats { width: 100%; font-size: 12px; color: var(--yhn-text-muted); margin-top: 2px; }
      .yhn-end-notice { padding: 7px 10px; gap: 4px 8px; font-size: 13px; border-radius: 8px; }
      .yhn-end-time { margin-left: 0; font-size: 12px; width: 100%; }
      .yhn-end-notice.is-edited {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        gap: 3px 6px;
      }
      .yhn-end-notice.is-edited .yhn-end-badge { align-self: start; }
      .yhn-end-notice.is-edited .yhn-end-inline {
        flex-wrap: wrap;
        gap: 2px 5px;
        min-width: 0;
        line-height: 1.45;
      }
      .yhn-end-notice.is-edited .yhn-end-actor,
      .yhn-end-notice.is-edited .yhn-end-action { word-break: break-word; }
      .yhn-end-notice.is-edited .yhn-end-time {
        grid-column: 1 / -1;
        width: auto;
        margin-left: 0;
        font-size: 12px;
        line-height: 1.4;
      }
      .yhn-end-notice.is-edited .yhn-end-time::before { content: '· '; }
      .yhn-toolbar { padding: 8px 12px; gap: 6px; }
      .yhn-cell { padding: 10px 14px; flex-wrap: wrap; gap: 6px 8px; }
      .yhn-reply-header-left { gap: 4px 6px; font-size: 13px; }
      .yhn-dup-summary, .yhn-eat-summary { font-size: 11px; padding: 2px 7px; white-space: nowrap; }
      .yhn-eat-box { margin: 10px 10px 12px; }
      .yhn-eat-bar { padding: 8px 10px; gap: 6px; }
      .yhn-eat-row { padding: 6px 10px; gap: 6px; flex-wrap: wrap; }
      .yhn-comment.yhn-level-0 { padding: 12px 14px; }
      .yhn-author { flex-wrap: nowrap; gap: 6px; }
      .yhn-author-left { flex: 1; min-width: 0; flex-wrap: nowrap; overflow: hidden; gap: 5px; }
      .yhn-username { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-shrink: 1; }
      .yhn-uid, .yhn-author .yhn-date, .yhn-author-tools, .yhn-add-tag { display: none !important; }
      .yhn-mb-meta-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px 10px;
        margin-top: 4px;
        font-size: 12px;
        line-height: 1.4;
        color: var(--yhn-text-muted);
      }
      .yhn-mb-date { white-space: nowrap; font-variant-numeric: tabular-nums; }
      .yhn-mb-acts { display: inline-flex; align-items: center; gap: 10px; flex-shrink: 0; }
      .yhn-mb-act { cursor: pointer; user-select: none; color: var(--yhn-text-sub); }
      .yhn-mb-act.primary { color: var(--yhn-primary); font-weight: 600; }
      #yh-next-app:not(.yhn-style-reddit) .yhn-expand-line { width: 14px; }
      #yh-next-app:not(.yhn-style-reddit) .yhn-expand-line::after { left: 5px; }
      /* 移动端 Reddit 风格保持严丝合缝的紧凑圆弧几何 */
      #yh-next-app.yhn-style-reddit .yhn-rd-dot { width: 20px; height: 20px; font-size: 11px; }
      #yh-next-app.yhn-style-reddit .yhn-expand-line { width: 22px; }
      #yh-next-app.yhn-style-reddit .yhn-comment.has-children > .yhn-comment-body > .yhn-expand-line::after { left: 9px; top: -2px; }
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub::before { left: -13px; width: 13px; height: 21px; border-bottom-left-radius: 10px; }
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub:last-child::after { left: -14px; }
      #yh-next-app.yhn-style-reddit .yhn-comment.yhn-level-0 { padding: 12px 14px; }
      /* 手机端深层楼中楼封顶平铺：level >= 3 起不再继续向右缩进 */
      #yh-next-app .yhn-comment.yhn-deep-mb > .yhn-author .yhn-reply-to-tag { display: inline-flex; max-width: 115px; }
      #yh-next-app .yhn-comment.yhn-cap-mb > .yhn-comment-body > .yhn-expand-line,
      #yh-next-app .yhn-comment.yhn-deep-mb > .yhn-comment-body > .yhn-expand-line {
        width: 0 !important;
        min-width: 0 !important;
        overflow: hidden !important;
      }
      #yh-next-app .yhn-comment.yhn-cap-mb > .yhn-comment-body > .yhn-expand-line::after,
      #yh-next-app .yhn-comment.yhn-deep-mb > .yhn-comment-body > .yhn-expand-line::after {
        display: none !important;
      }
      #yh-next-app .yhn-comment.yhn-cap-mb > .yhn-comment-body > .yhn-comment-main > .yhn-children,
      #yh-next-app .yhn-comment.yhn-deep-mb > .yhn-comment-body > .yhn-comment-main > .yhn-children {
        margin-top: 0 !important;
        margin-left: 0 !important;
        padding-left: 0 !important;
      }
      #yh-next-app .yhn-comment.yhn-deep-mb {
        margin-left: 0 !important;
        padding-left: 0 !important;
        border-top: 1px dashed var(--yhn-border);
        margin-top: 6px;
        padding-top: 7px;
      }
      #yh-next-app.yhn-style-reddit .yhn-comment.yhn-deep-mb {
        border-top: 1px dashed var(--yhn-border);
        margin-top: 6px;
        padding-top: 7px;
        margin-left: 0 !important;
        padding-left: 0 !important;
      }
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub.yhn-deep-mb::before,
      #yh-next-app.yhn-style-reddit .yhn-children > .yhn-comment.yhn-level-sub.yhn-deep-mb:last-child::after {
        content: none !important;
        display: none !important;
      }
      #yh-next-app.yhn-style-card .yhn-comment.yhn-deep-mb {
        background: transparent !important;
        border: none !important;
        border-top: 1px dashed var(--yhn-border) !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        margin: 6px 0 0 0 !important;
        padding: 7px 0 0 0 !important;
      }
      .yhn-tg-album,
      .yhn-tg-album.is-portrait,
      .yhn-tg-album.is-natural { max-width: 100%; }
      .yhn-tg-album.is-natural .yhn-tg-grid { gap: 8px; }
      .yhn-tg-album.is-natural .yhn-tg-tile.is-long-tile,
      .yhn-tg-album.is-natural .yhn-tg-tile.is-long-tile img.yhn-tg-img {
        max-height: 360px !important;
      }
      .yhn-attach-group { border-radius: 13px; }
      .yhn-attach-group-head { padding: 8px 13px; }
      #yh-next-app .yhn-html-body .attachmentinfo.yhn-attach-card {
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr);
        align-items: start;
        column-gap: 11px;
        row-gap: 10px;
        padding: 13px !important;
      }
      .yhn-attach-icon { width: 40px; height: 40px; border-radius: 10px; margin-top: 1px; }
      .yhn-attach-icon svg { width: 20px; height: 20px; }
      .yhn-attach-title { font-size: 14px; line-height: 1.38; }
      .yhn-attach-note { width: 100%; box-sizing: border-box; }
      #yh-next-app .yhn-html-body .yhn-attach-btn {
        grid-column: 1 / -1;
        width: 100%;
        height: 36px;
        padding: 0 14px;
        font-size: 13px !important;
        border-radius: 10px;
      }
      .yhn-post-content-body img.yhn-article-img {
        max-width: 100% !important;
        margin: 8px 0 18px !important;
      }
      /* 保留与桌面端一致的悬浮工具栏，小屏自动收拢为右下角紧凑浮条 */
      .yhn-side-actions {
        position: fixed;
        top: auto;
        right: 12px;
        bottom: calc(16px + env(safe-area-inset-bottom, 0px));
        z-index: 100025;
        flex-direction: row;
        gap: 6px;
      }
      .yhn-side-btn { width: 36px; min-height: 36px; font-size: 15px; }
      .yhn-side-btn.yhn-side-deck-btn {
        display: inline-flex;
        width: auto;
        min-width: 46px;
        height: 36px;
        padding: 0 9px;
        white-space: nowrap;
        flex-shrink: 0;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: #007aff;
      }
      #yh-next-app.yhn-dark .yhn-side-btn.yhn-side-deck-btn { color: #0a84ff; }
      .yhn-side-btn.yhn-jump-box { display: none; }
      .yhn-progress-rail { display: none; }
      .yhn-mb-progress-line {
        display: block;
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 2.5px;
        z-index: 100028;
        background: rgba(148, 163, 184, 0.18);
        pointer-events: none;
      }
      .yhn-mb-progress-pill {
        display: inline-flex;
        justify-content: center;
        width: 64px;
        min-width: 64px;
        padding: 0 8px;
        white-space: nowrap;
        flex-shrink: 0;
        box-sizing: border-box;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .yhn-relation-panel { position: fixed; inset: 8% 3%; width: auto; max-height: 84vh; z-index: 100030; }
      .yhn-modal-mask { padding: 10px; }
      .yhn-setting-box, .yhn-inbox-box { width: 96vw; max-height: 86dvh; }
      .yhn-setting-body { flex-direction: column; min-height: 0; }
      .yhn-setting-tabs {
        width: 100%;
        flex-direction: row;
        padding: 6px 10px;
        gap: 4px;
        border-right: none;
        border-bottom: 1px solid var(--yhn-border);
        flex-shrink: 0;
        overflow-x: auto;
      }
      .yhn-tab { flex: 1; text-align: center; padding: 7px 6px; font-size: 13px; white-space: nowrap; }
      .yhn-setting-content { padding: 8px 14px 16px; min-width: 0; }
      .yhn-row { flex-wrap: wrap; align-items: center; gap: 8px 10px; }
      .yhn-row > div:first-child { flex: 1 1 180px; min-width: 0; }
      .yhn-row > span:first-child { flex: 1 1 180px; min-width: 0; }
      .yhn-row:has(.yhn-radio-group),
      .yhn-row:has(select),
      .yhn-row:has(.yhn-input:not(.small)) {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
      }
      .yhn-row:has(.yhn-radio-group) > div:first-child,
      .yhn-row:has(.yhn-radio-group) > span:first-child,
      .yhn-row:has(select) > div:first-child,
      .yhn-row:has(select) > span:first-child,
      .yhn-row:has(.yhn-input:not(.small)) > div:first-child,
      .yhn-row:has(.yhn-input:not(.small)) > span:first-child {
        flex: none;
        width: 100%;
      }
      .yhn-radio-group { display: flex; width: 100%; }
      .yhn-radio-group span { flex: 1; text-align: center; padding: 6px 6px; font-size: 12.5px; }
      .yhn-switch { flex-shrink: 0; }
      .yhn-save-grid { grid-template-columns: 1fr; }
      .yhn-preview-nav { width: 38px; height: 54px; font-size: 28px; }
      .yhn-preview-nav.prev { left: 8px; }
      .yhn-preview-nav.next { right: 8px; }
    }

    /* ==================== 首页融入式个人资产条 + 左右对齐双栏工作台 ==================== */
    body.yhn-has-home-dash .logo {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 12px !important;
      padding: 4px 10px 4px 6px !important;
      height: auto !important;
      min-height: 68px !important;
      box-sizing: border-box !important;
    }
    body.yhn-has-home-dash .logo > a:first-child,
    body.yhn-has-home-dash .logo > img:first-child { flex-shrink: 0 !important; }
    .yhn-hd {
      flex: 1;
      max-width: 496px;
      min-width: 0;
      padding: 4px 4px 4px 14px;
      border-left: 1px solid rgba(13, 148, 136, 0.18);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Segoe UI", "Microsoft YaHei", sans-serif;
      color: #1f2937;
      display: flex;
      flex-direction: column;
      gap: 6px;
      line-height: 1.2;
      box-sizing: border-box;
    }
    .yhn-hd-top { display: flex; align-items: center; gap: 7px; }
    .yhn-hd-exp-wrap {
      flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px;
      cursor: pointer; border-radius: 6px; padding: 2px 4px; margin: -2px -4px;
      transition: background-color 0.14s;
    }
    .yhn-hd-exp-wrap:hover { background-color: rgba(13, 148, 136, 0.08); }
    html.yh-theme-dark .yhn-hd-exp-wrap:hover { background-color: rgba(255, 255, 255, 0.07); }
    .yhn-r1-days {
      display: inline-flex; align-items: center; gap: 2px;
      background: rgba(13, 148, 136, 0.08); border-radius: 6px; padding: 2px;
      margin-left: auto; margin-right: 6px;
    }
    .yhn-r1-day {
      border: none; background: transparent; padding: 2px 5px; border-radius: 4px;
      font-size: 11px; font-weight: 500; color: #64748b; cursor: pointer; line-height: 1.2;
      font-family: inherit; white-space: nowrap;
    }
    .yhn-r1-day:hover { color: #0f766e; }
    .yhn-r1-day.is-active { background: #ffffff; color: #0f766e; font-weight: 700; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08); }
    html.yh-theme-dark .yhn-r1-days { background: rgba(255, 255, 255, 0.07); }
    html.yh-theme-dark .yhn-r1-day { color: #a1a1aa; }
    html.yh-theme-dark .yhn-r1-day.is-active { background: #27272a; color: #2dd4bf; }
    .yhn-filter-chip {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
      background: rgba(13, 148, 136, 0.12); color: #0f766e; cursor: pointer; margin-left: 6px;
      transition: background 0.14s;
    }
    .yhn-filter-chip:hover { background: rgba(13, 148, 136, 0.20); }
    .yhn-filter-chip b { font-size: 13px; line-height: 1; opacity: 0.75; }
    #yh-next-app.yhn-dark .yhn-filter-chip { background: rgba(45, 212, 191, 0.16); color: #2dd4bf; }
    .yhn-hd-lv {
      font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 5px;
      background: rgba(13, 148, 136, 0.13); color: #0f766e;
      white-space: nowrap; flex-shrink: 0;
    }
    .yhn-hd-exp { font-size: 12px; color: #4b5563; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .yhn-hd-exp b { color: #111827; font-weight: 600; margin-left: 3px; }
    .yhn-hd-bar { flex: 1; height: 5px; border-radius: 999px; background: rgba(13, 148, 136, 0.14); overflow: hidden; min-width: 44px; }
    .yhn-hd-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #0d9488, #2dd4bf); transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
    .yhn-hd-pct { font-size: 11px; font-weight: 600; color: #0f766e; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .yhn-hd-ref {
      width: 22px; height: 22px; border: none; border-radius: 6px; background: transparent;
      color: #6b7280; display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; padding: 0; margin: 0; flex-shrink: 0; transition: background 0.15s, color 0.15s;
    }
    .yhn-hd-ref:hover { background: rgba(13, 148, 136, 0.12); color: #0f766e; }
    @keyframes yhnHdSpin { to { transform: rotate(360deg); } }
    .yhn-hd-ref.is-spin svg { animation: yhnHdSpin 0.7s linear infinite; }
    .yhn-hd-metrics {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding-top: 6px; border-top: 1px solid rgba(13, 148, 136, 0.10);
    }
    .yhn-hd-m {
      display: inline-flex !important; align-items: baseline !important; gap: 5px !important;
      padding: 1px 5px; border-radius: 5px; text-decoration: none !important;
      font-size: 12px !important; line-height: 1.3 !important; white-space: nowrap; transition: background-color 0.14s;
      background-image: none !important; width: auto !important; height: auto !important;
    }
    .logo .yhn-hd a,
    .logo .yhn-hd a:hover {
      background-image: none !important;
      width: auto !important;
      height: auto !important;
      opacity: 1 !important;
    }
    .yhn-hd-m:hover { background-color: rgba(13, 148, 136, 0.10) !important; }
    .yhn-hd-k { font-size: 11px; color: #6b7280; }
    .yhn-hd-v { font-size: 12.5px; font-weight: 600; color: #111827; font-variant-numeric: tabular-nums; }
    .yhn-hd-m.is-accent .yhn-hd-v { color: #b45309; }
    .yhn-hd-m.is-unread .yhn-hd-v { color: #ef4444; }
    .yhn-hd-delta {
      font-size: 10.5px; font-weight: 600; line-height: 1; padding: 2px 4px; border-radius: 4px;
      background: rgba(100, 116, 139, 0.10); color: #64748b; font-variant-numeric: tabular-nums;
      align-self: center;
    }
    .yhn-hd-delta.is-pos { background: rgba(16, 185, 129, 0.13); color: #059669; }

    /* 妖晶收支明细 & 升级估算：PC 悬浮卡片 & 移动端底部抽屉 */
    .yhn-hbp {
      position: fixed; z-index: 2147483000; width: 312px;
      background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%);
      border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 14px;
      box-shadow: 0 14px 36px -6px rgba(15, 23, 42, 0.13), 0 4px 12px -2px rgba(15, 23, 42, 0.05);
      padding: 14px; box-sizing: border-box; color: #1f2937;
      line-height: 1.35 !important; letter-spacing: 0 !important;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      animation: yhnHbpIn 0.14s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-hbp *, .yhn-hbs * { box-sizing: border-box; letter-spacing: 0 !important; }
    @keyframes yhnHbpIn { from { opacity: 0; transform: translateY(-4px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
    .yhn-hbp-hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 11px; line-height: 1.3 !important; }
    .yhn-hbp-title { font-size: 13px; font-weight: 700; color: #0f172a; display: flex; align-items: center; gap: 6px; line-height: 1.3 !important; }
    .yhn-hbp-sub {
      font-size: 10.5px; font-weight: 600; color: #0f766e;
      background: rgba(13, 148, 136, 0.10); padding: 2px 6px; border-radius: 5px;
    }
    .yhn-hbp-all { font-size: 11.5px !important; color: #64748b !important; text-decoration: none !important; font-weight: 500; line-height: 1.3 !important; white-space: nowrap; transition: color 0.14s; }
    .yhn-hbp-all:hover { color: #0f766e !important; }
    .yhn-hbp-prog { margin-bottom: 11px; }
    .yhn-hbp-prog-meta { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: #64748b; margin-bottom: 5px; font-variant-numeric: tabular-nums; }
    .yhn-hbp-prog-meta b { color: #0f766e; font-weight: 700; }
    .yhn-hbp-prog-track { height: 6px; border-radius: 999px; background: rgba(15, 23, 42, 0.07); overflow: hidden; }
    .yhn-hbp-prog-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #0d9488, #2dd4bf); }
    .yhn-hbp-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 11px; }
    .yhn-hbp-stat {
      background: rgba(15, 23, 42, 0.03); border: 1px solid rgba(15, 23, 42, 0.045);
      border-radius: 10px; padding: 9px 10px;
    }
    .yhn-hbp-sl { font-size: 11px; color: #64748b; line-height: 1.3 !important; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .yhn-hbp-sv { font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; color: #0f172a; line-height: 1.15 !important; }
    .yhn-hbp-sv.is-accent { color: #0f766e; }
    .yhn-hbp-sv.is-out { color: #e11d48; }
    .yhn-hbp-sn { font-size: 10.5px; color: #94a3b8; margin-top: 4px; line-height: 1.25 !important; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .yhn-hbp-rules {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;
      padding-top: 10px; border-top: 1px solid rgba(15, 23, 42, 0.06);
    }
    .yhn-hbp-rule {
      background: rgba(15, 23, 42, 0.024); border-radius: 8px; padding: 6px 4px; text-align: center;
    }
    .yhn-hbp-rk { font-size: 10.5px; color: #64748b; line-height: 1.25 !important; }
    .yhn-hbp-rv { font-size: 11px; font-weight: 600; color: #334155; font-variant-numeric: tabular-nums; margin-top: 2px; line-height: 1.25 !important; }
    .yhn-hbp-rv em { font-style: normal; color: #94a3b8; font-weight: 400; margin: 0 2px; }
    .yhn-hbp-list { display: flex; flex-direction: column; gap: 1px; border-top: 1px solid rgba(15, 23, 42, 0.06); padding-top: 8px; }
    .yhn-hbp-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 4px; border-radius: 6px; font-size: 12px; line-height: 1.3 !important; transition: background 0.12s; }
    .yhn-hbp-row:hover { background: rgba(15, 23, 42, 0.03); }
    .yhn-hbp-rl { min-width: 0; flex: 1; }
    .yhn-hbp-act { color: #1e293b; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.3 !important; }
    .yhn-hbp-time { font-size: 10.5px; color: #94a3b8; font-variant-numeric: tabular-nums; line-height: 1.25 !important; margin-top: 2px; }
    .yhn-hbp-amt { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; flex-shrink: 0; line-height: 1.3 !important; }
    .yhn-hbp-amt.is-in { color: #0f766e; }
    .yhn-hbp-amt.is-out { color: #e11d48; }
    .yhn-hbp-empty { text-align: center; font-size: 12px; color: #94a3b8; padding: 12px 0; line-height: 1.4 !important; }

    .yhn-hbs-mask {
      position: fixed; inset: 0; z-index: 2147483001; background: rgba(15, 23, 42, 0.42);
      display: flex; align-items: flex-end; justify-content: center;
      animation: yhnHbsFade 0.16s ease-out;
    }
    @keyframes yhnHbsFade { from { opacity: 0; } to { opacity: 1; } }
    .yhn-hbs {
      width: 100%; max-width: 480px; background: #ffffff; color: #1f2937;
      border-radius: 16px 16px 0 0; padding: 10px 16px calc(16px + env(safe-area-inset-bottom, 0px));
      box-shadow: 0 -8px 30px rgba(15, 23, 42, 0.18); box-sizing: border-box;
      line-height: 1.35 !important; letter-spacing: 0 !important;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      animation: yhnHbsUp 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes yhnHbsUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
    .yhn-hbs-bar { width: 36px; height: 4px; border-radius: 999px; background: rgba(100, 116, 139, 0.28); margin: 0 auto 12px; }
    .yhn-hbs-foot { display: flex; gap: 8px; margin-top: 12px; }
    .yhn-hbs-btn {
      flex: 1; height: 38px; border-radius: 10px; border: none; font-size: 13.5px; font-weight: 600;
      display: inline-flex; align-items: center; justify-content: center; text-decoration: none !important; cursor: pointer;
    }
    .yhn-hbs-btn.is-primary { background: #0d9488; color: #ffffff !important; }
    .yhn-hbs-btn.is-cancel { flex: 0 0 88px; background: rgba(100, 116, 139, 0.12); color: #475569; }

    .yhn-hs-wrap { display: flex; align-items: stretch; gap: 0; padding: 0 10px 8px 0; box-sizing: border-box; }
    .yhn-hs-left { flex: 0 0 264px; min-width: 0; display: flex; flex-direction: column; }
    .yhn-hs-left > .list { padding-top: 2px !important; padding-right: 4px !important; }
    .yhn-hs-left > form { padding-left: 7px; margin-top: 4px; }
    .yhn-hs-left-nav {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      height: 33px; margin: 7px 4px 2px 7px;
      border-bottom: 1px solid rgba(13, 148, 136, 0.14);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    .yhn-wb {
      flex: 1; min-width: 0; margin: 7px 0 0 8px; padding: 0 4px 0 16px;
      border-left: 1px solid rgba(13, 148, 136, 0.16);
      display: flex; flex-direction: column; box-sizing: border-box;
    }
    .yhn-r1-nav {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      height: 33px; border-bottom: 1px solid rgba(13, 148, 136, 0.14); margin-bottom: 2px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      min-width: 0; overflow: hidden;
    }
    .yhn-r1-tabs { display: inline-flex; align-items: center; gap: 11px; height: 100%; min-width: 0; }
    .yhn-r1-tab {
      position: relative; height: 100%; border: none; background: transparent; padding: 0 2px;
      font-family: inherit; font-size: 13.5px; font-weight: 500; color: #64748b;
      cursor: pointer; display: inline-flex; align-items: center; gap: 3px; white-space: nowrap;
    }
    .yhn-r1-tab:hover { color: #0f766e; }
    .yhn-r1-tab.is-active { color: #0f766e; font-weight: 700; }
    .yhn-r1-tab.is-active::after {
      content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: #0d9488;
    }
    .yhn-r1-cnt { font-size: 11.5px; font-weight: 400; opacity: 0.72; font-variant-numeric: tabular-nums; }
    .yhn-r1-more { font-size: 12.5px !important; color: #0f766e !important; text-decoration: none !important; opacity: 0.85; white-space: nowrap; }
    .yhn-r1-more:hover { opacity: 1; text-decoration: underline !important; }
    .yhn-r1-list { display: flex; flex-direction: column; }
    .yhn-r1-empty { padding: 28px 0; text-align: center; font-size: 13px; color: #94a3b8; }
    .yhn-r1-row {
      display: flex !important; align-items: center !important; gap: 4px !important;
      height: 33px !important; line-height: 33px !important;
      font-size: 17px !important; letter-spacing: 0.7px !important;
      color: #3d68a8 !important; text-decoration: none !important;
      padding: 0 4px !important; border-radius: 4px;
    }
    .yhn-r1-row:visited { color: #8e8e93 !important; }
    .yhn-r1-row:hover { background: rgba(13, 148, 136, 0.06); text-decoration: underline !important; }
    .yhn-r1-num { font-size: 16px; color: #3d3d3d; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .yhn-r1-num.is-top { color: #d97706; font-weight: 600; }
    .yhn-r1-flag {
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10.5px; font-weight: 700; line-height: 1; letter-spacing: 0;
      padding: 2px 4px; border-radius: 4px; flex-shrink: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    .yhn-r1-flag.is-rou { background: rgba(245, 158, 11, 0.16); color: #b45309; }
    .yhn-r1-flag.is-shang { background: rgba(37, 99, 235, 0.12); color: #2563eb; }
    .yhn-r1-flag.is-low { background: rgba(100, 116, 139, 0.11); color: #64748b; }
    .yhn-r1-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-r1-m { font-size: 12px; letter-spacing: 0; color: #94a3b8; font-variant-numeric: tabular-nums; white-space: nowrap; flex-shrink: 0; margin-left: 6px; }

    /* 首页仪表板暗色适配 */
    html.yh-theme-dark .yhn-hd { border-left-color: rgba(255, 255, 255, 0.10); color: #e4e4e7; }
    html.yh-theme-dark .yhn-hd-lv { background: rgba(20, 184, 166, 0.18); color: #2dd4bf; }
    html.yh-theme-dark .yhn-hd-exp { color: #a1a1aa; }
    html.yh-theme-dark .yhn-hd-exp b, html.yh-theme-dark .yhn-hd-v { color: #f4f4f5; }
    html.yh-theme-dark .yhn-hd-bar { background: rgba(255, 255, 255, 0.10); }
    html.yh-theme-dark .yhn-hd-pct, html.yh-theme-dark .yhn-r1-tab.is-active, html.yh-theme-dark .yhn-r1-more { color: #2dd4bf !important; }
    html.yh-theme-dark .yhn-hd-metrics { border-top-color: rgba(255, 255, 255, 0.07); }
    html.yh-theme-dark .yhn-hd-m:hover, html.yh-theme-dark .yhn-hd-ref:hover { background-color: rgba(255, 255, 255, 0.08) !important; }
    html.yh-theme-dark .yhn-hd-k, html.yh-theme-dark .yhn-r1-m { color: #71717a; }
    html.yh-theme-dark .yhn-hd-m.is-accent .yhn-hd-v, html.yh-theme-dark .yhn-r1-num.is-top { color: #fbbf24; }
    html.yh-theme-dark .yhn-hd-delta { background: rgba(255, 255, 255, 0.08); color: #a1a1aa; }
    html.yh-theme-dark .yhn-hd-delta.is-pos { background: rgba(16, 185, 129, 0.18); color: #34d399; }
    html.yh-theme-dark .yhn-r1-flag.is-rou { background: rgba(251, 191, 36, 0.18); color: #fbbf24; }
    html.yh-theme-dark .yhn-r1-flag.is-shang { background: rgba(96, 165, 250, 0.18); color: #60a5fa; }
    html.yh-theme-dark .yhn-r1-flag.is-low { background: rgba(255, 255, 255, 0.09); color: #a1a1aa; }
    html.yh-theme-dark .yhn-hbp, html.yh-theme-dark .yhn-hbs {
      background: #18181b; border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
    }
    html.yh-theme-dark .yhn-hbp-title, html.yh-theme-dark .yhn-hbp-act, html.yh-theme-dark .yhn-hbp-sv { color: #f4f4f5; }
    html.yh-theme-dark .yhn-hbp-sub { background: rgba(45, 212, 191, 0.14); color: #2dd4bf; }
    html.yh-theme-dark .yhn-hbp-all { color: #a1a1aa !important; }
    html.yh-theme-dark .yhn-hbp-all:hover { color: #2dd4bf !important; }
    html.yh-theme-dark .yhn-hbp-prog-meta b, html.yh-theme-dark .yhn-hbp-sv.is-accent, html.yh-theme-dark .yhn-hbp-amt.is-in { color: #2dd4bf; }
    html.yh-theme-dark .yhn-hbp-prog-track { background: rgba(255, 255, 255, 0.09); }
    html.yh-theme-dark .yhn-hbp-stat { background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.06); }
    html.yh-theme-dark .yhn-hbp-rules { border-top-color: rgba(255, 255, 255, 0.08); }
    html.yh-theme-dark .yhn-hbp-rule { background: rgba(255, 255, 255, 0.035); }
    html.yh-theme-dark .yhn-hbp-rv { color: #d4d4d8; }
    html.yh-theme-dark .yhn-hbp-row:hover { background: rgba(255, 255, 255, 0.045); }
    html.yh-theme-dark .yhn-hbp-sv.is-out, html.yh-theme-dark .yhn-hbp-amt.is-out { color: #fb7185; }
    html.yh-theme-dark .yhn-hbp-list { border-top-color: rgba(255, 255, 255, 0.08); }
    html.yh-theme-dark .yhn-hbs-btn.is-cancel { background: rgba(255, 255, 255, 0.09); color: #d4d4d8; }
    html.yh-theme-dark .yhn-wb { border-left-color: rgba(255, 255, 255, 0.09); }
    html.yh-theme-dark .yhn-r1-nav, html.yh-theme-dark .yhn-hs-left-nav { border-bottom-color: rgba(255, 255, 255, 0.08); }
    html.yh-theme-dark .yhn-r1-tab { color: #a1a1aa; }
    html.yh-theme-dark .yhn-r1-tab.is-active::after { background: #2dd4bf; }
    html.yh-theme-dark .yhn-r1-row { color: #60a5fa !important; }
    html.yh-theme-dark .yhn-r1-row:visited { color: #71717a !important; }
    html.yh-theme-dark .yhn-r1-row:hover { background: rgba(255, 255, 255, 0.05); }
    html.yh-theme-dark .yhn-r1-num { color: #a1a1aa; }
    @media (prefers-color-scheme: dark) {
      html.yh-theme-system .yhn-hd { border-left-color: rgba(255, 255, 255, 0.10); color: #e4e4e7; }
      html.yh-theme-system .yhn-hd-lv { background: rgba(20, 184, 166, 0.18); color: #2dd4bf; }
      html.yh-theme-system .yhn-hd-exp { color: #a1a1aa; }
      html.yh-theme-system .yhn-hd-exp b, html.yh-theme-system .yhn-hd-v { color: #f4f4f5; }
      html.yh-theme-system .yhn-hd-bar { background: rgba(255, 255, 255, 0.10); }
      html.yh-theme-system .yhn-hd-pct, html.yh-theme-system .yhn-r1-tab.is-active, html.yh-theme-system .yhn-r1-more { color: #2dd4bf !important; }
      html.yh-theme-system .yhn-hd-metrics { border-top-color: rgba(255, 255, 255, 0.07); }
      html.yh-theme-system .yhn-hd-m:hover, html.yh-theme-system .yhn-hd-ref:hover { background-color: rgba(255, 255, 255, 0.08) !important; }
      html.yh-theme-system .yhn-hd-k, html.yh-theme-system .yhn-r1-m { color: #71717a; }
      html.yh-theme-system .yhn-hd-m.is-accent .yhn-hd-v, html.yh-theme-system .yhn-r1-num.is-top { color: #fbbf24; }
      html.yh-theme-system .yhn-hd-delta { background: rgba(255, 255, 255, 0.08); color: #a1a1aa; }
      html.yh-theme-system .yhn-hd-delta.is-pos { background: rgba(16, 185, 129, 0.18); color: #34d399; }
      html.yh-theme-system .yhn-r1-flag.is-rou { background: rgba(251, 191, 36, 0.18); color: #fbbf24; }
      html.yh-theme-system .yhn-r1-flag.is-shang { background: rgba(96, 165, 250, 0.18); color: #60a5fa; }
      html.yh-theme-system .yhn-r1-flag.is-low { background: rgba(255, 255, 255, 0.09); color: #a1a1aa; }
      html.yh-theme-system .yhn-hbp, html.yh-theme-system .yhn-hbs {
        background: #18181b; border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      }
      html.yh-theme-system .yhn-hbp-title, html.yh-theme-system .yhn-hbp-act, html.yh-theme-system .yhn-hbp-sv { color: #f4f4f5; }
      html.yh-theme-system .yhn-hbp-sub { background: rgba(45, 212, 191, 0.14); color: #2dd4bf; }
      html.yh-theme-system .yhn-hbp-all { color: #a1a1aa !important; }
      html.yh-theme-system .yhn-hbp-all:hover { color: #2dd4bf !important; }
      html.yh-theme-system .yhn-hbp-prog-meta b, html.yh-theme-system .yhn-hbp-sv.is-accent, html.yh-theme-system .yhn-hbp-amt.is-in { color: #2dd4bf; }
      html.yh-theme-system .yhn-hbp-prog-track { background: rgba(255, 255, 255, 0.09); }
      html.yh-theme-system .yhn-hbp-stat { background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.06); }
      html.yh-theme-system .yhn-hbp-rules { border-top-color: rgba(255, 255, 255, 0.08); }
      html.yh-theme-system .yhn-hbp-rule { background: rgba(255, 255, 255, 0.035); }
      html.yh-theme-system .yhn-hbp-rv { color: #d4d4d8; }
      html.yh-theme-system .yhn-hbp-row:hover { background: rgba(255, 255, 255, 0.045); }
      html.yh-theme-system .yhn-hbp-sv.is-out, html.yh-theme-system .yhn-hbp-amt.is-out { color: #fb7185; }
      html.yh-theme-system .yhn-hbp-list { border-top-color: rgba(255, 255, 255, 0.08); }
      html.yh-theme-system .yhn-hbs-btn.is-cancel { background: rgba(255, 255, 255, 0.09); color: #d4d4d8; }
      html.yh-theme-system .yhn-wb { border-left-color: rgba(255, 255, 255, 0.09); }
      html.yh-theme-system .yhn-r1-nav, html.yh-theme-system .yhn-hs-left-nav { border-bottom-color: rgba(255, 255, 255, 0.08); }
      html.yh-theme-system .yhn-r1-tab { color: #a1a1aa; }
      html.yh-theme-system .yhn-r1-tab.is-active::after { background: #2dd4bf; }
      html.yh-theme-system .yhn-r1-row { color: #60a5fa !important; }
      html.yh-theme-system .yhn-r1-row:visited { color: #71717a !important; }
      html.yh-theme-system .yhn-r1-row:hover { background: rgba(255, 255, 255, 0.05); }
      html.yh-theme-system .yhn-r1-num { color: #a1a1aa; }
    }
    .yhn-r1-t-mb { display: none; }
    @media (max-width: 680px) {
      .yhn-r1-t-pc { display: none !important; }
      .yhn-r1-t-mb { display: inline !important; }
      body.yhn-has-home-dash .logo {
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 8px !important;
        padding: 4px 8px 4px 6px !important;
        min-height: 52px !important;
      }
      body.yhn-has-home-dash .logo > a:first-child img {
        height: 40px !important;
        width: auto !important;
        display: block !important;
      }
      .yhn-hd {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        max-width: none !important;
        padding: 2px 0 2px 8px !important;
        gap: 4px !important;
      }
      .yhn-hd-top { gap: 4px !important; }
      .yhn-hd-lv { font-size: 10px !important; padding: 1px 4px !important; }
      .yhn-hd-exp { font-size: 10.5px !important; }
      .yhn-hd-bar { min-width: 24px !important; height: 4px !important; }
      .yhn-hd-pct { font-size: 10px !important; }
      .yhn-hd-ref { width: 18px !important; height: 18px !important; }
      .yhn-hd-metrics {
        flex-wrap: nowrap !important;
        gap: 3px !important;
        padding-top: 3px !important;
      }
      .yhn-hd-m { gap: 2px !important; padding: 0 !important; }
      .yhn-hd-k { font-size: 10px !important; }
      .yhn-hd-v { font-size: 11px !important; font-weight: 700 !important; }
      .yhn-hd-delta { font-size: 9.5px !important; padding: 1px 3px !important; }
      .yhn-hd-m[title*="RMB"] { display: none !important; }

      .yhn-hs-wrap {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
        gap: 0 !important;
        padding: 0 4px 6px !important;
      }
      .yhn-hs-left { width: auto !important; min-width: 0 !important; padding-right: 6px !important; }
      .yhn-hs-left-nav { display: flex !important; height: 30px !important; margin: 4px 0 2px 4px !important; }
      .yhn-hs-left > .list {
        padding: 2px 0 2px 4px !important;
        font-size: 13.5px !important;
        line-height: 30px !important;
        letter-spacing: 0 !important;
        overflow: hidden !important;
        white-space: nowrap !important;
      }
      .yhn-hs-left > .list a {
        font-size: 14px !important;
        letter-spacing: 0 !important;
        display: inline-block !important;
        max-width: calc(100% - 22px) !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        vertical-align: bottom !important;
      }
      .yhn-hs-left > form { padding-left: 4px !important; display: flex !important; gap: 4px !important; }
      .yhn-hs-left > form input:not([type="submit"]) { min-width: 0 !important; flex: 1 !important; width: 100% !important; }

      .yhn-wb {
        display: flex !important;
        margin: 4px 0 0 0 !important;
        padding: 0 2px 0 8px !important;
        min-width: 0 !important;
      }
      .yhn-r1-nav { height: 30px !important; gap: 4px !important; overflow-x: auto !important; scrollbar-width: none !important; }
      .yhn-r1-nav::-webkit-scrollbar { display: none !important; }
      .yhn-r1-tabs { gap: 10px !important; width: 100% !important; justify-content: space-between !important; }
      .yhn-r1-tab { font-size: 12px !important; }
      .yhn-r1-cnt { display: none !important; }
      .yhn-r1-days { display: none !important; }
      .yhn-r1-more { display: none !important; }
      .yhn-r1-row {
        height: 30px !important; line-height: 30px !important;
        font-size: 14px !important; letter-spacing: 0 !important;
        padding: 0 2px !important; gap: 2px !important;
      }
      .yhn-r1-num { font-size: 12.5px !important; }
      .yhn-r1-flag { font-size: 9.5px !important; padding: 1px 3px !important; }
      .yhn-r1-flag.is-low { display: none !important; }
      .yhn-r1-m { font-size: 10.5px !important; margin-left: 2px !important; }
    }
  `);

  // ==================== 首页融入式个人资产条 + 左右对齐双栏工作台 ====================
  const HOME_DASH_CACHE_KEY = STORAGE_PREFIX + 'home-dash-v1';
  const YH_LEVEL_RULES = [
    { lv: 1, title: '无名的过客', exp: 1 },
    { lv: 2, title: '流浪的疾风', exp: 1001 },
    { lv: 3, title: '路旁的落叶', exp: 2001 },
    { lv: 4, title: '水面的小草', exp: 5001 },
    { lv: 5, title: '呢喃的歌声', exp: 10001 },
    { lv: 6, title: '地上的月影', exp: 50001 },
    { lv: 7, title: '奔跑的春风', exp: 100001 },
    { lv: 8, title: '深海的明珠', exp: 200001 },
    { lv: 9, title: '苍瀚的风云', exp: 300001 },
    { lv: 10, title: '摇曳的星辰', exp: 500001 },
    { lv: 11, title: '无尽的雷鸣', exp: 800001 },
    { lv: 12, title: '飞舞的流光', exp: 1000001 }
  ];
  const homeDashState = {
    curTab: 'hot',
    hotDays: 1,
    myfile: null,
    bank: null,
    bankTs: 0,
    tabs: { hot: null, hot_1: null, hot_3: null, hot_7: null, unread: null, log: null, hist: null },
    tabTs: { hot: 0, hot_1: 0, hot_3: 0, hot_7: 0, unread: 0, log: 0, hist: 0 },
    lastRefreshAt: 0,
    visBound: false
  };

  function loadHomeDashCache() {
    try {
      const raw = localStorage.getItem(HOME_DASH_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (_) { return null; }
  }

  function saveHomeDashCache() {
    try {
      const { unread, ...persistTabs } = homeDashState.tabs;
      localStorage.setItem(HOME_DASH_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        myfile: homeDashState.myfile,
        bank: homeDashState.bank,
        tabs: persistTabs
      }));
    } catch (_) {}
  }

  async function fetchHomeBankData() {
    const uid = state.user.uid || '';
    const url = uid ? `/bbs/banklist.aspx?key=${encodeURIComponent(uid)}&_=${Date.now()}` : `/bbs/banklist.aspx?_=${Date.now()}`;
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const doc = parseHtmlToDoc(html);
    const monthLabel = (doc.querySelector('.bl-card-sub')?.textContent || '').trim() || '本月';
    let monthIn = '', monthInNote = '', monthOut = '', monthOutNote = '', monthNet = '';
    doc.querySelectorAll('.bl-stat').forEach((st) => {
      const lb = (st.querySelector('.bl-stat-label')?.textContent || '').trim();
      const val = (st.querySelector('.bl-stat-value')?.textContent || '').trim();
      const note = (st.querySelector('.bl-stat-note')?.textContent || '').trim();
      if (lb === '收入') { monthIn = val; monthInNote = note; }
      else if (lb === '支出') { monthOut = val; monthOutNote = note; }
      else if (lb === '净收入') { monthNet = val; }
    });
    const now = new Date();
    const todayPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let todayIn = 0, todayOut = 0, todayCount = 0;
    const recent = [];
    doc.querySelectorAll('.bl-item').forEach((btn) => {
      const action = (btn.dataset.action || btn.querySelector('.bl-item-title')?.textContent || '').trim();
      const amountStr = (btn.dataset.amount || btn.querySelector('.bl-amount')?.textContent || '').trim();
      const dir = (btn.dataset.direction || (amountStr.startsWith('-') ? 'out' : 'in')).trim();
      const timeRaw = (btn.dataset.time || '').trim();
      const remark = (btn.dataset.remark || '').trim();
      const num = Number(amountStr.replace(/[^\d.-]/g, '')) || 0;
      if (timeRaw.startsWith(todayPrefix)) {
        todayCount++;
        if (num > 0 || dir === 'in') todayIn += Math.abs(num);
        else todayOut += Math.abs(num);
      }
      if (recent.length < 5) {
        const shortTime = timeRaw.startsWith(todayPrefix)
          ? timeRaw.slice(11, 16)
          : (timeRaw ? timeRaw.slice(5, 16) : (btn.querySelector('.bl-item-meta')?.textContent || '').trim());
        recent.push({ action, amount: amountStr, dir, time: shortTime, remark });
      }
    });
    return {
      todayPrefix,
      todayIn,
      todayOut,
      todayNet: todayIn - todayOut,
      todayCount,
      monthLabel,
      monthIn,
      monthInNote,
      monthOut,
      monthOutNote,
      monthNet,
      recent
    };
  }

  function extractHomeItemTitleAndFlags(a, row) {
    const flags = [];
    const seenF = new Set();
    const pushFlag = (raw) => {
      const t = (raw || '').trim();
      if (!t || seenF.has(t)) return;
      seenF.add(t);
      if (t === '肉' || t === '礼') flags.push({ text: t === '礼' ? '肉' : t, cls: 'is-rou' });
      else if (t === '赏') flags.push({ text: '赏', cls: 'is-shang' });
      else if (t === '附' || t === '投' || t === '图') flags.push({ text: t, cls: 'is-low' });
    };
    a.querySelectorAll('.post-flag').forEach((el) => pushFlag(el.textContent));
    if (row) {
      row.querySelectorAll('img').forEach((img) => {
        const src = (img.getAttribute('src') || '').toLowerCase();
        if (src.includes('li.gif')) pushFlag('肉');
        else if (src.includes('shang.gif')) pushFlag('赏');
        else if (src.includes('file.gif')) pushFlag('附');
      });
    }
    const clone = a.cloneNode(true);
    clone.querySelectorAll('.post-flag').forEach((el) => el.remove());
    const title = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    return { title, flags };
  }

  async function fetchHomeMyfileData() {
    const res = await fetch(`/myfile.aspx?_=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const doc = parseHtmlToDoc(html);
    const getStat = (kw) => {
      const a = Array.from(doc.querySelectorAll('a.stat-item')).find((el) => (el.textContent || '').includes(kw));
      if (!a) return { val: '-', href: '/myfile.aspx' };
      const m = (a.textContent || '').replace(/\s+/g, ' ').trim().match(/^([^\s]+)/);
      return { val: m ? m[1] : '-', href: a.getAttribute('href') || '/myfile.aspx' };
    };
    const inbox = getStat('信箱');
    const posts = getStat('帖子');
    const replies = getStat('回复');
    const expText = (doc.querySelector('.progress-label')?.textContent || '').replace(/[^\d,]/g, '') || '-';
    const levelText = (doc.querySelector('.progress-level')?.textContent || '').trim() || '-';
    const pctMatch = (doc.querySelector('.progress-fill')?.getAttribute('style') || '').match(/width\s*:\s*([\d.]+)%/i);
    const expPctNum = pctMatch ? Number(pctMatch[1]) : 0;
    const expPct = pctMatch ? `${expPctNum.toFixed(1)}%` : '0%';
    let yaojing = '-', yaojingHref = '/myfile.aspx', rmb = '-', rmbHref = '/myfile.aspx';
    doc.querySelectorAll('.info-row').forEach((row) => {
      const label = (row.querySelector('.info-label')?.textContent || '').trim();
      const valEl = row.querySelector('.info-value');
      const link = row.querySelector('a.inline-link');
      const rawVal = valEl ? (valEl.textContent || '').replace(/明细|充值/g, '').replace(/\s+/g, '').trim() : '-';
      if (label.includes('妖晶')) { yaojing = rawVal; if (link) yaojingHref = link.getAttribute('href') || yaojingHref; }
      if (label.includes('RMB')) { rmb = rawVal; if (link) rmbHref = link.getAttribute('href') || rmbHref; }
    });
    const inboxUnread = Number((inbox.val.split('/')[0] || '0').replace(/[^\d]/g, '')) || 0;
    return { inbox, inboxUnread, posts, replies, expText, levelText, expPct, expPctNum, yaojing, yaojingHref, rmb, rmbHref };
  }

  async function fetchHomeTabData(tabKey, days = 1, forceSync = false) {
    const uid = state.user.uid || '';
    if (tabKey === 'unread') {
      if (typeof syncCloudReadHistoryQuick === 'function') {
        await syncCloudReadHistoryQuick(!!forceSync);
      }
      const readMap = (typeof getReadStateMap === 'function') ? getReadStateMap() : {};
      const items = [];
      const seen = new Set();
      const source = state.config.unreadListSource || 'all';
      const urls = source === 'hot'
        ? [
            '/bbs/book_list_hot.aspx?days=1',
            '/bbs/book_list_hot.aspx?days=3',
            '/bbs/book_list_hot.aspx?days=7'
          ]
        : [
            '/bbs/book_list.aspx?gettotal=2026&action=new&page=1',
            '/bbs/book_list.aspx?gettotal=2026&action=new&page=2',
            '/bbs/book_list.aspx?gettotal=2026&action=new&page=3',
            '/bbs/book_list.aspx?gettotal=2026&action=new&page=4',
            '/bbs/book_list.aspx?gettotal=2026&action=new&page=5'
          ];
      for (const u of urls) {
        if (items.length >= 18) break;
        try {
          const html = await (await fetch(u, { credentials: 'same-origin', cache: 'no-store' })).text();
          const doc = parseHtmlToDoc(html);
          doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
            if (items.length >= 18) return;
            const href = a.getAttribute('href') || '';
            const tid = extractTopicIdFromHref(href);
            if (!tid || seen.has(tid) || readMap[tid]) return;
            const row = a.closest('.listdata, .line1, .line2, .modern-list-item, div, li') || a.parentElement;
            const { title, flags } = extractHomeItemTitleAndFlags(a, row);
            if (!title || title.length < 2) return;
            seen.add(tid);
            const txt = (row?.textContent || '').replace(/\s+/g, ' ');
            const repM = txt.match(/(\d+)\s*回/);
            items.push({ id: tid, title, href, flags, meta: repM ? `${repM[1]}回` : '' });
          });
        } catch (_) {}
      }
      return { total: items.length ? String(items.length) : '', items };
    }
    if (tabKey === 'hot') {
      const d = [1, 3, 7].includes(Number(days)) ? Number(days) : 1;
      const html = await (await fetch(`/bbs/book_list_hot.aspx?days=${d}`, { credentials: 'same-origin', cache: 'no-store' })).text();
      const doc = parseHtmlToDoc(html);
      const items = [];
      const seen = new Set();
      doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
        if (items.length >= 18) return;
        const href = a.getAttribute('href') || '';
        const row = a.closest('.listdata, .line1, .line2, .modern-list-item, div, li') || a.parentElement;
        const { title, flags } = extractHomeItemTitleAndFlags(a, row);
        if (!title || title.length < 2 || seen.has(href)) return;
        seen.add(href);
        const txt = (row?.textContent || '').replace(/\s+/g, ' ');
        const repM = txt.match(/(\d+)\s*回/);
        items.push({ title, href, flags, meta: repM ? `${repM[1]}回` : '' });
      });
      return { total: '', items };
    }
    if (tabKey === 'log') {
      const baseUrl = uid ? `/bbs/book_list_log.aspx?action=my&touserid=${encodeURIComponent(uid)}` : '/bbs/book_list_log.aspx?action=my';
      const items = [];
      const seen = new Set();
      let total = '';
      for (let p = 1; p <= 2 && items.length < 15; p++) {
        const html = await (await fetch(`${baseUrl}&page=${p}`, { credentials: 'same-origin' })).text();
        const doc = parseHtmlToDoc(html);
        if (p === 1) {
          const totalM = (doc.body?.textContent || '').match(/共\s*(\d+)\s*条/);
          if (totalM) total = totalM[1];
        }
        doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
          if (items.length >= 18) return;
          const href = a.getAttribute('href') || '';
          const row = a.closest('.booklog-item, li, div, p') || a.parentElement;
          const rowTxt = (row?.textContent || '').replace(/\s+/g, ' ');
          // 仅保留真正的「回复了帖子」记录，过滤收藏/搜索/打赏等动态（「去看看」）
          const isReply = !!(row && (row.querySelector('.booklog-kind--reply') || /回复了帖子/.test(rowTxt)));
          if (!isReply) return;
          const { title, flags } = extractHomeItemTitleAndFlags(a, row);
          if (!title || title === '去看看' || seen.has(href)) return;
          seen.add(href);
          const timeM = rowTxt.match(/(\d+\s*(?:秒|分钟|小时|天)前|刚刚|\d{2}-\d{2}\s+\d{2}:\d{2}|\d{2}:\d{2})/);
          items.push({ title, href, flags, meta: timeM ? timeM[1] : '' });
        });
      }
      return { total, items };
    }
    const html = await (await fetch('/bbs/history.aspx', { credentials: 'same-origin', cache: 'no-store' })).text();
    const doc = parseHtmlToDoc(html);
    const totalM = (doc.body?.textContent || '').match(/共\s*(\d+)\s*条/);
    const items = [];
    const seen = new Set();
    doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
      if (items.length >= 18) return;
      const href = a.getAttribute('href') || '';
      const row = a.closest('div, li') || a.parentElement;
      const { title, flags } = extractHomeItemTitleAndFlags(a, row);
      if (!title || seen.has(href)) return;
      seen.add(href);
      const rowTxt = (row?.textContent || '').replace(/\s+/g, ' ');
      const timeM = rowTxt.match(/(\d+\s*(?:秒|分钟|小时|天)前|刚刚|\d{2}-\d{2}\s+\d{2}:\d{2})/);
      items.push({ title, href, flags, meta: timeM ? timeM[1] : '' });
    });
    return { total: totalM ? totalM[1] : '', items };
  }

  let homeBankHideTimer = 0;

  function buildHomeBankDetailHtml(bank, href, isSheet = false) {
    if (!bank) {
      return `<div class="yhn-hbp-empty">正在加载妖晶流水...</div>`;
    }
    const todayInNum = Number(bank.todayIn) || 0;
    const todayOutNum = Number(bank.todayOut) || 0;
    const todaySub = todayOutNum > 0 ? `今日支出 -${todayOutNum}` : (bank.todayCount ? `今日 ${bank.todayCount} 笔变动` : '今日暂无变动');
    const monthNet = bank.monthNet || '+0';
    const monthIsOut = String(monthNet).startsWith('-');
    const monthSub = (bank.monthIn || bank.monthOut) ? `收 ${bank.monthIn || '0'} / 支 ${bank.monthOut || '0'}` : '本月收支结余';
    const rowsHtml = (bank.recent || []).length
      ? bank.recent.map((r) => {
          const isOut = r.dir === 'out' || String(r.amount).startsWith('-');
          const sub = r.remark ? `${r.time} · ${r.remark}` : r.time;
          return `<div class="yhn-hbp-row">
            <div class="yhn-hbp-rl">
              <div class="yhn-hbp-act">${escHtml(r.action || '变动')}</div>
              <div class="yhn-hbp-time">${escHtml(sub)}</div>
            </div>
            <div class="yhn-hbp-amt ${isOut ? 'is-out' : 'is-in'}">${escHtml(r.amount)}</div>
          </div>`;
        }).join('')
      : '<div class="yhn-hbp-empty">暂无最近流水</div>';
    return `
      <div class="yhn-hbp-hd">
        <div class="yhn-hbp-title">妖晶收支 <span class="yhn-hbp-sub">${escHtml(bank.monthLabel || '本月')}</span></div>
        ${isSheet ? '' : `<a class="yhn-hbp-all" href="${escHtml(href)}">全部明细 ↗</a>`}
      </div>
      <div class="yhn-hbp-stats">
        <div class="yhn-hbp-stat">
          <div class="yhn-hbp-sl">今日收入</div>
          <div class="yhn-hbp-sv is-accent">+${todayInNum.toLocaleString()}</div>
          <div class="yhn-hbp-sn">${escHtml(todaySub)}</div>
        </div>
        <div class="yhn-hbp-stat">
          <div class="yhn-hbp-sl">本月净入</div>
          <div class="yhn-hbp-sv ${monthIsOut ? 'is-out' : ''}">${escHtml(monthNet)}</div>
          <div class="yhn-hbp-sn">${escHtml(monthSub)}</div>
        </div>
      </div>
      <div class="yhn-hbp-list">${rowsHtml}</div>
    `;
  }

  function hideHomeBankPopover(immediate = false) {
    clearTimeout(homeBankHideTimer);
    if (immediate) {
      document.getElementById('yhn-home-bank-pop')?.remove();
      return;
    }
    homeBankHideTimer = setTimeout(() => {
      document.getElementById('yhn-home-bank-pop')?.remove();
    }, 160);
  }

  function showHomeBankPopover(anchorEl) {
    if (!anchorEl || window.innerWidth <= 680) return;
    clearTimeout(homeBankHideTimer);
    let pop = document.getElementById('yhn-home-bank-pop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'yhn-home-bank-pop';
      pop.className = 'yhn-hbp';
      pop.addEventListener('mouseenter', () => clearTimeout(homeBankHideTimer));
      pop.addEventListener('mouseleave', () => hideHomeBankPopover(false));
      document.body.appendChild(pop);
    }
    pop.dataset.popKind = 'bank';
    const href = anchorEl.getAttribute('href') || '/bbs/banklist.aspx';
    pop.innerHTML = buildHomeBankDetailHtml(homeDashState.bank, href, false);
    const rect = anchorEl.getBoundingClientRect();
    const popW = 312;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
  }

  function closeHomeBankSheet() {
    document.getElementById('yhn-home-bank-mask')?.remove();
  }

  function openHomeBankSheet(href) {
    closeHomeBankSheet();
    const mask = document.createElement('div');
    mask.id = 'yhn-home-bank-mask';
    mask.className = 'yhn-hbs-mask';
    mask.innerHTML = `
      <div class="yhn-hbs" id="yhn-home-bank-sheet">
        <div class="yhn-hbs-bar"></div>
        ${buildHomeBankDetailHtml(homeDashState.bank, href, true)}
        <div class="yhn-hbs-foot">
          <button type="button" class="yhn-hbs-btn is-cancel" data-hbs-close="1">关闭</button>
          <a class="yhn-hbs-btn is-primary" href="${escHtml(href)}">查看全部明细 ↗</a>
        </div>
      </div>
    `;
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.closest('[data-hbs-close]')) {
        stopEvent(e);
        closeHomeBankSheet();
      }
    });
    document.body.appendChild(mask);
  }

  function buildHomeExpDetailHtml(mf, isSheet = false) {
    const expNum = Number(String(mf?.expText || '0').replace(/[^\d]/g, '')) || 0;
    let cur = YH_LEVEL_RULES[0];
    let next = null;
    for (let i = 0; i < YH_LEVEL_RULES.length; i++) {
      if (expNum >= YH_LEVEL_RULES[i].exp) {
        cur = YH_LEVEL_RULES[i];
        next = YH_LEVEL_RULES[i + 1] || null;
      }
    }
    const needExp = next ? Math.max(0, next.exp - expNum) : 0;
    const needReplies = Math.ceil(needExp / 10);
    const needPosts = Math.ceil(needExp / 50);
    const pctNum = next ? Math.min(100, Math.max(0, Number(mf?.expPctNum) || ((expNum - cur.exp) / Math.max(1, next.exp - cur.exp) * 100))) : 100;
    return `
      <div class="yhn-hbp-hd">
        <div class="yhn-hbp-title">升级进度 <span class="yhn-hbp-sub">${escHtml(cur.lv + '级 · ' + cur.title)}</span></div>
        ${isSheet ? '' : `<a class="yhn-hbp-all" href="/bbs/tolvlinfo.aspx">等级规则 ↗</a>`}
      </div>
      ${next ? `
        <div class="yhn-hbp-prog">
          <div class="yhn-hbp-prog-meta"><span>${cur.lv}级 → ${next.lv}级「${escHtml(next.title)}」</span><b>${pctNum.toFixed(1)}%</b></div>
          <div class="yhn-hbp-prog-track"><div class="yhn-hbp-prog-fill" style="width:${pctNum.toFixed(1)}%"></div></div>
        </div>
        <div class="yhn-hbp-stats">
          <div class="yhn-hbp-stat">
            <div class="yhn-hbp-sl">距离升级还差</div>
            <div class="yhn-hbp-sv is-accent">${needExp.toLocaleString()}</div>
            <div class="yhn-hbp-sn">${expNum.toLocaleString()} / ${next.exp.toLocaleString()} 经验</div>
          </div>
          <div class="yhn-hbp-stat">
            <div class="yhn-hbp-sl">按回帖 / 发帖折算</div>
            <div class="yhn-hbp-sv">${needReplies.toLocaleString()} 回</div>
            <div class="yhn-hbp-sn">或发 ${needPosts.toLocaleString()} 帖</div>
          </div>
        </div>
        <div class="yhn-hbp-rules">
          <div class="yhn-hbp-rule"><div class="yhn-hbp-rk">回帖</div><div class="yhn-hbp-rv">+10<em>/</em>+30</div></div>
          <div class="yhn-hbp-rule"><div class="yhn-hbp-rk">发帖</div><div class="yhn-hbp-rv">+50<em>/</em>+100</div></div>
          <div class="yhn-hbp-rule"><div class="yhn-hbp-rk">加精</div><div class="yhn-hbp-rv">+100<em>/</em>+200</div></div>
        </div>
      ` : `<div class="yhn-hbp-empty">已达满级 ${cur.lv}级「${escHtml(cur.title)}」🎉</div>`}
    `;
  }

  function showHomeExpPopover(anchorEl) {
    if (!anchorEl || !homeDashState.myfile || window.innerWidth <= 680) return;
    clearTimeout(homeBankHideTimer);
    let pop = document.getElementById('yhn-home-bank-pop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'yhn-home-bank-pop';
      pop.className = 'yhn-hbp';
      pop.addEventListener('mouseenter', () => clearTimeout(homeBankHideTimer));
      pop.addEventListener('mouseleave', () => hideHomeBankPopover(false));
      document.body.appendChild(pop);
    }
    pop.dataset.popKind = 'exp';
    pop.innerHTML = buildHomeExpDetailHtml(homeDashState.myfile, false);
    const rect = anchorEl.getBoundingClientRect();
    const popW = 312;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
  }

  function openHomeExpSheet() {
    if (!homeDashState.myfile) return;
    closeHomeBankSheet();
    const mask = document.createElement('div');
    mask.id = 'yhn-home-bank-mask';
    mask.className = 'yhn-hbs-mask';
    mask.innerHTML = `
      <div class="yhn-hbs" id="yhn-home-bank-sheet">
        <div class="yhn-hbs-bar"></div>
        ${buildHomeExpDetailHtml(homeDashState.myfile, true)}
        <div class="yhn-hbs-foot">
          <button type="button" class="yhn-hbs-btn is-cancel" data-hbs-close="1">关闭</button>
          <a class="yhn-hbs-btn is-primary" href="/bbs/tolvlinfo.aspx">查看等级规则 ↗</a>
        </div>
      </div>
    `;
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.closest('[data-hbs-close]')) {
        stopEvent(e);
        closeHomeBankSheet();
      }
    });
    document.body.appendChild(mask);
  }

  function renderHomeAssetBarEl(data) {
    const box = document.getElementById('yhn-home-asset');
    if (!box || !data) return;
    const now = new Date();
    const curPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const bank = homeDashState.bank;
    const isSameDay = bank && bank.todayPrefix === curPrefix;
    const todayInNum = bank ? (isSameDay ? (Number(bank.todayIn) || 0) : 0) : null;
    const deltaHtml = todayInNum !== null
      ? `<span class="yhn-hd-delta ${todayInNum > 0 ? 'is-pos' : ''}">+${todayInNum.toLocaleString()}</span>`
      : '';
    const bankTitle = bank
      ? `今日收入 +${todayInNum.toLocaleString()} 妖晶｜本月净入 ${bank.monthNet || '+0'}（悬停/点击看明细）`
      : '查看妖晶明细';
    const openPop = document.getElementById('yhn-home-bank-pop');
    if (openPop) {
      if (openPop.dataset.popKind === 'exp') {
        openPop.innerHTML = buildHomeExpDetailHtml(data, false);
      } else if (bank) {
        openPop.innerHTML = buildHomeBankDetailHtml(bank, data.yaojingHref || '/bbs/banklist.aspx', false);
      }
    }
    box.innerHTML = `
      <div class="yhn-hd-top">
        <div class="yhn-hd-exp-wrap" data-hd-exp="1" title="悬停/点击查看升级倒计时估算">
          <span class="yhn-hd-lv">${escHtml(data.levelText)}</span>
          <span class="yhn-hd-exp">经验<b>${escHtml(data.expText)}</b></span>
          <div class="yhn-hd-bar"><div class="yhn-hd-fill" style="width:${Number(data.expPctNum) || 0}%"></div></div>
          <span class="yhn-hd-pct">${escHtml(data.expPct)}</span>
        </div>
        <button type="button" class="yhn-hd-ref" data-hd-refresh="1" title="实时刷新个人数据">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
        </button>
      </div>
      <div class="yhn-hd-metrics">
        <a class="yhn-hd-m is-accent" data-hd-bank="1" href="${escHtml(data.yaojingHref)}" title="${escHtml(bankTitle)}"><span class="yhn-hd-k">妖晶</span><span class="yhn-hd-v">${escHtml(data.yaojing)}</span>${deltaHtml}</a>
        <a class="yhn-hd-m" href="${escHtml(data.rmbHref)}" title="我的RMB / 充值"><span class="yhn-hd-k">RMB</span><span class="yhn-hd-v">${escHtml(data.rmb)}</span></a>
        <a class="yhn-hd-m" href="${escHtml(data.posts.href)}" title="我的发帖"><span class="yhn-hd-k">帖子</span><span class="yhn-hd-v">${escHtml(data.posts.val)}</span></a>
        <a class="yhn-hd-m" href="${escHtml(data.replies.href)}" title="我的回帖"><span class="yhn-hd-k">回复</span><span class="yhn-hd-v">${escHtml(data.replies.val)}</span></a>
        <a class="yhn-hd-m ${data.inboxUnread > 0 ? 'is-unread' : ''}" data-hd-inbox="1" href="${escHtml(data.inbox.href)}" title="站内信箱"><span class="yhn-hd-k">信箱</span><span class="yhn-hd-v">${escHtml(data.inbox.val)}</span></a>
      </div>
    `;
  }

  function getHomeTabCacheKey(tab = homeDashState.curTab) {
    return tab === 'hot' ? `hot_${homeDashState.hotDays || 1}` : tab;
  }

  function renderHomeWorkbenchList() {
    const wb = document.getElementById('yhn-home-wb');
    if (!wb) return;
    const uid = state.user.uid || '';
    const tab = homeDashState.curTab;
    const days = homeDashState.hotDays || 1;
    const cacheKey = getHomeTabCacheKey(tab);
    const moreUrls = {
      hot: `/bbs/book_list_hot.aspx?days=${days}`,
      unread: '/bbs/book_list.aspx?gettotal=2026&action=new&yhn_unread=1',
      log: uid ? `/bbs/book_list_log.aspx?action=my&touserid=${encodeURIComponent(uid)}` : '/bbs/book_list_log.aspx?action=my',
      hist: '/bbs/history.aspx'
    };
    wb.querySelectorAll('.yhn-r1-tab[data-r1-t]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.r1T === tab);
      const cntEl = b.querySelector('.yhn-r1-cnt');
      const tData = homeDashState.tabs[b.dataset.r1T];
      if (cntEl && tData && tData.total) cntEl.textContent = tData.total;
      if (b.dataset.r1T === 'hot') {
        const mbSpan = b.querySelector('.yhn-r1-t-mb');
        if (mbSpan) {
          const dayLabel = days === 7 ? '周' : `${days}天`;
          mbSpan.textContent = tab === 'hot' ? `热门·${dayLabel}` : '热门';
        }
      }
    });
    const daysWrap = wb.querySelector('.yhn-r1-days');
    if (daysWrap) {
      daysWrap.style.display = tab === 'hot' ? '' : 'none';
      daysWrap.querySelectorAll('[data-r1-days]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.r1Days) === days);
      });
    }
    const moreA = wb.querySelector('.yhn-r1-more');
    if (moreA) moreA.href = moreUrls[tab] || moreUrls.hot;

    const listEl = wb.querySelector('.yhn-r1-list');
    if (!listEl) return;
    const curData = homeDashState.tabs[cacheKey] || (tab === 'hot' && days === 1 ? homeDashState.tabs.hot : null);
    if (!curData) {
      listEl.innerHTML = '<div class="yhn-r1-empty">加载中...</div>';
      return;
    }
    const items = curData.items || [];
    if (!items.length) {
      listEl.innerHTML = `<div class="yhn-r1-empty">${tab === 'unread' ? '近期热门都已看完啦 🎉' : '暂无记录'}</div>`;
      return;
    }
    const enableMarks = state.config.enableReadMarks !== false;
    const enableProgress = !!state.config.enableReadFloorProgress;
    const unreadTabBtn = wb.querySelector('.yhn-r1-tab[data-r1-t="unread"]');
    if (unreadTabBtn) unreadTabBtn.style.display = enableMarks ? '' : 'none';
    if (!enableMarks && homeDashState.curTab === 'unread') {
      homeDashState.curTab = 'hot';
    }
    const readMap = (enableMarks && typeof getReadStateMap === 'function') ? getReadStateMap() : null;
    // 在「未读」标签下实时剔除云端已同步到的已读帖（仅保留本页刚点开过的，避免列表在眼皮底下乱跳）
    const displayItems = (tab === 'unread' && readMap)
      ? items.filter((it) => {
          const tid = it.id || extractTopicIdFromHref(it.href);
          if (!tid || !readMap[tid]) return true;
          return !!(typeof sessionReadTopicIds !== 'undefined' && sessionReadTopicIds.has(tid));
        })
      : items;
    if (tab === 'unread' && unreadTabBtn) {
      const cntEl = unreadTabBtn.querySelector('.yhn-r1-cnt');
      if (cntEl) cntEl.textContent = displayItems.length ? String(displayItems.length) : '';
    }
    if (!displayItems.length) {
      listEl.innerHTML = `<div class="yhn-r1-empty">${tab === 'unread' ? '近期帖子都已看完啦 🎉' : '暂无记录'}</div>`;
      return;
    }
    listEl.innerHTML = displayItems.map((it, idx) => {
      const num = String(idx + 1).padStart(2, '0') + '.';
      const flagsHtml = (it.flags && it.flags.length)
        ? it.flags.map((f) => `<span class="yhn-r1-flag ${escHtml(f.cls)}">${escHtml(f.text)}</span>`).join('')
        : '';
      const locateAttr = (tab === 'log' && uid) ? ` data-locate-uid="${escHtml(uid)}"` : '';
      let readCls = '';
      let readBadgeHtml = '';
      if (readMap && (tab === 'hot' || tab === 'unread')) {
        const tid = it.id || extractTopicIdFromHref(it.href);
        const rec = tid ? readMap[tid] : null;
        if (rec) {
          readCls = ' yhn-is-read';
          const repM = (it.meta || '').match(/(\d+)\s*回/);
          const curRep = repM ? Number(repM[1]) : 0;
          const seenRep = Number(rec.r) || 0;
          if (enableProgress && curRep > seenRep && seenRep > 0) {
            const delta = curRep - seenRep;
            readBadgeHtml = `<span class="yhn-new-rep-badge" title="上次浏览后新增 ${delta} 条回复">+${delta}</span>`;
          } else {
            readBadgeHtml = `<span class="yhn-read-tag">已读</span>`;
          }
        }
      }
      return `<a class="yhn-r1-row${readCls}" href="${escHtml(it.href)}"${locateAttr}><span class="yhn-r1-num ${tab === 'hot' && idx < 3 ? 'is-top' : ''}">${num}</span>${flagsHtml}<span class="yhn-r1-t">${escHtml(it.title)}</span>${readBadgeHtml}${it.meta ? `<span class="yhn-r1-m">${escHtml(it.meta)}</span>` : ''}</a>`;
    }).join('');
  }

  async function refreshHomeDashboard(forceTab = false, showSpin = false) {
    if (state.pageInfo.pageType !== PageType.Home || !state.user.isLogin) return;
    const showAsset = state.config.enableHomeAssetBar !== false;
    const showWb = state.config.enableHomeWorkbench !== false;
    if (!showAsset && !showWb) return;
    const now = Date.now();
    if (showSpin && now - homeDashState.lastRefreshAt < 2500) return;
    homeDashState.lastRefreshAt = now;
    const refBtn = document.querySelector('#yhn-home-asset [data-hd-refresh]');
    if (showSpin && refBtn) refBtn.classList.add('is-spin');
    try {
      if (showAsset) {
        const needBank = forceTab || !homeDashState.bank || (now - (homeDashState.bankTs || 0) > 60000);
        const [mf, bk] = await Promise.all([
          fetchHomeMyfileData(),
          needBank ? fetchHomeBankData().catch(() => homeDashState.bank) : Promise.resolve(homeDashState.bank)
        ]);
        homeDashState.myfile = mf;
        if (bk) {
          homeDashState.bank = bk;
          if (needBank) homeDashState.bankTs = Date.now();
        }
        renderHomeAssetBarEl(mf);
        if (typeof updateDockInboxBadge === 'function') updateDockInboxBadge(mf.inboxUnread);
      }
      if (showWb) {
        if (typeof syncCloudReadHistoryQuick === 'function') {
          await syncCloudReadHistoryQuick(!!forceTab);
        }
        const tab = homeDashState.curTab;
        const cKey = getHomeTabCacheKey(tab);
        if (forceTab || !homeDashState.tabs[cKey] || (now - (homeDashState.tabTs[cKey] || 0) > 60000)) {
          if (forceTab && tab === 'unread' && typeof sessionReadTopicIds !== 'undefined') sessionReadTopicIds.clear();
          const td = await fetchHomeTabData(tab, homeDashState.hotDays, !!forceTab);
          homeDashState.tabs[cKey] = td;
          homeDashState.tabTs[cKey] = Date.now();
          if (tab === 'hot' && homeDashState.hotDays === 1) homeDashState.tabs.hot = td;
          renderHomeWorkbenchList();
        }
      }
      saveHomeDashCache();
    } catch (_) {
    } finally {
      const btn = document.querySelector('#yhn-home-asset [data-hd-refresh]');
      if (btn) btn.classList.remove('is-spin');
    }
  }

  let homeDashRefreshTimer = 0;
  function scheduleHomeDashboardRefresh() {
    if (state.pageInfo.pageType !== PageType.Home) return;
    if (state.config.enableHomeAssetBar === false && state.config.enableHomeWorkbench === false) return;
    clearTimeout(homeDashRefreshTimer);
    homeDashRefreshTimer = setTimeout(() => refreshHomeDashboard(homeDashState.curTab === 'log', false), 600);
  }

  function unmountHomeAssetBar() {
    document.body.classList.remove('yhn-has-home-dash');
    document.getElementById('yhn-home-asset')?.remove();
    hideHomeBankPopover(true);
    closeHomeBankSheet();
  }

  function unmountHomeWorkbench() {
    const split = document.getElementById('yhn-home-split');
    if (split) {
      const left = split.querySelector('.yhn-hs-left');
      if (left) {
        left.querySelector('.yhn-hs-left-nav')?.remove();
        while (left.firstChild) split.parentNode.insertBefore(left.firstChild, split);
      }
      split.remove();
    }
  }

  function syncHomeDashboard() {
    if (state.pageInfo.pageType !== PageType.Home || window.self !== window.top) return;
    const showAsset = state.user.isLogin && state.config.enableHomeAssetBar !== false;
    const showWb = state.user.isLogin && state.config.enableHomeWorkbench !== false;
    if (!showAsset) unmountHomeAssetBar();
    if (!showWb) unmountHomeWorkbench();
    if (!showAsset && !showWb) return;

    // 先从本地缓存 0ms 瞬时渲染，彻底零闪烁
    const cached = loadHomeDashCache();
    if (cached && !homeDashState.myfile && cached.myfile) homeDashState.myfile = cached.myfile;
    if (cached && !homeDashState.bank && cached.bank) homeDashState.bank = cached.bank;
    if (cached && cached.tabs) {
      ['hot', 'hot_1', 'hot_3', 'hot_7', 'log', 'hist'].forEach((k) => {
        if (!homeDashState.tabs[k] && cached.tabs[k]) homeDashState.tabs[k] = cached.tabs[k];
      });
    }

    // 1. 顶部 Logo 右侧个人资产条
    if (showAsset) {
      const logoEl = document.querySelector('.logo');
      if (logoEl) {
        document.body.classList.add('yhn-has-home-dash');
        let assetEl = document.getElementById('yhn-home-asset');
        if (!assetEl) {
          assetEl = document.createElement('div');
          assetEl.id = 'yhn-home-asset';
          assetEl.className = 'yhn-hd';
          assetEl.addEventListener('click', (e) => {
            if (e.target.closest('[data-hd-refresh]')) {
              stopEvent(e);
              refreshHomeDashboard(true, true);
              return;
            }
            const inboxA = e.target.closest('[data-hd-inbox]');
            if (inboxA && state.config.takeOverInbox !== false) {
              stopEvent(e);
              openInboxModal(inboxA.getAttribute('href') || '/bbs/messagelist.aspx');
              return;
            }
            const expWrap = e.target.closest('[data-hd-exp]');
            if (expWrap && window.innerWidth <= 680) {
              stopEvent(e);
              openHomeExpSheet();
              return;
            }
            const bankA = e.target.closest('[data-hd-bank]');
            if (bankA && window.innerWidth <= 680) {
              stopEvent(e);
              openHomeBankSheet(bankA.getAttribute('href') || '/bbs/banklist.aspx');
              if (!homeDashState.bank) {
                fetchHomeBankData().then((bk) => {
                  homeDashState.bank = bk;
                  homeDashState.bankTs = Date.now();
                  saveHomeDashCache();
                  renderHomeAssetBarEl(homeDashState.myfile);
                  if (document.getElementById('yhn-home-bank-mask')) {
                    openHomeBankSheet(bankA.getAttribute('href') || '/bbs/banklist.aspx');
                  }
                }).catch(() => {});
              }
            }
          });
          assetEl.addEventListener('mouseover', (e) => {
            const bankA = e.target.closest('[data-hd-bank]');
            if (bankA && window.innerWidth > 680) {
              showHomeBankPopover(bankA);
              return;
            }
            const expWrap = e.target.closest('[data-hd-exp]');
            if (expWrap && window.innerWidth > 680) {
              showHomeExpPopover(expWrap);
            }
          });
          assetEl.addEventListener('mouseout', (e) => {
            const trig = e.target.closest('[data-hd-bank], [data-hd-exp]');
            if (trig && (!e.relatedTarget || !trig.contains(e.relatedTarget))) {
              hideHomeBankPopover(false);
            }
          });
          logoEl.appendChild(assetEl);
        }
        if (homeDashState.myfile) {
          renderHomeAssetBarEl(homeDashState.myfile);
        } else {
          assetEl.innerHTML = '<div class="yhn-hd-top"><span class="yhn-hd-exp">正在同步个人数据...</span></div>';
        }
      }
    }

    // 2. 帖子列表左右对齐双栏（左栏新增与右栏齐平的「最新回复」标头）
    if (showWb && !document.getElementById('yhn-home-split')) {
      const listEl = document.querySelector('body > .list');
      if (listEl) {
        const nextForm = listEl.nextElementSibling && listEl.nextElementSibling.tagName === 'FORM' ? listEl.nextElementSibling : null;
        const split = document.createElement('div');
        split.id = 'yhn-home-split';
        split.className = 'yhn-hs-wrap';

        const left = document.createElement('div');
        left.className = 'yhn-hs-left';
        const leftNav = document.createElement('div');
        leftNav.className = 'yhn-hs-left-nav';
        leftNav.innerHTML = `
          <div class="yhn-r1-tabs"><span class="yhn-r1-tab is-active" style="cursor:default">最新回复</span></div>
          <a class="yhn-r1-more" href="/bbs/book_list.aspx?gettotal=2026&action=new">新帖 ↗</a>
        `;

        listEl.parentNode.insertBefore(split, listEl);
        left.appendChild(leftNav);
        left.appendChild(listEl);
        if (nextForm) left.appendChild(nextForm);
        split.appendChild(left);

        const wb = document.createElement('div');
        wb.id = 'yhn-home-wb';
        wb.className = 'yhn-wb';
        wb.innerHTML = `
          <div class="yhn-r1-nav">
            <div class="yhn-r1-tabs">
              <button type="button" class="yhn-r1-tab is-active" data-r1-t="hot"><span class="yhn-r1-t-pc">热门</span><span class="yhn-r1-t-mb">热门</span></button>
              <button type="button" class="yhn-r1-tab" data-r1-t="unread"><span class="yhn-r1-t-pc">未读</span><span class="yhn-r1-t-mb">未读</span><span class="yhn-r1-cnt"></span></button>
              <button type="button" class="yhn-r1-tab" data-r1-t="log"><span class="yhn-r1-t-pc">我的回复</span><span class="yhn-r1-t-mb">我回</span><span class="yhn-r1-cnt"></span></button>
              <button type="button" class="yhn-r1-tab" data-r1-t="hist"><span class="yhn-r1-t-pc">足迹</span><span class="yhn-r1-t-mb">足迹</span><span class="yhn-r1-cnt"></span></button>
            </div>
            <div class="yhn-r1-days" title="切换热门榜单时间范围">
              <button type="button" class="yhn-r1-day is-active" data-r1-days="1">1天</button>
              <button type="button" class="yhn-r1-day" data-r1-days="3">3天</button>
              <button type="button" class="yhn-r1-day" data-r1-days="7">周</button>
            </div>
            <a class="yhn-r1-more" href="/bbs/book_list_hot.aspx?days=1">全部 ↗</a>
          </div>
          <div class="yhn-r1-list"></div>
        `;
        wb.addEventListener('click', async (e) => {
          const dayBtn = e.target.closest('[data-r1-days]');
          if (dayBtn) {
            stopEvent(e);
            const nextDays = Number(dayBtn.dataset.r1Days) || 1;
            if (homeDashState.hotDays === nextDays && homeDashState.curTab === 'hot') return;
            homeDashState.curTab = 'hot';
            homeDashState.hotDays = nextDays;
            renderHomeWorkbenchList();
            const cKey = getHomeTabCacheKey('hot');
            const now = Date.now();
            if (!homeDashState.tabs[cKey] || (now - (homeDashState.tabTs[cKey] || 0) > 60000)) {
              try {
                const td = await fetchHomeTabData('hot', nextDays);
                homeDashState.tabs[cKey] = td;
                homeDashState.tabTs[cKey] = Date.now();
                if (nextDays === 1) homeDashState.tabs.hot = td;
                renderHomeWorkbenchList();
                saveHomeDashCache();
              } catch (_) {}
            }
            return;
          }
          const btn = e.target.closest('[data-r1-t]');
          if (!btn) return;
          stopEvent(e);
          const nextTab = btn.dataset.r1T;
          // 手机端再次点击已选中的「热门」标签，循环切换 1天 -> 3天 -> 周
          if (nextTab === 'hot' && homeDashState.curTab === 'hot' && window.innerWidth <= 680) {
            const cycle = [1, 3, 7];
            const nextDays = cycle[(cycle.indexOf(homeDashState.hotDays) + 1) % cycle.length];
            homeDashState.hotDays = nextDays;
            renderHomeWorkbenchList();
            showToast(`已切换：${nextDays === 7 ? '近一周' : `近${nextDays}天`}热门`, 'info');
            const cKey = getHomeTabCacheKey('hot');
            const now = Date.now();
            if (!homeDashState.tabs[cKey] || (now - (homeDashState.tabTs[cKey] || 0) > 60000)) {
              try {
                const td = await fetchHomeTabData('hot', nextDays);
                homeDashState.tabs[cKey] = td;
                homeDashState.tabTs[cKey] = Date.now();
                if (nextDays === 1) homeDashState.tabs.hot = td;
                renderHomeWorkbenchList();
                saveHomeDashCache();
              } catch (_) {}
            }
            return;
          }
          // 再次点击已选中的「未读」标签，立即强制同步云端足迹并拉取最新未读帖（剔除本端/另一端刚看过的）
          if (nextTab === 'unread' && homeDashState.curTab === 'unread') {
            if (typeof sessionReadTopicIds !== 'undefined') sessionReadTopicIds.clear();
            homeDashState.tabs.unread = null;
            homeDashState.tabTs.unread = 0;
            renderHomeWorkbenchList();
            try {
              const td = await fetchHomeTabData('unread', homeDashState.hotDays, true);
              homeDashState.tabs.unread = td;
              homeDashState.tabTs.unread = Date.now();
              renderHomeWorkbenchList();
              showToast('已同步云端足迹并刷新未读', 'info');
            } catch (_) {}
            return;
          }
          homeDashState.curTab = nextTab;
          renderHomeWorkbenchList();
          const cKey = getHomeTabCacheKey(nextTab);
          const now = Date.now();
          const staleMs = nextTab === 'unread' ? 20000 : 60000;
          if (!homeDashState.tabs[cKey] || (now - (homeDashState.tabTs[cKey] || 0) > staleMs)) {
            try {
              const td = await fetchHomeTabData(nextTab, homeDashState.hotDays, false);
              homeDashState.tabs[cKey] = td;
              homeDashState.tabTs[cKey] = Date.now();
              if (nextTab === 'hot' && homeDashState.hotDays === 1) homeDashState.tabs.hot = td;
              renderHomeWorkbenchList();
              saveHomeDashCache();
            } catch (_) {}
          }
        });
        split.appendChild(wb);
      }
    }

    if (showWb) renderHomeWorkbenchList();
    refreshHomeDashboard(false, false);

    if (!homeDashState.visBound) {
      homeDashState.visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          if (typeof syncCloudReadHistoryQuick === 'function') syncCloudReadHistoryQuick(false);
          if (Date.now() - homeDashState.lastRefreshAt > 45000) {
            refreshHomeDashboard(false, false);
          }
        }
      });
    }
  }

  // ==================== 底部悬浮胶囊快捷导航 ====================
  function closeAllDockMenus() {
    let closed = false;
    document.querySelectorAll('.yhn-dock-pop.is-open').forEach((menu) => {
      menu.classList.remove('is-open');
      closed = true;
    });
    document.querySelectorAll('[data-dock-toggle][aria-expanded="true"]').forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
    });
    return closed;
  }

  function renderBottomNav() {
    if (!bottomNavBar) return;
    const enabled = window.self === window.top && state.config.showTopNav !== false;
    if (!enabled) {
      bottomNavBar.style.display = 'none';
      bottomNavBar.innerHTML = '';
      if (appRoot) appRoot.querySelectorAll('.yhn-dock-more-pop').forEach((el) => el.remove());
      document.body.classList.remove('yhn-has-bottomnav');
      return;
    }

    const pathname = (location.pathname || '').toLowerCase();
    const params = new URLSearchParams(location.search || '');
    const action = (params.get('action') || '').toLowerCase();
    const classid = params.get('classid') || '';
    const uid = state.user.uid || '';

    const isHome = pathname === '/' || pathname === '/default.aspx';
    const isUnreadPage = pathname.includes('/bbs/book_list.aspx') && params.get('yhn_unread') === '1';
    const isNew = pathname.includes('/bbs/book_list.aspx') && action === 'new' && (!classid || classid === '0') && !isUnreadPage;
    const isHot = (pathname.includes('/bbs/book_list.aspx') && action === 'hot') || pathname.includes('/bbs/book_list_hot.aspx');
    const isBoards = pathname === '/bbs/' || pathname === '/bbs/default.aspx' ||
      pathname.includes('/bbs/list.aspx') || pathname.includes('/bbs/book_list_rank.aspx') ||
      (pathname.includes('/bbs/book_list.aspx') && action === 'new' && !!classid && classid !== '0');
    const isFav = pathname.includes('/bbs/favlist.aspx');
    const isInbox = pathname.includes('/bbs/messagelist.aspx');
    const isMy = pathname.includes('/myfile.aspx') || pathname.includes('/bbs/book_re_my.aspx') ||
      (pathname.includes('/bbs/userinfo.aspx') && !!uid && params.get('touserid') === uid);
    const isPost = pathname.includes('/wapindex.aspx');
    const isSearch = pathname.includes('/bbs/book_list_search.aspx');
    const isMore = isBoards || isInbox || isMy || isPost || isSearch;

    const myPostsUrl = uid ? `/bbs/book_list_search.aspx?action=search&key=${encodeURIComponent(uid)}&type=pub` : '/myfile.aspx';
    const myRepliesUrl = uid ? `/bbs/book_re_my.aspx?action=class&touserid=${encodeURIComponent(uid)}` : '/myfile.aspx';
    const mySpaceUrl = uid ? `/bbs/userinfo.aspx?touserid=${encodeURIComponent(uid)}` : '/myfile.aspx';

    const boardsHtml = `
      <a href="/bbs/">全部板块</a>
      <a href="/bbs/book_list.aspx?action=new&classid=177">妖火茶馆</a>
      <a href="/bbs/list.aspx?classid=201">资源共享</a>
      <a href="/bbs/list.aspx?classid=197">综合技术</a>
      <a href="/bbs/book_list.aspx?action=new&classid=213">悬赏问答</a>
      <a href="/bbs/book_list.aspx?action=new&classid=204">活动线报</a>
      <a href="/bbs/list.aspx?classid=203">免流专区</a>
      <a href="/bbs/book_list_hot.aspx?days=7">热门周榜</a>
      <a href="/bbs/book_list_rank.aspx">风云榜</a>
    `;
    const searchFormHtml = (extraClass = '') => `
      <form class="yhn-dock-search${extraClass}" action="/bbs/book_list_search.aspx" method="get">
        <input type="hidden" name="action" value="search" />
        <input type="hidden" name="type" value="title" />
        <input type="hidden" name="classid" value="0" />
        <input type="search" name="key" placeholder="搜索帖子标题..." autocomplete="off" />
        <button type="submit">搜索</button>
      </form>
    `;

    bottomNavBar.innerHTML = `
      <a class="yhn-dock-item${isHome ? ' active' : ''}" href="/">首页</a>
      <a class="yhn-dock-item${isNew ? ' active' : ''}" href="/bbs/book_list.aspx?gettotal=2026&action=new">新帖</a>
      <a class="yhn-dock-item${isHot ? ' active' : ''}" href="/bbs/book_list.aspx?action=hot&classid=0&days=1">热门</a>
      ${state.config.enableReadMarks !== false ? `<a class="yhn-dock-item${isUnreadPage ? ' active' : ''}" href="/bbs/book_list.aspx?gettotal=2026&action=new&yhn_unread=1">未读</a>` : ''}
      <span class="yhn-dock-drop yhn-dock-pc-only">
        <button type="button" class="yhn-dock-item${isBoards ? ' active' : ''}" data-dock-toggle="boards" aria-expanded="false">板块 ▴</button>
        <div class="yhn-dock-pop" data-dock-menu="boards">${boardsHtml}</div>
      </span>
      <span class="yhn-dock-sep yhn-dock-pc-only"></span>
      <a class="yhn-dock-item${isFav ? ' active' : ''}" href="/bbs/favlist.aspx">收藏</a>
      <a class="yhn-dock-item yhn-dock-inbox-item${isInbox ? ' active' : ''}" href="/bbs/messagelist.aspx?types=0" data-dock-inbox="1">信箱</a>
      <span class="yhn-dock-drop yhn-dock-pc-only">
        <button type="button" class="yhn-dock-item${isMy ? ' active' : ''}" data-dock-toggle="mine" aria-expanded="false">我的 ▴</button>
        <div class="yhn-dock-pop" data-dock-menu="mine">
          <a href="/myfile.aspx">我的地盘</a>
          <a href="${escHtml(myPostsUrl)}">我的发帖</a>
          <a href="${escHtml(myRepliesUrl)}">我的回帖</a>
          <a href="${escHtml(mySpaceUrl)}">个人空间</a>
          <a href="/bbs/FriendList.aspx?friendtype=0">好友列表</a>
        </div>
      </span>
      <a class="yhn-dock-item yhn-dock-pc-only${isPost ? ' active' : ''}" href="/wapindex.aspx?classid=206">发帖</a>
      <button type="button" class="yhn-dock-item${isSearch ? ' active' : ''}" data-dock-toggle="search" aria-label="搜索帖子" title="搜索帖子" aria-expanded="false">搜</button>
      <span class="yhn-dock-sep yhn-dock-pc-only"></span>
      <button type="button" class="yhn-dock-item yhn-dock-pc-only${state.updateInfo && state.updateInfo.hasUpdate ? ' has-update' : ''}" data-dock-setting="1" title="${escHtml(FAB_LABEL)} 设置">⚙</button>
      <button type="button" class="yhn-dock-item yhn-dock-mb-only${isMore ? ' active' : ''}${state.updateInfo && state.updateInfo.hasUpdate ? ' has-update' : ''}" data-dock-toggle="more" aria-expanded="false">更多 ▴</button>
    `;

    if (appRoot) {
      appRoot.querySelectorAll('.yhn-dock-more-pop, .yhn-dock-search-pop').forEach((el) => el.remove());
      const searchPop = document.createElement('div');
      searchPop.className = 'yhn-dock-pop yhn-dock-search-pop';
      searchPop.dataset.dockMenu = 'search';
      searchPop.innerHTML = searchFormHtml();
      appRoot.appendChild(searchPop);
      const morePop = document.createElement('div');
      morePop.className = 'yhn-dock-pop yhn-dock-more-pop';
      morePop.dataset.dockMenu = 'more';
      morePop.innerHTML = `
        ${searchFormHtml(' yhn-dock-more-search')}
        <div class="yhn-dock-more-sec">
          <div class="yhn-dock-more-title">我的</div>
          <div class="yhn-dock-more-grid">
            <a href="/myfile.aspx">我的地盘</a>
            <a href="${escHtml(myPostsUrl)}">我的发帖</a>
            <a href="${escHtml(myRepliesUrl)}">我的回帖</a>
            <a href="/bbs/history.aspx">浏览足迹</a>
            <a href="/bbs/FriendList.aspx?friendtype=0">好友列表</a>
            <a href="/bbs/messagelist.aspx?types=0" data-dock-inbox="1">站内信箱</a>
            <a href="${escHtml(mySpaceUrl)}">个人空间</a>
            <a href="/wapindex.aspx?classid=206">发表新帖</a>
            <a href="javascript:void(0)" data-dock-setting="1">⚙ 脚本设置</a>
          </div>
        </div>
        <div class="yhn-dock-more-sec">
          <div class="yhn-dock-more-title">常用板块</div>
          <div class="yhn-dock-more-grid">${boardsHtml}</div>
        </div>
      `;
      appRoot.insertBefore(morePop, bottomNavBar.nextSibling);
    }

    bottomNavBar.style.display = 'flex';
    document.body.classList.add('yhn-has-bottomnav');
    updateDockInboxBadge(detectPageInboxUnread());
  }

  // ==================== 妖友悬浮名片（PC 悬停 / 手机底部抽屉） ====================
  gmAddStyle(`
    /* 妖友悬浮名片 */
    .yhn-uc-pop {
      position: fixed; z-index: 2147483010; width: 304px;
      background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%);
      border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 14px;
      box-shadow: 0 14px 36px -6px rgba(15, 23, 42, 0.14), 0 4px 12px -2px rgba(15, 23, 42, 0.05);
      padding: 14px; box-sizing: border-box; color: #1f2937;
      line-height: 1.35 !important; letter-spacing: 0 !important;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      animation: yhnHbpIn 0.14s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .yhn-uc-pop * { box-sizing: border-box; letter-spacing: 0 !important; }
    .yhn-uc-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; line-height: 1.3 !important; }
    .yhn-uc-ava {
      width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      color: #fff; font-size: 16px; font-weight: 700; line-height: 1 !important;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);
    }
    .yhn-uc-idwrap { min-width: 0; flex: 1; }
    .yhn-uc-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; line-height: 1.3 !important; }
    .yhn-uc-name { font-size: 14.5px; font-weight: 700; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-uc-uid { font-size: 11px; color: #94a3b8; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .yhn-uc-sub { display: flex; align-items: center; gap: 5px; margin-top: 3px; font-size: 11.5px; color: #64748b; line-height: 1.25 !important; }
    .yhn-uc-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; background: #94a3b8; vertical-align: middle; margin-right: 2px; }
    .yhn-uc-dot.is-on { background: #10b981; box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.22); }
    .yhn-uc-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 11px; }
    .yhn-uc-cell { background: rgba(15, 23, 42, 0.03); border: 1px solid rgba(15, 23, 42, 0.045); border-radius: 9px; padding: 7px 4px; text-align: center; }
    .yhn-uc-cv { font-size: 13px; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums; line-height: 1.25 !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .yhn-uc-ck { font-size: 10.5px; color: #64748b; margin-top: 2px; line-height: 1.2 !important; }
    .yhn-uc-logs { border-top: 1px solid rgba(15, 23, 42, 0.06); padding-top: 8px; margin-bottom: 11px; display: flex; flex-direction: column; gap: 2px; }
    .yhn-uc-log-hd { font-size: 10.5px; color: #94a3b8; font-weight: 600; margin-bottom: 3px; line-height: 1.2 !important; }
    .yhn-uc-log-a {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font-size: 12px; line-height: 1.4 !important; color: #334155 !important; text-decoration: none !important;
      padding: 4px 6px; border-radius: 6px; transition: background 0.12s, color 0.12s;
    }
    .yhn-uc-log-a:hover { background: rgba(15, 23, 42, 0.04); color: #0f766e !important; }
    .yhn-uc-log-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .yhn-uc-log-m { font-size: 10.5px; color: #94a3b8; flex-shrink: 0; }
    .yhn-uc-acts-main { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; margin-bottom: 8px; }
    .yhn-uc-acts-sub {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px;
      padding-top: 8px; border-top: 1px solid rgba(15, 23, 42, 0.06);
    }
    .yhn-uc-btn {
      width: 100%; height: 32px; padding: 0 8px; border-radius: 9px; line-height: 1 !important;
      border: 1px solid rgba(15, 23, 42, 0.09); background: #f8fafc; color: #1e293b !important;
      font-size: 12.5px; font-weight: 600; cursor: pointer; text-decoration: none !important;
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      font-family: inherit; transition: background 0.14s, border-color 0.14s, color 0.14s; white-space: nowrap;
    }
    .yhn-uc-btn.is-ghost { background: transparent; border-color: transparent; font-weight: 500; font-size: 11.5px; height: 26px; border-radius: 7px; color: #64748b !important; }
    .yhn-uc-btn:hover { background: rgba(15, 23, 42, 0.05); border-color: rgba(15, 23, 42, 0.12); color: #0f766e !important; }
    .yhn-uc-btn.is-ghost:hover { background: rgba(15, 23, 42, 0.045); border-color: transparent; color: #0f766e !important; }
    .yhn-uc-btn.is-primary { background: #0d9488; border-color: #0d9488; color: #ffffff !important; }
    .yhn-uc-btn.is-primary:hover { background: #0f766e; border-color: #0f766e; color: #ffffff !important; }

    /* 暗色适配 */
    html.yh-theme-dark .yhn-uc-pop { background: rgba(24, 24, 27, 0.96); border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55); }
    html.yh-theme-dark .yhn-uc-name, html.yh-theme-dark .yhn-uc-cv { color: #f4f4f5; }
    html.yh-theme-dark .yhn-uc-cell { background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.06); }
    html.yh-theme-dark .yhn-uc-logs, html.yh-theme-dark .yhn-uc-acts-sub { border-top-color: rgba(255, 255, 255, 0.08); }
    html.yh-theme-dark .yhn-uc-log-a { color: #d4d4d8 !important; }
    html.yh-theme-dark .yhn-uc-log-a:hover { background: rgba(255, 255, 255, 0.06); color: #2dd4bf !important; }
    html.yh-theme-dark .yhn-uc-btn { background: #27272a; border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7 !important; }
    html.yh-theme-dark .yhn-uc-btn.is-ghost { background: transparent; border-color: transparent; color: #a1a1aa !important; }
    html.yh-theme-dark .yhn-uc-btn.is-ghost:hover { background: rgba(255, 255, 255, 0.07); color: #2dd4bf !important; }
    html.yh-theme-dark .yhn-uc-btn.is-primary { background: #0d9488; border-color: #0d9488; color: #ffffff !important; }

    /* 长按/划词精准复制隔离：避免选区误带入用户名、楼层号、按钮等干扰元素 */
    .yhn-post-title,
    .yhn-html-body,
    .yhn-post-content-body {
      user-select: text !important;
      -webkit-user-select: text !important;
      -webkit-touch-callout: default !important;
    }
    .yhn-author,
    .yhn-mb-meta-bar,
    .yhn-post-meta,
    .yhn-breadcrumb,
    .yhn-toolbar,
    .yhn-dup-bar,
    .yhn-expand-line,
    .yhn-reply-to-tag,
    .yhn-floor,
    .yhn-badge {
      user-select: none !important;
      -webkit-user-select: none !important;
    }
    .yhn-copy-floor-btn { opacity: 0.72; }
    .yhn-copy-floor-btn:hover { opacity: 1; }
    .yhn-sel-bar {
      position: fixed; z-index: 2147483015;
      display: inline-flex; align-items: center; gap: 2px; padding: 3px;
      background: #18181b; color: #f4f4f5; border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.24);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      line-height: 1 !important; letter-spacing: 0 !important;
      animation: yhnHbpIn 0.12s ease-out;
    }
    .yhn-sel-btn {
      border: none; background: transparent; color: #f4f4f5; font-size: 12px; font-weight: 500;
      padding: 5px 9px; border-radius: 6px; cursor: pointer; white-space: nowrap; font-family: inherit;
      line-height: 1 !important; transition: background 0.12s;
    }
    .yhn-sel-btn:hover { background: rgba(255, 255, 255, 0.14); }
    .yhn-sel-sep { width: 1px; height: 12px; background: rgba(255, 255, 255, 0.16); }

    /* 云端+本地已读标记与新回复 +N 增量 */
    .yhn-is-read,
    .yhn-is-read a { color: #8e8e93 !important; }
    html.yh-theme-dark .yhn-is-read,
    html.yh-theme-dark .yhn-is-read a { color: #71717a !important; }
    .yhn-read-tag {
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 500; line-height: 1; letter-spacing: 0 !important;
      padding: 2px 4px; border-radius: 4px; margin-left: 4px; flex-shrink: 0;
      background: rgba(142, 142, 147, 0.12); color: #8e8e93; vertical-align: middle;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    html.yh-theme-dark .yhn-read-tag { background: rgba(255, 255, 255, 0.08); color: #71717a; }
    .yhn-new-rep-badge {
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10.5px; font-weight: 700; line-height: 1; letter-spacing: 0 !important;
      padding: 2px 6px; border-radius: 999px; margin-left: 5px; flex-shrink: 0;
      background: rgba(13, 148, 136, 0.13); color: #0f766e; vertical-align: middle;
      font-variant-numeric: tabular-nums;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    html.yh-theme-dark .yhn-new-rep-badge { background: rgba(45, 212, 191, 0.16); color: #2dd4bf; }
    @media (prefers-color-scheme: dark) {
      html.yh-theme-system .yhn-uc-pop { background: rgba(24, 24, 27, 0.96); border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55); }
      html.yh-theme-system .yhn-uc-name, html.yh-theme-system .yhn-uc-cv { color: #f4f4f5; }
      html.yh-theme-system .yhn-uc-cell { background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.06); }
      html.yh-theme-system .yhn-uc-logs, html.yh-theme-system .yhn-uc-acts-sub { border-top-color: rgba(255, 255, 255, 0.08); }
      html.yh-theme-system .yhn-uc-log-a { color: #d4d4d8 !important; }
      html.yh-theme-system .yhn-uc-log-a:hover { background: rgba(255, 255, 255, 0.06); color: #2dd4bf !important; }
      html.yh-theme-system .yhn-uc-btn { background: #27272a; border-color: rgba(255, 255, 255, 0.10); color: #e4e4e7 !important; }
      html.yh-theme-system .yhn-uc-btn.is-ghost { background: transparent; border-color: transparent; color: #a1a1aa !important; }
      html.yh-theme-system .yhn-uc-btn.is-primary { background: #0d9488; border-color: #0d9488; color: #ffffff !important; }
      html.yh-theme-system .yhn-is-read, html.yh-theme-system .yhn-is-read a { color: #71717a !important; }
      html.yh-theme-system .yhn-read-tag { background: rgba(255, 255, 255, 0.08); color: #71717a; }
      html.yh-theme-system .yhn-new-rep-badge { background: rgba(45, 212, 191, 0.16); color: #2dd4bf; }
    }
    .yhn-beta-tag {
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 700; line-height: 1; letter-spacing: 0.3px;
      padding: 2px 5px; border-radius: 5px; margin-left: 4px; vertical-align: middle;
      background: rgba(245, 158, 11, 0.14); color: #b45309;
    }
    #yh-next-app.yhn-dark .yhn-beta-tag { background: rgba(251, 191, 36, 0.18); color: #fbbf24; }
    .yhn-new-jump-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      margin: 8px 14px 2px; padding: 7px 10px 7px 12px; border-radius: 10px;
      background: rgba(13, 148, 136, 0.07); border: 1px solid rgba(13, 148, 136, 0.16);
      font-size: 12.5px; color: #0f766e;
    }
    .yhn-new-jump-info { display: inline-flex; align-items: center; gap: 3px; }
    .yhn-new-jump-bar b { font-weight: 700; }
    .yhn-new-jump-acts { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
    .yhn-new-jump-btn {
      border: 1px solid rgba(13, 148, 136, 0.24); background: rgba(255, 255, 255, 0.85); color: #0f766e;
      font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 7px; cursor: pointer;
      line-height: 1.3; font-family: inherit; white-space: nowrap; transition: background 0.14s, color 0.14s;
    }
    .yhn-new-jump-btn:hover { background: #ffffff; border-color: #0d9488; }
    .yhn-new-jump-btn.is-primary, .yhn-new-jump-btn.is-active { background: #0d9488; border-color: #0d9488; color: #ffffff; }
    .yhn-new-jump-btn.is-primary:hover, .yhn-new-jump-btn.is-active:hover { background: #0f766e; }
    .yhn-floor-new-pill {
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 700; line-height: 1; padding: 2px 4px; border-radius: 4px;
      background: rgba(13, 148, 136, 0.14); color: #0f766e; margin-right: 4px; vertical-align: middle;
    }
    .yhn-comment.is-new-unread { box-shadow: inset 2.5px 0 0 rgba(13, 148, 136, 0.55); }
    #yh-next-app.yhn-dark .yhn-new-jump-bar { background: rgba(45, 212, 191, 0.09); border-color: rgba(45, 212, 191, 0.22); color: #2dd4bf; }
    #yh-next-app.yhn-dark .yhn-new-jump-btn { background: rgba(255, 255, 255, 0.07); border-color: rgba(45, 212, 191, 0.28); color: #2dd4bf; }
    #yh-next-app.yhn-dark .yhn-new-jump-btn.is-primary, #yh-next-app.yhn-dark .yhn-new-jump-btn.is-active { background: #0d9488; border-color: #0d9488; color: #ffffff; }
    #yh-next-app.yhn-dark .yhn-floor-new-pill { background: rgba(45, 212, 191, 0.18); color: #2dd4bf; }
    #yh-next-app.yhn-dark .yhn-comment.is-new-unread { box-shadow: inset 2.5px 0 0 rgba(45, 212, 191, 0.55); }
    @media (max-width: 680px) {
      .yhn-read-tag { display: none !important; }
      .yhn-new-rep-badge { font-size: 9.5px !important; padding: 1px 4px !important; margin-left: 3px !important; }
      .yhn-r1-tabs { gap: 6px !important; }
      .yhn-r1-tab { font-size: 12px !important; }
    }

    /* 独立「未读」列表页（复用原版新帖/热门列表视觉体系，0 闪烁接管） */
    html.yhn-unread-page-mode .listdata:not(.yhn-up-row),
    html.yhn-unread-page-mode .bt2,
    html.yhn-unread-page-mode .showpage,
    html.yhn-unread-page-mode .modern-pagination,
    html.yhn-unread-page-mode .pagination,
    html.yhn-unread-page-mode .btBox { display: none !important; }
    .yhn-up-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding: 8px 12px; border-bottom: 1px solid rgba(15, 23, 42, 0.08);
      background: rgba(15, 23, 42, 0.02); font-size: 13px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    .yhn-up-left { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
    .yhn-up-stat { font-size: 12px; color: #64748b; font-variant-numeric: tabular-nums; }
    .yhn-up-acts { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
    .yhn-up-seg {
      display: inline-flex; align-items: center; padding: 2px; border-radius: 8px;
      background: rgba(15, 23, 42, 0.06); gap: 2px;
    }
    .yhn-up-seg-btn {
      border: none; background: transparent; color: #475569; font-size: 12px; font-weight: 500;
      padding: 3px 9px; border-radius: 6px; cursor: pointer; font-family: inherit; line-height: 1.3;
      transition: background 0.14s, color 0.14s;
    }
    .yhn-up-seg-btn.is-active { background: #ffffff; color: #0f766e; font-weight: 600; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
    .yhn-up-ref-btn {
      border: 1px solid rgba(13, 148, 136, 0.25); background: rgba(13, 148, 136, 0.08); color: #0f766e;
      font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 7px; cursor: pointer;
      font-family: inherit; line-height: 1.3; transition: background 0.14s;
    }
    .yhn-up-ref-btn:hover { background: rgba(13, 148, 136, 0.15); }
    .yhn-up-ref-btn:disabled { opacity: 0.55; cursor: default; }
    .yhn-up-foot {
      display: flex; flex-direction: column; align-items: center; gap: 8px;
      padding: 18px 12px 26px; text-align: center;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
    }
    .yhn-up-more-btn {
      border: 1px solid rgba(13, 148, 136, 0.30); background: rgba(13, 148, 136, 0.08); color: #0f766e;
      font-size: 13px; font-weight: 600; padding: 7px 22px; border-radius: 999px; cursor: pointer;
      font-family: inherit; transition: background 0.14s, transform 0.12s;
    }
    .yhn-up-more-btn:hover:not(:disabled) { background: rgba(13, 148, 136, 0.16); }
    .yhn-up-more-btn:active:not(:disabled) { transform: scale(0.97); }
    .yhn-up-more-btn:disabled { opacity: 0.55; cursor: default; }
    .yhn-up-hint { font-size: 12px; color: #64748b; }
    .yhn-up-empty { padding: 36px 16px; text-align: center; color: #64748b; font-size: 14px; }
    .yhn-up-rep { color: #0066cc; }
    html.yh-theme-dark .yhn-up-rep { color: #60a5fa; }
    @media (prefers-color-scheme: dark) { html.yh-theme-system .yhn-up-rep { color: #60a5fa; } }
    html.yh-theme-dark .yhn-up-bar { background: rgba(255, 255, 255, 0.03); border-bottom-color: rgba(255, 255, 255, 0.08); }
    html.yh-theme-dark .yhn-up-seg { background: rgba(255, 255, 255, 0.07); }
    html.yh-theme-dark .yhn-up-seg-btn { color: #a1a1aa; }
    html.yh-theme-dark .yhn-up-seg-btn.is-active { background: #27272a; color: #2dd4bf; }
    html.yh-theme-dark .yhn-up-ref-btn,
    html.yh-theme-dark .yhn-up-more-btn { background: rgba(45, 212, 191, 0.12); border-color: rgba(45, 212, 191, 0.28); color: #2dd4bf; }
    html.yh-theme-dark .yhn-up-stat,
    html.yh-theme-dark .yhn-up-hint,
    html.yh-theme-dark .yhn-up-empty { color: #a1a1aa; }
    @media (prefers-color-scheme: dark) {
      html.yh-theme-system .yhn-up-bar { background: rgba(255, 255, 255, 0.03); border-bottom-color: rgba(255, 255, 255, 0.08); }
      html.yh-theme-system .yhn-up-seg { background: rgba(255, 255, 255, 0.07); }
      html.yh-theme-system .yhn-up-seg-btn { color: #a1a1aa; }
      html.yh-theme-system .yhn-up-seg-btn.is-active { background: #27272a; color: #2dd4bf; }
      html.yh-theme-system .yhn-up-ref-btn,
      html.yh-theme-system .yhn-up-more-btn { background: rgba(45, 212, 191, 0.12); border-color: rgba(45, 212, 191, 0.28); color: #2dd4bf; }
      html.yh-theme-system .yhn-up-stat,
      html.yh-theme-system .yhn-up-hint,
      html.yh-theme-system .yhn-up-empty { color: #a1a1aa; }
    }
  `);

  // ---- 妖友悬浮名片实现 ----
  const userCardCache = new Map();
  let userCardShowTimer = 0;
  let userCardHideTimer = 0;

  async function fetchUserCardData(uid, fallbackName = '') {
    const key = String(uid || '').trim();
    if (!key) return null;
    const hit = userCardCache.get(key);
    if (hit && Date.now() - hit.ts < 600000) return hit.data;
    const res = await fetch(`/bbs/userinfo.aspx?touserid=${encodeURIComponent(key)}`, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const doc = parseHtmlToDoc(html);
    const bodyTxt = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
    const nameEl = doc.querySelector('.space-name, .user-name, h1, h2');
    let name = (nameEl?.textContent || '').replace(/ID\s*[:：]\s*\d+/i, '').trim();
    if (!name || /的空间|我的空间/.test(name)) {
      const tM = (doc.title || '').match(/^(.+?)的空间/);
      name = (tM ? tM[1] : '') || fallbackName || `ID:${key}`;
    }
    const online = /\b在线\b|(?<![离不])在线/.test(bodyTxt.slice(0, 260));
    const postsM = bodyTxt.match(/帖子\s*([\d,]+)/);
    const repliesM = bodyTxt.match(/回复\s*([\d,]+)/);
    const yjM = bodyTxt.match(/([\d.,]+万?)\s*妖晶/);
    const lvM = bodyTxt.match(/(\d+级)\s*等级/);
    const regM = bodyTxt.match(/([\d]+(?:年|个月|天))\s*注册时长/);
    const recentLogs = [];
    const seenHref = new Set();
    doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
      if (recentLogs.length >= 3) return;
      const href = a.getAttribute('href') || '';
      const title = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!title || seenHref.has(href)) return;
      seenHref.add(href);
      const row = a.closest('li, div, p') || a.parentElement;
      const rt = (row?.textContent || '').replace(/\s+/g, ' ');
      const tm = rt.match(/(\d+\s*(?:秒|分钟|小时|天|个月|年)前|刚刚|\d{2}-\d{2})/);
      recentLogs.push({ title, href, time: tm ? tm[1] : '' });
    });
    const data = {
      uid: key,
      name,
      online,
      posts: postsM ? postsM[1] : '-',
      replies: repliesM ? repliesM[1] : '-',
      yaojing: yjM ? yjM[1] : '-',
      level: lvM ? lvM[1] : '-',
      regYears: regM ? regM[1] : '',
      recentLogs
    };
    userCardCache.set(key, { ts: Date.now(), data });
    return data;
  }

  function buildUserCardInnerHtml(uid, name, data, isSheet = false) {
    const d = data || { uid, name: name || `ID:${uid}`, online: false, posts: '…', replies: '…', yaojing: '…', level: '…', regYears: '', recentLogs: [] };
    const dispName = d.name || name || `ID:${uid}`;
    const avaBg = typeof getInboxAvatarColor === 'function' ? getInboxAvatarColor(dispName) : '#0d9488';
    const logsHtml = d.recentLogs && d.recentLogs.length
      ? `<div class="yhn-uc-logs">
          <div class="yhn-uc-log-hd">最近动态</div>
          ${d.recentLogs.map((l) => `<a class="yhn-uc-log-a" href="${escHtml(l.href)}" data-uc-topic="1" data-locate-uid="${escHtml(uid)}"><span class="yhn-uc-log-t">${escHtml(l.title)}</span>${l.time ? `<span class="yhn-uc-log-m">${escHtml(l.time)}</span>` : ''}</a>`).join('')}
        </div>`
      : '';
    const canFilter = !!(state.showDetail && state.post && state.post.replyList && state.post.replyList.length);
    return `
      <div class="yhn-uc-head">
        <span class="yhn-uc-ava" style="background:${avaBg}">${escHtml(dispName.slice(0, 1))}</span>
        <div class="yhn-uc-idwrap">
          <div class="yhn-uc-name-row">
            <span class="yhn-uc-name">${escHtml(dispName)}</span>
            <span class="yhn-uc-uid">ID:${escHtml(uid)}</span>
          </div>
          <div class="yhn-uc-sub">
            <span><i class="yhn-uc-dot ${d.online ? 'is-on' : ''}"></i> ${d.online ? '在线' : '离线'}</span>
            ${d.regYears ? `<span>· 注册 ${escHtml(d.regYears)}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="yhn-uc-grid">
        <div class="yhn-uc-cell"><div class="yhn-uc-cv">${escHtml(d.yaojing)}</div><div class="yhn-uc-ck">妖晶</div></div>
        <div class="yhn-uc-cell"><div class="yhn-uc-cv">${escHtml(d.level)}</div><div class="yhn-uc-ck">等级</div></div>
        <div class="yhn-uc-cell"><div class="yhn-uc-cv">${escHtml(d.posts)}</div><div class="yhn-uc-ck">帖子</div></div>
        <div class="yhn-uc-cell"><div class="yhn-uc-cv">${escHtml(d.replies)}</div><div class="yhn-uc-ck">回复</div></div>
      </div>
      ${logsHtml}
      <div class="yhn-uc-acts-main" style="${(!canFilter || !state.user.isLogin) ? 'grid-template-columns:1fr;' : ''}">
        ${canFilter ? `<button type="button" class="yhn-uc-btn is-primary" data-uc-filter="${escHtml(uid)}" data-uc-name="${escHtml(dispName)}">只看TA</button>` : ''}
        ${state.user.isLogin ? `<button type="button" class="yhn-uc-btn" data-uc-msg="${escHtml(uid)}">发私信</button>` : ''}
      </div>
      <div class="yhn-uc-acts-sub" style="${!state.config.openTag ? 'grid-template-columns:repeat(2,minmax(0,1fr));' : ''}">
        <a class="yhn-uc-btn is-ghost" href="/bbs/book_re_my.aspx?action=class&touserid=${escHtml(uid)}" target="_blank">TA的回复</a>
        ${state.config.openTag ? `<button type="button" class="yhn-uc-btn is-ghost" data-uc-tag="${escHtml(uid)}" data-uc-name="${escHtml(dispName)}">+标签</button>` : ''}
        <a class="yhn-uc-btn is-ghost" href="/bbs/userinfo.aspx?touserid=${escHtml(uid)}" target="_blank">空间 ↗</a>
      </div>
      ${isSheet ? `<button type="button" class="yhn-uc-btn" style="margin-top:8px;height:34px;" data-uc-close="1">关闭</button>` : ''}
    `;
  }

  function closeUserCard(immediate = false) {
    clearTimeout(userCardShowTimer);
    clearTimeout(userCardHideTimer);
    if (immediate) {
      document.getElementById('yhn-user-card-pop')?.remove();
      document.getElementById('yhn-user-card-mask')?.remove();
      return;
    }
    userCardHideTimer = setTimeout(() => {
      document.getElementById('yhn-user-card-pop')?.remove();
    }, 180);
  }

  function handleUserCardActionClick(e) {
    const filterBtn = e.target.closest('[data-uc-filter]');
    if (filterBtn) {
      stopEvent(e);
      const uid = filterBtn.dataset.ucFilter;
      const name = filterBtn.dataset.ucName || '';
      if (!state.commentFilter) {
        state._preFilterFloor = Number(state._ucOriginFloor) || 0;
        state._preFilterScrollTop = state.isStandalone
          ? (window.scrollY || document.documentElement.scrollTop || 0)
          : (modalOverlay ? modalOverlay.scrollTop : 0);
      }
      state.commentFilter = { type: 'user', uid, username: name };
      if (state.post) state.post._skipScrollAnchorOnce = true;
      renderCommentsOnly();
      closeUserCard(true);
      const cb = modalOverlay && modalOverlay.querySelector('.yhn-comment-box');
      if (cb) {
        if (state.isStandalone) {
          const top = (window.scrollY || document.documentElement.scrollTop || 0) + cb.getBoundingClientRect().top - 16;
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        } else {
          const base = modalOverlay.getBoundingClientRect().top;
          const top = modalOverlay.scrollTop + cb.getBoundingClientRect().top - base - 16;
          modalOverlay.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }
      }
      showToast(`已筛选：仅看 ${name || ('ID:' + uid)} 的回复`, 'info');
      return;
    }
    const msgBtn = e.target.closest('[data-uc-msg]');
    if (msgBtn) {
      stopEvent(e);
      const uid = msgBtn.dataset.ucMsg;
      closeUserCard(true);
      openInboxCompose(uid);
      return;
    }
    const tagBtn = e.target.closest('[data-uc-tag]');
    if (tagBtn) {
      stopEvent(e);
      const uid = tagBtn.dataset.ucTag;
      const name = tagBtn.dataset.ucName || '';
      closeUserCard(true);
      openTagModal(uid, name);
      return;
    }
    const topicA = e.target.closest('[data-uc-topic]');
    if (topicA) {
      const topic = parseTopicLink(topicA);
      if (topic && state.config.openMode === 'modal') {
        stopEvent(e);
        const locateUid = topicA.dataset.locateUid || '';
        closeUserCard(true);
        openPostDetail(topic.id, topic.href, topic.title, false, false, { pushToStack: !!state.showDetail, locateUid });
      }
      return;
    }
    if (e.target.closest('[data-uc-close]')) {
      stopEvent(e);
      closeUserCard(true);
    }
  }

  function showUserCardPopover(anchorEl, uid, name) {
    clearTimeout(userCardHideTimer);
    let pop = document.getElementById('yhn-user-card-pop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'yhn-user-card-pop';
      pop.className = 'yhn-uc-pop';
      pop.addEventListener('mouseenter', () => clearTimeout(userCardHideTimer));
      pop.addEventListener('mouseleave', () => closeUserCard(false));
      pop.addEventListener('click', handleUserCardActionClick);
      document.body.appendChild(pop);
    }
    pop.dataset.uid = uid;
    const cached = userCardCache.get(String(uid));
    pop.innerHTML = buildUserCardInnerHtml(uid, name, cached ? cached.data : null, false);
    const placePop = (pEl) => {
      const rect = anchorEl.getBoundingClientRect();
      const popW = pEl.offsetWidth || 304;
      const popH = pEl.offsetHeight || 240;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
      const spaceBelow = window.innerHeight - rect.bottom;
      const rawTop = spaceBelow >= popH + 12 ? (rect.bottom + 8) : (rect.top - popH - 8);
      const top = Math.max(8, Math.min(rawTop, window.innerHeight - popH - 8));
      pEl.style.left = `${Math.round(left)}px`;
      pEl.style.top = `${Math.round(top)}px`;
    };
    placePop(pop);
    if (!cached || Date.now() - cached.ts >= 600000) {
      fetchUserCardData(uid, name).then((data) => {
        const cur = document.getElementById('yhn-user-card-pop');
        if (cur && cur.dataset.uid === String(uid) && data) {
          cur.innerHTML = buildUserCardInnerHtml(uid, name, data, false);
          placePop(cur);
        }
      }).catch(() => {});
    }
  }

  function openUserCardSheet(uid, name) {
    closeUserCard(true);
    const mask = document.createElement('div');
    mask.id = 'yhn-user-card-mask';
    mask.className = 'yhn-hbs-mask';
    mask.dataset.uid = String(uid);
    const cached = userCardCache.get(String(uid));
    mask.innerHTML = `<div class="yhn-hbs"><div class="yhn-hbs-bar"></div>${buildUserCardInnerHtml(uid, name, cached ? cached.data : null, true)}</div>`;
    mask.addEventListener('click', (e) => {
      if (e.target === mask) { stopEvent(e); closeUserCard(true); return; }
      handleUserCardActionClick(e);
    });
    document.body.appendChild(mask);
    if (!cached || Date.now() - cached.ts >= 600000) {
      fetchUserCardData(uid, name).then((data) => {
        const cur = document.getElementById('yhn-user-card-mask');
        if (cur && cur.dataset.uid === String(uid) && data) {
          const box = cur.querySelector('.yhn-hbs');
          if (box) box.innerHTML = `<div class="yhn-hbs-bar"></div>${buildUserCardInnerHtml(uid, name, data, true)}`;
        }
      }).catch(() => {});
    }
  }

  function initUserHoverCard() {
    if (!modalOverlay) return;
    modalOverlay.addEventListener('mouseover', (e) => {
      if (window.innerWidth <= 680) return;
      const a = e.target.closest('a.yhn-username[href*="touserid="]');
      if (!a) return;
      const m = (a.getAttribute('href') || '').match(/touserid=(\d+)/i);
      if (!m) return;
      const uid = m[1];
      const name = (a.textContent || '').trim();
      const cEl = a.closest('.yhn-comment');
      state._ucOriginFloor = cEl ? (Number((cEl.className.match(/yhn-floor-(\d+)/) || [])[1]) || 0) : 0;
      clearTimeout(userCardHideTimer);
      clearTimeout(userCardShowTimer);
      userCardShowTimer = setTimeout(() => showUserCardPopover(a, uid, name), 280);
    });
    modalOverlay.addEventListener('mouseout', (e) => {
      const a = e.target.closest('a.yhn-username[href*="touserid="]');
      if (!a) return;
      if (e.relatedTarget && a.contains(e.relatedTarget)) return;
      clearTimeout(userCardShowTimer);
      closeUserCard(false);
    });
    modalOverlay.addEventListener('click', (e) => {
      if (window.innerWidth > 680) return;
      const a = e.target.closest('a.yhn-username[href*="touserid="]');
      if (!a) return;
      const m = (a.getAttribute('href') || '').match(/touserid=(\d+)/i);
      if (!m) return;
      const cEl = a.closest('.yhn-comment');
      state._ucOriginFloor = cEl ? (Number((cEl.className.match(/yhn-floor-(\d+)/) || [])[1]) || 0) : 0;
      stopEvent(e);
      openUserCardSheet(m[1], (a.textContent || '').trim());
    });

    // PC 端划词快捷复制气泡（移动端保留系统原生选区菜单，不遮挡操作）
    let selBarTimer = 0;
    const hideSelBar = () => {
      clearTimeout(selBarTimer);
      document.getElementById('yhn-sel-copy-bar')?.remove();
    };
    document.addEventListener('selectionchange', () => {
      if (window.innerWidth <= 680 || !state.showDetail) { hideSelBar(); return; }
      clearTimeout(selBarTimer);
      selBarTimer = setTimeout(() => {
        if (b64Box && b64Box.style.display !== 'none') { hideSelBar(); return; }
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelBar(); return; }
        const txt = (sel.toString() || '').replace(/\u200B/g, '').trim();
        if (!txt) { hideSelBar(); return; }
        const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
        if (!node || !node.closest || !node.closest('.yhn-html-body, .yhn-post-title')) { hideSelBar(); return; }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (!rect || (!rect.width && !rect.height)) { hideSelBar(); return; }
        let bar = document.getElementById('yhn-sel-copy-bar');
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'yhn-sel-copy-bar';
          bar.className = 'yhn-sel-bar';
          bar.addEventListener('mousedown', (ev) => ev.preventDefault());
          bar.addEventListener('click', (ev) => {
            const cBtn = ev.target.closest('[data-sel-act]');
            if (!cBtn) return;
            stopEvent(ev);
            const curSel = (window.getSelection()?.toString() || '').replace(/\u200B/g, '').trim();
            if (!curSel) { hideSelBar(); return; }
            if (cBtn.dataset.selAct === 'copy') {
              copyTextSafe(curSel).then(() => showToast('已复制选中内容', 'success'));
            }
            hideSelBar();
          });
          document.body.appendChild(bar);
        }
        bar.innerHTML = `<button type="button" class="yhn-sel-btn" data-sel-act="copy">复制选中</button>`;
        const left = Math.max(8, Math.min(rect.left + rect.width / 2 - 42, window.innerWidth - 96));
        const top = Math.max(8, rect.top - 38);
        bar.style.left = `${Math.round(left)}px`;
        bar.style.top = `${Math.round(top)}px`;
      }, 180);
    });
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest || !e.target.closest('#yhn-sel-copy-bar')) hideSelBar();
    });
  }

  // ==================== 云端足迹 + 本地已读库与新回复 +N 引擎 ====================
  const READ_STATE_KEY = STORAGE_PREFIX + 'read-state-v1';
  let readStateMem = null;
  const sessionReadTopicIds = new Set();

  function extractTopicIdFromHref(href) {
    const m = String(href || '').match(/bbs-(\d+)\.html|[?&]id=(\d+)/i);
    return m ? (m[1] || m[2]) : '';
  }

  function loadReadState() {
    if (readStateMem) return readStateMem;
    let obj = { syncedAt: 0, deepSynced: false, map: {} };
    try {
      const raw = localStorage.getItem(READ_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.map && typeof parsed.map === 'object') {
          obj = parsed;
        }
      }
    } catch (_) {}
    // 合并已有本地帖子缓存 ID（0ms 初始覆盖）
    if (state.cache && typeof state.cache === 'object') {
      const now = Date.now();
      Object.keys(state.cache).forEach((id) => {
        if (/^\d+$/.test(id) && !obj.map[id]) obj.map[id] = { r: 0, t: state.cache[id]?.ts || now };
      });
    }
    readStateMem = obj;
    return readStateMem;
  }

  function getReadStateMap() {
    return loadReadState().map;
  }

  function saveReadState() {
    const st = loadReadState();
    const entries = Object.entries(st.map);
    if (entries.length > 3000) {
      entries.sort((a, b) => (b[1]?.t || 0) - (a[1]?.t || 0));
      st.map = Object.fromEntries(entries.slice(0, 3000));
    }
    try { localStorage.setItem(READ_STATE_KEY, JSON.stringify(st)); } catch (_) {}
  }

  function recordPostRead(postId, totalReplies = 0, maxFloor = 0) {
    if (state.config.enableReadMarks === false && !state.config.enableReadFloorProgress) return null;
    const id = String(postId || '').trim();
    if (!id) return null;
    sessionReadTopicIds.add(id);
    const st = loadReadState();
    const prev = st.map[id];
    const prevReplies = prev ? (Number(prev.r) || 0) : 0;
    const prevFloor = prev ? (Number(prev.f) || prevReplies) : 0;
    const curReplies = Math.max(prevReplies, Number(totalReplies) || 0);
    const curFloor = Math.max(prevFloor, Number(maxFloor) || curReplies);
    const delta = (prevReplies > 0 && curReplies > prevReplies)
      ? (curReplies - prevReplies)
      : ((prevFloor > 0 && curFloor > prevFloor) ? (curFloor - prevFloor) : 0);
    st.map[id] = { r: curReplies, f: curFloor, t: Date.now() };
    saveReadState();
    setTimeout(() => {
      applyReadMarksToPage();
      if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
    }, 60);
    return { prevReplies, prevFloor, curReplies, curFloor, delta };
  }

  function applyReadMarksToPage() {
    document.querySelectorAll('.yhn-read-tag[data-yhn-rm], .yhn-new-rep-badge[data-yhn-rm]').forEach((el) => el.remove());
    document.querySelectorAll('.yhn-is-read[data-yhn-rm-host]').forEach((el) => {
      el.classList.remove('yhn-is-read');
      el.removeAttribute('data-yhn-rm-host');
    });
    if (state.config.enableReadMarks === false) return;
    const readMap = getReadStateMap();
    const pathname = (location.pathname || '').toLowerCase();

    // 1. 首页左栏最新回复
    if (state.pageInfo.pageType === PageType.Home) {
      document.querySelectorAll('.yhn-hs-left .list a, body > .list a').forEach((a) => {
        const id = extractTopicIdFromHref(a.getAttribute('href'));
        if (!id || !readMap[id]) return;
        a.classList.add('yhn-is-read');
        a.setAttribute('data-yhn-rm-host', '1');
        const tag = document.createElement('span');
        tag.className = 'yhn-read-tag';
        tag.setAttribute('data-yhn-rm', '1');
        tag.textContent = '已读';
        a.after(tag);
      });
      return;
    }

    // 2. 板块列表 / 新帖 / 热门列表页
    if (state.pageInfo.pageType === PageType.List || pathname.includes('/bbs/book_list') || pathname.includes('/bbs/list.aspx')) {
      const markedRows = new Set();
      document.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
        if (a.closest('#yh-next-app, .newMessage, .pagination, .modern-pagination')) return;
        const id = extractTopicIdFromHref(a.getAttribute('href'));
        const rec = id ? readMap[id] : null;
        if (!rec) return;
        const row = a.closest('.listdata, .line1, .line2, .modern-list-item, li, div') || a.parentElement;
        if (row && markedRows.has(row)) return;
        if (row) markedRows.add(row);
        a.classList.add('yhn-is-read');
        a.setAttribute('data-yhn-rm-host', '1');
        const rowTxt = (row?.textContent || '').replace(/\s+/g, ' ');
        const repM = rowTxt.match(/(\d+)\s*回/);
        const curRep = repM ? Number(repM[1]) : 0;
        const seenRep = Number(rec.r) || 0;
        const metaSlot = row ? (row.querySelector('.post-meta, .post-stat, .list-meta') || a) : a;
        if (state.config.enableReadFloorProgress && curRep > seenRep && seenRep > 0) {
          const delta = curRep - seenRep;
          const badge = document.createElement('span');
          badge.className = 'yhn-new-rep-badge';
          badge.setAttribute('data-yhn-rm', '1');
          badge.textContent = `+${delta}`;
          badge.title = `上次浏览后新增 ${delta} 条回复`;
          if (metaSlot !== a) metaSlot.appendChild(badge);
          else a.after(badge);
        } else {
          const tag = document.createElement('span');
          tag.className = 'yhn-read-tag';
          tag.setAttribute('data-yhn-rm', '1');
          tag.textContent = '已读';
          if (metaSlot !== a) metaSlot.appendChild(tag);
          else a.after(tag);
        }
      });
    }
  }

  let cloudReadSyncing = false;
  let cloudQuickSyncPromise = null;
  let cloudQuickSyncedAt = 0;

  // 锚点水位线云端足迹同步（记住上次同步时第 1 页顶部 5 条足迹 ID 作为水位线 st.headIds）：
  // 每次仅从第 1 页起查，一旦命中上次的水位线（>=2 条锚点 ID 重合）立即停止：
  // - 另一端没看新帖或只看了 1~14 帖 -> 仅需请求 1 页！
  // - 另一端连刷了几十帖 -> 自动追到上次水位线所在页即停，绝不漏帖也不多查一页。
  async function syncCloudReadHistoryQuick(force = false) {
    if (!state.user.isLogin || state.config.enableReadMarks === false) return false;
    const now = Date.now();
    if (!force && (now - cloudQuickSyncedAt < 15000)) return false;
    if (cloudQuickSyncPromise) return cloudQuickSyncPromise;
    cloudQuickSyncPromise = (async () => {
      try {
        const st = loadReadState();
        const ts = Date.now();
        const needHeal = st.syncRev !== 2;
        const prevHeads = Array.isArray(st.headIds) ? st.headIds : [];
        const prevHeadSet = new Set(prevHeads);
        const needAnchorHits = prevHeads.length >= 2 ? 2 : (prevHeads.length === 1 ? 1 : 0);
        const maxPages = 15;
        let changed = false;
        let totalPages = maxPages;
        let emptyStreak = 0;
        let anchorHits = 0;
        let newHeadIds = null;
        const markTs = Date.now();

        for (let p = 1; p <= Math.min(maxPages, totalPages); p++) {
          const html = await (await fetch(`/bbs/history.aspx?page=${p}&_=${ts}`, { credentials: 'same-origin', cache: 'no-store' })).text();
          const doc = parseHtmlToDoc(html);
          if (p === 1) {
            const pageM = (doc.body?.textContent || '').match(/第\s*\d+\s*\/\s*(\d+)\s*页/);
            if (pageM) totalPages = Math.max(1, Number(pageM[1]) || 1);
          }
          const pageIds = [];
          let pageNew = 0;
          doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
            const id = extractTopicIdFromHref(a.getAttribute('href'));
            if (!id) return;
            pageIds.push(id);
            if (!st.map[id]) {
              st.map[id] = { r: 0, t: markTs };
              pageNew++;
              changed = true;
            }
          });
          if (p === 1 && pageIds.length) {
            newHeadIds = pageIds.slice(0, 5);
          }
          if (needAnchorHits > 0) {
            for (const id of pageIds) {
              if (prevHeadSet.has(id)) anchorHits++;
            }
          }
          if (pageNew === 0) emptyStreak++;
          else emptyStreak = 0;

          if (needHeal) {
            if (p >= 10 && emptyStreak >= 1) break;
          } else if (needAnchorHits > 0 && anchorHits >= needAnchorHits) {
            // 已追到上次同步的水位线位置，后面的页此前已全部入库，直接停！
            break;
          } else if (needAnchorHits === 0 && p >= 2 && emptyStreak >= 1) {
            break;
          }
        }

        cloudQuickSyncedAt = Date.now();
        if (newHeadIds && newHeadIds.length) st.headIds = newHeadIds;
        if (needHeal) st.syncRev = 2;
        if (changed || needHeal || newHeadIds) {
          st.syncedAt = cloudQuickSyncedAt;
          saveReadState();
          if (changed) {
            applyReadMarksToPage();
            if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
          }
        }
        return changed;
      } catch (_) {
        return false;
      } finally {
        cloudQuickSyncPromise = null;
      }
    })();
    return cloudQuickSyncPromise;
  }

  async function syncCloudReadHistory(force = false) {
    if (!state.user.isLogin || cloudReadSyncing || state.config.enableReadMarks === false) return;
    const st = loadReadState();
    const now = Date.now();
    const needHeal = st.syncRev !== 2;
    if (!force && !needHeal && st.fullHistorySynced && (now - (st.syncedAt || 0) < 45000)) return;
    if (!force && st.fullHistorySynced) {
      // 已完成过全量初始化，直接复用自适应逐页增量同步（自动追平任意跨页缺口）
      await syncCloudReadHistoryQuick(needHeal);
      return;
    }
    cloudReadSyncing = true;
    try {
      const ts = Date.now();
      const r1 = await fetch(`/bbs/history.aspx?page=1&_=${ts}`, { credentials: 'same-origin', cache: 'no-store' });
      const d1 = parseHtmlToDoc(await r1.text());
      const pageM = (d1.body?.textContent || '').match(/第\s*\d+\s*\/\s*(\d+)\s*页/);
      const totalPages = pageM ? Math.min(70, Math.max(1, Number(pageM[1]) || 1)) : 15;
      const needFull = force || !st.fullHistorySynced;
      const maxPages = needFull ? totalPages : Math.min(10, totalPages);
      let changed = false;
      const collectDoc = (doc, isFirst = false) => {
        const ids = [];
        doc.querySelectorAll('a[href*="bbs-"], a[href*="book_view"]').forEach((a) => {
          const id = extractTopicIdFromHref(a.getAttribute('href'));
          if (!id) return;
          if (isFirst) ids.push(id);
          if (!st.map[id]) {
            st.map[id] = { r: 0, t: now };
            changed = true;
          }
        });
        if (isFirst && ids.length) st.headIds = ids.slice(0, 5);
      };
      collectDoc(d1, true);
      for (let start = 2; start <= maxPages; start += 4) {
        const batch = [];
        for (let p = start; p < start + 4 && p <= maxPages; p++) batch.push(p);
        const resList = await Promise.allSettled(
          batch.map((p) => fetch(`/bbs/history.aspx?page=${p}&_=${ts}`, { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.text()))
        );
        resList.forEach((res) => {
          if (res.status === 'fulfilled') collectDoc(parseHtmlToDoc(res.value));
        });
        // 全量首次同步途中每 12 页渐进刷新一次列表，边同步边生效
        if (needFull && changed && ((start - 2) % 12 === 0)) {
          saveReadState();
          applyReadMarksToPage();
          if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
        }
        if (start + 4 <= maxPages) await sleep(140);
      }
      st.deepSynced = true;
      st.fullHistorySynced = true;
      st.syncRev = 2;
      st.syncedAt = Date.now();
      cloudQuickSyncedAt = st.syncedAt;
      saveReadState();
      if (changed) {
        homeDashState.tabTs.unread = 0;
        applyReadMarksToPage();
        if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
        if (homeDashState.curTab === 'unread') {
          fetchHomeTabData('unread', homeDashState.hotDays, false).then((td) => {
            homeDashState.tabs.unread = td;
            homeDashState.tabTs.unread = Date.now();
            renderHomeWorkbenchList();
          }).catch(() => {});
        }
      }
    } catch (_) {
    } finally {
      cloudReadSyncing = false;
    }
  }

  let listReadMarksObserver = null;
  function initReadMarks() {
    if (window.self !== window.top || state.config.enableReadMarks === false) return;
    loadReadState();
    applyReadMarksToPage();
    if (typeof renderHomeWorkbenchList === 'function') renderHomeWorkbenchList();
    syncCloudReadHistory(false);
    // 列表页点击「加载更多」动态追加第 2/3/4... 页帖子时，自动补打已读与 +N 标记
    const pathname = (location.pathname || '').toLowerCase();
    if (!listReadMarksObserver && (state.pageInfo.pageType === PageType.List || pathname.includes('/bbs/book_list') || pathname.includes('/bbs/list.aspx'))) {
      let timer = 0;
      listReadMarksObserver = new MutationObserver((records) => {
        if (state.config.enableReadMarks === false) return;
        const hasNewTopics = records.some((r) => Array.from(r.addedNodes || []).some((n) =>
          n && n.nodeType === 1 && !n.closest?.('#yh-next-app') && !n.hasAttribute?.('data-yhn-rm') &&
          (n.classList?.contains('listdata') || n.querySelector?.('a[href*="bbs-"], a[href*="book_view"]'))
        ));
        if (!hasNewTopics) return;
        clearTimeout(timer);
        timer = setTimeout(() => applyReadMarksToPage(), 120);
      });
      listReadMarksObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  // ==================== 独立「未读」帖子列表页（与新帖/热门同风格） ====================
  function initUnreadListPage() {
    if (!IS_UNREAD_LIST_PAGE || window.self !== window.top) return;
    document.title = '未读帖子 - 妖火网';
    const titleBar = document.querySelector('div.title');
    if (titleBar) {
      titleBar.innerHTML = `<a href="/">首页</a>&gt;<a href="/bbs/">论坛</a>&gt;未读帖子<a href="/bbs/book_list.aspx?gettotal=2026&amp;action=new" style="float:right;font-size:13px;text-decoration:none;">[查看全部新帖]</a>`;
    }

    const mount = document.createElement('div');
    mount.id = 'yhn-unread-page';
    if (titleBar && titleBar.parentNode) {
      titleBar.parentNode.insertBefore(mount, titleBar.nextSibling);
    } else {
      document.body.insertBefore(mount, document.body.firstChild);
    }

    const upState = {
      source: state.config.unreadListSource || 'all', // all | hot
      items: [],
      seenIds: new Set(),
      nextPage: 1,
      scannedPages: 0,
      done: false,
      loading: false
    };

    const parseListRows = (doc, readMap) => {
      const added = [];
      const rows = Array.from(doc.querySelectorAll('.listdata, .line1, .line2, .modern-list-item, li.post-item'));
      rows.forEach((row) => {
        const a = row.querySelector('a.topic-link[href*="bbs-"], a[href*="bbs-"], a[href*="book_view"]');
        if (!a) return;
        const href = a.getAttribute('href') || '';
        const id = extractTopicIdFromHref(href);
        if (!id || upState.seenIds.has(id) || readMap[id]) return;
        const { title, flags } = extractHomeItemTitleAndFlags(a, row);
        if (!title || title.length < 2) return;
        upState.seenIds.add(id);
        const author = (row.querySelector('.louzhunicheng, .post-author')?.textContent || '').trim();
        const rightTime = (row.querySelector('.right, .post-time')?.textContent || '').trim();
        const rawTxt = (row.textContent || '').replace(/\s+/g, ' ');
        const repM = rawTxt.match(/(\d+)\s*回/);
        const viewM = rawTxt.match(/(\d+)\s*阅/);
        const imgsHtml = Array.from(row.querySelectorAll('img')).map((im) => {
          const src = im.getAttribute('src') || '';
          const alt = im.getAttribute('alt') || '';
          return src ? `<img src="${escHtml(src)}" alt="${escHtml(alt)}">` : '';
        }).join('');
        added.push({
          id,
          href,
          title,
          flags,
          imgsHtml,
          author,
          replies: repM ? repM[1] : '0',
          views: viewM ? viewM[1] : '',
          time: rightTime
        });
      });
      return added;
    };

    const renderUnreadPage = () => {
      const readMap = getReadStateMap();
      const rowsHtml = upState.items.length
        ? upState.items.map((it, idx) => {
            const lineCls = idx % 2 === 0 ? 'line1' : 'line2';
            const isRead = !!readMap[it.id];
            const flagsHtml = it.imgsHtml || (it.flags || []).map((f) => `<span class="yhn-r1-flag ${escHtml(f.cls)}" style="margin-right:3px">${escHtml(f.text)}</span>`).join('');
            const readTag = isRead ? `<span class="yhn-read-tag" data-yhn-rm="1">已读</span>` : '';
            const metaLeft = [
              it.author ? `<span class="louzhunicheng">${escHtml(it.author)}</span>` : '',
              `<span class="yhn-up-rep">${escHtml(it.replies)}</span>回`,
              it.views ? `${escHtml(it.views)}阅` : ''
            ].filter(Boolean).join('/');
            return `<div class="listdata ${lineCls} yhn-up-row">${idx + 1}.${flagsHtml}<a class="topic-link${isRead ? ' yhn-is-read' : ''}" href="${escHtml(it.href)}"${isRead ? ' data-yhn-rm-host="1"' : ''}>${escHtml(it.title)}</a>${readTag}<br>${metaLeft}${it.time ? ` <span class="right">${escHtml(it.time)}</span>` : ''}</div>`;
          }).join('')
        : (upState.loading
            ? `<div class="yhn-up-empty">正在同步云端足迹并筛选未读帖子...</div>`
            : `<div class="yhn-up-empty">太棒了，近期帖子都已全部看完 🎉</div>`);

      const statText = upState.loading && !upState.items.length
        ? '筛选中...'
        : (upState.source === 'hot'
            ? `热门未读 ${upState.items.length} 篇`
            : `已扫 ${upState.scannedPages} 页 · ${upState.items.length} 篇未读`);

      mount.innerHTML = `
        <div class="yhn-up-bar">
          <div class="yhn-up-left">
            <span class="yhn-up-stat">${escHtml(statText)}</span>
          </div>
          <div class="yhn-up-acts">
            <div class="yhn-up-seg" role="tablist">
              <button type="button" class="yhn-up-seg-btn ${upState.source === 'all' ? 'is-active' : ''}" data-up-src="all">全部未读</button>
              <button type="button" class="yhn-up-seg-btn ${upState.source === 'hot' ? 'is-active' : ''}" data-up-src="hot">热门未读</button>
            </div>
            <button type="button" class="yhn-up-ref-btn" data-up-refresh="1" ${upState.loading ? 'disabled' : ''}>${upState.loading ? '同步中...' : '刷新同步'}</button>
          </div>
        </div>
        <div class="yhn-up-list">${rowsHtml}</div>
        ${upState.items.length ? `
          <div class="yhn-up-foot">
            ${!upState.done ? `<button type="button" class="yhn-up-more-btn" data-up-more="1" ${upState.loading ? 'disabled' : ''}>${upState.loading ? '正在加载更多未读...' : '加载更多未读'}</button>` : ''}
            <div class="yhn-up-hint">${upState.done ? '已展示当前范围全部未读帖子' : '已自动过滤云端浏览足迹与本机已读记录'}</div>
          </div>
        ` : ''}
      `;
    };

    const loadBatch = async (reset = false, forceSync = false) => {
      if (upState.loading) return;
      upState.loading = true;
      if (reset) {
        upState.items = [];
        upState.seenIds.clear();
        upState.nextPage = 1;
        upState.scannedPages = 0;
        upState.done = false;
      }
      renderUnreadPage();
      try {
        if (reset) {
          await syncCloudReadHistoryQuick(forceSync);
        }
        const readMap = getReadStateMap();
        if (upState.source === 'hot') {
          const urls = [
            '/bbs/book_list_hot.aspx?days=1',
            '/bbs/book_list_hot.aspx?days=3',
            '/bbs/book_list_hot.aspx?days=7'
          ];
          for (const u of urls) {
            try {
              const html = await (await fetch(u, { credentials: 'same-origin', cache: 'no-store' })).text();
              upState.items.push(...parseListRows(parseHtmlToDoc(html), readMap));
            } catch (_) {}
          }
          upState.scannedPages = 3;
          upState.done = true;
        } else {
          const targetAdd = 30;
          const maxScanThisBatch = 8;
          const maxTotalPages = 40;
          let addedCount = 0;
          let scannedThisBatch = 0;
          while (addedCount < targetAdd && scannedThisBatch < maxScanThisBatch && upState.nextPage <= maxTotalPages) {
            const p = upState.nextPage++;
            scannedThisBatch++;
            upState.scannedPages = p;
            try {
              const html = await (await fetch(`/bbs/book_list.aspx?gettotal=2026&action=new&page=${p}&_=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' })).text();
              const doc = parseHtmlToDoc(html);
              const batchItems = parseListRows(doc, readMap);
              upState.items.push(...batchItems);
              addedCount += batchItems.length;
              if (!doc.querySelector('.listdata, .line1, .line2, .modern-list-item')) {
                upState.done = true;
                break;
              }
            } catch (_) {
              break;
            }
          }
          if (upState.nextPage > maxTotalPages) upState.done = true;
        }
      } finally {
        upState.loading = false;
        renderUnreadPage();
      }
    };

    mount.addEventListener('click', (e) => {
      const srcBtn = e.target.closest('[data-up-src]');
      if (srcBtn) {
        stopEvent(e);
        const nextSrc = srcBtn.dataset.upSrc;
        if (nextSrc && nextSrc !== upState.source) {
          upState.source = nextSrc;
          loadBatch(true, false);
        }
        return;
      }
      if (e.target.closest('[data-up-refresh]')) {
        stopEvent(e);
        sessionReadTopicIds.clear();
        loadBatch(true, true);
        return;
      }
      if (e.target.closest('[data-up-more]')) {
        stopEvent(e);
        loadBatch(false, false);
      }
    });

    loadBatch(true, false);
  }

  // ==================== 启动挂载 ====================
  function bootstrap() {
    if (document.getElementById('yh-next-app')) return;
    state.user = detectCurrentUser();

    appRoot = document.createElement('div');
    appRoot.id = 'yh-next-app';

    bottomNavBar = document.createElement('nav');
    bottomNavBar.className = 'yhn-dock';
    bottomNavBar.setAttribute('aria-label', 'Yaohuo Kit 快捷导航');
    bottomNavBar.style.display = 'none';

    const fabGroup = document.createElement('div');
    fabGroup.className = 'yhn-fab-group';
    if (state.pageInfo.pageType === PageType.Post) {
      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'yhn-fab primary';
      viewBtn.textContent = '楼中楼视图';
      viewBtn.onclick = enterStandalonePost;
      fabGroup.appendChild(viewBtn);
    }
    const setBtn = document.createElement('button');
    setBtn.type = 'button';
    setBtn.id = 'yhn-setting-fab';
    setBtn.className = 'yhn-fab';
    setBtn.textContent = FAB_LABEL;
    setBtn.onclick = () => {
      if (state.updateInfo && state.updateInfo.hasUpdate) state.settingTab = 3;
      openSettingModal();
    };
    fabGroup.appendChild(setBtn);

    modalOverlay = document.createElement('div');
    modalOverlay.className = 'yhn-post-detail';

    settingOverlay = document.createElement('div');
    settingOverlay.className = 'yhn-modal-mask';

    inboxOverlay = document.createElement('div');
    inboxOverlay.className = 'yhn-modal-mask';

    tagOverlay = document.createElement('div');
    tagOverlay.className = 'yhn-modal-mask';

    saveOverlay = document.createElement('div');
    saveOverlay.className = 'yhn-modal-mask';

    previewOverlay = document.createElement('div');
    previewOverlay.className = 'yhn-preview-modal';

    favPickerOverlay = document.createElement('div');
    favPickerOverlay.className = 'yhn-fav-picker-layer';

    b64Box = document.createElement('div');
    b64Box.className = 'yhn-b64-tip';

    toastBox = document.createElement('div');
    toastBox.className = 'yhn-msgs';

    // Esc 按内联 display 判断弹层优先级，初始状态必须与 CSS 一致。
    for (const layer of [settingOverlay, inboxOverlay, tagOverlay, saveOverlay, previewOverlay, favPickerOverlay, b64Box]) {
      layer.style.display = 'none';
    }

    appRoot.append(bottomNavBar, fabGroup, modalOverlay, settingOverlay, inboxOverlay, tagOverlay, saveOverlay, previewOverlay, favPickerOverlay, b64Box, toastBox);
    document.body.appendChild(appRoot);

    applyThemeAndStyle();
    if (window.matchMedia) {
      const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
      const onThemeChange = () => { if (state.config.themeMode === 'auto') applyThemeAndStyle(); };
      if (darkMq.addEventListener) darkMq.addEventListener('change', onThemeChange);
      else if (darkMq.addListener) darkMq.addListener(onThemeChange);
    }
    renderBottomNav();
    syncHomeDashboard();
    initUserHoverCard();
    initReadMarks();
    initUnreadListPage();
    positionFabGroup();
    window.addEventListener('resize', positionFabGroup);
    bindEvents();
    enhanceMemberPage();

    if (state.pageInfo.pageType === PageType.Post && state.config.autoOpenDetail) {
      // 尽量缩短独立页接管等待，确保 UbbToolbar 初始化即可秒开
      setTimeout(enterStandalonePost, 50);
    }

    gmRegisterMenu('脚本设置', openSettingModal);
    if (RAW_SCRIPT_URL) {
      gmRegisterMenu('检查更新', () => {
        state.settingTab = 3;
        openSettingModal();
        checkForUpdates(true);
      });
      setTimeout(() => checkForUpdates(false), 2000);
    }
    console.log(`[YaohuoKit] v${SCRIPT_VERSION} 已成功加载`);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
