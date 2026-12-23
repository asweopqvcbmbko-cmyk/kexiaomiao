import SwiftUI
import CampusCore

@MainActor
final class StudyController: ObservableObject {
    enum Section: String, CaseIterable {
        case todo, materials, progress
    }

    @Published private(set) var tasks: [StudyTask]?
    @Published private(set) var courses: [StudyCourse]?
    @Published private(set) var activities: [StudyTask]?
    @Published private(set) var progress: [String: StudyProgress] = [:]
    @Published private(set) var completed: Set<String> = []
    @Published private(set) var connected = false
    @Published private(set) var loading = false
    @Published private(set) var progressLoading: String?
    @Published private(set) var progressBatch: (done: Int, total: Int)?
    @Published private(set) var message: String?
    @Published private(set) var renewalRequiresManualLogin = false
    @Published private(set) var cachedAt: Date?
    @Published private(set) var ignoredCourses: [String]
    @Published var autoActivities: Bool {
        didSet { defaults.set(autoActivities, forKey: "campus.study.autoActivities") }
    }
    @Published var hideNonTaskActivities: Bool {
        didSet {
            defaults.set(hideNonTaskActivities, forKey: "campus.study.hideNonTaskActivities")
            syncWidget()
        }
    }
    @Published var examMode: Bool {
        didSet {
            defaults.set(examMode, forKey: "campus.study.examMode")
            if examMode {
                refreshTask?.cancel()
                progressReader?.cancel()
                request = nil
                loading = false
                progressRequest = nil
                progressLoading = nil
                progressBatch = nil
            }
        }
    }

