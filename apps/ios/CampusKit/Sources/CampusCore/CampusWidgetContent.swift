#if os(iOS)
import SwiftUI

public enum CampusWidgetMode: String, CaseIterable, Identifiable {
    case today, week, status
    public var id: String { rawValue }
    public var title: String {
        switch self {
        case .today: return "今日课表"
        case .week: return "整周课表"
        case .status: return "校园状态"
        }
    }
}

public struct CampusWidgetSnapshot {
    public var date = Date.now
    public var schedule: CampusWidgetData.Schedule?
    public var exam: CampusWidgetData.Exam?
    public var tasks: Int?
    public var electricity: CampusWidgetData.Electricity?
    public var weekends = false
    public var glass = true
    public var opacity = 0.86

    public static func read() -> Self {
        Self(schedule: CampusWidgetData.read(.schedule), exam: CampusWidgetData.read(.exam),
             tasks: CampusWidgetData.read(.tasks), electricity: CampusWidgetData.read(.electricity),
             weekends: CampusWidgetData.read(.weekend) ?? false, glass: CampusWidgetData.read(.glass) ?? true,
             opacity: CampusWidgetData.read(.opacity) ?? 0.86)
    }

    public static func sample() -> Self {
        let calendar = CampusWidgetData.calendar
        let now = Date()
        let monday = calendar.dateInterval(of: .weekOfYear, for: now)?.start ?? calendar.startOfDay(for: now)
        let lessons = (1...5).map { day in
            CampusWidgetData.Lesson(id: "sample-\(day)", name: ["大学英语", "材料力学", "高等数学", "大学物理", "体育"][day - 1],
                                    room: "公教1", weekday: day, time: "10:00–11:40")
        }
        return Self(schedule: .init(week: 16, monday: monday, lessons: lessons),
                    exam: .init(name: "大学英语", date: calendar.date(byAdding: .day, value: 7, to: now) ?? now),
                    tasks: 0, electricity: .init(remaining: 390.4))
    }

    var lessons: [CampusWidgetData.Lesson]? {
        guard let schedule,
              let elapsed = CampusWidgetData.calendar.dateComponents([.day], from: schedule.monday,
                  to: CampusWidgetData.calendar.startOfDay(for: date)).day, (0..<7).contains(elapsed) else { return nil }
        return schedule.lessons
    }

    var weekday: Int { (CampusWidgetData.calendar.component(.weekday, from: date) + 5) % 7 + 1 }
}

public struct CampusWidgetBackground: View {
    @Environment(\.colorScheme) private var colorScheme
    let data: CampusWidgetSnapshot
    public init(data: CampusWidgetSnapshot) { self.data = data }

    public var body: some View {
        let base = colorScheme == .dark ? Color(red: 0.12, green: 0.11, blue: 0.19) : .white
        let opacity = min(1, max(0.35, data.opacity))
        if data.glass {
            LinearGradient(colors: [base.opacity(opacity), base.opacity(opacity * 0.76)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
                .overlay(.indigo.opacity(colorScheme == .dark ? 0.18 : 0.065))
        } else {
            base.opacity(opacity)
        }
    }
}

public struct CampusWidgetContent: View {
    private static let weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    private let accent = Color(red: 0.37, green: 0.32, blue: 0.86)
    let mode: CampusWidgetMode
    let data: CampusWidgetSnapshot
    public init(mode: CampusWidgetMode, data: CampusWidgetSnapshot) {
        self.mode = mode
        self.data = data
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            header
            switch mode {
            case .today: today
            case .week: week
            case .status: status
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var header: some View {
        HStack(spacing: 6) {
            Text(mode == .today ? "今日课表 · " + Self.weekdays[data.weekday - 1]
                 : mode == .week ? data.lessons.flatMap { _ in data.schedule.map { "第 \($0.week) 周课表" } } ?? mode.title : mode.title)
                .font(.subheadline.bold()).lineLimit(1)
            Spacer(minLength: 0)
            if mode == .status {
                Text("科小喵").font(.caption.bold()).foregroundStyle(accent)
            } else if mode == .today, let week = data.schedule?.week, data.lessons != nil {
                Text("第 \(week) 周").font(.caption.bold()).foregroundStyle(accent)
            }
        }
    }

    @ViewBuilder private var today: some View {
        if let lessons = data.lessons {
            let today = lessons.filter { $0.weekday == data.weekday }
            if today.isEmpty {
                placeholder("今日无课 · 点卡片查看整周课表")
            }
            ForEach(today.prefix(3)) { item in
                HStack(spacing: 8) {
                    Text(item.time).font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                    Text(item.name).font(.caption.weight(.semibold)).lineLimit(1)
                    Spacer(minLength: 0)
                    Text(item.room).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                }
                .padding(.horizontal, 7).padding(.vertical, 4)
                .background(accent.opacity(0.09), in: RoundedRectangle(cornerRadius: 6))
            }
        } else {
            placeholder("打开科小喵同步教务课表")
        }
    }

    @ViewBuilder private var week: some View {
        if let lessons = data.lessons {
            let lastDay = data.weekends || lessons.contains { $0.weekday > 5 } ? 7 : 5
            HStack(alignment: .top, spacing: 4) {
                ForEach(1...lastDay, id: \.self) { day in
                    VStack(spacing: 4) {
                        Text(Self.weekdays[day - 1]).font(.caption2.weight(.semibold))
                            .foregroundStyle(day == data.weekday ? accent : .secondary)
                        ForEach(lessons.filter { $0.weekday == day }.prefix(6)) { item in
                            VStack(spacing: 2) {
                                Text(item.name).font(.system(size: 10, weight: .semibold)).lineLimit(2)
                                Text(item.time).font(.system(size: 8)).foregroundStyle(.secondary).lineLimit(1)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 5)
                            .background((day == data.weekday ? accent : Color.teal).opacity(0.12),
                                        in: RoundedRectangle(cornerRadius: 6))
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .padding(.vertical, 4)
                    .background(day == data.weekday ? accent.opacity(0.07) : .clear, in: RoundedRectangle(cornerRadius: 8))
                }
            }
        } else {
            placeholder("打开科小喵同步本周课表")
        }
    }

    private var status: some View {
        VStack(spacing: 5) {
            let days = data.exam.flatMap {
                CampusWidgetData.calendar.dateComponents([.day], from: CampusWidgetData.calendar.startOfDay(for: data.date),
                                                         to: $0.date).day
            }
            metric("最近考试", days.flatMap { $0 >= 0 ? ($0 == 0 ? "今天" : "\($0) 天") : nil } ?? "待同步", tint: .pink)
            metric("学习通待办", data.tasks.map { "\($0) 项" } ?? "待同步", tint: accent)
            metric("宿舍电量", data.electricity.map {
                $0.remaining.formatted(.number.precision(.fractionLength(0...1))) + " 度"
            } ?? "待同步", tint: .teal)
        }
    }

    private func placeholder(_ title: String) -> some View {
        Text(title).font(.caption).foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func metric(_ title: String, _ value: String, tint: Color) -> some View {
        HStack {
            Text(title).font(.caption2).lineLimit(1)
            Spacer(minLength: 3)
            Text(value).font(.caption2.bold()).foregroundStyle(tint).lineLimit(1)
        }
        .padding(.horizontal, 7).padding(.vertical, 5)
        .background(tint.opacity(0.10), in: RoundedRectangle(cornerRadius: 6))
    }
}
#endif
