import SwiftUI
import CampusDesign
import CampusCore

public struct StudyHomeView: View {
    @Environment(\.theme) private var theme
    @Environment(\.openURL) private var openURL
    @StateObject private var controller: StudyController
    @ObservedObject private var academic: AcademicController
    @State private var section: StudyController.Section = .todo
    @State private var browser: CampusPortalDestination?
    @State private var settingsOpen = false
    @State private var savedLoginOpen = false
    @State private var savedLoginFromSettings = false
    @State private var hasSavedLogin = false
    @State private var loginCompleted = false
    @State private var courseQuery = ""
    @State private var showCompleted = false
    @State private var showFinishedCourses = false
    @State private var showOtherMaterials = false
    @State private var taskFilter: StudyTask.Kind?
    @StateObject private var downloads = StudyDownloadHistory()
    @State private var document: StudyDownload?
    @State private var showAllDownloads = false
    @AppStorage("campus.study.autoProgress") private var autoProgress = true

    public init() {
        _controller = StateObject(wrappedValue: StudyController())
        academic = AcademicController()
    }

    init(controller: StudyController, academic: AcademicController) {
        _controller = StateObject(wrappedValue: controller)
        self.academic = academic
    }

    public var body: some View {
        ZStack {
            CampusBackground()
            AdaptiveScroll {
                VStack(alignment: .leading, spacing: 14) {
                    if controller.examMode {
                        NoticeBanner("考试安全模式已开启。关闭后可继续同步或打开学习通。")
                    } else if let message = controller.message {
                        NoticeBanner(message)
                        if controller.renewalRequiresManualLogin {
                            Button("在官方页面手动登录", action: openLogin)
                                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                        }
                    } else {
                        TimelineView(.periodic(from: .now, by: 30)) { update in
                            if controller.renewalPaused(at: update.date) {
                                NoticeBanner("临近或正在考试，学习通自动续登已暂停。")
                            }
                        }
                    }
                    if let cachedAt = controller.cachedAt {
                        NoticeBanner("上次同步 \(cachedAt.formatted(date: .abbreviated, time: .shortened))")
                    }

                    if !controller.connected && controller.cachedAt == nil {
                        connectCard
                    } else {
                        heroCard
                        CampusSegmented(
                            options: [
                                (.todo, controller.todo.isEmpty ? "待办" : "待办 \(controller.todo.count)"),
                                (.materials, downloads.items.isEmpty ? "资料" : "资料 · \(downloads.items.count)"), (.progress, "进度")
                            ],
                            selection: $section, liquid: true
                        )
                        switch section {
                        case .todo: taskList
                        case .materials, .progress: courseList
                        }
                    }
                    Color.clear.frame(height: 96)
                }
                .padding(.horizontal, 16)
            }
            .refreshable { if controller.canSync { await refreshSection() } }
            .campusPinnedHeader(bottom: 14) {
                CampusHeader(title: "学习通", sub: controller.canSync ? "\(controller.todo.count) 项待办" : "连接学习通后自动汇总待办",
                             onRefresh: refreshAction, refreshing: controller.loading) {
                    AnyView(HStack(spacing: 6) {
                        headerAction("设置") { settingsOpen = true }
                        headerAction("打开 App", action: openStudyApp)
                            .disabled(controller.examMode)
                    })
                }
            }
        }
        .task { await controller.restoreIfNeeded() }
        .task(id: section) {
            if section != .todo, controller.connected { await controller.refresh(section, ifNeeded: true) }
                if section == .progress && autoProgress { await controller.refreshProgress(ifNeeded: true) }
        }
        .sheet(item: $browser, onDismiss: finishBrowser) { destination in
            CampusPortalSheet(destination: destination, onDone: { loginCompleted = true }, onDownload: { url, course in
                downloads.record(url, course: course)
            })
        }
        .sheet(item: $document) { StudyDownloadPreview(download: $0) }
        .sheet(isPresented: $settingsOpen) { settings }
        .sheet(isPresented: $savedLoginOpen) {
            CampusSavedLoginSettings(portal: .study) { _ in
                hasSavedLogin = CampusSavedLogin.shared.hasCredential(.study)
                Task { await refreshSection() }
            }
        }
        .onAppear { hasSavedLogin = CampusSavedLogin.shared.hasCredential(.study) }
        .onChange(of: taskFilter) { _, filter in
            if filter == .activity { Task { await controller.loadActivitiesIfNeeded() } }
        }
    }

