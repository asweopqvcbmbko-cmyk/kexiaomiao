import SwiftUI
import CoreLocation
import CampusDesign
import CampusCore
#if canImport(UIKit)
import UIKit
#endif

// MARK: - Data controller (shared with Home tile and Profile device section)

@MainActor
public final class ChargeController: ObservableObject {
    @Published public var state = ResourceState<[StationRow]>(loading: true)
    @Published public var devices: [StationItem] = []
    @Published private(set) var stationsUpdatedAt: String?
    @Published private(set) var chargeContent = ChargeContent()
    @Published public var favorites: Set<String>?
    @Published public var subscriptions: [NotifySub]?
    @Published public var notifyDisabled = false
    @Published public var deviceRevoked = false
    @Published public var deviceActivated = false
    @Published public var deviceUserId: Int64?
    @Published public var busyKey: String?
    @Published public var toast: String?
    @Published public var siteDetail: SiteDetail?
    @Published public var siteLoading = false
    @Published public var siteError: String?
    /// Bundled, sanitized sample used for the in-app demo and simulator QA.
    @Published public var demoFixtures = false

    public let backend: ChargeBackend
    private let cache: CacheStore
    private var siteRequest: UUID?
    private var stationCacheRevision = UUID()
    private var fixtureSite: SiteDetail?
    private var refreshingContent = false

    var fixtureStation: StationRow? {
        guard let fixtureSite else { return nil }
        return state.value?.first { $0.rawName == fixtureSite.name && $0.provider == fixtureSite.provider }
    }

    public init(backend: ChargeBackend = ChargeBackend(store: InMemoryCredentialStore()), cache: CacheStore = CacheStore()) {
        self.backend = backend
        self.cache = cache
    }

    // MARK: Totals

    public var totals: (free: Int, total: Int, charging: Int, points: Int, devices: Int) {
        Self.totals(for: state.value ?? [])
    }

    static func totals(for rows: [StationRow]) -> (free: Int, total: Int, charging: Int, points: Int, devices: Int) {
        rows.reduce(into: (free: 0, total: 0, charging: 0, points: 0, devices: 0)) { summary, row in
            summary.free += row.freePorts
            summary.total += row.totalPorts
            summary.charging += row.chargingPorts
            summary.points += 1
            summary.devices += row.deviceCount
        }
    }

    // MARK: Refresh

    public func loadIfNeeded() async {
        if demoFixtures { return }
        if ProcessInfo.processInfo.arguments.contains("-demoFixtures") {
            loadDemoFixtures()
            return
        }
        if state.value == nil { await restoreSnapshot() }
        await refresh(silent: state.value != nil)
    }

    /// Loads the sanitized live sample shipped with CampusCore.
    public func loadDemoFixtures() {
        guard let data = DemoFixtures.stationsData(),
              let obj = try? JSONSerialization.jsonObject(with: data, options: []),
              let list = try? ChargeBackend.decodeStationList(obj) else { return }
        let rows: [StationRow] = ChargeRules.groupByStation(list.items)
        devices = list.items
        stationsUpdatedAt = list.cachedAt
        state = ResourceState(value: rows, loading: false, error: nil, stale: false,
                              emptyReason: rows.isEmpty ? .noData : nil, ageSec: list.ageSec)
        favorites = Set(rows.prefix(2).map { $0.key })
        subscriptions = []
        deviceActivated = true
        deviceRevoked = false
        demoFixtures = true
        if let siteData = DemoFixtures.siteData(),
           let siteObj = try? JSONSerialization.jsonObject(with: siteData, options: []),
           let site = try? ChargeBackend.decodeSiteDetail(siteObj, fallbackName: "", fallbackProvider: "") {
            fixtureSite = site
        }
    }

    func exitDemo() async {
        guard demoFixtures, !ProcessInfo.processInfo.arguments.contains("-demoFixtures") else { return }
        demoFixtures = false
        state = ResourceState(loading: true)
        devices = []
        stationsUpdatedAt = nil
        favorites = nil
        subscriptions = nil
        deviceActivated = false
        fixtureSite = nil
        clearSite()
        await loadIfNeeded()
    }

    private func restoreSnapshot() async {
        let revision = stationCacheRevision
        if let snap: StationList = await cache.load("stations", as: StationList.self), revision == stationCacheRevision {
            let rows = ChargeRules.groupByStation(snap.items)
            devices = snap.items
            stationsUpdatedAt = snap.cachedAt
            state = ResourceState(value: rows,
                                  loading: true,
                                  error: nil,
                                  stale: true,
                                  emptyReason: rows.isEmpty ? .noData : nil,
                                  ageSec: snap.ageSec)
        }
    }

    public func refresh(silent: Bool = false) async {
        if demoFixtures { return }
        let revision = stationCacheRevision
        if !silent { state.loading = true }
        do {
            let list = try await backend.fetchStations(slim: false)
            guard revision == stationCacheRevision else { return }
            let rows = ChargeRules.groupByStation(list.items)
            if rows.isEmpty {
                throw ChargeAPIError("充电后端没有返回任何站点（接口可能变更或采集器离线）", status: 502, code: "EMPTY_RESPONSE")
            }
            devices = list.items
            stationsUpdatedAt = list.cachedAt ?? ISO8601DateFormatter().string(from: .now)
            state = ResourceState(value: rows, loading: false, error: nil, stale: list.stale,
                                  emptyReason: nil, ageSec: list.ageSec)
            deviceRevoked = false
            CampusDiagnostics.shared.record(.charges, .succeeded)
            await cache.save("stations", value: list)
            await syncActions()
        } catch let e as ChargeAPIError {
            guard revision == stationCacheRevision else { return }
            let kind = e.kind
            CampusDiagnostics.shared.record(.charges, Self.diagnosticOutcome(e))
            deviceRevoked = e.code == "DEVICE_REVOKED"
            if let existing = state.value, !existing.isEmpty {
                // stale overlay — never wipe cached rows (CONTRACT §5.1)
                state = ResourceState(value: existing, loading: false, error: kind, stale: true,
                                      emptyReason: nil, ageSec: state.ageSec)
            } else {
                state = ResourceState(value: nil, loading: false, error: kind, stale: false,
                                      emptyReason: nil, ageSec: nil)
            }
        } catch {
            guard revision == stationCacheRevision else { return }
            if !Task.isCancelled { CampusDiagnostics.shared.record(.charges, .network) }
            let kind = ErrorKind.network
            if let existing = state.value, !existing.isEmpty {
                state = ResourceState(value: existing, loading: false, error: kind, stale: true,
                                      emptyReason: nil, ageSec: state.ageSec)
            } else {
                state = ResourceState(value: nil, loading: false, error: kind, stale: false)
            }
        }
    }

    func refreshContent() async {
        guard !demoFixtures, !ProcessInfo.processInfo.arguments.contains("-demoFixtures"), !refreshingContent else { return }
        refreshingContent = true
        defer { refreshingContent = false }
        let revision = stationCacheRevision
        if let content = try? await backend.fetchChargeContent(),
           !Task.isCancelled, revision == stationCacheRevision, !demoFixtures {
            chargeContent = content
        }
    }

    public func syncActions() async {
        if demoFixtures { return }
        async let favResult = try? backend.fetchFavorites()
        async let subResult = try? backend.fetchNotifySubscriptions()
        let (favs, subs) = await (favResult, subResult)
        if let favs { favorites = Set(favs.map(\.key)) }
        if let subs { subscriptions = subs; notifyDisabled = false }

        let st = await backend.deviceState()
        deviceActivated = st.activated
        deviceRevoked = st.revoked
        deviceUserId = st.userId
    }

    /// Re-reads only device state (no network mutation) — used after launch races.
    public func refreshDeviceState() async {
        if demoFixtures { return }
        let st = await backend.deviceState()
        deviceActivated = st.activated
        deviceRevoked = st.revoked
        deviceUserId = st.userId
    }

