import Foundation

public struct CampusNoticeSummary: Sendable {
    public let noticeIDs: [String]
    public let body: String

    public init(items: [CampusNotice], now: Date, previouslySent: Set<String>, preview: Bool = false) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        func dateKey(_ date: Date) -> String {
            let parts = calendar.dateComponents([.year, .month, .day], from: date)
            return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
        }
        let dates = Set([now, calendar.date(byAdding: .day, value: -1, to: now) ?? now].map(dateKey))
        var seen: Set<String> = []
        let sorted = items.filter { seen.insert($0.id).inserted }.sorted {
            ($0.date, $0.id) > ($1.date, $1.id)
        }
        let recent = sorted.filter { dates.contains($0.date) }
        let fresh = recent.filter { !previouslySent.contains($0.id) }
        let shown = preview && fresh.isEmpty ? (recent.isEmpty ? sorted : recent) : fresh
        noticeIDs = shown.map(\.id)
        var lines = shown.prefix(5).map { "· [\($0.sourceTitle)] \($0.title)" }
        if shown.count > 5 { lines.append("共 \(shown.count) 条，点按查看全部") }
        body = lines.isEmpty ? "暂无可汇总的校园通知。" : lines.joined(separator: "\n")
    }
}

public struct CampusNotice: Codable, Equatable, Identifiable, Sendable {
    public enum Source: String, Codable, CaseIterable, Sendable {
        case school, news, education, college

        public static let publicSources: [Self] = [.school, .news, .education]

        public var title: String {
            switch self {
            case .school: return "全校通知"
            case .news: return "校园新闻"
            case .education: return "教务处"
            case .college: return "学院通知"
            }
        }

        fileprivate var url: URL? {
            switch self {
            case .school: return URL(string: "https://www.haust.edu.cn/bgw/tzgg.htm")!
            case .news: return URL(string: "https://www.haust.edu.cn/bgw/hkdxw1.htm")!
            case .education: return URL(string: "https://jwc.haust.edu.cn/tzgg.htm")!
            case .college: return nil
            }
        }
    }

    public var id: String {
        if let portalID { return "portal:\(source.rawValue):\(portalID)" }
        return source == .education ? Self.educationID(url) ?? urlID : urlID
    }
    public var urlID: String { "\(source.rawValue):\(url.absoluteString)" }
    public let source: Source
    public let title: String
    public let date: String
    public let url: URL
    public let college: CollegeSource?
    public let portalID: String?
    public let department: String?

    public init(source: Source, title: String, date: String, url: URL, college: CollegeSource?,
                portalID: String? = nil, department: String? = nil) {
        self.source = source
        self.title = title
        self.date = date
        self.url = url
        self.college = college
        self.portalID = portalID
        self.department = department
    }

    public var sourceTitle: String { college?.shortName ?? source.title }

    public enum Filter: Hashable {
        case all, unread, source(Source), college(String)

        public func includes(_ notice: CampusNotice, read: Set<String>, query: String) -> Bool {
            switch self {
            case .all: break
            case .unread: guard !read.contains(notice.id) else { return false }
            case .source(let source): guard notice.source == source else { return false }
            case .college(let id): guard notice.college?.id == id else { return false }
            }
            let terms = query.precomposedStringWithCompatibilityMapping.split(whereSeparator: \.isWhitespace)
            guard !terms.isEmpty else { return true }
            let fields = [notice.title, notice.sourceTitle, notice.college?.fullName, notice.department]
                .compactMap { $0?.precomposedStringWithCompatibilityMapping }
            return terms.allSatisfy { term in
                fields.contains { $0.range(of: String(term), options: [.caseInsensitive, .diacriticInsensitive]) != nil }
            }
        }
    }

    public struct CollegeSource: Codable, Equatable, Identifiable, Sendable {
        public let id: String
        public let shortName: String
        public let fullName: String
        public let group: String
        public let host: String
        public let listUrl: URL

        public static let all: [Self] = {
            guard let url = Bundle.module.url(forResource: "college-notice-sources", withExtension: "json"),
                  let data = try? Data(contentsOf: url),
                  let sources = try? JSONDecoder().decode([Self].self, from: data) else { return [] }
            return sources
        }()
    }

