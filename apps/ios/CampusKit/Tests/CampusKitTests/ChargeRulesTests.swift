import Testing
import Foundation
@testable import CampusCore

@Suite("ChargeRules — CONTRACT §4")
struct ChargeRulesTests {

    @Test("Station update time uses backend sync time and ignores the unset cache timestamp")
    func stationUpdateTime() {
        var stations = StationList(ageSec: 30, cachedAt: "0001-01-01T00:00:00Z", chargingPorts: 0,
                                   freePorts: 0, items: [], stale: true, syncedAt: "2026-12-21T16:50:00+08:00",
                                   total: 0, totalPorts: 0)
        #expect(stations.displayUpdatedAt == stations.syncedAt)
        stations.syncedAt = nil
        #expect(stations.displayUpdatedAt == nil)
        stations.cachedAt = "2026-12-21T16:49:00+08:00"
        #expect(stations.displayUpdatedAt == stations.cachedAt)
    }

    // MARK: §4.1 connector IDs

    @Test("pinLabel keeps the platform id verbatim (identity), never pads or increments")
    func pinLabelVerbatim() {
        #expect(ChargeRules.pinLabel("1") == "1")
        #expect(ChargeRules.pinLabel("01") == "01")
        #expect(ChargeRules.pinLabel("0") == "0")
        #expect(ChargeRules.pinLabel("A3") == "A3")
        #expect(ChargeRules.pinLabel(nil) == "—")
        #expect(ChargeRules.pinLabel("") == "—")
    }

    @Test("connectorDisplayLabel follows CONTRACT §4.1 padStart(2,'0') for numeric ids only")
    func connectorDisplayLabel() {
        #expect(ChargeRules.connectorDisplayLabel("1") == "01")
        #expect(ChargeRules.connectorDisplayLabel("0") == "00")
        #expect(ChargeRules.connectorDisplayLabel("9") == "09")
        #expect(ChargeRules.connectorDisplayLabel("12") == "12")
        #expect(ChargeRules.connectorDisplayLabel("A3") == "A3")
        #expect(ChargeRules.connectorDisplayLabel(nil) == "—")
        #expect(ChargeRules.connectorDisplayLabel("") == "—")
        // identity is never mutated by display formatting
        #expect(ChargeRules.pinLabel("1") == "1")
    }

    // MARK: §4.2 duration / 12h copy

    @Test("duration text never truncates and uses 预计最多 wording")
    func durationCopy() {
        let normal = ChargeRules.describeCharge(elapsedMinutes: 90, nowMillis: 0)
        #expect(normal.elapsed == "1 小时 30 分钟")
        #expect(normal.percent == 13)
        #expect(normal.overtime == false)
        #expect(normal.sub == "预计最多剩余 10 小时 30 分钟")
        #expect(normal.remaining == "10 小时 30 分钟")

        let overtime = ChargeRules.describeCharge(elapsedMinutes: 912, nowMillis: 0)
        #expect(overtime.elapsed == "15 小时 12 分钟")
        #expect(overtime.percent == 100)
        #expect(overtime.overtime == true)
        #expect(overtime.sub == "已超过预计的 12 小时")
        #expect(overtime.remaining == "")

        let unknown = ChargeRules.describeCharge(elapsedMinutes: nil, chargingSinceMillis: nil, nowMillis: 0)
        #expect(unknown.minutes == nil)
        #expect(unknown.elapsed == "时长未知")
        #expect(unknown.sub == "预计最多充 12 小时")
        #expect(unknown.percent == 0)
    }

    @Test("chargingSince fallback computes minutes when elapsedMinutes is missing")
    func chargingSinceFallback() {
        let now: Int64 = 1_800_000_000_000
        let since = now - 45 * 60_000
        let d = ChargeRules.describeCharge(elapsedMinutes: nil, chargingSinceMillis: since, nowMillis: now)
        #expect(d.minutes == 45)
        #expect(d.elapsed == "45 分钟")
        #expect(d.percent == 6)
    }

    @Test("zero minutes is distinct from unknown")
    func zeroVsUnknown() {
        let zero = ChargeRules.describeCharge(elapsedMinutes: 0, nowMillis: 0)
        #expect(zero.minutes == 0)
        #expect(zero.sub == "预计最多剩余 12 小时")
        #expect(ChargeRules.fullStationHint(0) == "有插口刚起充 · 预计最多再 12 小时")
        #expect(ChargeRules.fullStationHint(nil) == "已满 · 无空闲口")
    }

