import CampusCore
import CampusDesign
import SwiftUI
import UniformTypeIdentifiers
#if os(iOS)
import AlarmKit
import CryptoKit
import EventKit
#endif

struct CampusScheduleDraft: Identifiable {
    let id: UUID
    let week: Int
    let origin: CampusScheduleEdit.Origin?
    let saved: Bool
    var name: String
    var room: String
    var day: Int
    var first: Int
    var last: Int
    var hidden: Bool

    init(week: Int, day: Int) {
        id = UUID()
        self.week = week
        origin = nil
        saved = false
        name = ""
        room = ""
        self.day = day
        first = 1
        last = 2
        hidden = false
    }

    init(entry: TimetableEntry, officialSlot: AcademicSlot, week: Int) {
        id = UUID()
        self.week = week
        origin = .init(courseID: entry.course.id, slotID: officialSlot.id, periods: entry.span)
        saved = false
        name = entry.course.name
        room = entry.slot.room
        day = entry.slot.weekday
        first = entry.first
        last = entry.last
        hidden = false
    }

    init(edit: CampusScheduleEdit) {
        id = edit.id
        week = edit.week
        origin = edit.origin
        saved = true
        name = edit.name
        room = edit.room
        day = edit.day
        first = edit.firstPeriod
        last = edit.lastPeriod
        hidden = edit.hidden
    }
}

struct CampusScheduleEditView: View {
    @Environment(\.dismiss) private var dismiss
    @State var draft: CampusScheduleDraft
    let onSave: (CampusScheduleEdit) async -> Void
    let onRemove: (UUID) async -> Void
    @State private var saving = false

    var body: some View {
        NavigationStack {
            Form {
                Section("第 \(draft.week) 教学周") {
                    TextField("名称", text: $draft.name).disabled(draft.origin != nil)
                    if draft.origin != nil {
                        Toggle("本周隐藏这次排课", isOn: $draft.hidden)
                    }
                    if !draft.hidden {
                        TextField("地点（选填）", text: $draft.room)
                        Picker("星期", selection: $draft.day) {
                            ForEach(1...7, id: \.self) { day in
                                Text("周" + ["一", "二", "三", "四", "五", "六", "日"][day - 1]).tag(day)
                            }
                        }
                        let maxPeriod = max(12, draft.first, draft.last)
                        Stepper("开始 · 第 \(draft.first) 节", value: $draft.first, in: 1...maxPeriod)
                        Stepper("结束 · 第 \(draft.last) 节", value: $draft.last, in: draft.first...maxPeriod)
                    }
                    Text("只调整本机课表。").font(.footnote)
                }
                if draft.saved {
                    Button(draft.origin == nil ? "删除日程" : "恢复教务安排", role: .destructive) {
                        saving = true
                        Task { await onRemove(draft.id); dismiss() }
                    }
                    .disabled(saving)
                }
            }
            .navigationTitle(draft.origin == nil ? "个人日程" : "调整本周排课")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        saving = true
                        let edit = CampusScheduleEdit(id: draft.id, week: draft.week, origin: draft.origin,
                            name: draft.name.trimmingCharacters(in: .whitespacesAndNewlines),
                            room: draft.room.trimmingCharacters(in: .whitespacesAndNewlines), day: draft.day,
                            firstPeriod: draft.first, lastPeriod: max(draft.first, draft.last), hidden: draft.hidden)
                        Task { await onSave(edit); dismiss() }
                    }
                    .disabled(saving || draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
        .onChange(of: draft.first) { _, first in draft.last = max(first, draft.last) }
    }
}

struct CampusScheduleCalendarView: View {
    @Environment(\.dismiss) private var dismiss
    let week: Int
    let entries: [TimetableEntry]
    let dateForDay: (Int) -> Date?
    @State private var lead = 15
    @State private var exporting = false
    @State private var syncing = false
    @State private var message: String?
    #if os(iOS)
    @AppStorage("campus.schedule.calendarID") private var calendarID = ""
    #endif

