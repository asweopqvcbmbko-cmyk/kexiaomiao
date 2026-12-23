import SwiftUI
import CampusCore
import CampusDesign

enum CourseCategory: String, CaseIterable {
    case general = "数学 / 语言", mechanics = "力学 / 图学", electronics = "电工 / 编程"
    case politics = "思政", sports = "体育", lab = "实验"

    init(course: AcademicCourse) {
        if course.kind != nil {
            self = .lab
            return
        }
        let categories: [(String, Self)] = [
            ("实验", .lab), ("体育|足球|篮球|排球|乒乓|羽毛|网球|游泳|田径", .sports),
            ("电工|电子|电路|编程|程序设计|C语言|计算机|软件|算法|人工智能", .electronics),
            ("力学|图学|制图|机械|材料|工程|测量|公差", .mechanics),
            ("马克思|毛泽东|思想|政治|形势|政策|历史|哲学|法治", .politics)
        ]
        self = categories.first { course.name.range(of: $0.0, options: .regularExpression) != nil }?.1 ?? .general
    }

    func color(in theme: ThemeColors) -> Color {
        switch self {
        case .general: return theme.iris
        case .mechanics: return theme.statusAvailable
        case .electronics: return theme.hueBlue
        case .politics: return Color(hex: theme.isDark ? "#ce9bea" : "#8853ac")
        case .sports: return theme.hueApricot
        case .lab: return theme.hueRose
        }
    }
}

struct HomeAcademicCards: View {
    enum Module { case focus, exam, schedule }

    @Environment(\.theme) private var theme
    @ObservedObject var controller: AcademicController
    let module: Module
    let open: (AcademicSection) -> Void

    var body: some View {
        switch module {
        case .exam:
            if let exam = upcomingExam { examCard(exam.item, days: exam.days) }
        case .focus, .schedule:
            TimelineView(.periodic(from: .now, by: 60)) { context in
                let clock = TimetableEntry.calendar.dateComponents([.hour, .minute], from: context.date)
                let minute = (clock.hour ?? 0) * 60 + (clock.minute ?? 0)
                let groups = groups(on: context.date)
                if module == .focus { focusCard(groups, now: minute) }
                else { scheduleCard(groups, now: minute) }
            }
        }
    }

    private struct ClassTime: Hashable {
        let start: String
        let end: String

        var startMinute: Int { Self.clock(start) }
        var endMinute: Int { Self.clock(end) }

        private static func clock(_ text: String) -> Int {
            let values = text.split(separator: ":").compactMap { Int($0) }
            guard values.count == 2 else { return 0 }
            return values[0] * 60 + values[1]
        }
    }

    private struct Group: Identifiable {
        let time: ClassTime
        let lessons: [TimetableEntry]
        var id: ClassTime { time }
    }

    private func groups(on date: Date) -> [Group] {
        let lessons = TimetableEntry.today(controller.effectiveCourses, week: controller.teachingWeek(at: date), at: date)
        let byTime = Dictionary(grouping: lessons) { lesson in
            ClassTime(start: TimetableEntry.times(period: lesson.first, date: date).0,
                      end: TimetableEntry.times(period: lesson.last, date: date).1)
        }
        return byTime.map { Group(time: $0.key, lessons: $0.value) }
            .filter { $0.time.endMinute > $0.time.startMinute }
            .sorted { ($0.time.startMinute, $0.time.endMinute) < ($1.time.startMinute, $1.time.endMinute) }
    }