    @Test("elapsedLabel and fullStationHint match contract copy")
    func copyStrings() {
        #expect(ChargeRules.elapsedLabel(0) == "已充 0 分钟 · 预计最多充 12 小时")
        #expect(ChargeRules.elapsedLabel(912) == "已充 15 小时 12 分钟（已超过 12 小时）")
        #expect(ChargeRules.elapsedLabel(nil) == "充电时长未知")
        #expect(ChargeRules.fullStationHint(526) == "最久已充 8 小时 46 分钟 · 预计最多再 3 小时 14 分钟")
        #expect(ChargeRules.fullStationHint(1000) == "最久已充 16 小时 40 分钟（已超过 12 小时）")
    }

    @Test("capProgress clamps to 100% and ignores negatives")
    func capProgress() {
        #expect(ChargeRules.capProgress(nil) == 0)
        #expect(ChargeRules.capProgress(-3) == 0)
        #expect(ChargeRules.capProgress(360) == 50)
        #expect(ChargeRules.capProgress(720) == 100)
        #expect(ChargeRules.capProgress(2000) == 100)
    }

    // MARK: §4.3 full detection

    @Test("full detection uses freePorts == 0, not occupancy 100%")
    func fullDetection() {
        #expect(ChargeRules.isFull(totalPorts: 10, freePorts: 0) == true)
        #expect(ChargeRules.isFull(totalPorts: 0, freePorts: 0) == false)
        #expect(ChargeRules.isFull(totalPorts: 10, freePorts: 1) == false)
        #expect(ChargeRules.occupancyLabel(totalPorts: 0, freePorts: 0) == "未接入插口数据")
        #expect(ChargeRules.occupancyLabel(totalPorts: 10, freePorts: 0) == "已满 · 无空闲口")
        #expect(ChargeRules.occupancyLabel(totalPorts: 10, freePorts: 1) == "90% 紧张占用")
        #expect(ChargeRules.occupancyLabel(totalPorts: 10, freePorts: 5) == "车位极充裕 · 推荐前往")
        #expect(ChargeRules.occupancyLabel(totalPorts: 10, freePorts: 3) == "70% 占用")
        #expect(ChargeRules.occupancyPercent(totalPorts: 10, freePorts: 0) == 100)
        #expect(ChargeRules.occupancyPercent(totalPorts: 0, freePorts: 0) == 0)
    }

    // MARK: §4.5 keys

    @Test("favKey / portKey formats")
    func keys() {
        #expect(ChargeRules.favKey(provider: "zzsx", name: "乾园8", areaId: "27") == "zzsx|乾园8|27")
        #expect(ChargeRules.favKey(provider: "zzsx", name: "乾园8", areaId: nil) == "zzsx|乾园8|")
        #expect(ChargeRules.favKey(provider: "", name: "乾园8") == "")
        #expect(ChargeRules.isValidFavKey("zzsx|乾园8|") == true)
        #expect(ChargeRules.isValidFavKey("||") == false)
        #expect(ChargeRules.isValidFavKey("a|b") == false)
        #expect(ChargeRules.isValidFavKey("") == false)
        #expect(ChargeRules.portKey(provider: "zzsx", stationId: "1", connectorId: "00") == "zzsx|port|1|00")
        #expect(ChargeRules.notifyPortKey(provider: "zzsx", stationId: "1", connectorId: "00") == "port:zzsx:1:00")
        #expect(ChargeRules.portKey(provider: "zzsx", stationId: "1", connectorId: "") == "")
    }

    // MARK: §4.4 grouping

    private func item(provider: String = "zzsx", stationId: String, name: String, areaId: String = "",
                      total: Int, free: Int, charging: Int = 0, maxElapsed: Int? = nil,
                      distance: Double? = nil, lat: Double? = nil, lng: Double? = nil,
                      zone: String? = nil, connectors: [Connector] = []) -> StationItem {
        StationItem(provider: provider, stationId: stationId, name: name, areaId: areaId, zone: zone,
                    totalPorts: total, freePorts: free, chargingPorts: charging, lat: lat, lng: lng,
                    distanceMeters: distance, online: true, connectors: connectors, maxElapsedMinutes: maxElapsed)
    }