    private var events: [CampusCalendarFile.Event] {
        entries.compactMap { entry in
            guard let day = dateForDay(entry.slot.weekday) else { return nil }
            let startTime = CampusTeachingClock.times(period: entry.first, date: day).0
            let endTime = CampusTeachingClock.times(period: entry.last, date: day).1
            guard let start = CampusTeachingClock.date(on: day, clock: startTime),
                  let end = CampusTeachingClock.date(on: day, clock: endTime), start < end else { return nil }
            return .init(id: "\(Int(start.timeIntervalSince1970))-\(entry.id)", title: entry.course.name,
                         room: entry.slot.room, start: start, end: end)
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("第 \(week) 周 · \(events.count) 项") {
                    Picker("提前提醒", selection: $lead) {
                        ForEach([0, 5, 10, 15, 30, 60], id: \.self) {
                            Text($0 == 0 ? "上课时" : "\($0) 分钟").tag($0)
                        }
                    }
                    #if os(iOS)
                    Button(syncing ? "正在同步…" : "同步第 \(week) 周到系统日历") { Task { await sync() } }
                        .disabled(syncing || (events.isEmpty && calendarID.isEmpty) || dateForDay(1) == nil)
                    #endif
                    Button("导出 .ics") { exporting = true }.disabled(events.isEmpty)
                    Text("导出使用北京时间的课程时刻。重新同步会更新该周的科小喵课表日历。").font(.footnote)
                    if let message { Text(message).font(.footnote) }
                }
            }
            .navigationTitle("课表日历")
            .toolbar { Button("完成") { dismiss() }.disabled(syncing) }
        }
        .fileExporter(isPresented: $exporting, document: CampusCalendarFile(events: events, lead: lead),
                      contentType: CampusCalendarFile.type, defaultFilename: "科小喵-第\(week)周") { result in
            switch result {
            case .success: message = "已导出 .ics。"
            case .failure: message = "导出未完成。"
            }
        }
    }

    #if os(iOS)
    @MainActor private func sync() async {
        guard !syncing, let day = dateForDay(1) else { return }
        syncing = true
        defer { syncing = false }
        let ek = EKEventStore()
        do {
            guard try await ek.requestFullAccessToEvents() else {
                message = "请在系统设置中允许日历访问。"
                return
            }
            let calendar: EKCalendar
            if let existing = ek.calendar(withIdentifier: calendarID), existing.allowsContentModifications {
                calendar = existing
            } else {
                guard !events.isEmpty, let source = ek.defaultCalendarForNewEvents?.source else {
                    message = "没有可写入的日历账户。"
                    return
                }
                calendar = EKCalendar(for: .event, eventStore: ek)
                calendar.title = "科小喵课表"
                calendar.source = source
                try ek.saveCalendar(calendar, commit: true)
                calendarID = calendar.calendarIdentifier
            }
            let schoolCalendar = CampusTeachingClock.calendar
            let monday = schoolCalendar.startOfDay(for: day)
            guard let end = schoolCalendar.date(byAdding: .day, value: 7, to: monday) else { return }
            let current = ek.events(matching: ek.predicateForEvents(withStart: monday, end: end, calendars: [calendar]))
                .filter { $0.url?.scheme == "kexiaomiao" && $0.url?.host == "calendar" }
            for item in current { try ek.remove(item, span: .thisEvent, commit: false) }
            for item in events {
                let event = EKEvent(eventStore: ek)
                event.calendar = calendar
                event.title = item.title
                event.location = item.room
                event.startDate = item.start
                event.endDate = item.end
                event.timeZone = schoolCalendar.timeZone
                event.url = URL(string: "kexiaomiao://calendar/schedule")
                event.addAlarm(EKAlarm(relativeOffset: Double(-lead * 60)))
                try ek.save(event, span: .thisEvent, commit: false)
            }
            try ek.commit()
            message = "已同步 \(events.count) 项到「科小喵课表」。"
        } catch {
            ek.reset()
            message = "日历同步未完成，请检查权限后重试。"
        }
    }
    #endif
}

private struct CampusCalendarFile: FileDocument {
    struct Event {
        let id: String
        let title: String
        let room: String
        let start: Date
        let end: Date
    }

