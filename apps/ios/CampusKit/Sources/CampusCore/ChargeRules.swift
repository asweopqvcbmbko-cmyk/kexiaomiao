import Foundation

/// Pure business rules shared by all iOS features.
/// Each function mirrors `apps/web/src/android/lib/charge-core.ts` (kexiaomiao v0.3.8)
/// and the CONTRACT §4 hard rules.
public enum ChargeRules {

    /// 12h threshold — backend never truncates real durations (CONTRACT §4.2).
    public static let capMinutes = 720
    /// Sentinel used ONLY for sorting rows with unknown distance (CONTRACT §4.4).
    public static let unknownDistance: Double = 999_999

    // MARK: - Provider labels

    static let providerLabels: [String: String] = [
        "zzsx": "双新电器",
        "cdz": "充电桩平台",
        "leyaoyao": "乐摇摇",
        "isfdz": "大功率快充"
    ]

    public static let providerOrder = ["zzsx", "cdz", "leyaoyao", "isfdz"]

    public static func providerLabel(_ provider: String) -> String {
        if let label = providerLabels[provider] { return label }
        return provider.isEmpty ? "未知平台" : provider
    }

    // MARK: - Display name rules (verbatim from charge-core.ts NAME_RULES)

    private struct NameRule {
        let pattern: String
        let groups: [String]
        let format: (NSTextCheckingResult, String) -> String
    }

    public static func displayName(_ rawName: String) -> String {
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { return "未知点位" }
        if let m = match(#"^河科大开元校区(菁园|嘉园|乾园)(\d+)$"#, name) {
            return group(m, 1, name) + group(m, 2, name) + "号楼"
        }
        if let m = match(#"^河科大(德园)(\d+)$"#, name) {
            return group(m, 1, name) + group(m, 2, name) + "号楼"
        }
        if let m = match(#"^河科大(小北门)(大功率\d+)$"#, name) {
            return group(m, 1, name) + group(m, 2, name)
        }
        if let m = match(#"^河科大开元校区(致远楼|文科\d+号楼)(\d*)$"#, name) {
            return group(m, 1, name) + group(m, 2, name)
        }
        if let m = match(#"^河科大(?:开元校区)?(.+)$"#, name) {
            return group(m, 1, name)
        }
        return name
    }

    private static func match(_ pattern: String, _ text: String) -> NSTextCheckingResult? {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        return re.firstMatch(in: text, options: [], range: range)
    }

    private static func group(_ m: NSTextCheckingResult, _ idx: Int, _ text: String) -> String {
        guard idx < m.numberOfRanges, let r = Range(m.range(at: idx), in: text) else { return "" }
        return String(text[r])
    }



    public static func zoneLabel(_ zone: String?) -> String? {
        switch zone {
        case "north": return "北区"
        case "south": return "南区"
        default: return nil
        }
    }

    // MARK: - Keys (CONTRACT §4.5)

    public static func favKey(provider: String, name: String, areaId: String? = nil) -> String {
        if provider.isEmpty || name.isEmpty { return "" }
        return "\(provider)|\(name)|\(areaId ?? "")"
    }

    public static func isValidFavKey(_ key: String) -> Bool {
        if key.isEmpty || key.count > 255 { return false }
        let parts = key.split(separator: "|", omittingEmptySubsequences: false)
        if parts.count < 3 { return false }
        return !parts[0].isEmpty && !parts[1].isEmpty
    }

    /// Cross-end port key: `provider|port|stationId|connectorId`.
    public static func portKey(provider: String, stationId: String, connectorId: String) -> String {
        if provider.isEmpty || stationId.isEmpty || connectorId.isEmpty { return "" }
        return "\(provider)|port|\(stationId)|\(connectorId)"
    }

    /// Backend notify API port key: `port:provider:stationId:connectorId`.
    public static func notifyPortKey(provider: String, stationId: String, connectorId: String) -> String {
        if provider.isEmpty || stationId.isEmpty || connectorId.isEmpty { return "" }
        return "port:\(provider):\(stationId):\(connectorId)"
    }

    // MARK: - Connector label (CONTRACT §4.1)

    /// Identity/label of a connector: platform id as-is, never increments, never reorders.
    /// Used for keys and wire payloads (`portKey`, `notifyPortKey`, subscribe body).
    public static func pinLabel(_ connectorId: String?) -> String {
        guard let id = connectorId, !id.isEmpty else { return "—" }
        return id
    }

