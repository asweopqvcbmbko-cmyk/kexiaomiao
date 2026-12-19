import SwiftUI
import AppKit
import CampusDesign
import CampusCore
import CampusUI

// MARK: - Gallery renderer
//
// Renders SwiftUI screens to PNG on macOS via ImageRenderer (no Xcode/simulator needed).
// These are *layout/token verification* screenshots, NOT iOS device screenshots.

@MainActor
func render<V: View>(_ view: V, width: CGFloat, height: CGFloat? = nil, scale: CGFloat, snapshot: Bool = true, to path: String) -> Bool {
    let host: AnyView
    if let height {
        host = AnyView(view.environment(\.snapshotMode, snapshot).frame(width: width, height: height, alignment: .top))
    } else {
        host = AnyView(view.environment(\.snapshotMode, snapshot).frame(width: width, alignment: .top))
    }
    let renderer = ImageRenderer(content: host)
    renderer.scale = scale
    guard let img = renderer.nsImage,
          let tiff = img.tiffRepresentation,
          let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:]) else {
        return false
    }
    do {
        // Non-blank / pixel-coverage guard: a failed or empty SwiftUI render is typically < 8 KB.
        guard png.count >= 10_000 else {
            print("snapshot too small (\(png.count) bytes) for \(path)")
            return false
        }
        try png.write(to: URL(fileURLWithPath: path))
        return true
    } catch {
        print("write failed \(path): \(error)")
        return false
    }
}

func argValue(_ name: String) -> String? {
    let args = CommandLine.arguments
    guard let idx = args.firstIndex(of: name), idx + 1 < args.count else { return nil }
    return args[idx + 1]
}

struct GalleryFixture {
    let list: StationList
    let rows: [StationRow]
    let site: SiteDetail
}

func loadFixture() -> GalleryFixture {
    let cwd = FileManager.default.currentDirectoryPath
    let stationPath = argValue("--stations") ?? "\(cwd)/Tests/CampusKitTests/Fixtures/stations-sample.json"
    let sitePath = argValue("--site") ?? "\(cwd)/Tests/CampusKitTests/Fixtures/site-sample.json"
    let listData = (try? Data(contentsOf: URL(fileURLWithPath: stationPath))) ?? Data("{\"items\":[]}".utf8)
    let listObj = (try? JSONSerialization.jsonObject(with: listData)) ?? ["items": []]
    let list = (try? ChargeBackend.decodeStationList(listObj)) ?? StationList(ageSec: 0, cachedAt: nil, chargingPorts: 0, freePorts: 0, items: [], stale: false, syncedAt: nil, total: 0, totalPorts: 0)
    let siteData = (try? Data(contentsOf: URL(fileURLWithPath: sitePath))) ?? Data("{\"devices\":[]}".utf8)
    let siteObj = (try? JSONSerialization.jsonObject(with: siteData)) ?? ["devices": []]
    let site = (try? ChargeBackend.decodeSiteDetail(siteObj, fallbackName: "", fallbackProvider: ""))
        ?? SiteDetail(name: "", provider: "", totalPorts: 0, freePorts: 0, chargingPorts: 0, generatedAt: nil, devices: [])
    return GalleryFixture(list: list, rows: ChargeRules.groupByStation(list.items), site: site)
}

@MainActor
func makeController(_ fx: GalleryFixture, revoked: Bool = false) -> ChargeController {
    let c = ChargeController(backend: ChargeBackend(store: InMemoryCredentialStore()), cache: CacheStore())
    c.state = ResourceState(value: fx.rows, loading: false, error: nil, stale: false, emptyReason: nil, ageSec: 12)
    c.siteDetail = fx.site
    c.favorites = Set(fx.rows.prefix(2).map(\.key))
    c.subscriptions = []
    c.deviceActivated = !revoked
    c.deviceRevoked = revoked
    c.deviceUserId = 630
    return c
}

let outDir = argValue("--out") ?? "\(FileManager.default.currentDirectoryPath)/../../docs/screenshots"
try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

let fx = loadFixture()
print("fixture rows=\(fx.rows.count) items=\(fx.list.items.count) site devices=\(fx.site.devices.count)")

let W: CGFloat = 390
let H: CGFloat = 844
let scale: CGFloat = 2

var results: [(String, Bool)] = []

