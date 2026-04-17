/* === 个人中心页逻辑 === */

document.addEventListener('DOMContentLoaded', () => {
  setActiveNav('account');
  renderLastGen();
  renderFavorites();
  updateDataCounts();

  document.getElementById('clearFavBtn').addEventListener('click', () => {
    if (getFavoritesCount() === 0) { showToast('暂无收藏内容'); return; }
    if (!confirm('确定清空所有收藏吗？此操作不可撤销。')) return;
    clearFavorites();
    renderFavorites();
    updateDataCounts();
    showSuccess('收藏已全部清空');
  });

  document.getElementById('clearFormBtn').addEventListener('click', () => {
    const hasCache = !!localStorage.getItem('rcg_form');
    if (!hasCache) { showToast('没有表单缓存'); return; }
    if (!confirm('确定清空表单缓存吗？下次打开创作页时需重新填写。')) return;
    localStorage.removeItem('rcg_form');
    localStorage.removeItem('rcg_seed');
    updateDataCounts();
    showSuccess('表单缓存已清空');
  });
});

// ══════════════════════════════════════════════════════════
// 最近一次生成
// ══════════════════════════════════════════════════════════

function renderLastGen() {
  const badge     = document.getElementById('lastGenBadge');
  const container = document.getElementById('lastGenContainer');
  if (!container) return;

  let entry;
  try {
    const raw = localStorage.getItem('rcg_last_gen');
    if (!raw) throw new Error('empty');
    entry = JSON.parse(raw);
  } catch {
    container.innerHTML = '<div class="fav-empty" style="padding:20px 16px">尚无生成记录<br>完成一次生成后会自动保存在这里</div>';
    if (badge) badge.textContent = '无记录';
    return;
  }

  const date    = new Date(entry.savedAt);
  const dateStr = fmtDate(date);
  if (badge) badge.textContent = dateStr;

  const mockLabel = entry.isMock
    ? '<span class="mock-badge">示例文案</span>'
    : '';
  const dialectTag = (entry.hasDialect && entry.dialectName)
    ? ` · ${escHtml(entry.dialectName)}`
    : '';

  container.innerHTML = `
    <div class="fav-item">
      <div class="fav-item-head">
        <div class="fav-item-info" onclick="toggleLastGen()">
          <div class="fav-item-name">${escHtml(entry.storeName || '未命名门店')} ${mockLabel}</div>
          <div class="fav-item-meta">${escHtml(entry.platform)} · ${escHtml(entry.category)}${dialectTag}</div>
        </div>
        <div class="fav-item-actions">
          <button class="btn-text-sm" id="lastgen-toggle-btn" onclick="toggleLastGen()">展开</button>
        </div>
      </div>
      <div class="fav-item-body" id="lastgen-body">
        ${entry.isMock ? '<div class="mock-warn-row">⚠️ 这是示例文案，不含真实 AI 生成内容</div>' : ''}
        ${renderEntryBody(entry, 'copyLastGenAll()')}
      </div>
    </div>
  `;
}

function toggleLastGen() {
  const body = document.getElementById('lastgen-body');
  const btn  = document.getElementById('lastgen-toggle-btn');
  if (!body) return;
  const open = body.classList.toggle('open');
  if (btn) btn.textContent = open ? '收起' : '展开';
  if (open) scrollToItem(body.closest('.fav-item'));
}

function copyLastGenAll() {
  try {
    const entry = JSON.parse(localStorage.getItem('rcg_last_gen') || '{}');
    copyEntryNormal(entry.normal);
  } catch { showError('读取失败'); }
}

// ══════════════════════════════════════════════════════════
// 收藏列表
// ══════════════════════════════════════════════════════════

function renderFavorites() {
  const favs      = getFavorites();
  const container = document.getElementById('favList');
  const badge     = document.getElementById('favCountBadge');
  const badge2    = document.getElementById('favCountBadge2');

  const label = favs.length > 0 ? `${favs.length} 条` : '暂无';
  if (badge)  badge.textContent  = label;
  if (badge2) badge2.textContent = label;

  if (favs.length === 0) {
    container.innerHTML = '<div class="fav-empty">还没有收藏的文案<br>在结果页点击「收藏这套文案」即可保存</div>';
    return;
  }

  container.innerHTML = favs.map(fav => {
    const date       = new Date(fav.savedAt);
    const dateStr    = fmtDate(date);
    const mockLabel  = fav.isMock ? '<span class="mock-badge">示例</span>' : '';
    const dialectTag = (fav.hasDialect && fav.dialectName) ? ` · ${escHtml(fav.dialectName)}` : '';
    return `
      <div class="fav-item" data-fav-id="${fav.id}">
        <div class="fav-item-head">
          <div class="fav-item-info" onclick="toggleFavBody('${fav.id}')">
            <div class="fav-item-name">${escHtml(fav.storeName || '未命名门店')} ${mockLabel}</div>
            <div class="fav-item-meta">${escHtml(fav.platform)} · ${escHtml(fav.category)}${dialectTag} · ${dateStr}</div>
          </div>
          <div class="fav-item-actions">
            <button class="btn-text-sm" id="fav-toggle-${fav.id}" onclick="toggleFavBody('${fav.id}')">展开</button>
            <button class="btn-outline-danger" onclick="deleteFavItem('${fav.id}')">删除</button>
          </div>
        </div>
        <div class="fav-item-body" id="fav-body-${fav.id}">
          ${fav.isMock ? '<div class="mock-warn-row">⚠️ 这是示例文案，不含真实 AI 生成内容</div>' : ''}
          ${renderEntryBody(fav, `copyFavAll('${fav.id}')`)}
        </div>
      </div>
    `;
  }).join('');
}

