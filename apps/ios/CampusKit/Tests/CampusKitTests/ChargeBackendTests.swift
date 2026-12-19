import Testing
import Foundation
@testable import CampusCore

/// Scripted transport for deterministic backend tests.
final class MockTransport: HTTPTransport, @unchecked Sendable {
    struct Call { let method: String; let url: URL; let headers: [String: String]; let body: Data? }
    private let lock = NSLock()
    private var handlers: [(HTTPRequest) -> HTTPResponse]
    private(set) var calls: [Call] = []
    private var index = 0

    init(_ handlers: [(HTTPRequest) -> HTTPResponse]) { self.handlers = handlers }

    func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        lock.lock()
        let call = Call(method: request.method, url: request.url, headers: request.headers, body: request.body)
        calls.append(call)
        let handler = handlers[min(index, handlers.count - 1)]
        index += 1
        lock.unlock()
        return handler(request)
    }

    func setHandlers(_ h: [(HTTPRequest) -> HTTPResponse]) {
        lock.lock(); handlers = h; index = 0; lock.unlock()
    }
}

func jsonResponse(_ status: Int, _ obj: Any, headers: [String: String] = [:]) -> HTTPResponse {
    let data = try! JSONSerialization.data(withJSONObject: obj, options: [])
    return HTTPResponse(status: status, headers: headers, data: data)
}

@Suite("ChargeBackend — ADR-005/006 device auth")
struct ChargeBackendTests {

