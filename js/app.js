/* === 全局工具函数 === */

// 高亮当前底部导航项
function setActiveNav(page) {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.page === page);
  });
}

// Toast 提示（支持语义类型）
function showToast(msg, duration = 2200, type = '') {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.className = 'toast show' + (type ? ' ' + type : '');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('show'), duration);
}

function showError(msg)   { showToast(msg, 3000, 'error'); }
function showSuccess(msg) { showToast(msg, 2000, 'success'); }

// 复制文本（优先 Clipboard API，降级 execCommand）
async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* fall through */ }
  }
  // execCommand 降级
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;pointer-events:none;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

// 复制按钮点击反馈
function handleCopyBtn(btn, text) {
  if (!text || !text.trim()) {
    showError('内容为空，无法复制');
    return;
  }
  copyText(text).then(ok => {
    if (ok) {
      const orig = btn.innerHTML;
      btn.innerHTML = '✓ 已复制';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.innerHTML = orig;
        btn.classList.remove('copied');
      }, 2200);
      showSuccess('已复制到剪贴板 ✓');
    } else {
      showError('复制失败，请长按手动选择');
    }
  });
}

// 底部导航跳转
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const page = item.dataset.page;
      const pages = {
        home: 'index.html',
        create: 'create.html',
        account: 'account.html',
      };
      if (pages[page]) window.location.href = pages[page];
    });
  });
});
