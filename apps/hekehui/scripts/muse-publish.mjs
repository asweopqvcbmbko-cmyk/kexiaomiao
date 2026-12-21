/**
 * Muse 知识自动发布工具（适配「河科汇」纯本地离线无后端架构）
 *
 * 用法示例：
 *   1) 发布 AI 知识：
 *      node scripts/muse-publish.mjs ai --title "标题" --category "科研效率" --summary "摘要" --points "要点1|要点2" --content "正文" --source "Muse AI" --url "https://..." --push
 *
 *   2) 发布学习资料（支持 --file 自动上传至 R2 uploads/ 或直接传 --r2-url）：
 *      node scripts/muse-publish.mjs resource --title "标题" --discipline "计算机与软件" --course "数据结构" --material-type "期末复习" --file "./notes.pdf" --summary "简介" --push
 *
 *   3) 通过 JSON 文件批量/单条写入（供 Muse Agent 程序化调用）：
 *      node scripts/muse-publish.mjs json ./payload.json --push
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CATALOG_PATH = path.resolve(process.cwd(), 'data', 'catalog.json');
const VALIDATE_SCRIPT = path.resolve(process.cwd(), 'scripts', 'validate-catalog.mjs');

const AI_CATEGORIES = new Set(['模型动态', '科研效率', '编程工具', '校园实践']);
const SOURCE_TYPES = new Set(['official', 'ugc', 'curated']);
const ALLOWED_FILE_TYPES = new Set(['pdf', 'docx', 'pptx', 'zip']);
const DISCIPLINES = new Set([
  '高等数学与理化',
  '计算机与软件',
  '机械与车辆',
  '电子与电气',
  '外语与四六级',
  '思政与人文通识',
  '经管与法学',
  '医学与农林',
  '考研与学科竞赛',
]);

function todayDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = args[i + 1];
    if (!next || next.startsWith('--')) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return flags;
}

function inferFileType(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase().replace(/^\./, '');
  return ALLOWED_FILE_TYPES.has(ext) ? ext : 'pdf';
}

function parseAliases(raw) {
  if (!raw) return undefined;
  const list = (Array.isArray(raw) ? raw : String(raw).split(/[|,，、\n]/))
    .map((s) => String(s).trim())
    .filter(Boolean);
  return list.length ? [...new Set(list)] : undefined;
}

function parseBooleanFlag(raw) {
  if (raw === undefined) return undefined;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return undefined;
}

function uploadFileToR2IfNeeded(localFilePath) {
  const endpoint = process.env.R2_ENDPOINT;
  const bucket = process.env.R2_BUCKET || 'haust';
  const fileName = path.basename(localFilePath);

  if (!fs.existsSync(localFilePath)) {
    throw new Error(`找不到本地文件: ${localFilePath}`);
  }

  // 复制一份到 r2-assets/uploads/
  const destDir = path.resolve(process.cwd(), 'r2-assets', 'uploads');
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(localFilePath, path.join(destDir, fileName));

  if (endpoint && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    console.log(`☁️ 正在上传 ${fileName} 到 R2...`);
    execFileSync(
      'aws',
      [
        's3',
        'cp',
        localFilePath,
        `s3://${bucket}/uploads/${fileName}`,
        '--endpoint-url',
        endpoint,
        '--cache-control',
        'public, max-age=31536000, immutable',
      ],
      { stdio: 'inherit' },
    );
  } else {
    console.warn(`⚠️ 未检测到 R2 环境变量，已将 ${fileName} 暂存至 r2-assets/uploads/，请记得上传至 R2。`);
  }

  return {
    r2Url: `https://files.luoyangcampus.cn/uploads/${fileName}`,
    fileSizeBytes: fs.statSync(localFilePath).size,
    fileType: inferFileType(fileName),
  };
}

function run() {
  const [, , mode, ...rest] = process.argv;
  if (!mode || !['ai', 'resource', 'json', 'approve'].includes(mode)) {
    console.error('用法: node scripts/muse-publish.mjs <ai|resource|json|approve> [参数...] [--push]');
    process.exit(1);
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const flags = parseFlags(rest);
  const nowDate = todayDate();

  if (mode === 'ai') {
    const category = AI_CATEGORIES.has(flags.category) ? flags.category : '科研效率';
    if (!flags.title || !flags.summary || !flags.content) {
      throw new Error('发布 AI 知识必须提供 --title、--summary 与 --content');
    }
    const entry = {
      id: flags.id || `ai-${nowDate.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex')}`,
      title: String(flags.title),
      category,
      summary: String(flags.summary),
      keyPoints: String(flags.points || flags.summary)
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean),
      content: String(flags.content).replace(/\\n/g, '\n'),
      sourceName: String(flags.source || 'Muse AI'),
      sourceUrl: String(flags.url || 'https://github.com/yanm50408-ctrl/haust-campus-hub'),
      publishedAt: String(flags.date || nowDate),
    };
    catalog.aiNews = [entry, ...catalog.aiNews.filter((x) => x.id !== entry.id)];
    console.log(`✨ 已写入 AI 知识: [${entry.id}] ${entry.title}`);
  } else if (mode === 'resource') {
    if (!flags.title || !flags.course || !DISCIPLINES.has(flags.discipline)) {
      throw new Error('发布学习资料必须提供 --title、--course 与合法的 --discipline');
    }
    let r2Url = flags['r2-url'];
    let fileSizeBytes = Number(flags.size || 0);
    let fileType = ALLOWED_FILE_TYPES.has(String(flags['file-type'] || '').toLowerCase())
      ? String(flags['file-type']).toLowerCase()
      : 'pdf';

    if (flags.file) {
      const uploaded = uploadFileToR2IfNeeded(String(flags.file));
      r2Url = uploaded.r2Url;
      fileSizeBytes = uploaded.fileSizeBytes;
      fileType = uploaded.fileType;
    }

    if (!r2Url || !fileSizeBytes) {
      throw new Error('必须提供 --file，或同时提供 --r2-url 与 --size');
    }

    const materialType = String(flags['material-type'] || '期末复习');
    const aliases = parseAliases(flags.aliases);
    const examRelevant = parseBooleanFlag(flags['exam-relevant']);
    const sourceType = SOURCE_TYPES.has(flags['source-type']) ? String(flags['source-type']) : 'official';
    const contributor = flags.contributor ? String(flags.contributor).trim() : undefined;
    const courseCode = flags['course-code'] ? String(flags['course-code']).trim() : undefined;

    const entry = {
      id: flags.id || `res-${nowDate.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex')}`,
      title: String(flags.title),
      discipline: String(flags.discipline),
      course: String(flags.course),
      ...(courseCode ? { courseCode } : {}),
      ...(aliases ? { aliases } : {}),
      ...(examRelevant !== undefined
        ? { examRelevant }
        : /期末|真题|重点/.test(materialType)
          ? { examRelevant: true }
          : {}),
      materialType,
      fileType,
      fileSizeBytes,
      year: String(flags.year || nowDate.slice(0, 4)),
      summary: String(flags.summary || flags.title),
      r2Url: String(r2Url),
      ...(contributor ? { contributor } : {}),
      sourceType,
      publishedAt: String(flags.date || nowDate),
    };
    catalog.resources = [entry, ...catalog.resources.filter((x) => x.id !== entry.id)];
    console.log(`📚 已写入学习资料: [${entry.id}] ${entry.title}`);
  } else if (mode === 'approve') {
    const target = rest.find((a) => !a.startsWith('--'));
    if (!target) {
      throw new Error('用法: node scripts/muse-publish.mjs approve <submission.json> --file <localFile> [--push]');
    }
    const raw = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : target;
    const sub = JSON.parse(raw);
    const discipline = DISCIPLINES.has(sub.discipline) ? sub.discipline : String(flags.discipline || '');
    if (!sub.title || !sub.course || !DISCIPLINES.has(discipline)) {
      throw new Error('投稿 JSON 缺少 title / course 或合法的 discipline（可用 --discipline 覆盖）');
    }
    let r2Url = flags['r2-url'] || sub.r2Url;
    let fileSizeBytes = Number(flags.size || sub.fileSizeBytes || 0);
    let fileType = ALLOWED_FILE_TYPES.has(String(flags['file-type'] || sub.fileType || '').toLowerCase())
      ? String(flags['file-type'] || sub.fileType).toLowerCase()
      : 'pdf';

    if (flags.file) {
      const uploaded = uploadFileToR2IfNeeded(String(flags.file));
      r2Url = uploaded.r2Url;
      fileSizeBytes = uploaded.fileSizeBytes;
      fileType = uploaded.fileType;
    }

    if (!r2Url || !String(r2Url).startsWith('https://files.luoyangcampus.cn/uploads/') || !fileSizeBytes) {
      throw new Error('审核入库必须先将文件落入正式 uploads/：请提供 --file，或提供正式 --r2-url 与 --size');
    }

    const materialType = String(flags['material-type'] || sub.materialType || '期末复习');
    const aliases = parseAliases(flags.aliases || sub.aliases);
    const courseCode = String(flags['course-code'] || sub.courseCode || '').trim() || undefined;
    const contributor = String(flags.contributor || sub.contributor || '').trim() || undefined;
    const examRelevant =
      parseBooleanFlag(flags['exam-relevant'] !== undefined ? flags['exam-relevant'] : sub.examRelevant) ??
      /期末|真题|重点/.test(materialType);

    const entry = {
      id: flags.id || `res-ugc-${nowDate.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex')}`,
      title: String(flags.title || sub.title).trim(),
      discipline,
      course: String(flags.course || sub.course).trim(),
      ...(courseCode ? { courseCode } : {}),
      ...(aliases ? { aliases } : {}),
      examRelevant,
      materialType,
      fileType,
      fileSizeBytes,
      year: String(flags.year || sub.termYear || sub.year || nowDate.slice(0, 4)).slice(0, 20),
      summary: String(flags.summary || sub.summary || sub.title).trim(),
      r2Url: String(r2Url),
      ...(contributor ? { contributor } : {}),
      sourceType: 'ugc',
      publishedAt: String(flags.date || nowDate),
    };
    catalog.resources = [entry, ...catalog.resources.filter((x) => x.id !== entry.id)];
    console.log(`✅ 审核通过并入库 UGC 资料: [${entry.id}] ${entry.title}${contributor ? `（贡献者：${contributor}）` : ''}`);
  } else if (mode === 'json') {
    const target = rest.find((a) => !a.startsWith('--'));
    if (!target) throw new Error('请提供 JSON 文件路径或 JSON 字符串');
    const raw = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : target;
    const payload = JSON.parse(raw);

    if (Array.isArray(payload.aiNews)) {
      const incomingIds = new Set(payload.aiNews.map((x) => x.id));
      catalog.aiNews = [...payload.aiNews, ...catalog.aiNews.filter((x) => !incomingIds.has(x.id))];
    }
    if (Array.isArray(payload.resources)) {
      const incomingIds = new Set(payload.resources.map((x) => x.id));
      catalog.resources = [
        ...payload.resources,
        ...catalog.resources.filter((x) => !incomingIds.has(x.id)),
      ];
    }
    console.log('✅ 已合并 JSON 知识条目');
  }

  catalog.updatedAt = new Date().toISOString();
  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

  execFileSync('node', [VALIDATE_SCRIPT], { stdio: 'inherit' });

  if (flags.push) {
    console.log('🚀 正在提交并推送至 GitHub（将自动触发 R2 同步）...');
    execFileSync('git', ['add', 'data/catalog.json'], { stdio: 'inherit' });
    execFileSync('git', ['commit', '-m', `chore(muse): update catalog (${nowDate})`], {
      stdio: 'inherit',
    });
    execFileSync('git', ['-c', 'http.sslBackend=openssl', 'push'], { stdio: 'inherit' });
    console.log('✅ 已推送！约 20 秒后所有客户端将收到更新。');
  }
}

run();
