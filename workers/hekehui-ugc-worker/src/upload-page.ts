/**
 * 河科汇电脑端网页资料投稿门户（零外部依赖，直接由 ugc.luoyangcampus.cn 根路径 `/` 与 `/upload` 提供）
 * 同源调用 `/api/ugc/presign` -> `/api/ugc/upload` -> `/api/ugc/submit`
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
      max-width: 720px;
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
    .hero p { margin: 0; font-size: 13.5px; opacity: 0.9; }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 20px;
      padding: 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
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
      padding: 24px 18px;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.16s ease, background 0.16s ease;
    }
    .dropzone.drag {
      border-color: var(--brand);
      background: var(--brand-tint);
    }
    .dropzone b { display: block; font-size: 14.5px; color: var(--ink); margin-bottom: 4px; }
    .dropzone small { color: var(--muted); font-size: 12px; }
    .file-pill {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--brand-tint);
      color: var(--brand);
      font-size: 13px;
      font-weight: 600;
    }
    .file-pill.show { display: flex; }
    .file-pill button {
      border: 0;
      background: transparent;
      color: var(--err);
      font-weight: 700;
      cursor: pointer;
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
    }
    .notice.ok { display: block; background: var(--ok-tint); color: var(--ok); }
    .notice.err { display: block; background: var(--err-tint); color: var(--err); }
    .foot { text-align: center; font-size: 12px; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <h1>河科汇 · 电脑端复习资料投稿</h1>
      <p>直接拖拽电脑里的 PDF / DOCX / PPTX / ZIP（≤ 25MB）上传，AI 自动初审通过后 30 秒内全员在科小喵「资料」页可见。</p>
    </div>

    <form id="ugcForm" class="card" novalidate>
      <div class="seg" role="tablist">
        <button type="button" id="tabSubmit" class="on">上传复习资料</button>
        <button type="button" id="tabRequest">缺课求资料</button>
      </div>

      <div class="grid2">
        <label class="field">
          <span>课程名称 *</span>
          <input id="course" required placeholder="如：高等数学A(1)、工程力学、大学物理" maxlength="80" />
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
          <button type="button" class="chip" data-val="习题解答">习题解答</button>
          <button type="button" class="chip" data-val="课程课件">课程课件</button>
        </div>
      </div>

      <label class="field">
        <span>资料标题（留空则自动生成）</span>
        <input id="title" placeholder="如：高数上期末公式速记 + 近五年真题解析" maxlength="120" />
      </label>

      <div id="uploadBlock" style="display:flex;flex-direction:column;gap:12px">
        <div id="dropzone" class="dropzone" tabindex="0">
          <b>点击选择或将文件拖拽到这里</b>
          <small>支持 PDF / DOCX / PPTX / ZIP，单文件最大 25MB（自动校验文件格式，直传自动初审上架）</small>
          <input id="fileInput" type="file" accept=".pdf,.docx,.pptx,.zip" hidden />
        </div>
        <div id="filePill" class="file-pill">
          <span id="fileMeta"></span>
          <button type="button" id="clearFile">移除</button>
        </div>
        <div id="progressWrap" class="progress-wrap"><div id="progressBar" class="progress-bar"></div></div>

        <div class="grid2">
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
          <input id="trustCode" placeholder="有口令可直通免审秒上架；留空则走 AI 自动初审" maxlength="64" />
        </label>
      </div>

      <div class="grid2">
        <label class="field">
          <span>贡献者署名昵称（可选）</span>
          <input id="contributor" placeholder="收录后展示于资料卡片，留空显示热心同学" maxlength="32" />
        </label>
        <label class="field">
          <span>课程别名（可选，逗号分隔）</span>
          <input id="aliases" placeholder="如：高数, 高数上" maxlength="120" />
        </label>
      </div>

      <label class="field">
        <span>资料简介 / 备注（可选）</span>
        <textarea id="summary" rows="2" placeholder="可注明适用专业、任课老师或包含的重点章节" maxlength="400"></textarea>
      </label>

      <label class="agree">
        <input id="agree" type="checkbox" checked />
        <span>我确认内容为本人整理笔记或合规学习资料，不含整本侵权教材扫描件、考试泄题、广告引流或涉密信息。</span>
      </label>

      <div id="statusBox" class="notice"></div>

      <button id="submitBtn" type="submit" class="submit-btn">上传并自动初审</button>
    </form>

    <div class="foot">河科汇 × 科小喵 · 与移动端资料库实时互通，所有投稿均经文件头校验与安全审核</div>
  </div>

  <script>
    (function () {
      var kind = 'submit';
      var materialType = '期末复习';
      var selectedFile = null;
      var MAX_BYTES = 25 * 1024 * 1024;
      var ALLOWED = ['pdf', 'docx', 'pptx', 'zip'];

      var $ = function (id) { return document.getElementById(id); };
      var tabSubmit = $('tabSubmit');
      var tabRequest = $('tabRequest');
      var uploadBlock = $('uploadBlock');
      var dropzone = $('dropzone');
      var fileInput = $('fileInput');
      var filePill = $('filePill');
      var fileMeta = $('fileMeta');
      var progressWrap = $('progressWrap');
      var progressBar = $('progressBar');
      var statusBox = $('statusBox');
      var submitBtn = $('submitBtn');

      function showStatus(type, msg) {
        statusBox.className = 'notice ' + type;
        statusBox.textContent = msg;
      }
      function clearStatus() {
        statusBox.className = 'notice';
        statusBox.textContent = '';
      }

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
        materialType = btn.getAttribute('data-val') || '期末复习';
        document.querySelectorAll('#typeChips .chip').forEach(function (el) {
          el.classList.toggle('on', el === btn);
        });
      };

      function pickFile(f) {
        if (!f) return;
        var ext = (f.name.split('.').pop() || '').toLowerCase();
        if (ALLOWED.indexOf(ext) === -1) {
          showStatus('err', '仅支持 PDF / DOCX / PPTX / ZIP 格式文件');
          return;
        }
        if (f.size <= 0 || f.size > MAX_BYTES) {
          showStatus('err', '单文件大小必须在 1B ~ 25MB 之间');
          return;
        }
        selectedFile = f;
        fileMeta.textContent = f.name + ' (' + (f.size / 1024 / 1024).toFixed(2) + ' MB)';
        filePill.classList.add('show');
        clearStatus();
      }

      dropzone.onclick = function () { fileInput.click(); };
      fileInput.onchange = function () { pickFile(fileInput.files && fileInput.files[0]); };
      dropzone.ondragover = function (e) { e.preventDefault(); dropzone.classList.add('drag'); };
      dropzone.ondragleave = function () { dropzone.classList.remove('drag'); };
      dropzone.ondrop = function (e) {
        e.preventDefault();
        dropzone.classList.remove('drag');
        pickFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
      };
      $('clearFile').onclick = function () {
        selectedFile = null;
        fileInput.value = '';
        filePill.classList.remove('show');
      };

      function uploadWithProgress(url, file) {
        return new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          xhr.open('PUT', url, true);
          xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
          xhr.upload.onprogress = function (e) {
            if (e.lengthComputable) {
              var pct = Math.round((e.loaded / e.total) * 100);
              progressBar.style.width = pct + '%';
            }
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

      $('ugcForm').onsubmit = async function (e) {
        e.preventDefault();
        clearStatus();
        var course = $('course').value.trim();
        if (!course) { showStatus('err', '请填写课程名称'); return; }
        if (!$('agree').checked) { showStatus('err', '请先勾选合规声明'); return; }
        var resourceLink = $('resourceLink').value.trim();
        if (kind === 'submit' && !selectedFile && !resourceLink) {
          showStatus('err', '请至少选择一个本地文件，或填写网盘分享链接');
          return;
        }

        submitBtn.disabled = true;
        try {
          var pendingObjectKey;
          var fileName;
          var fileType;
          var fileSizeBytes;

          if (kind === 'submit' && selectedFile) {
            progressWrap.classList.add('show');
            progressBar.style.width = '6%';
            submitBtn.textContent = '正在申请上传凭证…';
            var presignRes = await fetch('/api/ugc/presign', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fileName: selectedFile.name,
                fileSizeBytes: selectedFile.size,
                trustCode: $('trustCode').value.trim() || undefined
              })
            });
            var presign = await presignRes.json().catch(function () { return {}; });
            if (!presignRes.ok) throw new Error(presign.error || '申请上传凭证失败');

            submitBtn.textContent = '正在上传文件…';
            await uploadWithProgress(presign.uploadUrl, selectedFile);
            pendingObjectKey = presign.objectKey;
            fileName = selectedFile.name;
            fileType = (selectedFile.name.split('.').pop() || '').toLowerCase();
            fileSizeBytes = selectedFile.size;
          }

          submitBtn.textContent = kind === 'request' ? '正在登记求资料…' : '正在提交初审…';
          var aliases = $('aliases').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
          var submitRes = await fetch('/api/ugc/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: kind,
              course: course,
              discipline: $('discipline').value,
              materialType: materialType,
              title: $('title').value.trim(),
              summary: $('summary').value.trim(),
              contributor: $('contributor').value.trim(),
              aliases: aliases,
              trustCode: $('trustCode').value.trim(),
              resourceLink: resourceLink || undefined,
              extractCode: $('extractCode').value.trim() || undefined,
              pendingObjectKey: pendingObjectKey,
              fileName: fileName,
              fileType: fileType,
              fileSizeBytes: fileSizeBytes
            })
          });
          var result = await submitRes.json().catch(function () { return {}; });
          if (!submitRes.ok) throw new Error(result.error || ('提交失败 HTTP ' + submitRes.status));

          if (result.status === 'published') {
            showStatus('ok', '🎉 投稿已通过审核并自动上架！30 秒内全员在科小喵「资料」页可见（编号：' + result.submissionId + '）。');
          } else if (kind === 'request') {
            showStatus('ok', '✓ 求资料需求已登记（编号：' + result.submissionId + '），有同学补充后会同步上架。');
          } else {
            showStatus('ok', '✓ 投稿已收到并进入人工复核队列（编号：' + result.submissionId + '）：' + (result.reason || '等待审核'));
          }
          selectedFile = null;
          fileInput.value = '';
          filePill.classList.remove('show');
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
          submitBtn.textContent = kind === 'request' ? '提交求资料需求' : '上传并自动初审';
        }
      };
    })();
  </script>
</body>
</html>`
}
