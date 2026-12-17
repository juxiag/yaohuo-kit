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
function setup(l, n=24, {shape='mix',dt=0,old=false,style='default',theme='light',standalone=false,replyTimeFormat='exact'}={}) {
  const s=l.state;
  const post=l.getDefaultPost({title:'测试帖子',id:'121',contentHtml:'正文',totalReplies:n});
  post.member.username='用户1'; post.member.uid='1';
  Object.assign(s,{post,showDetail:true,isStandalone:standalone,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig(),commentDisplayType:dt,uiStyle:style,themeMode:theme,replyTimeFormat}});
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
function assertNoLegacyTools(l,label='') {
  assert(!l.q('[data-context-floor]') && !l.q('[data-hide-floor]'), 'legacy comment buttons exist '+label);
  const html=comments(l);
  assert(!html.includes('data-context-floor') && !html.includes('data-hide-floor'), 'legacy comment HTML '+label);
}

async function matrix(a,b) {
  let cases=0;
  for (const width of [390,1280]) {
    b.el.width=width;
    for (const old of [true,false]) for (const style of ['default','card','minimal','reddit'])
    for (const theme of ['light','dark']) for (const standalone of [false,true]) for (let dt=0;dt<6;dt++) {
      const opts={old,style,theme,standalone,dt};
      setup(b,24,opts); b.renderPostDetail();
      assert(b.w.innerWidth===width,'viewport');
      assert(b.app.classList.contains('yhn-style-'+style) && b.app.classList.contains('yhn-dark')===(theme==='dark'),'theme');
      const initial=comments(b);
      assert(initial.length>0,'initial comments '+JSON.stringify(opts));
      assertNoLegacyTools(b,JSON.stringify(opts));
      const height=b.q('.yhn-comments').offsetHeight;
      assert(height>0,'initial height '+JSON.stringify(opts));
      const f=dt===4?23:4;
      click(b,`[data-toggle-collapse="${f}"]`);
      if(style==='reddit') {
        assert(!b.state.collapsedFloors.has(f),'reddit keeps expanded '+JSON.stringify(opts));
        assert(comments(b)===initial,'reddit DOM stable '+JSON.stringify(opts));
      } else {
        assert(b.state.collapsedFloors.has(f),'fold state '+JSON.stringify(opts));
        assert(comments(b) && comments(b)!==initial,'fold DOM '+JSON.stringify(opts));
        click(b,`[data-toggle-collapse="${f}"]`);
        assert(!b.state.collapsedFloors.has(f),'expand state '+JSON.stringify(opts));
        assert(comments(b)===initial,'fold/expand roundtrip '+JSON.stringify(opts));
        assert(b.q('.yhn-comments').offsetHeight===height,'height restored '+JSON.stringify(opts));
      }
      const exportHTML=b.buildPrintableHtml(true);
      assert(exportHTML.includes('<section class="replies">') && exportHTML.includes('测试帖子'),'HTML export '+JSON.stringify(opts));
      clean(b);
      if (++cases%24===0) {statusLine.textContent=`组合验证 ${cases}/384`;await wait(1);}
    }
  }
  clean(a);
  log(`PASS ${cases} 组合：test 自身楼层 DOM / 折叠展开 / 高度恢复 / HTML 导出 / 无旧按钮`);
}

async function behavior(a,b) {
  const {q,qa,state:s}=b;
  for (const shape of ['star','dup','chain']) for (let dt=0;dt<6;dt++) {
    setup(b,28,{shape,dt}); b.renderPostDetail();
    assert(b.q('.yhn-comment-box'),`shapes comment box ${shape} ${dt}`);
    assertNoLegacyTools(b,`shapes ${shape} ${dt}`);
    if (b.q('[data-toggle-dup]')) click(b,'[data-toggle-dup]');
    if (b.q('[data-toggle-collapse="1"]')) {click(b,'[data-toggle-collapse="1"]');click(b,'[data-toggle-collapse="1"]');}
    assertNoLegacyTools(b,`shapes after ${shape} ${dt}`);
    clean(b);
  }
  {
    const post=setup(b,12,{shape:'dup',dt:2});
    for(const row of post.replyList.slice(1)) row.replyFloor=1;
    b.parser.buildReplyTrees(post,post.replyList); b.renderPostDetail();
    click(b,'[data-toggle-dup]'); click(b,'.yhn-children [data-toggle-collapse="5"]');
    assert(b.q('.yhn-dup-row.yhn-floor-5') && b.q('.yhn-comment.yhn-floor-5.is-collapsed'),'redundant duplicate');
    assertNoLegacyTools(b,'redundant + grouped');
  }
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
  const huge=Array.from({length:5000},(_,i)=>({...deep.replyList[0],floor:i+1,replyFloor:i}));
  b.parser.buildReplyTrees(deep,huge);
  assert(deep.byFloor.get(1).replyCount===4999,'depth 5000');
  const cycle=huge.slice(0,3);cycle[0].replyFloor=3;
  b.parser.buildReplyTrees(deep,cycle);
  s.showRelation=true; s.relationTarget=deep.byFloor.get(2);
  b.renderPostDetail();
  assert(qa('.yhn-single-comment').length===3,'cycle');
  b.w.dispatchEvent(new b.w.KeyboardEvent('keydown',{key:'Escape'}));
  assert(!q('.yhn-relation-panel'),'escape relation');
  s.showRelation=false; s.relationTarget=null;
  log('PASS 18 种特殊树 / 聚合计数 / 长文遮罩 / 160 层父子 / 5000 层建树 / 环 / 无旧按钮');

  const p=setup(b,24);p.actions.replyForm={};
  const iframe=b.w.document.createElement('iframe');
  s.replyIframeEl=iframe;s.replyIframeUrl=b.w.location.origin+'/bbs/book_re.aspx?siteid=1000&classid=0&id=121&ot=0';
  b.renderPostDetail();
  const doc=iframe.contentDocument;doc.body.textContent='local marker';
  const card=q('.yhn-post-card');
  click(b,'[data-toggle-collapse="3"]');click(b,'[data-set-dt="3"]');
  s.tags['2']=['local'];b.updateTags('2');assert(q('.yhn-user-tag'),'tag view');
  click(b,'[data-del-tag-key="2"]');assert(!q('.yhn-user-tag'),'delete tag');
  s.config.openTag=false;b.updateDetailOptions('openTag');
  s.config.autoCollapseImages=false;b.updateDetailOptions('autoCollapseImages');
  await wait(160);
  assert(iframe.contentDocument===doc && doc.body.textContent==='local marker' && q('.yhn-post-card')===card,'iframe document identity');
  assertNoLegacyTools(b,'iframe test');
  clean(b);log('PASS 折叠 / 模式 / 标签 / 设置：空白 iframe 文档保留');
}

