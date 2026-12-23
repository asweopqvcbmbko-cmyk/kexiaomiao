import ActivityKit
import CampusCore
import SwiftUI
import WidgetKit

struct CampusClassActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CampusClassActivityAttributes.self) { context in
            phaseView(context) { phase, interval in
                activityCard(context, phase: phase, interval: interval, island: false)
                    .padding(15)
                    .activityBackgroundTint(Color(red: 0.085, green: 0.08, blue: 0.115))
            }
            .widgetURL(context.attributes.session.url)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    phaseView(context) { phase, interval in
                        activityCard(context, phase: phase, interval: interval, island: true)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 3)
                    }
                }
            } compactLeading: {
                phaseView(context) { phase, _ in
                    CatMark().fill(tint(phase), style: FillStyle(eoFill: true))
                        .frame(width: 15, height: 15)
                        .accessibilityLabel(phase.title)
                }
            } compactTrailing: {
                phaseView(context) { phase, interval in
                    let room = context.attributes.session.room
                    Group {
                        if context.state.compactRoom == true, !room.isEmpty, phase != .ended {
                            Text(room)
                        } else if let interval, showsCountdown(phase, state: context.state) {
                            Text(timerInterval: interval, countsDown: true, showsHours: false)
                        } else {
                            Text(phase == .breakTime ? "课间" : "结束")
                        }
                    }
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.72)
                    .foregroundStyle(tint(phase))
                    .frame(width: 46, alignment: .trailing)
                }
            } minimal: {
                phaseView(context) { phase, interval in
                    ZStack {
                        if context.state.showProgress != false, let interval,
                           showsCountdown(phase, state: context.state), interval.lowerBound < interval.upperBound {
                            ProgressView(timerInterval: interval, countsDown: false) {} currentValueLabel: {}
                                .progressViewStyle(.circular)
                                .tint(tint(phase))
                        }
                        CatMark().fill(tint(phase), style: FillStyle(eoFill: true))
                            .frame(width: 11, height: 11)
                    }
                    .frame(width: 21, height: 21)
                    .accessibilityLabel(phase.title)
                }
            }
            .keylineTint(tint(context.state.phase))
            .widgetURL(context.attributes.session.url)
        }
    }

    private func activityCard(_ context: ActivityViewContext<CampusClassActivityAttributes>,
                              phase: CampusClassSession.Phase, interval: ClosedRange<Date>?, island: Bool) -> some View {
        let session = context.attributes.session
        return VStack(alignment: .leading, spacing: island ? 7 : 11) {
            HStack(alignment: .center, spacing: 9) {
                artwork(size: island ? 36 : 42)
                VStack(alignment: .leading, spacing: 4) {
                    Text(session.name)
                        .font(island ? .subheadline.weight(.bold) : .headline.weight(.bold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.78)
                        .accessibilityAddTraits(.isHeader)
                    HStack(spacing: 5) {
                        phaseLine(phase, state: context.state, interval: interval)
                        Text("·").accessibilityHidden(true)
                        Text(classHours(session)).monospacedDigit()
                        if !session.room.isEmpty, !island {
                            Text("· " + session.room).truncationMode(.tail)
                                .layoutPriority(-1)
                        }
                    }
                    .font(.caption)
                    .lineLimit(1)
                    .minimumScaleFactor(0.74)
                    .foregroundStyle(.white.opacity(0.78))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                CatMark().fill(.white, style: FillStyle(eoFill: true))
                    .frame(width: island ? 15 : 18, height: island ? 15 : 18)
                    .accessibilityHidden(true)
            }
            if context.state.showProgress != false, let interval,
               showsCountdown(phase, state: context.state), interval.lowerBound < interval.upperBound {
                ProgressView(timerInterval: interval, countsDown: false) {} currentValueLabel: {}
                    .progressViewStyle(.linear)
                    .tint(.white.opacity(0.88))
                    .accessibilityLabel(phase == .lesson ? "本节课进度" : "倒计时进度")
            }
            if context.state.showActions != false, phase != .ended {
                HStack(spacing: 8) {
                    Button(intent: EndCampusClassActivityIntent(sessionID: session.id)) {
                        actionFace("取消本次提醒", symbol: "xmark")
                    }
                    Link(destination: CampusClassActivityAttributes.focusHelpURL) {
                        actionFace("勿扰设置", symbol: "moon.fill")
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func artwork(size: CGFloat) -> some View {
        Image("ClassActivityIcon")
            .resizable().scaledToFill()
            .frame(width: size, height: size)
            .clipShape(.rect(cornerRadius: size * 0.25))
            .accessibilityHidden(true)
    }

    private func actionFace(_ title: String, symbol: String) -> some View {
        Label(title, systemImage: symbol)
            .font(.system(size: 11.5, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 5)
            .frame(maxWidth: .infinity, minHeight: 29)
            .padding(.vertical, 2)
            .background(.white.opacity(0.13), in: Capsule())
            .overlay(Capsule().strokeBorder(.white.opacity(0.12), lineWidth: 1))
            .contentShape(Capsule())
    }

    @ViewBuilder private func phaseLine(_ phase: CampusClassSession.Phase,
                                        state: CampusClassActivityAttributes.ContentState,
                                        interval: ClosedRange<Date>?) -> some View {
        if let interval, showsCountdown(phase, state: state), interval.lowerBound < interval.upperBound {
            HStack(spacing: 3) {
                Text(phase == .lesson ? "本节剩余" : "距上课")
                Text(timerInterval: interval, countsDown: true, showsHours: false)
                    .monospacedDigit()
                    .frame(width: 38, alignment: .leading)
            }
            .layoutPriority(1)
        } else {
            Text(phase.title)
        }
    }

    private func showsCountdown(_ phase: CampusClassSession.Phase, state: CampusClassActivityAttributes.ContentState) -> Bool {
        phase != .ended && (phase != .breakTime || state.showBreakCountdown != false)
    }

    private func classHours(_ session: CampusClassSession) -> String {
        func time(_ date: Date) -> String {
            let clock = CampusTeachingClock.calendar.dateComponents([.hour, .minute], from: date)
            return String(format: "%02d:%02d", clock.hour ?? 0, clock.minute ?? 0)
        }
        return time(session.start) + "–" + time(session.end)
    }

    private func phaseView<Content: View>(_ context: ActivityViewContext<CampusClassActivityAttributes>,
                                          @ViewBuilder content: @escaping (CampusClassSession.Phase, ClosedRange<Date>?) -> Content) -> some View {
        let start = Date()
        let session = context.attributes.session
        return TimelineView(.explicit([start] + session.boundaries(after: start))) { timeline in
            let stage = session.phase(at: max(timeline.date, Date()))
            content(stage.kind, stage.kind == .upcoming ? context.state.interval : stage.interval)
        }
    }

    private func tint(_ phase: CampusClassSession.Phase) -> Color {
        switch phase {
        case .upcoming: return Color(red: 0.85, green: 0.82, blue: 1)
        case .lesson: return Color(red: 0.57, green: 0.92, blue: 0.82)
        case .breakTime: return Color(red: 1, green: 0.81, blue: 0.55)
        case .ended: return .white.opacity(0.65)
        }
    }
}

private struct CatMark: Shape {
    func path(in rect: CGRect) -> Path {
        let w = rect.width, h = rect.height
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * w, y: y * h) }
        var path = Path()
        path.move(to: point(0.12, 0.91))
        path.addQuadCurve(to: point(0.06, 0.49), control: point(0.02, 0.66))
        path.addCurve(to: point(0.19, 0.09), control1: point(0.03, 0.34), control2: point(0.08, 0.03))
        path.addQuadCurve(to: point(0.38, 0.25), control: point(0.27, 0.12))
        path.addQuadCurve(to: point(0.65, 0.26), control: point(0.52, 0.19))
        path.addQuadCurve(to: point(0.86, 0.11), control: point(0.82, 0.05))
        path.addCurve(to: point(0.93, 0.52), control1: point(0.96, 0.15), control2: point(0.96, 0.40))
        path.addQuadCurve(to: point(0.87, 0.91), control: point(0.99, 0.69))
        path.closeSubpath()
        for (x, y, d) in [(0.27, 0.56, 0.115), (0.46, 0.67, 0.08), (0.64, 0.56, 0.115)] {
            path.addEllipse(in: CGRect(x: x * w, y: y * h, width: d * w, height: d * h))
        }
        return path
    }
}
