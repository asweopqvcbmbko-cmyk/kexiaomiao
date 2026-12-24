import CampusCore
import CampusDesign
import SwiftUI

struct CampusGradesContent: View {
    @Environment(\.theme) private var theme
    @ObservedObject var controller: AcademicController
    var onLogin: () -> Void
    var onWebsite: () -> Void

    @State private var tab = Tab.history
    @State private var term = ""
    @State private var query = ""
    @State private var testing = false
    @State private var excluded: Set<CampusGrades.Record.ID> = []
    @State private var factorOverrides: [CampusGrades.Record.ID: Double] = [:]
    @State private var drafts: [CampusGradesForecast.Draft] = []
    @State private var draftRevision: UUID?
    @State private var target = 3.5

    private enum Tab: String, CaseIterable {
        case history = "历年成绩与绩点"
        case forecast = "本学期期末推算"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Label("成绩直连教务读取，绩点在本机计算。退出登录时清空。", systemImage: "checkmark.shield")
                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(13).background(theme.irisTint, in: .rect(cornerRadius: 13))
            HStack(spacing: 8) {
                ForEach(Tab.allCases, id: \.self) { option in
                    Button { tab = option } label: {
                        Text(option.rawValue).font(.campus(14, .bold))
                            .lineLimit(1).minimumScaleFactor(0.75)
                            .foregroundStyle(tab == option ? .white : theme.ink)
                            .frame(maxWidth: .infinity, minHeight: 43)
                            .background(tab == option ? theme.iris : theme.card, in: .rect(cornerRadius: 13))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(tab == option ? .isSelected : [])
                }
            }
            if let problem = controller.gradesError { NoticeBanner(problem.localizedDescription) }
            if controller.grades != nil && needsLogin {
                Button("重新验证教务账号", action: onLogin)
                    .font(.campus(13, .semibold)).tint(theme.iris)
            }
            if tab == .history { history }
            else {
                let records = controller.grades
                CampusGradesForecast(drafts: $drafts, target: $target, historical: records.map {
                    CampusGrades.summarize($0, factorOverrides: factorOverrides)
                })
                if records == nil { missingGrades }
            }
        }
        .task(id: controller.connected) {
            if controller.connected && controller.grades == nil { await controller.loadGrades() }
        }
        .onChange(of: controller.grades == nil) { _, cleared in
            if cleared {
                term = ""; query = ""; excluded = []; testing = false
                drafts = []; factorOverrides = [:]; target = 3.5
            }
        }
        .onChange(of: drafts.filter(\.manual)) { _, manual in
            guard let draftRevision, let data = try? JSONEncoder().encode(manual) else { return }
            controller.saveManualGradeDrafts(data, revision: draftRevision)
        }
        .onChange(of: suggestedDrafts, initial: true) { _, available in
            if draftRevision == nil {
                draftRevision = controller.accountRevision
                drafts = CampusGradesForecast.restoreManual(controller.manualGradeDrafts)
            }
            let prior = Dictionary(uniqueKeysWithValues: drafts.map { ($0.id, $0) })
            drafts = available.map { prior[$0.id] ?? $0 } + drafts.filter(\.manual)
        }
    }

    private var suggestedDrafts: [CampusGradesForecast.Draft] {
        CampusGradesForecast.suggestions(courses: controller.courses ?? [],
                                         records: controller.grades ?? [], term: controller.term)
    }

    private var needsLogin: Bool {
        !controller.canSync || controller.sessionNeedsLogin || controller.gradesError == .signIn
    }