function uiChecks(l) {
  const def=l.getDefaultConfig();
  assert(def.uiStyle==='default','default uiStyle');
  assert(def.replyTimeFormat==='relative','default replyTimeFormat '+def.replyTimeFormat);
  assert(def.commentDisplayType===0,'default commentDisplayType');
  assert(def.showToolbar===true,'default showToolbar');
  assert(def.autoOpenDetail===true,'default autoOpenDetail');
  assert(def.closePostDetailBySpace===true,'default closePostDetailBySpace');
  assert(def.contentAutoCollapse===true && def.autoCollapseImages===true && def.groupDuplicateReplies===true,'default collapse/group');
  assert(def.maxAutoFetchPages===4,'default maxAutoFetchPages '+def.maxAutoFetchPages);
  assert(def.postWidth==='','default postWidth');

  // 回复框标题不应再出现「妖火原版编辑器」
  l.el.width=1280;
  const headPost=setup(l,6,{shape:'mix'});
  headPost.actions.replyForm={action:'/bbs/book_re.aspx',fields:{}};
  l.renderPostDetail();
  const head=l.q('.yhn-reply-box .yhn-cell');
  assert(head && head.textContent.includes('回复本帖') && !head.textContent.includes('妖火原版编辑器'),'reply heading: '+(head?.textContent||''));
  assertNoLegacyTools(l,'reply heading post');
  l.closePostDetail();

  // 移动端 390px：元信息两行排版 + 已结束提示紧凑排版无溢出
  l.el.width=390;
  const mobilePost=l.getDefaultPost({title:'移动排版验证',id:'1618252',contentHtml:'<p>正文</p>',totalReplies:0});
  mobilePost.member.username='王多鱼'; mobilePost.member.uid='23210'; mobilePost.member.level='8级'; mobilePost.member.isOnline=true;
  mobilePost.createDate='2026-12-16 15:29'; mobilePost.clickCount=130;
  mobilePost.endNotice='{Clover(ID1000)结束原因: 只有两条，删除提醒了 12-14 14:47}';
  l.parser.buildReplyTrees(mobilePost,[]);
  Object.assign(l.state,{post:mobilePost,showDetail:true,isStandalone:false,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig()}});
  l.state.user.isLogin=false;
  l.state.collapsedFloors.clear(); l.state.hiddenFloors.clear(); l.state.expandedDupGroups.clear();
  l.applyThemeAndStyle();
  l.renderPostDetail();
  assert(l.w.innerWidth===390,'mobile width');
  const card=l.q('.yhn-post-card').getBoundingClientRect();
  const meta=l.q('.yhn-post-meta');
  const stats=l.q('.yhn-post-meta-stats');
  assert(meta && stats,'mobile meta stats');
  assert(stats.children.length===3 && stats.children[0].textContent==='2026-12-16 15:29'
    && stats.children[1].textContent==='·' && stats.children[2].textContent==='130 阅','stats content: '+stats.textContent);
  const statsStyle=l.w.getComputedStyle(stats);
  assert((statsStyle.display==='inline-flex'||statsStyle.display==='flex') && statsStyle.whiteSpace==='nowrap','stats inline nowrap: '+statsStyle.display);
  const metaRect=meta.getBoundingClientRect();
  const statsRect=stats.getBoundingClientRect();
  const row1Bottom=Math.max(...Array.from(meta.children).filter(el=>el!==stats).map(el=>el.getBoundingClientRect().bottom));
  assert(statsRect.top>=row1Bottom-0.5,'stats own second row: '+statsRect.top+' / '+row1Bottom);
  assert(statsRect.left>=card.left-0.5 && statsRect.right<=card.right+0.5,'stats within card');
  assert(statsRect.width>=metaRect.width-1,'stats full row width '+statsRect.width+' / '+metaRect.width);
  assert(meta.scrollWidth<=meta.clientWidth+1,'meta no overflow');

  const notice=l.q('.yhn-end-notice.is-ended');
  assert(notice,'mobile ended notice');
  const nRect=notice.getBoundingClientRect();
  assert(notice.scrollWidth<=notice.clientWidth+1,'ended notice no overflow');
  assert(nRect.right<=card.right+0.5,'ended notice within card');
  assertNoLegacyTools(l,'mobile post');
  l.closePostDetail();

  // 设置面板单选组不拆字换行
  l.app.querySelector('#yhn-setting-fab').click();
  l.settings.querySelector('[data-setting-tab="1"]').click();
  const rg=l.settings.querySelector('.yhn-radio-group');
  const rgSpan=rg && rg.querySelector('span');
  assert(rg && rgSpan,'setting radio group');
  assert(l.w.getComputedStyle(rg).whiteSpace==='nowrap' && l.w.getComputedStyle(rg).flexShrink==='0','radio group nowrap');
  assert(l.w.getComputedStyle(rgSpan).whiteSpace==='nowrap' && l.w.getComputedStyle(rgSpan).flexShrink==='0','radio span nowrap');
  assert(rgSpan.getBoundingClientRect().height<=34,'radio span single line '+rgSpan.getBoundingClientRect().height);
  l.w.dispatchEvent(new l.w.KeyboardEvent('keydown',{key:'Escape'}));
  l.state.settingTab=0;
  l.el.width=1280;
  clean(l);
  log('PASS 默认配置 / 回复标题 / 390px 元信息与已编辑提示无溢出 / 设置单选不折行');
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
  assert(requests.join()==='0,2,3,4'&&s.post.nextPageToLoad===5,'cap '+requests);
  let builds=0;
  const build=l.parser.buildReplyTrees;
  l.parser.buildReplyTrees=function(...args){builds++;return build.apply(this,args)};
  const start=performance.now();await l.loadPages('all');
  assert(performance.now()-start>=218&&builds===1&&s.post.replyCount===10,'manual wait/build '+builds);
  l.parser.buildReplyTrees=build;
  log('PASS 首屏空页重试 / 自动上限 4 / 手动 220ms 间隔 / 两页一次建树');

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
  const explicitSrc = svg(800, 600);
  const markup = `<p>正文</p><img src="${portraitSrc}"><p>间隔</p><img src="${landscapeSrc}"><p>指定宽</p><img src="${explicitSrc}" width="400">`;
  for (const autoCollapse of [true, false]) {
    const post = setup(l, 4);
    l.state.config.autoCollapseImages = autoCollapse;
    post.contentHtml = markup;
    post.endNotice = '';
    l.renderPostDetail();
    const imgs = Array.from(l.q('.yhn-post-content-body').querySelectorAll('img'));
    assert(imgs.length === 3, 'three post images');
    for (let i = 0; i < 100 && !imgs.every(im => im.complete && im.naturalWidth > 0); i++) await wait(10);
    await wait(30);
    assert(imgs.every(im => im.complete && im.naturalWidth > 0), 'post images loaded');
    const [portrait, landscape, explicit] = imgs;
    assert(portrait.classList.contains('yhn-article-img') && landscape.classList.contains('yhn-article-img') && explicit.classList.contains('yhn-article-img'), 'article img class');
    assert(portrait.classList.contains('yh-portrait'), 'portrait detected auto=' + autoCollapse);
    assert(!landscape.classList.contains('yh-portrait'), 'landscape not portrait auto=' + autoCollapse);
    const pr = portrait.getBoundingClientRect();
    const lr = landscape.getBoundingClientRect();
    const er = explicit.getBoundingClientRect();
    assert(pr.width > 0 && pr.width <= 401, 'portrait width ' + pr.width + ' auto=' + autoCollapse);
    assert(pr.height > 700, 'portrait height ' + pr.height + ' auto=' + autoCollapse);
    assert(lr.width > 560, 'landscape width ' + lr.width + ' auto=' + autoCollapse);
    assert(Math.abs(er.width - 400) <= 2, 'explicit width=400 preserved: ' + er.width + ' auto=' + autoCollapse);
  }
  clean(l);
  log('PASS 主帖图片：竖图约 400 宽识别 / 横图不截断 / 关闭多图折叠仍正常');
}

