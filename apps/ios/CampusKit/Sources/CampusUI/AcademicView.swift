import SwiftUI
import CampusDesign
import CampusCore

enum AcademicSection: String, Identifiable {
    case account, schedule, exams, grades

    var id: String { rawValue }
    var title: String {
        switch self {
        case .account: return "教务账号"
        case .schedule: return "课表"
        case .exams: return "考试"
        case .grades: return "成绩与绩点"
        }
    }
}

private struct OpenAcademicKey: EnvironmentKey {
    static let defaultValue: ((AcademicSection) -> Void)? = nil
}

private struct AcademicControllerKey: EnvironmentKey {
    static let defaultValue: AcademicController? = nil
}

struct CampusRoomFocus: Equatable {
    let id = UUID()
    let room: String
}

struct AcademicCourseRoute: Equatable {
    let day: Date
    let courseID: String
    let period: Int

    init?(url: URL) {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ key: String) -> String? { items.first { $0.name == key }?.value }
        guard let seconds = value("day").flatMap(Int.init), (946_684_800...4_102_444_800).contains(seconds),
              let id = value("course"), !id.isEmpty, id.count <= 300,
              let period = value("period").flatMap(Int.init), (1...20).contains(period) else { return nil }
        day = Date(timeIntervalSince1970: TimeInterval(seconds))
        courseID = id
        self.period = period
    }
}

private struct CampusRoomFocusKey: EnvironmentKey {
    static let defaultValue: CampusRoomFocus? = nil
}

extension EnvironmentValues {
    var openAcademic: ((AcademicSection) -> Void)? {
        get { self[OpenAcademicKey.self] }
        set { self[OpenAcademicKey.self] = newValue }
    }
    var academicController: AcademicController? {
        get { self[AcademicControllerKey.self] }
        set { self[AcademicControllerKey.self] = newValue }
    }
    var campusRoomFocus: CampusRoomFocus? {
        get { self[CampusRoomFocusKey.self] }
        set { self[CampusRoomFocusKey.self] = newValue }
    }
}

struct TimetableEntry: Identifiable {
    let course: AcademicCourse
    let slot: AcademicSlot
    let span: ClosedRange<Int>
    var id: String { "\(course.id):\(slot.id):\(first)" }

    var first: Int { span.lowerBound }
    var last: Int { span.upperBound }
    var periods: String { first == last ? "第 \(first) 节" : "第 \(first)–\(last) 节" }

    static func today(_ courses: [AcademicCourse]?, week: Int?, at date: Date = .now) -> [TimetableEntry] {
        guard let week else { return [] }
        return entries(courses ?? [], week: week).filter { $0.slot.weekday == weekday(at: date) }
    }

    static func entries(_ courses: [AcademicCourse], week: Int) -> [TimetableEntry] {
        var seen: Set<String> = []
        return courses.flatMap { course in
            course.slots.filter { (1...7).contains($0.weekday) && $0.includes(week: week) }.flatMap { slot in
                slot.periodRuns.map { TimetableEntry(course: course, slot: slot, span: $0) }
            }
        }.filter { seen.insert($0.id).inserted }
            .sorted { ($0.slot.weekday, $0.first, $0.course.name) < ($1.slot.weekday, $1.first, $1.course.name) }
    }

    static var calendar: Calendar { CampusTeachingClock.calendar }

    static func weekday(at date: Date) -> Int {
        CampusTeachingClock.weekday(at: date)
    }

    static func times(period: Int, date: Date = .now) -> (String, String) {
        CampusTeachingClock.times(period: period, date: date)
    }
}

