export const STUDY_DISCIPLINES = [
  '高等数学与理化',
  '计算机与软件',
  '机械与车辆',
  '电子与电气',
  '外语与四六级',
  '思政与人文通识',
  '经管与法学',
  '医学与农林',
  '考研与学科竞赛',
] as const;

export type StudyDiscipline = (typeof STUDY_DISCIPLINES)[number];

export type FeedItemType = 'announcement' | 'resource' | 'job' | 'ai';

export interface FeaturedItem {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  targetType: FeedItemType;
  targetId: string;
  accentHint?: 'blue' | 'vermilion' | 'celadon' | 'amber' | 'violet';
  publishedAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  department: string;
  category: '教务通知' | '校园公告' | '竞赛通知' | '评奖评优' | '校历安排' | '讲座活动';
  summary: string;
  content: string;
  pinned: boolean;
  publishedAt: string;
  sourceUrl?: string;
}

export type ResourceFileType = 'pdf' | 'docx' | 'pptx' | 'zip';
export type ResourceSourceType = 'official' | 'ugc' | 'curated';

export interface ResourceItem {
  id: string;
  title: string;
  discipline: StudyDiscipline;
  course: string;
  courseCode?: string;
  aliases?: string[];
  examRelevant?: boolean;
  materialType: string;
  fileType: ResourceFileType;
  fileSizeBytes: number;
  year: string;
  summary: string;
  r2Url: string;
  contributor?: string;
  sourceType?: ResourceSourceType;
  publishedAt: string;
}

export type JobTier = 'A' | 'B' | 'C';

export interface JobItem {
  id: string;
  title: string;
  company: string;
  tier: JobTier;
  isVacationSpecial: boolean;
  salaryText: string;
  settlement: string;
  location: string;
  workTime: string;
  summary: string;
  requirements: string;
  contact: string;
  licenseImageUrl: string;
  auditNote: string;
  publishedAt: string;
}

export type AiCategory = '全部' | '模型动态' | '科研效率' | '编程工具' | '校园实践';

export interface AiNewsItem {
  id: string;
  title: string;
  category: Exclude<AiCategory, '全部'>;
  summary: string;
  keyPoints: string[];
  content: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
}

export interface CampusCatalog {
  schemaVersion: number;
  updatedAt: string;
  featured: FeaturedItem[];
  announcements: AnnouncementItem[];
  resources: ResourceItem[];
  jobs: JobItem[];
  aiNews: AiNewsItem[];
}

export interface UnifiedFeedEntry {
  id: string;
  type: FeedItemType;
  title: string;
  summary: string;
  badge: string;
  publishedAt: string;
  raw: AnnouncementItem | ResourceItem | JobItem | AiNewsItem;
}