    @ViewBuilder private func focusCard(_ groups: [Group], now: Int) -> some View {
        let upcoming = groups.filter { $0.time.endMinute > now }
        if let focus = upcoming.first(where: { $0.time.startMinute <= now }) ?? upcoming.first {
            let active = focus.time.startMinute <= now
            Button {
                Haptics.light()
                open(.schedule)
            } label: {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 8) {
                        HStack(spacing: 5) {
                            if active { Circle().fill(Color(hex: "#8cf5be")).frame(width: 6, height: 6) }
                            Text(active ? "正在上课" : "下一节课").font(.campus(12.5, .semibold))
                        }
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(.white.opacity(0.22), in: Capsule())
                        Spacer(minLength: 0)
                        Text("\(focus.time.start) – \(focus.time.end) · 全部课表 ›")
                            .font(.campus(12, .medium)).monospacedDigit().lineLimit(1)
                    }
                    ForEach(focus.lessons) { lesson in
                        VStack(alignment: .leading, spacing: 5) {
                            Text(lesson.course.name).font(.campus(20, .bold))
                            Label(classLocation(lesson), systemImage: "mappin")
                                .font(.campus(12.5)).opacity(0.88)
                        }
                    }
                    let delta = active ? focus.time.endMinute - now : focus.time.startMinute - now
                    let when = active ? "还有 \(duration(delta))下课" : "\(duration(delta))后开始"
                    Text(when + (upcoming.count > 1 ? " · 今天还有 \(upcoming.count) 段课" : ""))
                        .font(.campus(12.5, .medium)).opacity(0.88)
                }
                .foregroundStyle(.white)
                .padding(17)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(theme.washGradient)
                .overlay(alignment: .bottomTrailing) {
                    ZStack(alignment: .bottomTrailing) {
                        ForEach([108, 172, 236, 300], id: \.self) { size in
                            Circle().strokeBorder(.white.opacity(0.1), lineWidth: 1)
                                .frame(width: CGFloat(size), height: CGFloat(size))
                        }
                    }
                    .offset(x: 38, y: 52)
                    .allowsHitTesting(false)
                }
                .clipShape(RoundedRectangle(cornerRadius: Radius.card))
                .shadowSpec(Shadows.wash(theme))
            }
            .buttonStyle(PressScaleButtonStyle())
            .homeRefreshEffect(loading: controller.loading, succeeded: controller.message == nil, radius: Radius.card, tint: .white)
        } else {
            SurfaceCard(padding: 17) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(idleTitle(hasClasses: !groups.isEmpty)).font(.campus(19, .bold)).foregroundStyle(theme.ink)
                    Text(controller.courses == nil ? "课表、考试都会在登录后同步到这里。" :
                         controller.teachingWeek() == nil ? "打开课表查看本周安排。" :
                         "好好休息，或者去自习室坐一会儿。")
                        .font(.campus(13)).foregroundStyle(theme.grey)
                    if controller.courses == nil && !controller.canSync && !controller.loading {
                        Button("登录教务") { open(.account) }.buttonStyle(.borderedProminent)
                    } else if controller.courses == nil && !controller.loading {
                        Button("重新读取") { Task { await controller.refresh() } }.buttonStyle(.bordered)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .tint(theme.iris)
            }
        }
    }

    private func scheduleCard(_ groups: [Group], now: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                SectionRow("今日课表")
                Spacer()
                Button { open(.schedule) } label: {
                    HStack(spacing: 4) {
                        Text("全部课表").font(.campus(13, .medium)).foregroundStyle(theme.grey)
                        CampusIcon(.arrow, size: 12, color: theme.faint)
                    }
                }
                .buttonStyle(.plain)
            }
            Button { open(.schedule) } label: {
                SurfaceCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 0) {
                        if groups.isEmpty {
                            Text(idleTitle(hasClasses: false))
                                .font(.campus(13)).foregroundStyle(theme.grey)
                        }
                        ForEach(Array(groups.enumerated()), id: \.element.id) { index, group in
                            if index > 0 {
                                Rectangle().fill(theme.hairline).frame(height: 0.5)
                            }
                            scheduleRow(group, now: now)
                                .padding(.top, index == 0 ? 0 : 12)
                                .padding(.bottom, index == groups.count - 1 ? 0 : 12)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .buttonStyle(.plain)
        }
    }

    private func scheduleRow(_ group: Group, now: Int) -> some View {
        let ended = now >= group.time.endMinute
        let current = !ended && now >= group.time.startMinute
        return HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(group.time.start).font(.campus(15, .bold)).foregroundStyle(current ? theme.iris : theme.ink)
                Text(group.time.end).font(.campus(12.5)).foregroundStyle(theme.grey)
            }
            .monospacedDigit().frame(width: 46, alignment: .leading).padding(.top, 3)
            VStack(alignment: .leading, spacing: 8) {
                ForEach(group.lessons) { lesson in
                    let category = CourseCategory(course: lesson.course)
                    let tint = category == .mechanics ? theme.hueTeal : category.color(in: theme)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(lesson.course.name).font(.campus(14.5, .semibold)).foregroundStyle(theme.ink)
                        Text(classLocation(lesson)).font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 12).padding(.vertical, 10)
                    .background(tint.opacity(0.10))
                    .overlay(alignment: .leading) { Rectangle().fill(tint).frame(width: 3) }
                    .clipShape(RoundedRectangle(cornerRadius: Radius.picture))
                }
            }
            if ended || current {
                Text(ended ? "已结束" : "上课中")
                    .font(.campus(11.5, current ? .semibold : .regular)).fixedSize()
                    .foregroundStyle(current ? theme.iris : theme.grey).padding(.top, 4)
            }
        }
        .opacity(ended ? 0.52 : 1)
    }

    private func idleTitle(hasClasses: Bool) -> String {
        if controller.loading && controller.courses == nil {
            return controller.connected ? "正在同步今日课表…" : "正在验证登录状态…"
        }
        if controller.courses == nil {
            return controller.canSync ? "课表还没读到" : "登录教务，查看今天的课"
        }
        if controller.teachingWeek() == nil { return "打开课表选择教学周" }
        return hasClasses ? "今天的课都上完了" : "今天没有课"
    }

    private func duration(_ minutes: Int) -> String {
        if minutes < 60 { return "\(max(0, minutes)) 分钟" }
        let hours = "\(minutes / 60) 小时"
        return minutes.isMultiple(of: 60) ? hours : "\(hours) \(minutes % 60) 分钟"
    }

    private func classLocation(_ lesson: TimetableEntry) -> String {
        let room = lesson.slot.room.isEmpty ? "教室待定" : lesson.slot.room
        return [room, lesson.course.teacher].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func examCard(_ exam: AcademicExam, days: Int) -> some View {
        let urgent = days <= 14
        let tint = urgent ? theme.hueRose : theme.hueApricot
        let color = urgent && !theme.isDark ? Color(hex: "#c84752") : tint
        return Button { open(.exams) } label: {
            SurfaceCard(padding: 16) {
                HStack {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 5) {
                            CampusIcon(.cap, size: 13, color: tint)
                            Text("考试倒计时").font(.campus(11.5, .semibold)).foregroundStyle(color)
                        }
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(tint.opacity(0.14), in: Capsule())
                        Text(exam.name).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                        Text([exam.date, exam.time, exam.room].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.campus(12.5)).foregroundStyle(theme.grey)
                    }
                    Spacer(minLength: 8)
                    VStack(spacing: 3) {
                        Text("\(days)").font(.campus(28, .bold)).monospacedDigit()
                        Text(days == 0 ? "今天开考" : "天后").font(.campus(11, .semibold)).opacity(0.82)
                    }
                    .foregroundStyle(color)
                    .frame(minWidth: 64, minHeight: 64)
                    .padding(.horizontal, 1)
                    .background(tint.opacity(0.13), in: RoundedRectangle(cornerRadius: Radius.tile))
                }
            }
        }
        .buttonStyle(PressScaleButtonStyle())
        .homeRefreshEffect(loading: controller.loading, succeeded: controller.message == nil,
                           radius: Radius.card, tint: theme.iris)
    }

    private var upcomingExam: (item: AcademicExam, days: Int)? {
        controller.upcomingExam(at: .now)
    }
}
