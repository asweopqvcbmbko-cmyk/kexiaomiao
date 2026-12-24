import Foundation

// MARK: - Errors

/// Error thrown by the charging API client. Mirrors kexiaomiao `ChargeApiError`.
public struct ChargeAPIError: Error, Equatable, Sendable, LocalizedError {
    public let message: String
    public let status: Int
    public let code: String
    public let retryAfterSec: Int?

    public init(_ message: String, status: Int, code: String, retryAfterSec: Int? = nil) {
        self.message = message
        self.status = status
        self.code = code
        self.retryAfterSec = retryAfterSec
    }

    public var errorDescription: String? { message }

    public var kind: ErrorKind {
        switch status {
        case 401: return .unauthorized
        case 403: return .forbidden
        case 404: return .notFound
        case 429: return .tooManyRequests(retryAfterSec: retryAfterSec)
        case 500...: return .server
        default:
            if code == "INVALID_RESPONSE" { return .invalidResponse }
            return .unknown(code.isEmpty ? message : code)
        }
    }

    /// User-facing message with CONTRACT §5.2 guidance.
    public var userMessage: String {
        if !message.isEmpty { return message }
        switch status {
        case 401, 403: return "设备授权已失效，请重新激活"
        case 429: return retryAfterSec.map { "请求过于频繁，请 \($0) 秒后重试" } ?? "请求过于频繁，请稍后重试"
        default: return status >= 500 ? "服务器暂时不可用，请稍后重试" : "暂时无法获取充电状态"
        }
    }
}

// MARK: - Credential store

public protocol DeviceCredentialStore: AnyObject, Sendable {
    func load() throws -> DeviceCredential?
    func save(_ value: DeviceCredential) throws
    func clear() throws
}

public final class InMemoryCredentialStore: DeviceCredentialStore, @unchecked Sendable {
    private let lock = NSLock()
    private var value: DeviceCredential?
    public init(_ value: DeviceCredential? = nil) { self.value = value }
    public func load() throws -> DeviceCredential? { lock.lock(); defer { lock.unlock() }; return value }
    public func save(_ v: DeviceCredential) throws { lock.lock(); value = v; lock.unlock() }
    public func clear() throws { lock.lock(); value = nil; lock.unlock() }
}

// MARK: - Transport abstraction

public struct HTTPRequest: Sendable {
    public var method: String
    public var url: URL
    public var headers: [String: String]
    public var body: Data?
    public var timeout: TimeInterval? = nil
    public var followsRedirects = true
}

public struct HTTPResponse: Sendable {
    public var status: Int
    public var headers: [String: String]
    public var data: Data
}

public protocol HTTPTransport: Sendable {
    func send(_ request: HTTPRequest) async throws -> HTTPResponse
}

public final class URLSessionTransport: HTTPTransport, @unchecked Sendable {
    private let session: URLSession
    private let timeout: TimeInterval

    private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    public init(timeout: TimeInterval = 20) {
        self.timeout = timeout
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = timeout
        cfg.timeoutIntervalForResource = timeout
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.urlCache = nil
        self.session = URLSession(configuration: cfg)
    }

    public func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        var req = URLRequest(url: request.url, timeoutInterval: request.timeout ?? timeout)
        req.httpMethod = request.method
        req.httpBody = request.body
        for (k, v) in request.headers { req.setValue(v, forHTTPHeaderField: k) }
        let (data, resp) = try await session.data(for: req, delegate: request.followsRedirects ? nil : NoRedirect())
        guard let http = resp as? HTTPURLResponse else {
            throw ChargeAPIError("响应格式异常", status: 502, code: "INVALID_RESPONSE")
        }
        var headers: [String: String] = [:]
        for (k, v) in http.allHeaderFields {
            headers[String(describing: k).lowercased()] = String(describing: v)
        }
        return HTTPResponse(status: http.statusCode, headers: headers, data: data)
    }
}

// MARK: - Client

