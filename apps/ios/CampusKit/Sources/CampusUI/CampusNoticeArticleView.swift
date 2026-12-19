import SwiftUI
import CampusDesign
import CampusCore
#if os(iOS)
import UIKit
import SafariServices
#else
import AppKit
#endif

@MainActor
final class CampusNoticeArticleStore: ObservableObject {
    struct Article: Codable, Sendable {
        let text: String
        let savedAt: Date
        var images: [Data]?
    }

    private struct ExtractedArticle: Decodable {
        let text: String
        let images: [Data]
    }

    static let shared = CampusNoticeArticleStore()
    @Published private(set) var revision = UUID()
    private let cache = CacheStore.shared
    private static let publicKey = "notice-articles-public"
    private static let portalKey = "notice-articles-education"

    func cached(_ notice: CampusNotice) async -> Article? {
        await cache.load(Self.key(for: notice), as: [String: Article].self)?[notice.id]
    }

    func read(_ notice: CampusNotice, whileAllowed: () -> Bool) async throws -> Article {
        guard whileAllowed(), CampusPortal.education.allows(notice.url) else { throw CampusPortalError.signIn }
        let version = revision
        let reader = CampusPortalReader(portal: .education, ephemeral: notice.portalID == nil)
        try await reader.load(notice.url)
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(4)
        repeat {
            try Task.checkCancellation()
            guard version == revision, whileAllowed() else { throw CancellationError() }
            if let payload = try? await reader.readNoticeArticle(ExtractedArticle.self, url: notice.url, title: notice.title,
                                                                 script: Self.bodyScript),
               !payload.text.isEmpty || !payload.images.isEmpty, version == revision, !Task.isCancelled, whileAllowed() {
                let article = Article(text: payload.text, savedAt: .now, images: payload.images)
                await cache.update(Self.key(for: notice), defaultValue: [String: Article](),
                                   protected: notice.portalID != nil) { articles in
                    articles[notice.id] = article
                    var bytes = 0
                    let newest = articles.sorted { $0.value.savedAt > $1.value.savedAt }.prefix(60)
                    articles = Dictionary(uniqueKeysWithValues: newest.compactMap { item in
                        let size = item.value.text.utf8.count + (item.value.images ?? []).reduce(0) { $0 + $1.count }
                        guard bytes + size <= 8 * 1024 * 1024 else { return nil }
                        bytes += size
                        return (item.key, item.value)
                    })
                }
                guard version == revision, !Task.isCancelled, whileAllowed() else { throw CancellationError() }
                return article
            }
            try await Task.sleep(for: .milliseconds(350))
        } while clock.now < deadline
        throw CampusPortalError.unexpected
    }

    func clear(portalOnly: Bool = false) async -> Bool {
        revision = UUID()
        var success = true
        for key in portalOnly ? [Self.portalKey] : [Self.publicKey, Self.portalKey] {
            do { try await cache.remove(key) }
            catch { success = false }
        }
        return success
    }

    private static func key(for notice: CampusNotice) -> String {
        notice.portalID == nil ? publicKey : portalKey
    }

