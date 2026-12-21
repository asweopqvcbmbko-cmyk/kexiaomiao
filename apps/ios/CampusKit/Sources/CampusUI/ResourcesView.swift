import SwiftUI
import CampusDesign
import CampusCore

/// 资料 tab — 河科汇资料库. Public catalog endpoint (no auth):
/// `https://files.luoyangcampus.cn/catalog.json` — verified HTTP 200 on 2026-12-18.
@MainActor
public final class CatalogController: ObservableObject {
    @Published public var catalog: HekehuiCatalog.Catalog = HekehuiCatalog.fallbackCatalog()
    @Published public var loading = false
    @Published public var error: String?
    @Published public var source: String = "内置备用数据"
    @Published public var favorites: Set<String> {
        didSet { defaults.set(favorites.sorted(), forKey: "campus.resources.favorites") }
    }
    @Published public var gpaCourses: [GpaRules.Course] {
        didSet {
            if let data = try? JSONEncoder().encode(gpaCourses) {
                defaults.set(data, forKey: "campus.resources.gpaCourses")
            }
        }
    }

    private let defaults: UserDefaults
    private var etag: String?
    private var hasLoadedRemote = false
    private var refreshRevision = UUID()

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        favorites = Set(defaults.stringArray(forKey: "campus.resources.favorites") ?? [])
        gpaCourses = defaults.data(forKey: "campus.resources.gpaCourses")
            .flatMap { try? JSONDecoder().decode([GpaRules.Course].self, from: $0) } ?? GpaRules.defaultCourses
    }

    public func loadIfNeeded() async {
        if hasLoadedRemote { return }
        await refresh()
    }

    public func refresh() async {
        guard !loading else { return }
        let revision = refreshRevision
        loading = true
        defer { if revision == refreshRevision { loading = false } }
        error = nil
        var req = URLRequest(url: HekehuiCatalog.endpoint)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let etag { req.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        req.timeoutInterval = 12
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard revision == refreshRevision, !Task.isCancelled else { return }
            guard let http = resp as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            if http.statusCode == 304, hasLoadedRemote { return }
            guard http.statusCode == 200 else { throw URLError(.badServerResponse) }
            let decoded = try HekehuiCatalog.decode(data)
            catalog = decoded
            etag = http.value(forHTTPHeaderField: "ETag")
            hasLoadedRemote = true
            source = "远程目录 · 更新于 \(CatalogTime.short(decoded.updatedAt))"
        } catch {
            guard revision == refreshRevision, !Task.isCancelled else { return }
            self.error = hasLoadedRemote ? "暂时无法更新，当前显示上次同步的目录"
                                         : "远程资料目录暂不可用，当前显示内置备用数据"
        }
    }

    func clearCachedData() {
        refreshRevision = UUID()
        hasLoadedRemote = false
        etag = nil
        loading = false
        error = nil
        catalog = HekehuiCatalog.fallbackCatalog()
        source = "内置备用数据"
    }

    public func toggleFavorite(_ id: String) {
        if favorites.contains(id) { favorites.remove(id) } else { favorites.insert(id) }
    }
}

public struct ResourcesView: View {
    @Environment(\.theme) private var theme
    @ObservedObject public var controller: ChargeController
    @StateObject private var catalog: CatalogController
    @State private var tab: HubTab = .resources
    @State private var discipline: String = "全部"
    @State private var query: String = ""
    @State private var favoritesOnly = false
    @State private var selectedResource: HekehuiCatalog.ResourceItem?
    @State private var selectedArticle: HekehuiCatalog.AiNewsItem?
    @State private var articleCategory = "全部"
    @State private var articleQuery = ""
    @AppStorage("campus.resources.gpaScale") private var gpaScale = GpaScale.haust
    @State private var courseDraft: GpaCourseDraft?
    @State private var clearingCourses = false

    public enum HubTab: String, CaseIterable {
        case resources, ai, gpa, campus
        var label: String {
            switch self {
            case .resources: return "资料"
            case .ai: return "AI"
            case .gpa: return "GPA"
            case .campus: return "资讯"
            }
        }
    }