    @Test("grouping sums ports, maxes elapsed, mins distance, keeps keys")
    func groupingAggregates() {
        let items = [
            item(stationId: "1", name: "河科大开元校区乾园8", total: 10, free: 3, charging: 7, maxElapsed: 100, distance: 500, lat: 34.60, lng: 112.42),
            item(stationId: "2", name: "河科大开元校区乾园8", total: 20, free: 5, charging: 15, maxElapsed: 250, distance: 300, lat: 34.61, lng: 112.43)
        ]
        let rows = ChargeRules.groupByStation(items)
        #expect(rows.count == 1)
        let row = rows[0]
        #expect(row.key == "zzsx|河科大开元校区乾园8|")
        #expect(row.name == "乾园8号楼")
        #expect(row.rawName == "河科大开元校区乾园8")
        #expect(row.deviceCount == 2)
        #expect(row.totalPorts == 30)
        #expect(row.freePorts == 8)
        #expect(row.chargingPorts == 22)
        #expect(row.maxElapsedMinutes == 250)
        #expect(row.distanceMeters == 300)
        // 2 coords → nearest device (the one with distance 300)
        #expect(row.lat == 34.61)
        #expect(row.lng == 112.43)
        #expect(row.full == false)
    }

    @Test("nil maxElapsedMinutes stays nil when no device reports one")
    func groupingKeepsNilElapsed() {
        let rows = ChargeRules.groupByStation([item(stationId: "1", name: "A", total: 5, free: 0)])
        #expect(rows[0].maxElapsedMinutes == nil)
        #expect(rows[0].full == true)
    }

    @Test("three or more coordinates use the median per axis")
    func groupingMedianCoords() {
        let items = [
            item(stationId: "1", name: "S", total: 1, free: 1, distance: 100, lat: 34.0, lng: 112.0),
            item(stationId: "2", name: "S", total: 1, free: 1, distance: 200, lat: 34.5, lng: 112.9),
            item(stationId: "3", name: "S", total: 1, free: 1, distance: 50, lat: 34.2, lng: 112.1),
        ]
        let row = ChargeRules.groupByStation(items)[0]
        #expect(row.lat == 34.2)
        #expect(row.lng == 112.1)
    }

    @Test("sort: free-first, then distance, unknown distance last")
    func sorting() {
        let rows = ChargeRules.groupByStation([
            item(stationId: "1", name: "FullNear", total: 4, free: 0, distance: 10),
            item(stationId: "2", name: "FreeFar", total: 4, free: 2, distance: 500),
            item(stationId: "3", name: "FreeNear", total: 4, free: 1, distance: 100),
            item(stationId: "4", name: "FreeUnknown", total: 4, free: 1, distance: nil),
        ])
        #expect(rows.map(\.name) == ["FreeNear", "FreeFar", "FreeUnknown", "FullNear"])
    }

    @Test("sort modes free and elapsed")
    func sortModes() {
        let rows = ChargeRules.groupByStation([
            item(stationId: "1", name: "A", total: 4, free: 1, maxElapsed: 50, distance: 100),
            item(stationId: "2", name: "B", total: 4, free: 3, maxElapsed: 10, distance: 900),
            item(stationId: "3", name: "C", total: 4, free: 0, maxElapsed: 300, distance: 10),
        ])
        #expect(ChargeRules.sortRows(rows, mode: .free).map(\.name) == ["B", "A", "C"])
        #expect(ChargeRules.sortRows(rows, mode: .elapsed).map(\.name) == ["C", "A", "B"])
    }

    @Test("displayName rules mirror kexiaomiao")
    func displayNames() {
        #expect(ChargeRules.displayName("河科大开元校区菁园1") == "菁园1号楼")
        #expect(ChargeRules.displayName("河科大德园2") == "德园2号楼")
        #expect(ChargeRules.displayName("河科大开元校区乾园8") == "乾园8号楼")
        #expect(ChargeRules.displayName("河科大乾园8") == "乾园8")
        #expect(ChargeRules.displayName("河科大开元校区致远楼") == "致远楼")
        #expect(ChargeRules.displayName("") == "未知点位")
        #expect(ChargeRules.displayName("科技大学校区（乾元5757）") == "科技大学校区（乾元5757）")
    }