    @ViewBuilder private var history: some View {
        if let all = controller.grades {
            let terms = Set(all.map(\.term)).subtracting([""]).sorted(by: >)
            let records = all.filter { term.isEmpty || term == $0.term }
            let words = query.split(whereSeparator: \.isWhitespace)
            let filtered = records.filter { record in
                let searchable = [record.name, record.category, record.code].joined(separator: " ")
                return words.allSatisfy { searchable.localizedStandardContains(String($0)) }
            }
            historicalSummary(records.filter { !testing || !excluded.contains($0.id) })
            if !terms.isEmpty {
                ScrollView(.horizontal) {
                    HStack(spacing: 7) {
                        termChip("", "全部学期 (\(all.count))")
                        ForEach(terms, id: \.self) { termChip($0, $0) }
                    }
                }
                .scrollIndicators(.hidden)
            }
            CampusSearchField(placeholder: "搜索课程名、类别或代码", text: $query)
            if filtered.isEmpty { EmptyCard(title: all.isEmpty ? "暂无成绩" : "没有匹配的课程", icon: .cap) }
            LazyVStack(spacing: 9) {
                ForEach(filtered) { record in
                    gradeRow(record)
                }
            }
        } else { missingGrades }
    }

    @ViewBuilder private var missingGrades: some View {
        if controller.gradesLoading {
            ProgressView("正在读取教务成绩…").frame(maxWidth: .infinity).padding()
        } else {
            EmptyCard(title: "尚未同步教务成绩", sub: "连接教务后可查看成绩与推算 GPA。", icon: .cap,
                      actionTitle: needsLogin ? "登录教务" : "同步教务成绩") {
                if needsLogin { onLogin() } else { Task { await controller.loadGrades() } }
            }
            Button("打开教务网页", action: onWebsite).font(.campus(13, .semibold)).tint(theme.iris)
        }
    }

