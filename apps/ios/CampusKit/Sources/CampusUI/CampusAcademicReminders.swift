#if os(iOS)
import SwiftUI
import ActivityKit
import UIKit
import UserNotifications
import CampusCore
import CampusDesign

@MainActor
public final class CampusAcademicReminders {
    static let shared = CampusAcademicReminders()
    nonisolated public static let coursePrefix = CampusClassActivityAttributes.notificationPrefix
    nonisolated public static let examPrefix = "campus.academic.exam."
    nonisolated public static let morningPrefix = "campus.academic.morning."
    nonisolated public static let eveningPrefix = "campus.academic.evening."
    nonisolated public static let reviewPrefix = "campus.academic.review."
    nonisolated public static let studyPrefix = "campus.academic.study."
    public static let openRequestKey = "campus.academic.reminderRoute"
    static let courseKey = "campus.reminder.course"
    static let examKey = "campus.reminder.exam"
    static let reviewKey = "campus.reminder.examReview"
    static let morningKey = "campus.reminder.morning"
    static let studyKey = "campus.reminder.study"
    static let courseLeadKey = "campus.reminder.courseLead"
    static let morningMinutesKey = "campus.reminder.morningMinutes"
    static let eveningKey = "campus.reminder.evening"
    static let eveningMinutesKey = "campus.reminder.eveningMinutes"
    nonisolated static let masterKey = "campus.reminder.localEnabled"

    nonisolated static var localEnabled: Bool {
        UserDefaults.standard.object(forKey: masterKey) as? Bool ?? true
    }

    private struct Reminder {
        let id: String
        let date: Date
        let title: String
        let body: String
    }

    private var syncTask: Task<Void, Never>?
    private var courses: [AcademicCourse]?
    private var exams: [AcademicExam]?
    private var reviewResources: [HekehuiCatalog.ResourceItem]?
    private var week: Int?
    private var studyDeadlines: [(task: StudyTask, date: Date)]?

    private init() {}

    func update(courses: [AcademicCourse]?, exams: [AcademicExam]?, week: Int?, clear: Bool = false) {
        self.courses = clear ? [] : courses
        self.exams = clear ? [] : exams
        self.week = week
        scheduleSync()
    }

    func updateStudy(_ items: [(task: StudyTask, date: Date)]?) {
        if let items { studyDeadlines = items }
        scheduleSync()
    }

    func reschedule() { scheduleSync() }

    func updateResourceCatalog(_ items: [HekehuiCatalog.ResourceItem]) {
        guard items != reviewResources else { return }
        reviewResources = items
        scheduleSync()
    }

    private func scheduleSync() {
        let previous = syncTask
        previous?.cancel()
        syncTask = Task {
            await previous?.value
            guard !Task.isCancelled else { return }
            await sync()
        }
    }

