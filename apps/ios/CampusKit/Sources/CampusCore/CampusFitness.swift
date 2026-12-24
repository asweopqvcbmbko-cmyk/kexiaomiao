import Foundation

public enum CampusFitness {
    public enum Group: String, CaseIterable, Identifiable, Sendable {
        case maleJunior = "MALE_JUNIOR", maleSenior = "MALE_SENIOR"
        case femaleJunior = "FEMALE_JUNIOR", femaleSenior = "FEMALE_SENIOR"

        public var id: Self { self }
        public var male: Bool { self == .maleJunior || self == .maleSenior }
        public var title: String {
            (male ? "男生" : "女生") + ((self == .maleJunior || self == .femaleJunior) ? " · 大一大二" : " · 大三大四")
        }
    }

    public enum Metric: String, CaseIterable, Identifiable, Sendable {
        case height, weight, vital, sprint, flexibility, jump, strength, endurance
        public var id: Self { self }
        public func title(group: Group) -> String {
            switch self {
            case .height: return "身高（cm）"
            case .weight: return "体重（kg）"
            case .vital: return "肺活量（mL）"
            case .sprint: return "50 米跑（秒）"
            case .flexibility: return "坐位体前屈（cm）"
            case .jump: return "立定跳远（cm）"
            case .strength: return group.male ? "引体向上（次）" : "仰卧起坐（次）"
            case .endurance: return group.male ? "1000 米跑（分:秒）" : "800 米跑（分:秒）"
            }
        }
    }

    public struct Result {
        public let scores: [Metric: Double]
        public let standard: Double
        public let extra: Int
        public let campus: Int
        public var total: Double { standard + Double(extra + campus) }
    }

    public struct ScoreReport: Sendable {
        public let records: [ScoreRecord]
        public let fetchedAt: Date

        public init(records: [ScoreRecord], fetchedAt: Date) {
            self.records = records
            self.fetchedAt = fetchedAt
        }
    }

    public struct ScoreRecord: Decodable, Equatable, Sendable {
        public let year: String
        public let total: String?
        public let level: String?
        public let metrics: [ScoreMetric]

        private var yearKey: String {
            year.replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
                .replacingOccurrences(of: #"(?:学年|年度|年)$"#, with: "", options: .regularExpression)
        }

        public static func merging(_ incoming: [ScoreRecord], into previous: [ScoreRecord]) -> [ScoreRecord] {
            var merged = previous
            for record in incoming {
                let generic = ["体测成绩", "最新体测"].contains(record.yearKey)
                let index = merged.firstIndex { $0.yearKey == record.yearKey }
                if let index {
                    let old = merged[index]
                    var metrics = old.metrics
                    for metric in record.metrics {
                        if let i = metrics.firstIndex(where: { $0.name == metric.name }) {
                            let prior = metrics[i]
                            metrics[i] = metric.value == prior.value
                                ? ScoreMetric(name: metric.name, value: metric.value,
                                              score: metric.score ?? prior.score, level: metric.level ?? prior.level)
                                : metric
                        } else {
                            metrics.append(metric)
                        }
                    }
                    merged[index] = ScoreRecord(year: old.year, total: record.total ?? old.total,
                                                level: record.level ?? old.level, metrics: metrics)
                } else if !generic || merged.isEmpty {
                    merged.append(record)
                }
            }
            return merged
        }
    }

    public struct ScoreMetric: Decodable, Equatable, Sendable {
        public let name: String
        public let value: String
        public let score: String?
        public let level: String?
    }

    public static func centimeters(_ value: String, height: Bool) -> Double? {
        let raw = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let unit = ["cm", "厘米", "m", "米"].first { raw.hasSuffix($0) } ?? ""
        guard let number = Double(String(raw.dropLast(unit.count)).trimmingCharacters(in: .whitespaces)),
              number.isFinite else { return nil }
        let range = height ? 1.0...2.5 : 0.8...3.5
        let meters = unit == "m" || unit == "米" || (unit.isEmpty && range.contains(number))
        return meters ? (number * 10000).rounded() / 100 : number
    }

