import SwiftUI
import CoreLocation
import CampusDesign
import CampusCore
#if os(iOS)
import UIKit
#endif

/// 校园离线地图与可上滑打开的首页卡片。
public struct HomeView: View {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.academicController) private var academic
    @Environment(\.openAcademic) private var openAcademic
    @Environment(\.campusRoomFocus) private var roomFocus
    @Environment(\.openURL) private var openURL
    @State private var campusCardOpen = false
    @State private var classrooms: ClassroomDestination?
    @State private var pickupOpen = false
    @State private var mentorsOpen = false
    @State private var foodOpen = false
    @State private var fitnessOpen = false
    @State private var powerOpen = false
    @State private var mapShortcutsOpen = false
    @SceneStorage("campus.home.cardsWasOpen") private var cardsWasOpen = false
    @SceneStorage("campus.home.toolsPage") private var cardPage = CardPage.common
    @AppStorage("campus.home.pinnedModules") private var savedPins = Self.defaultPins
    private static let defaultPins = "focus,exam,notices,schedule,power,chargers,card"
    @ObservedObject public var controller: ChargeController
    public var onOpenChargers: () -> Void
    public var onOpenResources: () -> Void
    private let onOpenGrades: () -> Void
    private var onOpenStation: ((String) -> Void)?

    @State private var now = Date()
    @State private var sheetOpen = false
    @Namespace private var cardsScrollSpace
    public var initiallyOpenSheet: Bool = false
    private var openCardsRequest: UUID?
    private var openNoticesRequest: UUID?
    private var portalNoticesAllowed: Bool
    @AppStorage("campus.home.mapCampus") private var campus = "kaiyuan"
    @State private var viewMode = CampusMapMode.oblique
    @StateObject private var mapLocation = CampusMapLocation()
    @State private var userLocation: CampusCoordinate?
    @State private var locationAccuracy: Double?
    @State private var locateRequest = 0
    @State private var mapMessage: String?
    @StateObject private var notices: CampusNoticeController
    @StateObject private var localDormElectricity = DormElectricityController()
    @StateObject private var localAirconElectricity = AirconElectricityController()
    @State private var noticesOpen = false
    @State private var openedNotice: CampusNotice?
    @State private var selectedPlace: CampusPlace?
    @State private var expandedPoi: MapCategory?
    @Namespace private var mapCategoryMotion
    @State private var searchOpen = false
    @State private var mapQuery = ""
    @FocusState private var mapSearchFocused: Bool

    private enum CardPage: String, CaseIterable {
        case common, tools
        var label: String { self == .common ? "常用" : "工具" }
        var accessibilityLabel: String { self == .common ? "常用卡片页" : "工具页" }
    }

    private enum CardModule: String, CaseIterable, Identifiable {
        static let academicCards: [Self] = [.focus, .exam, .notices, .schedule]
        case focus, exam, notices, schedule, power, chargers, card
        case food, classrooms, mentors, hekehui, guide, grades, fitness

        var id: Self { self }
        var title: String {
            switch self {
            case .focus: return "下一节课"
            case .exam: return "考试"
            case .notices: return "校园通知"
            case .schedule: return "课表"
            case .power: return "宿舍电费"
            case .chargers: return "充电桩"
            case .card: return "校园卡"
            case .food: return "今天吃什么"
            case .classrooms: return "空闲教室"
            case .mentors: return "导师查询"
            case .hekehui: return "河科汇"
            case .guide: return "生存指北"
            case .grades: return "成绩与绩点"
            case .fitness: return "体质测试"
            }
        }

        var icon: CampusIconName {
            switch self {
            case .focus: return .clock
            case .exam, .grades: return .cap
            case .notices: return .bell
            case .schedule: return .calendar
            case .power: return .air
            case .chargers: return .bolt
            case .card: return .card
            case .food: return .sparkles
            case .classrooms: return .grid
            case .mentors: return .user
            case .hekehui: return .sparkles
            case .guide: return .book
            case .fitness: return .heart
            }
        }

        var toolLabel: String { self == .grades ? "成绩绩点" : title }

        var palette: (light: String, deep: String, ink: String, night: String) {
            switch self {
            case .food: return ("#fef3c7", "#fde68a", "#b66209", "#fbbf24")
            case .classrooms, .schedule: return ("#e0f2fe", "#bae6fd", "#0677ac", "#38bdf8")
            case .hekehui, .fitness, .exam, .notices: return ("#ffe4e6", "#fecdd3", "#c72149", "#fb7185")
            case .guide, .chargers: return ("#ccfbf1", "#99f6e4", "#0a8176", "#2dd4bf")
            case .power, .card: return ("#ffedd5", "#fed7aa", "#bb5216", "#fb923c")
            case .focus, .grades, .mentors: return ("#e0e7ff", "#c7d2fe", "#5244d0", "#a5b4fc")
            }
        }

        var detail: String {
            switch self {
            case .food: return "校内外美食、分类抽签和投稿"
            case .classrooms: return "按教学楼与节次查自习教室"
            case .mentors: return "按学院和研究方向查询公开导师信息"
            case .hekehui: return "学习资料与投稿共建"
            case .guide: return "报到、选课、校园网与生活服务"
            case .grades: return "同步教务成绩 · 期末绩点推算"
            case .fitness: return "官方成绩、国家标准测算与年度安排"
            case .card: return "查询当前账户余额"
            default: return ""
            }
        }
    }

    private enum MapCategory: String {
        case express, bath, charger

        var title: String {
            switch self {
            case .express: return "快递"
            case .bath: return "澡堂"
            case .charger: return "充电桩"
            }
        }
    }

    public init(controller: ChargeController, onOpenChargers: @escaping () -> Void,
                onOpenResources: @escaping () -> Void, initiallyOpenSheet: Bool = false,
                onOpenStation: ((String) -> Void)? = nil, openCardsRequest: UUID? = nil,
                portalNoticesAllowed: Bool = false, openNoticesRequest: UUID? = nil) {
        self.init(controller: controller, onOpenChargers: onOpenChargers, onOpenResources: onOpenResources,
                  initiallyOpenSheet: initiallyOpenSheet, onOpenStation: onOpenStation, openCardsRequest: openCardsRequest,
                  portalNoticesAllowed: portalNoticesAllowed, openNoticesRequest: openNoticesRequest,
                  notices: CampusNoticeController())
    }

    init(controller: ChargeController, onOpenChargers: @escaping () -> Void,
         onOpenResources: @escaping () -> Void, initiallyOpenSheet: Bool = false,
         onOpenStation: ((String) -> Void)? = nil, openCardsRequest: UUID? = nil,
         portalNoticesAllowed: Bool = false, openNoticesRequest: UUID? = nil, notices: CampusNoticeController,
         onOpenGrades: (() -> Void)? = nil) {
        self.controller = controller
        self.onOpenChargers = onOpenChargers
        self.onOpenResources = onOpenResources
        self.onOpenGrades = onOpenGrades ?? onOpenResources
        self.initiallyOpenSheet = initiallyOpenSheet
        self.onOpenStation = onOpenStation
        self.openCardsRequest = openCardsRequest
        self.openNoticesRequest = openNoticesRequest
        self.portalNoticesAllowed = portalNoticesAllowed
        _notices = StateObject(wrappedValue: notices)
        _sheetOpen = State(initialValue: initiallyOpenSheet || openCardsRequest != nil)
    }

    private var calendar: Calendar { TimetableEntry.calendar }
    private var weekdayText: String {
        ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][calendar.component(.weekday, from: now) - 1]
    }
    private var dateText: String {
        "\(calendar.component(.month, from: now))月\(calendar.component(.day, from: now))日"
    }

    private var teachingWeek: Int? {
        academic?.teachingWeek(at: now) ?? CampusTeachingClock.stableCalendarWeek(at: now)
    }

    private var rows: [StationRow] { controller.state.value ?? [] }
    private var dormElectricity: DormElectricityController { academic?.dormElectricity ?? localDormElectricity }
    private var airconElectricity: AirconElectricityController { academic?.airconElectricity ?? localAirconElectricity }
    private var mapData: CampusMapData { .map(for: campus) }
    private var campusRows: [StationRow] { rows.filter { CampusMapData.chargerCampus(for: $0) == campus } }

    private var chargerPlaces: [CampusPlace] {
        mapData.chargerPlaces(rows: rows, campus: campus)
    }

    private var allPlaces: [CampusPlace] {
        mapData.places + chargerPlaces
    }

    private var visiblePlaces: [CampusPlace] {
        let q = mapQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !q.isEmpty {
            return allPlaces.filter { "\($0.name) \(mapData.categoryLabel($0.category)) \($0.badge ?? "")".lowercased().contains(q) }
        }
        if let expandedPoi { return places(in: expandedPoi) }
        return allPlaces.filter { $0.category != "express" && $0.category != "bath" && !$0.isCharger }
    }

    private var searchResults: [CampusPlace] {
        let q = mapQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return [] }
        return allPlaces.filter { "\($0.name) \(mapData.categoryLabel($0.category))".lowercased().contains(q) }
            .prefix(8).map { $0 }
    }

    public var body: some View {
        ZStack {
            // 1) Map layer
            CampusMapCanvas(data: mapData, places: visiblePlaces, selected: selectedPlace, mode: viewMode,
                            userLocation: userLocation, locationAccuracy: locationAccuracy, locateRequest: locateRequest,
                            onSelect: selectPlace, onTapEmpty: closeMapOverlays)
                .id(campus)
                .ignoresSafeArea()
                .opacity(sheetOpen ? 0 : 1)
                .allowsHitTesting(!sheetOpen)
                .accessibilityHidden(sheetOpen)

            // 2) Map topbar
            VStack(alignment: .leading, spacing: 8) {
                mapTopRow
                if searchOpen {
                    searchResultsCard
                } else {
                    mapTopBody
                }
                Spacer()
            }
            .padding(.horizontal, 14)
            .padding(.top, 6)
            .opacity(sheetOpen ? 0 : 1)
            .allowsHitTesting(!sheetOpen)
            .offset(y: sheetOpen ? -56 : 0)
            .animation(Motion.spring, value: sheetOpen)

            // 3) Map bottom dock
            VStack {
                Spacer()
                mapDock
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 84)
            .opacity(sheetOpen ? 0 : 1)
            .allowsHitTesting(!sheetOpen)
            .offset(y: sheetOpen ? 28 : 0)
            .animation(Motion.spring, value: sheetOpen)
            .simultaneousGesture(DragGesture(minimumDistance: 12).onEnded { value in
                if !sheetOpen && value.translation.height < -50 &&
                    abs(value.translation.height) > abs(value.translation.width) {
                    Haptics.light()
                    withAnimation(Motion.spring) { sheetOpen = true }
                }
            })

            // 4) Full-screen sheet
            if sheetOpen {
                sheetView
                    .transition(.move(edge: .bottom))
            }
        }
        .onAppear { if initiallyOpenSheet || cardsWasOpen { sheetOpen = true } }
        .onChange(of: sheetOpen) { _, value in cardsWasOpen = value }
        .onChange(of: openCardsRequest) { _, request in
            if request != nil { withAnimation(Motion.spring) { sheetOpen = true } }
        }
        .onChange(of: openNoticesRequest, initial: true) { _, request in
            if request != nil { openNotices() }
        }
        .onChange(of: roomFocus, initial: true) { _, request in
            guard let request else { return }
            withAnimation(Motion.spring) { sheetOpen = false }
            if let building = CampusMapData.classroomBuilding(named: request.room, preferredCampus: campus) {
                campus = building.campus
                selectPlace(building.place)
            } else {
                closeMapOverlays()
                mapMessage = "离线校园地图没有匹配到「\(request.room)」。"
            }
        }
        .task {
            now = Date()
            await controller.loadIfNeeded()
        }
        .task { await notices.loadIfNeeded() }
        .task(id: portalNoticesAllowed) { await notices.setPortalAllowed(portalNoticesAllowed) }
        .sheet(isPresented: $noticesOpen, onDismiss: { openedNotice = nil }) {
            CampusNoticesView(controller: notices, selected: openedNotice)
        }
        #if os(iOS)
        .fullScreenCover(isPresented: $campusCardOpen) { campusCardContent }
        .fullScreenCover(item: $classrooms, content: classroomContent)
        #else
        .sheet(isPresented: $campusCardOpen) { campusCardContent }
        .sheet(item: $classrooms, content: classroomContent)
        #endif
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { now = .now }
        }
        .sheet(isPresented: $pickupOpen) { PickupCodeView() }
        #if os(iOS)
        .fullScreenCover(isPresented: $mentorsOpen) { CampusMentorsView() }
        .fullScreenCover(isPresented: $foodOpen) { CampusFoodView() }
        .fullScreenCover(isPresented: $fitnessOpen) { CampusFitnessView(academic: academic ?? AcademicController()) }
        #else
        .sheet(isPresented: $mentorsOpen) { CampusMentorsView() }
        .sheet(isPresented: $foodOpen) { CampusFoodView() }
        .sheet(isPresented: $fitnessOpen) { CampusFitnessView(academic: academic ?? AcademicController()) }
        #endif
        .sheet(isPresented: $powerOpen) {
            NavigationStack {
                ScrollView {
                    HomePowerCard(controller: dormElectricity, aircon: airconElectricity).padding(16)
                }
                .navigationTitle("宿舍电费")
                .toolbar { Button("完成") { powerOpen = false } }
            }
        }
        .onChange(of: mapLocation.fix) { _, fix in
            guard let fix else { return }
            showLocation(fix)
        }
        .onChange(of: mapLocation.error) { _, error in
            if let error { mapMessage = error }
        }
        .alert("校园地图", isPresented: Binding(
            get: { mapMessage != nil },
            set: { if !$0 { mapMessage = nil } }
        )) {
            Button("知道了", role: .cancel) { mapMessage = nil }
        } message: {
            Text(mapMessage ?? "")
        }
        // Simulator QA launch args
        .task {
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-openSheet") { sheetOpen = true }
        }
    }

    private func selectPlace(_ place: CampusPlace) {
        Haptics.light()
        selectedPlace = place
        if let expandedPoi, !places(in: expandedPoi).contains(where: { $0.id == place.id }) {
            self.expandedPoi = nil
        }
        searchOpen = false
        mapSearchFocused = false
        mapQuery = ""
    }

    private func closeMapOverlays() {
        selectedPlace = nil
        expandedPoi = nil
        searchOpen = false
        mapSearchFocused = false
        mapQuery = ""
    }

    private func showLocation(_ fix: CLLocation) {
        let coordinate = fix.coordinate
        let nearby = CampusMapData.campus(forLocation: (coordinate.longitude, coordinate.latitude),
                                          accuracy: fix.horizontalAccuracy)
        guard let nearby else {
            userLocation = nil
            locationAccuracy = nil
            mapMessage = "定位结果在开元和西苑校区地图范围之外。"
            #if targetEnvironment(simulator)
            mapMessage = "模拟器提供的位置在校区外。测试时请在模拟器的定位菜单中设置开元或西苑校区坐标。"
            #endif
            return
        }
        closeMapOverlays()
        userLocation = (coordinate.longitude, coordinate.latitude)
        locationAccuracy = fix.horizontalAccuracy
        campus = nearby
        locateRequest += 1
    }

    private func openNotices(_ notice: CampusNotice? = nil) {
        Haptics.light()
        if let notice { notices.markRead(notice) }
        openedNotice = notice
        noticesOpen = true
    }

    private func refreshHome() async {
        async let chargers: Void = controller.refresh()
        async let announcements: Void = notices.refresh()
        async let electricity: Void = dormElectricity.refresh()
        async let aircon: Void = airconElectricity.refresh()
        if let academic, academic.canSync {
            async let lessons: Void = academic.refresh()
            await academic.refreshCard()
            await lessons
        }
        _ = await (chargers, announcements, electricity, aircon)
    }

    @ViewBuilder private var campusCardContent: some View {
        if let academic { CampusCardView(controller: academic) }
    }

    private func classroomContent(_ destination: ClassroomDestination) -> some View {
        ClassroomView(destination: destination, academic: academic) { place, mapCampus in
            classrooms = nil
            campus = mapCampus
            selectPlace(place)
            withAnimation(Motion.spring) { sheetOpen = false }
        }
    }

    // MARK: Map topbar

    private var mapTopRow: some View {
        HStack(spacing: 8) {
            if !searchOpen {
                Button {
                    Haptics.light()
                    selectedPlace = nil
                } label: {
                    HStack(spacing: 7) {
                        Text(weekdayText).font(.campus(14, .bold)).foregroundStyle(theme.ink)
                        Text(teachingWeek.map { "\(dateText) · 第 \($0) 周" } ?? dateText)
                            .font(.campus(12.5, .medium)).foregroundStyle(theme.grey)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 14).frame(height: 38)
                    .background(theme.isDark ? Color.rgba(28, 27, 34, 0.94) : Color.rgba(255, 255, 255, 0.95), in: Capsule())
                    .shadowSpec(Shadows.control(theme))
                }
                .buttonStyle(PressScaleButtonStyle())
                .transition(.opacity)
            }
            Spacer(minLength: 0)
            searchCapsule
        }
        .frame(height: 40)
    }

    private var searchCapsule: some View {
        HStack(spacing: 0) {
            if searchOpen {
                Button {
                    Haptics.light()
                    searchOpen = false
                    mapSearchFocused = false
                    mapQuery = ""
                } label: {
                    CampusIcon(.close, size: 15, color: theme.grey).frame(width: 34, height: 34)
                }
                .buttonStyle(.plain)
                TextField("查找教学楼、快递点、澡堂、充电桩…", text: $mapQuery)
                    .font(.campus(14)).foregroundStyle(theme.ink)
                    .autocorrectionDisabled()
                    .focused($mapSearchFocused)
                    .task {
                        await Task.yield()
                        mapSearchFocused = true
                    }
                    .padding(.trailing, 6)
            } else {
                Button {
                    Haptics.light()
                    searchOpen = true
                } label: {
                    CampusIcon(.search, size: 17, color: theme.ink, lineWidth: 2)
                        .frame(width: 38, height: 38)
                        .background(theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96), in: Circle())
                        .shadowSpec(Shadows.control(theme))
                }
                .buttonStyle(PressScaleButtonStyle())
                .accessibilityLabel("搜索校园楼栋、快递、澡堂、充电桩")
            }
        }
        .frame(maxWidth: searchOpen ? .infinity : 38, alignment: .trailing)
        .frame(height: 38)
        .background(searchOpen ? (theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96)) : .clear, in: Capsule())
        .shadowSpec(searchOpen ? Shadows.control(theme) : nil)
        .animation(Motion.spring, value: searchOpen)
    }

    private var searchResultsCard: some View {
        VStack(spacing: 0) {
            ForEach(searchResults) { item in
                Button {
                    selectPlace(item)
                } label: {
                    HStack(spacing: 8) {
                        Text(mapData.categoryLabel(item.category))
                            .font(.campus(11, .semibold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(theme.irisTint, in: Capsule())
                        Text(item.name).font(.campus(14, .semibold)).foregroundStyle(theme.ink).lineLimit(1)
                        Spacer()
                        CampusIcon(.arrow, size: 14, color: theme.faint)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if item.id != searchResults.last?.id {
                    Rectangle().fill(theme.hairline).frame(height: 0.5)
                }
            }
        }
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .shadowSpec(Shadows.tab(theme))
    }

    private var mapTopBody: some View {
        let exam = academic?.upcomingExam(at: now)
        let unread = notices.unreadCount
        return HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 8) {
                if controller.demoFixtures {
                    mapPill(icon: .bolt, tone: theme.hueTeal, label: "演示样本")
                }
                if let openAcademic {
                    mapSummaryButton(icon: .cap, label: exam?.item.name ?? "考试安排",
                                     badge: exam.map { $0.days == 0 ? "今天" : "\($0.days)天" }) {
                        Haptics.light()
                        openAcademic(.exams)
                    }
                    .accessibilityIdentifier("map-exams")
                }
                mapSummaryButton(icon: .bell, label: unread > 0 ? "未读通知" : "校园通知",
                                 badge: unread > 0 ? (unread > 99 ? "99+" : String(unread)) : nil) {
                    openNotices()
                }
                .accessibilityIdentifier("map-notices")
            }
            Spacer(minLength: 0)
            VStack(spacing: 8) {
                mapActionCircle(.bell, label: "校园通知", action: { openNotices() })
                    .overlay(alignment: .topTrailing) {
                        if notices.unreadCount > 0 {
                            Text(notices.unreadCount > 99 ? "99+" : "\(notices.unreadCount)")
                                .font(.system(size: 9, weight: .bold)).foregroundStyle(.white)
                                .padding(.horizontal, 4).frame(minWidth: 15, minHeight: 15)
                                .background(theme.statusFault, in: Capsule())
                                .offset(x: 3, y: -2)
                                .allowsHitTesting(false)
                                .accessibilityHidden(true)
                        }
                    }
                headerRefreshCircle
                mapActionCircleText(CampusGeo.campusShortLabel(campus), accessibilityLabel: "切换校区") {
                    Haptics.light()
                    closeMapOverlays()
                    campus = campus == "kaiyuan" ? "xiyuan" : "kaiyuan"
                }
                mapActionCircleText(viewMode.rawValue, accessibilityLabel: "切换地图视角") {
                    Haptics.light()
                    viewMode = viewMode.next
                }
                mapActionCircle(.pin, label: mapLocation.isLocating ? "正在定位" : "定位我的当前位置") {
                    guard !mapLocation.isLocating else { return }
                    Haptics.light()
                    userLocation = nil
                    locationAccuracy = nil
                    mapLocation.locate()
                }
            }
        }
    }

    private func mapPill(icon: CampusIconName, tone: Color, label: String) -> some View {
        HStack(spacing: 5) {
            Circle().fill(tone).frame(width: 7, height: 7)
            Text(label).font(.campus(11, .semibold)).foregroundStyle(theme.slate)
        }
        .padding(.horizontal, 10).padding(.vertical, 5)
        .background(theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96), in: Capsule())
        .shadow(color: Color.rgba(24, 30, 56, 0.10), radius: 7, x: 0, y: 3)
    }

    private func mapSummaryButton(icon: CampusIconName, label: String, badge: String?,
                                  action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                CampusIcon(icon, size: 14, color: theme.statusFault)
                    .frame(width: 26, height: 26)
                    .background(theme.statusFault.opacity(0.12), in: Circle())
                Text(label).font(.campus(13, .bold)).foregroundStyle(theme.ink).lineLimit(1)
                if let badge {
                    Text(badge).font(.campus(11, .bold)).foregroundStyle(.white)
                        .padding(.horizontal, 7).padding(.vertical, 3)
                        .background(theme.statusFault, in: Capsule())
                }
            }
            .padding(.leading, 6).padding(.trailing, 10).frame(minHeight: 38)
            .background(theme.card, in: Capsule())
            .shadowSpec(Shadows.control(theme))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private var headerRefreshCircle: some View {
        Button {
            Haptics.light()
            Task { await refreshHome() }
        } label: {
            CampusIcon(.refresh, size: 18, color: theme.ink, lineWidth: 2)
                .frame(width: 38, height: 38)
                .background(theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96), in: Circle())
                .shadowSpec(Shadows.control(theme))
                .rotationEffect(.degrees(isRefreshing && !reduceMotion ? 360 : 0))
                .animation(reduceMotion ? nil : isRefreshing ? .linear(duration: 0.8).repeatForever(autoreverses: false) : .default,
                           value: isRefreshing)
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.93))
        .disabled(isRefreshing)
        .accessibilityLabel(isRefreshing ? "正在刷新" : "刷新校园数据")
    }

    private var isRefreshing: Bool { controller.state.loading || notices.refreshing }

    private func mapActionCircle(_ icon: CampusIconName, label: String, action: @escaping () -> Void) -> some View {
        Button { action() } label: {
            CampusIcon(icon, size: 18, color: theme.ink, lineWidth: 2)
                .frame(width: 38, height: 38)
                .background(theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96), in: Circle())
                .shadowSpec(Shadows.control(theme))
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.93))
        .accessibilityLabel(label)
    }

    private func mapActionCircleText(_ text: String, accessibilityLabel: String, action: @escaping () -> Void) -> some View {
        Button { action() } label: {
            Text(text).font(.campus(11, .bold)).foregroundStyle(theme.ink)
                .frame(width: 38, height: 38)
                .background(theme.isDark ? Color.rgba(28, 27, 34, 0.95) : Color.rgba(255, 255, 255, 0.96), in: Circle())
                .shadowSpec(Shadows.control(theme))
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.93))
        .accessibilityLabel(accessibilityLabel)
        .accessibilityValue(text)
    }

    // MARK: Map bottom dock

    private func places(in category: MapCategory) -> [CampusPlace] {
        category == .charger ? chargerPlaces : mapData.places.filter { $0.category == category.rawValue }
    }

    @ViewBuilder private var mapDock: some View {
        VStack(spacing: 10) {
            if let place = selectedPlace {
                selectedPlaceCard(place)
            } else if let category = expandedPoi {
                poiOptions(category)
                    .id(category)
                    .matchedGeometryEffect(id: category, in: mapCategoryMotion)
                    .transition(.opacity)
            } else {
                HStack(alignment: .bottom) {
                    Spacer()
                    VStack(alignment: .trailing, spacing: 8) {
                        if mapShortcutsOpen {
                            dockAction("取件", accessibilityLabel: "打开取件快码", icon: "qrcode", tint: theme.hueApricot) {
                                Haptics.light()
                                pickupOpen = true
                            }
                            poiCapsule(.express, icon: .pin, tone: theme.hueApricot)
                            poiCapsule(.bath, icon: .sun, tone: theme.hueTeal)
                            dockAction("空教室", accessibilityLabel: "查询空闲教室", icon: "square.grid.2x2", tint: theme.hueBlue) {
                                openClassrooms()
                            }
                            poiCapsule(.charger, icon: .bolt, tone: theme.hueTeal,
                                       badge: controller.state.value.map { _ in "\(campusRows.reduce(0) { $0 + $1.freePorts })" })
                        }
                        mapShortcutToggle
                    }
                }
                Button {
                    Haptics.light()
                    withAnimation(Motion.spring) { sheetOpen = true }
                } label: {
                    HStack(spacing: 5) {
                        CampusIcon(.chevronUp, size: 15, color: .white, lineWidth: 2)
                        Text("上滑查看卡片").font(.campus(12.5, .semibold)).foregroundStyle(.white)
                    }
                    .padding(.horizontal, 18).frame(height: 38)
                    .background(theme.irisGradient, in: Capsule())
                    .shadowSpec(Shadows.iris(theme))
                }
                .buttonStyle(PressScaleButtonStyle(scale: 0.96))
            }
        }
        .animation(reduceMotion ? nil : Motion.spring, value: expandedPoi)
    }

    private var mapShortcutToggle: some View {
        Button {
            Haptics.light()
            withAnimation(reduceMotion ? nil : Motion.spring) { mapShortcutsOpen.toggle() }
        } label: {
            CampusIcon(.chevronUp, size: 19, color: theme.ink, lineWidth: 2.3)
                .rotationEffect(.degrees(mapShortcutsOpen ? 180 : 0))
                .frame(width: 44, height: 44)
                .background(theme.card, in: Circle())
                .overlay(Circle().strokeBorder(theme.hairline, lineWidth: 1))
                .shadowSpec(Shadows.control(theme))
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.95))
        .accessibilityLabel(mapShortcutsOpen ? "收起地图快捷入口" : "展开地图快捷入口")
    }

    private func dockAction(_ title: String, accessibilityLabel: String, icon: String, tint: Color,
                            action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: icon).font(.system(size: 12, weight: .semibold)).foregroundStyle(tint)
                    .frame(width: 24, height: 24).background(tint.opacity(0.18), in: Circle())
                Text(title).font(.campus(12.5, .semibold)).foregroundStyle(theme.ink)
            }
            .padding(.leading, 6).padding(.trailing, 11).frame(height: 40)
            .background(theme.card, in: Capsule())
            .overlay(Capsule().strokeBorder(theme.hairline, lineWidth: 1))
            .shadowSpec(Shadows.control(theme))
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.96))
        .accessibilityLabel(accessibilityLabel)
    }

    @ViewBuilder private func poiCapsule(_ category: MapCategory, icon: CampusIconName, tone: Color,
                                         badge: String? = nil) -> some View {
        if !places(in: category).isEmpty || category == .charger {
            Button {
                Haptics.light()
                expandedPoi = category
            } label: {
                HStack(spacing: 5) {
                    CampusIcon(icon, size: 13, color: tone, lineWidth: 2.1)
                        .frame(width: 24, height: 24).background(tone.opacity(0.18), in: Circle())
                    Text(category.title).font(.campus(12.5, .semibold)).foregroundStyle(theme.ink)
                    if let badge {
                        Text(badge).font(.campus(11, .bold)).foregroundStyle(theme.hueTeal)
                            .padding(.horizontal, 6).padding(.vertical, 1)
                            .background(theme.hueTeal.opacity(0.16), in: Capsule())
                    }
                }
                .padding(.leading, 6).padding(.trailing, 11).frame(height: 40)
                .background(theme.card, in: Capsule())
                .overlay(Capsule().strokeBorder(theme.hairline, lineWidth: 1))
                .shadowSpec(Shadows.control(theme))
            }
            .buttonStyle(PressScaleButtonStyle(scale: 0.96))
            .accessibilityLabel("展开\(category.title)位置选项")
            .matchedGeometryEffect(id: category, in: mapCategoryMotion)
        }
    }

    private func poiOptions(_ category: MapCategory) -> some View {
        HStack(spacing: 6) {
            Button {
                Haptics.light()
                expandedPoi = nil
            } label: {
                CampusIcon(.left, size: 15, color: theme.ink)
                    .frame(width: 36, height: 36)
                    .background(theme.chip, in: Circle())
            }
            .buttonStyle(PressScaleButtonStyle())
            .accessibilityLabel("返回分类胶囊")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(places(in: category)) { place in
                        Button { selectPlace(place) } label: {
                            HStack(spacing: 5) {
                                Text(place.name.replacingOccurrences(of: "快递点$|充电桩$", with: "", options: .regularExpression))
                                    .font(.campus(13, .semibold)).foregroundStyle(theme.ink)
                                if let badge = place.badge {
                                    Text(badge).font(.campus(12, .bold)).foregroundStyle(theme.iris)
                                }
                            }
                            .fixedSize()
                            .padding(.horizontal, 12).frame(height: 36)
                            .background(theme.chip, in: Capsule())
                        }
                        .buttonStyle(PressScaleButtonStyle())
                    }
                    if category == .charger {
                        Button {
                            Haptics.light()
                            onOpenChargers()
                        } label: {
                            Text("全部 ›").font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 12).frame(height: 36)
                                .background(theme.chip, in: Capsule())
                        }
                        .buttonStyle(PressScaleButtonStyle())
                        .accessibilityLabel("全部充电站")
                    }
                }
                .padding(.trailing, 5)
            }
            .accessibilityIdentifier("map-\(category.rawValue)-options")
        }
        .padding(.horizontal, 8).frame(height: 48)
        .background(theme.card, in: Capsule())
        .overlay(Capsule().strokeBorder(theme.hairline, lineWidth: 0.8).allowsHitTesting(false))
        .shadow(color: Color.rgba(24, 30, 56, 0.20), radius: 14, x: 0, y: 10)
    }

    private func selectedPlaceCard(_ place: CampusPlace) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text(mapData.categoryLabel(place.category))
                            .font(.campus(11, .semibold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 9).padding(.vertical, 3).background(theme.irisTint, in: Capsule())
                        if place.approximate {
                            Text("片区近似").font(.campus(11)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 9).padding(.vertical, 3).background(theme.chip, in: Capsule())
                        }
                    }
                    Text(place.name).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                    if let desc = place.desc { Text(desc).font(.campus(12)).foregroundStyle(theme.grey) }
                    if !place.approximate,
                       let userLocation,
                       let distance = ChargeRules.haversineMeters(from: userLocation, to: (place.lng, place.lat)) {
                        Text("距当前位置约 \(Int(distance.rounded())) 米")
                            .font(.campus(11.5)).foregroundStyle(theme.grey)
                    }
                }
                Spacer(minLength: 0)
                Button {
                    Haptics.light()
                    selectedPlace = nil
                } label: {
                    CampusIcon(.close, size: 16, color: theme.grey)
                        .frame(width: 38, height: 38).background(theme.card, in: Circle()).shadowSpec(Shadows.control(theme))
                }
                .buttonStyle(.plain)
            }
            HStack(spacing: 8) {
                if place.category == "teaching" || place.category == "lab" {
                    Button { openClassrooms(building: place.name) } label: {
                        Text("查空教室").font(.campus(12.5, .semibold)).foregroundStyle(.white)
                            .padding(.horizontal, 13).frame(height: 36)
                            .background(theme.iris, in: Capsule())
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
                if let key = place.chargerKey, let onOpenStation {
                    Button {
                        Haptics.light()
                        onOpenStation(key)
                    } label: {
                        Label("查看插口明细", systemImage: "bolt.fill")
                            .font(.campus(12.5, .semibold)).foregroundStyle(.white)
                            .padding(.horizontal, 13).frame(height: 36)
                            .background(theme.iris, in: Capsule())
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
                if place.isCharger && place.chargerKey == nil {
                    Button {
                        Haptics.light()
                        onOpenChargers()
                    } label: {
                        Text("全部充电桩").font(.campus(12.5, .semibold)).foregroundStyle(theme.ink)
                            .padding(.horizontal, 13).frame(height: 36)
                            .background(theme.chip, in: Capsule()).overlay(Capsule().stroke(theme.hairline, lineWidth: 1))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
                if !place.approximate {
                    ForEach(CampusDirections.allCases, id: \.self) { provider in
                        Button {
                            Haptics.light()
                            provider.open(name: place.name, campus: campus, coordinate: (place.lng, place.lat), using: openURL) {
                                mapMessage = "暂时无法打开地图，请在地图 App 搜索\(place.name)。"
                            }
                        } label: {
                            Text(provider.title)
                                .font(.campus(12.5, .semibold)).foregroundStyle(theme.ink)
                                .padding(.horizontal, 13).frame(height: 36)
                                .background(theme.chip, in: Capsule())
                                .overlay(Capsule().stroke(theme.hairline, lineWidth: 1))
                        }
                        .buttonStyle(PressScaleButtonStyle())
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.card, style: .continuous).stroke(theme.iris.opacity(0.25), lineWidth: 1))
        .shadowSpec(Shadows.tab(theme))
        .transition(.opacity.combined(with: .offset(y: 16)))
    }

    // MARK: Full-screen sheet

    private var sheetView: some View {
        ZStack {
            theme.ground.ignoresSafeArea()
            cardsScroll.coordinateSpace(name: cardsScrollSpace)
        }
    }

    private var cardsScroll: some View {
        ScrollViewReader { proxy in
            AdaptiveScroll {
                LazyVStack(alignment: .leading, spacing: 12, pinnedViews: [.sectionHeaders]) {
                    Section {
                        cardsHeader
                            .id("home-cards-top")
                            .simultaneousGesture(cardsPageSwipe)
                        if controller.demoFixtures {
                            NoticeBanner("演示数据 · 2026-12-18 充电桩样本")
                            if !ProcessInfo.processInfo.arguments.contains("-demoFixtures") {
                                Button("退出演示") { Task { await controller.exitDemo() } }
                                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                            }
                        }
                        if cardPage == .common {
                            commonCards
                        } else {
                            toolsGrid.simultaneousGesture(cardsPageSwipe)
                        }
                        Color.clear.frame(height: 100)
                    } header: {
                        cardPagePicker
                    }
                }
                .padding(.horizontal, 16)
                #if os(iOS)
                .background(alignment: .topLeading) {
                    HomeCardsPullObserver(onPull: returnToMap).frame(width: 0, height: 0)
                }
                #else
                .onGeometryChange(for: Bool.self) { geometry in
                    geometry.frame(in: .named(cardsScrollSpace)).minY >= 46
                } action: { pulledPastTop in
                    if pulledPastTop { returnToMap() }
                }
                #endif
            }
            .onChange(of: cardPage) { _, _ in proxy.scrollTo("home-cards-top") }
        }
    }

    private var cardsHeader: some View {
        HStack(alignment: .bottom, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(cardPage == .common ? (teachingWeek.map { "\(dateText) · 第 \($0) 教学周" } ?? dateText)
                     : "长按图标可添加到「常用」大卡片")
                    .font(.campus(14, .semibold))
                    .foregroundStyle(theme.grey)
                    .fixedSize(horizontal: false, vertical: true)
                Text(cardPage == .common ? weekdayText : "校园工具箱")
                    .font(.campus(33, .bold))
                    .foregroundStyle(theme.ink)
                    .tracking(-0.5)
                    .lineLimit(1)
                    .minimumScaleFactor(0.68)
                    .accessibilityAddTraits(.isHeader)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: returnToMap) {
                HStack(spacing: 6) {
                    CampusIcon(.map, size: 16, color: theme.iris)
                    Text("地图").font(.campus(13.5, .semibold)).foregroundStyle(theme.ink)
                }
                .padding(.horizontal, 14)
                .frame(height: 42)
                .background(theme.card, in: Capsule())
                .shadowSpec(Shadows.control(theme))
            }
            .buttonStyle(PressScaleButtonStyle())
            headerRefreshCircle
        }
        .padding(.horizontal, 2)
        .padding(.bottom, 3)
    }

    private var cardPagePicker: some View {
        HStack(spacing: 3) {
            ForEach(CardPage.allCases, id: \.self) { page in
                let selected = page == cardPage
                Button { selectCardsPage(page) } label: {
                    ZStack {
                        if selected {
                            Capsule()
                                .fill(theme.irisGradient)
                                .shadow(color: theme.iris.opacity(0.35), radius: 5, x: 0, y: 3)
                            Text(page.label).font(.campus(14, .bold)).foregroundStyle(.white)
                        } else {
                            Circle().fill(theme.grey.opacity(0.44)).frame(width: 9, height: 9)
                        }
                    }
                    .frame(width: selected ? 57 : 34, height: 29)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressScaleButtonStyle(scale: 0.94))
                .accessibilityLabel(page.accessibilityLabel)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .padding(5)
        .background(theme.card, in: Capsule())
        .overlay(Capsule().strokeBorder(theme.hairline, lineWidth: 1))
        .shadowSpec(Shadows.control(theme))
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity)
        .background(theme.ground)
    }

    private var cardsPageSwipe: some Gesture {
        DragGesture(minimumDistance: 36).onEnded { gesture in
            let movement = gesture.translation
            guard abs(movement.width) >= 48, abs(movement.width) > abs(movement.height) * 1.35 else { return }
            selectCardsPage(movement.width < 0 ? .tools : .common)
        }
    }

    private func selectCardsPage(_ page: CardPage) {
        guard cardPage != page else { return }
        Haptics.light()
        withAnimation(reduceMotion ? nil : Motion.spring) { cardPage = page }
    }

    private func returnToMap() {
        Haptics.light()
        withAnimation(Motion.spring) { sheetOpen = false }
    }

    private var pinnedModules: Set<CardModule> {
        Set(savedPins.split(separator: ",").compactMap { CardModule(rawValue: String($0)) })
    }

    private var commonCards: some View {
        let pinned = pinnedModules
        let core = CardModule.academicCards
        let serviceTiles: [CardModule] = [.chargers, .card]
        let otherServices = CardModule.allCases.filter { !core.contains($0) && !serviceTiles.contains($0) && $0 != .power }
        return VStack(alignment: .leading, spacing: 12) {
            ForEach(core.filter(pinned.contains)) { module in
                pinnedCard(module).simultaneousGesture(cardsPageSwipe)
            }
            if pinned.isEmpty {
                EmptyCard(title: "还没有常用卡片", sub: "切到工具，长按图标即可加入常用。", icon: .grid)
            }
            HStack {
                SectionRow("常用服务")
                Spacer(minLength: 8)
                Button { selectCardsPage(.tools) } label: {
                    HStack(spacing: 4) {
                        Text("长按自定义 · 滑动切换工具").font(.campus(11.5, .semibold))
                        CampusIcon(.arrow, size: 10, color: theme.grey)
                    }
                    .foregroundStyle(theme.grey)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 4)
            .simultaneousGesture(cardsPageSwipe)
            if pinned.contains(.power) { pinnedCard(.power) }
            if serviceTiles.contains(where: pinned.contains) {
                HStack(alignment: .top, spacing: 12) {
                    ForEach(serviceTiles.filter(pinned.contains)) { pinnedCard($0) }
                }
                .simultaneousGesture(cardsPageSwipe)
            }
            ForEach(otherServices.filter(pinned.contains)) { module in
                pinnedCard(module).simultaneousGesture(cardsPageSwipe)
            }
        }
    }

    private func pinnedCard(_ module: CardModule) -> some View {
        moduleCard(module)
            .contextMenu {
                Button("立即打开", systemImage: "arrow.up.right") { openModule(module) }
                Button("移到工具（变小图标）", systemImage: "square.grid.2x2") { togglePin(module) }
            }
    }

    private var toolsGrid: some View {
        let tools = CardModule.allCases.filter { !pinnedModules.contains($0) }
        return VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                (Text("校园工具箱").fontWeight(.bold).foregroundColor(theme.ink)
                 + Text(" · 长按图标可添加到「常用」大卡片").foregroundColor(theme.slate))
                    .font(.campus(12.5))
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if savedPins != Self.defaultPins {
                    Button("恢复默认") {
                        savedPins = Self.defaultPins
                        Haptics.light()
                    }
                    .font(.campus(11, .semibold)).foregroundStyle(theme.iris)
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 15)
            .padding(.vertical, 12)
            .background(theme.card, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(theme.hairline, lineWidth: 1))
            if tools.isEmpty {
                EmptyCard(title: "所有工具都在常用页", sub: "长按常用卡片可以移回这里。", icon: .grid)
            } else {
                SurfaceCard(padding: 11) {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 0), spacing: 5), count: 4),
                              spacing: 14) {
                        ForEach(tools) { module in
                            Button { openModule(module) } label: {
                                VStack(spacing: 7) {
                                    toolIcon(module)
                                    Text(module.toolLabel).font(.campus(12, .semibold))
                                        .foregroundStyle(theme.ink).lineLimit(2).multilineTextAlignment(.center)
                                        .frame(minHeight: 22)
                                }
                                .frame(maxWidth: .infinity)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(PressScaleButtonStyle())
                            .contextMenu {
                                Button("立即打开", systemImage: "arrow.up.right") { openModule(module) }
                                Button("添加到常用（变大卡片）", systemImage: "pin") { togglePin(module) }
                            }
                        }
                    }
                    .padding(.vertical, 8)
                }
            }
        }
    }

    private func toolIcon(_ module: CardModule) -> some View {
        let palette = module.palette
        let ink = Color(hex: theme.isDark ? palette.night : palette.ink)
        let colors = theme.isDark ? [ink.opacity(0.27), ink.opacity(0.17)] :
            [Color(hex: palette.light), Color(hex: palette.deep)]
        return Group {
            if module == .food {
                Image(systemName: "fork.knife")
                    .font(.system(size: 21, weight: .semibold))
                    .foregroundStyle(ink)
                    .accessibilityHidden(true)
            } else {
                CampusIcon(module.icon, size: 22, color: ink)
            }
        }
            .frame(width: 49, height: 49)
            .background(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(theme.isDark ? 0.09 : 0.5), lineWidth: 1))
            .shadow(color: .black.opacity(theme.isDark ? 0.2 : 0.06), radius: 5, x: 0, y: 3)
    }

    private func togglePin(_ module: CardModule) {
        var pins = pinnedModules
        if !pins.insert(module).inserted { pins.remove(module) }
        savedPins = CardModule.allCases.filter(pins.contains).map(\.rawValue).joined(separator: ",")
        Haptics.light()
    }

    private func openModule(_ module: CardModule) {
        switch module {
        case .focus, .schedule: openAcademic?(.schedule)
        case .exam: openAcademic?(.exams)
        case .grades: onOpenGrades()
        case .notices: openNotices()
        case .power: powerOpen = true
        case .chargers: onOpenChargers()
        case .card: campusCardOpen = true
        case .food: foodOpen = true
        case .classrooms: openClassrooms()
        case .mentors: mentorsOpen = true
        case .hekehui: onOpenResources()
        case .guide: openURL(CampusGeo.guideURL)
        case .fitness: fitnessOpen = true
        }
    }

    @ViewBuilder private func moduleCard(_ module: CardModule) -> some View {
        switch module {
        case .focus, .exam, .schedule:
            if let academic, let openAcademic {
                HomeAcademicCards(controller: academic,
                                  module: module == .focus ? .focus : (module == .exam ? .exam : .schedule),
                                  open: openAcademic)
            }
        case .notices: noticesCard
        case .power: HomePowerCard(controller: dormElectricity, aircon: airconElectricity)
        case .chargers: chargerSummary
        case .card:
            if let academic { HomeCampusCard(controller: academic) { openModule(module) } }
        default:
            Button { openModule(module) } label: {
                guideCard(icon: module.icon, tone: theme.iris, title: module.title, sub: module.detail)
            }
            .buttonStyle(PressScaleButtonStyle())
        }
    }

    // MARK: Notices card

    private var noticesCard: some View {
        let unread = notices.items.filter { !notices.read.contains($0.id) }
        let count = unread.count
        return SurfaceCard(padding: 16) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 11) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .fill(theme.hueBlue.opacity(0.14)).frame(width: 36, height: 36)
                        CampusIcon(.bell, size: 18, color: theme.hueBlue)
                    }
                    .overlay(alignment: .topTrailing) {
                        if count > 0 {
                            Text(count > 99 ? "99+" : "\(count)")
                                .font(.campus(10, .bold)).foregroundStyle(.white)
                                .padding(.horizontal, 5).padding(.vertical, 2)
                                .background(theme.hueRose, in: Capsule())
                                .offset(x: 5, y: -5)
                                .accessibilityHidden(true)
                        }
                    }
                    Text("校园通知").font(.campus(15.5, .semibold)).foregroundStyle(theme.ink)
                    if !notices.items.isEmpty {
                        let color = count > 0 ? (theme.isDark ? theme.hueRose : Color(hex: "#c84752")) : theme.grey
                        Text(count > 0 ? "\(count) 条未读" : "已全部已读")
                            .font(.campus(11.5, .semibold)).foregroundStyle(color)
                            .padding(.horizontal, 9).padding(.vertical, 2)
                            .background(count > 0 ? theme.hueRose.opacity(0.14) : theme.chip, in: Capsule())
                    }
                    Spacer()
                    Button { openNotices() } label: {
                        HStack(spacing: 4) {
                            Text("全部").font(.campus(13, .medium))
                            CampusIcon(.arrow, size: 12, color: theme.grey)
                        }
                        .foregroundStyle(theme.grey)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.bottom, unread.isEmpty && !notices.items.isEmpty ? 0 : 11)
                if notices.items.isEmpty {
                    let status = notices.refreshing ? "正在同步校园通知…" :
                        (notices.failures.isEmpty ? "暂无校园通知。" : "校园通知暂时无法同步。")
                    Text(status).font(.campus(12.5)).foregroundStyle(theme.grey)
                } else {
                    ForEach(unread.prefix(3)) { notice in
                        Rectangle().fill(theme.outline).frame(height: 0.5)
                        Button { openNotices(notice) } label: {
                            CampusNoticeRow(notice: notice, unread: true, preview: true)
                                .padding(.vertical, 11)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .homeRefreshEffect(loading: notices.refreshing && !notices.items.isEmpty,
                           succeeded: notices.failures.isEmpty, radius: Radius.card, tint: theme.iris)
    }

    // MARK: 校园服务

    private var chargerSummary: some View {
        let totals = controller.totals
        return Button { openModule(.chargers) } label: {
            SurfaceCard(padding: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    CampusIcon(.bolt, size: 18, color: theme.hueTeal)
                        .frame(width: 36, height: 36)
                        .background(theme.hueTeal.opacity(0.15), in: RoundedRectangle(cornerRadius: Radius.thumb))
                    Text("充电桩 · 全校").font(.campus(12.5)).foregroundStyle(theme.grey).padding(.top, 6)
                    if controller.state.value != nil {
                        HStack(alignment: .firstTextBaseline, spacing: 5) {
                            Text("\(totals.free)").font(.campus(26, .bold)).foregroundStyle(theme.ink).monospacedDigit()
                            Text("/ \(totals.total) 空闲").font(.campus(12.5)).foregroundStyle(theme.grey)
                        }
                        if totals.total > 0 {
                            ProgressTrack(fraction: Double(totals.free) / Double(totals.total),
                                          color: theme.hueTeal, height: 6)
                        }
                        if controller.state.isStaleOverlay || controller.state.stale {
                            Text(controller.state.isStaleOverlay ? "本地缓存" : "服务端缓存")
                                .font(.campus(11.5)).foregroundStyle(theme.grey)
                        }
                    } else {
                        Text(controller.state.loading ? "读取中…" : "等待读取")
                            .font(.campus(12.5)).foregroundStyle(theme.grey)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 88, alignment: .topLeading)
            }
        }
        .buttonStyle(PressScaleButtonStyle())
        .homeRefreshEffect(loading: controller.state.loading && controller.state.hasValue,
                           succeeded: controller.state.error == nil && !controller.state.stale,
                           radius: Radius.card, tint: theme.iris)
    }

    private func openClassrooms(building: String? = nil) {
        Haptics.light()
        classrooms = ClassroomDestination(campus: campus, building: building)
    }

    private func guideCard(icon: CampusIconName, tone: Color, title: String, sub: String) -> some View {
        HStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: Radius.thumb, style: .continuous)
                    .fill(tone.opacity(0.14)).frame(width: 36, height: 36)
                CampusIcon(icon, size: 18, color: tone)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                Text(sub).font(.campus(12)).foregroundStyle(theme.grey).lineLimit(1)
            }
            Spacer(minLength: 0)
            CampusIcon(.arrow, size: 15, color: theme.faint)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
        .shadowSpec(Shadows.card(theme))
    }
}

