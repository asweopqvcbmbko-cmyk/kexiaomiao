import SwiftUI
import WidgetKit
import CampusCore

@main
struct CampusWidgets: WidgetBundle {
    var body: some Widget {
        ChargeActivityWidget()
        CampusClassActivityWidget()
        CampusHomeWidget(mode: .today)
        CampusHomeWidget(mode: .week)
        CampusHomeWidget(mode: .status)
    }
}

private struct CampusHomeWidget: Widget {
    let mode: CampusWidgetMode

    init() { self.init(mode: .today) }

    init(mode: CampusWidgetMode) { self.mode = mode }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "campus.\(mode.rawValue)", provider: CampusWidgetProvider()) { entry in
            CampusWidgetContent(mode: mode, data: entry.data)
                .privacySensitive()
                .containerBackground(for: .widget) { CampusWidgetBackground(data: entry.data) }
                .widgetURL(URL(string: mode == .status ? "kexiaomiao://home/cards" : "kexiaomiao://academic/schedule"))
        }
        .configurationDisplayName(mode.title)
        .description(mode == .status ? "考试、学习通待办和宿舍电量。" : "查看近期同步的教务课表。")
        .supportedFamilies(mode == .week ? [.systemLarge] : mode == .today ? [.systemMedium] : [.systemSmall, .systemMedium])
    }
}

private struct CampusWidgetEntry: TimelineEntry {
    var data: CampusWidgetSnapshot
    var date: Date { data.date }
}

private struct CampusWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> CampusWidgetEntry { CampusWidgetEntry(data: .sample()) }
    func getSnapshot(in context: Context, completion: @escaping (CampusWidgetEntry) -> Void) { completion(context.isPreview ? placeholder(in: context) : read()) }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CampusWidgetEntry>) -> Void) {
        let now = read()
        var entries = [now]
        let calendar = CampusWidgetData.calendar
        if let tomorrow = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now.date)) {
            var next = now
            next.data.date = tomorrow
            entries.append(next)
            let followingDay = calendar.date(byAdding: .day, value: 1, to: tomorrow) ?? tomorrow.addingTimeInterval(86400)
            completion(Timeline(entries: entries, policy: .after(followingDay)))
        } else {
            completion(Timeline(entries: entries, policy: .after(now.date.addingTimeInterval(3600))))
        }
    }

    private func read() -> CampusWidgetEntry {
        CampusWidgetEntry(data: .read())
    }
}
