import Foundation

public struct CampusSelfSignBuild: Sendable {
    public let version: String
    public let id: UUID
    public let builtAt: Date

    public init(version: String, id: UUID, builtAt: Date) {
        self.version = version
        self.id = id
        self.builtAt = builtAt
    }

    public init?(bundle: Bundle) {
        guard let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let idText = bundle.object(forInfoDictionaryKey: "CampusSelfSignBuildID") as? String,
              let id = UUID(uuidString: idText),
              let dateText = bundle.object(forInfoDictionaryKey: "CampusSelfSignBuiltAt") as? String,
              let builtAt = ISO8601DateFormatter().date(from: dateText) else { return nil }
        self.init(version: version, id: id, builtAt: builtAt)
    }
}

public struct CampusSelfSignRelease: Sendable {
    private struct BuildMetadata: Decodable {
        let buildID: UUID
        let digest: String
    }

    private struct GitHubRelease: Decodable {
        struct Asset: Decodable {
            let id: Int64
            let name: String
            let label: String?
            let state: String
            let size: Int64
            let digest: String?
            let createdAt: Date
            let browserDownloadUrl: URL
        }

        let tagName: String
        let draft: Bool
        let prerelease: Bool
        let assets: [Asset]
    }

    public let version: String
    public let url: URL
    public let publishedAt: Date
    public let reminderID: String
    private let buildID: UUID?
    let usesBuildMetadata: Bool

    private static let api = URL(string: "https://api.github.com/repos/asweopqvcbmbko-cmyk/kexiaomiao/releases")!
    private static let labelPrefix = "iOS self-sign build "

    public func isNewer(than installed: CampusSelfSignBuild) -> Bool {
        switch version.compare(installed.version, options: .numeric) {
        case .orderedDescending: return true
        case .orderedAscending: return false
        case .orderedSame:
            // The attachment's creation date stays unchanged when a label or filename is edited.
            return buildID != installed.id && publishedAt > installed.builtAt
        }
    }

    public static func latest(for installed: CampusSelfSignBuild) async throws -> Self? {
        let release: Self?
        do {
            release = try await latestFromAPI(for: installed)
        } catch {
            try Task.checkCancellation()
            release = try await latestFromReleasePage(for: installed)
        }
        guard let release, release.usesBuildMetadata, release.version == installed.version else { return release }
        let (data, response) = try await URLSession.shared.data(for: pageRequest(metadataURL(for: release.url)))
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        return try release.withVerifiedBuildMetadata(data)
    }

    func withVerifiedBuildMetadata(_ data: Data) throws -> Self {
        let metadata = try JSONDecoder().decode(BuildMetadata.self, from: data)
        guard reminderID.hasPrefix("sha256:"), metadata.digest == reminderID else {
            throw URLError(.cannotParseResponse)
        }
        return Self(version: version, url: url, publishedAt: publishedAt, reminderID: reminderID,
                    buildID: metadata.buildID, usesBuildMetadata: usesBuildMetadata)
    }

