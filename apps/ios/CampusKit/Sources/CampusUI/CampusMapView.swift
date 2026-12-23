import SwiftUI
import CampusDesign
import CampusCore

enum CampusMapMode: String, CaseIterable {
    case oblique = "2.5D", perspective = "3D", flat = "2D"

    var pitch: Double {
        switch self {
        case .oblique: return 26
        case .perspective: return 50
        case .flat: return 0
        }
    }

    var bearing: Double { self == .perspective ? -16 : 0 }

    var next: Self {
        switch self {
        case .oblique: return .perspective
        case .perspective: return .flat
        case .flat: return .oblique
        }
    }
}

public struct CampusMapCanvas: View {
    @Environment(\.theme) private var theme
    let data: CampusMapData
    let places: [CampusPlace]
    let selected: CampusPlace?
    let mode: CampusMapMode
    let userLocation: CampusCoordinate?
    let locationAccuracy: Double?
    let locateRequest: Int
    let onSelect: (CampusPlace) -> Void
    let onTapEmpty: () -> Void

    @State private var focusedCoordinate: CampusCoordinate?
    @State private var zoom: CGFloat
    @State private var pan: CGSize
    @GestureState private var pinch: MagnifyGesture.Value?
    @GestureState private var drag: CGSize = .zero
    #if os(iOS)
    @StateObject private var modelStore = CampusMapModelStore()
    #endif

    init(data: CampusMapData, places: [CampusPlace], selected: CampusPlace?, mode: CampusMapMode,
         userLocation: CampusCoordinate?, locationAccuracy: Double?, locateRequest: Int,
         onSelect: @escaping (CampusPlace) -> Void, onTapEmpty: @escaping () -> Void) {
        self.data = data
        self.places = places
        self.selected = selected
        self.mode = mode
        self.userLocation = userLocation
        self.locationAccuracy = locationAccuracy
        self.locateRequest = locateRequest
        self.onSelect = onSelect
        self.onTapEmpty = onTapEmpty
        _zoom = State(initialValue: data.id == "kaiyuan" ? 1.60 : 1)
        _pan = State(initialValue: data.id == "kaiyuan" ? CGSize(width: 0, height: -79) : .zero)
    }

    private static let landmarks: Set<String> = [
        "图书馆", "公教1教学楼", "公教3教学楼", "公教5教学楼", "博园", "工科2号楼", "工科1号楼", "工科6号楼",
        "体育馆", "新体育馆", "开元会议中心", "文科1号楼", "致远楼", "农医教学楼", "工程试验中心", "龙门实验室",
        "菁园餐厅", "嘉园餐厅", "乾元餐厅", "校医院", "嘉园17号楼", "菁园15号楼",
        "3号楼", "2号楼", "1号楼", "10号楼", "9号楼", "4号楼", "5号楼", "南苑餐厅", "北苑餐厅",
        "科大游泳馆", "南九音乐厅", "中国轴承陈列馆"
    ]
    private static let overview = ["图书馆", "文科1号楼", "嘉园餐厅", "嘉园17号楼", "公教1教学楼", "博园",
                                   "致远楼", "农医教学楼", "新体育馆", "龙门实验室", "菁园15号楼", "开元校区北门"]

    public var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let scale = clampedZoom(zoom * (pinch?.magnification ?? 1))
            let dragged = CGSize(width: pan.width + drag.width, height: pan.height + drag.height)
            let anchored = pinch.map { anchoredPan(dragged, at: $0.startLocation, in: size, targetZoom: scale) } ?? dragged
            let offset = boundedPan(anchored, in: size, zoom: scale)
            let projection = CampusMapProjection(
                data: data, mode: mode, center: focusedCoordinate ?? data.center,
                zoom: scale, pan: offset, size: size
            )
            let placeHeights = Dictionary(data.buildings.compactMap { building in
                building.id.map { ($0, building.height) }
            }, uniquingKeysWith: max)