    public init(controller: ChargeController) {
        self.controller = controller
        _catalog = StateObject(wrappedValue: CatalogController())
    }

    init(controller: ChargeController, catalog: CatalogController) {
        self.controller = controller
        _catalog = StateObject(wrappedValue: catalog)
    }

    private let pageSize = 24
    @State private var visibleCount = 24



    public var body: some View {
        ZStack {
            CampusBackground()
            AdaptiveScroll {
                VStack(alignment: .leading, spacing: 10) {
                    CampusSegmented(options: [
                        (.resources, "\(HubTab.resources.label) (\(catalog.catalog.resources.count))"),
                        (.ai, "\(HubTab.ai.label) (\(catalog.catalog.aiNews.count))"),
                        (.gpa, HubTab.gpa.label),
                        (.campus, HubTab.campus.label)
                    ], selection: $tab, liquid: true)

                    HStack {
                        Text("河科汇 · 原生资料与工具")
                        Spacer(minLength: 6)
                        Text(catalog.source).multilineTextAlignment(.trailing)
                    }
                    .font(.campus(11.5)).foregroundStyle(theme.grey)

                    if let err = catalog.error {
                        NoticeBanner(err)
                    }

                    switch tab {
                    case .resources: resourcesSection
                    case .ai: aiSection
                    case .gpa: gpaSection
                    case .campus: campusSection
                    }
                    Color.clear.frame(height: 100)
                }
                .padding(.horizontal, 16)
            }
            .refreshable { await catalog.refresh() }
            .campusPinnedHeader(bottom: 10) {
                CampusHeader(title: "资料", sub: "河科汇 · 由 砚渡古今 维护",
                             onRefresh: { Task { await catalog.refresh() } },
                             refreshing: catalog.loading)
            }
        }
        .task { await catalog.loadIfNeeded() }
        .sheet(item: $selectedResource) { resource in
            ResourceDocumentPreview(resource: resource, catalog: catalog)
        }
        .sheet(item: $selectedArticle) { article in
            CatalogArticleView(article: article, catalog: catalog)
        }
        .sheet(item: $courseDraft) { draft in
            GpaCourseEditor(draft: draft) { course in
                if let index = catalog.gpaCourses.firstIndex(where: { $0.id == course.id }) {
                    catalog.gpaCourses[index] = course
                } else {
                    catalog.gpaCourses.insert(course, at: 0)
                }
            }
        }
        .confirmationDialog("清空已录入的课程？", isPresented: $clearingCourses, titleVisibility: .visible) {
            Button("清空课程", role: .destructive) { catalog.gpaCourses.removeAll() }
        }
    }

    // MARK: Resources

    private var filteredResources: [HekehuiCatalog.ResourceItem] {
        var items = catalog.catalog.resources
        if favoritesOnly { items = items.filter { catalog.favorites.contains($0.id) } }
        if discipline != "全部" { items = items.filter { $0.discipline == discipline } }
        let kw = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !kw.isEmpty {
            items = items.filter {
                "\($0.title) \($0.course ?? "") \($0.summary ?? "")".lowercased().contains(kw)
            }
        }
        return items
    }

    private var resourcesSection: some View {
        let items = filteredResources
        let shown = Array(items.prefix(visibleCount))
        return VStack(alignment: .leading, spacing: 10) {
            SurfaceCard(radius: 20, padding: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("学习资料").font(.campus(22, .bold)).foregroundStyle(theme.ink)
                        Spacer(minLength: 4)
                        Text("9 大学科 · \(items.count) / \(catalog.catalog.resources.count) 份")
                            .font(.campus(12)).foregroundStyle(theme.grey).monospacedDigit()
                    }
                    CampusSearchField(placeholder: "搜索课程讲义、词汇汇编或真题…", text: $query, height: 40)
                    AdaptiveHScroll(height: 36) {
                        HStack(spacing: 6) {
                            chip("全部学科", active: discipline == "全部") { discipline = "全部" }
                            ForEach(HekehuiCatalog.disciplines, id: \.self) { d in
                                chip(d, active: discipline == d) { discipline = d }
                            }
                        }
                    }
                    chip("星标收藏", active: favoritesOnly) { favoritesOnly.toggle() }
                }
            }

