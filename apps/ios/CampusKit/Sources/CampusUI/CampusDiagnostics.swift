import SwiftUI

@MainActor
final class CampusDiagnostics: ObservableObject {
    enum Operation: String, Codable {
        case education = "教务同步"
        case timetable = "课表同步"
        case study = "学习通同步"
        case schoolRenewal = "教务自动续登"
        case studyRenewal = "学习通自动续登"
        case aircon = "空调电读数"
        case notices = "校园通知"
        case charges = "充电桩列表"
        case site = "充电站详情"
        case updates = "上游版本检查"
    }

    enum Outcome: String, Codable {
        case succeeded = "成功"
        case partial = "部分来源失败"
        case signIn = "需要授权"
        case limited = "服务限流"
        case network = "网络或服务错误"
        case unexpected = "响应格式异常"
        case noReading = "未返回读数"
        case failed = "失败"
    }

    struct Entry: Codable {
        let time: Date
        let operation: Operation
        let outcome: Outcome
    }

    static let shared = CampusDiagnostics()
    private static let key = "campus.diagnostics.events"
    private let defaults: UserDefaults
    @Published private(set) var entries: [Entry]

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        entries = defaults.data(forKey: Self.key).flatMap { try? JSONDecoder().decode([Entry].self, from: $0) } ?? []
    }

    func record(_ operation: Operation, _ outcome: Outcome) {
        entries.append(Entry(time: .now, operation: operation, outcome: outcome))
        entries = Array(entries.suffix(80))
        if let data = try? JSONEncoder().encode(entries) { defaults.set(data, forKey: Self.key) }
    }

    // Capture only fixed categories. Error details can contain account or request data.
    func record(_ operation: Operation, portalError: Error) {
        switch portalError as? CampusPortalError {
        case .signIn: record(operation, .signIn)
        case .busy: record(operation, .limited)
        case .network: record(operation, .network)
        case .unexpected: record(operation, .unexpected)
        case .noReading: record(operation, .noReading)
        case nil: record(operation, .failed)
        }
    }

    func clear() {
        entries = []
        defaults.removeObject(forKey: Self.key)
    }

    func reportLines(limit: Int) -> [String] {
        entries.suffix(limit).reversed().map { entry in
            "\(entry.time.formatted(.dateTime.month().day().hour().minute())) · \(entry.operation.rawValue) · \(entry.outcome.rawValue)"
        }
    }
}
