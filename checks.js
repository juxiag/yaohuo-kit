'use strict';
const statusLine = document.querySelector('#status');
const results = document.querySelector('#results');
const log = text => { results.textContent += text + '\n'; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (ok, msg) => { if (!ok) throw Error(msg); };
const frame = async (variant) => {
  const el = document.createElement('iframe');
  el.setAttribute('aria-hidden','true');
  el.width = 1280; el.height = 900;
  el.src = '/' + variant;
  const loaded = new Promise(resolve => { el.onload = resolve; });
  document.body.append(el);
  await loaded;
  const w = el.contentWindow;
  assert(w.lab?.root, variant + ': startup ' + w.errors);
  return Object.assign(w.lab, { el, w, variant, q:sel => w.lab.root.querySelector(sel),
    qa:sel => Array.from(w.lab.root.querySelectorAll(sel)), flush:() => w.lab.root.scrollHeight + w.lab.root.getBoundingClientRect().height });
};

function rows(count, shape='mix', old=false, start=1) {
  return Array.from({length:count}, (_,i) => {
    const f=i+start, parent=shape==='chain'?f-1:shape==='star'?1:shape==='mix'&&f%4===0?f-1:-1;
    const uid=shape==='dup'?2:f%23+1;
    const text=shape==='dup'?'相同内容':`第${f}条测试回复：分页、楼中楼和内容折叠，保留原始文本。`+(shape==='long'&&f%10===0?'<br>测试段落'.repeat(95):'');
    const nick=`<a href="/bbs/userinfo.aspx?touserid=${uid}">用户${uid}</a>`;
    const body=`<span class="retext">${text}</span>`;
    const quote=parent>0&&parent<f?`<span class="${old?'reother':'replay-other'}"><a href="?tofloor=${parent}">回复${parent}楼</a></span>`:'';
    return old?`<div class="reline list-reply" data-floor="${f}"><b class="floornumber">${f}</b><span class="renick">${nick}</span><span class="retime">12-12 16:00</span>${quote}${body}</div>`:
      `<div class="forum-post" data-floor="${f}"><span class="user-nick">${nick}</span><i class="post-date">12-12 16:00</i><div class="post-content">${quote}${body}</div></div>`;
  }).join('');
}
function setup(l, n=24, {shape='mix',dt=0,old=false,style='default',theme='light',standalone=false}={}) {
  const s=l.state;
  const post=l.getDefaultPost({title:'测试帖子',id:'121',contentHtml:'正文',totalReplies:n});
  post.member.username='用户1'; post.member.uid='1';
  Object.assign(s,{post,showDetail:true,isStandalone:standalone,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig(),commentDisplayType:dt,uiStyle:style,themeMode:theme}});
  s.user.isLogin=true;
  s.collapsedFloors.clear();s.hiddenFloors.clear();s.expandedDupGroups.clear();
  const parsed=l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(rows(n,shape,old)),'1');
  l.parser.buildReplyTrees(post,parsed);
  l.applyThemeAndStyle();
  return post;
}
function click(l,sel) {
  const button=l.q(sel);
  assert(button,'missing '+sel);
  button.click();
}
function comments(l) {return l.q('.yhn-comments')?.innerHTML || '';}
function clean(l) {assert(l.w.errors.length===0,l.variant+': '+l.w.errors.join('; '));}

async function matrix(a,b) {
  let cases=0;
  for (const width of [390,1280]) {
    a.el.width=b.el.width=width;
    for (const old of [true,false]) for (const style of ['default','card','minimal','reddit'])
    for (const theme of ['light','dark']) for (const standalone of [false,true]) for (let dt=0;dt<6;dt++) {
      const opts={old,style,theme,standalone,dt};
      const check=label=>{
        assert(comments(a) && comments(a)===comments(b),`${label} ${JSON.stringify(opts)}`);
        assert(a.q('.yhn-comments').offsetHeight===b.q('.yhn-comments').offsetHeight,'height '+JSON.stringify(opts));
        clean(a);clean(b);
      };
      for (const l of [a,b]) {
        setup(l,24,opts); l.renderPostDetail();
        assert(l.w.innerWidth===width,'viewport');
        assert(l.app.classList.contains('yhn-style-'+style) && l.app.classList.contains('yhn-dark')===(theme==='dark'),'theme');
      }
      check('initial');
      const f=dt===4?23:4;
      for (const l of [a,b]) click(l,`[data-toggle-collapse="${f}"]`);
      check('fold');
      for (const l of [a,b]) click(l,`[data-toggle-collapse="${f}"]`);
      check('expand');
      const exportHTML=l=>l.buildPrintableHtml(true).replaceAll(l.w.location.pathname,'/fixture');
      assert(exportHTML(a)===exportHTML(b),'HTML export');
      if (++cases%24===0) {statusLine.textContent=`组合验证 ${cases}/384`;await wait(1);}
    }
  }
  log(`PASS ${cases} 组合：楼层 DOM / 高度 / 切换 / HTML 导出`);
}

