import Foundation

// MARK: - 河科汇 catalog (public JSON, no auth)

/// Public catalog at `https://files.luoyangcampus.cn/catalog.json`, verified 2026-12-18
/// (HTTP 200, 322 resources / 16 AI news / 2 announcements / 0 jobs, no auth required).
public enum HekehuiCatalog {
    public static let endpoint = URL(string: "https://files.luoyangcampus.cn/catalog.json")!
    public static let communityEndpoint = URL(string: "https://files.luoyangcampus.cn/ugc-catalog.json")!
    public static let communityPortal = URL(string: "https://ugc.luoyangcampus.cn/upload")!
    public static let reportEndpoint = URL(string: "https://ugc.luoyangcampus.cn/api/ugc/report")!
    public static let allowedFileHost = "files.luoyangcampus.cn"

    public static let disciplines: [String] = [
        "高等数学与理化",
        "计算机与软件",
        "机械与车辆",
        "电子与电气",
        "外语与四六级",
        "思政与人文通识",
        "经管与法学",
        "医学与农林",
        "考研与学科竞赛"
    ]

    public struct Catalog: Codable, Equatable, Sendable {
        public var schemaVersion: Int?
        public var updatedAt: String?
        public var featured: [FeaturedItem]
        public var announcements: [AnnouncementItem]
        public var resources: [ResourceItem]
        public var jobs: [JobItem]
        public var aiNews: [AiNewsItem]
    }

    public struct FeaturedItem: Codable, Equatable, Sendable {
        public var id: String
        public var tag: String?
        public var title: String
        public var subtitle: String?
        public var targetType: String?
        public var targetId: String?
        public var accentHint: String?
        public var publishedAt: String?
    }

    public struct AnnouncementItem: Codable, Equatable, Sendable, Identifiable {
        public var id: String
        public var title: String
        public var department: String?
        public var category: String?
        public var summary: String?
        public var content: String?
        public var pinned: Bool?
        public var publishedAt: String?
        public var sourceUrl: String?
    }

    public struct ResourceItem: Codable, Equatable, Sendable, Identifiable {
        public var id: String
        public var title: String
        public var discipline: String?
        public var course: String?
        public var materialType: String?
        public var fileType: String?
        public var fileSizeBytes: Int?
        public var year: String?
        public var summary: String?
        public var r2Url: String?
        public var publishedAt: String?
        public var sourceType: String?
        public var contributor: Contributor?
        public var aliases: [String]?
        public var examRelevant: Bool?

        public var isCommunity: Bool {
            sourceType == "ugc" && r2Url.flatMap(URL.init(string:)).map {
                HekehuiCatalog.isAllowedDocumentURL($0) && $0.path.hasPrefix("/uploads/ugc/")
            } == true
        }
    }

    public struct Contributor: Codable, Equatable, Sendable {
        public var name: String?
        private enum CodingKeys: String, CodingKey { case name }

        public init(from decoder: Decoder) throws {
            let single = try decoder.singleValueContainer()
            if let displayName = try? single.decode(String.self) {
                name = displayName
            } else {
                let fields = try decoder.container(keyedBy: CodingKeys.self)
                name = try fields.decodeIfPresent(String.self, forKey: .name)
            }
        }
    }

    public struct JobItem: Codable, Equatable, Sendable, Identifiable {
        public var id: String
        public var title: String
        public var company: String?
        public var tier: String?
        public var isVacationSpecial: Bool?
        public var salaryText: String?
        public var settlement: String?
        public var location: String?
        public var workTime: String?
        public var summary: String?
        public var requirements: String?
        public var contact: String?
        public var licenseImageUrl: String?
        public var auditNote: String?
        public var publishedAt: String?
    }

    public struct AiNewsItem: Codable, Equatable, Sendable, Identifiable {
        public var id: String
        public var title: String
        public var category: String?
        public var summary: String?
        public var keyPoints: [String]?
        public var content: String?
        public var sourceName: String?
        public var sourceUrl: String?
        public var publishedAt: String?
    }

    public static let aiCategories = ["全部", "模型动态", "科研效率", "编程工具", "校园实践"]

    public static func decode(_ data: Data) throws -> Catalog {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              obj["resources"] is [Any] || obj["announcements"] is [Any] || obj["aiNews"] is [Any] else {
            throw ChargeAPIError("资料库数据格式异常", status: 502, code: "INVALID_RESPONSE")
        }
        return try JSONDecoder().decode(Catalog.self, from: data)
    }

    public struct CommunityCatalog: Codable, Sendable {
        public let resources: [ResourceItem]
        public let updatedAt: String?
    }

    public static func merging(_ community: CommunityCatalog?, into official: Catalog) -> Catalog {
        guard let community else { return official }
        var merged = official
        var seen = Set(official.resources.map(\.id))
        merged.resources = community.resources.filter {
            $0.isCommunity && !$0.id.isEmpty && !$0.title.isEmpty && seen.insert($0.id).inserted
        } + official.resources
        if let updated = community.updatedAt, updated > (official.updatedAt ?? "") { merged.updatedAt = updated }
        return merged
    }

    public static func matchingResources(_ course: String, in resources: [ResourceItem]) -> [ResourceItem] {
        func key(_ name: String) -> String {
            var normalized = name.precomposedStringWithCompatibilityMapping.lowercased()
            normalized = normalized.replacingOccurrences(of: #"[（(](上|下|一|二|[0-9]+)[）)]$"#,
                                                         with: "", options: .regularExpression)
            return String(normalized.filter { $0.isLetter || $0.isNumber })
        }
        let courseKey = key(course)
        guard courseKey.count >= 2 else { return [] }
        return resources.compactMap { item -> (ResourceItem, Int)? in
            guard item.examRelevant != false else { return nil }
            let aliases = ([item.course].compactMap { $0 } + (item.aliases ?? [])).map(key)
            if aliases.contains(courseKey) { return (item, 3) }
            guard courseKey.count >= 4, key(item.title).contains(courseKey) else { return nil }
            return (item, item.examRelevant == true ? 2 : 1)
        }.sorted { ($0.1, $0.0.publishedAt ?? "") > ($1.1, $1.0.publishedAt ?? "") }.map(\.0)
    }

