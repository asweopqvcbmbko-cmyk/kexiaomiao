import SwiftUI
import CampusCore

@MainActor
final class AcademicController: ObservableObject {
    @Published private(set) var courses: [AcademicCourse]?
    @Published private(set) var arrangements: [AcademicArrangement] = []
    @Published private(set) var exams: [AcademicExam]?
    @Published private(set) var scheduleEdits: [CampusScheduleEdit] = []
    @Published private(set) var grades: [CampusGrades.Record]?
    @Published private(set) var fitnessReport: CampusFitness.ScoreReport?
    @Published private(set) var gradesFetchedAt: Date?
    @Published private(set) var gradesError: CampusPortalError?
    @Published private(set) var gradesLoading = false
    @Published private(set) var term = ""
    @Published private(set) var currentWeek: Int?
    @Published private(set) var studentName: String?
    @Published private(set) var cachedScheduleAt: Date?
    @Published private(set) var cachedExamsAt: Date?
    @Published private(set) var cardBalance: String?
    @Published private(set) var cardMessage: String?
    @Published private(set) var cardUpdatedAt: Date?
    @Published private(set) var cardLoading = false
    @Published private(set) var cardNeedsSignIn = false
    @Published private(set) var loading = false
    @Published private(set) var connected = false
    @Published private(set) var sessionNeedsLogin = false
    @Published private(set) var message: String?
    let dormElectricity: DormElectricityController
    let airconElectricity: AirconElectricityController

    private let defaults: UserDefaults
    private static let manualDraftKey = "campus.grades.manual.v1"
    private static let legacyDraftKey = "campus.resources.gpaCourses"

    // Only user-entered rows are persisted. Portal results and timetable suggestions stay in memory.
    var manualGradeDrafts: Data? {
        defaults.data(forKey: Self.manualDraftKey) ?? defaults.data(forKey: Self.legacyDraftKey)
    }

    func saveManualGradeDrafts(_ data: Data, revision: UUID) {
        guard !clearing, revision == accountRevision else { return }
        defaults.set(data, forKey: Self.manualDraftKey)
        defaults.removeObject(forKey: Self.legacyDraftKey)
    }