    private func headerAction(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                .fixedSize().padding(.horizontal, 12).frame(height: Space.control)
                .background(theme.irisTint, in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private var refreshAction: (() -> Void)? {
        guard !controller.examMode else { return nil }
        return {
            if controller.canSync { Task { await refreshSection() } }
            else { openLogin() }
        }
    }

    private func refreshSection() async {
        let selected = section
        let activities = selected == .todo && taskFilter == .activity ? true : nil
        await controller.refresh(selected, includeActivities: activities)
        if selected == .progress && section == .progress { await controller.refreshProgress(ifNeeded: false) }
    }

    private var connectCard: some View {
        SurfaceCard(radius: Radius.card, padding: 20) {
            VStack(spacing: 10) {
                CampusIcon(.grid, size: 26, color: theme.iris)
                    .frame(width: 52, height: 52)
                    .background(theme.irisTint, in: RoundedRectangle(cornerRadius: 16))
                Text("连接超星学习通").font(.campus(18, .bold)).foregroundStyle(theme.ink)
                Text("在应用内登录一次学习通，使用手机号、验证码或河科大机构账号。登录后即可汇总课程的待办作业与考试，点击直达提交页。")
                    .font(.campus(13)).foregroundStyle(theme.grey)
                    .lineSpacing(3).multilineTextAlignment(.center)
                    .frame(maxWidth: 320)
                VStack(spacing: 10) {
                    Button(action: openLogin) {
                        Text(controller.loading ? "正在连接…" : "登录超星学习通")
                            .font(.campus(14, .semibold)).foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 42)
                            .background(theme.iris, in: RoundedRectangle(cornerRadius: 13))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                    if hasSavedLogin {
                        Button("使用已保存的学习通账号") { Task { await refreshSection() } }
                            .disabled(controller.loading || controller.renewalPaused())
                    } else {
                        Button("设置学习通自动续登") { savedLoginOpen = true }
                    }
                    Button(action: openStudyApp) {
                        Text("打开学习通 App")
                            .font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                            .frame(maxWidth: .infinity, minHeight: 42)
                            .background(theme.chip, in: RoundedRectangle(cornerRadius: 13))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                }
                .padding(.top, 6)
            }
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity)
            .disabled(controller.loading || controller.examMode)
        }
    }

    private var heroCard: some View {
        let item = controller.todo.first
        let urgent = (item?.deadlineMinutes ?? Int.max) <= 120
        let gradient = urgent ? LinearGradient(colors: [Color(hex: "#e65c42"), Color(hex: "#f98963")],
                                               startPoint: .topLeading, endPoint: .bottomTrailing) : theme.irisGradient
        return Button {
            if let item { open(item.url, title: item.title) }
        } label: {
            VStack(alignment: .leading, spacing: 13) {
                HStack {
                    Text(item.map { (urgent ? "即将截止" : "最近待办") + " · " + $0.kind.label } ?? "待办总览")
                        .font(.campus(11.5, .semibold))
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(.white.opacity(0.22), in: Capsule())
                    Spacer()
                    Text(item?.course.isEmpty == false ? item?.course ?? "" : "学习通")
                        .font(.campus(12.5, .medium)).lineLimit(1)
                }
                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(item?.title ?? (controller.message == nil ? "当前没有未完成待办" : "部分待办未能更新"))
                            .font(.campus(21, .bold)).lineLimit(2)
                        if let item {
                            Text(item.url == nil ? "共 \(controller.todo.count) 项未完成待办" : "共 \(controller.todo.count) 项未完成待办 · 点击直达任务页 ›")
                                .font(.campus(13)).opacity(0.87)
                        }
                    }
                    Spacer(minLength: 0)
                    if let item {
                        let remaining = controller.displayRemaining(item)
                        Text(remaining.isEmpty ? (item.status.isEmpty ? "进行中" : item.status) : remaining)
                            .font(.campus(17, .bold)).lineLimit(2).multilineTextAlignment(.center)
                            .padding(.horizontal, 11).padding(.vertical, 9)
                            .background(.black.opacity(0.17), in: RoundedRectangle(cornerRadius: 15))
                    }
                }
            }
            .foregroundStyle(.white)
            .padding(18)
            .frame(maxWidth: .infinity, minHeight: 137, alignment: .leading)
            .background {
                ZStack(alignment: .topTrailing) {
                    gradient
                    Circle().fill(.white.opacity(0.12)).frame(width: 150, height: 150).offset(x: 38, y: -48)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 22))
            .shadowSpec(Shadows.wash(theme))
        }
        .buttonStyle(PressScaleButtonStyle())
        .disabled(item?.url == nil || controller.examMode)
    }

