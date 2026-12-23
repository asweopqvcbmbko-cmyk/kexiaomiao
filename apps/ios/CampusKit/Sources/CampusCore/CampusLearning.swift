import Foundation

public struct StudyTask: Codable, Identifiable, Sendable {
    public enum Kind: String, Codable, Sendable {
        case work, exam, activity

        public var label: String {
            switch self {
            case .work: return "作业"
            case .exam: return "考试"
            case .activity: return "活动"
            }
        }
    }

    public let kind: Kind
    public let title: String
    public let course: String
    public let status: String
    public let remaining: String
    public let url: URL?
    public let completed: Bool
    public let expired: Bool
    public let remoteID: String?
    public let nonTaskActivity: Bool?

    public var id: String {
        let parameters = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
        let keys = ["workId", "examId", "taskrefId"]
        let stableKey = remoteID ?? keys.lazy.compactMap { key in
            parameters.first { $0.name == key && $0.value?.isEmpty == false }?.value
        }.first
        return "\(kind.rawValue):\(stableKey ?? "\(course):\(title)")"
    }

    public var offlineSummary: Self {
        Self(kind: kind, title: title, course: course, status: status, remaining: remaining, url: nil,
             completed: completed, expired: expired, remoteID: String(id.dropFirst(kind.rawValue.count + 1)),
             nonTaskActivity: nonTaskActivity)
    }

