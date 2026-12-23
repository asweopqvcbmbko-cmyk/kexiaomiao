import CampusCore
import CampusDesign
import SwiftUI

struct CampusFitnessView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var group = CampusFitness.Group.maleJunior
    @State private var inputs: [CampusFitness.Metric: String] = [:]
    @State private var runs = ""
    @State private var freshman = false
    @State private var yearly = Array(repeating: "", count: 4)
    @State private var portal: CampusPortalDestination?
    @State private var fetched: [ScoreRow]?
    @State private var fetching = false
    @State private var message: String?
    @State private var tab = Page.scores

    private enum Page: String, CaseIterable { case scores = "官方成绩", calculator = "测算", guide = "年度安排" }
    private static let website = URL(string: "https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/Index")!
    private static let query = URL(string: "https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/QueryScore")!

    var body: some View {
        NavigationStack {
            Form {
                Picker("体质测试", selection: $tab) {
                    ForEach(Page.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                switch tab {
                case .scores: scores
                case .calculator: calculator
                case .guide:
                    Section("年度体测安排") {
                        LabeledContent("第一年度", value: "大一上 · 室内外")
                        LabeledContent("第二年度", value: "大一下 · 大二上")
                        LabeledContent("第三年度", value: "大二下 · 室内外")
                        LabeledContent("第四年度", value: "大三下室内 · 大四上室外")
                        Text("具体安排以学校当年发布的通知为准。").font(.footnote)
                    }
                }
            }
            .navigationTitle("体质测试")
            .toolbar { Button("完成") { dismiss() } }
        }
        .sheet(item: $portal, onDismiss: { Task { await load() } }) { destination in
            CampusPortalSheet(destination: destination)
        }
    }

    private var scores: some View {
        Section("河科大体测网") {
            Button("打开官方体测网") {
                portal = CampusPortalDestination(portal: .education, url: Self.website, title: "河科大体测网")
            }
            Button(fetching ? "正在同步…" : "读取官方成绩") { Task { await load() } }
                .disabled(fetching)
            if let message { Text(message).font(.footnote) }
            if let fetched {
                ForEach(fetched) { row in
                    LabeledContent(row.label, value: row.value)
                }
            }
        }
    }

    private var calculator: some View {
        let values = inputs.compactMapValues { Double($0.trimmingCharacters(in: .whitespacesAndNewlines)) }
        var measurements = values
        measurements[.endurance] = CampusFitness.enduranceSeconds(inputs[.endurance, default: ""])
        let estimate = CampusFitness.estimate(measurements, group: group, runs: Int(runs) ?? 0, freshman: freshman)
        return Group {
            Section("国家学生体质健康标准（2014）") {
                Picker("年级与性别组", selection: $group) {
                    ForEach(CampusFitness.Group.allCases) { Text($0.title).tag($0) }
                }
                ForEach(CampusFitness.Metric.allCases) { metric in
                    TextField(metric.title(group: group), text: Binding(
                        get: { inputs[metric, default: ""] }, set: { inputs[metric] = $0 }))
                    if let score = estimate.scores[metric] {
                        Text("\(metric == .height ? "BMI" : metric.title(group: group)) · \(score.formatted()) 分")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                LabeledContent("标准分与附加分", value: estimate.scores.isEmpty ? "待填写" :
                               "\(estimate.standard.formatted()) + \(estimate.extra)")
            }
            Section("校园跑加分") {
                Toggle("大一按学期累计", isOn: $freshman)
                TextField("有效跑步次数", text: $runs)
                LabeledContent("校园跑加分", value: "+\(estimate.campus)")
                if estimate.scores.count == 7 {
                    LabeledContent("预计总分", value: estimate.total.formatted())
                }
            }
            Section("毕业体测总分测算") {
                ForEach(0..<4) { index in TextField("第 \(index + 1) 年度成绩", text: $yearly[index]) }
                if let total = graduationTotal {
                    LabeledContent("预计毕业体测总分", value: total.formatted())
                }
                Text("前三年度平均分与第四年度成绩各占一半。").font(.footnote)
            }
        }
    }

    private var graduationTotal: Double? {
        let earlier = yearly.prefix(3).compactMap { Double($0) }.filter { (0...125).contains($0) }
        guard !earlier.isEmpty, let last = Double(yearly[3]), (0...125).contains(last) else { return nil }
        return (earlier.reduce(0, +) / Double(earlier.count) + last) / 2
    }

    private struct ScorePage: Decodable {
        let login: Bool
        let records: [ScoreRow]
    }

    private struct ScoreRow: Decodable, Identifiable {
        let id: String
        let label: String
        let value: String
    }

    private func load() async {
        guard !fetching else { return }
        fetching = true
        defer { fetching = false }
        message = nil
        do {
            let reader = CampusPortalReader(portal: .education)
            var lastProblem = CampusPortalError.unexpected
            for url in [Self.query, Self.website] {
                do {
                    try await reader.load(url)
                    for attempt in 0..<3 {
                        let page = try await reader.decode(ScorePage.self, from: Self.scoreScript)
                        try Task.checkCancellation()
                        if page.login { throw CampusPortalError.signIn }
                        if !page.records.isEmpty {
                            fetched = page.records
                            return
                        }
                        if attempt < 2 { try await Task.sleep(for: .milliseconds(500)) }
                    }
                } catch let issue as CampusPortalError {
                    lastProblem = issue
                    if issue == .signIn { break }
                }
            }
            throw lastProblem
        } catch {
            if !Task.isCancelled {
                message = (error as? CampusPortalError)?.localizedDescription ?? CampusPortalError.network.localizedDescription
            }
        }
    }
    private static let scoreScript = #"""
    (() => {
        const text = document.body?.innerText || '';
        const records = [];
        const metrics = /^(?:学年总分|体测总分|综合成绩|总分|总成绩|标准分|附加分|等级|肺活量|50米跑?|立定跳远|坐位体前屈|引体向上|(?:1分钟)?仰卧起坐|800米跑?|1000米跑?|身高|体重|BMI|体重指数)(?:成绩|得分)?$/i;
        const clean = (name) => name.replace(/\s/g, '').replace(/[(（][^）)]*[）)]$/, '').replace(/[:：]$/, '');
        const isScore = (value) => /^(?:-?\d+(?:[.:′']\d+)?\s*(?:分|次|秒|cm|kg|mL)?|优秀|良好|及格|不及格)$/i.test(value);
        const add = (label, value, year = '') => {
            if (metrics.test(clean(label)) && isScore(value)) {
                records.push({id: String(records.length), label: year ? year + ' · ' + label : label, value});
            }
        };
        for (const table of document.querySelectorAll('table')) {
            const [headers, ...rows] = Array.from(table.rows, row => Array.from(row.cells, cell => (cell.innerText || '').trim()));
            if (!headers) continue;
            const year = headers.findIndex(h => /学年|年度|学期|年级/.test(h));
            const item = headers.findIndex(h => /项目|测试项|指标/.test(h));
            const raw = headers.findIndex(h => /成绩|实测|原始|数值/.test(h));
            const grade = headers.findIndex(h => /得分|分数/.test(h));
            if (year >= 0 && headers.some(h => metrics.test(clean(h)))) {
                for (const row of rows) {
                    if (!row[year] || !/20\d\d|大[一二三四]|第[一二三四]/.test(row[year])) continue;
                    headers.forEach((header, i) => { if (i !== year) add(header, row[i] || '', row[year]); });
                }
            } else if (item >= 0 && (raw >= 0 || grade >= 0)) {
                for (const row of rows) {
                    if (!row[item]) continue;
                    add(row[item], row[raw] || row[grade] || '');
                    if (row[grade] && row[raw] && row[raw] !== row[grade]) add(row[item] + '得分', row[grade]);
                }
            } else {
                for (const row of [headers, ...rows]) {
                    for (let i = 0; i + 1 < row.length; i++) add(row[i], row[i + 1]);
                }
            }
        }
        if (!records.length) {
            const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            lines.forEach((line, i) => {
                const pair = line.match(/^(.+?)[：:]\s*(.+)$/);
                if (pair) add(pair[1], pair[2]);
                else add(line, lines[i + 1] || '');
            });
        }
        return JSON.stringify({login: !!document.querySelector('input[type=password]') ||
            /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text), records});
    })()
    """#

}
