import SwiftUI
import CampusDesign
import CampusCore
import CampusUI
import BackgroundTasks
import UserNotifications

/// iOS 原生入口。
///
/// 注：Info.plist / Assets.xcassets / App target 由 `project.yml`（XcodeGen 2.49.1）
/// 生成 `CampusCharge.xcodeproj`。业务代码全部在 `CampusKit` SwiftPM 包里，
/// 可在无 Xcode 的 macOS 主机上用 `swift build` / `swift test` 验证。
@main
struct CampusChargeApp: App {
    @StateObject private var appState = AppState()
    @AppStorage("campus.theme.mode") private var themeRaw = CampusThemeMode.system.rawValue

    private var themeMode: CampusThemeMode {
        CampusThemeMode(rawValue: themeRaw) ?? .system
    }

    var body: some Scene {
        WindowGroup {
            CampusThemeHost(mode: themeMode) {
                ChargeNotificationHost(controller: appState.chargeController, runtime: appState.notifications) {
                    CampusRootView(controller: appState.chargeController, initialTab: appState.initialTab)
                }
            }
            .tint(Color(hex: "#5548d9"))
        }
        .backgroundTask(.appRefresh(ChargeNotificationRuntime.taskID)) {
            await appState.notifications.refreshInBackground()
        }
    }
}

@MainActor
final class AppState: ObservableObject {
    let chargeController: ChargeController
    let notifications: ChargeNotificationRuntime

    var initialTab: CampusTab {
        if ProcessInfo.processInfo.arguments.contains("-tabChargers") { return .chargers }
        if ProcessInfo.processInfo.arguments.contains("-tabProfile") { return .profile }
        if ProcessInfo.processInfo.arguments.contains("-tabResources") { return .resources }
        if ProcessInfo.processInfo.arguments.contains("-tabStudy") { return .study }
        return .home
    }

    init() {
        let store = KeychainCredentialStore(service: "top.qianze.campuscharge.ios", account: "device-credential")
        let backend = ChargeBackend(
            store: store,
            stationReadTransport: URLSessionTransport(timeout: 3.5),
            platform: "ios",
            appVersion: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? CampusReleaseManifest.portBaseline,
            deviceModel: Self.deviceModel()
        )
        self.chargeController = ChargeController(backend: backend)
        notifications = ChargeNotificationRuntime(backend: backend)
    }

    static func deviceModel() -> String {
        #if canImport(UIKit)
        var info = utsname()
        uname(&info)
        return withUnsafePointer(to: &info.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) {
                String(cString: $0)
            }
        }
        #else
        return "Mac"
        #endif
    }
}

private struct ChargeNotificationHost<Content: View>: View {
    @Environment(\.scenePhase) private var phase
    @AppStorage(ChargeNotificationPreference.key) private var enabled = false
    @AppStorage(CampusNoticeDigest.enabledKey) private var digestEnabled = false
    @AppStorage(CampusNoticeDigest.minutesKey) private var digestMinutes = CampusNoticeDigest.defaultMinutes
    @ObservedObject var controller: ChargeController
    let runtime: ChargeNotificationRuntime
    @ViewBuilder let content: () -> Content

    private var eligible: Bool {
        enabled && controller.deviceActivated && !controller.deviceRevoked && !controller.demoFixtures
    }

    var body: some View {
        content()
            .onChange(of: eligible, initial: true) { _, _ in update() }
            .onChange(of: phase) { _, _ in update() }
            .onChange(of: digestEnabled) { _, _ in update() }
            .onChange(of: digestMinutes) { _, _ in update() }
            .task(id: phase == .active && digestEnabled ? digestMinutes : -1) {
                guard phase == .active, digestEnabled, !controller.demoFixtures else { return }
                while !Task.isCancelled {
                    await CampusNoticeDigest.shared.deliverIfDue()
                    do { try await Task.sleep(for: .seconds(60)) } catch { return }
                }
            }
            .task(id: phase) {
                guard phase == .active, !controller.demoFixtures else { return }
                while !Task.isCancelled {
                    await ChargeLiveActivity.refresh(backend: controller.backend)
                    do { try await Task.sleep(for: .seconds(300)) } catch { return }
                }
            }
    }

    private func update() {
        runtime.setForeground(active: phase == .active && eligible)
        let live = ChargeLiveActivity.tracking
        let charging = (eligible || live) && !controller.deviceRevoked
        let classActivity = CampusClassLiveActivity.shared.nextCheck() != nil
        if (!charging && !digestEnabled && !classActivity) || controller.demoFixtures {
            runtime.cancelBackgroundRefresh()
        } else if phase == .background {
            runtime.scheduleBackgroundRefresh(charging: charging)
        }
    }
}