    private let cache = CacheStore.shared
    private var attemptedRestore = false
    private var clearing = false
    private(set) var accountRevision = UUID()
    private var weekAnchorDate: Date?
    private var scheduleFetchedAt: Date?
    private var examsFetchedAt: Date?
    private var request: UUID?
    private var gradesReader: CampusPortalReader?
    private var cardReader: CampusPortalReader?
    private var academicReader: CampusPortalReader?
    var classroomReader: CampusPortalReader?
    private static let key = "campus.education.hasSession"
    private static let snapshotKey = "education-snapshot"
    private static let cardKey = "campus-card-balance"
    private static let base = "https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        dormElectricity = DormElectricityController(defaults: defaults)
        airconElectricity = AirconElectricityController(defaults: defaults)
    }

    var effectiveCourses: [AcademicCourse]? {
        courses.map { CampusScheduleEdit.apply(scheduleEdits, to: $0) }
    }

    func saveScheduleEdit(_ edit: CampusScheduleEdit) async {
        guard !clearing, courses != nil else { return }
        scheduleEdits.removeAll { $0.id == edit.id || (edit.origin != nil && $0.week == edit.week && $0.origin == edit.origin) }
        scheduleEdits.append(edit)
        await saveScheduleChanges()
    }

    func removeScheduleEdit(_ id: UUID) async {
        guard !clearing, courses != nil else { return }
        scheduleEdits.removeAll { $0.id == id }
        await saveScheduleChanges()
    }

    private func saveScheduleChanges() async {
        let revision = accountRevision
        await saveSnapshot()
        guard revision == accountRevision else { return }
        syncScheduleWidget()
        syncReminders()
    }

    var canSync: Bool { connected || defaults.bool(forKey: Self.key) || CampusSavedLogin.shared.hasCredential(.education) }

    func teachingWeek(at date: Date = .now) -> Int? {
        if let currentWeek, let weekAnchorDate {
            return CampusTeachingClock.teachingWeek(at: date, anchorWeek: currentWeek, anchorDate: weekAnchorDate)
        }
        return CampusTeachingClock.stableCalendarWeek(at: date)
    }

    var accountSummary: String {
        if connected { return studentName.map { "已登录 · \($0)" } ?? "已登录" }
        if loading { return "正在验证" }
        return studentName.map { "上次登录 · \($0)" } ?? "管理账号"
    }

    func upcomingExam(at now: Date) -> (item: AcademicExam, days: Int)? {
        let calendar = TimetableEntry.calendar
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        let today = calendar.startOfDay(for: now)
        return exams?.compactMap { exam -> (item: AcademicExam, days: Int)? in
            guard let date = formatter.date(from: exam.date),
                  let days = calendar.dateComponents([.day], from: today, to: date).day, days >= 0 else { return nil }
            return (exam, days)
        }.min { ($0.days, $0.item.time) < ($1.days, $1.item.time) }
    }

    func restoreIfNeeded() async {
        guard !attemptedRestore, !clearing, canSync else { return }
        attemptedRestore = true
        let revision = accountRevision
        if let snapshot = await cache.load(Self.snapshotKey, as: SemesterSnapshot.self), revision == accountRevision,
           !Task.isCancelled, request == nil, courses == nil, exams == nil, defaults.bool(forKey: Self.key) {
            applySnapshot(snapshot)
        }
        guard !Task.isCancelled, revision == accountRevision else {
            if revision == accountRevision { attemptedRestore = false }
            return
        }
        await refresh()
    }

    func loginFinished(using verifiedReader: CampusPortalReader? = nil, switchingAccount: Bool = true) async {
        guard !clearing else { return }
        connected = false
        await refresh(allowSavedLogin: false, verifiedReader: verifiedReader, switchingAccount: switchingAccount)
    }

    func refresh(allowSavedLogin: Bool = true, verifiedReader: CampusPortalReader? = nil,
                 switchingAccount: Bool = false) async {
        guard !clearing else { return }
        if request != nil {
            guard !allowSavedLogin else { return }
            academicReader?.cancel()
        }
        let token = UUID()
        request = token
        let startedAt = Date()
        loading = true
        message = nil
        defer {
            if request == token {
                loading = false
                request = nil
                if Task.isCancelled { attemptedRestore = false }
                if !Task.isCancelled { syncReminders() }
            }
        }
        var reader = verifiedReader ?? (allowSavedLogin ? academicReader : nil) ?? CampusPortalReader(portal: .education)
        academicReader = reader
        var accountVerified = false
        do {
            let account: AccountPage
            do {
                if verifiedReader != nil {
                    do {
                        account = try await Self.readPage(AccountPage.self, reader: reader, script: Self.accountScript)
                    } catch CampusPortalError.unexpected {
                        account = try await Self.readAccount(reader)
                    }
                } else {
                    account = try await Self.readAccount(reader)
                }
            }
            catch CampusPortalError.signIn {
                guard allowSavedLogin, let renewed = await CampusSavedLogin.shared.renewedReader(for: .education),
                      request == token else { throw CampusPortalError.signIn }
                reader = renewed
                academicReader = reader
                account = try await Self.readPage(AccountPage.self, reader: reader, script: Self.accountScript)
            }
            guard request == token, !Task.isCancelled else { return }
            if switchingAccount || (studentName != nil && account.name != nil && studentName != account.name) {
                clearResults(keepingRequest: true)
                dormElectricity.clearReading()
                await airconElectricity.signOut()
                _ = await ClassroomView.clearCachedData()
                _ = await CampusNoticeArticleStore.shared.clear(portalOnly: true)
                try? await cache.remove(Self.snapshotKey)
                try? await cache.remove(Self.cardKey)
                guard request == token, !Task.isCancelled else { return }
            }
            connected = true
            sessionNeedsLogin = false
            accountVerified = true
            defaults.set(true, forKey: Self.key)
            if let name = account.name, !name.isEmpty { studentName = name }
            if let week = account.week, (1...53).contains(week) {
                currentWeek = week
                weekAnchorDate = .now
            }
            await saveSnapshot()
            guard request == token, !Task.isCancelled else { return }

            var semester = ""
            do {
                try await reader.load(Self.scheduleWebsite)
                let form = try await Self.readPage(FormPage.self, reader: reader, script: Self.schoolForm(requireCourseID: true))
                guard request == token, !Task.isCancelled else { return }
                semester = form.semester
                guard !form.ids.isEmpty, !form.semester.isEmpty else { throw CampusPortalError.unexpected }
                let timeTableURL = Self.url("courseTableForStd!courseTable.action", query: [
                    .init(name: "ignoreHead", value: "1"), .init(name: "semester.id", value: form.semester),
                    .init(name: "setting.kind", value: "std"), .init(name: "startWeek", value: ""),
                    .init(name: "ids", value: form.ids)
                ])
                try await reader.load(timeTableURL)
                let schedule = try await Self.readPage(SchedulePage.self, reader: reader, script: Self.scheduleScript)
                guard request == token, !Task.isCancelled else { return }
                if !term.isEmpty, !schedule.term.isEmpty, schedule.term != term {
                    scheduleEdits = []
                    exams = nil
                    cachedExamsAt = nil
                    examsFetchedAt = nil
                    #if os(iOS)
                    CampusWidgetData.write(nil as CampusWidgetData.Exam?, as: .exam)
                    #endif
                }
                courses = schedule.courses
                arrangements = schedule.arrangements
                term = schedule.term
                scheduleFetchedAt = .now
                cachedScheduleAt = nil
                CampusDiagnostics.shared.record(.timetable, .succeeded)
                syncScheduleWidget()
                await saveSnapshot()
                guard request == token, !Task.isCancelled else { return }
            } catch {
                guard request == token, !Task.isCancelled else { return }
                CampusDiagnostics.shared.record(.timetable, portalError: error)
                if (error as? CampusPortalError) == .busy { throw error }
                cachedScheduleAt = scheduleFetchedAt
                message = "课表未能更新，也可在教务网页查看。"
            }

            try await Task.sleep(for: .milliseconds(700))
            guard request == token, !Task.isCancelled else { return }
            if semester.isEmpty {
                try await reader.load(Self.examsWebsite)
                let current = try await Self.readPage(FormPage.self, reader: reader, script: Self.schoolForm(requireCourseID: false))
                semester = current.semester
                try await Task.sleep(for: .milliseconds(700))
            }
            guard request == token, !Task.isCancelled else { return }
            let examsURL = Self.url("stdExamTable!examTable.action", query: [
                .init(name: "ignoreHead", value: "1"), .init(name: "semester.id", value: semester)
            ])
            try await reader.load(examsURL)
            let examPage = try await Self.readPage(ExamPage.self, reader: reader, script: Self.examScript)
            guard request == token, !Task.isCancelled else { return }
            exams = examPage.exams.sorted {
                ($0.date, $0.time, $0.name) < ($1.date, $1.time, $1.name)
            }
            examsFetchedAt = .now
            cachedExamsAt = nil
            CampusDiagnostics.shared.record(.education, message == nil ? .succeeded : .partial)
            #if os(iOS)
            let formatter = DateFormatter()
            formatter.calendar = CampusWidgetData.calendar
            formatter.timeZone = CampusWidgetData.calendar.timeZone
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.dateFormat = "yyyy-MM-dd"
            let today = CampusWidgetData.calendar.startOfDay(for: .now)
            let next = exams?.compactMap { item -> CampusWidgetData.Exam? in
                guard let date = formatter.date(from: item.date), date >= today else { return nil }
                return CampusWidgetData.Exam(name: item.name, date: date)
            }.first
            CampusWidgetData.write(next, as: .exam)
            #endif
            await saveSnapshot()
        } catch {
            guard request == token, !Task.isCancelled else { return }
            CampusDiagnostics.shared.record(.education, portalError: error)
            let issue = (error as? CampusPortalError) ?? .network
            if issue == .signIn, !accountVerified {
                connected = false
                sessionNeedsLogin = true
                academicReader = nil
            }
            if let fetched = scheduleFetchedAt, fetched < startedAt { cachedScheduleAt = fetched }
            if let fetched = examsFetchedAt, fetched < startedAt { cachedExamsAt = fetched }
            if issue == .signIn {
                message = accountVerified ? "教务账号已连接，部分数据暂时无法同步。" :
                    "学校需要重新验证教务会话。已同步的课表和考试仍可查看。"
            } else {
                message = issue.errorDescription
            }
        }
    }

    @discardableResult func signOut() async -> Bool {
        guard !clearing else { return false }
        clearing = true
        defer { clearing = false }
        clearResults()
        syncReminders(clear: true)
        dormElectricity.clearReading()
        _ = await ClassroomView.clearCachedData()
        defaults.removeObject(forKey: Self.key)
        let erased = await removeSnapshots()
        let noticesErased = await CampusNoticeArticleStore.shared.clear(portalOnly: true)
        let credentialsErased = await CampusSavedLogin.shared.remove(.education)
        await CampusPortal.education.clearSession()
        await airconElectricity.signOut()
        return erased && noticesErased && credentialsErased
    }

    func clearCachedData() async -> Bool {
        guard !clearing else { return false }
        clearing = true
        defer { clearing = false }
        clearResults(keepingSession: true)
        attemptedRestore = false
        syncReminders(clear: true)
        dormElectricity.clearReading()
        airconElectricity.clearReading()
        return await removeSnapshots()
    }

    private func removeSnapshots() async -> Bool {
        await cache.remove(keys: [Self.snapshotKey, Self.cardKey])
    }

    private struct SemesterSnapshot: Codable {
        let courses: [AcademicCourse]?
        let arrangements: [AcademicArrangement]
        let exams: [AcademicExam]?
        let term: String
        let week: Int?
        let studentName: String?
        let weekAnchorDate: Date?
        let savedAt: Date
        let scheduleFetchedAt: Date?
        let examsFetchedAt: Date?
        let scheduleEdits: [CampusScheduleEdit]?
    }

    private func applySnapshot(_ snapshot: SemesterSnapshot) {
        courses = snapshot.courses
        scheduleEdits = snapshot.scheduleEdits ?? []
        arrangements = snapshot.arrangements
        exams = snapshot.exams
        term = snapshot.term
        studentName = snapshot.studentName
        scheduleFetchedAt = snapshot.scheduleFetchedAt
        examsFetchedAt = snapshot.examsFetchedAt
        cachedScheduleAt = snapshot.scheduleFetchedAt
        cachedExamsAt = snapshot.examsFetchedAt
        if let week = snapshot.week, (1...53).contains(week) {
            currentWeek = week
            weekAnchorDate = snapshot.weekAnchorDate ?? snapshot.savedAt
        }
    }

    private func syncScheduleWidget() {
        #if os(iOS)
        if let courses = effectiveCourses, let week = teachingWeek(),
           let monday = TimetableEntry.calendar.dateInterval(of: .weekOfYear, for: .now)?.start {
            let lessons = TimetableEntry.entries(courses, week: week).map { item in
                let time = "\(TimetableEntry.times(period: item.first).0)–\(TimetableEntry.times(period: item.last).1)"
                return CampusWidgetData.Lesson(id: item.id, name: item.course.name, room: item.slot.room,
                                               weekday: item.slot.weekday, time: time)
            }
            CampusWidgetData.write(CampusWidgetData.Schedule(week: week, monday: monday, lessons: lessons), as: .schedule)
        } else {
            CampusWidgetData.write(nil as CampusWidgetData.Schedule?, as: .schedule)
        }
        #endif
    }

    private func saveSnapshot() async {
        let snapshot = SemesterSnapshot(courses: courses, arrangements: arrangements, exams: exams, term: term, week: currentWeek, studentName: studentName,
                                        weekAnchorDate: weekAnchorDate, savedAt: .now, scheduleFetchedAt: scheduleFetchedAt, examsFetchedAt: examsFetchedAt,
                                        scheduleEdits: scheduleEdits)
        await cache.savePrivate(Self.snapshotKey, value: snapshot)
    }

    func syncReminders(clear: Bool = false) {
        #if os(iOS)
        let courses = effectiveCourses
        CampusAcademicReminders.shared.update(courses: courses, exams: exams, week: teachingWeek(), clear: clear)
        if clear {
            Task { await CampusClassLiveActivity.shared.clearSchedule() }
        } else if let courses, let currentWeek = teachingWeek() {
            CampusClassLiveActivity.shared.setSchedule(courses: courses, week: currentWeek)
        }
        #endif
    }

    func refreshCard(using returnedReader: CampusPortalReader? = nil) async {
        guard cardReader == nil, !clearing else { return }
        let reader = returnedReader ?? CampusPortalReader(portal: .education)
        cardReader = reader
        cardLoading = true
        cardMessage = nil
        defer {
            if cardReader === reader {
                cardReader = nil
                cardLoading = false
            }
        }
        if cardBalance == nil, let cached = await cache.load(Self.cardKey, as: CardSnapshot.self),
           cardReader === reader, !Task.isCancelled {
            cardBalance = cached.balance
            cardUpdatedAt = cached.syncedAt
        }
        guard cardReader === reader, !Task.isCancelled else { return }
        do {
            if !reader.isAtService(.campusCard) { try await reader.load(Self.cardWebsite) }
            for attempt in 0..<20 {
                let page = try await reader.decode(CardPage.self, from: Self.cardScript)
                guard cardReader === reader, !Task.isCancelled else { return }
                if page.login { throw CampusPortalError.signIn }
                if let balance = page.balance {
                    cardNeedsSignIn = false
                    cardBalance = balance
                    let syncedAt = Date()
                    cardUpdatedAt = syncedAt
                    await cache.savePrivate(Self.cardKey, value: CardSnapshot(balance: balance, syncedAt: syncedAt))
                    return
                }
                if attempt < 19 { try await Task.sleep(for: .milliseconds(550)) }
            }
            throw CampusPortalError.unexpected
        } catch {
            guard cardReader === reader, !Task.isCancelled else { return }
            let issue = (error as? CampusPortalError) ?? .network
            cardNeedsSignIn = issue == .signIn
            cardMessage = cardNeedsSignIn ? "请在「我 i 科大」完成校园卡查询授权。" : issue.errorDescription
        }
    }

    private func clearResults(keepingRequest: Bool = false, keepingSession: Bool = false) {
        #if os(iOS)
        CampusWidgetData.write(nil as CampusWidgetData.Schedule?, as: .schedule)
        CampusWidgetData.write(nil as CampusWidgetData.Exam?, as: .exam)
        #endif
        if !keepingRequest {
            request = nil
            academicReader?.cancel()
            academicReader = nil
            loading = false
        }
        classroomReader?.cancel()
        classroomReader = nil
        accountRevision = UUID()
        defaults.removeObject(forKey: Self.manualDraftKey)
        defaults.removeObject(forKey: Self.legacyDraftKey)
        cardReader?.cancel()
        cardReader = nil
        cardLoading = false
        if !keepingSession {
            connected = false
            sessionNeedsLogin = false
            studentName = nil
        }
        gradesReader?.cancel()
        gradesReader = nil
        grades = nil
        fitnessReport = nil
        gradesFetchedAt = nil
        gradesError = nil
        gradesLoading = false
        scheduleEdits = []
        courses = nil
        arrangements = []
        exams = nil
        term = ""
        currentWeek = nil
        weekAnchorDate = nil
        cachedScheduleAt = nil
        cachedExamsAt = nil
        scheduleFetchedAt = nil
        examsFetchedAt = nil
        cardBalance = nil
        cardNeedsSignIn = false
        cardMessage = nil
        cardUpdatedAt = nil
        message = nil
    }

    static var gradesWebsite: URL {
        url("teach/grade/course/person!historyCourseGrade.action", query: [.init(name: "projectType", value: "MAJOR")])
    }

    private struct GradePage: Decodable {
        let login: Bool
        let busy: Bool
        let empty: Bool
        let tables: [[[String]]]
    }

    func updateFitnessScores(_ records: [CampusFitness.ScoreRecord], revision: UUID, refreshed: Bool = false) {
        guard !clearing, revision == accountRevision, !records.isEmpty else { return }
        let merged = CampusFitness.ScoreRecord.merging(records, into: fitnessReport?.records ?? [])
        guard refreshed || merged != fitnessReport?.records else { return }
        fitnessReport = CampusFitness.ScoreReport(records: merged, fetchedAt: .now)
    }

    func loadGrades() async {
        guard !clearing, !gradesLoading else { return }
        let revision = accountRevision
        gradesLoading = true
        gradesError = nil
        defer { if revision == accountRevision { gradesLoading = false } }
        do {
            if !connected, canSync { await refresh() }
            try Task.checkCancellation()
            guard revision == accountRevision else { return }
            try await refreshGrades()
        } catch {
            if !Task.isCancelled, revision == accountRevision, !(error is CancellationError) {
                gradesError = error as? CampusPortalError ?? .unexpected
            }
        }
    }

    private func refreshGrades() async throws {
        guard !clearing, gradesReader == nil else { return }
        let revision = accountRevision
        let reader = CampusPortalReader(portal: .education)
        gradesReader = reader
        defer { if revision == accountRevision { gradesReader = nil } }
        try await reader.load(Self.gradesWebsite)
        let script = #"""
        (() => {
            const docs = [document];
            for (const frame of document.querySelectorAll('iframe,frame')) {
                try { if (frame.contentDocument?.body) docs.push(frame.contentDocument); } catch {}
            }
            const text = docs.map(d => d.body?.innerText || '').join(' ');
            const tables = docs.flatMap(d => Array.from(d.querySelectorAll('table'), table =>
                Array.from(table.rows, row => Array.from(row.cells, cell =>
                    (cell.innerText || '').replace(/\s+/g, ' ').trim()))));
            return JSON.stringify({
                login: docs.some(d => d.querySelector('input[type=password]')) || /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text),
                busy: /请不要过快点击/.test(text),
                empty: /暂无成绩|没有找到|无成绩记录|共\s*0\s*条/.test(text),
                tables
            });
        })()
        """#
        for attempt in 0..<5 {
            let page = try await reader.decode(GradePage.self, from: script)
            try Task.checkCancellation()
            guard revision == accountRevision else { throw CancellationError() }
            if page.login { throw CampusPortalError.signIn }
            if !page.busy, let parsed = CampusGrades.parse(tables: page.tables, empty: page.empty) {
                grades = parsed
                gradesFetchedAt = .now
                return
            }
            if attempt < 4 {
                try await Task.sleep(for: .milliseconds(page.busy ? 2200 : 560))
                if page.busy { try await reader.load(Self.gradesWebsite) }
            }
        }
        throw CampusPortalError.unexpected
    }

    static var scheduleWebsite: URL { url("courseTableForStd.action") }
    static var examsWebsite: URL { url("stdExamTable.action") }
    static let cardWebsite = URL(string: "https://i-haust-edu-cn-s.haust.edu.cn/main.html#/Index")!
    static let roomsWebsite = URL(string: "https://idle-classroom.haust.edu.cn/h5/")!
    static let electricityWebsite = URL(string: "https://cwpay.haust.edu.cn/xysf/aAppPage/index.aspx?type=3")!

    private static func url(_ path: String, query: [URLQueryItem] = []) -> URL {
        var components = URLComponents(string: base + path)!
        if !query.isEmpty { components.queryItems = query }
        return components.url!
    }

    private protocol TablePage: Decodable {
        var login: Bool { get }
        var recognized: Bool { get }
        var busy: Bool { get }
    }

    private struct AccountPage: TablePage {
        let login: Bool
        let recognized: Bool
        let busy: Bool
        let week: Int?
        let name: String?
    }

    private struct FormPage: TablePage {
        let login: Bool
        let recognized: Bool
        let busy: Bool
        let ids: String
        let semester: String
    }

    private struct SchedulePage: TablePage {
        let login: Bool
        let recognized: Bool
        let busy: Bool
        let term: String
        let courses: [AcademicCourse]
        let arrangements: [AcademicArrangement]
    }

    private struct ExamPage: TablePage {
        let login: Bool
        let recognized: Bool
        let busy: Bool
        let exams: [AcademicExam]
    }

    private struct CardSnapshot: Codable {
        let balance: String
        let syncedAt: Date
    }

    private struct CardPage: Decodable {
        let login: Bool
        let balance: String?
    }

    private static func readPage<Page: TablePage>(_ type: Page.Type, reader: CampusPortalReader, script: String) async throws -> Page {
        for attempt in 0..<5 {
            let value = try await reader.decode(type, from: script)
            if value.login { throw CampusPortalError.signIn }
            if value.busy { throw CampusPortalError.busy }
            if value.recognized { return value }
            if attempt < 4 { try await Task.sleep(for: .milliseconds(560)) }
        }
        throw CampusPortalError.unexpected
    }

    private static func readAccount(_ reader: CampusPortalReader) async throws -> AccountPage {
        try await reader.load(CampusPortal.education.loginURL)
        return try await readPage(AccountPage.self, reader: reader, script: accountScript)
    }

    static let accountScript = #"""
    (() => {
        const docs = [document];
        for (const frame of document.querySelectorAll('iframe,frame')) {
            try { if (frame.contentDocument?.body) docs.push(frame.contentDocument); } catch {}
        }
        const text = docs.map(doc => doc.body?.innerText || "").join("\n");
        const busy = /请不要过快点击|访问过于频繁/.test(text);
        const week = /第\s*(\d{1,2})\s*教学周/.exec(text) ||
            /(?:当前|本周|教学周)[：:\s]*(?:第\s*)?(\d{1,2})\s*(?:周|(?=\s|$))/.exec(text);
        // The home route alone is not evidence of an authenticated session.
        const recognized = Boolean(week || /学生个人信息|学籍信息|学生选课|我的课表|个人课表|选课管理|培养方案|安全退出|学生主页|课表查询|我的成绩/.test(text) ||
            docs.some(doc => doc.querySelector('a[href*="courseTableForStd"],a[href*="stdExamTable"],a[href*="stdDetail"],a[href*="logout"],form[action*="logout"]')));
        const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) ||
            docs.some(doc => [...doc.querySelectorAll('input[type="password"]')].some(input =>
                input.getClientRects().length && doc.defaultView?.getComputedStyle(input).visibility !== 'hidden')) ||
            (!recognized && /统一身份认证|用户登录/.test(text));
        const patterns = [
            /您好[，,：:\s]*([\p{Script=Han}·]{2,12})(?=[，,！!。\s]|$)/u,
            /([\p{Script=Han}·]{2,12})\s*[（(]\s*\d{8,}\s*[)）]/u,
            /(?:学生姓名|姓名|学生)[：:][ \t]*([\p{Script=Han}·]{2,12})(?=[，,！!。\s]|$)/u
        ];
        const name = recognized && !login ? patterns.map(pattern => pattern.exec(text)?.[1]).find(Boolean) : null;
        return JSON.stringify({login, recognized, busy, name: name || null, week: week ? Number(week[1]) : null});
    })()
    """#

    private static func schoolForm(requireCourseID: Bool) -> String {
        formScript.replacingOccurrences(of: "__NEEDS_IDS__", with: requireCourseID ? "true" : "false")
    }

    private static let formScript = #"""
    (() => {
        const text = document.body?.innerText || "";
        const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) ||
            Boolean(document.querySelector('input[type="password"]'));
        const busy = /请不要过快点击|访问过于频繁/.test(text);
        const ids = document.querySelector('input[name="ids"]')?.value ||
            /addInput\(form,\s*["']ids["'],\s*["'](\d+)["']\)/.exec(document.documentElement.outerHTML)?.[1] || "";
        const semester = document.querySelector('#semesterCalendar_target')?.value ||
            document.querySelector('[name="semester.id"]')?.value ||
            /(?:^|;\s*)semester\.id=(\d+)/.exec(document.cookie)?.[1] || "";
        return JSON.stringify({
            login, busy, ids, semester, recognized: (!__NEEDS_IDS__ || /^\d+$/.test(ids)) && /^\d+$/.test(semester)
        });
    })()
    """#

    private static let scheduleScript = #"""
    (() => {
        const normalize = value => (value || "").replace(/\s+/g, " ").trim();
        const body = document.body?.innerText || "";
        const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(body) ||
            Boolean(document.querySelector('input[type="password"]'));
        const busy = /请不要过快点击|访问过于频繁/.test(body);
        const term = (body.match(/20\d\d-20\d\d学年\s*\d\s*学期/)?.[0] || "").replace(/\s+/g, "");
        const table = [...document.querySelectorAll("table")].find(table => {
            const heads = [...(table.rows[0]?.cells || [])].map(cell => normalize(cell.textContent));
            return heads.includes("任课教师") && heads.includes("学分");
        });
        const courseColumns = [...(table?.rows[0]?.cells || [])].map(cell => normalize(cell.textContent));
        const creditColumn = courseColumns.indexOf("学分");
        const categoryColumn = courseColumns.findIndex(head => /^(课程)?(性质|类别|类型)$/.test(head));
        const courses = [];
        const arrangements = [];
        let active = null;
        let inherited = "";
        let invalid = false;
        const weekdayNumber = value => /^[1-7]$/.test(value) ? Number(value) :
            (value === "天" ? 7 : (value ? "一二三四五六日".indexOf(value) + 1 : 0));
        const periodNumbers = text => {
            const periods = [];
            for (const token of text.normalize("NFKC").replace(/[第节\[\]()【】]/g, " ").trim()
                .replace(/\s*([-~～—–至])\s*/g, "$1").split(/[,，、\s]+/)) {
                const range = /^(\d+)(?:[-~～—–至](\d+))?$/.exec(token);
                if (!range) continue;
                const start = Number(range[1]);
                const end = Number(range[2] || range[1]);
                if (start >= 1 && start <= end && end <= 20)
                    for (let i = start; i <= end; i++) periods.push(i);
            }
            return [...new Set(periods)].sort((a, b) => a - b);
        };
        const weeksInText = text => {
            const weeks = [...text.normalize("NFKC").matchAll(/(?:第\s*)?(?:[单双]\s*)?\d+(?:\s*[-~～—–至,，、]\s*\d+)*\s*周(?:\s*[(\[（【]?[单双](?:周)?[)\]）】]?)?/g)];
            return weeks.at(-1)?.[0].trim() || "";
        };
        const weekCell = text => {
            const value = text.normalize("NFKC");
            if (/^(?:全周|每周)$/.test(value)) return true;
            const shape = /^(?:第\s*)?(?:[单双]\s*)?\d+(?:(?:\s*[-~～—–至,，、]\s*|\s+)\d+)*\s*周?\s*(?:[[(【（]?[单双]周?[\])】）]?)?$/;
            return shape.test(value) && [...value.matchAll(/\d+/g)].every(match => {
                const number = Number(match[0]);
                return number >= 1 && number <= 53;
            });
        };
        const when = cell => {
            const source = (cell || "").normalize("NFKC");
            const pattern = /(?:星期|周)([一二三四五六日天1-7])(?:\s*[[(【]([\d\s,、~～—–至-]+)\s*节?\s*[\])】]|[\s,、:]*第?\s*([\d\s,、~～—–至-]+)\s*节|[\s,、:]+(\d+(?:\s*[-~～—–至,、]\s*\d+)+)(?![\d\s]*周))/g;
            let cursor = 0;
            let weeks = "";
            const slots = [];
            for (const match of source.matchAll(pattern)) {
                const weekday = weekdayNumber(match[1]);
                const periods = periodNumbers(match[2] || match[3] || match[4]);
                weeks = weeksInText(source.slice(cursor, match.index)) || weeks;
                if (weekday && periods.length) slots.push({weekday, periods, weeks});
                cursor = match.index + match[0].length;
            }
            return slots;
        };
        const addSlots = cells => {
            for (let i = 0; i < cells.length; i++) {
                const cell = cells[i];
                const timings = when(cell);
                if (timings.length) {
                    const next = cells[i + 1] || "";
                    const nextIsWeek = weekCell(next) && (next.includes("周") || when(cells[i + 2]).length > 0);
                    const room = next && !nextIsWeek && !when(next).length ? next : "";
                    for (const timing of timings) {
                        if (timing.weeks) inherited = timing.weeks;
                        active.slots.push({...timing, room, weeks: inherited});
                    }
                    if (room) i += 1;
                } else if (weekCell(cell) && when(cells[i + 1]).length) {
                    inherited = cell;
                }
            }
        };
        for (const row of [...(table?.rows || [])]) {
            const cells = [...row.cells].map(cell => normalize(cell.textContent));
            const heading = cells.join(" ");
            if (heading.includes("任课教师") || (heading.includes("周次") && heading.includes("节次"))) continue;
            if (cells.length >= 12 && /^\d+$/.test(cells[0])) {
                const code = /^\[([^\]]+)\]/.exec(cells[1]);
                const name = (code ? cells[1].slice(code[0].length) : cells[1]).trim();
                if (!name) { invalid = true; continue; }
                const credits = cells[creditColumn] ? Number(cells[creditColumn]) : null;
                active = {index: cells[0], code: code?.[1] || "", name, teacher: cells[2], slots: [],
                          credits: Number.isFinite(credits) && credits > 0 ? credits : null,
                          category: cells[categoryColumn] || null};
                inherited = cells[7] || "";
                courses.push(active);
                addSlots(cells.slice(11));
            } else if (cells.length >= 12 && cells.some(Boolean)) {
                invalid = true;
            } else if (active) {
                addSlots(cells);
            }
        }
        const recognized = Boolean(table && !invalid &&
            (courses.length || table.rows.length === 1 || /暂无(?:课表|课程|数据)|无课程安排/.test(table.textContent)));
        const tables = [...document.querySelectorAll("table")];
        const findExtra = (groups, excluded) => {
            for (const words of groups) {
                for (const candidate of tables) {
                    if (candidate === table || candidate === excluded) continue;
                    const header = [...candidate.rows].slice(0, 3).findIndex(row => {
                        const cells = [...row.cells].map(cell => normalize(cell.textContent));
                        return cells.length > 1 && words.every(word => cells.some(cell => cell.includes(word)));
                    });
                    if (header >= 0) return { candidate, header };
                }
            }
            return null;
        };
        const lab = findExtra([["实验项目", "实验地点"], ["实验项目", "实验室"], ["实验名称", "实验地点"],
            ["实验名称", "实验室"], ["实验项目", "时间"], ["实验项目", "周次"], ["实验课程", "实验项目"]]);
        const practice = findExtra([["课程代码", "起止周", "备注"], ["实践", "起止周"],
            ["课程名称", "起止周", "指导教师"]], lab?.candidate);
        const appendExtras = (found, kind) => {
            if (!found) return;
            const grid = [];
            [...found.candidate.rows].forEach((row, r) => {
                grid[r] ||= [];
                let c = 0;
                for (const cell of row.cells) {
                    while (grid[r][c] !== undefined) c++;
                    const value = normalize(cell.textContent);
                    const rows = cell.rowSpan || found.candidate.rows.length - r;
                    for (let rr = r; rr < Math.min(r + rows, found.candidate.rows.length); rr++) {
                        grid[rr] ||= [];
                        for (let cc = c; cc < c + cell.colSpan; cc++) grid[rr][cc] = value;
                    }
                    c += cell.colSpan;
                }
            });
            const headers = grid[found.header];
            const seen = new Set();
            for (const [index, values] of grid.slice(found.header + 1).entries()) {
                if (!values?.some(Boolean) || headers.filter((h, i) => h && h === values[i]).length >= 2 ||
                    /^(?:暂无|没有|无)(?:相关|任何)?(?:数据|记录|安排|实验|实践)/.test(values.join(""))) continue;
                const fields = new Map();
                headers.forEach((header, i) => {
                    const value = values[i];
                    if (!header || !value) return;
                    const previous = fields.get(header);
                    if (!previous || previous !== value) fields.set(header, previous ? `${previous} ${value}` : value);
                });
                const field = (...patterns) => {
                    for (const pattern of patterns) for (const [label, value] of fields) if (pattern.test(label)) return value;
                    return "";
                };
                const name = field(/^课程名称$/, /^实验课程$/, /^所属课程$/, /课程名|实践名称/).replace(/^\[[^\]]+\]\s*/, "");
                const project = field(/^实验项目$/, /^实验名称$/, /^项目名称$/, /项目/);
                if (!name && !project) continue;
                const title = project && name && !project.includes(name) ? `${name} · ${project}` : project || name;
                const teacher = field(/^指导教师$/, /^实验教师$/, /^任课教师$/, /教师/);
                const room = field(/^实验地点$/, /^实验室$/, /^上课地点$/, /^地点$/, /^教室$/, /地点|实验室|教室/);
                const weeks = field(/^周次$/, /^实验周次$/, /^起止周$/, /周次|起止周/);
                const time = field(/^实验时间$/, /^上课时间$/, /^排课时间$/, /^时间$/, /时间|安排/);
                const day = field(/^星期$/, /星期/);
                const period = field(/^节次$/, /节次/);
                const batch = field(/^批号$/, /^实验批次$/, /^批次$/, /^组号$/);
                const note = field(/^备注$/, /^说明$/, /备注|说明/);
                const effectiveWeeks = weeks || weeksInText(time);
                const timeText = time || [weeks, day, period].filter(Boolean).join(" ");
                const slots = [];
                const append = (timing, weeks) => {
                    if (!timing?.weekday || !timing.periods.length) return;
                    const slot = {...timing, weeks, room};
                    if (!slots.some(other => JSON.stringify(other) === JSON.stringify(slot))) slots.push(slot);
                };
                append({weekday: weekdayNumber(day.replace(/^(?:星期|周)/, "").trim()), periods: periodNumbers(period)}, effectiveWeeks);
                for (const value of time ? [time] : fields.values()) {
                    for (const part of value.split(/[;；\n]+/)) {
                        for (const timing of when(part)) append(timing, timing.weeks || weeksInText(part) || effectiveWeeks);
                    }
                }
                const id = `${kind}-${index + 1}`;
                const key = JSON.stringify([title, teacher, room, effectiveWeeks, timeText, batch, note, slots]);
                if (seen.has(key)) continue;
                seen.add(key);
                if (slots.length) {
                    courses.push({index: id, code: field(/^课程序号$/, /^课程代码$/), name: title, teacher, kind, slots});
                } else {
                    arrangements.push({id, kind, title, teacher, batch, note, timeText,
                        timing: {weeks: effectiveWeeks, weekday: 0, periods: [], room}});
                }
            }
        };
        appendExtras(lab, "lab");
        appendExtras(practice, "practice");
        return JSON.stringify({login, busy, recognized, term, courses, arrangements});
    })()
    """#

    private static let examScript = #"""
    (() => {
        const normalize = value => (value || "").replace(/\s+/g, " ").trim();
        const body = document.body?.innerText || "";
        const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(body) ||
            Boolean(document.querySelector('input[type="password"]'));
        const busy = /请不要过快点击|访问过于频繁/.test(body);
        const empty = /(?:暂无|没有)(?:相关|任何)?考试(?:安排|数据)?|无考试安排/;
        const table = [...document.querySelectorAll("table")].find(table => {
            const head = normalize(table.rows[0]?.textContent);
            return head.includes("考试批次") && head.includes("课程名称");
        });
        const exams = [];
        let invalid = false;
        if (table) {
            const headers = [...table.rows[0].cells].map(cell => normalize(cell.textContent));
            for (const row of [...table.rows].slice(1)) {
                const cells = [...row.cells].map(cell => normalize(cell.textContent));
                const rowText = cells.join("");
                if (!rowText || /^(?:暂无数据|没有数据)$/.test(rowText) || empty.test(rowText) || rowText.includes("考试批次")) continue;
                const item = Object.fromEntries(headers.map((header, i) => [header, cells[i] || ""]));
                if (cells.length !== headers.length || !item["课程名称"]) { invalid = true; continue; }
                exams.push({
                    code: item["课程序号"] || "", name: item["课程名称"], date: item["考试日期"] || "",
                    time: item["考试安排"] || "", room: item["考试地点"] || "",
                    seat: item["考场座位号"] || "", status: item["考试情况"] || ""
                });
            }
        }
        return JSON.stringify({login, busy, recognized: table ? !invalid : empty.test(body), exams});
    })()
    """#

    private static let cardScript = #"""
    (() => {
        const docs = [document];
        for (const frame of document.querySelectorAll("iframe,frame")) {
            try { if (frame.contentDocument?.body) docs.push(frame.contentDocument); } catch {}
        }
        const text = docs.map(doc => doc.body?.innerText || "").join("\n");
        const match = /(?:校园卡|一卡通)[\s\S]{0,36}?余额[：:\s¥￥]*(-?\d+(?:\.\d+)?)/.exec(text) ||
            /(?:校园卡|一卡通)[\s\S]{0,24}?[¥￥]\s*(-?\d+(?:\.\d+)?)/.exec(text) ||
            /(?:^|[\n\s])余额[：:\s¥￥]*(-?\d+(?:\.\d+)?)\s*元/.exec(text);
        const login = !match && (/请(?:先|重新)登录|登录已过期/.test(text) ||
            /(?:^|[\/#])(?:login(?:Ext)?|auth)(?:[/?#.]|$)/i.test(location.pathname + location.hash) ||
            docs.some(doc => [...doc.querySelectorAll('input[type="password"]')].some(field => field.getClientRects().length)));
        return JSON.stringify({login, balance: match?.[1] ?? null});
    })()
    """#
}
