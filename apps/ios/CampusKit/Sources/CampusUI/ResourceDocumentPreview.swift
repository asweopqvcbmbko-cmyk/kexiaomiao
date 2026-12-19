import SwiftUI
import CampusDesign
import CampusCore
#if os(iOS)
import QuickLook
#elseif os(macOS)
import AppKit
#endif

struct ResourceDocumentPreview: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    let resource: HekehuiCatalog.ResourceItem
    @ObservedObject var catalog: CatalogController
    @State private var localURL: URL?
    @State private var error: String?
    @State private var retry = 0

    private var remoteURL: URL? {
        guard let value = resource.r2Url, let url = URL(string: value),
              HekehuiCatalog.isAllowedDocumentURL(url) else { return nil }
        return url
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 8) {
                Text(resource.title).font(.campus(19, .bold)).foregroundStyle(theme.ink)
                Text([resource.discipline, resource.course, resource.fileType?.uppercased(),
                      HekehuiCatalog.formatBytes(resource.fileSizeBytes)].compactMap { $0 }.joined(separator: " · "))
                    .font(.campus(12)).foregroundStyle(theme.grey)
                if let localURL {
                    #if os(iOS)
                    DocumentQuickLook(url: localURL)
                        .accessibilityIdentifier("resource-document")
                    #else
                    Button("打开资料") { NSWorkspace.shared.open(localURL) }
                    Spacer()
                    #endif
                } else if let error {
                    EmptyCard(title: "无法预览", sub: error, icon: .folder)
                    if let remoteURL {
                        Button("重试") { retry += 1 }
                        Link("在浏览器中下载", destination: remoteURL)
                    }
                    Spacer()
                } else {
                    ProgressView("正在加载资料…")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .padding(16)
            .background(theme.ground)
            .navigationTitle("资料预览")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
                ToolbarItemGroup(placement: .primaryAction) {
                    Button {
                        catalog.toggleFavorite(resource.id)
                    } label: {
                        Label(catalog.favorites.contains(resource.id) ? "取消收藏" : "收藏",
                              systemImage: catalog.favorites.contains(resource.id) ? "star.fill" : "star")
                    }
                    if let localURL {
                        ShareLink(item: localURL) { Label("分享或保存", systemImage: "square.and.arrow.up") }
                    }
                }
            }
        }
        .task(id: retry) { await download() }
        .onDisappear {
            if let localURL { try? FileManager.default.removeItem(at: localURL.deletingLastPathComponent()) }
        }
    }

    private func download() async {
        let supported = ["pdf", "docx"]
        guard let remoteURL else {
            error = "此资料没有有效的文件下载地址。"
            return
        }
        let fileType = (resource.fileType ?? remoteURL.pathExtension).lowercased()
        guard supported.contains(fileType) else {
            error = "可在浏览器中下载此格式的文件。"
            return
        }

        error = nil
        var request = URLRequest(url: remoteURL)
        request.timeoutInterval = 45
        let delegate = ResourceFileRedirect()
        var outputDirectory: URL?
        do {
            let (temporary, response) = try await URLSession.shared.download(for: request, delegate: delegate)
            try Task.checkCancellation()
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  let url = http.url, HekehuiCatalog.isAllowedDocumentURL(url) else {
                throw URLError(.badServerResponse)
            }
            let fileManager = FileManager.default
            let directory = fileManager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try fileManager.createDirectory(at: directory, withIntermediateDirectories: false)
            outputDirectory = directory
            let title = resource.title.replacingOccurrences(of: "/", with: " ").replacingOccurrences(of: ":", with: " ")
            let basename = String(title.prefix(72)).trimmingCharacters(in: .whitespacesAndNewlines)
            let destination = directory.appendingPathComponent(basename.isEmpty ? "资料" : basename).appendingPathExtension(fileType)
            try fileManager.moveItem(at: temporary, to: destination)
            try Task.checkCancellation()
            localURL = destination
        } catch {
            if let outputDirectory { try? FileManager.default.removeItem(at: outputDirectory) }
            if !Task.isCancelled { self.error = "文件下载失败，请稍后重试。" }
        }
    }
}

private final class ResourceFileRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(request.url.map(HekehuiCatalog.isAllowedDocumentURL) == true ? request : nil)
    }
}

#if os(iOS)
struct DocumentQuickLook: UIViewControllerRepresentable {
    let url: URL

    final class Coordinator: NSObject, QLPreviewControllerDataSource {
        let url: URL
        init(url: URL) { self.url = url }

        func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }
        func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
            url as NSURL
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator(url: url) }

    func makeUIViewController(context: Context) -> QLPreviewController {
        let controller = QLPreviewController()
        controller.dataSource = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: QLPreviewController, context: Context) {}
}
#endif