    public static func restoredID(_ savedID: String) -> String {
        let prefix = "education:"
        guard savedID.hasPrefix(prefix), let url = URL(string: savedID.dropFirst(prefix.count).description) else {
            return savedID
        }
        return educationID(url) ?? savedID
    }

    public static func fetch(_ source: Source, knownIDs: Set<String> = []) async throws -> [CampusNotice] {
        var visited: Set<URL> = []
        var seen: Set<String> = []
        var notices: [CampusNotice] = []
        guard let initial = source.url else { throw URLError(.unsupportedURL) }
        var page = initial
        for _ in 0..<(source == .education ? 3 : 1) {
            guard visited.insert(page).inserted else { break }
            var request = URLRequest(url: page)
            request.timeoutInterval = 8
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  let finalURL = http.url, finalURL.scheme == "https", finalURL.host == initial.host,
                  let html = String(data: data, encoding: .utf8) else {
                throw URLError(.badServerResponse)
            }
            let batch = parse(html, source: source, page: finalURL)
            guard !batch.isEmpty else { throw URLError(.cannotParseResponse) }
            notices += batch.filter { seen.insert($0.id).inserted }
            guard !batch.contains(where: { knownIDs.contains($0.id) }),
                  let next = nextEducationPage(in: html, relativeTo: finalURL) else { break }
            page = next
        }
        return notices
    }