            if shown.isEmpty {
                EmptyCard(title: "没有匹配的资料", sub: "换个关键词或学科筛选试试。", icon: .folder)
            } else {
                LazyVStack(spacing: 10) {
                    ForEach(shown) { r in
                        resourceCard(r)
                    }
                }
                if items.count > shown.count {
                    Button {
                        visibleCount += pageSize
                    } label: {
                        Text("加载更多").font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                            .padding(.horizontal, 18).padding(.vertical, 9)
                            .background(theme.chip, in: Capsule())
                            .overlay(Capsule().stroke(theme.hairline, lineWidth: 1))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                    .frame(maxWidth: .infinity)
                    .padding(.top, 4)
                }
            }
        }
        .onChange(of: discipline) { visibleCount = pageSize }
        .onChange(of: query) { visibleCount = pageSize }
        .onChange(of: favoritesOnly) { visibleCount = pageSize }
    }

    private func chip(_ label: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(.campus(12, active ? .semibold : .medium))
                .foregroundStyle(active ? .white : theme.grey)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(active ? theme.iris : theme.card, in: Capsule())
                .overlay(Capsule().stroke(active ? Color.clear : theme.hairline, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func resourceCard(_ r: HekehuiCatalog.ResourceItem) -> some View {
        SurfaceCard(radius: Radius.card, padding: 14) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 6) {
                    if let ft = r.fileType?.uppercased() {
                        Text(ft).font(.campus(11, .bold))
                            .foregroundStyle(ft == "DOCX" ? AccentColors.docxPill : AccentColors.tabActiveLight)
                            .padding(.horizontal, 8).padding(.vertical, 2)
                            .background((ft == "DOCX" ? AccentColors.docxPill : AccentColors.tabActiveLight).opacity(0.14),
                                        in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                    }
                    if let d = r.discipline {
                        Text(d).font(.campus(11)).foregroundStyle(theme.grey)
                            .padding(.horizontal, 8).padding(.vertical, 2).background(theme.chip, in: Capsule())
                    }
                    Spacer()
                    Button { catalog.toggleFavorite(r.id) } label: {
                        let favored = catalog.favorites.contains(r.id)
                        Image(systemName: favored ? "star.fill" : "star")
                            .font(.system(size: 17)).foregroundStyle(favored ? theme.iris : theme.faint)
                            .frame(width: 36, height: 36)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(catalog.favorites.contains(r.id) ? "取消收藏" : "收藏资料")
                }
                Button {
                    selectedResource = r
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(r.title).font(.campus(15.5, .semibold)).foregroundStyle(theme.ink).lineLimit(2)
                        if let summary = r.summary, !summary.isEmpty {
                            Text(summary).font(.campus(12.5)).foregroundStyle(theme.grey).lineLimit(2)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Divider()
                HStack(spacing: 8) {
                    Text([r.course, r.materialType, r.year].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.campus(11.5)).foregroundStyle(theme.grey)
                    Spacer()
                    Text(HekehuiCatalog.formatBytes(r.fileSizeBytes))
                        .font(.campus(11)).foregroundStyle(theme.grey)
                }
            }
        }
    }

    // MARK: AI news

    private var aiSection: some View {
        let keyword = articleQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        let items = catalog.catalog.aiNews.filter { item in
            guard articleCategory == "全部" || item.category == articleCategory else { return false }
            if keyword.isEmpty { return true }
            return ([item.title, item.summary ?? "", item.category ?? ""] + (item.keyPoints ?? [])).contains {
                $0.localizedCaseInsensitiveContains(keyword)
            }
        }
        return VStack(alignment: .leading, spacing: 10) {
            SurfaceCard(radius: 20, padding: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 8) {
                        Text("AI 专区").font(.campus(22, .bold)).foregroundStyle(theme.ink)
                        Text("\(items.count) 篇").font(.campus(11.5, .semibold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(theme.irisTint, in: Capsule())
                    }
                    CampusSearchField(placeholder: "搜索 AI 知识、工具链或科研工作流…", text: $articleQuery, height: 40)
                    AdaptiveHScroll(height: 36) {
                        HStack(spacing: 6) {
                            ForEach(HekehuiCatalog.aiCategories, id: \.self) { category in
                                chip(category, active: articleCategory == category) { articleCategory = category }
                            }
                        }
                    }
                }
            }
            if items.isEmpty {
                EmptyCard(title: "当前分类或检索词下暂无文章", sub: "试试其他关键词。", icon: .sparkles)
            } else {
                LazyVStack(spacing: 10) {
                    ForEach(items) { item in
                        SurfaceCard(radius: Radius.card, padding: 14) {
                            VStack(alignment: .leading, spacing: 6) {
                                HStack(spacing: 6) {
                                    Text(item.category ?? "AI").font(.campus(11, .bold))
                                        .foregroundStyle(AccentColors.aiPill)
                                        .padding(.horizontal, 8).padding(.vertical, 2)
                                        .background(AccentColors.aiPill.opacity(0.14), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                                    Text(item.publishedAt ?? "").font(.campus(11)).foregroundStyle(theme.grey)
                                    Spacer()
                                    Button {
                                        catalog.toggleFavorite("ai:\(item.id)")
                                    } label: {
                                        let saved = catalog.favorites.contains("ai:\(item.id)")
                                        Image(systemName: saved ? "bookmark.fill" : "bookmark")
                                            .font(.system(size: 17)).foregroundStyle(saved ? theme.iris : theme.grey)
                                            .frame(width: 36, height: 36)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel(catalog.favorites.contains("ai:\(item.id)") ? "取消收藏文章" : "收藏文章")
                                }
                                Button {
                                    selectedArticle = item
                                } label: {
                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(item.title).font(.campus(15, .semibold)).foregroundStyle(theme.ink).lineLimit(3)
                                        if let summary = item.summary, !summary.isEmpty {
                                            Text(summary).font(.campus(12.5)).foregroundStyle(theme.grey).lineLimit(3)
                                        }
                                        if let first = item.keyPoints?.first {
                                            Text("· \(first)").font(.campus(12)).foregroundStyle(theme.slate).lineLimit(2)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        }
    }

    // MARK: GPA

    private var gpaSection: some View {
        let summary = GpaRules.summarize(catalog.gpaCourses)
        return VStack(alignment: .leading, spacing: 10) {
            Text("GPA 绩点计算器").font(.campus(22, .bold)).foregroundStyle(theme.ink)
            CampusSegmented(options: [(.haust, "5.0 制（河科大）"), (.standard, "4.0 制")], selection: $gpaScale)
            HStack(spacing: 8) {
                gpaStat(String(format: "%.3f", gpaScale == .haust ? summary.gpa5 : summary.gpa4), "加权平均 GPA", theme.iris)
                gpaStat(String(format: "%.1f", summary.totalCredits), "修读总学分", theme.ink)
                gpaStat(String(format: "%.1f", summary.avgScore), "加权平均分", theme.ink)
            }
            HStack {
                Button {
                    courseDraft = GpaCourseDraft()
                } label: {
                    Label("添加课程", systemImage: "plus")
                        .font(.campus(13, .semibold)).foregroundStyle(.white)
                        .padding(.horizontal, 13).padding(.vertical, 8)
                        .background(theme.iris, in: Capsule())
                }
                .buttonStyle(.plain)
                Spacer()
                Menu {
                    Button("恢复示例课程", systemImage: "arrow.counterclockwise") {
                        catalog.gpaCourses = GpaRules.defaultCourses
                    }
                    Button("清空课程", systemImage: "trash", role: .destructive) { clearingCourses = true }
                } label: {
                    Image(systemName: "ellipsis.circle").font(.system(size: 20)).foregroundStyle(theme.iris)
                        .frame(width: 44, height: 36)
                }
                .accessibilityLabel("课程选项")
            }
            if catalog.gpaCourses.isEmpty {
                EmptyCard(title: "暂无课程", sub: "添加一门课程开始计算。", icon: .book)
            }
            ForEach(catalog.gpaCourses) { c in
                SurfaceCard(radius: 16, padding: 12) {
                    HStack {
                        Button {
                            courseDraft = GpaCourseDraft(course: c)
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.name).font(.campus(13.5, .semibold)).foregroundStyle(theme.ink)
                                Text("\(c.credits.formatted()) 学分 · \(c.score.formatted()) 分")
                                    .font(.campus(11.5)).foregroundStyle(theme.grey)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("编辑课程")
                        Text(String(format: "%.2f", gpaScale.points(for: c.score)))
                            .font(.campus(18, .bold)).foregroundStyle(theme.iris).monospacedDigit()
                        Button(role: .destructive) {
                            catalog.gpaCourses.removeAll { $0.id == c.id }
                        } label: {
                            Image(systemName: "trash").foregroundStyle(theme.grey).frame(width: 36, height: 36)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("删除\(c.name)")
                    }
                }
            }
            let isExample = catalog.gpaCourses == GpaRules.defaultCourses
            Text(isExample ? "当前为示例课程。你可以编辑、清空，或录入自己的成绩。" : "课程和成绩保存在本机。")
                .font(.campus(11)).foregroundStyle(theme.grey)
        }
    }

    private func gpaStat(_ value: String, _ label: String, _ tint: Color) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.campus(22, .bold)).foregroundStyle(tint).monospacedDigit()
            Text(label).font(.campus(11)).foregroundStyle(theme.grey)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 12)
        .background(theme.chip, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    // MARK: Campus announcements

    private var campusSection: some View {
        let items = catalog.catalog.announcements
        return VStack(alignment: .leading, spacing: 10) {
            Text("河科汇目录公告 · \(items.count) 条").font(.campus(11.5)).foregroundStyle(theme.grey).padding(.horizontal, 4)
            Text("来自公开资料目录 files.luoyangcampus.cn，不等同于学校官方通知。")
                .font(.campus(11)).foregroundStyle(theme.grey).padding(.horizontal, 4)
            if items.isEmpty {
                EmptyCard(title: "暂无校园公告", sub: "稍后刷新同步。", icon: .bell)
            } else {
                ForEach(items) { a in
                    SurfaceCard(radius: Radius.card, padding: 14) {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 6) {
                                if let dept = a.department, !dept.isEmpty {
                                    Text(dept).font(.campus(11, .semibold)).foregroundStyle(theme.iris)
                                        .padding(.horizontal, 8).padding(.vertical, 2).background(theme.irisTint, in: Capsule())
                                }
                                Text(a.publishedAt ?? "").font(.campus(11)).foregroundStyle(theme.grey)
                                Spacer()
                            }
                            Text(a.title).font(.campus(14.5, .semibold)).foregroundStyle(theme.ink).lineLimit(2)
                            if let summary = a.summary, !summary.isEmpty {
                                Text(summary).font(.campus(12.5)).foregroundStyle(theme.grey).lineLimit(3)
                            }
                            if let src = a.sourceUrl,
                               let url = URL(string: src),
                               url.scheme?.lowercased() == "https",
                               url.host != nil,
                               url.user == nil,
                               url.password == nil {
                                Link(destination: url) {
                                    HStack(spacing: 3) {
                                        Text("查看原文").font(.campus(12.5, .semibold)).foregroundStyle(theme.iris)
                                        CampusIcon(.external, size: 13, color: theme.iris)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private struct CatalogArticleView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    let article: HekehuiCatalog.AiNewsItem
    @ObservedObject var catalog: CatalogController

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(article.title).font(.campus(22, .bold)).foregroundStyle(theme.ink)
                    Text([article.category, article.sourceName, article.publishedAt].compactMap { $0 }.joined(separator: " · "))
                        .font(.campus(12)).foregroundStyle(theme.grey)
                    if let summary = article.summary, !summary.isEmpty {
                        Text(summary).font(.campus(14, .medium)).foregroundStyle(theme.slate)
                    }
                    if let keyPoints = article.keyPoints, !keyPoints.isEmpty {
                        SurfaceCard(radius: 16, padding: 14) {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("要点").font(.campus(14, .bold)).foregroundStyle(theme.ink)
                                ForEach(Array(keyPoints.enumerated()), id: \.offset) { _, point in
                                    Label(point, systemImage: "checkmark.circle")
                                        .font(.campus(13)).foregroundStyle(theme.slate)
                                }
                            }
                        }
                    }
                    if let body = article.content, !body.isEmpty {
                        let text = (try? AttributedString(markdown: body, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
                            ?? AttributedString(body)
                        Text(text).font(.campus(14)).foregroundStyle(theme.ink).lineSpacing(4)
                    }
                    if let url = article.sourceUrl.flatMap(URL.init(string:)), url.scheme == "https" {
                        Link("查看来源", destination: url)
                            .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
            }
            .background(theme.ground)
            .navigationTitle("AI 专区")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        catalog.toggleFavorite("ai:\(article.id)")
                    } label: {
                        let saved = catalog.favorites.contains("ai:\(article.id)")
                        Label(saved ? "取消收藏" : "收藏", systemImage: saved ? "bookmark.fill" : "bookmark")
                    }
                }
            }
        }
    }
}

private enum GpaScale: String {
    case haust = "5.0"
    case standard = "4.0"

    func points(for score: Double) -> Double {
        self == .haust ? GpaRules.scoreToGpa5(score) : GpaRules.scoreToGpa4(score)
    }
}

private struct GpaCourseDraft: Identifiable {
    let id: String
    var name: String
    var credits: String
    var score: String
    let isNew: Bool

    init(course: GpaRules.Course? = nil) {
        id = course?.id ?? UUID().uuidString
        name = course?.name ?? ""
        credits = (course?.credits ?? 3).formatted()
        score = (course?.score ?? 85).formatted()
        isNew = course == nil
    }

    var course: GpaRules.Course? {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let parser = FloatingPointFormatStyle<Double>.number.parseStrategy
        guard !name.isEmpty,
              let creditValue = try? parser.parse(credits), creditValue.isFinite, creditValue > 0,
              let scoreValue = try? parser.parse(score), scoreValue.isFinite else { return nil }
        return GpaRules.Course(id: id, name: name, credits: min(20, max(0.5, creditValue)),
                               score: min(100, max(0, scoreValue)))
    }
}

private struct GpaCourseEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State var draft: GpaCourseDraft
    let onSave: (GpaRules.Course) -> Void

    var body: some View {
        NavigationStack {
            Form {
                TextField("课程名称", text: $draft.name)
                LabeledContent("学分") {
                    TextField("0.5–20", text: $draft.credits)
                        #if os(iOS)
                        .keyboardType(.decimalPad)
                        #endif
                }
                LabeledContent("成绩") {
                    TextField("0–100", text: $draft.score)
                        #if os(iOS)
                        .keyboardType(.decimalPad)
                        #endif
                }
            }
            .navigationTitle(draft.isNew ? "添加课程" : "编辑课程")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        guard let course = draft.course else { return }
                        onSave(course)
                        dismiss()
                    }
                    .disabled(draft.course == nil)
                }
            }
        }
    }
}

enum CatalogTime {
    /// `2026-12-18T12:03:03+08:00` → `12/18 12:03`（与 kexiaomiao syncTime 口径一致）
    static func short(_ iso: String?) -> String {
        guard let iso, let ms = ChargeRules.parseISO8601Millis(iso) else { return "未知" }
        let d = Date(timeIntervalSince1970: Double(ms) / 1000)
        let f = DateFormatter()
        f.locale = Locale(identifier: "zh_CN")
        f.dateFormat = "M/d HH:mm"
        return f.string(from: d)
    }
}