async function behavior(a,b) {
  const {q,qa,state:s}=b;
  for (const shape of ['star','dup','chain']) for (let dt=0;dt<6;dt++) {
    for (const l of [a,b]) {
      setup(l,28,{shape,dt});l.renderPostDetail();
      if (l.q('[data-toggle-dup]')) click(l,'[data-toggle-dup]');
      if (l.q('[data-hide-floor="6"]')) click(l,'[data-hide-floor="6"]');
      if (l.q('[data-toggle-collapse="1"]')) {click(l,'[data-toggle-collapse="1"]');click(l,'[data-toggle-collapse="1"]');}
    }
    assert(comments(a)===comments(b),`shapes ${shape} ${dt}`);
  }
  for(const l of [a,b]) {
    const post=setup(l,12,{shape:'dup',dt:2});
    for(const row of post.replyList.slice(1)) row.replyFloor=1;
    l.parser.buildReplyTrees(post,post.replyList);l.renderPostDetail();
    click(l,'[data-toggle-dup]');click(l,'.yhn-children [data-toggle-collapse="5"]');
    assert(l.q('.yhn-dup-row.yhn-floor-5') && l.q('.yhn-comment.yhn-floor-5.is-collapsed'),'redundant duplicate');
  }
  assert(comments(a)===comments(b),'redundant + grouped');
  setup(b,30,{shape:'dup'}); b.renderPostDetail();
  assert(s.dupCollapsedCount===29,'duplicate count');
  click(b,'[data-set-dt="4"]');assert(!s.dupCollapsedCount,'stale OnlyOp count');
  setup(b,40,{shape:'long'});b.renderPostDetail();
  assert(qa('.yhn-collapse-mask').length===4,'long initial');
  const first=q('.yhn-collapse-mask');click(b,'[data-toggle-collapse="2"]');
  assert(first===q('.yhn-collapse-mask') && qa('.yhn-collapse-mask').length===4,'unrelated long');
  click(b,'[data-toggle-collapse="10"]');click(b,'[data-toggle-collapse="10"]');
  assert(qa('.yhn-collapse-mask').length===4,'restored long');
  click(b,'[data-set-dt="3"]');assert(qa('.yhn-collapse-mask').length===4,'long full rerender');
  const deep=setup(b,160,{shape:'chain'});b.renderPostDetail();
  const verifyDeep=()=>{
    assert(qa('.yhn-comment').length===160,'depth count');
    for(const v of qa('.yhn-comment').slice(1)) assert(+v.parentElement.closest('.yhn-comment')?.dataset.floor===+v.dataset.floor-1,'depth '+v.dataset.floor);
  };
  verifyDeep();click(b,'[data-toggle-collapse="40"]');click(b,'[data-toggle-collapse="40"]');verifyDeep();
  click(b,'[data-context-floor="160"]');assert(qa('.yhn-single-comment').length===160,'context length');
  click(b,'[data-close-relation]');
  const huge=Array.from({length:5000},(_,i)=>({...deep.replyList[0],floor:i+1,replyFloor:i}));
  b.parser.buildReplyTrees(deep,huge);
  assert(deep.byFloor.get(1).replyCount===4999,'depth 5000');
  const cycle=huge.slice(0,3);cycle[0].replyFloor=3;
  b.parser.buildReplyTrees(deep,cycle);b.renderPostDetail();click(b,'[data-context-floor="2"]');
  assert(qa('.yhn-single-comment').length===3,'cycle');
  log('PASS 18 种特殊树 / 聚合计数 / 长文遮罩 / 160 层父子与上下文 / 5000 层建树 / 环');

  const p=setup(b,24);p.actions.replyForm={};
  const iframe=b.w.document.createElement('iframe');
  s.replyIframeEl=iframe;s.replyIframeUrl=b.w.location.origin+'/bbs/book_re.aspx?siteid=1000&classid=0&id=121&ot=0';
  b.renderPostDetail();
  const doc=iframe.contentDocument;doc.body.textContent='local marker';
  const card=q('.yhn-post-card');
  click(b,'[data-context-floor="4"]');click(b,'[data-close-relation]');
  click(b,'[data-context-floor="8"]');
  b.w.dispatchEvent(new b.w.KeyboardEvent('keydown',{key:'Escape'}));
  assert(!q('.yhn-relation-panel'),'escape');
  click(b,'[data-toggle-collapse="3"]');click(b,'[data-set-dt="3"]');
  s.tags['2']=['local'];b.updateTags('2');assert(q('.yhn-user-tag'),'tag view');
  click(b,'[data-del-tag-key="2"]');assert(!q('.yhn-user-tag'),'delete tag');
  s.config.openTag=false;b.updateDetailOptions('openTag');
  s.config.autoCollapseImages=false;b.updateDetailOptions('autoCollapseImages');
  await wait(160);
  assert(iframe.contentDocument===doc && doc.body.textContent==='local marker' && q('.yhn-post-card')===card,'iframe document identity');
  clean(b);log('PASS 上下文 / Esc / 折叠 / 模式 / 标签 / 设置：空白 iframe 文档保留');
}

