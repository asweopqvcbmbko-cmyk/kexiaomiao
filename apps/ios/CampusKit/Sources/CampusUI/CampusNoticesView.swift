import SwiftUI
import CampusDesign
import CampusCore

@MainActor
final class CampusNoticeController: ObservableObject {
    private static let snapshotKey = "campus.notices.snapshot"
    @Published private var publicItems: [CampusNotice]
    @Published private var portalItems: [CampusNotice] = []
    @Published private(set) var read: Set<String>
    @Published private(set) var failures: [String] = []
    @Published private(set) var loading = false
    @Published private(set) var portalLoading = false
    @Published private(set) var collegeIDs: Set<String>

    private let defaults: UserDefaults
    private var refreshedAt: Date?
    private var refreshPending = false
    private var portalReader: CampusPortalReader?
    private var portalUpdatedAt: Date?
    @Published private var portalAllowed = false
    private var cacheRevision = UUID()

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let saved = Self.savedCollegeIDs(defaults: defaults)
        let collegeIDs = Set(CampusNotice.CollegeSource.all.filter { saved.contains($0.id) }.prefix(5).map(\.id))
        self.collegeIDs = collegeIDs
        publicItems = Self.savedPublicItems(defaults: defaults).filter {
                $0.portalID == nil && ($0.college.map { collegeIDs.contains($0.id) } ?? true)
            }
        read = Set((defaults.stringArray(forKey: "campus.notices.read") ?? []).map(CampusNotice.restoredID))
        refreshedAt = defaults.object(forKey: "campus.notices.refreshedAt") as? Date
    }

    var items: [CampusNotice] {
        guard !portalItems.isEmpty else { return publicItems }
        func key(_ notice: CampusNotice) -> [String] { [notice.source.rawValue, notice.title, notice.date] }
        let known = Set(publicItems.map(key))
        let departments = Dictionary(portalItems.compactMap { notice -> ([String], String)? in
            guard let dept = notice.department, !dept.isEmpty else { return nil }
            return (key(notice), dept)
        }, uniquingKeysWith: { first, _ in first })
        let publicWithDepartments = publicItems.map { notice in
            guard notice.department?.isEmpty != false, let department = departments[key(notice)] else { return notice }
            return CampusNotice(source: notice.source, title: notice.title, date: notice.date, url: notice.url,
                                college: notice.college, department: department)
        }
        return (publicWithDepartments + portalItems.filter { !known.contains(key($0)) }).sorted {
            $0.date != $1.date ? $0.date > $1.date : $0.id > $1.id
        }
    }

    var refreshing: Bool { loading || portalLoading }
    var canReadPortal: Bool { portalAllowed }

    var unreadCount: Int { items.count { !read.contains($0.id) } }

    func setPortalAllowed(_ allowed: Bool) async {
        portalAllowed = allowed
        if allowed {
            if portalUpdatedAt == nil { await refreshPortal() }
        } else {
            invalidatePortal()
        }
    }

    func invalidatePortal() {
        portalAllowed = false
        portalReader?.cancel()
        portalReader = nil
        portalItems = []
        portalLoading = false
        portalUpdatedAt = nil
        read = read.filter { !$0.hasPrefix("portal:") }
    }

    func clearCachedData() {
        cacheRevision = UUID()
        refreshPending = false
        publicItems = []
        failures = []
        refreshedAt = nil
        defaults.removeObject(forKey: Self.snapshotKey)
        defaults.removeObject(forKey: "campus.notices.refreshedAt")
        let allowed = portalAllowed
        invalidatePortal()
        portalAllowed = allowed
    }

    func loadIfNeeded() async {
        if let refreshedAt, Date().timeIntervalSince(refreshedAt) < 10 * 60 { return }
        await refresh()
    }

    func refresh() async {
        async let publicPages: Void = refreshPublic()
        async let portal: Void = refreshPortal()
        _ = await (publicPages, portal)
    }

    private func refreshPublic() async {
        guard !loading else { return }
        let revision = cacheRevision
        loading = true
        defer {
            loading = false
            if refreshPending {
                refreshPending = false
                Task { await refreshPublic() }
            }
        }

        var updated: [String: [CampusNotice]] = [:]
        var failed: [String] = []
        let colleges = CampusNotice.CollegeSource.all.filter { collegeIDs.contains($0.id) }
        let knownIDs = Set(publicItems.map(\.id))
        await withTaskGroup(of: (id: String, name: String, college: Bool, items: [CampusNotice]?).self) { group in
            for source in CampusNotice.Source.publicSources {
                group.addTask { (source.rawValue, source.title, false, try? await CampusNotice.fetch(source, knownIDs: knownIDs)) }
            }
            for college in colleges {
                group.addTask { (college.id, college.shortName, true, try? await CampusNotice.fetchCollege(college)) }
            }
            for await result in group {
                if result.college, !collegeIDs.contains(result.id) { continue }
                if let notices = result.items { updated[result.id] = notices } else { failed.append(result.name) }
            }
        }
        guard !Task.isCancelled, revision == cacheRevision else { return }
        failures = failed.sorted()
        CampusDiagnostics.shared.record(.notices, failed.isEmpty ? .succeeded : (updated.isEmpty ? .network : .partial))

        if !updated.isEmpty {
            let current = updated.values.flatMap { $0 }
            let replaced = Set(current.map(\.id))
            let retained = publicItems.filter { notice in
                updated[notice.college?.id ?? notice.source.rawValue] == nil ||
                (notice.source == .education && !replaced.contains(notice.id))
            }
            var remainingEducation = 120
            publicItems = (current + retained).sorted {
                $0.date != $1.date ? $0.date > $1.date : $0.id > $1.id
            }.filter { notice in
                guard notice.source == .education else { return true }
                remainingEducation -= 1
                return remainingEducation >= 0
            }
            saveSnapshot()
        }
        if failed.isEmpty && !refreshPending {
            let now = Date()
            refreshedAt = now
            defaults.set(now, forKey: "campus.notices.refreshedAt")
        } else {
            refreshedAt = nil
            defaults.removeObject(forKey: "campus.notices.refreshedAt")
        }
    }

    func saveColleges(_ selection: Set<String>) {
        let list = CampusNotice.CollegeSource.all.filter { selection.contains($0.id) }.prefix(5).map(\.id)
        let chosen = Set(list)
        guard collegeIDs != chosen else { return }
        collegeIDs = chosen
        Self.persistCollegeIDs(chosen, defaults: defaults)
        refreshedAt = nil
        defaults.removeObject(forKey: "campus.notices.refreshedAt")
        publicItems.removeAll { $0.college.map { !chosen.contains($0.id) } ?? false }
        saveSnapshot()
        if loading {
            refreshPending = true
        } else {
            Task { await refreshPublic() }
        }
    }

    private func saveSnapshot() {
        if let data = try? JSONEncoder().encode(publicItems) { defaults.set(data, forKey: Self.snapshotKey) }
    }

    static func savedPublicItems(defaults: UserDefaults = .standard) -> [CampusNotice] {
        defaults.data(forKey: snapshotKey).flatMap { try? JSONDecoder().decode([CampusNotice].self, from: $0) } ?? []
    }

    static func savedCollegeIDs(defaults: UserDefaults = .standard) -> Set<String> {
        Set(defaults.stringArray(forKey: "campus.notices.colleges") ?? [])
    }

    static func persistCollegeIDs(_ ids: Set<String>, defaults: UserDefaults = .standard) {
        defaults.set(ids.sorted(), forKey: "campus.notices.colleges")
    }

    func markRead(_ notice: CampusNotice) {
        read.insert(notice.id)
        saveRead()
    }

    func markAllRead() {
        read.formUnion(items.map(\.id))
        saveRead()
    }

    private func saveRead() {
        defaults.set(read.filter { !$0.hasPrefix("portal:") }.sorted(), forKey: "campus.notices.read")
    }

    private func refreshPortal() async {
        guard portalAllowed, portalReader == nil else { return }
        let reader = CampusPortalReader(portal: .education)
        portalReader = reader
        portalLoading = true
        defer {
            if portalReader === reader {
                portalReader = nil
                portalLoading = false
            }
        }
        do {
            try await reader.load(CampusSchoolService.notices.url)
            let articles = try await reader.readSchoolService([CampusNotice].self, service: .notices,
                                                               script: Self.portalListScript, arguments: [:])
            guard portalReader === reader, !Task.isCancelled else { return }
            var seen: Set<String> = []
            portalItems = (articles + portalItems).filter { seen.insert($0.id).inserted }.prefix(120).map { $0 }
            portalUpdatedAt = .now
        } catch {
            guard portalReader === reader, !Task.isCancelled else { return }
            if (error as? CampusPortalError) == .signIn { portalItems = [] }
        }
    }

    private static let portalListScript = #"""
    const pack = (data = null, status = "") => JSON.stringify({
      data, login: status === "login", busy: status === "busy", unavailable: status === "network"
    });
    if (location.origin !== "https://i-haust-edu-cn-s.haust.edu.cn") return pack();
    const text = value => String(value ?? "").replace(/\s+/g, " ").trim();
    const load = async (source, id) => {
      const rows = [];
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 12000);
      try {
        for (let page = 1; page <= 2; page++) {
          const query = new URLSearchParams({kw:"", columnId:id, pageNo:String(page), pageSize:"20",
            loadContent:"false", loadPicContents:"true", sf_request_type:"ajax"});
          const response = await fetch("/portal-api/v3/cms/content/getColumncontents?" + query, {
            headers:{Accept:"application/json"}, credentials:"same-origin", redirect:"manual", signal:abort.signal
          });
          if (response.type === "opaqueredirect" || [401,403].includes(response.status)) return {status:"login"};
          if (response.status === 429) return {status:"busy"};
          if (!response.ok) return rows.length ? {rows} : {status:"network"};
          const body = (await response.text()).trim();
          if (body.startsWith("<") && /统一身份认证|请先登录|登录已过期/.test(body)) return {status:"login"};
          const payload = JSON.parse(body);
          if ([payload?.code,payload?.status].some(code => [302,401,403].includes(Number(code))) ||
              /请先登录|未登录|登录已过期/.test(text(payload?.message ?? payload?.msg))) return {status:"login"};
          const articles = payload?.data?.allContents;
          if (!Array.isArray(articles)) return rows.length ? {rows} : {status:"unexpected"};
          for (const article of articles) {
            const title = text(article?.title);
            const portalID = text(article?.id);
            const date = text(article?.releaseStartTime || article?.createTime).slice(0,10);
            const link = text(article?.url);
            if (!title || !portalID || !link) continue;
            let url;
            try { url = new URL(link, location.href); } catch { continue; }
            if (url.protocol === "http:" && url.hostname.endsWith(".haust.edu.cn")) url.protocol = "https:";
            if (url.protocol === "https:" && url.hostname.endsWith(".haust.edu.cn") &&
                !url.username && !url.password && !url.port) {
              rows.push({source, title, date, url:url.href, portalID, department:text(article?.releaseDeptName)});
            }
          }
          if (payload?.data?.totalPages != null ? page >= Number(payload.data.totalPages) : articles.length < 20) break;
        }
        return {rows};
      } catch {
        return rows.length ? {rows} : {status:"network"};
      } finally {
        clearTimeout(timer);
      }
    };
    const results = await Promise.all([load("school","remote-1120073"), load("news","remote-1120074")]);
    const valid = results.filter(result => result.rows);
    if (valid.length) return pack(valid.flatMap(result => result.rows));
    if (results.some(result => result.status === "login")) return pack(null,"login");
    if (results.some(result => result.status === "busy")) return pack(null,"busy");
    if (results.some(result => result.status === "network")) return pack(null,"network");
    return pack();
    """#
}

struct CampusNoticesView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @ObservedObject var controller: CampusNoticeController
    @State var selected: CampusNotice?
    @State private var filter: CampusNotice.Filter = .all
    @State private var query = ""
    @State private var searchOpen = false
    @FocusState private var searchFocused: Bool
    @State private var collegePicker = false

    var body: some View {
        ZStack {
            CampusBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if !controller.failures.isEmpty {
                        NoticeBanner("暂时无法更新\(controller.failures.joined(separator: "、"))")
                    }

                    if controller.refreshing && controller.items.isEmpty {
                        ProgressView("正在同步校园通知…").frame(maxWidth: .infinity).padding(.vertical, 28)
                    } else {
                        let matching = controller.items.filter { filter.includes($0, read: controller.read, query: query) }
                        if matching.isEmpty {
                            if filter != .all || !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                                EmptyCard(title: filter == .unread && query.isEmpty ? "没有未读通知" : "没有匹配的通知",
                                          sub: "可以更换搜索词或清除筛选。", icon: .bell)
                                Button("清除筛选") { filter = .all; query = "" }
                                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                            } else {
                                EmptyCard(title: "暂无通知", sub: "下拉或点击刷新重新同步。", icon: .bell)
                            }
                        } else {
                            Button("全部标为已读") { controller.markAllRead() }
                                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                                .disabled(controller.unreadCount == 0)
                                .frame(maxWidth: .infinity, alignment: .trailing)
                            noticeGroups(matching)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await controller.refresh() }
            .campusPinnedHeader(top: 16) {
                VStack(spacing: 8) {
                    CampusHeader(title: "校园通知", sub: "\(controller.unreadCount) 条未读",
                                 onBack: { dismiss() },
                                 onRefresh: { Task { await controller.refresh() } },
                                 refreshing: controller.refreshing,
                                 extra: {
                                     AnyView(HStack(spacing: 6) {
                                         HeaderIconButton(icon: .search, label: "搜索通知") {
                                             if searchOpen { closeSearch() }
                                             else { searchOpen = true }
                                         }
                                         HeaderIconButton(icon: .grid, label: "订阅学院") { collegePicker = true }
                                     })
                                 })
                    if searchOpen {
                        HStack(spacing: 8) {
                            CampusSearchField(placeholder: "搜索标题或发布部门", text: $query)
                                .focused($searchFocused)
                                .task { searchFocused = true }
                            Button("取消") { closeSearch() }
                                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                        }
                    }
                    channelFilters
                }
            }
        }
        .task { await controller.loadIfNeeded() }
        .onChange(of: controller.collegeIDs) { _, ids in
            if case .college(let id) = filter, !ids.contains(id) { filter = .all }
        }
        .sheet(isPresented: $collegePicker) {
            CollegeNoticePicker(selected: controller.collegeIDs, onSave: controller.saveColleges)
        }
        .sheet(item: $selected) { notice in
            CampusNoticeArticleView(notice: notice, controller: controller)
        }
    }

    private var channelFilters: some View {
        let core = CampusNotice.Source.publicSources.map { (CampusNotice.Filter.source($0), $0.title) }
        let colleges = CampusNotice.CollegeSource.all.filter { controller.collegeIDs.contains($0.id) }
            .map { (CampusNotice.Filter.college($0.id), $0.shortName) }
        let channels: [(CampusNotice.Filter, String)] = [(.all, "全部"), (.unread, "未读 \(controller.unreadCount)")] + core + colleges
        return ScrollView(.horizontal) {
            HStack(spacing: 7) {
                ForEach(channels, id: \.0) { channel, title in
                    Button {
                        Haptics.light()
                        filter = channel
                    } label: {
                        ChipLabel(title, selected: filter == channel)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(title)
                    .accessibilityIdentifier(filterID(channel))
                    .accessibilityAddTraits(filter == channel ? .isSelected : [])
                }
            }
        }
        .scrollIndicators(.hidden)
    }

    private func filterID(_ channel: CampusNotice.Filter) -> String {
        switch channel {
        case .all: return "notice-filter-all"
        case .unread: return "notice-filter-unread"
        case .source(let source): return "notice-filter-\(source.rawValue)"
        case .college(let id): return "notice-filter-college-\(id)"
        }
    }

    private func noticeGroups(_ notices: [CampusNotice]) -> some View {
        let calendar = CampusTeachingClock.calendar
        let now = Date()
        let today = calendar.dateComponents([.year, .month, .day], from: now)
        let weekAgo = calendar.dateComponents([.year, .month, .day], from: calendar.date(byAdding: .day, value: -7, to: now) ?? now)
        func dateKey(_ date: DateComponents) -> String {
            String(format: "%04d-%02d-%02d", date.year ?? 0, date.month ?? 0, date.day ?? 0)
        }
        let todayKey = dateKey(today), weekKey = dateKey(weekAgo)
        let groups = Dictionary(grouping: notices) {
            $0.date == todayKey ? 0 : ($0.date >= weekKey && $0.date < todayKey ? 1 : 2)
        }
        return LazyVStack(alignment: .leading, spacing: 8) {
            ForEach(groups.keys.sorted(), id: \.self) { index in
                Text(["今天", "近 7 天", "更早"][index])
                    .font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                    .accessibilityAddTraits(.isHeader)
                ForEach(groups[index] ?? []) { notice in
                    Button {
                        controller.markRead(notice)
                        show(notice)
                    } label: {
                        SurfaceCard(radius: 16, padding: 14) {
                            CampusNoticeRow(notice: notice, unread: !controller.read.contains(notice.id))
                        }
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
            }
        }
    }

    private func closeSearch() {
        searchFocused = false
        searchOpen = false
        query = ""
    }

    private func show(_ notice: CampusNotice) {
        selected = notice
    }
}

struct CampusNoticeRow: View {
    @Environment(\.theme) private var theme
    let notice: CampusNotice
    let unread: Bool
    var preview = false

    private var previewDate: String {
        let fields = notice.date.split(separator: "-")
        guard fields.count == 3, let month = Int(fields[1]), let day = Int(fields[2]),
              (1...12).contains(month), (1...31).contains(day) else { return notice.date }
        return "\(month)月\(day)日"
    }

    var body: some View {
        HStack(spacing: 9) {
            Circle()
                .fill(unread ? (preview ? theme.hueRose : theme.statusFault) : .clear)
                .frame(width: 6, height: 6)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(notice.title).font(.campus(preview ? 14.5 : 13.5, .semibold)).foregroundStyle(theme.ink)
                    .lineLimit(preview ? 1 : 2)
                let detail = preview ? [notice.sourceTitle, previewDate] : [notice.sourceTitle, notice.department ?? "", notice.date]
                Text(detail.filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.campus(preview ? 12.5 : 11.5)).foregroundStyle(theme.grey)
            }
            Spacer(minLength: 4)
            CampusIcon(.arrow, size: 14, color: theme.faint)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityValue(unread ? "未读" : "已读")
    }
}

private struct CollegeNoticePicker: View {
    @Environment(\.dismiss) private var dismiss
    @State private var selected: Set<String>
    @State private var query = ""
    let onSave: (Set<String>) -> Void

    init(selected: Set<String>, onSave: @escaping (Set<String>) -> Void) {
        _selected = State(initialValue: selected)
        self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            List {
                let collegeList = CampusNotice.CollegeSource.all
                let groups = collegeList.map(\.group).reduce(into: [String]()) { list, group in
                    if !list.contains(group) { list.append(group) }
                }
                ForEach(groups, id: \.self) { group in
                    let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
                    let entries = collegeList.filter { college in
                        college.group == group && (search.isEmpty ||
                            (college.fullName + college.shortName).localizedCaseInsensitiveContains(search))
                    }
                    if !entries.isEmpty {
                        Section(group) {
                            ForEach(entries) { college in
                                Button {
                                    if selected.contains(college.id) { selected.remove(college.id) }
                                    else if selected.count < 5 { selected.insert(college.id) }
                                } label: {
                                    HStack {
                                        Text(college.fullName).foregroundStyle(.primary)
                                        Spacer()
                                        if selected.contains(college.id) { Image(systemName: "checkmark.circle.fill") }
                                    }
                                    .contentShape(Rectangle())
                                }
                                .disabled(selected.count >= 5 && !selected.contains(college.id))
                                .accessibilityAddTraits(selected.contains(college.id) ? .isSelected : [])
                            }
                        }
                    }
                }
            }
            .searchable(text: $query, prompt: "搜索学院")
            .navigationTitle("订阅学院 · \(selected.count) / 5")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") { onSave(selected); dismiss() }
                }
            }
        }
    }
}
