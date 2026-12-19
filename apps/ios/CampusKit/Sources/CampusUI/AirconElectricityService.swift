import SwiftUI
import CampusCore

@MainActor
enum AirconElectricityService {
    static let project = URL(string: "https://h5cloud.17wanxiao.com:18443/CloudPayment/bill/selectPayProject.do")!
        .appending(queryItems: [
            .init(name: "txcode", value: "2"), .init(name: "interurl", value: "substituted_pay"),
            .init(name: "payProId", value: "4620"), .init(name: "amtflag", value: "0"),
            .init(name: "payamt", value: "100"), .init(name: "payproname", value: "用电支出"),
            .init(name: "img", value: "https://payicons.59wanmei.com/cloudpayment/images/project/img-nav_2.png"),
            .init(name: "subPayProId", value: ""), .init(name: "fixamtlist", value: "")
        ])

    static func options(_ query: AirconElectricity.Query, reader: CampusPortalReader) async throws -> [AirconElectricity.Option] {
        let body = try await read(query, reader: reader)
        do { return try AirconElectricity.options(from: body) }
        catch { throw portalError(error) }
    }

    static func reading(_ room: AirconElectricity.Room, reader: CampusPortalReader) async throws -> AirconElectricity.Reading {
        let body = try await read(.reading(room: room.room.id), reader: reader)
        do { return try AirconElectricity.reading(from: body) }
        catch { throw portalError(error) }
    }

    private static func read(_ query: AirconElectricity.Query, reader: CampusPortalReader) async throws -> String {
        guard let path = query.path else { throw CampusPortalError.unexpected }
        try await reader.load(project)
        return try await reader.readSchoolService(String.self, service: .airconElectricity,
                                                  script: script, arguments: ["path": path])
    }

    private static func portalError(_ error: Error) -> CampusPortalError {
        switch error as? AirconElectricity.ResponseError {
        case .authorization: return .signIn
        case .noReading: return .noReading
        default: return .unexpected
        }
    }

