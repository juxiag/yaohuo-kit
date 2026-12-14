// ==UserScript==
// @name         Yaohuo Kit 妖火增强脚本
// @namespace    https://github.com/juxiag/yaohuo-kit
// @version      1.4.3
// @author       juxiag
// @description  妖火网轻量增强脚本：弹框看帖、楼中楼嵌套回复、原版回复框/UBB工具栏与经典表情支持、类TG多图宫格自动折叠与灯箱切图、视觉色阶优化、上下文对话、列表预览、划词Base64解码、用户标签、楼层跳转、信箱弹框（零外部CDN依赖，绝不自动回复）
// @license      GPL-3.0
// @icon         https://yaohuo.me/favicon.ico
// @homepage     https://github.com/juxiag/yaohuo-kit
// @homepageURL  https://github.com/juxiag/yaohuo-kit
// @supportURL   https://github.com/juxiag/yaohuo-kit/issues
// @downloadURL  https://raw.githubusercontent.com/juxiag/yaohuo-kit/main/yaohuo-kit.user.js
// @updateURL    https://raw.githubusercontent.com/juxiag/yaohuo-kit/main/yaohuo-kit.user.js
// @match        https://yaohuo.me/*
// @match        https://*.yaohuo.me/*
// @grant        GM_addStyle
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @run-at       document-end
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

  const STORAGE_KEYS = {
    CONFIG: 'yaohuo-next-config-v1',
    TAGS: 'yaohuo-next-tags-v1',
    CACHE: 'yaohuo-next-post-cache-v1'
  };

  // 妖火原版扩展表情包（与原版一致：点击在光标处插入 [img]...[/img]，可任意穿插多个）
  const YAOHUO_EMOJI_PACKS = [
    {
      title: '滑稽',
      items: [
        { name: '摸鱼', url: '/NetCSS/Emoji/105f31f9.gif' },
        { name: '流汗', url: '/NetCSS/Emoji/964489fc.gif' },
        { name: '色稽', url: '/NetCSS/Emoji/82af76ef.gif' },
        { name: '吃稽', url: '/NetCSS/Emoji/67f96964.gif' },
        { name: '跪稽', url: '/NetCSS/Emoji/3b9d3252.gif' },
        { name: '听歌', url: '/NetCSS/Emoji/2da163b3.gif' },
        { name: '开心', url: '/NetCSS/Emoji/78c94521.gif' },
        { name: '鼓掌', url: '/NetCSS/Emoji/954b4e29.gif' },
        { name: '痛哭', url: '/NetCSS/Emoji/c084de21.gif' },
        { name: '膜拜', url: '/NetCSS/Emoji/60f787e4.gif' },
        { name: '摩擦', url: '/NetCSS/Emoji/205967a9.gif' },
        { name: '该死', url: '/NetCSS/Emoji/2b75d348.gif' }
      ]
    },
    {
      title: '狗头',
      items: [
        { name: '稽狗', url: '/NetCSS/Emoji/2662492c.gif' },
        { name: '猛狗', url: '/NetCSS/Emoji/ac9c904b.gif' },
        { name: '没钱', url: '/NetCSS/Emoji/a343cecc.gif' },
        { name: '骚舞', url: '/NetCSS/Emoji/cabe1f20.gif' },
        { name: '鄙视', url: '/NetCSS/Emoji/4107c129.gif' },
        { name: '转圈', url: '/NetCSS/Emoji/6c35e761.gif' },
        { name: '吃瓜', url: '/NetCSS/Emoji/7360d6f3.gif' },
        { name: '思考', url: '/NetCSS/Emoji/15242c3d.gif' }
      ]
    },
    {
      title: '热梗',
      items: [
        { name: '你不是我们兄弟', url: 'https://img.meituan.net/content/b71a68f16777c3f0e14ba318b04a87aa517765.png' },
        { name: '多发点', url: 'https://img.meituan.net/content/fe1f60cb41e09fd2b570ad035f5d5b8673334.png' },
        { name: '暗中观察', url: 'https://img.meituan.net/content/b747d84c03e51eaa4ade9534883b7d1833776.jpg' },
        { name: '我投翔', url: 'https://img.meituan.net/content/356d3c458c31ca6057a8254c02c689aa44324.png' },
        { name: '受惊', url: 'https://img.meituan.net/content/db76953268e220e54b4727fe4dc8268d915.jpg' },
        { name: '男人的肯定', url: 'https://pic2.ziyuan.wang/user/v2jun/2025/01/webwxgetmsgimg_d7784aa75cade.png' },
        { name: '做大做强', url: 'https://pic2.ziyuan.wang/user/v2jun/2024/12/webwxgetmsgimg_f17b227dc0b65.gif' }
      ]
    },
    {
      title: '经典',
      items: [
        '踩', '狂踩', '淡定', '囧', '不要', '重拳出击', '砳砳', '滑稽砳砳', '沙发', '汗',
        '亲亲', '太开心', '酷', '思考', '发呆', '得瑟', '哈哈', '泪流满面', '放电', '困',
        '超人', '害羞', '呃', '哇哦', '要死了', '谢谢', '抓狂', '无奈', '不好笑', '感动',
        '喜欢', '疑问', '委屈', '你不行', '流口水', '咒骂', '耶耶', '被揍', '呦呵', '抱走'
      ].map((name) => ({ name, url: `face/${name}.gif` }))
    }
  ];

  const EMOJI_GROUPS = [
    {
      title: '常用',
      list: ['😅', '😭', '😂', '🥰', '😰', '🤡', '👀', '🐴', '🐶', '❓', '❤️', '💔', '⭐', '🔥', '💩', '🔞', '⚠️', '🎁', '🎉']
    },
    {
      title: '小黄脸',
      list: ['😀', '😁', '😂', '🤣', '😅', '😊', '😋', '😘', '🥰', '🤩', '🤔', '😐', '🙄', '😏', '😫', '🥱', '😜', '😒', '😔', '😨', '😰', '😱', '🥵', '😡', '🥳', '🥺', '🤭', '🧐', '😎', '😭', '🤑', '🤮']
    },
    {
      title: '手势',
      list: ['🤏', '👉', '✌️', '👌', '👍', '👎', '🤝', '🙏', '👏']
    }
  ];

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
  const clone = (v) => JSON.parse(JSON.stringify(v));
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
      autoOpenDetail: false,
      openTag: true,
      clickPostItemOpenDetail: true,
      closePostDetailBySpace: true,
      contentAutoCollapse: true,
      autoCollapseImages: true,
      viewType: 'table', // simple | table | card
      commentDisplayType: CommentDisplayType.FloorInFloorNoCallUser,
      newTabOpen: false,
      newTabOpenActive: false,
      base64: true,
      postWidth: '',
      customBgColor: '',
      maxAutoFetchPages: 8,
      takeOverInbox: true,
      themeMode: 'auto' // auto | light | dark
    };
  }

  function loadConfig() {
    const def = getDefaultConfig();
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (raw) return Object.assign(def, JSON.parse(raw));
    } catch (e) {}
    return def;
  }

  function saveConfig(cfg) {
    try { localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(cfg)); } catch (e) {}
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

  function loadPostCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      const cutoff = Date.now() - 3 * 24 * 3600 * 1000;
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
      const keys = Object.keys(cache);
      if (keys.length > 120) {
        keys.sort((a, b) => (cache[b].ts || 0) - (cache[a].ts || 0));
        const trimmed = {};
        keys.slice(0, 100).forEach((k) => { trimmed[k] = cache[k]; });
        localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(trimmed));
      } else {
        localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(cache));
      }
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
      paibiHtml: '',
      xuanshangHtml: '',
      createDate: '',
      clickCount: 0,
      replyCount: 0,
      totalReplies: 0,
      totalPages: 1,
      loadedPages: 1,
      hasMorePages: false,
      nextPageToLoad: 2,
      node: { title: '', url: '' },
      member: { username: '', uid: '', level: '', isOnline: false, medalsHtml: '' },
      actions: { reportUrl: '', rewardUrl: '', allRepliesUrl: '', favForm: null, replyForm: null },
      isFavorite: false,
      replyList: [],
      nestedReplies: [],
      nestedRedundReplies: []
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
      try { localStorage.setItem('yaohuo-next-uid', user.uid); } catch (e) {}
    } else {
      try { user.uid = localStorage.getItem('yaohuo-next-uid') || ''; } catch (e) {}
    }
    if (user.username) {
      try { localStorage.setItem('yaohuo-next-uname', user.username); } catch (e) {}
    } else {
      try { user.username = localStorage.getItem('yaohuo-next-uname') || ''; } catch (e) {}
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
    const src = img.getAttribute('src') || '';
    if (img.classList.contains('ubbemoji')) return false;
    if (/(^|\/)(face|NetCSS\/Emoji|NetImages|XinZhang|bbs\/medal)\//i.test(src)) return false;
    const w = Number(img.getAttribute('width') || 0);
    if (w > 0 && w <= 64) return false;
    return true;
  }

  // 将连续多图整理为类 Telegram 宫格（超过 6 张自动折叠，带 +N 遮罩与展开/收起栏）
  function buildTelegramImageAlbums(container) {
    if (!container || !state.config.autoCollapseImages) return;
    const MAX_VISIBLE = 6;

    // 找出所有连续的图片节点（允许中间间隔空白文本或 <br>）
    const children = Array.from(container.childNodes);
    const runs = [];
    let currentRun = [];

    const flushRun = () => {
      const imgs = currentRun.filter((n) => n.nodeType === 1 && isContentImage(n));
      if (imgs.length >= 2) {
        runs.push({ nodes: currentRun.slice(), imgs });
      }
      currentRun = [];
    };

    children.forEach((node) => {
      if (node.nodeType === 1 && isContentImage(node)) {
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
      const total = imgs.length;
      const hiddenCount = Math.max(0, total - MAX_VISIBLE);
      const gridClass = total === 2 ? 'cols-2' : (total === 4 ? 'cols-2' : 'cols-3');

      const album = document.createElement('div');
      album.className = `yhn-tg-album ${hiddenCount > 0 ? 'is-collapsed' : ''}`;
      album.dataset.total = String(total);

      const grid = document.createElement('div');
      grid.className = `yhn-tg-grid ${gridClass}`;

      imgs.forEach((img, idx) => {
        const tile = document.createElement('div');
        tile.className = `yhn-tg-tile ${idx >= MAX_VISIBLE ? 'yhn-tg-extra' : ''}`;
        tile.dataset.albumIndex = String(idx);

        const cleanImg = document.createElement('img');
        cleanImg.src = img.getAttribute('src') || img.src;
        cleanImg.setAttribute('referrerpolicy', 'no-referrer');
        cleanImg.setAttribute('loading', 'lazy');
        cleanImg.className = 'yhn-tg-img';
        tile.appendChild(cleanImg);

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

      const firstNode = nodes[0];
      if (firstNode && firstNode.parentNode) {
        firstNode.parentNode.insertBefore(album, firstNode);
        nodes.forEach((n) => n.remove());
      }
    });
  }

  function checkPhotoLink2Img(dom) {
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
            const dt = pTime.querySelector('.DateAndTime');
            post.createDate = (dt ? dt.textContent : pTime.textContent.replace('[时间]', '')).trim();
            pTime.remove();
          }
          const biao = cloneInfo.querySelector('.biaotiwenzi');
          if (biao) biao.remove();
          const parsedTitle = cloneInfo.textContent.replace(/^\[标题\]\s*/, '').trim();
          if (parsedTitle) post.title = parsedTitle;
        }

        const bbscontent = contentBox.querySelector('.bbscontent');
        if (bbscontent) {
          const bodyClone = bbscontent.cloneNode(true);
          checkPhotoLink2Img(bodyClone);
          post.contentHtml = bodyClone.innerHTML;
        } else {
          const fallbackClone = contentBox.cloneNode(true);
          fallbackClone.querySelectorAll('.Postinfo, .paibi, .xuanshang').forEach((el) => el.remove());
          checkPhotoLink2Img(fallbackClone);
          post.contentHtml = fallbackClone.innerHTML;
        }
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

        const favForm = opBox.querySelector('form.fav-form');
        if (favForm) {
          const fields = {};
          favForm.querySelectorAll('input').forEach((inp) => {
            if (inp.name) fields[inp.name] = inp.value;
          });
          const btn = favForm.querySelector('button[type="submit"], input[type="submit"]');
          const btnText = btn ? (btn.textContent || btn.value || '').trim() : '收藏';
          post.isFavorite = btnText.includes('取消');
          post.actions.favForm = { action: favForm.getAttribute('action') || '/bbs/Share.aspx', fields };
        }
      }

      const replyForm = doc.querySelector('form[name="f"][action*="book_re.aspx"]');
      if (replyForm) {
        const fields = {};
        replyForm.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) fields[inp.name] = inp.value;
        });
        if (fields.classid && !post.classid) post.classid = fields.classid;
        if (fields.siteid) post.siteid = fields.siteid;
        const fileReplyA = doc.querySelector('a.reply-file-link, a[href*="book_re_addfile.aspx"]');
        post.actions.replyForm = {
          action: replyForm.getAttribute('action') || `/bbs/book_re.aspx?siteid=${post.siteid}&classid=${post.classid}&id=${post.id}`,
          fileReplyUrl: fileReplyA ? fileReplyA.getAttribute('href') : `/bbs/book_re_addfile.aspx?action=class&siteid=${post.siteid || '1000'}&classid=${post.classid || '0'}&id=${post.id}`,
          fields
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
        let replyFloor = -1;
        let replyUsers = [];

        if (contentEl) {
          const cClone = contentEl.cloneNode(true);
          // 清理妖火原版无作用的“查看对话”按钮（本脚本已自带上下文抽屉）
          cClone.querySelectorAll('.reply-quote-chat').forEach((el) => el.remove());
          checkPhotoLink2Img(cClone);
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

          const retext = contentEl.querySelector('.retext');
          if (retext) {
            const rClone = retext.cloneNode(true);
            checkPhotoLink2Img(rClone);
            hideCallHtml = rClone.innerHTML;
          } else {
            const cleanClone = cClone.cloneNode(true);
            cleanClone.querySelectorAll('.reply-quote, .replay-other, .recolon').forEach((el) => el.remove());
            hideCallHtml = cleanClone.innerHTML.trim() || replyContentHtml;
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
          children: []
        });
      });
      return items;
    },

    async fetchReplyPage(post, pageNo) {
      const url = `${location.origin}/bbs/book_re.aspx?action=class&siteid=${post.siteid || '1000'}&classid=${post.classid || '0'}&id=${post.id}&ot=0&page=${pageNo}`;
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) return { replies: [], totalPages: post.totalPages };
      const html = await res.text();
      const doc = parseHtmlToDoc(html);
      let totalPages = post.totalPages;
      const tip = doc.querySelector('#KL_show_tip, .showpage');
      if (tip) {
        const m = tip.textContent.match(/(\d+)\s*\/\s*(\d+)/);
        if (m) totalPages = Math.max(totalPages, Number(m[2]));
      }
      return { replies: this.parseRepliesFromDoc(doc, post.member.uid), totalPages };
    },

    buildReplyTrees(post, rawReplies) {
      const mapByFloor = new Map();
      rawReplies.forEach((r) => {
        if (!mapByFloor.has(r.floor)) mapByFloor.set(r.floor, r);
      });
      const sorted = Array.from(mapByFloor.values()).sort((a, b) => a.floor - b.floor);
      sorted.forEach((r) => {
        if (r.replyFloor > 0 && !r.replyUsers.length) {
          const parent = mapByFloor.get(r.replyFloor);
          if (parent) r.replyUsers = [parent.username];
        }
      });
      post.replyList = sorted;
      post.replyCount = sorted.length;
      post.nestedReplies = this._buildNested(clone(sorted), false);
      post.nestedRedundReplies = this._buildNested(clone(sorted), true);
      return post;
    },

    _buildNested(list, redundant) {
      const byFloor = new Map();
      list.forEach((item) => {
        item.children = [];
        item.level = 0;
        byFloor.set(item.floor, item);
      });
      const roots = [];
      list.forEach((item) => {
        const parent = (item.replyFloor > 0 && item.replyFloor < item.floor && byFloor.has(item.replyFloor))
          ? byFloor.get(item.replyFloor)
          : null;
        if (parent) {
          item.level = parent.level + 1;
          parent.children.push(item);
          if (redundant) {
            const dup = clone(item);
            dup.children = [];
            dup.level = 0;
            dup.isDup = true;
            roots.push(dup);
          }
        } else {
          roots.push(item);
        }
      });
      const count = (node) => {
        node.children.sort((a, b) => a.floor - b.floor);
        node.replyCount = node.children.reduce((acc, c) => acc + 1 + count(c), 0);
        return node.replyCount;
      };
      roots.forEach(count);
      return roots;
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
    loadingMore: false,
    showRelation: false,
    relationTarget: null,
    isSticky: false,
    collapsedFloors: new Set(),
    hiddenFloors: new Set(),
    activeReplyEditorFloor: null,
    nativeStickyEl: null,
    nativeReplyAnchor: null,
    nativeReplyTarget: null, // { floor, username, uid }
    settingTab: 0
  };

  // ==================== UI 根容器 ====================
  let appRoot, modalOverlay, settingOverlay, inboxOverlay, tagOverlay, previewOverlay, toastBox, b64Box;

  function showToast(text, type = 'info') {
    if (!toastBox) return;
    const el = document.createElement('div');
    el.className = `yhn-msg ${type}`;
    el.textContent = text;
    toastBox.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function applyThemeAndStyle() {
    if (!appRoot) return;
    const dark = isDarkMode(state.config.themeMode);
    appRoot.classList.toggle('yhn-dark', dark);
    if (state.config.customBgColor) {
      document.body.style.backgroundColor = state.config.customBgColor;
    }
    document.body.classList.toggle('yhn-simple-mode', state.config.viewType === 'simple');
  }

  // ==================== 帖子详情渲染 ====================
  function getDisplayReplies() {
    const dt = state.config.commentDisplayType;
    const filterHidden = (nodes) => nodes
      .filter((n) => !state.hiddenFloors.has(n.floor))
      .map((n) => ({ ...n, children: n.children ? filterHidden(n.children) : [] }));

    if (dt === CommentDisplayType.FloorInFloorNoCallUser || dt === CommentDisplayType.FloorInFloor) {
      return filterHidden(state.post.nestedReplies);
    }
    if (dt === CommentDisplayType.FloorInFloorNested) {
      return filterHidden(state.post.nestedRedundReplies);
    }
    if (dt === CommentDisplayType.New) {
      return filterHidden(clone(state.post.replyList).reverse().map((r) => ({ ...r, level: 0, children: [] })));
    }
    if (dt === CommentDisplayType.OnlyOp) {
      return filterHidden(
        state.post.replyList
          .filter((r) => r.isOp || (state.post.member.username && r.username === state.post.member.username))
          .map((r) => ({ ...r, level: 0, children: [] }))
      );
    }
    return filterHidden(state.post.replyList.map((r) => ({ ...r, level: 0, children: [] })));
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

  function renderEditorHtml(replyFloor = 0, replyUser = '', replyUid = '', useType = 'reply-post') {
    const packTabsHtml = YAOHUO_EMOJI_PACKS.map((p, idx) =>
      `<span class="yhn-pack-tab ${idx === 0 ? 'active' : ''}" data-pack-tab="${idx}">${escHtml(p.title)}</span>`
    ).join('');

    const packPanelsHtml = YAOHUO_EMOJI_PACKS.map((p, idx) => `
      <div class="yhn-pack-grid ${idx === 0 ? 'active' : ''}" data-pack-body="${idx}">
        ${p.items.map((it) => {
          const previewSrc = it.url.startsWith('face/') ? `/${it.url}` : it.url;
          const ubbCode = `[img]${it.url}[/img]`;
          return `<span class="yhn-pack-item" data-insert-ubb="${escHtml(ubbCode)}" title="${escHtml(it.name)}"><img src="${escHtml(previewSrc)}" referrerpolicy="no-referrer" loading="lazy" onerror="this.style.display='none'" /><span>${escHtml(it.name)}</span></span>`;
        }).join('')}
      </div>
    `).join('');

    const emojiHtml = EMOJI_GROUPS.map((g) => `
      <div class="yhn-emoji-title">${escHtml(g.title)}</div>
      <div class="yhn-emoji-grid">${g.list.map((em) => `<span class="yhn-emoji-item" data-insert-emoji="${em}">${em}</span>`).join('')}</div>
    `).join('');

    const fileReplyUrl = (state.post.actions.replyForm && state.post.actions.replyForm.fileReplyUrl)
      || `/bbs/book_re_addfile.aspx?action=class&siteid=${state.post.siteid || '1000'}&classid=${state.post.classid || '0'}&id=${state.post.id}`;
    const nativeReplyUrl = replyFloor > 0
      ? `/bbs/Book_re.aspx?siteid=${state.post.siteid || '1000'}&classid=${state.post.classid || '0'}&lpage=1&page=1&reply=${replyFloor}&id=${state.post.id}&touserid=${replyUid || ''}`
      : `/bbs/book_re.aspx?siteid=${state.post.siteid || '1000'}&classid=${state.post.classid || '0'}&id=${state.post.id}`;

    return `
      <div class="yhn-editor" data-editor-floor="${replyFloor}" data-editor-user="${escHtml(replyUser)}" data-editor-uid="${escHtml(replyUid)}">
        ${replyFloor > 0 ? `<div class="yhn-editor-replying">正在回复 <b>${escHtml(replyUser)}</b> (#${replyFloor}楼) <a href="${escHtml(nativeReplyUrl)}" target="_blank" style="margin-left:8px;color:var(--yhn-primary)">打开原版回复页 ↗</a></div>` : ''}
        <div class="yhn-ubb-bar">
          <button type="button" class="yhn-ubb-btn" data-toggle-face="1" title="妖火表情包（点击光标处插入，支持穿插多个）">🎭 表情包</button>
          <button type="button" class="yhn-ubb-btn" data-toggle-emoji="1" title="Emoji">😊</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="link" title="插入链接">🔗 链接</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="img" title="插入图片">🖼️ 图片</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="video" title="插入视频">🎬 视频</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="audio" title="插入音频">🎵 音频</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="at" title="@提及用户">@提及</button>
          <span class="yhn-ubb-sep"></span>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="half" title="全角符号转半角">半</button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="b" title="加粗"><b>B</b></button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="i" title="斜体"><i>I</i></button>
          <button type="button" class="yhn-ubb-btn" data-ubb-cmd="u" title="下划线"><u>U</u></button>
        </div>
        <textarea class="yhn-textarea" placeholder="请不要乱打字回复，以免被加黑（Ctrl+Enter 发送）"></textarea>
        <div class="yhn-editor-bar">
          <div class="yhn-editor-left">
            <label class="yhn-checkbox"><input type="checkbox" class="yhn-sendmsg" /> 通知楼主</label>
            <a class="yhn-ubb-link" href="${escHtml(fileReplyUrl)}" target="_blank">📎 文件回帖</a>
          </div>
          <div class="yhn-editor-right">
            ${useType === 'reply-comment' ? `<button type="button" class="yhn-btn link small" data-cancel-inline-reply="1">取消</button>` : ''}
            <button type="button" class="yhn-btn small" data-submit-reply="1">快速回复</button>
          </div>
        </div>
        <div class="yhn-face-panel" style="display:none">
          <div class="yhn-pack-tabs">${packTabsHtml}</div>
          ${packPanelsHtml}
        </div>
        <div class="yhn-emoji-panel" style="display:none">${emojiHtml}</div>
      </div>
    `;
  }

  function renderCommentNode(c) {
    const collapsed = state.collapsedFloors.has(c.floor);
    const useClean = state.config.commentDisplayType === CommentDisplayType.FloorInFloorNoCallUser && c.level > 0;
    const html = useClean ? c.hideCallUserReplyContent : c.reply_content;
    const tagKey = c.uid || c.username;
    const childrenHtml = (!collapsed && c.children && c.children.length)
      ? `<div class="yhn-children">${c.children.map(renderCommentNode).join('')}</div>`
      : '';
    const inlineEditor = (!collapsed && state.activeReplyEditorFloor === c.floor && state.user.isLogin)
      ? renderEditorHtml(c.floor, c.username, c.uid, 'reply-comment')
      : '';

    return `
      <div class="yhn-comment yhn-floor-${c.floor} ${c.level === 0 ? 'yhn-level-0' : ''}" data-floor="${c.floor}">
        <div class="yhn-author">
          <div class="yhn-author-left">
            ${collapsed ? `<span class="yhn-expand-tag" data-toggle-collapse="${c.floor}" title="展开">▸</span>` : ''}
            <a class="yhn-username ${c.isOp ? 'is-op' : ''}" href="${c.uid ? '/bbs/userinfo.aspx?touserid=' + escHtml(c.uid) : 'javascript:void(0)'}" target="_blank">${escHtml(c.username)}</a>
            ${c.uid ? `<span class="yhn-uid">#${escHtml(c.uid)}</span>` : ''}
            ${c.isOp ? `<span class="yhn-badge op">楼主</span>` : ''}
            ${c.isDup ? `<span class="yhn-badge dup">DUP</span>` : ''}
            <span class="yhn-date">${escHtml(c.date)}</span>
            ${renderUserTagsHtml(tagKey, c.username)}
          </div>
          <div class="yhn-author-right">
            <div class="yhn-author-tools">
              <span class="yhn-tool" data-hide-floor="${c.floor}">隐藏</span>
              ${c.replyFloor > 0 ? `<span class="yhn-tool" data-context-floor="${c.floor}">上下文</span>` : ''}
              ${state.user.isLogin ? `<span class="yhn-tool" data-reply-floor="${c.floor}">回复</span>` : ''}
            </div>
            <span class="yhn-floor">#${c.floor}</span>
          </div>
        </div>
        ${!collapsed ? `
          <div class="yhn-comment-body">
            <div class="yhn-expand-line" data-toggle-collapse="${c.floor}" title="点击折叠/展开此楼"></div>
            <div class="yhn-comment-main">
              <div class="yhn-html-wrap"><div class="yhn-html-body">${html}</div></div>
              ${inlineEditor}
              ${childrenHtml}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderRelationPanelHtml() {
    if (!state.showRelation || !state.relationTarget) return '';
    const all = state.post.replyList;
    const byFloor = new Map(all.map((r) => [r.floor, r]));
    const chain = new Set();

    let cur = state.relationTarget;
    let guard = 0;
    while (cur && guard < 30) {
      chain.add(cur.floor);
      if (cur.replyFloor > 0 && byFloor.has(cur.replyFloor)) cur = byFloor.get(cur.replyFloor);
      else break;
      guard++;
    }
    let added = true;
    while (added) {
      added = false;
      all.forEach((r) => {
        if (!chain.has(r.floor) && r.replyFloor > 0 && chain.has(r.replyFloor)) {
          chain.add(r.floor);
          added = true;
        }
      });
    }
    const list = all.filter((r) => chain.has(r.floor)).sort((a, b) => a.floor - b.floor);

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
                <span class="yhn-date">${escHtml(r.date)}</span>
                <span class="yhn-floor yhn-clickable" data-jump-floor="${r.floor}" title="跳转到此楼">#${r.floor}</span>
              </div>
              <div class="yhn-html-body">${r.reply_content}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderPostDetail() {
    if (!modalOverlay) return;

    // 关键：重写 modalOverlay.innerHTML 前，先安全摘出已挂载的妖火原版回复框，防止被 innerHTML 销毁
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
    const dt = state.config.commentDisplayType;
    const replies = getDisplayReplies();
    const opTagKey = p.member.uid || p.member.username;
    const nestedActive = [
      CommentDisplayType.FloorInFloorNoCallUser,
      CommentDisplayType.FloorInFloor,
      CommentDisplayType.FloorInFloorNested,
      CommentDisplayType.Origin
    ].includes(dt);

    modalOverlay.className = `yhn-post-detail ${state.isStandalone ? 'yhn-standalone' : ''}`;
    modalOverlay.style.display = 'flex';
    if (!state.isStandalone) document.body.style.overflow = 'hidden';

    modalOverlay.innerHTML = `
      <div class="yhn-main">
        <div class="yhn-main-wrap" style="${state.config.postWidth ? 'width:' + escHtml(state.config.postWidth) : ''}">
          <!-- 帖子主卡片 -->
          <div class="yhn-box yhn-post-card">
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
                ${p.member.uid ? `<span class="yhn-uid">(ID:${escHtml(p.member.uid)})</span>` : ''}
                <span class="yhn-badge op">楼主</span>
                ${p.member.level ? `<span class="yhn-badge level">${escHtml(p.member.level)}</span>` : ''}
                ${p.member.isOnline ? `<span class="yhn-badge online">在线</span>` : ''}
                ${p.createDate ? `<span>· ${escHtml(p.createDate)}</span>` : ''}
                ${p.clickCount ? `<span>· ${p.clickCount} 阅</span>` : ''}
                ${renderUserTagsHtml(opTagKey, p.member.username)}
              </div>
              ${p.paibiHtml ? `<div class="yhn-banner">${p.paibiHtml}</div>` : ''}
              ${p.xuanshangHtml ? `<div class="yhn-banner">${p.xuanshangHtml}</div>` : ''}
            </div>

            <div class="yhn-post-body">
              ${state.detailLoading && !p.contentHtml
                ? `<div class="yhn-center-pad"><div class="yhn-loading large"></div></div>`
                : `<div class="yhn-html-wrap"><div class="yhn-html-body yhn-post-content-body">${p.contentHtml || '<i>（暂无正文）</i>'}</div></div>`}
            </div>

            <div class="yhn-toolbar">
              ${state.user.isLogin ? `<span class="yhn-tool" data-focus-reply="1">💬 回复</span>` : ''}
              ${p.actions.favForm ? `<span class="yhn-tool" data-toggle-fav="1">${p.isFavorite ? '★ 取消收藏' : '☆ 收藏'}</span>` : ''}
              ${p.actions.rewardUrl ? `<a class="yhn-tool" href="${escHtml(p.actions.rewardUrl)}" target="_blank">💰 打赏</a>` : ''}
              <span class="yhn-tool" data-copy-link="1">🔗 复制链接</span>
              ${p.actions.reportUrl ? `<a class="yhn-tool" href="${escHtml(p.actions.reportUrl)}" target="_blank">⚠️ 举报</a>` : ''}
              ${p.actions.allRepliesUrl ? `<a class="yhn-tool" href="${escHtml(p.actions.allRepliesUrl)}" target="_blank">📄 原版全部回复</a>` : ''}
            </div>
          </div>

          <!-- 回复区 -->
          <div class="yhn-box yhn-comment-box">
            <div class="yhn-cell yhn-flex-between">
              <div>
                <b>${p.totalReplies || p.replyCount}</b> 条回复
                ${p.replyCount < p.totalReplies ? `<span class="yhn-sub-hint">（已加载 ${p.replyCount} 条，第 ${p.loadedPages}/${p.totalPages} 页）</span>` : ''}
              </div>
              ${state.config.showToolbar ? `
                <div class="yhn-display-type">
                  <div class="yhn-dt-btn ${dt === CommentDisplayType.New ? 'active' : ''}" data-set-dt="${CommentDisplayType.New}">最新</div>
                  <div class="yhn-dt-btn ${dt === CommentDisplayType.OnlyOp ? 'active' : ''}" data-set-dt="${CommentDisplayType.OnlyOp}">只看楼主</div>
                  <div class="yhn-dt-drop-wrap">
                    <div class="yhn-dt-btn ${nestedActive ? 'active' : ''}" data-toggle-dt-menu="1">${getDisplayModeLabel(dt)} ▾</div>
                    <div class="yhn-dt-menu" style="display:none">
                      <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloorNoCallUser ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloorNoCallUser}">楼中楼</div>
                      <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloor ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloor}">楼中楼(含引用)</div>
                      <div class="yhn-dt-item ${dt === CommentDisplayType.FloorInFloorNested ? 'active' : ''}" data-set-dt="${CommentDisplayType.FloorInFloorNested}">冗余楼中楼</div>
                      <div class="yhn-dt-item ${dt === CommentDisplayType.Origin ? 'active' : ''}" data-set-dt="${CommentDisplayType.Origin}">妖火原版</div>
                    </div>
                  </div>
                </div>
              ` : ''}
            </div>

            ${state.detailLoading
              ? `<div class="yhn-center-pad"><div class="yhn-loading large"></div></div>`
              : (replies.length
                  ? `<div class="yhn-comments">${replies.map(renderCommentNode).join('')}</div>`
                  : `<div class="yhn-empty">目前尚无回复</div>`)}

            ${p.hasMorePages && !state.detailLoading ? `
              <div class="yhn-load-more-bar">
                <button type="button" class="yhn-btn small" data-load-more="1" ${state.loadingMore ? 'disabled' : ''}>
                  ${state.loadingMore ? '加载中...' : `加载下一页（${p.nextPageToLoad}/${p.totalPages}）`}
                </button>
                <button type="button" class="yhn-btn link small" data-load-all="1" ${state.loadingMore ? 'disabled' : ''} style="margin-left:8px">
                  加载全部剩余页（完善楼中楼）
                </button>
              </div>
            ` : ''}
          </div>

          <!-- 底部回复框（独立帖子页直接复用妖火原版回复框；弹框模式使用完整 UBB 回复框，绝不自动提交） -->
          ${state.user.isLogin && p.actions.replyForm ? `
            <div class="yhn-box yhn-reply-box ${state.isSticky ? 'sticky' : ''}">
              <div class="yhn-cell yhn-flex-between">
                <span>${state.isStandalone ? '回复本帖（妖火原版回复框）' : '添加一条新回复'}</span>
                <div>
                  ${state.isSticky ? `<span class="yhn-link-btn" data-toggle-sticky="1" style="margin-right:12px">取消停靠</span>` : ''}
                  <span class="yhn-link-btn" data-scroll-top="1">回到顶部</span>
                </div>
              </div>
              <div class="yhn-pad" id="yhn-reply-slot">
                ${state.isStandalone
                  ? `${state.nativeReplyTarget ? `<div class="yhn-editor-replying" style="margin-bottom:8px;border-radius:6px">正在回复 <b>${escHtml(state.nativeReplyTarget.username)}</b> (#${state.nativeReplyTarget.floor}楼) <span class="yhn-link-btn" data-clear-native-reply="1" style="margin-left:10px">取消回复此楼</span></div>` : ''}<div id="yhn-native-reply-mount"></div>`
                  : renderEditorHtml(0, '', '', 'reply-post')}
              </div>
            </div>
          ` : ''}
        </div>

        ${renderRelationPanelHtml()}

        <!-- 右侧悬浮工具 -->
        <div class="yhn-side-actions">
          ${!state.isStandalone ? `<div class="yhn-side-btn" data-close-modal="1" title="关闭 (ESC)">✕</div>` : ''}
          ${!state.isStandalone ? `<div class="yhn-side-btn" data-open-newtab="1" title="新标签打开原帖">↗</div>` : ''}
          <div class="yhn-side-btn" data-refresh-post="1" title="刷新帖子">↻</div>
          <div class="yhn-side-btn yhn-jump-box" title="跳转到指定楼层">
            <input type="text" class="yhn-jump-input" placeholder="楼" />
            <span data-jump-input="1">跳</span>
          </div>
          <div class="yhn-side-btn" data-scroll-top="1" title="回到顶部">↑</div>
        </div>
      </div>
    `;

    // 独立帖子页：把妖火原版 div.sticky 回复框直接挂载进 #yhn-native-reply-mount，保留 100% 原版 UBB/表情/文件回帖功能
    if (state.isStandalone) {
      mountNativeReplyBox();
    }

    // 类 Telegram 多图宫格自动折叠（适用于正文与回复区）
    if (state.config.autoCollapseImages) {
      modalOverlay.querySelectorAll('.yhn-html-body').forEach((body) => {
        buildTelegramImageAlbums(body);
        body.querySelectorAll('.retext').forEach((rt) => buildTelegramImageAlbums(rt));
      });
    }

    // 正文超长自动折叠检测
    if (state.config.contentAutoCollapse) {
      modalOverlay.querySelectorAll('.yhn-html-wrap').forEach((wrap) => {
        const body = wrap.querySelector('.yhn-html-body');
        if (body && body.getBoundingClientRect().height > 720) {
          body.classList.add('yhn-collapse-mask');
          const btn = document.createElement('div');
          btn.className = 'yhn-expand-btn';
          btn.textContent = '展开全文';
          btn.onclick = (ev) => {
            ev.stopPropagation();
            body.classList.remove('yhn-collapse-mask');
            btn.remove();
          };
          wrap.appendChild(btn);
        }
      });
    }
  }

  // ==================== 帖子加载与操作 ====================
  async function openPostDetail(id, href, title = '', fromCurrentDoc = false) {
    const post = getDefaultPost({ id, href: href || `${location.origin}/bbs-${id}.html`, title });
    state.post = post;
    state.showDetail = true;
    state.detailLoading = !fromCurrentDoc;
    state.showRelation = false;
    state.collapsedFloors.clear();
    state.hiddenFloors.clear();
    state.activeReplyEditorFloor = null;

    if (!state.isStandalone && post.href && (!window.history.state || !window.history.state.yhnModal)) {
      window.history.pushState({ yhnModal: true }, '', post.href);
    }
    renderPostDetail();

    try {
      let doc = document;
      if (!fromCurrentDoc) {
        const res = await fetch(post.href, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        doc = parseHtmlToDoc(await res.text());
      }

      let allReplies = YaohuoParser.parsePostDocument(doc, post);
      post.loadedPages = 1;
      if (post.actions.replyForm || post.actions.favForm) {
        state.user.isLogin = true;
      }

      if (post.contentHtml) {
        state.cache[post.id] = { title: post.title, contentHtml: post.contentHtml, ts: Date.now() };
        savePostCache(state.cache);
      }

      const maxPages = Math.min(post.totalPages || 1, Math.max(1, Number(state.config.maxAutoFetchPages) || 4));
      if (maxPages > 1 && post.classid) {
        for (let p = 2; p <= maxPages; p++) {
          await sleep(220);
          const { replies, totalPages } = await YaohuoParser.fetchReplyPage(post, p);
          post.totalPages = totalPages;
          allReplies = allReplies.concat(replies);
          post.loadedPages = p;
        }
      }

      post.nextPageToLoad = post.loadedPages + 1;
      post.hasMorePages = post.loadedPages < post.totalPages;
      YaohuoParser.buildReplyTrees(post, allReplies);
    } catch (err) {
      showToast('帖子加载失败：' + err.message, 'error');
    } finally {
      state.detailLoading = false;
      renderPostDetail();
    }
  }

  function closePostDetail(fromHistory = false) {
    if (state.isStandalone || !state.showDetail) return;
    state.showDetail = false;
    state.showRelation = false;
    renderPostDetail();
    if (!fromHistory && window.history.state && window.history.state.yhnModal) {
      window.history.back();
    }
  }

  async function loadMoreReplies() {
    if (state.loadingMore || !state.post.hasMorePages) return;
    state.loadingMore = true;
    renderPostDetail();
    try {
      const p = state.post.nextPageToLoad;
      const { replies, totalPages } = await YaohuoParser.fetchReplyPage(state.post, p);
      state.post.totalPages = totalPages;
      state.post.loadedPages = p;
      state.post.nextPageToLoad = p + 1;
      state.post.hasMorePages = p < totalPages;
      YaohuoParser.buildReplyTrees(state.post, state.post.replyList.concat(replies));
    } catch (e) {
      showToast('加载更多回复失败', 'error');
    } finally {
      state.loadingMore = false;
      renderPostDetail();
    }
  }

  async function loadAllRemainingReplies() {
    if (state.loadingMore || !state.post.hasMorePages) return;
    state.loadingMore = true;
    renderPostDetail();
    try {
      while (state.post.hasMorePages) {
        const p = state.post.nextPageToLoad;
        const { replies, totalPages } = await YaohuoParser.fetchReplyPage(state.post, p);
        state.post.totalPages = totalPages;
        state.post.loadedPages = p;
        state.post.nextPageToLoad = p + 1;
        state.post.hasMorePages = p < totalPages;
        YaohuoParser.buildReplyTrees(state.post, state.post.replyList.concat(replies));
        if (state.post.hasMorePages) await sleep(220);
      }
      showToast(`已加载全部 ${state.post.totalPages} 页回复`, 'success');
    } catch (e) {
      showToast('加载剩余回复失败', 'error');
    } finally {
      state.loadingMore = false;
      renderPostDetail();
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

  function scrollToAndFocusReplyBox() {
    const box = modalOverlay.querySelector('.yhn-reply-box');
    if (box) {
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setTimeout(() => {
      const input = modalOverlay.querySelector('#yhn-native-reply-mount .ubb-wys, #yhn-native-reply-mount textarea, .yhn-reply-box .yhn-textarea');
      if (input) input.focus();
    }, 180);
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
    if (state.nativeReplyTarget) {
      setHidden('reply', state.nativeReplyTarget.floor);
      setHidden('touserid', state.nativeReplyTarget.uid || '');
    } else {
      setHidden('reply', '');
      setHidden('touserid', '');
    }
  }

  function applyUbbCommand(editorEl, cmd) {
    const ta = editorEl.querySelector('.yhn-textarea');
    if (!ta) return;
    const start = ta.selectionStart || 0;
    const end = ta.selectionEnd || 0;
    const sel = ta.value.slice(start, end);

    const replaceSel = (text, cursorOffset = null) => {
      ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
      ta.focus();
      const pos = cursorOffset !== null ? start + cursorOffset : start + text.length;
      ta.setSelectionRange(pos, pos);
    };

    if (cmd === 'b' || cmd === 'i' || cmd === 'u') {
      replaceSel(`[${cmd}]${sel}[/${cmd}]`, sel ? null : 3);
    } else if (cmd === 'link') {
      const url = prompt('请输入链接地址（如 https://...）：', 'https://');
      if (!url) return;
      const label = sel || prompt('请输入链接文字（留空直接显示网址）：', '') || url;
      replaceSel(`[url=${url}]${label}[/url]`);
    } else if (cmd === 'img') {
      const url = prompt('请输入图片地址（https://...）：', 'https://');
      if (!url) return;
      replaceSel(`[img]${url}[/img]`);
    } else if (cmd === 'video') {
      const url = prompt('请输入视频地址：', 'https://');
      if (!url) return;
      replaceSel(`[video]${url}[/video]`);
    } else if (cmd === 'audio') {
      const url = prompt('请输入音频地址：', 'https://');
      if (!url) return;
      replaceSel(`[audio]${url}[/audio]`);
    } else if (cmd === 'at') {
      const name = prompt('请输入要 @ 的用户昵称或 ID：', '');
      if (!name) return;
      replaceSel(`@${name.trim()} `);
    } else if (cmd === 'half') {
      const src = sel || ta.value;
      const converted = src.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');
      if (sel) replaceSel(converted);
      else { ta.value = converted; ta.focus(); }
      showToast('已转换为半角符号', 'success');
    }
  }

  function jumpToFloor(floorVal) {
    const list = state.post.replyList;
    if (!list.length) return showToast('暂无回复可跳转', 'warning');
    let target = Number(floorVal);
    if (!target || isNaN(target)) target = list[list.length - 1].floor;
    const el = modalOverlay.querySelector(`.yhn-floor-${target}`);
    if (!el) return showToast(`未在已加载回复中找到 #${target} 楼`, 'warning');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('yhn-ding');
    setTimeout(() => el.classList.remove('yhn-ding'), 2000);
  }

  // 仅在用户主动点击回复按钮或按 Ctrl+Enter 时触发
  async function handleManualReplySubmit(editorEl) {
    const textarea = editorEl.querySelector('.yhn-textarea');
    const text = (textarea ? textarea.value : '').trim();
    if (!text) return showToast('请输入回复内容', 'warning');
    const formMeta = state.post.actions && state.post.actions.replyForm;
    if (!formMeta) return showToast('未检测到回复表单，请打开原帖页面回复', 'warning');

    const btn = editorEl.querySelector('[data-submit-reply]');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '发送中...';

    try {
      const replyFloor = Number(editorEl.dataset.editorFloor || 0);
      const replyUser = editorEl.dataset.editorUser || '';
      const replyUid = editorEl.dataset.editorUid || '';
      const sendMsgEl = editorEl.querySelector('.yhn-sendmsg');

      const params = new URLSearchParams();
      Object.entries(formMeta.fields || {}).forEach(([k, v]) => params.set(k, v));
      params.set('content', text);
      params.set('g', '快速回复');
      if (sendMsgEl && sendMsgEl.checked) params.set('sendmsg', '1');
      if (replyFloor > 0) {
        params.set('reply', String(replyFloor));
        if (replyUid) params.set('touserid', String(replyUid));
      }

      const res = await fetch(new URL(formMeta.action, location.origin).href, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: params.toString()
      });
      const resText = await res.text();
      if (resText.includes('回复成功') || resText.includes('返回主题') || res.redirected) {
        const newFloor = (state.post.replyList.length ? Math.max(...state.post.replyList.map((r) => r.floor)) : 0) + 1;
        const safeBody = escHtml(text).replace(/\n/g, '<br/>');
        state.post.replyList.push({
          id: 'local_' + Date.now(),
          floor: newFloor,
          username: state.user.username || '我',
          uid: state.user.uid || '',
          date: '刚刚',
          isOp: !!(state.user.uid && state.user.uid === state.post.member.uid),
          isDup: false,
          level: replyFloor > 0 ? 1 : 0,
          replyCount: 0,
          replyFloor: replyFloor || -1,
          replyUsers: replyUser ? [replyUser] : [],
          reply_content: replyFloor > 0
            ? `<span class="replay-other">回复${replyFloor}楼</span>: <span class="retext">${safeBody}</span>`
            : `<span class="retext">${safeBody}</span>`,
          hideCallUserReplyContent: `<span class="retext">${safeBody}</span>`,
          children: []
        });
        state.post.totalReplies = Math.max(state.post.totalReplies + 1, state.post.replyList.length);
        YaohuoParser.buildReplyTrees(state.post, state.post.replyList);
        state.activeReplyEditorFloor = null;
        state.isSticky = false;
        showToast('回复成功', 'success');
        renderPostDetail();
      } else {
        const tipDoc = parseHtmlToDoc(resText);
        const tip = (tipDoc.querySelector('.tip') || tipDoc.body).textContent.trim().slice(0, 80);
        showToast(tip || '回复失败，请尝试在原页面回复', 'error');
        btn.disabled = false;
        btn.textContent = '回复';
      }
    } catch (e) {
      showToast('网络异常，回复失败', 'error');
      btn.disabled = false;
      btn.textContent = '回复';
    }
  }

  async function toggleFavorite() {
    const favForm = state.post.actions && state.post.actions.favForm;
    if (!favForm) return showToast('未找到收藏表单', 'warning');
    try {
      const params = new URLSearchParams(favForm.fields);
      await fetch(new URL(favForm.action, location.origin).href, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      });
      state.post.isFavorite = !state.post.isFavorite;
      showToast(state.post.isFavorite ? '已收藏' : '已取消收藏', 'success');
      renderPostDetail();
    } catch (e) {
      showToast('收藏操作失败', 'error');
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
      bodyHtml = `
        <div class="yhn-row">
          <span>列表展示方式</span>
          <div class="yhn-radio-group">
            <span class="${c.viewType === 'simple' ? 'active' : ''}" data-cfg-set="viewType" data-val="simple">简洁</span>
            <span class="${c.viewType === 'table' ? 'active' : ''}" data-cfg-set="viewType" data-val="table">默认</span>
            <span class="${c.viewType === 'card' ? 'active' : ''}" data-cfg-set="viewType" data-val="card">卡片</span>
          </div>
        </div>
        <div class="yhn-row"><span>点击帖子以弹框显示楼中楼</span>${sw('clickPostItemOpenDetail', c.clickPostItemOpenDetail)}</div>
        <div class="yhn-row"><span>新标签页打开帖子（关闭弹框时生效）</span>${sw('newTabOpen', c.newTabOpen)}</div>
        <div class="yhn-row"><span>新标签页打开时立即切换</span>${sw('newTabOpenActive', c.newTabOpenActive)}</div>
      `;
    } else if (t === 1) {
      bodyHtml = `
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
        <div class="yhn-row"><span>正文超长自动折叠</span>${sw('contentAutoCollapse', c.contentAutoCollapse)}</div>
        <div class="yhn-row"><span>多图自动折叠为类 TG 宫格（支持灯箱切图）</span>${sw('autoCollapseImages', c.autoCollapseImages)}</div>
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
      bodyHtml = `
        <div class="yhn-about">
          <h3>Yaohuo Kit v1.4.3 (妖火增强脚本)</h3>
          <p>纯原生零外部 CDN 依赖实现，适配妖火网 PC/移动端浏览器（<a href="https://github.com/juxiag/yaohuo-kit" target="_blank" style="color:var(--yhn-primary)">GitHub 仓库</a>）：</p>
          <ul>
            <li>列表页「预览」与弹框快速看帖，支持 ESC / 返回键关闭</li>
            <li>基于妖火精确楼层引用构建楼中楼嵌套与上下文对话抽屉</li>
            <li>图片点击灯箱缩放、正文超长折叠、划词 Base64 解码、用户标签</li>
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

  // ==================== 信箱弹框 ====================
  async function openInboxModal() {
    inboxOverlay.style.display = 'flex';
    inboxOverlay.innerHTML = `
      <div class="yhn-inbox-box">
        <div class="yhn-setting-head"><span>妖火信箱</span><span class="yhn-close-x" data-close-inbox="1">✕</span></div>
        <div class="yhn-center-pad"><div class="yhn-loading"></div></div>
      </div>
    `;
    try {
      const res = await fetch(`${location.origin}/bbs/messagelist.aspx`, { credentials: 'same-origin' });
      const doc = parseHtmlToDoc(await res.text());
      const rows = [];
      doc.querySelectorAll('a.msglist-row').forEach((a) => {
        const text = (a.querySelector('.msglist-text') || a).textContent.trim();
        const from = a.querySelector('.msglist-from') ? a.querySelector('.msglist-from').textContent.trim() : '';
        const time = a.querySelector('.msglist-time') ? a.querySelector('.msglist-time').textContent.trim() : '';
        rows.push({ href: a.getAttribute('href'), text, from, time });
      });
      inboxOverlay.innerHTML = `
        <div class="yhn-inbox-box">
          <div class="yhn-setting-head">
            <span>妖火信箱 (${rows.length})</span>
            <div>
              <a href="/bbs/messagelist.aspx" target="_blank" style="font-size:13px;margin-right:12px;color:var(--yhn-primary)">完整信箱 ↗</a>
              <span class="yhn-close-x" data-close-inbox="1">✕</span>
            </div>
          </div>
          <div class="yhn-inbox-list">
            ${rows.length ? rows.map((m) => `
              <a class="yhn-inbox-item" href="${escHtml(m.href)}" target="_blank">
                <div class="yhn-inbox-text">${escHtml(m.text)}</div>
                <div class="yhn-inbox-meta"><span>${escHtml(m.from)}</span><span>${escHtml(m.time)}</span></div>
              </a>
            `).join('') : `<div class="yhn-empty">暂无消息</div>`}
          </div>
        </div>
      `;
    } catch (e) {
      showToast('加载信箱失败', 'error');
      inboxOverlay.style.display = 'none';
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
      if (state.showDetail) renderPostDetail();
      enhanceMemberPage();
      showToast('标签已添加', 'success');
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    tagOverlay.querySelector('[data-save-tag]').onclick = save;
  }

  // ==================== 图片灯箱（支持相册左右切图与滚轮缩放） ====================
  const previewState = {
    list: [],
    index: 0,
    scale: 1
  };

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
      ${multi ? `<div class="yhn-preview-nav prev" data-preview-step="-1" title="上一张 (←)">‹</div>` : ''}
      <img src="${escHtml(src)}" referrerpolicy="no-referrer" style="transform:scale(${previewState.scale})" />
      ${multi ? `<div class="yhn-preview-nav next" data-preview-step="1" title="下一张 (→)">›</div>` : ''}
      ${multi ? `<div class="yhn-preview-counter">${previewState.index + 1} / ${previewState.list.length}</div>` : ''}
      <span class="yhn-preview-close" title="关闭 (ESC)">✕</span>
    `;
  }

  function openImagePreview(src, list = null, index = 0) {
    previewState.list = (Array.isArray(list) && list.length) ? list : [src];
    previewState.index = Math.max(0, Math.min(index, previewState.list.length - 1));
    previewState.scale = 1;
    renderImagePreview();
  }

  function stepImagePreview(delta) {
    if (previewState.list.length <= 1) return;
    previewState.index = (previewState.index + delta + previewState.list.length) % previewState.list.length;
    previewState.scale = 1;
    renderImagePreview();
  }

  // ==================== 列表页 & 空间页增强 ====================
  function enhanceTopicList() {
    const items = document.querySelectorAll('div.listdata');
    items.forEach((row) => {
      if (row.dataset.yhnEnhanced) return;
      const a = row.querySelector('a.topic-link[href^="/bbs-"], a[href*="book_view.aspx"]');
      const parsed = parseTopicLink(a);
      if (!parsed) return;
      row.dataset.yhnEnhanced = '1';
      row.classList.add('yhn-list-item');

      const btn = document.createElement('span');
      btn.className = 'yhn-preview-btn';
      btn.textContent = '预览';
      btn.addEventListener('click', async (e) => {
        stopEvent(e);
        let box = row.querySelector('.yhn-inline-preview');
        if (box) {
          const hidden = box.style.display === 'none';
          box.style.display = hidden ? 'block' : 'none';
          btn.textContent = hidden ? '收起' : '预览';
          return;
        }
        btn.textContent = '加载中...';
        try {
          let contentHtml = state.cache[parsed.id] && state.cache[parsed.id].contentHtml;
          if (!contentHtml) {
            const res = await fetch(parsed.href, { credentials: 'same-origin' });
            const doc = parseHtmlToDoc(await res.text());
            const tmp = getDefaultPost({ id: parsed.id });
            YaohuoParser.parsePostDocument(doc, tmp);
            contentHtml = tmp.contentHtml || '<i>（暂无正文内容）</i>';
            state.cache[parsed.id] = { title: tmp.title, contentHtml, ts: Date.now() };
            savePostCache(state.cache);
          }
          box = document.createElement('div');
          box.className = 'yhn-inline-preview';
          box.innerHTML = contentHtml;
          buildTelegramImageAlbums(box);
          box.addEventListener('click', (ev) => {
            if (ev.target.dataset && (ev.target.dataset.tgExpand || ev.target.dataset.tgToggle)) {
              ev.stopPropagation();
              const album = ev.target.closest('.yhn-tg-album');
              if (album) toggleTelegramAlbum(album);
              return;
            }
            if (ev.target.tagName !== 'A' && ev.target.tagName !== 'IMG') {
              openPostDetail(parsed.id, parsed.href, parsed.title, false);
            }
          });
          row.appendChild(box);
          btn.textContent = '收起';
        } catch (err) {
          btn.textContent = '预览';
          showToast('预览加载失败', 'error');
        }
      });
      row.appendChild(btn);
    });

    if (state.config.viewType === 'card') {
      let delay = 0;
      items.forEach((row) => {
        const btn = row.querySelector('.yhn-preview-btn');
        if (btn && btn.textContent === '预览') {
          setTimeout(() => { if (btn.textContent === '预览') btn.click(); }, delay);
          delay += 900;
        }
      });
    }
  }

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
    document.body.classList.add('yhn-hide-origin-post');
    openPostDetail(state.pageInfo.pageData.id, location.href, document.title, true);
  }

  function exitStandalonePost() {
    restoreNativeReplyBox();
    state.isStandalone = false;
    state.showDetail = false;
    state.nativeReplyTarget = null;
    document.body.classList.remove('yhn-hide-origin-post');
    renderPostDetail();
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
        if (state.config.closePostDetailBySpace) closePostDetail();
        return;
      }

      const target = e.target;

      // 妖火原版回复框内部交互完全交还给原版 JS，避免脚本拦截点击/聚焦/表情弹出
      if (target.closest('#yhn-native-reply-mount')) {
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
          openImagePreview(target.src);
        }
        return;
      }

      const btn = target.closest('[data-close-modal],[data-exit-standalone],[data-open-newtab],[data-refresh-post],[data-scroll-top],[data-toggle-sticky],[data-focus-reply],[data-toggle-fav],[data-copy-link],[data-load-more],[data-load-all],[data-set-dt],[data-toggle-dt-menu],[data-toggle-collapse],[data-hide-floor],[data-context-floor],[data-reply-floor],[data-clear-native-reply],[data-close-relation],[data-jump-floor],[data-jump-input],[data-add-tag-key],[data-del-tag-key],[data-toggle-emoji],[data-toggle-face],[data-pack-tab],[data-insert-ubb],[data-ubb-cmd],[data-insert-emoji],[data-cancel-inline-reply],[data-submit-reply]');
      if (!btn) {
        modalOverlay.querySelectorAll('.yhn-dt-menu').forEach((m) => { m.style.display = 'none'; });
        return;
      }

      if (btn.dataset.closeModal) return closePostDetail();
      if (btn.dataset.exitStandalone) return exitStandalonePost();
      if (btn.dataset.openNewtab) return gmOpenInTab(state.post.href || `${location.origin}/bbs-${state.post.id}.html`, state.config.newTabOpenActive);
      if (btn.dataset.refreshPost) return openPostDetail(state.post.id, state.post.href, state.post.title, false);
      if (btn.dataset.scrollTop) {
        if (state.isStandalone) window.scrollTo({ top: 0, behavior: 'smooth' });
        else modalOverlay.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (btn.dataset.toggleSticky) {
        state.isSticky = !state.isSticky;
        return renderPostDetail();
      }
      if (btn.dataset.focusReply) {
        return scrollToAndFocusReplyBox();
      }
      if (btn.dataset.toggleFav) return toggleFavorite();
      if (btn.dataset.copyLink) {
        const url = state.post.href || `${location.origin}/bbs-${state.post.id}.html`;
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        return showToast('帖子链接已复制', 'success');
      }
      if (btn.dataset.loadMore) return loadMoreReplies();
      if (btn.dataset.loadAll) return loadAllRemainingReplies();
      if (btn.dataset.toggleDtMenu) {
        const menu = btn.parentElement.querySelector('.yhn-dt-menu');
        if (menu) menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
        return;
      }
      if (btn.dataset.setDt !== undefined) {
        state.config.commentDisplayType = Number(btn.dataset.setDt);
        saveConfig(state.config);
        return renderPostDetail();
      }
      if (btn.dataset.toggleCollapse) {
        const f = Number(btn.dataset.toggleCollapse);
        if (state.collapsedFloors.has(f)) state.collapsedFloors.delete(f);
        else state.collapsedFloors.add(f);
        return renderPostDetail();
      }
      if (btn.dataset.hideFloor) {
        const f = Number(btn.dataset.hideFloor);
        state.hiddenFloors.add(f);
        showToast(`已临时隐藏 #${f} 楼`, 'success');
        return renderPostDetail();
      }
      if (btn.dataset.contextFloor) {
        const f = Number(btn.dataset.contextFloor);
        const found = state.post.replyList.find((r) => r.floor === f);
        if (found) {
          state.relationTarget = found;
          state.showRelation = true;
          renderPostDetail();
        }
        return;
      }
      if (btn.dataset.closeRelation) {
        state.showRelation = false;
        return renderPostDetail();
      }
      if (btn.dataset.jumpFloor) return jumpToFloor(btn.dataset.jumpFloor);
      if (btn.dataset.jumpInput) {
        const inp = modalOverlay.querySelector('.yhn-jump-input');
        return jumpToFloor(inp ? inp.value : '');
      }
      if (btn.dataset.replyFloor) {
        const f = Number(btn.dataset.replyFloor);
        if (state.isStandalone) {
          const found = state.post.replyList.find((r) => r.floor === f);
          state.nativeReplyTarget = found ? { floor: f, username: found.username, uid: found.uid } : { floor: f, username: '', uid: '' };
          renderPostDetail();
          scrollToAndFocusReplyBox();
          return;
        }
        state.activeReplyEditorFloor = state.activeReplyEditorFloor === f ? null : f;
        renderPostDetail();
        const ed = modalOverlay.querySelector(`.yhn-editor[data-editor-floor="${f}"]`);
        if (ed) {
          ed.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const ta = ed.querySelector('.yhn-textarea');
          if (ta) ta.focus();
        }
        return;
      }
      if (btn.dataset.clearNativeReply) {
        state.nativeReplyTarget = null;
        return renderPostDetail();
      }
      if (btn.dataset.cancelInlineReply) {
        state.activeReplyEditorFloor = null;
        return renderPostDetail();
      }
      if (btn.dataset.toggleFace) {
        const ed = btn.closest('.yhn-editor');
        const fp = ed.querySelector('.yhn-face-panel');
        const ep = ed.querySelector('.yhn-emoji-panel');
        if (ep) ep.style.display = 'none';
        if (fp) fp.style.display = fp.style.display === 'none' ? 'block' : 'none';
        return;
      }
      if (btn.dataset.packTab !== undefined) {
        const panel = btn.closest('.yhn-face-panel');
        const idx = btn.dataset.packTab;
        panel.querySelectorAll('.yhn-pack-tab').forEach((t) => t.classList.toggle('active', t.dataset.packTab === idx));
        panel.querySelectorAll('.yhn-pack-grid').forEach((g) => g.classList.toggle('active', g.dataset.packBody === idx));
        return;
      }
      if (btn.dataset.insertUbb) {
        const ed = btn.closest('.yhn-editor');
        const ta = ed.querySelector('.yhn-textarea');
        const code = btn.dataset.insertUbb;
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, start) + code + ta.value.slice(end);
        ta.focus();
        ta.setSelectionRange(start + code.length, start + code.length);
        return;
      }
      if (btn.dataset.ubbCmd) {
        return applyUbbCommand(btn.closest('.yhn-editor'), btn.dataset.ubbCmd);
      }
      if (btn.dataset.toggleEmoji) {
        const ed = btn.closest('.yhn-editor');
        const fp = ed.querySelector('.yhn-face-panel');
        const ep = ed.querySelector('.yhn-emoji-panel');
        if (fp) fp.style.display = 'none';
        if (ep) ep.style.display = ep.style.display === 'none' ? 'block' : 'none';
        return;
      }
      if (btn.dataset.insertEmoji) {
        const ed = btn.closest('.yhn-editor');
        const ta = ed.querySelector('.yhn-textarea');
        const em = btn.dataset.insertEmoji;
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, start) + em + ta.value.slice(end);
        ta.focus();
        ta.setSelectionRange(start + em.length, start + em.length);
        ed.querySelector('.yhn-emoji-panel').style.display = 'none';
        return;
      }
      if (btn.dataset.submitReply) {
        return handleManualReplySubmit(btn.closest('.yhn-editor'));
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
          renderPostDetail();
        }
      }
    });

    // 弹框内键盘快捷键（Ctrl+Enter 发送、楼层跳转回车）
    modalOverlay.addEventListener('keydown', (e) => {
      if (e.target.classList.contains('yhn-jump-input') && e.key === 'Enter') {
        jumpToFloor(e.target.value);
      } else if (e.target.classList.contains('yhn-textarea') && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleManualReplySubmit(e.target.closest('.yhn-editor'));
      }
    });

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
        if (state.showDetail) renderPostDetail();
        return renderSettingModal(true);
      }
      const setEl = e.target.closest('[data-cfg-set]');
      if (setEl) {
        const k = setEl.dataset.cfgSet;
        const v = setEl.dataset.val;
        if (k === 'viewType' && v === 'card' && state.config.viewType !== 'card') {
          if (!confirm('卡片模式会低速预拉取当前列表的帖子正文并缓存到本地，可能增加请求量，确定开启吗？')) return;
        }
        state.config[k] = v;
        saveConfig(state.config);
        applyThemeAndStyle();
        if (k === 'viewType' && v === 'card') enhanceTopicList();
        return renderSettingModal(true);
      }
      if (e.target.closest('[data-clear-cache]')) {
        state.cache = {};
        localStorage.removeItem(STORAGE_KEYS.CACHE);
        showToast('已清理本地帖子预览缓存', 'success');
      }
    });

    settingOverlay.addEventListener('change', (e) => {
      if (e.target.dataset.cfgSelect) {
        state.config[e.target.dataset.cfgSelect] = Number(e.target.value);
        saveConfig(state.config);
        if (state.showDetail) renderPostDetail();
      } else if (e.target.dataset.cfgInput) {
        const k = e.target.dataset.cfgInput;
        state.config[k] = k === 'maxAutoFetchPages' ? Math.max(1, Number(e.target.value) || 4) : e.target.value.trim();
        saveConfig(state.config);
        applyThemeAndStyle();
        if (state.showDetail) renderPostDetail();
      }
    });

    inboxOverlay.addEventListener('click', (e) => {
      if (e.target === inboxOverlay || e.target.closest('[data-close-inbox]')) {
        inboxOverlay.style.display = 'none';
      }
    });

    tagOverlay.addEventListener('click', (e) => {
      if (e.target === tagOverlay || e.target.closest('[data-close-tag]')) {
        tagOverlay.style.display = 'none';
      }
    });

    previewOverlay.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-preview-step]');
      if (nav) {
        e.stopPropagation();
        stepImagePreview(Number(nav.dataset.previewStep));
        return;
      }
      if (e.target === previewOverlay || e.target.classList.contains('yhn-preview-close')) {
        previewOverlay.style.display = 'none';
      }
    });
    previewOverlay.addEventListener('wheel', (e) => {
      e.preventDefault();
      previewState.scale = Math.min(5, Math.max(0.3, previewState.scale + (e.deltaY < 0 ? 0.15 : -0.15)));
      const img = previewOverlay.querySelector('img');
      if (img) img.style.transform = `scale(${previewState.scale})`;
    }, { passive: false });

    // 全局点击拦截（帖子弹框、信箱弹框、隐藏 Base64 提示）
    document.addEventListener('click', (e) => {
      if (b64Box.style.display !== 'none' && !b64Box.contains(e.target)) {
        b64Box.style.display = 'none';
      }
      const a = e.target.closest ? e.target.closest('a') : null;
      if (!a || a.closest('#yh-next-app')) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;

      const href = a.getAttribute('href') || '';
      if (state.config.takeOverInbox && href.includes('/bbs/messagelist.aspx') && state.pageInfo.pageType !== PageType.Inbox) {
        stopEvent(e);
        openInboxModal();
        return;
      }

      const topic = parseTopicLink(a);
      if (topic && state.pageInfo.pageType !== PageType.Post) {
        if (state.config.clickPostItemOpenDetail) {
          stopEvent(e);
          openPostDetail(topic.id, topic.href, topic.title, false);
          return;
        }
        if (state.config.newTabOpen) {
          stopEvent(e);
          gmOpenInTab(topic.href, state.config.newTabOpenActive);
        }
      }
    }, true);

    // 全局 ESC、灯箱左右切图与浏览器返回键
    window.addEventListener('keydown', (e) => {
      if (previewOverlay.style.display !== 'none') {
        if (e.key === 'ArrowLeft') { e.preventDefault(); return stepImagePreview(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); return stepImagePreview(1); }
        if (e.key === 'Escape') { previewOverlay.style.display = 'none'; return; }
      }
      if (e.key !== 'Escape') return;
      if (settingOverlay.style.display !== 'none') renderSettingModal(false);
      else if (inboxOverlay.style.display !== 'none') inboxOverlay.style.display = 'none';
      else if (tagOverlay.style.display !== 'none') tagOverlay.style.display = 'none';
      else if (state.showRelation) { state.showRelation = false; renderPostDetail(); }
      else if (state.showDetail && !state.isStandalone) closePostDetail();
    });

    window.addEventListener('popstate', () => {
      if (state.showDetail && !state.isStandalone) closePostDetail(true);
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
      --yhn-text: #1e293b;
      --yhn-text-sub: #64748b;
      --yhn-text-muted: #94a3b8;
      --yhn-nick: #2b6cb0;
      --yhn-nick-op: #1d4ed8;
      --yhn-border: #e2e8f0;
      --yhn-guide: #dbe4ef;
      --yhn-primary: #2563eb;
      --yhn-danger: #ef4444;
      --yhn-floor-bg: #f1f5f9;
      --yhn-quote-bg: #f8fafc;
      --yhn-shadow: 0 8px 28px rgba(15, 23, 42, 0.12);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 14px;
      line-height: 1.65;
      color: var(--yhn-text);
    }
    #yh-next-app a { font-size: inherit; }
    #yh-next-app.yhn-dark {
      --yhn-bg: #0f141a;
      --yhn-card: #18202a;
      --yhn-card-alt: #1f2a37;
      --yhn-text: #e6edf3;
      --yhn-text-sub: #8b949e;
      --yhn-text-muted: #6e7681;
      --yhn-nick: #79c0ff;
      --yhn-nick-op: #58a6ff;
      --yhn-border: #2a3441;
      --yhn-guide: #303d4d;
      --yhn-primary: #4c8dff;
      --yhn-floor-bg: #243040;
      --yhn-quote-bg: #1e2835;
      --yhn-shadow: 0 8px 28px rgba(0, 0, 0, 0.5);
    }
    body.yhn-hide-origin-post > *:not(#yh-next-app) { display: none !important; }

    .yhn-preview-btn {
      display: inline-block; margin-left: 8px; padding: 1px 7px; font-size: 12px;
      border-radius: 4px; background: rgba(51, 112, 255, 0.12); color: #3370ff;
      cursor: pointer; user-select: none;
    }
    .yhn-preview-btn:hover { background: rgba(51, 112, 255, 0.22); }
    .yhn-inline-preview {
      margin: 8px 0 4px; padding: 10px 12px; border-radius: 8px;
      background: rgba(127, 127, 127, 0.08); border: 1px solid rgba(127, 127, 127, 0.2);
      max-height: 260px; overflow: auto; font-size: 13px; line-height: 1.6; cursor: pointer;
    }
    .yhn-inline-preview img { max-width: 100%; height: auto; }
    body.yhn-simple-mode .listdata img[alt="附"], body.yhn-simple-mode .listdata .right { opacity: 0.55; }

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
      position: fixed; inset: 0; z-index: 100010; background: rgba(20, 24, 30, 0.72);
      overflow-y: auto; display: none; justify-content: center; padding: 24px 16px 80px; box-sizing: border-box;
    }
    .yhn-post-detail.yhn-standalone { position: static; background: var(--yhn-bg); min-height: 100vh; }
    .yhn-main { position: relative; display: flex; align-items: flex-start; gap: 16px; max-width: 100%; }
    .yhn-main-wrap { width: min(820px, 92vw); display: flex; flex-direction: column; gap: 14px; }
    .yhn-box {
      background: var(--yhn-card); color: var(--yhn-text); border-radius: 10px;
      box-shadow: var(--yhn-shadow); border: 1px solid var(--yhn-border); overflow: visible;
    }
    .yhn-post-card { overflow: hidden; }
    .yhn-post-header { padding: 16px 20px 12px; border-bottom: 1px solid var(--yhn-border); }
    .yhn-breadcrumb { font-size: 13px; color: var(--yhn-text-sub); display: flex; align-items: center; gap: 6px; }
    .yhn-breadcrumb a { color: var(--yhn-primary); text-decoration: none; }
    .yhn-back-origin {
      margin-left: auto; cursor: pointer; color: var(--yhn-primary); font-size: 12px;
      padding: 2px 8px; border-radius: 4px; background: var(--yhn-card-alt);
    }
    .yhn-post-title { margin: 10px 0 8px; font-size: 20px; font-weight: 700; line-height: 1.4; color: var(--yhn-text); }
    .yhn-post-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; color: var(--yhn-text-sub); }
    .yhn-banner { margin-top: 10px; padding: 8px 12px; border-radius: 6px; background: var(--yhn-card-alt); font-size: 13px; }
    .yhn-post-body { padding: 18px 22px; font-size: 15px; line-height: 1.78; word-break: break-word; color: var(--yhn-text); }
    .yhn-html-body img { max-width: 100%; height: auto; border-radius: 5px; }
    .yhn-html-body img:not([width]):not(.ubbemoji) { max-height: 440px; object-fit: contain; cursor: zoom-in; }
    .yhn-comment-main .yhn-html-body img:not([width]):not(.ubbemoji) { max-height: 280px; }
    .yhn-html-body img.ubbemoji { display: inline; max-height: 240px; vertical-align: middle; border-radius: 3px; cursor: default; }
    .yhn-html-body img[src^="face/"], .yhn-html-body img[src*="/face/"] { display: inline; max-height: 36px; vertical-align: middle; border-radius: 2px; cursor: default; }
    .yhn-comment-main .retext { font-size: 14.5px !important; line-height: 1.72 !important; }
    .yhn-html-body .replay-other { font-size: 12.5px !important; color: var(--yhn-primary); margin-right: 4px; }
    .yhn-html-body .replay-other a { font-size: 12.5px !important; color: var(--yhn-primary); text-decoration: none; font-weight: 500; }
    .yhn-html-body .recolon { font-size: 12.5px; color: var(--yhn-text-muted); margin-right: 4px; }

    /* 类 Telegram 多图宫格自动折叠 */
    .yhn-tg-album {
      margin: 10px 0 6px;
      max-width: 560px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid var(--yhn-border);
      background: var(--yhn-card-alt);
    }
    .yhn-tg-grid {
      display: grid;
      gap: 3px;
      background: var(--yhn-border);
    }
    .yhn-tg-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
    .yhn-tg-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
    .yhn-tg-tile {
      position: relative;
      aspect-ratio: 1 / 1;
      overflow: hidden;
      background: var(--yhn-card-alt);
    }
    .yhn-tg-grid.cols-2 .yhn-tg-tile { aspect-ratio: 4 / 3; }
    .yhn-tg-tile img.yhn-tg-img {
      display: block !important;
      width: 100% !important;
      height: 100% !important;
      max-height: none !important;
      object-fit: cover !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      cursor: zoom-in;
      transition: transform 0.2s ease;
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
      letter-spacing: 0.5px;
    }
    .yhn-tg-more-mask:hover { background: rgba(15, 23, 42, 0.68); }
    .yhn-tg-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 7px 12px;
      font-size: 12.5px;
      color: var(--yhn-text-sub);
      background: var(--yhn-card-alt);
    }
    .yhn-tg-toggle {
      color: var(--yhn-primary);
      font-weight: 600;
      cursor: pointer;
      user-select: none;
    }
    .yhn-tg-toggle:hover { text-decoration: underline; }
    .yhn-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px;
      border-top: 1px solid var(--yhn-border); background: var(--yhn-card-alt); font-size: 13px;
    }
    .yhn-tool { cursor: pointer; padding: 4px 8px; border-radius: 5px; color: var(--yhn-text-sub); text-decoration: none; user-select: none; }
    .yhn-tool:hover { background: var(--yhn-border); color: var(--yhn-text); }

    .yhn-cell { padding: 12px 18px; border-bottom: 1px solid var(--yhn-border); font-size: 14px; }
    .yhn-flex-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .yhn-sub-hint { font-size: 12px; color: var(--yhn-text-sub); }
    .yhn-comment { padding: 8px 0 4px; transition: background 0.2s; }
    .yhn-comment.yhn-level-0 { padding: 14px 20px; border-bottom: 1px solid var(--yhn-border); }
    .yhn-comment.yhn-level-0:hover { background: rgba(37, 99, 235, 0.02); }
    .yhn-comment.yhn-ding { background: rgba(255, 215, 0, 0.28) !important; }
    .yhn-author { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; margin-bottom: 4px; }
    .yhn-author-left { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .yhn-author-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .yhn-author-tools { display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s; }
    .yhn-comment:hover > .yhn-author .yhn-author-tools { opacity: 1; }
    .yhn-username { font-size: 13px; font-weight: 600; color: var(--yhn-nick); text-decoration: none; letter-spacing: 0.01em; }
    .yhn-username.is-op { color: var(--yhn-nick-op); }
    .yhn-username:hover { text-decoration: underline; }
    .yhn-uid, .yhn-date { font-size: 11.5px; color: var(--yhn-text-muted); }
    .yhn-badge { font-size: 11px; padding: 1px 6px; border-radius: 4px; font-weight: 600; line-height: 1.3; }
    .yhn-badge.op { color: var(--yhn-primary); background: rgba(37, 99, 235, 0.12); }
    .yhn-badge.dup { color: #ef4444; background: rgba(239, 68, 68, 0.12); }
    .yhn-badge.level { background: var(--yhn-floor-bg); color: var(--yhn-text-sub); }
    .yhn-badge.online { background: rgba(22, 163, 74, 0.15); color: #16a34a; }
    .yhn-floor { font-size: 11.5px; padding: 1px 7px; border-radius: 10px; background: var(--yhn-floor-bg); color: var(--yhn-text-sub); font-variant-numeric: tabular-nums; }
    .yhn-clickable { cursor: pointer; }
    .yhn-expand-tag { cursor: pointer; color: var(--yhn-primary); font-weight: bold; }
    .yhn-comment-body { display: flex; margin-top: 2px; }
    .yhn-expand-line { width: 18px; flex-shrink: 0; cursor: pointer; position: relative; }
    .yhn-expand-line::after {
      content: ""; position: absolute; left: 6px; top: 2px; bottom: 2px; width: 2px; border-radius: 2px;
      background: var(--yhn-guide); transition: background 0.15s;
    }
    .yhn-expand-line:hover::after { background: var(--yhn-primary); }
    .yhn-comment-main { flex: 1; min-width: 0; word-break: break-word; font-size: 14.5px; line-height: 1.72; color: var(--yhn-text); padding: 2px 0; }
    .yhn-children { margin-top: 6px; padding-left: 4px; }
    .yhn-comment-main .reply-quote {
      background: var(--yhn-quote-bg) !important;
      border: none !important;
      border-left: 3px solid var(--yhn-primary) !important;
      padding: 6px 10px !important;
      margin: 0 0 8px 0 !important;
      border-radius: 4px !important;
      font-size: 12.5px !important;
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
    .yhn-add-tag { font-size: 12px; color: var(--yhn-primary); cursor: pointer; opacity: 0; transition: opacity 0.15s; }
    .yhn-add-tag.visible, .yhn-author:hover .yhn-add-tag, .yhn-post-meta:hover .yhn-add-tag { opacity: 1; }
    .yhn-member-tags {
      margin-top: 10px; padding: 8px 10px; border-radius: 6px; background: rgba(127, 127, 127, 0.08);
      font-size: 13px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    }

    .yhn-html-wrap { position: relative; }
    .yhn-collapse-mask { max-height: 700px; overflow: hidden; -webkit-mask-image: linear-gradient(180deg, #000 80%, transparent); }
    .yhn-expand-btn {
      position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%);
      padding: 4px 16px; border-radius: 16px; background: var(--yhn-card);
      border: 1px solid var(--yhn-primary); color: var(--yhn-primary); cursor: pointer; font-size: 13px;
      box-shadow: var(--yhn-shadow);
    }

    .yhn-display-type { display: flex; align-items: center; background: var(--yhn-card-alt); padding: 3px; border-radius: 8px; gap: 2px; font-size: 13px; }
    .yhn-dt-btn { padding: 4px 10px; border-radius: 6px; cursor: pointer; color: var(--yhn-text-sub); user-select: none; }
    .yhn-dt-btn.active { background: var(--yhn-card); color: var(--yhn-text); font-weight: 600; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .yhn-dt-drop-wrap { position: relative; }
    .yhn-dt-menu {
      position: absolute; right: 0; top: calc(100% + 4px); background: var(--yhn-card);
      border: 1px solid var(--yhn-border); border-radius: 8px; box-shadow: var(--yhn-shadow);
      z-index: 20; min-width: 125px; overflow: hidden;
    }
    .yhn-dt-item { padding: 8px 12px; cursor: pointer; white-space: nowrap; }
    .yhn-dt-item:hover, .yhn-dt-item.active { background: var(--yhn-card-alt); color: var(--yhn-primary); }

    .yhn-reply-box.sticky { position: sticky; bottom: 0; z-index: 10; }
    .yhn-pad { padding: 12px 16px; }
    .yhn-editor { margin-top: 8px; border: 1px solid var(--yhn-border); border-radius: 8px; background: var(--yhn-card); position: relative; }
    .yhn-editor-replying { padding: 6px 12px; font-size: 12px; background: var(--yhn-card-alt); border-bottom: 1px solid var(--yhn-border); color: var(--yhn-text-sub); }
    .yhn-ubb-bar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 6px 8px;
      border-bottom: 1px solid var(--yhn-border); background: var(--yhn-card-alt);
    }
    .yhn-ubb-btn {
      border: 1px solid transparent; background: transparent; color: var(--yhn-text-sub);
      cursor: pointer; font-size: 12px; padding: 3px 7px; border-radius: 5px;
      display: inline-flex; align-items: center; gap: 3px;
    }
    .yhn-ubb-btn:hover { background: var(--yhn-border); color: var(--yhn-text); }
    .yhn-ubb-sep { width: 1px; height: 14px; background: var(--yhn-border); margin: 0 3px; }
    .yhn-ubb-link { font-size: 12px; color: var(--yhn-primary); text-decoration: none; }
    .yhn-ubb-link:hover { text-decoration: underline; }
    .yhn-face-panel {
      position: absolute; left: 8px; top: 38px; width: min(420px, 88vw); max-height: 280px; overflow-y: auto;
      background: var(--yhn-card); border: 1px solid var(--yhn-border); border-radius: 8px;
      padding: 10px; box-shadow: var(--yhn-shadow); z-index: 60;
    }
    .yhn-pack-tabs { display: flex; gap: 6px; border-bottom: 1px solid var(--yhn-border); padding-bottom: 6px; margin-bottom: 8px; }
    .yhn-pack-tab { padding: 3px 10px; border-radius: 5px; font-size: 12px; cursor: pointer; color: var(--yhn-text-sub); background: var(--yhn-card-alt); }
    .yhn-pack-tab.active { background: var(--yhn-primary); color: #fff; font-weight: 600; }
    .yhn-pack-grid { display: none; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .yhn-pack-grid.active { display: grid; }
    .yhn-pack-item {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
      padding: 6px 4px; border-radius: 6px; cursor: pointer; font-size: 11px; color: var(--yhn-text-sub);
      border: 1px solid transparent; text-align: center;
    }
    .yhn-pack-item:hover { background: var(--yhn-card-alt); border-color: var(--yhn-border); color: var(--yhn-primary); }
    .yhn-pack-item img { width: 34px; height: 34px; object-fit: contain; pointer-events: none; }
    .yhn-pack-item span { pointer-events: none; }
    .yhn-native-mounted { position: static !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; background: transparent !important; overflow: visible !important; }
    .yhn-native-mounted .ubb-box, .yhn-native-mounted .ubb-wys { pointer-events: auto !important; user-select: text !important; }
    .yhn-native-mounted .ubb-pop { z-index: 100150 !important; }
    #emoticon-container { z-index: 100200 !important; }
    .yhn-emoji-panel {
      position: absolute; left: 8px; top: 38px; width: 300px; max-height: 240px; overflow-y: auto;
      background: var(--yhn-card); border: 1px solid var(--yhn-border); border-radius: 8px;
      padding: 10px; box-shadow: var(--yhn-shadow); z-index: 60;
    }
    .yhn-textarea {
      width: 100%; min-height: 86px; border: none; outline: none; resize: vertical;
      padding: 10px 12px; box-sizing: border-box; background: transparent; color: var(--yhn-text);
      font-size: 14px; font-family: inherit;
    }
    .yhn-editor-bar {
      display: flex; align-items: center; justify-content: space-between; padding: 6px 10px;
      border-top: 1px solid var(--yhn-border); background: var(--yhn-card-alt);
    }
    .yhn-editor-left, .yhn-editor-right { display: flex; align-items: center; gap: 10px; }
    .yhn-icon-btn { border: none; background: transparent; color: var(--yhn-text-sub); cursor: pointer; font-size: 13px; padding: 3px 6px; border-radius: 4px; }
    .yhn-icon-btn:hover { background: var(--yhn-border); }
    .yhn-checkbox { font-size: 12px; color: var(--yhn-text-sub); display: flex; align-items: center; gap: 4px; cursor: pointer; }
    .yhn-emoji-title { font-size: 12px; color: var(--yhn-text-sub); margin: 4px 0; }
    .yhn-emoji-grid { display: flex; flex-wrap: wrap; gap: 4px; }
    .yhn-emoji-item { font-size: 20px; cursor: pointer; padding: 3px; border-radius: 4px; }
    .yhn-emoji-item:hover { background: var(--yhn-card-alt); }

    .yhn-relation-panel {
      position: sticky; top: 20px; width: 340px; max-height: 82vh; display: flex; flex-direction: column;
      background: var(--yhn-card); border-radius: 10px; border: 1px solid var(--yhn-border);
      box-shadow: var(--yhn-shadow); overflow: hidden;
    }
    .yhn-relation-list { overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; }
    .yhn-single-comment { padding: 10px; border-radius: 8px; background: var(--yhn-card-alt); }
    .yhn-single-comment.right { border-left: 3px solid var(--yhn-primary); }
    .yhn-sc-head { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 12px; }

    .yhn-side-actions { position: sticky; top: 20px; display: flex; flex-direction: column; gap: 8px; }
    .yhn-side-btn {
      width: 40px; min-height: 40px; border-radius: 8px; background: var(--yhn-card); color: var(--yhn-text);
      border: 1px solid var(--yhn-border); display: flex; flex-direction: column; align-items: center;
      justify-content: center; cursor: pointer; box-shadow: var(--yhn-shadow); font-size: 16px; user-select: none;
    }
    .yhn-side-btn:hover { color: var(--yhn-primary); border-color: var(--yhn-primary); }
    .yhn-jump-box { padding: 4px 2px; gap: 3px; font-size: 12px; }
    .yhn-jump-box input {
      width: 30px; height: 22px; text-align: center; border: 1px solid var(--yhn-border);
      border-radius: 4px; background: var(--yhn-card-alt); color: var(--yhn-text); font-size: 12px; padding: 0;
    }

    .yhn-preview-modal {
      position: fixed; inset: 0; z-index: 100080; background: rgba(0, 0, 0, 0.88);
      display: none; align-items: center; justify-content: center; user-select: none;
    }
    .yhn-preview-modal img { max-width: 88vw; max-height: 86vh; transition: transform 0.15s; border-radius: 6px; }
    .yhn-preview-close { position: fixed; top: 20px; right: 26px; color: #fff; font-size: 28px; cursor: pointer; opacity: 0.85; }
    .yhn-preview-close:hover { opacity: 1; }
    .yhn-preview-nav {
      position: fixed; top: 50%; transform: translateY(-50%); width: 46px; height: 64px;
      border-radius: 10px; background: rgba(255, 255, 255, 0.14); color: #fff;
      font-size: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer;
      transition: background 0.15s;
    }
    .yhn-preview-nav:hover { background: rgba(255, 255, 255, 0.28); }
    .yhn-preview-nav.prev { left: 20px; }
    .yhn-preview-nav.next { right: 20px; }
    .yhn-preview-counter {
      position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%);
      padding: 4px 14px; border-radius: 16px; background: rgba(0, 0, 0, 0.6);
      color: #fff; font-size: 13px; letter-spacing: 0.5px;
    }

    .yhn-modal-mask {
      position: fixed; inset: 0; z-index: 100040; background: rgba(0, 0, 0, 0.5);
      display: none; align-items: center; justify-content: center; padding: 16px;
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
    .yhn-radio-group { display: inline-flex; border: 1px solid var(--yhn-border); border-radius: 6px; overflow: hidden; }
    .yhn-radio-group span { padding: 4px 10px; font-size: 13px; cursor: pointer; border-left: 1px solid var(--yhn-border); }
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

    .yhn-inbox-list { overflow-y: auto; flex: 1; }
    .yhn-inbox-item { display: block; padding: 12px 16px; border-bottom: 1px solid var(--yhn-border); text-decoration: none; color: var(--yhn-text); }
    .yhn-inbox-item:hover { background: var(--yhn-card-alt); }
    .yhn-inbox-meta { display: flex; justify-content: space-between; margin-top: 4px; font-size: 12px; color: var(--yhn-text-sub); }

    .yhn-b64-tip {
      position: fixed; z-index: 100090; max-width: 280px; padding: 8px 12px; border-radius: 8px;
      background: var(--yhn-card); color: var(--yhn-text); border: 1px solid var(--yhn-primary);
      box-shadow: var(--yhn-shadow); cursor: pointer; font-size: 13px; word-break: break-all; display: none;
    }
    .yhn-b64-res { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }

    .yhn-msgs {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 100100;
      display: flex; flex-direction: column; gap: 8px; pointer-events: none;
    }
    .yhn-msg { padding: 9px 18px; border-radius: 8px; color: #fff; font-size: 13px; box-shadow: var(--yhn-shadow); background: #3370ff; }
    .yhn-msg.success { background: #16a34a; }
    .yhn-msg.warning { background: #d97706; }
    .yhn-msg.error { background: #dc2626; }

    .yhn-about ul { padding-left: 18px; margin: 8px 0; }
    .yhn-about li { margin: 6px 0; }

    @media (max-width: 768px) {
      .yhn-side-actions { display: none; }
      .yhn-relation-panel { position: fixed; inset: 10% 4%; width: auto; z-index: 100030; }
    }
  `);

  // ==================== 启动挂载 ====================
  function bootstrap() {
    if (document.getElementById('yh-next-app')) return;

    appRoot = document.createElement('div');
    appRoot.id = 'yh-next-app';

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
    setBtn.className = 'yhn-fab';
    setBtn.textContent = '⚙ Yaohuo Kit';
    setBtn.onclick = openSettingModal;
    fabGroup.appendChild(setBtn);

    modalOverlay = document.createElement('div');
    modalOverlay.className = 'yhn-post-detail';

    settingOverlay = document.createElement('div');
    settingOverlay.className = 'yhn-modal-mask';

    inboxOverlay = document.createElement('div');
    inboxOverlay.className = 'yhn-modal-mask';

    tagOverlay = document.createElement('div');
    tagOverlay.className = 'yhn-modal-mask';

    previewOverlay = document.createElement('div');
    previewOverlay.className = 'yhn-preview-modal';

    b64Box = document.createElement('div');
    b64Box.className = 'yhn-b64-tip';

    toastBox = document.createElement('div');
    toastBox.className = 'yhn-msgs';

    appRoot.append(fabGroup, modalOverlay, settingOverlay, inboxOverlay, tagOverlay, previewOverlay, b64Box, toastBox);
    document.body.appendChild(appRoot);

    applyThemeAndStyle();
    bindEvents();
    enhanceTopicList();
    enhanceMemberPage();

    if (state.pageInfo.pageType === PageType.List) {
      const mo = new MutationObserver(() => enhanceTopicList());
      mo.observe(document.body, { childList: true });
    }

    if (state.pageInfo.pageType === PageType.Post && state.config.autoOpenDetail) {
      enterStandalonePost();
    }

    gmRegisterMenu('脚本设置', openSettingModal);
    console.log('[YaohuoKit] v1.4.3 已成功加载');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
