// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "CampusKit",
    defaultLocalization: "zh-Hans",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(name: "CampusDesign", targets: ["CampusDesign"]),
        .library(name: "CampusCore", targets: ["CampusCore"]),
        .library(name: "CampusUI", targets: ["CampusUI"]),
        .executable(name: "CampusGallery", targets: ["CampusGallery"]),
        .executable(name: "CampusLiveCheck", targets: ["CampusLiveCheck"])
    ],
    targets: [
        .target(
            name: "CampusDesign",
            path: "Sources/CampusDesign",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .target(
            name: "CampusCore",
            dependencies: ["CampusDesign"],
            path: "Sources/CampusCore",
            resources: [
                .copy("catalog-fallback.json"),
                .copy("kaiyuan-campus.json"),
                .copy("xiyuan-campus.json"),
                .copy("campus-pois.json"),
                .copy("college-notice-sources.json"),
                .copy("mentors.json"),
                .copy("food-catalog.json"),
                .copy("fitness-thresholds.json"),
                .copy("DemoFixtures")
            ],
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .target(
            name: "CampusUI",
            dependencies: ["CampusDesign", "CampusCore"],
            path: "Sources/CampusUI",
            resources: [.copy("MapModels"), .copy("SupportImages"), .process("LiquidLens.metal")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .executableTarget(
            name: "CampusGallery",
            dependencies: ["CampusUI", "CampusCore", "CampusDesign"],
            path: "Sources/CampusGallery",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .executableTarget(
            name: "CampusLiveCheck",
            dependencies: ["CampusCore"],
            path: "Sources/CampusLiveCheck",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(
            name: "CampusKitTests",
            dependencies: ["CampusCore", "CampusDesign"],
            path: "Tests/CampusKitTests",
            resources: [.copy("Fixtures")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        )
    ]
)