struct AcademicView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var controller: AcademicController
    @State var section: AcademicSection
    @State private var portal: CampusPortalDestination?
    @State private var returnedPortalReader: CampusPortalReader?
    @State private var loginOpen = false
    @State private var week: Int?
    @State private var day = TimetableEntry.weekday(at: .now)
    @AppStorage("campus.schedule.mode") private var mode: ScheduleMode = .day
    @State private var selected: TimetableEntry?
    @State private var showConflicts = false
    @State private var editingSchedule: CampusScheduleDraft?
    @State private var queuedScheduleEdit: CampusScheduleDraft?
    @State private var calendarOpen = false
    @State private var pendingCourse: TimetableEntry?
    @State private var arrangementsExpanded: Bool?
    @State private var showAllArrangements = false
    @State private var handledRoute: AcademicCourseRoute?
    @AppStorage("campus.schedule.weekends") private var weekendPreference = "auto"
    private let onLocateRoom: (String) -> Void
    @Binding private var route: AcademicCourseRoute?

    private enum ScheduleMode: String { case day, week }
    private let weekdays = ["一", "二", "三", "四", "五", "六", "日"]

    private var selectedWeek: Int? { week ?? controller.teachingWeek() }
    private var activeWeek: Int { selectedWeek ?? 1 }
    private var entries: [TimetableEntry] {
        selectedWeek.map { TimetableEntry.entries(controller.effectiveCourses ?? [], week: $0) } ?? []
    }

    init(controller: AcademicController, section: AcademicSection, route: Binding<AcademicCourseRoute?> = .constant(nil),
         onLocateRoom: @escaping (String) -> Void = { _ in }) {
        self.controller = controller
        _section = State(initialValue: section)
        _route = route
        self.onLocateRoom = onLocateRoom
    }

    var body: some View {
        ZStack {
            CampusBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let message = controller.message { NoticeBanner(message) }
                    if controller.sessionNeedsLogin, section == .schedule || section == .exams,
                       section == .schedule ? controller.courses != nil : controller.exams != nil {
                        action("重新验证教务账号", icon: .user, handler: openLogin)
                    }
                    if let cached = section == .schedule ? controller.cachedScheduleAt : (section == .exams ? controller.cachedExamsAt : nil) {
                        NoticeBanner("上次同步 \(cached.formatted(date: .abbreviated, time: .shortened))")
                    }

                    switch section {
                    case .account:
                        accountCard
                    case .schedule:
                        if controller.courses != nil { timetable } else { unavailable(.schedule) }
                    case .grades:
                        CampusGradesContent(controller: controller, onLogin: openLogin, onWebsite: { openWebsite(.grades) })
                    case .exams:
                        if let exams = controller.exams { examList(exams) } else { unavailable(.exams) }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 32)
            }
            .refreshable {
                if controller.canSync {
                    if section == .grades { await controller.loadGrades() }
                    else { await controller.refresh() }
                }
            }
            .campusPinnedHeader(bottom: 14) {
                let gradeDate = controller.gradesFetchedAt?.formatted(.dateTime.month().day().hour().minute())
                let subtitle = section == .grades ? gradeDate.map { "更新于 " + $0 } :
                    (controller.term.isEmpty ? nil : controller.term)
                CampusHeader(title: section.title, sub: subtitle, onBack: { dismiss() }, onRefresh: {
                    if !controller.canSync || (section == .grades && controller.sessionNeedsLogin) { openLogin() }
                    else if section == .grades { Task { await controller.loadGrades() } }
                    else { Task { await controller.refresh() } }
                }, refreshing: section == .grades ? controller.gradesLoading : controller.loading)
            }
        }
        .task { await controller.restoreIfNeeded() }
        .onChange(of: controller.loading, initial: true) { _, _ in applyCourseRoute() }
        .onChange(of: route) { _, _ in applyCourseRoute() }
        .sheet(item: $portal, onDismiss: {
            guard let reader = returnedPortalReader else { return }
            returnedPortalReader = nil
            Task { await controller.loginFinished(using: reader, switchingAccount: !controller.connected) }
        }) { destination in
            CampusPortalSheet(destination: destination, onServiceReturn: { returnedPortalReader = $0 })
        }
        #if os(iOS)
        .fullScreenCover(isPresented: $loginOpen) { AcademicLoginView(controller: controller) }
        #else
        .sheet(isPresented: $loginOpen) { AcademicLoginView(controller: controller).frame(minWidth: 360, minHeight: 620) }
        #endif
        .sheet(item: $selected, onDismiss: {
            editingSchedule = queuedScheduleEdit
            queuedScheduleEdit = nil
        }) { item in
            let conflicts = conflictingEntries(item, in: entries)
            NavigationStack {
                VStack(alignment: .leading, spacing: 8) {
                    lesson(item, compact: false)
                    #if os(iOS)
                    if let date = date(for: item.slot.weekday) {
                        CampusClassLiveControl(entry: item, day: date)
                        if #available(iOS 26.0, *),
                           let starts = CampusTeachingClock.date(on: date, clock: TimetableEntry.times(period: item.first, date: date).0) {
                            CampusCourseAlarm(entry: item, starts: starts)
                        }
                    }
                    #endif
                    if !item.slot.weeks.isEmpty {
                        Text("周次 \(item.slot.weeks)").font(.campus(13)).foregroundStyle(theme.grey)
                    }
                    if !conflicts.isEmpty {
                        Menu("同节次课程") {
                            ForEach(conflicts) { other in
                                Button(other.course.name) { selected = other }
                            }
                        }
                        .font(.campus(13, .semibold)).tint(theme.iris)
                    }
                    action("编辑本周安排", icon: .calendar) {
                        if let existing = controller.scheduleEdits.first(where: { "personal-\($0.id.uuidString)" == item.course.index }) {
                            queuedScheduleEdit = CampusScheduleDraft(edit: existing)
                        } else if let official = controller.courses?.first(where: { $0.id == item.course.id }),
                                  let source = official.slots.first(where: {
                                      $0.weekday == item.slot.weekday && $0.room == item.slot.room &&
                                          Set(item.span).isSubset(of: Set($0.periods)) && $0.includes(week: activeWeek)
                                  }) {
                            queuedScheduleEdit = CampusScheduleDraft(entry: item, officialSlot: source, week: activeWeek)
                        }
                        selected = nil
                    }
                    if !item.slot.room.isEmpty {
                        action("定位教室", icon: .pin, primary: true) {
                            selected = nil
                            onLocateRoom(item.slot.room)
                        }
                    }
                    Spacer()
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .navigationTitle("课程详情")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("关闭") { selected = nil } }
                }
            }
            .presentationDetents([.medium, .large])
        }
        .sheet(item: $editingSchedule) { draft in
            CampusScheduleEditView(draft: draft, onSave: {
                await controller.saveScheduleEdit($0)
            }, onRemove: {
                await controller.removeScheduleEdit($0)
            })
        }
        .sheet(isPresented: $calendarOpen) {
            CampusScheduleCalendarView(week: activeWeek, entries: entries, dateForDay: date(for:))
        }
        .sheet(isPresented: $showConflicts, onDismiss: {
            selected = pendingCourse
            pendingCourse = nil
        }) { conflictSheet }
    }

    private var accountCard: some View {
        SurfaceCard(radius: 20, padding: 18) {
            VStack(alignment: .leading, spacing: 12) {
                Text(controller.connected ? "已连接教务系统" : (controller.canSync ? "教务系统待同步" : "连接河科大教务系统"))
                    .font(.campus(19, .bold)).foregroundStyle(theme.ink)
                Text(controller.connected ? "可同步课表和考试安排。"
                     : "使用学校统一身份认证登录，查看个人课表与考试安排。")
                    .font(.campus(13)).foregroundStyle(theme.grey)
                if controller.connected {
                    action("课表", icon: .calendar) { section = .schedule }
                    action("考试安排", icon: .cap) { section = .exams }
                    action("成绩与绩点", icon: .cap) { section = .grades }
                    Button("退出教务账号", role: .destructive) {
                        Task { await controller.signOut() }
                    }
                    .font(.campus(13, .semibold))
                } else {
                    action("登录教务账号", icon: .user, primary: true, handler: openLogin)
                    if controller.canSync {
                        Button("退出教务账号", role: .destructive) { Task { await controller.signOut() } }
                            .font(.campus(13, .semibold))
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder private func unavailable(_ section: AcademicSection) -> some View {
        if controller.loading {
            SkeletonBlock(height: 138)
        } else {
            EmptyCard(title: controller.connected ? "暂时未能读取\(section.title)" : "登录后查看\(section.title)",
                      sub: controller.connected ? "可重试同步，也可以直接在教务网页中查询。" : "在学校官方网页验证账号。",
                      icon: section == .schedule ? .calendar : .cap)
            if !controller.connected {
                action("登录教务账号", icon: .user, primary: true, handler: openLogin)
            }
            action("打开教务网页", icon: .external) { openWebsite(section) }
        }
    }

    private var timetable: some View {
        let lessons = entries
        let groups = conflictGroups(lessons)
        return VStack(alignment: .leading, spacing: 12) {
            SurfaceCard(radius: 18, padding: 8) {
                HStack(spacing: 8) {
                    weekButton(.left, delta: -1)
                    Menu {
                        ForEach(1...max(20, controller.teachingWeek() ?? 20), id: \.self) { number in
                            Button("第 \(number) 周") { week = number }
                        }
                    } label: {
                        Label(selectedWeek.map { "第 \($0) 周" } ?? "选择教学周", systemImage: "chevron.down")
                            .font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                            .fixedSize()
                    }
                    weekButton(.arrow, delta: 1)
                    Spacer(minLength: 4)
                    CampusSegmented(options: [(.day, "日"), (.week, "周")], selection: $mode, liquid: true)
                        .frame(width: 96)
                }
            }
            if selectedWeek == nil {
                EmptyCard(title: "当前教学周暂未同步", sub: "请从上方选择教学周，或刷新教务数据。", icon: .calendar)
            } else {
                TimelineView(.everyMinute) { context in
                    if mode == .day { daySchedule(lessons, now: context.date) }
                    else { weekGrid(lessons, now: context.date) }
                }
            }
            if selectedWeek != nil && mode == .week {
                if weekendPreference == "5" && lessons.contains(where: { $0.slot.weekday > 5 }) {
                    Button {
                        weekendPreference = "7"
                    } label: {
                        Label("本周周末有课 · 显示周末", systemImage: "calendar.badge.exclamationmark")
                            .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                    }
                    .buttonStyle(.plain)
                }
                CampusSegmented(options: [("auto", "自动"), ("7", "显示周末"), ("5", "隐藏周末")],
                                selection: $weekendPreference)
                    .accessibilityLabel("周课表显示周末")
                courseLegend(includeLabs: lessons.contains { CourseCategory(course: $0.course) == .lab })
            }
            if selectedWeek != nil && !controller.arrangements.isEmpty { arrangementsCard }
            if !groups.isEmpty { conflictButton(groups) }
            let summer = (5...9).contains(TimetableEntry.calendar.component(.month, from: date(for: 1) ?? .now))
            Text((mode == .day ? "左右滑动切换日期 · " : "") + (summer ? "夏季作息" : "冬季作息") + "（通用参考）")
                .font(.campus(11)).foregroundStyle(theme.grey)
            if let week = selectedWeek {
                action("添加个人日程", icon: .calendar) {
                    editingSchedule = CampusScheduleDraft(week: week, day: day)
                }
                let edits = controller.scheduleEdits.filter { $0.week == week }
                if !edits.isEmpty {
                    Menu("管理本周自定义安排") {
                        ForEach(edits) { edit in
                            Button(edit.hidden ? "已隐藏 · " + edit.name : edit.name) {
                                editingSchedule = CampusScheduleDraft(edit: edit)
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .font(.campus(13.5, .semibold))
                }
                action("同步日历 / 导出 .ics", icon: .download) { calendarOpen = true }
            }
            action("打开教务原表", icon: .external) { openWebsite(.schedule) }
        }
        .onChange(of: activeWeek) { _, _ in
            arrangementsExpanded = nil
            showAllArrangements = false
        }
    }

    private func weekButton(_ icon: CampusIconName, delta: Int) -> some View {
        Button {
            week = max(1, min(max(20, controller.teachingWeek() ?? 20), activeWeek + delta))
        } label: {
            CampusIcon(icon, size: 15, color: theme.iris)
                .frame(width: 35, height: 38)
        }
        .buttonStyle(.plain)
        .disabled(selectedWeek == nil)
        .accessibilityLabel(delta < 0 ? "上一周" : "下一周")
    }

    private func applyCourseRoute() {
        guard let route, route != handledRoute, let current = controller.teachingWeek(), let courses = controller.effectiveCourses else { return }
        let calendar = TimetableEntry.calendar
        let now = calendar.startOfDay(for: .now)
        guard let delta = calendar.dateComponents([.day], from: now, to: route.day).day else { return }
        let targetWeek = current + Int(floor(Double(TimetableEntry.weekday(at: now) - 1 + delta) / 7))
        guard (1...53).contains(targetWeek) else { return }
        handledRoute = route
        let targetDay = TimetableEntry.weekday(at: route.day)
        week = targetWeek
        day = targetDay
        selected = TimetableEntry.entries(courses, week: targetWeek).first {
            $0.course.id == route.courseID && $0.slot.weekday == targetDay && $0.span.contains(route.period)
        }
    }

    private func daySchedule(_ lessons: [TimetableEntry], now: Date) -> some View {
        let items = lessons.filter { $0.slot.weekday == day }
        let inProgress = activeWeek == controller.teachingWeek() && day == TimetableEntry.weekday(at: now) ? currentPeriod(at: now)?.period : nil
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 5) {
                ForEach(1...7, id: \.self) { index in
                    Button {
                        withAnimation(Motion.quick) { day = index }
                    } label: {
                        VStack(spacing: 4) {
                            Text(weekdays[index - 1]).font(.campus(12, .semibold))
                            Text(dayNumber(index)).font(.campus(16, .bold))
                        }
                        .foregroundStyle(index == day ? .white : theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(index == day ? theme.iris : theme.card, in: RoundedRectangle(cornerRadius: 13))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("星期" + weekdays[index - 1])
                }
            }
            HStack {
                Text("星期" + weekdays[day - 1]).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                Spacer()
                Text("\(items.count) 门课").font(.campus(12)).foregroundStyle(theme.grey)
            }
            if items.isEmpty {
                EmptyCard(title: "当天没有课程安排", sub: "切换日期或教学周查看课表。", icon: .calendar)
            }
            ForEach(items) { entry in
                let active = inProgress.map { entry.span.contains($0) } ?? false
                HStack(alignment: .top, spacing: 8) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(TimetableEntry.times(period: entry.first, date: date(for: day) ?? .now).0)
                            .font(.campus(11, .bold)).foregroundStyle(theme.ink)
                        Text(TimetableEntry.times(period: entry.last, date: date(for: day) ?? .now).1)
                            .font(.campus(10)).foregroundStyle(theme.grey)
                    }
                    .monospacedDigit()
                    .frame(width: 36, alignment: .leading)
                    .padding(.top, 10)
                    Button { selected = entry } label: {
                        lesson(entry, compact: false, inProgress: active)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
            }
        }
        .simultaneousGesture(DragGesture(minimumDistance: 26).onEnded { value in
            let movement = value.translation
            guard abs(movement.width) >= 58, abs(movement.width) > abs(movement.height) * 1.5 else { return }
            let next = day + (movement.width < 0 ? 1 : -1)
            guard (1...7).contains(next) else { return }
            Haptics.light()
            withAnimation(Motion.quick) { day = next }
        })
    }

    private func weekGrid(_ lessons: [TimetableEntry], now: Date) -> some View {
        let days = weekendPreference == "7" || (weekendPreference != "5" && lessons.contains { $0.slot.weekday > 5 }) ? 7 : 5
        let cellHeight: CGFloat = 43
        let headingHeight: CGFloat = 42
        let labelWidth: CGFloat = 34
        let rowHeight = cellHeight + 1
        let blocks = lessons.filter { $0.slot.weekday <= days && $0.first <= 12 }
        let today = activeWeek == controller.teachingWeek() ? TimetableEntry.weekday(at: now) : nil
        return VStack(spacing: 1) {
            HStack(spacing: 1) {
                Text("节次").font(.campus(10, .semibold)).frame(width: labelWidth, height: headingHeight)
                    .background(theme.card)
                ForEach(1...days, id: \.self) { index in
                    VStack(spacing: 3) {
                        Text(weekdays[index - 1]).font(.campus(11, .bold))
                        if let date = date(for: index) {
                            Text("\(TimetableEntry.calendar.component(.month, from: date))/\(TimetableEntry.calendar.component(.day, from: date))")
                                .font(.campus(10, .medium))
                        }
                    }
                    .frame(maxWidth: .infinity, minHeight: headingHeight)
                    .background(index == today ? theme.irisTint : theme.card)
                }
            }
            .foregroundStyle(theme.grey)
            VStack(spacing: 1) {
                ForEach(1...12, id: \.self) { period in
                    HStack(spacing: 1) {
                        VStack(spacing: 3) {
                            Text("\(period)").font(.campus(12, .bold))
                            Text(TimetableEntry.times(period: period, date: date(for: day) ?? .now).0)
                                .font(.campus(8))
                        }
                        .foregroundStyle(theme.grey)
                        .frame(width: labelWidth, height: cellHeight)
                        .background(theme.card)
                        ForEach(1...days, id: \.self) { index in
                            (index == today ? theme.irisTint : theme.card)
                                .frame(maxWidth: .infinity).frame(height: cellHeight)
                        }
                    }
                }
            }
            .overlay(alignment: .topLeading) {
                GeometryReader { grid in
                    let column = max(1, (grid.size.width - labelWidth) / CGFloat(days) - 1)
                    ForEach(blocks) { entry in
                        let color = CourseCategory(course: entry.course).color(in: theme)
                        let conflicts = conflictingEntries(entry, in: lessons)
                        let height = CGFloat(min(12, entry.last) - entry.first + 1) * rowHeight - 4
                        if !conflicts.contains(where: { ($0.first, $0.id) < (entry.first, entry.id) }) {
                            Button { selected = entry } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    if let kind = entry.course.kind {
                                        Text(kind.title).font(.campus(8, .semibold))
                                    }
                                    Text(entry.course.name).font(.campus(9, .bold)).lineLimit(entry.first == entry.last ? 2 : 3)
                                    if !entry.slot.room.isEmpty {
                                        Text(entry.slot.room.replacingOccurrences(of: "开元", with: ""))
                                            .font(.campus(8)).lineLimit(1)
                                    }
                                }
                                .padding(4)
                                .frame(width: max(1, column - 4), height: height, alignment: .topLeading)
                                .foregroundStyle(color)
                                .background(color.opacity(theme.isDark ? 0.20 : 0.12), in: RoundedRectangle(cornerRadius: 6))
                                .overlay(alignment: .bottomTrailing) {
                                    if !conflicts.isEmpty {
                                        CampusIcon(.warning, size: 10, color: theme.statusCharging).padding(3)
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                            .position(x: labelWidth + CGFloat(entry.slot.weekday - 1) * (column + 1) + (column + 1) / 2,
                                      y: CGFloat(entry.first - 1) * rowHeight + height / 2 + 2)
                            .accessibilityLabel("\(entry.course.name)，\(entry.periods)")
                        }
                    }
                    if let today, today <= days, let marker = currentPeriod(at: now) {
                        let y = CGFloat(marker.period - 1) * rowHeight + marker.progress * cellHeight
                        Rectangle().fill(theme.iris.opacity(0.42))
                            .frame(width: max(0, grid.size.width - labelWidth), height: 1)
                            .position(x: (labelWidth + grid.size.width) / 2, y: y)
                            .allowsHitTesting(false).accessibilityHidden(true)
                        Capsule().fill(theme.iris)
                            .frame(width: column, height: 2)
                            .position(x: labelWidth + (CGFloat(today) - 0.5) * (column + 1), y: y)
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                }
            }
        }
        .background(theme.hairline)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func conflictingEntries(_ entry: TimetableEntry, in lessons: [TimetableEntry]) -> [TimetableEntry] {
        lessons.filter { candidate in
            candidate.course.name != entry.course.name && candidate.slot.weekday == entry.slot.weekday &&
                candidate.span.overlaps(entry.span)
        }
    }

    private struct ConflictGroup: Identifiable {
        let day: Int
        let start: Int
        var end: Int
        var items: [TimetableEntry]
        var id: Int { day * 100 + start }
    }

    private func conflictGroups(_ lessons: [TimetableEntry]) -> [ConflictGroup] {
        var groups: [ConflictGroup] = []
        for entry in lessons where !conflictingEntries(entry, in: lessons).isEmpty {
            if let last = groups.indices.last, groups[last].day == entry.slot.weekday, entry.first <= groups[last].end {
                groups[last].end = max(groups[last].end, entry.last)
                groups[last].items.append(entry)
            } else {
                groups.append(ConflictGroup(day: entry.slot.weekday, start: entry.first, end: entry.last, items: [entry]))
            }
        }
        return groups
    }

    private func conflictButton(_ groups: [ConflictGroup]) -> some View {
        let days = Set(groups.map(\.day)).sorted().map { "星期" + weekdays[$0 - 1] }.joined(separator: "、")
        return Button {
            Haptics.light()
            showConflicts = true
        } label: {
            HStack(spacing: 10) {
                CampusIcon(.warning, size: 18, color: theme.statusCharging)
                VStack(alignment: .leading, spacing: 4) {
                    Text("本周有 \(groups.count) 组课程冲突").font(.campus(14, .bold)).foregroundStyle(theme.ink)
                    Text("\(days) · 查看并确认安排").font(.campus(12)).foregroundStyle(theme.grey)
                }
                Spacer()
                CampusIcon(.arrow, size: 13, color: theme.grey)
            }
            .padding(13)
            .background(theme.statusCharging.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private var conflictSheet: some View {
        let groups = conflictGroups(entries)
        return NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(groups) { group in
                        let periods = group.start == group.end ? "\(group.start)" : "\(group.start)–\(group.end)"
                        SurfaceCard(padding: 12) {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("星期\(weekdays[group.day - 1]) · 第 \(periods) 节")
                                    .font(.campus(14, .bold)).foregroundStyle(theme.ink)
                                ForEach(group.items) { entry in
                                    Button {
                                        pendingCourse = entry
                                        showConflicts = false
                                    } label: { lesson(entry, compact: true) }
                                    .buttonStyle(PressScaleButtonStyle())
                                }
                            }
                        }
                    }
                }
                .padding(16)
            }
            .background(CampusBackground())
            .navigationTitle("课程冲突")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { showConflicts = false } }
            }
        }
    }

    private var arrangementsCard: some View {
        let thisWeek = controller.arrangements.filter { $0.timing.includes(week: activeWeek) }
        let otherWeeks = controller.arrangements.filter { !$0.timing.includes(week: activeWeek) }
        let expanded = arrangementsExpanded ?? !thisWeek.isEmpty
        let items = showAllArrangements || thisWeek.isEmpty ? thisWeek + otherWeeks : thisWeek
        return SurfaceCard(radius: 16, padding: 12) {
            VStack(alignment: .leading, spacing: 10) {
                Button {
                    Haptics.light()
                    withAnimation(Motion.quick) { arrangementsExpanded = !expanded }
                } label: {
                    HStack {
                        Text(thisWeek.isEmpty ? "其他周实践 / 无固定节次实验" : "本周实践 / 无固定节次实验")
                            .font(.campus(13, .bold)).foregroundStyle(theme.ink)
                        Spacer()
                        Text(thisWeek.isEmpty ? "共 \(otherWeeks.count) 项" : "本周 \(thisWeek.count) 项")
                            .font(.campus(11, .semibold)).foregroundStyle(theme.iris)
                        Image(systemName: expanded ? "chevron.up" : "chevron.down")
                            .font(.campus(11, .semibold)).foregroundStyle(theme.grey)
                    }
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if expanded {
                    ForEach(items) { arrangementRow($0) }
                    if !thisWeek.isEmpty && !otherWeeks.isEmpty {
                        Button(showAllArrangements ? "仅看本周" : "展开本学期其他周（+\(otherWeeks.count) 项）") {
                            withAnimation(Motion.quick) { showAllArrangements.toggle() }
                        }
                        .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                        .frame(maxWidth: .infinity, minHeight: 32)
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    private func arrangementRow(_ item: AcademicArrangement) -> some View {
        let batch = item.batch.isEmpty ? "" : "批次 \(item.batch)"
        let metadata = [item.timeText.isEmpty ? item.timing.weeks : item.timeText, item.timing.room, item.teacher, batch, item.note]
            .filter { !$0.isEmpty }.joined(separator: " · ")
        let otherWeek = item.timing.weeks.isEmpty ? "其他周" : item.timing.weeks
        return VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text(item.kind.title).foregroundStyle(theme.iris)
                Spacer()
                Text(item.timing.includes(week: activeWeek) ? "本周" : otherWeek).foregroundStyle(theme.grey)
            }
            .font(.campus(11, .semibold))
            Text(item.title).font(.campus(14, .bold)).foregroundStyle(theme.ink)
            if !metadata.isEmpty { Text(metadata).font(.campus(12)).foregroundStyle(theme.grey) }
        }
        .padding(10)
        .background(theme.chip, in: RoundedRectangle(cornerRadius: 11))
    }

    private func currentPeriod(at date: Date) -> (period: Int, progress: CGFloat)? {
        let calendar = TimetableEntry.calendar
        let current = calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
        func minutes(_ time: String) -> Int {
            let parts = time.split(separator: ":").compactMap { Int($0) }
            return parts[0] * 60 + parts[1]
        }
        for period in 1...12 {
            let (start, end) = TimetableEntry.times(period: period, date: date)
            let first = minutes(start), last = minutes(end)
            if current >= first && current < last {
                return (period, CGFloat(current - first) / CGFloat(last - first))
            }
        }
        return nil
    }

    private func courseLegend(includeLabs: Bool) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 85), alignment: .leading)], alignment: .leading, spacing: 7) {
            ForEach(CourseCategory.allCases.filter { includeLabs || $0 != .lab }, id: \.self) { category in
                HStack(spacing: 4) {
                    Circle().fill(category.color(in: theme)).frame(width: 6, height: 6).accessibilityHidden(true)
                    Text(category.rawValue).font(.campus(10)).foregroundStyle(theme.grey)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("课程分类")
    }

    @ViewBuilder private func lesson(_ entry: TimetableEntry, compact: Bool, inProgress: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text([entry.course.kind?.title, entry.periods].compactMap { $0 }.joined(separator: " · "))
                if inProgress {
                    Spacer()
                    Text("正在上课")
                }
            }
            .font(.campus(10.5, .semibold)).foregroundStyle(theme.iris)
            Text(entry.course.name).font(.campus(compact ? 12 : 15, .bold)).foregroundStyle(theme.ink)
            Text([entry.slot.room, entry.course.teacher].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.campus(11.5)).foregroundStyle(theme.grey)
        }
        .padding(11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(theme.irisTint, in: RoundedRectangle(cornerRadius: 13))
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2).fill(theme.iris).frame(width: 3).padding(.vertical, 6)
        }
        .overlay(RoundedRectangle(cornerRadius: 13).strokeBorder(inProgress ? theme.iris.opacity(0.55) : .clear))
    }

    @ViewBuilder private func examList(_ exams: [AcademicExam]) -> some View {
        if exams.isEmpty {
            EmptyCard(title: "暂无考试安排", sub: "教务系统发布后可下拉刷新。", icon: .cap)
        }
        ForEach(exams) { exam in
            SurfaceCard(radius: 18, padding: 16) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(exam.name).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                    Text([exam.date, exam.time].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.campus(15, .semibold)).foregroundStyle(theme.iris).monospacedDigit()
                    Divider()
                    HStack(alignment: .top) {
                        examField("考场", exam.room)
                        Spacer()
                        examField("座位", exam.seat)
                    }
                    if !exam.status.isEmpty {
                        Text(exam.status).font(.campus(11.5)).foregroundStyle(theme.grey)
                    }
                }
            }
        }
        action("打开教务网页", icon: .external) { openWebsite(.exams) }
    }

    private func examField(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.campus(11.5)).foregroundStyle(theme.grey)
            Text(value.isEmpty ? "待公布" : value).font(.campus(14, .semibold)).foregroundStyle(theme.ink)
        }
    }

    private func action(_ title: String, icon: CampusIconName, primary: Bool = false,
                        handler: @escaping () -> Void) -> some View {
        Button(action: handler) {
            HStack(spacing: 8) {
                CampusIcon(icon, size: 16, color: primary ? .white : theme.iris)
                Text(title).font(.campus(13.5, .semibold)).foregroundStyle(primary ? .white : theme.ink)
                Spacer()
            }
            .frame(maxWidth: .infinity, minHeight: 42).padding(.horizontal, 12)
            .background(primary ? theme.iris : theme.chip, in: RoundedRectangle(cornerRadius: 13))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private func date(for weekday: Int) -> Date? {
        guard let current = controller.teachingWeek() else { return nil }
        let today = Date()
        let offset = (activeWeek - current) * 7 + weekday - TimetableEntry.weekday(at: today)
        return TimetableEntry.calendar.date(byAdding: .day, value: offset, to: today)
    }

    private func dayNumber(_ weekday: Int) -> String {
        guard let date = date(for: weekday) else { return "周" + weekdays[weekday - 1] }
        return String(TimetableEntry.calendar.component(.day, from: date))
    }

    private func openLogin() {
        loginOpen = true
    }

    private func openWebsite(_ section: AcademicSection) {
        let url: URL
        switch section {
        case .schedule: url = AcademicController.scheduleWebsite
        case .grades: url = AcademicController.gradesWebsite
        case .account, .exams: url = AcademicController.examsWebsite
        }
        portal = CampusPortalDestination(portal: .education, url: url, title: section.title + " · 教务系统",
                                         returnService: .academics)
    }

}

struct HomeCampusCard: View {
    @Environment(\.theme) private var theme
    @ObservedObject var controller: AcademicController
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            VStack(alignment: .leading, spacing: 4) {
                CampusIcon(.card, size: 18, color: theme.hueApricot)
                    .frame(width: 36, height: 36)
                    .background(theme.hueApricot.opacity(0.15), in: RoundedRectangle(cornerRadius: Radius.thumb))
                Text("校园卡余额").font(.campus(12.5)).foregroundStyle(theme.grey).padding(.top, 6)
                if let balance = controller.cardBalance {
                    Text("¥\(balance)").font(.campus(25, .bold)).foregroundStyle(theme.ink).monospacedDigit()
                } else {
                    Text(controller.cardLoading ? "正在同步" : "查看余额")
                        .font(.campus(19, .semibold)).foregroundStyle(theme.ink)
                }
                if controller.cardMessage != nil {
                    Text(controller.cardNeedsSignIn ? "待授权" : "刷新校园卡").font(.campus(11.5)).foregroundStyle(theme.grey)
                } else if let updatedAt = controller.cardUpdatedAt {
                    Text("同步于 \(updatedAt, format: .dateTime.hour().minute())")
                        .font(.campus(11.5)).foregroundStyle(theme.grey)
                } else {
                    Text("尚未同步").font(.campus(11.5)).foregroundStyle(theme.grey)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .frame(maxWidth: .infinity, minHeight: 116, alignment: .topLeading)
            .background(theme.card, in: RoundedRectangle(cornerRadius: Radius.tile))
            .shadowSpec(Shadows.card(theme))
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.985))
        .homeRefreshEffect(loading: controller.cardLoading && controller.cardBalance != nil,
                           succeeded: controller.cardMessage == nil && controller.cardBalance != nil,
                           radius: Radius.tile, tint: theme.iris)
        .accessibilityIdentifier("home-campus-card")
        .task(id: controller.connected) {
            if controller.connected, controller.cardBalance == nil, !controller.cardNeedsSignIn {
                await controller.refreshCard()
            }
        }
    }
}


struct CampusCardView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @ObservedObject var controller: AcademicController
    @State private var authorizationOpen = false
    @State private var cardReturn: CampusPortalReader?

    var body: some View {
        ZStack {
            CampusBackground()
            ScrollView {
                VStack(spacing: 16) {
                    SurfaceCard {
                        VStack(spacing: 15) {
                            Text("账户余额").font(.campus(14)).foregroundStyle(theme.grey)
                            Text(controller.cardBalance.map { "¥\($0)" } ?? "—")
                                .font(.campus(46, .bold)).monospacedDigit().foregroundStyle(theme.iris)
                            if controller.cardLoading {
                                Text("正在同步…").foregroundStyle(theme.grey)
                            } else if let date = controller.cardUpdatedAt {
                                Text("上次同步 \(date.formatted(date: .abbreviated, time: .shortened))").foregroundStyle(theme.grey)
                            } else {
                                Text("尚未同步").foregroundStyle(theme.grey)
                            }
                        }
                        .font(.campus(13))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 21)
                    }
                    if let message = controller.cardMessage {
                        Text(message).font(.campus(13)).foregroundStyle(theme.slate)
                            .multilineTextAlignment(.center)
                        CampusGlassAction(controller.cardNeedsSignIn ? "授权校园卡查询" : "在「我 i 科大」查看",
                                          icon: .external) { authorizationOpen = true }
                    }
                    Text("余额来自「我 i 科大」首页，仅供查询。")
                        .font(.campus(12)).foregroundStyle(theme.grey)
                }
                .padding(.horizontal, 16)
            }
            .refreshable { await controller.refreshCard() }
            .campusPinnedHeader(top: 0, bottom: 16) {
                CampusHeader(title: "校园卡", sub: controller.cardBalance.map { "余额 ¥\($0)" },
                             onBack: { dismiss() }, onRefresh: { Task { await controller.refreshCard() } },
                             refreshing: controller.cardLoading)
            }
        }
        .accessibilityIdentifier("campus-card-details")
        .task {
            if controller.cardBalance == nil { await controller.refreshCard() }
        }
        .sheet(isPresented: $authorizationOpen, onDismiss: {
            let reader = cardReturn
            cardReturn = nil
            if let reader { Task { await controller.refreshCard(using: reader) } }
        }) {
            CampusPortalSheet(destination: .init(portal: .education, url: AcademicController.cardWebsite,
                                                 title: "我 i 科大", returnService: .campusCard),
                              onServiceReturn: { cardReturn = $0 })
        }
    }
}