    private static func latestFromAPI(for installed: CampusSelfSignBuild) async throws -> Self? {
        var listing = URLComponents(url: api, resolvingAgainstBaseURL: false)!
        listing.queryItems = [URLQueryItem(name: "per_page", value: "20")]
        let recent = try await request([GitHubRelease].self, from: listing.url!) ?? []
        if let release = latest(in: recent), release.version.compare(installed.version, options: .numeric) != .orderedAscending {
            return release
        }
        guard installed.version.range(of: #"^\d+\.\d+\.\d+$"#, options: .regularExpression) != nil,
              !recent.contains(where: { $0.tagName == "v\(installed.version)" }) else { return latest(in: recent) }
        let tagURL = api.appendingPathComponent("tags").appendingPathComponent("v\(installed.version)")
        let match = try await request(GitHubRelease.self, from: tagURL)
        return latest(in: match.map { recent + [$0] } ?? recent)
    }

    static func parse(_ data: Data) throws -> Self? {
        latest(in: try decoder().decode([GitHubRelease].self, from: data))
    }

    private static func latest(in releases: [GitHubRelease]) -> Self? {
        releases.compactMap { release -> Self? in
            let tag = release.tagName
            guard !release.draft, !release.prerelease,
                  isStableTag(tag) else { return nil }
            let name = "kexiaomiao-ios-\(tag).ipa"
            let expectedURL = CampusReleaseManifest.releasesURL.appendingPathComponent("download")
                .appendingPathComponent(tag).appendingPathComponent(name)
            guard let asset = release.assets.first(where: {
                $0.name == name && $0.state == "uploaded" && $0.size > 0 && $0.id > 0 && $0.browserDownloadUrl == expectedURL
            }) else { return nil }
            let id = asset.label.flatMap { label in
                label.hasPrefix(labelPrefix) ? UUID(uuidString: String(label.dropFirst(labelPrefix.count))) : nil
            }
            let digest = asset.digest.flatMap {
                $0.range(of: #"^sha256:[0-9a-f]{64}$"#, options: .regularExpression) == nil ? nil : $0
            }
            let metadata = metadataURL(for: expectedURL)
            let hasMetadata = release.assets.contains {
                $0.name == metadata.lastPathComponent && $0.state == "uploaded" && $0.size > 0 &&
                    $0.browserDownloadUrl == metadata
            }
            return Self(version: String(tag.dropFirst()), url: expectedURL, publishedAt: asset.createdAt,
                        reminderID: digest ?? "asset:\(asset.id)", buildID: id,
                        usesBuildMetadata: hasMetadata)
        }.max { $0.version.compare($1.version, options: .numeric) == .orderedAscending }
    }

    private static func isStableTag(_ tag: String) -> Bool {
        tag.range(of: #"^v\d+\.\d+\.\d+$"#, options: .regularExpression) != nil
    }

    private static func latestFromReleasePage(for installed: CampusSelfSignBuild) async throws -> Self? {
        let releases = CampusReleaseManifest.releasesURL
        let installedTag = "v\(installed.version)"
        let latestURL = releases.appendingPathComponent("latest")
        var checkedTag: String?
        if let (_, response) = try? await URLSession.shared.data(for: pageRequest(latestURL)),
           let http = response as? HTTPURLResponse, http.statusCode == 200, let target = http.url,
           isStableTag(target.lastPathComponent),
           target == releases.appendingPathComponent("tag").appendingPathComponent(target.lastPathComponent),
           target.lastPathComponent.compare(installedTag, options: .numeric) == .orderedDescending {
            checkedTag = target.lastPathComponent
            if let available = try? await attachmentFromReleasePage(tag: target.lastPathComponent) { return available }
        }
        try Task.checkCancellation()
        if let (manifest, _) = try? await CampusReleaseManifest.fetch() {
            for tag in fallbackTags(in: manifest, after: installedTag, excluding: checkedTag) {
                try Task.checkCancellation()
                if let available = try? await attachmentFromReleasePage(tag: tag) { return available }
            }
        }
        try Task.checkCancellation()
        return try await attachmentFromReleasePage(tag: installedTag)
    }

    static func fallbackTags(in manifest: CampusReleaseManifest, after installedTag: String, excluding: String?) -> [String] {
        let tags = Set(manifest.history.filter { $0.channel == "stable" }.map(\.tag))
        return Array(tags.filter {
            isStableTag($0) && $0 != excluding && $0.compare(installedTag, options: .numeric) == .orderedDescending
        }.sorted { $0.compare($1, options: .numeric) == .orderedDescending }.prefix(6))
    }

    private static func attachmentFromReleasePage(tag: String) async throws -> Self? {
        guard isStableTag(tag) else { return nil }
        let url = CampusReleaseManifest.releasesURL.appendingPathComponent("expanded_assets").appendingPathComponent(tag)
        let (data, response) = try await URLSession.shared.data(for: pageRequest(url))
        guard let http = response as? HTTPURLResponse, http.url == url else { throw URLError(.badServerResponse) }
        if http.statusCode == 404 { return nil }
        guard http.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try parseExpandedAssets(data, tag: tag)
    }

    private static func pageRequest(_ url: URL) -> URLRequest {
        URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
    }

    private static func metadataURL(for ipa: URL) -> URL {
        ipa.deletingLastPathComponent().appendingPathComponent("ios-release.json")
    }

    static func parseExpandedAssets(_ data: Data, tag: String) throws -> Self? {
        guard isStableTag(tag), let html = String(data: data, encoding: .utf8) else {
            throw URLError(.cannotParseResponse)
        }
        let name = "kexiaomiao-ios-\(tag).ipa"
        let url = CampusReleaseManifest.releasesURL.appendingPathComponent("download").appendingPathComponent(tag)
            .appendingPathComponent(name)
        guard let link = html.range(of: "href=\"\(url.path)\""),
              let end = html.range(of: "</li>", range: link.upperBound..<html.endIndex) else { return nil }
        let row = String(html[link.upperBound..<end.lowerBound])
        func capture(_ pattern: String) -> String? {
            guard let regex = try? NSRegularExpression(pattern: pattern),
                  let match = regex.firstMatch(in: row, range: NSRange(row.startIndex..., in: row)),
                  let range = Range(match.range(at: 1), in: row) else { return nil }
            return String(row[range])
        }
        guard let dateText = capture(#"\bdatetime="([^"]+)""#),
              let date = ISO8601DateFormatter().date(from: dateText) else { throw URLError(.cannotParseResponse) }
        let digest = capture(#"\bvalue="(sha256:[0-9a-f]{64})""#)
        let id = capture(#"iOS self-sign build ([a-fA-F0-9-]{36})"#).flatMap(UUID.init(uuidString:))
        return Self(version: String(tag.dropFirst()), url: url, publishedAt: date,
                    reminderID: digest ?? "upload:\(tag):\(dateText)", buildID: id,
                    usesBuildMetadata: html.contains("href=\"\(metadataURL(for: url).path)\""))
    }

    private static func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }

    private static func request<T: Decodable>(_ type: T.Type, from url: URL) async throws -> T? {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.url == url else { throw URLError(.badServerResponse) }
        if http.statusCode == 404 { return nil }
        guard http.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try decoder().decode(type, from: data)
    }
}
