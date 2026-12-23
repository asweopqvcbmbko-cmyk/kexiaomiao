import Foundation
import Testing
@testable import CampusCore

struct CampusSelfSignReleaseTests {
    private let installedID = UUID(uuidString: "3071CBF1-B823-4F8A-ADDB-765944CB286C")!
    private let otherID = UUID(uuidString: "E6189800-0F2B-48D5-8BF6-384CC3B37E89")!

    private var installed: CampusSelfSignBuild {
        CampusSelfSignBuild(version: "0.4.0", id: installedID,
                            builtAt: ISO8601DateFormatter().date(from: "2026-12-21T06:00:00Z")!)
    }

    @Test("A changed IPA in the installed release prompts once per byte digest or asset ID")
    func sameVersionReplacement() throws {
        let first = try parse([release(asset: asset(id: 21, buildID: installedID))])
        let second = try parse([release(asset: asset(id: 22, buildID: otherID))])
        let third = try parse([release(asset: asset(id: 23, buildID: nil))])
        #expect(!first.isNewer(than: installed))
        #expect(second.isNewer(than: installed))
        #expect(third.isNewer(than: installed))
        #expect(second.reminderID == "asset:22")
        #expect(third.reminderID == "asset:23")
        let digest = "sha256:" + String(repeating: "a", count: 64)
        let fourth = try parse([release(asset: asset(id: 24, buildID: otherID, digest: digest))])
        #expect(fourth.reminderID == digest)
        #expect(fourth.url.absoluteString.hasSuffix("/v0.4.0/kexiaomiao-ios-v0.4.0.ipa"))
    }

    @Test("An older upload and an older release do not trigger an update")
    func avoidsDowngrades() throws {
        let former = try parse([release(asset: asset(buildID: otherID, createdAt: "2026-12-20T16:30:00Z"))])
        #expect(!former.isNewer(than: installed))
        let older = try parse([release(tag: "v0.3.9", asset: asset(tag: "v0.3.9", buildID: otherID))])
        #expect(!older.isNewer(than: installed))
    }

    @Test("Only a public stable release with the canonical iOS attachment can offer an update")
    func choosesLatestValidIPA() throws {
        let newest = try parse([
            release(tag: "v0.20.0"),
            release(tag: "v0.19.0", asset: asset(tag: "v0.19.0"), prerelease: true),
            release(tag: "v0.18.0", asset: asset(tag: "v0.18.0", address: "https://example.test/app.ipa")),
            release(tag: "v0.17.0", asset: asset(tag: "v0.17.0", state: "new")),
            release(tag: "v0.16.0", asset: asset(tag: "v0.16.0"), draft: true),
            release(tag: "v0.9.0", asset: asset(tag: "v0.9.0")),
            release(tag: "v0.10.0", asset: asset(tag: "v0.10.0"))
        ])
        #expect(newest.version == "0.10.0")
        #expect(newest.isNewer(than: installed))
        #expect(try CampusSelfSignRelease.parse(Data("[]".utf8)) == nil)
    }

    @Test("The public asset list supplies the same digest and creation date if GitHub limits API requests")
    func publicAttachmentFallback() throws {
        let hash = "sha256:" + String(repeating: "b", count: 64)
        let html = """
        <li><a href="/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/v0.4.0/kexiaomiao-ios-v0.4.0.ipa">
        iOS self-sign build \(otherID.uuidString)</a>
        <clipboard-copy value="\(hash)"></clipboard-copy>
        <relative-time datetime="2026-12-21T08:30:00Z"></relative-time></li>
        <li><relative-time datetime="2026-12-30T08:30:00Z"></relative-time></li>
        """
        let parsed = try CampusSelfSignRelease.parseExpandedAssets(Data(html.utf8), tag: "v0.4.0")
        let asset = try #require(parsed)
        #expect(asset.reminderID == hash)
        #expect(asset.isNewer(than: installed))
        #expect(!asset.isNewer(than: CampusSelfSignBuild(version: "0.4.0", id: otherID, builtAt: installed.builtAt)))
        #expect(try CampusSelfSignRelease.parseExpandedAssets(Data(html.utf8), tag: "v0.5.0") == nil)
    }