function relationJumps(l) {
  const {el,q,state:s,w}=l;
  const initialWidth=el.width;
  for (const width of [390,718,768,769,1280]) for (const standalone of [false,true]) {
    el.width=width;
    setup(l,32,{shape:'star',standalone});l.renderPostDetail();
    const label=`${width}px ${standalone?'standalone':'modal'}`;
    const open=()=>click(l,'[data-context-floor="4"]');
    const panel=()=>q('.yhn-relation-panel');
    open();
    const narrow=width<=768;
    assert(w.innerWidth===width && w.getComputedStyle(panel()).position===(narrow?'fixed':'sticky'),'layout '+label);
    const card=q('.yhn-post-card'),root=q('.yhn-floor-1');
    // Only remove the animation for this assertion; let the browser compute the real scroll position.
    const scroll=w.Element.prototype.scrollIntoView;
    root.scrollIntoView({block:'end',behavior:'instant'});
    w.Element.prototype.scrollIntoView=function(opts){scroll.call(this,{...opts,behavior:'instant'});};
    try { click(l,'[data-jump-floor="1"]'); }
    finally { w.Element.prototype.scrollIntoView=scroll; }
    assert(!!panel()===!narrow && s.showRelation===!narrow && !!s.relationTarget===!narrow,'context after jump '+label);
    assert(root.classList.contains('yhn-ding') && q('.yhn-post-card')===card,'highlight and keep post '+label);
    if (narrow) {
      const body=root.querySelector('.yhn-html-body').getBoundingClientRect();
      assert(body.top>=0 && body.bottom<=w.innerHeight && body.height>0,'parent text in viewport '+label);
    }
    if (!panel()) open();
    click(l,'[data-jump-floor="4"]');
    assert(!!panel()===!narrow && q('.yhn-floor-4').classList.contains('yhn-ding'),'child jump '+label);
    if (panel()) click(l,'[data-close-relation]');
    click(l,'[data-hide-floor="5"]');open();
    assert(!q('.yhn-floor-5'),'hidden target '+label);
    click(l,'[data-jump-floor="5"]');
    assert(panel() && s.showRelation && s.relationTarget.floor===4,'failed jump kept panel '+label);
    click(l,'[data-close-relation]');clean(l);
  }
  el.width=initialWidth;
  log('PASS 上下文跳转：390 / 718 / 768 / 769 / 1280px，弹窗与独立页，父楼 / 子楼 / 未找到目标');
}

