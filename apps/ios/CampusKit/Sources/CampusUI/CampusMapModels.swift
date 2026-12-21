#if os(iOS)
import SwiftUI
import SceneKit
import CampusCore

@MainActor
final class CampusMapModelStore: ObservableObject {
    @Published private(set) var content: CampusMapModels.Content?
    private var loadTask: Task<CampusMapModels.Content?, Never>?

    func load(kaiyuan: Bool) async {
        guard content == nil else { return }
        if let loadTask {
            _ = await loadTask.value
            return
        }
        // SceneKit's imported nodes are handed to the main actor once, after loading.
        let task = Task.detached(priority: .userInitiated) { CampusMapModels.Content.load(kaiyuan: kaiyuan) }
        loadTask = task
        content = await task.value
        loadTask = nil
    }
}

struct CampusMapModels: UIViewRepresentable {
    final class Content: @unchecked Sendable {
        let groups: [SCNNode]
        let coverage: Set<String>
        let replacesAllBuildings: Bool

        private init(groups: [SCNNode], coverage: Set<String>, replacesAllBuildings: Bool) {
            self.groups = groups
            self.coverage = coverage
            self.replacesAllBuildings = replacesAllBuildings
        }

        private struct Placement {
            let file: String
            let east: Float
            let south: Float
            let degrees: Float
            var scale: Float = 1
            var building: String? { file.hasPrefix("w-") ? String(file.prefix(while: { $0 != "_" })) : nil }
        }

        private static let xiyuanLandmarks: [Placement] = [
            .init(file: "w-367116323_main_building", east: -87.26, south: -216.09, degrees: -18.37),
            .init(file: "w-367116407_food_plaza", east: 22.58, south: -243.50, degrees: -19.43),
            .init(file: "w-370032572_library", east: -95.01, south: 15.93, degrees: -19.06),
            .init(file: "w-370032573_vehicle_college", east: -128.76, south: 171.01, degrees: -17.69),
            .init(file: "w-370032574_corner_stairs_b6", east: 124.22, south: 116.93, degrees: -19.59),
            .init(file: "w-370032576_gymnasium", east: -167.69, south: 258.48, degrees: 70.47, scale: 0.90),
            .init(file: "w-370032580_academic_b3", east: 17.99, south: 125.13, degrees: 160.62),
            .init(file: "w-370032632_admin_building", east: -124.84, south: 113.03, degrees: -18.73),
            .init(file: "xiyuan_main_gate", east: 73.24, south: -54.16, degrees: 161.50),
            .init(file: "xiyuan_west_gate", east: -50.35, south: -433.32, degrees: 161.50)
        ]

        private static let xiyuanCampusBuildingIDs: Set<String> = [
            "w-367116325", "w-367116327", "w-367116338", "w-367116341", "w-367116345",
            "w-367116347", "w-367116350", "w-367116351", "w-367116353", "w-367116362",
            "w-367116367", "w-367116381", "w-367116389", "w-367116398", "w-367116404",
            "w-367116406", "w-367116408", "w-367116412", "w-367116414", "w-367116424",
            "w-367116429", "w-367116432", "w-367116434", "w-367116440", "w-367116441",
            "w-367116443", "w-370032528", "w-370032575", "w-370032578", "w-370032579",
            "w-370032581", "w-370032582", "w-370032583", "w-370032590", "w-370032592",
            "w-370032595", "w-370032608", "w-370032610", "w-370032612", "w-370032613",
            "w-370032614", "w-370032616", "w-370032617", "w-370032621", "w-370032624",
            "w-370032627", "w-370032628", "w-370032629", "w-370032631", "w-370032633",
            "w-370032634", "w-370032635", "w-370032636", "w-370032637", "w-370032638",
            "w-370032640", "w-370032641", "w-370032642", "w-370032644", "w-370032645",
            "w-370032647", "w-370032648", "w-370032651", "w-370032652", "w-370032654",
            "w-370032655", "w-370032657", "w-370032663"
        ]

        nonisolated static func load(kaiyuan: Bool) -> Content? {
            if kaiyuan {
                let files = ["water", "buildings", "landmarks", "sports", "square", "facades", "landscape",
                             "closeup", "outdoor", "jia", "jing", "qian", "evening"]
                let groups = files.compactMap { node(file: $0, campus: "kaiyuan") }
                guard groups.contains(where: { $0.name == "buildings" }) else { return nil }
                return Content(groups: groups, coverage: [], replacesAllBuildings: true)
            }

            var coverage: Set<String> = []
            var groups: [SCNNode] = []
            if let rest = node(file: "xiyuan_campus_rest", campus: "xiyuan") {
                groups.append(rest)
                coverage.formUnion(xiyuanCampusBuildingIDs)
            }
            for placement in xiyuanLandmarks {
                guard let model = node(file: placement.file, campus: "xiyuan") else { continue }
                model.simdPosition = SIMD3(placement.east, 0, placement.south)
                model.simdEulerAngles.y = placement.degrees * .pi / 180
                model.simdScale = SIMD3(repeating: placement.scale)
                groups.append(model)
                if let id = placement.building { coverage.insert(id) }
            }
            guard !groups.isEmpty else { return nil }
            groups.append(XiyuanNightScene.makeLights())
            return Content(groups: groups, coverage: coverage, replacesAllBuildings: false)
        }

        private nonisolated static func node(file: String, campus: String) -> SCNNode? {
            guard let url = Bundle.module.url(forResource: file, withExtension: "usdc",
                                              subdirectory: "MapModels/\(campus)"),
                  let model = try? SCNScene(url: url, options: [.checkConsistency: true]) else { return nil }
            let node = model.rootNode
            node.name = file
            return node
        }
    }

