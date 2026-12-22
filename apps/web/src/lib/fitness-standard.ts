/**
 * 《国家学生体质健康标准（2014年修订）》普通高等学校评分与估算引擎
 * 支持：大一/大二 & 大三/大四 × 男生/女生，7 项标准分（100分）+ 2 项附加分（最高20分）+ 可选河科大校园跑加分（最高5分）
 */

export type FitnessGender = 'male' | 'female'
export type FitnessGradeGroup = 'junior' | 'senior' // junior = 大一/大二, senior = 大三/大四

export interface FitnessStandardInput {
  gender: FitnessGender
  gradeGroup: FitnessGradeGroup
  heightCm?: number | null
  weightKg?: number | null
  vitalCapacityMl?: number | null // 肺活量 (mL)
  run50mSec?: number | null // 50米跑 (秒)
  sitAndReachCm?: number | null // 坐位体前屈 (cm)
  standingJumpCm?: number | null // 立定跳远 (cm)
  strengthReps?: number | null // 引体向上(男) / 1分钟仰卧起坐(女) (次)
  enduranceSec?: number | null // 1000米(男) / 800米(女) (秒)
  campusRunBonus?: number // 河科大校园跑加分 (0~5)
}

export interface FitnessStandardItemResult {
  key: 'bmi' | 'vital' | 'run50' | 'sitReach' | 'jump' | 'strength' | 'endurance'
  name: string
  weight: number
  score: number | null // 0~100
  bonus: number // 0~10 (仅引体/仰卧起坐、1000m/800m)
  weighted: number // score * weight
  level: string
  detail?: string
}

export interface FitnessStandardResult {
  bmi: number | null
  items: FitnessStandardItemResult[]
  filledCount: number
  standardScore: number // 0~100
  extraBonus: number // 0~20 (国家标准附加分)
  campusRunBonus: number // 0~5 (河科大校园跑加分)
  totalScore: number // standardScore + extraBonus + campusRunBonus
  level: '优秀' | '良好' | '及格' | '不及格' | '待填写'
  scholarshipEligible: boolean // >= 80
  graduationPass: boolean // >= 50
}

type Threshold = readonly [number, number]

// 肺活量 (mL) — 越高越好
const VITAL_MALE_JUNIOR: Threshold[] = [
  [5040, 100], [4920, 95], [4800, 90], [4550, 85], [4300, 80],
  [4180, 78], [4060, 76], [3940, 74], [3820, 72], [3700, 70],
  [3580, 68], [3460, 66], [3340, 64], [3220, 62], [3100, 60],
  [2940, 50], [2780, 40], [2620, 30], [2460, 20], [2300, 10]
]
const VITAL_MALE_SENIOR: Threshold[] = [
  [5140, 100], [5020, 95], [4900, 90], [4650, 85], [4400, 80],
  [4280, 78], [4160, 76], [4040, 74], [3920, 72], [3800, 70],
  [3680, 68], [3560, 66], [3440, 64], [3320, 62], [3200, 60],
  [3030, 50], [2860, 40], [2690, 30], [2520, 20], [2350, 10]
]
const VITAL_FEMALE_JUNIOR: Threshold[] = [
  [3400, 100], [3350, 95], [3300, 90], [3150, 85], [3000, 80],
  [2900, 78], [2800, 76], [2700, 74], [2600, 72], [2500, 70],
  [2400, 68], [2300, 66], [2200, 64], [2100, 62], [2000, 60],
  [1960, 50], [1920, 40], [1880, 30], [1840, 20], [1800, 10]
]
const VITAL_FEMALE_SENIOR: Threshold[] = [
  [3450, 100], [3400, 95], [3350, 90], [3200, 85], [3050, 80],
  [2950, 78], [2850, 76], [2750, 74], [2650, 72], [2550, 70],
  [2450, 68], [2350, 66], [2250, 64], [2150, 62], [2050, 60],
  [2010, 50], [1970, 40], [1930, 30], [1890, 20], [1850, 10]
]