async function paging(l) {
  const {w,state:s}=l;
  setup(l,1);
  const reply=(body,status=200)=>new Response(body,{status});
  const page=n=>rows(1,'mix',false,n);
  const topic=(n,first=1)=>`<a class="noafter" href="/bbs/book_re.aspx?getTotal=${n}&classid=123">${n}</a><div class="showpage">1/${n}</div>`+(first?page(first):'');
  const open=id=>l.openPostDetail(String(id),w.location.origin+`/bbs-${id}.html`);
  const requests=[];
  let active=0,peak=0,serve;
  w.mockGet=async url=>{
    const n=Number(url.searchParams.get('page'));
    requests.push(n); active++;peak=Math.max(peak,active);
    try {return await serve(n,url)} finally {active--;}
  };
  const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
  const list=()=>s.post.replyList.map(r=>r.floor).join();
  let gate=defer();
  serve=n=>n===0?reply(topic(3)):n===2?gate.promise:reply(page(n));
  const first=open(100);
  await wait(1);
  assert(s.bgFetchingPages && l.q('[data-load-more]').disabled,'auto lock');
  await l.loadPages('next');
  gate.resolve(reply('',503));await first;
  assert(requests.join()==='0,2,3'&&peak===2,'duplicate '+requests);
  assert(list()==='1,3'&&s.post.loadedPages===1&&s.post.nextPageToLoad===2&&l.q('[data-load-more]')?.disabled===false,'missing page');
  serve=n=>reply(page(n));await l.loadPages('next');
  assert(requests.join()==='0,2,3,2'&&s.post.loadedPages===3&&!s.post.hasMorePages&&list()==='1,2,3','retry '+requests);
  log(`PASS 503 断页，首次请求 [2,3]，重试 [2]，并发峰值 ${peak}`);

  requests.length=0;
  serve=n=>reply(n===0?topic(2,0):'<p>unparseable</p>');
  await open(101);
  assert(requests.join()==='0,1'&&s.post.nextPageToLoad===1&&s.post.loadedPages===0,'fallback retry');
  serve=n=>reply(page(n));await l.loadPages('next');await l.loadPages('next');
  assert(list()==='1,2','fallback recovery');
  requests.length=0;
  serve=n=>reply(n===0?topic(10):page(n));
  await open(102);
  assert(requests.join()==='0,2,3,4,5,6,7,8'&&s.post.nextPageToLoad===9,'cap '+requests);
  let builds=0;
  const build=l.parser.buildReplyTrees;
  l.parser.buildReplyTrees=function(...args){builds++;return build.apply(this,args)};
  const start=performance.now();await l.loadPages('all');
  assert(performance.now()-start>=218&&builds===1&&s.post.replyCount===10,'manual wait/build '+builds);
  l.parser.buildReplyTrees=build;
  log('PASS 首屏空页重试 / 自动上限 8 / 手动 220ms 间隔 / 两页一次建树');

  s.config.maxAutoFetchPages=1;
  for (const mode of ['next','all']) {
    gate=defer();serve=n=>n?gate.promise:reply(topic(3));
    await open(103);const stale=l.loadPages(mode);
    serve=n=>reply(topic(1,7));await open(104);
    const current=l.q('.yhn-comments');
    gate.resolve(reply(page(5)));await stale;
    assert(list()==='7'&&current===l.q('.yhn-comments')&&!s.loadingMore,mode+' crossed posts');
  }
  gate=defer();serve=n=>n?gate.promise:reply(topic(3));
  await open(105);const closed=l.loadPages('all');
  l.closePostDetail(true);gate.resolve(reply(page(5)));await closed;
  assert(!s.showDetail&&!s.loadingMore&&!l.root.childNodes.length&&list()==='1','late close');
  s.config.maxAutoFetchPages=3;requests.length=0;
  gate=defer();serve=n=>n===0?reply(topic(4)):n===2?gate.promise:reply(page(n));
  const auto=open(106);await wait(1);
  const newer=l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(page(7)),'1');
  l.parser.buildReplyTrees(s.post,newer.concat(s.post.replyList));
  click(l,'[data-load-all]');click(l,'[data-load-all]');gate.resolve(reply(page(2)));await auto;
  assert(list()==='1,2,3,4,7'&&requests.join()==='0,2,3,4','queue '+list()+' '+requests);
  log('PASS 切帖 / 关闭 / 新数据保留 / 后台期间连续加载全部');

  const link=w.document.createElement('a');link.href='/bbs-107.html';w.document.body.append(link);
  serve=()=>reply('local');requests.length=0;
  link.dispatchEvent(new w.MouseEvent('mouseover',{bubbles:true}));await wait(30);
  await l.fetchHtmlWithPrefetch(link.href);await wait(180);
  assert(requests.length===1,'hover before click');
  link.dispatchEvent(new w.MouseEvent('mouseover',{bubbles:true}));await wait(180);
  await l.fetchHtmlWithPrefetch(link.href);
  assert(requests.length===2,'prefetch reuse');link.remove();
  const cache={};
  for (let i=1;i<=250;i++) {cache[i]={ts:Date.now()+i,title:'test'};l.savePostCache(cache);}
  assert(Object.keys(cache).length<=120&&JSON.stringify(l.loadPostCache())===JSON.stringify(cache),'cache');
  cache.old={ts:Date.now()-4*86400000};l.savePostCache(cache);assert(!cache.old,'expiry');
  const write=w.localStorage.setItem;
  w.localStorage.setItem=()=>{throw Error('full')};l.savePostCache(cache);w.localStorage.setItem=write;
  log(`PASS 悬浮 30ms / 180ms 各一次请求，250 次写入后内存与持久化均 ${Object.keys(cache).length} 项，过期与满额`);
  clean(l);w.mockGet=null;
}