    public func fetchSite(name: String, provider: String) async {
        if demoFixtures {
            clearSite()
            if let fixtureSite, fixtureSite.name == name, fixtureSite.provider == provider {
                siteDetail = fixtureSite
            } else {
                siteError = "演示数据没有包含该站点的插口明细。"
            }
            return
        }
        let request = UUID()
        siteRequest = request
        siteLoading = true
        siteError = nil
        defer {
            if siteRequest == request { siteLoading = false }
        }
        do {
            let detail = try await backend.fetchSiteDetail(name: name, provider: provider)
            guard siteRequest == request, !Task.isCancelled else { return }
            siteDetail = detail
            CampusDiagnostics.shared.record(.site, .succeeded)
        } catch let e as ChargeAPIError {
            guard siteRequest == request, !Task.isCancelled else { return }
            siteError = e.userMessage
            CampusDiagnostics.shared.record(.site, Self.diagnosticOutcome(e))
        } catch {
            guard siteRequest == request, !Task.isCancelled else { return }
            siteError = "实时插口数据加载失败"
            CampusDiagnostics.shared.record(.site, .network)
        }
    }

    private static func diagnosticOutcome(_ error: ChargeAPIError) -> CampusDiagnostics.Outcome {
        if ["INVALID_RESPONSE", "EMPTY_RESPONSE"].contains(error.code) { return .unexpected }
        switch error.status {
        case 401, 403: return .signIn
        case 429: return .limited
        case 500...: return .network
        default: return .failed
        }
    }

    public func clearSite() {
        siteRequest = nil
        siteDetail = nil
        siteError = nil
        siteLoading = false
    }

    // MARK: Actions (write + read-back confirmation)

    public func toggleFavorite(_ row: StationRow) async {
        guard ChargeRules.isValidFavKey(row.key) else { toast = "该楼栋缺少有效标识，无法收藏"; return }
        let wasFav = favorites?.contains(row.key) == true
        if demoFixtures {
            var sample = favorites ?? []
            if wasFav { sample.remove(row.key) } else { sample.insert(row.key) }
            favorites = sample
            toast = wasFav ? "已取消演示收藏" : "已添加演示收藏"
            return
        }
        busyKey = row.key
        defer { busyKey = nil }
        do {
            if wasFav {
                _ = try await backend.removeFavorite(favKey: row.key)
            } else {
                _ = try await backend.addFavorite(key: row.key, provider: row.provider,
                                                 providerName: row.providerName, name: row.rawName,
                                                 areaId: row.areaId, stationIds: row.stationIds)
            }
            let saved = try await backend.fetchFavorites()
            favorites = Set(saved.map(\.key))
            if favorites?.contains(row.key) == wasFav {
                throw ChargeAPIError("收藏状态未同步，请刷新确认", status: 409, code: "SYNC_MISMATCH")
            }
            toast = wasFav ? "已取消收藏" : "已收藏该站点"
        } catch let e as ChargeAPIError {
            toast = e.userMessage
        } catch {
            toast = "收藏操作失败，请稍后再试"
        }
    }

    public func toggleSubscribe(_ row: StationRow) async {
        guard !demoFixtures else { toast = "退出演示后可订阅真实空闲提醒"; return }
        guard ChargeRules.isValidFavKey(row.key) else { toast = "该楼栋缺少有效标识，无法订阅提醒"; return }
        let wasSub = subscriptions?.contains(where: { $0.favKey == row.key }) == true
        busyKey = row.key
        defer { busyKey = nil }
        do {
            if wasSub {
                _ = try await backend.removeNotifySub(favKey: row.key)
            } else {
                _ = try await backend.addNotifySub(key: row.key, provider: row.provider, name: row.rawName,
                                                   areaId: row.areaId, kind: "station", stationIds: row.stationIds)
            }
            let saved = try await backend.fetchNotifySubscriptions()
            subscriptions = saved
            if saved.contains(where: { $0.favKey == row.key }) == wasSub {
                throw ChargeAPIError("提醒状态未同步，请刷新确认", status: 409, code: "SYNC_MISMATCH")
            }
            toast = wasSub ? "已关闭该站点提醒" : "已订阅「空闲了提醒我一次」"
        } catch let e as ChargeAPIError {
            if e.code == "NOTIFY_DISABLED" { notifyDisabled = true }
            toast = e.userMessage
        } catch {
            toast = "提醒订阅失败，请稍后再试"
        }
    }

    public func togglePortSubscribe(row: StationRow, device: StationItem, connector: Connector) async {
        guard !demoFixtures else { toast = "退出演示后可订阅真实空闲提醒"; return }
        let key = ChargeRules.notifyPortKey(provider: row.provider, stationId: device.stationId, connectorId: connector.connectorId)
        guard !key.isEmpty else { toast = "该插口缺少有效标识，无法订阅提醒"; return }
        let wasSub = subscriptions?.contains(where: { $0.favKey == key }) == true
        busyKey = key
        defer { busyKey = nil }
        do {
            if wasSub {
                _ = try await backend.removeNotifySub(favKey: key)
            } else {
                _ = try await backend.addNotifySub(key: key, provider: row.provider, name: row.rawName,
                                                   areaId: row.areaId, kind: "port", stationId: device.stationId,
                                                   connectorId: connector.connectorId)
            }
            let saved = try await backend.fetchNotifySubscriptions()
            subscriptions = saved
            if saved.contains(where: { $0.favKey == key }) == wasSub {
                throw ChargeAPIError("插口提醒状态未同步，请刷新确认", status: 409, code: "SYNC_MISMATCH")
            }
            let label = ChargeRules.connectorDisplayLabel(connector.connectorId)
            toast = wasSub ? "已取消 \(label) 号口提醒" : "已订阅 \(label) 号口空闲提醒"
        } catch let e as ChargeAPIError {
            if e.code == "NOTIFY_DISABLED" { notifyDisabled = true }
            toast = e.userMessage
        } catch {
            toast = "插口提醒操作失败，请稍后再试"
        }
    }

    public func rotateDevice() async {
        guard !demoFixtures else { toast = "演示模式使用示例设备"; return }
        do {
            try await backend.rotateDeviceToken()
            await syncActions()
            toast = "已换发新的匿名设备凭证"
        } catch let e as ChargeAPIError {
            toast = e.userMessage
        } catch {
            toast = "凭证轮换失败，请稍后重试"
        }
    }

    func clearCachedStations() async throws {
        stationCacheRevision = UUID()
        try await cache.remove("stations")
        guard !demoFixtures else { return }
        clearSite()
        devices = []
        stationsUpdatedAt = nil
        chargeContent = ChargeContent()
        state = ResourceState()
    }

    public func revokeDevice() async {
        guard !demoFixtures else { toast = "演示模式使用示例设备"; return }
        do {
            try await backend.revokeDevice()
            chargeContent = ChargeContent()
            await syncActions()
            favorites = []
            subscriptions = []
            #if os(iOS)
            await ChargeLiveActivity.stop()
            #endif
            toast = "已注销并重置本机设备身份"
        } catch let e as ChargeAPIError {
            toast = e.userMessage
        } catch {
            toast = "设备注销失败，请稍后重试"
        }
    }
}

// MARK: - Cache store

