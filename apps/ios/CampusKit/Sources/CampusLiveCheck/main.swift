import Foundation
import CampusCore

// Usage: swift run CampusLiveCheck [--base URL]
// Runs the real charging flow against production /api/v1 with an anonymous device token,
// then revokes the device so no orphan credentials remain.

func arg(_ name: String) -> String? {
    let a = CommandLine.arguments
    if let i = a.firstIndex(of: name), i + 1 < a.count { return a[i + 1] }
    return nil
}

let baseURL = arg("--base").flatMap(URL.init(string:)) ?? ChargeBackend.productionBase
let store = InMemoryCredentialStore()
let backend = ChargeBackend(baseURL: baseURL, store: store, platform: "ios", deviceModel: "CampusLiveCheck")

func section(_ title: String) { print("\n== \(title)") }
func ok(_ label: String, _ cond: Bool, _ detail: String = "") {
    print("\(cond ? "OK  " : "FAIL") \(label)\(detail.isEmpty ? "" : " — \(detail)")")
    if !cond { failures += 1 }
}
var failures = 0

func run() async {
    do {
        section("device registration")
        let list = try await backend.fetchStations(slim: true)
        let state = await backend.deviceState()
        ok("registered device", state.activated, "userId=\(state.userId ?? -1)")
        ok("stations returned", !list.items.isEmpty, "items=\(list.items.count) total=\(list.total) totalPorts=\(list.totalPorts)")
        ok("has ageSec", list.ageSec != nil, "ageSec=\(list.ageSec ?? -1) stale=\(list.stale)")

        let rows = ChargeRules.groupByStation(list.items)
        ok("grouped rows", !rows.isEmpty, "rows=\(rows.count)")
        let providers = Set(list.items.map(\.provider))
        ok("four providers present", providers.isSuperset(of: ["zzsx", "cdz", "leyaoyao", "isfdz"]), "\(providers.sorted().joined(separator: ","))")
        let badKeys = rows.filter { !ChargeRules.isValidFavKey($0.key) }
        ok("all favKeys valid", badKeys.isEmpty, "invalid=\(badKeys.count)")
        let unsorted = zip(rows, rows.dropFirst()).contains { a, b in a.freePorts == 0 && b.freePorts > 0 }
        ok("free-first sort", !unsorted)

        section("full list + site detail")
        let full = try await backend.fetchStations(slim: false)
        let withConnectors = full.items.first(where: { !($0.connectors ?? []).isEmpty })
        ok("connectors available", withConnectors != nil)
        if let item = withConnectors ?? full.items.first {
            let detail = try await backend.fetchSiteDetail(name: item.name, provider: item.provider)
            ok("site detail devices", !detail.devices.isEmpty, "devices=\(detail.devices.count)")
            let ports = ChargeRules.sitePorts(detail)
            ok("port ids preserved", ports.connectors.allSatisfy { !$0.connectorId.isEmpty })
            let sample = ports.connectors.prefix(3).map(\.connectorId)
            print("    sample connectorIds:", sample.joined(separator: " / "))
            if let c = ports.connectors.first {
                let desc = ChargeRules.describeCharge(connector: c)
                print("    first port \(c.connectorId): status=\(c.status) elapsed=\(desc.elapsed) sub=\(desc.sub)")
                ok("12h copy uses 预计最多", desc.sub.contains("预计最多") || desc.sub.contains("已超过预计的 12 小时"), desc.sub)
            }
        }

        section("favorites round-trip")
        let initialFavs = try await backend.fetchFavorites()
        print("    initial favorites:", initialFavs.count)
        let row = rows[0]
        let added = try await backend.addFavorite(key: row.key, provider: row.provider, providerName: row.providerName,
                                                  name: row.rawName, areaId: row.areaId, stationIds: row.stationIds)
        ok("add favorite", added)
        let afterAdd = try await backend.fetchFavorites()
        ok("favorite read-back", afterAdd.contains(where: { $0.key == row.key }), "count=\(afterAdd.count)")
        let removed = try await backend.removeFavorite(favKey: row.key)
        ok("remove favorite", removed)
        let afterRemove = try await backend.fetchFavorites()
        ok("favorite removed", !afterRemove.contains(where: { $0.key == row.key }))

        section("notify subscription round-trip")
        let key = row.key
        _ = try await backend.addNotifySub(key: key, provider: row.provider, name: row.rawName,
                                           areaId: row.areaId, kind: "station", stationIds: row.stationIds)
        let subs = try await backend.fetchNotifySubscriptions()
        ok("subscription read-back", subs.contains(where: { $0.favKey == key }), "count=\(subs.count)")
        let removedSub = try await backend.removeNotifySub(favKey: key)
        ok("subscription removed", removedSub)

        section("pending events")
        let pending = try await backend.fetchPendingEvents()
        ok("pending fetch", pending.count >= 0, "pending=\(pending.count)")

        section("app config")
        let cfg = try await backend.fetchAppConfig()
        ok("app config", !cfg.isEmpty, "keys=\(cfg.keys.sorted().joined(separator: ","))")

        section("rotate + revoke")
        let before = try store.load()
        try await backend.rotateDeviceToken()
        let after = try store.load()
        ok("token rotated", before?.token != after?.token && before?.uid == after?.uid, "uid=\(after?.uid ?? "")")
        try await backend.revokeDevice()
        let afterRevoke = try store.load()
        let revokedState = await backend.deviceState()
        ok("device revoked & cleared", afterRevoke == nil && revokedState.revoked)
        do {
            _ = try await backend.fetchStations(slim: true)
            ok("revoked token rejected", false)
        } catch let e as ChargeAPIError {
            ok("revoked token rejected", e.code == "DEVICE_REVOKED", "code=\(e.code) status=\(e.status)")
        }
    } catch {
        print("FAIL uncaught error: \(error)")
        failures += 1
    }

    print("\nCampusLiveCheck: \(failures == 0 ? "ALL PASSED" : "\(failures) FAILURE(S)")")
    exit(failures == 0 ? 0 : 1)
}

let sema = DispatchSemaphore(value: 0)
Task {
    await run()
    sema.signal()
}
sema.wait()