    private func sync() async {
        let center = UNUserNotificationCenter.current()
        let defaults = UserDefaults.standard
        let schedulingCourses = Self.localEnabled && defaults.bool(forKey: Self.courseKey)
        let schedulingExams = Self.localEnabled && defaults.bool(forKey: Self.examKey)
        let schedulingReview = Self.localEnabled && defaults.bool(forKey: Self.reviewKey)
        let replaceReview = !schedulingReview || reviewResources != nil
        let schedulingMorning = Self.localEnabled && defaults.bool(forKey: Self.morningKey)
        let schedulingEvening = Self.localEnabled && defaults.bool(forKey: Self.eveningKey)
        let schedulingStudy = Self.localEnabled && defaults.bool(forKey: Self.studyKey)
        let scheduleAvailable = courses != nil && (week != nil || courses?.isEmpty == true)
        // Keep existing notifications when a transient sync error leaves one feed unavailable.
        let replace = [
            (Self.coursePrefix, !schedulingCourses || scheduleAvailable),
            (Self.examPrefix, !schedulingExams || exams != nil),
            (Self.reviewPrefix + "school:", !schedulingReview || (replaceReview && exams != nil)),
            (Self.reviewPrefix + "study:", !schedulingReview || (replaceReview && studyDeadlines != nil)),
            (Self.morningPrefix, !schedulingMorning || scheduleAvailable || exams != nil),
            (Self.eveningPrefix, !schedulingEvening || scheduleAvailable),
            (Self.studyPrefix + "work:", studyDeadlines != nil || !schedulingStudy),
            (Self.studyPrefix + "exam:", studyDeadlines != nil || !schedulingExams)
        ].filter(\.1).map(\.0)
        guard !replace.isEmpty else { return }
        let existing = await center.pendingNotificationRequests()
        guard !Task.isCancelled else { return }
        let old = existing.filter { request in replace.contains { request.identifier.hasPrefix($0) } }
        let settings = await center.notificationSettings()
        guard !Task.isCancelled else { return }
        guard [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus) else {
            center.removePendingNotificationRequests(withIdentifiers: old.map(\.identifier))
            return
        }

        let now = Date()
        let upcomingExams = scheduledExams(exams ?? [], after: now)
        var reminders: [Reminder] = []
        if schedulingExams { reminders += examReminders(upcomingExams) }
        if schedulingReview, let reviewResources {
            reminders += reviewReminders(school: upcomingExams, resources: reviewResources, now: now)
        }
        reminders += studyReminders(after: now, workEnabled: schedulingStudy, examEnabled: schedulingExams)
        if schedulingCourses || schedulingMorning {
            reminders += courseReminders(courses: courses, week: week, upcomingExams: upcomingExams, now: now,
                                         coursesEnabled: schedulingCourses, morningEnabled: schedulingMorning)
        }
        if schedulingEvening, let courses, let week {
            reminders += eveningReminders(courses: courses, week: week, now: now)
        }
        var seen: Set<String> = []
        let limit = max(0, min(48, 60 - (existing.count - old.count)))
        let scheduled = reminders.filter { $0.date.timeIntervalSince(now) > 15 && seen.insert($0.id).inserted }
            .sorted { ($0.date, $0.id) < ($1.date, $1.id) }.prefix(limit)
        let keep = Set(scheduled.map(\.id))
        center.removePendingNotificationRequests(withIdentifiers: old.map(\.identifier).filter { !keep.contains($0) })
        for item in scheduled {
            guard !Task.isCancelled else { return }
            let remaining = item.date.timeIntervalSinceNow
            guard remaining > 1 else { continue }
            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: remaining, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: item.id, content: content, trigger: trigger))
        }
    }

    private func eveningReminders(courses: [AcademicCourse], week: Int, now: Date) -> [Reminder] {
        let calendar = TimetableEntry.calendar
        let today = calendar.startOfDay(for: now)
        let weekday = TimetableEntry.weekday(at: today)
        let minutes = min(1439, max(0, UserDefaults.standard.object(forKey: Self.eveningMinutesKey) as? Int ?? 1320))
        return (0..<6).compactMap { offset in
            guard let day = calendar.date(byAdding: .day, value: offset, to: today),
                  let tomorrow = calendar.date(byAdding: .day, value: 1, to: day),
                  let trigger = calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: day),
                  let first = TimetableEntry.today(courses, week: week + (weekday + offset) / 7, at: tomorrow).first else { return nil }
            let start = TimetableEntry.times(period: first.first, date: tomorrow).0
            return Reminder(id: Self.eveningPrefix + String(Int(day.timeIntervalSince1970)), date: trigger,
                            title: "明日课程 · 检查闹钟", body: "\(start) \(first.course.name) \(first.slot.room)")
        }
    }

    private func reviewReminders(school: [(exam: AcademicExam, date: Date)],
                                 resources: [HekehuiCatalog.ResourceItem], now: Date) -> [Reminder] {
        let exams = school.map { (id: "school:" + $0.exam.id, course: $0.exam.name, date: $0.date) }
        let online = (studyDeadlines ?? []).filter { $0.task.kind == .exam }.map {
            (id: "study:" + $0.task.id, course: $0.task.course.isEmpty ? $0.task.title : $0.task.course, date: $0.date)
        }
        var seen = Set<String>()
        return (exams + online).flatMap { exam -> [Reminder] in
            guard exam.date > now, exam.date.timeIntervalSince(now) <= 30 * 86400,
                  seen.insert(exam.course + String(Int(exam.date.timeIntervalSince1970 / 86400))).inserted,
                  let resource = HekehuiCatalog.matchingResources(exam.course, in: resources).first else { return [] }
            return [7, 3].compactMap { days in
                guard let date = CampusTeachingClock.calendar.date(byAdding: .day, value: -days, to: exam.date),
                      date > now else { return nil }
                return Reminder(id: Self.reviewPrefix + "\(exam.id):\(days)", date: date,
                                title: "考前复习 · \(exam.course)", body: "河科汇资料 · \(resource.title)")
            }
        }
    }

    private func studyReminders(after now: Date, workEnabled: Bool, examEnabled: Bool) -> [Reminder] {
        (studyDeadlines ?? []).flatMap { task, date -> [Reminder] in
            let exam = task.kind == .exam
            let horizon = Double((exam ? 30 : 14) * 86400)
            guard (exam ? examEnabled : workEnabled), date > now, date.timeIntervalSince(now) <= horizon else { return [] }
            return [24, 2].map { hours in
                let title = exam ? "学习通考试 · \(task.title)" : "作业即将截止 · \(task.title)"
                let body = [task.course, "还有 \(hours) 小时截止"].filter { !$0.isEmpty }.joined(separator: " · ")
                return Reminder(id: Self.studyPrefix + "\(task.id):\(hours)", date: date.addingTimeInterval(-Double(hours * 3600)),
                                title: title, body: body)
            }
        }
    }

    private func scheduledExams(_ exams: [AcademicExam], after now: Date) -> [(exam: AcademicExam, date: Date)] {
        let formatter = DateFormatter()
        formatter.calendar = TimetableEntry.calendar
        formatter.timeZone = TimetableEntry.calendar.timeZone
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        let horizon = now.addingTimeInterval(30 * 86400)
        return exams.compactMap { exam in
            let normalizedTime = exam.time.precomposedStringWithCompatibilityMapping
            guard let day = formatter.date(from: exam.date),
                  let range = normalizedTime.range(of: #"\b\d{1,2}:\d{2}\b"#, options: .regularExpression),
                  let start = CampusTeachingClock.date(on: day, clock: String(normalizedTime[range])), start > now, start <= horizon else { return nil }
            return (exam, start)
        }.sorted { $0.date < $1.date }
    }

    private func examReminders(_ exams: [(exam: AcademicExam, date: Date)]) -> [Reminder] {
        exams.flatMap { exam, date in
            [(24, "明天开考"), (1, "1 小时后开考")].map { hours, label in
                let body = [label, exam.date, exam.time, exam.room, exam.seat.isEmpty ? "" : "座位 \(exam.seat)"]
                    .filter { !$0.isEmpty }.joined(separator: " · ")
                return Reminder(id: Self.examPrefix + "\(exam.id):\(hours)", date: date.addingTimeInterval(-Double(hours * 3600)),
                                title: "考试提醒 · \(exam.name)", body: body)
            }
        }
    }

    private func courseReminders(courses: [AcademicCourse]?, week: Int?, upcomingExams: [(exam: AcademicExam, date: Date)],
                                 now: Date, coursesEnabled: Bool, morningEnabled: Bool) -> [Reminder] {
        let calendar = TimetableEntry.calendar
        let today = calendar.startOfDay(for: now)
        let weekday = TimetableEntry.weekday(at: today)
        let defaults = UserDefaults.standard
        let lead = min(60, max(0, defaults.object(forKey: Self.courseLeadKey) as? Int ?? 15))
        let morningMinutes = min(1439, max(0, defaults.object(forKey: Self.morningMinutesKey) as? Int ?? 450))
        let morningClock = String(format: "%02d:%02d", morningMinutes / 60, morningMinutes % 60)
        let stopped = CampusClassActivityAttributes.stoppedSessions
        return (0..<7).flatMap { offset -> [Reminder] in
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { return [] }
            let weekNumber = week.map { $0 + (weekday - 1 + offset) / 7 }
            let lessons = TimetableEntry.today(courses, week: weekNumber, at: day)
            let dayID = String(Int(day.timeIntervalSince1970))
            var result: [Reminder] = []
            if coursesEnabled {
                let cancelled = weekNumber.flatMap { number in
                    stopped.isEmpty ? nil : courses.map { CampusClassSession.sessions(courses: $0, week: number, day: day) }
                }?.filter { stopped.contains($0.id) } ?? []
                result += lessons.compactMap { entry in
                    let time = TimetableEntry.times(period: entry.first, date: day).0
                    guard let start = CampusTeachingClock.date(on: day, clock: time) else { return nil }
                    let trigger = start.addingTimeInterval(-Double(lead * 60))
                    guard !cancelled.contains(where: { $0.courseID == entry.course.id && $0.room == entry.slot.room &&
                        $0.segments.contains { $0.start == start } }),
                        !CampusClassLiveActivity.shared.covers(entry, on: day, trigger: trigger) else { return nil }
                    let text = [time + " 开课", entry.periods, entry.slot.room].filter { !$0.isEmpty }.joined(separator: " · ")
                    return Reminder(id: CampusClassActivityAttributes.notificationID(day: day, period: entry.first, name: entry.course.name),
                                    date: trigger, title: "即将上课 · \(entry.course.name)", body: text)
                }
            }
            if morningEnabled, let morning = CampusTeachingClock.date(on: day, clock: morningClock) {
                var lines: [String] = []
                if let first = lessons.first {
                    let time = TimetableEntry.times(period: first.first, date: day).0
                    lines.append("今日 \(lessons.count) 段课，首节 \(time) \(first.course.name)")
                } else if weekNumber != nil, let courses, !courses.isEmpty { lines.append("今日无课") }
                if let exam = upcomingExams.first(where: { $0.date > morning && $0.date.timeIntervalSince(morning) <= 7 * 86400 }) {
                    lines.append((calendar.isDate(exam.date, inSameDayAs: day) ? "今日考试 " : "近期考试 ") + exam.exam.name)
                }
                if !lines.isEmpty {
                    let title = weekNumber.map { "科小喵早报 · 第 \($0) 周" } ?? "科小喵早报"
                    result.append(Reminder(id: Self.morningPrefix + dayID, date: morning, title: title, body: lines.joined(separator: "\n")))
                }
            }
            return result
        }
    }
}

