import Testing
import Foundation
@testable import CampusCore

/// Regression tests against real `/api/v1/stations` + `/api/v1/site` responses captured 2026-12-18.
@Suite("Fixtures — live wire data")
struct FixtureTests {

    @Test("Study tasks retain stable identifiers and recognize full Chinese countdowns")
    func studyTaskCountdown() throws {
        let json = """
        {"kind":"exam","title":"阶段测试","course":"大学物理","status":"进行中","remaining":"剩余：1 天 2 小时 30 分钟",
         "url":"https://mooc1.chaoxing.com/exam-ans/test?examId=217","completed":false,"expired":false}
        """
        let task = try JSONDecoder().decode(StudyTask.self, from: Data(json.utf8))
        #expect(task.id == "exam:217")
        #expect(task.deadlineMinutes == 1590)
        let base = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(task.deadline(relativeTo: base) == base.addingTimeInterval(1590 * 60))
    }

    @Test("Study reminders interpret dates in the campus time zone")
    func studyTaskAbsoluteDeadline() throws {
        let data = Data(#"{"kind":"exam","title":"阶段测试","course":"大学物理","status":"进行中","remaining":"截止 2026年12月20日 16：45","completed":false,"expired":false}"#.utf8)
        let task = try JSONDecoder().decode(StudyTask.self, from: data)
        let expected = try #require(ISO8601DateFormatter().date(from: "2026-12-20T08:45:00Z"))
        #expect(task.deadline(relativeTo: expected.addingTimeInterval(-3600)) == expected)
    }

    @Test("Study automatic renewal pauses around an exam and expires with its window")
    func studyRenewalExamWindow() throws {
        let decoder = JSONDecoder()
        func task(_ remaining: String, status: String = "未开始", completed: Bool = false) throws -> StudyTask {
            let values: [String: Any] = ["kind": "exam", "title": "阶段测试", "course": "大学物理", "status": status,
                                         "remaining": remaining, "completed": completed, "expired": false]
            return try decoder.decode(StudyTask.self, from: JSONSerialization.data(withJSONObject: values))
        }
        let start = try #require(ISO8601DateFormatter().date(from: "2026-12-20T01:00:00Z"))
        let known = start.addingTimeInterval(-3600)
        let short = try task("2026-12-20 09:00 ～ 11:00")
        #expect(!short.blocksAutomaticRenewal(observedAt: known, at: start.addingTimeInterval(-1860)))
        #expect(short.blocksAutomaticRenewal(observedAt: known, at: start.addingTimeInterval(-1800)))
        #expect(short.blocksAutomaticRenewal(observedAt: known, at: start.addingTimeInterval(3600)))
        #expect(!short.blocksAutomaticRenewal(observedAt: known, at: start.addingTimeInterval(7260)))
        let long = try task("2026-12-20 09:00 至 2026-12-22 11:00")
        #expect(!long.blocksAutomaticRenewal(observedAt: known, at: start))
        let relative = try task("距离开考还有 1 小时 5 分钟")
        #expect(!relative.blocksAutomaticRenewal(observedAt: known, at: known))
        #expect(relative.blocksAutomaticRenewal(observedAt: known, at: known.addingTimeInterval(2100)))
        let finished = try task("2026-12-20 09:00 ～ 11:00", status: "已完成", completed: true)
        #expect(!finished.blocksAutomaticRenewal(observedAt: known, at: start))
    }

    @Test("Learning materials can match decorated names against the current timetable")
    func studyTimetableMatching() {
        #expect(StudyCourse.matchesTimetable("【2026-2027-1】 大学物理（上学期）", timetableNames: ["大学物理"]))
        #expect(StudyCourse.matchesTimetable("电子信息工程导论（教学班 2）", timetableNames: ["电子信息工程导论"]))
        #expect(!StudyCourse.matchesTimetable("物理", timetableNames: ["大学物理"]))
        #expect(!StudyCourse.matchesTimetable("大学体育", timetableNames: ["大学物理"]))
    }

    @Test("Notice search combines words, department, read state and the subscribed college")
    func searchableNotices() throws {
        let college = try #require(CampusNotice.CollegeSource.all.first { $0.id == "jd" })
        let notice = CampusNotice(source: .college, title: "ＡＩ讲座", date: "2026-12-19",
                                  url: college.listUrl, college: college, department: "学术办公室")
        #expect(CampusNotice.Filter.college(college.id).includes(notice, read: [], query: "ai 学术"))
        #expect(!CampusNotice.Filter.college("other").includes(notice, read: [], query: "讲座"))
        #expect(!CampusNotice.Filter.source(.education).includes(notice, read: [], query: "讲座"))
        #expect(CampusNotice.Filter.unread.includes(notice, read: [], query: college.shortName))
        #expect(!CampusNotice.Filter.unread.includes(notice, read: [notice.id], query: ""))
        let old = try JSONDecoder().decode(CampusNotice.self, from: Data(
            #"{"source":"school","title":"通知","date":"2026-12-19","url":"https://www.haust.edu.cn/bgw/tzgg.htm"}"#.utf8
        ))
        #expect(old.department == nil)
        #expect(CampusNotice.Filter.all.includes(old, read: [], query: "全校"))
    }

    @Test("Academic periods respect alternating and discontinuous teaching weeks")
    func academicWeekFiltering() throws {
        let slot = try JSONDecoder().decode(AcademicSlot.self, from: Data(
            #"{"weeks":"1–7周(单)，10-14周（双）、17周","weekday":1,"periods":[3,4],"room":"开元公教楼"}"#.utf8
        ))
        #expect((1...20).filter { slot.includes(week: $0) } == [1, 3, 5, 7, 10, 12, 14, 17])
    }

    @Test("Lab and practice slots handle prefixed parity, full-width periods and split periods")
    func arrangementSlot() throws {
        let slot = try JSONDecoder().decode(AcademicSlot.self, from: Data(
            #"{"weeks":"双周 ２—８；第 ９ 周","weekday":3,"periods":[8,4,3,4,6,0],"room":"实验楼"}"#.utf8
        ))
        #expect((1...10).filter { slot.includes(week: $0) } == [2, 4, 6, 8, 9])
        #expect(slot.periodRuns == [3...4, 6...6, 8...8])
    }

    @Test("Teaching weeks roll over on Monday and finished courses stay in their historical weeks")
    func teachingWeekRollover() throws {
        let date = ISO8601DateFormatter()
        let sundayInChina = try #require(date.date(from: "2026-12-20T15:59:00Z"))
        let mondayInChina = try #require(date.date(from: "2026-12-20T16:00:00Z"))
        #expect(CampusTeachingClock.stableCalendarWeek(at: sundayInChina) == 16)
        #expect(CampusTeachingClock.teachingWeek(at: mondayInChina, anchorWeek: 16, anchorDate: sundayInChina) == 17)
        let ended = try JSONDecoder().decode(AcademicSlot.self, from: Data(
            #"{"weeks":"第 1–12 周","weekday":1,"periods":[1,2],"room":"102"}"#.utf8
        ))
        #expect(ended.includes(week: 12))
        #expect(!ended.includes(week: 16))
        #expect(!ended.includes(week: 17))
    }

    @Test("Course Live Activity spans contiguous classes and their breaks without merging lunch")
    func liveClassPhases() throws {
        let data = Data(#"""
        [{"code":"L01","index":"1","name":"物理实验","teacher":"李老师","kind":"lab",
          "slots":[{"weeks":"4-8周（双）","weekday":1,"periods":[3,4,5],"room":"实验楼"}]}]
        """#.utf8)
        let courses = try JSONDecoder().decode([AcademicCourse].self, from: data)
        let day = try #require(ISO8601DateFormatter().date(from: "2026-12-21T03:00:00Z"))
        let sessions = CampusClassSession.sessions(courses: courses, week: 6, day: day)
        #expect(sessions.map { $0.segments.map(\.period) } == [[3, 4], [5]])
        let morning = try #require(sessions.first)
        #expect(morning.phase(at: morning.start.addingTimeInterval(-60)).kind == .upcoming)
        #expect(morning.phase(at: morning.start).kind == .lesson)
        #expect(morning.phase(at: morning.segments[0].end).kind == .breakTime)
        #expect(morning.phase(at: morning.segments[1].start).kind == .lesson)
        #expect(morning.phase(at: morning.end).kind == .ended)
        #expect(morning.url.path == "/schedule")
        #expect(try JSONDecoder().decode(CampusClassSession.self, from: JSONEncoder().encode(morning)) == morning)
        #expect(CampusClassSession.sessions(courses: courses, week: 7, day: day).isEmpty)
    }

    @Test("Release history deduplicates the current version and detects newer upstream versions numerically")
    func upstreamReleaseHistory() throws {
        let data = Data(#"""
        {"schemaVersion":1,"stable":{"channel":"stable","versionCode":48,"versionName":"0.4.2","notes":"地图更新"},
         "changelog":[{"channel":"stable","versionCode":47,"versionName":"0.4.1","notes":"上一版"},
                      {"channel":"stable","versionCode":48,"versionName":"0.4.2","notes":"地图更新"}]}
        """#.utf8)
        let manifest = try CampusReleaseManifest.parse(data)
        #expect(manifest.hasNewUpstreamRelease)
        #expect(manifest.history.map(\.tag) == ["v0.4.2", "v0.4.1"])
        #expect(manifest.stable.url.lastPathComponent == "v0.4.2")
    }

    @Test("App Store lookup matches the app bundle and compares numeric versions")
    func appStoreLookup() throws {
        let data = Data(#"""
        {"results":[{"bundleId":"another.app","trackId":1,"version":"1.9.0"},
                    {"bundleId":"top.qianze.campuscharge.ios","trackId":1234,"version":"0.3.10","releaseNotes":"更新"}]}
        """#.utf8)
        let result = try CampusAppStoreRelease.parse(data, bundleID: "top.qianze.campuscharge.ios")
        let release = try #require(result)
        #expect(release.isNewer(than: "0.3.9"))
        #expect(!release.isNewer(than: "0.3.10"))
        #expect(release.url.absoluteString == "https://apps.apple.com/cn/app/id1234")
        #expect(try CampusAppStoreRelease.parse(data, bundleID: "missing.app") == nil)
    }

    @Test("Offline study tasks preserve their identity and omit the authenticated URL")
    func offlineTaskIdentity() throws {
        let task = try JSONDecoder().decode(StudyTask.self, from: Data(#"""
        {"kind":"work","title":"章节作业","course":"高等数学","status":"待提交","remaining":"3小时",
         "url":"https://mooc1.chaoxing.com/work?workId=517&loginProof=fixture","completed":false,"expired":false}
        """#.utf8))
        let encoded = try JSONEncoder().encode(task.offlineSummary)
        let offline = try JSONDecoder().decode(StudyTask.self, from: encoded)
        #expect(offline.id == task.id)
        #expect(offline.url == nil)
        #expect(!String(decoding: encoded, as: UTF8.self).contains("loginProof"))
    }

    @Test("Notice digest uses campus dates and suppresses already sent and duplicate notices")
    func dailyNoticeDigest() throws {
        func notice(_ date: String, _ id: String) -> CampusNotice {
            CampusNotice(source: .school, title: id, date: date,
                         url: URL(string: "https://www.haust.edu.cn/info/123/\(id).htm")!, college: nil)
        }
        let now = try #require(ISO8601DateFormatter().date(from: "2026-12-18T16:15:00Z"))
        let new = notice("2026-12-19", "fresh")
        let sent = notice("2026-12-18", "sent")
        let old = notice("2026-12-17", "old")
        let digest = CampusNoticeSummary(items: [old, sent, new, new], now: now, previouslySent: [sent.id])
        #expect(digest.noticeIDs == [new.id])
        #expect(digest.body == "· [全校通知] fresh")
        let preview = CampusNoticeSummary(items: [sent, old], now: now, previouslySent: [sent.id], preview: true)
        #expect(preview.noticeIDs == [sent.id])
    }

    @Test("The two offline campuses have separate footprints, buildings and services")
    func offlineCampusMaps() {
        let kaiyuan = CampusMapData.map(for: "kaiyuan")
        let xiyuan = CampusMapData.map(for: "xiyuan")
        #expect(kaiyuan.contains(lng: 112.4152, lat: 34.6032))
        #expect(!kaiyuan.contains(lng: 112.3674, lat: 34.6634))
        #expect(xiyuan.contains(lng: 112.3674, lat: 34.6634))
        #expect(kaiyuan.buildings.contains { $0.id == "gongjiao-1" && $0.height > 0 })
        #expect(kaiyuan.places.contains { $0.name == "嘉园广场" })
        #expect(kaiyuan.places.contains { $0.name == "生命科学馆" && abs($0.lng - 112.41199) < 0.000001 &&
            abs($0.lat - 34.59987) < 0.000001 })
        #expect(xiyuan.buildings.contains { $0.id == "w-367116323" && $0.height > 0 })
        #expect(xiyuan.places.contains { $0.name == "南九音乐厅" })
        #expect(!xiyuan.places.contains { $0.name == "嘉园浴池" })
    }

    @Test("Official notices retain dates, source links and readable text")
    func officialNoticeFormats() throws {
        let school = """
        <a href="../info/1063/348391.htm" title="讲座">
          <div class="page-list-item-time cf">
            <div class="page-list-item-time-day">8</div>
            <div class="page-list-item-time-month">2026-12</div>
          </div>
          <h1 class="page-list-item-title"><b>学术讲座</b> &amp; 活动</h1>
        </a>
        """
        let education = """
        <li><a href="tzgg.htm">[通知公告]</a>
        <a href="tongzhigonggaodetail.jsp?urltype=news.NewsContentUrl&amp;wbnewsid=19409" target="_blank" title="课表通知">课表通知</a>
        &nbsp;2026年12月8日&nbsp;点击：0次</li>
        """
        let notice = try #require(CampusNotice.parse(school, source: .school).first)
        #expect(notice.title == "学术讲座 & 活动")
        #expect(notice.date == "2026-12-08")
        #expect(notice.url.path == "/info/1063/348391.htm")
        let academic = try #require(CampusNotice.parse(education, source: .education).first)
        #expect(academic.date == "2026-12-08")
        #expect(academic.url.query?.contains("&wbnewsid=19409") == true)
        #expect(CampusNotice.parse(education.replacingOccurrences(of: "tongzhigonggaodetail.jsp",
                                                                 with: "https://other.example/notice"),
                                   source: .education).isEmpty)
    }

    @Test("Teach Office notices support static links, legacy read IDs and another listing page")
    func educationNoticeRelease39() throws {
        let html = """
        <li><a href='../../info/1101/19409.htm'><span>考试安排</span></a>
        <time>2026年12月18日</time></li>
        <li><a href="https://jwc.haust.edu.cn/tongzhigonggaodetail.jsp?wbnewsid=19409" title="重复条目">重复</a>
        2026年12月18日</li>
        <a href="163.htm"><span>下页</span></a>
        """
        let page = try #require(URL(string: "https://jwc.haust.edu.cn/tzgg/164.htm"))
        let notices = CampusNotice.parse(html, source: .education, page: page)
        #expect(notices.count == 1)
        #expect(notices.first?.title == "考试安排")
        #expect(notices.first?.url.absoluteString == "https://jwc.haust.edu.cn/info/1101/19409.htm")
        #expect(notices.first?.id == "education:19409")
        #expect(CampusNotice.restoredID("education:https://jwc.haust.edu.cn/tongzhigonggaodetail.jsp?wbnewsid=19409") == notices.first?.id)
        #expect(CampusNotice.nextEducationPage(in: html, relativeTo: page)?.path == "/tzgg/163.htm")
    }

    @Test("College notice lists resolve article paths on the subscribed school host")
    func collegeNoticeList() throws {
        let school = try #require(CampusNotice.CollegeSource.all.first { $0.id == "jd" })
        let markup = """
        <li><a href="../info/1063/3148.htm">实验室开放安排</a><span>2026-12-18</span></li>
        <li><a href="https://other.example/info/1063/3149.htm">站外消息</a><span>2026-12-18</span></li>
        <li><a href="../info/1063/3148.htm">重复公告</a><span>2026-12-18</span></li>
        """
        let notices = CampusNotice.parseCollege(markup, college: school, page: school.listUrl)
        #expect(notices.count == 1)
        #expect(notices.first?.sourceTitle == "机电学院")
        #expect(notices.first?.date == "2026-12-18")
        #expect(notices.first?.url.path == "/info/1063/3148.htm")
    }

    static func fixtureURL(_ name: String) -> URL {
        if let url = Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures") {
            return url
        }
        return Bundle.module.url(forResource: name, withExtension: "json")!
    }

    @Test("28-device sample decodes with 4 providers and preserves every connector id")
    func decodeStationsSample() throws {
        let data = try Data(contentsOf: Self.fixtureURL("stations-sample"))
        let obj = try JSONSerialization.jsonObject(with: data, options: [])
        let list = try ChargeBackend.decodeStationList(obj)
        #expect(list.items.count == 28)
        let providers = Set(list.items.map(\.provider))
        #expect(providers == ["zzsx", "cdz", "leyaoyao", "isfdz"])
        #expect(list.total == 174)
        #expect(list.totalPorts >= 0)
        for item in list.items {
            #expect(!item.stationId.isEmpty)
            #expect(!item.name.isEmpty)
            // Connector ids keep their original string form.
            for c in item.connectors ?? [] {
                #expect(!c.connectorId.isEmpty)
                #expect(c.stationId == item.stationId)
            }
        }
    }

    @Test("grouping live sample produces rows with valid favKeys")
    func groupStationsSample() throws {
        let data = try Data(contentsOf: Self.fixtureURL("stations-sample"))
        let obj = try JSONSerialization.jsonObject(with: data, options: [])
        let list = try ChargeBackend.decodeStationList(obj)
        let rows = ChargeRules.groupByStation(list.items)
        #expect(!rows.isEmpty)
        for r in rows {
            #expect(ChargeRules.isValidFavKey(r.key))
            #expect(r.key == "\(r.provider)|\(r.rawName)|\(r.areaId)")
            #expect(r.totalPorts == r.freePorts + r.chargingPorts || r.totalPorts >= r.freePorts + r.chargingPorts)
            #expect(r.deviceCount == r.stationIds.count)
            #expect(r.full == (r.totalPorts > 0 && r.freePorts == 0))
        }
        // Rows must be sorted: free-first then distance
        for (a, b) in zip(rows, rows.dropFirst()) {
            if a.freePorts == 0 && b.freePorts > 0 {
                Issue.record("free row after full row: \(a.name) -> \(b.name)")
            }
        }
    }

    @Test("site sample decodes and sitePorts finds connector details")
    func decodeSiteSample() throws {
        let data = try Data(contentsOf: Self.fixtureURL("site-sample"))
        let obj = try JSONSerialization.jsonObject(with: data, options: [])
        let detail = try ChargeBackend.decodeSiteDetail(obj, fallbackName: "x", fallbackProvider: "y")
        #expect(!detail.devices.isEmpty)
        #expect(detail.devices[0].connectors?.isEmpty == false)
        let ports = ChargeRules.sitePorts(detail)
        #expect(!ports.connectors.isEmpty)
        #expect(ports.connectors.allSatisfy { !($0.stationId ?? "").isEmpty })
        // Every connector id in the fixture stays identical to the wire value
        let rawConns = (obj as! [String: Any])["devices"] as! [[String: Any]]
        let rawIds = (rawConns[0]["connectors"] as! [[String: Any]]).map { String(describing: $0["connectorId"]!) }
        let decodedIds = (detail.devices[0].connectors ?? []).map(\.connectorId)
        #expect(rawIds == decodedIds)
    }

    @Test("fixture connector statuses normalize to the five contract states")
    func statusesNormalize() throws {
        let data = try Data(contentsOf: Self.fixtureURL("stations-sample"))
        let obj = try JSONSerialization.jsonObject(with: data, options: [])
        let list = try ChargeBackend.decodeStationList(obj)
        let allowed: Set<String> = ["AVAILABLE", "CHARGING", "OFFLINE", "FAULT", "UNKNOWN"]
        for item in list.items {
            for c in item.connectors ?? [] {
                #expect(allowed.contains(ConnectorStatus(raw: c.status).rawValue))
            }
        }
    }

    @Test("bundled 河科汇 fallback catalog decodes with the required arrays")
    func fallbackCatalog() throws {
        let catalog = HekehuiCatalog.fallbackCatalog()
        #expect(catalog.schemaVersion != nil)
        #expect(!catalog.resources.isEmpty)
        #expect(catalog.resources.allSatisfy { !$0.id.isEmpty && !$0.title.isEmpty })
        // All bundled documents must point at the allowed host (when present)
        for r in catalog.resources {
            if let s = r.r2Url, let u = URL(string: s) {
                #expect(HekehuiCatalog.isAllowedDocumentURL(u))
            }
        }
    }

    @Test("GPA rules match the documented 5.0 / 4.0 scales")
    func gpa() {
        #expect(GpaRules.scoreToGpa5(60) == 1.0)
        #expect(GpaRules.scoreToGpa5(86) == 3.6)
        #expect(GpaRules.scoreToGpa5(100) == 5.0)
        #expect(GpaRules.scoreToGpa5(59) == 0)
        #expect(GpaRules.scoreToGpa4(90) == 4.0)
        #expect(GpaRules.scoreToGpa4(85) == 3.7)
        #expect(GpaRules.scoreToGpa4(60) == 1.0)
        #expect(GpaRules.scoreToGpa4(59) == 0)
        let s = GpaRules.summarize([.init(id: "1", name: "A", credits: 2, score: 90),
                                    .init(id: "2", name: "B", credits: 2, score: 80)])
        #expect(s.totalCredits == 4)
        #expect(s.avgScore == 85)
        #expect(abs(s.gpa5 - 3.5) < 0.0001)
        #expect(abs(s.gpa4 - 3.5) < 0.0001)
    }

    @Test("bundled campus map GeoJSON decodes with buildings, roads and places")
    func campusMapData() {
        let d = CampusMapData.shared
        #expect(!d.buildings.isEmpty, "buildings")
        #expect(!d.roads.isEmpty, "roads")
        #expect(d.places.count > 40, "places=\(d.places.count)")
        #expect(d.places.contains { $0.name == "图书馆" && $0.category == "library" })
        #expect(d.roads.contains { $0.kind == "major" })
        #expect(d.contains(lng: 112.4152, lat: 34.6032))
        #expect(!d.contains(lng: 116.4, lat: 39.9))
    }

    @Test("campus text detection and calibrated centers")
    func campusGeo() {
        #expect(CampusGeo.detectCampusFromText("开元校区 乾园8") == "kaiyuan")
        #expect(CampusGeo.detectCampusFromText("西苑 3 号楼") == "xiyuan")
        #expect(CampusGeo.detectCampusFromText("未知地点") == nil)
        #expect(CampusGeo.calibratedChargerCenters["乾园8号楼"] != nil)
        let coord = ChargeRules.resolveStationCoord(name: "乾园8号楼", lng: 112.42, lat: 34.60,
                                                    calibrated: CampusGeo.calibratedChargerCenters)
        #expect(coord?.lng == 112.422179)
        let raw = ChargeRules.resolveStationCoord(name: "X", lng: 112.42741, lat: 34.601525)
        let wgs = ChargeRules.gcj02ToWgs84(lng: 112.42741, lat: 34.601525)
        #expect(raw?.lng == wgs?.lng)
    }

    @Test("Offline classroom matching honors campus, abbreviations and full-width periods")
    func classroomBuildingMatching() {
        let general = CampusMapData.classroomBuilding(named: "开元公教５－５１５", preferredCampus: "xiyuan")
        #expect(general?.campus == "kaiyuan")
        #expect(general?.place.name == "公教5教学楼")
        #expect(CampusMapData.classroomBuilding(named: "开元工科六号楼工6-103多媒体", preferredCampus: "kaiyuan")?.place.name == "工科6号楼")
        let west = CampusMapData.classroomBuilding(named: "西苑北院10号楼 401", preferredCampus: "kaiyuan")
        #expect(west?.campus == "xiyuan")
        #expect(west?.place.name == "10号楼")
        #expect(CampusMapData.classroomBuilding(named: "西苑教6-102", preferredCampus: "kaiyuan")?.place.name == "6号楼")
        #expect(CampusMapData.classroomBuilding(named: "图书馆", preferredCampus: "xiyuan")?.campus == "xiyuan")
        #expect(CampusMapData.classroomBuilding(named: "线上授课", preferredCampus: "kaiyuan") == nil)
        #expect(CampusMapData.classroomBuilding(named: "西苑999", preferredCampus: "xiyuan") == nil)
    }

    @Test("catalog formats byte sizes")
    func formatBytes() {
        #expect(HekehuiCatalog.formatBytes(nil) == "未知大小")
        #expect(HekehuiCatalog.formatBytes(512) == "512 B")
        #expect(HekehuiCatalog.formatBytes(2048) == "2.0 KB")
        #expect(HekehuiCatalog.formatBytes(5_050_507) == "4.82 MB")
    }
}
