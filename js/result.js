/* === 结果页逻辑 v2 === */

// ── 页面状态 ──────────────────────────────────────────────
let currentVersion = 'normal'; // 'normal' | 'dialect'
let normalResult   = null;
let dialectResult  = null;
let activeSections = [];       // 当前版本的 sections，复制时读这里
let resultId       = Date.now().toString(); // 本次生成的唯一 ID，收藏时使用
let isMock         = false;    // 当前结果是否为降级示例
let isRegenerating = false;    // 防止重复点击重新生成

// ── 入口 ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

  // 1. 读表单数据 + 重新生成计数
  const raw = localStorage.getItem('rcg_form');
  const form = raw ? JSON.parse(raw) : {
    storeName: '老王家川菜馆', city: '成都',
    featured: '招牌锅巴肉片', extraInfo: '',
    platformName: '小红书', category: '探店推荐',
    hasDialect: false, dialectType: '', dialectName: '',
  };
  let seed = parseInt(localStorage.getItem('rcg_seed') || '0');

  // 页面加载后平滑滚动到顶部
  window.scrollTo({ top: 0, behavior: 'instant' });

  // 2. 优先使用 API 预生成结果，否则降级为 mock
  const savedResult = localStorage.getItem('rcg_result');
  let apiResult = null;
  if (savedResult) {
    try { apiResult = JSON.parse(savedResult); } catch (_) {}
    localStorage.removeItem('rcg_result');
  }
  isMock = !apiResult?.normal;
  normalResult = apiResult?.normal || buildResult(form, seed);
  if (form.hasDialect && form.dialectType) {
    dialectResult = apiResult?.dialect || buildDialectResult(form, seed);
  }

  // 3. 渲染 meta bar
  const iconMap = { '小红书': '📕', '抖音': '🎵', '视频号': '📹' };
  document.getElementById('metaBar').querySelector('.result-meta-icon').textContent =
    iconMap[form.platformName] || '📄';
  document.getElementById('metaValue').textContent =
    `${form.platformName} · ${form.category}` +
    (form.hasDialect && form.dialectName ? ` · ${form.dialectName}` : '');

  // 4. 方言模式下注入版本切换 tab
  if (form.hasDialect && dialectResult) {
    injectVersionSwitcher();
  }

  // 5. 渲染卡片
  renderCards();
  updateFavBtn();
  updateDoneBar();
  saveLastGen(form);

  // 5b. 收藏按钮
  document.getElementById('favBtn').addEventListener('click', () => {
    if (isMock && !confirm('当前为示例文案，不含真实 AI 生成结果。确定收藏？')) return;
    const raw = localStorage.getItem('rcg_form');
    const f   = raw ? JSON.parse(raw) : {};
    if (isFavorited(resultId)) {
      deleteFavorite(resultId);
      showSuccess('已取消收藏');
    } else {
      saveFavorite({
        id:          resultId,
        savedAt:     new Date().toISOString(),
        storeName:   f.storeName    || '',
        city:        f.city         || '',
        platform:    f.platformName || '',
        category:    f.category     || '',
        hasDialect:  f.hasDialect   || false,
        dialectName: f.dialectName  || '',
        isMock:      isMock,
        normal:      normalResult,
        dialect:     dialectResult,
      });
      showSuccess(isMock ? '示例文案已收藏（建议后续替换为真实生成版本）' : '已收藏，可在「我的」中查看 ★');
    }
    updateFavBtn();
  });

  // 6. 一键复制整套
  document.getElementById('copyAllBtn').addEventListener('click', () => {
    const text = activeSections
      .map(s => `【${s.label}】\n${s.content}`)
      .join('\n\n');
    const btn = document.getElementById('copyAllBtn');
    copyText(text).then(ok => {
      if (ok) {
        const orig = btn.innerHTML;
        btn.innerHTML = '✓ 全套已复制';
        setTimeout(() => { btn.innerHTML = orig; }, 2500);
        showSuccess('全套文案已复制，去发布吧 🚀');
      } else {
        showError('复制失败，请长按内容手动选择');
      }
    });
  });

  // 7. 重新生成：优先调用 API，失败则递增 seed 用 mock
  document.getElementById('regenBtn').addEventListener('click', async () => {
    if (isRegenerating) return;
    isRegenerating = true;
    const btn    = document.getElementById('regenBtn');
    const cards  = document.getElementById('resultCards');
    btn.disabled = true;
    btn.innerHTML = '⏳ 生成中…';
    cards.classList.add('regen-loading');

    let apiOk = false;
    try {
      const resp = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.ok && data.normal) {
          normalResult  = data.normal;
          dialectResult = data.dialect || null;
          apiOk = true;
        }
      }
    } catch (_) {}

    if (!apiOk) {
      seed++;
      localStorage.setItem('rcg_seed', seed);
      normalResult = buildResult(form, seed);
      if (form.hasDialect && form.dialectType) {
        dialectResult = buildDialectResult(form, seed);
      }
    }

    isMock = !apiOk;
    resultId = Date.now().toString();
    cards.classList.remove('regen-loading');
    renderCards();
    updateFavBtn();
    updateDoneBar();
    saveLastGen(form);
    btn.disabled   = false;
    btn.innerHTML  = '🔄 重新生成';
    isRegenerating = false;
    showSuccess(apiOk ? '已重新生成一套新文案 ✨' : '网络未响应，已切换为示例文案');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  setActiveNav('create');
});

// ── 收藏按钮状态同步 ──────────────────────────────────────
function updateFavBtn() {
  const btn = document.getElementById('favBtn');
  if (!btn) return;
  const saved = isFavorited(resultId);
  btn.innerHTML = saved ? '★ 已收藏' : '☆ 收藏这套文案';
  btn.classList.toggle('saved', saved);
}

// ── 顶部状态栏：区分真实生成 vs 降级示例 ──────────────────
function updateDoneBar() {
  const bar = document.querySelector('.result-done-bar');
  if (!bar) return;
  if (isMock) {
    bar.classList.add('mock');
    bar.innerHTML = `
      <span class="result-done-icon">⚠️</span>
      <div>
        <div>当前为示例文案（AI 接口未响应）</div>
        <div class="result-done-sub">建议检查配置后重新生成，示例内容仅供参考</div>
      </div>`;
  } else {
    bar.classList.remove('mock');
    bar.innerHTML = `
      <span class="result-done-icon">✅</span>
      <div>
        <div>AI 已生成，按需复制使用</div>
        <div class="result-done-sub">可单独复制每个字段，或一键复制整套</div>
      </div>`;
  }
}

// ── 自动保存最近一次生成 ───────────────────────────────────
function saveLastGen(form) {
  try {
    localStorage.setItem('rcg_last_gen', JSON.stringify({
      savedAt:     new Date().toISOString(),
      storeName:   form.storeName    || '',
      city:        form.city         || '',
      platform:    form.platformName || '',
      category:    form.category     || '',
      hasDialect:  form.hasDialect   || false,
      dialectName: form.dialectName  || '',
      isMock,
      normal:      normalResult,
      dialect:     dialectResult,
    }));
  } catch (_) {}
}

