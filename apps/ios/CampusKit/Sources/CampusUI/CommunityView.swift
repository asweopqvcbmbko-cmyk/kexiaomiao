import SwiftUI
import CampusDesign
import CampusCore
#if os(iOS)
import UIKit
import Photos
#elseif canImport(AppKit)
import AppKit
#endif

struct CommunityFeedbackView: View {
    @Environment(\.theme) private var theme
    @Environment(\.academicController) private var academic
    @Environment(\.openURL) private var openURL
    @ObservedObject var controller: ChargeController
    @ObservedObject private var diagnostics = CampusDiagnostics.shared
    @State private var confirmClear = false
    let studyConnected: Bool
    var onCopy: (String) -> Void

    private static let groupNumber = "1091433495"

    private func report(limit: Int) -> String {
        let state = controller.state
        let summary = [
            "科小喵 iOS 脱敏诊断",
            "应用版本 \(CampusReleaseController.installedVersion) · 移植基线 v\(CampusReleaseManifest.portBaseline)",
            "系统 \(ProcessInfo.processInfo.operatingSystemVersionString)",
            "教务会话 \(academic?.connected == true ? "已连接" : "未连接")",
            "学习通会话 \(studyConnected ? "已连接" : "未连接")",
            "充电数据 \(state.hasValue ? (state.stale ? "缓存" : "已同步") : "未同步")",
            "充电站点数 \(state.value?.count ?? 0) · 演示 \(controller.demoFixtures ? "开" : "关")"
        ]
        let events = diagnostics.reportLines(limit: limit)
        return (summary + (events.isEmpty ? [] : ["", "最近 \(events.count) 条记录"] + events)).joined(separator: "\n")
    }

    var body: some View {
        CommunityCard(title: "问题诊断与 Bug 反馈") {
            Text("本机已记录 \(diagnostics.entries.count) 条诊断。报告包含版本、连接状态和同步结果。")
                .font(.campus(13)).foregroundStyle(theme.slate)
            Button("一键复制脱敏诊断报告") {
                copy(report(limit: 80))
                onCopy("已复制脱敏诊断报告")
            }
            .buttonStyle(.borderedProminent)
            Button("去 GitHub 提交 Issue") {
                var components = URLComponents(string: "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/issues/new")
                components?.queryItems = [
                    URLQueryItem(name: "title", value: "iOS 使用反馈"),
                    URLQueryItem(name: "body", value: "### 问题描述\n\n\n### 脱敏诊断\n\n```\n\(report(limit: 8))\n```")
                ]
                if let url = components?.url { openURL(url) }
            }
            .buttonStyle(.bordered)
            ShareLink(item: report(limit: 80)) { Text("分享脱敏诊断报告") }
                .buttonStyle(.bordered)
            DisclosureGroup("查看脱敏报告 / 清空日志") {
                Text(report(limit: 80)).font(.system(size: 12, design: .monospaced))
                    .textSelection(.enabled).foregroundStyle(theme.slate)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 8)
                if !diagnostics.entries.isEmpty {
                    Button("清空本地日志", role: .destructive) { confirmClear = true }
                        .padding(.top, 8)
                }
            }
            .font(.campus(13))
            .confirmationDialog("清空本地诊断日志？", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("清空", role: .destructive) {
                    diagnostics.clear()
                    onCopy("已清空本地诊断日志")
                }
            }
        }
        CommunityCard(title: "科小喵校园助手交流群") {
            Text("在 QQ 搜索群号，或用 QQ 扫描群二维码加入。")
                .font(.campus(13)).foregroundStyle(theme.slate)
            CommunityQRCode(asset: "qq-group-qr", name: "QQ 交流群二维码", saveTitle: "保存群二维码到相册")
            Button("复制 QQ 群号 \(Self.groupNumber)") {
                copy(Self.groupNumber)
                onCopy("已复制群号 \(Self.groupNumber)")
            }
            .buttonStyle(.borderedProminent)
        }
    }

    private func copy(_ value: String) {
        Haptics.light()
        #if os(iOS)
        UIPasteboard.general.string = value
        #elseif canImport(AppKit)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(value, forType: .string)
        #endif
    }
}

struct CommunitySupportView: View {
    @Environment(\.theme) private var theme
    @State private var selection: Author
    @State private var roster: [Supporter]?
    @State private var revision = 0
    @State private var loading = true
    @State private var failed = false
    @State private var showCode = false
    private let onlyAuthor: Author?

    enum Author: String, CaseIterable {
        case shiyun, weiming, qianze

        var name: String {
            switch self {
            case .shiyun: "诗云"
            case .weiming: "未名"
            case .qianze: "谴责"
            }
        }

        var module: String {
            switch self {
            case .shiyun: "科小喵主应用"
            case .weiming: "河科汇资料库"
            case .qianze: "校园充电桩服务"
            }
        }