// 50米跑 (秒) — 越低越好
const RUN50_MALE_JUNIOR: Threshold[] = [
  [6.7, 100], [6.8, 95], [6.9, 90], [7.0, 85], [7.1, 80],
  [7.3, 78], [7.5, 76], [7.7, 74], [7.9, 72], [8.1, 70],
  [8.3, 68], [8.5, 66], [8.7, 64], [8.9, 62], [9.1, 60],
  [9.3, 50], [9.5, 40], [9.7, 30], [9.9, 20], [10.1, 10]
]
const RUN50_MALE_SENIOR: Threshold[] = [
  [6.6, 100], [6.7, 95], [6.8, 90], [6.9, 85], [7.0, 80],
  [7.2, 78], [7.4, 76], [7.6, 74], [7.8, 72], [8.0, 70],
  [8.2, 68], [8.4, 66], [8.6, 64], [8.8, 62], [9.0, 60],
  [9.2, 50], [9.4, 40], [9.6, 30], [9.8, 20], [10.0, 10]
]
const RUN50_FEMALE_JUNIOR: Threshold[] = [
  [7.5, 100], [7.6, 95], [7.7, 90], [8.0, 85], [8.3, 80],
  [8.5, 78], [8.7, 76], [8.9, 74], [9.1, 72], [9.3, 70],
  [9.5, 68], [9.7, 66], [9.9, 64], [10.1, 62], [10.3, 60],
  [10.5, 50], [10.7, 40], [10.9, 30], [11.1, 20], [11.3, 10]
]
const RUN50_FEMALE_SENIOR: Threshold[] = [
  [7.4, 100], [7.5, 95], [7.6, 90], [7.9, 85], [8.2, 80],
  [8.4, 78], [8.6, 76], [8.8, 74], [9.0, 72], [9.2, 70],
  [9.4, 68], [9.6, 66], [9.8, 64], [10.0, 62], [10.2, 60],
  [10.4, 50], [10.6, 40], [10.8, 30], [11.0, 20], [11.2, 10]
]

// 坐位体前屈 (cm) — 越高越好
const SIT_MALE_JUNIOR: Threshold[] = [
  [24.9, 100], [23.1, 95], [21.3, 90], [19.5, 85], [17.7, 80],
  [16.3, 78], [14.9, 76], [13.5, 74], [12.1, 72], [10.7, 70],
  [9.3, 68], [7.9, 66], [6.5, 64], [5.1, 62], [3.7, 60],
  [2.7, 50], [1.7, 40], [0.7, 30], [-0.3, 20], [-1.3, 10]
]
const SIT_MALE_SENIOR: Threshold[] = [
  [25.1, 100], [23.3, 95], [21.5, 90], [19.9, 85], [18.2, 80],
  [16.8, 78], [15.4, 76], [14.0, 74], [12.6, 72], [11.2, 70],
  [9.8, 68], [8.4, 66], [7.0, 64], [5.6, 62], [4.2, 60],
  [3.2, 50], [2.2, 40], [1.2, 30], [0.2, 20], [-0.8, 10]
]
const SIT_FEMALE_JUNIOR: Threshold[] = [
  [25.8, 100], [24.0, 95], [22.2, 90], [20.6, 85], [19.0, 80],
  [17.7, 78], [16.4, 76], [15.1, 74], [13.8, 72], [12.5, 70],
  [11.2, 68], [9.9, 66], [8.6, 64], [7.3, 62], [6.0, 60],
  [5.2, 50], [4.4, 40], [3.6, 30], [2.8, 20], [2.0, 10]
]
const SIT_FEMALE_SENIOR: Threshold[] = [
  [26.3, 100], [24.4, 95], [22.4, 90], [21.0, 85], [19.5, 80],
  [18.2, 78], [16.9, 76], [15.6, 74], [14.3, 72], [13.0, 70],
  [11.7, 68], [10.4, 66], [9.1, 64], [7.8, 62], [6.5, 60],
  [5.7, 50], [4.9, 40], [4.1, 30], [3.3, 20], [2.5, 10]
]

// 立定跳远 (cm) — 越高越好
const JUMP_MALE_JUNIOR: Threshold[] = [
  [273, 100], [268, 95], [263, 90], [256, 85], [248, 80],
  [244, 78], [240, 76], [236, 74], [232, 72], [228, 70],
  [224, 68], [220, 66], [216, 64], [212, 62], [208, 60],
  [203, 50], [198, 40], [193, 30], [188, 20], [183, 10]
]
const JUMP_MALE_SENIOR: Threshold[] = [
  [275, 100], [270, 95], [265, 90], [258, 85], [250, 80],
  [246, 78], [242, 76], [238, 74], [234, 72], [230, 70],
  [226, 68], [222, 66], [218, 64], [214, 62], [210, 60],
  [205, 50], [200, 40], [195, 30], [190, 20], [185, 10]
]
const JUMP_FEMALE_JUNIOR: Threshold[] = [
  [207, 100], [201, 95], [195, 90], [188, 85], [181, 80],
  [178, 78], [175, 76], [172, 74], [169, 72], [166, 70],
  [163, 68], [160, 66], [157, 64], [154, 62], [151, 60],
  [146, 50], [141, 40], [136, 30], [131, 20], [126, 10]
]
const JUMP_FEMALE_SENIOR: Threshold[] = [
  [208, 100], [202, 95], [196, 90], [189, 85], [182, 80],
  [179, 78], [176, 76], [173, 74], [170, 72], [167, 70],
  [164, 68], [161, 66], [158, 64], [155, 62], [152, 60],
  [147, 50], [142, 40], [137, 30], [132, 20], [127, 10]
]