    public static func displayValue(name: String, value: String) -> String {
        if (name == "身高" || name == "立定跳远"), let cm = centimeters(value, height: name == "身高") {
            return cm.formatted(.number.grouping(.never).precision(.fractionLength(0...2))) + " cm"
        }
        let units = ["体重": "kg", "BMI": "kg/m²", "体重指数": "kg/m²", "肺活量": "ml",
                     "50米跑": "秒", "坐位体前屈": "cm", "引体向上": "个", "仰卧起坐": "个",
                     "800米跑": "秒", "1000米跑": "秒", "附加分": "分"]
        guard let unit = units[name], Double(value) != nil else { return value }
        if (name == "800米跑" || name == "1000米跑"), value.contains("."),
           let minutes = Double(value), minutes < 16, let seconds = enduranceSeconds(value) {
            return String(format: "%d:%02d", Int(seconds) / 60, Int(seconds) % 60)
        }
        return value + " " + unit
    }

    private static let thresholds: [String: [[Double]]] = {
        guard let url = Bundle.module.url(forResource: "fitness-thresholds", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [:] }
        return (try? JSONDecoder().decode([String: [[Double]]].self, from: data)) ?? [:]
    }()

    public static func enduranceSeconds(_ value: String) -> Double? {
        let normalized = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if let seconds = Double(normalized), (60...900).contains(seconds) { return seconds.rounded() }
        let parts = normalized.replacingOccurrences(of: #"[秒"″]"#, with: "", options: .regularExpression)
            .split(whereSeparator: { ":：'′分.".contains($0) })
            .map { $0.trimmingCharacters(in: .whitespaces) }
        guard parts.count == 2, let minutes = Int(parts[0]), let seconds = Int(parts[1]),
              (0...15).contains(minutes), (0..<60).contains(seconds), minutes + seconds > 0 else { return nil }
        return Double(minutes * 60 + seconds)
    }

    public static func runBonus(count: Int, freshman: Bool) -> Int {
        runThresholds(freshman: freshman).filter { count >= $0 }.count
    }

    public static func runThresholds(freshman: Bool) -> [Int] {
        freshman ? [50, 61, 71, 81, 91] : [100, 121, 141, 161, 181]
    }

    public static func estimate(_ values: [Metric: Double], group: Group, runs: Int, freshman: Bool) -> Result {
        var scores: [Metric: Double] = [:]
        var standard = 0.0
        var extra = 0
        if let height = values[.height], let weight = values[.weight],
           height > 80, height < 250, weight > 20, weight < 250 {
            let meters = height / 100
            let bmi = (weight / (meters * meters) * 10).rounded() / 10
            let low = group.male ? 17.8 : 17.1
            let score: Double
            switch bmi {
            case ...low: score = 80
            case ...23.9: score = 100
            case ...27.9: score = 80
            default: score = 60
            }
            scores[.height] = score
            standard += score * 0.15
        }
        let rules: [(Metric, String, Double, Bool)] = [
            (.vital, "VITAL", 0.15, true), (.sprint, "RUN50", 0.20, false),
            (.flexibility, "SIT", 0.10, true), (.jump, "JUMP", 0.10, true),
            (.strength, group.male ? "PULLUP" : "SITUP", 0.10, true),
            (.endurance, group.male ? "RUN1000" : "RUN800", 0.20, false)
        ]
        for (metric, name, weight, higherIsBetter) in rules {
            guard let amount = values[metric], amount.isFinite,
                  metric == .flexibility || (metric == .strength ? amount >= 0 : amount > 0),
                  let table = thresholds["\(name)_\(group.rawValue)"], let full = table.first?.first else { continue }
            let measure = metric == .strength ? amount.rounded(.down) : amount
            let score = table.first { higherIsBetter ? measure >= $0[0] : measure <= $0[0] }?[1] ?? 0
            scores[metric] = score
            standard += score * weight
            if metric == .strength {
                let tiers = group.male ? Array(1...10) : [2, 4, 6, 7, 8, 9, 10, 11, 12, 13]
                extra += tiers.filter { measure - full >= Double($0) }.count
            } else if metric == .endurance {
                let tiers = group.male ? [4, 8, 12, 16, 20, 23, 26, 29, 32, 35] : [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]
                extra += tiers.filter { full - measure >= Double($0) }.count
            }
        }
        return Result(scores: scores, standard: (standard * 10).rounded() / 10, extra: extra,
                      campus: runBonus(count: runs, freshman: freshman))
    }
}