    public var deadlineMinutes: Int? {
        let result = remaining.replacingOccurrences(of: #"^\s*剩余\s*[:：]?"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
        guard !result.isEmpty, let groups = captureGroups(#"^(?:(\d+)天)?(?:(\d+)(?:个)?小时)?(?:(\d+)分钟)?$"#, result) else {
            return nil
        }
        let days = Int(groups[0]) ?? 0
        let hours = Int(groups[1]) ?? 0
        let minutes = Int(groups[2]) ?? 0
        guard days <= 366, hours <= 8_784, minutes <= 527_040 else { return nil }
        return days * 1_440 + hours * 60 + minutes
    }

    public func deadline(relativeTo fetchedAt: Date) -> Date? {
        if let minutes = deadlineMinutes, minutes > 0 {
            return fetchedAt.addingTimeInterval(Double(minutes) * 60)
        }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let text = remaining.precomposedStringWithCompatibilityMapping
        let pattern = #"(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})[日\sT]+(\d{1,2}):(\d{2})"#
        let regex = try! NSRegularExpression(pattern: pattern)
        guard let match = regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).last else { return nil }
        let parts = groups(in: text, from: match)
        let year = Int(parts[0]) ?? calendar.component(.year, from: fetchedAt)
        guard let month = Int(parts[1]), let day = Int(parts[2]), let hour = Int(parts[3]), let minute = Int(parts[4]) else { return nil }
        let expected = DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)
        guard let date = calendar.date(from: expected),
              calendar.dateComponents([.year, .month, .day, .hour, .minute], from: date) == expected else { return nil }
        return date
    }

    public func blocksAutomaticRenewal(observedAt: Date, at now: Date) -> Bool {
        guard kind == .exam, !completed, !expired else { return false }
        let calendar = CampusTeachingClock.calendar
        let text = (remaining + " " + status).precomposedStringWithCompatibilityMapping
        let fullTime = try! NSRegularExpression(pattern: #"(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})[日\sT]+(\d{1,2}):(\d{2})(?::\d{2})?"#)
        let matches = fullTime.matches(in: text, range: NSRange(text.startIndex..., in: text))
        func date(_ match: NSTextCheckingResult) -> Date? {
            let parts = groups(in: text, from: match).compactMap(Int.init)
            guard parts.count == 5 else { return nil }
            let components = DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: parts[3], minute: parts[4])
            guard let value = calendar.date(from: components),
                  calendar.dateComponents([.year, .month, .day, .hour, .minute], from: value) == components else { return nil }
            return value
        }
        if let first = matches.first, let start = date(first) {
            var end = matches.dropFirst().first.flatMap(date)
            if end == nil, let range = Range(first.range, in: text) {
                let suffix = String(text[range.upperBound...])
                if let clock = captureGroups(#"^\s*[-–—~～至到]\s*(\d{1,2}):(\d{2})"#, suffix),
                   let hour = Int(clock[0]), let minute = Int(clock[1]), (0...23).contains(hour), (0...59).contains(minute) {
                    end = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: start)
                }
            }
            let finish = end ?? start.addingTimeInterval(3 * 3600)
            guard finish >= start, now >= start.addingTimeInterval(-30 * 60), now <= finish else { return false }
            return finish.timeIntervalSince(start) <= 6 * 3600 || finish.timeIntervalSince(now) <= 3 * 3600
        }

        if let lead = captureGroups(#"距(?:离)?(?:开考|开始)(?:还有)?\s*[:：]?\s*(?=\d)(?:(\d+)\s*天\s*)?(?:(\d+)\s*(?:个\s*)?小时\s*)?(?:(\d+)\s*分(?:钟)?)?"#, text),
           lead.contains(where: { !$0.isEmpty }) {
            let days = Double(lead[0]) ?? 0
            let hours = Double(lead[1]) ?? 0
            let remainder = Double(lead[2]) ?? 0
            let start = observedAt.addingTimeInterval((days * 1440 + hours * 60 + remainder) * 60)
            return now >= start.addingTimeInterval(-30 * 60) && now <= start.addingTimeInterval(3 * 3600)
        }
        if text.range(of: #"未开始|待开始|未开考"#, options: .regularExpression) != nil { return false }
        let active = status.range(of: #"进行中|答题中|考试中"#, options: .regularExpression) != nil
        if let minutes = deadlineMinutes, active || remaining.contains("剩余") {
            let ending = observedAt.addingTimeInterval(Double(minutes) * 60)
            return now <= ending && ending.timeIntervalSince(now) <= 3 * 3600
        }
        return active && now.timeIntervalSince(observedAt) <= 3 * 3600
    }
}

public struct StudyCourse: Codable, Identifiable, Sendable {
    public let courseID: String
    public let classID: String
    public let name: String
    public let teacher: String
    public let cpi: String
    public let progressEntryProof: String?
    public let progressQueryProof: String?

    public var id: String { "\(courseID):\(classID)" }

    public static func matchesTimetable(_ name: String, timetableNames: [String]) -> Bool {
        func normalized(_ value: String) -> String {
            value.precomposedStringWithCompatibilityMapping.lowercased()
                .replacingOccurrences(of: #"20\d{2}\s*[-—~]\s*20\d{2}\s*[-—]?\s*[12](?!\d)|20\d{2}\s*级|第?[一二三四1234]学期|上学期|下学期|秋季|春季"#,
                                      with: "", options: .regularExpression)
                .replacingOccurrences(of: #"[\s·_—《》〈〉【】\[\]()\-]+"#, with: "", options: .regularExpression)
        }
        let target = normalized(name)
        guard target.count >= 2 else { return false }
        return timetableNames.contains {
            let candidate = normalized($0)
            return target == candidate ||
                (target.count >= 3 && candidate.count >= 3 && (target.contains(candidate) || candidate.contains(target)))
        }
    }

    public var offlineSummary: Self {
        Self(courseID: courseID, classID: classID, name: name, teacher: teacher, cpi: "",
             progressEntryProof: nil, progressQueryProof: nil)
    }

    public var materialsURL: URL {
        makeURL(host: "mooc2-ans.chaoxing.com", path: "/mooc2-ans/coursedata/stu-datalist")
    }

    public var progressURL: URL {
        makeURL(host: "stat2-ans.chaoxing.com", path: "/study-data/index")
    }

    public var signedProgressURL: URL {
        guard let progressEntryProof, !progressEntryProof.isEmpty else { return progressURL }
        return progressURL.appending(queryItems: [.init(name: "stuenc", value: progressEntryProof)])
    }

    public var activitiesURL: URL {
        var url = URLComponents(string: "https://mobilelearn.chaoxing.com/v2/apis/active/student/activelist")!
        url.queryItems = [
            .init(name: "fid", value: "0"), .init(name: "courseId", value: courseID),
            .init(name: "classId", value: classID), .init(name: "showNotStartedActive", value: "0")
        ]
        return url.url!
    }

    public var activitiesWebsite: URL {
        var url = URLComponents(string: "https://mobilelearn.chaoxing.com/widget/pcpick/stu/index")!
        url.queryItems = [.init(name: "courseId", value: courseID), .init(name: "jclassId", value: classID)]
        return url.url!
    }

    private func makeURL(host: String, path: String) -> URL {
        var url = URLComponents()
        url.scheme = "https"
        url.host = host
        url.path = path
        url.queryItems = [
            URLQueryItem(name: "courseid", value: courseID), URLQueryItem(name: "clazzid", value: classID),
            URLQueryItem(name: "cpi", value: cpi), URLQueryItem(name: "ut", value: "s")
        ]
        return url.url!
    }
}

public struct StudyProgress: Codable, Equatable, Sendable {
    public let completed: Int
    public let total: Int

    public var fraction: Double? {
        guard completed >= 0, total > 0, completed <= total else { return nil }
        return Double(completed) / Double(total)
    }
}

public struct AcademicCourse: Codable, Identifiable, Sendable {
    public let code: String
    public let index: String
    public let name: String
    public let teacher: String
    public let slots: [AcademicSlot]
    public let kind: AcademicArrangement.Kind?
    public let credits: Double?
    public let category: String?

    public init(code: String, index: String, name: String, teacher: String, slots: [AcademicSlot],
                kind: AcademicArrangement.Kind? = nil, credits: Double? = nil, category: String? = nil) {
        self.code = code
        self.index = index
        self.name = name
        self.teacher = teacher
        self.slots = slots
        self.kind = kind
        self.credits = credits
        self.category = category
    }

    public var id: String { "\(index):\(code):\(name)" }
}

public struct AcademicArrangement: Codable, Identifiable, Sendable {
    public enum Kind: String, Codable, Sendable {
        case lab, practice

        public var title: String { self == .lab ? "实验" : "实践" }
    }

    public let id: String
    public let kind: Kind
    public let title: String
    public let timing: AcademicSlot
    public let timeText: String
    public let teacher: String
    public let batch: String
    public let note: String
}

public struct AcademicSlot: Codable, Identifiable, Sendable {
    public let weeks: String
    public let weekday: Int
    public let periods: [Int]
    public let room: String

    public init(weeks: String, weekday: Int, periods: [Int], room: String) {
        self.weeks = weeks
        self.weekday = weekday
        self.periods = periods
        self.room = room
    }

    public var id: String { "\(weekday):\(periods.map(String.init).joined(separator: ",")):\(weeks):\(room)" }

    public var periodRuns: [ClosedRange<Int>] {
        var runs: [ClosedRange<Int>] = []
        for period in Set(periods).sorted() where (1...20).contains(period) {
            if let previous = runs.last, previous.upperBound + 1 == period {
                runs[runs.count - 1] = previous.lowerBound...period
            } else {
                runs.append(period...period)
            }
        }
        return runs
    }

    public func includes(week: Int) -> Bool {
        guard week > 0 else { return false }
        let normalized = weeks.precomposedStringWithCompatibilityMapping.trimmingCharacters(in: .whitespacesAndNewlines)
        if normalized.isEmpty || normalized.contains("全周") || normalized.contains("每周") { return true }
        let separators = CharacterSet(charactersIn: ",，、;；")
        return normalized.components(separatedBy: separators).contains { part in
            let odd = part.contains("单"), even = part.contains("双")
            if odd != even && week.isMultiple(of: 2) != even { return false }
            let cleaned = part.replacingOccurrences(of: #"[第周单双\[\]()【】]"#, with: " ", options: .regularExpression)
                .replacingOccurrences(of: #"\s*[-~～—–至]\s*"#, with: "-", options: .regularExpression)
            return cleaned.split(whereSeparator: \.isWhitespace).contains { token in
                let limits = token.split(separator: "-", omittingEmptySubsequences: false)
                guard (1...2).contains(limits.count), let first = Int(limits[0]),
                      let last = Int(limits[limits.count - 1]), (1...53).contains(first), first <= last, last <= 53 else { return false }
                return first <= week && week <= last
            }
        }
    }
}

public struct AcademicExam: Codable, Identifiable, Sendable {
    public let code: String
    public let name: String
    public let date: String
    public let time: String
    public let room: String
    public let seat: String
    public let status: String

    public var id: String { "\(code):\(name):\(date):\(time)" }
}

private func captureGroups(_ expression: String, _ text: String) -> [String]? {
    let regex = try! NSRegularExpression(pattern: expression)
    let result = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
    return result.map { groups(in: text, from: $0) }
}

private func groups(in text: String, from match: NSTextCheckingResult) -> [String] {
    (1..<match.numberOfRanges).map { index in
        Range(match.range(at: index), in: text).map { String(text[$0]) } ?? ""
    }
}
