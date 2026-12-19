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
    @State private var selection = "kexiaomiao"
    @State private var manifest: Manifest?
    @State private var loading = false
    @State private var message: String?

    private struct Author {
        let id: String
        let tab: String
        let name: String
        let module: String
        let note: String
        let asset: String
    }

    private struct Manifest: Codable {
        struct Entry: Codable {
            let name: String?
            let amount: Double?
            let date: String?
            let note: String?
            let hidden: Bool?

            enum CodingKeys: String, CodingKey { case name, amount, date, note, hidden }

            init(from decoder: Decoder) throws {
                let values = try decoder.container(keyedBy: CodingKeys.self)
                name = try? values.decode(String.self, forKey: .name).trimmingCharacters(in: .whitespacesAndNewlines)
                amount = (try? values.decode(Double.self, forKey: .amount)) ??
                    (try? values.decode(String.self, forKey: .amount)).flatMap(Double.init)
                date = try? values.decode(String.self, forKey: .date)
                note = try? values.decode(String.self, forKey: .note)
                hidden = try? values.decode(Bool.self, forKey: .hidden)
            }
        }

        let published: Bool?
        let title: String?
        let subtitle: String?
        let entries: [Entry]

        var list: [Entry] {
            entries.enumerated().filter {
                $0.element.hidden != true && $0.element.name?.isEmpty == false &&
                ($0.element.amount ?? 0) > 0 && $0.element.amount?.isFinite == true
            }.sorted {
                let a = $0.element.amount ?? 0
                let b = $1.element.amount ?? 0
                return a == b ? $0.offset < $1.offset : a > b
            }.map(\.element)
        }
    }

    private static let authors = [
        Author(id: "kexiaomiao", tab: "科小喵", name: "科小喵开发者", module: "科小喵主应用",
               note: "赞赏用于测试设备、应用维护和校园功能适配。支持完全自愿。", asset: "reward-qr"),
        Author(id: "hekehui", tab: "河科汇", name: "砚渡古今", module: "河科汇资料库",
               note: "河科汇资料库、在线文档预览、绩点计算器与西苑校区 3D 建模由砚渡古今整理与维护。", asset: "reward-qr-hekehui"),
        Author(id: "charge", tab: "充电桩", name: "谴责", module: "校园充电桩服务",
               note: "校园充电桩实时空闲查询、自建聚合后端、空口提醒和充电灵动岛由谴责维护。赞赏可用于服务器续费。",
               asset: "reward-qr-charge")
    ]
    private static let cacheKey = "campus.community.sponsors.v0.3.9"
    private static let source = URL(string: "https://raw.githubusercontent.com/asweopqvcbmbko-cmyk/kexiaomiao/v0.3.9/sponsors.json")!
    private static let bundledManifest = Bundle.module.url(forResource: "sponsors-v0.3.9", withExtension: "json", subdirectory: "SupportImages")
        .flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode(Manifest.self, from: $0) }

    var chargingOnly = false
    private var author: Author { Self.authors.first { $0.id == selection } ?? Self.authors[0] }

    @ViewBuilder var body: some View {
        if chargingOnly {
            let contributor = Self.authors[2]
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .center, spacing: 8) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(contributor.name).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                        Text("自建充电后端、楼栋插口实时数据与灵动岛")
                            .font(.campus(13)).foregroundStyle(theme.grey)
                    }
                    Spacer(minLength: 0)
                    Link("@QianZe0628", destination: URL(string: "https://github.com/QianZe0628")!)
                        .font(.campus(12)).foregroundStyle(theme.grey)
                        .padding(.horizontal, 9).padding(.vertical, 5).background(theme.card, in: Capsule())
                }
                .padding(13)
                .background(theme.ground, in: RoundedRectangle(cornerRadius: 16))
                Text(contributor.note).font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(5)
                CommunityQRCode(asset: contributor.asset, name: "谴责的微信赞赏码", saveTitle: "保存赞赏码到相册",
                                fullWidth: true, insetButton: false)
                Text("保存后可用微信「扫一扫」从相册识别。赞赏完全自愿。")
                    .font(.campus(12)).foregroundStyle(theme.grey)
                    .multilineTextAlignment(.center).frame(maxWidth: .infinity)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            CampusSegmented(options: Self.authors.map { ($0.id, $0.tab) }, selection: $selection, compact: false, liquid: true)
                .accessibilityElement(children: .contain)
                .accessibilityLabel("选择支持的作者")
            CommunityCard(title: selection == "kexiaomiao" ? "感谢支持" : author.module + " · " + author.name) {
                Text(author.note).font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(5)
            }
            CommunityQRCode(asset: author.asset, name: author.name + "的微信赞赏码", saveTitle: "保存赞赏码到相册",
                            fullWidth: true, insetButton: true)
                .background(theme.card, in: RoundedRectangle(cornerRadius: Radius.card))
                .clipShape(RoundedRectangle(cornerRadius: Radius.card))
                .shadowSpec(Shadows.card(theme))
                .id(author.id)
            CommunityCard(title: "使用方式") {
                Text("保存微信赞赏码后，打开微信「扫一扫」从相册识别。")
                    .font(.campus(13)).foregroundStyle(theme.grey)
            }
            if selection == "kexiaomiao", (manifest ?? Self.bundledManifest)?.published == true {
                supporterCard
            }
        }
    }

    private var supporterCard: some View {
        let displayed = manifest ?? Self.bundledManifest
        let list = displayed?.list ?? []
        return CommunityCard(title: displayed?.title ?? "支持者名单") {
            HStack {
                Text(displayed?.subtitle ?? "感谢对科小喵的支持。")
                    .font(.campus(13)).foregroundStyle(theme.grey)
                Spacer()
                HeaderIconButton(icon: .refresh, label: "刷新支持者名单", spinning: loading) {
                    Task { await load() }
                }
                .disabled(loading)
            }
            if let message { Text(message).font(.campus(12)).foregroundStyle(theme.grey) }
            if list.count >= 3 {
                HStack(alignment: .bottom, spacing: 7) {
                    ForEach([1, 0, 2], id: \.self) { rank in
                        let entry = list[rank]
                        VStack(spacing: 5) {
                            Text(["🥇", "🥈", "🥉"][rank]).accessibilityLabel("第 \(rank + 1) 名")
                            Text(entry.name ?? "").font(.campus(13, .bold)).lineLimit(1)
                            Text(entry.amount ?? 0, format: .currency(code: "CNY"))
                                .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                        }
                        .padding(.vertical, rank == 0 ? 16 : 10)
                        .frame(maxWidth: .infinity)
                        .background(theme.irisTint, in: RoundedRectangle(cornerRadius: 12))
                    }
                }
            }
            HStack {
                Text("昵称")
                Spacer()
                Text("赞赏金额")
            }
            .font(.campus(12, .semibold)).foregroundStyle(theme.grey)
            ForEach(Array(list.dropFirst(list.count >= 3 ? 3 : 0).enumerated()), id: \.offset) { _, entry in
                Divider()
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(entry.name ?? "").font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                        let detail = [entry.note, entry.date].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                        if !detail.isEmpty { Text(detail).font(.campus(12)).foregroundStyle(theme.grey) }
                    }
                    Spacer()
                    if let amount = entry.amount {
                        Text(amount, format: .currency(code: "CNY")).font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                    }
                }
            }
        }
    }

    private func load() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        if manifest == nil, let cached = UserDefaults.standard.data(forKey: Self.cacheKey) {
            manifest = try? JSONDecoder().decode(Manifest.self, from: cached)
        }
        do {
            let source = Self.source.appending(queryItems: [
                URLQueryItem(name: "t", value: String(Int(Date().timeIntervalSince1970)))
            ])
            let request = URLRequest(url: source, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            let decoded = try JSONDecoder().decode(Manifest.self, from: data)
            try Task.checkCancellation()
            manifest = decoded
            message = nil
            UserDefaults.standard.set(data, forKey: Self.cacheKey)
        } catch {
            if !Task.isCancelled { message = "同步失败，显示已保存的稳定版名单。" }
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