// 引体向上(男) / 1分钟仰卧起坐(女) — 越高越好
const PULLUP_MALE_JUNIOR: Threshold[] = [
  [19, 100], [18, 95], [17, 90], [16, 85], [15, 80],
  [14, 76], [13, 72], [12, 68], [11, 64], [10, 60],
  [9, 50], [8, 40], [7, 30], [6, 20], [5, 10]
]
const PULLUP_MALE_SENIOR: Threshold[] = [
  [20, 100], [19, 95], [18, 90], [17, 85], [16, 80],
  [15, 76], [14, 72], [13, 68], [12, 64], [11, 60],
  [10, 50], [9, 40], [8, 30], [7, 20], [6, 10]
]
const SITUP_FEMALE_JUNIOR: Threshold[] = [
  [56, 100], [54, 95], [52, 90], [49, 85], [46, 80],
  [44, 78], [42, 76], [40, 74], [38, 72], [36, 70],
  [34, 68], [32, 66], [30, 64], [28, 62], [26, 60],
  [24, 50], [22, 40], [20, 30], [18, 20], [16, 10]
]
const SITUP_FEMALE_SENIOR: Threshold[] = [
  [57, 100], [55, 95], [53, 90], [50, 85], [47, 80],
  [45, 78], [43, 76], [41, 74], [39, 72], [37, 70],
  [35, 68], [33, 66], [31, 64], [29, 62], [27, 60],
  [25, 50], [23, 40], [21, 30], [19, 20], [17, 10]
]

// 1000米(男) / 800米(女) (秒) — 越低越好
const RUN1000_MALE_JUNIOR: Threshold[] = [
  [197, 100], [202, 95], [207, 90], [214, 85], [222, 80],
  [227, 78], [232, 76], [237, 74], [242, 72], [247, 70],
  [252, 68], [257, 66], [262, 64], [267, 62], [272, 60],
  [292, 50], [312, 40], [332, 30], [352, 20], [372, 10]
]
const RUN1000_MALE_SENIOR: Threshold[] = [
  [195, 100], [200, 95], [205, 90], [212, 85], [220, 80],
  [225, 78], [230, 76], [235, 74], [240, 72], [245, 70],
  [250, 68], [255, 66], [260, 64], [265, 62], [270, 60],
  [290, 50], [310, 40], [330, 30], [350, 20], [370, 10]
]
const RUN800_FEMALE_JUNIOR: Threshold[] = [
  [198, 100], [204, 95], [210, 90], [217, 85], [224, 80],
  [229, 78], [234, 76], [239, 74], [244, 72], [249, 70],
  [254, 68], [259, 66], [264, 64], [269, 62], [274, 60],
  [284, 50], [294, 40], [304, 30], [314, 20], [324, 10]
]
const RUN800_FEMALE_SENIOR: Threshold[] = [
  [196, 100], [202, 95], [208, 90], [215, 85], [222, 80],
  [227, 78], [232, 76], [237, 74], [242, 72], [247, 70],
  [252, 68], [257, 66], [262, 64], [267, 62], [272, 60],
  [282, 50], [292, 40], [302, 30], [312, 20], [322, 10]
]

// 国家标准加分档位（超过100分标准后的增量）
const MALE_1000M_BONUS_DELTAS = [4, 8, 12, 16, 20, 23, 26, 29, 32, 35] // 比满分快 N 秒 → +1..+10
const FEMALE_800M_BONUS_DELTAS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50] // 比满分快 N 秒 → +1..+10
const FEMALE_SITUP_BONUS_DELTAS = [2, 4, 6, 7, 8, 9, 10, 11, 12, 13] // 超满分 N 个 → +1..+10

function lookupHigherBetter(value: number, table: Threshold[]): number {
  for (const [threshold, score] of table) {
    if (value >= threshold) return score
  }
  return 0
}

function lookupLowerBetter(value: number, table: Threshold[]): number {
  for (const [threshold, score] of table) {
    if (value <= threshold) return score
  }
  return 0
}

function scoreToLevel(score: number | null): string {
  if (score == null) return '未填'
  if (score >= 90) return '优秀'
  if (score >= 80) return '良好'
  if (score >= 60) return '及格'
  return '不及格'
}

