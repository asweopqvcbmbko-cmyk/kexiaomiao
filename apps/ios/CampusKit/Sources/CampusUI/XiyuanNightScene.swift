#if os(iOS)
import CoreGraphics
import SceneKit
import UIKit

enum XiyuanNightScene {

    // Meter offsets from the upstream Xiyuan map origin.
    private static let streetlights: [(Float, Float)] = [
        (-315.9, 297.5), (-285.1, 308.5), (-254.3, 319.3), (-223.6, 329.8),
        (-193.8, 340.1), (-165.1, 350.2), (-136.4, 360.3), (-107.6, 370.4),
        (-78.9, 380.5), (-306.9, 36.5), (-297.2, 8.3), (-287.6, -19.9),
        (-277.9, -48.1), (-267.3, -78.8), (-255.8, -111.9), (-244.2, -145.0),
        (105.9, -68.1), (63.1, -82.5), (27.6, -94.6), (-6.0, -106.1),
        (-37.6, -117.0), (-69.3, -127.9), (-101.0, -138.8), (-132.7, -149.5),
        (61.7, -56.9), (87.8, -48.1), (118.7, -37.8), (149.7, -27.5),
        (180.6, -17.1), (211.5, -6.8), (240.6, 3.2), (267.9, 13.0),
        (295.1, 22.8), (282.1, -8.2), (253.5, -18.1), (-270.8, -98.6),
        (-225.0, -156.8), (-198.2, -147.1), (-171.4, -137.5), (-144.6, -127.9),
        (-116.2, -117.9), (-86.1, -107.6), (-56.1, -97.3), (-234.7, -172.3),
        (-226.4, -196.7), (-217.2, -224.1), (-208.0, -251.6), (-198.7, -279.0),
        (-157.1, -157.8), (-186.6, -167.9), (-216.2, -177.9), (215.6, -31.1),
        (181.7, -42.6), (147.9, -54.1), (-19.7, -84.9), (26.3, -69.1),
        (-254.7, -190.9), (-282.4, -200.4), (-310.1, -209.8), (-92.0, -196.0),
        (-74.0, -202.0), (-104.0, 36.0), (-82.0, 29.0), (65.0, -28.0),
        (50.0, 12.0), (34.0, 56.0), (18.0, 96.0), (-155.0, 222.0),
        (-178.0, 228.0), (16.0, -224.0), (32.0, -230.0),
    ]
    private static let plazaWashes: [(Float, Float, CGFloat)] = [
        (-83.0, -199.0, 44.0), (-93.0, 34.0, 38.0), (26.0, 96.0, 46.0), (-130.0, 268.0, 44.0),
        (73.2, -54.2, 34.0), (22.6, -226.0, 32.0),
    ]
    private static let snackStreet: [(Float, Float)] = [
        (102.0, -375.0), (98.0, -363.0), (93.8, -350.6), (89.6, -337.9),
        (85.3, -325.2), (81.0, -312.4), (76.8, -299.7), (72.6, -287.3),
        (68.5, -275.1), (76.6, -203.8), (71.3, -189.9), (65.7, -175.0),
        (59.9, -159.1), (81.4, -216.9), (85.5, -229.0), (41.7, -335.5),
        (46.0, -348.4), (50.4, -361.3), (54.7, -374.2),
    ]

    static func makeLights() -> SCNNode {
        let root = SCNNode()
        root.name = "xiyuan-night"
        root.isHidden = true
        let solid = SCNNode()
        let pole = SCNCylinder(radius: 0.13, height: 5.2)
        pole.radialSegmentCount = 6
        pole.firstMaterial?.diffuse.contents = color(0x26313d)
        let bulb = sphere(radius: 0.48, rgb: 0xffe2a8)
        let lantern = sphere(radius: 0.62, rgb: 0xff7b3a)
        let glow = makeGlow()
        let pool = glowPlane(diameter: 17.5, tint: 0xffc978, alpha: 0.80, image: glow)
        let snackPool = glowPlane(diameter: 16, tint: 0xff8c42, alpha: 0.62, image: glow)
        for (east, south) in streetlights {
            add(pole, to: solid, east, 2.6, south)
            add(bulb, to: solid, east, 5.35, south)
            addPool(pool, to: root, east, 0.25, south)
        }
        for (east, south, diameter) in plazaWashes {
            let wash = glowPlane(diameter: diameter, tint: 0xffc670, alpha: 0.36, image: glow)
            addPool(wash, to: root, east, 0.30, south)
        }
        for (east, south) in snackStreet {
            add(lantern, to: solid, east - 4.2, 4.4, south).scale.y = 1.25
            add(lantern, to: solid, east + 4.2, 4.4, south).scale.y = 1.25
            addPool(snackPool, to: root, east, 0.28, south)
        }
        root.addChildNode(solid.flattenedClone())
        return root
    }

