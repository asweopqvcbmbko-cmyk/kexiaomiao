import SwiftUI
import CampusDesign
import CampusCore

struct StudyDownload: Codable, Identifiable {
    let id: UUID
    let filename: String
    let course: String
    let date: Date
    let bytes: Int

    var file: URL {
        Self.root.appendingPathComponent(id.uuidString, isDirectory: true).appendingPathComponent(filename)
    }

    static var root: URL { URL.documentsDirectory.appendingPathComponent("学习通资料", isDirectory: true) }

    static func safeFilename(_ name: String) -> String? {
        let untrusted = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "/\\:"))
        let value = name.components(separatedBy: untrusted).joined(separator: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard value != ".", value != "..", !value.isEmpty, value.utf8.count <= 220 else { return nil }
        let ext = URL(fileURLWithPath: value).pathExtension.lowercased()
        guard ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "csv", "zip", "rar", "7z",
               "jpg", "jpeg", "png", "heic", "mp4", "m4a", "mp3", "rtf", "epub"].contains(ext) else { return nil }
        return value
    }
}

@MainActor
final class StudyDownloadHistory: ObservableObject {
    @Published private(set) var items: [StudyDownload]
    private let defaults: UserDefaults
    private static let key = "campus.study.downloadHistory"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        items = (defaults.data(forKey: Self.key).flatMap { try? JSONDecoder().decode([StudyDownload].self, from: $0) } ?? [])
            .filter {
                StudyDownload.safeFilename($0.filename) == $0.filename &&
                FileManager.default.fileExists(atPath: $0.file.path)
            }
    }

    func record(_ file: URL, course: String) {
        guard let id = UUID(uuidString: file.deletingLastPathComponent().lastPathComponent),
              let size = (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize else { return }
        items.insert(.init(id: id, filename: file.lastPathComponent, course: course, date: .now, bytes: size), at: 0)
        if items.count > 50 {
            let evicted = items.suffix(items.count - 50)
            for item in evicted { deleteDiskFolder(for: item) }
            items.removeLast(items.count - 50)
        }
        persist()
    }

    func remove(_ id: UUID) {
        let removed = items.filter { $0.id == id }
        items.removeAll { $0.id == id }
        for item in removed { deleteDiskFolder(for: item) }
        persist()
    }

    func clear() {
        let all = items
        items.removeAll()
        defaults.removeObject(forKey: Self.key)
        for item in all { deleteDiskFolder(for: item) }
    }

    private func deleteDiskFolder(for item: StudyDownload) {
        let folder = item.file.deletingLastPathComponent()
        try? FileManager.default.removeItem(at: folder)
    }

    private func persist() {
        defaults.set(try? JSONEncoder().encode(items), forKey: Self.key)
    }
}

struct StudyDownloadPreview: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let download: StudyDownload

    var body: some View {
        NavigationStack {
            Group {
                if FileManager.default.fileExists(atPath: download.file.path) {
                    #if os(iOS)
                    DocumentQuickLook(url: download.file)
                    #else
                    ShareLink(item: download.file) { Label("分享或保存", systemImage: "square.and.arrow.up") }
                    #endif
                } else {
                    EmptyCard(title: "找不到文件", sub: "可返回课程资料页重新下载。", icon: .folder)
                }
            }
            .background(theme.ground)
            .navigationTitle(download.filename)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    if FileManager.default.fileExists(atPath: download.file.path) {
                        ShareLink(item: download.file) { Label("分享或保存", systemImage: "square.and.arrow.up") }
                    }
                }
            }
        }
    }
}