    private func historicalSummary(_ records: [CampusGrades.Record]) -> some View {
        let summary = CampusGrades.summarize(records, factorOverrides: factorOverrides)
        let standard = records.reduce(into: CampusGrades.Summary()) { total, record in
            if let grade = record.officialGPA ?? record.score.map(GpaRules.scoreToGpa5) {
                total.add(credits: record.credits, gradePoint: grade, factor: 1)
            }
        }
        let completed = records.filter { $0.score != nil || $0.officialGPA != nil }
        let failed = completed.filter { ($0.score ?? 100) < 60 || ($0.officialGPA ?? 1) == 0 }
        let earned = completed.reduce(0) { partial, record in
            partial + (((record.score ?? 100) >= 60 && (record.officialGPA ?? 1) > 0) ? record.credits : 0)
        }
        let scored = records.filter { $0.score != nil && $0.credits > 0 }
        let scoredCredits = scored.reduce(0) { $0 + $1.credits }
        let average = scoredCredits > 0 ? scored.reduce(0) { $0 + ($1.score ?? 0) * $1.credits } / scoredCredits : nil
        return GradesHero {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text((term.isEmpty ? "全部学期" : term) + " · 河科大平均学分绩点")
                        .font(.campus(13, .semibold)).foregroundStyle(.white.opacity(0.90))
                    Text(gpaText(summary.gpa)).font(.campus(39, .bold)).monospacedDigit()
                        .accessibilityLabel("河科大平均学分绩点 " + gpaText(summary.gpa))
                }
                Spacer(minLength: 4)
                Button(testing ? "退出试算" : "勾选试算") {
                    testing.toggle()
                    if !testing { excluded = []; factorOverrides = [:] }
                }
                .font(.campus(12, .bold)).padding(8)
                .background(.white.opacity(0.16), in: Capsule())
                .buttonStyle(.plain)
            }
            Text(summary.termSummaries.count > 1 ? "各学期绩点先保留两位小数，再按学期学分加权" : "Σ(学分×绩点×系数) ÷ Σ学分 · 必修 ×1.2 / 选修 ×1.0")
                .font(.campus(12)).foregroundStyle(.white.opacity(0.9))
            HStack(alignment: .top, spacing: 7) {
                gradeMetric("总学分绩点", value: gpaText(summary.credits > 0 ? summary.points : nil, digits: 2))
                gradeMetric("标准 5.0 / 均分", value: gpaText(standard.gpa, digits: 2) + " / " + gpaText(average, digits: 1))
                gradeMetric("已获学分", value: earned.formatted() + " / \(completed.count) 门")
            }
            if !failed.isEmpty {
                Text("当前筛选范围有 \(failed.count) 门未通过课程，未计入已获学分。")
                    .font(.campus(12)).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(9).background(.red.opacity(0.24), in: .rect(cornerRadius: 9))
            }
        }
    }

    private func termChip(_ value: String, _ title: String) -> some View {
        Button { term = value } label: { ChipLabel(title, selected: term == value) }
            .buttonStyle(.plain).accessibilityAddTraits(term == value ? .isSelected : [])
    }

    private func gradeRow(_ record: CampusGrades.Record) -> some View {
        let point = record.officialGPA ?? record.score.map(GpaRules.scoreToGpa5)
        let factor = factorOverrides[record.id] ?? record.factor
        return SurfaceCard(padding: 14) {
            HStack(spacing: 9) {
                if testing {
                    Toggle("计入 \(record.name)", isOn: Binding(
                        get: { !excluded.contains(record.id) },
                        set: { if $0 { excluded.remove(record.id) } else { excluded.insert(record.id) } }
                    ))
                    .toggleStyle(GradeCheckboxStyle())
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text(record.name).font(.campus(15, .bold)).foregroundStyle(theme.ink)
                    Button {
                        factorOverrides[record.id] = factor == 1.2 ? 1 : 1.2
                    } label: {
                        Text("×" + factor.formatted(.number.precision(.fractionLength(1))))
                            .font(.campus(11, .bold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 6).padding(.vertical, 3).background(theme.irisTint, in: Capsule())
                    }
                    .buttonStyle(.plain).disabled(!testing)
                    .accessibilityLabel("切换课程系数")
                    .accessibilityValue(factor.formatted(.number.precision(.fractionLength(1))))
                    Text([record.term, record.category, "\(record.credits.formatted()) 学分",
                          point.map { "学分绩点 " + gpaText($0 * record.credits * factor, digits: 2) }]
                        .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.campus(12)).foregroundStyle(theme.slate)
                }
                Spacer(minLength: 2)
                VStack(alignment: .trailing, spacing: 5) {
                    Text(record.scoreText.isEmpty ? "—" : record.scoreText)
                        .font(.campus(20, .bold))
                        .foregroundStyle((record.score ?? 100) < 60 || (point ?? 1) == 0 ? theme.statusFault : theme.ink)
                    Text("绩点 " + gpaText(point, digits: 2)).font(.campus(12)).foregroundStyle(theme.grey)
                }
            }
        }
    }
}

private struct CampusGradesForecast: View {
    @Environment(\.theme) private var theme
    @Binding var drafts: [Draft]
    @Binding var target: Double
    let historical: CampusGrades.Summary?

    struct Draft: Identifiable, Equatable, Codable {
        let id: String
        var name: String
        var credits: Double
        var score = 85.0
        var elective = false
        var included = true
        var manual = false
        var factor: Double { elective ? 1 : 1.2 }
    }

    static func restoreManual(_ data: Data?) -> [Draft] {
        guard let data else { return [] }
        let decoder = JSONDecoder()
        if let saved = try? decoder.decode([Draft].self, from: data) { return saved.filter(\.manual) }
        guard let legacy = try? decoder.decode([GpaRules.Course].self, from: data) else { return [] }
        return legacy.filter { !GpaRules.defaultCourses.contains($0) }.map {
            Draft(id: UUID().uuidString, name: $0.name, credits: $0.credits, score: $0.score,
                  elective: true, included: false, manual: true)
        }
    }

