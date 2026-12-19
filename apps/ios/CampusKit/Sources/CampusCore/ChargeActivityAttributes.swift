#if os(iOS)
import ActivityKit
import Foundation

public struct ChargeActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public let status: ConnectorStatus
        public let elapsedMinutes: Int?
        public let refreshedAt: Date

        public init(connector: Connector, refreshedAt: Date = .now) {
            status = ConnectorStatus(raw: connector.status)
            elapsedMinutes = status == .charging ? connector.elapsedMinutes.map { max(0, $0) } : nil
            self.refreshedAt = refreshedAt
        }

        public var startedAt: Date? {
            elapsedMinutes.map { refreshedAt.addingTimeInterval(-Double($0) * 60) }
        }
    }

    public let station: String
    public let stationKey: String
    public let rawName: String
    public let provider: String
    public let deviceID: String
    public let connectorID: String
    public let demo: Bool

    public init(station: StationRow, deviceID: String, connectorID: String, demo: Bool) {
        self.station = station.name
        stationKey = station.key
        rawName = station.rawName
        provider = station.provider
        self.deviceID = deviceID
        self.connectorID = connectorID
        self.demo = demo
    }

    public var connectorLabel: String { ChargeRules.connectorDisplayLabel(connectorID) }

    public var url: URL? {
        var components = URLComponents(string: "kexiaomiao://charge/port")
        components?.queryItems = [
            URLQueryItem(name: "station", value: stationKey),
            URLQueryItem(name: "device", value: deviceID),
            URLQueryItem(name: "connector", value: connectorID)
        ]
        return components?.url
    }
}
#endif
