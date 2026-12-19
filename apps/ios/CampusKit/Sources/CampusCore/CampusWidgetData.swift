#if os(iOS)
import Foundation
import WidgetKit

public enum CampusWidgetData {
    public static let group: String = {
        let original = "group.top.qianze.campuscharge.ios"
        // AltStore appends the signing team's ID and records the granted groups in Info.plist.
        let signedGroups = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] ?? []
        return signedGroups.first { group in
            group.hasPrefix(original + ".") &&
                FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil
        } ?? original
    }()

    public struct Lesson: Codable, Identifiable, Equatable {
        public let id: String
        public let name: String
        public let room: String
        public let weekday: Int
        public let time: String

        public init(id: String, name: String, room: String, weekday: Int, time: String) {
            self.id = id
            self.name = name
            self.room = room
            self.weekday = weekday
            self.time = time
        }
    }

    public struct Exam: Codable, Equatable {
        public let name: String
        public let date: Date

        public init(name: String, date: Date) {
            self.name = name
            self.date = date
        }
    }

    public struct Schedule: Codable {
        public let week: Int
        public let monday: Date
        public let lessons: [Lesson]

        public init(week: Int, monday: Date, lessons: [Lesson]) {
            self.week = week
            self.monday = monday
            self.lessons = lessons
        }
    }

    public struct Electricity: Codable {
        public let remaining: Double
        public let readAt: Date

        public init(remaining: Double, readAt: Date = .now) {
            self.remaining = remaining
            self.readAt = readAt
        }
    }

    public enum Key: String { case schedule, exam, tasks, electricity, weekend, glass, opacity }

    public static var calendar: Calendar {
        var value = Calendar(identifier: .gregorian)
        value.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        value.firstWeekday = 2
        return value
    }

    public static func read<Value: Decodable>(_ key: Key, as type: Value.Type = Value.self) -> Value? {
        guard let data = UserDefaults(suiteName: group)?.data(forKey: key.rawValue) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    public static func write<Value: Encodable>(_ value: Value?, as key: Key) {
        guard let defaults = UserDefaults(suiteName: group) else { return }
        let encoded = value.flatMap { try? JSONEncoder().encode($0) }
        guard defaults.data(forKey: key.rawValue) != encoded else { return }
        if let encoded { defaults.set(encoded, forKey: key.rawValue) }
        else { defaults.removeObject(forKey: key.rawValue) }
        WidgetCenter.shared.reloadAllTimelines()
    }
}
#endif
