import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_DISCIPLINES = new Set([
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

const ALLOWED_FILE_TYPES = new Set(['pdf', 'docx', 'pptx', 'zip', 'image']);
const ALLOWED_SOURCE_TYPES = new Set(['official', 'ugc', 'curated']);
const R2_PREFIX = 'https://files.luoyangcampus.cn/uploads/';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const catalogPath = path.resolve(process.cwd(), 'data', 'catalog.json');
if (!fs.existsSync(catalogPath)) {
  console.error('❌ data/catalog.json does not exist');
  process.exit(1);
}

let catalog;
try {
  catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
} catch (err) {
  console.error('❌ Invalid JSON in data/catalog.json:', err.message);
  process.exit(1);
}

const errors = [];
const seenIds = new Set();

function checkUniqueId(id, label) {
  if (!id || typeof id !== 'string') {
    errors.push(`${label}: missing string id`);
    return;
  }
  if (seenIds.has(id)) {
    errors.push(`${label}: duplicate id "${id}"`);
  }
  seenIds.add(id);
}

if (typeof catalog.schemaVersion !== 'number') {
  errors.push('schemaVersion must be a number');
}
if (!catalog.updatedAt || Number.isNaN(Date.parse(catalog.updatedAt))) {
  errors.push('updatedAt must be a valid ISO timestamp');
}

for (const key of ['featured', 'announcements', 'resources', 'jobs', 'aiNews']) {
  if (!Array.isArray(catalog[key])) {
    errors.push(`"${key}" must be an array`);
  }
}

if (errors.length === 0) {
  for (const item of catalog.featured) {
    checkUniqueId(item.id, 'featured');
    if (!ISO_DATE_RE.test(item.publishedAt || '')) {
      errors.push(`featured[${item.id}]: invalid publishedAt`);
    }
  }

  for (const item of catalog.announcements) {
    checkUniqueId(item.id, 'announcements');
    if (!item.title || !item.department || !item.content) {
      errors.push(`announcements[${item.id}]: missing required fields`);
    }
    if (!ISO_DATE_RE.test(item.publishedAt || '')) {
      errors.push(`announcements[${item.id}]: invalid publishedAt`);
    }
  }

  for (const item of catalog.resources) {
    checkUniqueId(item.id, 'resources');
    if (!ALLOWED_DISCIPLINES.has(item.discipline)) {
      errors.push(`resources[${item.id}]: invalid discipline "${item.discipline}"`);
    }
    if (!ALLOWED_FILE_TYPES.has(item.fileType)) {
      errors.push(`resources[${item.id}]: fileType must be one of pdf, docx, pptx, zip, image`);
    }
    if (typeof item.fileSizeBytes !== 'number' || item.fileSizeBytes <= 0) {
      errors.push(`resources[${item.id}]: fileSizeBytes must be > 0`);
    }
    if (typeof item.r2Url !== 'string' || !item.r2Url.startsWith(R2_PREFIX)) {
      errors.push(`resources[${item.id}]: r2Url must start with ${R2_PREFIX} (never pending/)`);
    }
    if (!ISO_DATE_RE.test(item.publishedAt || '')) {
      errors.push(`resources[${item.id}]: invalid publishedAt`);
    }
    if (item.courseCode !== undefined && (typeof item.courseCode !== 'string' || !item.courseCode.trim())) {
      errors.push(`resources[${item.id}]: courseCode must be a non-empty string when provided`);
    }
    if (item.aliases !== undefined) {
      if (!Array.isArray(item.aliases) || item.aliases.some((a) => typeof a !== 'string' || !a.trim())) {
        errors.push(`resources[${item.id}]: aliases must be an array of non-empty strings`);
      }
    }
    if (item.examRelevant !== undefined && typeof item.examRelevant !== 'boolean') {
      errors.push(`resources[${item.id}]: examRelevant must be a boolean`);
    }
    if (item.contributor !== undefined && (typeof item.contributor !== 'string' || !item.contributor.trim())) {
      errors.push(`resources[${item.id}]: contributor must be a non-empty string when provided`);
    }
    if (item.sourceType !== undefined && !ALLOWED_SOURCE_TYPES.has(item.sourceType)) {
      errors.push(`resources[${item.id}]: sourceType must be one of official, ugc, curated`);
    }
    if (item.images !== undefined) {
      if (
        !Array.isArray(item.images) ||
        item.images.some((img) => !img || typeof img.url !== 'string' || !img.url.startsWith(R2_PREFIX))
      ) {
        errors.push(`resources[${item.id}]: images must be an array of objects with r2 url starting with ${R2_PREFIX}`);
      }
    }
  }

  for (const item of catalog.jobs) {
    checkUniqueId(item.id, 'jobs');
    if (!['A', 'B', 'C'].includes(item.tier)) {
      errors.push(`jobs[${item.id}]: tier must be A, B, or C`);
    }
    if (typeof item.isVacationSpecial !== 'boolean') {
      errors.push(`jobs[${item.id}]: isVacationSpecial must be boolean`);
    }
    if (typeof item.licenseImageUrl !== 'string' || !item.licenseImageUrl.startsWith(R2_PREFIX)) {
      errors.push(`jobs[${item.id}]: licenseImageUrl must start with ${R2_PREFIX}`);
    }
    if (!ISO_DATE_RE.test(item.publishedAt || '')) {
      errors.push(`jobs[${item.id}]: invalid publishedAt`);
    }
  }

  for (const item of catalog.aiNews) {
    checkUniqueId(item.id, 'aiNews');
    if (!item.title || !item.content || !Array.isArray(item.keyPoints)) {
      errors.push(`aiNews[${item.id}]: missing required fields`);
    }
    if (!ISO_DATE_RE.test(item.publishedAt || '')) {
      errors.push(`aiNews[${item.id}]: invalid publishedAt`);
    }
  }
}

if (errors.length > 0) {
  console.error('❌ Catalog validation failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(
  `✅ Catalog valid: ${catalog.featured.length} featured, ${catalog.announcements.length} announcements, ${catalog.resources.length} resources, ${catalog.jobs.length} jobs, ${catalog.aiNews.length} aiNews.`,
);
