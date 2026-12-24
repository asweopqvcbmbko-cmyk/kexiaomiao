import Foundation

public enum CampusTeachingClock {
    public static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        calendar.firstWeekday = 2
        return calendar
    }

    public static func teachingWeek(at date: Date, anchorWeek: Int, anchorDate: Date) -> Int? {
        let calendar = Self.calendar
        guard let start = calendar.dateInterval(of: .weekOfYear, for: anchorDate)?.start,
              let monday = calendar.dateInterval(of: .weekOfYear, for: date)?.start,
              let days = calendar.dateComponents([.day], from: start, to: monday).day else { return nil }
        let week = anchorWeek + days / 7
        return (1...53).contains(week) ? week : nil
    }

    public static func stableCalendarWeek(at date: Date) -> Int? {
        guard let anchor = calendar.date(from: DateComponents(year: 2026, month: 11, day: 2)),
              let week = teachingWeek(at: date, anchorWeek: 10, anchorDate: anchor),
              (1...20).contains(week) else { return nil }
        return week
    }

    public static func weekday(at date: Date) -> Int {
        (calendar.component(.weekday, from: date) + 5) % 7 + 1
    }

    public static func times(period: Int, date: Date) -> (String, String) {
        let morning = [("08:00", "08:45"), ("08:55", "09:40"), ("10:00", "10:45"), ("10:55", "11:40")]
        let summer = [("14:30", "15:15"), ("15:20", "16:05"), ("16:25", "17:10"), ("17:20", "18:05"),
                      ("18:10", "18:55"), ("19:30", "20:15"), ("20:20", "21:05"), ("21:10", "21:55")]
        let winter = [("14:00", "14:45"), ("14:50", "15:35"), ("15:55", "16:40"), ("16:50", "17:35"),
                      ("17:40", "18:25"), ("19:00", "19:45"), ("19:50", "20:35"), ("20:40", "21:25")]
        let month = calendar.component(.month, from: date)
        let bells = morning + ((5...9).contains(month) ? summer : winter)
        return (1...bells.count).contains(period) ? bells[period - 1] : ("", "")
    }

    public static func date(on day: Date, clock: String) -> Date? {
        let components = clock.split(separator: ":").compactMap { Int($0) }
        guard components.count == 2, (0...23).contains(components[0]), (0...59).contains(components[1]) else { return nil }
        return calendar.date(bySettingHour: components[0], minute: components[1], second: 0, of: day)
    }
}

public struct CampusClassSession: Codable, Hashable, Identifiable, Sendable {
    public struct Segment: Codable, Hashable, Sendable {
        public let period: Int
        public let start: Date
        public let end: Date
    }

    public enum Phase: String, Codable, Hashable, Sendable {
        case upcoming, lesson, breakTime, ended

        public var title: String {
            switch self {
            case .upcoming: return "即将上课"
            case .lesson: return "正在上课"
            case .breakTime: return "课间休息"
            case .ended: return "课程已结束"
            }
        }
    }

    public let courseID: String
    public let name: String
    public let room: String
    public private(set) var segments: [Segment]

    private enum CodingKeys: String, CodingKey { case courseID, name, room, segments }

    private init(courseID: String, name: String, room: String, segments: [Segment]) {
        self.courseID = courseID
        self.name = name
        self.room = room
        self.segments = segments
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        let segments = try values.decode([Segment].self, forKey: .segments)
        guard !segments.isEmpty, segments.allSatisfy({ $0.start < $0.end }),
              zip(segments, segments.dropFirst()).allSatisfy({ pair in pair.0.end <= pair.1.start }) else {
            throw DecodingError.dataCorruptedError(forKey: .segments, in: values, debugDescription: "Invalid class session intervals")
        }
        self.init(courseID: try values.decode(String.self, forKey: .courseID),
                  name: try values.decode(String.self, forKey: .name), room: try values.decode(String.self, forKey: .room),
                  segments: segments)
    }

    public var id: String { "\(Int(start.timeIntervalSince1970)):\(courseID)" }
    public var start: Date { segments[0].start }
    public var end: Date { segments[segments.count - 1].end }
    public var day: Date { CampusTeachingClock.calendar.startOfDay(for: start) }
    public var url: URL {
        var components = URLComponents(string: "kexiaomiao://academic/schedule")!
        components.queryItems = [
            .init(name: "day", value: String(Int(day.timeIntervalSince1970))),
            .init(name: "course", value: courseID),
            .init(name: "period", value: String(segments[0].period))
        ]
        return components.url!
    }

    public func phase(at now: Date) -> (kind: Phase, interval: ClosedRange<Date>?) {
        if now < start { return (.upcoming, nil) }
        if now >= end { return (.ended, nil) }
        for (index, segment) in segments.enumerated() where now < segment.end {
            if now < segment.start && index > 0 { return (.breakTime, segments[index - 1].end...segment.start) }
            return (.lesson, segment.start...segment.end)
        }
        return (.ended, nil)
    }

