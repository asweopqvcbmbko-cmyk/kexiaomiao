import SwiftUI
import CampusDesign
import CampusCore
#if os(iOS)
import UIKit
import UserNotifications
#endif

public enum ChargeNotificationPreference {
    public static let key = "campus.chargers.emptyAlerts"
}

/// Campus account, appearance, reminders and support settings.
public struct ProfileView: View {
    @Environment(\.theme) private var theme
    @Environment(\.academicController) private var academic
    @Environment(\.openAcademic) private var openAcademic
    @ObservedObject public var controller: ChargeController
    @ObservedObject private var updates: CampusReleaseController
    @State private var query = ""
    @State private var subpage: Subpage = .root
    @State private var updatesParent: Subpage = .root
    @State private var showingOnboarding = false
    public var onSubpageChange: ((Bool) -> Void) = { _ in }
    @AppStorage("campus.theme.mode") private var themeRaw = CampusThemeMode.system.rawValue
    @AppStorage("campus.appearance.refraction") private var refraction = true

    private var themeMode: CampusThemeMode { CampusThemeMode(rawValue: themeRaw) ?? .system }
    @State private var toast: String?
    @State private var confirmRevoke = false
    @State private var securityOperation: SecurityOperation?
    @State private var securityBusy = false
    @State private var editingSavedLogin: CampusPortal?
    @State private var savedLogins: Set<CampusPortal> = []
    #if os(iOS)
    @State private var widgetHelpOpen = false
    #endif
    var studyConnected = false
    private let study: StudyController?
    private let notices: CampusNoticeController?
    private let catalog: CatalogController?

    private enum SecurityOperation {
        case cache, study, credentials

        var title: String {
            switch self {
            case .cache: return "清除业务缓存"
            case .study: return "退出学习通"
            case .credentials: return "清除登录凭据"
            }
        }

        var message: String {
            switch self {
            case .cache: return "清除离线通知、课表、教室、充电桩等业务数据。登录状态、宿舍绑定和已下载资料会保留。"
            case .study: return "退出学习通并移除该账号的自动续登凭据和同步记录。"
            case .credentials: return "退出教务、学习通和校园服务，移除本机保存的登录凭据，清理账号数据。"
            }
        }
    }

    public enum Subpage: String, CaseIterable {
        case root, appearance, privacy, about, updates, chargeDevice, security, notifications, widgets, support, feedback
        var title: String {
            switch self {
            case .root: return "我的"
            case .appearance: return "外观主题"
            case .privacy: return "隐私许可"
            case .about: return "关于应用"
            case .updates: return "软件更新"
            case .chargeDevice: return "充电设备与实况"
            case .security: return "存储与账号安全"
            case .notifications: return "推送与提醒"
            case .widgets: return "桌面小组件"
            case .support: return "捐赠支持"
            case .feedback: return "反馈交流"
            }
        }
    }

    public init(controller: ChargeController, onSubpageChange: @escaping (Bool) -> Void = { _ in }) {
        self.init(controller: controller, updates: CampusReleaseController(), studyConnected: false, onSubpageChange: onSubpageChange)
    }

    init(controller: ChargeController, updates: CampusReleaseController, studyConnected: Bool,
         study: StudyController? = nil, notices: CampusNoticeController? = nil, catalog: CatalogController? = nil,
         onSubpageChange: @escaping (Bool) -> Void) {
        self.controller = controller
        self.updates = updates
        self.studyConnected = studyConnected
        self.study = study
        self.notices = notices
        self.catalog = catalog
        self.onSubpageChange = onSubpageChange
    }