    @Test("The short display label keeps build identity independent of the attachment name")
    func shortLabelBuildMetadata() throws {
        let digest = "sha256:" + String(repeating: "c", count: 64)
        var attachment = asset(id: 25, digest: digest)
        attachment["label"] = "iOS 自签版"
        let metadataURL = "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/v0.4.0/ios-release.json"
        let sidecar: [String: Any] = ["id": 26, "name": "ios-release.json", "state": "uploaded", "size": 128,
                                     "browser_download_url": metadataURL, "created_at": "2026-12-21T08:30:00Z"]
        var release = release(asset: attachment)
        release["assets"] = [attachment, sidecar]
        let fetched = try parse([release])
        #expect(fetched.usesBuildMetadata)
        let unchanged = try fetched.withVerifiedBuildMetadata(metadata(id: installedID, digest: digest))
        let replaced = try fetched.withVerifiedBuildMetadata(metadata(id: otherID, digest: digest))
        #expect(!unchanged.isNewer(than: installed))
        #expect(replaced.isNewer(than: installed))
        #expect(replaced.reminderID == digest)
        #expect(throws: URLError.self) {
            try fetched.withVerifiedBuildMetadata(metadata(id: otherID, digest: "sha256:" + String(repeating: "d", count: 64)))
        }
    }

    private func metadata(id: UUID, digest: String) -> Data {
        Data(#"{"buildID":"\#(id.uuidString)","digest":"\#(digest)"}"#.utf8)
    }

    private func parse(_ releases: [[String: Any]]) throws -> CampusSelfSignRelease {
        let data = try JSONSerialization.data(withJSONObject: releases)
        let parsed = try CampusSelfSignRelease.parse(data)
        return try #require(parsed)
    }

    private func release(tag: String = "v0.4.0", asset: [String: Any]? = nil,
                         prerelease: Bool = false, draft: Bool = false) -> [String: Any] {
        ["tag_name": tag, "assets": asset.map { [$0] } ?? [], "draft": draft, "prerelease": prerelease]
    }

    private func asset(tag: String = "v0.4.0", id: Int = 21, buildID: UUID? = nil,
                       createdAt: String = "2026-12-21T08:30:00Z", digest: String? = nil,
                       address: String? = nil, state: String = "uploaded") -> [String: Any] {
        let name = "kexiaomiao-ios-\(tag).ipa"
        var asset: [String: Any] = [
            "id": id, "name": name, "state": state, "size": 1024,
            "browser_download_url": address ?? "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/\(tag)/\(name)",
            "created_at": createdAt
        ]
        if let buildID { asset["label"] = "iOS self-sign build \(buildID.uuidString)" }
        if let digest { asset["digest"] = digest }
        return asset
    }
}

@Test("The HTML fallback scans the most recent stable tags when the newest release has no IPA")
func recentStableFallbackTags() throws {
    let data = Data(#"""
        {"schemaVersion":1,"stable":{"channel":"stable","versionCode":50,"versionName":"0.4.4","notes":""},
         "changelog":[{"channel":"stable","versionCode":49,"versionName":"0.4.3","notes":""},
                      {"channel":"beta","versionCode":48,"versionName":"0.5.0","notes":""},
                      {"channel":"stable","versionCode":47,"versionName":"0.4.1","notes":""},
                      {"channel":"stable","versionCode":46,"versionName":"0.4.0","notes":""}]}
        """#.utf8)
    let manifest = try CampusReleaseManifest.parse(data)
    #expect(CampusSelfSignRelease.fallbackTags(in: manifest, after: "v0.4.0", excluding: "v0.4.4") == ["v0.4.3", "v0.4.1"])
}
