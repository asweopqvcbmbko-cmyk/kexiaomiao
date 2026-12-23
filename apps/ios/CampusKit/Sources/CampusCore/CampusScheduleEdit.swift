import Foundation

public struct CampusScheduleEdit: Codable, Identifiable, Sendable {
    public struct Origin: Codable, Equatable, Sendable {
        public let courseID: String
        public let slotID: String
        public let periods: [Int]

        public init(courseID: String, slotID: String, periods: ClosedRange<Int>) {
            self.courseID = courseID
            self.slotID = slotID
            self.periods = Array(periods)
        }
    }

    public let id: UUID
    public let week: Int
    public let origin: Origin?
    public let name: String
    public let room: String
    public let day: Int
    public let firstPeriod: Int
    public let lastPeriod: Int
    public let hidden: Bool

    public init(id: UUID = UUID(), week: Int, origin: Origin?, name: String, room: String,
                day: Int, firstPeriod: Int, lastPeriod: Int, hidden: Bool = false) {
        self.id = id
        self.week = week
        self.origin = origin
        self.name = name
        self.room = room
        self.day = day
        self.firstPeriod = firstPeriod
        self.lastPeriod = lastPeriod
        self.hidden = hidden
    }

    public static func apply(_ edits: [Self], to courses: [AcademicCourse]) -> [AcademicCourse] {
        guard !edits.isEmpty else { return courses }
        let valid = edits.filter {
            (1...53).contains($0.week) && (1...7).contains($0.day) &&
                (1...20).contains($0.firstPeriod) && ($0.firstPeriod...20).contains($0.lastPeriod)
        }
        let retimed = courses.map { course in
            let affecting = valid.filter { $0.origin?.courseID == course.id }
            guard !affecting.isEmpty else { return course }
            let slots = course.slots.flatMap { slot -> [AcademicSlot] in
                let overrides = affecting.filter { $0.origin?.slotID == slot.id && slot.includes(week: $0.week) }
                guard !overrides.isEmpty else { return [slot] }
                let weeks = Set(overrides.map(\.week))
                var result: [AcademicSlot] = []
                let unchanged = (1...53).filter { !weeks.contains($0) && slot.includes(week: $0) }
                if !unchanged.isEmpty {
                    result.append(.init(weeks: unchanged.map(String.init).joined(separator: ","), weekday: slot.weekday,
                                        periods: slot.periods, room: slot.room))
                }
                for week in weeks.sorted() {
                    let removed = Set(overrides.filter { $0.week == week }.flatMap { $0.origin?.periods ?? [] })
                    let kept = slot.periods.filter { !removed.contains($0) }
                    if !kept.isEmpty {
                        result.append(.init(weeks: String(week), weekday: slot.weekday, periods: kept, room: slot.room))
                    }
                }
                return result
            }
            return AcademicCourse(code: course.code, index: course.index, name: course.name, teacher: course.teacher,
                                  slots: slots, kind: course.kind, credits: course.credits, category: course.category)
        }
        let additional = valid.compactMap { edit -> AcademicCourse? in
            guard !edit.hidden, !edit.name.isEmpty else { return nil }
            let original = edit.origin.flatMap { origin in
                courses.first { $0.id == origin.courseID && $0.slots.contains { $0.id == origin.slotID && $0.includes(week: edit.week) } }
            }
            guard edit.origin == nil || original != nil else { return nil }
            let slot = AcademicSlot(weeks: String(edit.week), weekday: edit.day,
                                    periods: Array(edit.firstPeriod...edit.lastPeriod), room: edit.room)
            return AcademicCourse(code: original?.code ?? "", index: "personal-\(edit.id.uuidString)", name: edit.name,
                                  teacher: original?.teacher ?? "", slots: [slot], kind: original?.kind,
                                  credits: original?.credits, category: original?.category)
        }
        return retimed + additional
    }
}