    private let defaults: UserDefaults
    private let cache = CacheStore.shared
    private var request: UUID?
    private var progressRequest: UUID?
    private var refreshTask: Task<Void, Never>?
    private var progressReader: CampusPortalReader?
    private var taskDeadlines: [String: Date] = [:]
    private var examObservedAt: [String: Date] = [:]
    private var attemptedRestore = false
    private var clearing = false
    private var accountRevision = UUID()
    private var dashboardFetchedAt: Date?
    private static let sessionHint = "campus.study.hasSession"
    private static let snapshotKey = "study-snapshot"
    private static let completedKey = "campus.study.manuallyCompleted"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        completed = Set(defaults.stringArray(forKey: Self.completedKey) ?? [])
        examMode = defaults.bool(forKey: "campus.study.examMode")
        ignoredCourses = defaults.stringArray(forKey: "campus.study.ignoredCourses") ?? []
        autoActivities = defaults.object(forKey: "campus.study.autoActivities") as? Bool ?? true
        hideNonTaskActivities = defaults.object(forKey: "campus.study.hideNonTaskActivities") as? Bool ?? true
    }

    var todo: [StudyTask] {
        visibleTasks.filter {
            !$0.completed && !isExpired($0) && !completed.contains($0.id)
        }.sorted {
            let a = $0.deadlineMinutes ?? Int.max
            let b = $1.deadlineMinutes ?? Int.max
            return a == b ? $0.id < $1.id : a < b
        }
    }

    func isExpired(_ task: StudyTask, now: Date = .now) -> Bool {
        task.expired || (taskDeadlines[task.id].map { $0 <= now } ?? false)
    }

    func displayRemaining(_ task: StudyTask) -> String {
        if let date = taskDeadlines[task.id], cachedAt != nil {
            return date <= .now ? "已截止" : "截止 \(date.formatted(date: .abbreviated, time: .shortened))"
        }
        return task.remaining
    }

    var visibleCourses: [StudyCourse] { (courses ?? []).filter { !isIgnored($0.name) } }

    var visibleTasks: [StudyTask] {
        visibleTasks(includingNonTask: !hideNonTaskActivities)
    }

    func visibleTasks(includingNonTask: Bool) -> [StudyTask] {
        ((tasks ?? []) + (activities ?? [])).filter { !isIgnored($0.course) && (includingNonTask || $0.nonTaskActivity != true) }
    }

    var availableCourseNames: [String] {
        var used: Set<String> = []
        return (ignoredCourses + (courses ?? []).map(\.name) + (tasks ?? []).map(\.course) +
                (activities ?? []).map(\.course)).filter {
            let name = Self.courseKey($0)
            return !name.isEmpty && used.insert(name).inserted
        }.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    func isIgnored(_ course: String) -> Bool {
        ignoredCourses.contains { Self.courseMatches(course, $0) }
    }

    func toggleIgnoredCourse(_ course: String) {
        if isIgnored(course) {
            ignoredCourses.removeAll { Self.courseMatches(course, $0) }
        } else if !Self.courseKey(course).isEmpty {
            ignoredCourses.append(course)
        }
        defaults.set(ignoredCourses, forKey: "campus.study.ignoredCourses")
        syncWidget()
    }

    private static func courseKey(_ value: String) -> String {
        value.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"[《》〈〉]"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private static func courseMatches(_ first: String, _ second: String) -> Bool {
        let a = courseKey(first), b = courseKey(second)
        guard !a.isEmpty, !b.isEmpty else { return false }
        if a == b { return true }
        let expression = #"\.{3,}$"#
        let shortA = a.replacingOccurrences(of: expression, with: "", options: .regularExpression)
        let shortB = b.replacingOccurrences(of: expression, with: "", options: .regularExpression)
        return (!shortA.isEmpty && shortA != a && b.hasPrefix(shortA)) ||
            (!shortB.isEmpty && shortB != b && a.hasPrefix(shortB))
    }

    var canSync: Bool { connected || defaults.bool(forKey: Self.sessionHint) || CampusSavedLogin.shared.hasCredential(.study) }

    func renewalPaused(at now: Date = .now) -> Bool {
        (tasks ?? []).contains {
            $0.blocksAutomaticRenewal(observedAt: examObservedAt[$0.id] ?? dashboardFetchedAt ?? .distantPast, at: now)
        }
    }

    func restoreIfNeeded() async {
        guard !examMode, !attemptedRestore, !clearing, canSync else { return }
        attemptedRestore = true
        let revision = accountRevision
        if let cached = await cache.load(Self.snapshotKey, as: DashboardSnapshot.self), !examMode, revision == accountRevision,
           !Task.isCancelled, request == nil, tasks == nil, defaults.bool(forKey: Self.sessionHint) {
            tasks = cached.tasks
            courses = cached.courses
            activities = cached.activities
            progress = cached.progress
            taskDeadlines = cached.deadlines
            examObservedAt = cached.examObservations ?? [:]
            cachedAt = cached.fetchedAt
            dashboardFetchedAt = cached.fetchedAt
        }
        guard !Task.isCancelled, !examMode, revision == accountRevision else {
            if revision == accountRevision { attemptedRestore = false }
            return
        }
        await refresh(.todo)
    }

    func loginFinished() async {
        guard !examMode, !clearing else { return }
        clearing = true
        clearResults()
        defaults.removeObject(forKey: Self.sessionHint)
        try? await cache.remove(Self.snapshotKey)
        clearing = false
        await refresh(.todo, allowRenewal: false)
        if connected {
            clearManualCompletions()
            syncWidget()
        }
    }

    func refresh(_ section: Section, ifNeeded: Bool = false, includeActivities: Bool? = nil,
                 allowRenewal: Bool = true) async {
        guard !examMode, !clearing, request == nil else { return }
        if ifNeeded, section != .todo && courses != nil && cachedAt == nil { return }
        let token = UUID()
        request = token
        loading = true
        message = nil
        renewalRequiresManualLogin = false
        let shouldReadActivities = includeActivities ?? autoActivities
        let task = Task {
            await readSection(section, token: token, includeActivities: shouldReadActivities, allowRenewal: allowRenewal)
        }
        refreshTask = task
        await withTaskCancellationHandler {
            await task.value
        } onCancel: {
            task.cancel()
        }
    }

    func loadActivitiesIfNeeded() async {
        if let refreshTask { await refreshTask.value }
        guard !Task.isCancelled, connected, !examMode, activities == nil else { return }
        await refresh(.todo, includeActivities: true)
    }

    private func readSection(_ section: Section, token: UUID, includeActivities: Bool, allowRenewal: Bool) async {
        defer {
            if request == token {
                syncWidget()
                loading = false
                request = nil
                refreshTask = nil
                if Task.isCancelled { attemptedRestore = false }
            }
        }

        do {
            if section == .todo {
                let result = try await withSavedLogin(allowed: allowRenewal) { try await Self.fetchTasks() }
                guard request == token, !Task.isCancelled else { return }
                let fetchedAt = Date()
                dashboardFetchedAt = fetchedAt
                if !result.partial { cachedAt = nil }
                if !result.partial { taskDeadlines.removeAll() }
                if result.loadedExams { examObservedAt.removeAll() }
                for item in result.tasks {
                    taskDeadlines[item.id] = item.deadline(relativeTo: fetchedAt)
                    if item.kind == .exam { examObservedAt[item.id] = fetchedAt }
                }
                if result.partial {
                    let retained = (tasks ?? []).filter { !result.loadedExams || $0.kind != .exam }
                    var merged = Dictionary(uniqueKeysWithValues: retained.map { ($0.id, $0) })
                    for item in result.tasks { merged[item.id] = item }
                    tasks = Array(merged.values)
                    message = "部分待办未能更新，已保留上次读取的内容。"
                } else {
                    tasks = result.tasks
                }
                connected = true
                defaults.set(true, forKey: Self.sessionHint)
                do {
                    let list = try await Self.fetchCourses()
                    guard request == token, !Task.isCancelled else { return }
                    courses = list
                    if includeActivities {
                        let loaded = try await Self.fetchActivities(list)
                        guard request == token, !Task.isCancelled else { return }
                        activities = loaded.items
                        if loaded.partial { message = "部分课程活动未能更新。" }
                    }
                } catch {
                    guard request == token, !Task.isCancelled else { return }
                    if (error as? CampusPortalError) == .signIn { throw error }
                    message = "课程活动暂未更新，作业与考试已保留。"
                }
            } else {
                let result = try await withSavedLogin(allowed: allowRenewal) { try await Self.fetchCourses() }
                guard request == token, !Task.isCancelled else { return }
                courses = result
            }
            connected = true
            defaults.set(true, forKey: Self.sessionHint)
            CampusDiagnostics.shared.record(.study, message == nil ? .succeeded : .partial)
            await saveSnapshot()
        } catch {
            guard request == token, !Task.isCancelled else { return }
            if error is ExamRenewalPaused { CampusDiagnostics.shared.record(.study, .signIn) }
            else { CampusDiagnostics.shared.record(.study, portalError: error) }
            await onReadError(error)
        }
    }

    func loadProgress(_ course: StudyCourse) async {
        await loadProgress(for: [course])
    }

    func refreshProgress(ifNeeded: Bool) async {
        guard connected, !examMode, progressRequest == nil else { return }
        let items = visibleCourses.filter { !ifNeeded || progress[$0.id] == nil }
        await loadProgress(for: items)
    }

    private func loadProgress(for items: [StudyCourse]) async {
        guard !examMode, connected, progressRequest == nil, !items.isEmpty else { return }
        let token = UUID()
        progressRequest = token
        if items.count > 1 { progressBatch = (0, items.count) }
        message = nil
        let reader = CampusPortalReader(portal: .study)
        progressReader = reader
        defer {
            if progressRequest == token {
                progressRequest = nil
                progressLoading = nil
                progressBatch = nil
                progressReader = nil
            }
        }
        var failures = 0
        for (index, course) in items.enumerated() {
            guard progressRequest == token, !Task.isCancelled else { return }
            do {
                if index > 0 { try await Task.sleep(for: .milliseconds(500)) }
                guard progressRequest == token, !Task.isCancelled else { return }
                progressLoading = course.id
                try await reader.load(course.signedProgressURL)
                let result = try await reader.readStudyProgress(StudyProgress.self, script: Self.progressScript,
                                                                arguments: ["proof": course.progressQueryProof ?? ""])
                guard progressRequest == token, !Task.isCancelled else { return }
                progress[course.id] = result
            } catch {
                guard progressRequest == token, !Task.isCancelled else { return }
                let problem = error as? CampusPortalError
                if problem == .signIn || problem == .busy || items.count == 1 {
                    await onReadError(error)
                    return
                }
                failures += 1
            }
            if items.count > 1 { progressBatch = (index + 1, items.count) }
        }
        if failures > 0 { message = "\(failures) 门课程的进度暂未更新，已保留上次读数。" }
        await saveSnapshot()
    }

    func markComplete(_ task: StudyTask) {
        if completed.contains(task.id) { completed.remove(task.id) } else { completed.insert(task.id) }
        defaults.set(completed.sorted(), forKey: Self.completedKey)
        syncWidget()
    }

    @discardableResult func signOut() async -> Bool {
        guard !clearing else { return false }
        clearing = true
        defer { clearing = false }
        clearResults()
        clearManualCompletions()
        defaults.removeObject(forKey: Self.sessionHint)
        let erased = await cache.remove(keys: [Self.snapshotKey])
        let credentialsErased = await CampusSavedLogin.shared.remove(.study)
        await CampusPortal.study.clearSession()
        return erased && credentialsErased
    }

    func clearCachedData() async -> Bool {
        guard !clearing else { return false }
        clearing = true
        defer { clearing = false }
        clearResults(keepingSession: true)
        attemptedRestore = false
        return await cache.remove(keys: [Self.snapshotKey])
    }

    private func onReadError(_ error: Error) async {
        let pause = error as? ExamRenewalPaused
        if pause != nil || ((error as? CampusPortalError) == .signIn && renewalPaused()) {
            if let observed = pause?.observedExams {
                tasks = (tasks ?? []).filter { $0.kind != .exam } + observed.items
                examObservedAt = [:]
                for exam in observed.items {
                    examObservedAt[exam.id] = observed.date
                    taskDeadlines[exam.id] = exam.deadline(relativeTo: observed.date)
                }
                dashboardFetchedAt = observed.date
                defaults.set(true, forKey: Self.sessionHint)
            }
            if tasks != nil { cachedAt = dashboardFetchedAt }
            renewalRequiresManualLogin = true
            message = "临近或正在考试，已暂停学习通自动续登。可在官方页面手动登录。"
            await saveSnapshot()
            return
        }
        if (error as? CampusPortalError) == .signIn {
            clearResults()
            defaults.removeObject(forKey: Self.sessionHint)
            let revision = accountRevision
            try? await cache.remove(Self.snapshotKey)
            guard accountRevision == revision, request == nil else { return }
        } else if tasks != nil {
            cachedAt = dashboardFetchedAt
        }
        message = (error as? CampusPortalError)?.errorDescription ?? CampusPortalError.network.errorDescription
    }

    private func clearResults(keepingSession: Bool = false) {
        #if os(iOS)
        CampusWidgetData.write(nil as Int?, as: .tasks)
        CampusAcademicReminders.shared.updateStudy([])
        #endif
        refreshTask?.cancel()
        refreshTask = nil
        progressReader?.cancel()
        progressReader = nil
        request = nil
        progressRequest = nil
        progressLoading = nil
        progressBatch = nil
        loading = false
        if !keepingSession { connected = false }
        accountRevision = UUID()
        cachedAt = nil
        dashboardFetchedAt = nil
        tasks = nil
        taskDeadlines = [:]
        examObservedAt = [:]
        courses = nil
        activities = nil
        progress = [:]
        message = nil
        renewalRequiresManualLogin = false
    }

    private struct DashboardSnapshot: Codable {
        let tasks: [StudyTask]?
        let courses: [StudyCourse]?
        let activities: [StudyTask]?
        let progress: [String: StudyProgress]
        let deadlines: [String: Date]
        let fetchedAt: Date
        let examObservations: [String: Date]?
    }

    private func saveSnapshot() async {
        guard connected || renewalRequiresManualLogin, let dashboardFetchedAt else { return }
        let snapshot = DashboardSnapshot(tasks: tasks?.map(\.offlineSummary), courses: courses?.map(\.offlineSummary),
                                         activities: activities?.map(\.offlineSummary), progress: progress, deadlines: taskDeadlines,
                                         fetchedAt: dashboardFetchedAt, examObservations: examObservedAt)
        await cache.savePrivate(Self.snapshotKey, value: snapshot)
    }

    private func clearManualCompletions() {
        completed = []
        defaults.removeObject(forKey: Self.completedKey)
    }

    var upcomingStudyExams: [(task: StudyTask, date: Date)] {
        todo.compactMap { task in
            guard task.kind == .exam, let date = taskDeadlines[task.id] else { return nil }
            return (task, date)
        }
    }

    private func syncWidget() {
        #if os(iOS)
        if connected, tasks != nil {
            CampusWidgetData.write(todo.count, as: .tasks)
            let deadlines = todo.compactMap { task -> (task: StudyTask, date: Date)? in
                guard task.kind != .activity, let date = taskDeadlines[task.id] else { return nil }
                return (task, date)
            }
            CampusAcademicReminders.shared.updateStudy(deadlines)
        }
        #endif
    }

    private struct TaskPage: Decodable {
        let login: Bool
        let recognized: Bool
        let tasks: [StudyTask]
    }

    private struct CoursePage: Decodable {
        let login: Bool
        let recognized: Bool
        let courses: [StudyCourse]
    }

    private struct ExamRenewalPaused: Error {
        var observedExams: (items: [StudyTask], date: Date)?
    }

    private func withSavedLogin<Value>(allowed: Bool, _ fetch: () async throws -> Value) async throws -> Value {
        do { return try await fetch() }
        catch CampusPortalError.signIn {
            guard allowed else { throw CampusPortalError.signIn }
            try Task.checkCancellation()
            if renewalPaused() { throw ExamRenewalPaused() }
            let renewed = await CampusSavedLogin.shared.renew(.study) { [weak self] in
                guard let self else { return false }
                return !self.examMode && !self.renewalPaused()
            }
            try Task.checkCancellation()
            if renewalPaused() { throw ExamRenewalPaused() }
            guard renewed else { throw CampusPortalError.signIn }
            return try await fetch()
        }
    }

    private static func fetchTasks() async throws -> (tasks: [StudyTask], partial: Bool, loadedExams: Bool) {
        let work = URL(string: "https://mooc1-api.chaoxing.com/work/stu-work")!
        let exam = URL(string: "https://mooc1-api.chaoxing.com/exam-ans/exam/phone/examcode")!
        let examTable = URL(string: "https://mooc1.chaoxing.com/exam-ans/exam/test/examcode/examlist?edition=1&nohead=0&fid=")!
        async let works = taskResult(work, kind: "work")
        async let exams = taskResult(exam, kind: "exam")
        let (workResult, examResult) = await (works, exams)
        try Task.checkCancellation()
        let tableResult: Result<[StudyTask], Error>
        if case .failure = examResult {
            tableResult = await taskResult(examTable, kind: "exam-table")
        } else {
            tableResult = examResult
        }

        let workItems = try? workResult.get()
        let examItems = try? tableResult.get()
        if case let .failure(error) = workResult, (error as? CampusPortalError) == .signIn {
            let now = Date()
            if let examItems, examItems.contains(where: { $0.blocksAutomaticRenewal(observedAt: now, at: now) }) {
                var seen: Set<String> = []
                throw ExamRenewalPaused(observedExams: (examItems.filter { seen.insert($0.id).inserted }, now))
            }
            throw CampusPortalError.signIn
        }
        if workItems == nil && examItems == nil {
            _ = try workResult.get()
        }
        var ids: Set<String> = []
        let all = ((workItems ?? []) + (examItems ?? [])).filter { ids.insert($0.id).inserted }
        return (all, workItems == nil || examItems == nil, examItems != nil)
    }

    private static func taskResult(_ url: URL, kind: String) async -> Result<[StudyTask], Error> {
        do {
            let reader = CampusPortalReader(portal: .study)
            try await reader.load(url)
            for attempt in 0..<4 {
                let page = try await reader.decode(TaskPage.self, from: taskScript.replacingOccurrences(of: "__KIND__", with: kind))
                if page.login { throw CampusPortalError.signIn }
                if page.recognized { return .success(page.tasks) }
                if attempt < 3 { try await Task.sleep(for: .milliseconds(400)) }
            }
            return .failure(CampusPortalError.unexpected)
        } catch {
            return .failure(error)
        }
    }

    private static func fetchCourses() async throws -> [StudyCourse] {
        let reader = CampusPortalReader(portal: .study)
        let url = URL(string: "https://mooc1-api.chaoxing.com/mycourse/backclazzdata?view=json&mcode=")!
        try await reader.load(url)
        let page = try await reader.decode(CoursePage.self, from: courseScript)
        if page.login { throw CampusPortalError.signIn }
        guard page.recognized else { throw CampusPortalError.unexpected }
        return page.courses
    }

    private static func fetchActivities(_ courses: [StudyCourse]) async throws -> (items: [StudyTask], partial: Bool) {
        let reader = CampusPortalReader(portal: .study)
        var items: [StudyTask] = []
        var failures = 0
        for (index, course) in courses.enumerated() {
            try Task.checkCancellation()
            if index > 0 { try await Task.sleep(for: .milliseconds(500)) }
            do {
                try await reader.load(course.activitiesURL)
                let values = [course.id, course.name, course.activitiesWebsite.absoluteString]
                let args = String(decoding: try JSONEncoder().encode(values), as: UTF8.self)
                let script = activityScript.replacingOccurrences(of: "__COURSE__", with: args)
                let page = try await reader.decode(TaskPage.self, from: script)
                if page.login { throw CampusPortalError.signIn }
                guard page.recognized else { throw CampusPortalError.unexpected }
                items.append(contentsOf: page.tasks)
            } catch {
                try Task.checkCancellation()
                if let failure = error as? CampusPortalError, failure == .signIn || failure == .busy { throw failure }
                failures += 1
            }
        }
        return (items, failures > 0)
    }

    private static let taskScript = #"""
    (() => {
        const kind = "__KIND__";
        const work = kind === "work";
        const table = kind === "exam-table";
        const trim = value => (value || "").replace(/\s+/g, " ").trim();
        const text = (node, selector) => trim(node.querySelector(selector)?.textContent);
        const body = trim(document.body?.innerText);
        const login = /登录学习通|学习通登录|超星通行证|请先登录|登录已过期|请重新登录/.test(body) ||
            Boolean(document.querySelector('input[type="password"]'));
        if (login) return JSON.stringify({login, recognized: false, tasks: []});
        const page = table ? document.querySelector("table.dataTable") :
            document.querySelector(work ? "ul.nav" : "ul.ks_list");
        const rows = page ? [...page.querySelectorAll(table ? "tr.dataTr" : ":scope > li")] : [];
        const tasks = [];
        const empty = /(?:暂无|没有|无)(?:相关|待交|未完成|进行中|任何|待提交)?(?:作业|考试|记录|数据)|当前无考试|空空如也/;
        for (const row of rows) {
            if (row.matches(".loading,.loadmore,.placeholder,.empty,.no-data,.nodata,.zw_box,.empty-box") ||
                !trim(row.textContent) || (empty.test(trim(row.textContent)) && row.children.length <= 1)) continue;
            const option = row.querySelector('[role="option"]') || row;
            const cells = table ? row.querySelectorAll("td") : [];
            const title = table ? trim(cells[1]?.textContent) :
                (work ? text(option, "p") : text(row, "dl > dt")) || text(option, ".tit,h3");
            if (!title) continue;
            const state = table ? trim(cells[5]?.textContent) || trim(cells[4]?.textContent) :
                text(option, "span.status,span[class*=status],.ks_state") || (work ? text(option, "span") : "");
            const remaining = table ? trim(cells[2]?.textContent) :
                work ? text(option, ".fr,.time") : text(row, "dl > dd,.fr");
            const onclick = table ? (cells[cells.length - 1]?.querySelector("[onclick]") || cells[cells.length - 1])
                ?.getAttribute("onclick") : "";
            const raw = row.getAttribute("data") || row.getAttribute("data-url") ||
                row.querySelector("a[href]")?.getAttribute("href") || /go\(\s*['"]([^'"]+)['"]/.exec(onclick || "")?.[1];
            let url = null;
            let course = row.getAttribute("data-course-name") ||
                (work ? text(option, "span:nth-of-type(2)") : text(row, ".course-name"));
            if (raw) {
                try {
                    const target = new URL(raw, location.href);
                    if (target.protocol === "https:" && target.hostname.endsWith(".chaoxing.com") &&
                        !target.username && !target.password) {
                        url = target.href;
                        course ||= target.searchParams.get("courseName") || "";
                    }
                } catch {}
            }
            tasks.push({
                kind: work ? "work" : "exam", title, course, status: state,
                remaining, url: url || location.href,
                completed: /已提交|已完成|待批阅|已批阅|已互评/.test(state),
                expired: /已过期|已截止|已结束|超时|逾期|无法提交|不能提交/.test(state + " " + remaining + " " + trim(cells[4]?.textContent)) ||
                    /expired|overdue|timeout/.test(row.className) ||
                    (!work && (row.querySelector(".ks_pic img")?.getAttribute("src") || "").includes("ks_02"))
            });
        }
        const recognized = tasks.length > 0 || empty.test(body) ||
            Boolean(page && table && page.querySelector("th") && rows.length === 0);
        return JSON.stringify({login, recognized, tasks});
    })()
    """#

    private static let courseScript = #"""
    (() => {
        const text = document.body?.textContent || "";
        const login = /请先登录|请重新登录|超星通行证|登录过期|尚未登录/.test(text) ||
            Boolean(document.querySelector('input[type="password"]'));
        if (login) return JSON.stringify({login, recognized: false, courses: []});
        let response;
        try { response = JSON.parse(document.querySelector("pre")?.textContent || text); }
        catch { return JSON.stringify({login, recognized: false, courses: []}); }
        const courses = [];
        const seen = new Set();
        for (const channel of (Array.isArray(response.channelList) ? response.channelList : [])) {
            if (String(channel?.cataid) !== "100000002") continue;
            const data = channel.content;
            const classroom = data?.clazz?.data?.[0];
            const classID = String(classroom?.id ?? data?.clazzId ?? data?.id ?? channel.key ?? "");
            for (const item of (data?.course?.data || [])) {
                const courseID = String(item?.id ?? item?.courseId ?? "");
                const name = String(item?.name || item?.courseName || item?.fullCourseName || "").trim();
                const key = courseID + ":" + classID;
                if (!courseID || !classID || !name || seen.has(key)) continue;
                seen.add(key);
                courses.push({
                    courseID, classID, name, teacher: String(item?.teacherfactor || item?.teacherName || ""),
                    cpi: String(data?.cpi ?? classroom?.cpi ?? item?.cpi ?? ""),
                    progressEntryProof: String(data?.enc ?? classroom?.enc ?? item?.enc ?? "").trim() || null,
                    progressQueryProof: String(data?.pEnc ?? classroom?.pEnc ?? item?.pEnc ?? "").trim() || null
                });
            }
        }
        const recognized = Array.isArray(response.channelList) && response.success !== false &&
            (courses.length > 0 || !response.channelList.some(channel => String(channel?.cataid) === "100000002"));
        return JSON.stringify({login, recognized, courses});
    })()
    """#

    private static let progressScript = #"""
    const pack = (data = null, state = "") => JSON.stringify({
      data, login: state === "login", busy: state === "busy", unavailable: state === "network"
    });
    if (location.origin !== "https://stat2-ans.chaoxing.com" || location.pathname !== "/study-data/index") return pack();
    const login = /请先登录|未登录|请重新登录|登录已过期|超星通行证/;
    const counts = (a, b) => {
        if (![a,b].every(value => /^(?:0|[1-9]\d*)$/.test(String(value ?? "").trim()))) return null;
        const completed = Number(a), total = Number(b);
        return Number.isSafeInteger(completed) && Number.isSafeInteger(total) && completed <= total ? {completed,total} : null;
    };
    const text = document.body?.innerText || "";
    if (login.test(text)) return pack(null,"login");
    const fields = /(?:已完成|任务点完成数)\s*[：:]?\s*(\d+)\s*(?:个)?\s*[/／]\s*(\d+)/.exec(text);
    const direct = counts(fields?.[1],fields?.[2]);
    if (direct) return pack(direct);
    const pageProof = document.querySelector('#pEnc, input[name="pEnc"]')?.value ||
        /\bpEnc\s*[:=]\s*['"]([^'"]+)['"]/.exec(document.documentElement.innerHTML)?.[1] || proof;
    const page = new URLSearchParams(location.search);
    const params = new URLSearchParams({courseid:page.get("courseid") || "", clazzid:page.get("clazzid") || "",
        cpi:page.get("cpi") || "", ut:"s", pEnc:pageProof});
    if (!pageProof || pageProof.length > 4096 || !params.get("courseid") || !params.get("clazzid")) return pack();
    try {
        const response = await fetch("/stat2/study-data/job?" + params, {
            headers:{Accept:"application/json"}, credentials:"same-origin", mode:"same-origin", redirect:"manual"
        });
        if (response.type === "opaqueredirect" || response.status === 401) return pack(null,"login");
        if (response.status === 403 || response.status === 429) return pack(null,"busy");
        if (!response.ok) return pack(null,"network");
        const body = (await response.text()).trim();
        if (body.startsWith("<") && login.test(body)) return pack(null,"login");
        let payload;
        try { payload = JSON.parse(body); } catch { return pack(); }
        const message = String(payload?.msg ?? payload?.message ?? "");
        if (login.test(message)) return pack(null,"login");
        if (/频繁|访问受限/.test(message)) return pack(null,"busy");
        if (!payload?.status) return pack();
        return pack(counts(payload.data?.job,payload.data?.publishJobNum));
    } catch { return pack(null,"network"); }
    """#

    private static let activityScript = #"""
    (() => {
        const [classID, course, fallback] = __COURSE__;
        const text = document.querySelector("pre")?.textContent || document.body?.textContent || "";
        const login = /请先登录|请重新登录|超星通行证|登录过期|尚未登录/.test(text);
        let response;
        try { response = JSON.parse(text); }
        catch { return JSON.stringify({login, recognized: false, tasks: []}); }
        const candidates = [response?.data?.activeList, response?.data?.list, response?.data?.data,
            response?.activeList, response?.data, response];
        const values = candidates.find(Array.isArray);
        const tasks = [];
        const nonTasks = new Set(["2","4","11","17","43","45","48"]);
        const nonTaskNames = new Set(["签到","抢答","选人","直播","投票","通知","资料"]);
        const recognized = Array.isArray(values) && response?.success !== false && response?.result !== false;
        if (recognized) for (const item of values) {
            const id = String(item?.id ?? item?.activeId ?? "");
            const title = String(item?.nameOne || item?.name || item?.title || "").trim();
            const type = String(item?.activeType ?? "").trim();
            const status = Number(item?.status);
            if (!id || !title || ![1,2].includes(status)) continue;
            let url = fallback;
            if (item.url) try {
                const target = new URL(item.url, location.origin);
                if (target.protocol === "https:" && target.hostname.endsWith(".chaoxing.com") && !target.username &&
                    !target.password && !target.port && !/\/(?:v\d+\/)?apis?(?:\/|$)/i.test(target.pathname)) url = target.href;
            } catch {}
            tasks.push({kind:"activity", title, course, status:status === 1 ? "进行中" : "已结束", remaining:"", url,
                completed:status === 2, expired:false, remoteID:classID + ":" + id,
                nonTaskActivity:type ? nonTasks.has(type) : nonTaskNames.has(String(item?.type ?? "").trim())});
        }
        return JSON.stringify({login, recognized, tasks});
    })()
    """#
}