/// Tiny JSON cache in Application Support / Caches. Never stores credentials.
public actor CacheStore {
    static let shared = CacheStore()
    private let directory: URL
    public init() {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        directory = base.appendingPathComponent("CampusKitCache", isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    public func save<T: Encodable>(_ key: String, value: T) {
        write(key, value: value, options: .atomic)
    }

    func savePrivate<T: Encodable>(_ key: String, value: T) {
        #if os(iOS)
        write(key, value: value, options: [.atomic, .completeFileProtection])
        #else
        write(key, value: value, options: .atomic)
        #endif
    }

    private func write<T: Encodable>(_ key: String, value: T, options: Data.WritingOptions) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        try? data.write(to: directory.appendingPathComponent("\(key).json"), options: options)
    }

    public func load<T: Decodable>(_ key: String, as type: T.Type) -> T? {
        guard let data = try? Data(contentsOf: directory.appendingPathComponent("\(key).json")) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    func update<T: Codable>(_ key: String, defaultValue: T, protected: Bool = false,
                            _ change: @Sendable (inout T) -> Void) {
        var value = load(key, as: T.self) ?? defaultValue
        change(&value)
        if protected { savePrivate(key, value: value) } else { save(key, value: value) }
    }

    func remove(_ key: String) throws {
        let url = directory.appendingPathComponent("\(key).json")
        if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
    }

    func remove(keys: [String]) -> Bool {
        var success = true
        for key in keys {
            do { try remove(key) }
            catch { success = false }
        }
        return success
    }

    public func clear() {
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }
}

// MARK: - Charging tab (list → detail → port)

public struct ChargersView: View {
    @Environment(\.theme) private var theme
    @ObservedObject public var controller: ChargeController
    public var openKey: Binding<String?>
    public var onRefresh: () -> Void

    @AppStorage("campus.chargers.campus") private var campusPreference = ""
    @AppStorage("campus.home.mapCampus") private var homeCampus = "kaiyuan"
    @State private var filter: String = "all"
    @State private var sort: ChargeRules.SortMode = .distance
    @State private var query: String = ""
    @State private var supportOpen = false
    @StateObject private var location = CampusMapLocation()
    @State private var measuredFrom: CampusCoordinate?
    var requestedPort: ChargePortRoute?

    public init(controller: ChargeController, openKey: Binding<String?>, onRefresh: @escaping () -> Void) {
        self.controller = controller
        self.openKey = openKey
        self.onRefresh = onRefresh
    }

    init(controller: ChargeController, openKey: Binding<String?>, requestedPort: ChargePortRoute?,
         onRefresh: @escaping () -> Void) {
        self.init(controller: controller, openKey: openKey, onRefresh: onRefresh)
        self.requestedPort = requestedPort
    }

    public var body: some View {
        ZStack {
            CampusBackground()
            if let key = openKey.wrappedValue, let row = (controller.state.value ?? []).first(where: { $0.key == key }) {
                StationDetailView(controller: controller, row: withDistance(row),
                                  requestedPort: requestedPort?.station == key ? requestedPort : nil, onBack: {
                    controller.clearSite()
                    openKey.wrappedValue = nil
                })
                .id(row.key)
                .task(id: row.key) {
                    await controller.fetchSite(name: row.rawName, provider: row.provider)
                }
            } else {
                AdaptiveScroll {
                    VStack(alignment: .leading, spacing: 12) {
                        listContent
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 110)
                }
                .refreshable { await refreshList() }
                .campusPinnedHeader(top: 0) { listHeader }
            }
        }
        .task { await controller.loadIfNeeded() }
        .task { await controller.refreshContent() }
        .sheet(isPresented: $supportOpen) {
            VStack(spacing: 0) {
                HStack {
                    Text("支持 · 校园充电桩服务")
                        .font(.campus(21, .bold)).foregroundStyle(theme.ink)
                    Spacer(minLength: 8)
                    HeaderIconButton(icon: .close, label: "关闭支持窗口") { supportOpen = false }
                }
                .padding(.horizontal, 20).padding(.vertical, 14)
                ScrollView {
                    CommunitySupportView(chargingOnly: true)
                        .padding(.horizontal, 20).padding(.bottom, 22)
                }
            }
            .background(theme.card)
            #if os(iOS)
            .presentationDragIndicator(.hidden)
            #endif
        }
        .onChange(of: location.fix) { _, fix in
            if let coordinate = fix?.coordinate { measuredFrom = (coordinate.longitude, coordinate.latitude) }
        }
        .onChange(of: location.error) { _, message in
            if let message { controller.toast = message }
        }
        .overlay(alignment: .bottom) {
            if let toast = controller.toast {
                ToastView(toast).padding(.bottom, 96)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: toast) {
                        try? await Task.sleep(nanoseconds: 2_000_000_000)
                        if controller.toast == toast { controller.toast = nil }
                    }
            }
        }
        .animation(Motion.quick, value: controller.toast)
    }

    private var campus: String {
        ["kaiyuan", "xiyuan", "all"].contains(campusPreference) ? campusPreference : homeCampus
    }

    private var campusRows: [StationRow] {
        let rows = controller.state.value ?? []
        guard campus != "all" else { return rows }
        return rows.filter { CampusMapData.chargerCampus(for: $0) == campus }
    }

    private func withDistance(_ row: StationRow) -> StationRow {
        guard let measuredFrom, let distance = ChargeRules.haversineMeters(from: measuredFrom, to: chargerCoordinate(row)) else {
            return row
        }
        var copy = row
        copy.distanceMeters = distance
        return copy
    }

    private var listRows: [StationRow] {
        var rows = filter == "fav" ? controller.state.value ?? [] : campusRows
        let kw = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if filter == "fav" {
            rows = rows.filter { controller.favorites?.contains($0.key) == true }
        } else if filter == "free" {
            rows = rows.filter { $0.freePorts > 0 }
        } else if filter != "all" {
            rows = rows.filter { $0.provider == filter }
        }
        if !kw.isEmpty {
            rows = rows.filter { "\($0.name) \($0.providerName)".lowercased().contains(kw) }
        }
        var sorted = ChargeRules.sortRows(rows.map(withDistance), mode: sort)
        if sort == .distance && filter == "all", let favs = controller.favorites, !favs.isEmpty {
            let pinned = sorted.filter { favs.contains($0.key) }
            let rest = sorted.filter { !favs.contains($0.key) }
            sorted = pinned + rest
        }
        return sorted
    }

    private var listHeader: some View {
        let all = controller.totals
        let headerSummary = controller.demoFixtures ? "演示样本" :
            controller.state.value == nil ? "由 谴责 维护" : "全校 \(all.total) 个充电口 · 由 谴责 维护"
        return CampusHeader(title: "充电桩",
                     sub: headerSummary,
                     onRefresh: {
                         onRefresh()
                         Task { await refreshList() }
                     },
                     refreshing: controller.state.loading) {
            AnyView(Button {
                Haptics.light()
                supportOpen = true
            } label: {
                HStack(spacing: 6) {
                    CampusIcon(.heart, size: 17, color: theme.ink)
                    Text("支持作者").font(.campus(13.5, .semibold)).foregroundStyle(theme.ink)
                }
                .padding(.horizontal, 14).frame(height: HeaderIconButton.diameter)
                .modifier(CampusGlassButtonSurface())
            }
            .buttonStyle(PressScaleButtonStyle()))
        }
    }

    private func refreshList() async {
        async let stations: Void = controller.refresh()
        await controller.refreshContent()
        await stations
    }

    @ViewBuilder private var listContent: some View {
        let scopedRows = campusRows
        let totals = ChargeController.totals(for: scopedRows)
        let campusName = campus == "all" ? "全校" : CampusGeo.campusShortLabel(campus)
        let rows = listRows
        ChargeAnnouncementsView(items: controller.chargeContent.announcements)
        CampusSegmented(options: [("kaiyuan", "开元校区"), ("xiyuan", "西苑校区"), ("all", "全校")],
                        selection: Binding(get: { campus }, set: { campusPreference = $0 }), liquid: true)
            .accessibilityLabel("按校区筛选充电站")

        if controller.state.value != nil {
            Text("\(campusName) · 空闲 \(totals.free) / \(totals.total) 个充电口")
                .font(.campus(12.5, .medium)).foregroundStyle(theme.grey)
        }

        if controller.demoFixtures {
            NoticeBanner("演示数据：2026-12-18 生产实采样本（当前模拟器未连接实时后端）")
        }
        if let err = controller.state.error, controller.state.value != nil {
            NoticeBanner(controller.state.isStaleOverlay ? "网络刷新失败，当前显示缓存数据（可能已过期）" : "刷新失败：\(Self.errorText(err))")
        } else if controller.state.stale, controller.state.value != nil, !controller.state.loading {
            SurfaceCard(padding: 14) {
                Text("后端部分平台采集延迟，当前显示服务端上次同步数据。")
                    .font(.campus(14)).foregroundStyle(theme.slate).lineSpacing(5)
            }
        }
        let favFree = scopedRows.filter { controller.favorites?.contains($0.key) == true && $0.freePorts > 0 }
        if !favFree.isEmpty {
            Button {
                Haptics.light()
                filter = "fav"
            } label: {
                HStack(spacing: 10) {
                    ZStack {
                        Circle().fill(theme.statusAvailable).frame(width: 30, height: 30)
                        CampusIcon(.bolt, size: 16, color: .white)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("你收藏的站点现在有空闲").font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                        Text(favFree.prefix(2).map(\.name).joined(separator: "、")
                             + (favFree.count > 2 ? " 等 \(favFree.count) 处" : "")
                             + " · 共 \(favFree.reduce(0) { $0 + $1.freePorts }) 个空闲口")
                            .font(.campus(11)).foregroundStyle(theme.statusAvailable).lineLimit(1)
                    }
                    Spacer()
                    CampusIcon(.arrow, size: 15, color: theme.statusAvailable)
                }
                .padding(.horizontal, 14).padding(.vertical, 12)
                .background(theme.statusAvailable.opacity(0.10),
                            in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                    .stroke(theme.statusAvailable.opacity(0.24), lineWidth: 1))
            }
            .buttonStyle(PressScaleButtonStyle(scale: 0.985))
        }
        if controller.state.value == nil, controller.state.loading {
            VStack(spacing: 12) {
                SkeletonBlock(height: 72, radius: Radius.picture)
                SkeletonBlock(height: 70)
                SkeletonBlock(height: 70)
                SkeletonBlock(height: 70)
            }
        }
        if let err = controller.state.error, controller.state.value == nil {
            EmptyCard(title: Self.errorTitle(err), sub: Self.errorText(err), icon: .bolt,
                      actionTitle: "重试", onAction: { Task { await controller.refresh() } })
        }
        if let rowsValue = controller.state.value, rowsValue.isEmpty, !controller.state.loading {
            EmptyCard(title: "没有取到充电桩数据", sub: "检查网络或稍后下拉刷新。", icon: .bolt)
        }

        // KPI grid
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10),
                            GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            kpi("\(totals.points)", "充电站", theme.ink)
            kpi("\(totals.total)", "总接口", theme.ink)
            kpi("\(totals.free)", "空闲中", theme.statusAvailable)
            kpi("\(totals.charging)", "充电中", theme.statusCharging)
        }
        .padding(.vertical, 2)

        // Telemetry row
        HStack(spacing: 6) {
            let statusColor = controller.state.stale ? theme.statusCharging : theme.statusAvailable
            Circle().fill(statusColor).frame(width: 7, height: 7)
                .background(statusColor.opacity(0.20), in: Circle().inset(by: -3))
            Text(controller.state.isStaleOverlay ? "本地离线缓存" :
                controller.state.stale ? "服务端缓存延迟" : "电桩遥测在线")
                .font(.campus(12, .medium)).foregroundStyle(theme.slate)
            let updated = ChargeRules.clockText(controller.stationsUpdatedAt)
            if !updated.isEmpty || (controller.state.ageSec != nil && !controller.state.isStaleOverlay) {
                let age = controller.state.isStaleOverlay ? nil : controller.state.ageSec
                let times = [updated.isEmpty ? nil : "更新于 \(updated)", age.map { "\($0)s 前采集" }]
                    .compactMap { $0 }.joined(separator: " · ")
                Text("· \(times)").font(.campus(11)).foregroundStyle(theme.grey).lineLimit(1).minimumScaleFactor(0.75)
            }
            Spacer()
            Text("\(totals.devices) 台设备").font(.campus(11)).foregroundStyle(theme.grey)
        }
        .padding(.horizontal, 4)

        // Search
        CampusSearchField(placeholder: campus == "xiyuan" ? "搜索楼栋，如 西苑3号楼 / 9号公寓" : "搜索楼栋，如 乾园8 / 菁园",
                          text: $query, height: 45)

        // Filter chips
        AdaptiveHScroll(height: 40) {
            HStack(spacing: 8) {
                Button { Haptics.light(); filter = "fav" } label: {
                    ChipLabel("常用收藏", selected: filter == "fav", icon: .heart,
                              count: (controller.favorites?.count ?? 0) > 0 ? controller.favorites?.count : nil,
                              tint: theme.statusCharging)
                }.buttonStyle(PressScaleButtonStyle())
                Button { Haptics.light(); filter = "all" } label: { ChipLabel("全部", selected: filter == "all") }.buttonStyle(PressScaleButtonStyle())
                let freeCount = scopedRows.filter { $0.freePorts > 0 }.count
                Button { Haptics.light(); filter = "free" } label: {
                    ChipLabel("有空闲", selected: filter == "free", count: freeCount, tint: theme.statusCharging)
                }.buttonStyle(PressScaleButtonStyle())
                ForEach(ChargeRules.providerOrder, id: \.self) { p in
                    Button { filter = p } label: {
                        ChipLabel(ChargeRules.providerLabel(p), selected: filter == p, dotColor: providerDot(p))
                    }.buttonStyle(.plain)
                }
            }
            .padding(.vertical, 2)
        }

        // Sort row
        HStack(spacing: 10) {
            Text("排序").font(.campus(12)).foregroundStyle(theme.grey)
            CampusSegmented(options: ChargeRules.SortMode.allCases.map { ($0, $0.label) }, selection: $sort, liquid: true)
            Spacer(minLength: 0)
            Button {
                Haptics.light()
                measuredFrom = nil
                location.locate()
            } label: {
                ChipLabel(location.isLocating ? "定位中" : measuredFrom == nil ? "定位测距" : "已定位",
                          selected: measuredFrom != nil, icon: .pin)
            }
            .buttonStyle(PressScaleButtonStyle())
            .disabled(location.isLocating)
        }

        // Rows
        if filter == "fav", controller.favorites == nil {
            EmptyCard(title: "收藏暂未同步", sub: "点击右上角刷新重试。", icon: .heart)
        } else if rows.isEmpty && controller.state.value != nil && !controller.state.loading {
            EmptyCard(title: "没有匹配的楼栋", sub: "换个关键词或筛选条件试试。", icon: .bolt)
        } else {
            LazyVStack(spacing: 12) {
                ForEach(rows) { row in
                    StationCardView(row: row,
                                    isFav: controller.favorites?.contains(row.key) == true,
                                    isSub: controller.subscriptions?.contains(where: { $0.favKey == row.key }) == true,
                                    busy: controller.busyKey == row.key,
                                    notifyDisabled: controller.notifyDisabled,
                                    onOpen: {
                                        Haptics.light()
                                        openKey.wrappedValue = row.key
                                    },
                                    onToggleFav: { Task { await controller.toggleFavorite(row) } },
                                    onToggleSub: { Task { await controller.toggleSubscribe(row) } })
                }
            }
        }

        Text("数据来自自建充电后端\(controller.state.ageSec.map { " · \($0)s 前采集" } ?? "")")
            .font(.campus(11)).foregroundStyle(theme.muted)
            .frame(maxWidth: .infinity).padding(.top, 12)
    }

    private func kpi(_ value: String, _ label: String, _ tint: Color) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.campus(20, .bold)).foregroundStyle(tint).monospacedDigit()
            Text(label).font(.campus(11)).foregroundStyle(tint == theme.ink ? theme.grey : tint)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .background(theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .shadowSpec(Shadows.card(theme))
    }

    private func providerDot(_ p: String) -> Color {
        switch p {
        case "zzsx": return theme.statusAvailable
        case "cdz": return theme.statusOffline
        case "leyaoyao": return theme.iris
        default: return theme.statusCharging
        }
    }

    static func errorTitle(_ kind: ErrorKind) -> String {
        switch kind {
        case .tooManyRequests: return "请求过于频繁"
        case .unauthorized: return "设备授权已失效"
        case .network: return "网络不可用"
        default: return "暂时无法获取充电状态"
        }
    }

    static func errorText(_ kind: ErrorKind) -> String {
        switch kind {
        case .network: return "网络不可用，请检查连接后重试"
        case .unauthorized: return "设备授权已失效，请在「我的 → 充电设备与实况」重新激活"
        case .forbidden: return "没有权限访问该资源"
        case .notFound: return "资源不存在"
        case .tooManyRequests(let s):
            // 服务端注册限流为 10 次/小时/IP，但 Retry-After 只给 60s；明确说明等待时长。
            return s.map { "请求过于频繁（短时间多次刷新会触发限流）。服务端提示 \($0) 秒后可重试；若仍失败请约 1 小时后重试。" }
                ?? "请求过于频繁，请稍后重试"
        case .server: return "服务器暂时不可用，请稍后重试"
        case .invalidResponse: return "数据格式异常，请稍后重试"
        case .unknown(let m): return m.isEmpty ? "暂时无法获取数据" : m
        }
    }
}

