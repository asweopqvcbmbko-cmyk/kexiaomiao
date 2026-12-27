import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calcFitnessStandardScore,
  parseEnduranceTimeToSec
} from '../src/lib/fitness-standard.ts'
import {
  calcCampusRunBonus,
  calcGraduationFitnessScore,
  parseEamsGradesHtml,
  parseFitnessHtml,
  normalizeFitnessRawValue,
  getCourseWeightFactor,
  summarizeGrades
} from '../src/lib/grades.ts'

test('all six public elective categories use the elective weighting factor', () => {
  for (const category of ['人文社科类', '自然科学类', '艺体教育类', '艺术教育类', '就业指导类', '创新创业类', '心理健康类']) {
    assert.equal(getCourseWeightFactor(category), 1, category)
  }
  for (const category of ['基础教育课程平台', '思想政治', '信息技术', '国防教育', '外语', '体育', '集中实践教育教学平台']) {
    assert.equal(getCourseWeightFactor(category), 1.2, category)
  }
})

test('parseEamsGradesHtml parses EAMS history table and summarizeGrades computes HAUST 1.2x GPA & forecast', () => {
  const html = `
    <html><body>
      <table>
        <thead>
          <tr>
            <th>学年学期</th><th>课程代码</th><th>课程名称</th><th>课程类别</th>
            <th>学分</th><th>总评成绩</th><th>最终</th><th>绩点</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>2025-2026学年1学期</td><td>MA101</td><td>高等数学A(1)</td><td>必修</td>
            <td>5.5</td><td>86</td><td>86</td><td>3.6</td>
          </tr>
          <tr>
            <td>2025-2026学年1学期</td><td>GE201</td><td>电影赏析</td><td>公选课</td>
            <td>2.0</td><td>90</td><td>90</td><td>4.0</td>
          </tr>
          <tr>
            <td>2025-2026学年2学期</td><td>CS102</td><td>程序设计</td><td>必修</td>
            <td>3.0</td><td>52</td><td>52</td><td>0</td>
          </tr>
        </tbody>
      </table>
    </body></html>
  `
  const parsed = parseEamsGradesHtml(html, 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/teach/grade/course/person!historyCourseGrade.action')
  assert.equal(parsed.recognized, true)
  assert.equal(parsed.login, false)
  assert.equal(parsed.grades.length, 3)

  const summary = summarizeGrades(parsed.grades)
  assert.equal(summary.earnedCredits, 7.5)
  assert.equal(summary.totalCredits, 10.5)
  // 必修: 5.5*3.6*1.2 = 23.76; 公选: 2.0*4.0*1.0 = 8.0; 挂科: 0 -> 总学分绩点 31.76，第一学期 4.23，第二学期 0
  assert.equal(summary.totalCreditPoints, 31.76)
  assert.equal(summary.haustGpa, 3.02)

  // 期末推算：新增一门 4 学分必修预计 90 分（4.0*4*1.2=19.2）-> (4.23*7.5+19.2)/14.5 ≈ 3.51
  const forecast = summarizeGrades(parsed.grades, {
    projectedCourses: [{ id: 'p1', name: '工程力学', credits: 4, score: 90, factor: 1.2 }]
  })
  assert.equal(forecast.totalCredits, 14.5)
  assert.equal(forecast.haustGpa, 3.51)
})

test('round semester GPAs before weighting by credits, including 限选 and overrides', () => {
  const course = { code: '', name: '课程', scoreNum: 80, scoreText: '80', passed: true, credits: 1 }
  const grades = [
    { ...course, id: '1', term: 'A', category: '限选', gpa: 3.02 },
    { ...course, id: '2', term: 'A', category: '公选', gpa: 3.03 },
    { ...course, id: '3', term: 'B', category: '选修', credits: 2, gpa: 4 }
  ]
  const all = summarizeGrades(grades)
  assert.deepEqual(all.termSummaries, [
    { term: 'A', totalCredits: 2, haustGpa: 3.03 },
    { term: 'B', totalCredits: 2, haustGpa: 4 }
  ])
  assert.equal(all.haustGpa, 3.52) // 直接逐课加权为 3.51
  assert.equal(all.gpa5, 3.51)
  assert.equal(all.gpa4, 3)
  assert.equal(summarizeGrades(grades, { term: 'all' }).haustGpa, 3.52)
  assert.equal(summarizeGrades(grades, { term: 'A' }).haustGpa, 3.03)
  assert.equal(summarizeGrades(grades, { excludedIds: new Set(['2']), factorOverrides: { '1': 1.2 } }).haustGpa, 3.87)
})

test('calcCampusRunBonus and calcGraduationFitnessScore follow HAUST rules', () => {
  assert.equal(calcCampusRunBonus(99, 'regular').bonus, 0)
  assert.equal(calcCampusRunBonus(100, 'regular').bonus, 1)
  assert.equal(calcCampusRunBonus(145, 'regular').bonus, 3)
  assert.equal(calcCampusRunBonus(181, 'regular').bonus, 5)
  assert.equal(calcCampusRunBonus(50, 'freshman').bonus, 1)
  assert.equal(calcCampusRunBonus(91, 'freshman').bonus, 5)

  const grad = calcGraduationFitnessScore({ y1: 80, y2: 82, y3: 78, y4: 70 })
  assert.equal(grad.firstThreeAvg, 80)
  assert.equal(grad.total, 75)
  assert.equal(grad.passed, true)
})

test('parseEamsGradesHtml detects CAS login wall', () => {
  const html = '<html><body><form><input type="password" name="pwd" /></form>请先登录统一身份认证</body></html>'
  const parsed = parseEamsGradesHtml(html)
  assert.equal(parsed.login, true)
  assert.equal(parsed.grades.length, 0)
})

test('parseFitnessHtml extracts yearly score and detailed metrics', () => {
  const html = `
    <html><body>
      <h3>2025-2026学年体测成绩</h3>
      <table>
        <tr><th>测试项目</th><th>测试成绩</th><th>得分</th><th>等级</th></tr>
        <tr><td>肺活量</td><td>4600 ml</td><td>90</td><td>优秀</td></tr>
        <tr><td>50米跑</td><td>7.1 s</td><td>85</td><td>良好</td></tr>
        <tr><td>总分</td><td>86.5</td><td>86.5</td><td>良好</td></tr>
      </table>
    </body></html>
  `
  const res = parseFitnessHtml(html, 'https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/Index')
  assert.equal(res.records.length, 1)
  assert.equal(res.records[0].year, '2025-2026学年')
  assert.equal(res.records[0].totalScore, '86.5')
  assert.equal(res.records[0].level, '良好')
  assert.equal(res.records[0].metrics.length, 2)
  assert.equal(res.records[0].metrics[0].name, '肺活量')

  const kvHtml = `
    <html><body>
      <h4>2025-2026学年</h4>
      <table>
        <tr><td>身高</td><td>175</td><td>体重</td><td>66</td></tr>
        <tr><td>肺活量</td><td>4400</td><td>50米跑</td><td>7.2</td></tr>
        <tr><td>总分</td><td>83.5</td><td>等级</td><td>良好</td></tr>
      </table>
    </body></html>
  `
  const kvRes = parseFitnessHtml(kvHtml)
  assert.equal(kvRes.records.length, 1)
  assert.equal(kvRes.records[0].totalScore, '83.5')
  assert.equal(kvRes.records[0].level, '良好')
  assert.equal(kvRes.records[0].metrics.length, 4)

  const divCardHtml = `
    <html><body>
      <div>2025-2026学年体测成绩</div>
      <div>总分：84.2</div>
      <div>等级：良好</div>
      <div>肺活量</div><div>4520 ml</div><div>85分</div>
      <div>50米跑：7.2秒</div>
      <div>立定跳远：246cm</div>
      <div>1000米跑：3:48</div>
    </body></html>
  `
  const divRes = parseFitnessHtml(divCardHtml)
  assert.equal(divRes.records.length, 1)
  assert.equal(divRes.records[0].totalScore, '84.2')
  assert.equal(divRes.records[0].level, '良好')
  assert.equal(divRes.records[0].metrics.length, 4)
})

test('fitness card distances keep decimal prefixes, annotations and trailing scores', () => {
  for (const [input, expected] of [['2.22', '222 cm'], ['2.22m', '222 cm'], ['220', '220 cm'], ['220cm', '220 cm']]) {
    const [record] = parseFitnessHtml(
      '<div>立定跳远：' + input + ' 85分 良好</div><div>身高</div><div>1.75</div><div>体重：65</div>'
    ).records
    assert.deepEqual(record.metrics.map(m => m.rawValue), [expected, '175 cm', '65 kg'])
    assert.equal(record.metrics[0].score, '85')
  }
  const [record] = parseFitnessHtml('<p>总分：80</p><p>立定跳远(cm) 225</p><p>肺活量：4.567</p>').records
  assert.equal(record.metrics.length, 1)
  assert.equal(record.metrics[0].headerUnit, 'cm')
  assert.equal(record.metrics[0].rawValue, '225 cm')
})

test('fitness tables retain source units and fill in bare measurements, including cached values', () => {
  const table = (rows: string[][]) => parseFitnessHtml('<table>' + rows.map(row =>
    '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('') + '</table>').records[0].metrics
  const a = table([['项目', '成绩（m）', '得分', '等级'], ['立定跳远', '2.22', '85', '良好']])
  assert.equal(a[0].headerUnit, 'm')
  assert.equal(a[0].rawValue, '222 cm')
  const b = table([
    ['学年', '身高', '体重', 'BMI', '肺活量', '50米跑', '坐位体前屈', '立定跳远(cm)', '引体向上', '仰卧起坐', '800米跑', '1000米跑'],
    ['2026', '175', '65', '21.2', '4200', '7.5', '-2.5', '225', '12', '30', '210', '3.48']
  ])
  assert.equal(b[6].headerUnit, 'cm')
  assert.deepEqual(b.map(m => m.rawValue), ['175 cm', '65 kg', '21.2 kg/m²', '4200 ml', '7.5 秒',
    '-2.5 cm', '225 cm', '12 个', '30 个', '210 秒', '3:48'])
  const c = table([['立定跳远(m)', '2.22', '身高（cm）', '175'], ['体重', '65']])
  assert.equal(c[0].headerUnit, 'm')
  const compact = table([['立定跳远(cm)', '225', '身高(m)', '1.75']])
  assert.deepEqual(compact.map(m => m.rawValue), ['225 cm', '175 cm'])
  for (const m of [...a, ...b, ...c]) {
    assert.equal(normalizeFitnessRawValue(m.name, m.rawValue, m.headerUnit), m.rawValue)
  }
  assert.equal(normalizeFitnessRawValue('立定跳远', '2.22'), '222 cm')
  assert.equal(normalizeFitnessRawValue('立定跳远(cm)', '2.22'), '2.22 cm')
  assert.equal(normalizeFitnessRawValue('身高', '1.75m'), '175 cm')
  assert.equal(normalizeFitnessRawValue('立定跳远', '22'), '22 cm')
})

test('calcFitnessStandardScore computes 2014 national standard for male/female junior/senior with bonuses', () => {
  assert.equal(parseEnduranceTimeToSec('3:42'), 222)
  assert.equal(parseEnduranceTimeToSec("3'17\""), 197)
  assert.equal(parseEnduranceTimeToSec('3.55'), 235)
  assert.equal(parseEnduranceTimeToSec('220'), 220)

  // 大一男生：全项满分 + 引体向上 21 (+2) + 1000m 3:09 (+2) + 校园跑 +3
  const malePerfect = calcFitnessStandardScore({
    gender: 'male',
    gradeGroup: 'junior',
    heightCm: 175,
    weightKg: 65,
    vitalCapacityMl: 5040,
    run50mSec: 6.7,
    sitAndReachCm: 24.9,
    standingJumpCm: 273,
    strengthReps: 21,
    enduranceSec: 189,
    campusRunBonus: 3
  })
  assert.equal(malePerfect.standardScore, 100)
  assert.equal(malePerfect.extraBonus, 4)
  assert.equal(malePerfect.campusRunBonus, 3)
  assert.equal(malePerfect.totalScore, 107)
  assert.equal(malePerfect.level, '优秀')

  // 大三女生：标准略严于大一女生
  const femaleSenior = calcFitnessStandardScore({
    gender: 'female',
    gradeGroup: 'senior',
    heightCm: 162,
    weightKg: 52,
    vitalCapacityMl: 3050, // 80
    run50mSec: 8.2, // 80
    sitAndReachCm: 19.5, // 80
    standingJumpCm: 182, // 80
    strengthReps: 47, // 80
    enduranceSec: 222 // 80
  })
  // BMI 100*0.15 + 其余85%*80 = 15 + 68 = 83
  assert.equal(femaleSenior.standardScore, 83)
  assert.equal(femaleSenior.level, '良好')
  assert.equal(femaleSenior.scholarshipEligible, true)
})