struct CampusAcademicReminderSettings: View {
    @Environment(\.theme) private var theme
    @Environment(\.academicController) private var academic
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @AppStorage(CampusAcademicReminders.masterKey) private var enabled = true
    @AppStorage(CampusAcademicReminders.courseKey) private var course = false
    @AppStorage(CampusClassLiveActivity.key) private var liveClass = false
    @AppStorage(CampusClassLiveActivity.compactRoomKey) private var compactRoom = false
    @AppStorage(CampusClassLiveActivity.progressKey) private var progress = true
    @AppStorage(CampusClassLiveActivity.breakKey) private var breakCountdown = true
    @AppStorage(CampusClassLiveActivity.actionsKey) private var actions = true
    @AppStorage(CampusAcademicReminders.examKey) private var exam = false
    @AppStorage(CampusAcademicReminders.reviewKey) private var review = false
    @AppStorage(CampusAcademicReminders.morningKey) private var morning = false
    @AppStorage(CampusAcademicReminders.eveningKey) private var evening = false
    @AppStorage(CampusAcademicReminders.studyKey) private var study = false
    @AppStorage(CampusAcademicReminders.courseLeadKey) private var lead = 15
    @AppStorage(CampusAcademicReminders.morningMinutesKey) private var morningMinutes = 450
    @AppStorage(CampusAcademicReminders.eveningMinutesKey) private var eveningMinutes = 1320
    @AppStorage(CampusPowerAlert.enabledKey) private var power = false
    @AppStorage(CampusPowerAlert.thresholdKey) private var powerThreshold = 10
    @State private var authorizing = false
    @State private var message: String?
    @State private var permission = UNAuthorizationStatus.notDetermined
    @State private var activityAllowed = false
    @State private var scheduled = 0
    @State private var nextReminder: String?
    @State private var previewing = false