struct ChargePortRoute: Equatable {
    let id = UUID()
    let station: String
    let device: String
    let connector: String

    init?(url: URL) {
        guard url.scheme == "kexiaomiao", url.host == "charge", url.path == "/port",
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let station = items.first(where: { $0.name == "station" })?.value, !station.isEmpty,
              let device = items.first(where: { $0.name == "device" })?.value, !device.isEmpty,
              let connector = items.first(where: { $0.name == "connector" })?.value, !connector.isEmpty else { return nil }
        self.station = station
        self.device = device
        self.connector = connector
    }
}

private func chargerCoordinate(_ row: StationRow) -> CampusCoordinate? {
    ChargeRules.resolveStationCoord(name: row.name, lng: row.lng, lat: row.lat,
                                    calibrated: CampusGeo.calibratedChargerCenters)
}

// MARK: - Station card

public struct StationCardView: View {
    @Environment(\.theme) private var theme
    public let row: StationRow
    public let isFav: Bool
    public let isSub: Bool
    public let busy: Bool
    public let notifyDisabled: Bool
    public let onOpen: () -> Void
    public let onToggleFav: () -> Void
    public let onToggleSub: () -> Void

    public init(row: StationRow, isFav: Bool, isSub: Bool, busy: Bool, notifyDisabled: Bool,
                onOpen: @escaping () -> Void, onToggleFav: @escaping () -> Void, onToggleSub: @escaping () -> Void) {
        self.row = row
        self.isFav = isFav
        self.isSub = isSub
        self.busy = busy
        self.notifyDisabled = notifyDisabled
        self.onOpen = onOpen
        self.onToggleFav = onToggleFav
        self.onToggleSub = onToggleSub
    }