    static let script = #"""
    const pack = (data = null, state = "") => JSON.stringify({
      data, login: state === "login", busy: state === "busy", unavailable: state === "network"
    });
    if (location.origin !== "https://h5cloud.17wanxiao.com:18443") return pack();
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin ||
        !["/CloudPayment/user/getRoom.do", "/CloudPayment/user/getRoomState.do"].includes(url.pathname)) return pack();
    try {
      const reply = await fetch(url.href, {
        method:"GET", headers:{Accept:"application/json"}, credentials:"same-origin",
        mode:"same-origin", redirect:"manual", cache:"no-store"
      });
      if (reply.type === "opaqueredirect" || [301,302,303,307,308,401,403].includes(reply.status)) {
        return pack(null,"login");
      }
      if (reply.status === 429) return pack(null,"busy");
      if (!reply.ok) return pack(null,"network");
      const text = (await reply.text()).trim();
      return text && text.length <= 512000 ? pack(text) : pack();
    } catch { return pack(null,"network"); }
    """#
}

@MainActor
final class AirconElectricityController: ObservableObject {
    @Published private(set) var room: AirconElectricity.Room?
    @Published private(set) var reading: AirconElectricity.Reading?
    @Published private(set) var readingUpdatedAt: Date?
    @Published private(set) var cachedReading = false
    @Published private(set) var error: CampusPortalError?
    @Published private(set) var loading = false
    @Published private(set) var authorized: Bool
    @Published private(set) var authorizing = false
    @Published private(set) var authorizationMessage: String?

    private let defaults: UserDefaults
    private var authorizationTask: Task<Void, Never>?
    private var sessionVersion = 0
    private var clearing = false
    private var readingReader: CampusPortalReader?
    private var optionReader: CampusPortalReader?
    private var buildings: [AirconElectricity.Option]?
    private var attemptedRestore = false
    private var retryAfter: Date?
    private static let roomKey = "campus.electricity.airconRoom"
    private static let readingKey = "campus.electricity.airconReading"
    private static let authorizedKey = "campus.electricity.airconAuthorized"
    private static let installationKey = "campus.electricity.airconInstallation"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        authorized = defaults.bool(forKey: Self.authorizedKey)
        if let data = defaults.data(forKey: Self.roomKey),
           let saved = try? JSONDecoder().decode(AirconElectricity.Room.self, from: data), saved.isValid {
            room = saved
            if authorized, let cached = DormMeterSnapshot<AirconElectricity.Room, AirconElectricity.Reading>.read(for: saved, key: Self.readingKey, defaults: defaults) {
                reading = cached.reading
                readingUpdatedAt = cached.fetchedAt
                cachedReading = true
            }
        }
    }

    func setRoom(_ room: AirconElectricity.Room?) {
        if let room, !room.isValid { return }
        #if os(iOS)
        if self.room != room { CampusPowerAlert.reset(.aircon) }
        #endif
        clearReading()
        self.room = room
        if let room, let data = try? JSONEncoder().encode(room) { defaults.set(data, forKey: Self.roomKey) }
        else { defaults.removeObject(forKey: Self.roomKey) }
    }

    func restoreIfNeeded() async {
        guard !attemptedRestore, room != nil else { return }
        attemptedRestore = true
        await refresh()
    }

    func refresh() async {
        guard let room, readingReader == nil else { return }
        guard authorized, !authorizing, !clearing else {
            if !authorizing { error = .signIn }
            return
        }
        let reader = CampusPortalReader(portal: .aircon)
        readingReader = reader
        loading = true
        defer {
            if readingReader === reader {
                readingReader = nil
                loading = false
                if Task.isCancelled { attemptedRestore = false }
            }
        }
        do {
            let value = try await AirconElectricityService.reading(room, reader: reader)
            guard readingReader === reader, !Task.isCancelled else { return }
            reading = value
            error = nil
            let fetchedAt = Date()
            readingUpdatedAt = fetchedAt
            cachedReading = false
            DormMeterSnapshot(room: room, reading: value, fetchedAt: fetchedAt).save(key: Self.readingKey, defaults: defaults)
            CampusDiagnostics.shared.record(.aircon, .succeeded)
            #if os(iOS)
            await CampusPowerAlert.evaluate(.aircon, remaining: value.remaining)
            #endif
        } catch {
            guard readingReader === reader, !Task.isCancelled else { return }
            let issue = (error as? CampusPortalError) ?? .unexpected
            CampusDiagnostics.shared.record(.aircon, portalError: issue)
            if issue == .signIn { invalidateAuthorization() }
            if issue == .noReading {
                reading = nil
                readingUpdatedAt = nil
                cachedReading = false
                defaults.removeObject(forKey: Self.readingKey)
            } else if reading != nil {
                cachedReading = true
            }
            self.error = issue
        }
    }

    func options(_ query: AirconElectricity.Query, reload: Bool = false) async throws -> [AirconElectricity.Option] {
        guard authorized, !authorizing, !clearing else { throw CampusPortalError.signIn }
        if query == .buildings, let buildings, !reload { return buildings }
        optionReader?.cancel()
        let reader = CampusPortalReader(portal: .aircon)
        optionReader = reader
        defer { if optionReader === reader { optionReader = nil } }
        do {
            let result = try await AirconElectricityService.options(query, reader: reader)
            guard optionReader === reader, !Task.isCancelled else { throw CancellationError() }
            if query == .buildings { buildings = result }
            return result
        } catch {
            if optionReader === reader, !Task.isCancelled, (error as? CampusPortalError) == .signIn {
                invalidateAuthorization()
            }
            throw error
        }
    }

    func authorize(username: String, password: String) async {
        guard !authorizing, !clearing else { return }
        let account = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty, !password.isEmpty else { return }
        if let retryAfter, retryAfter > .now {
            let seconds = Int(retryAfter.timeIntervalSinceNow.rounded(.up))
            authorizationMessage = "学校认证暂缓，请约 \(max(1, seconds)) 秒后再试。"
            return
        }
        sessionVersion += 1
        let version = sessionVersion
        readingReader?.cancel()
        optionReader?.cancel()
        clearReading()
        authorizing = true
        authorizationMessage = nil
        let task = Task { await connect(username: account, password: password, version: version) }
        authorizationTask = task
        await withTaskCancellationHandler {
            await task.value
        } onCancel: { task.cancel() }
        if sessionVersion == version {
            authorizationTask = nil
            authorizing = false
            if authorized { await restoreIfNeeded() }
        }
    }

    func signOut() async {
        guard !clearing else { return }
        clearing = true
        sessionVersion += 1
        authorizationTask?.cancel()
        let previous = authorizationTask
        authorizationTask = nil
        invalidateAuthorization()
        authorizationMessage = nil
        await previous?.value
        await CampusPortal.aircon.clearSession()
        authorizing = false
        clearing = false
    }

    private func connect(username: String, password: String, version: Int) async {
        do {
            let installation = defaults.string(forKey: Self.installationKey) ??
                UUID().uuidString.replacingOccurrences(of: "-", with: "")
            defaults.set(installation, forKey: Self.installationKey)
            let credential = try await AirconSchoolAuthorization.authorize(username: username, password: password,
                                                                            installationID: installation)
            try Task.checkCancellation()
            guard version == sessionVersion else { return }
            invalidateAuthorization()
            await CampusPortal.aircon.clearSession()
            try Task.checkCancellation()

            let reader = CampusPortalReader(portal: .aircon)
            try await reader.authorizeAircon(idToken: credential)
            let initial = try await AirconElectricityService.options(.buildings, reader: reader)
            guard version == sessionVersion, !Task.isCancelled else { return }
            buildings = initial
            authorized = true
            error = nil
            retryAfter = nil
            defaults.set(true, forKey: Self.authorizedKey)
        } catch {
            guard version == sessionVersion, !Task.isCancelled else { return }
            let issue = error as? AirconAuthorizationError
            if issue == .busy { retryAfter = .now.addingTimeInterval(300) }
            else if issue == .rejected { retryAfter = .now.addingTimeInterval(60) }
            authorizationMessage = issue?.errorDescription ??
                (error as? CampusPortalError).map {
                    $0 == .signIn ? "空调平台未接受本次授权，请重试或打开「我i科大」。" : $0.localizedDescription
                } ?? "暂时无法完成空调电授权，请检查网络后重试。"
        }
    }

    func clearReading() {
        readingReader?.cancel()
        readingReader = nil
        loading = false
        reading = nil
        readingUpdatedAt = nil
        cachedReading = false
        defaults.removeObject(forKey: Self.readingKey)
        error = nil
        attemptedRestore = false
    }

    private func invalidateAuthorization() {
        optionReader?.cancel()
        optionReader = nil
        buildings = nil
        authorized = false
        defaults.removeObject(forKey: Self.authorizedKey)
        clearReading()
        if room != nil { error = .signIn }
    }
}