// ── 版本切换 tab ──────────────────────────────────────────
function injectVersionSwitcher() {
  const el = document.createElement('div');
  el.id = 'versionSwitcher';
  el.className = 'version-switcher';
  el.innerHTML = `
    <button class="version-tab active" data-v="normal">普通版</button>
    <button class="version-tab" data-v="dialect">方言版</button>
  `;
  document.getElementById('metaBar').insertAdjacentElement('afterend', el);

  el.querySelectorAll('.version-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.v === currentVersion) return;
      currentVersion = btn.dataset.v;
      el.querySelectorAll('.version-tab').forEach(b =>
        b.classList.toggle('active', b.dataset.v === currentVersion)
      );
      renderCards();
    });
  });
}

// ── 渲染结果卡片 ──────────────────────────────────────────
function renderCards() {
  const r = (currentVersion === 'dialect' && dialectResult) ? dialectResult : normalResult;

  activeSections = [
    { key: 'title',     icon: '✏️', label: '标题',        content: r.title },
    { key: 'body',      icon: '📝', label: '正文',        content: r.body },
    { key: 'tags',      icon: '#️⃣', label: '标签',        content: r.tags, isTags: true },
    { key: 'comment',   icon: '💬', label: '评论区引导',  content: r.comment },
    { key: 'coverText', icon: '🖼',  label: '首图文案',   content: r.coverText },
    { key: 'timing',    icon: '🕐', label: '发布时间建议', content: r.timing },
    { key: 'reminder',  icon: '📌', label: '发布提醒',    content: r.reminder, isTip: true, extra: r.reminderExtra },
  ];

  const container = document.getElementById('resultCards');
  container.innerHTML = '';

  activeSections.forEach(sec => {
    const card = document.createElement('div');
    card.className = 'result-card';
    card.innerHTML = `
      <div class="result-card-header">
        <span class="result-card-title">
          <span class="title-icon">${sec.icon}</span>${sec.label}
        </span>
        <button class="btn-copy-unit" data-key="${sec.key}">复制</button>
      </div>
      <div class="result-card-body${sec.isTags ? ' tags' : ''}">${sec.content}</div>
      ${sec.isTip && sec.extra ? `<div class="result-tip">💡 ${sec.extra}</div>` : ''}
    `;
    container.appendChild(card);
  });

  container.querySelectorAll('.btn-copy-unit').forEach(btn => {
    btn.addEventListener('click', () => {
      const sec = activeSections.find(s => s.key === btn.dataset.key);
      if (sec) handleCopyBtn(btn, sec.content);
    });
  });

  // 发布前建议提示（首次渲染后显示）
  const tip = document.getElementById('publishTip');
  if (tip) tip.style.display = '';
}

// ══════════════════════════════════════════════════════════
// Mock 生成引擎
// ══════════════════════════════════════════════════════════

function buildResult(form, seed) {
  const vars = {
    name: form.storeName || '这家餐厅',
    city: form.city      || '本地',
    dish: form.featured  || '招牌菜',
  };
  const tpl     = getTemplate(form.platformName, form.category);
  const variant = tpl.variants[seed % tpl.variants.length];
  return {
    title:         fill(variant.title,      vars),
    body:          fill(variant.body,       vars),
    tags:          fill(tpl.tags,           vars),
    comment:       fill(tpl.comment,        vars),
    coverText:     fill(tpl.coverText,      vars),
    timing:        tpl.timing,
    reminder:      tpl.reminder,
    reminderExtra: tpl.reminderExtra,
  };
}

function buildDialectResult(form, seed) {
  const normal = buildResult(form, seed);
  const vars = {
    name: form.storeName || '这家餐厅',
    city: form.city      || '本地',
    dish: form.featured  || '招牌菜',
  };
  return {
    ...normal,
    title: fill(dialectTitle(form.dialectType), vars),
    body:  fill(dialectBody(form.dialectType),  vars),
  };
}

function fill(str, { name, city, dish }) {
  return str
    .replace(/\{name\}/g, name)
    .replace(/\{city\}/g, city)
    .replace(/\{dish\}/g, dish);
}

// ── 方言标题 ──────────────────────────────────────────────
function dialectTitle(type) {
  const map = {
    cantonese:    `系{city}搵到宝藏餐厅！{name}嘅{dish}正到爆🔥`,
    sichuan:      `在{city}搞到一家宝藏馆子！{name}的{dish}巴适惨了🔥`,
    northeast:    `在{city}整到一家贼好吃的！{name}的{dish}老带劲了🔥`,
    hunan:        `在{city}找到一家蛮霸道的馆子！{name}的{dish}真是好味🔥`,
    shanghainese: `在{city}寻到一家老嗲的馆子！{name}的{dish}嗲死人啦🔥`,
    minnan:       `在{city}找着一间真正港嘅店！{name}的{dish}真正好食🔥`,
    shaanxi:      `在{city}找见一家瓷实馆子！{name}的{dish}美得很🔥`,
  };
  return map[type] || `在{city}发现宝藏！{name}的{dish}值得一试🔥`;
}

// ── 方言正文 ──────────────────────────────────────────────
function dialectBody(type) {
  const bodies = {
    cantonese: `今日带大家去一间几正嘅馆子 👇

就系{city}入面，我行过佢门口几次，以为系间普普通通嘅店，
入咗去先知——哗，真係好嘢！

✨ {dish}做法好靓，味道咁正，我而家谂起都流口水
🍽 份量够晒，两个人食完都要扶墙走，好抵食
💰 人均唔使百几蚊，性价比高到冇朋友

{name}呢间，系{city}本地人先识去嘅宝藏，
唔系网红店，但系真正靓到爆嘅那种。

仲未试过嘅姐妹，快啲约埋朋友去食下先 💕`,

    sichuan: `安逸！今天给大伙儿安利一家巴适的馆子 👇

就在{city}头，外头看起来稀松平常，
进去一哈才晓得——哟西，老厉害了！

✨ {dish}这个味道巴适惨了，香得硬是安逸
🍽 分量整得扎实，两个人吃得安安逸逸
💰 人均就六七十，硬是实惠，良心得很

{name}这种地方，就是本地人才晓得的，
不是专门给游客整的，是真真正正的{city}味道。

还没去过的老乡，赶紧约起来耍嘛！雄起！🔥`,

    northeast: `老铁们！今天给你整一家贼好吃的馆子 👇

就在{city}，外头看着老普通了，
进去一看——哟，真挺行啊！

✨ {dish}那叫一个香，吃得我老带劲了，贼上头
🍽 分量老大了，两个人吃不完，贼实惠
💰 人均就六七十块，贼划算，不整一顿亏了

{name}这地儿，本地人都这么说嗷：
不咋起眼，但是吃了就惦记。

还没去过的老铁，赶紧整一波儿！🍜`,

    hunan: `今天跟大家讲一家蛮好味的馆子 👇

就在{city}，外头蛮普通，进去了才晓得——
哎，果然不一样！

✨ {dish}味道蛮霸道，吃了还想吃，真的不骗你
🍽 分量足得很，两个人吃得饱饱的，莫担心
💰 人均六七十，蛮值得，下次还要来

{name}这种地方，{city}本地人才晓得，
不是网红店，是真正好吃嗯啰。

还没去过的朋友，蛮要去试试哒！`,

    shanghainese: `今朝带侬们来看一家老好吃个馆子 👇

就在{city}，外头看着蛮普通个，
进去一看——嗯，老嗲的！

✨ {dish}做得老灵的，味道嗲死了，吃了真当煞根
🍽 份量足足的，两个人吃吃蛮好，老实惠
💰 人均六七十，蛮实惠格，值得

{name}就是那种本地人晓得的地方，
不像网红店那样做作，就是老老实实做菜，
侬吃了会记牢格。

还没去过个朋友，快去白相白相！🍜`,

    minnan: `今仔日介绍一间真正港的餐厅予大家 👇

就在{city}，外表看起来诶普通，
入去了才知影——哟，真正好！

✨ {dish}真正正、真好食，食落去嘴里幸福感很强
🍽 份量足足的，两个人食到饱饱的，诚意满满
💰 人均六七十，真正的俭省，值得来

{name}这间，就是本地人才甲意去个地方，
唔是为着游客开的，是真正的{city}滋味。

还没去过的少年家，快来甲意甲意！`,

    shaanxi: `今儿个给大家说一家瓷实的馆子 👇

就在{city}，额路过几回，以为是普通馆子，
进去一看——嘿，木得说，真行！

✨ {dish}这个味道，美得很，香到停不下来，稀罕
🍽 分量给得实诚，两个人咥得饱饱的，不亏
💰 人均六七十，划算得很，以后常来

{name}这种地方，就是{city}老百姓才稀罕去的，
不是那些弄给外地人看的，
是真真实实的{city}味道。

还没去过的朋友，赶紧来咥一顿！`,
  };
  return bodies[type] || bodies.sichuan;
}

