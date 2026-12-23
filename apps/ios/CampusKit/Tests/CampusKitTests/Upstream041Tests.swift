import CampusCore
import Foundation
import Testing

struct Upstream041Tests {
    @Test func semesterRoundingPrecedesCreditWeighting() throws {
        let rows = [
            ["学年学期", "课程名称", "性质", "学分", "总评成绩", "绩点"],
            ["A", "甲", "限选", "1", "80", "3.02"],
            ["A", "乙", "公选", "1", "80", "3.03"],
            ["B", "丙", "选修", "2", "90", "4"]
        ]
        let records = try #require(CampusGrades.parse(tables: [rows], empty: false))
        let summary = CampusGrades.summarize(records)
        #expect(summary.termSummaries.map(\.gpa) == [3.03, 4])
        #expect(summary.gpa == 3.52)
    }

    @Test func fitnessDistancesKeepWholeValues() {
        for raw in ["2.22", "2.22m", "222", "222 cm"] {
            #expect(CampusFitness.displayValue(name: "立定跳远", value: raw) == "222 cm")
        }
        #expect(CampusFitness.displayValue(name: "身高", value: "1.75米") == "175 cm")
        #expect(CampusFitness.displayValue(name: "体重", value: "65") == "65 kg")
    }

    @Test func gradeParsingAndWeightsUseOfficialResults() throws {
        let rows = [
            ["学年学期", "课程名称", "课程代码", "性质", "学分", "总评成绩", "最终成绩", "绩点"],
            ["2026-1", "高等数学", "A001", "必修", "3", "80", "90", "4"],
            ["2026-1", "文学", "B002", "公选", "2", "不及格", "--", ""]
        ]
        let grades = try #require(CampusGrades.parse(tables: [rows], empty: false))
        #expect(grades.count == 2)
        #expect(grades[0].score == 90)
        #expect(grades[1].score == 0)
        #expect(CampusGrades.summarize(grades).gpa == 2.88)
        #expect(CampusGrades.parse(tables: [], empty: false) == nil)
        #expect(CampusGrades.parse(tables: [], empty: true)?.isEmpty == true)
    }

    @Test func fitnessThresholdsAndBonuses() {
        let result = CampusFitness.estimate([
            .height: 175, .weight: 63, .vital: 5200, .sprint: 6.7, .flexibility: 25, .jump: 273,
            .strength: 30, .endurance: 160
        ], group: .maleJunior, runs: 91, freshman: true)
        #expect(result.scores.count == 7)
        #expect(result.standard == 100)
        #expect(result.extra == 20)
        #expect(result.total == 125)
        #expect(CampusFitness.runBonus(count: 120, freshman: false) == 1)
        #expect(CampusFitness.enduranceSeconds("3分45秒") == 225)
    }

    @Test func partialFitnessRefreshPreservesScoresAndOtherYears() throws {
        typealias Record = CampusFitness.ScoreRecord
        let decoder = JSONDecoder()
        let previous = try decoder.decode([Record].self, from: Data(#"""
        [
          {"year":"2025年度","total":"82.30","level":"良好","metrics":[
            {"name":"身高","value":"172 CM"},{"name":"肺活量","value":"4200 ML","score":"84"}
          ]},
          {"year":"2024年度","total":"78.60","metrics":[]}
        ]
        """#.utf8))
        let partial = try decoder.decode([Record].self, from: Data(#"""
        [
          {"year":"2025","metrics":[{"name":"肺活量","value":"4200 ML"},{"name":"50米跑","value":"7.5 秒"}]},
          {"year":"体测成绩","metrics":[{"name":"身高","value":"180 CM"}]}
        ]
        """#.utf8))
        let merged = Record.merging(partial, into: previous)
        #expect(merged.count == 2)
        #expect(merged[0].total == "82.30")
        #expect(merged[0].level == "良好")
        #expect(merged[0].metrics.map(\.name) == ["身高", "肺活量", "50米跑"])
        #expect(merged[0].metrics[1].score == "84")
        #expect(merged[1] == previous[1])
        #expect(Record.merging([], into: previous) == previous)
    }

    @Test func singleWeekEditPreservesOtherWeeksAndDisjointPeriods() throws {
        let original = AcademicSlot(weeks: "1–16", weekday: 1, periods: [1, 2, 5, 6], room: "原教室")
        let course = AcademicCourse(code: "A", index: "01", name: "复习课", teacher: "教师", slots: [original])
        let edit = CampusScheduleEdit(week: 5, origin: .init(courseID: course.id, slotID: original.id, periods: 1...2),
                                      name: course.name, room: "新教室", day: 3, firstPeriod: 3, lastPeriod: 4)
        let modified = CampusScheduleEdit.apply([edit], to: [course])
        #expect(modified.count == 2)
        #expect(modified[0].slots.first { $0.includes(week: 4) }?.periods == original.periods)
        #expect(modified[0].slots.first { $0.includes(week: 5) }?.periods == [5, 6])
        #expect(modified[1].slots.first?.weekday == 3)
        #expect(modified[1].slots.first?.includes(week: 6) == false)
    }

    @Test func offlineFoodCatalogAndCommunityMatching() throws {
        #expect(CampusFood.bundled.count >= 120)
        #expect(CampusFood.merged(remote: CampusFood.bundled).count == CampusFood.bundled.count)
        let data = Data(#"{"resources":[{"id":"one","title":"历年期末题","course":"数学 A","aliases":["高等数学"],"sourceType":"ugc","examRelevant":true,"contributor":"校园同学","r2Url":"https://files.luoyangcampus.cn/uploads/ugc/example.pdf"},{"id":"bad","title":"假地址","course":"高等数学","sourceType":"ugc","r2Url":"https://example.org/uploads/ugc/a.pdf"}]}"#.utf8)
        let contributions = try JSONDecoder().decode(HekehuiCatalog.CommunityCatalog.self, from: data)
        let official = HekehuiCatalog.fallbackCatalog()
        let merged = HekehuiCatalog.merging(contributions, into: official)
        #expect(merged.resources.count == official.resources.count + 1)
        #expect(merged.resources.first?.contributor?.name == "校园同学")
        #expect(HekehuiCatalog.matchingResources("高等数学", in: Array(merged.resources.prefix(1))).map(\.id) == ["one"])
    }
}
