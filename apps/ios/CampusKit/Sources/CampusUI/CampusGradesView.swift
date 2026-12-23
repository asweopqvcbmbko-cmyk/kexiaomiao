import CampusCore
import CampusDesign
import SwiftUI

struct CampusGradesContent: View {
    @Environment(\.theme) private var theme
    @ObservedObject var controller: AcademicController
    let onLogin: () -> Void
    let onWebsite: () -> Void
    @State private var term = ""
    @State private var fetching = false
    @State private var problem: CampusPortalError?
    @State private var showForecast = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let problem { NoticeBanner(problem.localizedDescription) }
            HStack {
                if controller.connected || controller.canSync {
                    Button(fetching ? "正在读取…" : "同步教务成绩") { Task { await load() } }
                        .disabled(fetching)
                }
                if !controller.canSync || problem == .signIn { Button("登录教务", action: onLogin) }
                Button("打开教务网页", action: onWebsite)
            }
            .buttonStyle(.bordered)
            if let all = controller.grades {
                let terms = Set(all.map(\.term)).filter { !$0.isEmpty }.sorted(by: >)
                let records = all.filter { term.isEmpty || $0.term == term }
                let summary = CampusGrades.summarize(records)
                SurfaceCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Picker("成绩学期", selection: $term) {
                            Text("全部学期").tag("")
                            ForEach(terms, id: \.self) { Text($0).tag($0) }
                        }
                        Text(summary.gpa.map { $0.formatted(.number.precision(.fractionLength(3))) } ?? "—")
                            .font(.campus(42, .bold)).foregroundStyle(theme.iris)
                        Text("学分加权绩点 · \(summary.credits.formatted()) 学分")
                            .foregroundStyle(theme.grey)
                        Text("必修 ×1.2 · 选修及公选 ×1.0").font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                if records.isEmpty { EmptyCard(title: "暂无成绩", icon: .cap) }
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(records) { record in
                        SurfaceCard(padding: 14) {
                            HStack {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(record.name).font(.campus(15, .semibold))
                                    Text([record.term, record.category, "\(record.credits.formatted()) 学分"]
                                        .filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.campus(12)).foregroundStyle(theme.grey)
                                }
                                Spacer()
                                Text(record.scoreText.isEmpty ? "—" : record.scoreText)
                                    .font(.campus(17, .bold)).foregroundStyle(theme.iris)
                            }
                        }
                    }
                }
            } else if !fetching {
                EmptyCard(title: "尚未同步教务成绩", sub: "登录后可查看学校公布的成绩。", icon: .cap)
            }
            Button("本学期期末推算") { showForecast = true }
                .buttonStyle(.borderedProminent)
        }
        .task(id: controller.connected) {
            if controller.connected && controller.grades == nil { await load() }
        }
        .sheet(isPresented: $showForecast) {
            CampusGradesForecast(courses: controller.courses ?? [], records: controller.grades ?? [], term: controller.term)
        }
    }

    private func load() async {
        guard !fetching else { return }
        fetching = true
        defer { fetching = false }
        do {
            try await controller.refreshGrades()
            problem = nil
        } catch is CancellationError {
        } catch {
            problem = error as? CampusPortalError ?? .unexpected
        }
    }
}

private struct CampusGradesForecast: View {
    private struct Draft: Identifiable {
        let id: String
        let name: String
        var credits: Double = 0
        var score: Double = 85
        var elective = false
        var included = true
        var factor: Double { elective ? 1 : 1.2 }
    }
    @Environment(\.dismiss) private var dismiss
    @State private var drafts: [Draft]
    @State private var target = 4.0
    private let historical: CampusGrades.Summary

    init(courses: [AcademicCourse], records: [CampusGrades.Record], term: String) {
        historical = CampusGrades.summarize(records)
        var seen = Set<String>()
        let completed = records.filter { !term.isEmpty && $0.term == term && ($0.score != nil || $0.officialGPA != nil) }
        _drafts = State(initialValue: courses.compactMap { course in
            let key = course.code.isEmpty ? course.name : course.code
            guard seen.insert(key).inserted,
                  !completed.contains(where: { $0.code == key || $0.name == course.name }) else { return nil }
            let prior = records.last { $0.code == key || $0.name == course.name }
            return Draft(id: course.id, name: course.name, credits: course.credits ?? prior?.credits ?? 0,
                         elective: CampusGrades.isElective(course.category ?? prior?.category))
        })
    }

    var body: some View {
        let included = drafts.filter { $0.included && $0.credits > 0 && $0.credits.isFinite && (0...100).contains($0.score) }
        let projected = included.reduce(into: historical) { total, course in
            total.add(credits: course.credits, gradePoint: GpaRules.scoreToGpa5(course.score), factor: course.factor)
        }
        NavigationStack {
            Form {
                Section("累计绩点推算") {
                    LabeledContent("预计累计 GPA", value: projected.gpa?.formatted(.number.precision(.fractionLength(3))) ?? "—")
                    TextField("目标总 GPA", value: $target, format: .number)
                    if !included.isEmpty && (0...6).contains(target) {
                        Text(targetDescription(included))
                    }
                    Text("填入课程学分和预计分。试算只在本机进行。").font(.footnote)
                }
                if drafts.isEmpty { Text("同步教务课表后可带入待试算课程。") }
                ForEach($drafts) { $course in
                    Section(course.name) {
                        Toggle("纳入试算", isOn: $course.included)
                        TextField("学分", value: $course.credits, format: .number)
                        TextField("预计分数（0–100）", value: $course.score, format: .number)
                        Toggle("选修或公选", isOn: $course.elective)
                    }
                }
            }
            .navigationTitle("本学期期末推算")
            .toolbar { Button("完成") { dismiss() } }
        }
    }

    private func targetDescription(_ courses: [Draft]) -> String {
        let credits = courses.reduce(0) { $0 + $1.credits }
        let weighted = courses.reduce(0) { $0 + $1.credits * $1.factor }
        let needed = (target * (historical.credits + credits) - historical.points) / weighted
        if needed <= 0 { return "已满足目标累计 GPA。" }
        if needed > 5 { return "即使所选课程全部满分，也无法达到该目标。" }
        return "所选课程若取相同分数，目标为 \(max(60, Int(ceil(needed * 10 + 50)))) 分。"
    }
}