function images(a,b) {
  const src=Array.from({length:8},(_,i)=>`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><text y="15">${i}</text></svg>`)}`);
  const markup=src.map(u=>`<img src="${u}">`).join('<br>');
  for (const old of [true,false]) {
    for (const l of [a,b]) {
      const post=setup(l,8,{old});
      const doc=l.parseHtmlToDoc(`<div class="content"><div class="bbscontent">${markup}</div></div>`+rows(8,'mix',old).replace('第4条',markup+'第4条'));
      l.parser.buildReplyTrees(post,l.parser.parsePostDocument(doc,post));
      l.renderPostDetail();
      const gallery=l.q('.yhn-post-body .yhn-tg-album');
      assert(gallery && gallery.classList.contains('is-collapsed'),'album collapsed');
      click(l,'.yhn-post-body [data-tg-toggle]');
      assert(!gallery.classList.contains('is-collapsed'),'album toggle');
      click(l,'[data-toggle-collapse="3"]');click(l,'[data-toggle-collapse="3"]');
      assert(gallery===l.q('.yhn-post-body .yhn-tg-album')&&!gallery.classList.contains('is-collapsed'),'post album intact');
      const imgs=l.qa('.yhn-floor-4 img.yhn-tg-img');
      assert(imgs.length===8 && imgs.every((im,i)=>im.src===src[i]),'reply album order');
    }
    assert(a.state.post.contentHtml===b.state.post.contentHtml && JSON.stringify(a.state.post.replyList)===JSON.stringify(b.state.post.replyList),'image parse equality');
  }
  log('PASS 两套模板八图相册：顺序 / 展开状态 / 子楼恢复 / 解析一致');
}

async function articleImages(l) {
  l.el.width = 1280;
  const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ddd"/></svg>`);
  const portraitSrc = svg(600, 1200);
  const landscapeSrc = svg(640, 400);
  const markup = `<p>正文</p><img src="${portraitSrc}"><p>间隔</p><img src="${landscapeSrc}">`;
  for (const autoCollapse of [true, false]) {
    const post = setup(l, 4);
    l.state.config.autoCollapseImages = autoCollapse;
    post.contentHtml = markup;
    post.endNotice = '';
    l.renderPostDetail();
    const imgs = Array.from(l.q('.yhn-post-content-body').querySelectorAll('img'));
    assert(imgs.length === 2, 'two post images');
    for (let i = 0; i < 100 && !imgs.every(im => im.complete && im.naturalWidth > 0); i++) await wait(10);
    await wait(30);
    assert(imgs.every(im => im.complete && im.naturalWidth > 0), 'post images loaded');
    const [portrait, landscape] = imgs;
    assert(portrait.classList.contains('yhn-article-img') && landscape.classList.contains('yhn-article-img'), 'article img class');
    assert(portrait.classList.contains('yh-portrait'), 'portrait detected auto=' + autoCollapse);
    assert(!landscape.classList.contains('yh-portrait'), 'landscape not portrait auto=' + autoCollapse);
    const pr = portrait.getBoundingClientRect();
    const lr = landscape.getBoundingClientRect();
    assert(pr.width > 0 && pr.width <= 401, 'portrait width ' + pr.width + ' auto=' + autoCollapse);
    assert(pr.height > 700, 'portrait height ' + pr.height + ' auto=' + autoCollapse);
    assert(lr.width > 560, 'landscape width ' + lr.width + ' auto=' + autoCollapse);
  }
  clean(l);
  log('PASS 主帖图片：竖图约 400 宽识别 / 横图不截断 / 关闭多图折叠仍正常');
}

