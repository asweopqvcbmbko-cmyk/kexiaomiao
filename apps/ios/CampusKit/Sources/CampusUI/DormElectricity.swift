import SwiftUI
import CampusDesign
import CampusCore

struct DormElectricityOption: Codable, Equatable, Identifiable {
    let id: String
    let name: String
}

struct DormElectricityRoom: Codable, Equatable {
    let area: DormElectricityOption
    let building: DormElectricityOption
    let room: DormElectricityOption

    var name: String { "\(area.name) \(building.name) \(room.name)" }
}

struct DormElectricityReading: Codable {
    let remaining: Double
    let used: Double?
    let name: String?

    var low: Bool { remaining <= 30 }
}

struct DormMeterSnapshot<Room: Codable & Equatable, Reading: Codable>: Codable {
    let room: Room
    let reading: Reading
    let fetchedAt: Date

    static func read(for room: Room, key: String, defaults: UserDefaults) -> Self? {
        guard let data = defaults.data(forKey: key), let snapshot = try? JSONDecoder().decode(Self.self, from: data),
              snapshot.room == room else { return nil }
        return snapshot
    }

    func save(key: String, defaults: UserDefaults) {
        if let data = try? JSONEncoder().encode(self) { defaults.set(data, forKey: key) }
    }
}

@MainActor
final class DormElectricityController: ObservableObject {
    @Published private(set) var room: DormElectricityRoom?
    @Published private(set) var reading: DormElectricityReading?
    @Published private(set) var readingUpdatedAt: Date?
    @Published private(set) var cachedReading = false
    @Published private(set) var error: CampusPortalError?
    @Published private(set) var loading = false

    private let defaults: UserDefaults
    private var reader: CampusPortalReader?
    private var attemptedRestore = false
    private static let key = "campus.electricity.lightingRoom"
    private static let readingKey = "campus.electricity.lightingReading"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: Self.key) {
            room = try? JSONDecoder().decode(DormElectricityRoom.self, from: data)
        }
        if let room, let cached = DormMeterSnapshot<DormElectricityRoom, DormElectricityReading>.read(for: room, key: Self.readingKey, defaults: defaults) {
            reading = cached.reading
            readingUpdatedAt = cached.fetchedAt
            cachedReading = true
        }
    }

    func setRoom(_ room: DormElectricityRoom?) {
        #if os(iOS)
        if self.room != room { CampusPowerAlert.reset(.lighting) }
        #endif
        clearReading()
        self.room = room
        defaults.set(room.flatMap { try? JSONEncoder().encode($0) }, forKey: Self.key)
    }

    func clearReading() {
        reader?.cancel()
        reader = nil
        reading = nil
        readingUpdatedAt = nil
        cachedReading = false
        defaults.removeObject(forKey: Self.readingKey)
        error = nil
        loading = false
        attemptedRestore = false
        #if os(iOS)
        CampusWidgetData.write(nil as CampusWidgetData.Electricity?, as: .electricity)
        #endif
    }

    func restoreIfNeeded() async {
        guard !attemptedRestore, room != nil else { return }
        attemptedRestore = true
        await refresh()
    }

    func refresh() async {
        guard let room, reader == nil else { return }
        let active = CampusPortalReader(portal: .education)
        reader = active
        loading = true
        defer {
            if reader === active {
                reader = nil
                loading = false
                if Task.isCancelled { attemptedRestore = false }
            }
        }
        do {
            let result = try await DormElectricityService.read(DormElectricityReading.self, reader: active,
                                                                kind: "reading", area: room.area.id,
                                                                building: room.building.id, room: room.room.id)
            guard reader === active, !Task.isCancelled else { return }
            reading = result
            error = nil
            let fetchedAt = Date()
            readingUpdatedAt = fetchedAt
            cachedReading = false
            DormMeterSnapshot(room: room, reading: result, fetchedAt: fetchedAt).save(key: Self.readingKey, defaults: defaults)
            #if os(iOS)
            CampusWidgetData.write(CampusWidgetData.Electricity(remaining: result.remaining), as: .electricity)
            await CampusPowerAlert.evaluate(.lighting, remaining: result.remaining)
            #endif
        } catch {
            guard reader === active, !Task.isCancelled else { return }
            self.error = (error as? CampusPortalError) ?? .unexpected
            if self.error == .signIn || self.error == .noReading {
                reading = nil
                readingUpdatedAt = nil
                cachedReading = false
                defaults.removeObject(forKey: Self.readingKey)
                #if os(iOS)
                CampusWidgetData.write(nil as CampusWidgetData.Electricity?, as: .electricity)
                #endif
            } else if reading != nil {
                cachedReading = true
            }
        }
    }
}

@MainActor
enum DormElectricityService {
    private static let paymentCallback = "https://cwpay.haust.edu.cn/xysf/CasLogin.aspx"
    static let authorizationURL = URL(string: "https://cas.haust.edu.cn/cas/login")!.appending(queryItems: [
        .init(name: "service", value: paymentCallback)
    ])
    static var signIn: CampusPortalDestination {
        CampusPortalDestination(portal: .education, url: authorizationURL,
                                title: "授权统一支付平台", returnService: .dormElectricity)
    }