/// Anonymous device-authenticated client for `https://charge.qianze.top/api/v1`.
/// Behaviour mirrors `charge-backend.ts` / Android `ChargeBackend.kt` (ADR-005/006).
public final class ChargeBackend: @unchecked Sendable {
    public static let productionBase = URL(string: "https://charge.qianze.top/api/v1")!

    public let baseURL: URL
    public let platform: String
    public let appVersion: String
    public let deviceModel: String
    public let clientSource: String
    public let visitorId: () -> String?

    private let store: DeviceCredentialStore
    private let transport: HTTPTransport
    private let stationReadTransport: HTTPTransport?
    private let now: () -> Int64
    private let lock = NSLock()
    private var credential: DeviceCredential?
    private var revoked = false
    private var loaded = false
    private var cooldownUntil: Int64 = 0
    private var pendingChange: Task<Void, Error>?
    private var loadTask: Task<Void, Error>?

    public init(baseURL: URL = ChargeBackend.productionBase,
                store: DeviceCredentialStore,
                transport: HTTPTransport = URLSessionTransport(),
                stationReadTransport: HTTPTransport? = nil,
                platform: String = "ios",
                appVersion: String = CampusReleaseManifest.portBaseline,
                deviceModel: String = "iPhone",
                clientSource: String = "kexiaomiao-ios",
                visitorId: @escaping () -> String? = { nil },
                now: @escaping () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }) {
        self.baseURL = baseURL
        self.store = store
        self.transport = transport
        self.stationReadTransport = stationReadTransport
        self.platform = platform
        self.appVersion = appVersion
        self.deviceModel = String(deviceModel.prefix(128))
        self.clientSource = clientSource
        self.visitorId = visitorId
        self.now = now
    }

    // MARK: Device state

    public struct DeviceState: Equatable, Sendable {
        public let activated: Bool
        public let revoked: Bool
        public let userId: Int64?
        public let expiresAt: String?
    }

    public func deviceState() async -> DeviceState {
        try? await ensureLoaded()
        await waitPending()
        lock.lock(); defer { lock.unlock() }
        return DeviceState(activated: credential != nil && !revoked,
                           revoked: revoked,
                           userId: credential?.userId,
                           expiresAt: credential?.expiresAt)
    }

    public func currentCredential() async -> DeviceCredential? {
        try? await ensureLoaded()
        await waitPending()
        lock.lock(); defer { lock.unlock() }
        return credential
    }

    private func ensureLoaded() async throws {
        let task: Task<Void, Error>
        lock.lock()
        if loaded {
            lock.unlock()
            return
        }
        if let existing = loadTask {
            task = existing
            lock.unlock()
        } else {
            let created = Task<Void, Error> { [weak self] in
                guard let self else { return }
                do {
                    let saved = try self.store.load()
                    self.lock.lock()
                    if let saved {
                        if saved.revoked { self.revoked = true } else { self.credential = saved }
                    }
                    self.loaded = true
                    self.loadTask = nil
                    self.lock.unlock()
                } catch {
                    // 读取 Keychain 失败时不缓存失败任务，也绝不置 loaded = true，避免误判未注册覆盖已有凭证
                    self.lock.lock()
                    self.loadTask = nil
                    self.lock.unlock()
                    throw error
                }
            }
            loadTask = created
            task = created
            lock.unlock()
        }
        try await task.value
    }

    private func waitPending() async {
        while true {
            lock.lock(); let p = pendingChange; lock.unlock()
            guard let p else { return }
            _ = try? await p.value
        }
    }

    private func checkState() throws {
        lock.lock(); defer { lock.unlock() }
        if revoked { throw ChargeAPIError("设备授权已被吊销", status: 401, code: "DEVICE_REVOKED") }
        if cooldownUntil > now() {
            let retry = max(1, Int((cooldownUntil - now() + 999) / 1000))
            throw ChargeAPIError("请求过于频繁，请 \(retry) 秒后再试", status: 429, code: "DEVICE_RATE_LIMITED", retryAfterSec: retry)
        }
    }

    /// 严格串行化所有设备写操作：等待前序变更结束后再执行本次 op，避免并发注销/轮换被静默跳过。
    private func runChange(_ op: @escaping () async throws -> Void) async throws {
        let task: Task<Void, Error>
        while true {
            lock.lock()
            if let p = pendingChange {
                lock.unlock()
                _ = try? await p.value
                continue
            }
            let created = Task<Void, Error> { try await op() }
            pendingChange = created
            task = created
            lock.unlock()
            break
        }
        defer {
            lock.lock()
            if pendingChange == task { pendingChange = nil }
            lock.unlock()
        }
        try await task.value
    }

    private func clientUA() -> String {
        let label: String
        switch platform {
        case "ios": label = "iOS"
        case "harmony": label = "HarmonyOS"
        default: label = "Android"
        }
        return "KeXiaoMiao/\(appVersion) (\(label))"
    }

    // MARK: HTTP

    private func request(_ method: String,
                         _ path: String,
                         body: [String: Any]? = nil,
                         auth: Bool = true,
                         query: [(String, String?)] = [],
                         headers: [String: String] = [:],
                         timeout: TimeInterval? = nil) async throws -> Any? {
        try checkState()
        let sent: DeviceCredential? = {
            lock.lock(); defer { lock.unlock() }; return credential
        }()
        var url = baseURL.appendingPathComponent(path.hasPrefix("/") ? String(path.dropFirst()) : path)
        if !query.isEmpty {
            var comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            comps?.queryItems = query.compactMap { k, v in
                guard let v, !v.isEmpty else { return nil }
                return URLQueryItem(name: k, value: v)
            }
            if let u = comps?.url { url = u }
        }
        var hdrs: [String: String] = [
            "Accept": "application/json",
            "User-Agent": clientUA(),
            "X-Client-Source": clientSource
        ]
        if let visitor = visitorId()?.trimmingCharacters(in: .whitespacesAndNewlines), !visitor.isEmpty {
            hdrs["X-Visitor"] = String(visitor.prefix(64))
        }
        for (k, v) in headers where !v.isEmpty { hdrs[k] = v }
        if auth {
            guard let token = sent?.token else {
                throw ChargeAPIError("设备尚未激活", status: 401, code: "DEVICE_TOKEN_REQUIRED")
            }
            hdrs["Authorization"] = "Bearer \(token)"
        }
        var bodyData: Data?
        if let body {
            hdrs["Content-Type"] = "application/json"
            bodyData = try JSONSerialization.data(withJSONObject: body, options: [])
        }

        let resp: HTTPResponse
        do {
            resp = try await transport.send(HTTPRequest(method: method, url: url, headers: hdrs, body: bodyData,
                                                        timeout: timeout, followsRedirects: timeout == nil))
        } catch let e as ChargeAPIError {
            throw e
        } catch {
            throw ChargeAPIError("网络不可用，请稍后重试", status: 0, code: "NETWORK_ERROR")
        }

        let parsed: Any?
        if resp.data.isEmpty {
            parsed = nil
        } else {
            parsed = try? JSONSerialization.jsonObject(with: resp.data, options: [.fragmentsAllowed])
        }

        if (200..<300).contains(resp.status) {
            lock.lock()
            let changed = (sent?.token != credential?.token) || revoked
            lock.unlock()
            if changed { throw ChargeAPIError("充电设备状态已变更，请刷新", status: 409, code: "DEVICE_STATE_CHANGED") }
            return parsed
        }

        var code = ""
        var message = ""
        if let obj = parsed as? [String: Any] {
            code = obj["code"] as? String ?? ""
            message = obj["error"] as? String ?? ""
        }
        var retryAfter: Int?
        if resp.status == 429 {
            let raw = resp.headers["retry-after"].flatMap { Int($0.trimmingCharacters(in: .whitespaces)) }
            retryAfter = (raw ?? 0) > 0 ? raw : 60
            lock.lock(); cooldownUntil = now() + Int64(retryAfter! * 1000); lock.unlock()
        }
        if (resp.status == 401 || resp.status == 403), code == "DEVICE_REVOKED" {
            lock.lock()
            let isCurrent = !revoked && (credential == nil || credential?.token == sent?.token)
            if isCurrent {
                revoked = true
                credential = nil
                try? store.save(DeviceCredential(uid: sent?.uid ?? "", revoked: true))
            }
            lock.unlock()
        }
        throw ChargeAPIError(message.isEmpty ? "请求失败（HTTP \(resp.status)）" : message,
                             status: resp.status, code: code, retryAfterSec: retryAfter)
    }

    private func invalidResponse(_ label: String) -> ChargeAPIError {
        ChargeAPIError("\(label)数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
    }

    // MARK: Registration / rotation / revocation

    private func saveCredential(uid: String, _ data: Any?) throws {
        guard let obj = data as? [String: Any], let token = obj["deviceToken"] as? String, !token.isEmpty else {
            throw invalidResponse("设备凭证")
        }
        let userId = (obj["userId"] as? NSNumber)?.int64Value
        let expiresAt = obj["expiresAt"] as? String
        let next = DeviceCredential(token: token, uid: uid, userId: userId, expiresAt: expiresAt, revoked: false)
        lock.lock()
        if revoked {
            lock.unlock()
            try? store.save(DeviceCredential(uid: uid, revoked: true))
            throw ChargeAPIError("设备授权已被吊销", status: 401, code: "DEVICE_REVOKED")
        }
        credential = next
        lock.unlock()
        try? store.save(next)
    }

    private func register() async throws {
        let uid = UUID().uuidString.lowercased()
        let data = try await request("POST", "/devices/register",
                                     body: ["deviceUid": uid, "platform": platform,
                                            "deviceModel": deviceModel, "appVersion": appVersion],
                                     auth: false)
        try saveCredential(uid: uid, data)
    }

    /// Runs `body` with device auth; on `DEVICE_TOKEN_REQUIRED` / `DEVICE_INVALID`
    /// clears the token, registers a new device and retries **once**.
    private func authed<T>(_ body: () async throws -> T) async throws -> T {
        try await ensureLoaded()
        try checkState()
        await waitPending()
        try await ensureRegistered()
        let sentToken: String? = { lock.lock(); defer { lock.unlock() }; return credential?.token }()
        do {
            return try await body()
        } catch let e as ChargeAPIError {
            let retryable = e.status == 401 && (e.code == "DEVICE_TOKEN_REQUIRED" || e.code == "DEVICE_INVALID")
            let stillCurrent: Bool = { lock.lock(); defer { lock.unlock() }; return credential?.token == sentToken && !revoked }()
            guard retryable, stillCurrent else { throw e }
            try await runChange {
                let recheck: Bool = { self.lock.lock(); defer { self.lock.unlock() }; return self.credential?.token == sentToken && !self.revoked }()
                guard recheck else { return }
                self.lock.lock()
                self.credential = nil
                self.lock.unlock()
                try? self.store.clear()
                try await self.register()
            }
            return try await body()
        }
    }

    private func ensureRegistered() async throws {
        let needs: Bool = { lock.lock(); defer { lock.unlock() }; return credential == nil && !revoked }()
        guard needs else { return }
        try await runChange {
            let stillNeeds: Bool = { self.lock.lock(); defer { self.lock.unlock() }; return self.credential == nil && !self.revoked }()
            if stillNeeds { try await self.register() }
        }
    }

    public func rotateDeviceToken() async throws {
        try await ensureLoaded()
        try await runChange {
            try self.checkState()
            let uid: String = { self.lock.lock(); defer { self.lock.unlock() }; return self.credential?.uid ?? "" }()
            guard !uid.isEmpty else { throw ChargeAPIError("设备尚未激活", status: 401, code: "DEVICE_TOKEN_REQUIRED") }
            let data = try await self.request("POST", "/devices/refresh", body: [:])
            try self.saveCredential(uid: uid, data)
        }
    }

    public func revokeDevice() async throws {
        try await ensureLoaded()
        try await runChange {
            let result = try await self.request("DELETE", "/devices/current")
            if let obj = result as? [String: Any], let ok = obj["ok"] as? Bool, ok == false {
                throw ChargeAPIError("设备注销失败，请稍后重试", status: 502, code: "REVOKE_FAILED")
            }
            self.lock.lock()
            self.credential = nil
            self.revoked = true
            self.lock.unlock()
            try? self.store.clear()
        }
    }

    // MARK: Endpoints

    public func fetchStations(slim: Bool = false, onlyFree: Bool = false,
                              provider: String? = nil, poll: Bool = false) async throws -> StationList {
        try await authed {
            if !slim, !onlyFree, provider == nil, let stationReadTransport,
               let regional = try await self.fetchDistributedStations(poll: poll, transport: stationReadTransport) {
                return regional
            }
            let data = try await self.request("GET", "/stations",
                                              query: [("slim", slim ? "1" : nil),
                                                      ("onlyFree", onlyFree ? "true" : nil),
                                                      ("provider", provider),
                                                      ("poll", poll ? "1" : nil)],
                                              headers: poll ? ["X-Poll": "1"] : [:])
            return try Self.decodeStationList(data)
        }
    }

    private static let distributedStationURLs = Set(["1160", "1101", "1307", "9028"].compactMap {
        URL(string: "https://charge-read-\($0).qianze.top/v1/stations")
    })

    private func fetchDistributedStations(poll: Bool, transport: HTTPTransport) async throws -> StationList? {
        let token = lock.withLock { credential?.token }
        func checkDevice() throws {
            guard lock.withLock({ credential?.token == token && !revoked && pendingChange == nil }) else {
                throw ChargeAPIError("充电设备状态已变更，请刷新", status: 409, code: "DEVICE_STATE_CHANGED")
            }
            try Task.checkCancellation()
        }
        do {
            let route = try await request("GET", "/station-read/route", headers: poll ? ["X-Poll": "1"] : [:],
                                          timeout: 3) as? [String: Any]
            try checkDevice()
            guard let address = route?["url"] as? String, let url = URL(string: address),
                  url.absoluteString == address, Self.distributedStationURLs.contains(url),
                  let ticket = route?["ticket"] as? String, !ticket.isEmpty, ticket.utf8.count <= 640,
                  ticket.utf8.allSatisfy({ (33...126).contains($0) }) else { return nil }
            let response = try await transport.send(HTTPRequest(method: "GET", url: url,
                headers: ["Accept": "application/json", "X-Station-Read-Grant": ticket],
                body: nil, timeout: 3.5, followsRedirects: false))
            try checkDevice()
            guard response.status == 200 else { return nil }
            struct Freshness: Decodable { let ageSec: Double }
            guard let freshness = try? JSONDecoder().decode(Freshness.self, from: response.data),
                  (0..<150).contains(freshness.ageSec) else { return nil }
            let snapshot = try Self.decodeStationList(JSONSerialization.jsonObject(with: response.data))
            guard !snapshot.items.isEmpty, snapshot.items.allSatisfy({ !$0.stationId.isEmpty }) else { return nil }
            return snapshot
        } catch {
            if let api = error as? ChargeAPIError,
               api.status == 401 || api.status == 429 || api.code == "DEVICE_REVOKED" {
                throw api
            }
            try checkDevice()
            return nil
        }
    }

    public static func decodeStationList(_ data: Any?) throws -> StationList {
        guard let obj = data as? [String: Any] else {
            throw ChargeAPIError("站点数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        guard let rawItems = obj["items"] as? [Any] else {
            throw ChargeAPIError("站点数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        let items: [StationItem] = rawItems.map { el in
            guard let d = el as? [String: Any] else { return StationItem(provider: "", stationId: "", name: "") }
            return Self.decodeStationItem(d)
        }
        return StationList(
            ageSec: (obj["ageSec"] as? NSNumber)?.intValue,
            cachedAt: obj["cachedAt"] as? String,
            chargingPorts: (obj["chargingPorts"] as? NSNumber)?.intValue ?? 0,
            freePorts: (obj["freePorts"] as? NSNumber)?.intValue ?? 0,
            items: items,
            stale: Self.bool(obj["stale"]),
            syncedAt: obj["syncedAt"] as? String,
            total: (obj["total"] as? NSNumber)?.intValue ?? items.count,
            totalPorts: (obj["totalPorts"] as? NSNumber)?.intValue ?? 0
        )
    }

    static func bool(_ el: Any?) -> Bool {
        if let b = el as? Bool { return b }
        if let n = el as? NSNumber { return n.boolValue }
        if let s = el as? String { return s.lowercased() == "true" }
        return false
    }

    static func decodeStationItem(_ d: [String: Any]) -> StationItem {
        let connectors: [Connector]? = {
            guard let arr = d["connectors"] as? [Any] else { return d["connectors"] == nil ? nil : [] }
            return arr.compactMap { el -> Connector? in
                guard let c = el as? [String: Any], let cid = Self.string(c["connectorId"]), !cid.isEmpty else { return nil }
                return Connector(
                    connectorId: cid,
                    status: Self.string(c["status"]) ?? "UNKNOWN",
                    power: (c["power"] as? NSNumber)?.doubleValue,
                    elapsedMinutes: (c["elapsedMinutes"] as? NSNumber)?.intValue,
                    chargingSince: c["chargingSince"] as? String,
                    remainingMinutes: (c["remainingMinutes"] as? NSNumber)?.intValue,
                    estimatedEndTime: c["estimatedEndTime"] as? String,
                    elapsedSource: c["elapsedSource"] as? String,
                    stationId: d["stationId"] as? String
                )
            }
        }()
        let jump: StationJump? = (d["jump"] as? [String: Any]).map {
            StationJump(name: $0["name"] as? String, appId: $0["appId"] as? String)
        }
        return StationItem(
            provider: d["provider"] as? String ?? "",
            providerHost: d["providerHost"] as? String,
            stationId: d["stationId"] as? String ?? "",
            name: d["name"] as? String ?? "",
            areaId: d["areaId"] as? String,
            zone: d["zone"] as? String,
            totalPorts: (d["totalPorts"] as? NSNumber)?.intValue,
            freePorts: (d["freePorts"] as? NSNumber)?.intValue,
            chargingPorts: (d["chargingPorts"] as? NSNumber)?.intValue,
            lat: (d["lat"] as? NSNumber)?.doubleValue,
            lng: (d["lng"] as? NSNumber)?.doubleValue,
            distanceMeters: (d["distanceMeters"] as? NSNumber)?.doubleValue,
            online: d["online"] as? Bool,
            sourceUpdatedAt: d["sourceUpdatedAt"] as? String,
            syncedAt: d["syncedAt"] as? String,
            connectors: connectors,
            maxElapsedMinutes: (d["maxElapsedMinutes"] as? NSNumber)?.intValue,
            jump: jump
        )
    }

    static func string(_ el: Any?) -> String? {
        if let s = el as? String { return s }
        if let n = el as? NSNumber { return n.stringValue }
        return nil
    }

    public func fetchSiteDetail(name: String, provider: String, poll: Bool = false) async throws -> SiteDetail {
        try await authed {
            let data = try await self.request("GET", "/site",
                                              query: [("name", name), ("provider", provider), ("poll", poll ? "1" : nil)],
                                              headers: poll ? ["X-Poll": "1"] : [:])
            return try Self.decodeSiteDetail(data, fallbackName: name, fallbackProvider: provider)
        }
    }

    public static func decodeSiteDetail(_ data: Any?, fallbackName: String, fallbackProvider: String) throws -> SiteDetail {
        guard let obj = data as? [String: Any], let rawDevices = obj["devices"] as? [Any] else {
            throw ChargeAPIError("站点详情数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        let devices = rawDevices.compactMap { ($0 as? [String: Any]).map(Self.decodeStationItem) }
        return SiteDetail(
            name: obj["name"] as? String ?? fallbackName,
            provider: obj["provider"] as? String ?? fallbackProvider,
            totalPorts: (obj["totalPorts"] as? NSNumber)?.intValue ?? 0,
            freePorts: (obj["freePorts"] as? NSNumber)?.intValue ?? 0,
            chargingPorts: (obj["chargingPorts"] as? NSNumber)?.intValue ?? 0,
            generatedAt: obj["generatedAt"] as? String,
            devices: devices
        )
    }

    public func fetchFavorites() async throws -> [ChargeFavorite] {
        try await authed {
            let data = try await self.request("GET", "/favorites")
            return try Self.decodeFavorites(data)
        }
    }

    static func decodeFavorites(_ data: Any?) throws -> [ChargeFavorite] {
        guard let obj = data as? [String: Any], let arr = obj["items"] as? [Any] else {
            throw ChargeAPIError("收藏数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        return arr.compactMap { el -> ChargeFavorite? in
            guard let d = el as? [String: Any], let key = d["key"] as? String, !key.isEmpty else { return nil }
            return ChargeFavorite(
                key: key,
                provider: d["provider"] as? String ?? "",
                providerName: d["providerName"] as? String,
                name: d["name"] as? String ?? "",
                areaId: d["areaId"] as? String,
                stationIds: d["stationIds"] as? [String],
                addedAt: d["addedAt"] as? String,
                lastFreePorts: (d["lastFreePorts"] as? NSNumber)?.intValue,
                lastTotalPorts: (d["lastTotalPorts"] as? NSNumber)?.intValue
            )
        }
    }

    public func addFavorite(key: String, provider: String, providerName: String, name: String,
                            areaId: String, stationIds: [String]) async throws -> Bool {
        try await authed {
            let data = try await self.request("POST", "/favorites", body: [
                "key": key, "provider": provider, "providerName": providerName,
                "name": name, "areaId": areaId, "stationIds": stationIds
            ])
            return Self.bool((data as? [String: Any])?["ok"])
        }
    }

    public func removeFavorite(favKey: String) async throws -> Bool {
        try await authed {
            let data = try await self.request("DELETE", "/favorites", query: [("key", favKey)])
            return Self.bool((data as? [String: Any])?["ok"])
        }
    }

    public func fetchNotifySubscriptions() async throws -> [NotifySub] {
        try await authed {
            let data = try await self.request("GET", "/notify/subscriptions")
            return try Self.decodeNotifySubs(data)
        }
    }

    static func decodeNotifySubs(_ data: Any?) throws -> [NotifySub] {
        guard let obj = data as? [String: Any], let arr = obj["items"] as? [Any] else {
            throw ChargeAPIError("提醒订阅数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        return arr.compactMap { el -> NotifySub? in
            guard let d = el as? [String: Any], let key = d["favKey"] as? String, !key.isEmpty else { return nil }
            return NotifySub(
                id: (d["id"] as? NSNumber)?.int64Value ?? 0,
                favKey: key,
                provider: d["provider"] as? String ?? "",
                name: d["name"] as? String ?? "",
                areaId: d["areaId"] as? String,
                kind: d["kind"] as? String ?? "station",
                stationId: d["stationId"] as? String,
                connectorId: d["connectorId"] as? String,
                stationIds: d["stationIds"] as? [String],
                threshold: (d["threshold"] as? NSNumber)?.intValue,
                status: d["status"] as? String ?? "pending",
                delivery: d["delivery"] as? String,
                remaining: (d["remaining"] as? NSNumber)?.intValue,
                lastFree: (d["lastFree"] as? NSNumber)?.intValue,
                createdAt: d["createdAt"] as? String,
                updatedAt: d["updatedAt"] as? String
            )
        }
    }

    /// NOTE: notify POST body uses **capitalised** keys (`Key`/`Provider`/`AreaID`/`StationID`/`ConnectorID`/`StationIDs`/`Threshold`)
    /// because the Go handler decodes a Go struct with default field names. Do not lowercase these.
    public func addNotifySub(key: String, provider: String, name: String, areaId: String,
                             kind: String = "station", stationId: String? = nil,
                             connectorId: String? = nil, stationIds: [String] = [],
                             threshold: Int = 1) async throws -> NotifySub? {
        try await authed {
            let data = try await self.request("POST", "/notify/subscriptions", body: [
                "Key": key, "Provider": provider, "Name": name, "AreaID": areaId,
                "Kind": kind, "StationID": stationId ?? "", "ConnectorID": connectorId ?? "",
                "StationIDs": stationIds, "Threshold": threshold
            ])
            guard let item = (data as? [String: Any])?["item"] as? [String: Any] else { return nil }
            return try Self.decodeNotifySubs(["items": [item]]).first
        }
    }

    public func removeNotifySub(favKey: String) async throws -> Bool {
        try await authed {
            let data = try await self.request("DELETE", "/notify/subscriptions", query: [("key", favKey)])
            return Self.bool((data as? [String: Any])?["ok"])
        }
    }

    public func fetchPendingEvents() async throws -> [ChargeEvent] {
        try await authed {
            let data = try await self.request("GET", "/notify/pending")
            return try Self.decodeEvents(data)
        }
    }

    static func decodeEvents(_ data: Any?) throws -> [ChargeEvent] {
        guard let obj = data as? [String: Any], let arr = obj["items"] as? [Any] else {
            throw ChargeAPIError("待处理提醒数据格式异常，请稍后重试", status: 502, code: "INVALID_RESPONSE")
        }
        return arr.compactMap { el -> ChargeEvent? in
            guard let d = el as? [String: Any], let id = (d["id"] as? NSNumber)?.int64Value, id > 0 else { return nil }
            return ChargeEvent(
                id: id,
                subId: (d["subId"] as? NSNumber)?.int64Value,
                favKey: d["favKey"] as? String,
                kind: d["kind"] as? String,
                title: d["title"] as? String,
                body: d["body"] as? String,
                stationName: d["stationName"] as? String,
                connectorId: d["connectorId"] as? String,
                freePorts: (d["freePorts"] as? NSNumber)?.intValue,
                createdAt: d["createdAt"] as? String
            )
        }
    }

    public func ackEvents(_ ids: [Int64]) async throws {
        let clean = Array(ids.filter { $0 > 0 }.prefix(100))
        if clean.isEmpty { return }
        _ = try await authed {
            _ = try await self.request("POST", "/notify/pending/ack", body: ["ids": clean])
            return ()
        }
    }

    /// `/api/v1/app/config` — public display config (may return `{"enabled":false}`).
    public func fetchAppConfig() async throws -> [String: Any] {
        try await authed {
            let data = try await self.request("GET", "/app/config")
            return (data as? [String: Any]) ?? [:]
        }
    }

    public func fetchChargeContent() async throws -> ChargeContent {
        ChargeContent(try await fetchAppConfig())
    }

    public enum TrackResult: Equatable, Sendable {
        case ok(accepted: Int?)
        case skipped
        case failed
    }

    /// `/api/v1/events` accepts device auth (verified 2026-12-18 with cc_dev_ token? — not verified; keep optional).
    public func trackEvents(payload: [String: Any]) async -> TrackResult {
        do {
            let data = try await authed {
                try await self.request("POST", "/events", body: payload)
            }
            let obj = data as? [String: Any]
            if Self.bool(obj?["skipped"]) { return .skipped }
            if Self.bool(obj?["ok"]) { return .ok(accepted: (obj?["accepted"] as? NSNumber)?.intValue) }
            return .failed
        } catch {
            return .failed
        }
    }
}