// MARK: - Theme gradient helpers

public extension ThemeColors {
    var washGradient: LinearGradient {
        LinearGradient(colors: [washTop, washBottom], startPoint: .top, endPoint: .bottom)
    }
    var irisGradient: LinearGradient {
        LinearGradient(colors: [irisTop, iris], startPoint: .top, endPoint: .bottom)
    }
}

@MainActor
final class CampusMapLocation: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    @Published private(set) var fix: CLLocation?
    @Published private(set) var error: String?
    @Published private(set) var isLocating = false

    private lazy var manager: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        return manager
    }()

    private var bestFix: CLLocation?
    private var timeout: Task<Void, Never>?
    private var accuracyRequest: Task<Void, Never>?
    private var startedAt: Date?

    func locate() {
        guard !isLocating else { return }
        isLocating = true
        error = nil
        fix = nil
        bestFix = nil
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            startUpdates()
        default:
            finish(error: "请在系统设置中允许科小喵使用定位。")
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard isLocating else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            startUpdates()
        case .restricted, .denied:
            finish(error: "请在系统设置中允许科小喵使用定位。")
        default:
            break
        }
    }

    private func startUpdates() {
        guard timeout == nil, accuracyRequest == nil else { return }
        if manager.accuracyAuthorization == .reducedAccuracy {
            accuracyRequest = Task { [weak self] in
                guard let self else { return }
                try? await manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "CampusMapLocation")
                guard !Task.isCancelled, isLocating else { return }
                accuracyRequest = nil
                if manager.accuracyAuthorization == .fullAccuracy {
                    startUpdates()
                } else {
                    finish(error: "当前仅允许大概位置。请在系统设置中为科小喵开启「精确位置」，然后重试。")
                }
            }
            return
        }
        startedAt = .now
        manager.startUpdatingLocation()
        timeout = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(14)) } catch { return }
            guard let self else { return }
            if let bestFix, Date.now.timeIntervalSince(bestFix.timestamp) <= 8 {
                finish(using: bestFix)
            } else {
                finish(error: "暂时无法获得足够准确的位置。可以走到开阔处再试一次。")
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard isLocating, let startedAt else { return }
        let now = Date.now
        for location in locations where CLLocationCoordinate2DIsValid(location.coordinate) &&
            (0...120).contains(location.horizontalAccuracy) &&
            location.timestamp >= startedAt && abs(location.timestamp.timeIntervalSince(now)) <= 5 {
            if let previous = bestFix, now.timeIntervalSince(previous.timestamp) <= 5,
               previous.horizontalAccuracy < location.horizontalAccuracy { continue }
            bestFix = location
        }
        if let bestFix, bestFix.horizontalAccuracy <= 35 { finish(using: bestFix) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard isLocating, (error as? CLError)?.code != .locationUnknown else { return }
        finish(error: "暂时无法获取当前位置，请重试。")
    }

    private func finish(using fix: CLLocation? = nil, error: String? = nil) {
        manager.stopUpdatingLocation()
        timeout?.cancel()
        timeout = nil
        accuracyRequest?.cancel()
        accuracyRequest = nil
        startedAt = nil
        isLocating = false
        self.fix = fix
        self.error = error
    }
}