final class ChargeNotificationRuntime: NSObject, UNUserNotificationCenterDelegate {
    static let taskID = "top.qianze.campuscharge.ios.empty-port-refresh"
    private static let deliveredKey = "campus.chargers.deliveredEvents"
    private let backend: ChargeBackend
    private let poller: ChargeNotifyPoller

    init(backend: ChargeBackend) {
        self.backend = backend
        self.poller = ChargeNotifyPoller(hooks: .init(
            poll: {
                let settings = await UNUserNotificationCenter.current().notificationSettings()
                guard Self.authorized(settings), !Task.isCancelled,
                      UserDefaults.standard.bool(forKey: ChargeNotificationPreference.key),
                      await backend.deviceState().activated else { return [] }
                return try await backend.fetchPendingEvents()
            },
            notify: { await Self.deliver($0) },
            ack: { try await backend.ackEvents($0) }
        ))
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let id = response.notification.request.identifier
        await MainActor.run {
            if id == CampusNoticeDigest.notificationID || id == CampusNoticeDigest.notificationID + ".test" {
                UserDefaults.standard.set(UUID().uuidString, forKey: CampusNoticeDigest.openRequestKey)
            } else if id.hasPrefix(CampusAcademicReminders.reviewPrefix) {
                UserDefaults.standard.set("resources", forKey: CampusAcademicReminders.openRequestKey)
            } else if id.hasPrefix(CampusAcademicReminders.examPrefix) {
                UserDefaults.standard.set("exams", forKey: CampusAcademicReminders.openRequestKey)
            } else if id.hasPrefix(CampusAcademicReminders.coursePrefix) || id.hasPrefix(CampusAcademicReminders.morningPrefix) ||
                        id.hasPrefix(CampusAcademicReminders.eveningPrefix) {
                UserDefaults.standard.set("schedule", forKey: CampusAcademicReminders.openRequestKey)
            } else if id.hasPrefix(CampusAcademicReminders.studyPrefix) {
                UserDefaults.standard.set("study", forKey: CampusAcademicReminders.openRequestKey)
            } else if id.hasPrefix(CampusPowerAlert.notificationPrefix) {
                UserDefaults.standard.set("power", forKey: CampusAcademicReminders.openRequestKey)
            }
        }
    }

    func setForeground(active: Bool) {
        if active { poller.start() }
        else { poller.stop() }
    }

    func cancelBackgroundRefresh() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: Self.taskID)
    }

    @MainActor
    func scheduleBackgroundRefresh(charging: Bool) {
        let chargingDate = charging ? Date(timeIntervalSinceNow: 15 * 60) : nil
        let dates = [chargingDate, CampusNoticeDigest.shared.nextCheck(), CampusClassLiveActivity.shared.nextCheck()]
        guard let earliest = dates.compactMap({ $0 }).min() else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.taskID)
        request.earliestBeginDate = earliest
        try? BGTaskScheduler.shared.submit(request)
    }

    @MainActor
    func refreshInBackground() async {
        guard !ProcessInfo.processInfo.arguments.contains("-demoFixtures") else { return }
        let activated = await backend.deviceState().activated
        let alerts = activated && UserDefaults.standard.bool(forKey: ChargeNotificationPreference.key)
        let tracking = activated && ChargeLiveActivity.tracking
        scheduleBackgroundRefresh(charging: alerts || tracking)
        await CampusClassLiveActivity.shared.refresh(allowStarting: false)
        await CampusNoticeDigest.shared.deliverIfDue()
        if tracking { await ChargeLiveActivity.refresh(backend: backend) }
        if alerts { await poller.tick() }
        guard !Task.isCancelled else { return }
        cancelBackgroundRefresh()
        scheduleBackgroundRefresh(charging: alerts || tracking)
    }

    private static func authorized(_ settings: UNNotificationSettings) -> Bool {
        [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus)
    }

    private static func deliver(_ events: [ChargeEvent]) async -> [Int64] {
        let center = UNUserNotificationCenter.current()
        guard authorized(await center.notificationSettings()) else { return [] }
        let defaults = UserDefaults.standard
        var remembered = defaults.stringArray(forKey: deliveredKey) ?? []
        var delivered: [Int64] = []
        for event in events {
            guard !Task.isCancelled, defaults.bool(forKey: ChargeNotificationPreference.key) else { break }
            let id = String(event.id)
            if remembered.contains(id) {
                delivered.append(event.id)
                continue
            }
            let content = UNMutableNotificationContent()
            content.title = ChargeNotificationCopy.title(for: event)
            content.body = ChargeNotificationCopy.body(for: event)
            content.sound = .default
            let request = UNNotificationRequest(identifier: "campus.charge.\(id)", content: content, trigger: nil)
            do {
                try await center.add(request)
                remembered.append(id)
                defaults.set(Array(remembered.suffix(256)), forKey: deliveredKey)
                delivered.append(event.id)
            } catch {
                continue
            }
        }
        return delivered
    }
}