            ZStack {
                Canvas { context, _ in
                    drawMap(in: context, projection: projection)
                }
                .accessibilityHidden(true)
                .gesture(SpatialTapGesture().onEnded { tap in
                    if let building = hitBuilding(at: tap.location, projection: projection) {
                        onSelect(building)
                    } else {
                        onTapEmpty()
                    }
                })

                #if os(iOS)
                if mode == .perspective, let models = modelStore.content {
                    CampusMapModels(content: models, origin: data.center, projection: projection, dark: theme.isDark)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
                #endif

                ForEach(visibleLabels(projection: projection, heights: placeHeights)) { label in
                    Button {
                        onSelect(label.place)
                    } label: {
                        if label.place.id == selected?.id {
                            marker(label.place)
                        } else if label.named {
                            HStack(spacing: 5) {
                                Circle().fill(markerColor(label.place)).frame(width: 6, height: 6)
                                Text(label.place.name).lineLimit(1)
                                if label.place.category != "gate", let badge = label.place.badge {
                                    Text(badge).foregroundStyle(theme.iris)
                                }
                            }
                            .font(.system(size: 10.5, weight: .semibold)).foregroundStyle(theme.ink)
                            .padding(.horizontal, 7).frame(height: 24)
                            .background(theme.card, in: Capsule())
                            .shadow(color: .black.opacity(theme.isDark ? 0.22 : 0.10), radius: 2, x: 0, y: 1)
                        } else {
                            Circle().fill(markerColor(label.place)).frame(width: 9, height: 9)
                                .overlay(Circle().strokeBorder(theme.card, lineWidth: 1.1))
                                .frame(width: 27, height: 27)
                                .contentShape(Circle())
                        }
                    }
                    .buttonStyle(.plain)
                    .position(label.position)
                    .accessibilityLabel([label.place.name, label.place.badge].compactMap { $0 }.joined(separator: " "))
                    .accessibilityIdentifier("map-place-\(label.place.name)")
                }

                if let userLocation,
                   data.contains(lng: userLocation.lng, lat: userLocation.lat) {
                    let position = projection.point(at: userLocation)
                    let longitudePerMeter = 1 / (111_320 * cos(userLocation.lat * .pi / 180))
                    let edge = projection.point(at: (userLocation.lng + max(8, locationAccuracy ?? 8) * longitudePerMeter,
                                                     userLocation.lat))
                    let diameter = max(20, 2 * hypot(edge.x - position.x, edge.y - position.y))
                    Circle()
                        .strokeBorder(Color.blue.opacity(0.28), lineWidth: 0.8)
                        .background(Color.blue.opacity(0.14), in: Circle())
                        .frame(width: diameter, height: diameter)
                        .position(position)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                    Circle()
                        .fill(Color(hex: "#3b82f6"))
                        .overlay(Circle().strokeBorder(Color.white, lineWidth: 2))
                        .frame(width: 14, height: 14)
                        .position(position)
                        .allowsHitTesting(false)
                        .accessibilityLabel("当前位置")
                        .accessibilityIdentifier("campus-location-fix")
                }
            }
            .frame(width: size.width, height: size.height)
            .clipped()
            .simultaneousGesture(DragGesture(minimumDistance: 8)
                .updating($drag) { value, state, _ in state = value.translation }
                .onEnded { value in
                    pan = boundedPan(CGSize(width: pan.width + value.translation.width,
                                           height: pan.height + value.translation.height), in: size, zoom: zoom)
                }
            )
            .simultaneousGesture(MagnifyGesture()
                .updating($pinch) { value, state, _ in state = value }
                .onEnded { value in
                    let target = clampedZoom(zoom * value.magnification)
                    pan = boundedPan(anchoredPan(pan, at: value.startLocation, in: size, targetZoom: target), in: size, zoom: target)
                    zoom = target
                }
            )
        }
        .onChange(of: selected?.id, initial: true) { _, _ in
            guard let selected else { return }
            focus(on: (selected.lng, selected.lat))
        }
        .onChange(of: locateRequest, initial: true) { _, request in
            guard selected == nil, request > 0, let userLocation,
                  data.contains(lng: userLocation.lng, lat: userLocation.lat) else { return }
            focus(on: userLocation)
        }
        #if os(iOS)
        .task(id: mode == .perspective) {
            if mode == .perspective { await modelStore.load(kaiyuan: data.id == "kaiyuan") }
        }
        #endif
    }

    private func focus(on coordinate: CampusCoordinate) {
        focusedCoordinate = coordinate
        zoom = max(zoom, 2)
        pan = .zero
    }

    private func clampedZoom(_ value: CGFloat) -> CGFloat { min(8, max(0.85, value)) }

    private func anchoredPan(_ pan: CGSize, at point: CGPoint, in size: CGSize, targetZoom: CGFloat) -> CGSize {
        let x = point.x - size.width / 2 - pan.width
        let y = point.y - size.height * 0.47 - pan.height
        let distance = max(1, size.height * 1.9)
        let slope = tan(mode.pitch * .pi / 180)
        let inverseDepth = min(distance * 0.75, y * slope * distance / max(distance * 0.25, distance + y * slope))
        let ratio = targetZoom / zoom
        let factor = ratio * max(distance * 0.25, distance - inverseDepth) / max(distance * 0.25, distance - ratio * inverseDepth)
        return CGSize(width: pan.width + x * (1 - factor), height: pan.height + y * (1 - factor))
    }

    private func boundedPan(_ value: CGSize, in size: CGSize, zoom: CGFloat) -> CGSize {
        let horizontalLimit = size.width * zoom * 0.6
        let verticalLimit = size.height * zoom * 0.36
        return CGSize(width: min(horizontalLimit, max(-horizontalLimit, value.width)),
                      height: min(verticalLimit, max(-verticalLimit, value.height)))
    }

    private struct Label: Identifiable {
        let place: CampusPlace
        let position: CGPoint
        let named: Bool
        var id: String { place.id }
    }

    private func visibleLabels(projection: CampusMapProjection, heights: [String: Double]) -> [Label] {
        let visibleArea = CGRect(origin: .zero, size: projection.size).insetBy(dx: 3, dy: 3)
        let named = places.filter { $0.isCampusPoi || Self.landmarks.contains($0.name) }
        let featured = Self.overview.compactMap { name in named.first { $0.name == name } }
        let detailZoom: CGFloat = data.id == "kaiyuan" ? 1.95 : 1.35
        let remaining = named + places.filter {
            ["teaching", "sports", "library", "dining", "lab"].contains($0.category) || projection.zoom >= detailZoom
        }
        let candidates = (selected.map { [$0] } ?? []) + featured + remaining
        var occupied: [CGRect] = []
        var seen: Set<String> = []
        return candidates.compactMap { place in
            guard seen.insert(place.id).inserted else { return nil }
            let height = mode == .flat ? 0 : heights[place.id, default: 0]
            let position = projection.point(at: (place.lng, place.lat), height: height)
            let width = CGFloat(place.name.count) * 11 + CGFloat(place.badge?.count ?? 0) * 6 + 27
            let isFeatured = Self.overview.contains(place.name)
            let offsets: [CGSize] = isFeatured ? [.zero, .init(width: 0, height: -26), .init(width: 0, height: 26),
                                                   .init(width: -32, height: 0), .init(width: 32, height: 0),
                                                   .init(width: 0, height: -48), .init(width: 0, height: 48)] : [.zero]
            for offset in offsets {
                let center = CGPoint(x: position.x + offset.width, y: position.y + offset.height)
                let capsule = CGRect(x: center.x - width / 2, y: center.y - 13, width: width, height: 26)
                if place.id == selected?.id || (visibleArea.contains(capsule) && !occupied.contains { $0.intersects(capsule) }) {
                    occupied.append(capsule)
                    return Label(place: place, position: center, named: true)
                }
            }
            let dot = CGRect(x: position.x - 10, y: position.y - 10, width: 20, height: 20)
            guard visibleArea.contains(dot), !occupied.contains(where: { $0.intersects(dot) }) else { return nil }
            occupied.append(dot)
            return Label(place: place, position: position, named: false)
        }
    }

    private func markerColor(_ place: CampusPlace) -> Color {
        switch place.category {
        case "gate", "library": return theme.hueBlue
        case "charger", "bath": return theme.hueTeal
        case "sports": return theme.statusAvailable
        case "express", "dining": return theme.hueApricot
        case "lab": return theme.irisPale
        case "dorm": return theme.grey
        default: return theme.iris
        }
    }

    private func hitBuilding(at point: CGPoint, projection: CampusMapProjection) -> CampusPlace? {
        let byID = Dictionary(places.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        for building in sortedBuildings(projection).reversed() {
            guard let id = building.id, let place = byID[id] else { continue }
            let height = mode == .flat ? 0 : building.height
            if projection.path(building.rings, height: height).contains(point, eoFill: true) ||
                projection.path(building.rings).contains(point, eoFill: true) {
                return place
            }
        }
        return nil
    }

    private func marker(_ place: CampusPlace) -> some View {
        let isSelected = place.id == selected?.id
        let color = place.isCharger ? theme.hueTeal : place.category == "express" ? theme.hueApricot : theme.iris
        let icon: CampusIconName
        switch place.category {
        case "charger": icon = .bolt
        case "bath": icon = .sun
        default: icon = .pin
        }
        return CampusIcon(icon, size: isSelected ? 15 : 12, color: .white, lineWidth: 2)
            .frame(width: isSelected ? 29 : 22, height: isSelected ? 29 : 22)
            .background(isSelected ? theme.iris : color, in: Circle())
            .overlay(Circle().strokeBorder(.white, lineWidth: 1.5))
            .shadow(color: .black.opacity(0.22), radius: 3, y: 2)
            .frame(width: 38, height: 38)
            .contentShape(Rectangle())
            .overlay(alignment: .bottom) {
                if place.isCharger, let badge = place.badge {
                    Text(badge).font(.system(size: 8, weight: .bold)).foregroundStyle(.white)
                        .padding(.horizontal, 4).padding(.vertical, 2)
                        .background(Color(hex: "#223142"), in: Capsule())
                        .offset(y: 6)
                        .allowsHitTesting(false)
                }
            }
    }

    private func mapColor(_ light: String, _ dark: String) -> Color {
        Color(hex: theme.isDark ? dark : light)
    }

    private func drawMap(in context: GraphicsContext, projection: CampusMapProjection) {
        let detailed = mode == .perspective
        let background = detailed ? mapColor("#dbe6de", "#172a32") : mapColor("#edf2f7", "#111b28")
        let campusColor = detailed ? mapColor("#cde0cb", "#243e44") : mapColor("#f1f5f9", "#192738")
        context.fill(Path(CGRect(origin: .zero, size: projection.size)), with: .color(background))

        for area in data.grounds {
            let path = projection.path(area.rings)
            context.fill(path, with: .color(campusColor), style: FillStyle(eoFill: true))
            context.stroke(path, with: .color(mapColor("#c4d0df", "#314763")), lineWidth: 1.2)
        }
        for area in data.surfaces where area.kind != "bridge" {
            let color: Color
            switch area.kind {
            case "parking": color = mapColor("#e4e8ee", "#203044")
            case "residential": color = mapColor("#eaedf2", "#1b2839")
            default: color = mapColor("#e9e6df", "#223146")
            }
            context.fill(projection.path(area.rings), with: .color(color), style: FillStyle(eoFill: true))
        }
        for area in data.green {
            let color: Color
            switch area.kind {
            case "track": color = mapColor("#df9f92", "#3d2f3a")
            case "pitch": color = mapColor("#9ed8b8", "#1b474d")
            case "stadium": color = mapColor("#d7e3dc", "#362e3a")
            case "bleachers": color = mapColor("#dfe4ec", "#2c3d52")
            case "island": color = mapColor("#bce0b6", "#16453c")
            default: color = detailed ? mapColor("#bcd7b8", "#214242") : mapColor("#ccead4", "#113c34")
            }
            let path = projection.path(area.rings)
            context.fill(path, with: .color(color), style: FillStyle(eoFill: true))
            if ["track", "pitch", "stadium"].contains(area.kind) {
                context.stroke(path, with: .color(mapColor("#ffffff", "#4c8f99").opacity(0.55)), lineWidth: 0.8)
            }
        }
        for area in data.water {
            let path = projection.path(area.rings)
            context.fill(path, with: .color(detailed ? mapColor("#55aacb", "#174969") : mapColor("#96cef7", "#113357")),
                         style: FillStyle(eoFill: true))
            context.stroke(path, with: .color(mapColor("#6db3e6", "#2d5c8a")), lineWidth: 0.65)
        }
        drawRoads(in: context, projection: projection)
        for area in data.surfaces where area.kind == "bridge" {
            context.fill(projection.path(area.rings), with: .color(mapColor("#ece4d5", "#3e5370")), style: FillStyle(eoFill: true))
        }

        for building in sortedBuildings(projection) where !hasModel(for: building) {
            drawBuilding(building, in: context, projection: projection)
        }
        if mode != .flat {
            for roof in data.roofs where !hasModel(for: roof) {
                context.fill(projection.path(roof.rings, height: max(roof.base, roof.height)),
                             with: .color(roofColor(roof)), style: FillStyle(eoFill: true))
            }
        }
    }

    private func hasModel(for building: CampusPolygon) -> Bool {
        #if os(iOS)
        if mode == .perspective, let content = modelStore.content {
            return content.replacesAllBuildings || building.id.map(content.coverage.contains) == true
        }
        #endif
        return false
    }

    private func drawRoads(in context: GraphicsContext, projection: CampusMapProjection) {
        for road in data.roads {
            let path = projection.line(road.coords)
            let width: CGFloat
            let color: Color
            switch road.kind {
            case "major":
                width = 4.5
                color = mapColor("#ffffff", "#2e435e")
            case "campus":
                width = 2.2
                color = mapColor("#ffffff", "#26384f")
            default:
                width = 1.0
                color = mapColor("#f8f9fb", "#213044")
            }
            let lineWidth = width * min(3, 0.72 + projection.zoom * 0.28)
            context.stroke(path, with: .color(mapColor("#cfd8e3", "#0d1520").opacity(0.75)),
                           style: StrokeStyle(lineWidth: lineWidth + 1, lineCap: .round, lineJoin: .round))
            context.stroke(path, with: .color(color),
                           style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round))
            if road.kind == "major", projection.zoom >= 1.35 {
                context.stroke(path, with: .color(mapColor("#d4dde8", "#557091")),
                               style: StrokeStyle(lineWidth: 0.7, dash: [4, 4]))
            }
        }
    }

    private func sortedBuildings(_ projection: CampusMapProjection) -> [CampusPolygon] {
        guard mode != .flat else { return data.buildings }
        return data.buildings.map { building in
            let vertices = building.rings[0]
            let depth = vertices.reduce(0.0) { $0 + projection.depth(at: $1) } / Double(vertices.count)
            return (building, depth)
        }.sorted { $0.1 < $1.1 }.map(\.0)
    }

    private func drawBuilding(_ building: CampusPolygon, in context: GraphicsContext, projection: CampusMapProjection) {
        let height = mode == .flat ? 0 : building.height
        let bottom = projection.path(building.rings)
        let top = projection.path(building.rings, height: height)
        let isSelected = selected != nil && building.id == selected?.id
        let color = isSelected ? mapColor("#8a83f5", "#a6a0ff") : roofColor(building)
        if height > 0 {
            context.fill(bottom.offsetBy(dx: 2.2, dy: 2.8), with: .color(.black.opacity(theme.isDark ? 0.23 : 0.09)),
                         style: FillStyle(eoFill: true))
            for ring in building.rings {
                let vertices = ring.map { projection.point(at: $0) }
                let raised = ring.map { projection.point(at: $0, height: height) }
                var walls = Path()
                for index in 1..<ring.count {
                    walls.move(to: vertices[index - 1])
                    walls.addLine(to: vertices[index])
                    walls.addLine(to: raised[index])
                    walls.addLine(to: raised[index - 1])
                    walls.closeSubpath()
                }
                let wall = isSelected ? mapColor("#635be2", "#7e76f7") : wallColor(building)
                let bounds = walls.boundingRect
                context.fill(walls, with: .color(wall))
                context.fill(walls, with: .linearGradient(Gradient(colors: [.clear, .black.opacity(0.16)]),
                                                          startPoint: CGPoint(x: bounds.midX, y: bounds.minY),
                                                          endPoint: CGPoint(x: bounds.midX, y: bounds.maxY)))
            }
        }
        context.fill(top, with: .color(color), style: FillStyle(eoFill: true))
        let border = isSelected ? theme.iris : mapColor("#9aa8b7", "#9eb4cf").opacity(0.25)
        context.stroke(top, with: .color(border), lineWidth: isSelected ? 1.2 : 0.5)
    }

    private func roofColor(_ building: CampusPolygon) -> Color {
        if building.context { return mapColor("#e4e8ef", "#202c3d") }
        switch building.category {
        case "teaching": return mapColor("#cad6f6", "#3b5073")
        case "lab": return mapColor("#dcd1f2", "#4a4070")
        case "library": return mapColor("#bce0fa", "#2c5a80")
        case "dining": return mapColor("#f4d9b5", "#5e4c3a")
        case "sports": return mapColor("#c4e6d8", "#2c5a50")
        case "bath": return mapColor("#bfe8ec", "#2b5663")
        case "dorm": return mapColor("#efede8", "#2a384d")
        default: return mapColor("#e6e4de", "#34445c")
        }
    }

    private func wallColor(_ building: CampusPolygon) -> Color {
        if building.context { return mapColor("#e4e8ef", "#202c3d") }
        switch building.category {
        case "teaching": return mapColor("#dce4fa", "#314463")
        case "lab": return mapColor("#e7dff6", "#3e365c")
        case "library": return mapColor("#cfe7fa", "#264969")
        case "dining": return mapColor("#fae6cb", "#4d3f32")
        case "sports": return mapColor("#d2ede1", "#244a44")
        case "bath": return mapColor("#d2f0f2", "#244854")
        case "dorm": return mapColor("#efede8", "#2a384d")
        default: return mapColor("#e4e8ef", "#202c3d")
        }
    }
}

