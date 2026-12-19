import Foundation

/// Sanitized production captures bundled for simulator QA (`-demoFixtures`).
/// Captured 2026-12-18 from `https://charge.qianze.top/api/v1`; no credentials or user data.
public enum DemoFixtures {
    public static func stationsData() -> Data? {
        guard let url = Bundle.module.url(forResource: "stations-sample", withExtension: "json", subdirectory: "DemoFixtures")
            ?? Bundle.module.url(forResource: "stations-sample", withExtension: "json") else { return nil }
        return try? Data(contentsOf: url)
    }

    public static func siteData() -> Data? {
        guard let url = Bundle.module.url(forResource: "site-sample", withExtension: "json", subdirectory: "DemoFixtures")
            ?? Bundle.module.url(forResource: "site-sample", withExtension: "json") else { return nil }
        return try? Data(contentsOf: url)
    }
}