    @Test("registers a UUIDv4 device, stores the token, attaches Bearer on next call")
    func registerAndAuth() async throws {
        let store = InMemoryCredentialStore()
        let transport = MockTransport([
            { req in
                if req.url.path.hasSuffix("/devices/register") {
                    return jsonResponse(200, ["deviceToken": "cc_dev_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",
                                              "userId": 42, "expiresAt": "2027-06-16T14:27:07+08:00"])
                }
                return jsonResponse(200, ["items": [], "total": 0, "totalPorts": 0, "freePorts": 0,
                                          "chargingPorts": 0, "stale": false])
            },
            { _ in jsonResponse(200, ["items": [], "total": 0, "totalPorts": 0, "freePorts": 0,
                                       "chargingPorts": 0, "stale": false]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport, platform: "ios",
                                    appVersion: "0.1.0", deviceModel: "iPhone")
        let list = try await backend.fetchStations(slim: true)
        #expect(list.items.isEmpty)
        #expect(transport.calls.count == 2)

        let reg = transport.calls[0]
        #expect(reg.method == "POST")
        #expect(reg.url.path.hasSuffix("/api/v1/devices/register"))
        let body = try JSONSerialization.jsonObject(with: reg.body!) as! [String: Any]
        #expect(body["platform"] as? String == "ios")
        let uid = body["deviceUid"] as! String
        // UUIDv4 shape
        #expect(uid.range(of: #"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"#,
                         options: .regularExpression) != nil)
        #expect(reg.headers["Authorization"] == nil)

        let stations = transport.calls[1]
        #expect(stations.headers["Authorization"] == "Bearer cc_dev_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG")
        #expect(stations.url.query?.contains("slim=1") == true)
        #expect(stations.headers["X-Client-Source"] == "kexiaomiao-ios")
        #expect(stations.headers["User-Agent"] == "KeXiaoMiao/0.1.0 (iOS)")

        let saved = try store.load()
        #expect(saved?.token == "cc_dev_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG")
        #expect(saved?.userId == 42)
    }

    @Test("401 DEVICE_INVALID clears the old token and re-registers at most once")
    func reRegisterOnce() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_old", uid: "u1", userId: 1))
        let transport = MockTransport([
            { _ in jsonResponse(401, ["code": "DEVICE_INVALID", "error": "设备凭证无效或已过期，请重新注册"]) },
            { _ in jsonResponse(200, ["deviceToken": "cc_dev_new", "userId": 2, "expiresAt": "2027-01-01T00:00:00+08:00"]) },
            { _ in jsonResponse(200, ["items": [], "total": 0, "totalPorts": 0, "freePorts": 0, "chargingPorts": 0, "stale": false]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport)
        let list = try await backend.fetchStations(slim: true)
        #expect(list.items.isEmpty)
        #expect(transport.calls.count == 3)
        #expect(transport.calls[0].headers["Authorization"] == "Bearer cc_dev_old")
        #expect(transport.calls[1].url.path.hasSuffix("/devices/register"))
        #expect(transport.calls[2].headers["Authorization"] == "Bearer cc_dev_new")
    }

    @Test("second consecutive 401 is surfaced, never loops")
    func noInfiniteRetry() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_old", uid: "u1", userId: 1))
        var servedRegister = 0
        let transport = MockTransport([
            { _ in jsonResponse(401, ["code": "DEVICE_INVALID", "error": "invalid"]) },
            { _ in
                servedRegister += 1
                return jsonResponse(200, ["deviceToken": "cc_dev_new", "userId": 2])
            },
            { _ in jsonResponse(401, ["code": "DEVICE_INVALID", "error": "invalid again"]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport)
        do {
            _ = try await backend.fetchStations(slim: true)
            Issue.record("expected throw")
        } catch let e as ChargeAPIError {
            #expect(e.status == 401)
            #expect(e.code == "DEVICE_INVALID")
        }
        #expect(servedRegister == 1)
        #expect(transport.calls.count == 3)
    }

    @Test("DEVICE_REVOKED is a terminal state persisted across restarts")
    func revokedTerminal() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_t", uid: "u", userId: 1))
        let transport = MockTransport([
            { _ in jsonResponse(403, ["code": "DEVICE_REVOKED", "error": "设备授权已被吊销"]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport)
        do {
            _ = try await backend.fetchStations()
            Issue.record("expected revoke")
        } catch let e as ChargeAPIError {
            #expect(e.code == "DEVICE_REVOKED")
        }
        #expect(try store.load()?.revoked == true)

        // New instance with same store must not auto-register
        let transport2 = MockTransport([{ _ in jsonResponse(500, ["error": "should not be called"]) }])
        let backend2 = ChargeBackend(store: store, transport: transport2)
        do {
            _ = try await backend2.fetchStations()
            Issue.record("expected revoked")
        } catch let e as ChargeAPIError {
            #expect(e.code == "DEVICE_REVOKED")
        }
        #expect(transport2.calls.isEmpty)
    }

    @Test("429 sets a cooldown from Retry-After and surfaces 429 DEVICE_RATE_LIMITED")
    func rateLimitCooldown() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_t", uid: "u", userId: 1))
        let transport = MockTransport([
            { _ in HTTPResponse(status: 429, headers: ["retry-after": "60"],
                                data: try! JSONSerialization.data(withJSONObject: ["code": "DEVICE_RATE_LIMITED", "error": "请求过于频繁，请稍后再试"])) }
        ])
        var clock: Int64 = 1_000_000
        let backend = ChargeBackend(store: store, transport: transport, now: { clock })
        do {
            _ = try await backend.fetchStations()
            Issue.record("expected 429")
        } catch let e as ChargeAPIError {
            #expect(e.status == 429)
            #expect(e.retryAfterSec == 60)
        }
        // Next call during cooldown must fail without hitting the network
        let callsBefore = transport.calls.count
        do {
            _ = try await backend.fetchStations()
            Issue.record("expected cooldown")
        } catch let e as ChargeAPIError {
            #expect(e.status == 429)
            #expect(e.code == "DEVICE_RATE_LIMITED")
        }
        #expect(transport.calls.count == callsBefore)
        // After cooldown it may call again
        clock += 61_000
        transport.setHandlers([{ _ in jsonResponse(200, ["items": [], "total": 0, "totalPorts": 0, "freePorts": 0, "chargingPorts": 0, "stale": false]) }])
        let ok = try await backend.fetchStations()
        #expect(ok.items.isEmpty)
    }

    @Test("favorite POST uses lowercase keys; notify POST uses capitalised Go field names")
    func wireFieldNames() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_t", uid: "u", userId: 7))
        let transport = MockTransport([
            { _ in jsonResponse(200, ["ok": true]) },
            { _ in jsonResponse(200, ["ok": true]) },
            { _ in jsonResponse(200, ["item": ["id": 5, "favKey": "port:zzsx:1:00", "provider": "zzsx", "name": "X",
                                               "kind": "port", "threshold": 1, "status": "pending"]]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport)
        _ = try await backend.addFavorite(key: "zzsx|楼|", provider: "zzsx", providerName: "双新电器",
                                          name: "楼", areaId: "", stationIds: ["1"])
        let favBody = try JSONSerialization.jsonObject(with: transport.calls[0].body!) as! [String: Any]
        #expect(favBody["key"] as? String == "zzsx|楼|")
        #expect(favBody["stationIds"] as? [String] == ["1"])
        #expect(favBody["Key"] == nil)

        _ = try await backend.addNotifySub(key: "port:zzsx:1:00", provider: "zzsx", name: "楼",
                                           areaId: "", kind: "port", stationId: "1", connectorId: "00")
        let subBody = try JSONSerialization.jsonObject(with: transport.calls[1].body!) as! [String: Any]
        #expect(subBody["Key"] as? String == "port:zzsx:1:00")
        #expect(subBody["Provider"] as? String == "zzsx")
        #expect(subBody["ConnectorID"] as? String == "00")
        #expect(subBody["StationIDs"] as? [String] == [])
        #expect(subBody["Threshold"] as? Int == 1)
        #expect(subBody["key"] == nil)
    }

    @Test("favorites / subscriptions / events decode cleanly and unknown arrays are rejected")
    func decoding() throws {
        let favs = try ChargeBackend.decodeFavorites(["items": [["key": "a|b|", "provider": "a", "name": "b",
                                                                 "stationIds": ["1", "2"], "lastFreePorts": 3]]])
        #expect(favs.count == 1)
        #expect(favs[0].stationIds == ["1", "2"])
        #expect(favs[0].lastFreePorts == 3)

        let subs = try ChargeBackend.decodeNotifySubs(["items": [["id": 9, "favKey": "port:a:1:0", "provider": "a",
                                                                 "name": "n", "kind": "port", "status": "pending"]]])
        #expect(subs[0].id == 9)
        #expect(subs[0].kind == "port")

        let events = try ChargeBackend.decodeEvents(["items": [["id": 33, "favKey": "port:a:1:0", "title": "充电口空闲提醒",
                                                               "stationName": "n", "connectorId": "00", "freePorts": 2]]])
        #expect(events[0].id == 33)
        #expect(events[0].connectorId == "00")

        #expect(throws: ChargeAPIError.self) {
            _ = try ChargeBackend.decodeStationList(["items": "not-an-array"])
        }
    }

    @Test("station decode preserves connectorId string, null elapsedMinutes, and jump metadata")
    func stationDecode() throws {
        let raw: [String: Any] = [
            "provider": "cdz", "stationId": "18560005757", "name": "科技大学校区（乾元5757）",
            "totalPorts": 20, "freePorts": 0, "chargingPorts": 20, "online": true,
            "lat": 34.601525, "lng": 112.42741, "maxElapsedMinutes": 343,
            "jump": ["name": "国网电动"],
            "connectors": [
                ["connectorId": "1", "status": "CHARGING", "power": 100, "elapsedMinutes": 31,
                 "chargingSince": "2026-12-18T13:57:28.273437524+08:00"],
                ["connectorId": "07", "status": "AVAILABLE", "elapsedMinutes": NSNull()]
            ]
        ]
        let item = ChargeBackend.decodeStationItem(raw)
        #expect(item.maxElapsedMinutes == 343)
        #expect(item.jump?.name == "国网电动")
        #expect(item.connectors?.count == 2)
        #expect(item.connectors?[0].connectorId == "1")
        #expect(item.connectors?[1].connectorId == "07")
        #expect(item.connectors?[1].elapsedMinutes == nil)
        #expect(item.connectors?[0].stationId == "18560005757")
    }

    @Test("rotate device keeps the same uid and swaps the token; revoke clears the store")
    func rotateAndRevoke() async throws {
        let store = InMemoryCredentialStore(DeviceCredential(token: "cc_dev_old", uid: "keep-uid", userId: 5))
        let transport = MockTransport([
            { _ in jsonResponse(200, ["deviceToken": "cc_dev_rotated", "userId": 5, "expiresAt": "2027-02-01T00:00:00+08:00"]) },
            { _ in jsonResponse(200, ["ok": true]) }
        ])
        let backend = ChargeBackend(store: store, transport: transport)
        try await backend.rotateDeviceToken()
        let rotated = try store.load()
        #expect(rotated?.uid == "keep-uid")
        #expect(rotated?.token == "cc_dev_rotated")
        #expect(transport.calls[0].headers["Authorization"] == "Bearer cc_dev_old")

        try await backend.revokeDevice()
        #expect(try store.load() == nil)
        let state = await backend.deviceState()
        #expect(state.revoked == true)
        #expect(state.activated == false)
    }
}