MainActor.assumeIsolated {
    let light = makeController(fx)
    let dark = makeController(fx)

    let homeLight = CampusThemeHost(mode: .light) {
        HomeView(controller: light, onOpenChargers: {}, onOpenResources: {}, initiallyOpenSheet: true)
            .campusTheme(.light)
    }
    // Full-length home sheet: render on a taller canvas to include all sections (not a device screenshot).
    results.append(("home-light", render(homeLight, width: W, scale: scale, to: "\(outDir)/home-light.png")))

    let homeDark = CampusThemeHost(mode: .dark) {
        HomeView(controller: dark, onOpenChargers: {}, onOpenResources: {}, initiallyOpenSheet: true)
            .campusTheme(.dark)
    }
    results.append(("home-dark", render(homeDark, width: W, scale: scale, to: "\(outDir)/home-dark.png")))

    let homeMapLight = CampusThemeHost(mode: .light) {
        HomeView(controller: light, onOpenChargers: {}, onOpenResources: {})
            .campusTheme(.light)
    }
    results.append(("home-map-light", render(homeMapLight, width: W, height: 844, scale: scale, to: "\(outDir)/home-map-light.png")))
    let homeMapDark = CampusThemeHost(mode: .dark) {
        HomeView(controller: dark, onOpenChargers: {}, onOpenResources: {})
            .campusTheme(.dark)
    }
    results.append(("home-map-dark", render(homeMapDark, width: W, height: 844, scale: scale, to: "\(outDir)/home-map-dark.png")))

    let chargersLight = CampusThemeHost(mode: .light) {
        ChargersView(controller: light, openKey: .constant(nil), onRefresh: {})
            .campusTheme(.light)
    }
    results.append(("chargers-light", render(chargersLight, width: W, scale: scale, to: "\(outDir)/chargers-light.png")))

    let chargersDark = CampusThemeHost(mode: .dark) {
        ChargersView(controller: dark, openKey: .constant(nil), onRefresh: {})
            .campusTheme(.dark)
    }
    results.append(("chargers-dark", render(chargersDark, width: W, scale: scale, to: "\(outDir)/chargers-dark.png")))

    let detail = CampusThemeHost(mode: .light) {
        StationDetailView(controller: light, row: fx.rows[0], onBack: {}).padding(.horizontal, 16)
            .campusTheme(.light)
    }
    results.append(("station-detail-light", render(detail, width: W, scale: scale, to: "\(outDir)/station-detail-light.png")))

    if let dev = fx.site.devices.first, let conn = (dev.connectors ?? []).first {
        let port = CampusThemeHost(mode: .light) {
            PortDetailView(controller: light, row: fx.rows[0], device: dev, connector: conn, onBack: {}).padding(.horizontal, 16)
                .campusTheme(.light)
        }
        results.append(("port-detail-light", render(port, width: W, scale: scale, to: "\(outDir)/port-detail-light.png")))
    }

    let profile = CampusThemeHost(mode: .light) {
        ProfileView(controller: light).campusTheme(.light)
    }
    results.append(("profile-light", render(profile, width: W, scale: scale, to: "\(outDir)/profile-light.png")))

    let resources = CampusThemeHost(mode: .light) {
        ResourcesView(controller: light).campusTheme(.light)
    }
    results.append(("resources-light", render(resources, width: W, scale: scale, to: "\(outDir)/resources-light.png")))

    let study = CampusThemeHost(mode: .light) {
        StudyHomeView().campusTheme(.light)
    }
    results.append(("study-light", render(study, width: W, scale: scale, to: "\(outDir)/study-light.png")))

    let map = CampusThemeHost(mode: .light) {
        CampusMapCanvas(places: CampusMapData.shared.places + CampusMapData.shared.chargerPlaces(rows: fx.rows, campus: "kaiyuan"),
                        selectedId: nil, onSelect: { _ in })
            .frame(width: W, height: 700)
            .campusTheme(.light)
    }
    results.append(("map-debug", render(map, width: W, height: 700, scale: scale, to: "\(outDir)/map-debug.png")))

    let shell = CampusThemeHost(mode: .light) {
        ZStack(alignment: .bottom) {
            ChargersView(controller: makeController(fx), openKey: .constant(nil), onRefresh: {})
                .padding(.bottom, 80)
            FloatingGlassTabBar(tabs: CampusTab.allCases, selection: .constant(.chargers), onSelect: { _ in })
        }
    }
    results.append(("shell-chargers", render(shell, width: W, height: H, scale: scale, to: "\(outDir)/shell-chargers.png")))
}

var ok = 0
for (name, success) in results {
    print("\(success ? "OK  " : "FAIL") \(name).png")
    if success { ok += 1 }
}
print("\(ok)/\(results.count) rendered to \(outDir)")
exit(ok == results.count ? 0 : 1)