#if os(iOS)
private struct HomeCardsPullObserver: UIViewRepresentable {
    let onPull: () -> Void

    func makeUIView(context: Context) -> Observer {
        let observer = Observer()
        observer.onPull = onPull
        observer.isUserInteractionEnabled = false
        return observer
    }

    func updateUIView(_ observer: Observer, context: Context) {
        observer.onPull = onPull
        observer.observeScrollView()
    }

    final class Observer: UIView {
        var onPull: (() -> Void)?
        private weak var scrollView: UIScrollView?
        private var startedAtTop = false

        override func didMoveToWindow() {
            super.didMoveToWindow()
            observeScrollView()
        }

        func observeScrollView() {
            var parent = window == nil ? nil : superview
            while let view = parent, !(view is UIScrollView) { parent = view.superview }
            let nearest = parent as? UIScrollView
            guard nearest !== scrollView else { return }
            scrollView?.panGestureRecognizer.removeTarget(self, action: #selector(didPan(_:)))
            scrollView = nearest
            nearest?.panGestureRecognizer.addTarget(self, action: #selector(didPan(_:)))
            startedAtTop = false
        }

        @objc private func didPan(_ gesture: UIPanGestureRecognizer) {
            guard let scrollView else { return }
            let movement = gesture.translation(in: scrollView)
            switch gesture.state {
            case .began:
                startedAtTop = scrollView.contentOffset.y + scrollView.adjustedContentInset.top <= 2
            case .ended:
                defer { startedAtTop = false }
                if startedAtTop, movement.y >= 50, movement.y > abs(movement.x) { onPull?() }
            case .cancelled, .failed:
                startedAtTop = false
            default:
                break
            }
        }
    }
}
#endif