    private static let bodyScript = #"""
    const pack = data => JSON.stringify({data, login: false, busy: false, unavailable: false});
    const compact = value => String(value || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
    const target = compact(title);
    const titleMatches = value => {
        const actual = compact(value);
        return actual === target || (Math.min(actual.length, target.length) >= 6 &&
            (actual.includes(target) || target.includes(actual)));
    };
    const headings = [...document.querySelectorAll("h1,h2,h3,.article-title,.news_title,.detail-title,.bt")]
        .map(el => el.textContent);
    if (!target || ![document.title, ...headings].some(titleMatches)) return pack(null);
    const container = document.querySelector(".v_news_content,.wp_articlecontent,.article-content,.news_con,.articleContent") ||
        document.querySelector('[id^="vsb_content"],article,form[name="_newscontent_fromname"]');
    if (!container) return pack(null);
    const omitted = "script,style, noscript,header,nav,footer,aside,button,[hidden],[aria-hidden='true'],.share,.qrcode,.prev-next";
    const walk = (node, parts) => {
        if (node.nodeType === 3) { parts.push(node.nodeValue.replace(/\s+/g, " ")); return; }
        if (node.nodeType !== 1 || node.matches(omitted)) return;
        if (node.tagName === "BR") { parts.push("\n"); return; }
        const block = /^(P|DIV|LI|H[1-6]|TR|TABLE|SECTION|ARTICLE|BLOCKQUOTE)$/.test(node.tagName);
        if (block) parts.push("\n");
        if (node.tagName === "LI") parts.push("• ");
        for (const child of node.childNodes) walk(child, parts);
        if (node.tagName === "TD" || node.tagName === "TH") parts.push("　");
        if (block) parts.push("\n");
    };
    const parts = [];
    walk(container, parts);
    const body = parts.join("").split("\n").map(line => line.trim())
        .filter(line => line && compact(line) !== target).join("\n\n");
    const images = [];
    for (const img of container.querySelectorAll("img")) {
        if (images.length === 4) break;
        if (!img.complete || img.naturalWidth < 180 || img.naturalHeight < 110 ||
            img.closest(omitted) || /二维码|qrcode|logo/i.test(img.alt + " " + img.className)) continue;
        try {
            const source = new URL(img.currentSrc || img.src, location.href);
            if (source.origin !== location.origin || source.username || source.password) continue;
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const context = canvas.getContext("2d");
            if (!context) continue;
            context.fillStyle = "#fff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(img, 0, 0, canvas.width, canvas.height);
            const jpeg = canvas.toDataURL("image/jpeg", 0.80).split(",")[1];
            if (jpeg && jpeg.length <= 320000) images.push(jpeg);
        } catch {}
    }
    return pack((body.length >= 4 || images.length) && body.length <= 64000 ? {text: body, images} : null);
    """#
}

struct CampusNoticeArticleView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @ObservedObject var controller: CampusNoticeController
    @ObservedObject private var store = CampusNoticeArticleStore.shared
    @State private var article: CampusNoticeArticleStore.Article?
    @State private var showingCache = false
    @State private var loading = true
    @State private var problem: String?
    @State private var original: CampusPortalDestination?
    @State private var request = 0
    let notice: CampusNotice

    init(notice: CampusNotice, controller: CampusNoticeController) {
        self.notice = notice
        self.controller = controller
    }

    private var allowed: Bool { notice.portalID == nil || controller.canReadPortal }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 15) {
                    Text(notice.title).font(.campus(23, .bold)).foregroundStyle(theme.ink)
                        .accessibilityAddTraits(.isHeader)
                    Text([notice.sourceTitle, notice.date].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.campus(13)).foregroundStyle(theme.grey)
                    if showingCache, let article, allowed {
                        NoticeBanner("离线缓存 · \(article.savedAt.formatted(date: .abbreviated, time: .shortened))")
                    }
                    if let article, allowed {
                        if !article.text.isEmpty {
                            Text(article.text).font(.campus(15)).foregroundStyle(theme.ink)
                                .lineSpacing(5).textSelection(.enabled)
                                .accessibilityIdentifier("notice-article-body")
                        }
                        ForEach(Array((article.images ?? []).enumerated()), id: \.offset) { index, data in
                            if let image = articleImage(data) {
                                image.resizable().scaledToFit()
                                    .accessibilityLabel("通知配图 \(index + 1)")
                            }
                        }
                    } else if loading {
                        ProgressView("正在读取正文…")
                    }
                    if let problem {
                        NoticeBanner(problem)
                    }
                    Button("打开学校原文") {
                        original = CampusPortalDestination(portal: .education, url: notice.url, title: notice.sourceTitle)
                    }
                    .font(.campus(14, .semibold)).foregroundStyle(theme.iris)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(18)
            }
            .background(CampusBackground())
            .navigationTitle("通知正文")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Button("刷新正文", systemImage: "arrow.clockwise") { request += 1 }
                        .disabled(loading)
                }
            }
        }
        .sheet(item: $original) { destination in
            #if os(iOS)
            if notice.portalID == nil {
                CampusNoticeOriginalPage(url: destination.url).ignoresSafeArea()
            } else {
                CampusPortalSheet(destination: destination)
            }
            #else
            CampusPortalSheet(destination: destination)
            #endif
        }
        .task(id: request) { await load() }
        .onChange(of: store.revision) { _, _ in
            article = nil
            showingCache = false
        }
    }

    private func articleImage(_ data: Data) -> Image? {
        #if os(iOS)
        UIImage(data: data).map(Image.init(uiImage:))
        #else
        NSImage(data: data).map(Image.init(nsImage:))
        #endif
    }

    private func load() async {
        guard allowed else {
            loading = false
            problem = "请先验证教务账号，再查看这条通知。"
            return
        }
        let version = store.revision
        loading = true
        problem = nil
        defer { if !Task.isCancelled { loading = false } }
        if let cached = await store.cached(notice), version == store.revision, allowed, !Task.isCancelled {
            article = cached
            showingCache = true
            if request == 0 { return }
        }
        do {
            article = try await store.read(notice) { allowed }
            showingCache = false
        } catch is CancellationError {
        } catch {
            guard version == store.revision, !Task.isCancelled else { return }
            if article == nil { problem = "暂时无法读取正文，可重试或打开学校原文。" }
        }
    }
}

#if os(iOS)
private struct CampusNoticeOriginalPage: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let browser = SFSafariViewController(url: url)
        browser.dismissButtonStyle = .close
        return browser
    }

    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
#endif
