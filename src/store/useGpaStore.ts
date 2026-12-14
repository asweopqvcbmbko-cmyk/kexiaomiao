import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GpaCourse, GpaScale } from '../types/settings';

const GPA_COURSES_KEY = 'hekehui:gpa:courses:v1';
const GPA_SCALE_KEY = 'hekehui:gpa:scale:v1';

const DEFAULT_COURSES: GpaCourse[] = [
  { id: 'gpa-1', name: '高等数学 A（上）', credits: 5, score: 88 },
  { id: 'gpa-2', name: '大学英语 I', credits: 3, score: 84 },
  { id: 'gpa-3', name: 'C 语言程序设计', credits: 3.5, score: 92 },
  { id: 'gpa-4', name: '线性代数', credits: 2.5, score: 79 },
];

/**
 * 河科大 5.0 制百分制映射：
 * >= 60 分：绩点 = (分数 - 50) / 10 （100分=5.0, 90分=4.0, 60分=1.0）
 * < 60 分：0
 */
export function scoreToHaust5Point(score: number): number {
  const clamped = Math.min(100, Math.max(0, score));
  if (clamped < 60) return 0;
  return Number(((clamped - 50) / 10).toFixed(2));
}

/**
 * 标准 4.0 制分段映射
 */
export function scoreToStandard4Point(score: number): number {
  const s = Math.min(100, Math.max(0, score));
  if (s >= 90) return 4.0;
  if (s >= 85) return 3.7;
  if (s >= 82) return 3.3;
  if (s >= 78) return 3.0;
  if (s >= 75) return 2.7;
  if (s >= 72) return 2.3;
  if (s >= 68) return 2.0;
  if (s >= 64) return 1.5;
  if (s >= 60) return 1.0;
  return 0;
}

export function mapScoreToPoint(score: number, scale: GpaScale): number {
  return scale === '5.0' ? scoreToHaust5Point(score) : scoreToStandard4Point(score);
}

function readCourses(): GpaCourse[] {
  try {
    const raw = localStorage.getItem(GPA_COURSES_KEY);
    if (!raw) return DEFAULT_COURSES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GpaCourse[]) : DEFAULT_COURSES;
  } catch {
    return DEFAULT_COURSES;
  }
}

function readScale(): GpaScale {
  try {
    const val = localStorage.getItem(GPA_SCALE_KEY);
    return val === '4.0' ? '4.0' : '5.0';
  } catch {
    return '5.0';
  }
}

export function useGpaStore() {
  const [courses, setCourses] = useState<GpaCourse[]>(readCourses);
  const [scale, setScale] = useState<GpaScale>(readScale);

  useEffect(() => {
    try {
      localStorage.setItem(GPA_COURSES_KEY, JSON.stringify(courses));
    } catch {
      // ignore
    }
  }, [courses]);

  useEffect(() => {
    try {
      localStorage.setItem(GPA_SCALE_KEY, scale);
    } catch {
      // ignore
    }
  }, [scale]);

  const summary = useMemo(() => {
    let totalCredits = 0;
    let totalWeightedPoints = 0;
    let totalWeightedScore = 0;

    for (const c of courses) {
      const credit = Math.max(0, c.credits);
      const score = Math.min(100, Math.max(0, c.score));
      const gp = mapScoreToPoint(score, scale);
      totalCredits += credit;
      totalWeightedPoints += credit * gp;
      totalWeightedScore += credit * score;
    }

    const gpa = totalCredits > 0 ? totalWeightedPoints / totalCredits : 0;
    const avgScore = totalCredits > 0 ? totalWeightedScore / totalCredits : 0;

    return {
      totalCredits: Number(totalCredits.toFixed(1)),
      gpa: Number(gpa.toFixed(3)),
      avgScore: Number(avgScore.toFixed(1)),
      courseCount: courses.length,
    };
  }, [courses, scale]);

  const addCourse = useCallback((course: Omit<GpaCourse, 'id'>) => {
    setCourses((prev) => [
      {
        ...course,
        id: `gpa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
      ...prev,
    ]);
  }, []);

  const updateCourse = useCallback((id: string, patch: Partial<Omit<GpaCourse, 'id'>>) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  }, []);

  const removeCourse = useCallback((id: string) => {
    setCourses((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const resetSampleCourses = useCallback(() => {
    setCourses(DEFAULT_COURSES);
  }, []);

  const clearAllCourses = useCallback(() => {
    setCourses([]);
  }, []);

  return {
    courses,
    scale,
    summary,
    setScale,
    addCourse,
    updateCourse,
    removeCourse,
    resetSampleCourses,
    clearAllCourses,
  };
}
