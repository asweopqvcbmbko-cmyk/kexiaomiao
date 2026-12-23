/**
 * 河科汇电脑端网页资料投稿门户（零外部依赖，直接由 ugc.luoyangcampus.cn 根路径 `/` 与 `/upload` 提供）
 * 支持：一次性多文档批量上传、图片/刷题码上传与预览、自动记住署名、已上架投稿自助编辑（补署名/改信息/补传刷题码）
 */
export function renderUploadPageHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>河科汇 · 电脑端复习资料投稿</title>
  <style>
    :root {
      --bg: #f5f6fb;
      --card: #ffffff;
      --ground: #f8f9fc;
      --ink: #161925;
      --slate: #4f566b;
      --muted: #7c8499;
      --line: rgba(22, 25, 37, 0.1);
      --brand: #5548d9;
      --brand-2: #6c60ec;
      --brand-tint: rgba(85, 72, 217, 0.1);
      --ok: #059669;
      --ok-tint: rgba(16, 185, 129, 0.12);
      --err: #dc2626;
      --err-tint: rgba(239, 68, 68, 0.12);
      --warn: #d97706;
      --warn-tint: rgba(245, 158, 11, 0.14);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0e1018;
        --card: #171a26;
        --ground: #1e2231;
        --ink: #f1f3f9;
        --slate: #b7bfd4;
        --muted: #848da6;
        --line: rgba(255, 255, 255, 0.1);
        --brand: #7b71f3;
        --brand-2: #938af8;
        --brand-tint: rgba(123, 113, 243, 0.18);
        --ok: #34d399;
        --ok-tint: rgba(52, 211, 153, 0.15);
        --err: #f87171;
        --err-tint: rgba(248, 113, 113, 0.15);
        --warn: #fbbf24;
        --warn-tint: rgba(251, 191, 36, 0.16);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--ink);
      padding: 28px 16px 56px;
      line-height: 1.5;
    }
    .wrap {
      max-width: 760px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .hero {
      padding: 22px 24px;
      border-radius: 22px;
      background: linear-gradient(135deg, #4f46e5 0%, #5548d9 52%, #7c6bf0 100%);
      color: #fff;
      box-shadow: 0 12px 32px rgba(85, 72, 217, 0.24);
    }
    .hero h1 { margin: 0 0 6px; font-size: 22px; font-weight: 800; letter-spacing: -0.3px; }
    .hero p { margin: 0; font-size: 13.5px; opacity: 0.92; }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 20px;
      padding: 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .edit-banner {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: 14px;
      background: var(--warn-tint);
      color: var(--warn);
      font-size: 13px;
      font-weight: 700;
    }
    .edit-banner.show { display: flex; }
    .edit-banner button {
      border: 0;
      border-radius: 999px;
      padding: 5px 12px;
      background: var(--card);
      color: var(--ink);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .seg {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      background: var(--ground);
      padding: 4px;
      border-radius: 14px;
      border: 1px solid var(--line);
    }
    .seg button {
      height: 36px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--slate);
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease;
    }
    .seg button.on {
      background: var(--brand);
      color: #fff;
      box-shadow: 0 4px 12px rgba(85, 72, 217, 0.25);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip {
      height: 32px;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: var(--ground);
      color: var(--slate);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .chip.on {
      background: var(--brand-tint);
      border-color: var(--brand);
      color: var(--brand);
    }
    .grid2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    @media (max-width: 600px) {
      .grid2 { grid-template-columns: 1fr; }
    }
    label.field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--slate);
    }
    label.field input, label.field select, label.field textarea {
      width: 100%;
      border: 1px solid var(--line);
      background: var(--ground);
      color: var(--ink);
      border-radius: 12px;
      padding: 10px 12px;
      font-size: 14px;
      font-family: inherit;
      outline: none;
    }
    label.field input:focus, label.field select:focus, label.field textarea:focus {
      border-color: var(--brand);
      box-shadow: 0 0 0 3px var(--brand-tint);
    }
    .dropzone {
      border: 1.8px dashed rgba(85, 72, 217, 0.42);
      border-radius: 16px;
      background: var(--ground);
      padding: 20px 16px;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.16s ease, background 0.16s ease;
    }
    .dropzone.img-zone {
      border-color: rgba(16, 185, 129, 0.45);
    }
    .dropzone.drag {
      border-color: var(--brand);
      background: var(--brand-tint);
    }
    .dropzone b { display: block; font-size: 14px; color: var(--ink); margin-bottom: 4px; }
    .dropzone small { color: var(--muted); font-size: 12px; }
    .queue-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .queue-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--ground);
      border: 1px solid var(--line);
    }
    .queue-item .ext-tag {
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--brand-tint);
      color: var(--brand);
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      flex-shrink: 0;
    }
    .queue-item .q-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .queue-item .q-meta {
      font-size: 12px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .queue-item input.q-title {
      width: 100%;
      border: 1px solid var(--line);
      background: var(--card);
      color: var(--ink);
      border-radius: 8px;
      padding: 5px 8px;
      font-size: 12.5px;
    }
    .queue-item button.rm {
      border: 0;
      background: transparent;
      color: var(--err);
      font-weight: 700;
      font-size: 12.5px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .img-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
      gap: 10px;
    }
    .img-thumb {
      position: relative;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--line);
      background: var(--ground);
      aspect-ratio: 1 / 1;
    }
    .img-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .img-thumb button {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      border: 0;
      background: rgba(15, 23, 42, 0.78);
      color: #fff;
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
    }
    .img-thumb .img-badge {
      position: absolute;
      left: 5px;
      bottom: 5px;
      padding: 1px 6px;
      border-radius: 6px;
      background: rgba(15, 23, 42, 0.72);
      color: #fff;
      font-size: 10px;
    }
    .progress-wrap {
      display: none;
      height: 8px;
      border-radius: 999px;
      background: var(--ground);
      overflow: hidden;
      border: 1px solid var(--line);
    }
    .progress-wrap.show { display: block; }
    .progress-bar {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, var(--brand), var(--brand-2));
      transition: width 0.12s linear;
    }
    .agree {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 12.5px;
      color: var(--slate);
      cursor: pointer;
    }
    .agree input { margin-top: 3px; }
    .submit-btn {
      height: 46px;
      border: 0;
      border-radius: 999px;
      background: linear-gradient(135deg, var(--brand), var(--brand-2));
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(85, 72, 217, 0.28);
    }
    .submit-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .notice {
      display: none;
      padding: 12px 14px;
      border-radius: 14px;
      font-size: 13.5px;
      font-weight: 600;
      line-height: 1.55;
      white-space: pre-line;
    }
    .notice.ok { display: block; background: var(--ok-tint); color: var(--ok); }
    .notice.err { display: block; background: var(--err-tint); color: var(--err); }
    .history-card h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--ink);
    }
    .history-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .history-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--ground);
      border: 1px solid var(--line);
    }
    .history-row b { display: block; font-size: 13.5px; color: var(--ink); }
    .history-row small { font-size: 12px; color: var(--muted); }
    .history-ops { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .pill-ok { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: var(--ok-tint); color: var(--ok); }
    .pill-wait { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: var(--warn-tint); color: var(--warn); }
    .edit-btn {
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid var(--brand);
      background: var(--brand-tint);
      color: var(--brand);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .foot { text-align: center; font-size: 12px; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <h1>河科汇 · 电脑端复习资料投稿</h1>
      <p>支持一次拖拽多个文档批量上传（PDF/DOCX/PPTX/ZIP），也支持上传刷题码/笔记图片（PNG/JPG/WEBP）；上架后可在本页随时编辑补署名或追加图片。</p>
    </div>

    <form id="ugcForm" class="card" novalidate>
      <div id="editBanner" class="edit-banner">
        <span id="editBannerText">正在编辑已上架资料</span>
        <button type="button" id="cancelEditBtn">取消编辑</button>
      </div>

      <div id="modeSeg" class="seg" role="tablist">
        <button type="button" id="tabSubmit" class="on">上传复习资料 / 刷题码</button>
        <button type="button" id="tabRequest">缺课求资料</button>
      </div>

      <div class="grid2">
        <label class="field">
          <span>课程名称 *</span>
          <input id="course" required placeholder="如：社会医学、高等数学A(1)" maxlength="80" />
        </label>
        <label class="field">
          <span>所属学科 *</span>
          <select id="discipline">
            <option value="高等数学与理化">高等数学与理化</option>
            <option value="计算机与软件">计算机与软件</option>
            <option value="机械与车辆">机械与车辆</option>
            <option value="电子与电气">电子与电气</option>
            <option value="外语与四六级">外语与四六级</option>
            <option value="思政与人文通识">思政与人文通识</option>
            <option value="经管与法学">经管与法学</option>
            <option value="医学与农林">医学与农林</option>
            <option value="考研与学科竞赛">考研与学科竞赛</option>
          </select>
        </label>
      </div>

      <div class="field" style="display:flex;flex-direction:column;gap:6px">
        <span style="font-size:12.5px;font-weight:600;color:var(--slate)">资料类型</span>
        <div class="chips" id="typeChips">
          <button type="button" class="chip on" data-val="期末复习">期末复习</button>
          <button type="button" class="chip" data-val="课程笔记">课程笔记</button>
          <button type="button" class="chip" data-val="重点整理">重点整理</button>
          <button type="button" class="chip" data-val="历年真题">历年真题</button>
          <button type="button" class="chip" data-val="刷题码">刷题码</button>
          <button type="button" class="chip" data-val="习题解答">习题解答</button>
          <button type="button" class="chip" data-val="课程课件">课程课件</button>
        </div>
      </div>

      <label class="field">
        <span>资料标题（选单个文件或纯图时使用；批量多文档可在下方逐个修改标题）</span>
        <input id="title" placeholder="如：社会医学期末重点整理 + 考试宝刷题码" maxlength="120" />
      </label>

      <div id="uploadBlock" style="display:flex;flex-direction:column;gap:12px">
        <div id="docSection" style="display:flex;flex-direction:column;gap:10px">
          <div id="dropzone" class="dropzone" tabindex="0">
            <b>点击选择或拖拽多个文档到这里（支持一次最多 10 份）</b>
            <small>支持 PDF / DOCX / PPTX / ZIP，单文件最大 25MB；如仅上传刷题码图片可跳过此区</small>
            <input id="fileInput" type="file" multiple accept=".pdf,.docx,.pptx,.zip" hidden />
          </div>
          <div id="docQueue" class="queue-list"></div>
        </div>

        <div id="imgSection" style="display:flex;flex-direction:column;gap:10px">
          <div id="imgDropzone" class="dropzone img-zone" tabindex="0">
            <b>上传图片 / 刷题码（支持 PNG / JPG / WEBP，最多 9 张）</b>
            <small>可单独上传考试宝/学习通刷题码或笔记照片，也可作为文档附图一并提交</small>
            <input id="imgInput" type="file" multiple accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" hidden />
          </div>
          <div id="imgGrid" class="img-grid"></div>
        </div>

        <div id="progressWrap" class="progress-wrap"><div id="progressBar" class="progress-bar"></div></div>

        <div id="linkRow" class="grid2">
          <label class="field">
            <span>或填写网盘分享链接（可选）</span>
            <input id="resourceLink" placeholder="若不直传文件，可贴百度/夸克网盘链接" maxlength="500" />
          </label>
          <label class="field">
            <span>提取码（可选）</span>
            <input id="extractCode" placeholder="如：a1b2" maxlength="32" />
          </label>
        </div>

        <label class="field">
          <span>贡献者免审口令（学委 / 特邀学长专属，选填）</span>
          <input id="trustCode" type="password" placeholder="有口令可直通免审秒上架；留空则走 AI 自动初审" maxlength="64" />
        </label>
      </div>

      <div class="grid2">
        <label class="field">
          <span>贡献者署名昵称（会自动记住上次署名）</span>
          <input id="contributor" placeholder="收录后展示于资料卡片，留空显示热心同学" maxlength="32" />
        </label>
        <label class="field">
          <span>课程别名（可选，逗号分隔）</span>
          <input id="aliases" placeholder="如：社医, 社医复习" maxlength="120" />
        </label>
      </div>

      <label class="field">
        <span>资料简介 / 备注（可选）</span>
        <textarea id="summary" rows="2" placeholder="可注明适用专业、任课老师或包含的重点章节" maxlength="400"></textarea>
      </label>

      <label id="agreeRow" class="agree">
        <input id="agree" type="checkbox" checked />
        <span>我确认内容为本人整理笔记或合规学习资料，不含整本侵权教材扫描件、考试泄题、广告引流或涉密信息。</span>
      </label>

      <div id="statusBox" class="notice"></div>

      <button id="submitBtn" type="submit" class="submit-btn">上传并自动初审</button>
    </form>

    <div id="historyCard" class="card history-card" style="display:none">
      <h2>本机投稿记录（已上架投稿可随时点「编辑」补署名或追加刷题码）</h2>
      <div id="historyList" class="history-list"></div>
    </div>

    <div class="foot">河科汇 × 科小喵 · 与移动端资料库实时互通，所有投稿均经文件头校验与安全审核</div>
  </div>

  <script>
    (function () {
      var kind = 'submit';
      var materialType = '期末复习';
      var docFiles = []; // { file, title }
      var newImages = []; // { file, previewUrl }
      var existingImages = []; // { url, caption, sizeBytes } (编辑模式下保留)
      var removedImageUrls = [];
      var editingRecord = null;

      var MAX_DOC_BYTES = 25 * 1024 * 1024;
      var MAX_IMG_BYTES = 10 * 1024 * 1024;
      var MAX_DOCS = 10;
      var MAX_IMGS = 9;
      var DOC_EXTS = ['pdf', 'docx', 'pptx', 'zip'];
      var IMG_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
      var HISTORY_KEY = 'hekehui:web-ugc:history:v1';
      var CONTRIB_KEY = 'hekehui:web-ugc:contributor:v1';

      var $ = function (id) { return document.getElementById(id); };
      var tabSubmit = $('tabSubmit');
      var tabRequest = $('tabRequest');
      var uploadBlock = $('uploadBlock');
      var docSection = $('docSection');
      var linkRow = $('linkRow');
      var dropzone = $('dropzone');
      var fileInput = $('fileInput');
      var docQueue = $('docQueue');
      var imgDropzone = $('imgDropzone');
      var imgInput = $('imgInput');
      var imgGrid = $('imgGrid');
      var progressWrap = $('progressWrap');
      var progressBar = $('progressBar');
      var statusBox = $('statusBox');
      var submitBtn = $('submitBtn');
      var editBanner = $('editBanner');
      var editBannerText = $('editBannerText');
      var modeSeg = $('modeSeg');
      var agreeRow = $('agreeRow');

      try {
        var savedContrib = localStorage.getItem(CONTRIB_KEY) || '';
        if (savedContrib) $('contributor').value = savedContrib;
      } catch (_) {}

      function loadHistory() {
        try {
          var list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
          return Array.isArray(list) ? list : [];
        } catch (_) { return []; }
      }
      function saveHistory(list) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 40))); } catch (_) {}
      }

      function showStatus(type, msg) {
        statusBox.className = 'notice ' + type;
        statusBox.textContent = msg;
      }
      function clearStatus() {
        statusBox.className = 'notice';
        statusBox.textContent = '';
      }

      function stripExt(name) {
        return name.replace(/\\.[^.]+$/, '').trim();
      }

      function setMaterialType(val) {
        materialType = val || '期末复习';
        document.querySelectorAll('#typeChips .chip').forEach(function (el) {
          el.classList.toggle('on', el.getAttribute('data-val') === materialType);
        });
      }

      function renderDocQueue() {
        docQueue.innerHTML = '';
        docFiles.forEach(function (item, idx) {
          var row = document.createElement('div');
          row.className = 'queue-item';
          var ext = (item.file.name.split('.').pop() || '').toLowerCase();
          row.innerHTML =
            '<span class="ext-tag">' + ext + '</span>' +
            '<div class="q-main">' +
              '<div class="q-meta"></div>' +
              '<input class="q-title" type="text" maxlength="120" placeholder="该文档独立标题（留空按文件名）" />' +
            '</div>' +
            '<button type="button" class="rm">移除</button>';
          row.querySelector('.q-meta').textContent =
            item.file.name + ' (' + (item.file.size / 1024 / 1024).toFixed(2) + ' MB)';
          var inp = row.querySelector('.q-title');
          inp.value = item.title;
          inp.oninput = function () { item.title = inp.value; };
          row.querySelector('.rm').onclick = function () {
            docFiles.splice(idx, 1);
            renderDocQueue();
          };
          docQueue.appendChild(row);
        });
      }

      function renderImageGrid() {
        imgGrid.innerHTML = '';
        existingImages.forEach(function (img, idx) {
          var box = document.createElement('div');
          box.className = 'img-thumb';
          box.innerHTML = '<img alt="已上传图片" /><span class="img-badge">已上架</span><button type="button" title="移除">×</button>';
          box.querySelector('img').src = img.url;
          box.querySelector('button').onclick = function () {
            removedImageUrls.push(img.url);
            existingImages.splice(idx, 1);
            renderImageGrid();
          };
          imgGrid.appendChild(box);
        });
        newImages.forEach(function (img, idx) {
          var box = document.createElement('div');
          box.className = 'img-thumb';
          box.innerHTML = '<img alt="待上传图片" /><span class="img-badge">待上传</span><button type="button" title="移除">×</button>';
          box.querySelector('img').src = img.previewUrl;
          box.querySelector('button').onclick = function () {
            URL.revokeObjectURL(img.previewUrl);
            newImages.splice(idx, 1);
            renderImageGrid();
          };
          imgGrid.appendChild(box);
        });
      }

      function renderHistory() {
        var list = loadHistory();
        var card = $('historyCard');
        var box = $('historyList');
        if (!list.length) {
          card.style.display = 'none';
          return;
        }
        card.style.display = 'flex';
        box.innerHTML = '';
        list.slice(0, 12).forEach(function (item) {
          var row = document.createElement('div');
          row.className = 'history-row';
          var left = document.createElement('div');
          var b = document.createElement('b');
          b.textContent = (item.title || (item.course + ' · ' + item.materialType));
          var sm = document.createElement('small');
          sm.textContent =
            item.course + ' · ' + (item.contributor || '热心同学') + ' · ' + (item.submittedAt || '').slice(0, 10) +
            (item.images && item.images.length ? ' · 含 ' + item.images.length + ' 张图' : '');
          left.appendChild(b);
          left.appendChild(sm);

          var ops = document.createElement('div');
          ops.className = 'history-ops';
          var badge = document.createElement('span');
          badge.className = item.status === 'published' ? 'pill-ok' : 'pill-wait';
          badge.textContent = item.status === 'published' ? '已上架' : '待审核';
          ops.appendChild(badge);
          if (item.status === 'published' && item.editToken) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'edit-btn';
            btn.textContent = '编辑';
            btn.onclick = function () { enterEditMode(item); };
            ops.appendChild(btn);
          }
          row.appendChild(left);
          row.appendChild(ops);
          box.appendChild(row);
        });
      }

      function enterEditMode(rec) {
        editingRecord = rec;
        kind = 'submit';
        editBanner.classList.add('show');
        editBannerText.textContent = '正在编辑已上架资料：' + (rec.title || rec.course);
        modeSeg.style.display = 'none';
        docSection.style.display = 'none';
        linkRow.style.display = 'none';
        agreeRow.style.display = 'none';
        uploadBlock.style.display = 'flex';
        $('course').value = rec.course || '';
        $('discipline').value = rec.discipline || '高等数学与理化';
        setMaterialType(rec.materialType || '期末复习');
        $('title').value = rec.title || '';
        $('contributor').value = rec.contributor === '热心同学' ? '' : (rec.contributor || '');
        $('aliases').value = Array.isArray(rec.aliases) ? rec.aliases.join(', ') : '';
        $('summary').value = rec.summary || '';
        existingImages = Array.isArray(rec.images) ? rec.images.slice() : [];
        removedImageUrls = [];
        newImages.forEach(function (i) { URL.revokeObjectURL(i.previewUrl); });
        newImages = [];
        renderImageGrid();
        submitBtn.textContent = '保存修改';
        clearStatus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      function exitEditMode() {
        editingRecord = null;
        editBanner.classList.remove('show');
        modeSeg.style.display = 'grid';
        docSection.style.display = 'flex';
        linkRow.style.display = 'grid';
        agreeRow.style.display = 'flex';
        existingImages = [];
        removedImageUrls = [];
        newImages.forEach(function (i) { URL.revokeObjectURL(i.previewUrl); });
        newImages = [];
        renderImageGrid();
        submitBtn.textContent = kind === 'request' ? '提交求资料需求' : '上传并自动初审';
        clearStatus();
      }
      $('cancelEditBtn').onclick = exitEditMode;

      tabSubmit.onclick = function () {
        kind = 'submit';
        tabSubmit.classList.add('on');
        tabRequest.classList.remove('on');
        uploadBlock.style.display = 'flex';
        submitBtn.textContent = '上传并自动初审';
        clearStatus();
      };
      tabRequest.onclick = function () {
        kind = 'request';
        tabRequest.classList.add('on');
        tabSubmit.classList.remove('on');
        uploadBlock.style.display = 'none';
        submitBtn.textContent = '提交求资料需求';
        clearStatus();
      };

      $('typeChips').onclick = function (e) {
        var btn = e.target.closest('.chip');
        if (!btn) return;
        setMaterialType(btn.getAttribute('data-val') || '期末复习');
      };

      function addDocFiles(fileList) {
        if (!fileList || !fileList.length) return;
        var errs = [];
        for (var i = 0; i < fileList.length; i++) {
          var f = fileList[i];
          var ext = (f.name.split('.').pop() || '').toLowerCase();
          if (DOC_EXTS.indexOf(ext) === -1) {
            if (IMG_EXTS.indexOf(ext) !== -1) {
              addImageFiles([f]);
            } else {
              errs.push(f.name + ' 格式不支持');
            }
            continue;
          }
          if (f.size <= 0 || f.size > MAX_DOC_BYTES) {
            errs.push(f.name + ' 超过 25MB 上限');
            continue;
          }
          if (docFiles.length >= MAX_DOCS) {
            errs.push('单次最多选择 ' + MAX_DOCS + ' 个文档');
            break;
          }
          docFiles.push({ file: f, title: stripExt(f.name) });
        }
        renderDocQueue();
        if (errs.length) showStatus('err', errs.join('；'));
        else clearStatus();
      }

      function addImageFiles(fileList) {
        if (!fileList || !fileList.length) return;
        var errs = [];
        for (var i = 0; i < fileList.length; i++) {
          var f = fileList[i];
          var ext = (f.name.split('.').pop() || '').toLowerCase();
          if (IMG_EXTS.indexOf(ext) === -1) {
            errs.push(f.name + ' 仅支持 PNG / JPG / WEBP 图片');
            continue;
          }
          if (f.size <= 0 || f.size > MAX_IMG_BYTES) {
            errs.push(f.name + ' 超过 10MB 上限');
            continue;
          }
          if (existingImages.length + newImages.length >= MAX_IMGS) {
            errs.push('最多上传 ' + MAX_IMGS + ' 张图片');
            break;
          }
          newImages.push({ file: f, previewUrl: URL.createObjectURL(f) });
        }
        renderImageGrid();
        if (errs.length) showStatus('err', errs.join('；'));
        else clearStatus();
      }

      dropzone.onclick = function () { fileInput.click(); };
      fileInput.onchange = function () { addDocFiles(fileInput.files); fileInput.value = ''; };
      dropzone.ondragover = function (e) { e.preventDefault(); dropzone.classList.add('drag'); };
      dropzone.ondragleave = function () { dropzone.classList.remove('drag'); };
      dropzone.ondrop = function (e) {
        e.preventDefault();
        dropzone.classList.remove('drag');
        addDocFiles(e.dataTransfer && e.dataTransfer.files);
      };

      imgDropzone.onclick = function () { imgInput.click(); };
      imgInput.onchange = function () { addImageFiles(imgInput.files); imgInput.value = ''; };
      imgDropzone.ondragover = function (e) { e.preventDefault(); imgDropzone.classList.add('drag'); };
      imgDropzone.ondragleave = function () { imgDropzone.classList.remove('drag'); };
      imgDropzone.ondrop = function (e) {
        e.preventDefault();
        imgDropzone.classList.remove('drag');
        addImageFiles(e.dataTransfer && e.dataTransfer.files);
      };

      function uploadWithProgress(url, file, onPct) {
        return new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          xhr.open('PUT', url, true);
          xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
          xhr.upload.onprogress = function (e) {
            if (e.lengthComputable && onPct) onPct(Math.round((e.loaded / e.total) * 100));
          };
          xhr.onload = function () {
            var data = {};
            try { data = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
            if (xhr.status >= 200 && xhr.status < 300) resolve(data);
            else reject(new Error(data.error || ('上传失败 HTTP ' + xhr.status)));
          };
          xhr.onerror = function () { reject(new Error('网络异常，文件上传中断')); };
          xhr.send(file);
        });
      }

      async function presignAndPut(file, trustCode, onPct) {
        var presignRes = await fetch('/api/ugc/presign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            fileSizeBytes: file.size,
            trustCode: trustCode || undefined
          })
        });
        var presign = await presignRes.json().catch(function () { return {}; });
        if (!presignRes.ok) throw new Error(presign.error || '申请上传凭证失败');
        await uploadWithProgress(presign.uploadUrl, file, onPct);
        return { objectKey: presign.objectKey, submitToken: presign.submitToken };
      }

      $('ugcForm').onsubmit = async function (e) {
        e.preventDefault();
        clearStatus();
        var course = $('course').value.trim();
        if (!course) { showStatus('err', '请填写课程名称'); return; }
        var contrib = $('contributor').value.trim();
        try {
          if (contrib) localStorage.setItem(CONTRIB_KEY, contrib);
        } catch (_) {}

        var aliases = $('aliases').value.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
        var trustCode = $('trustCode').value.trim();

        // 编辑模式
        if (editingRecord) {
          submitBtn.disabled = true;
          try {
            var addImages = [];
            if (newImages.length) {
              progressWrap.classList.add('show');
              for (var i = 0; i < newImages.length; i++) {
                submitBtn.textContent = '正在上传新增图片 ' + (i + 1) + '/' + newImages.length + '…';
                var uploaded = await presignAndPut(newImages[i].file, trustCode, function (pct) {
                  progressBar.style.width = Math.round(((i + pct / 100) / newImages.length) * 100) + '%';
                });
                addImages.push(uploaded);
              }
            }
            submitBtn.textContent = '正在保存修改…';
            var editRes = await fetch('/api/ugc/edit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                resourceId: editingRecord.id,
                editToken: editingRecord.editToken,
                trustCode: trustCode || undefined,
                course: course,
                discipline: $('discipline').value,
                materialType: materialType,
                title: $('title').value.trim() || editingRecord.title,
                summary: $('summary').value.trim(),
                contributor: contrib,
                aliases: aliases,
                removeImageUrls: removedImageUrls,
                addImages: addImages
              })
            });
            var editJson = await editRes.json().catch(function () { return {}; });
            if (!editRes.ok) throw new Error(editJson.error || ('保存失败 HTTP ' + editRes.status));
            var list = loadHistory().map(function (it) {
              if (it.id !== editingRecord.id) return it;
              var r = editJson.resource || {};
              return Object.assign({}, it, {
                course: r.course || course,
                discipline: r.discipline || $('discipline').value,
                materialType: r.materialType || materialType,
                title: r.title || it.title,
                summary: r.summary || '',
                contributor: r.contributor || '热心同学',
                aliases: r.aliases || [],
                images: r.images || []
              });
            });
            saveHistory(list);
            renderHistory();
            exitEditMode();
            showStatus('ok', '✓ 修改已保存！署名与附图将在 30 秒内全校同步生效。');
          } catch (err) {
            showStatus('err', err && err.message ? err.message : '保存失败');
          } finally {
            progressWrap.classList.remove('show');
            progressBar.style.width = '0%';
            submitBtn.disabled = false;
            submitBtn.textContent = editingRecord ? '保存修改' : '上传并自动初审';
          }
          return;
        }

        if (!$('agree').checked) { showStatus('err', '请先勾选合规声明'); return; }
        var resourceLink = $('resourceLink').value.trim();
        if (kind === 'submit' && !docFiles.length && !newImages.length && !resourceLink) {
          showStatus('err', '请至少选择一个文档、一张图片/刷题码，或填写网盘分享链接');
          return;
        }

        submitBtn.disabled = true;
        try {
          // 缺课求资料 或 纯网盘链接 或 纯图片投稿：单次提交
          if (kind === 'request' || docFiles.length <= 1) {
            var pendingDoc = null;
            var pendingImgs = [];
            var totalUploads = (docFiles.length ? 1 : 0) + newImages.length;
            var doneUploads = 0;
            if (totalUploads > 0) progressWrap.classList.add('show');

            if (kind === 'submit' && docFiles.length === 1) {
              submitBtn.textContent = '正在上传文档…';
              pendingDoc = await presignAndPut(docFiles[0].file, trustCode, function (pct) {
                progressBar.style.width = Math.round(((doneUploads + pct / 100) / totalUploads) * 100) + '%';
              });
              doneUploads++;
            }
            if (kind === 'submit' && newImages.length > 0) {
              for (var j = 0; j < newImages.length; j++) {
                submitBtn.textContent = '正在上传图片 ' + (j + 1) + '/' + newImages.length + '…';
                var imgUp = await presignAndPut(newImages[j].file, trustCode, function (pct) {
                  progressBar.style.width = Math.round(((doneUploads + pct / 100) / totalUploads) * 100) + '%';
                });
                pendingImgs.push(imgUp);
                doneUploads++;
              }
            }

            submitBtn.textContent = kind === 'request' ? '正在登记求资料…' : '正在提交审核…';
            var singleDoc = docFiles[0];
            var submitRes = await fetch('/api/ugc/submit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                kind: kind,
                course: course,
                discipline: $('discipline').value,
                materialType: materialType,
                title: $('title').value.trim() || (singleDoc ? singleDoc.title : ''),
                summary: $('summary').value.trim(),
                contributor: contrib,
                aliases: aliases,
                trustCode: trustCode,
                resourceLink: resourceLink || undefined,
                extractCode: $('extractCode').value.trim() || undefined,
                pendingObjectKey: pendingDoc ? pendingDoc.objectKey : undefined,
                submitToken: pendingDoc ? pendingDoc.submitToken : undefined,
                pendingImages: pendingImgs.length ? pendingImgs : undefined,
                fileName: singleDoc ? singleDoc.file.name : undefined,
                fileType: singleDoc ? (singleDoc.file.name.split('.').pop() || '').toLowerCase() : (pendingImgs.length ? 'image' : undefined),
                fileSizeBytes: singleDoc ? singleDoc.file.size : undefined
              })
            });
            var result = await submitRes.json().catch(function () { return {}; });
            if (!submitRes.ok) throw new Error(result.error || ('提交失败 HTTP ' + submitRes.status));

            var hist = loadHistory();
            var resObj = result.resource || {};
            hist.unshift({
              id: result.submissionId,
              editToken: result.editToken,
              status: result.status === 'published' ? 'published' : 'pending',
              course: resObj.course || course,
              discipline: resObj.discipline || $('discipline').value,
              materialType: resObj.materialType || materialType,
              title: resObj.title || $('title').value.trim() || (course + ' ' + materialType),
              summary: resObj.summary || $('summary').value.trim(),
              contributor: resObj.contributor || contrib || '热心同学',
              aliases: resObj.aliases || aliases,
              images: resObj.images || [],
              submittedAt: new Date().toISOString()
            });
            saveHistory(hist);
            renderHistory();

            if (result.status === 'published') {
              showStatus('ok', '🎉 投稿已通过审核并自动上架！30 秒内全员可见（编号：' + result.submissionId + '）。如需补充署名或刷题码，可在下方记录点「编辑」。');
            } else if (kind === 'request') {
              showStatus('ok', '✓ 求资料需求已登记（编号：' + result.submissionId + '）。');
            } else {
              showStatus('ok', '✓ 投稿已进入人工复核队列（编号：' + result.submissionId + '）：' + (result.reason || '等待审核'));
            }
          } else {
            // 批量多文档上传：若附带图片，先挂到第一份并复用已上架图片 URL 到其余文档
            progressWrap.classList.add('show');
            var total = docFiles.length;
            var publishedCount = 0;
            var pendingCount = 0;
            var failed = [];
            var sharedPublishedImages = [];
            var histList = loadHistory();

            for (var k = 0; k < total; k++) {
              var entry = docFiles[k];
              try {
                submitBtn.textContent = '批量上传中 (' + (k + 1) + '/' + total + ')：' + entry.file.name;
                var upDoc = await presignAndPut(entry.file, trustCode, function (pct) {
                  progressBar.style.width = Math.round(((k + pct / 100) / total) * 100) + '%';
                });
                var batchPendingImgs = [];
                if (k === 0 && newImages.length > 0) {
                  for (var m = 0; m < newImages.length; m++) {
                    var upImg = await presignAndPut(newImages[m].file, trustCode);
                    batchPendingImgs.push(upImg);
                  }
                }
                var batchRes = await fetch('/api/ugc/submit', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    kind: 'submit',
                    course: course,
                    discipline: $('discipline').value,
                    materialType: materialType,
                    title: (entry.title || stripExt(entry.file.name)).trim(),
                    summary: $('summary').value.trim(),
                    contributor: contrib,
                    aliases: aliases,
                    trustCode: trustCode,
                    pendingObjectKey: upDoc.objectKey,
                    submitToken: upDoc.submitToken,
                    pendingImages: batchPendingImgs.length ? batchPendingImgs : undefined,
                    existingImages: k > 0 && sharedPublishedImages.length ? sharedPublishedImages : undefined,
                    fileName: entry.file.name,
                    fileType: (entry.file.name.split('.').pop() || '').toLowerCase(),
                    fileSizeBytes: entry.file.size
                  })
                });
                var batchJson = await batchRes.json().catch(function () { return {}; });
                if (!batchRes.ok) throw new Error(batchJson.error || ('HTTP ' + batchRes.status));
                if (batchJson.status === 'published') {
                  publishedCount++;
                  if (k === 0 && batchJson.resource && Array.isArray(batchJson.resource.images)) {
                    sharedPublishedImages = batchJson.resource.images;
                  }
                } else {
                  pendingCount++;
                }
                var rObj = batchJson.resource || {};
                histList.unshift({
                  id: batchJson.submissionId,
                  editToken: batchJson.editToken,
                  status: batchJson.status === 'published' ? 'published' : 'pending',
                  course: rObj.course || course,
                  discipline: rObj.discipline || $('discipline').value,
                  materialType: rObj.materialType || materialType,
                  title: rObj.title || entry.title,
                  summary: rObj.summary || $('summary').value.trim(),
                  contributor: rObj.contributor || contrib || '热心同学',
                  aliases: rObj.aliases || aliases,
                  images: rObj.images || [],
                  submittedAt: new Date().toISOString()
                });
              } catch (itemErr) {
                failed.push({ entry: entry, reason: itemErr && itemErr.message ? itemErr.message : '失败' });
              }
            }
            saveHistory(histList);
            renderHistory();
            if (failed.length) {
              docFiles = failed.map(function (f) { return f.entry; });
              renderDocQueue();
              showStatus(
                'err',
                '批量提交完成：自动上架 ' + publishedCount + ' 份、待复核 ' + pendingCount + ' 份、失败 ' + failed.length + ' 份（已保留失败项可重试）：\\n' +
                failed.map(function (f) { return '• ' + f.entry.file.name + '：' + f.reason; }).join('\\n')
              );
              return;
            }
            showStatus('ok', '🎉 批量上传全部完成！自动上架 ' + publishedCount + ' 份' + (pendingCount ? '，进入待复核 ' + pendingCount + ' 份' : '') + '。');
          }

          docFiles = [];
          renderDocQueue();
          newImages.forEach(function (i) { URL.revokeObjectURL(i.previewUrl); });
          newImages = [];
          renderImageGrid();
          $('title').value = '';
          $('summary').value = '';
          $('resourceLink').value = '';
          $('extractCode').value = '';
        } catch (err) {
          showStatus('err', err && err.message ? err.message : '提交失败，请稍后重试');
        } finally {
          progressWrap.classList.remove('show');
          progressBar.style.width = '0%';
          submitBtn.disabled = false;
          submitBtn.textContent = editingRecord ? '保存修改' : (kind === 'request' ? '提交求资料需求' : '上传并自动初审');
        }
      };

      renderHistory();
    })();
  </script>
</body>
</html>`
}