// 展开/收起：同一时间只展开一条，展开后滚动到视图
function toggleFavBody(id) {
  const body   = document.getElementById(`fav-body-${id}`);
  const togBtn = document.getElementById(`fav-toggle-${id}`);
  if (!body) return;

  const isOpen = body.classList.contains('open');

  // 先收起所有已展开的（包括 lastgen）
  document.querySelectorAll('.fav-item-body.open').forEach(el => {
    el.classList.remove('open');
    const elId  = el.id.replace('fav-body-', '');
    const elBtn = document.getElementById(`fav-toggle-${elId}`) ||
                  document.getElementById('lastgen-toggle-btn');
    if (elBtn && elBtn.id !== `fav-toggle-${id}`) elBtn.textContent = '展开';
  });

  if (!isOpen) {
    body.classList.add('open');
    if (togBtn) togBtn.textContent = '收起';
    scrollToItem(body.closest('.fav-item'));
  }
}

function deleteFavItem(id) {
  deleteFavorite(id);
  renderFavorites();
  updateDataCounts();
  showSuccess('已删除');
}

// ══════════════════════════════════════════════════════════
// 共享渲染 & 复制逻辑
// ══════════════════════════════════════════════════════════

function renderEntryBody(entry, copyFnCall) {
  const r = entry.normal;
  if (!r) return '<div style="color:var(--text-3);font-size:13px;padding:8px 0">内容数据不完整</div>';

  const fields = [
    { label: '标题',         value: r.title },
    { label: '正文',         value: r.body },
    { label: '标签',         value: r.tags },
    { label: '评论区引导',   value: r.comment },
    { label: '首图文案',     value: r.coverText },
    { label: '发布时间建议', value: r.timing },
    { label: '发布提醒',     value: r.reminder },
  ];

  let html = '<div class="fav-review-tip">💡 AI 已生成，发布前建议快速通读并按门店实际情况微调</div>';

  html += fields
    .filter(f => f.value)
    .map(f => `
      <div class="fav-field">
        <div class="fav-field-label">${f.label}</div>
        <div class="fav-field-value">${escHtml(f.value)}</div>
      </div>
    `).join('');

  if (entry.hasDialect && entry.dialect) {
    const d = entry.dialect;
    html += `<div class="fav-dialect-divider">方言版（${escHtml(entry.dialectName || '')}）</div>`;
    if (d.title) html += `
      <div class="fav-field">
        <div class="fav-field-label">方言版标题</div>
        <div class="fav-field-value">${escHtml(d.title)}</div>
      </div>`;
    if (d.body) html += `
      <div class="fav-field">
        <div class="fav-field-label">方言版正文</div>
        <div class="fav-field-value">${escHtml(d.body)}</div>
      </div>`;
  }

  html += `<button class="fav-copy-all-btn" onclick="${copyFnCall}">📋 复制全套文案</button>`;
  return html;
}

function copyFavAll(id) {
  const fav = getFavorites().find(f => f.id === id);
  if (!fav) return;
  copyEntryNormal(fav.normal);
}

function copyEntryNormal(r) {
  if (!r) return;
  const parts = [];
  if (r.title)     parts.push(`【标题】\n${r.title}`);
  if (r.body)      parts.push(`【正文】\n${r.body}`);
  if (r.tags)      parts.push(`【标签】\n${r.tags}`);
  if (r.comment)   parts.push(`【评论区引导】\n${r.comment}`);
  if (r.coverText) parts.push(`【首图文案】\n${r.coverText}`);
  if (r.timing)    parts.push(`【发布时间建议】\n${r.timing}`);
  if (r.reminder)  parts.push(`【发布提醒】\n${r.reminder}`);
  copyText(parts.join('\n\n')).then(ok => {
    if (ok) showSuccess('全套文案已复制 ✓');
    else showError('复制失败，请手动选择');
  });
}

// ══════════════════════════════════════════════════════════
// 数据统计 & 工具函数
// ══════════════════════════════════════════════════════════

function updateDataCounts() {
  const favCount  = getFavoritesCount();
  const favLabel  = favCount > 0 ? `${favCount} 条` : '暂无';
  const badge     = document.getElementById('favCountBadge');
  const badge2    = document.getElementById('favCountBadge2');
  if (badge)  badge.textContent  = favLabel;
  if (badge2) badge2.textContent = favLabel;

  const formCacheEl = document.getElementById('formCacheStatus');
  if (formCacheEl) {
    formCacheEl.textContent = localStorage.getItem('rcg_form') ? '有缓存' : '无缓存';
  }
}

function scrollToItem(el) {
  if (!el) return;
  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}

function fmtDate(d) {
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