    public var body: some View {
        ZStack {
            CampusBackground()
            AdaptiveScroll {
                VStack(alignment: .leading, spacing: 14) {
                    if subpage == .root {
                        rootContent
                    } else {
                        subpageContent
                    }
                    Color.clear.frame(height: 100)
                }
                .padding(.horizontal, 16)
                .padding(.top, subpage == .root ? 8 : 0)
            }
            .id(subpage)
            .campusPinnedHeader(bottom: 14, visible: subpage != .root) { subpageHeader }
        }
        .overlay(alignment: .bottom) {
            if let toast {
                ToastView(toast).padding(.bottom, 96)
                    .task(id: toast) {
                        try? await Task.sleep(nanoseconds: 2_000_000_000)
                        if self.toast == toast { self.toast = nil }
                    }
            }
        }
        .confirmationDialog("注销并重置设备", isPresented: $confirmRevoke, titleVisibility: .visible) {
            Button("注销设备", role: .destructive) {
                Task { await controller.revokeDevice() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("吊销当前匿名设备凭证并清除本机密钥；收藏与提醒将无法再同步，且需要重新注册新设备。")
        }
        .alert(securityOperation?.title ?? "存储与账号安全",
               isPresented: Binding(get: { securityOperation != nil }, set: { if !$0 { securityOperation = nil } }),
               presenting: securityOperation) { operation in
            Button(operation.title, role: .destructive) { Task { await performSecurityOperation(operation) } }
            Button("取消", role: .cancel) {}
        } message: { operation in
            Text(operation.message)
        }
        .task { await controller.syncActions() }
        .sheet(item: $editingSavedLogin, onDismiss: readSavedLogins) { portal in
            CampusSavedLoginSettings(portal: portal) { toast = $0 }
        }
        #if os(iOS)
        .fullScreenCover(isPresented: $showingOnboarding) { onboardingReplay }
        #else
        .sheet(isPresented: $showingOnboarding) { onboardingReplay.frame(minWidth: 360, minHeight: 560) }
        #endif
        .onChange(of: subpage) { _, newValue in
            onSubpageChange(newValue != .root)
            if newValue == .security { readSavedLogins() }
        }
    }

    // MARK: Root

    private var groups: [(String?, [(String, String?, String, CampusIconName, String, (() -> Void)?)])] {
        let activated = controller.deviceActivated && !controller.deviceRevoked
        let deviceValue = controller.deviceRevoked ? "已吊销" : (activated ? "已激活" : "未激活")
        let subCount = controller.subscriptions?.count
        let chargeSync = ChargeRules.parseISO8601Millis(controller.stationsUpdatedAt)
            .map { Date(timeIntervalSince1970: Double($0) / 1000) }
        let lastSync = [academic?.cachedScheduleAt, academic?.cachedExamsAt, chargeSync].compactMap { $0 }.max()
        let syncValue = lastSync.map { "上次 \($0.formatted(date: .omitted, time: .shortened))" } ?? "立即同步"
        return [
            ("账号与安全", [
                ("教务账号", "个人课表与考试安排", academic?.accountSummary ?? "管理账号", .user, "blue", { openAcademic?(.account) }),
                ("数据同步", "刷新充电桩实时数据", controller.state.loading || academic?.loading == true ? "正在同步…" : syncValue, .sync, "green", {
                    Task {
                        async let charging: Void = controller.refresh()
                        if let academic, academic.canSync { await academic.refresh() }
                        await charging
                    }
                }),
                ("存储与账号安全", "缓存与凭据", "缓存与凭据", .storage, "sky", { subpage = .security })
            ]),
            ("体验与组件", [
                ("外观主题", nil, themeMode.label, .sun, "amber", { subpage = .appearance }),
                ("推送与提醒", "上课、考试、充电与通知汇总", subCount.map { "\($0) 项" } ?? "设置", .bell, "red", { subpage = .notifications }),
                ("桌面小组件", "今日课表 · 整周课表 · 校园状态", "3 款可添加", .grid, "blue", { subpage = .widgets }),
                ("充电设备与实况", "仅用于充电后端，不含教务信息", deviceValue, .bolt, "teal", { subpage = .chargeDevice })
            ]),
            ("支持与更多", [
                ("支持开发者", "共建致谢", "共建致谢", .heart, "pink", { subpage = .support }),
                ("反馈交流", "QQ 群", "QQ 群", .chat, "sky", { subpage = .feedback }),
                ("河科大生存指北", "开源指南", "开源指南", .book, "teal", {
                    openURL(CampusGeo.guideURL)
                }),
                ("软件更新", "检查更新与安装包", updates.updateAvailable ? "有更新" : CampusReleaseController.installedVersion,
                 .refresh, "violet", { openUpdates(from: .root) })
            ])
        ]
    }

    private var rootContent: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("我的").font(.campus(34, .bold)).foregroundStyle(theme.ink).tracking(-0.5)
                .padding(.leading, 4).padding(.top, 14).padding(.bottom, 8)

            // search field (pf-search)
            CampusSearchField(placeholder: "搜索设置项", text: $query, height: 46, capsule: true)

            // identity card (pf-identity)
            Button { subpage = .about } label: {
                HStack(spacing: 14) {
                    AppIconView()
                        .frame(width: 54, height: 54)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .shadow(color: .black.opacity(0.14), radius: 7, x: 0, y: 4)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("科小喵").font(.campus(18, .bold)).foregroundStyle(theme.ink)
                        Text("版本 \(CampusReleaseController.installedVersion) · iOS 原生版").font(.campus(12.5)).foregroundStyle(theme.grey)
                    }
                    Spacer()
                    CampusIcon(.arrow, size: 14, color: theme.faint)
                }
                .padding(.horizontal, 16).padding(.vertical, 15)
                .background(theme.card)
                .clipShape(RoundedRectangle(cornerRadius: Radius.suggestion, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Radius.suggestion, style: .continuous).stroke(Color.rgba(15, 23, 42, 0.04), lineWidth: 1))
            }
            .buttonStyle(PressScaleButtonStyle(scale: 0.978))

            let terms = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().split(separator: " ").map(String.init)
            ForEach(Array(groups.enumerated()), id: \.offset) { _, group in
                let rows = group.1.filter { row in
                    terms.isEmpty || terms.allSatisfy { t in
                        "\(row.0) \(row.1 ?? "") \(row.2) \(group.0 ?? "")".lowercased().contains(t)
                    }
                }
                if !rows.isEmpty {
                    VStack(alignment: .leading, spacing: 7) {
                        if let title = group.0 {
                            Text(title).font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                                .padding(.horizontal, 16).padding(.top, 4)
                        }
                        VStack(spacing: 0) {
                            ForEach(Array(rows.enumerated()), id: \.offset) { idx, row in
                                profileRow(title: row.0, desc: nil, value: row.2, icon: row.3, tone: row.4,
                                           active: row.2.hasPrefix("已登录") || row.2 == "已激活", action: row.5)
                                if idx < rows.count - 1 {
                                    Rectangle().fill(theme.outline.opacity(0.6)).frame(height: 0.5)
                                        .padding(.leading, 63)
                                }
                            }
                        }
                        .background(theme.card)
                        .clipShape(RoundedRectangle(cornerRadius: Radius.suggestion, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: Radius.suggestion, style: .continuous).stroke(Color.rgba(15, 23, 42, 0.04), lineWidth: 1))
                    }
                }
            }
            if !terms.isEmpty && groups.allSatisfy({ g in g.1.allSatisfy { row in
                !terms.allSatisfy { t in "\(row.0) \(row.1 ?? "") \(row.2) \(g.0 ?? "")".lowercased().contains(t) }
            } }) {
                Text("没有找到相关设置").font(.campus(13)).foregroundStyle(theme.grey).frame(maxWidth: .infinity).padding(.vertical, 28)
            }
        }
    }

    private func toneColor(_ tone: String) -> Color {
        switch tone {
        case "blue": return AccentColors.pfBlue
        case "green": return AccentColors.pfGreen
        case "amber": return AccentColors.pfAmber
        case "violet": return AccentColors.pfViolet
        case "teal": return AccentColors.pfTeal
        case "sky": return AccentColors.pfSky
        case "pink": return AccentColors.pfPink
        case "red": return theme.statusFault
        default: return theme.grey
        }
    }

    private func profileRow(title: String, desc: String?, value: String, icon: CampusIconName,
                            tone: String, active: Bool = false, action: (() -> Void)?) -> some View {
        Button { Haptics.light(); action?() } label: {
            HStack(spacing: 13) {
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(LinearGradient(colors: [toneColor(tone).opacity(0.76), toneColor(tone)],
                                         startPoint: .top, endPoint: .bottom))
                    .frame(width: 32, height: 32)
                    .overlay(CampusIcon(icon, size: 17, color: .white, lineWidth: 2))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.campus(15.5, .semibold)).foregroundStyle(tone == "red" ? theme.statusFault : theme.ink)
                    if let desc { Text(desc).font(.campus(12.5)).foregroundStyle(theme.grey).lineLimit(1) }
                }
                Spacer(minLength: 6)
                HStack(spacing: 5) {
                    if active {
                        Circle().fill(theme.statusAvailable).frame(width: 6, height: 6)
                            .accessibilityHidden(true)
                    }
                    Text(value).font(.campus(13)).foregroundStyle(theme.grey).lineLimit(1)
                }
                if action != nil { CampusIcon(.arrow, size: 14, color: theme.faint) }
            }
            .padding(.horizontal, 16).padding(.vertical, 11)
            .frame(minHeight: 55)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.985))
        .disabled(action == nil)
    }

    // MARK: Subpages

    private var subpageHeader: some View {
        CampusHeader(title: subpage.title, onBack: {
            Haptics.light()
            withAnimation(Motion.page) {
                switch subpage {
                case .privacy: subpage = .about
                case .updates: subpage = updatesParent
                default: subpage = .root
                }
            }
        }, extra: {
            #if os(iOS)
            AnyView(Group {
                if subpage == .widgets {
                    CampusGlassAction("添加说明") { widgetHelpOpen = true }
                }
            })
            #else
            AnyView(EmptyView())
            #endif
        })
        .padding(.bottom, 2)
    }

    @ViewBuilder private var subpageContent: some View {
        switch subpage {
        case .root:
            EmptyView()
        case .appearance:
            appearancePage
        case .privacy:
            privacyPage
        case .about:
            CampusAboutView(academic: academic,
                            hasUpdate: updates.updateAvailable,
                            openUpdates: { openUpdates(from: .about) },
                            replayOnboarding: { showingOnboarding = true },
                            openPrivacy: { subpage = .privacy })
        case .updates:
            CampusUpdatesView(updates: updates, checkOnOpen: updatesParent == .about)
        case .chargeDevice:
            chargeDevicePage
        case .security:
            securityPage
        case .notifications:
            #if os(iOS)
            CampusAcademicReminderSettings()
            ChargeNotificationSettings(subscriptionCount: controller.subscriptions?.count)
            CampusNoticeDigestSettings()
            #else
            Text("请在 iOS App 中开启充电桩空闲提醒。")
                .font(.campus(13)).foregroundStyle(theme.grey)
            #endif
        case .widgets:
            #if os(iOS)
            CampusWidgetSettings(showingHelp: $widgetHelpOpen)
            #else
            Text("在 iOS 主屏幕添加科小喵小组件。").font(.campus(13)).foregroundStyle(theme.grey)
            #endif
        case .support:
            CommunitySupportView()
        case .feedback:
            CommunityFeedbackView(controller: controller, studyConnected: studyConnected) { toast = $0 }
        }
    }

    private var appearancePage: some View {
        VStack(alignment: .leading, spacing: 14) {
            SurfaceCard(radius: Radius.suggestion, padding: 16) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("浅色 / 深色 / 跟随系统").font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                    ForEach(CampusThemeMode.allCases, id: \.self) { mode in
                        Button { themeRaw = mode.rawValue; toast = "已切换为「\(mode.label)」" } label: {
                            HStack {
                                Text(mode.label).font(.campus(14)).foregroundStyle(theme.ink)
                                Spacer()
                                if themeMode == mode {
                                    CampusIcon(.check, size: 16, color: theme.iris)
                                }
                            }
                            .padding(.vertical, 8)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            SurfaceCard(radius: Radius.suggestion, padding: 16) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("交互动效").font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                    CampusSegmented(options: [(true, "液态折射"), (false, "轻量流畅")], selection: $refraction, liquid: true)
                    Text(refraction ? "底栏和分段选项支持长按折射及横向拖动。" : "底栏和分段选项使用纯色材质。")
                        .font(.campus(12)).foregroundStyle(theme.grey)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private var privacyPage: some View {
        VStack(alignment: .leading, spacing: 12) {
            SurfaceCard(radius: Radius.suggestion, padding: 16) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        CampusIcon(.shield, size: 15, color: theme.iris)
                        Text("本地优先 · 开源透明").font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                    }
                    Text("科小喵 iOS 隐私说明").font(.campus(17, .bold)).foregroundStyle(theme.ink)
                    Text("教务与学习通使用各自的官方登录页。会话保存在本机的独立网页数据中。开启自动续登时，凭据保存在本机钥匙串，续登只在对应服务的官方认证页面提交。退出账号会清除对应会话和保存的凭据。校园地图经授权后在本机显示当前位置和估算距离。")
                        .font(.campus(13)).foregroundStyle(theme.body).lineSpacing(4)
                }
            }
            SurfaceCard(radius: Radius.suggestion, padding: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("匿名设备凭证").font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                    Text("充电收藏与提醒使用 ADR-005/006 匿名设备凭证（cc_dev_…），仅发给 charge.qianze.top；不包含任何教务或个人身份信息。换手机或重装即视为新设备。")
                        .font(.campus(12.5)).foregroundStyle(theme.grey).lineSpacing(3)
                }
            }
            Text("桌面小组件在本机共享已同步的课表、考试日期、学习通待办数量及照明电量。退出相应账号或解除宿舍绑定后会移除对应的小组件数据。")
                .font(.campus(12)).foregroundStyle(theme.grey)
            Text("本项目遵循 MIT 开源许可协议 · 源码托管于 GitHub (asweopqvcbmbko-cmyk/kexiaomiao)")
                .font(.campus(11)).foregroundStyle(theme.grey)
        }
    }

    private func openUpdates(from parent: Subpage) {
        updatesParent = parent
        subpage = .updates
    }

    private var onboardingReplay: some View {
        CampusOnboarding(replay: true) { _ in showingOnboarding = false }
    }

    private var chargeDevicePage: some View {
        let activated = controller.deviceActivated && !controller.deviceRevoked
        return VStack(alignment: .leading, spacing: 12) {
            SurfaceCard(radius: Radius.suggestion, padding: 0) {
                VStack(spacing: 0) {
                    profileRow(title: "设备状态",
                               desc: "仅用于充电后端，不含任何教务信息",
                               value: controller.deviceRevoked ? "已吊销" : (activated ? "已激活" : "未激活"),
                               icon: .bolt, tone: "teal", action: nil)
                    Rectangle().fill(Color.rgba(15, 23, 42, 0.06)).frame(height: 0.5).padding(.leading, 59)
                    profileRow(title: "收藏与提醒",
                               desc: "已同步到自建充电后端",
                               value: "\(controller.favorites?.count ?? 0) 收藏 · \(controller.subscriptions?.count ?? 0) 提醒",
                               icon: .heart, tone: "pink", action: nil)
                    Rectangle().fill(Color.rgba(15, 23, 42, 0.06)).frame(height: 0.5).padding(.leading, 59)
                    profileRow(title: "轮换设备凭证",
                               desc: "换发新的匿名令牌，旧令牌立即失效",
                               value: activated ? "换发" : "未激活",
                               icon: .refresh, tone: "blue", action: activated ? {
                                   Task { await controller.rotateDevice() }
                               } : nil)
                    Rectangle().fill(Color.rgba(15, 23, 42, 0.06)).frame(height: 0.5).padding(.leading, 59)
                    profileRow(title: "注销并重置设备",
                               desc: "吊销匿名设备并清除本机密钥，需二次确认",
                               value: activated ? "注销" : "未激活",
                               icon: .logout, tone: "red", action: activated ? { confirmRevoke = true } : nil)
                }
            }
            Text("设备凭证保存在本机安全存储（Keychain，iOS 17+）；注销后需重新注册新设备，原收藏与提醒不会迁移。")
                .font(.campus(12)).foregroundStyle(theme.grey)
        }
    }

    private var securityPage: some View {
        VStack(alignment: .leading, spacing: 12) {
            SurfaceCard(radius: Radius.suggestion, padding: 0) {
                VStack(spacing: 0) {
                    profileRow(title: "缓存管理",
                               desc: "清除本地业务缓存",
                               value: "清除", icon: .storage, tone: "sky") { securityOperation = .cache }
                    Divider().padding(.leading, 59)
                    profileRow(title: "退出学习通",
                               desc: "移除学习通会话与自动续登凭据",
                               value: studyConnected ? "已登录" : "未登录", icon: .logout, tone: "amber",
                               action: study == nil ? nil : { securityOperation = .study })
                    Divider().padding(.leading, 59)
                    profileRow(title: "清除登录凭据",
                               desc: "清除登录会话、凭据和账号缓存",
                               value: "", icon: .shield, tone: "red",
                               action: academic != nil && study != nil ? { securityOperation = .credentials } : nil)
                }
            }
            SurfaceCard(radius: Radius.suggestion, padding: 0) {
                VStack(spacing: 0) {
                    savedLoginRow(.education, title: "教务自动续登")
                    Divider().padding(.leading, 59)
                    savedLoginRow(.study, title: "学习通自动续登")
                }
            }
            Text("可将用于续登的凭据保存在本机钥匙串。退出账号会清除网页会话并关闭该账号的自动续登。")
                .font(.campus(12)).foregroundStyle(theme.grey)
        }
        .disabled(securityBusy)
    }

    private func performSecurityOperation(_ operation: SecurityOperation) async {
        guard !securityBusy else { return }
        securityBusy = true
        defer {
            securityBusy = false
            readSavedLogins()
        }
        switch operation {
        case .cache:
            notices?.clearCachedData()
            catalog?.clearCachedData()
            let articleCache = await CampusNoticeArticleStore.shared.clear()
            let catalogCache = await CacheStore.shared.remove(keys: ["resource-catalog", "resource-ugc", "food-catalog"])
            let classrooms = await ClassroomView.clearCachedData()
            let education = await academic?.clearCachedData() ?? true
            let learning = await study?.clearCachedData() ?? true
            let charging: Bool
            do { try await controller.clearCachedStations(); charging = true }
            catch { charging = false }
            toast = articleCache && catalogCache && classrooms && education && learning && charging ?
                "已清除业务缓存" : "部分缓存暂未清除，请重试"
        case .study:
            let success = await study?.signOut() ?? false
            toast = success ? "已退出学习通" : "部分学习通账号数据暂未清除，请重试"
        case .credentials:
            notices?.invalidatePortal()
            let education = await academic?.signOut() ?? false
            let learning = await study?.signOut() ?? false
            toast = education && learning ? "已清除登录凭据和账号数据" : "部分登录数据暂未清除，请重试"
        }
    }

    private func readSavedLogins() {
        savedLogins = Set([CampusPortal.education, .study].filter { CampusSavedLogin.shared.hasCredential($0) })
    }

    private func savedLoginRow(_ portal: CampusPortal, title: String) -> some View {
        let enabled = savedLogins.contains(portal)
        return VStack(alignment: .leading, spacing: 0) {
            profileRow(title: title, desc: "本机钥匙串", value: enabled ? "修改" : "设置", icon: .shield, tone: "green") {
                editingSavedLogin = portal
            }
            if enabled {
                Button("关闭自动续登并移除凭据", role: .destructive) {
                    Task {
                        let cleared = await CampusSavedLogin.shared.remove(portal)
                        readSavedLogins()
                        toast = cleared ? "已移除保存的凭据" : "自动续登已关闭，钥匙串暂时无法移除该条目。"
                    }
                }
                .font(.campus(12, .semibold)).padding(.leading, 59).padding(.bottom, 10)
            }
        }
    }

    private func openURL(_ url: URL) {
        #if canImport(UIKit)
        UIApplication.shared.open(url)
        #endif
    }
}