    static func suggestions(courses: [AcademicCourse], records: [CampusGrades.Record], term: String) -> [Draft] {
        var seen = Set<String>()
        let completed = records.filter { !term.isEmpty && $0.term == term && ($0.score != nil || $0.officialGPA != nil) }
        return courses.compactMap { course in
            let key = course.code.isEmpty ? course.name : course.code
            guard seen.insert(key).inserted,
                  !completed.contains(where: { record in
                      !course.code.isEmpty && !record.code.isEmpty ? record.code == course.code : record.name == course.name
                  }) else { return nil }
            let prior = records.last { $0.code == key || $0.name == course.name }
            return Draft(id: course.id, name: course.name, credits: course.credits ?? prior?.credits ?? 0,
                         elective: CampusGrades.isElective(course.category ?? prior?.category))
        }
    }

    var body: some View {
        let included = drafts.filter { $0.included && $0.credits > 0 && $0.credits.isFinite && (0...100).contains($0.score) }
        let semester = included.reduce(into: CampusGrades.Summary()) { total, course in
            total.add(credits: course.credits, gradePoint: GpaRules.scoreToGpa5(course.score), factor: course.factor)
        }
        var projected = historical
        projected?.addTerm("预计学期", summary: semester)
        let average = semester.credits > 0 ? included.reduce(0) { $0 + $1.score * $1.credits } / semester.credits : nil
        return VStack(alignment: .leading, spacing: 13) {
            GradesHero {
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("本学期预计河科大 GPA").font(.campus(13, .semibold))
                        Text(gpaText(semester.gpa)).font(.campus(37, .bold)).monospacedDigit()
                    }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 6) {
                        Text("推算后累计总 GPA").font(.campus(12))
                        Text(gpaText(projected?.gpa)).font(.campus(26, .bold)).monospacedDigit()
                        if let baseline = historical?.gpa, let total = projected?.gpa, semester.credits > 0 {
                            Text("较当前 " + (total - baseline).formatted(.number.sign(strategy: .always())
                                .precision(.fractionLength(2))))
                                .font(.campus(11))
                        }
                    }
                }
                HStack(alignment: .top, spacing: 7) {
                    gradeMetric("本学期总学分绩点", value: gpaText(semester.gpa == nil ? nil : semester.points, digits: 2))
                    gradeMetric("参与推算学分", value: semester.credits.formatted())
                    gradeMetric("预计加权均分", value: gpaText(average, digits: 1))
                }
            }
            SurfaceCard(padding: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("目标总 GPA 反推").font(.campus(15, .bold)).foregroundStyle(theme.ink)
                        Spacer()
                        numberField("目标 GPA", value: $target)
                    }
                    Text(targetDescription(included)).font(.campus(13)).foregroundStyle(theme.slate)
                }
            }
            HStack {
                Text(drafts.isEmpty ? "同步课表或手动添加课程。" : "可调整学分、分数及必修系数。")
                    .font(.campus(12)).foregroundStyle(theme.grey)
                Spacer()
                Button("+ 手动加课") {
                    drafts.append(Draft(id: UUID().uuidString, name: "", credits: 1, manual: true))
                }
                .buttonStyle(.bordered).font(.campus(12, .bold)).tint(theme.iris)
            }
            LazyVStack(spacing: 10) {
                ForEach($drafts) { $draft in
                    SurfaceCard(padding: 13) {
                        VStack(alignment: .leading, spacing: 11) {
                            HStack {
                                Toggle(draft.name.isEmpty ? "计入手动添加的课程" : "计入 \(draft.name)", isOn: $draft.included)
                                    .toggleStyle(GradeCheckboxStyle())
                                if draft.manual {
                                    TextField("课程名称", text: $draft.name).font(.campus(14, .bold))
                                        .accessibilityLabel("课程名称")
                                } else { Text(draft.name).font(.campus(14, .bold)).foregroundStyle(theme.ink) }
                                Spacer(minLength: 2)
                                Button { draft.elective.toggle() } label: {
                                    ChipLabel(draft.elective ? "选修 ×1.0" : "必修 ×1.2", selected: !draft.elective)
                                }.buttonStyle(.plain)
                            }
                            HStack(spacing: 8) {
                                numberField("学分", value: $draft.credits)
                                numberField("预计分", value: $draft.score)
                                Spacer(minLength: 0)
                                if draft.manual {
                                    Button(role: .destructive) { drafts.removeAll { $0.id == draft.id } } label: {
                                        Image(systemName: "trash")
                                    }
                                    .buttonStyle(.plain).accessibilityLabel("删除手动课程")
                                }
                            }
                            Text("绩点 " + gpaText(GpaRules.scoreToGpa5(draft.score), digits: 2) +
                                 " · 学分绩点 " + gpaText(draft.credits * GpaRules.scoreToGpa5(draft.score) * draft.factor, digits: 2))
                                .font(.campus(12)).foregroundStyle(theme.grey)
                        }
                    }
                }
            }
        }
    }

    private func numberField(_ label: String, value: Binding<Double>) -> some View {
        HStack(spacing: 5) {
            Text(label).font(.campus(12)).foregroundStyle(theme.slate)
            TextField(label, value: value, format: .number.precision(.fractionLength(0...2)))
                .font(.campus(14, .bold)).foregroundStyle(theme.ink)
                #if os(iOS)
                .keyboardType(.decimalPad)
                #endif
                .multilineTextAlignment(.center).frame(maxWidth: 64, minHeight: 33)
                .background(theme.chip, in: .rect(cornerRadius: 8))
        }
    }

    private func targetDescription(_ courses: [Draft]) -> String {
        guard let historical else { return "同步历年成绩后可反推累计 GPA。" }
        guard (0...6).contains(target) && target > 0 else { return "输入大于 0、至多 6.0 的目标 GPA。" }
        guard !courses.isEmpty else { return "填入课程学分并勾选后，即可反推期末所需平均分。" }
        let credits = courses.reduce(0) { $0 + $1.credits }
        let weighted = courses.reduce(0) { $0 + $1.credits * $1.factor }
        let needed = (target * (historical.credits + credits) - historical.weightedTermPoints) / weighted
        if needed <= 0 { return "按当前纳入的学分，历史绩点已经达到目标。" }
        if needed > 5 { return "即使所选课程全部满分，也无法达到该目标。" }
        return "如果所选课程达到相同分数，需约 \(gpaText(max(60, needed * 10 + 50), digits: 1)) 分（平均单科绩点 \(gpaText(needed, digits: 2))）。"
    }
}