function endNotice(l) {
  const fixture = `<div id="book-view-content" class="content"><div class="bbscontent">正文</div></div><div class="tipmini">{Clover(ID1000)结束原因: 只有两条，删除提醒了  12-14 14:47}</div><div class="louzhuxinxi subtitle"></div>`;
  const post = l.getDefaultPost({ title: '已结束帖子', id: '1617599', contentHtml: '正文' });
  const replies = l.parser.parsePostDocument(l.parseHtmlToDoc(fixture), post);
  l.parser.buildReplyTrees(post, replies);
  assert(post.endNotice.includes('Clover(ID1000)') && post.endNotice.includes('只有两条，删除提醒了') && post.endNotice.includes('12-14 14:47'), 'parse end notice: ' + post.endNotice);
  const s = l.state;
  Object.assign(s, {
    post, showDetail: true, isStandalone: false, showRelation: false, relationTarget: null,
    detailLoading: false, bgFetchingPages: false, loadingMore: false,
    replyIframeEl: null, replyIframeUrl: '', tags: {},
    config: { ...l.getDefaultConfig() }
  });
  s.user.isLogin = false;
  s.collapsedFloors.clear(); s.hiddenFloors.clear(); s.expandedDupGroups.clear();
  l.applyThemeAndStyle();
  l.renderPostDetail();
  const body = l.q('.yhn-post-body');
  const notice = body.firstElementChild;
  assert(notice && notice.classList.contains('yhn-end-notice') && notice.getAttribute('role') === 'status', 'end notice placement');
  assert(notice.nextElementSibling && notice.nextElementSibling.classList.contains('yhn-html-wrap'), 'end notice before content');
  const txt = notice.textContent;
  for (const part of ['已结束', '结束原因：', '只有两条，删除提醒了', 'Clover(ID1000)', '12-14 14:47']) {
    assert(txt.includes(part), 'end notice text ' + part + ': ' + txt);
  }
  const phtml = l.buildPrintableHtml(false);
  assert(phtml.includes('已结束') && phtml.includes('只有两条，删除提醒了') && phtml.includes('<main class="post-body"><div class="yhn-end-notice"'), 'printable end notice');

  const normal = l.getDefaultPost({ title: '普通帖子', id: '1618017', contentHtml: '正文' });
  const normalReplies = l.parser.parsePostDocument(l.parseHtmlToDoc(`<div id="book-view-content" class="content"><div class="bbscontent">正文</div></div><div class="louzhuxinxi subtitle"></div>`), normal);
  l.parser.buildReplyTrees(normal, normalReplies);
  assert(normal.endNotice === '', 'normal endNotice empty');
  s.post = normal;
  l.renderPostDetail();
  assert(!l.q('.yhn-end-notice'), 'normal no notice');
  assert(!l.buildPrintableHtml(false).includes('yhn-end-notice'), 'normal printable no notice');

  const singleSpace = l.getDefaultPost({ title: '单空格结束提示', id: '2', contentHtml: '<p>正文</p>' });
  singleSpace.endNotice = '{Clover(ID1000)结束原因: 只有两条，删除提醒了 12-14 14:47}';
  l.parser.buildReplyTrees(singleSpace, []);
  s.post = singleSpace;
  l.renderPostDetail();
  const ss = l.q('.yhn-end-notice');
  assert(ss && ss.querySelector('.yhn-end-reason').textContent === '结束原因：只有两条，删除提醒了', 'single-space reason');
  assert(ss.querySelector('.yhn-end-meta')?.textContent.includes('12-14 14:47'), 'single-space time meta');
  assert(l.buildPrintableHtml(false).includes('.yhn-end-notice {'), 'printable notice style');

  const fallback = l.getDefaultPost({ title: '其他结束提示', id: '1', contentHtml: '<p>正文</p>' });
  fallback.endNotice = '{<img src=x onerror=alert(1)> 帖子已关闭}';
  l.parser.buildReplyTrees(fallback, []);
  s.post = fallback;
  l.renderPostDetail();
  const fb = l.q('.yhn-end-notice');
  assert(fb && !fb.querySelector('img') && fb.textContent.includes('<img src=x onerror=alert(1)> 帖子已关闭'), 'fallback escaped');
  clean(l);
  log('PASS 已结束帖子提示：解析 / 正文开头渲染 / 导出 / 普通帖无变化 / 转义降级');
}