    public static func fallbackCatalog() -> Catalog {
        guard let url = Bundle.module.url(forResource: "catalog-fallback", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let cat = try? decode(data) else {
            return Catalog(schemaVersion: 1, updatedAt: nil, featured: [], announcements: [],
                           resources: [], jobs: [], aiNews: [])
        }
        return cat
    }

    /// Validate document URLs before fetching (kexiaomiao restricts downloads to this host).
    public static func isAllowedDocumentURL(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == allowedFileHost
    }

    public static func formatBytes(_ bytes: Int?) -> String {
        guard let b = bytes, b > 0 else { return "未知大小" }
        if b < 1024 { return "\(b) B" }
        if b < 1024 * 1024 { return String(format: "%.1f KB", Double(b) / 1024) }
        return String(format: "%.2f MB", Double(b) / 1024 / 1024)
    }
}

// MARK: - GPA calculator (pure)

public enum GpaRules {
    public struct Course: Codable, Equatable, Sendable, Identifiable {
        public var id: String
        public var name: String
        public var credits: Double
        public var score: Double

        public init(id: String = UUID().uuidString, name: String, credits: Double, score: Double) {
            self.id = id
            self.name = name
            self.credits = credits
            self.score = score
        }
    }

    public struct Summary: Equatable, Sendable {
        public let totalCredits: Double
        public let avgScore: Double
        public let gpa5: Double
        public let gpa4: Double
    }

    /// 河科大 5.0 scale: 60 → 1.0, +1 point per score point, max 5.0; below 60 → 0.
    public static func scoreToGpa5(_ score: Double) -> Double {
        guard score.isFinite, score >= 60 else { return 0 }
        return min(5, max(1, (score - 50) / 10))
    }

    public static func scoreToGpa4(_ score: Double) -> Double {
        guard score.isFinite, score >= 60 else { return 0 }
        if score >= 90 { return 4.0 }
        if score >= 85 { return 3.7 }
        if score >= 82 { return 3.3 }
        if score >= 78 { return 3.0 }
        if score >= 75 { return 2.7 }
        if score >= 72 { return 2.3 }
        if score >= 68 { return 2.0 }
        if score >= 64 { return 1.5 }
        return 1.0
    }

    public static func summarize(_ courses: [Course]) -> Summary {
        var total = 0.0, weightedScore = 0.0, weighted5 = 0.0, weighted4 = 0.0
        for c in courses where c.credits > 0 {
            total += c.credits
            weightedScore += c.score * c.credits
            weighted5 += scoreToGpa5(c.score) * c.credits
            weighted4 += scoreToGpa4(c.score) * c.credits
        }
        guard total > 0 else { return Summary(totalCredits: 0, avgScore: 0, gpa5: 0, gpa4: 0) }
        return Summary(totalCredits: total, avgScore: weightedScore / total,
                       gpa5: weighted5 / total, gpa4: weighted4 / total)
    }

    public static let defaultCourses: [Course] = [
        Course(id: "gpa-1", name: "高等数学 A（上）", credits: 5, score: 88),
        Course(id: "gpa-2", name: "大学英语 I", credits: 3, score: 84),
        Course(id: "gpa-3", name: "C 语言程序设计", credits: 3.5, score: 92),
        Course(id: "gpa-4", name: "线性代数", credits: 2.5, score: 79)
    ]
}

// MARK: - Campus helpers (from kexiaomiao campus-map.ts)

public enum CampusGeo {
    /// Calibrated WGS-84 charger centers from kexiaomiao `KAIYUAN_CHARGER_CENTERS`.
    public static let calibratedChargerCenters: [String: (lng: Double, lat: Double)] = [
        "乾园1号楼": (112.42082, 34.60305),
        "乾园8号楼": (112.422179, 34.60178),
        "嘉园4号楼": (112.411112, 34.605456),
        "菁园1号楼": (112.411856, 34.597912),
        "菁园12号楼": (112.414658, 34.598374),
        "德园1号楼": (112.420791, 34.611819),
        "德园2号楼": (112.420031, 34.611343),
        "致远楼1": (112.41195, 34.60162),
        "致远楼2": (112.41230, 34.60162),
        "小北门大功率1": (112.410467, 34.607294),
        "小北门大功率2": (112.410655, 34.607429),
        "小北门大功率3": (112.410835, 34.607584)
    ]

    public static func detectCampusFromText(_ text: String) -> String? {
        let s = text.precomposedStringWithCompatibilityMapping.replacingOccurrences(of: "\\s+", with: "", options: .regularExpression)
        if s.isEmpty { return nil }
        if s.range(of: "西苑|南院|北院", options: .regularExpression) != nil { return "xiyuan" }
        if s.range(of: "开元|嘉园|菁园|乾园|乾元|德园|公教|博园|致远|农医|小北门|工科[1-6一二三四五六]|文科[1-6一二三四五六]", options: .regularExpression) != nil {
            return "kaiyuan"
        }
        return nil
    }

    public static func campusShortLabel(_ id: String) -> String {
        id == "xiyuan" ? "西苑" : "开元"
    }

    public static let guideURL = URL(string: "https://docs.qq.com/doc/DZlNsbmhTSXRuUURa")!
}
