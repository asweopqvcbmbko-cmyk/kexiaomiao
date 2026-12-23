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
        let tiers = freshman ? [50, 61, 71, 81, 91] : [100, 121, 141, 161, 181]
        return tiers.filter { count >= $0 }.count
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
