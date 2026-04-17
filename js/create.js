/* === 创建内容页逻辑 === */

document.addEventListener('DOMContentLoaded', () => {

  // --- 状态 ---
  let selectedPlatform = '';
  let selectedCategory = '';
  let uploadedImages = [];

  // --- 元素引用 ---
  const storeNameEl    = document.getElementById('storeName');
  const cityEl         = document.getElementById('city');
  const featuredEl     = document.getElementById('featured');
  const extraInfoEl    = document.getElementById('extraInfo');
  const dialectToggle  = document.getElementById('dialectToggle');
  const dialectWrap    = document.getElementById('dialectSelectWrap');
  const dialectSelect  = document.getElementById('dialectSelect');
  const fileInput      = document.getElementById('fileInput');
  const uploadArea     = document.getElementById('uploadArea');
  const previewGrid    = document.getElementById('previewGrid');
  const uploadCount    = document.getElementById('uploadCount');
  const imgCountNum    = document.getElementById('imgCountNum');
  const generateBtn    = document.getElementById('generateBtn');
  const generateHint   = document.getElementById('generateHint');
  const loadingOverlay = document.getElementById('loadingOverlay');
  const loadingHint    = document.getElementById('loadingHint');

  // --- 字数计数器 ---
  function attachCharCounter(el, max) {
    let counter = el.parentElement.querySelector('.char-count');
    if (!counter) {
      counter = document.createElement('span');
      counter.className = 'char-count';
      el.after(counter);
    }
    function update() {
      const len = el.value.length;
      const pct = len / max;
      counter.textContent = pct >= 0.6 ? `${len} / ${max}` : '';
      counter.className = 'char-count' +
        (pct >= 1 ? ' danger' : pct >= 0.85 ? ' warn' : '');
    }
    el.addEventListener('input', update);
    update();
  }
  attachCharCounter(storeNameEl, 30);
  attachCharCounter(featuredEl,  50);
  attachCharCounter(extraInfoEl, 200);

  // --- 表单验证 ---
  function validate() {
    const ok = storeNameEl.value.trim() && cityEl.value.trim()
            && selectedPlatform && selectedCategory;
    generateBtn.disabled = !ok;
    if (!ok) {
      const missing = [];
      if (!storeNameEl.value.trim()) missing.push('门店名称');
      if (!cityEl.value.trim())      missing.push('城市');
      if (!selectedPlatform)         missing.push('平台');
      if (!selectedCategory)         missing.push('内容分类');
      generateHint.textContent = '还需填写：' + missing.join('、');
    } else {
      generateHint.textContent = '点击按钮，一键生成完整文案套餐';
    }
  }

  storeNameEl.addEventListener('input', validate);
  cityEl.addEventListener('input', validate);

  // --- 方言切换 ---
  dialectToggle.addEventListener('change', () => {
    dialectWrap.classList.toggle('show', dialectToggle.checked);
  });

  // --- 平台选择 ---
  document.querySelectorAll('.platform-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.platform-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      selectedPlatform = tab.dataset.platform;
      validate();
    });
  });

  // --- 分类选择 (单选) ---
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      selectedCategory = chip.dataset.cat;
      validate();
    });
  });

  // --- 图片上传 ---
  fileInput.addEventListener('change', (e) => {
    addImages(Array.from(e.target.files));
    fileInput.value = '';
  });

  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
  });
  uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('drag-over'));
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    addImages(Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/')));
  });

  function addImages(files) {
    const remain = 9 - uploadedImages.length;
    if (remain <= 0) { showToast('最多上传 9 张图片'); return; }
    // 过滤非图片
    const imgFiles = files.filter(f => f.type.startsWith('image/'));
    if (imgFiles.length < files.length) {
      showToast('已自动跳过非图片文件');
    }
    const toAdd = imgFiles.slice(0, remain);
    if (imgFiles.length > remain) showToast(`最多 9 张，已截取前 ${remain} 张`);
    toAdd.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        uploadedImages.push({ url: e.target.result, name: file.name });
        renderPreviews();
      };
      reader.onerror = () => showError(`图片 "${file.name}" 读取失败`);
      reader.readAsDataURL(file);
    });
  }

  function renderPreviews() {
    previewGrid.innerHTML = '';
    uploadedImages.forEach((img, i) => {
      const item = document.createElement('div');
      item.className = 'preview-item';
      item.innerHTML = `
        <img src="${img.url}" alt="${img.name}">
        <div class="preview-remove" data-idx="${i}" title="移除">✕</div>
      `;
      previewGrid.appendChild(item);
    });

    const hasImages = uploadedImages.length > 0;
    uploadCount.style.display = hasImages ? 'block' : 'none';
    imgCountNum.textContent = uploadedImages.length;
    uploadArea.classList.toggle('has-images', hasImages);

    document.querySelectorAll('.preview-remove').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadedImages.splice(parseInt(btn.dataset.idx), 1);
        renderPreviews();
      });
    });
  }

  // --- Loading hint 轮播（让等待感觉更有进度）---
  const LOADING_HINTS = [
    '正在分析门店信息…',
    '根据平台规则生成文案…',
    '优化标题和正文结构…',
    '生成标签和发布建议…',
    '最后润色中，马上完成…',
  ];
  let hintTimer = null;
  function startLoadingHints() {
    if (!loadingHint) return;
    let idx = 0;
    loadingHint.textContent = LOADING_HINTS[0];
    hintTimer = setInterval(() => {
      idx = (idx + 1) % LOADING_HINTS.length;
      loadingHint.textContent = LOADING_HINTS[idx];
    }, 4500);
  }
  function stopLoadingHints() {
    clearInterval(hintTimer);
    hintTimer = null;
  }

  // --- 生成内容 ---
  generateBtn.addEventListener('click', async () => {
    if (generateBtn.disabled) return;

    // 保存表单数据到 localStorage
    const formData = {
      storeName:    storeNameEl.value.trim(),
      city:         cityEl.value.trim(),
      featured:     featuredEl.value.trim(),
      extraInfo:    extraInfoEl.value.trim(),
      platform:     selectedPlatform,
      platformName: getPlatformName(selectedPlatform),
      category:     selectedCategory,
      hasDialect:   dialectToggle.checked,
      dialectType:  dialectSelect.value,
      dialectName:  dialectSelect.options[dialectSelect.selectedIndex]?.text || '',
      hasImages:    uploadedImages.length > 0,
      imageCount:   uploadedImages.length,
      generatedAt:  new Date().toISOString(),
    };
    localStorage.setItem('rcg_form', JSON.stringify(formData));
    localStorage.removeItem('rcg_result');

    // 图片数据只进入 API 请求，不存 localStorage（base64 体积太大）
    const apiPayload = {
      ...formData,
      images: uploadedImages.slice(0, 3).map(img => ({
        data:      img.url.split(',')[1] || '',
        mediaType: img.url.match(/data:([^;]+)/)?.[1] || 'image/jpeg',
      })).filter(img => img.data),
    };

    // 显示 loading 并启动进度提示轮播
    loadingOverlay.classList.add('show');
    startLoadingHints();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const resp = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data.ok) {
          localStorage.setItem('rcg_result', JSON.stringify({ normal: data.normal, dialect: data.dialect }));
        }
      }
    } catch (_) {
      // 网络错误或超时，result.html 会自动降级为 mock
    } finally {
      stopLoadingHints();
    }
    window.location.href = 'result.html';
  });

  function getPlatformName(val) {
    const map = { xiaohongshu: '小红书', douyin: '抖音', shipinhao: '视频号' };
    return map[val] || val;
  }

  // 初始化：先验证，再回填上次数据
  validate();
  setActiveNav('create');

  const saved = localStorage.getItem('rcg_form');
  if (saved) {
    try {
      const d = JSON.parse(saved);
      if (d.storeName) storeNameEl.value = d.storeName;
      if (d.city)      cityEl.value      = d.city;
      if (d.featured)  featuredEl.value  = d.featured;
      if (d.extraInfo) extraInfoEl.value = d.extraInfo;

      if (d.platform) {
        selectedPlatform = d.platform;
        document.querySelectorAll('.platform-tab').forEach(t =>
          t.classList.toggle('active', t.dataset.platform === d.platform)
        );
      }
      if (d.category) {
        selectedCategory = d.category;
        document.querySelectorAll('.chip').forEach(c =>
          c.classList.toggle('selected', c.dataset.cat === d.category)
        );
      }
      if (d.hasDialect) {
        dialectToggle.checked = true;
        dialectWrap.classList.add('show');
        if (d.dialectType) dialectSelect.value = d.dialectType;
      }

      validate();
    } catch (_) { /* 数据损坏就忽略 */ }
  }
});
