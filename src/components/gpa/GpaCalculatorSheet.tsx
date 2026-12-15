import { useState } from 'react';
import type { FC } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { BottomSheet } from '../hig/BottomSheet';
import { SegmentedControl } from '../hig/SegmentedControl';
import { mapScoreToPoint } from '../../store/useGpaStore';
import type { GpaCourse, GpaScale } from '../../types/settings';

interface GpaCalculatorSheetProps {
  open: boolean;
  onClose: () => void;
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

export const GpaCalculatorSheet: FC<GpaCalculatorSheetProps> = ({
  open,
  onClose,
  gpaState,
}) => {
  const [newName, setNewName] = useState('');
  const [newCredits, setNewCredits] = useState('3');
  const [newScore, setNewScore] = useState('85');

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
    <BottomSheet
      open={open}
      onClose={onClose}
      title="GPA 绩点计算器"
      subtitle="支持河科大 5.0 制百分制映射与标准 4.0 制，数据保存在本机"
      maxHeightClass="max-h-[90vh]"
    >
      <div className="space-y-4">
        <SegmentedControl<GpaScale>
          options={[
            { value: '5.0', label: '5.0 制（河科大）' },
            { value: '4.0', label: '4.0 制' },
          ]}
          value={gpaState.scale}
          onChange={gpaState.setScale}
        />

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
            <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
              加权平均 GPA
            </div>
            <div
              className="tabular-nums mt-1 text-[20px] font-bold"
              style={{ color: 'var(--hig-accent)' }}
            >
              {gpaState.summary.gpa.toFixed(3)}
            </div>
          </div>
          <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
            <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
              修读总学分
            </div>
            <div className="tabular-nums mt-1 text-[20px] font-bold">
              {gpaState.summary.totalCredits.toFixed(1)}
            </div>
          </div>
          <div className="rounded-xl p-2.5" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
            <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
              加权平均分
            </div>
            <div className="tabular-nums mt-1 text-[20px] font-bold">
              {gpaState.summary.avgScore.toFixed(1)}
            </div>
          </div>
        </div>

        {/* 添加课程 */}
        <div
          className="space-y-2.5 rounded-2xl p-3.5"
          style={{ backgroundColor: 'var(--hig-fill-pill)' }}
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="课程名称（例如：高等数学）"
            className="w-full rounded-xl px-3 py-2 text-[14px] outline-none"
            style={{
              backgroundColor: 'var(--hig-bg-card)',
              color: 'var(--hig-text-primary)',
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="20"
              value={newCredits}
              onChange={(e) => setNewCredits(e.target.value)}
              placeholder="学分"
              className="tabular-nums w-full rounded-xl px-3 py-2 text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--hig-bg-card)',
                color: 'var(--hig-text-primary)',
              }}
            />
            <input
              type="number"
              min="0"
              max="100"
              value={newScore}
              onChange={(e) => setNewScore(e.target.value)}
              placeholder="成绩"
              className="tabular-nums w-full rounded-xl px-3 py-2 text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--hig-bg-card)',
                color: 'var(--hig-text-primary)',
              }}
            />
          </div>
          <button
            type="button"
            onClick={handleAddCourse}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[14px] font-semibold text-white active:opacity-80"
            style={{ backgroundColor: 'var(--hig-accent)' }}
          >
            <Plus className="h-4 w-4" /> 加入本地成绩单
          </button>
        </div>

        {/* 课程列表 */}
        <div
          className="overflow-hidden rounded-2xl border-[0.5px]"
          style={{
            borderColor: 'var(--hig-separator)',
            backgroundColor: 'var(--hig-bg-card)',
          }}
        >
          {gpaState.courses.length === 0 ? (
            <div className="p-6 text-center text-[13px]" style={{ color: 'var(--hig-text-secondary)' }}>
              暂无课程，请上方添加或恢复示例。
            </div>
          ) : (
            gpaState.courses.map((course, idx) => {
              const gp = mapScoreToPoint(course.score, gpaState.scale);
              return (
                <div
                  key={course.id}
                  className="flex items-center gap-3 px-3.5 py-2.5"
                  style={{
                    borderBottom:
                      idx < gpaState.courses.length - 1
                        ? '0.5px solid var(--hig-separator)'
                        : 'none',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">{course.name}</div>
                    <div className="tabular-nums text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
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
                    className="tabular-nums w-14 rounded-lg px-2 py-1 text-center text-[13.5px] font-semibold outline-none"
                    style={{
                      backgroundColor: 'var(--hig-fill-pill)',
                      color: 'var(--hig-text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => gpaState.removeCourse(course.id)}
                    className="p-1.5 text-neutral-400 hover:text-amber-600"
                    aria-label={`删除 ${course.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-center gap-3">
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
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium"
              style={{
                backgroundColor: 'var(--hig-fill-pill)',
                color: 'var(--hig-text-secondary)',
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> 清空课程
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
