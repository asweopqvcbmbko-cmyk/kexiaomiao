import SwiftUI
import CampusDesign
import CampusCore

// MARK: - Tabs (kexiaomiao v0.3.8 NAV: 首页 / 学习通 / 资料 / 充电桩 / 我的)

public enum CampusTab: Int, CaseIterable, Identifiable, Sendable {
    case home, study, resources, chargers, profile
    public var id: Int { rawValue }

    public var title: String {
        switch self {
        case .home: return "首页"
        case .study: return "学习通"
        case .resources: return "资料"
        case .chargers: return "充电桩"
        case .profile: return "我的"
        }
    }

    public var icon: CampusIconName {
        switch self {
        case .home: return .home
        case .study: return .book
        case .resources: return .folder
        case .chargers: return .bolt
        case .profile: return .user
        }
    }
}

/// IA conflict note (CONTRACT §2.1 vs kexiaomiao v0.3.8 / Android):
/// kexiaomiao is business truth (CONTRACT §1.0 + §13.5), so the native shell ships
/// the 5-tab IA. Set `fourTabFallback` to true to render the stale 4-tab contract layout.
public struct TabConfiguration: Sendable {
    public var fourTabFallback: Bool

    /// kexiaomiao v0.3.8 NAV (default): 首页 / 学习通 / 资料 / 充电桩 / 我的
    public static let kexiaomiaoFiveTab = TabConfiguration(fourTabFallback: false)
    /// Stale CONTRACT §2.1 layout: 首页 / 学习 / 我的 (charging reached from the Home tile).
    public static let contractFourTab = TabConfiguration(fourTabFallback: true)

    public init(fourTabFallback: Bool = false) { self.fourTabFallback = fourTabFallback }

    public var tabs: [CampusTab] {
        fourTabFallback ? [.home, .study, .profile] : CampusTab.allCases
    }
}

// MARK: - Floating glass tab bar (kexiaomiao `.mobile-nav`)

public struct FloatingGlassTabBar: View {
    @Environment(\.theme) private var theme
    public let tabs: [CampusTab]
    @Binding public var selection: CampusTab
    public let onSelect: (CampusTab) -> Void

    public init(tabs: [CampusTab], selection: Binding<CampusTab>, onSelect: @escaping (CampusTab) -> Void) {
        self.tabs = tabs
        self._selection = selection
        self.onSelect = onSelect
    }

    public var body: some View {
        LiquidSelector(options: tabs, selection: selection, style: .dock, height: 51,
                       supportsRefraction: true, onSelect: onSelect) { tab, active in
            let color = active ? (theme.isDark ? AccentColors.tabActiveDark : AccentColors.tabActiveLight)
                : (theme.isDark ? AccentColors.tabInactiveDark : AccentColors.tabInactiveLight)
            VStack(spacing: 3) {
                CampusIcon(tab.icon, size: 22, color: color, lineWidth: 1.85)
                    .frame(height: 23)
                Text(tab.title).font(.campus(11.5, active ? .bold : .medium))
                    .foregroundStyle(color)
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            .accessibilityLabel(tab.title)
        }
        .padding(.horizontal, Space.side)
        .padding(.bottom, 6)
    }
}

// MARK: - App root

public struct CampusRootView: View {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @StateObject private var controller: ChargeController
    @StateObject private var catalog = CatalogController()
    @StateObject private var study = StudyController()
    @StateObject private var notices = CampusNoticeController()
    @StateObject private var academic = AcademicController()
    @StateObject private var updates = CampusReleaseController()
    @State private var releaseReminder: CampusReleaseController.Notice?
    @State private var showReleaseReminder = false
    @State private var showReleaseNotes = false
    @State private var academicDestination: AcademicDestination?
    @AppStorage("campus.onboarding.completed") private var onboardingCompleted = false
    @State private var showOnboardingForQA = ProcessInfo.processInfo.arguments.contains("-showOnboarding")
    @State public var tab: CampusTab = .home
    @State private var chargerOpenKey: String?
    @State private var requestedPort: ChargePortRoute?
    @State private var openCardsRequest: UUID?
    @State private var openNoticesRequest: UUID?
    #if os(iOS)
    @AppStorage(CampusNoticeDigest.openRequestKey) private var pendingNoticeRequest = ""
    @AppStorage(CampusAcademicReminders.reviewKey) private var examReviewReminders = false
    @AppStorage(CampusAcademicReminders.openRequestKey) private var pendingAcademicRequest = ""
    @AppStorage(CampusClassLiveActivity.key) private var liveClasses = false
    @AppStorage(CampusAcademicReminders.courseLeadKey) private var classLeadMinutes = 15
    #endif
    @State private var classroomFocus: CampusRoomFocus?
    @State private var academicRoute: AcademicCourseRoute?
    @State private var showClassFocusHelp = false
    @State private var profileSubpage = false
    public var configuration: TabConfiguration