    @Test("device groups keep port station ownership and never flatten")
    func deviceGroups() {
        let d1 = StationItem(provider: "zzsx", stationId: "11", name: "A", totalPorts: 2, freePorts: 1,
                             connectors: [Connector(connectorId: "1", status: "AVAILABLE"),
                                          Connector(connectorId: "2", status: "CHARGING", elapsedMinutes: 30)])
        let d2 = StationItem(provider: "zzsx", stationId: "12", name: "A", totalPorts: 1, freePorts: 0,
                             connectors: [Connector(connectorId: "07", status: "CHARGING", elapsedMinutes: 800)])
        let groups = ChargeRules.deviceGroups([d1, d2])
        #expect(groups.count == 2)
        #expect(groups[0].stationId == "11")
        #expect(groups[0].badge == "1/2 空闲")
        #expect(groups[0].connectors.allSatisfy { $0.stationId == "11" })
        #expect(groups[1].connectors.first?.connectorId == "07")
        #expect(groups[1].footText(nowMillis: 0).contains("已超过 12 小时"))
        #expect(ChargeRules.recommendPort(d1.connectors) == "01")
    }

    @Test("sitePorts warns about missing connector details")
    func sitePorts() {
        let empty = SiteDetail(name: "S", provider: "zzsx", totalPorts: 10, freePorts: 2, chargingPorts: 8, generatedAt: nil, devices: [])
        let p = ChargeRules.sitePorts(empty)
        #expect(p.connectors.isEmpty)
        #expect(p.notice.contains("未提供插口明细"))
        #expect(p.notice.contains("空闲 2 / 总端口 10"))
    }

    // MARK: §4.6 distance / coordinate

    @Test("distance formatting never invents values")
    func distanceFormatting() {
        #expect(ChargeRules.distanceLabel(nil) == "距离未知")
        #expect(ChargeRules.distanceLabel(-5) == "距离未知")
        #expect(ChargeRules.distanceLabel(320) == "320 m")
        #expect(ChargeRules.distanceLabel(1250) == "1.2 km")
        #expect(ChargeRules.walkingHint(300) == "步行约 4 分钟")
        #expect(ChargeRules.walkingHint(5000) == "")
        #expect(ChargeRules.walkingHint(nil) == "")
    }

    @Test("haversine is symmetric and rejects invalid input")
    func haversine() {
        let a = (lng: 112.4208, lat: 34.59693)
        let b = (lng: 112.42741, lat: 34.601525)
        let d1 = ChargeRules.haversineMeters(from: a, to: b)
        let d2 = ChargeRules.haversineMeters(from: b, to: a)
        #expect(d1 != nil)
        #expect(d1 == d2)
        #expect((d1 ?? 0) > 500 && (d1 ?? 0) < 1000)
        #expect(ChargeRules.haversineMeters(from: nil, to: b) == nil)
        #expect(ChargeRules.haversineMeters(from: (lng: 0, lat: 200), to: b) == nil)
    }

    @Test("GCJ-02 to WGS-84 shifts Luoyang coordinates and round-trips to 6 decimals")
    func gcj02() {
        let out = ChargeRules.gcj02ToWgs84(lng: 112.42741, lat: 34.601525)
        #expect(out != nil)
        // Reference offset (same algorithm as kexiaomiao charge-core.ts): lng -0.006302, lat +0.000997
        #expect(abs((out!.lng - 112.42741) - (-0.006302)) < 0.00001)
        #expect(abs((out!.lat - 34.601525) - 0.000997) < 0.00001)
        #expect(ChargeRules.gcj02ToWgs84(lng: nil, lat: 34.6) == nil)
        #expect(ChargeRules.gcj02ToWgs84(lng: 0, lat: 0) == nil)
    }

    // MARK: status counts

    @Test("countByStatus preserves fixed order and normalizes unknown")
    func statusCounts() {
        let cs = [
            Connector(connectorId: "1", status: "AVAILABLE"),
            Connector(connectorId: "2", status: "charging"),
            Connector(connectorId: "3", status: "FAULT"),
            Connector(connectorId: "4", status: "weird")
        ]
        let counts = ChargeRules.countByStatus(cs)
        #expect(counts[.available] == 1)
        #expect(counts[.charging] == 1)
        #expect(counts[.fault] == 1)
        #expect(counts[.unknown] == 1)
        #expect(counts[.offline] == 0)
    }
}
