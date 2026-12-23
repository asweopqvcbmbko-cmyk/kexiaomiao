import Foundation

public struct CampusReleaseManifest: Decodable, Sendable {
    public struct Release: Decodable, Identifiable, Sendable {
        public let channel: String
        public let versionCode: Int
        public let versionName: String
        public let notes: String
        public let publishedAt: String?

        public var id: String { "\(channel):\(versionCode)" }
        public var tag: String { "v\(versionName)" }

        public var url: URL {
            CampusReleaseManifest.releasesURL.appendingPathComponent("tag").appendingPathComponent(tag)
        }
    }

    public static let repositoryURL = URL(string: "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao")!
    public static let releasesURL = repositoryURL.appendingPathComponent("releases")
    public static let manifestURL = URL(string: "https://raw.githubusercontent.com/asweopqvcbmbko-cmyk/kexiaomiao/main/update-manifest.json")!
    public static let portBaseline = "0.4.1"

    public let schemaVersion: Int
    public let stable: Release
    public let changelog: [Release]

    public var hasNewUpstreamRelease: Bool {
        stable.versionName.compare(Self.portBaseline, options: .numeric) == .orderedDescending
    }

    public var history: [Release] {
        var seen: Set<String> = []
        return ([stable] + changelog.sorted { $0.versionCode > $1.versionCode }).filter { seen.insert($0.id).inserted }
    }

    public static func fetch() async throws -> (CampusReleaseManifest, Data) {
        var request = URLRequest(url: manifestURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode),
              response.url == manifestURL else { throw URLError(.badServerResponse) }
        return (try parse(data), data)
    }

    public static func parse(_ data: Data) throws -> CampusReleaseManifest {
        let manifest = try JSONDecoder().decode(Self.self, from: data)
        guard manifest.schemaVersion == 1, manifest.stable.channel == "stable",
              manifest.stable.versionName.range(of: #"^\d+\.\d+\.\d+$"#, options: .regularExpression) != nil else {
            throw URLError(.cannotParseResponse)
        }
        return manifest
    }
}

public struct CampusAppStoreRelease: Codable, Sendable {
    private struct Lookup: Decodable { let results: [CampusAppStoreRelease] }

    public let bundleId: String
    public let trackId: Int
    public let version: String
    public let releaseNotes: String?

    public var url: URL { URL(string: "https://apps.apple.com/cn/app/id\(trackId)")! }

    public func isNewer(than installedVersion: String) -> Bool {
        let available = version.split(separator: ".").compactMap { Int($0) }
        let installed = installedVersion.split(separator: ".").compactMap { Int($0) }
        for index in 0..<max(available.count, installed.count) {
            let left = index < available.count ? available[index] : 0
            let right = index < installed.count ? installed[index] : 0
            if left != right { return left > right }
        }
        return false
    }

    public static func lookup(bundleID: String) async throws -> CampusAppStoreRelease? {
        var url = URLComponents(string: "https://itunes.apple.com/lookup")!
        url.queryItems = [
            .init(name: "bundleId", value: bundleID), .init(name: "country", value: "cn"), .init(name: "entity", value: "software")
        ]
        let endpoint = url.url!
        let (data, response) = try await URLSession.shared.data(for: URLRequest(url: endpoint, timeoutInterval: 10))
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), http.url == endpoint else {
            throw URLError(.badServerResponse)
        }
        return try parse(data, bundleID: bundleID)
    }

    public static func parse(_ data: Data, bundleID: String) throws -> CampusAppStoreRelease? {
        try JSONDecoder().decode(Lookup.self, from: data).results.first {
            $0.bundleId == bundleID && $0.trackId > 0 &&
                $0.version.range(of: #"^\d+(?:\.\d+){0,2}$"#, options: .regularExpression) != nil
        }
    }
}