private struct GradeCheckboxStyle: ToggleStyle {
    @Environment(\.theme) private var theme

    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            configuration.label
                .labelStyle(.titleOnly)
                .hidden()
                .frame(width: 26, height: 32)
                .overlay {
                    Image(systemName: configuration.isOn ? "checkmark.square.fill" : "square")
                        .font(.system(size: 19)).foregroundStyle(configuration.isOn ? theme.iris : theme.grey)
                        .accessibilityHidden(true)
                }
        }
        .buttonStyle(.plain)
        .accessibilityRepresentation {
            Toggle(isOn: configuration.$isOn) { configuration.label }.toggleStyle(.switch)
        }
        .accessibilityAddTraits(configuration.isOn ? .isSelected : [])
    }
}

private struct GradesHero<Content: View>: View {
    @Environment(\.theme) private var theme
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 13) { content }
            .foregroundStyle(.white)
            .padding(16)
            .background(LinearGradient(colors: [theme.iris, Color(red: 0.42, green: 0.30, blue: 0.87)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing), in: .rect(cornerRadius: 21))
    }
}

private func gradeMetric(_ title: String, value: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
        Text(title).font(.campus(11)).foregroundStyle(.white.opacity(0.85))
        Text(value).font(.campus(14, .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.66)
    }
    .frame(maxWidth: .infinity, minHeight: 49, alignment: .topLeading)
    .padding(8).background(.white.opacity(0.15), in: .rect(cornerRadius: 11))
}

private func gpaText(_ number: Double?, digits: Int = 2) -> String {
    guard let number, number.isFinite else { return "—" }
    return number.formatted(.number.precision(.fractionLength(digits)))
}
