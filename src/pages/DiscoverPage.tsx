import { useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  Calculator,
  ChevronRight,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { InsetGroupedList, InsetGroupedRow } from '../components/hig/InsetGroupedList';
import { SegmentedControl } from '../components/hig/SegmentedControl';
import { mapScoreToPoint } from '../store/useGpaStore';
import type { AiCategory, AiNewsItem, JobItem, JobTier } from '../types/catalog';
import type { GpaCourse, GpaScale } from '../types/settings';

type DiscoverModule = 'jobs' | 'ai' | 'gpa';

interface DiscoverPageProps {
  initialModule?: DiscoverModule;
  jobs: JobItem[];
  aiNews: AiNewsItem[];
  isFavorited: (id: string) => boolean;
  onToggleFavorite: (id: string, type: 'job' | 'ai') => void;
  onOpenJob: (job: JobItem) => void;
  onOpenJobLicense: (job: JobItem) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
  gpaState: {
    courses: GpaCourse[];
    scale: GpaScale;
    summary: {
      totalCredits: number;
      gpa: number;
      avgScore: number;
      courseCount: number;
    };
    setScale: (scale: GpaScale) => void;
    addCourse: (course: Omit<GpaCourse, 'id'>) => void;
    updateCourse: (id: string, patch: Partial<Omit<GpaCourse, 'id'>>) => void;
    removeCourse: (id: string) => void;
    resetSampleCourses: () => void;
    clearAllCourses: () => void;
  };
}

const MODULE_OPTIONS: readonly { value: DiscoverModule; label: string }[] = [
  { value: 'jobs', label: '兼职专区' },
  { value: 'ai', label: 'AI 前沿' },
  { value: 'gpa', label: 'GPA 计算' },
];

const TIER_FILTERS: readonly { key: 'ALL' | JobTier; label: string }[] = [
  { key: 'ALL', label: '全部评级' },
  { key: 'A', label: 'A 级严选' },
  { key: 'B', label: 'B 级认证' },
  { key: 'C', label: 'C 级临聘' },
];

const AI_CATEGORIES: readonly AiCategory[] = ['全部', '模型动态', '科研效率', '编程工具', '校园实践'];

const TIER_BADGE_STYLE: Record<JobTier, { bg: string; text: string }> = {
  A: { bg: 'rgba(36, 138, 109, 0.14)', text: '#248A6D' },
  B: { bg: 'rgba(0, 122, 255, 0.14)', text: '#007AFF' },
  C: { bg: 'rgba(217, 119, 6, 0.14)', text: '#D97706' },
};

export const DiscoverPage: FC<DiscoverPageProps> = ({
  initialModule = 'jobs',
  jobs,
  aiNews,
  isFavorited,
  onToggleFavorite,
  onOpenJob,
  onOpenJobLicense,
  onOpenAiNews,
  gpaState,
}) => {
  const [moduleTab, setModuleTab] = useState<DiscoverModule>(initialModule);

  // 兼职筛选
  const [tierFilter, setTierFilter] = useState<'ALL' | JobTier>('ALL');
  const [vacationOnly, setVacationOnly] = useState(false);

  // AI 前沿分类
  const [aiCategory, setAiCategory] = useState<AiCategory>('全部');

  // GPA 新增课程表单
  const [newName, setNewName] = useState('');
  const [newCredits, setNewCredits] = useState('3');
  const [newScore, setNewScore] = useState('85');

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (tierFilter !== 'ALL' && job.tier !== tierFilter) return false;
      if (vacationOnly && !job.isVacationSpecial) return false;
      return true;
    });
  }, [jobs, tierFilter, vacationOnly]);

  const filteredAi = useMemo(() => {
    if (aiCategory === '全部') return aiNews;
    return aiNews.filter((item) => item.category === aiCategory);
  }, [aiNews, aiCategory]);

  const handleAddCourse = () => {
    const credits = Number.parseFloat(newCredits);
    const score = Number.parseFloat(newScore);
    if (!newName.trim() || !Number.isFinite(credits) || credits <= 0 || !Number.isFinite(score)) {
      return;
    }
    gpaState.addCourse({
      name: newName.trim(),
      credits: Math.min(20, Math.max(0.5, credits)),
      score: Math.min(100, Math.max(0, score)),
    });
    setNewName('');
  };

  return (
    <div className="space-y-4 pb-28 md:pb-12">
      <header
        className="hig-glass sticky top-0 z-30 border-b-[0.5px] safe-top-pad px-4 pb-3 md:static md:rounded-[18px] md:border md:bg-transparent md:pt-4 md:backdrop-blur-none"
        style={{ borderColor: 'var(--hig-separator)' }}
      >
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <h1 className="text-[22px] font-bold tracking-tight">发现</h1>
          <div className="md:w-80">
            <SegmentedControl
              options={MODULE_OPTIONS}
              value={moduleTab}
              onChange={setModuleTab}
            />
          </div>
        </div>
      </header>

      {/* 模块一：兼职专区 */}
      {moduleTab === 'jobs' && (
        <div className="space-y-4">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4">
            {TIER_FILTERS.map((t) => {
              const active = tierFilter === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTierFilter(t.key)}
                  className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                    color: active ? 'var(--hig-accent-contrast)' : 'var(--hig-text-secondary)',
                  }}
                >
                  {t.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setVacationOnly((v) => !v)}
              className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
              style={{
                backgroundColor: vacationOnly ? '#C83E37' : 'var(--hig-fill-pill)',
                color: vacationOnly ? '#FFFFFF' : 'var(--hig-text-secondary)',
              }}
            >
              寒暑假专项
            </button>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="px-4 py-12 text-center text-[13.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
              当前筛选条件下暂无兼职岗位。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 md:px-0">
              {filteredJobs.map((job) => {
                const fav = isFavorited(job.id);
                const badgeStyle = TIER_BADGE_STYLE[job.tier];
                return (
                  <div
                    key={job.id}
                    className="overflow-hidden rounded-[16px] p-4 transition-transform active:scale-[0.99]"
                    style={{
                      backgroundColor: 'var(--hig-bg-card)',
                      boxShadow: 'var(--hig-shadow-card)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenJob(job)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                            style={{ backgroundColor: badgeStyle.bg, color: badgeStyle.text }}
                          >
                            {job.tier} 级认证
                          </span>
                          {job.isVacationSpecial && (
                            <span
                              className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'rgba(200, 62, 55, 0.12)',
                                color: '#C83E37',
                              }}
                            >
                              寒暑假专项
                            </span>
                          )}
                          <span className="text-[11.5px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                            {job.settlement}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-[16px] font-semibold leading-snug">
                          {job.title}
                        </h3>
                        <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                          {job.company} · {job.location}
                        </p>
                      </button>

                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span
                          className="tabular-nums text-[15px] font-bold"
                          style={{ color: 'var(--hig-accent)' }}
                        >
                          {job.salaryText}
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(job.id, 'job')}
                          className="p-1"
                          style={{ color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)' }}
                          aria-label={fav ? '取消收藏' : '收藏兼职'}
                        >
                          <Star className="h-4 w-4" fill={fav ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>

                    <p
                      onClick={() => onOpenJob(job)}
                      className="mt-2.5 text-[13px] leading-relaxed line-clamp-2 cursor-pointer"
                      style={{ color: 'var(--hig-text-secondary)' }}
                    >
                      {job.summary}
                    </p>

                    <div
                      className="mt-3 flex items-center justify-between border-t-[0.5px] pt-2.5"
                      style={{ borderColor: 'var(--hig-separator)' }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenJobLicense(job)}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        查看营业执照 / 资质核验原图
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenJob(job)}
                        className="inline-flex items-center gap-0.5 text-[12.5px] font-medium"
                        style={{ color: 'var(--hig-accent)' }}
                      >
                        详情 <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 模块二：AI 前沿 */}
      {moduleTab === 'ai' && (
        <div className="space-y-4">
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
            {AI_CATEGORIES.map((cat) => {
              const active = aiCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAiCategory(cat)}
                  className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                    color: active ? 'var(--hig-accent-contrast)' : 'var(--hig-text-secondary)',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <InsetGroupedList header={`AI 前沿资讯（${filteredAi.length}）`}>
            {filteredAi.map((item, idx) => {
              const fav = isFavorited(item.id);
              return (
                <InsetGroupedRow
                  key={item.id}
                  showDivider={idx < filteredAi.length - 1}
                  icon={
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: '#8944AB' }}
                    >
                      <Sparkles className="h-4 w-4" />
                    </div>
                  }
                  title={item.title}
                  subtitle={
                    <div className="space-y-1">
                      <p className="line-clamp-2">{item.summary}</p>
                      <div className="tabular-nums text-[11.5px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                        {item.category} · {item.sourceName} · {item.publishedAt}
                      </div>
                    </div>
                  }
                  trailing={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(item.id, 'ai');
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full"
                      style={{ color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)' }}
                      aria-label={fav ? '取消收藏' : '收藏资讯'}
                    >
                      <Star className="h-[18px] w-[18px]" fill={fav ? 'currentColor' : 'none'} />
                    </button>
                  }
                  onClick={() => onOpenAiNews(item)}
                />
              );
            })}
          </InsetGroupedList>
        </div>
      )}

      {/* 模块三：GPA 计算器 */}
      {moduleTab === 'gpa' && (
        <div className="space-y-4">
          {/* 绩点汇总卡片 */}
          <div className="px-4">
            <div
              className="rounded-[18px] p-4"
              style={{
                backgroundColor: 'var(--hig-bg-card)',
                boxShadow: 'var(--hig-shadow-card)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4" style={{ color: 'var(--hig-accent)' }} />
                  <span className="text-[14px] font-semibold">绩点总览</span>
                </div>
                <div className="w-44">
                  <SegmentedControl<GpaScale>
                    options={[
                      { value: '5.0', label: '5.0 制（河科大）' },
                      { value: '4.0', label: '4.0 制' },
                    ]}
                    value={gpaState.scale}
                    onChange={gpaState.setScale}
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
                  <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    加权平均 GPA
                  </div>
                  <div
                    className="tabular-nums mt-1 text-[22px] font-bold"
                    style={{ color: 'var(--hig-accent)' }}
                  >
                    {gpaState.summary.gpa.toFixed(3)}
                  </div>
                </div>
                <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
                  <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    修读总学分
                  </div>
                  <div className="tabular-nums mt-1 text-[22px] font-bold">
                    {gpaState.summary.totalCredits.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
                  <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    加权平均分
                  </div>
                  <div className="tabular-nums mt-1 text-[22px] font-bold">
                    {gpaState.summary.avgScore.toFixed(1)}
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[11.5px] leading-relaxed" style={{ color: 'var(--hig-text-tertiary)' }}>
                {gpaState.scale === '5.0'
                  ? '河科大 5.0 制换算规则：百分制 ≥ 60 分按 (分数 - 50) / 10 计算（100 分=5.0，90 分=4.0，60 分=1.0），不及格计 0。'
                  : '标准 4.0 制分段映射：90+=4.0、85–89=3.7、82–84=3.3、78–81=3.0、75–77=2.7、72–74=2.3、68–71=2.0、64–67=1.5、60–63=1.0。'}
              </p>
            </div>
          </div>

          {/* 新增课程 */}
          <InsetGroupedList header="添加课程成绩">
            <div className="space-y-3 p-4">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="课程名称（例如：高等数学 B）"
                className="w-full rounded-xl px-3 py-2.5 text-[14px] outline-none"
                style={{
                  backgroundColor: 'var(--hig-fill-pill)',
                  color: 'var(--hig-text-primary)',
                }}
              />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    学分
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="20"
                    value={newCredits}
                    onChange={(e) => setNewCredits(e.target.value)}
                    className="tabular-nums w-full rounded-xl px-3 py-2 text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--hig-fill-pill)',
                      color: 'var(--hig-text-primary)',
                    }}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    百分制成绩
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newScore}
                    onChange={(e) => setNewScore(e.target.value)}
                    className="tabular-nums w-full rounded-xl px-3 py-2 text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--hig-fill-pill)',
                      color: 'var(--hig-text-primary)',
                    }}
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={handleAddCourse}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[14px] font-semibold transition-opacity active:opacity-80"
                style={{
                  backgroundColor: 'var(--hig-accent)',
                  color: 'var(--hig-accent-contrast)',
                }}
              >
                <Plus className="h-4 w-4" /> 加入本地成绩单
              </button>
            </div>
          </InsetGroupedList>

          {/* 课程列表 */}
          <InsetGroupedList
            header={`已录入课程（${gpaState.courses.length}）`}
            footer="所有课程成绩均自动保存在本地设备，不上传任何服务器。"
          >
            {gpaState.courses.length === 0 ? (
              <div className="p-6 text-center text-[13px]" style={{ color: 'var(--hig-text-secondary)' }}>
                暂无课程，请上方添加或点击恢复示例。
              </div>
            ) : (
              gpaState.courses.map((course, idx) => {
                const gp = mapScoreToPoint(course.score, gpaState.scale);
                return (
                  <div key={course.id}>
                    <div className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14.5px] font-medium">{course.name}</div>
                        <div className="tabular-nums mt-0.5 text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
                          学分 {course.credits} · 绩点{' '}
                          <span className="font-semibold" style={{ color: 'var(--hig-accent)' }}>
                            {gp.toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={course.score}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            gpaState.updateCourse(course.id, {
                              score: Math.min(100, Math.max(0, v)),
                            });
                          }
                        }}
                        aria-label={`${course.name} 分数`}
                        className="tabular-nums w-16 rounded-lg px-2 py-1 text-center text-[14px] font-semibold outline-none"
                        style={{
                          backgroundColor: 'var(--hig-fill-pill)',
                          color: 'var(--hig-text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => gpaState.removeCourse(course.id)}
                        className="p-1.5 text-red-500 active:opacity-60"
                        aria-label={`删除 ${course.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {idx < gpaState.courses.length - 1 && (
                      <div className="ml-4 h-[0.5px]" style={{ backgroundColor: 'var(--hig-separator)' }} />
                    )}
                  </div>
                );
              })
            )}
          </InsetGroupedList>

          <div className="flex items-center justify-center gap-3 px-4">
            <button
              type="button"
              onClick={gpaState.resetSampleCourses}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium"
              style={{
                backgroundColor: 'var(--hig-fill-pill)',
                color: 'var(--hig-text-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" /> 恢复示例课程
            </button>
            {gpaState.courses.length > 0 && (
              <button
                type="button"
                onClick={gpaState.clearAllCourses}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium text-red-500"
                style={{ backgroundColor: 'var(--hig-fill-pill)' }}
              >
                <Trash2 className="h-3.5 w-3.5" /> 清空课程
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