    static func applyWindowLighting(to groups: [SCNNode], dark: Bool) {
        var updated: Set<ObjectIdentifier> = []
        for group in groups where group.name != "xiyuan-night" {
            group.enumerateChildNodes { node, _ in
                for material in node.geometry?.materials ?? [] {
                    guard let name = material.name?.lowercased(),
                          updated.insert(ObjectIdentifier(material)).inserted else { continue }
                    if ["glass", "window", "door", "entry", "curtain"].contains(where: { name.contains($0) }) {
                        let entry = name.contains("entry") || name.contains("door")
                        material.shaderModifiers = dark ? [.surface: windowShader(entry: entry)] : nil
                    } else if name.contains("skyblue") || name.contains("roof_blue") {
                        material.emission.contents = color(dark ? 0x1b5280 : 0)
                        material.emission.intensity = dark ? 0.52 : 0
                    } else if name.contains("gatesignblue") {
                        material.emission.contents = color(dark ? 0x3b82f6 : 0)
                        material.emission.intensity = dark ? 1.45 : 0
                    } else if ["signgold", "signaccent", "westsigngold"].contains(where: { name.contains($0) }) {
                        material.emission.contents = color(dark ? 0xe6a84c : 0)
                        material.emission.intensity = dark ? 1.05 : 0
                    } else if name.contains("poolwater") {
                        material.emission.contents = color(dark ? 0x0ea5e9 : 0x0284c7)
                        material.emission.intensity = dark ? 0.72 : 0.12
                    }
                }
            }
        }
    }

    private static func windowShader(entry: Bool) -> String {
        """
        vec3 world = (u_inverseViewTransform * vec4(_surface.position, 1.0)).xyz;
        vec3 room = floor(vec3((world.x + 512.0) / 3.4,
                              max(0.0, world.y) / 3.6, (world.z + 512.0) / 3.4));
        vec3 h = fract(room * 0.3183099 + vec3(0.11, 0.17, 0.23)) * 17.0;
        float occupancy = fract(h.x * h.y * h.z * (h.x + h.y + h.z));
        vec3 tintCell = fract((room + vec3(19.3, 7.1, 31.7)) * 0.3183099 + vec3(0.11, 0.17, 0.23)) * 17.0;
        float tone = fract(tintCell.x * tintCell.y * tintCell.z * (tintCell.x + tintCell.y + tintCell.z));
        float lobby = max(1.0 - step(4.6, world.y), \(entry ? "1.0" : "0.0"));
        float lit = step(mix(0.38, 0.16, lobby), occupancy);
        float height = 0.54 + 0.46 * smoothstep(0.10, 0.88, fract(max(0.0, world.y) / 3.6));
        float variation = 0.85 + 0.15 * sin((world.x + world.z) * 1.45 + tone * 6.2831);
        vec3 tint = tone < 0.42
          ? mix(vec3(1.0, 0.65, 0.28), vec3(1.0, 0.82, 0.50), tone / 0.42)
          : mix(vec3(1.0, 0.82, 0.50), vec3(1.0, 0.92, 0.74), (tone - 0.42) / 0.58);
        float boost = mix(1.18, 1.62, lobby) * (0.78 + 0.44 * occupancy);
        _surface.emission.rgb += mix(vec3(0.025, 0.065, 0.115), tint * height * variation * boost, lit);
        """
    }

    private static func color(_ rgb: UInt32) -> UIColor {
        UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255, alpha: 1)
    }

    private static func sphere(radius: CGFloat, rgb: UInt32) -> SCNSphere {
        let shape = SCNSphere(radius: radius)
        shape.segmentCount = 8
        shape.firstMaterial?.lightingModel = .constant
        shape.firstMaterial?.diffuse.contents = color(rgb)
        return shape
    }

    private static func makeGlow() -> CGImage? {
        let space = CGColorSpaceCreateDeviceRGB()
        let colors = [UIColor(red: 1, green: 0.84, blue: 0.55, alpha: 0.66).cgColor,
                      UIColor(red: 1, green: 0.75, blue: 0.41, alpha: 0.32).cgColor,
                      UIColor(red: 1, green: 0.66, blue: 0.30, alpha: 0.09).cgColor,
                      UIColor.clear.cgColor]
        guard let context = CGContext(data: nil, width: 128, height: 128, bitsPerComponent: 8,
                                      bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray,
                                        locations: [0, 0.28, 0.65, 1]) else { return nil }
        let center = CGPoint(x: 64, y: 64)
        context.drawRadialGradient(gradient, startCenter: center, startRadius: 2,
                                   endCenter: center, endRadius: 64, options: .drawsBeforeStartLocation)
        return context.makeImage()
    }

    private static func glowPlane(diameter: CGFloat, tint: UInt32, alpha: CGFloat, image: CGImage?) -> SCNPlane {
        let plane = SCNPlane(width: diameter, height: diameter)
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = image
        material.multiply.contents = color(tint)
        material.blendMode = .add
        material.transparency = image == nil ? 0 : alpha
        material.writesToDepthBuffer = false
        plane.firstMaterial = material
        return plane
    }

    @discardableResult
    private static func add(_ geometry: SCNGeometry, to parent: SCNNode, _ east: Float, _ up: Float, _ south: Float) -> SCNNode {
        let node = SCNNode(geometry: geometry)
        node.simdPosition = SIMD3(east, up, south)
        parent.addChildNode(node)
        return node
    }

    private static func addPool(_ geometry: SCNGeometry, to parent: SCNNode, _ east: Float, _ up: Float, _ south: Float) {
        let node = add(geometry, to: parent, east, up, south)
        node.simdEulerAngles.x = -.pi / 2
        node.renderingOrder = 1
    }
}
#endif