    private var notificationsAllowed: Bool { [.authorized, .provisional, .ephemeral].contains(permission) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            group {
                Toggle(isOn: master) {
                    CampusSettingLabel(title: "校园本地提醒", detail: notificationsAllowed ?
                                       "已排程 \(scheduled) 项提醒 · iOS 本地通知" : "开启后可接收课程、考试和校园提醒")
                }
                if let nextReminder, enabled && notificationsAllowed {
                    Divider()
                    HStack {
                        Text("下一条").font(.campus(11, .bold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 8).padding(.vertical, 4).background(theme.irisTint, in: Capsule())
                        Text(nextReminder).font(.campus(12.5)).foregroundStyle(theme.grey)
                    }
                }
            }
            group("课前提醒") {
                Toggle("课程提醒", isOn: permissionBinding($course)).disabled(!enabled)
                Divider()
                Picker("提前提醒时间", selection: $lead) {
                    ForEach(Array(Set([0, 5, 10, 15, 20, 30, 60, lead])).sorted(), id: \.self) { value in
                        Text(value == 0 ? "上课时" : "\(value) 分钟").tag(value)
                    }
                }
                .disabled(!course && !liveClass)
                Divider()
                Picker("通知样式", selection: $liveClass) {
                    Text("普通通知").tag(false)
                    Text("实况活动").tag(true)
                }
                Divider()
                Picker("岛上缩略态", selection: $compactRoom) {
                    Text("倒计时").tag(false)
                    Text("教室").tag(true)
                }
                .disabled(!liveClass)
            }
            group("课程实况活动") {
                Toggle(isOn: $actions) {
                    CampusSettingLabel(title: "实况活动按钮", detail: "在锁屏与展开的灵动岛显示取消本次提醒和勿扰设置。")
                }
                Divider()
                Toggle(isOn: $progress) {
                    CampusSettingLabel(title: "上课进度", detail: "显示当前课时的进度条。")
                }
                Divider()
                Toggle(isOn: $breakCountdown) {
                    CampusSettingLabel(title: "课间倒计时", detail: "课间显示距离下一节上课的时间。")
                }
                Divider()
                Button(action: openAppSettings) {
                    HStack {
                        CampusSettingLabel(title: "实况活动权限", detail: "在锁屏和支持的 iPhone 灵动岛显示课程实况。")
                        Spacer()
                        Text(activityAllowed ? "已开启" : "未开启").foregroundStyle(theme.grey)
                        CampusIcon(.arrow, size: 13, color: theme.faint)
                    }
                }
                .buttonStyle(.plain)
                Text(activitySchedulingNote).font(.campus(12)).foregroundStyle(theme.grey)
            }
            group("明日课程") {
                Toggle(isOn: permissionBinding($evening)) {
                    CampusSettingLabel(title: "睡前提醒", detail: "明天有课时提醒检查闹钟。")
                }
                .disabled(!enabled)
                Divider()
                DatePicker("提醒时间", selection: clock($eveningMinutes), displayedComponents: .hourAndMinute)
                    .environment(\.timeZone, TimetableEntry.calendar.timeZone)
                    .disabled(!evening || !enabled)
            }
            group("校园通知与待办") {
                Toggle("考试倒计时提醒", isOn: permissionBinding($exam))
                Divider()
                Toggle(isOn: permissionBinding($review)) {
                    CampusSettingLabel(title: "河科汇考前复习提醒", detail: "匹配到复习资料时，在考试前 7 天和 3 天提醒。")
                }
                Divider()
                Toggle("学习通作业截止提醒", isOn: permissionBinding($study))
                Divider()
                Toggle(isOn: permissionBinding($power)) {
                    CampusSettingLabel(title: "低电量预警", detail: "更新宿舍电表读数后检查余量。")
                }
                Divider()
                Stepper("低电量预警阈值 · \(powerThreshold) 度", value: $powerThreshold, in: 1...100)
                    .disabled(!power)
                Divider()
                Toggle("每日早报", isOn: permissionBinding($morning))
                Divider()
                DatePicker("每日早报时间", selection: clock($morningMinutes), displayedComponents: .hourAndMinute)
                    .environment(\.timeZone, TimetableEntry.calendar.timeZone)
                    .disabled(!morning)
            }
            .disabled(!enabled)
            group("系统设置与测试") {
                CampusSettingLabel(title: "专注模式", detail: "上课勿扰可在系统的「专注模式」或快捷指令中设置。")
                Divider()
                HStack(spacing: 8) {
                    CampusGlassAction(notificationsAllowed ? "通知设置" : "开启系统通知", fullWidth: true) {
                        if permission == .notDetermined { Task { _ = await requestPermission() } }
                        else { openNotificationSettings() }
                    }
                    CampusGlassAction("10 秒通知测试", fullWidth: true) { Task { await sendTest() } }
                }
                CampusGlassAction(previewing ? "正在启动…" : "测试实况活动", icon: .bolt, prominent: true, fullWidth: true) {
                    Task { await previewActivity() }
                }
                .disabled(previewing)
                if let message { Text(message).font(.campus(12.5)).foregroundStyle(theme.grey) }
            }
        }
        .font(.campus(14))
        .tint(theme.iris)
        .task(id: phase) { if phase == .active { await readStatus() } }
        .task(id: reminderPreferences) {
            if let academic { academic.syncReminders() }
            else { CampusAcademicReminders.shared.reschedule() }
            do { try await Task.sleep(for: .milliseconds(550)) } catch { return }
            await readStatus()
        }
        .onChange(of: [compactRoom, progress, breakCountdown, actions]) { _, _ in
            Task { await CampusClassLiveActivity.shared.refresh(allowStarting: true) }
        }
    }

