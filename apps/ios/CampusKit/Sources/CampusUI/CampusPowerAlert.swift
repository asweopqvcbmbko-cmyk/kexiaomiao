#if os(iOS)
import Foundation
import UserNotifications

@MainActor
public enum CampusPowerAlert {
    nonisolated public static let notificationPrefix = "campus.power."
    static let enabledKey = "campus.powerAlert.enabled"
    static let thresholdKey = "campus.powerAlert.threshold"

    enum Meter: String {
        case lighting, aircon

        var title: String { self == .lighting ? "照明电" : "空调电" }
    }

    private static var sending: Set<Meter> = []
    private static var generations: [Meter: UUID] = [:]

    private static func key(_ meter: Meter) -> String { "campus.powerAlert.last.\(meter.rawValue)" }

    static func reset(_ meter: Meter) {
        generations[meter] = UUID()
        UserDefaults.standard.removeObject(forKey: key(meter))
    }

    static func evaluate(_ meter: Meter, remaining: Double) async {
        let defaults = UserDefaults.standard
        guard remaining.isFinite, CampusAcademicReminders.localEnabled, defaults.bool(forKey: enabledKey) else { return }
        let threshold = min(100, max(1, defaults.object(forKey: thresholdKey) as? Int ?? 10))
        if remaining >= Double(threshold) {
            reset(meter)
            return
        }
        let historyKey = key(meter)
        guard defaults.integer(forKey: historyKey) != threshold, sending.insert(meter).inserted else { return }
        let generation = generations[meter]
        defer { sending.remove(meter) }
        let center = UNUserNotificationCenter.current()
        let authorization = await center.notificationSettings().authorizationStatus
        guard [.authorized, .provisional, .ephemeral].contains(authorization), !Task.isCancelled,
              generation == generations[meter], CampusAcademicReminders.localEnabled, defaults.bool(forKey: enabledKey) else { return }
        let content = UNMutableNotificationContent()
        content.title = meter.title + "余量偏低"
        content.body = "当前剩余 \(remaining.formatted(.number.precision(.fractionLength(0...1)))) 度，已低于 \(threshold) 度。"
        content.sound = .default
        let id = notificationPrefix + meter.rawValue
        do {
            try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
            if generation == generations[meter] { defaults.set(threshold, forKey: historyKey) }
        } catch {}
    }
}
#endif