    private var taskList: some View {
        let all = controller.visibleTasks(includingNonTask: true)
        let base = taskFilter == .activity ? all : controller.visibleTasks
        let scoped = base.filter { taskFilter == nil || $0.kind == taskFilter }
        let history = scoped.filter { $0.completed || controller.isExpired($0) || controller.completed.contains($0.id) }
        let finished = Set(history.map(\.id))
        let items = taskFilter == .activity ? scoped.filter { !finished.contains($0.id) }
            : controller.todo.filter { taskFilter == nil || $0.kind == taskFilter }
        let hidden = controller.hideNonTaskActivities ? all.count { $0.nonTaskActivity == true } : 0
        return VStack(alignment: .leading, spacing: 10) {
            CampusChipFlow() {
                taskChip(nil, title: "全部", count: controller.todo.count)
                taskChip(.work, title: "作业", count: controller.todo.count { $0.kind == .work })
                taskChip(.exam, title: "考试", count: controller.todo.count { $0.kind == .exam })
                taskChip(.activity, title: "活动", count: all.count { $0.kind == .activity })
            }
            .padding(.top, 11)
            if controller.loading && controller.tasks == nil {
                SkeletonBlock(height: 80)
            } else if items.isEmpty {
                EmptyCard(title: "暂无未完成待办", sub: "新的作业与考试会在同步后显示。", icon: .task)
            } else {
                HStack {
                    Text("近期进行中").font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                    Spacer()
                    Text("\(items.count)").font(.campus(11, .bold)).foregroundStyle(theme.grey)
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(theme.chip, in: Capsule())
                }
                .padding(.horizontal, 4)
                taskGroup(items, complete: false)
            }
            if hidden > 0 && taskFilter != .activity {
                HStack(alignment: .top) {
                    Text("已隐藏 \(hidden) 项签到、通知等非任务活动").font(.campus(12)).foregroundStyle(theme.grey)
                    Spacer(minLength: 5)
                    Button("去「活动」查看") { taskFilter = .activity }
                        .font(.campus(12, .semibold)).foregroundStyle(theme.iris).fixedSize()
                }
                .padding(.horizontal, 4).padding(.vertical, 6)
            }
            if !history.isEmpty {
                Button(showCompleted ? "收起已处理" : "查看已处理 \(history.count) 项") {
                    withAnimation(Motion.quick) { showCompleted.toggle() }
                }
                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                if showCompleted {
                    taskGroup(history, complete: true)
                }
            }
            if !items.isEmpty {
                Text("点击左侧圆圈可标记完成 · 点按条目打开学习通")
                    .font(.campus(11)).foregroundStyle(theme.grey)
                    .frame(maxWidth: .infinity).padding(.top, 18)
            }
        }
    }

