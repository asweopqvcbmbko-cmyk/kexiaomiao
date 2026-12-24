import CampusCore
import CampusDesign
import SwiftUI
import WebKit

struct CampusFitnessView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var academic: AcademicController
    @State private var group = CampusFitness.Group.maleJunior
    @State private var inputs: [CampusFitness.Metric: String] = [:]
    @State private var runs = ""
    @State private var freshman = false
    @State private var yearly = Array(repeating: "", count: 4)
    @State private var portal: CampusPortalDestination?
    @State private var fetching = false
    @State private var message: String?
    @State private var tab = Page.scores
    @State private var syncRequest = 0

    private enum Page: String, CaseIterable {
        case scores = "体测成绩", calculator = "分数估算", guide = "安排公告"
    }

    private static let website = CampusSchoolService.fitness.url
    private static let query = URL(string: "https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/QueryScore")!

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 13) {
                Label("体测数据通过学校 WebVPN 读取并在本机解析，退出教务账号自动清空。",
                      systemImage: "checkmark.shield")
                    .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14).background(theme.irisTint, in: .rect(cornerRadius: 13))
                HStack(spacing: 7) {
                    ForEach(Page.allCases, id: \.self) { page in
                        Button { tab = page } label: {
                            Text(page.rawValue).font(.campus(14, .bold)).lineLimit(1).minimumScaleFactor(0.8)
                                .frame(maxWidth: .infinity, minHeight: 42)
                                .foregroundStyle(page == tab ? .white : theme.slate)
                                .background(page == tab ? theme.iris : theme.card, in: .rect(cornerRadius: 13))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(page == tab ? .isSelected : [])
                    }
                }
                switch tab {
                case .scores: scores
                case .calculator: calculator
                case .guide: guide
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 26)
        }
        .scrollDismissesKeyboard(.interactively)
        .campusPinnedHeader {
            let date = academic.fitnessReport?.fetchedAt.formatted(.dateTime.month().day().hour().minute())
            CampusHeader(title: "体质测试", sub: date.map { "更新于 " + $0 }, onBack: { dismiss() },
                         onRefresh: { syncScores() }, refreshing: fetching)
        }
        .background { CampusBackground() }
        .sheet(item: $portal) { destination in
            CampusPortalSheet(destination: destination, onFinishedPage: { page in
                await captureScores(in: page)
            })
        }
        .task(id: syncRequest) {
            if syncRequest != 0 { await load() }
        }
        .onChange(of: academic.accountRevision) {
            message = nil
        }
    }

    @ViewBuilder private var scores: some View {
        SurfaceCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                Text("校外也可使用官方体测网\n（tzcs.haust.edu.cn）")
                    .font(.campus(16, .bold)).foregroundStyle(theme.ink)
                Text("打开官方体测网，登录后进入成绩页即可同步生成本地卡片。关闭网页后也可以手动同步。")
                    .font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(4)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 9) { openPortalButton; syncButton }
                    VStack(spacing: 8) { openPortalButton; syncButton }
                }
                if let message { Text(message).font(.campus(13)).foregroundStyle(theme.slate) }
            }
        }
        if let report = academic.fitnessReport {
            ForEach(Array(report.records.enumerated()), id: \.offset) { _, record in
                scoreCard(record)
            }
        }
        graduationCard
    }

    private var openPortalButton: some View {
        CampusGlassAction("打开官方体测网", icon: .external, prominent: true, fullWidth: true) {
            portal = CampusPortalDestination(portal: .education, url: Self.website, title: "河科大体测网")
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var syncButton: some View {
        CampusGlassAction(fetching ? "正在同步…" : "同步成绩") { syncScores() }
            .fixedSize(horizontal: true, vertical: false)
            .disabled(fetching)
    }

    private func syncScores() {
        guard !fetching else { return }
        tab = .scores
        syncRequest += 1
    }

    private func scoreCard(_ record: CampusFitness.ScoreRecord) -> some View {
        SurfaceCard(padding: 16) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(record.year).font(.campus(14, .semibold)).foregroundStyle(theme.slate)
                        Group {
                            let total = record.total ?? "—"
                            HStack(alignment: .firstTextBaseline, spacing: 4) {
                                Text(total.replacingOccurrences(of: "分", with: "").trimmingCharacters(in: .whitespaces))
                                    .font(.campus(34, .bold)).monospacedDigit().foregroundStyle(theme.ink)
                                Text("分").font(.campus(14, .semibold)).foregroundStyle(theme.grey)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                    Spacer()
                    if let level = record.level {
                        ChipLabel(level, selected: true)
                    }
                }
                if !record.metrics.isEmpty {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 8) {
                        ForEach(Array(record.metrics.enumerated()), id: \.offset) { _, metric in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(metric.name).font(.campus(13, .semibold)).foregroundStyle(theme.slate)
                                Text(CampusFitness.displayValue(name: metric.name, value: metric.value)).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                                let detail = [metric.score.map { $0.hasSuffix("分") ? $0 : $0 + " 分" }, metric.level]
                                    .compactMap { $0 }.joined(separator: " · ")
                                if !detail.isEmpty {
                                    Text(detail).font(.campus(11)).foregroundStyle(theme.grey)
                                }
                            }
                            .padding(11)
                            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                            .background(theme.ground, in: .rect(cornerRadius: 12))
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
            }
        }
    }

    private var guide: some View {
        VStack(spacing: 13) {
            calculatorCard("河科大体测年度安排", badge: "共上报 4 次成绩") {
                Grid(alignment: .leading, horizontalSpacing: 9, verticalSpacing: 10) {
                    GridRow {
                        Text("年度")
                        Text("3–6 月")
                        Text("9–11 月")
                        Text("用途")
                    }
                    .font(.campus(13, .bold)).foregroundStyle(theme.slate)
                    Divider()
                    ForEach(Array([
                        ("第一年度", "—", "大一上（室内外）", "大二评优评先"),
                        ("第二年度", "大一下（室内外）", "大二上", "大三评优评先"),
                        ("第三年度", "大二下（室内外）", "—", "大四评优评先"),
                        ("第四年度", "大三下（室内）", "大四上（室外）", "毕业体测")
                    ].enumerated()), id: \.offset) { _, row in
                        GridRow {
                            Text(row.0).fontWeight(.bold)
                            Text(row.1).frame(maxWidth: .infinity, alignment: .leading)
                            Text(row.2).frame(maxWidth: .infinity, alignment: .leading)
                            Text(row.3).fontWeight(.semibold).foregroundStyle(theme.iris)
                        }
                        .font(.campus(13))
                        Divider()
                    }
                }
                Text("大一上为第一年度成绩。第二年度按大一下和大二上两个学期各单项的较好成绩计入。")
                    .font(.campus(13)).foregroundStyle(theme.grey).lineSpacing(4)
            }
            calculatorCard("核心政策与测试项目") {
                guideRow("奖学金评定要求", "体测成绩须达到良好（80 分），具体评优与上一年度体测成绩挂钩。")
                guideRow("毕业条件", "毕业体测总分至少 50 分。前三年平均分和第四年成绩各占一半。")
                guideRow("免测与保健课", "残疾学生可按学校流程申请免测。因疾病或重伤申请保健课的学生，应按校医院和体育学院的流程办理。")
                guideRow("室内项目", "身高、体重、肺活量、坐位体前屈。")
                guideRow("室外项目", "立定跳远、引体向上（男）或仰卧起坐（女）、50 米跑、1000 米跑（男）或 800 米跑（女）。")
                Text("具体安排以学校当年发布的通知为准。").font(.campus(12)).foregroundStyle(theme.grey)
            }
        }
    }

    private func guideRow(_ title: String, _ body: String) -> some View {
        (Text(title + "　").bold() + Text(body))
            .font(.campus(13)).foregroundStyle(theme.ink).lineSpacing(4)
    }

    private var junior: Bool { group == .maleJunior || group == .femaleJunior }
    private var columns: [GridItem] { [GridItem(.flexible()), GridItem(.flexible())] }
    private var runCount: Int { max(0, Int(runs.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0) }

    private var estimate: CampusFitness.Result {
        var measurements = inputs.compactMapValues { Double($0.trimmingCharacters(in: .whitespacesAndNewlines)) }
        measurements[.jump] = CampusFitness.centimeters(inputs[.jump, default: ""], height: false)
        measurements[.height] = CampusFitness.centimeters(inputs[.height, default: ""], height: true)
        measurements[.endurance] = CampusFitness.enduranceSeconds(inputs[.endurance, default: ""])
        return CampusFitness.estimate(measurements, group: group, runs: runCount, freshman: freshman)
    }

    private var calculator: some View {
        let result = estimate
        return VStack(spacing: 13) {
            estimateSummary(result)
            calculatorCard("国家学生体质健康标准（2014 修订）") {
                HStack {
                    Spacer()
                    Button("清空重填") { inputs = [:] }
                        .buttonStyle(.bordered).font(.campus(12, .semibold)).disabled(inputs.isEmpty)
                }
                HStack(spacing: 7) {
                    option("男生标准", selected: group.male) { setGroup(male: true, junior: junior) }
                    option("女生标准", selected: !group.male) { setGroup(male: false, junior: junior) }
                }
                HStack(spacing: 7) {
                    option("大一 · 大二组", selected: junior) { setGroup(male: group.male, junior: true) }
                    option("大三 · 大四组", selected: !junior) { setGroup(male: group.male, junior: false) }
                }
                LazyVGrid(columns: columns, alignment: .leading, spacing: 11) {
                    ForEach(CampusFitness.Metric.allCases) { metric in metricInput(metric, result: result) }
                }
                Text("体重和身高合算 BMI。国标附加分最高 +20 分。")
                    .font(.campus(12)).foregroundStyle(theme.grey)
            }
            runCard(result)
        }
    }

    private func estimateSummary(_ result: CampusFitness.Result) -> some View {
        let count = result.scores.count
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text("国标体测估算总分（\(group.title)）").font(.campus(14, .bold))
                Spacer(minLength: 4)
                Text(count == 0 ? "待填写" : count < 7 ? "部分项目" : "已填完整")
                    .font(.campus(11, .bold)).padding(.horizontal, 9).padding(.vertical, 5)
                    .background(.white.opacity(0.2), in: Capsule())
            }
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(count == 0 ? "—" : result.total.formatted(.number.precision(.fractionLength(1))))
                    .font(.campus(37, .bold)).monospacedDigit()
                Text("分").font(.campus(14, .semibold))
                Text("标准分 " + result.standard.formatted(.number.precision(.fractionLength(1))))
                    .font(.campus(13))
            }
            Text("已填 \(count)/7 项 · 国标附加 +\(result.extra) · 校园跑 +\(result.campus)")
                .font(.campus(13))
        }
        .foregroundStyle(.white)
        .padding(16)
        .background(LinearGradient(colors: [theme.iris, Color(red: 0.43, green: 0.35, blue: 0.9)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing), in: .rect(cornerRadius: 22))
    }

    private func setGroup(male: Bool, junior: Bool) {
        if male != group.male {
            inputs[.strength] = nil
            inputs[.endurance] = nil
        }
        if male { group = junior ? .maleJunior : .maleSenior }
        else { group = junior ? .femaleJunior : .femaleSenior }
    }

    private func metricInput(_ metric: CampusFitness.Metric, result: CampusFitness.Result) -> some View {
        let labels: [CampusFitness.Metric: (String, Int?)] = [
            .height: ("如 175", nil), .weight: ("如 66", 15), .vital: ("如 4400", 15), .sprint: ("如 7.3", 20),
            .flexibility: ("如 16.5（可负）", 10), .jump: ("如 245", 10), .strength: ("如 13", 10),
            .endurance: ("如 3:55 或 3.55", 20)
        ]
        let title = metric == .endurance ? (group.male ? "1000 米跑" : "800 米跑") : metric.title(group: group)
        let score = result.scores[metric == .weight ? .height : metric]
        return VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.campus(12, .bold)).foregroundStyle(theme.slate)
            fitnessField(title, prompt: labels[metric]?.0 ?? "", text: Binding(
                get: { inputs[metric, default: ""] }, set: { inputs[metric] = $0 }
            ))
            if let weight = labels[metric]?.1 {
                Text(score.map { "权重 \(weight)% · \($0.formatted()) 分" } ?? "权重 \(weight)%")
                    .font(.campus(11)).foregroundStyle(theme.grey)
            }
        }
    }

    private func runCard(_ result: CampusFitness.Result) -> some View {
        let thresholds = CampusFitness.runThresholds(freshman: freshman)
        return calculatorCard("河科大校园跑体测加分", badge: "已计入总分 +\(result.campus)") {
            HStack(spacing: 7) {
                option("大一新生（学期累计）", selected: freshman) { freshman = true }
                option("大二至大四（年度累计）", selected: !freshman) { freshman = false }
            }
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 5) {
                    Text("已累计有效跑步次数").font(.campus(13, .semibold))
                    fitnessField("有效跑步次数", prompt: freshman ? "如 65" : "如 125", text: $runs)
                }
                VStack(spacing: 4) {
                    Text("预计加分").font(.campus(11, .semibold))
                    Text("+\(result.campus)").font(.campus(23, .bold))
                }
                .padding(11).foregroundStyle(Color.teal).background(.teal.opacity(0.12), in: .rect(cornerRadius: 12))
            }
            if let next = thresholds.first(where: { $0 > runCount }) {
                Text("再跑 \(next - runCount) 次可升至 +\(result.campus + 1) 分")
                    .font(.campus(12)).foregroundStyle(theme.grey)
            }
            LazyVGrid(columns: columns, spacing: 7) {
                ForEach(thresholds.indices, id: \.self) { i in
                    let range = i == thresholds.count - 1 ? "≥ \(thresholds[i])" :
                        "\(thresholds[i])–\(thresholds[i + 1] - 1)"
                    HStack {
                        Text(range + " 次").foregroundStyle(theme.ink)
                        Spacer(minLength: 2)
                        Text("+\(i + 1) 分").foregroundStyle(.teal)
                    }
                    .font(.campus(12, .bold)).padding(9).background(theme.ground, in: .rect(cornerRadius: 10))
                }
            }
            guideRow("计量规则", "男生每次至少 2 公里，女生每次至少 1.5 公里。")
            guideRow("活动周期", "以学校当学期公布的校园跑时间为准。")
            guideRow("体育课占比", "校园跑和体测在体育课成绩中的占比，以任课老师通知为准。")
        }
    }

    private var graduationCard: some View {
        calculatorCard("毕业体测总分测算", badge: "毕业线 ≥ 50 分") {
            Text("前三年度平均分 × 50% + 第四年度成绩 × 50%")
                .font(.campus(13)).foregroundStyle(theme.grey)
            LazyVGrid(columns: columns, alignment: .leading, spacing: 10) {
                ForEach(0..<4) { i in
                    let labels = ["第一年度（大一）", "第二年度（大二）", "第三年度（大三）", "第四年度（毕业年）"]
                    VStack(alignment: .leading, spacing: 6) {
                        Text(labels[i]).font(.campus(13, .bold)).foregroundStyle(theme.slate)
                        fitnessField(labels[i], prompt: ["如 78", "如 82", "如 80", "如 76"][i], text: $yearly[i])
                    }
                }
            }
            if let total = graduationTotal { LabeledContent("预计毕业体测总分", value: total.formatted()) }
        }
    }

    private var graduationTotal: Double? {
        let earlier = yearly.prefix(3).compactMap { Double($0) }.filter { (0...125).contains($0) }
        guard !earlier.isEmpty, let last = Double(yearly[3]), (0...125).contains(last) else { return nil }
        return (earlier.reduce(0, +) / Double(earlier.count) + last) / 2
    }

    private func option(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.campus(13, .bold)).lineLimit(1).minimumScaleFactor(0.72)
                .foregroundStyle(selected ? .white : theme.slate)
                .frame(maxWidth: .infinity, minHeight: 40)
                .background(selected ? theme.iris : theme.ground, in: .rect(cornerRadius: 11))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func fitnessField(_ title: String, prompt: String, text: Binding<String>) -> some View {
        TextField(title, text: text, prompt: Text(prompt))
            .textFieldStyle(.plain).font(.campus(14))
            .padding(.horizontal, 9).frame(minHeight: 42)
            .background(theme.card, in: .rect(cornerRadius: 11))
            .overlay { RoundedRectangle(cornerRadius: 11).strokeBorder(theme.grey.opacity(0.22)) }
            .accessibilityLabel(title)
    }

    private func calculatorCard<Content: View>(_ title: String, badge: String? = nil,
                                                @ViewBuilder content: () -> Content) -> some View {
        SurfaceCard(padding: 16) {
            VStack(alignment: .leading, spacing: 11) {
                HStack {
                    Text(title).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                    Spacer(minLength: 4)
                    if let badge { ChipLabel(badge, selected: true) }
                }
                content()
            }
        }
    }

    private struct ScorePage: Decodable {
        let login: Bool
        let records: [CampusFitness.ScoreRecord]
    }

    private func load() async {
        guard !fetching else { return }
        fetching = true
        defer { fetching = false }
        message = nil
        let revision = academic.accountRevision
        let reader = CampusPortalReader(portal: .education)
        var lastProblem = CampusPortalError.unexpected
        for url in [Self.query, Self.website] {
            do {
                try await reader.load(url)
                guard reader.isAtService(.fitness) else { throw CampusPortalError.unexpected }
                for attempt in 0..<4 {
                    let page = try await reader.decode(ScorePage.self, from: Self.scoreScript)
                    guard revision == academic.accountRevision, !Task.isCancelled else { return }
                    if page.login { throw CampusPortalError.signIn }
                    if !page.records.isEmpty {
                        academic.updateFitnessScores(page.records, revision: revision, refreshed: true)
                        return
                    }
                    if attempt < 3 { try await Task.sleep(for: .milliseconds(500)) }
                }
            } catch is CancellationError {
                return
            } catch {
                lastProblem = error as? CampusPortalError ?? .network
                if lastProblem == .signIn { break }
            }
        }
        guard revision == academic.accountRevision, !Task.isCancelled else { return }
        let problem = lastProblem == .signIn ? "请先在官方体测网完成登录，再打开成绩页。" : lastProblem.localizedDescription
        message = academic.fitnessReport == nil ? problem : "已保留上次同步的成绩。 " + problem
    }

    private func captureScores(in page: WKWebView) async {
        let revision = academic.accountRevision
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(480)
        while !Task.isCancelled, clock.now < deadline, revision == academic.accountRevision,
              let url = page.url, CampusSchoolService.fitness.contains(url), !page.isLoading {
            if let snapshot = try? await CampusPortalReader.decode(ScorePage.self, from: Self.scoreScript,
                                                                  in: page, portal: .education),
               !snapshot.login, !snapshot.records.isEmpty, page.url == url, !page.isLoading, !Task.isCancelled {
                academic.updateFitnessScores(snapshot.records, revision: revision)
                message = nil
            }
            do { try await Task.sleep(for: .milliseconds(1200)) } catch { return }
        }
    }

    private static let scoreScript = #"""
    (() => {
        const docs = [document];
        for (const frame of document.querySelectorAll('iframe,frame')) {
            try { if (frame.contentDocument?.body) docs.push(frame.contentDocument); } catch {}
        }
        const records = [];
        const metrics = /^(?:肺活量|50米跑?|立定跳远|坐位体前屈|引体向上|(?:1分钟|一分钟)?仰卧起坐|800米跑?|1000米跑?|身高|体重|BMI|体重指数|附加分)$/i;
        const totals = /^(?:(?:国家)?标准分|(?:学年|年度|体测|测试)?总分|总成绩|综合(?:成绩|分|评定)|总评)$/;
        const levels = /^(?:等级|评定等级|综合评定)$/;
        const yearPattern = /20\d\d\s*[-–—~至]\s*20\d\d\s*学年|20\d\d\s*(?:学年|年度?)/;
        const clean = name => (name || '').replace(/\s/g, '').replace(/[:：]$/, '').replace(/[(（][^）)]*[）)]$/, '');
        const isScore = value => /^(?:-?\d+(?:[.:：′'分]\d+)?(?:["″])?\s*(?:分|次|个|秒|s|cm|厘米|m|米|kg\/m²|kg|公斤|ml|毫升)?|优秀|良好|及格|不及格)$/i.test(value);
        const unitOf = label => (label || '').match(/[(（]\s*(cm|厘米|m|米|kg|公斤|ml|毫升|秒|s|个|次|kg\/m²)\s*[)）]/i)?.[1];
        const optional = value => value && isScore(value) ? value : null;
        const numeric = value => optional(value) && /\d/.test(value) ? value : null;
        function metric(label, value, score, level, header) {
            let name = clean(label).replace(/^(?:1分钟|一分钟)仰卧起坐$/, '仰卧起坐')
                .replace(/^(50|800|1000)米$/, '$1米跑');
            if (!metrics.test(name) || !isScore(value)) return null;
            const unit = unitOf(label) || unitOf(header);
            if (unit && /^-?\d+(?:\.\d+)?$/.test(value)) value += ' ' + unit;
            return { name, value, score: optional(score), level: optional(level) };
        }
        function addRecord(year, total, level, rawMetrics) {
            const items = Array.from(new Map(rawMetrics.filter(Boolean).map(item => [item.name, item])).values());
            if (total || items.length >= 2) records.push({ year, total, level, metrics: items });
        }
        function pairs(rows, year) {
            let total = null, level = null;
            const items = [];
            for (const row of rows) {
                for (let i = 0; i + 1 < row.length; i++) {
                    const label = clean(row[i]), value = row[i + 1];
                    if (!isScore(value)) continue;
                    if (levels.test(label) && !/\d/.test(value)) level ??= value;
                    else if (totals.test(label) && /\d/.test(value)) {
                        if (!total || label !== '标准分') total = value;
                    } else {
                        const item = metric(row[i], value);
                        if (item) items.push(item);
                    }
                }
            }
            addRecord(year, total, level, items);
        }
        for (const doc of docs) {
            const body = doc.body?.innerText || '';
            const yearFor = area => ((area || '').match(yearPattern)?.[0] || body.match(yearPattern)?.[0] || '体测成绩')
                .replace(/\s+/g, '');
            const initial = records.length;
            for (const table of doc.querySelectorAll('table')) {
                const rows = Array.from(table.rows, row =>
                    Array.from(row.cells, cell => (cell.innerText || '').replace(/\s+/g, ' ').trim()));
                const headline = rows.findIndex(row => row.some(value => /学年|年度|学期|年级|项目|指标/.test(value)) &&
                    row.some(value => metrics.test(clean(value)) || totals.test(clean(value)) || /成绩|得分|等级/.test(value)));
                const year = yearFor(table.caption?.innerText || '');
                if (headline < 0) { pairs(rows, year); continue; }
                const headers = rows[headline].map(clean), data = rows.slice(headline + 1);
                const yearIndex = headers.findIndex(h => /学年|年度|学期|年级/.test(h));
                const metricIndex = headers.findIndex(h => /项目|测试项|指标/.test(h));
                if (yearIndex >= 0 && headers.some(h => metrics.test(h) || totals.test(h))) {
                    const totalsIndex = headers.findIndex(h => totals.test(h) && h !== '标准分');
                    const standardIndex = headers.indexOf('标准分');
                    const levelIndex = headers.findIndex(h => levels.test(h));
                    for (const row of data) {
                        const label = row[yearIndex];
                        if (!label || !/20\d\d|大[一二三四]|第[一二三四]/.test(label)) continue;
                        addRecord(label, numeric(row[totalsIndex]) ?? numeric(row[standardIndex]), optional(row[levelIndex]),
                                  rows[headline].map((header, i) => metric(header, row[i] || '')));
                    }
                } else if (metricIndex >= 0) {
                    const valueIndex = headers.findIndex(h => /实测|原始|数值|测试成绩|^成绩$/.test(h));
                    const scoreIndex = headers.findIndex(h => /得分|分数|标准分/.test(h));
                    const levelIndex = headers.findIndex(h => /等级|评定/.test(h));
                    let total = null, level = null;
                    const items = [];
                    for (const row of data) {
                        const label = clean(row[metricIndex]);
                        const value = row[valueIndex] || row[scoreIndex] || '';
                        if (totals.test(label)) {
                            const score = numeric(row[scoreIndex]) ?? numeric(value);
                            if (score && (!total || label !== '标准分')) total = score;
                            level ??= optional(row[levelIndex]);
                            if (!level && levels.test(label) && value && !/\d/.test(value)) level = optional(value);
                        } else items.push(metric(row[metricIndex], value, row[scoreIndex], row[levelIndex], rows[headline][valueIndex]));
                    }
                    addRecord(year, total, level, items);
                } else pairs(rows, year);
            }
            if (records.length === initial) {
                const lines = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
                pairs(lines.map((line, i) => {
                    if (metrics.test(clean(line)) || totals.test(clean(line)) || levels.test(clean(line))) {
                        return [line, lines[i + 1] || ''];
                    }
                    const inline = line.match(/^(.+?)[：:]\s*(.+)$/);
                    return inline ? [inline[1], inline[2]] : [];
                }), yearFor(''));
            }
        }
        return JSON.stringify({ login: docs.some(doc => doc.querySelector('input[type=password]')) ||
            /请(?:先|重新)登录|登录已(?:失效|过期)/.test(document.body?.innerText || ''),
            records: Array.from(new Map(records.map(record => [JSON.stringify(record), record])).values()) });
    })()
    """#
}