    private var tone: Color {
        if row.totalPorts <= 0 { return theme.statusOffline }
        if row.full { return theme.statusFault }
        let pct = row.occupancyPercent
        return pct >= 90 ? theme.statusCharging : theme.statusAvailable
    }

    public var body: some View {
        VStack(spacing: 0) {
            Button(action: onOpen) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 8) {
                        HStack(spacing: 8) {
                            if !row.providerName.isEmpty {
                                Text(row.providerName)
                                    .font(.campus(11, .semibold))
                                    .foregroundStyle(providerColor)
                                    .padding(.horizontal, 8).padding(.vertical, 3)
                                    .background(providerColor.opacity(0.13), in: Capsule())
                            }
                            Text(row.name).font(.campus(16, .bold)).foregroundStyle(theme.ink).lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        HStack(spacing: 3) {
                            CampusIcon(.pin, size: 12, color: theme.grey)
                            Text(row.distanceText).font(.campus(11)).foregroundStyle(theme.grey)
                        }
                    }
                    HStack(alignment: .firstTextBaseline) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text("\(row.freePorts)")
                                .font(.campus(26, .bold)).monospacedDigit()
                                .foregroundStyle(row.freePorts > 0 ? theme.statusAvailable : theme.statusOffline)
                            Text("空闲 / \(row.totalPorts) 总数").font(.campus(12)).foregroundStyle(theme.grey)
                        }
                        Spacer()
                        HStack(spacing: 6) {
                            if let z = row.zoneLabel {
                                Text(z).font(.campus(11)).foregroundStyle(theme.grey)
                                    .padding(.horizontal, 8).padding(.vertical, 3)
                                    .background(theme.chip, in: Capsule())
                            }
                            Text("\(row.deviceCount) 台设备").font(.campus(11)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(theme.chip, in: Capsule())
                        }
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        ProgressTrack(fraction: Double(row.occupancyPercent) / 100, color: tone, height: 5)
                        HStack {
                            Text("充电中 \(row.chargingPorts)").font(.campus(11)).foregroundStyle(theme.grey)
                            Spacer()
                            Text(row.occupancyText).font(.campus(11, .medium)).foregroundStyle(tone).lineLimit(1)
                        }
                    }
                }
                .padding(16)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Divider().overlay(theme.hairline)
            HStack(spacing: 0) {
                Button(action: onToggleFav) {
                    HStack(spacing: 5) {
                        CampusIcon(.heart, size: 14, color: isFav ? theme.statusCharging : theme.grey)
                        Text(isFav ? "已收藏" : "收藏站点").font(.campus(12, isFav ? .semibold : .regular))
                            .foregroundStyle(isFav ? theme.statusCharging : theme.grey)
                    }
                    .frame(maxWidth: .infinity).frame(height: 43)
                }
                .buttonStyle(.plain)
                .disabled(busy || controllerUnavailable)

                Rectangle().fill(theme.hairline).frame(width: 1, height: 43)

                Button(action: onToggleSub) {
                    HStack(spacing: 5) {
                        CampusIcon(.bell, size: 14, color: isSub ? theme.iris : theme.grey)
                        Text(notifyDisabled ? "提醒未启用" : (isSub ? "已订阅提醒" : "空闲了提醒我一次"))
                            .font(.campus(12, isSub ? .semibold : .regular))
                            .foregroundStyle(isSub ? theme.iris : theme.grey)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity).frame(height: 42)
                }
                .buttonStyle(.plain)
                .disabled(busy || notifyDisabled)
            }
            .background(theme.ground.opacity(0.75))
            .opacity(busy ? 0.5 : 1)
        }
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .shadowSpec(Shadows.card(theme))
        .opacity(busy && false ? 0.6 : 1)
    }

    private var controllerUnavailable: Bool { false }

    private var providerColor: Color {
        switch row.provider {
        case "zzsx": return theme.statusAvailable
        case "cdz": return theme.slate
        case "leyaoyao": return theme.iris
        case "isfdz": return theme.statusCharging
        default: return theme.slate
        }
    }
}

// MARK: - Station detail

public struct StationDetailView: View {
    @Environment(\.theme) private var theme
    @Environment(\.openURL) private var openURL
    @ObservedObject public var controller: ChargeController
    public let row: StationRow
    public let onBack: () -> Void
    @State private var zoneTab = "all"
    @State private var selectedPort: (deviceId: String, connectorId: String)?
    @State private var copied = false
    private var requestedPort: ChargePortRoute?

    public init(controller: ChargeController, row: StationRow, onBack: @escaping () -> Void) {
        self.controller = controller
        self.row = row
        self.onBack = onBack
    }

    init(controller: ChargeController, row: StationRow, requestedPort: ChargePortRoute?, onBack: @escaping () -> Void) {
        self.init(controller: controller, row: row, onBack: onBack)
        self.requestedPort = requestedPort
    }

    private var autoOpenPort: Bool { ProcessInfo.processInfo.arguments.contains("-openPort") }

    private var detail: SiteDetail? { controller.siteDetail }
    private var firstPort: (deviceId: String, connectorId: String)? {
        guard let dev = detail?.devices.first(where: { !($0.connectors ?? []).isEmpty }),
              let conn = dev.connectors?.first else { return nil }
        return (dev.stationId, conn.connectorId)
    }
    private var ports: ChargeRules.SitePorts { ChargeRules.sitePorts(detail) }
    private var counts: [ConnectorStatus: Int] { ChargeRules.countByStatus(ports.connectors) }
    private var deviceGroups: [ChargeRules.DeviceGroup] { ChargeRules.deviceGroups(detail?.devices ?? []) }
    private var dualZone: Bool { ChargeRules.hasDualZone(deviceGroups) }
    private var visibleGroups: [ChargeRules.DeviceGroup] { ChargeRules.filterZone(deviceGroups, tab: zoneTab) }