// ══════════════════════════════════════════════════════════
// 模板库（每个分类 3 套变体，用 seed % 3 轮换）
// ══════════════════════════════════════════════════════════

function getTemplate(platform, category) {
  const key = `${platform}|${category}`;

  // ── 小红书 × 探店推荐 ──────────────────────────────────
  if (key === '小红书|探店推荐') return {
    variants: [
      {
        title: `在{city}发现宝藏餐厅！{name}的{dish}绝了🔥`,
        body: `今天带大家去探一家超低调的宝藏馆子 👇\n\n就藏在{city}街头，外表普普通通，但一进去才发现完全不一样——\n\n✨ 环境干净整洁，有烟火气又不乱\n🍜 {dish}上来那一刻，我就知道没白来\n💰 人均六七十，两个人吃到撑，真的很良心\n\n{name}这种口碑靠回头客撑起来的地方，\n才是真正值得反复去的本地宝藏。\n\n还没去过的姐妹，赶紧拉上朋友周末约起来 💕`,
      },
      {
        title: `{city}本地人才知道的宝藏馆子，{name}的{dish}真的封神`,
        body: `说真的，这家店我犹豫了很久要不要分享 😅\n\n{name}在{city}开了好几年了，\n但就是那种外地人不知道、本地人常去的低调宝藏。\n\n🔥 {dish} — 我在{city}吃过最好的那种，不夸张\n🏠 门店不大，但每次去都是满座\n💬 老板娘记得每个老顾客喝什么——这种细节，难得\n\n不是网红店，不需要排队打卡，\n就是那种让你心甘情愿多跑一趟的地方。\n\n{city}的朋友，收藏好，别客气 📌`,
      },
      {
        title: `去过就回不了头！{city}{name}的{dish}是我的执念😭`,
        body: `最近被朋友带去了一家{city}的宝藏馆子，\n从此以后就回不了头了……\n\n{name}主打的就是一个实在：\n\n🍽 {dish}分量超足，味道层次很丰富，不是那种随便应付的\n💡 菜单不长，但每道都有来头，可以看出老板是真的用心\n💰 两个人吃饱喝好，不到两百块，性价比顶\n\n这种小而美的馆子，才是{city}饮食文化真正的底色。\n\n还没去过的朋友，周末冲！`,
      },
    ],
    tags: `#{city}美食 #{city}探店 #宝藏餐厅 #探店推荐 #本地美食 #{dish} #今日打卡 #好吃不贵`,
    comment: `去过的小伙伴评论区打个1，想知道具体地址的打个2，我来统一回复📍`,
    coverText: `{city}隐藏宝藏 | {dish}真的绝了`,
    timing: `📅 推荐时间：\n· 周五下午 17:30–18:30（下班前刷机高峰）\n· 周末上午 10:00–11:00（周末探店内容互动最高）\n\n⚠️ 避开周一、工作日上午发布`,
    reminder: `发布后 30 分钟内积极回复前几条评论，有助于平台推流。记得在发布位置添加附近地点标签，带动本地流量。`,
    reminderExtra: `首图建议用菜品特写或门店有特色的角落，小红书封面竖图效果更好（3:4 比例）`,
  };

  // ── 小红书 × 菜品推荐 ──────────────────────────────────
  if (key === '小红书|菜品推荐') return {
    variants: [
      {
        title: `{city}这道{dish}，我已经回购三次了😭`,
        body: `认真的，{name}的{dish}是我在{city}吃过最上头的一道菜。\n\n不夸张，第一次吃完当场就想预约下次 😂\n\n🔥 味道：{dish}的火候和调味刚刚好，不油腻，越吃越香\n🍽 分量：一人食也够，两个人点其他菜搭着刚好\n💬 体验：服务很实在，上菜速度也快\n\n不是网红风，就是那种吃了会记住的家常味道。\n{city}的朋友一定要去试试！`,
      },
      {
        title: `被{city}{name}的{dish}治愈了，推给所有需要的人🍜`,
        body: `有没有那种菜，一口下去就觉得今天没白活的？\n\n{name}的{dish}就是这种。\n\n我不是个爱吃{dish}的人，\n但这道是真的让我改观了。\n\n🌟 食材新鲜，能吃出来那种认真处理的感觉\n🔥 口感层次很丰富，不是一个味吃到底的那种\n🧡 分量足，价格实在，不踩雷\n\n{city}的朋友收藏起来，下次拿不定主意点什么就点它。`,
      },
      {
        title: `{name}的{dish}是{city}最被低估的菜，不看后悔！`,
        body: `{city}好吃的地方很多，\n但{name}的{dish}是我一直没有大声安利的宝藏。\n\n今天终于说出来 👇\n\n🍽 这道菜外表普通，但是真正吃进去才知道差别——\n做法很有章法，食材不凑合\n💰 价格非常友好，点一份不心疼，点两份不丢人\n😌 吃完之后有那种被认真对待的满足感\n\n推给{city}所有爱吃饭的人，真的值得一去。`,
      },
    ],
    tags: `#{city}美食 #{dish} #好吃推荐 #{city}餐厅 #本地美食 #吃货日记 #值得回购`,
    comment: `有没有和我一样爱{dish}的？评论区告诉我你最爱哪道菜💬`,
    coverText: `{dish} | {city} {name}`,
    timing: `📅 推荐时间：\n· 工作日午间 11:30–12:30（午饭决策期）\n· 晚间 18:00–19:30（晚餐种草黄金期）`,
    reminder: `发布时在正文里自然提及价格区间，能显著提升用户点击意愿。菜品图尽量在自然光下拍摄。`,
    reminderExtra: `菜品图建议拍多张，选最有食欲感的那张做封面，注意构图干净，不要有杂物入镜`,
  };

  // ── 小红书 × 门店环境 ──────────────────────────────────
  if (key === '小红书|门店环境') return {
    variants: [
      {
        title: `在{city}找到最治愈的饭店，{name}的氛围绝了🌿`,
        body: `进一家饭店，有没有一眼就觉得"对了"的体验？\n\n{name}就是这种。\n\n📍 位置不是最热闹的地段，但进来就不想走\n🌿 灯光很舒服，不是那种强光拍照店，是真的让人放松的光\n🪑 座位间距合理，可以好好说话，不用担心被偷听\n\n点上{dish}，坐下来，\n突然就觉得今天的烦躁值了。\n\n{city}人均六七十的价位，\n能有这种环境体验，真的很值。`,
      },
      {
        title: `{city}这家{name}的装修，拍照真的太出片了✨`,
        body: `不是每家好吃的店都好拍，\n但{name}是那种连手机随手一拍都出片的地方。\n\n🌅 自然光打进来的角度刚刚好，每个位置都适合拍照\n🏡 装修风格很有一致性，不堆砌，细节都在\n🌱 绿植和摆件搭配很用心，不会让人觉得尴尬\n\n当然最重要的是：好吃。\n{dish}的出品和环境一样值得。\n\n{city}的朋友来这里约饭，里子面子都有了 📸`,
      },
      {
        title: `{name}把{city}的烟火气和精致感都做到了，罕见`,
        body: `我一直觉得烟火气和精致感是两件对立的事，\n直到去了{name}。\n\n🔥 厨房是开放的，能看到后厨在做{dish}，踏实\n🪴 整体不是那种刻意网红的装修，但又很有格调\n💡 灯光偏暖，坐进去就觉得今天的心情不差\n\n我去了三次，每次都有新发现——\n角落里藏着一些很有意思的小细节，\n这种用心程度，在{city}同价位里少见。`,
      },
    ],
    tags: `#{city}探店 #{city}餐厅 #环境打卡 #氛围感 #好拍照 #{name} #{dish} #今日份治愈`,
    comment: `喜欢这种氛围感的小伙伴评论区打个1，我告诉你具体位置 📍`,
    coverText: `{city} {name} | 氛围感拉满`,
    timing: `📅 推荐时间：\n· 周末下午 14:00–17:00（下午茶 + 探店内容双高峰）\n· 工作日傍晚 17:00–18:30 也有不错的效果`,
    reminder: `门店环境类内容记得多拍几个角度，展示空间层次感。配上用餐体验描述，比纯拍照的内容数据好很多。`,
    reminderExtra: `建议选光线好的时段拍摄（午后自然光为佳），封面图用最有氛围感的角落，横图也可以但小红书竖图更友好`,
  };

  // ── 抖音 × 套餐推荐 ──────────────────────────────────
  if (key === '抖音|套餐推荐') return {
    variants: [
      {
        title: `{city}{name}套餐真的绝！{dish}吃到扶墙走`,
        body: `兄弟们！{city}的宝藏馆子来了 👇\n\n{name}这个{dish}套餐，\n我已经带了3波朋友去了，\n每次去必点，从没让我失望过。\n\n✅ {dish}—— 量大管饱\n✅ 汤/饮料—— 随餐搭配\n✅ 人均不到70—— 打工人的救星\n\n口味不踩雷，环境不难看，\n停车也方便，带父母去同样合适。\n\n{city}的朋友快冲！`,
      },
      {
        title: `这个{dish}套餐只要这点钱？！{city}{name}良心价`,
        body: `我在{city}试吃了很多套餐，\n{name}的{dish}套餐是我觉得最划算的之一。\n\n来，帮你们算一下：\n\n💰 套餐价格合理，含主食+主菜+小菜\n🍽 {dish}的分量完全不扣，不是那种拍出来好看但上桌缩水的\n⭐ 口味稳定，来了三次每次都是一个水平\n\n这种性价比，在{city}真的不多见。\n\n带工友来吃，带家人来吃，自己一个人来吃，都合适。`,
      },
      {
        title: `{city}{name}的{dish}套餐，让我想每周来一次`,
        body: `{city}开饭店的太多了，\n但做到让人想每周来的，{name}算一个。\n\n原因就一个字：稳。\n\n🎯 {dish}套餐的味道每次来都一个水平，不因为忙就降质\n⚡ 上菜快，工作日午餐完全来得及\n👍 套餐搭配合理，不会吃到撑也不会吃不饱\n\n{city}的朋友，下次不知道吃什么的时候，\n来{name}就对了。`,
      },
    ],
    tags: `#{city}美食 #套餐推荐 #{city}探店 #性价比餐厅 #{dish} #平价好吃 #本地推荐 #工作日午餐`,
    comment: `在{city}还没去过{name}的朋友，评论区扣个"想去"，我给你发地址！`,
    coverText: `{city}{name} | {dish}套餐`,
    timing: `📅 推荐时间：\n· 工作日 11:00–13:00（午餐决策高峰）\n· 或下午 17:00–19:00（晚餐前的种草期）`,
    reminder: `抖音本地生活内容建议搭配 POI（地点）标签，关联门店主页，能直接引流到店转化。`,
    reminderExtra: `视频封面建议选菜品特写帧，字幕写上套餐价格，价格信息清晰的内容转化率明显更高`,
  };

  // ── 抖音 × 探店推荐 ──────────────────────────────────
  if (key === '抖音|探店推荐') return {
    variants: [
      {
        title: `{city}这家{name}真的藏得很深，但本地人都知道！`,
        body: `今天带大家探一家{city}的宝藏馆子 👇\n\n不是热门榜单的那种，\n是在{city}开了很多年的老馆子。\n\n📍 地段不算核心，但本地人都知道\n🍽 {dish}是招牌，口碑是一口一口吃出来的\n💰 人均不高，就是那种吃完心里踏实的价位\n\n这种馆子现在越来越少了，\n值得支持一下。`,
      },
      {
        title: `探店{city}最低调的馆子——{name}，连门头都不起眼`,
        body: `朋友问我在{city}探店这么久，印象最深的是哪家？\n\n是{name}。\n\n不是因为它最贵最网红，\n而是因为它最真实。\n\n🙌 没有精致的装修，有的是实实在在的{dish}\n🍜 菜单不长，但每道都是认真在做\n📊 门口没有排队队伍，但里面坐满了熟面孔\n\n{city}这种地方值得被更多人看见。`,
      },
      {
        title: `去{name}吃了一顿，才知道{city}美食的底气在哪里`,
        body: `探店{city}这么多次，\n{name}是那种让我觉得"还好有来"的店。\n\n它的{dish}，\n不是那种拍出来好看但吃起来一般的，\n是真正有料的出品。\n\n✨ 用料实在，不投机取巧\n🔥 味道有辨识度，吃了你就知道\n💡 价格对得起分量，分量对得起价格\n\n{city}的宝藏就在这种地方。`,
      },
    ],
    tags: `#{city}探店 #{city}美食 #宝藏馆子 #本地推荐 #{name} #{dish} #探店推荐 #抖音美食`,
    comment: `点个关注，{city}好吃的地方我还有很多没分享完！`,
    coverText: `{city}最低调宝藏 | {name}`,
    timing: `📅 推荐时间：\n· 工作日 17:30–19:30 发布（晚餐决策 + 刷视频高峰重合）\n· 周六 11:00 前（周末探店内容首发时效最强）`,
    reminder: `抖音探店内容建议前3秒给出强钩子（价格、视觉、冲突），决定是否被划走。配合 POI 标签获取本地流量。`,
    reminderExtra: `视频时长建议控制在 25–45 秒，节奏快，有字幕，不要开头就是碎碎念`,
  };

  // ── 视频号 × 日常营业 ──────────────────────────────────
  if (key === '视频号|日常营业') return {
    variants: [
      {
        title: `今日营业 | {name}又开始了，{city}的朋友等你来`,
        body: `今天也是满心欢喜开门的一天 🌞\n\n{name}已就绪，等待{city}的朋友们～\n\n今日推荐：\n🍽 {dish}—— 今日备货充足，一定有\n⏰ 营业时间：10:00–21:30\n📍 还是老地方\n\n不管是一个人吃顿安静的饭，\n还是带着家人朋友来聚餐，\n我们都认真对待每一桌。\n\n今天见 🙌`,
      },
      {
        title: `{name}今日开门，{city}的朋友们，位置等着你`,
        body: `一大早备货、洗菜、开火，\n{name}的一天就这么开始了。\n\n今天特别想分享一下：\n\n🌿 今天的{dish}食材刚到，新鲜的\n👨‍🍳 厨房已经准备好了，等你来\n🤝 老顾客可以提前说一声，给你留着\n\n开餐厅最开心的事，\n就是看到你们又来了。\n\n{city}的朋友，今天见 ❤️`,
      },
      {
        title: `{name}日常：{city}的街头又是新的一天`,
        body: `很多人问我，开餐厅辛苦吗？\n\n辛苦。但是看到今天{city}街上的阳光，\n又觉得今天也没什么大不了的 😊\n\n今日菜单已更新：\n🍽 {dish} — 今日主推，强烈推荐\n🕙 今日营业：10:00 开门\n📞 订位可提前联系\n\n每天认真做好一顿饭，\n就是{name}最朴素的信念。\n\n来不来？`,
      },
    ],
    tags: `#{city}餐厅 #{name} #今日营业 #今日特供 #{city}美食 #每日更新 #{dish}`,
    comment: `今天要来的朋友提前在评论区报个到，我帮你留位置 🙋`,
    coverText: `今日营业 · {name}`,
    timing: `📅 推荐时间：\n· 上午 9:00–10:00（开门前发，制造期待感）\n· 或前一天晚上 21:00 发（次日早上自然触达）`,
    reminder: `视频号日常营业内容建议保持稳定更新频率（每周 3–5 次），积累粉丝信任感比一次爆款更重要。`,
    reminderExtra: `手持拍摄、自然光、老板出镜，都能增加真实感和互动率。不要过度剪辑，日常感更容易留人`,
  };

  // ── 任意平台 × 情绪型 ──────────────────────────────────
  if (category === '情绪型') return {
    variants: [
      {
        title: `来{city}{name}，是因为这里让我觉得被好好对待`,
        body: `你有没有这种体验——\n\n走进一家餐厅，还没点菜，\n就觉得"这家店对了"。\n\n{name}就是这种感觉。\n\n不是因为装修有多豪华，\n也不是因为菜单多复杂。\n\n就是那种被认真对待的感觉：\n服务员记得你上次点过什么，\n{dish}的分量永远足，\n老板会在你心情不好的时候多问一句。\n\n{city}这么大，\n总要有这么一个地方，\n让你觉得值得常来。`,
      },
      {
        title: `{name}的{dish}不只是好吃，是让人想回来的那种`,
        body: `有些店的好吃是技术问题，\n有些店的好吃是感情问题。\n\n{name}是后者。\n\n你说不清楚它哪里特别，\n但就是会想起来。\n\n可能是{dish}的温度刚好，\n可能是老板娘叫得出你的名字，\n可能是那天你一个人来吃饭，\n没有人把你当成孤单的人。\n\n{city}很多馆子来了又走，\n但{name}应该会一直在。`,
      },
      {
        title: `在{city}吃了一顿{dish}，突然觉得生活也没那么难`,
        body: `不是每顿饭都要有意义，\n但有些饭，吃完之后就是不一样。\n\n那天在{name}吃了一顿{dish}，\n窗外是{city}的傍晚，\n街上的人各自忙着，\n但坐在这里的我，\n突然就觉得：还好。\n\n很多时候我们需要的不是大道理，\n就是一顿认认真真的饭，\n一个愿意好好招待你的地方。\n\n{name}就是这样的地方。`,
      },
    ],
    tags: `#{city}餐厅 #治愈美食 #温暖的地方 #{name} #情绪价值 #来{city}必吃 #{dish} #有温度的店`,
    comment: `有没有让你觉得"这家店懂我"的餐厅？来评论区说说你的故事 💬`,
    coverText: `{city} | 有一家店让我觉得被好好对待`,
    timing: `📅 推荐时间：\n· 周四晚上 20:00–22:00（情绪内容周末前爆发期）\n· 节假日前一天效果尤佳`,
    reminder: `情绪型内容适合配上有氛围感的图片，不要太推销感，真实情感更容易引发共鸣和转发。`,
    reminderExtra: `这类内容发布后重点维护评论区，引导用户分享自己的类似体验，互动量能大幅提升`,
  };

  // ── 任意平台 × 老板视角 ──────────────────────────────────
  if (category === '老板视角') return {
    variants: [
      {
        title: `开了{name}这些年，我只坚持了一件事`,
        body: `有人问我，在{city}开餐馆，\n这么多年最难的是什么？\n\n我说，最难的不是房租，不是人工，\n是"想省一点"的那一瞬间，我扛住了。\n\n{dish}的食材，我从来没降过标准。\n一道菜如果今天货不对，我宁愿今天不做。\n\n很多人觉得开餐厅是个生意，\n但对我来说，\n这更像是每天给认识你的人做一顿饭。\n\n谢谢{city}的老顾客，\n是你们让我坚持到今天。`,
      },
      {
        title: `{name}开门的第一天到现在，我只想说这件事`,
        body: `开餐厅之前，\n有人跟我说：别做饮食，太苦了。\n\n现在开了{city}这家{name}，\n我觉得当时没听那个建议，是对的。\n\n苦是真的苦。\n但是看到{dish}被喜欢，\n看到熟客带着朋友来，\n看到有人在这里过生日、谈成了一笔生意、\n还有人失恋了一个人来吃饭……\n\n我觉得这件事有意义。\n\n谢谢{city}的每一位。`,
      },
      {
        title: `今天来了一桌老顾客，{name}的{dish}又做了一遍`,
        body: `今天有一桌客人，\n说第一次来{name}是三年前。\n\n我算了一下，那时候{dish}才刚上菜单。\n\n三年了，他们还记得。\n\n做餐饮最满足的事，\n不是大众点评排名，\n不是媒体报道，\n是有人把你的菜带进了自己的记忆里。\n\n{city}不缺好馆子，\n但我希望{name}是那种\n你以后想起来还会想专程去的地方。`,
      },
    ],
    tags: `#餐饮人 #老板日记 #{city}餐厅 #{name} #匠心 #坚持 #{dish} #{city}美食 #真实故事`,
    comment: `有没有在{name}吃过饭的老朋友？评论区打个招呼吧 🙏`,
    coverText: `老板说 | 这件事我坚持了很多年`,
    timing: `📅 推荐时间：\n· 周日晚上 20:00–22:00（情感内容周末尾爆发）\n· 周年纪念、装修完成、节日前后效果最佳`,
    reminder: `老板视角内容搭配本人出镜，真实性是核心。不要过度包装，真实故事比精致文案更有传播力。`,
    reminderExtra: `适量植入菜品信息和到店引导，但比例不要超过内容的 1/3，保持情感属性是关键`,
  };

  // ── 任意平台 × 顾客口吻 ──────────────────────────────────
  if (category === '顾客口吻') return {
    variants: [
      {
        title: `我为什么每个月都要去{name}吃{dish}？`,
        body: `我身边的朋友都知道，\n我有一个月度仪式：\n去{city}{name}吃一次{dish}。\n\n不是因为没其他选择，\n是因为真的离不开。\n\n那个味道，我用过很多词描述，\n最后觉得最准的就三个字：\n——放不下。\n\n不是那种甜腻的好吃，\n是那种吃完会沉默片刻、\n然后默默掏出手机准备下次预约的好吃。\n\n你们懂吧。`,
      },
      {
        title: `上周带妈妈去吃了{name}的{dish}，她让我下周再带她去`,
        body: `我妈平时很少对餐厅有意见，\n上周带她去{city}{name}，\n吃了{dish}，\n吃到一半她跟我说：\n\n"下周再来。"\n\n我当时差点把筷子掉了。\n\n{name}的{dish}就是这种力量：\n让一个平时不轻易夸人的人，\n主动要求回来。\n\n{city}的朋友，带父母来，保准不踩雷。`,
      },
      {
        title: `在{name}吃{dish}的时候，{city}的夜晚突然就值了`,
        body: `那天加班到八点，\n想着随便吃点，\n结果走进了{city}{name}。\n\n坐下来，{dish}上桌，\n第一口之后，\n我把手机扣在桌上，\n认认真真吃完了整顿饭。\n\n现在想起来，\n那个{city}的夜晚，\n因为那顿饭，\n突然就变得不那么糟了。\n\n这就是好的饭馆的意义吧。`,
      },
    ],
    tags: `#{city}美食 #真实用餐体验 #{dish} #{name} #{city}探店 #顾客推荐 #值得回来`,
    comment: `去过{name}的朋友，说说你最爱哪道菜？我有私心推荐 😄`,
    coverText: `真实顾客说 | {city} {name} {dish}`,
    timing: `📅 推荐时间：\n· 工作日晚上 20:00–22:00（用餐后的真实体验分享时段）\n· 周末下午 15:00–17:00`,
    reminder: `顾客口吻内容的核心是真实感，减少形容词堆砌，多用具体细节描述（比如谁说了什么话、第几次来），更有说服力。`,
    reminderExtra: `这类内容配上真实用餐照片效果最好，不需要精心布景，随手拍反而可信度更高`,
  };

  // ── 任意平台 × 反差型 ──────────────────────────────────
  if (category === '反差型') return {
    variants: [
      {
        title: `看着最普通的门面，进去才发现是{city}宝藏 | {name}`,
        body: `要不是朋友硬拉我去，\n我路过{name}一百次也不会进去。\n\n门头太普通了，甚至有点破旧。\n\n但进去之后——\n\n✨ 跟外面的破旧完全是两个世界\n🍽 {dish}的出品比很多精装修的店强多了\n💰 价格还比网红店便宜不止一个级别\n\n{city}真正的宝藏，\n从来不在颜值高的地方藏着。`,
      },
      {
        title: `{name}门口排的队你绝对想不到是为了吃什么`,
        body: `{city}某条街上，\n有一家外表毫不起眼的馆子，\n每天下午三点开始排队。\n\n排队的是：\n上班族、带孩子的妈妈、西装革履的商务人士……\n\n都在等{name}的{dish}。\n\n为什么？\n\n就一个原因：好吃。\n真的好吃。\n\n那种不需要任何解释、\n吃了就明白的好吃。`,
      },
      {
        title: `被{city}这家又破又挤的馆子馋哭了，{name}不许倒`,
        body: `我吃过很多精心装修的餐厅，\n但能让我每次经过都要进去的，\n是{name}。\n\n没有什么精致的摆盘，\n{dish}端上来就是土土的那种，\n但就是你吃了之后会沉默的那种好吃。\n\n{city}好多年轻人追网红店，\n我每次都想说：\n先去{name}吃一次，\n再说什么叫好吃。`,
      },
    ],
    tags: `#{city}美食 #反差探店 #不起眼的宝藏 #{name} #{dish} #本地必吃 #真实推荐`,
    comment: `{city}还有这种外表朴素但超好吃的地方吗？评论区分享一下 👇`,
    coverText: `{city}最反差宝藏 | {name}`,
    timing: `📅 推荐时间：\n· 周五下午 17:00–19:00（话题性内容在周末前流量最高）\n· 任何工作日晚间 20:00–22:00 也有不错效果`,
    reminder: `反差型内容的钩子一定要在标题和前3秒（视频）就给出，"外表/内在"的对比是核心卖点，保留悬念感。`,
    reminderExtra: `发布时搭配门面照和内部照（或菜品照）的对比，视觉冲击最强`,
  };

  // ── 任意平台 × 隐藏吃法 ──────────────────────────────────
  if (category === '隐藏吃法') return {
    variants: [
      {
        title: `{name}的{dish}要这样吃，才算没白来 | {city}隐藏吃法`,
        body: `去{name}好几次了，\n直到上次老板看我点{dish}，\n悄悄说了一句话——\n\n"你这样吃不对的，加点这个试试。"\n\n我加了。\n\n😱 那一口的反应，就是怎么之前没人告诉我！！\n\n这个隐藏吃法，简单来说就是：\n{dish}+ 他家自制酱料 + 少量醋\n（具体配方，老板说是秘方）\n\n去{name}一定要问一句：\n"有没有隐藏吃法？"`,
      },
      {
        title: `{city}老饕才知道，{name}的{dish}有个隐藏版本`,
        body: `{city}吃了这么多年，\n才知道{name}的{dish}有一种隐藏吃法。\n\n普通版本：直接吃\n隐藏版本：先不蘸任何调料，\n吃一口感受食材本身的味道，\n再配他家自制的料，\n口腔里两种味道叠加……\n\n就是那种"所以这才是正确打开方式"的感觉。\n\n{city}真正懂吃的人，\n都这样吃的 😏`,
      },
      {
        title: `我研究了{name}三次才发现，{dish}这样点才值`,
        body: `跟大家讲一个我在{city}{name}发现的小秘密 👇\n\n来这里的人大部分都点{dish}，\n但大部分都没发现一件事——\n\n他家的{dish}有一个"隐藏搭配"，\n就是搭配他家的小料 + 用汤底涮着吃，\n口感比直接吃要好很多，层次完全不一样。\n\n问了好几次服务员，\n他们终于跟我说了 😂\n\n来的时候可以直接说"要那个搭配"，他们懂。`,
      },
    ],
    tags: `#{city}美食 #隐藏吃法 #{name} #{dish} #吃播 #{city}探店 #饮食秘诀 #本地人才知道`,
    comment: `有没有人发现了{name}其他的隐藏吃法？评论区告诉我！`,
    coverText: `{name}的{dish} | 这样吃才对`,
    timing: `📅 推荐时间：\n· 工作日午间 11:30–12:30 或晚间 19:00–21:00\n· "知识型"美食内容在这两个时段传播效率最高`,
    reminder: `隐藏吃法内容最好有具体操作描述，越具体越有分享价值。如果能拍到"吃法演示"的画面，效果加倍。`,
    reminderExtra: `标题里带"隐藏""秘密""才知道"等字眼，点击率显著提升；正文给出具体操作，不要卖关子`,
  };

  // ── 任意平台 × 场景型 ──────────────────────────────────
  if (category === '场景型') return {
    variants: [
      {
        title: `{city}约饭去哪里？{name}的{dish}适合每种场合`,
        body: `{city}的朋友收藏好 👇\n\n这份场景指南专为{name}写的：\n\n👔 商务宴请：包间安静，{dish}拿得出手，不失体面\n💕 情侣约会：氛围感够，价格不肉疼，两人吃得开心\n👨‍👩‍👧‍👦 家庭聚餐：菜量足，口味老少皆宜，停车也方便\n🎂 生日庆祝：提前说一声，他们会帮你安排小惊喜\n\n一家店搞定所有场合，\n{name}在{city}算是少见的。`,
      },
      {
        title: `失恋的时候、升职的时候、想家的时候——去{name}`,
        body: `你有没有一家餐厅，\n是各种情绪下都会想去的地方？\n\n{name}是我的。\n\n💔 失恋那天：一个人去吃了一份{dish}，坐到打烊\n🎉 升职那天：请了三个朋友来这里庆祝\n😔 想家那天：{dish}的那个味道，让我想起家里的厨房\n\n一家好馆子，\n不只是在你饿的时候出现的，\n是在你需要的时候都刚好合适。\n\n{city}的朋友，把{name}加到收藏夹里吧。`,
      },
      {
        title: `{city}打工人的续命场所找到了，{name}管用`,
        body: `{city}打工人注意 👋\n\n这家{name}，我建议你在以下场景来：\n\n😩 周一被会议轰炸之后：来一份{dish}，心情好一半\n🌧 下雨天不想动：点外卖，{name}配送挺快的\n👥 要请客又预算有限：这里味道好、价格合适、不掉份\n📱 刷手机刷累了：来这里安静吃顿饭，给自己充个电\n\n{city}的{name}，\n是我的精神充电站 🔋`,
      },
    ],
    tags: `#{city}餐厅 #场景推荐 #{name} #{dish} #约饭推荐 #{city}聚餐 #打工人 #{city}美食`,
    comment: `你最喜欢在什么场合来{name}？评论区告诉我 👇`,
    coverText: `{city} {name} | 各种场合都合适`,
    timing: `📅 推荐时间：\n· 周五傍晚 17:30–19:00（周末前场景触发最强）\n· 节假日前 2–3 天（聚餐决策高峰期）`,
    reminder: `场景型内容的核心是"代入感"，让用户看到内容时脑子里出现自己的某个场合。越具体越有共鸣。`,
    reminderExtra: `多图发布（9张）效果优于单图，不同用餐场景的照片组合，覆盖人群更广`,
  };

  // ── 任意平台 × 节日活动 ──────────────────────────────────
  if (category === '节日活动') return {
    variants: [
      {
        title: `节日吃什么？{city}{name}帮你安排好了 🎉`,
        body: `节日到了，\n{city}的朋友不用再为"去哪吃"烦恼了 👇\n\n{name}节日特别安排：\n\n🎊 节日限定菜单上线，含特供{dish}\n🎁 节日期间消费满额赠惊喜小礼\n🕯 提供包厢预订，适合家庭聚餐\n📸 拍照打卡点已布置好，节日氛围满满\n\n节日就该认认真真吃顿好饭，\n{name}准备好了。`,
      },
      {
        title: `这个节日，{city}{name}有一道{dish}只出现一次`,
        body: `每年这个时候，\n{name}都会出一道节日限定——\n今年是{dish}。\n\n上架时间有限，\n错过了再等一年。\n\n🌟 仅节日期间供应\n👨‍🍳 老板说这道菜的食材这个季节最好，\n      过了这段时间味道会差很多\n💰 价格比常规菜品稍高，\n      但原材料成本也高，不注水\n\n{city}的朋友，手快有 ✅`,
      },
      {
        title: `节日团圆就来{name}，{city}家人最喜欢的那家`,
        body: `每次节日回{city}，\n家里人问"去哪吃"，\n我都说：{name}。\n\n为什么？\n\n因为它不会出错。\n\n🍽 {dish}是老人小孩都爱吃的那种\n🏠 环境温馨，适合一家人坐下来好好吃饭\n👥 可以提前预订，不用节日当天干等\n💬 服务用心，知道今天是什么日子\n\n节日的仪式感，\n从一顿好饭开始。`,
      },
    ],
    tags: `#{city}节日 #节日聚餐 #{name} #{dish} #节日限定 #{city}美食 #团圆饭 #节日推荐`,
    comment: `节日打算和谁一起来{name}？评论区晒晒你的安排 🎊`,
    coverText: `节日限定 | {city} {name}`,
    timing: `📅 推荐时间：\n· 节日前 3–5 天发布，预热效果最好\n· 节日当天发布如果有实时活动记录也很适合`,
    reminder: `节日内容一定要提前发布（3–5天），留给用户时间决策和预约。节日当天发布基本没有种草价值。`,
    reminderExtra: `节日内容搭配限定感（限时、限量、限节日）能明显提升预约率，不要把节日活动写得太平淡`,
  };

  // ── 任意平台 × 城市名片 ──────────────────────────────────
  if (category === '城市名片') return {
    variants: [
      {
        title: `来{city}必吃的一顿饭，外地朋友我只推荐{name}`,
        body: `每次有外地朋友来{city}，\n问我"哪里好吃"，\n我都把{name}排在第一个。\n\n不是因为它最贵最出名，\n是因为它最能代表{city}的味道。\n\n🏙 这道{dish}，是{city}人从小吃到大的那种\n🌆 坐在这里，才真正感受到{city}的烟火气\n💬 老板是{city}本地人，讲起{city}的吃来头头是道\n\n来{city}旅游，\n吃一次{name}，\n才算是真的来过。`,
      },
      {
        title: `{city}的味道，藏在{name}的{dish}里`,
        body: `有人问我，{city}最地道的味道在哪里？\n\n我说：不在大酒楼，不在网红店，\n在{name}的{dish}里。\n\n那种味道，\n是{city}的春天、夏天、秋天、冬天，\n是从这条街飘出来的烟火气，\n是{city}人从小就记住的那个滋味。\n\n不用什么精心摆盘，\n就这样端上来，\n就是{city}的骄傲。`,
      },
      {
        title: `如果你只有一天在{city}，{name}的{dish}必须打卡`,
        body: `{city}好吃的地方很多，\n但如果只有一天，\n我建议把{name}排进来。\n\n原因很简单：\n\n🌟 {dish}是{city}最有辨识度的味道之一\n📍 地址在{city}有代表性的地段，来了不绕路\n📸 环境有{city}特色，打卡好看，也好聊\n🕐 出餐快，不会浪费你的旅程时间\n\n{city}给你的第一印象，\n就从这顿饭开始。`,
      },
    ],
    tags: `#{city}必吃 #来{city}打卡 #城市美食 #{name} #{dish} #{city}特色 #旅游推荐 #本地味道`,
    comment: `外地朋友来{city}，你会带他们去{name}吗？评论区聊聊 👇`,
    coverText: `{city}味道 | {name} {dish}`,
    timing: `📅 推荐时间：\n· 旅游旺季（节假日前后）发布效果最好\n· 平日周末 10:00–12:00 也有稳定的旅游种草流量`,
    reminder: `城市名片类内容建议带上城市特色的描述，强化"来{city}必体验"的概念，适合被外地用户收藏和分享。`,
    reminderExtra: `这类内容常被旅游类账号转发，可以@几个{city}本地旅游推荐账号，扩大曝光`,
  };

  // ── 任意平台 × 话题型 ──────────────────────────────────
  if (category === '话题型') return {
    variants: [
      {
        title: `{city}人为什么那么爱去{name}？我采访了10个人`,
        body: `最近做了一个小调查：\n在{city}经常去{name}的人，\n为什么一直回来？\n\n以下是真实答案 👇\n\n🗣 "因为{dish}的味道，别家做不出来"\n🗣 "因为老板记得我，我不是匿名的消费者"\n🗣 "因为在这里吃饭很安心，不踩雷"\n🗣 "因为这里的价格让我觉得被尊重"\n🗣 "因为…习惯了"\n\n你去{name}，是为了什么？\n评论区说说 👇`,
      },
      {
        title: `关于{city}的好馆子，你有没有听过一个说法……`,
        body: `{city}的老食客有一句话：\n\n"真正的好馆子，门口不用排队，\n里面却永远坐满了人。"\n\n{name}就是这样的地方。\n\n它不搞饥饿营销，\n不花大钱做网红推广，\n就是认认真真做{dish}，\n然后让食物说话。\n\n{city}的好馆子，\n每个本地人心里都有自己的一份名单。\n\n{name}在我的名单第一位。\n\n你的呢？`,
      },
      {
        title: `如果{name}关门了，{city}会少点什么？`,
        body: `这个问题我认真想过：\n\n如果{name}关门了，\n{city}会少点什么？\n\n少了一个每周都能去的地方，\n少了老板娘每次见面说"今天{dish}特别好"的那个声音，\n少了下班之后走进去可以放松的那个角落，\n少了一个带朋友来不会丢脸的选项。\n\n好的馆子不只是提供食物，\n它是你城市生活的一部分。\n\n希望{name}一直都在。`,
      },
    ],
    tags: `#{city}美食话题 #{name} #{dish} #美食讨论 #{city}饮食文化 #本地话题 #餐厅推荐`,
    comment: `你觉得{city}最该被更多人知道的餐厅是哪家？评论区分享！`,
    coverText: `{city} {name} | 值得聊的那家馆子`,
    timing: `📅 推荐时间：\n· 周四、周五发布，话题类内容周末传播力最强\n· 晚间 21:00–23:00（深夜讨论 + 美食回忆触发期）`,
    reminder: `话题型内容结尾一定要有互动引导，把"讨论"作为核心 KPI，不是转化而是引发对话。`,
    reminderExtra: `提问式结尾（"你的呢？""你去过吗？"）比陈述式结尾的评论量高 3–5 倍`,
  };

  // ── 任意平台 × 本地推荐 ──────────────────────────────────
  if (category === '本地推荐') return {
    variants: [
      {
        title: `{city}本地人的私藏清单，{name}排第一`,
        body: `不是攻略帖，是真心话 👇\n\n在{city}生活这么多年，\n{name}是我每隔一段时间就必须去一次的地方。\n\n原因：\n\n📍 位置方便，{city}本地人来不绕路\n🍽 {dish}是那种你在外地吃不到的味道\n💰 价格平实，不专门做外地游客的生意\n🤝 老板老板娘是本地人，说话直爽，不磨叽\n\n你要问{city}本地人推荐，\n{name}绝对在前三。`,
      },
      {
        title: `{city}本地人吃饭不刷攻略，但都知道{name}`,
        body: `在{city}，\n有些好馆子你在大众点评搜不到热度，\n但本地人都知道。\n\n{name}就是这样的。\n\n没有网红光环，\n就是一个在{city}扎扎实实开了很多年的馆子，\n靠的是{dish}和口碑，不靠噱头。\n\n本地人鉴别好馆子的标准很简单：\n"这家里面坐的是不是{city}本地人？"\n\n{name}，全是。`,
      },
      {
        title: `{city}人去外地必安利本地，回{city}必先去{name}`,
        body: `在外地待久了，\n回{city}下飞机第一件事，\n很多{city}人都会先去{name}报个到。\n\n不是矫情，\n就是那个味道，\n在外地真的找不到替代品。\n\n{dish}的那个口感，\n是{city}特有的气候、食材和做法组合出来的，\n换个地方就不对味。\n\n{city}人自己知道这是宝，\n现在分享给来{city}的你。`,
      },
    ],
    tags: `#{city}本地推荐 #{city}美食 #{name} #{dish} #本地人才知道 #{city}打卡 #真实推荐`,
    comment: `{city}的本地人，你们最推荐的馆子是哪家？来说说！`,
    coverText: `{city}本地人推荐 | {name}`,
    timing: `📅 推荐时间：\n· 节假日前1–2天（外地游客做攻略高峰）\n· 普通周末上午 10:00 前发布（一天的种草起点）`,
    reminder: `本地推荐内容的权威性来自"真实本地人身份"，多用"在这里生活多少年"这类表达，强化可信度。`,
    reminderExtra: `这类内容适合带上具体地址提示（不用精确到门牌，说"在xx路附近"就够），方便用户搜索`,
  };

  // ── 默认兜底 ──────────────────────────────────────────
  return {
    variants: [
      {
        title: `{city}这家{name}，真的有点不一样 ✨`,
        body: `说真的，在{city}找到一家各方面都合适的餐厅，\n没有那么容易。\n\n{name}算是让我惊喜的：\n\n🍽 {dish}做得很扎实，不是那种随便应付的出品\n💰 价格合理，吃完不心疼\n🌟 环境舒适，能安静坐下来吃顿饭\n\n{city}的朋友，收藏起来，下次吃饭就它了。`,
      },
      {
        title: `{city}{name}探店：{dish}真的值得一试`,
        body: `这次去了{city}的{name}，\n专门为了那道据说很厉害的{dish}。\n\n结论：没有失望。\n\n🔥 {dish}的味道超出预期，比我想象的好\n🏠 门店氛围轻松，不用正襟危坐那种\n💬 服务挺好，不催单，有问必答\n\n总体来说是{city}性价比很高的选择，\n以后还会来。`,
      },
      {
        title: `{city}人均六七十能吃到什么水平？{name}给了答案`,
        body: `最近在{city}做一个调查：\n同等价位，哪家馆子出品最稳？\n\n{name}目前排我榜单第一。\n\n它的{dish}，\n每次来都是一个水平，\n不因为忙就凑合，\n不因为食材涨价就偷工减料。\n\n这种稳定性，\n在{city}同价位里真的难得。\n\n推给和我一样在意性价比的朋友 🙌`,
      },
    ],
    tags: `#{city}美食 #{city}探店 #{name} #{dish} #宝藏餐厅 #吃什么好 #好吃推荐`,
    comment: `有没有去过{name}的朋友？评论区说说你点了什么，下次我也试试 😄`,
    coverText: `{city} {name} | {dish}`,
    timing: `📅 推荐时间：\n· 工作日 17:30–18:30（下班晚餐决策期）\n· 周末上午 10:00–11:30`,
    reminder: `发布后保持评论区活跃，多与用户互动可以提升内容的自然曝光量。`,
    reminderExtra: `建议定期更新内容，保持稳定发布节奏有助于积累平台权重`,
  };
}