/**
 * 解析耐力跑时长输入为秒数
 * 支持：`3:45`、`3'45"`、`3分45秒`、`3.45`（3分45秒）、`225`（秒）
 */
export function parseEnduranceTimeToSec(raw: string): number | null {
  const s = String(raw || '').trim()
  if (!s) return null
  const minSec = s.match(/^(\d{1,2})\s*[:'′分.]\s*(\d{1,2})(?:["″秒])?$/)
  if (minSec) {
    const m = Number(minSec[1])
    const sec = Number(minSec[2])
    if (Number.isFinite(m) && Number.isFinite(sec) && sec < 60 && m <= 15) {
      return m * 60 + sec
    }
  }
  const num = Number(s)
  if (Number.isFinite(num) && num >= 60 && num <= 900) return Math.round(num)
  return null
}

/** 计算《国家学生体质健康标准（2014）》体测成绩与附加分 */
export function calcFitnessStandardScore(input: FitnessStandardInput): FitnessStandardResult {
  const isMale = input.gender === 'male'
  const isJunior = input.gradeGroup === 'junior'

  // 1. BMI (15%)
  let bmi: number | null = null
  let bmiScore: number | null = null
  let bmiDetail = ''
  if (
    typeof input.heightCm === 'number' &&
    input.heightCm > 80 &&
    input.heightCm < 250 &&
    typeof input.weightKg === 'number' &&
    input.weightKg > 20 &&
    input.weightKg < 250
  ) {
    const h = input.heightCm / 100
    bmi = Number((input.weightKg / (h * h) + 1e-9).toFixed(1))
    const lowMax = isMale ? 17.8 : 17.1
    if (bmi <= lowMax) {
      bmiScore = 80
      bmiDetail = `BMI ${bmi} · 低体重`
    } else if (bmi <= 23.9) {
      bmiScore = 100
      bmiDetail = `BMI ${bmi} · 正常`
    } else if (bmi <= 27.9) {
      bmiScore = 80
      bmiDetail = `BMI ${bmi} · 超重`
    } else {
      bmiScore = 60
      bmiDetail = `BMI ${bmi} · 肥胖`
    }
  }

  // 2. 肺活量 (15%)
  const vitalTable = isMale
    ? isJunior ? VITAL_MALE_JUNIOR : VITAL_MALE_SENIOR
    : isJunior ? VITAL_FEMALE_JUNIOR : VITAL_FEMALE_SENIOR
  const vitalScore =
    typeof input.vitalCapacityMl === 'number' && Number.isFinite(input.vitalCapacityMl) && input.vitalCapacityMl > 0
      ? lookupHigherBetter(input.vitalCapacityMl, vitalTable)
      : null

  // 3. 50米跑 (20%)
  const run50Table = isMale
    ? isJunior ? RUN50_MALE_JUNIOR : RUN50_MALE_SENIOR
    : isJunior ? RUN50_FEMALE_JUNIOR : RUN50_FEMALE_SENIOR
  const run50Score =
    typeof input.run50mSec === 'number' && Number.isFinite(input.run50mSec) && input.run50mSec > 0
      ? lookupLowerBetter(input.run50mSec, run50Table)
      : null

  // 4. 坐位体前屈 (10%)
  const sitTable = isMale
    ? isJunior ? SIT_MALE_JUNIOR : SIT_MALE_SENIOR
    : isJunior ? SIT_FEMALE_JUNIOR : SIT_FEMALE_SENIOR
  const sitScore =
    typeof input.sitAndReachCm === 'number' && Number.isFinite(input.sitAndReachCm)
      ? lookupHigherBetter(input.sitAndReachCm, sitTable)
      : null

  // 5. 立定跳远 (10%)
  const jumpTable = isMale
    ? isJunior ? JUMP_MALE_JUNIOR : JUMP_MALE_SENIOR
    : isJunior ? JUMP_FEMALE_JUNIOR : JUMP_FEMALE_SENIOR
  const jumpScore =
    typeof input.standingJumpCm === 'number' && Number.isFinite(input.standingJumpCm) && input.standingJumpCm > 0
      ? lookupHigherBetter(input.standingJumpCm, jumpTable)
      : null

  // 6. 引体向上(男) / 1分钟仰卧起坐(女) (10% + 最高10分附加分)
  const strengthTable = isMale
    ? isJunior ? PULLUP_MALE_JUNIOR : PULLUP_MALE_SENIOR
    : isJunior ? SITUP_FEMALE_JUNIOR : SITUP_FEMALE_SENIOR
  let strengthScore: number | null = null
  let strengthBonus = 0
  if (typeof input.strengthReps === 'number' && Number.isFinite(input.strengthReps) && input.strengthReps >= 0) {
    const reps = Math.floor(input.strengthReps)
    strengthScore = lookupHigherBetter(reps, strengthTable)
    const fullMark = strengthTable[0][0]
    if (reps > fullMark) {
      const diff = reps - fullMark
      if (isMale) {
        strengthBonus = Math.min(10, diff)
      } else {
        for (let i = 0; i < FEMALE_SITUP_BONUS_DELTAS.length; i++) {
          if (diff >= FEMALE_SITUP_BONUS_DELTAS[i]) strengthBonus = i + 1
        }
      }
    }
  }

  // 7. 1000米(男) / 800米(女) (20% + 最高10分附加分)
  const enduranceTable = isMale
    ? isJunior ? RUN1000_MALE_JUNIOR : RUN1000_MALE_SENIOR
    : isJunior ? RUN800_FEMALE_JUNIOR : RUN800_FEMALE_SENIOR
  let enduranceScore: number | null = null
  let enduranceBonus = 0
  if (typeof input.enduranceSec === 'number' && Number.isFinite(input.enduranceSec) && input.enduranceSec > 0) {
    const sec = input.enduranceSec
    enduranceScore = lookupLowerBetter(sec, enduranceTable)
    const fullMark = enduranceTable[0][0]
    if (sec < fullMark) {
      const faster = fullMark - sec
      const deltas = isMale ? MALE_1000M_BONUS_DELTAS : FEMALE_800M_BONUS_DELTAS
      for (let i = 0; i < deltas.length; i++) {
        if (faster >= deltas[i]) enduranceBonus = i + 1
      }
    }
  }

  const items: FitnessStandardItemResult[] = [
    {
      key: 'bmi',
      name: '身高体重 (BMI)',
      weight: 0.15,
      score: bmiScore,
      bonus: 0,
      weighted: bmiScore != null ? Number((bmiScore * 0.15 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(bmiScore),
      detail: bmiDetail
    },
    {
      key: 'vital',
      name: '肺活量',
      weight: 0.15,
      score: vitalScore,
      bonus: 0,
      weighted: vitalScore != null ? Number((vitalScore * 0.15 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(vitalScore)
    },
    {
      key: 'run50',
      name: '50 米跑',
      weight: 0.2,
      score: run50Score,
      bonus: 0,
      weighted: run50Score != null ? Number((run50Score * 0.2 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(run50Score)
    },
    {
      key: 'sitReach',
      name: '坐位体前屈',
      weight: 0.1,
      score: sitScore,
      bonus: 0,
      weighted: sitScore != null ? Number((sitScore * 0.1 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(sitScore)
    },
    {
      key: 'jump',
      name: '立定跳远',
      weight: 0.1,
      score: jumpScore,
      bonus: 0,
      weighted: jumpScore != null ? Number((jumpScore * 0.1 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(jumpScore)
    },
    {
      key: 'strength',
      name: isMale ? '引体向上' : '1 分钟仰卧起坐',
      weight: 0.1,
      score: strengthScore,
      bonus: strengthBonus,
      weighted: strengthScore != null ? Number((strengthScore * 0.1 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(strengthScore)
    },
    {
      key: 'endurance',
      name: isMale ? '1000 米跑' : '800 米跑',
      weight: 0.2,
      score: enduranceScore,
      bonus: enduranceBonus,
      weighted: enduranceScore != null ? Number((enduranceScore * 0.2 + 1e-9).toFixed(2)) : 0,
      level: scoreToLevel(enduranceScore)
    }
  ]

  const filledCount = items.filter((i) => i.score != null).length
  const standardScore = Number((items.reduce((sum, i) => sum + i.weighted, 0) + 1e-9).toFixed(1))
  const extraBonus = strengthBonus + enduranceBonus
  const campusRunBonus = Math.min(5, Math.max(0, Math.floor(input.campusRunBonus || 0)))
  const totalScore = Number((standardScore + extraBonus + campusRunBonus + 1e-9).toFixed(1))

  const level: FitnessStandardResult['level'] =
    filledCount === 0
      ? '待填写'
      : totalScore >= 90
        ? '优秀'
        : totalScore >= 80
          ? '良好'
          : totalScore >= 60
            ? '及格'
            : '不及格'

  return {
    bmi,
    items,
    filledCount,
    standardScore,
    extraBonus,
    campusRunBonus,
    totalScore,
    level,
    scholarshipEligible: filledCount > 0 && totalScore >= 80,
    graduationPass: filledCount > 0 && totalScore >= 50
  }
}