    static func parse(_ html: String, source: Source, page: URL? = nil) -> [CampusNotice] {
        guard let page = page ?? source.url else { return [] }
        let rows: [[String]]
        switch source {
        case .education:
            rows = captures(#"(?is)<li\b[^>]*>(.*?)</li>"#, in: html).compactMap { row in
                let html = row[0]
                guard let date = captures(#"(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日"#, in: html).first else { return nil }
                for anchor in anchors(in: html) {
                    // Older Foundation can leave a leading /../ when a listing links past the site root.
                    var href = anchor.href
                    if page.path.hasPrefix("/tzgg/"),
                       href.range(of: #"^\.\./\.\./info/\d+/\d+\.htm$"#, options: .regularExpression) != nil {
                        href = "/" + String(href.dropFirst("../../".count))
                    }
                    guard let url = URL(string: unescape(href), relativeTo: page)?.absoluteURL,
                          educationID(url) != nil else { continue }
                    return [href, anchor.title ?? anchor.label] + date
                }
                return nil
            }
        case .school, .news:
            let blocks = captures(#"(?is)<a\s+href="([^"]+)"[^>]*>\s*<div\s+class="page-list-item-time[^"]*"[^>]*>\s*<div\s+class="page-list-item-time-day"[^>]*>\s*(\d{1,2})\s*</div>\s*<div\s+class="page-list-item-time-month"[^>]*>\s*(20\d{2})-(\d{1,2})\s*</div>\s*</div>\s*<h1\s+class="page-list-item-title"[^>]*>(.*?)</h1>"#, in: html)
            rows = blocks.map { [$0[0], $0[4], $0[2], $0[3], $0[1]] }
        case .college:
            return []
        }

        var seen: Set<String> = []
        return rows.compactMap { row in
            let href = unescape(row[0])
            let title = unescape(row[1].replacingOccurrences(of: #"<[^>]+>"#, with: "", options: .regularExpression))
                .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !title.isEmpty,
                  let url = URL(string: href, relativeTo: page)?.absoluteURL,
                  url.scheme == "https", url.host == page.host,
                  let year = Int(row[2]), let month = Int(row[3]), let day = Int(row[4]),
                  (1...12).contains(month), (1...31).contains(day) else { return nil }
            let notice = CampusNotice(source: source, title: title, date: String(format: "%04d-%02d-%02d", year, month, day), url: url, college: nil)
            return seen.insert(notice.id).inserted ? notice : nil
        }
    }

    static func nextEducationPage(in html: String, relativeTo page: URL) -> URL? {
        guard page.host == Source.education.url?.host else { return nil }
        for anchor in anchors(in: html) {
            let label = unescape(anchor.title ?? anchor.label)
                .replacingOccurrences(of: #"<[^>]+>|\s+"#, with: "", options: .regularExpression)
            guard ["下页", "下一页"].contains(label),
                  let url = URL(string: unescape(anchor.href), relativeTo: page)?.absoluteURL,
                  url.scheme == "https", url.host == page.host, url.user == nil, url.password == nil,
                  url.path.range(of: #"^/tzgg/\d+\.htm$"#, options: .regularExpression) != nil else { continue }
            return url
        }
        return nil
    }

    private static func educationID(_ url: URL) -> String? {
        guard url.scheme == "https", url.host == Source.education.url?.host, url.user == nil, url.password == nil else {
            return nil
        }
        if let id = URLComponents(url: url, resolvingAgainstBaseURL: true)?
            .queryItems?.first(where: { $0.name == "wbnewsid" })?.value,
           id.range(of: #"^\d+$"#, options: .regularExpression) != nil {
            return "education:\(id)"
        }
        return captures(#"^/info/\d+/(\d+)\.htm$"#, in: url.path).first.map { "education:\($0[0])" }
    }

    public static func fetchCollege(_ college: CollegeSource) async throws -> [CampusNotice] {
        var request = URLRequest(url: college.listUrl)
        request.timeoutInterval = 8
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let page = http.url, page.host == college.host, page.scheme == "https",
              let html = String(data: data, encoding: .utf8) else { throw URLError(.badServerResponse) }
        let result = parseCollege(html, college: college, page: page)
        if result.isEmpty && html.range(of: #"暂无(?:相关)?(?:通知|公告|数据)|共\s*0\s*条"#, options: .regularExpression) == nil {
            throw URLError(.cannotParseResponse)
        }
        return result
    }

    static func parseCollege(_ html: String, college: CollegeSource, page: URL) -> [CampusNotice] {
        let rows = captures(#"(?is)<(li|tr)\b[^>]*>(.*?)</\1>"#, in: html)
        var seen: Set<URL> = []
        return rows.compactMap { row in
            let content = row[1]
            let date = captures(#"(20\d{2})\s*(?:年|[-./])\s*(\d{1,2})\s*(?:月|[-./])\s*(\d{1,2})"#, in: content).first
            for anchor in anchors(in: content) {
                let title = unescape(anchor.title ?? anchor.label)
                    .replacingOccurrences(of: #"<[^>]+>"#, with: "", options: .regularExpression)
                    .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                guard title.count >= 4,
                      let url = URL(string: unescape(anchor.href), relativeTo: page)?.absoluteURL,
                      url.scheme == "https", url.host == college.host, url.user == nil, url.password == nil,
                      url.path.range(of: #"^/info/\d+/\d+\.htm$"#, options: .regularExpression) != nil ||
                      URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: {
                          $0.name == "wbnewsid" && ($0.value?.range(of: #"^\d+$"#, options: .regularExpression) != nil)
                      }) == true,
                      seen.insert(url).inserted else { continue }
                var formatted = ""
                if let date, let year = Int(date[0]), let month = Int(date[1]), let day = Int(date[2]),
                   (1...12).contains(month), (1...31).contains(day) {
                    formatted = String(format: "%04d-%02d-%02d", year, month, day)
                }
                return CampusNotice(source: .college, title: title, date: formatted, url: url, college: college)
            }
            return nil
        }
    }

    private static func anchors(in html: String) -> [(href: String, title: String?, label: String)] {
        captures(#"(?is)<a\b([^>]*)>(.*?)</a>"#, in: html).compactMap { row in
            guard let href = captures(#"(?i)\shref\s*=\s*['"]([^'"]+)['"]"#, in: row[0]).first?.first else { return nil }
            let title = captures(#"(?i)\stitle\s*=\s*['"]([^'"]+)['"]"#, in: row[0]).first?.first
            return (href, title, row[1])
        }
    }

    private static func captures(_ pattern: String, in text: String) -> [[String]] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).map { match in
            (1..<match.numberOfRanges).map { group in
                Range(match.range(at: group), in: text).map { String(text[$0]) } ?? ""
            }
        }
    }

    private static func unescape(_ html: String) -> String {
        var text = html
        for (entity, value) in [("&nbsp;", " "), ("&quot;", "\""), ("&apos;", "'"),
                                ("&#39;", "'"), ("&lt;", "<"), ("&gt;", ">"), ("&amp;", "&")] {
            text = text.replacingOccurrences(of: entity, with: value)
        }
        return text
    }
}