const summary=arr=>{
  const sorted=arr.slice().sort((a,b)=>a-b);
  return [.5,.95].map(p=>+sorted[Math.ceil(sorted.length*p)-1].toFixed(3));
};
const samples={};
function measure(l,key,action,keep=true) {
  const start=performance.now();action();l.flush();const ms=performance.now()-start;
  if (keep) ((samples[key]??={})[l.variant]??=[]).push(+ms.toFixed(3));
}
function centered(l,n) {
  const btn=l.q(`[data-toggle-collapse="${n}"]`);
  const rect=btn.getBoundingClientRect();
  l.root.scrollTop+=rect.top+rect.height/2-l.root.clientHeight/2;
  const r=btn.getBoundingClientRect();
  assert(r.bottom>0&&r.top<l.w.innerHeight,'target not in viewport');
  return btn;
}
function countRemoval(l,n) {
  const mo=new MutationObserver(()=>{});
  mo.observe(l.q('.yhn-comment-box'),{childList:true,subtree:true});
  centered(l,n).click();
  let removed=0;
  for(const record of mo.takeRecords()) for(const child of record.removedNodes) if(child.nodeType===1) removed+=1+child.querySelectorAll('*').length;
  mo.disconnect();centered(l,n).click();l.flush();return removed;
}
async function perf(a,b) {
  for(const n of [20,160,500,1000]) {
    const floor=n===1000?502:2;
    const reps=n===1000?102:20;
    for(const l of [a,b]) {setup(l,n);l.renderPostDetail();l.flush();}
    assert(comments(a)===comments(b),'initial comparison');
    const heights=[a.flush(),b.flush()];
    assert(heights[0]===heights[1],'initial height');
    if(n===1000) log(`移除元素数：${countRemoval(a,floor)} → ${countRemoval(b,floor)}`);
    for (let i=-4;i<reps;i++) {
      for (const l of (i%4<2?[a,b]:[b,a])) {
        const target=centered(l,floor);
        measure(l,`fold-${n}`,()=>target.click(),i>=0);
        assert(l.state.collapsedFloors.has(floor)===(i%2===0),'toggle state');
      }
      assert(a.flush()===b.flush(),'fold height');
      if (i===0 || i===reps-1) assert(comments(a)===comments(b),'fold DOM');
      if (i%6===0) {statusLine.textContent=`${n} 楼 · 折叠与展开 ${i}/${reps}`; await wait(1);}
    }
    for(const l of [a,b]) clean(l);
    log(`折叠 ${n} 楼 (${reps} 次)，P50/P95 ms：${summary(samples['fold-'+n].original).join('/')} → ${summary(samples['fold-'+n].test).join('/')}`);
  }
  statusLine.textContent='1000 楼 · 上下文抽屉';
  for (let i=-2;i<16;i++) {
    for(const l of (i%2?[a,b]:[b,a])) {
      const open=l.q('[data-context-floor="504"]');
      measure(l,'contextOpen',()=>open.click(),i>=0);
      assert(l.qa('.yhn-single-comment').length===2,'context correspondence');
      const close=l.q('[data-close-relation]');
      measure(l,'contextClose',()=>close.click(),i>=0);
      assert(!l.q('.yhn-relation-panel'),'close');
    }
    if (i%3===0) await wait(1);
  }
  for (const key of ['contextOpen','contextClose']) log(`${key} P50/P95 ms：${summary(samples[key].original).join('/')} → ${summary(samples[key].test).join('/')}`);
  for (const n of [20,1000]) {
    statusLine.textContent=`${n} 楼 · 建树和首批渲染`;
    for(const l of [a,b]) setup(l,n);
    for(let i=-4;i<(n===20?100:24);i++) {
      for (const l of (i%2?[b,a]:[a,b])) {
        const p=l.state.post;
        measure(l,'tree-'+n,()=>l.parser.buildReplyTrees(p,p.replyList),i>=0);
        l.root.replaceChildren();l.flush();
        measure(l,'render-'+n,()=>l.renderPostDetail(),i>=0);
      }
      if (i%3===0) await wait(1);
    }
    for (const key of ['tree-'+n,'render-'+n]) log(`${key} P50/P95 ms：${summary(samples[key].original).join('/')} → ${summary(samples[key].test).join('/')}`);
  }
  document.querySelector('#samples').textContent=JSON.stringify(samples);
}