    public var body: some View {
        Group {
            if let sp = selectedPort ?? (autoOpenPort ? firstPort : nil),
               let dev = (detail?.devices ?? []).first(where: { $0.stationId == sp.deviceId }),
               let conn = (dev.connectors ?? []).first(where: { $0.connectorId == sp.connectorId }) {
                PortDetailView(controller: controller, row: row, device: dev, connector: conn,
                               onBack: { selectedPort = nil })
            } else {
                detailContent
            }
        }
        .onChange(of: requestedPort, initial: true) { _, route in
            if let route { selectedPort = (route.device, route.connector) }
        }
    }

    @ViewBuilder private var detailContent: some View {
        let isFav = controller.favorites?.contains(row.key) == true
        let isSub = controller.subscriptions?.contains(where: { $0.favKey == row.key }) == true
        let freeTotal = detail?.freePorts ?? row.freePorts
        let chargingTotal = detail?.chargingPorts ?? row.chargingPorts
        let total = detail?.totalPorts ?? row.totalPorts
        let offline = ports.connectors.isEmpty ? max(0, total - freeTotal - chargingTotal)
                                               : (counts[.offline] ?? 0) + (counts[.fault] ?? 0) + (counts[.unknown] ?? 0)

        AdaptiveScroll {
            detailCards(isFav: isFav, isSub: isSub, freeTotal: freeTotal, chargingTotal: chargingTotal,
                        total: total, offline: offline)
                .padding(.horizontal, 16)
                .padding(.bottom, 110)
        }
        .refreshable { await controller.fetchSite(name: row.rawName, provider: row.provider) }
        .campusPinnedHeader(top: 0) {
            CampusHeader(title: row.name,
                         sub: "\(row.providerName)\(row.zoneLabel.map { " · \($0)" } ?? "") · \(row.distanceText)",
                         onBack: onBack,
                         onRefresh: { Task { await controller.fetchSite(name: row.rawName, provider: row.provider) } },
                         refreshing: controller.siteLoading)
        }
        .background { CampusBackground() }
    }

    private func detailCards(isFav: Bool, isSub: Bool, freeTotal: Int, chargingTotal: Int,
                             total: Int, offline: Int) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            ChargeSiteContentView(banner: controller.chargeContent.banner(for: row.provider),
                                  notice: controller.chargeContent.notice(for: row.provider))
            SurfaceCard {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 8) {
                        let color = row.provider == "zzsx" ? theme.statusAvailable : theme.iris
                        Text(row.providerName).font(.campus(11, .semibold)).foregroundStyle(color)
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(color.opacity(0.12), in: RoundedRectangle(cornerRadius: 7))
                        if row.distanceMeters != nil {
                            Label(row.distanceText, systemImage: "mappin").font(.campus(11)).foregroundStyle(theme.grey)
                        }
                        if row.provider == "isfdz" {
                            Text("快充兼容").font(.campus(11)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 8).padding(.vertical, 3).background(theme.chip, in: Capsule())
                        }
                        Spacer()
                    }
                    HStack {
                        Text("\(ports.deviceCount > 0 ? ports.deviceCount : row.deviceCount) 台设备 · 共 \(total) 个充电口")
                            .font(.campus(12)).foregroundStyle(theme.grey)
                        Spacer()
                        if let gen = detail?.generatedAt, !ChargeRules.clockText(gen).isEmpty {
                            Text("更新于 \(ChargeRules.clockText(gen))").font(.campus(11)).foregroundStyle(theme.grey)
                        }
                    }
                    .padding(.horizontal, 11).padding(.vertical, 9)
                    .background(theme.ground, in: RoundedRectangle(cornerRadius: 12))
                    HStack(spacing: 8) {
                        siteKpi("\(freeTotal)", "空闲可用", theme.statusAvailable, theme.statusAvailable.opacity(0.11))
                        siteKpi("\(chargingTotal)", "正在充电", theme.statusCharging, theme.statusCharging.opacity(0.11))
                        siteKpi("\(offline)", "故障/离线", theme.statusOffline, theme.chip)
                    }
                }
            }

            if let err = controller.siteError {
                NoticeBanner("\(err)。当前显示\(detail != nil ? "上次详情" : "列表统计")，请刷新重试。")
            }
            if detail != nil, !ports.notice.isEmpty {
                NoticeBanner(ports.notice)
            }

            CampusChipFlow() {
                    actionChip(isFav ? "已收藏" : "收藏楼栋", icon: .heart, selected: isFav,
                               disabled: controller.busyKey == row.key,
                               action: { Task { await controller.toggleFavorite(row) } })
                    actionChip(controller.notifyDisabled ? "提醒未启用" : (isSub ? "已订阅提醒" : "空了提醒我一次"),
                               icon: .bell, selected: isSub,
                               disabled: controller.busyKey == row.key || controller.notifyDisabled,
                               action: { Task { await controller.toggleSubscribe(row) } })
                    actionChip("复制楼栋与设备号", icon: .copy, selected: false) {
                        copyToPasteboard("\(row.rawName)（\(row.providerName)）\(row.stationIds.joined(separator: " / "))")
                        copied = true
                        controller.toast = "已复制楼栋与设备号"
                    }
                    ForEach(CampusDirections.allCases, id: \.self) { provider in
                        actionChip(provider.walkingTitle, icon: nil, selected: false) {
                            provider.open(name: row.name, campus: CampusMapData.chargerCampus(for: row),
                                          coordinate: chargerCoordinate(row), using: openURL) {
                                controller.toast = "暂时无法打开地图，请复制楼栋名搜索。"
                            }
                        }
                    }
            }

            if controller.siteLoading && detail == nil {
                Text("正在获取实时插口数据…").font(.campus(12)).foregroundStyle(theme.grey)
            }

            if !ports.connectors.isEmpty {
                SurfaceCard(padding: 12) {
                    HStack(spacing: 14) {
                        legendItem(theme.statusAvailable, "空闲 (可扫码)")
                        legendItem(theme.statusCharging, "占用中 · 柱高=时长")
                        legendItem(theme.statusOffline, "故障/离线")
                        Spacer(minLength: 0)
                    }
                }

                if dualZone {
                    CampusSegmented(options: [("all", "全部区域"), ("north", "北侧区"), ("south", "南侧区")],
                                    selection: $zoneTab, liquid: true)
                        .accessibilityLabel("按方位筛选设备")
                }

                ForEach(visibleGroups) { group in
                    DevicePortCard(group: group, onSelect: { connector in
                        selectedPort = (group.stationId, connector.connectorId)
                    })
                }

                Text("共 \(ports.connectors.count) 个插口 · 空闲 \(counts[.available] ?? 0) · 充电中 \(counts[.charging] ?? 0) · 故障 \(counts[.fault] ?? 0) · 离线 \(counts[.offline] ?? 0) · 点击任意插口查看 12 小时进度与单口提醒")
                    .font(.campus(11)).foregroundStyle(theme.grey).padding(.horizontal, 4)
            }

            SurfaceCard {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("去扫码充电").font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                        Text("在 \(row.jump?.name ?? "对应小程序") 小程序扫码").font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    Spacer()
                    Button {
                        openChargeMiniProgram(row.jump, using: openURL) { controller.toast = $0 }
                    } label: {
                        Label("打开小程序", systemImage: "arrow.up.right")
                            .font(.campus(12.5, .semibold)).foregroundStyle(theme.ink)
                            .padding(.horizontal, 14).padding(.vertical, 10)
                            .background(theme.chip, in: Capsule())
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
            }
        }
    }

    private func siteKpi(_ value: String, _ label: String, _ tint: Color, _ bg: Color) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.campus(24, .bold)).foregroundStyle(tint).monospacedDigit()
            Text(label).font(.campus(11)).foregroundStyle(theme.slate)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 10)
        .background(bg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func legendItem(_ color: Color, _ text: String) -> some View {
        HStack(spacing: 5) {
            Circle().fill(color).frame(width: 7, height: 7)
            Text(text).font(.campus(11)).foregroundStyle(theme.slate)
        }
    }

    private func actionChip(_ title: String, icon: CampusIconName?, selected: Bool,
                            disabled: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let icon { CampusIcon(icon, size: 14, color: selected ? .white : theme.grey) }
                Text(title).font(.campus(12.5, selected ? .semibold : .regular))
                    .foregroundStyle(selected ? .white : theme.ink)
                    .lineLimit(1)
                    .fixedSize(horizontal: true, vertical: false)
            }
            .padding(.horizontal, 13).padding(.vertical, 8)
            .background(selected ? theme.iris : theme.card, in: Capsule())
            .overlay(Capsule().stroke(selected ? Color.clear : theme.hairline, lineWidth: 1))
        }
        .buttonStyle(PressScaleButtonStyle())
        .disabled(disabled)
        .opacity(disabled ? 0.5 : 1)
    }
}