async function albumRatios(l) {
  l.el.width = 1280;
  const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ddd"/></svg>`);
  const run = async (dims) => {
    const post = setup(l, 4);
    l.state.config.autoCollapseImages = true;
    post.contentHtml = dims.map(([w, h]) => `<img src="${svg(w, h)}">`).join('');
    post.endNotice = '';
    l.renderPostDetail();
    const imgs = Array.from(l.q('.yhn-post-content-body').querySelectorAll('img.yhn-tg-img'));
    assert(imgs.length === dims.length, 'album img count ' + imgs.length + ' expected ' + dims.length);
    for (let i = 0; i < 150 && !imgs.every(im => im.complete && im.naturalWidth > 0); i++) await wait(10);
    await wait(50);
    assert(imgs.every(im => im.complete && im.naturalWidth > 0), 'album images loaded');
    const album = l.q('.yhn-post-body .yhn-tg-album');
    assert(album, 'album exists');
    return { album, imgs };
  };

  const mixed = await run([[400, 810], [706, 317]]);
  assert(!mixed.album.classList.contains('is-portrait'), 'mixed portrait/landscape not is-portrait');

  const longGroup = await run([[400, 889], [400, 889], [400, 2841]]);
  assert(!longGroup.album.classList.contains('is-portrait'), 'long image group not is-portrait');
  const longTiles = Array.from(longGroup.album.querySelectorAll('.yhn-tg-tile'));
  assert(longTiles.length === 3, 'long group tile count');
  assert(longTiles[2].querySelector('.yhn-tg-long-badge')?.textContent === '长图', 'third tile long badge');
  assert(longGroup.album.querySelector('.yhn-tg-grid.cols-3'), 'long group cols-3');

  const similar = await run([[400, 880], [400, 880], [400, 880]]);
  assert(similar.album.classList.contains('is-portrait'), 'similar portraits enter is-portrait');
  assert(!similar.album.querySelector('.yhn-tg-long-badge'), 'portrait mode has no long badge');

  clean(l);
  log('PASS 多图相册：混合比例/超长图保持统一宫格无留白 + 长图角标 + 等比例竖图全高模式');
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
  assert(phtml.includes('已结束') && phtml.includes('只有两条，删除提醒了') && phtml.includes('<main class="post-body"><div class="yhn-end-notice is-ended"'), 'printable end notice');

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

  const editedPost = l.getDefaultPost({ title: '修改提示', id: '1618237', contentHtml: '正文' });
  const editedFixture = `<div id="book-view-content" class="content"><div class="bbscontent">正文</div></div><div class="tipmini">{大鲨鱼(ID48474)修改此帖12-16 14:36}</div><div class="louzhuxinxi subtitle"></div>`;
  const editedReplies = l.parser.parsePostDocument(l.parseHtmlToDoc(editedFixture), editedPost);
  l.parser.buildReplyTrees(editedPost, editedReplies);
  assert(editedPost.endNotice === '', 'edited notice ignored: ' + editedPost.endNotice);
  s.post = editedPost;
  l.renderPostDetail();
  assert(!l.q('.yhn-end-notice'), 'edited notice not rendered');

  // Reddit 风格楼中楼连线色：多人公共主干统一中性色不断层，各自两人对聊支线整条同色且不同对不同色
  const rdRow = (f, uid, qf) => `<div class="forum-post" data-floor="${f}"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=${uid}">用户${uid}</a></span><i class="post-date">12-16 17:00</i><div class="post-content">${qf ? `<span class="replay-other"><a href="?tofloor=${qf}">回复${qf}楼</a></span>` : ''}<span class="retext">测试${f}</span></div></div>`;
  const rdPost = l.getDefaultPost({ title: 'Reddit连线色', id: '1619001', contentHtml: '正文', totalReplies: 5 });
  rdPost.member.uid = '1'; rdPost.member.username = '用户1';
  const rdDoc = l.parseHtmlToDoc(rdRow(1, 10, 0) + rdRow(2, 20, 1) + rdRow(3, 10, 2) + rdRow(4, 30, 1) + rdRow(5, 10, 4));
  l.parser.buildReplyTrees(rdPost, l.parser.parseRepliesFromDoc(rdDoc, '1'));
  s.post = rdPost;
  s.config = { ...l.getDefaultConfig(), uiStyle: 'reddit', commentDisplayType: 0 };
  l.applyThemeAndStyle();
  l.renderPostDetail();
  const f1 = l.q('.yhn-floor-1'), f2 = l.q('.yhn-floor-2'), f3 = l.q('.yhn-floor-3'), f4 = l.q('.yhn-floor-4'), f5 = l.q('.yhn-floor-5');
  assert(!f1.style.getPropertyValue('--yhn-rd-trunk') && !f2.style.getPropertyValue('--yhn-rd-branch') && !f4.style.getPropertyValue('--yhn-rd-branch'), 'multi-person parent trunk and direct curves stay continuous neutral');
  const t2 = f2.style.getPropertyValue('--yhn-rd-trunk');
  const b3 = f3.style.getPropertyValue('--yhn-rd-branch');
  const t4 = f4.style.getPropertyValue('--yhn-rd-trunk');
  const b5 = f5.style.getPropertyValue('--yhn-rd-branch');
  assert(t2 && t2 === b3, 'pair A<->B continuous trunk+branch color: ' + t2 + ' vs ' + b3);
  assert(t4 && t4 === b5, 'pair A<->C continuous trunk+branch color: ' + t4 + ' vs ' + b5);
  assert(t2 !== t4, 'different pairs get different soft colors: ' + t2 + ' vs ' + t4);
  s.config.redditLineMode = 'default';
  l.updateDetailOptions('redditLineMode');
  assert(!l.q('.yhn-floor-2').style.getPropertyValue('--yhn-rd-trunk') && !l.q('.yhn-floor-3').style.getPropertyValue('--yhn-rd-branch'), 'default redditLineMode clears pair colors');
  clean(l);
  log('PASS 仅保留已结束提示（过滤已编辑）+ Reddit 连线默认/多彩模式切换');
}

function deepIndentCap(l) {
  const boxRect = f => l.q(`.yhn-floor-${f}`).getBoundingClientRect();
  const mainRect = f => l.q(`.yhn-floor-${f} > .yhn-comment-body > .yhn-comment-main`).getBoundingClientRect();
  const replyTag = f => l.q(`.yhn-floor-${f} > .yhn-author .yhn-reply-to-tag`);

  l.el.width = 1280;
  for (const style of ['reddit', 'default']) {
    setup(l, 12, { shape: 'chain', style, theme: 'light', dt: 0 });
    l.renderPostDetail();
    assert(l.w.innerWidth === 1280, style + ' desktop width ' + l.w.innerWidth);
    assert(!l.q('.yhn-uid'), 'nick #uid removed');
    const boxes = Array.from({ length: 12 }, (_, i) => boxRect(i + 1));
    const rects = Array.from({ length: 12 }, (_, i) => mainRect(i + 1));
    for (let f = 2; f <= 6; f++) {
      assert(boxes[f - 1].left > boxes[f - 2].left + 0.5,
        `${style} desktop floor ${f} should indent: ${boxes[f - 1].left} vs ${boxes[f - 2].left}`);
    }
    for (let f = 7; f <= 12; f++) {
      assert(Math.abs(boxes[f - 1].left - boxes[5].left) <= 2,
        `${style} desktop floor ${f} should be flat with floor 6: ${boxes[f - 1].left} vs ${boxes[5].left}`);
    }
    assert(Math.abs(rects[11].left - rects[5].left) <= 2,
      `${style} desktop floor 12 vs floor 6: ${rects[11].left} vs ${rects[5].left}`);
    assert(rects[11].width >= 500, `${style} desktop floor 12 width ${rects[11].width}`);
    const t7 = replyTag(7);
    assert(t7 && l.w.getComputedStyle(t7).display !== 'none', `${style} desktop floor 7 reply tag visible`);
    assert(t7.textContent.includes('#6'), `${style} desktop floor 7 tag parent: ${t7.textContent}`);
    const t3 = replyTag(3);
    assert(!t3 || l.w.getComputedStyle(t3).display === 'none', `${style} desktop floor 3 reply tag hidden`);
    const line7 = l.q('.yhn-floor-7 > .yhn-comment-body > .yhn-expand-line');
    assert(line7 && line7.getBoundingClientRect().width <= 0.5, `${style} deep expand-line still present but collapsed`);
    clean(l);
  }

  l.el.width = 390;
  setup(l, 12, { shape: 'chain', style: 'reddit', theme: 'light', dt: 0 });
  l.renderPostDetail();
  assert(l.w.innerWidth === 390, 'reddit mobile width ' + l.w.innerWidth);
  const mobileRects = Array.from({ length: 12 }, (_, i) => mainRect(i + 1));
  for (let f = 4; f <= 12; f++) {
    assert(Math.abs(mobileRects[f - 1].left - mobileRects[3].left) <= 2,
      `reddit mobile floor ${f} should be flat with floor 4: ${mobileRects[f - 1].left} vs ${mobileRects[3].left}`);
  }
  assert(Math.abs(mobileRects[11].left - mobileRects[3].left) <= 2, 'reddit mobile floor 12 vs floor 4');
  assert(mobileRects[11].width >= 260, `reddit mobile floor 12 width ${mobileRects[11].width} lefts ${mobileRects.map(r => Math.round(r.left)).join(',')}`);
  const mt5 = replyTag(5);
  assert(mt5 && l.w.getComputedStyle(mt5).display !== 'none', 'reddit mobile floor 5 reply tag visible');
  assert(mt5.textContent.includes('#4'), `reddit mobile floor 5 tag parent: ${mt5.textContent}`);
  const mt4 = replyTag(4);
  assert(!mt4 || l.w.getComputedStyle(mt4).display === 'none', 'reddit mobile floor 4 reply tag hidden');
  clean(l);
  l.el.width = 1280;
  log('PASS 深层楼中楼封顶：桌面 5 级 / 手机 3 级后平铺对齐、正文宽度保底、轻量回复标签');
}