    private enum AcademicDestination: Identifiable {
        case login
        case section(AcademicSection)

        var id: String {
            switch self {
            case .login: return "login"
            case .section(let section): return section.rawValue
            }
        }
    }

    public init(controller: ChargeController, configuration: TabConfiguration = TabConfiguration(), initialTab: CampusTab = .home) {
        _controller = StateObject(wrappedValue: controller)
        self.configuration = configuration
        self._tab = State(initialValue: initialTab)
    }

    public var body: some View {
        #if os(iOS)
        if showOnboardingForQA || (!onboardingCompleted && !ProcessInfo.processInfo.arguments.contains("-demoFixtures")) {
            CampusOnboarding { outcome in
                if outcome == .demo { controller.loadDemoFixtures() }
                showOnboardingForQA = false
                onboardingCompleted = true
                if outcome == .bind { showAcademic(.account) }
            }
        } else {
            mainView
        }
        #else
        mainView
        #endif
    }

    private var tabContent: some View {
        Group {
            switch tab {
            case .home:
                HomeView(controller: controller, onOpenChargers: { switchTab(.chargers) },
                         onOpenResources: { openResources(.resources) }, onOpenStation: { key in
                             switchTab(.chargers)
                             chargerOpenKey = key
                         }, openCardsRequest: openCardsRequest, portalNoticesAllowed: academic.connected,
                         openNoticesRequest: openNoticesRequest, notices: notices,
                         onOpenGrades: { openResources(.gpa) })
                    .environment(\.academicController, academic)
                    .environment(\.openAcademic, showAcademic)
                    .environment(\.campusRoomFocus, classroomFocus)
            case .study:
                StudyHomeView(controller: study, academic: academic)
            case .resources:
                ResourcesView(controller: controller, catalog: catalog, study: study, academic: academic)
            case .chargers:
                ChargersView(controller: controller, openKey: $chargerOpenKey, requestedPort: requestedPort, onRefresh: {})
            case .profile:
                ProfileView(controller: controller, updates: updates, studyConnected: study.connected,
                            study: study, notices: notices, catalog: catalog,
                            onSubpageChange: { profileSubpage = $0 })
                    .environment(\.academicController, academic)
                    .environment(\.openAcademic, showAcademic)
            }
        }
    }

    private var tabStage: some View {
        ZStack(alignment: .bottom) {
            CampusBackground()
            tabContent
            .id(tab)
            .transition(.asymmetric(
                insertion: .opacity.combined(with: .offset(y: reduceMotion ? 0 : 8)),
                removal: .opacity
            ))
            .frame(maxWidth: .infinity, maxHeight: .infinity)

        }
        .animation(reduceMotion ? nil : Motion.quick, value: chargerOpenKey)
        .overlay {
            Color.clear
                .allowsHitTesting(false)
                .overlay(alignment: .bottom) {
                    let showingStation = tab == .chargers &&
                        controller.state.value?.contains(where: { $0.key == chargerOpenKey }) == true
                    if !(tab == .profile && profileSubpage) && !showingStation {
                        FloatingGlassTabBar(tabs: configuration.tabs, selection: $tab, onSelect: switchTab)
                            .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    }
                }
                .ignoresSafeArea(.keyboard, edges: .bottom)
        }
    }