    public func boundaries(after date: Date) -> [Date] {
        Array(Set(segments.flatMap { [$0.start, $0.end] })).filter { $0 > date }.sorted()
    }

    public static func sessions(courses: [AcademicCourse], week: Int, day: Date) -> [Self] {
        let weekday = CampusTeachingClock.weekday(at: day)
        let raw = courses.flatMap { course in
            course.slots.filter { $0.weekday == weekday && $0.includes(week: week) }.flatMap { slot in
                Set(slot.periods).sorted().compactMap { period -> Self? in
                    let (first, last) = CampusTeachingClock.times(period: period, date: day)
                    guard let start = CampusTeachingClock.date(on: day, clock: first),
                          let end = CampusTeachingClock.date(on: day, clock: last), end > start else { return nil }
                    return Self(courseID: course.id, name: course.name, room: slot.room,
                                segments: [Segment(period: period, start: start, end: end)])
                }
            }
        }
        let byCourse = Dictionary(grouping: raw, by: \.courseID)
        return byCourse.values.flatMap { sessions -> [Self] in
            var output: [Self] = []
            var seen: Set<String> = []
            for session in sessions.sorted(by: { ($0.start, $0.room) < ($1.start, $1.room) }) where seen.insert(session.id).inserted {
                if let last = output.indices.last, output[last].room == session.room,
                   (0...30 * 60).contains(session.start.timeIntervalSince(output[last].end)) {
                    output[last].segments += session.segments
                } else {
                    output.append(session)
                }
            }
            return output
        }.sorted { ($0.start, $0.courseID) < ($1.start, $1.courseID) }
    }
}

#if os(iOS)
import ActivityKit
import AppIntents
import UserNotifications

public struct EndCampusClassActivityIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "取消本次提醒"
    @Parameter(title: "课程实况") public var sessionID: String

    public init() {}
    public init(sessionID: String) { self.sessionID = sessionID }

    public func perform() async throws -> some IntentResult {
        CampusClassActivityAttributes.markStopped(sessionID)
        for activity in Activity<CampusClassActivityAttributes>.activities where activity.attributes.session.id == sessionID {
            let session = activity.attributes.session
            let identifiers = session.segments.map {
                CampusClassActivityAttributes.notificationID(day: session.day, period: $0.period, name: session.name)
            }
            let center = UNUserNotificationCenter.current()
            center.removePendingNotificationRequests(withIdentifiers: identifiers)
            center.removeDeliveredNotifications(withIdentifiers: identifiers)
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        return .result()
    }
}

public struct CampusClassActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public let phase: CampusClassSession.Phase
        public let interval: ClosedRange<Date>?
        public let compactRoom: Bool?
        public let showProgress: Bool?
        public let showBreakCountdown: Bool?
        public let showActions: Bool?

        public init(session: CampusClassSession, now: Date, leadMinutes: Int, compactRoom: Bool = false,
                    showProgress: Bool = true, showBreakCountdown: Bool = true, showActions: Bool = true) {
            let stage = session.phase(at: now)
            phase = stage.kind
            interval = stage.kind == .upcoming ? session.start.addingTimeInterval(-Double(max(1, leadMinutes) * 60))...session.start : stage.interval
            self.compactRoom = compactRoom
            self.showProgress = showProgress
            self.showBreakCountdown = showBreakCountdown
            self.showActions = showActions
        }
    }

    public let session: CampusClassSession
    public let startsAt: Date
    private static let stoppedKey = "campus.classActivity.stopped"
    public static let notificationPrefix = "campus.academic.course."
    public static let focusHelpURL = URL(string: "kexiaomiao://academic/focus-help")!

    public static func notificationID(day: Date, period: Int, name: String) -> String {
        let start = CampusTeachingClock.calendar.startOfDay(for: day)
        return notificationPrefix + "\(Int(start.timeIntervalSince1970)):\(period):\(name)"
    }

    public init(session: CampusClassSession, startsAt: Date) {
        self.session = session
        self.startsAt = startsAt
    }

    public static var stoppedSessions: Set<String> {
        Set(UserDefaults(suiteName: CampusWidgetData.group)?.stringArray(forKey: stoppedKey) ?? [])
    }

    public static func markStopped(_ sessionID: String) {
        let defaults = UserDefaults(suiteName: CampusWidgetData.group)
        let previous = defaults?.stringArray(forKey: stoppedKey) ?? []
        defaults?.set(Array((previous.filter { $0 != sessionID } + [sessionID]).suffix(32)), forKey: stoppedKey)
    }

    public static func clearStoppedSessions() {
        UserDefaults(suiteName: CampusWidgetData.group)?.removeObject(forKey: stoppedKey)
    }
}

public extension CampusClassSession {
    static func preview(at date: Date) -> Self {
        Self(courseID: "activity-preview", name: "高等数学（实况预览）", room: "教室示例",
             segments: [Segment(period: 1, start: date.addingTimeInterval(60), end: date.addingTimeInterval(120)),
                        Segment(period: 2, start: date.addingTimeInterval(135), end: date.addingTimeInterval(195))])
    }
}
#endif