function eatMeatFolding(l) {
  const {q,qa,state:s}=l;
  const def=l.getDefaultConfig();
  assert(def.collapseEatMeatReplies===true,'default collapseEatMeatReplies');
  const text=t=>`<span class="retext">${t}</span>`;
  const row=(floor,uid,html,{quote=0}={})=>{
    const quoteHtml=quote?`<span class="replay-other"><a href="?tofloor=${quote}">回复${quote}楼</a></span>`:'';
    return `<div class="forum-post" data-floor="${floor}"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=${uid}">用户${uid}</a></span><i class="post-date">12-12 16:00</i><div class="post-content">${quoteHtml}${html}</div></div>`;
  };
  const fixture=[
    row(1,1,text('吃肉')),
    row(2,2,text('吃')),
    row(3,3,text('吃吃。。')),
    row(4,4,text('口乞肉.')),
    row(5,5,text('chile..')),
    row(6,6,text('7肉。。')),
    row(7,7,text('先吃肉..')),
    row(8,8,text('肉肉肉。')),
    row(9,9,text('感谢')),
    row(10,10,text('水')),
    row(11,11,text('+30')),
    row(12,12,text('肉5')),
    row(13,13,text('吃88')),
    row(14,14,text('吃！')),
    row(15,15,text('7777')),
    row(16,16,text('7')),
    row(17,17,text('这是一条正常的长讨论回复，不应该被当作吃肉灌水折叠。')),
    row(18,18,text('吃肉')),
    row(19,19,text('这是子楼正常讨论内容'),{quote:18})
  ].join('');
  const makePost=(id,paibiHtml)=>{
    const p=l.getDefaultPost({title:paibiHtml?'派币帖':'普通帖',id,contentHtml:'正文',paibiHtml,totalReplies:19});
    p.member.username='楼主'; p.member.uid='1';
    l.parser.buildReplyTrees(p,l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(fixture),'1'));
    return p;
  };
  Object.assign(s,{showDetail:true,isStandalone:false,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig(),commentDisplayType:0,uiStyle:'default',themeMode:'light',replyTimeFormat:'exact'}});
  s.user.isLogin=true;
  s.collapsedFloors.clear(); s.hiddenFloors.clear(); s.expandedDupGroups.clear();
  s.eatMeatExpanded=false;

  const paibiPost=makePost('121','<div class="paibi">派币1000</div>');
  s.post=paibiPost;
  l.applyThemeAndStyle();
  l.renderPostDetail();

  assert(s.eatMeatItems.map(x=>x.floor).join()==='2,3,4,5,6,7,8,9,10,11,12,13,14,15,16','eat meat floors: '+s.eatMeatItems.map(x=>x.floor));
  const eatBox=q('.yhn-eat-box');
  assert(eatBox,'eat card');
  assert(eatBox.querySelector('.yhn-eat-badge').textContent.includes('15'),'eat badge count');
  assert(eatBox.querySelector('.yhn-eat-names').textContent.includes('用户'),'eat names preview');
  assert(eatBox.querySelector('.yhn-eat-toggle').textContent.includes('展开全部'),'eat toggle collapsed label');
  const summary=q('.yhn-reply-header-left .yhn-eat-summary');
  assert(summary && summary.textContent.includes('15') && summary.textContent.includes('吃肉'),'top eat summary: '+(summary?.textContent||''));
  assert(!q('.yhn-eat-list'),'eat list hidden initially');
  const kept=qa('.yhn-comments .yhn-comment').map(e=>+e.dataset.floor).sort((a,b)=>a-b);
  assert(kept.join()==='1,17,18,19','kept normal/op/child comments: '+kept);

  click(l,'.yhn-eat-bar');
  const eatRows=qa('.yhn-eat-list .yhn-eat-row');
  assert(eatRows.length===15,'expanded eat rows '+eatRows.length);
  assert(q('.yhn-eat-toggle').textContent.includes('收起'),'eat toggle expanded label');
  assert(qa('.yhn-eat-list .yhn-eat-word').length===15,'eat word pills');
  const words=qa('.yhn-eat-list .yhn-eat-word').map(e=>e.textContent);
  assert(words.includes('吃吃。。') && words.includes('感谢') && words.includes('+30') && words.includes('肉5') && words.includes('7777'),'eat words: '+words.join('|'));
  const row2=q('.yhn-eat-list .yhn-eat-row.yhn-floor-2');
  assert(row2 && row2.querySelector('.yhn-username') && row2.querySelector('.yhn-date') &&
    row2.querySelector('.yhn-floor')?.textContent==='#2' && row2.querySelector('.yhn-dup-reply'),'eat row fields');

  const plainPost=makePost('122','');
  s.post=plainPost; s.eatMeatExpanded=false;
  l.renderPostDetail();
  assert(!q('.yhn-eat-box') && !q('.yhn-eat-summary'),'non paibi post not folded');
  assert(qa('.yhn-comments .yhn-comment').length===19,'non paibi all replies present');

  s.post=paibiPost; s.config.collapseEatMeatReplies=false; s.eatMeatExpanded=false;
  l.renderPostDetail();
  assert(!q('.yhn-eat-box') && s.eatMeatItems.length===0,'eat card hidden when config off');
  const offSummary=q('.yhn-reply-header-left .yhn-eat-summary.muted');
  assert(offSummary && offSummary.textContent.includes('已关闭吃肉'),'disabled eat summary');
  const allFloors=qa('.yhn-comments .yhn-comment').map(e=>+e.dataset.floor).sort((a,b)=>a-b);
  assert(allFloors.length===19 && [2,3,4,5,6,7,8,9,10,11,12,13,14,15,16].every(f=>allFloors.includes(f)),'all eat replies expanded when config off');

  click(l,'.yhn-eat-summary');
  assert(s.config.collapseEatMeatReplies===true && q('.yhn-eat-box'),'toggle eat cfg via summary');

  const onlyEat=l.getDefaultPost({title:'纯吃肉派币帖',id:'123',contentHtml:'正文',paibiHtml:'<div class="paibi">派币</div>',totalReplies:2});
  onlyEat.member.username='楼主'; onlyEat.member.uid='1';
  l.parser.buildReplyTrees(onlyEat,l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(row(1,2,text('吃'))+row(2,3,text('肉肉'))),'1'));
  s.post=onlyEat; s.eatMeatExpanded=false;
  l.renderPostDetail();
  assert(q('.yhn-eat-box') && !q('.yhn-comments') && !q('.yhn-comment-box').textContent.includes('目前尚无回复'),'only eat replies renders card without empty message');

  clean(l);
  log('PASS 派币帖吃肉回复：精准折叠/豁免/药丸/收拢卡片展开/非派币不折叠/关闭后恢复');
}

