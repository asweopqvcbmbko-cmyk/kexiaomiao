import SwiftUI
import CampusDesign
import CampusCore

@MainActor
private final class ClassroomController: ObservableObject {
    struct Week: Codable, Identifiable, Hashable, Sendable {
        let id: String
        let start: String
        let end: String
    }

    struct Options: Codable, Sendable {
        let campuses: [String]
        let campus: String
        let buildings: [String]
        let weeks: [Week]
    }

    struct Room: Codable, Identifiable, Hashable, Sendable {
        let name: String
        let building: String
        let type: String
        let seats: String
        let freeSlots: [Int]
        let id: String

        var floor: Int {
            if name.range(of: #"(?i)B\d{2,3}|地下"#, options: .regularExpression) != nil { return 0 }
            guard let range = name.range(of: #"(?<!\d)\d{3,4}(?=\D*$)"#, options: .regularExpression),
                  let floor = Int(name[range].dropLast(2)), (1...20).contains(floor) else { return 99 }
            return floor
        }

        func freeRun(anchor: Int) -> (count: Int, text: String) {
            if freeSlots.count == 5 { return (5, "全天空") }
            guard let pivot = freeSlots.first(where: { $0 >= anchor }) ?? freeSlots.first else { return (0, "已满") }
            var start = pivot
            var end = pivot
            while freeSlots.contains(start - 1) { start -= 1 }
            while freeSlots.contains(end + 1) { end += 1 }
            let count = end - start + 1
            return (count, "\(count > 1 ? "连空至" : "空至") \(ClassroomController.slots[end].end)")
        }
    }

    nonisolated static let slots = [
        (label: "1–2", start: "08:00", end: "09:40"),
        (label: "3–4", start: "10:10", end: "11:50"),
        (label: "5–6", start: "14:00", end: "15:40"),
        (label: "7–8", start: "16:00", end: "17:40"),
        (label: "9–10", start: "19:00", end: "20:40")
    ]

    @Published private(set) var options: Options?
    @Published private(set) var rooms: [Room]?
    @Published private(set) var message: String?
    @Published private(set) var needsSignIn = false
    @Published private(set) var loading = false
    @Published private(set) var cachedRoomsAt: Date?
    private var reader: CampusPortalReader?
    private var activeLoad: CampusPortalReader?
    private var request: UUID?
    private var dayKey: DayKey?
    private static let cache = CacheStore.shared
    private static let cacheKey = "classroom-availability-v1"
    private static let metadataTTL: TimeInterval = 12 * 3600
    private static let roomsTTL: TimeInterval = 15 * 60
    private static var cacheRevision = UUID()

    static func clearCachedData() async -> Bool {
        cacheRevision = UUID()
        return await cache.remove(keys: [cacheKey])
    }

    private struct DayKey: Codable, Equatable, Sendable {
        let campus: String
        let building: String
        let week: Week
        let weekday: Int
    }

    private struct Snapshot: Codable {
        struct Metadata: Codable {
            let options: Options
            let fetchedAt: Date
        }

        struct Day: Codable {
            let key: DayKey
            let rooms: [Room]
            let fetchedAt: Date
        }

        var metadata: [Metadata] = []
        var days: [Day] = []
    }

    private weak var academic: AcademicController?

    init(academic: AcademicController?) { self.academic = academic }

    private static let origin = "https://idle-classroom.haust.edu.cn"
    static var authorization: URL {
        URL(string: origin + "/cas/login")!
            .appending(queryItems: [.init(name: "redirect_uri", value: AcademicController.roomsWebsite.absoluteString)])
    }

    func restoreOptions(for campus: String) async -> Bool {
        let revision = Self.cacheRevision
        let snapshot = await Self.cache.load(Self.cacheKey, as: Snapshot.self)
        guard !Task.isCancelled, revision == Self.cacheRevision else { return false }
        let exact = snapshot?.metadata.first { $0.options.campus == campus }
        let equivalent = snapshot?.metadata.first { Self.campusKey($0.options.campus) == Self.campusKey(campus) }
        guard let saved = exact ?? equivalent,
              Date().timeIntervalSince(saved.fetchedAt) < 7 * 24 * 3600 else {
            if options?.campus != campus { options = nil }
            return false
        }
        options = saved.options
        return Date().timeIntervalSince(saved.fetchedAt) < Self.metadataTTL
    }

    private static func campusKey(_ name: String) -> String {
        name.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"\s+|校区$"#, with: "", options: .regularExpression)
    }

    func load(campus: String) async {
        let revision = Self.cacheRevision
        let current = begin(resetRooms: false)
        defer { finish(current) }
        do {
            let value: Options = try await read(operation: "options", input: ["campus": campus], for: current)
            guard requestIsCurrent(current), revision == Self.cacheRevision else { return }
            options = value
            needsSignIn = false
            if !value.campus.isEmpty {
                let saved = Snapshot.Metadata(options: value, fetchedAt: .now)
                await Self.cache.update(Self.cacheKey, defaultValue: Snapshot()) { snapshot in
                    snapshot.metadata.removeAll { $0.options.campus == value.campus }
                    snapshot.metadata.insert(saved, at: 0)
                    snapshot.metadata = Array(snapshot.metadata.prefix(6))
                }
            }
        } catch { handle(error, for: current) }
    }

    func query(campus: String, building: String, week: Week, weekday: Int,
               force: Bool, cacheOnly: Bool) async {
        guard !campus.isEmpty, !building.isEmpty, (1...7).contains(weekday) else { return }
        let key = DayKey(campus: campus, building: building, week: week, weekday: weekday)
        let revision = Self.cacheRevision
        let current = begin(resetRooms: key != dayKey, clearMessage: !cacheOnly)
        defer { finish(current) }
        let snapshot = await Self.cache.load(Self.cacheKey, as: Snapshot.self)
        guard requestIsCurrent(current), revision == Self.cacheRevision else { return }
        if let saved = snapshot?.days.first(where: { $0.key == key }),
           Date().timeIntervalSince(saved.fetchedAt) < 24 * 3600 {
            rooms = saved.rooms
            dayKey = key
            cachedRoomsAt = saved.fetchedAt
            if !force, Date().timeIntervalSince(saved.fetchedAt) < Self.roomsTTL { return }
        }
        guard !cacheOnly, !needsSignIn else { return }
        do {
            let input = ["campus": campus, "building": building, "weekOfSemester": week.id,
                         "weekday": String(weekday),
                         "startDateOfWeek": week.start, "endDateOfWeek": week.end]
            let results: [Room] = try await read(operation: "rooms", input: input, for: current)
            guard requestIsCurrent(current), revision == Self.cacheRevision else { return }
            rooms = results
            dayKey = key
            cachedRoomsAt = nil
            needsSignIn = false
            let saved = Snapshot.Day(key: key, rooms: results, fetchedAt: .now)
            await Self.cache.update(Self.cacheKey, defaultValue: Snapshot()) { snapshot in
                snapshot.days.removeAll { $0.key == key || saved.fetchedAt.timeIntervalSince($0.fetchedAt) >= 24 * 3600 }
                snapshot.days.insert(saved, at: 0)
                snapshot.days = Array(snapshot.days.prefix(20))
            }
        } catch { handle(error, for: current) }
    }

    func clearRooms(preserveMessage: Bool = false) {
        request = nil
        reader?.cancel()
        activeLoad?.cancel()
        activeLoad = nil
        rooms = nil
        cachedRoomsAt = nil
        if !preserveMessage { message = nil }
        loading = false
        dayKey = nil
    }

    func resetSession(using returnedReader: CampusPortalReader) {
        clearRooms()
        reader = returnedReader
        options = nil
        needsSignIn = false
    }

    private func begin(resetRooms: Bool, clearMessage: Bool = true) -> UUID {
        reader?.cancel()
        activeLoad?.cancel()
        activeLoad = nil
        let current = UUID()
        request = current
        loading = true
        if clearMessage { message = nil }
        if resetRooms {
            rooms = nil
            dayKey = nil
            cachedRoomsAt = nil
        }
        return current
    }

    private func finish(_ current: UUID) {
        guard request == current else { return }
        loading = false
    }

    private func handle(_ error: Error, for current: UUID) {
        guard request == current, !Task.isCancelled else { return }
        if (error as? CampusPortalError) == .signIn {
            needsSignIn = true
            if academic?.classroomReader === reader { academic?.classroomReader = nil }
            reader = nil
        }
        switch error as? CampusPortalError {
        case .network: message = "暂时无法连接学校的空闲教室服务，请刷新重试。"
        case .busy: message = "学校的空闲教室服务暂时限制访问，请稍后重试。"
        case .signIn: message = nil
        default: message = "暂时无法读取空闲教室数据，可以打开学校查询网页。"
        }
    }

    private func read<Value: Decodable>(operation: String, input: [String: String], for current: UUID) async throws -> Value {
        func query(using reader: CampusPortalReader, token: String) async throws -> Value {
            let value = try await reader.readSchoolService(Value.self, service: .classrooms, script: Self.script, arguments: [
                "origin": Self.origin, "token": token, "operation": operation, "input": input
            ])
            guard requestIsCurrent(current) else { throw CancellationError() }
            academic?.classroomReader = reader
            return value
        }

        let ready = try await activeReader(for: current)
        let token = try await ready.waitForClassroomToken(script: Self.tokenScript, rejecting: nil)
        guard requestIsCurrent(current) else { throw CancellationError() }
        do {
            return try await query(using: ready, token: token)
        } catch CampusPortalError.signIn {
            guard requestIsCurrent(current) else { throw CancellationError() }
            if academic?.classroomReader === ready { academic?.classroomReader = nil }
            reader = nil
            let renewed = try await activeReader(for: current, authorize: true)
            let replacement = try await renewed.waitForClassroomToken(script: Self.tokenScript, rejecting: token)
            guard requestIsCurrent(current) else { throw CancellationError() }
            return try await query(using: renewed, token: replacement)
        }
    }

    private func requestIsCurrent(_ current: UUID) -> Bool { request == current && !Task.isCancelled }

    private func activeReader(for current: UUID, authorize: Bool = false) async throws -> CampusPortalReader {
        if !authorize, let ready = reader ?? academic?.classroomReader, ready.isAtService(.classrooms) {
            reader = ready
            return ready
        }
        let reader = CampusPortalReader(portal: .education)
        activeLoad = reader
        defer { if activeLoad === reader { activeLoad = nil } }
        try await reader.openClassrooms(authorize ? Self.authorization : AcademicController.roomsWebsite)
        guard requestIsCurrent(current) else { throw CancellationError() }
        self.reader = reader
        return reader
    }

    private static let tokenScript = #"""
    (() => {
        if (location.origin !== "https://idle-classroom.haust.edu.cn" ||
            !/^\/h5(?:\/|$)/.test(location.pathname)) return [];
        const names = ["X-Id-Token", "userToken"];
        const query = new URLSearchParams(location.search);
        const hash = new URLSearchParams(location.hash.split("?")[1] || "");
        const candidates = [query.get("token"), query.get("idToken"), hash.get("token"), hash.get("idToken")];
        const read = value => {
            for (let level = 0; level < 5; level++) {
                if (typeof value === "string") {
                    try { value = JSON.parse(value); } catch { return value; }
                } else {
                    value = value?.data ?? value?.token;
                }
            }
            return typeof value === "string" ? value : "";
        };
        try {
            for (const field of document.cookie.split(";")) {
                const [name, ...parts] = field.trim().split("=");
                if (!names.includes(name)) continue;
                try { candidates.push(decodeURIComponent(parts.join("="))); } catch {}
            }
        } catch {}
        try {
            for (const key of [...names, "vuex", "uni-vuex"]) {
                candidates.push(read(localStorage.getItem(key)));
            }
        } catch {}
        return [...new Set(candidates.filter(token =>
            typeof token === "string" && /^[!-~]{1,12288}$/.test(token)
        ))];
    })()
    """#

    private static let script = #"""
    const pack = (data = null, flags = {}) => JSON.stringify({
        data, login: false, busy: false, unavailable: false, ...flags
    });
    if (location.origin !== origin || !/^\/h5(?:\/|$)/.test(location.pathname)) {
        return pack(null, {login:true});
    }

    const get = async path => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(path, {
                headers: {"X-Id-Token": token, "Accept": "application/json"},
                signal: controller.signal, credentials: "same-origin", redirect: "manual"
            });
            if (response.type === "opaqueredirect" || response.status === 401 || response.status === 403) throw "login";
            if (response.status === 429) throw "busy";
            if (!response.ok) throw "network";
            const body = await response.json();
            if (body && typeof body === "object" && "code" in body) {
                const code = Number(body.code);
                const message = String(body.msg || body.message || "");
                if (code === 401 || code === 403 ||
                    (code !== 0 && code !== 200 && /token|登录|认证|失效|unauthorized/i.test(message))) throw "login";
                if (code === 429) throw "busy";
                if (code !== 0 && code !== 200) throw "unexpected";
                return body.data;
            }
            return body;
        } catch (error) {
            if (typeof error === "string") throw error;
            if (error instanceof SyntaxError) throw "unexpected";
            throw "network";
        } finally {
            clearTimeout(timer);
        }
    };
    const formatDate = value => {
        const input = String(value ?? "").trim();
        const exact = /^(\d{4}-\d{2}-\d{2})/.exec(input);
        if (exact) return exact[1];
        if (!/^\d{10,13}$/.test(input)) return "";
        const date = new Date(Number(input) * (input.length === 10 ? 1000 : 1));
        return new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Shanghai", year:"numeric", month:"2-digit", day:"2-digit"}).format(date);
    };
    const labels = raw => {
        if (!Array.isArray(raw)) throw "unexpected";
        return [...new Set(raw.map(x => String(x ?? "").trim()).filter(Boolean))];
    };
    try {
        if (operation === "options") {
            const campuses = labels(await get("/api/idleclassroom/campus"));
            const campusKey = name => name.normalize("NFKC").replace(/\s+|校区$/g, "");
            const campus = campuses.includes(input.campus) ? input.campus :
                campuses.find(name => campusKey(name) === campusKey(input.campus)) ||
                campuses.find(x => x.includes("开元")) || campuses[0] || "";
            if (!campus) return pack({campuses, campus, buildings:[], weeks:[]});
            const suffix = encodeURIComponent(campus);
            const [rawBuildings, rawWeeks] = await Promise.all([
                get("/api/idleclassroom/building/" + suffix), get("/api/idleclassroom/week/" + suffix)
            ]);
            const rank = name => [/公教/, /工科/, /文科/, /图书馆/, /农医|农学|医学/]
                .findIndex(pattern => pattern.test(name));
            const order = name => rank(name) === -1 ? 5 : rank(name);
            const buildings = labels(rawBuildings).sort((a,b) =>
                order(a) - order(b) || a.localeCompare(b, "zh-CN", {numeric:true}));
            if (!Array.isArray(rawWeeks)) throw "unexpected";
            const weeks = rawWeeks.map(row => ({id:String(row.weekOfSemester ?? ""),start:formatDate(row.startDay),
                end:formatDate(row.endDay)})).filter(row => row.id && row.start && row.end);
            return pack({campuses, campus, buildings, weeks});
        }
        if (operation !== "rooms") return pack();
        const day = await Promise.all(Array.from({length:5}, async (_, index) => {
            const data = [];
            let total = 1;
            for (let current = 1; current <= total; current++) {
                const query = new URLSearchParams({...input, current:String(current), size:"200",
                    startUnit:String(index * 2 + 1), endUnit:String(index * 2 + 2),
                    roomType:"-2", classroom:"-2", seatCode:"-2"});
                const page = await get("/api/idleclassroom/detail?" + query);
                if (!Array.isArray(page?.records)) throw "unexpected";
                total = Math.max(1, Number(page.pages) || 1);
                if (!Number.isInteger(total) || total > 30) throw "unexpected";
                data.push(...page.records);
            }
            return data;
        }));
        const rooms = new Map();
        day.forEach((records, index) => {
            for (const record of records) {
                const name = String(record?.classroom ?? "").trim();
                const building = String(record?.building || input.building).trim();
                if (!name) continue;
                const type = String(record?.roomType ?? "").trim();
                const seats = Number(record?.seat) > 0 ? String(record.seat) : "";
                const id = JSON.stringify([building, name, type, seats]);
                const room = rooms.get(id) ?? {id, name, building, freeSlots:[], type, seats};
                if (room.freeSlots.at(-1) !== index) room.freeSlots.push(index);
                rooms.set(id, room);
            }
        });
        return pack([...rooms.values()].sort((a,b) => a.name.localeCompare(b.name, "zh-CN", {numeric:true})));
    } catch (error) {
        return pack(null, {login:error === "login", busy:error === "busy",
            unavailable:error !== "login" && error !== "busy" && error !== "unexpected"});
    }
    """#
}

struct ClassroomDestination: Identifiable {
    let id = UUID()
    let campus: String
    let building: String?

    static func buildingKey(_ name: String) -> String {
        var value = name.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"公共教学楼?"#, with: "公教", options: .regularExpression)
            .replacingOccurrences(of: #"开元|西苑|景华|南院|北院|校区|教学楼|实验楼|楼|号|\s"#,
                                  with: "", options: .regularExpression)
        for (offset, digit) in "一二三四五六七八九".enumerated() {
            value = value.replacingOccurrences(of: String(digit), with: String(offset + 1))
        }
        return value.lowercased()
    }

    static func match(_ name: String, in buildings: [String]) -> String? {
        if buildings.contains(name) { return name }
        let key = buildingKey(name)
        guard !key.isEmpty else { return nil }
        return buildings.first { buildingKey($0) == key }
    }
}

struct ClassroomView: View {
    static func clearCachedData() async -> Bool {
        await ClassroomController.clearCachedData()
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @Environment(\.openURL) private var openURL
    @StateObject private var controller: ClassroomController
    @State private var browser: CampusPortalDestination?
    @State private var classroomReturn: CampusPortalReader?
    @State private var campus: String
    @State private var building = ""
    @State private var dateOffset = 0
    @State private var selectedSlots: Set<Int>
    @State private var onlyLongFree = false
    @State private var pickerOpen = false
    @State private var useInitialBuilding = true
    @State private var mapProblem = false
    @State private var restoringOptions = false

    let destination: ClassroomDestination
    let onLocate: (CampusPlace, String) -> Void

    init(destination: ClassroomDestination, academic: AcademicController?, onLocate: @escaping (CampusPlace, String) -> Void) {
        self.destination = destination
        self.onLocate = onLocate
        _controller = StateObject(wrappedValue: ClassroomController(academic: academic))
        _campus = State(initialValue: destination.campus == "xiyuan" ? "西苑校区" : "开元校区")
        let clock = TimetableEntry.calendar.dateComponents([.hour, .minute], from: .now)
        let minutes = (clock.hour ?? 0) * 60 + (clock.minute ?? 0)
        let next = [570, 700, 930, 1050, 1230].firstIndex { minutes < $0 } ?? 0
        _selectedSlots = State(initialValue: [next])
    }

    private var date: Date {
        TimetableEntry.calendar.date(byAdding: .day, value: dateOffset, to: .now) ?? .now
    }

    private var week: ClassroomController.Week? {
        let date = TimetableEntry.calendar.dateComponents([.year, .month, .day], from: date)
        let today = String(format: "%04d-%02d-%02d", date.year ?? 0, date.month ?? 0, date.day ?? 0)
        // A date outside the official teaching calendar has no valid query parameters.
        return controller.options?.weeks.first { $0.start <= today && today <= $0.end }
    }

    private var anchor: Int { selectedSlots.min() ?? 0 }
    private var weekdayLabel: String {
        ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][TimetableEntry.weekday(at: date) - 1]
    }

    var body: some View {
        ZStack {
            CampusBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let message = controller.message, !controller.needsSignIn { NoticeBanner(message) }
                    filters(controller.options)
                    if let cachedAt = controller.cachedRoomsAt, controller.rooms != nil {
                        NoticeBanner("上次查询 \(cachedAt.formatted(date: .abbreviated, time: .shortened)) · 缓存结果")
                    }
                    if controller.needsSignIn, controller.rooms == nil {
                        EmptyCard(title: "登录后可查询空闲教室", sub: "使用河科大统一身份认证登录。", icon: .grid)
                    } else if controller.loading && controller.rooms == nil {
                        SkeletonBlock(height: 176)
                    } else if let rooms = controller.rooms, week != nil {
                        roomList(rooms)
                    } else if controller.options != nil, week == nil {
                        EmptyCard(title: "该日期没有教学周安排", sub: "可以切换日期查看教室。", icon: .grid)
                    }
                    Button(controller.needsSignIn ? "登录空闲教室服务" : "打开学校查询网页", action: openOfficial)
                        .font(.campus(13.5, .semibold)).foregroundStyle(theme.iris).padding(.vertical, 8)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .refreshable { await reload(force: true) }
            .campusPinnedHeader(top: 16) {
                CampusHeader(title: "空闲教室", sub: week.map { "第 \($0.id) 教学周 · \(weekdayLabel)" } ?? weekdayLabel,
                             onBack: { dismiss() }, onRefresh: {
                    Task { await reload(force: true) }
                }, refreshing: controller.loading)
            }
        }
        .task { await reload() }
        .sheet(item: $browser, onDismiss: {
            guard let reader = classroomReturn else { return }
            classroomReturn = nil
            controller.resetSession(using: reader)
            Task { await reload(force: true) }
        }) { destination in
            CampusPortalSheet(destination: destination, onServiceReturn: { classroomReturn = $0 })
        }
        .alert("暂时无法打开地图", isPresented: $mapProblem) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text("可在地图 App 中搜索教学楼。")
        }
    }

    private func filters(_ options: ClassroomController.Options?) -> some View {
        SurfaceCard(radius: Radius.tile, padding: 12) {
            VStack(alignment: .leading, spacing: 10) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { buildingButton.disabled(options == nil); dayControl }
                    VStack(alignment: .leading, spacing: 8) { buildingButton.disabled(options == nil); dayControl }
                }
                HStack(spacing: 6) {
                    ForEach(ClassroomController.slots.indices, id: \.self) { index in
                        let selected = selectedSlots.contains(index)
                        Button {
                            Haptics.light()
                            if selected {
                                if selectedSlots.count > 1 { selectedSlots.remove(index) }
                            } else {
                                selectedSlots.insert(index)
                            }
                        } label: {
                            Text(ClassroomController.slots[index].label)
                                .font(.campus(12, selected ? .bold : .medium)).monospacedDigit()
                                .frame(maxWidth: .infinity).frame(height: 36)
                                .background(selected ? theme.iris : theme.card, in: Capsule())
                                .overlay(Capsule().strokeBorder(theme.hairline, lineWidth: 1))
                                .foregroundStyle(selected ? .white : theme.slate)
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .accessibilityLabel("第 \(ClassroomController.slots[index].label) 节")
                    }
                }
            }
        }
        .sheet(isPresented: $pickerOpen) {
            NavigationStack {
                List {
                    Section("校区") {
                        ForEach(options?.campuses ?? [], id: \.self) { item in
                            Button {
                                guard item != campus else { return }
                                campus = item
                                building = ""
                                pickerOpen = false
                                Task { await reload() }
                            } label: {
                                pickerRow(item, active: campus == item)
                            }
                        }
                    }
                    Section("教学楼") {
                        ForEach(options?.buildings ?? [], id: \.self) { item in
                            Button {
                                pickerOpen = false
                                guard item != building else { return }
                                building = item
                                Task { await query() }
                            } label: {
                                pickerRow(item, active: building == item)
                            }
                        }
                    }
                }
                .navigationTitle("选择校区和教学楼")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("关闭") { pickerOpen = false } }
                }
            }
        }
    }

    private var buildingButton: some View {
        Button {
            pickerOpen = true
        } label: {
            HStack(spacing: 5) {
                Text(building.isEmpty ? "选择教学楼" : building)
                    .font(.campus(13, .bold)).lineLimit(1)
                Text(campus.replacingOccurrences(of: "校区", with: ""))
                    .font(.campus(10, .semibold)).foregroundStyle(theme.grey)
                Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold))
            }
            .foregroundStyle(theme.ink)
            .padding(.horizontal, 10).padding(.vertical, 8)
            .background(theme.chip, in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(restoringOptions || (controller.loading && building.isEmpty))
        .accessibilityLabel("切换校区和教学楼")
        .accessibilityValue("\(campus) \(building)")
    }

    private var dayControl: some View {
        CampusSegmented(options: [(0, "今天"), (1, "明天"), (2, "后天")],
                        selection: Binding(get: { dateOffset }, set: { offset in
                            guard dateOffset != offset else { return }
                            dateOffset = offset
                            Task { await query() }
                        }), liquid: true)
            .accessibilityElement(children: .contain)
            .accessibilityLabel("日期选择")
            .disabled(restoringOptions)
    }

    private func pickerRow(_ title: String, active: Bool) -> some View {
        HStack {
            Text(title).foregroundStyle(theme.ink)
            Spacer()
            if active { Image(systemName: "checkmark").foregroundStyle(theme.iris) }
        }
    }

    @ViewBuilder private func roomList(_ rooms: [ClassroomController.Room]) -> some View {
        let matches = rooms.filter { room in
            selectedSlots.isSubset(of: room.freeSlots) && (!onlyLongFree || room.freeRun(anchor: anchor).count >= 2)
        }
        let floors = Dictionary(grouping: matches, by: \.floor)
        HStack {
            let slot = ClassroomController.slots[anchor]
            let state = controller.loading ? " · 更新中…" : controller.message == nil ? "" : " · 上次查询"
            Text("共 \(matches.count) 间空闲 · \(selectedSlots.count == 1 ? "\(slot.start)–\(slot.end)" : "已选 \(selectedSlots.count) 大节")\(state)")
                .font(.campus(12, .medium)).foregroundStyle(theme.slate)
            Spacer(minLength: 4)
            Button {
                Haptics.light()
                onlyLongFree.toggle()
            } label: {
                ChipLabel(onlyLongFree ? "✓ 连空 2 节+" : "连空 2 节+", selected: onlyLongFree, tint: theme.iris)
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(onlyLongFree ? .isSelected : [])
        }
        if !rooms.isEmpty {
            Text("全天 1–10 节状态条 · 绿色空闲 · 点教室定位地图")
                .font(.campus(11)).foregroundStyle(theme.grey)
        }
        if matches.isEmpty {
            EmptyCard(title: "所选节次没有符合的空闲教室", sub: "可调整节次、日期或教学楼。", icon: .grid)
        }
        ForEach(floors.keys.sorted(), id: \.self) { floor in
            let rooms = floors[floor] ?? []
            HStack {
                Text(floor == 0 ? "地下层" : floor == 99 ? "其他教室" : "\(floor) 楼")
                    .font(.campus(14, .semibold)).foregroundStyle(theme.grey)
                Spacer()
                Text(rooms.count.formatted()).font(.campus(12, .bold)).foregroundStyle(theme.grey)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(theme.chip, in: Capsule())
            }
            groupedRooms(rooms)
        }
    }

    private func groupedRooms(_ rooms: [ClassroomController.Room]) -> some View {
        SurfaceCard(radius: Radius.picture, padding: 12) {
            LazyVStack(spacing: 8) {
                ForEach(rooms) { room in
                    if room.id != rooms.first?.id { Divider() }
                    Button {
                        locate(room)
                    } label: {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(room.name).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                                let detail = [room.type, room.seats.isEmpty ? "" : room.seats + " 座"].filter { !$0.isEmpty }
                                if !detail.isEmpty {
                                    Text(detail.joined(separator: " · ")).font(.campus(12)).foregroundStyle(theme.grey)
                                }
                            }
                            Spacer(minLength: 0)
                            VStack(alignment: .trailing, spacing: 6) {
                                Text(room.freeRun(anchor: anchor).text)
                                    .font(.campus(11, .bold)).foregroundStyle(theme.statusAvailable)
                                    .padding(.horizontal, 7).padding(.vertical, 4)
                                    .background(theme.statusAvailable.opacity(0.12), in: Capsule())
                                HStack(spacing: 4) {
                                    ForEach(ClassroomController.slots.indices, id: \.self) { index in
                                        let free = room.freeSlots.contains(index)
                                        Capsule().fill(free ? theme.statusAvailable : theme.chip)
                                            .overlay(Capsule().strokeBorder(
                                                selectedSlots.contains(index) ? theme.iris.opacity(0.58) : .clear, lineWidth: 1))
                                            .frame(width: 12, height: 5)
                                    }
                                }
                                .accessibilityLabel("第 \(room.freeSlots.map { ClassroomController.slots[$0].label }.joined(separator: "、")) 节空闲")
                            }
                            CampusIcon(.arrow, size: 12, color: theme.grey)
                        }
                        .frame(minHeight: 49)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func locate(_ room: ClassroomController.Room) {
        Haptics.light()
        let mapCampus = campus.contains("西苑") ? "xiyuan" : "kaiyuan"
        if let match = CampusMapData.classroomBuilding(named: campus + room.building, preferredCampus: mapCampus) ??
                       CampusMapData.classroomBuilding(named: campus + room.name, preferredCampus: mapCampus) {
            onLocate(match.place, match.campus)
        } else {
            CampusDirections.amap.open(name: room.building, campus: mapCampus, coordinate: nil, using: openURL) {
                mapProblem = true
            }
        }
    }

    private func reload(force: Bool = false) async {
        guard !restoringOptions else { return }
        restoringOptions = true
        defer { restoringOptions = false }
        let fresh = await controller.restoreOptions(for: campus)
        guard !Task.isCancelled else { return }
        applyOptions()
        await query(cacheOnly: true)
        if force || !fresh || controller.needsSignIn {
            await controller.load(campus: campus)
            guard !Task.isCancelled else { return }
            applyOptions()
        }
        await query(force: force, cacheOnly: controller.needsSignIn || controller.message != nil)
    }

    private func applyOptions() {
        guard let options = controller.options, !options.campus.isEmpty else { return }
        campus = options.campus
        if useInitialBuilding, let initial = destination.building {
            building = ClassroomDestination.match(initial, in: options.buildings) ?? options.buildings.first ?? ""
        } else if !options.buildings.contains(building) {
            building = options.buildings.first ?? ""
        }
        useInitialBuilding = false
    }

    private func query(force: Bool = false, cacheOnly: Bool = false) async {
        guard let week, !building.isEmpty else {
            controller.clearRooms(preserveMessage: true)
            return
        }
        await controller.query(campus: campus, building: building, week: week, weekday: TimetableEntry.weekday(at: date),
                               force: force, cacheOnly: cacheOnly || controller.needsSignIn)
    }

    private func openOfficial() {
        let page = AcademicController.roomsWebsite
        let start = controller.needsSignIn ? ClassroomController.authorization : page
        browser = CampusPortalDestination(portal: .education, url: start,
                                         title: "空闲教室", returnService: .classrooms)
    }
}