        var note: String {
            switch self {
            case .shiyun: "科小喵由诗云发起并维护。赞赏用于测试设备、日常维护与后续校园适配。"
            case .weiming: "河科汇资料库、在线文档预览、绩点计算器与西苑校区 3D 建模由未名整理与维护。"
            case .qianze: "校园充电桩实时空闲查询、自建聚合后端、空口提醒与充电灵动岛由谴责独立维护并承担服务器开销。感谢支持服务器续费。"
            }
        }

        var image: String {
            switch self {
            case .shiyun: "reward-qr"
            case .weiming: "reward-qr-hekehui"
            case .qianze: "reward-qr-charge"
            }
        }

        var cacheKey: String { "campus.community.sponsors." + rawValue }
    }

    private struct Supporter: Decodable {
        let displayName: String
        let amountText: String
        let paidAt: String?
        let note: String?

        var amount: Double? { Double(amountText).flatMap { $0.isFinite && $0 > 0 ? $0 : nil } }
        var amountLabel: String { amount?.formatted(.currency(code: "CNY").locale(Locale(identifier: "zh_CN"))) ?? "" }
    }

    private struct Roster: Decodable {
        let recipient: String
        let entries: [Supporter]
    }

    init(onlyAuthor: Author? = nil) {
        self.onlyAuthor = onlyAuthor
        _selection = State(initialValue: onlyAuthor ?? .shiyun)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if onlyAuthor == nil {
                CampusSegmented(options: Author.allCases.map { ($0, $0.name) }, selection: $selection,
                                compact: false, liquid: true)
                supportCode(for: selection)
            }
            supporterCard
            if onlyAuthor != nil {
                CampusGlassAction("查看赞赏码") { showCode = true }
                    .frame(maxWidth: .infinity)
            }
        }
        .onChange(of: selection) { _, author in
            roster = cachedRoster(author)
            loading = true
            failed = false
        }
        .task(id: [selection.rawValue, String(revision)]) { await load(selection) }
        .sheet(isPresented: $showCode) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) { supportCode(for: selection) }
                    .padding(.horizontal, 16).padding(.bottom, 24)
            }
            .campusPinnedHeader {
                CampusHeader(title: selection.name + "的赞赏码", onBack: { showCode = false })
            }
            .background(theme.ground.ignoresSafeArea())
        }
    }

    @ViewBuilder private func supportCode(for author: Author) -> some View {
        CommunityCard(title: author.module + " · " + author.name) {
            Text(author.note).font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(5)
        }
        CommunityQRCode(asset: author.image, name: author.name + "的微信赞赏码", saveTitle: "保存赞赏码到相册",
                        fullWidth: true, insetButton: true)
            .background(theme.card, in: RoundedRectangle(cornerRadius: Radius.card))
            .clipShape(RoundedRectangle(cornerRadius: Radius.card))
            .shadowSpec(Shadows.card(theme))
            .id(author)
        CommunityCard(title: "使用方式") {
            Text("保存赞赏码到相册后，打开微信「扫一扫」并从相册选取。")
                .font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(4)
        }
    }

    private var supporterCard: some View {
        let list = roster ?? []
        return SurfaceCard(padding: 18) {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("感谢你的投喂喵～").font(.campus(20, .bold)).foregroundStyle(theme.ink)
                        Text("未来也会持续更新优化！").font(.campus(14)).foregroundStyle(theme.grey)
                    }
                    Spacer()
                    HeaderIconButton(icon: .refresh, label: "刷新赞赏名单", spinning: loading) { revision += 1 }
                        .disabled(loading)
                }
                if failed {
                    Text(roster == nil ? "暂时无法读取赞赏名单，请重试。" : "刷新失败，显示上次同步的名单。")
                        .font(.campus(12)).foregroundStyle(theme.grey)
                }
                if list.count >= 3 {
                    HStack(alignment: .bottom, spacing: 8) {
                        ForEach([1, 0, 2], id: \.self) { podium(list[$0], index: $0) }
                    }
                    .padding(.vertical, 8)
                }
                let rows = list.dropFirst(list.count >= 3 ? 3 : 0)
                if !rows.isEmpty {
                    HStack {
                        Text("昵称")
                        Spacer()
                        Text("赞赏金额")
                    }
                    .font(.campus(13)).foregroundStyle(theme.grey)
                    ForEach(Array(rows.enumerated()), id: \.offset) { _, entry in
                        Divider()
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(entry.displayName).font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                                if let note = entry.note, !note.isEmpty {
                                    Text("“" + note + "”").font(.campus(13)).foregroundStyle(theme.slate)
                                }
                                if let date = entry.paidAt, !date.isEmpty {
                                    Text(date).font(.campus(12)).foregroundStyle(theme.grey)
                                }
                            }
                            Spacer()
                            Text(entry.amountLabel).font(.campus(15, .bold)).foregroundStyle(theme.iris)
                        }
                    }
                } else if list.isEmpty && (!failed || roster != nil) {
                    Text(loading ? "正在读取赞赏名单…" : "暂无已公示的赞赏记录")
                        .font(.campus(13)).foregroundStyle(theme.grey)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func podium(_ entry: Supporter, index: Int) -> some View {
        let colors: [Color] = [Color(red: 0.64, green: 0.45, blue: 0.13),
                               Color(red: 0.35, green: 0.43, blue: 0.55),
                               Color(red: 0.56, green: 0.31, blue: 0.18)]
        let tint = colors[index]
        return VStack(spacing: 6) {
            Text(["🥇", "🥈", "🥉"][index]).font(.system(size: 28)).accessibilityHidden(true)
            Text(entry.displayName).font(.campus(14, .bold)).foregroundStyle(theme.ink).lineLimit(2)
            Text(entry.amountLabel).font(.campus(13)).foregroundStyle(theme.grey)
            if let note = entry.note, !note.isEmpty {
                Text("“" + note + "”").font(.campus(11)).foregroundStyle(theme.grey).lineLimit(2)
            }
            Text(String(index + 1)).font(.campus(20, .bold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: [88, 66, 53][index])
                .background(LinearGradient(colors: [tint, tint.opacity(0.72)],
                                           startPoint: .top, endPoint: .bottom), in: .rect(cornerRadius: 12))
                .accessibilityLabel("第 \(index + 1) 名")
        }
        .frame(maxWidth: .infinity)
        .multilineTextAlignment(.center)
        .accessibilityElement(children: .combine)
    }

    private func decode(_ data: Data, for author: Author) throws -> [Supporter] {
        let response = try JSONDecoder().decode(Roster.self, from: data)
        guard response.recipient == author.rawValue,
              response.entries.allSatisfy({ !$0.displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
                  $0.amountText.range(of: #"^\d+\.\d{2}$"#, options: .regularExpression) != nil && $0.amount != nil })
        else { throw URLError(.cannotParseResponse) }
        return response.entries
    }

    private func cachedRoster(_ author: Author) -> [Supporter]? {
        guard let data = UserDefaults.standard.data(forKey: author.cacheKey) else { return nil }
        return try? decode(data, for: author)
    }

    private func load(_ author: Author) async {
        loading = true
        failed = false
        roster = cachedRoster(author)
        defer { if !Task.isCancelled && selection == author { loading = false } }
        do {
            let url = URL(string: "https://charge.qianze.top/api/public/sponsors")!
                .appending(queryItems: [URLQueryItem(name: "recipient", value: author.rawValue)])
            let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            let list = try decode(data, for: author)
            try Task.checkCancellation()
            guard selection == author else { return }
            UserDefaults.standard.set(data, forKey: author.cacheKey)
            roster = list
        } catch {
            if !Task.isCancelled && selection == author { failed = true }
        }
    }
}

private struct CommunityCard<Content: View>: View {
    @Environment(\.theme) private var theme
    let title: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        SurfaceCard(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                Text(title).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                content()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .tint(theme.iris)
    }
}

private struct CommunityQRCode: View {
    @Environment(\.theme) private var theme
    @State private var status: String?
    @State private var saving = false
    let asset: String
    let name: String
    let saveTitle: String
    var fullWidth = false
    var insetButton = false

    var body: some View {
        VStack(spacing: 0) {
            content
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder private var content: some View {
        if let url = Bundle.module.url(forResource: asset, withExtension: "jpg", subdirectory: "SupportImages") {
            #if os(iOS)
            if let image = UIImage(contentsOfFile: url.path) {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(maxWidth: fullWidth ? .infinity : 244).frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: insetButton ? 0 : Radius.tile))
                    .accessibilityLabel(name)
                CampusGlassAction(saving ? "正在保存…" : saveTitle, icon: .download, prominent: true, fullWidth: fullWidth) {
                    saving = true
                    Task { await save(url) }
                }
                .padding(.horizontal, insetButton ? 16 : 0)
                .padding(.vertical, fullWidth ? 12 : 0)
                .disabled(saving)
            }
            #elseif canImport(AppKit)
            if let image = NSImage(contentsOf: url) {
                Image(nsImage: image).resizable().scaledToFit()
                    .frame(maxWidth: fullWidth ? .infinity : 244).frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: insetButton ? 0 : Radius.tile))
                    .accessibilityLabel(name)
            }
            #endif
            if let status { Text(status).font(.campus(12)).foregroundStyle(theme.slate) }
        }
    }

    #if os(iOS)
    private func save(_ url: URL) async {
        defer { saving = false }
        let authorization = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard authorization == .authorized || authorization == .limited else {
            status = "请在系统设置中允许科小喵添加照片。"
            return
        }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url)
            }
            status = "已保存到系统相册。"
        } catch {
            status = "暂时无法保存，请重试。"
        }
    }
    #endif
}