    private func taskChip(_ filter: StudyTask.Kind?, title: String, count: Int) -> some View {
        let active = taskFilter == filter
        return Button {
            Haptics.light()
            withAnimation(Motion.quick) { taskFilter = filter }
        } label: {
            Text("\(title) \(count)").font(.campus(13, .semibold))
                .foregroundStyle(active ? theme.iris : theme.grey)
                .padding(.horizontal, 13).frame(minHeight: 32)
                .background(active ? theme.irisTint : theme.card, in: Capsule())
                .overlay(Capsule().strokeBorder(active ? theme.iris.opacity(0.35) : theme.hairline, lineWidth: 1))
        }
        .buttonStyle(PressScaleButtonStyle())
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func taskGroup(_ items: [StudyTask], complete: Bool) -> some View {
        SurfaceCard(radius: Radius.card, padding: 0) {
            VStack(spacing: 0) {
                ForEach(items) { item in
                    taskRow(item, complete: complete)
                    if item.id != items.last?.id { Divider().padding(.horizontal, 13) }
                }
            }
        }
    }

    private func taskRow(_ item: StudyTask, complete: Bool) -> some View {
        let remaining = controller.displayRemaining(item)
        return Group {
            HStack(spacing: 9) {
                if !item.completed && !controller.isExpired(item) {
                    Button {
                        controller.markComplete(item)
                    } label: {
                        Image(systemName: complete ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(complete ? theme.iris : theme.grey)
                            .frame(width: 35, height: 44)
                    }
                    .buttonStyle(PressScaleButtonStyle())
                    .accessibilityLabel(complete ? "取消标记完成" : "在本机标记为完成")
                }
                Button {
                    open(item.url, title: item.title)
                } label: {
                    HStack(spacing: 6) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.title).font(.campus(15.5, .bold)).foregroundStyle(theme.ink).lineLimit(1)
                            HStack(spacing: 6) {
                                Text(item.kind.label).font(.campus(10, .semibold)).foregroundStyle(theme.iris)
                                    .padding(.horizontal, 6).padding(.vertical, 3).background(theme.irisTint, in: RoundedRectangle(cornerRadius: 5))
                                Text(item.course).font(.campus(12)).foregroundStyle(theme.grey).lineLimit(1)
                            }
                        }
                        Spacer(minLength: 5)
                        let status = remaining.isEmpty ? item.status : remaining
                        if !status.isEmpty {
                            Text(status).font(.campus(11, .semibold)).foregroundStyle(theme.iris).lineLimit(1)
                                .padding(.horizontal, 8).padding(.vertical, 6).background(theme.irisTint, in: RoundedRectangle(cornerRadius: 9))
                        }
                        if item.url != nil { CampusIcon(.arrow, size: 14, color: theme.faint) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(item.url == nil)
            }
            .padding(.horizontal, 14).padding(.vertical, 12)
        }
        .disabled(controller.examMode)
    }

    private var courseList: some View {
        let query = courseQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        let items = controller.visibleCourses.filter {
            query.isEmpty || ($0.name + " " + $0.teacher).localizedCaseInsensitiveContains(query)
        }
        return VStack(alignment: .leading, spacing: 10) {
            if section == .materials && !downloads.items.isEmpty { downloadHistory }
            CampusSearchField(placeholder: "搜索课程或老师", text: $courseQuery)
            if section == .progress && !items.isEmpty {
                if let batch = controller.progressBatch {
                    ProgressView("正在同步课程进度 \(batch.done)/\(batch.total)",
                                 value: Double(batch.done), total: Double(batch.total))
                        .font(.campus(12)).tint(theme.iris)
                } else {
                    Button("同步课程进度") {
                        Task { await controller.refreshProgress(ifNeeded: false) }
                    }
                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                    .disabled(controller.examMode || controller.progressLoading != nil)
                }
            }
            if controller.loading && controller.courses == nil {
                SkeletonBlock(height: 75)
            } else if items.isEmpty {
                EmptyCard(title: query.isEmpty ? "暂无课程" : "没有匹配的课程", sub: "可下拉重新同步。", icon: .book)
            }
            if section == .materials {
                materialGroups(items, searching: !query.isEmpty)
            } else {
                let finished = items.filter(isFinished)
                ForEach(items.filter { !isFinished($0) }) { courseCard($0) }
                if !finished.isEmpty {
                    DisclosureGroup("已完成 \(finished.count) 门", isExpanded: $showFinishedCourses) {
                        VStack(spacing: 8) {
                            ForEach(finished) { courseCard($0) }
                        }
                        .padding(.top, 8)
                    }
                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                }
            }
        }
    }

    @ViewBuilder private func materialGroups(_ items: [StudyCourse], searching: Bool) -> some View {
        let timetableNames = academic.courses?.map(\.name) ?? []
        if timetableNames.isEmpty || items.isEmpty {
            ForEach(items) { courseCard($0) }
        } else {
            let groups = Dictionary(grouping: items) { StudyCourse.matchesTimetable($0.name, timetableNames: timetableNames) }
            if let current = groups[true], !current.isEmpty {
                SectionRow("本学期课表课程")
                ForEach(current) { courseCard($0) }
            }
            if let others = groups[false], !others.isEmpty {
                if searching || groups[true] == nil {
                    SectionRow("其他课程")
                    ForEach(others) { courseCard($0) }
                } else {
                    DisclosureGroup("其他课程（\(others.count)）", isExpanded: $showOtherMaterials) {
                        VStack(spacing: 8) {
                            ForEach(others) { courseCard($0) }
                        }
                        .padding(.top, 8)
                    }
                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                }
            }
        }
    }

    private func isFinished(_ course: StudyCourse) -> Bool {
        guard let progress = controller.progress[course.id], progress.total > 0 else { return false }
        return progress.completed >= progress.total
    }

    private func courseCard(_ course: StudyCourse) -> some View {
        SurfaceCard(radius: 16, padding: 14) {
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    if section == .materials { open(course.materialsURL, title: course.name, materialCourse: course.name) }
                    else { open(course.progressURL, title: course.name) }
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(course.name).font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                            if !course.teacher.isEmpty {
                                Text(course.teacher).font(.campus(12)).foregroundStyle(theme.grey)
                            }
                        }
                        Spacer(minLength: 4)
                        CampusIcon(.arrow, size: 15, color: theme.faint)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(!controller.connected)
                if section == .progress {
                    if let progress = controller.progress[course.id] {
                        Text(progress.total == 0 ? "暂无任务点" : "已完成 \(progress.completed) / \(progress.total) 个任务点")
                            .font(.campus(12)).foregroundStyle(theme.grey)
                        if let fraction = progress.fraction { ProgressView(value: fraction).tint(theme.iris) }
                    } else {
                        Button(controller.progressLoading == course.id ? "正在更新…" : "读取课程进度") {
                            Task { await controller.loadProgress(course) }
                        }
                        .font(.campus(12.5, .semibold))
                        .foregroundStyle(theme.iris)
                        .disabled(controller.progressLoading != nil)
                    }
                }
            }
        }
        .disabled(controller.examMode)
        .contextMenu {
            Button("忽略这门课", systemImage: "eye.slash") { controller.toggleIgnoredCourse(course.name) }
        }
    }