// MARK: - Device card (PortBarGrid)

public struct DevicePortCard: View {
    @Environment(\.theme) private var theme
    public let group: ChargeRules.DeviceGroup
    public let onSelect: (Connector) -> Void

    public var body: some View {
        let compact = group.connectors.count < 6
        SurfaceCard(padding: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    HStack(spacing: 8) {
                        Text(group.stationId).font(.campus(15, .bold)).foregroundStyle(theme.ink)
                        if let z = group.zone {
                            Text(z == "north" ? "北侧区" : z == "south" ? "南侧区" : z)
                                .font(.campus(11)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 8).padding(.vertical, 3).background(theme.chip, in: Capsule())
                        }
                    }
                    Spacer()
                    Text(group.badge).font(.campus(11.5, .semibold))
                        .foregroundStyle(group.free > 0 ? theme.statusAvailable : theme.grey)
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(group.free > 0 ? theme.statusAvailable.opacity(0.13) : theme.chip, in: Capsule())
                }

                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: compact ? 5 : 10), spacing: 8) {
                    ForEach(Array(group.connectors.enumerated()), id: \.offset) { _, c in
                        Button { Haptics.light(); onSelect(c) } label: { portColumn(c) }
                            .buttonStyle(PressScaleButtonStyle(scale: 0.92))
                            .accessibilityLabel("\(ChargeRules.pinLabel(c.connectorId)) 号口 · \(ConnectorStatus(raw: c.status).label)")
                    }
                }
                .padding(.horizontal, 8).padding(.vertical, 10)
                .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.picture))
                .overlay(RoundedRectangle(cornerRadius: Radius.picture).strokeBorder(theme.hairline, lineWidth: 1))

                HStack {
                    HStack(spacing: 4) {
                        CampusIcon(.clock, size: 12, color: theme.grey)
                        Text(group.footText()).font(.campus(11)).foregroundStyle(theme.grey).lineLimit(1)
                    }
                    Spacer()
                    if let recommended = group.connectors.first(where: { ConnectorStatus(raw: $0.status) == .available }) {
                        Text("推荐 \(ChargeRules.pinLabel(recommended.connectorId)) 号")
                            .font(.campus(11, .semibold)).foregroundStyle(theme.statusAvailable)
                    }
                }
            }
        }
    }

    private func portColumn(_ c: Connector) -> some View {
        let status = ConnectorStatus(raw: c.status)
        let fill = ConnectorStatusColor.fill(status.rawValue, theme)
        let pct: CGFloat = {
            switch status {
            case .available: return 1
            case .charging: return max(0.1, CGFloat(ChargeRules.capProgress(c.elapsedMinutes) / 100))
            case .fault, .offline, .unknown: return 1
            }
        }()
        return VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                RoundedRectangle(cornerRadius: 5, style: .continuous).fill(theme.chipGround)
                RoundedRectangle(cornerRadius: 5, style: .continuous).fill(fill)
                    .frame(height: max(4, 44 * pct))
                    .animation(Motion.spring, value: pct)
                    .opacity(status == .available || status == .charging || status == .fault || status == .offline ? 1 : 0.5)
            }
            .frame(maxWidth: 18).frame(height: 44)
            .overlay(alignment: .bottom) {
                if status == .fault {
                    Text("!").font(.campus(11, .bold)).foregroundStyle(.white).padding(.bottom, 4)
                } else if status == .offline {
                    Text("×").font(.campus(11, .bold)).foregroundStyle(.white).padding(.bottom, 4)
                }
            }
            Text(ChargeRules.pinLabel(c.connectorId))
                .font(.campus(10, status == .available ? .bold : .medium))
                .foregroundStyle(status == .available ? theme.statusAvailable : theme.grey)
                .monospacedDigit()
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }
}

// MARK: - Port detail

public struct PortDetailView: View {
    @Environment(\.theme) private var theme
    @Environment(\.openURL) private var openURL
    @ObservedObject public var controller: ChargeController
    public let row: StationRow
    public let device: StationItem
    public let connector: Connector
    public let onBack: () -> Void

    private var status: ConnectorStatus { ConnectorStatus(raw: connector.status) }
    private var portNo: String { ChargeRules.pinLabel(connector.connectorId) }
    private var charge: ChargeRules.ChargeDescription { ChargeRules.describeCharge(connector: connector) }
    private var portSubKey: String {
        ChargeRules.notifyPortKey(provider: row.provider, stationId: device.stationId, connectorId: connector.connectorId)
    }
    private var isSub: Bool { controller.subscriptions?.contains(where: { $0.favKey == portSubKey }) == true }
    private var title: String {
        switch status {
        case .available: return "空闲可用"
        case .charging: return "充电详情"
        default: return "插口详情"
        }
    }

    public init(controller: ChargeController, row: StationRow, device: StationItem, connector: Connector, onBack: @escaping () -> Void) {
        self.controller = controller
        self.row = row
        self.device = device
        self.connector = connector
        self.onBack = onBack
    }

    public var body: some View {
        AdaptiveScroll {
            detailCards
                .padding(.horizontal, 16)
                .padding(.bottom, 110)
        }
        .refreshable { await controller.fetchSite(name: row.rawName, provider: row.provider) }
        .campusPinnedHeader(top: 0) {
            CampusHeader(title: title, sub: "\(device.stationId) · \(portNo) 号口", onBack: onBack,
                         onRefresh: { Task { await controller.fetchSite(name: row.rawName, provider: row.provider) } },
                         refreshing: controller.siteLoading)
        }
        .background { CampusBackground() }
    }