async function upgrades(l) {
  const {q,qa,state:s,w}=l;
  const pad = n => String(n).padStart(2, '0');
  const dateStr = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // 问题1：独立页评论后，回复框即使被原版 JS 隐藏也能保活恢复并保持挂载非空
  s.nativeStickyEl = null;
  s.nativeReplyAnchor = null;
  const sticky = w.document.createElement('div');
  sticky.className = 'sticky';
  sticky.innerHTML = '<form name="f" action="/bbs/book_re.aspx"><div class="ubb-box reply"><textarea class="ubb-wys"></textarea></div></form>';
  w.document.body.appendChild(sticky);
  const post1 = l.getDefaultPost({title:'回复保活',id:'301',contentHtml:'正文',totalReplies:1});
  post1.actions.replyForm = {action:'/bbs/book_re.aspx', fields:{}};
  l.parser.buildReplyTrees(post1, l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(rows(1)), '1'));
  Object.assign(s,{post:post1,showDetail:true,isStandalone:true,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig()}});
  s.user.isLogin = true;
  s.collapsedFloors.clear(); s.hiddenFloors.clear(); s.expandedDupGroups.clear();
  l.applyThemeAndStyle();
  l.renderPostDetail();
  const mount1 = w.document.getElementById('yhn-native-reply-mount');
  assert(mount1 && mount1.contains(sticky) && mount1.querySelector('form[name="f"]'),'native reply initial mount');
  sticky.style.display = 'none';
  sticky.querySelector('form[name="f"]').style.display = 'none';
  sticky.querySelector('.ubb-box.reply').style.display = 'none';
  const replyHtml = rows(1).replace('data-floor="1"','data-floor="2"');
  w.document.dispatchEvent(new w.CustomEvent('yh:reply-posted',{detail:{payload:{reply:{html:replyHtml}}}}));
  assert(s.post.replyList.some(r=>r.floor===2),'posted reply merged');
  const mount2 = w.document.getElementById('yhn-native-reply-mount');
  assert(mount2 && mount2.firstElementChild && mount2.contains(sticky),'native mount kept after posted');
  assert(sticky.style.display !== 'none' && sticky.querySelector('form[name="f"]').style.display !== 'none'
    && sticky.querySelector('.ubb-box.reply').style.display !== 'none','native reply visibility restored');
  const anchor1 = s.nativeReplyAnchor;
  sticky.remove();
  if (anchor1 && anchor1.parentNode) anchor1.parentNode.removeChild(anchor1);
  s.nativeStickyEl = null; s.nativeReplyAnchor = null;
  s.isStandalone = false; s.showDetail = false; l.renderPostDetail();
  log('PASS 过评论后回复框保活：挂载非空且可见性恢复');

  // 问题2 & 3：长图适宽滚动、放大、点击空白只关灯箱且不穿透关闭帖子弹框
  const longSrc = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="2840"><rect width="400" height="2840" fill="#ddd"/></svg>');
  const post2 = setup(l, 3);
  post2.contentHtml = `<p>正文</p><img src="${longSrc}">`;
  post2.endNotice = '';
  l.renderPostDetail();
  const postImg = l.q('.yhn-post-content-body img');
  assert(postImg,'long fixture image');
  postImg.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
  const pv = w.document.querySelector('.yhn-preview-modal');
  assert(pv && pv.style.display !== 'none','preview opened');
  const pvImg = pv.querySelector('.yhn-preview-img');
  for (let i=0;i<100 && !(pvImg.complete && pvImg.naturalWidth>0);i++) await wait(10);
  await wait(20);
  const stage = pv.querySelector('.yhn-preview-stage');
  const fireTouch = (target, type, points = []) => {
    const ev = new w.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'touches', { value: points.map(([clientX, clientY]) => ({ clientX, clientY })) });
    target.dispatchEvent(ev);
    return ev;
  };
  assert(pvImg.naturalWidth===400 && pvImg.naturalHeight===2840,'long natural size '+pvImg.naturalWidth+'x'+pvImg.naturalHeight);
  assert(stage.classList.contains('is-scrollable'),'long image auto width mode');
  const pvTouchAction = w.getComputedStyle(pv).touchAction;
  const stageTouchAction = w.getComputedStyle(stage).touchAction;
  assert(pvTouchAction.includes('pan-x') && pvTouchAction.includes('pan-y'),'modal touch-action '+pvTouchAction);
  assert(stageTouchAction.includes('pan-x') && stageTouchAction.includes('pan-y'),'scrollable stage touch-action '+stageTouchAction);
  assert(w.getComputedStyle(pvImg).willChange.includes('transform'),'preview img will-change transform');
  for (const gestureType of ['gesturestart', 'gesturechange', 'gestureend']) {
    assert(pv.dispatchEvent(new w.Event(gestureType, { bubbles: true, cancelable: true })) === false, 'prevent '+gestureType);
  }
  const width1 = pvImg.getBoundingClientRect().width;
  assert(width1 > 300,'long image displayed wide enough: '+width1);
  pv.querySelector('[data-preview-zoom="0.25"]').click();
  const width2 = pvImg.getBoundingClientRect().width;
  assert(width2 > width1,'zoom increases width '+width2+' > '+width1);
  pv.querySelector('[data-preview-reset]').click();
  assert(Math.abs(pvImg.getBoundingClientRect().width - width1) < 2, 'zoom reset restores width');

  // 双指捏合：锁定双指中心 origin、仅 GPU transform 零回流、touchcancel 清理
  const pinchWidthStyle = pvImg.style.width;
  const pinchRect = pvImg.getBoundingClientRect();
  const pinchX = pinchRect.left + pinchRect.width / 2;
  const pinchY = pinchRect.top + Math.min(160, pinchRect.height / 2);
  fireTouch(pvImg, 'touchstart', [[pinchX - 30, pinchY], [pinchX + 30, pinchY]]);
  assert(pvImg.style.transformOrigin.includes('px'), 'pinch locks transform origin: ' + pvImg.style.transformOrigin);
  const pinchMove = fireTouch(pvImg, 'touchmove', [[pinchX - 70, pinchY + 18], [pinchX + 70, pinchY + 18]]);
  assert(pinchMove.defaultPrevented, 'pinch touchmove prevents default');
  await wait(45);
  assert(pvImg.style.transform.includes('translate3d') && /scale\(/.test(pvImg.style.transform), 'pinch GPU transform ' + pvImg.style.transform);
  assert(pvImg.style.width === pinchWidthStyle, 'pinch does not trigger layout width change');
  assert(pv.querySelector('[data-preview-reset]').textContent !== '100%', 'pinch updates zoom label');
  fireTouch(pvImg, 'touchcancel', []);
  await wait(30);
  assert(pvImg.style.transform === '' && pvImg.style.transformOrigin === '', 'touchcancel clears pinch transform');
  await wait(380);
  stage.click();
  assert(pv.style.display === 'none' && pv.innerHTML === '','blank click closes preview');
  l.root.click();
  assert(s.showDetail && l.root.style.display === 'flex','click-through does not close post modal');
  l.closePostDetail();
  log('PASS 灯箱：长图自动适宽滚动 / 缩放 / 双指捏合 GPU 零回流 / gesture 与 touchcancel 清理 / 点空白防穿透');

  // 多图灯箱：捏合后残余单指不误触切图，全部抬起后单指滑动恢复正常
  const smallSrc = (fill) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${fill}"/></svg>`);
  const post3 = setup(l, 3);
  post3.contentHtml = `<p>正文</p><img src="${smallSrc('#ddd')}"><img src="${smallSrc('#eee')}">`;
  post3.endNotice = '';
  l.renderPostDetail();
  const multiImg = l.q('.yhn-post-content-body img');
  assert(multiImg, 'multi fixture image');
  multiImg.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const pv3 = w.document.querySelector('.yhn-preview-modal');
  assert(pv3 && pv3.style.display !== 'none' && pv3.querySelector('.yhn-pv-counter')?.textContent === '1 / 2', 'multi preview opened');
  const img3 = pv3.querySelector('.yhn-preview-img');
  for (let i = 0; i < 100 && !(img3.complete && img3.naturalWidth > 0); i++) await wait(10);
  await wait(20);
  const r3 = img3.getBoundingClientRect();
  const x3 = r3.left + r3.width / 2;
  const y3 = r3.top + r3.height / 2;
  fireTouch(img3, 'touchstart', [[x3 - 30, y3], [x3 + 30, y3]]);
  fireTouch(img3, 'touchmove', [[x3 - 31, y3], [x3 + 31, y3]]);
  await wait(40);
  assert(/scale\(/.test(img3.style.transform), 'multi pinch GPU transform ' + img3.style.transform);
  fireTouch(pv3, 'touchend', [[x3 + 31, y3]]);
  await wait(20);
  assert(img3.style.transform === '' && img3.style.transformOrigin === '', 'pinch end clears transform');
  const residualMove = fireTouch(img3, 'touchmove', [[x3 - 110, y3]]);
  assert(!img3.style.transform.includes('translate3d') && residualMove.defaultPrevented === false, 'residual finger does not drag image');
  fireTouch(img3, 'touchend', []);
  await wait(40);
  assert(pv3.querySelector('.yhn-pv-counter').textContent === '1 / 2', 'residual finger does not switch image');
  fireTouch(img3, 'touchstart', [[x3 + 70, y3]]);
  const swipeMove = fireTouch(img3, 'touchmove', [[x3 - 10, y3]]);
  assert(swipeMove.defaultPrevented && img3.style.transform.includes('translate3d(-80px'), 'swipe drags after pinch ended ' + img3.style.transform);
  fireTouch(img3, 'touchend', []);
  await wait(360);
  assert(pv3.querySelector('.yhn-pv-counter').textContent === '2 / 2', 'swipe switches after all fingers lifted ' + pv3.querySelector('.yhn-pv-counter').textContent);
  pv3.querySelector('.yhn-preview-stage').click();
  assert(pv3.style.display === 'none' && pv3.innerHTML === '', 'multi preview closes');
  l.closePostDetail();
  log('PASS 多图灯箱：捏合后残余单指不误触切图 / 全抬起后滑动切图恢复');

  // 问题4：已删除/无权限帖子解析、缓存清理与专属状态卡
  const unavailableHtml = '<div class="title">温馨提示</div><div class="tip">您没有权限操作，或者帖子已删除。</div><div class="btBox"><div class="bt1"><a href="/bbs/book_list.aspx?siteid=1000&classid=177&lpage=1&id=1618070">返回</a></div></div><div class="btBox"><div class="bt1"><a href="/">返回首页</a></div></div>';
  const post4 = l.getDefaultPost({title:'提示信息 - 妖火茶馆',id:'1618070'});
  const replies4 = l.parser.parsePostDocument(l.parseHtmlToDoc(unavailableHtml), post4);
  assert(replies4.length === 0 && post4.unavailableNotice.includes('您没有权限操作'),'unavailable parsed notice');
  assert(post4.unavailableBackUrl.includes('book_list.aspx') && post4.unavailableBackUrl.includes('classid=177'),'unavailable back url');
  assert(post4.contentHtml === '' && post4.title === '帖子已删除或无权限','unavailable normalized title');
  Object.assign(s,{post:post4,showDetail:true,isStandalone:false,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig()}});
  s.user.isLogin = true;
  l.applyThemeAndStyle();
  l.renderPostDetail();
  assert(q('.yhn-unavailable-card') && q('.yhn-unavailable-msg').textContent.includes('您没有权限操作'),'unavailable card rendered');
  assert(!q('.yhn-comment-box') && !q('.yhn-reply-box'),'unavailable hides empty reply areas');
  assert(q('.yhn-post-card .yhn-breadcrumb') && q('.yhn-unavailable-actions [data-close-modal]'),'unavailable actions and breadcrumb');
  const initialPath = w.location.pathname;
  s.cache['1618070'] = {title:'旧缓存',contentHtml:'旧正文',ts:Date.now()};
  w.mockGet = async () => new Response(unavailableHtml,{status:200});
  await l.openPostDetail('1618070', w.location.origin + '/bbs-1618070.html');
  w.mockGet = null;
  assert(!s.cache['1618070'],'unavailable clears stale cache');
  assert(s.post.unavailableNotice && q('.yhn-unavailable-card'),'openPostDetail renders unavailable card');
  l.closePostDetail(true);
  w.history.replaceState(null, '', initialPath);
  log('PASS 无权限/已删除帖子：解析 / 清缓存 / 专属状态卡');

  // 问题5：回复时间具体 / 相对格式切换
  const nowRef = new Date();
  const times = [
    dateStr(nowRef.getTime() - 5 * 60000),
    dateStr(nowRef.getTime() - 2 * 3600000),
    dateStr(nowRef.getTime() - 3 * 86400000)
  ];
  const timeHtml = times.map((dt,i) => `<div class="forum-post" data-floor="${i+1}"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=1">用户1</a></span><i class="post-date">${dt}</i><div class="post-content">时间${i+1}</div></div>`).join('');
  const post5 = l.getDefaultPost({title:'时间格式',id:'999',contentHtml:'正文',totalReplies:3});
  l.parser.buildReplyTrees(post5, l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(timeHtml),'1'));
  Object.assign(s,{post:post5,showDetail:true,isStandalone:false,showRelation:false,relationTarget:null,
    detailLoading:false,bgFetchingPages:false,loadingMore:false,replyIframeEl:null,replyIframeUrl:'',tags:{},
    config:{...l.getDefaultConfig()}});
  s.user.isLogin = true;
  s.collapsedFloors.clear(); s.hiddenFloors.clear(); s.expandedDupGroups.clear();
  l.applyThemeAndStyle();
  l.renderPostDetail();
  const relDates = l.qa('.yhn-comments .yhn-date');
  assert(relDates.length === 3 && relDates[0].textContent.includes('分钟前'),'default relative minutes: '+relDates[0].textContent);
  assert(relDates[1].textContent.includes('小时前'),'relative hours: '+relDates[1].textContent);
  assert(relDates[2].textContent.includes('天前'),'relative days: '+relDates[2].textContent);
  assert(relDates[0].getAttribute('title') === times[0] && relDates[2].getAttribute('title') === times[2],'relative time title attr');
  s.config.replyTimeFormat = 'exact';
  l.updateDetailOptions('replyTimeFormat');
  const exactDates = l.qa('.yhn-comments .yhn-date');
  assert(exactDates.length === 3 && exactDates[0].textContent === times[0] && !exactDates[0].hasAttribute('title'),'exact time switched');
  s.showRelation = true; s.relationTarget = post5.byFloor.get(1);
  s.config.replyTimeFormat = 'relative';
  l.updateDetailOptions('replyTimeFormat');
  assert(q('.yhn-relation-panel .yhn-date')?.getAttribute('title') === times[0],'relation panel relative title');
  s.showRelation = false; s.relationTarget = null;
  l.closePostDetail();
  clean(l);
  log('PASS 回复时间格式：默认相对时间带 title / 切换具体时间 / 恢复相对时间及上下文面板');
}