#if os(iOS)
private struct ChargeNotificationSettings: View {
    @Environment(\.theme) private var theme
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var openURL
    @AppStorage(ChargeNotificationPreference.key) private var enabled = false
    @State private var permission: UNAuthorizationStatus = .notDetermined
    @State private var message: String?
    let subscriptionCount: Int?

    var body: some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 12) {
                Text("充电桩空闲提醒").font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                Text(subscriptionCount.map { "已同步 \($0) 项一次性提醒" } ?? "提醒订阅尚未同步")
                    .font(.campus(12)).foregroundStyle(theme.slate)
                if permission == .denied {
                    Button("打开系统通知设置") {
                        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                    }
                    .buttonStyle(.bordered)
                } else {
                    Toggle("接收空闲通知", isOn: Binding(get: { enabled }, set: setEnabled))
                        .font(.campus(14, .semibold))
                }
                if let message { Text(message).font(.campus(12)).foregroundStyle(theme.statusFault) }
                Text("收到站点或插口的空闲事件后提醒一次。前台每分钟检查，后台检查由 iOS 调度。")
                    .font(.campus(12)).foregroundStyle(theme.grey)
            }
        }
        .tint(theme.iris)
        .task(id: phase) {
            if phase == .active { await refreshPermission() }
        }
    }

    private func refreshPermission() async {
        permission = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if permission == .denied { enabled = false }
    }

    private func setEnabled(_ wantsAlerts: Bool) {
        if !wantsAlerts {
            enabled = false
            return
        }
        Task {
            do {
                enabled = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
                message = nil
            } catch {
                message = "暂时无法开启系统通知，请重试。"
            }
            await refreshPermission()
        }
    }
}
#endif

/// App icon view: uses the asset catalog on iOS, a bundled image on macOS gallery.
public struct AppIconView: View {
    public init() {}
    public var body: some View {
        Group {
            #if canImport(UIKit)
            Image("CampusAppIcon").resizable().scaledToFill()
            #else
            ZStack {
                LinearGradient(colors: [ThemeColors.light.iris, ThemeColors.light.irisTop], startPoint: .top, endPoint: .bottom)
                CampusIcon(.cat, size: 26, color: .white)
            }
            #endif
        }
    }
}
