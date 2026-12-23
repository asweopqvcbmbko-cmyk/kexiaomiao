import Foundation

public enum CampusGrades {
    public struct Record: Codable, Identifiable, Sendable {
        public let id: String
        public let term: String
        public let code: String
        public let name: String
        public let category: String
        public let credits: Double
        public let scoreText: String
        public let officialGPA: Double?

        public var score: Double? { CampusGrades.score(for: scoreText) }
        public var factor: Double {
            CampusGrades.isElective(category) ? 1 : 1.2
        }
    }

    public struct Summary {
        public var credits = 0.0
        public var points = 0.0
        public var gpa: Double? { credits > 0 ? points / credits : nil }

        public init() {}

        public mutating func add(credits: Double, gradePoint: Double, factor: Double) {
            guard credits.isFinite, credits > 0, gradePoint.isFinite, gradePoint >= 0 else { return }
            self.credits += credits
            points += credits * gradePoint * factor
        }
    }

    public static func isElective(_ category: String?) -> Bool {
        guard let category else { return false }
        return ["选修", "公选", "任选", "通识"].contains { category.contains($0) }
    }

    public static func score(for text: String) -> Double? {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if let number = Double(value), (0...100).contains(number) { return number }
        let levels: [(String, Double)] = [
            ("不及格", 0), ("不合格", 0), ("未通过", 0), ("旷考", 0), ("缺考", 0), ("作弊", 0), ("违纪", 0),
            ("优秀", 95), ("良好", 85), ("中等", 75), ("及格", 65), ("合格", 75), ("通过", 75), ("免修", 85)
        ]
        if let level = levels.first(where: { value.contains($0.0) }) { return level.1 }
        return ["优": 95, "良": 85, "中": 75][value]
    }

    public static func summarize(_ records: [Record], factorOverrides: [Record.ID: Double] = [:]) -> Summary {
        records.reduce(into: Summary()) { summary, record in
            if let grade = record.officialGPA ?? record.score.map(GpaRules.scoreToGpa5) {
                summary.add(credits: record.credits, gradePoint: grade, factor: factorOverrides[record.id] ?? record.factor)
            }
        }
    }

    public static func parse(tables: [[[String]]], empty: Bool) -> [Record]? {
        for rows in tables {
            guard let headerIndex = rows.prefix(3).firstIndex(where: { header in
                header.contains { $0.contains("课程名") } && header.contains { $0.contains("学分") } &&
                    header.contains { $0.contains("成绩") || $0.contains("总评") || $0.contains("最终") }
            }) else { continue }
            let headers = rows[headerIndex]
            func index(_ keywords: [String]) -> Int? {
                headers.firstIndex { header in keywords.contains { header.contains($0) } }
            }
            guard let nameColumn = index(["课程名"]) else { continue }
            let term = index(["学期"])
            let code = index(["课程代码", "课程编号", "代码"])
            let category = index(["类别", "性质"])
            let credits = headers.firstIndex(of: "学分") ?? index(["学分"])
            let final = index(["最终"])
            let total = index(["总评", "期末成绩"]) ?? headers.firstIndex(of: "成绩")
            let gpa = index(["绩点", "GPA"])
            let parsed = rows.suffix(from: headerIndex + 1).enumerated().compactMap { offset, row -> Record? in
                func field(_ column: Int?) -> String {
                    guard let column, row.indices.contains(column) else { return "" }
                    return row[column].trimmingCharacters(in: .whitespacesAndNewlines)
                }
                let name = field(nameColumn)
                guard row.count >= 4, !name.isEmpty,
                      !["合计", "总计", "平均", "暂无"].contains(where: { name.hasPrefix($0) }) else { return nil }
                let termText = field(term), codeText = field(code)
                let finalText = field(final)
                let scoreText = ["", "-", "--", "—"].contains(finalText) ? field(total) : finalText
                let official = Double(field(gpa)).flatMap { (0...5).contains($0) ? $0 : nil }
                return Record(id: "\(termText):\(codeText):\(offset)", term: termText, code: codeText,
                              name: name, category: field(category), credits: Double(field(credits)) ?? 0,
                              scoreText: scoreText, officialGPA: official)
            }
            return parsed.isEmpty && !empty && rows.count > headerIndex + 1 ? nil : parsed
        }
        return empty ? [] : nil
    }
}