function v1116(l) {
  const {q,qa,state:s}=l;
  l.el.width = 1280;

  // 0. 默认楼中楼模式下，父楼缺失导致停在 level 0 的孤儿引用也不再显示引用框与“回复X楼”
  const orphanHtml = `<div class="forum-post" data-floor="5"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=7">用户7</a></span><i class="post-date">12-12 16:00</i><div class="post-content"><div class="reply-quote"><span class="reply-quote-nick">某人</span><span class="reply-quote-colon">:</span><span class="reply-quote-text">被引用原文</span></div><span class="replay-other"><a href="?tofloor=999">回复999楼</a></span><span class="recolon">:</span><span class="retext">真正的回复内容</span></div></div>`;
  const orphan = l.getDefaultPost({ title: '孤儿引用', id: '1619501', contentHtml: '正文', totalReplies: 1 });
  l.parser.buildReplyTrees(orphan, l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(orphanHtml), '1'));
  assert(orphan.byFloor.get(5) && orphan.byFloor.get(5).level === 0, 'orphan stays level 0');
  setup(l, 0, { dt: 0, style: 'default', theme: 'light' });
  s.post = orphan;
  l.applyThemeAndStyle();
  l.renderPostDetail();
  const orphanBody = q('.yhn-comments .yhn-floor-5 .yhn-html-body');
  assert(orphanBody && orphanBody.textContent.includes('真正的回复内容'), 'orphan body rendered');
  assert(!orphanBody.querySelector('.reply-quote') && !orphanBody.textContent.includes('被引用原文') && !orphanBody.textContent.includes('回复999楼'), 'orphan quote hidden in default floor mode');
  s.config.commentDisplayType = 1;
  l.renderPostDetail();
  const quotedBody = q('.yhn-comments .yhn-floor-5 .yhn-html-body');
  assert(quotedBody && quotedBody.querySelector('.reply-quote') && quotedBody.textContent.includes('被引用原文'), 'quote kept in FloorInFloor mode');
  s.config.commentDisplayType = 0;

  // 1. 同一楼中楼树内 16 位不同用户头像色互不相同；同一用户重复回复保持同色
  const dotRow = (floor, uid, quote = 0) => `<div class="forum-post" data-floor="${floor}"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=${uid}">用户${uid}</a></span><i class="post-date">12-16 17:00</i><div class="post-content">${quote ? `<span class="replay-other"><a href="?tofloor=${quote}">回复${quote}楼</a></span>` : ''}<span class="retext">内容${floor}</span></div></div>`;
  const dotHtml = Array.from({ length: 17 }, (_, i) => {
    const floor = i + 1;
    const uid = i === 16 ? 2 : floor;
    return dotRow(floor, uid, floor === 1 ? 0 : 1);
  }).join('');
  const dotPost = l.getDefaultPost({ title: '头像色', id: '1619502', contentHtml: '正文', totalReplies: 17 });
  l.parser.buildReplyTrees(dotPost, l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(dotHtml), '1'));
  setup(l, 0, { dt: 0, style: 'reddit', theme: 'light' });
  s.post = dotPost;
  l.renderPostDetail();
  const dots = Array.from(l.root.querySelectorAll('.yhn-comments .yhn-comment')).map((c) => ({
    floor: c.dataset.floor,
    bg: c.querySelector('.yhn-rd-dot')?.style.background || ''
  }));
  const first16 = Array.from({ length: 16 }, (_, i) => dots.find((d) => d.floor === String(i + 1)));
  assert(first16.every((d) => d && d.bg), 'avatar dots have inline background');
  assert(new Set(first16.map((d) => d.bg)).size === 16, '16 users in same tree have distinct avatar colors: ' + new Set(first16.map((d) => d.bg)).size);
  const dot2 = dots.find((d) => d.floor === '2');
  const dot17 = dots.find((d) => d.floor === '17');
  assert(dot2 && dot17 && dot2.bg === dot17.bg, 'same user keeps same color in one tree');

  // 2. 回复数 >= 20 才渲染桌面端阅读进度条，< 20 不渲染，移动端隐藏
  setup(l, 19, { dt: 0, style: 'default', theme: 'light' });
  l.renderPostDetail();
  assert(!q('.yhn-progress-rail'), 'no progress rail under 20 replies');
  setup(l, 20, { dt: 0, style: 'default', theme: 'light' });
  l.renderPostDetail();
  const rail = q('.yhn-progress-rail');
  assert(rail && rail.querySelector('.yhn-pr-track[data-progress-track]') && rail.querySelector('.yhn-pr-fill') && rail.querySelector('.yhn-pr-thumb'), 'progress rail structure');
  assert(rail.querySelector('.yhn-pr-count').textContent.includes('/ 20') && rail.querySelector('.yhn-pr-floor').textContent === '#1', 'progress rail initial labels');
  assert(l.w.getComputedStyle(rail).display !== 'none', 'progress rail visible on desktop');
  l.el.width = 390;
  l.renderPostDetail();
  assert(l.w.getComputedStyle(q('.yhn-progress-rail')).display === 'none', 'progress rail hidden on mobile');
  l.el.width = 1280;

  // 3. 一键深色/浅色模式切换按钮与状态同步
  setup(l, 4, { dt: 0, style: 'default', theme: 'light' });
  l.renderPostDetail();
  assert(!l.app.classList.contains('yhn-dark'), 'light theme initial');
  assert(q('.yhn-side-actions [data-toggle-theme]').textContent.trim() === '🌙', 'theme toggle moon initial');
  click(l, '[data-toggle-theme]');
  assert(s.config.themeMode === 'dark' && l.app.classList.contains('yhn-dark'), 'toggle to dark');
  assert(q('[data-toggle-theme]').textContent.trim() === '☀️', 'theme toggle sun after dark');
  click(l, '[data-toggle-theme]');
  assert(s.config.themeMode === 'light' && !l.app.classList.contains('yhn-dark'), 'toggle back to light');
  assert(q('[data-toggle-theme]').textContent.trim() === '🌙', 'theme toggle moon after light');

  // 4. Reddit 风格楼层号保持小胶囊外观（圆角 + 背景 + 边框）
  setup(l, 4, { dt: 0, style: 'reddit', theme: 'light' });
  l.renderPostDetail();
  const floorEl = q('.yhn-comments .yhn-floor');
  const floorStyle = l.w.getComputedStyle(floorEl);
  assert(parseFloat(floorStyle.borderTopLeftRadius) >= 9, 'reddit floor pill radius: ' + floorStyle.borderTopLeftRadius);
  assert(floorStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && floorStyle.backgroundColor !== 'transparent', 'reddit floor pill background: ' + floorStyle.backgroundColor);
  assert(parseFloat(floorStyle.borderTopWidth) > 0, 'reddit floor pill border: ' + floorStyle.borderTopWidth);

  // 5. 主帖操作栏仅留回复/收藏/打赏 + ···，其余收纳进向上弹出的更多菜单
  const toolbarPost = setup(l, 4, { dt: 0, style: 'default', theme: 'light' });
  toolbarPost.actions.reportUrl = 'https://yaohuo.me/report.aspx';
  toolbarPost.actions.rewardUrl = 'https://yaohuo.me/reward.aspx';
  toolbarPost.actions.allRepliesUrl = 'https://yaohuo.me/all.aspx';
  toolbarPost.actions.favForm = { action: '/bbs/Share.aspx', method: 'POST', canUnfav: false, fields: {} };
  s.user.isLogin = true;
  l.renderPostDetail();
  const toolbar = q('.yhn-toolbar');
  const directTools = Array.from(toolbar.children).filter((el) => el.classList.contains('yhn-tool'));
  assert(directTools.length === 3 && directTools.every((el) => !el.matches('[data-copy-link],[data-open-save]')), 'toolbar main only reply/fav/reward: ' + directTools.map((el) => el.textContent).join('|'));
  const menu = q('.yhn-toolbar .yhn-tool-more-menu');
  assert(menu && menu.style.display === 'none', 'more menu hidden initially');
  assert(menu.querySelector('[data-copy-link]') && menu.querySelector('[data-open-save]') && menu.querySelector('a[href*="report"]') && menu.querySelector('a[href*="all"]'), 'more menu holds extra actions');
  assert(q('[data-toggle-post-more]')?.textContent.includes('···'), 'more button exists');
  click(l, '[data-toggle-post-more]');
  assert(menu.style.display !== 'none', 'more menu opens');
  click(l, '[data-toggle-post-more]');
  assert(menu.style.display === 'none', 'more menu closes');
  click(l, '[data-toggle-post-more]');
  q('.yhn-post-body').click();
  assert(menu.style.display === 'none', 'more menu closes on outside click');

  l.closePostDetail();
  clean(l);
  l.el.width = 1280;
  log('PASS v1.11.6：孤儿引用隐藏 / 同树16色头像防撞 / 进度条阈值与移动端隐藏 / 主题切换 / Reddit楼号胶囊 / 主帖更多菜单');
}