    private var detailCards: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                HStack(spacing: 6) {
                    Circle().fill(theme.statusAvailable).frame(width: 7, height: 7)
                    Text("校园充电实时同步").font(.campus(12, .medium)).foregroundStyle(theme.slate)
                }
                .padding(.horizontal, 11).padding(.vertical, 5).background(theme.chip, in: Capsule())
                Spacer()
                StatusPill(status: status)
            }

            SurfaceCard(padding: 16) {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(device.stationId) · \(portNo) 号口").font(.campus(22, .bold)).foregroundStyle(theme.ink)
                        HStack(spacing: 6) {
                            Circle().fill(ConnectorStatusColor.fill(status.rawValue, theme)).frame(width: 6, height: 6)
                            Text("\(row.providerName) · \(row.name)").font(.campus(12)).foregroundStyle(theme.grey)
                        }
                    }

                    if status == .available {
                        HStack {
                            HStack(spacing: 6) {
                                Circle().fill(theme.statusAvailable).frame(width: 8, height: 8)
                                Text("空闲可用").font(.campus(14, .semibold)).foregroundStyle(theme.statusAvailable)
                            }
                            Spacer()
                            Text("插枪后扫码启动").font(.campus(11)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 8).padding(.vertical, 3).background(theme.card, in: Capsule())
                        }
                        .padding(14)
                        .background(theme.statusAvailable.opacity(0.10),
                                    in: RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                    } else if status == .charging {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                HStack(spacing: 8) {
                                    Circle().fill(theme.statusCharging).frame(width: 7, height: 7)
                                    Text("正在充电中").font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                                }
                                Spacer()
                                Text(charge.minutes != nil ? charge.elapsed : "时长未知")
                                    .font(.campus(12, .semibold)).foregroundStyle(theme.ink)
                                    .padding(.horizontal, 9).padding(.vertical, 2).background(theme.chip, in: Capsule())
                            }
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Text(charge.minutes != nil ? charge.elapsed : "时长未知")
                                    .font(.campus(22, .bold)).monospacedDigit()
                                    .foregroundStyle(charge.overtime ? theme.statusFault : theme.statusAvailable)
                                Text("/ 12 小时").font(.campus(12)).foregroundStyle(theme.grey)
                            }
                            Text(charge.sub).font(.campus(12, .semibold))
                                .foregroundStyle(charge.overtime ? theme.statusFault : theme.statusAvailable)
                            ProgressTrack(fraction: ChargeRules.capProgress(connector.elapsedMinutes) / 100,
                                          color: charge.overtime ? theme.statusFault : theme.statusAvailable, height: 6)
                            HStack {
                                Text("已走 \(charge.percent)%（按预计 12 小时算）").font(.campus(11)).foregroundStyle(theme.grey)
                                Spacer()
                                Text("预计最多充 12 小时").font(.campus(11)).foregroundStyle(theme.grey)
                            }
                        }
                        .padding(14)
                        .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous).stroke(theme.hairline, lineWidth: 1))
                    } else {
                        HStack(spacing: 8) {
                            Circle().fill(ConnectorStatusColor.fill(status.rawValue, theme)).frame(width: 7, height: 7)
                            Text("\(status.label) · 暂不可用").font(.campus(13, .semibold)).foregroundStyle(theme.slate)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(theme.chip, in: RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                    }

                    // Port-level reminder — wording must stay 提醒我一次
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(isSub ? "已盯着这个充电口" : "这个口空了提醒我一次").font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                            Text(isSub ? "开启系统通知后，可接收该插口的空闲提醒" : "单口空闲监测 · 实时同步至自建后端")
                                .font(.campus(11)).foregroundStyle(theme.grey)
                        }
                        Spacer()
                        Button {
                            Task { await controller.togglePortSubscribe(row: row, device: device, connector: connector) }
                        } label: {
                            HStack(spacing: 5) {
                                CampusIcon(.bell, size: 14, color: isSub ? .white : theme.grey)
                                Text(controller.notifyDisabled ? "提醒未启用" : (isSub ? "取消提醒" : "提醒我一次"))
                                    .font(.campus(12, isSub ? .semibold : .regular))
                                    .foregroundStyle(isSub ? .white : theme.ink)
                            }
                            .padding(.horizontal, 12).padding(.vertical, 7)
                            .background(isSub ? theme.iris : theme.card, in: Capsule())
                            .overlay(Capsule().stroke(isSub ? Color.clear : theme.hairline, lineWidth: 1))
                        }
                        .buttonStyle(PressScaleButtonStyle())
                        .disabled(controller.busyKey == portSubKey || controller.notifyDisabled || portSubKey.isEmpty)
                    }
                    .padding(12)
                    .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.picture, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: Radius.picture, style: .continuous).stroke(theme.hairline, lineWidth: 1))

                    #if os(iOS)
                    if status == .charging {
                        PortLiveActivityControl(target: ChargeActivityAttributes(
                            station: row, deviceID: device.stationId, connectorID: connector.connectorId,
                            demo: controller.demoFixtures
                        ), connector: connector)
                    }
                    #endif

                    HStack(spacing: 10) {
                        metricBox("实时功率", connector.power != nil ? "\(Int(connector.power!)) W" : "— W",
                                  connector.power != nil ? "平台实时回传" : "平台未提供实时功率")
                        metricBox("起充参考",
                                  ChargeRules.clockText(connector.chargingSince).isEmpty ? status.label : ChargeRules.clockText(connector.chargingSince),
                                  ChargeRules.clockText(connector.chargingSince).isEmpty ? "以现场设备指示灯为准" : "采集器记录起充时刻")
                    }

                    VStack(spacing: 0) {
                        kvRow("端口编号", "\(portNo) 号口")
                        Divider().overlay(theme.hairline)
                        kvRow("所属设备", device.stationId)
                        Divider().overlay(theme.hairline)
                        kvRow("已充时长", status == .charging ? "已充 \(charge.elapsed) · 预计最多充 12 小时" : "未在充电")
                        Divider().overlay(theme.hairline)
                        kvRow("所属站点", "\(row.name)（\(row.providerName)）")
                    }
                    .padding(.horizontal, 12).padding(.vertical, 2)
                    .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.picture, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: Radius.picture, style: .continuous).stroke(theme.hairline, lineWidth: 1))

                    Button {
                        openChargeMiniProgram(row.jump, using: openURL) { controller.toast = $0 }
                    } label: {
                        HStack(spacing: 8) {
                            CampusIcon(.bolt, size: 16, color: .white)
                            Text("打开「\(row.jump?.name ?? "对应小程序")」去扫码")
                                .font(.campus(15, .bold)).foregroundStyle(.white)
                        }
                        .frame(maxWidth: .infinity, minHeight: 49)
                        .background(theme.iris, in: Capsule())
                        .shadow(color: theme.iris.opacity(0.24), radius: 10, x: 0, y: 5)
                    }
                    .buttonStyle(PressScaleButtonStyle())

                    Button {
                        copyToPasteboard("\(row.rawName)（\(row.providerName)）设备 \(device.stationId) · \(portNo) 号口")
                        controller.toast = "已复制设备与插口号"
                    } label: {
                        HStack(spacing: 6) {
                            CampusIcon(.copy, size: 15, color: theme.ink)
                            Text("复制设备与插口号").font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                        }
                        .frame(maxWidth: .infinity).frame(height: 45)
                        .background(theme.chip, in: Capsule())
                        .overlay(Capsule().stroke(theme.hairline, lineWidth: 1))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
            }

            SurfaceCard(padding: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("数据与时长说明").font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                    Text("已充时长由后端采集器按实际占用推算。「预计最多充 12 小时」为参考上界，实际拔枪时间可能更早，超过 12 小时的记录如实展示。")
                        .font(.campus(12)).foregroundStyle(theme.grey).lineSpacing(4)
                }
            }
        }
    }

    private func metricBox(_ label: String, _ value: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.campus(11)).foregroundStyle(theme.grey)
            Text(value).font(.campus(20, .bold)).foregroundStyle(theme.ink).monospacedDigit()
            Text(sub).font(.campus(11)).foregroundStyle(theme.grey)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(theme.ground, in: RoundedRectangle(cornerRadius: Radius.picture, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.picture, style: .continuous).stroke(theme.hairline, lineWidth: 1))
    }

    private func kvRow(_ key: String, _ value: String) -> some View {
        HStack(spacing: 12) {
            Text(key).font(.campus(13)).foregroundStyle(theme.grey).fixedSize()
            Spacer(minLength: 0)
            Text(value).font(.campus(13, .semibold)).foregroundStyle(theme.ink).multilineTextAlignment(.trailing)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 10)
    }
}

private func openChargeMiniProgram(_ jump: StationJump?, using openURL: OpenURLAction, onFallback: @escaping (String) -> Void) {
    let name = jump?.name ?? "对应小程序"
    let fallback = "请在微信内搜索「\(name)」并扫码"
    guard let appID = jump?.appId, appID.range(of: #"^wx[0-9a-fA-F]{16}$"#, options: .regularExpression) != nil else {
        onFallback(fallback)
        return
    }
    var components = URLComponents(string: "weixin://dl/business/")!
    components.queryItems = [.init(name: "appid", value: appID)]
    if let url = components.url { openURL(url) { if !$0 { onFallback(fallback) } } }
}


/// Copies text on iOS (no-op on macOS where UIPasteboard does not exist).
func copyToPasteboard(_ text: String) {
    #if canImport(UIKit)
    UIPasteboard.general.string = text
    #endif
}
