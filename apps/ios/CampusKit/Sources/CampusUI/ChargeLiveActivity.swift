#if os(iOS)
import ActivityKit
import SwiftUI
import CampusCore
import CampusDesign

@MainActor
public enum ChargeLiveActivity {
    private static var refreshing = false

    public static var tracking: Bool { current?.attributes.demo == false }

    private static var current: Activity<ChargeActivityAttributes>? {
        Activity<ChargeActivityAttributes>.activities.first {
            $0.activityState == .active || $0.activityState == .stale
        }
    }

    static func matches(_ target: ChargeActivityAttributes) -> Bool {
        guard let attributes = current?.attributes else { return false }
        return attributes.stationKey == target.stationKey && attributes.deviceID == target.deviceID &&
            attributes.connectorID == target.connectorID && attributes.demo == target.demo
    }

    static func start(_ target: ChargeActivityAttributes, connector: Connector) async throws {
        let previous = current
        let stage = content(connector)
        _ = try Activity.request(attributes: target, content: stage, pushType: nil)
        await previous?.end(nil, dismissalPolicy: .immediate)
    }

    static func stop() async {
        for activity in Activity<ChargeActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    public static func refresh(backend: ChargeBackend) async {
        guard !refreshing, let activity = current, !activity.attributes.demo,
              !ProcessInfo.processInfo.arguments.contains("-demoFixtures") else { return }
        refreshing = true
        defer { refreshing = false }
        let target = activity.attributes
        do {
            guard await backend.deviceState().activated, !Task.isCancelled else { return }
            let site = try await backend.fetchSiteDetail(name: target.rawName, provider: target.provider, poll: true)
            guard !Task.isCancelled, current?.id == activity.id,
                  let connector = site.devices.first(where: { $0.stationId == target.deviceID })?.connectors?
                    .first(where: { $0.connectorId == target.connectorID }) else { return }
            let stage = content(connector)
            switch stage.state.status {
            case .charging: await activity.update(stage)
            case .available:
                await activity.update(stage, alertConfiguration: AlertConfiguration(
                    title: "充电口已空闲", body: "点按查看插口详情", sound: .default
                ))
                await activity.end(stage, dismissalPolicy: .after(.now.addingTimeInterval(120)))
            case .fault, .offline, .unknown:
                // Allow the previous reading to become stale during collector outages.
                break
            }
        } catch {
            // The Live Activity displays the last successful reading until the system marks it stale.
        }
    }

    private static func content(_ connector: Connector) -> ActivityContent<ChargeActivityAttributes.ContentState> {
        ActivityContent(state: .init(connector: connector), staleDate: .now.addingTimeInterval(600))
    }
}

struct PortLiveActivityControl: View {
    @Environment(\.theme) private var theme
    let target: ChargeActivityAttributes
    let connector: Connector
    @State private var tracking = false
    @State private var busy = false
    @State private var message: String?

    var body: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text(tracking ? "灵动岛充电实况运行中" : "灵动岛实况跟踪")
                    .font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                Text(message ?? "在锁屏和灵动岛查看已充时长，后台更新由 iOS 调度。")
                    .font(.campus(11)).foregroundStyle(theme.grey)
            }
            Spacer(minLength: 4)
            Button {
                Task { await toggle() }
            } label: {
                ChipLabel(busy ? "处理中…" : tracking ? "关闭实况" : "开启实况",
                          selected: tracking, icon: .bolt)
            }
            .buttonStyle(.plain)
            .disabled(busy)
        }
        .padding(12)
        .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.picture))
        .overlay(RoundedRectangle(cornerRadius: Radius.picture).strokeBorder(theme.hairline))
        .task(id: target.connectorID) {
            tracking = ChargeLiveActivity.matches(target)
            for await _ in Activity<ChargeActivityAttributes>.activityUpdates {
                tracking = ChargeLiveActivity.matches(target)
            }
        }
    }

    private func toggle() async {
        Haptics.light()
        busy = true
        defer { busy = false }
        message = nil
        if ChargeLiveActivity.matches(target) {
            await ChargeLiveActivity.stop()
        } else if !ActivityAuthorizationInfo().areActivitiesEnabled {
            message = "请在系统设置中允许科小喵使用实时活动。"
        } else {
            do { try await ChargeLiveActivity.start(target, connector: connector) }
            catch { message = "暂时无法开启实况，请稍后重试。" }
        }
        tracking = ChargeLiveActivity.matches(target)
    }
}
#endif