    static func options(area: String?, building: String?, using reader: CampusPortalReader) async throws -> [DormElectricityOption] {
        try await read([DormElectricityOption].self, reader: reader,
                       kind: building != nil ? "room" : area != nil ? "build" : "area",
                       area: area ?? "-1", building: building ?? "-1", room: "-1")
    }

    static func read<T: Decodable>(_ type: T.Type, reader: CampusPortalReader, kind: String,
                                    area: String, building: String, room: String) async throws -> T {
        func request() async throws -> T {
            if !reader.isAtService(.dormElectricity, exactPath: true) {
                try await reader.load(AcademicController.electricityWebsite)
            }
            return try await reader.readSchoolService(type, service: .dormElectricity, script: script, arguments: [
                "kind": kind, "areaID": area, "buildingID": building, "roomID": room
            ])
        }
        do {
            return try await request()
        } catch CampusPortalError.signIn {
            try await reader.authorizeDormElectricity()
            return try await request()
        }
    }

    // Fetch within the official WebKit session. Only meter options and readings cross into Swift.
    static let script = #"""
    const box = (data = null, state = "") => JSON.stringify({
      data, login: state === "login", busy: state === "busy",
      unavailable: state === "network", noReading: state === "noReading"
    });
    const field = value => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
    const isID = value => /^[a-z0-9._-]{1,100}$/i.test(value);
    const decode = text => {
      if (typeof text !== "string") return text;
      try { return JSON.parse(text); } catch { return null; }
    };
    const authError = model => field(model?.RetCode) === "N" || field(model?.code) === "2000";
    const quantity = value => {
      const clean = field(value).replace(/度|kwh|千瓦时/gi, "").trim();
      if (!/^-?\d+(?:\.\d+)?$/.test(clean)) return null;
      const number = Number(clean);
      return Number.isFinite(number) ? number : null;
    };
    if (location.origin !== "https://cwpay.haust.edu.cn" ||
        !["area", "build", "room", "reading"].includes(kind) ||
        ![areaID, buildingID, roomID].every(isID)) return box();
    let token = "";
    const post = async (path, payload) => {
      let response;
      try {
        const headers = {
          "Content-Type": "application/json; charset=UTF-8",
          Accept: "application/json, text/plain, */*",
          "X-Requested-With": "XMLHttpRequest"
        };
        if (token) headers["x-csrfToken"] = token;
        response = await fetch(path, {
          method: "POST", headers, credentials: "same-origin", mode: "same-origin",
          redirect: "manual", cache: "no-store", body: JSON.stringify(payload)
        });
      } catch { return { state: "network" }; }
      if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400) ||
          response.status === 401 || response.status === 403) return { state: "login" };
      if (response.status === 429) return { state: "busy" };
      if (response.status === 0 || response.status >= 500) return { state: "network" };
      if (!response.ok) return {};
      let text;
      try { text = (await response.text()).trim(); } catch { return { state: "network" }; }
      const raw = decode(text);
      const value = raw && typeof raw === "object" && "d" in raw ? decode(raw.d) : raw;
      if (authError(value) ||
          (text.startsWith("<") && /login\.aspx|统一身份认证|Object moved|window\.location\.href/i.test(text))) {
        return { state: "login" };
      }
      return { value, text };
    };
    const csrf = await post("/xysf/api/Token/Csrf", {});
    if (csrf.state) return box(null, csrf.state);
    token = (typeof csrf.value === "string" ? csrf.value :
      field(csrf.value?.token ?? csrf.value?.csrfToken ?? csrf.value?.Content) ||
      (csrf.text ?? "").replace(/^"+|"+$/g, "")).trim();
    if (!token || token.length >= 256 || /[<>{}\r\n]/.test(token)) return box();
    const option = {
      areaid: areaID, buildid: buildingID, roomid: roomID,
      IsLxr: false, IsDefault: false, IsFirst: false
    };
    if (kind !== "reading") {
      const response = await post("/xysf/api/user/ElecRoom/GetOption", { key: kind, option });
      if (response.state) return box(null, response.state);
      const model = response.value;
      if (model?.IsSuccess !== true || !Array.isArray(model.Content)) return box();
      const options = new Map();
      for (const entry of model.Content) {
        const id = field(entry?.value ?? entry?.id);
        const name = field(entry?.label ?? entry?.name);
        if (id !== "-1" && isID(id) && name && name !== "请选择" && !options.has(id)) {
          options.set(id, { id, name });
        }
      }
      return box([...options.values()]);
    }
    if ([areaID, buildingID, roomID].includes("-1")) return box();
    const response = await post("/xysf/aAppPage/index.aspx/GetRechargeInfo", {
      rybh: JSON.stringify(option), category: "ElecRoom"
    });
    if (response.state) return box(null, response.state);
    const model = response.value;
    if (field(model?.RetCode) !== "T") return box();
    const meter = model.Content?.CzThirdInfo;
    const remaining = quantity(meter?.DepName);
    if (model.Content?.Succ === false || remaining === null) return box(null, "noReading");
    return box({ remaining, used: quantity(meter?.State), name: field(meter?.Czxm) || null });
    """#
}