    private var activitySchedulingNote: String {
        if #available(iOS 26.0, *) { return "同步课表后，系统会预排近期课程的实况活动。测试可直接启动一次示例。" }
        return "同步课表后，在 App 前台接近开课时启动实况活动。"
    }

    private var reminderPreferences: [Int] {
        [enabled, course, exam, review, morning, evening, study, liveClass].map { $0 ? 1 : 0 } + [lead, morningMinutes, eveningMinutes]
    }

    private func group<Content: View>(_ title: String? = nil, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            if let title { Text(title).font(.campus(13, .semibold)).foregroundStyle(theme.grey).padding(.leading, 4) }
            SurfaceCard(padding: 16) {
                VStack(alignment: .leading, spacing: 12, content: content)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private var master: Binding<Bool> {
        Binding(get: { enabled && notificationsAllowed }, set: { value in
            if !value { enabled = false }
            else { Task { enabled = await requestPermission() } }
        })
    }

    private func clock(_ minutes: Binding<Int>) -> Binding<Date> {
        let calendar = TimetableEntry.calendar
        return Binding(get: {
            calendar.date(bySettingHour: minutes.wrappedValue / 60, minute: minutes.wrappedValue % 60, second: 0, of: .now) ?? .now
        }, set: { value in
            let time = calendar.dateComponents([.hour, .minute], from: value)
            minutes.wrappedValue = (time.hour ?? 0) * 60 + (time.minute ?? 0)
        })
    }

    private func permissionBinding(_ preference: Binding<Bool>) -> Binding<Bool> {
        Binding(get: { preference.wrappedValue }, set: { value in
            if !value { preference.wrappedValue = false; return }
            guard !authorizing else { return }
            Task { preference.wrappedValue = await requestPermission() }
        })
    }

    private func requestPermission() async -> Bool {
        authorizing = true
        defer { authorizing = false }
        let accepted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
        await readStatus()
        message = accepted ? nil : "请在系统设置中允许科小喵发送通知。"
        return accepted
    }

    private func readStatus() async {
        let center = UNUserNotificationCenter.current()
        permission = await center.notificationSettings().authorizationStatus
        activityAllowed = ActivityAuthorizationInfo().areActivitiesEnabled
        let items = await center.pendingNotificationRequests().filter { $0.identifier.hasPrefix("campus.academic.") }
        scheduled = items.count
        let upcoming = items.compactMap { request -> (Date, String)? in
            (request.trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate().map { ($0, request.content.title) }
        }.min { $0.0 < $1.0 }
        nextReminder = upcoming.map { "\($0.0.formatted(date: .abbreviated, time: .shortened)) · \($0.1)" }
    }

    private func sendTest() async {
        guard await requestPermission() else { return }
        let content = UNMutableNotificationContent()
        content.title = "科小喵 · 通知测试"
        content.body = "这是一条 iOS 本地测试通知。"
        content.sound = .default
        do {
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 10, repeats: false)
            try await UNUserNotificationCenter.current().add(.init(identifier: "campus.reminder.test", content: content, trigger: trigger))
            message = "测试通知将在 10 秒后显示。"
        } catch {
            message = "暂时无法排程测试通知。"
        }
    }

    private func previewActivity() async {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            message = "请先在系统设置中开启科小喵的实况活动。"
            return
        }
        previewing = true
        defer { previewing = false }
        do {
            try await CampusClassLiveActivity.shared.startPreview()
            message = "已启动课程实况示例，可在灵动岛或锁屏查看。"
        } catch {
            message = "系统暂时无法启动实况活动。"
        }
    }

    private func openNotificationSettings() {
        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
    }

    private func openAppSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
    }
}
#endif
