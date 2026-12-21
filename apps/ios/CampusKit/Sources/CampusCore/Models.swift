import Foundation

// MARK: - Wire models (`/api/v1/*`)

/// Platform connector status. Backend sends one of these uppercase strings.
public enum ConnectorStatus: String, Codable, CaseIterable, Sendable {
    case available = "AVAILABLE"
    case charging = "CHARGING"
    case offline = "OFFLINE"
    case fault = "FAULT"
    case unknown = "UNKNOWN"

    public init(raw: String?) {
        let s = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        self = ConnectorStatus(rawValue: s) ?? .unknown
    }

    public var label: String {
        switch self {
        case .available: return "空闲"
        case .charging: return "充电中"
        case .fault: return "故障"
        case .offline: return "离线"
        case .unknown: return "未知"
        }
    }
}

/// One physical charging port.
///
/// `connectorId` is the **platform original identifier** — never `+1`, never renumbered
/// (CONTRACT §4.1). It is kept as a `String` end-to-end.
public struct Connector: Codable, Equatable, Hashable, Sendable, Identifiable {
    public var connectorId: String
    public var status: String
    public var power: Double?
    public var elapsedMinutes: Int?
    public var chargingSince: String?
    public var remainingMinutes: Int?
    public var estimatedEndTime: String?
    public var elapsedSource: String?
    /// Filled by `groupByStation` so a port always carries its device.
    public var stationId: String?

    public var id: String { "\(stationId ?? "")|\(connectorId)" }

    public init(connectorId: String,
                status: String,
                power: Double? = nil,
                elapsedMinutes: Int? = nil,
                chargingSince: String? = nil,
                remainingMinutes: Int? = nil,
                estimatedEndTime: String? = nil,
                elapsedSource: String? = nil,
                stationId: String? = nil) {
        self.connectorId = connectorId
        self.status = status
        self.power = power
        self.elapsedMinutes = elapsedMinutes
        self.chargingSince = chargingSince
        self.remainingMinutes = remainingMinutes
        self.estimatedEndTime = estimatedEndTime
        self.elapsedSource = elapsedSource
        self.stationId = stationId
    }
}

public struct StationJump: Codable, Equatable, Hashable, Sendable {
    public var name: String?
    public var appId: String?
    public init(name: String? = nil, appId: String? = nil) {
        self.name = name
        self.appId = appId
    }
}

/// One physical device as returned by `/api/v1/stations` and `/api/v1/site`.
public struct StationItem: Codable, Equatable, Sendable {
    public var provider: String
    public var providerHost: String?
    public var stationId: String
    public var name: String
    public var areaId: String?
    public var zone: String?
    public var totalPorts: Int?
    public var freePorts: Int?
    public var chargingPorts: Int?
    public var lat: Double?
    public var lng: Double?
    public var distanceMeters: Double?
    public var online: Bool?
    public var sourceUpdatedAt: String?
    public var syncedAt: String?
    public var connectors: [Connector]?
    public var maxElapsedMinutes: Int?
    public var jump: StationJump?

    public init(provider: String, providerHost: String? = nil, stationId: String, name: String,
                areaId: String? = nil, zone: String? = nil, totalPorts: Int? = nil,
                freePorts: Int? = nil, chargingPorts: Int? = nil, lat: Double? = nil,
                lng: Double? = nil, distanceMeters: Double? = nil, online: Bool? = nil,
                sourceUpdatedAt: String? = nil, syncedAt: String? = nil,
                connectors: [Connector]? = nil, maxElapsedMinutes: Int? = nil,
                jump: StationJump? = nil) {
        self.provider = provider
        self.providerHost = providerHost
        self.stationId = stationId
        self.name = name
        self.areaId = areaId
        self.zone = zone
        self.totalPorts = totalPorts
        self.freePorts = freePorts
        self.chargingPorts = chargingPorts
        self.lat = lat
        self.lng = lng
        self.distanceMeters = distanceMeters
        self.online = online
        self.sourceUpdatedAt = sourceUpdatedAt
        self.syncedAt = syncedAt
        self.connectors = connectors
        self.maxElapsedMinutes = maxElapsedMinutes
        self.jump = jump
    }
}