public extension CampusMapCanvas {
    init(places: [CampusPlace], selectedId: String?, onSelect: @escaping (CampusPlace) -> Void,
         onTapEmpty: @escaping () -> Void = {}) {
        self.init(data: .shared, places: places, selected: places.first { $0.id == selectedId },
                  mode: .flat, userLocation: nil, locationAccuracy: nil, locateRequest: 0, onSelect: onSelect, onTapEmpty: onTapEmpty)
    }
}

struct CampusMapProjection {
    let center: CampusCoordinate
    let zoom: CGFloat
    let pan: CGSize
    let size: CGSize
    let scale: Double
    let metersPerLongitude: Double
    let sinPitch: Double
    let cosPitch: Double
    let sinBearing: Double
    let cosBearing: Double

    init(data: CampusMapData, mode: CampusMapMode, center: CampusCoordinate, zoom: CGFloat, pan: CGSize, size: CGSize) {
        self.center = center
        self.zoom = zoom
        self.pan = pan
        self.size = size
        metersPerLongitude = 111_320 * cos(data.center.lat * .pi / 180)
        sinPitch = sin(mode.pitch * .pi / 180)
        cosPitch = cos(mode.pitch * .pi / 180)
        sinBearing = sin(-mode.bearing * .pi / 180)
        cosBearing = cos(-mode.bearing * .pi / 180)
        let bounds = data.bounds
        let width = (bounds.maxLng - bounds.minLng) * metersPerLongitude
        let height = (bounds.maxLat - bounds.minLat) * 111_320
        scale = Double(zoom) * min(size.width / max(width, 1), size.height * 0.75 / max(height, 1)) * 1.05
    }