    let content: Content
    let origin: CampusCoordinate
    let projection: CampusMapProjection
    let dark: Bool

    final class Coordinator {
        let camera = SCNNode()
        let ambient = SCNNode()
        let sun = SCNNode()
        let fill = SCNNode()
        var contentID: ObjectIdentifier?
        var dark: Bool?

        init() {
            camera.camera = SCNCamera()
            camera.camera?.wantsHDR = false
            ambient.light = SCNLight()
            ambient.light?.type = .ambient
            sun.light = SCNLight()
            sun.light?.type = .directional
            sun.position = SCNVector3(-220, 360, 260)
            sun.look(at: SCNVector3Zero)
            fill.light = SCNLight()
            fill.light?.type = .directional
            fill.position = SCNVector3(240, 180, -220)
            fill.look(at: SCNVector3Zero)
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView(frame: .zero)
        view.backgroundColor = .clear
        view.isOpaque = false
        view.isUserInteractionEnabled = false
        view.preferredFramesPerSecond = 30
        view.antialiasingMode = .multisampling2X
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        let coordinator = context.coordinator
        let contentID = ObjectIdentifier(content)
        if coordinator.contentID != contentID {
            coordinator.contentID = contentID
            coordinator.dark = nil
            let scene = SCNScene()
            scene.background.contents = UIColor.clear
            for node in [coordinator.camera, coordinator.ambient, coordinator.sun, coordinator.fill] + content.groups {
                scene.rootNode.addChildNode(node)
            }
            view.scene = scene
            view.pointOfView = coordinator.camera
        }

        SCNTransaction.begin()
        SCNTransaction.animationDuration = 0
        setCamera(coordinator.camera)
        if coordinator.dark != dark {
            coordinator.dark = dark
            applyLighting(coordinator)
        }

        for node in content.groups {
            switch node.name {
            case "closeup": node.isHidden = projection.zoom < 1.52
            case "outdoor": node.isHidden = !dark && projection.zoom < 1.52
            case "jia", "jing", "qian": node.isHidden = projection.zoom < 2.14
            case "evening": node.isHidden = !dark
            case "xiyuan-night": node.isHidden = !dark
            default: break
            }
        }
        SCNTransaction.commit()
        view.setNeedsDisplay()
    }

    private func applyLighting(_ coordinator: Coordinator) {
        coordinator.ambient.light?.color = color(dark ? 0x7ca2d6 : 0xf4f9ff)
        coordinator.ambient.light?.intensity = dark ? (content.replacesAllBuildings ? 510 : 552) : 1050
        coordinator.sun.light?.color = color(dark ? 0x9ec0f2 : 0xfffaf0)
        coordinator.sun.light?.intensity = dark ? (content.replacesAllBuildings ? 390 : 432) : 810
        coordinator.fill.light?.color = color(dark ? 0x43628e : 0xdceaff)
        coordinator.fill.light?.intensity = dark ? (content.replacesAllBuildings ? 210 : 228) : 372

        if !content.replacesAllBuildings {
            if dark {
                coordinator.ambient.light?.color = color(0x5e82be)
                coordinator.sun.light?.color = color(0x8cb2ec)
                coordinator.fill.light?.color = color(0x365586)
            }
            XiyuanNightScene.applyWindowLighting(to: content.groups, dark: dark)
        }

        if let water = content.groups.first(where: { $0.name == "water" }) {
            water.position.y = 0.04
            water.enumerateChildNodes { node, _ in
                for material in node.geometry?.materials ?? [] {
                    material.diffuse.contents = color(dark ? 0x165173 : 0x52a8ca)
                    material.roughness.contents = 0.45
                    material.metalness.contents = 0.05
                }
            }
        }
    }

    private func color(_ rgb: UInt32) -> UIColor {
        UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255, alpha: 1)
    }

    private func setCamera(_ node: SCNNode) {
        let size = projection.size
        guard projection.scale > 0, size.width > 0, size.height > 0 else { return }

        // Use the Canvas map's projected center, pitch and bearing for the native models.
        // GLB assets and USD stages use meters, with +X east, +Y up and +Z south.
        let pixelDistance = size.height * 1.9
        let cameraDistance = Float(pixelDistance / projection.scale)
        let center = SIMD3<Float>(
            Float((projection.center.lng - origin.lng) * projection.metersPerLongitude),
            0,
            Float((origin.lat - projection.center.lat) * 111_320)
        )
        let sp = Float(projection.sinPitch), cp = Float(projection.cosPitch)
        let sb = Float(projection.sinBearing), cb = Float(projection.cosBearing)
        let right = SIMD3<Float>(cb, 0, -sb)
        let up = SIMD3<Float>(-cp * sb, sp, -cp * cb)
        let back = SIMD3<Float>(sp * sb, cp, sp * cb)
        let position = center + back * cameraDistance
        node.simdTransform = simd_float4x4(columns: (
            SIMD4(right, 0), SIMD4(up, 0), SIMD4(back, 0), SIMD4(position, 1)
        ))

        let shiftX = Float(2 * projection.pan.width / size.width)
        let shiftY = Float(0.06 - 2 * projection.pan.height / size.height)
        let near = max(1, cameraDistance * 0.24)
        let far = cameraDistance + 6_000
        let matrix = simd_float4x4(columns: (
            SIMD4(Float(2 * pixelDistance / size.width), 0, 0, 0),
            SIMD4(0, Float(2 * pixelDistance / size.height), 0, 0),
            SIMD4(-shiftX, -shiftY, (far + near) / (near - far), -1),
            SIMD4(0, 0, 2 * far * near / (near - far), 0)
        ))
        node.camera?.projectionTransform = SCNMatrix4(matrix)
    }
}
#endif