public struct StationList: Codable, Equatable, Sendable {
    public var ageSec: Int?
    public var cachedAt: String?
    public var chargingPorts: Int
    public var freePorts: Int
    public var items: [StationItem]
    public var stale: Bool
    public var syncedAt: String?
    public var total: Int
    public var totalPorts: Int

    public var displayUpdatedAt: String? {
        [syncedAt, cachedAt].compactMap { $0 }.first {
            (ChargeRules.parseISO8601Millis($0) ?? 0) > 0
        }
    }

    public init(ageSec: Int?, cachedAt: String?, chargingPorts: Int, freePorts: Int,
                items: [StationItem], stale: Bool, syncedAt: String?, total: Int, totalPorts: Int) {
        self.ageSec = ageSec
        self.cachedAt = cachedAt
        self.chargingPorts = chargingPorts
        self.freePorts = freePorts
        self.items = items
        self.stale = stale
        self.syncedAt = syncedAt
        self.total = total
        self.totalPorts = totalPorts
    }
}

public struct SiteDetail: Codable, Equatable, Sendable {
    public var name: String
    public var provider: String
    public var totalPorts: Int
    public var freePorts: Int
    public var chargingPorts: Int
    public var generatedAt: String?
    public var devices: [StationItem]

    public init(name: String, provider: String, totalPorts: Int, freePorts: Int,
                chargingPorts: Int, generatedAt: String?, devices: [StationItem]) {
        self.name = name
        self.provider = provider
        self.totalPorts = totalPorts
        self.freePorts = freePorts
        self.chargingPorts = chargingPorts
        self.generatedAt = generatedAt
        self.devices = devices
    }
}

// MARK: - Aggregated station row (CONTRACT §4.4)

/// One building after grouping same-name devices across providers.
public struct StationRow: Equatable, Hashable, Sendable, Identifiable {
    /// `provider|name|areaId` — identical to backend `fav_key`.
    public var key: String
    public var provider: String
    public var providerName: String
    /// Display short name (e.g. `乾园8号楼`).
    public var name: String
    /// Backend raw name used for `/api/v1/site`.
    public var rawName: String
    public var areaId: String
    public var zone: String?
    public var zoneLabel: String?
    public var stationIds: [String]
    public var deviceCount: Int
    public var totalPorts: Int
    public var freePorts: Int
    public var chargingPorts: Int
    /// Group max. `nil` means unknown, `0` means just started — must stay distinct.
    public var maxElapsedMinutes: Int?
    public var distanceMeters: Double?
    public var lat: Double?
    public var lng: Double?
    public var connectors: [Connector]
    public var jump: StationJump?
    public var online: Bool
    public var full: Bool

    public var id: String { key }

    public var occupancyPercent: Int {
        ChargeRules.occupancyPercent(totalPorts: totalPorts, freePorts: freePorts)
    }

    public var occupancyText: String {
        if totalPorts <= 0 { return ChargeRules.occupancyLabel(totalPorts: 0, freePorts: 0) }
        if freePorts <= 0 { return ChargeRules.fullStationHint(maxElapsedMinutes) }
        return ChargeRules.occupancyLabel(totalPorts: totalPorts, freePorts: freePorts)
    }

    public var distanceText: String { ChargeRules.distanceLabel(distanceMeters) }

