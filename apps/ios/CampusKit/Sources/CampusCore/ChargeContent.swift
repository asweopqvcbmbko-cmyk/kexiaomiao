import Foundation

public struct ChargeContent: Equatable, Sendable {
    public struct Announcement: Equatable, Hashable, Sendable {
        public let title: String
        public let image: URL?
        public let link: URL?
        public let label: String
    }

    public struct SiteNotice: Equatable, Sendable {
        public let title: String
        public let text: String
        public let image: URL?
    }

    public struct SiteBanner: Equatable, Sendable {
        public let title: String
        public let rate: String
        public let rateDetail: String
        public let image: URL?
    }

    public let announcements: [Announcement]
    private let generalNotice: SiteNotice?
    private let providerNotices: [String: SiteNotice]
    private let generalBanner: SiteBanner?
    private let providerBanners: [String: SiteBanner]

    public func notice(for provider: String) -> SiteNotice? {
        providerNotices[provider] ?? generalNotice
    }

    public func banner(for provider: String) -> SiteBanner? {
        providerBanners[provider] ?? generalBanner
    }

    public init(_ config: [String: Any] = [:]) {
        if config["enabled"] as? Bool == false {
            announcements = []
            generalNotice = nil
            providerNotices = [:]
            generalBanner = nil
            providerBanners = [:]
            return
        }
        let carousel = config["carousel"] as? [String: Any]
        let entries = carousel?["enabled"] as? Bool == true ? (carousel?["items"] as? [Any] ?? []) : []
        var cards: [Announcement] = entries.compactMap {
            guard let entry = $0 as? [String: Any] else { return nil }
            let title = Self.text(entry["title"])
            let image = Self.url(entry["image"], relativeImage: true)
            guard image != nil || !title.isEmpty else { return nil }
            return Announcement(title: title, image: image, link: Self.url(entry["link"]),
                                label: Self.text(entry["label"]) == "ad" ? "广告" : "公告")
        }
        let text = Self.text((config["announcement"] as? [String: Any])?["text"])
        if !text.isEmpty, !cards.contains(where: { $0.title == text }) {
            cards.append(Announcement(title: text, image: nil, link: nil, label: "公告"))
        }
        announcements = cards
        generalNotice = Self.siteNotice(config["chargeNotice"])
        providerNotices = (config["chargeNoticeByProvider"] as? [String: Any] ?? [:]).compactMapValues(Self.siteNotice)
        generalBanner = Self.siteBanner(config["siteBanner"])
        providerBanners = (config["siteBannerByProvider"] as? [String: Any] ?? [:]).compactMapValues(Self.siteBanner)
    }

    private static func siteBanner(_ input: Any?) -> SiteBanner? {
        guard let banner = input as? [String: Any] else { return nil }
        let value = SiteBanner(title: text(banner["title"]), rate: text(banner["rate"]),
                               rateDetail: text(banner["rateDetail"]), image: url(banner["url"], relativeImage: true))
        return value.title.isEmpty && value.rate.isEmpty && value.rateDetail.isEmpty && value.image == nil ? nil : value
    }

    private static func siteNotice(_ input: Any?) -> SiteNotice? {
        guard let notice = input as? [String: Any] else { return nil }
        let body = text(notice["text"])
        let image = url(notice["image"], relativeImage: true)
        guard !body.isEmpty || image != nil else { return nil }
        let title = text(notice["title"])
        return SiteNotice(title: title.isEmpty ? "充电须知" : title, text: body, image: image)
    }

    private static func text(_ value: Any?) -> String {
        (value as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func url(_ value: Any?, relativeImage: Bool = false) -> URL? {
        let input = text(value)
        guard !input.contains("\\") else { return nil }
        let address = relativeImage && input.hasPrefix("/") && !input.hasPrefix("//")
            ? "https://charge.qianze.top" + input : input
        guard let url = URL(string: address), url.scheme?.lowercased() == "https",
              let host = url.host, !host.isEmpty, url.user == nil, url.password == nil else { return nil }
        return url
    }
}