    private var downloadHistory: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                SectionRow("最近下载")
                Spacer()
                Button("清空记录") { downloads.clear() }
                    .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
            }
            SurfaceCard(padding: 12) {
                VStack(spacing: 10) {
                    ForEach(downloads.items.prefix(showAllDownloads ? 50 : 4)) { item in
                        if item.id != downloads.items.first?.id { Divider() }
                        HStack(spacing: 8) {
                            Button { document = item } label: {
                                HStack(spacing: 8) {
                                    CampusIcon(.folder, size: 16, color: theme.iris)
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(item.filename).font(.campus(13, .semibold)).foregroundStyle(theme.ink).lineLimit(1)
                                        Text([item.course, HekehuiCatalog.formatBytes(item.bytes),
                                              item.date.formatted(.dateTime.month().day().hour().minute())]
                                            .filter { !$0.isEmpty }.joined(separator: " · "))
                                            .font(.campus(11)).foregroundStyle(theme.grey).lineLimit(1)
                                    }
                                    Spacer(minLength: 0)
                                }
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            Button { downloads.remove(item.id) } label: {
                                CampusIcon(.close, size: 14, color: theme.grey).frame(width: 30, height: 30)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("移除下载记录 \(item.filename)")
                        }
                    }
                }
            }
            if downloads.items.count > 4 {
                Button(showAllDownloads ? "收起历史记录" : "查看全部 \(downloads.items.count) 条下载历史") {
                    showAllDownloads.toggle()
                }
                .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
            }
        }
    }

    private var settings: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("考试安全模式", isOn: $controller.examMode)
                    Toggle("进入学习通后自动同步课程任务", isOn: $controller.autoActivities)
                    Toggle("进入进度页后自动同步", isOn: $autoProgress)
                    Toggle("待办隐藏签到、通知等非任务活动", isOn: $controller.hideNonTaskActivities)
                } footer: {
                    Text("开启后暂停学习通同步和内嵌打开。")
                }
                Section("按课程忽略") {
                    if controller.availableCourseNames.isEmpty {
                        Text("暂无已发现的课程").foregroundStyle(theme.grey)
                    }
                    ForEach(controller.availableCourseNames, id: \.self) { course in
                        let ignored = controller.isIgnored(course)
                        Button {
                            controller.toggleIgnoredCourse(course)
                        } label: {
                            HStack {
                                Text(course).foregroundStyle(theme.ink)
                                Spacer()
                                Text(ignored ? "已忽略" : "忽略").foregroundStyle(theme.iris)
                            }
                        }
                        .accessibilityLabel((ignored ? "取消忽略" : "忽略") + " " + course)
                    }
                }
                Button("设置学习通自动续登") { savedLoginFromSettings = true }
                    .disabled(controller.examMode)
                    .sheet(isPresented: $savedLoginFromSettings) {
                        CampusSavedLoginSettings(portal: .study) { _ in
                            hasSavedLogin = CampusSavedLogin.shared.hasCredential(.study)
                        }
                    }
                if controller.canSync {
                    Button("退出学习通账号", role: .destructive) {
                        Task { await controller.signOut(); hasSavedLogin = false; settingsOpen = false }
                    }
                }
            }
            .navigationTitle("学习通设置")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { settingsOpen = false } }
            }
        }
    }

    private func openLogin() {
        guard !controller.examMode else { return }
        browser = CampusPortalDestination(portal: .study, url: CampusPortal.study.loginURL,
                                         title: CampusPortal.study.loginTitle, isSignIn: true)
    }

    private func open(_ url: URL?, title: String, materialCourse: String? = nil) {
        guard !controller.examMode, let url, CampusPortal.study.allows(url) else { return }
        browser = CampusPortalDestination(portal: .study, url: url, title: title, materialCourse: materialCourse)
    }

    private func openStudyApp() {
        #if os(iOS)
        if let url = URL(string: "chaoxing://") {
            openURL(url) { accepted in
                if !accepted { open(URL(string: "https://i.chaoxing.com"), title: "学习通") }
            }
        }
        #else
        open(URL(string: "https://i.chaoxing.com"), title: "学习通")
        #endif
    }

    private func finishBrowser() {
        if loginCompleted {
            loginCompleted = false
            Task { await controller.loginFinished() }
        }
    }
}