    /// Display label per CONTRACT §4.1: numeric ids are left-padded to 2 digits
    /// ("1" → "01"); non-numeric ids stay verbatim ("A1"); missing → em dash.
    /// Identity always remains `pinLabel` (raw platform value).
    public static func connectorDisplayLabel(_ connectorId: String?) -> String {
        guard let id = connectorId, !id.isEmpty else { return "—" }
        if id.allSatisfy({ $0.isNumber }) && id.count == 1 { return "0" + id }
        return id
    }

    // MARK: - Duration (CONTRACT §4.2)

    static func durationText(_ minutes: Int) -> String {
        if minutes < 60 { return "\(minutes) 分钟" }
        let h = minutes / 60
        let m = minutes % 60
        return m == 0 ? "\(h) 小时" : "\(h) 小时 \(m) 分钟"
    }

    public struct ChargeDescription: Equatable, Sendable {
        public let minutes: Int?
        public let percent: Int
        public let overtime: Bool
        public let elapsed: String
        public let remaining: String
        public let sub: String
    }

    /// Parses an ISO-8601 start time like `2026-12-18T13:57:28.273437524+08:00`.
    public static func parseISO8601Millis(_ iso: String?) -> Int64? {
        guard let raw = iso?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return nil }
        // Trim sub-millisecond precision (Go RFC3339Nano can emit 9 digits; ISO8601DateFormatter handles 3).
        var normalized = raw
        if let dot = normalized.firstIndex(of: ".") {
            let afterDot = normalized.index(after: dot)
            var fracEnd = afterDot
            while fracEnd < normalized.endIndex, normalized[fracEnd].isNumber { fracEnd = normalized.index(after: fracEnd) }
            let frac = normalized[afterDot..<fracEnd]
            if frac.count > 3 {
                let keep = normalized.index(afterDot, offsetBy: 3)
                normalized.replaceSubrange(keep..<fracEnd, with: "")
            }
        }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: normalized) { return Int64(d.timeIntervalSince1970 * 1000) }
        f.formatOptions = [.withInternetDateTime]
        if let d = f.date(from: normalized) { return Int64(d.timeIntervalSince1970 * 1000) }
        return nil
    }

    /// Single-port charge description. `elapsedMinutes` wins; otherwise `chargingSince`.
    public static func describeCharge(elapsedMinutes: Int?,
                                      chargingSinceMillis: Int64? = nil,
                                      nowMillis: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> ChargeDescription {
        var raw: Int?
        if let e = elapsedMinutes, e >= 0 {
            raw = e
        } else if let since = chargingSinceMillis {
            raw = Int(max(0, (nowMillis - since) / 60_000))
        }
        guard let minutes = raw else {
            return ChargeDescription(minutes: nil, percent: 0, overtime: false,
                                     elapsed: "时长未知", remaining: "", sub: "预计最多充 12 小时")
        }
        let overtime = minutes > capMinutes
        let remain = max(0, capMinutes - minutes)
        let pct = min(100, Int((Double(min(minutes, capMinutes)) / Double(capMinutes) * 100).rounded()))
        return ChargeDescription(
            minutes: minutes,
            percent: pct,
            overtime: overtime,
            elapsed: durationText(minutes),
            remaining: overtime ? "" : durationText(remain),
            sub: overtime ? "已超过预计的 12 小时" : "预计最多剩余 \(durationText(remain))"
        )
    }

    public static func describeCharge(connector: Connector?, nowMillis: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> ChargeDescription {
        describeCharge(elapsedMinutes: connector?.elapsedMinutes,
                       chargingSinceMillis: parseISO8601Millis(connector?.chargingSince),
                       nowMillis: nowMillis)
    }

    /// Port with the longest charging time on one device (for the device card footer).
    public static func deviceLongestCharging(_ connectors: [Connector]?,
                                             nowMillis: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> ChargeDescription? {
        var best: ChargeDescription?
        for c in connectors ?? [] {
            guard ConnectorStatus(raw: c.status) == .charging else { continue }
            let d = describeCharge(connector: c, nowMillis: nowMillis)
            guard let m = d.minutes, m > 0 else { continue }
            if best == nil || m > (best?.minutes ?? -1) { best = d }
        }
        return best
    }

    /// First available port's display label (CONTRACT §4.1 padded). Empty if none.
    public static func recommendPort(_ connectors: [Connector]?) -> String {
        for c in connectors ?? [] where ConnectorStatus(raw: c.status) == .available {
            return connectorDisplayLabel(c.connectorId)
        }
        return ""
    }

    /// Progress bar width, clamped to 100%.
    public static func capProgress(_ elapsedMinutes: Int?) -> Double {
        guard let m = elapsedMinutes, m > 0 else { return 0 }
        return Double(min(m, capMinutes)) / Double(capMinutes) * 100
    }

    /// Full-station hint. Never invents a queue time (CONTRACT §4.3).
    public static func fullStationHint(_ maxElapsedMinutes: Int?) -> String {
        guard let n = maxElapsedMinutes, n >= 0 else { return "已满 · 无空闲口" }
        if n == 0 { return "有插口刚起充 · 预计最多再 12 小时" }
        if n > capMinutes { return "最久已充 \(durationText(n))（已超过 12 小时）" }
        let remain = max(0, capMinutes - n)
        if remain <= 0 { return "有插口已充 12 小时 · 预计最多充 12 小时" }
        return "最久已充 \(durationText(n)) · 预计最多再 \(durationText(remain))"
    }

    public static func occupancyPercent(totalPorts: Int, freePorts: Int) -> Int {
        if totalPorts <= 0 { return 0 }
        if freePorts <= 0 { return 100 }
        let pct = (Double(totalPorts - freePorts) / Double(totalPorts) * 100).rounded()
        return max(0, min(100, Int(pct)))
    }

    public static func elapsedLabel(_ elapsedMinutes: Int?) -> String {
        guard let m = elapsedMinutes, m >= 0 else { return "充电时长未知" }
        if m > capMinutes { return "已充 \(durationText(m))（已超过 12 小时）" }
        return "已充 \(durationText(m)) · 预计最多充 12 小时"
    }

    /// Full detection uses `freePorts == 0`, NOT occupancy 100%.
    public static func isFull(totalPorts: Int, freePorts: Int) -> Bool {
        totalPorts > 0 && freePorts == 0
    }

    public static func occupancyLabel(totalPorts: Int, freePorts: Int) -> String {
        if totalPorts <= 0 { return "未接入插口数据" }
        if freePorts == 0 { return "已满 · 无空闲口" }
        let occupancy = max(0, min(100, Int((Double(totalPorts - freePorts) / Double(totalPorts) * 100).rounded())))
        if occupancy >= 90 { return "\(occupancy)% 紧张占用" }
        if occupancy < 60 { return "车位极充裕 · 推荐前往" }
        return "\(occupancy)% 占用"
    }

    /// Example: `2026-12-18T14:27:28+08:00` → `14:27` (local timezone of the device).
    public static func clockText(_ iso: String?) -> String {
        guard let raw = iso, let ms = parseISO8601Millis(raw) else { return "" }
        let date = Date(timeIntervalSince1970: Double(ms) / 1000)
        let f = DateFormatter()
        f.locale = Locale(identifier: "zh_CN")
        f.dateFormat = "HH:mm"
        return f.string(from: date)
    }

    // MARK: - Distance (CONTRACT §4.6)

    public static func distanceLabel(_ meters: Double?) -> String {
        guard let m = meters, m.isFinite, m >= 0 else { return "距离未知" }
        if m < 1000 { return "\(Int(m.rounded())) m" }
        return String(format: "%.1f km", m / 1000)
    }

    public static func walkingHint(_ meters: Double?) -> String {
        guard let m = meters, m.isFinite, m >= 0, m <= 3000 else { return "" }
        return "步行约 \(max(1, Int((m / 75).rounded()))) 分钟"
    }

    /// Great-circle distance between two WGS-84 `(lng, lat)` points.
    public static func haversineMeters(from: (lng: Double, lat: Double)?,
                                       to: (lng: Double, lat: Double)?) -> Double? {
        guard let a = from, let b = to else { return nil }
        let vals = [a.lng, a.lat, b.lng, b.lat]
        guard vals.allSatisfy({ $0.isFinite }),
              abs(a.lat) <= 90, abs(b.lat) <= 90,
              abs(a.lng) <= 180, abs(b.lng) <= 180 else { return nil }
        let toRad = { (d: Double) in d * .pi / 180 }
        let p1 = toRad(a.lat), p2 = toRad(b.lat)
        let dp = toRad(b.lat - a.lat), dl = toRad(b.lng - a.lng)
        let h = pow(sin(dp / 2), 2) + cos(p1) * cos(p2) * pow(sin(dl / 2), 2)
        return (2 * 6_371_000 * asin(min(1, sqrt(h)))).rounded()
    }

    /// GCJ-02 → WGS-84 (backend coordinates are GCJ-02; iOS MapKit/GPS need WGS-84).
    public static func gcj02ToWgs84(lng: Double?, lat: Double?) -> (lng: Double, lat: Double)? {
        guard let lo = lng, let la = lat, lo.isFinite, la.isFinite else { return nil }
        if abs(lo) < 0.001 && abs(la) < 0.001 { return nil }
        if abs(la) > 90 || abs(lo) > 180 { return nil }
        if lo < 72.004 || lo > 137.8347 || la < 0.8293 || la > 55.8271 {
            return (round6(lo), round6(la))
        }
        let a = 6378245.0, ee = 0.00669342162296594323
        let x = lo - 105.0, y = la - 35.0
        var dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * sqrt(abs(x))
        dLat += ((20.0 * sin(6.0 * x * .pi) + 20.0 * sin(2.0 * x * .pi)) * 2.0) / 3.0
        dLat += ((20.0 * sin(y * .pi) + 40.0 * sin((y / 3.0) * .pi)) * 2.0) / 3.0
        dLat += ((160.0 * sin((y / 12.0) * .pi) + 320.0 * sin((y * .pi) / 30.0)) * 2.0) / 3.0
        var dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * sqrt(abs(x))
        dLng += ((20.0 * sin(6.0 * x * .pi) + 20.0 * sin(2.0 * x * .pi)) * 2.0) / 3.0
        dLng += ((20.0 * sin(x * .pi) + 40.0 * sin((x / 3.0) * .pi)) * 2.0) / 3.0
        dLng += ((150.0 * sin((x / 12.0) * .pi) + 300.0 * sin((x / 30.0) * .pi)) * 2.0) / 3.0
        let radLat = la / 180.0 * .pi
        var magic = sin(radLat)
        magic = 1 - ee * magic * magic
        let sqrtMagic = sqrt(magic)
        dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * .pi)
        dLng = (dLng * 180.0) / ((a / sqrtMagic) * cos(radLat) * .pi)
        return (round6(lo - dLng), round6(la - dLat))
    }

    /// Calibrated center override + GCJ-02 correction (never invents coordinates).
    public static func resolveStationCoord(name: String?, lng: Double?, lat: Double?,
                                           calibrated: [String: (lng: Double, lat: Double)] = [:]) -> (lng: Double, lat: Double)? {
        let key = (name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !key.isEmpty, let c = calibrated[key], c.lng.isFinite, c.lat.isFinite { return c }
        return gcj02ToWgs84(lng: lng, lat: lat)
    }

    private static func round6(_ v: Double) -> Double { (v * 1e6).rounded() / 1e6 }

    // MARK: - Stats

    public static func countByStatus(_ connectors: [Connector]) -> [ConnectorStatus: Int] {
        var out: [ConnectorStatus: Int] = [:]
        for s in ConnectorStatus.allCases { out[s] = 0 }
        for c in connectors {
            let s = ConnectorStatus(raw: c.status)
            out[s, default: 0] += 1
        }
        return out
    }

    // MARK: - Sorting

    public enum SortMode: String, CaseIterable, Sendable {
        case distance, free, elapsed
        public var label: String {
            switch self {
            case .distance: return "距离"
            case .free: return "空闲数"
            case .elapsed: return "已充时长"
            }
        }
    }

    public static func sortRows(_ rows: [StationRow], mode: SortMode) -> [StationRow] {
        let byFreeFirst: (StationRow, StationRow) -> Bool = { a, b in
            (b.freePorts > 0 ? 1 : 0) - (a.freePorts > 0 ? 1 : 0) < 0
        }
        let byDistance: (StationRow, StationRow) -> Int = { a, b in
            let da = a.distanceMeters ?? unknownDistance
            let db = b.distanceMeters ?? unknownDistance
            return da < db ? -1 : (da > db ? 1 : 0)
        }
        let byName: (StationRow, StationRow) -> Int = { a, b in
            switch a.name.localizedCompare(b.name) {
            case .orderedAscending: return -1
            case .orderedDescending: return 1
            case .orderedSame: return 0
            }
        }
        return rows.sorted { a, b in
            switch mode {
            case .free:
                if a.freePorts != b.freePorts { return a.freePorts > b.freePorts }
                let d = byDistance(a, b); if d != 0 { return d < 0 }
                return byName(a, b) < 0
            case .elapsed:
                let ea = a.maxElapsedMinutes ?? -1, eb = b.maxElapsedMinutes ?? -1
                if ea != eb { return ea > eb }
                if (a.freePorts > 0) != (b.freePorts > 0) { return a.freePorts > 0 }
                return byDistance(a, b) < 0
            case .distance:
                if (a.freePorts > 0) != (b.freePorts > 0) { return a.freePorts > 0 }
                let d = byDistance(a, b); if d != 0 { return d < 0 }
                return byName(a, b) < 0
            }
        }
    }

    // MARK: - Grouping (CONTRACT §4.4)

    /// Groups devices by `provider|name|areaId`.
    /// - totalPorts/freePorts/chargingPorts: sum
    /// - maxElapsedMinutes: max (nil stays nil; 0 is "just started")
    /// - distanceMeters: min
    /// - coordinates: median of ≥3 devices with coords, else nearest device
    /// - sort: has free slots first, then distance ascending (unknown = 999999)
    public static func groupByStation(_ items: [StationItem]) -> [StationRow] {
        struct Group {
            var provider: String
            var name: String
            var areaId: String
            var zones: Set<String> = []
            var stationIds: [String] = []
            var totalPorts = 0
            var freePorts = 0
            var chargingPorts = 0
            var maxElapsed: Int?
            var distance: Double?
            var coords: [(lat: Double, lng: Double, distance: Double?)] = []
            var connectors: [Connector] = []
            var jump: StationJump?
            var online = false
        }

        var groups: [String: Group] = [:]
        var order: [String] = []

        for item in items {
            if item.provider.isEmpty { continue }
            let name = (item.name.isEmpty ? item.stationId : item.name).trimmingCharacters(in: .whitespacesAndNewlines)
            let areaId = item.areaId ?? ""
            let key = "\(item.provider)|\(name)|\(areaId)"
            if var g = groups[key] {
                g.stationIds.append(item.stationId)
                g.totalPorts += item.totalPorts ?? 0
                g.freePorts += item.freePorts ?? 0
                g.chargingPorts += item.chargingPorts ?? 0
                if let z = item.zone, !z.isEmpty { g.zones.insert(z) }
                if item.online == true { g.online = true }
                if g.jump == nil, let j = item.jump, !(j.name ?? "").isEmpty || !(j.appId ?? "").isEmpty { g.jump = j }
                if let e = item.maxElapsedMinutes {
                    g.maxElapsed = g.maxElapsed.map { max($0, e) } ?? e
                }
                if let d = item.distanceMeters, d.isFinite {
                    g.distance = g.distance.map { min($0, d) } ?? d
                }
                if let lat = item.lat, let lng = item.lng, lat.isFinite, lng.isFinite {
                    g.coords.append((lat, lng, item.distanceMeters))
                }
                for c in item.connectors ?? [] where !c.connectorId.isEmpty {
                    var cc = c; cc.stationId = item.stationId; g.connectors.append(cc)
                }
                groups[key] = g
            } else {
                var g = Group(provider: item.provider, name: name, areaId: areaId)
                g.stationIds.append(item.stationId)
                g.totalPorts = item.totalPorts ?? 0
                g.freePorts = item.freePorts ?? 0
                g.chargingPorts = item.chargingPorts ?? 0
                if let z = item.zone, !z.isEmpty { g.zones.insert(z) }
                if item.online == true { g.online = true }
                if let j = item.jump, !(j.name ?? "").isEmpty || !(j.appId ?? "").isEmpty { g.jump = j }
                g.maxElapsed = item.maxElapsedMinutes
                g.distance = item.distanceMeters
                if let lat = item.lat, let lng = item.lng, lat.isFinite, lng.isFinite {
                    g.coords.append((lat, lng, item.distanceMeters))
                }
                for c in item.connectors ?? [] where !c.connectorId.isEmpty {
                    var cc = c; cc.stationId = item.stationId; g.connectors.append(cc)
                }
                groups[key] = g
                order.append(key)
            }
        }

        var rows: [StationRow] = []
        for key in order {
            guard let g = groups[key] else { continue }
            let (lat, lng) = resolveCoordinate(g.coords)
            let zones = g.zones
            let total = g.totalPorts
            let free = g.freePorts
            rows.append(StationRow(
                key: "\(g.provider)|\(g.name)|\(g.areaId)",
                provider: g.provider,
                providerName: providerLabel(g.provider),
                name: displayName(g.name),
                rawName: g.name,
                areaId: g.areaId,
                zone: zones.count == 1 ? zones.first : nil,
                zoneLabel: zones.count == 1 ? zoneLabel(zones.first) : nil,
                stationIds: g.stationIds,
                deviceCount: g.stationIds.count,
                totalPorts: total,
                freePorts: free,
                chargingPorts: g.chargingPorts,
                maxElapsedMinutes: g.maxElapsed,
                distanceMeters: g.distance,
                lat: lat.map { round6($0) },
                lng: lng.map { round6($0) },
                connectors: g.connectors,
                jump: g.jump,
                online: g.online,
                full: isFull(totalPorts: total, freePorts: free)
            ))
        }
        return sortRows(rows, mode: .distance)
    }

    private static func resolveCoordinate(_ coords: [(lat: Double, lng: Double, distance: Double?)]) -> (Double?, Double?) {
        guard !coords.isEmpty else { return (nil, nil) }
        if coords.count >= 3 {
            return (median(coords.map(\.lat)), median(coords.map(\.lng)))
        }
        let nearest = coords.min { ($0.distance ?? unknownDistance) < ($1.distance ?? unknownDistance) }!
        return (nearest.lat, nearest.lng)
    }

    private static func median(_ values: [Double]) -> Double {
        let s = values.sorted()
        let mid = s.count / 2
        return s.count % 2 == 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2
    }

    // MARK: - Site ports (detail)

    public struct SitePorts: Equatable, Sendable {
        public let connectors: [Connector]
        public let notice: String
        public let deviceCount: Int
        public let missingDeviceCount: Int
    }

    public static func sitePorts(_ site: SiteDetail?) -> SitePorts {
        let devices = site?.devices ?? []
        var connectors: [Connector] = []
        var missing = 0
        for d in devices {
            if (d.connectors ?? []).isEmpty { missing += 1 }
            for var c in d.connectors ?? [] {
                c.stationId = d.stationId
                connectors.append(c)
            }
        }
        let freeText = site.map { String($0.freePorts) } ?? "未知"
        let totalText = site.map { String($0.totalPorts) } ?? "未知"
        let summary = "站级数据 · 空闲 \(freeText) / 总端口 \(totalText)"
        let notice: String
        if connectors.isEmpty {
            notice = "\(summary)。该站未提供插口明细，请以现场设备指示灯为准。"
        } else if missing > 0 {
            notice = "\(summary)。另有 \(missing) 台设备未提供插口明细，请以现场设备指示灯为准。"
        } else {
            notice = ""
        }
        return SitePorts(connectors: connectors, notice: notice, deviceCount: devices.count, missingDeviceCount: missing)
    }

    // MARK: - Device groups for detail

    public struct DeviceGroup: Identifiable, Equatable, Sendable {
        public let stationId: String
        public let zone: String?
        public let totalPorts: Int
        public let connectors: [Connector]
        public var id: String { stationId }
        public var free: Int { connectors.filter { ConnectorStatus(raw: $0.status) == .available }.count }
        public var chargingCount: Int { connectors.filter { ConnectorStatus(raw: $0.status) == .charging }.count }
        public var badge: String {
            if free > 0 { return "\(free)/\(totalPorts) 空闲" }
            return totalPorts > 0 ? "已满" : "无口"
        }
        public func footText(nowMillis: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> String {
            if let longest = ChargeRules.deviceLongestCharging(connectors, nowMillis: nowMillis) {
                return longest.overtime
                    ? "已充 \(longest.elapsed)（已超过 12 小时）"
                    : "已充 \(longest.elapsed) · 预计最多剩 \(longest.remaining)"
            }
            return chargingCount > 0 ? "\(chargingCount) 个端口充电中" : "全部空闲"
        }
    }

    public static func deviceGroups(_ devices: [StationItem]) -> [DeviceGroup] {
        devices.filter { !($0.connectors ?? []).isEmpty }.map { d in
            let conns = (d.connectors ?? []).map { c -> Connector in
                var cc = c; cc.stationId = d.stationId; return cc
            }
            return DeviceGroup(stationId: d.stationId,
                               zone: (d.zone ?? "").isEmpty ? nil : d.zone,
                               totalPorts: d.totalPorts ?? conns.count,
                               connectors: conns)
        }
    }

    public static func hasDualZone(_ groups: [DeviceGroup]) -> Bool {
        groups.contains { $0.zone == "north" } && groups.contains { $0.zone == "south" }
    }

    public static func filterZone(_ groups: [DeviceGroup], tab: String) -> [DeviceGroup] {
        switch tab {
        case "north": return groups.filter { $0.zone == nil || $0.zone == "north" }
        case "south": return groups.filter { $0.zone == "south" }
        default: return groups
        }
    }
}