async function faceAndMobileProgress(l) {
  const {q,state:s}=l;
  l.el.width = 1280;

  // 1. face/ 表情包保持原比例，不再被旧 max-height: 36px 压扁
  const facePost = setup(l, 4, { dt: 0, style: 'default', theme: 'light' });
  facePost.contentHtml = '<p>表情测试</p><img src="face/滑稽砳砳.gif">';
  facePost.endNotice = '';
  l.renderPostDetail();
  const faceImg = q('.yhn-post-content-body img[src^="face/"]');
  assert(faceImg, 'face image rendered in post body');
  const faceStyle = l.w.getComputedStyle(faceImg);
  assert(faceStyle.maxHeight === '120px', 'face post max-height 120px: ' + faceStyle.maxHeight);
  let faceRule = null;
  for (const sheet of Array.from(l.w.document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules || [])) {
      if (rule.selectorText && rule.selectorText.includes('img[src^="face/"]')) faceRule = rule.style;
    }
  }
  assert(faceRule && faceRule.width === 'auto' && faceRule.height === 'auto' && faceRule.maxHeight === '120px',
    'face rule keeps natural ratio: ' + (faceRule ? `${faceRule.width}/${faceRule.height}/${faceRule.maxHeight}` : 'missing'));

  const faceReplyPost = setup(l, 4, { dt: 0, style: 'default', theme: 'light' });
  const faceReplyHtml = `<div class="forum-post" data-floor="1"><span class="user-nick"><a href="/bbs/userinfo.aspx?touserid=1">用户1</a></span><i class="post-date">12-12 16:00</i><div class="post-content"><span class="retext">表情回复<img src="face/滑稽砳砳.gif"></span></div></div>`;
  l.parser.buildReplyTrees(faceReplyPost, l.parser.parseRepliesFromDoc(l.parseHtmlToDoc(faceReplyHtml), '1'));
  l.renderPostDetail();
  const faceReplyImg = q('.yhn-comment-main .yhn-html-body img[src^="face/"]');
  assert(faceReplyImg, 'face image rendered in comment body');
  const faceReplyStyle = l.w.getComputedStyle(faceReplyImg);
  assert(faceReplyStyle.maxHeight === '120px', 'face comment max-height 120px: ' + faceReplyStyle.maxHeight);
  assert(faceRule && faceReplyStyle.maxHeight !== '36px', 'face comment not flattened by legacy 36px cap');

  // 2. 390px 移动端：顶部进度线 + 右下进度胶囊 + 底部跳楼滑块
  l.el.width = 390;
  setup(l, 25, { dt: 0, style: 'default', theme: 'light' });
  l.renderPostDetail();
  assert(l.w.innerWidth === 390, 'mobile progress viewport width ' + l.w.innerWidth);
  const line = q('.yhn-mb-progress-line');
  const fill = q('.yhn-mb-progress-fill');
  const pill = q('.yhn-mb-progress-pill');
  const mask = q('.yhn-mb-scrubber-mask');
  assert(line && fill && pill && mask, 'mobile progress elements rendered');
  assert(l.w.getComputedStyle(line).display === 'block', 'mobile progress line visible: ' + l.w.getComputedStyle(line).display);
  assert(l.w.getComputedStyle(pill).display !== 'none', 'mobile progress pill visible: ' + l.w.getComputedStyle(pill).display);
  assert(pill.textContent.includes('/ 25'), 'mobile progress pill initial count: ' + pill.textContent);
  assert(mask.style.display === 'none', 'mobile scrubber hidden initially');

  click(l, '.yhn-mb-progress-pill');
  assert(mask.style.display === 'flex' && mask.classList.contains('is-open'), 'mobile scrubber opens from pill');
  const range = q('.yhn-mb-scrubber-range');
  const info = q('.yhn-mb-scrubber-info');
  assert(range && range.min === '0' && range.max === '24' && range.value === '0', 'mobile scrubber range bounds');
  assert(info && info.textContent.includes('第 1 / 25 条') && info.textContent.includes('#1楼'), 'mobile scrubber initial info: ' + info.textContent);

  range.value = '12';
  range.dispatchEvent(new l.w.Event('input', { bubbles: true }));
  assert(info.textContent.includes('第 13 / 25 条') && info.textContent.includes('#13楼'),
    'mobile scrubber info synced after input: ' + info.textContent);
  await wait(620);
  assert(parseFloat(fill.style.width) > 0, 'mobile progress fill updated after seek: ' + fill.style.width);
  assert(/\(\d+ \/ 25\)/.test('(' + pill.textContent.trim() + ')') && !pill.textContent.trim().startsWith('1 /'),
    'mobile progress pill updated after seek: ' + pill.textContent);

  mask.click();
  assert(mask.style.display === 'none' && !mask.classList.contains('is-open'), 'mobile scrubber closes on mask click');

  l.closePostDetail();
  l.el.width = 1280;
  clean(l);
  log('PASS face/ 表情原比例 120px 不压扁 / 390px 手机进度线、胶囊与底部跳楼滑块交互');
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
    assert(comments(b) && comments(b).length>0,'initial test DOM');
    assertNoLegacyTools(b,'perf '+n);
    const baseHeight=b.flush();
    if(n===1000) log(`移除元素数：${countRemoval(a,floor)} → ${countRemoval(b,floor)}`);
    for (let i=-4;i<reps;i++) {
      for (const l of (i%4<2?[a,b]:[b,a])) {
        const target=centered(l,floor);
        measure(l,`fold-${n}`,()=>target.click(),i>=0);
        assert(l.state.collapsedFloors.has(floor)===(i%2===0),'toggle state');
      }
      if (i===0 || i===reps-1) assert(comments(b) && comments(b).includes('data-floor'),'fold test DOM');
      if (i%2===1) assert(b.flush()===baseHeight,'fold test height');
      if (i%6===0) {statusLine.textContent=`${n} 楼 · 折叠与展开 ${i}/${reps}`; await wait(1);}
    }
    for(const l of [a,b]) clean(l);
    log(`折叠 ${n} 楼 (${reps} 次)，P50/P95 ms：${summary(samples['fold-'+n].original).join('/')} → ${summary(samples['fold-'+n].test).join('/')}`);
  }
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
  const relFab = release.app.querySelector('#yhn-setting-fab');
  assert(relFab && relFab.classList.contains('has-update') && relFab.querySelector('.yhn-fab-update-pill')?.textContent.includes('999.0.0'),'fab update badge');
  relFab.click();
  assert(release.state.settingTab===3 && release.settings.style.display==='flex','fab update jumps to about tab');
  release.w.dispatchEvent(new release.w.KeyboardEvent('keydown',{key:'Escape'}));
  release.state.settingTab=0;
  release.w.document.body.style.width='720px';
  release.w.dispatchEvent(new release.w.Event('resize'));
  const fabGroup = release.app.querySelector('.yhn-fab-group');
  const fabRight = parseInt(fabGroup.style.right || '0', 10);
  assert(fabRight > 400,'desktop fab anchored inside yaohuo body column: '+fabGroup.style.right);
  release.w.document.body.style.width='';
  release.w.dispatchEvent(new release.w.Event('resize'));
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
  uiChecks(b);
  await behavior(a,b);
  images(a,b);
  await articleImages(b);
  await albumRatios(b);
  endNotice(b);
  deepIndentCap(b);
  eatMeatFolding(b);
  await upgrades(b);
  v1116(b);
  await faceAndMobileProgress(b);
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
