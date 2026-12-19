import ActivityKit
import SwiftUI
import WidgetKit
import CampusCore

struct CampusClassActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CampusClassActivityAttributes.self) { context in
            phaseView(context) { phase, interval in
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        status(phase)
                        Spacer(minLength: 8)
                        expandedCountdown(context, phase: phase, interval: interval)
                    }
                    details(context, phase: phase, interval: interval)
                }
                .padding(16)
                .foregroundStyle(.white)
                .activityBackgroundTint(Color(red: 0.11, green: 0.10, blue: 0.18))
            }
            .widgetURL(context.attributes.session.url)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    phaseView(context) { phase, _ in status(phase) }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    phaseView(context) { phase, interval in
                        expandedCountdown(context, phase: phase, interval: interval)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    phaseView(context) { phase, interval in
                        details(context, phase: phase, interval: interval)
                            .padding(.top, 5)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            } compactLeading: {
                phaseView(context) { phase, _ in
                    Image(systemName: symbol(phase))
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(tint(phase))
                        .accessibilityLabel(phase.title)
                }
            } compactTrailing: {
                phaseView(context) { phase, interval in
                    Group {
                        if context.state.compactRoom == true, !context.attributes.session.room.isEmpty, phase != .ended {
                            Text(context.attributes.session.room)
                        } else {
                            countdown(phase, interval: interval, showBreak: context.state.showBreakCountdown != false)
                        }
                    }
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .foregroundStyle(tint(phase))
                    .frame(width: 46, alignment: .trailing)
                }
            } minimal: {
                phaseView(context) { phase, interval in
                    ZStack {
                        if context.state.showProgress != false, let interval,
                           interval.lowerBound < interval.upperBound,
                           phase != .breakTime || context.state.showBreakCountdown != false {
                            ProgressView(timerInterval: interval, countsDown: false) {} currentValueLabel: {}
                                .progressViewStyle(.circular)
                                .tint(tint(phase))
                        }
                        Image(systemName: symbol(phase))
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(tint(phase))
                    }
                    .frame(width: 21, height: 21)
                    .accessibilityLabel(phase.title)
                }
            }
            .keylineTint(tint(context.state.phase))
            .widgetURL(context.attributes.session.url)
        }
    }

    private func status(_ phase: CampusClassSession.Phase) -> some View {
        Label(phase.title, systemImage: symbol(phase))
            .font(.caption.weight(.semibold))
            .foregroundStyle(tint(phase))
            .lineLimit(1)
    }

    private func expandedCountdown(_ context: ActivityViewContext<CampusClassActivityAttributes>,
                                   phase: CampusClassSession.Phase, interval: ClosedRange<Date>?) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            countdown(phase, interval: interval, showBreak: context.state.showBreakCountdown != false)
                .font(.system(.headline, design: .rounded).weight(.semibold))
                .monospacedDigit()
                .contentTransition(.numericText(countsDown: true))
            if phase != .ended && (phase != .breakTime || context.state.showBreakCountdown != false) {
                Text(phase == .lesson ? "本节剩余" : "距上课")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.62))
            }
        }
        .lineLimit(1)
        .foregroundStyle(tint(phase))
    }

    private func details(_ context: ActivityViewContext<CampusClassActivityAttributes>, phase: CampusClassSession.Phase,
                         interval: ClosedRange<Date>?) -> some View {
        let session = context.attributes.session
        return VStack(alignment: .leading, spacing: 8) {
            Text(session.name).font(.headline).foregroundStyle(.white).lineLimit(2)
            HStack(spacing: 8) {
                if !session.room.isEmpty {
                    Label(session.room, systemImage: "mappin").lineLimit(1)
                }
                Text(session.start, style: .time)
                Text("–").accessibilityHidden(true)
                Text(session.end, style: .time)
            }
            .font(.caption)
            .foregroundStyle(.white.opacity(0.72))
            if context.state.showProgress != false, let interval, interval.lowerBound < interval.upperBound,
               phase != .breakTime || context.state.showBreakCountdown != false {
                ProgressView(timerInterval: interval, countsDown: false) {} currentValueLabel: {}
                    .tint(tint(phase))
            }
            if context.state.showActions != false, phase != .ended {
                HStack {
                    Link(destination: session.url) {
                        Label("看课表", systemImage: "calendar")
                    }
                    Spacer(minLength: 0)
                    Button(intent: EndCampusClassActivityIntent(sessionID: session.id)) {
                        Label("结束实况", systemImage: "xmark")
                    }
                }
                .font(.caption2.weight(.semibold))
                .buttonStyle(.bordered)
                .tint(tint(phase))
            }
        }
    }

    private func phaseView<Content: View>(_ context: ActivityViewContext<CampusClassActivityAttributes>,
                                          @ViewBuilder content: @escaping (CampusClassSession.Phase, ClosedRange<Date>?) -> Content) -> some View {
        let start = Date()
        let session = context.attributes.session
        return TimelineView(.explicit([start] + session.boundaries(after: start))) { timeline in
            let stage = session.phase(at: max(timeline.date, start))
            let interval = stage.kind == .upcoming ? context.state.interval : stage.interval
            content(stage.kind, interval)
        }
    }

    private func symbol(_ phase: CampusClassSession.Phase) -> String {
        switch phase {
        case .upcoming: return "graduationcap.fill"
        case .lesson: return "book.fill"
        case .breakTime: return "cup.and.saucer.fill"
        case .ended: return "checkmark"
        }
    }

    private func tint(_ phase: CampusClassSession.Phase) -> Color {
        switch phase {
        case .upcoming: return Color(red: 0.76, green: 0.72, blue: 1)
        case .lesson: return Color(red: 0.41, green: 0.89, blue: 0.76)
        case .breakTime: return Color(red: 1, green: 0.78, blue: 0.42)
        case .ended: return .white.opacity(0.64)
        }
    }

    @ViewBuilder private func countdown(_ phase: CampusClassSession.Phase, interval: ClosedRange<Date>?, showBreak: Bool) -> some View {
        if phase == .breakTime && !showBreak {
            Text("课间")
        } else if let interval, interval.lowerBound < interval.upperBound {
            Text(timerInterval: interval, countsDown: true, showsHours: false)
        } else if phase == .ended {
            Text("已结束")
        }
    }
}