async function channels(test) {
  const release=await frame('release');
  for (const l of [release,test]) {
    const isTest=l===test;
    const prefix=isTest?'yaohuo-test-':'yaohuo-next-';
    assert(Object.keys(l.STORAGE_KEYS).length===6 && Object.values(l.STORAGE_KEYS).every(key=>key.startsWith(prefix)),'storage '+prefix);
    assert(l.w.menus.includes('检查更新')===!isTest,'update menu '+prefix);
    l.app.querySelector('#yhn-setting-fab').click();
    l.settings.querySelector('[data-setting-tab="3"]').click();
    assert(!!l.settings.querySelector('[data-check-update]')===!isTest,'update button '+prefix);
    assert(l.settings.textContent.includes(l.SCRIPT_VERSION),'about version '+prefix);
    l.w.dispatchEvent(new l.w.KeyboardEvent('keydown',{key:'Escape'}));
    l.state.settingTab=0;
  }
  test.checkForUpdates(true);test.checkForUpdates(false);
  assert(!test.state.updateInfo,'local update disabled');
  const requests=[];
  release.w.GM_xmlhttpRequest=({url,onload})=>{
    requests.push(new URL(url).pathname);
    onload({status:200,responseText:'// ==UserScript==\n// @version 999.0.0\n// ==/UserScript=='});
  };
  release.checkForUpdates(true);
  assert(release.state.updateInfo?.hasUpdate,'stable update version');
  assert(requests[0]==='/juxiag/yaohuo-kit/main/yaohuo-kit.user.js','update URL '+requests[0]);
  release.state.updateInfo=null;
  release.checkForUpdates(false);
  assert(requests.length===1 && release.state.updateInfo?.hasUpdate,'stable update cache');
  clean(test);clean(release);release.el.remove();
  log('PASS 正式版模拟更新和缓存 / 测试版更新关闭 / 菜单与存储隔离');
}

async function main() {
  const a=await frame('original'),b=await frame('test');
  log(`original: ${a.sha}\ntest: ${b.sha}`);
  statusLine.textContent='行为检查';
  await channels(b);
  relationJumps(b);
  await behavior(a,b);
  images(a,b);
  await articleImages(b);
  endNotice(b);
  statusLine.textContent='模拟分页与故障回放';
  await paging(b);
  await matrix(a,b);
  if (!location.search.includes('fast')) await perf(a,b);
  clean(a);clean(b);
  a.el.remove();b.el.remove();statusLine.textContent='全部通过';
}
async function report(result) {
  if (new URLSearchParams(location.search).has('check')) await fetch('/'+result);
}
main().then(()=>report('pass'),e=>{statusLine.textContent='FAIL '+e.stack;return report('fail');});