    private var mainView: some View {
        tabStage
        .onOpenURL { url in
            #if os(iOS)
            if url == CampusClassActivityAttributes.focusHelpURL {
                showClassFocusHelp = true
                return
            }
            #endif
            if let route = ChargePortRoute(url: url) {
                switchTab(.chargers)
                requestedPort = route
                chargerOpenKey = route.station
            } else if url.scheme == "kexiaomiao", url.host == "academic", url.path == "/schedule" {
                academicRoute = AcademicCourseRoute(url: url)
                showAcademic(.schedule)
            } else if url.scheme == "kexiaomiao", url.host == "home", url.path == "/cards" {
                switchTab(.home)
                openCardsRequest = UUID()
            }
        }
        .onChange(of: tab) { _, value in
            if value != .home {
                openCardsRequest = nil
                openNoticesRequest = nil
                classroomFocus = nil
            }
        }
        #if os(iOS)
        .onChange(of: pendingNoticeRequest, initial: true) { _, request in
            guard !request.isEmpty else { return }
            pendingNoticeRequest = ""
            switchTab(.home)
            openNoticesRequest = UUID()
        }
        .onChange(of: pendingAcademicRequest, initial: true) { _, request in
            guard !request.isEmpty else { return }
            pendingAcademicRequest = ""
            if request == "study" {
                academicDestination = nil
                switchTab(.study)
            } else if request == "resources" || request == "grades" {
                openResources(request == "grades" ? .gpa : .resources)
            } else if request == "power" {
                academicDestination = nil
                switchTab(.home)
                openCardsRequest = UUID()
            } else if let section = AcademicSection(rawValue: request) {
                academicRoute = nil
                showAcademic(section)
            }
        }
        #endif
        .onChange(of: chargerOpenKey) { _, key in
            if key == nil || key != requestedPort?.station { requestedPort = nil }
        }
        .animation(reduceMotion ? nil : Motion.quick, value: profileSubpage)
        .alert(releaseReminder?.title ?? "软件更新", isPresented: $showReleaseReminder, presenting: releaseReminder) { notice in
            switch notice.channel {
            case .appStore(let url): Button("打开 App Store") { openURL(url) }
            case .selfSign(let url): Button("下载新版 IPA") { openURL(url) }
            case .upstream: EmptyView()
            }
            Button("查看更新说明") { showReleaseNotes = true }
            Button("稍后", role: .cancel) {}
        } message: { notice in
            Text(notice.message)
        }
        .alert("上课勿扰", isPresented: $showClassFocusHelp) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text("从屏幕右上角下滑打开控制中心，点「专注模式 → 勿扰模式」。点「勿扰模式」旁的更多选项可设置开启时长。")
        }
        .sheet(isPresented: $showReleaseNotes) {
            NavigationStack {
                ScrollView { CampusUpdatesView(updates: updates).padding(16) }
                    .background(CampusBackground())
                    .navigationTitle("软件更新")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("关闭") { showReleaseNotes = false } }
                    }
            }
        }
        #if os(iOS)
        .fullScreenCover(item: $academicDestination, onDismiss: { academicRoute = nil }) { destination in
            academicContent(destination)
        }
        .task(id: scenePhase == .active ? [liveClasses ? 1 : 0, classLeadMinutes] : []) {
            guard scenePhase == .active, !controller.demoFixtures,
                  !ProcessInfo.processInfo.arguments.contains("-demoFixtures") else { return }
            if liveClasses {
                while !Task.isCancelled {
                    await CampusClassLiveActivity.shared.refresh(allowStarting: true)
                    do { try await Task.sleep(for: .seconds(30)) } catch { return }
                }
            } else {
                await CampusClassLiveActivity.shared.clearSchedule(keepingPreview: true)
                CampusAcademicReminders.shared.reschedule()
            }
        }
        #else
        .sheet(item: $academicDestination, onDismiss: { academicRoute = nil }) { destination in
            academicContent(destination)
        }
        #endif
        .task { if !controller.demoFixtures { await academic.restoreIfNeeded() } }
        #if os(iOS)
        .task(id: examReviewReminders) {
            if examReviewReminders && !controller.demoFixtures { await catalog.loadIfNeeded() }
        }
        #endif
        .onChange(of: academic.connected) { _, connected in
            if !connected { notices.invalidatePortal() }
        }
        .task(id: scenePhase) {
            guard scenePhase == .active, !showReleaseReminder, !showReleaseNotes,
                  !controller.demoFixtures, !ProcessInfo.processInfo.arguments.contains("-demoFixtures"),
                  let release = await updates.checkOnLaunch(), academicDestination == nil else { return }
            updates.markReminded(release)
            releaseReminder = release
            showReleaseReminder = true
        }
        .task {
            await controller.loadIfNeeded()
            await controller.syncActions()
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-tabChargers") { tab = .chargers }
            if args.contains("-openStation"), let first = controller.state.value?.first {
                let row = controller.fixtureStation ?? first
                chargerOpenKey = row.key
            }
        }
    }

    private func openResources(_ section: ResourcesView.HubTab) {
        academicDestination = nil
        catalog.selectedTab = section
        switchTab(.resources)
    }

    private func showAcademic(_ section: AcademicSection) {
        academicDestination = section == .account && !academic.canSync ? .login : .section(section)
    }

    @ViewBuilder private func academicContent(_ destination: AcademicDestination) -> some View {
        switch destination {
        case .login:
            AcademicLoginView(controller: academic)
        case .section(let section):
            AcademicView(controller: academic, section: section, route: $academicRoute, onLocateRoom: locateAcademicRoom)
        }
    }

    private func locateAcademicRoom(_ room: String) {
        academicDestination = nil
        openCardsRequest = nil
        switchTab(.home)
        classroomFocus = CampusRoomFocus(room: room)
    }

    private func switchTab(_ next: CampusTab) {
        guard next != tab else { return }
        withAnimation(reduceMotion ? nil : Motion.page) {
            tab = next
        }
        if next != .resources { catalog.selectedTab = .resources }
        if next != .chargers { chargerOpenKey = nil }
        if next != .profile { profileSubpage = false }
        controller.clearSite()
    }

}

// MARK: - Theme host (light / dark / system)

public enum CampusThemeMode: String, CaseIterable, Sendable {
    case light, dark, system
    public var label: String {
        switch self {
        case .light: return "浅色"
        case .dark: return "深色"
        case .system: return "跟随系统"
        }
    }
}

public struct CampusThemeHost<Content: View>: View {
    @Environment(\.colorScheme) private var systemScheme
    public var mode: CampusThemeMode
    let content: Content
    public init(mode: CampusThemeMode = .system, @ViewBuilder content: () -> Content) {
        self.mode = mode
        self.content = content()
    }
    public var body: some View {
        let dark = mode == .dark || (mode == .system && systemScheme == .dark)
        content
            .campusTheme(dark ? .dark : .light)
            .preferredColorScheme(mode == .system ? nil : (dark ? .dark : .light))
            .environment(\.campusIsDark, dark)
    }
}

private struct CampusIsDarkKey: EnvironmentKey { static let defaultValue = false }
public extension EnvironmentValues {
    var campusIsDark: Bool {
        get { self[CampusIsDarkKey.self] }
        set { self[CampusIsDarkKey.self] = newValue }
    }
}
