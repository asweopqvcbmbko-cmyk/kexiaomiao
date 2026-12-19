#if os(iOS)
import SwiftUI
import UserNotifications
import CampusCore
import CampusDesign

@MainActor
public final class CampusNoticeDigest {
    public static let shared = CampusNoticeDigest()
    public static let enabledKey = "campus.noticeDigest.enabled"
    public static let minutesKey = "campus.noticeDigest.minuteOfDay"
    public static let defaultMinutes = 12 * 60
    public static let openRequestKey = "campus.noticeDigest.openRequest"
    public nonisolated static let notificationID = "campus.noticeDigest"

    private static let completedKey = "campus.noticeDigest.completedDay"
    private static let seenKey = "campus.noticeDigest.seen"
    private let defaults = UserDefaults.standard
    private var sending = false
    private var retryAt: Date?

    private init() {}

    public func nextCheck(now: Date = .now) -> Date? {
        guard CampusAcademicReminders.localEnabled, defaults.bool(forKey: Self.enabledKey) else { return nil }
        let start = scheduledTime(now: now)
        if !Calendar.current.isDate(defaults.object(forKey: Self.completedKey) as? Date ?? .distantPast, inSameDayAs: now) {
            return max(now.addingTimeInterval(60), start, retryAt ?? .distantPast)
        }
        return Calendar.current.date(byAdding: .day, value: 1, to: start)
    }

    public func deliverIfDue(now: Date = .now) async {
        guard CampusAcademicReminders.localEnabled, defaults.bool(forKey: Self.enabledKey),
              now >= scheduledTime(now: now), now >= (retryAt ?? .distantPast),
              !Calendar.current.isDate(defaults.object(forKey: Self.completedKey) as? Date ?? .distantPast, inSameDayAs: now) else { return }
        retryAt = now.addingTimeInterval(10 * 60)
        _ = await deliver(now: now, test: false)
    }

    func sendTest() async -> Bool {
        await deliver(now: .now, test: true)
    }

    private func scheduledTime(now: Date) -> Date {
        let minutes = min(1439, max(0, defaults.object(forKey: Self.minutesKey) as? Int ?? Self.defaultMinutes))
        return Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: now) ?? now
    }

    private func deliver(now: Date, test: Bool) async -> Bool {
        guard !sending else { return false }
        sending = true
        defer { sending = false }
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        guard [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus), !Task.isCancelled else { return false }
        let subscribed = CampusNoticeController.savedCollegeIDs()
        let colleges = CampusNotice.CollegeSource.all.filter { subscribed.contains($0.id) }.prefix(5)
        let cached = CampusNoticeController.savedPublicItems().filter { item in
            item.portalID == nil && (item.college.map { subscribed.contains($0.id) } ?? true)
        }
        let recent = await withTaskGroup(of: [CampusNotice]?.self, returning: (items: [CampusNotice], succeeded: Bool).self) { group in
            let known = Set(cached.map(\.id))
            for source in CampusNotice.Source.publicSources {
                group.addTask { try? await CampusNotice.fetch(source, knownIDs: known) }
            }
            for college in colleges {
                group.addTask { try? await CampusNotice.fetchCollege(college) }
            }
            var notices: [CampusNotice] = []
            var succeeded = false
            for await result in group {
                if let result {
                    notices += result
                    succeeded = true
                }
            }
            return (notices, succeeded)
        }
        guard !Task.isCancelled, test || (CampusAcademicReminders.localEnabled && defaults.bool(forKey: Self.enabledKey)) else { return false }
        guard test || recent.succeeded || !cached.isEmpty else { return false }

        let remembered = defaults.stringArray(forKey: Self.seenKey) ?? []
        let digest = CampusNoticeSummary(items: recent.items + cached, now: now, previouslySent: Set(remembered), preview: test)
        if digest.noticeIDs.isEmpty && !test {
            if recent.succeeded { defaults.set(now, forKey: Self.completedKey) }
            return false
        }
        let content = UNMutableNotificationContent()
        content.title = test ? "每日通知汇总 · 测试" : "每日通知汇总 · \(digest.noticeIDs.count) 条新通知"
        content.body = digest.body
        content.sound = .default
        let id = test ? Self.notificationID + ".test" : Self.notificationID
        do {
            try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
            if !test {
                defaults.set(now, forKey: Self.completedKey)
                defaults.set(Array((remembered + digest.noticeIDs).suffix(512)), forKey: Self.seenKey)
            }
            return true
        } catch {
            return false
        }
    }
}

struct CampusNoticeDigestSettings: View {
    @Environment(\.theme) private var theme
    @AppStorage(CampusNoticeDigest.enabledKey) private var enabled = false
    @AppStorage(CampusNoticeDigest.minutesKey) private var minutes = CampusNoticeDigest.defaultMinutes
    @State private var busy = false
    @State private var message: String?

    var body: some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 12) {
                Toggle("每日通知汇总", isOn: Binding(get: { enabled }, set: setEnabled))
                    .font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                Text("汇总全校通知、校园新闻、教务处及已订阅学院的最新公开通知。后台发送时间由 iOS 调度。")
                    .font(.campus(12)).foregroundStyle(theme.grey)
                if enabled {
                    DatePicker("汇总时间", selection: time, displayedComponents: .hourAndMinute)
                        .font(.campus(14))
                }
                CampusGlassAction(busy ? "正在读取校园通知…" : "测试通知午报", fullWidth: true) {
                    guard !busy else { return }
                    busy = true
                    Task {
                        if await requestPermission() {
                            message = await CampusNoticeDigest.shared.sendTest() ? "已发送测试通知。" : "暂时无法发送测试通知，请稍后重试。"
                        }
                        busy = false
                    }
                }
                .disabled(busy)
                if let message { Text(message).font(.campus(12)).foregroundStyle(theme.grey) }
            }
        }
        .tint(theme.iris)
    }

    private var time: Binding<Date> {
        Binding(get: {
            Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: .now) ?? .now
        }, set: { date in
            let components = Calendar.current.dateComponents([.hour, .minute], from: date)
            minutes = (components.hour ?? 12) * 60 + (components.minute ?? 0)
        })
    }

    private func setEnabled(_ value: Bool) {
        if value { Task { enabled = await requestPermission() } }
        else { enabled = false }
    }

    private func requestPermission() async -> Bool {
        do {
            let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
            message = allowed ? nil : "请在系统设置中允许科小喵发送通知。"
            return allowed
        } catch {
            message = "暂时无法开启系统通知，请重试。"
            return false
        }
    }
}
#endif