    static let type = UTType(filenameExtension: "ics") ?? .calendarEvent
    static var readableContentTypes: [UTType] { [type] }
    private let content: Data

    init(events: [Event], lead: Int) {
        let clock = DateFormatter()
        clock.locale = Locale(identifier: "en_US_POSIX")
        clock.timeZone = TimeZone(secondsFromGMT: 0)
        clock.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
        func escape(_ text: String) -> String {
            text.replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "\r\n", with: "\\n")
                .replacingOccurrences(of: "\n", with: "\\n")
                .replacingOccurrences(of: "\r", with: "\\n")
                .replacingOccurrences(of: ",", with: "\\,")
                .replacingOccurrences(of: ";", with: "\\;")
        }
        let timestamp = clock.string(from: .now)
        var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//KeXiaoMiao//Campus Schedule//CN", "CALSCALE:GREGORIAN"]
        for event in events {
            lines += ["BEGIN:VEVENT", "UID:\(escape(event.id))@kexiaomiao", "DTSTAMP:\(timestamp)",
                      "DTSTART:\(clock.string(from: event.start))", "DTEND:\(clock.string(from: event.end))",
                      "SUMMARY:\(escape(event.title))", "LOCATION:\(escape(event.room))",
                      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:\(escape(event.title))",
                      "TRIGGER:-PT\(lead)M", "END:VALARM", "END:VEVENT"]
        }
        lines.append("END:VCALENDAR")
        content = Data((lines.map(Self.fold).joined(separator: "\r\n") + "\r\n").utf8)
    }

    init(configuration: ReadConfiguration) throws { content = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: content) }

    private static func fold(_ line: String) -> String {
        var result = ""
        var width = 0
        for scalar in line.unicodeScalars {
            let size = String(scalar).utf8.count
            if width + size > 75 { result += "\r\n "; width = 1 }
            result.unicodeScalars.append(scalar)
            width += size
        }
        return result
    }
}

#if os(iOS)
@available(iOS 26.0, *)
struct CampusCourseAlarm: View {
    let entry: TimetableEntry
    let starts: Date
    @State private var existing = false
    @State private var working = false
    @State private var message: String?

    private struct Metadata: AlarmMetadata {}
    private var id: UUID {
        let bytes = Array(SHA256.hash(data: Data("\(starts.timeIntervalSince1970):\(entry.id)".utf8)))
        return UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
                           bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
    }

    var body: some View {
        if starts > Date() || existing {
            Button { Task { await update() } } label: {
                Label(existing ? "取消系统闹钟" : "设上课闹钟", systemImage: "alarm")
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(.bordered)
            .disabled(working)
            .task { existing = (try? AlarmManager.shared.alarms.contains { $0.id == id }) == true }
            if let message { Text(message).font(.footnote).foregroundStyle(.secondary) }
        }
    }

    @MainActor private func update() async {
        working = true
        defer { working = false }
        let manager = AlarmManager.shared
        do {
            if existing {
                try manager.cancel(id: id)
                existing = false
                message = "已取消闹钟。"
                return
            }
            let state = manager.authorizationState
            let authorized = state == .notDetermined ? try await manager.requestAuthorization() : state
            guard authorized == .authorized else {
                message = "请在系统设置中允许科小喵设置闹钟。"
                return
            }
            guard starts > Date() else { message = "这次课已经开始。"; return }
            let title = LocalizedStringResource(stringLiteral: entry.course.name)
            let alert: AlarmPresentation.Alert
            if #available(iOS 26.1, *) {
                alert = .init(title: title)
            } else {
                alert = .init(title: title, stopButton: .init(text: "停止", textColor: .white, systemImageName: "stop.circle"))
            }
            let attributes = AlarmAttributes<Metadata>(presentation: .init(alert: alert), tintColor: .indigo)
            _ = try await manager.schedule(id: id, configuration: .alarm(schedule: .fixed(starts), attributes: attributes))
            existing = true
            message = "已为这次上课设置闹钟。"
        } catch {
            message = "闹钟操作未完成，请稍后重试。"
        }
    }
}
#endif