    public init(key: String, provider: String, providerName: String, name: String, rawName: String,
                areaId: String, zone: String?, zoneLabel: String?, stationIds: [String],
                deviceCount: Int, totalPorts: Int, freePorts: Int, chargingPorts: Int,
                maxElapsedMinutes: Int?, distanceMeters: Double?, lat: Double?, lng: Double?,
                connectors: [Connector], jump: StationJump?, online: Bool, full: Bool) {
        self.key = key
        self.provider = provider
        self.providerName = providerName
        self.name = name
        self.rawName = rawName
        self.areaId = areaId
        self.zone = zone
        self.zoneLabel = zoneLabel
        self.stationIds = stationIds
        self.deviceCount = deviceCount
        self.totalPorts = totalPorts
        self.freePorts = freePorts
        self.chargingPorts = chargingPorts
        self.maxElapsedMinutes = maxElapsedMinutes
        self.distanceMeters = distanceMeters
        self.lat = lat
        self.lng = lng
        self.connectors = connectors
        self.jump = jump
        self.online = online
        self.full = full
    }
}

// MARK: - Favorites / subscriptions / events

public struct ChargeFavorite: Codable, Equatable, Hashable, Sendable, Identifiable {
    public var key: String
    public var provider: String
    public var providerName: String?
    public var name: String
    public var areaId: String?
    public var stationIds: [String]?
    public var addedAt: String?
    public var lastFreePorts: Int?
    public var lastTotalPorts: Int?

    public var id: String { key }
}

public struct NotifySub: Codable, Equatable, Sendable, Identifiable {
    public var id: Int64
    public var favKey: String
    public var provider: String
    public var name: String
    public var areaId: String?
    public var kind: String
    public var stationId: String?
    public var connectorId: String?
    public var stationIds: [String]?
    public var threshold: Int?
    public var status: String
    public var delivery: String?
    public var remaining: Int?
    public var lastFree: Int?
    public var createdAt: String?
    public var updatedAt: String?
}

public struct ChargeEvent: Codable, Equatable, Sendable, Identifiable {
    public var id: Int64
    public var subId: Int64?
    public var favKey: String?
    public var kind: String?
    public var title: String?
    public var body: String?
    public var stationName: String?
    public var connectorId: String?
    public var freePorts: Int?
    public var createdAt: String?
}

public struct DeviceCredential: Codable, Equatable, Sendable {
    public var token: String
    public var uid: String
    public var userId: Int64?
    public var expiresAt: String?
    public var revoked: Bool

    public init(token: String = "", uid: String, userId: Int64? = nil, expiresAt: String? = nil, revoked: Bool = false) {
        self.token = token
        self.uid = uid
        self.userId = userId
        self.expiresAt = expiresAt
        self.revoked = revoked
    }
}

// MARK: - State machine (CONTRACT §5.1)

/// Three states + `stale` as an **overlay**, never a fourth state.
public enum EmptyReason: Equatable, Sendable {
    case noData
    case filteredOut
    case notIntegrated
}

public enum ErrorKind: Equatable, Sendable {
    case network
    case unauthorized
    case forbidden
    case notFound
    case tooManyRequests(retryAfterSec: Int?)
    case server
    case invalidResponse
    case unknown(String)
}

public struct ResourceState<Value: Equatable & Sendable>: Equatable, Sendable {
    public var value: Value?
    public var loading: Bool
    public var error: ErrorKind?
    public var stale: Bool
    public var emptyReason: EmptyReason?
    public var ageSec: Int?

    public init(value: Value? = nil, loading: Bool = false, error: ErrorKind? = nil,
                stale: Bool = false, emptyReason: EmptyReason? = nil, ageSec: Int? = nil) {
        self.value = value
        self.loading = loading
        self.error = error
        self.stale = stale
        self.emptyReason = emptyReason
        self.ageSec = ageSec
    }

    public static var idle: ResourceState { .init() }

    /// `stale` is only an overlay: a cached value survives a failed refresh.
    public var hasValue: Bool { value != nil }
    public var isErrorWithoutCache: Bool { error != nil && value == nil }
    public var isStaleOverlay: Bool { error != nil && value != nil }
}