    func depth(at coordinate: CampusCoordinate) -> Double {
        axes(at: coordinate).south
    }

    private func axes(at coordinate: CampusCoordinate) -> (east: Double, south: Double) {
        let east = (coordinate.lng - center.lng) * metersPerLongitude
        let south = (center.lat - coordinate.lat) * 111_320
        return (east * cosBearing - south * sinBearing, east * sinBearing + south * cosBearing)
    }

    func point(at coordinate: CampusCoordinate, height: Double = 0) -> CGPoint {
        let axes = axes(at: coordinate)
        let cameraDistance = max(1, size.height * 1.9)
        let depth = (axes.south * sinPitch + height * cosPitch) * scale
        let perspective = cameraDistance / max(cameraDistance * 0.25, cameraDistance - depth)
        return CGPoint(
            x: size.width / 2 + pan.width + axes.east * scale * perspective,
            y: size.height * 0.47 + pan.height + (axes.south * cosPitch - height * sinPitch) * scale * perspective
        )
    }

    func path(_ rings: [[CampusCoordinate]], height: Double = 0) -> Path {
        var path = Path()
        for ring in rings {
            guard let first = ring.first else { continue }
            path.move(to: point(at: first, height: height))
            for coordinate in ring.dropFirst() {
                path.addLine(to: point(at: coordinate, height: height))
            }
            path.closeSubpath()
        }
        return path
    }

    func line(_ coordinates: [CampusCoordinate]) -> Path {
        Path { path in
            guard let first = coordinates.first else { return }
            path.move(to: point(at: first))
            for coordinate in coordinates.dropFirst() { path.addLine(to: point(at: coordinate)) }
        }
    }
}
