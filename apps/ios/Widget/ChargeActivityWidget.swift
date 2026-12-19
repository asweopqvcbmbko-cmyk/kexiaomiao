import ActivityKit
import SwiftUI
import WidgetKit
import CampusCore

struct ChargeActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ChargeActivityAttributes.self) { context in
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Label(context.attributes.station, systemImage: "bolt.fill")
                        .font(.headline).lineLimit(1)
                    Spacer()
                    Text(context.attributes.demo ? "演示" : context.state.status.label)
                        .font(.caption.weight(.semibold)).foregroundStyle(Color.mint)
                }
                HStack {
                    Text("\(context.attributes.connectorLabel) 号口")
                    Spacer()
                    elapsed(context)
                }
                .font(.subheadline).monospacedDigit()
                if !context.isStale, let started = context.state.startedAt {
                    ProgressView(timerInterval: started...started.addingTimeInterval(12 * 3600), countsDown: false) {
                        EmptyView()
                    } currentValueLabel: {
                        Text("预计最多 12 小时").font(.caption2)
                    }
                    .tint(.mint)
                }
            }
            .padding(16)
            .foregroundStyle(.white)
            .activityBackgroundTint(Color(red: 0.12, green: 0.11, blue: 0.19))
            .widgetURL(context.attributes.url)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("\(context.attributes.connectorLabel) 号口", systemImage: "bolt.fill")
                        .font(.caption.weight(.semibold)).foregroundStyle(Color.mint)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    elapsed(context).font(.caption.weight(.semibold)).monospacedDigit()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(context.attributes.station).font(.headline).lineLimit(1)
                }
            } compactLeading: {
                Image(systemName: "bolt.fill").foregroundStyle(Color.mint)
            } compactTrailing: {
                elapsed(context).font(.caption2.weight(.semibold)).monospacedDigit()
            } minimal: {
                Image(systemName: "bolt.fill").foregroundStyle(Color.mint)
            }
            .widgetURL(context.attributes.url)
        }
    }

    @ViewBuilder private func elapsed(_ context: ActivityViewContext<ChargeActivityAttributes>) -> some View {
        if context.isStale {
            Text("待更新")
        } else if let started = context.state.startedAt {
            Text(started, style: .timer)
        } else {
            Text(context.state.status.label)
        }
    }
}
