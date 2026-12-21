import Foundation

public struct CampusPlace: Identifiable, Equatable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let category: String
    public var badge: String?
    public var desc: String?
    public var chargerKey: String?
    public var approximate: Bool
    public let lng: Double
    public let lat: Double

    public var isCharger: Bool { category == "charger" }
    public var isCampusPoi: Bool {
        category == "express" || category == "bath" || category == "charger" || category == "gate"
    }

    public init(id: String, name: String, category: String, lng: Double, lat: Double,
                badge: String? = nil, desc: String? = nil, chargerKey: String? = nil, approximate: Bool = false) {
        self.id = id
        self.name = name
        self.category = category
        self.badge = badge
        self.desc = desc
        self.chargerKey = chargerKey
        self.approximate = approximate
        self.lng = lng
        self.lat = lat
    }
}

public typealias CampusCoordinate = (lng: Double, lat: Double)

public struct CampusPolygon: Sendable {
    public let id: String?
    public let rings: [[CampusCoordinate]]
    public let category: String
    public let kind: String
    public let height: Double
    public let base: Double
    public let context: Bool
}

public struct CampusRoad: Sendable {
    public let kind: String
    public let coords: [CampusCoordinate]
}

/// Offline GeoJSON and points of interest from kexiaomiao v0.3.8 (MIT).
public struct CampusMapData: Sendable {
    public static let shared = CampusMapData(campus: "kaiyuan")
    public static let xiyuan = CampusMapData(campus: "xiyuan")

    public static func map(for campus: String) -> CampusMapData {
        campus == "xiyuan" ? xiyuan : shared
    }

    public static func classroomBuilding(named room: String, preferredCampus: String) -> (campus: String, place: CampusPlace)? {
        let text = room.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
        guard !text.isEmpty else { return nil }
        let detected = CampusGeo.detectCampusFromText(text)
        let preferred = detected ?? (preferredCampus == "xiyuan" ? "xiyuan" : "kaiyuan")
        let campuses = detected == nil ? [preferred, preferred == "xiyuan" ? "kaiyuan" : "xiyuan"] : [preferred]
        for campus in campuses {
            let places = map(for: campus).places.filter { ["teaching", "lab", "library"].contains($0.category) }
            let normalized = classroomName(text)
            // Match full landmarks first. Classroom suffixes frequently omit the word “楼”.
            if let place = places.sorted(by: { $0.name.count > $1.name.count }).first(where: { place in
                if let name = text.range(of: place.name),
                   name.lowerBound == text.startIndex || !text[text.index(before: name.lowerBound)].isNumber {
                    return true
                }
                let building = classroomName(place.name)
                if place.name.hasPrefix("图书馆") { return normalized.contains(building) }
                return normalized == building || normalized.hasPrefix(building + "-") ||
                    (building.first?.isNumber == false && normalized.contains(building + "-"))
            }) {
                return (campus, place)
            }
            let aliases: [(String, String)] = campus == "xiyuan" ? [
                ("机电", "3号楼"), ("车辆|交通", "2号楼"), ("农业装备|农装", "1号楼"), ("软件", "9号楼"),
                ("高端轴承", "高端轴承协同创新中心"), ("齿轮", "齿轮制造工程实验室")
            ] : [
                ("博园", "博园"), ("农医", "农医教学楼"), ("医学", "医学院"),
                ("农.*林|动科", "农、林、动科学院"), ("致远", "致远楼"),
                ("工程试|工程训", "工程试验中心"), ("国际教育", "国际教育学院")
            ]
            if let target = aliases.first(where: { text.range(of: $0.0, options: .regularExpression) != nil })?.1,
               let place = places.first(where: { $0.name == target }) {
                return (campus, place)
            }
            let pattern = campus == "xiyuan" ? #"^(?:教|主楼)?(1[01]|[1-9])(?:-|$)"# : #"(公教[1-5]|工科[1-6]|文科[1-6])(?!\d)"#
            if let match = normalized.range(of: pattern, options: .regularExpression) {
                let key = String(normalized[match]).replacingOccurrences(of: #"^教|^主楼|-$"#, with: "", options: .regularExpression)
                if let place = places.first(where: { classroomName($0.name) == key }) { return (campus, place) }
            }
        }
        return nil
    }

    private static func classroomName(_ name: String) -> String {
        var text = name.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"公共教学楼?"#, with: "公教", options: .regularExpression)
            .replacingOccurrences(of: #"开元|西苑|景华|南院|北院|校区|教学楼|实验楼|号楼|楼|号|\s"#,
                                  with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[—－–]"#, with: "-", options: .regularExpression)
            .replacingOccurrences(of: #"([工文])(?=[一二三四五六1-6])"#, with: "$1科", options: .regularExpression)
        for (index, digit) in "一二三四五六七八九".enumerated() {
            text = text.replacingOccurrences(of: String(digit), with: String(index + 1))
        }
        return text.lowercased()
    }

    public let id: String
    public let bounds: (minLng: Double, minLat: Double, maxLng: Double, maxLat: Double)
    public let center: CampusCoordinate
    public let grounds: [CampusPolygon]
    public let buildings: [CampusPolygon]
    public let roofs: [CampusPolygon]
    public let surfaces: [CampusPolygon]
    public let green: [CampusPolygon]
    public let water: [CampusPolygon]
    public let roads: [CampusRoad]
    public let places: [CampusPlace]

    private static let categoryLabels = [
        "teaching": "教学楼", "lab": "实验 / 中心", "library": "图书馆", "dorm": "学生公寓",
        "dining": "食堂餐厅", "sports": "体育场馆", "admin": "会议 / 行政", "bath": "澡堂 / 浴池",
        "express": "快递站点", "charger": "充电桩", "gate": "校门出入口", "other": "其他设施"
    ]

    private static let areaCenters: [(name: String, coordinate: CampusCoordinate)] = [
        ("小北门", (112.411539, 34.607693)), ("德园", (112.420378, 34.61027)),
        ("嘉园", (112.4104, 34.6054)), ("菁园", (112.413342, 34.597393)), ("乾园", (112.4218, 34.6024))
    ]

    public func categoryLabel(_ category: String) -> String {
        Self.categoryLabels[category] ?? "校园地点"
    }

    public func contains(lng: Double, lat: Double, pad: Double = 0.004) -> Bool {
        lng >= bounds.minLng - pad && lng <= bounds.maxLng + pad &&
        lat >= bounds.minLat - pad && lat <= bounds.maxLat + pad
    }

    /// The map bounds are WGS-84, as are coordinates supplied by Core Location.
    public static func campus(forLocation coordinate: CampusCoordinate, accuracy: Double) -> String? {
        guard accuracy.isFinite, (0...120).contains(accuracy) else { return nil }
        let candidates = [map(for: "kaiyuan"), map(for: "xiyuan")].compactMap { map -> (String, Double)? in
            let bounds = map.bounds
            let nearest = (lng: min(max(coordinate.lng, bounds.minLng), bounds.maxLng),
                           lat: min(max(coordinate.lat, bounds.minLat), bounds.maxLat))
            guard let distance = ChargeRules.haversineMeters(from: coordinate, to: nearest),
                  distance <= min(accuracy, 60) else { return nil }
            return (map.id, distance)
        }
        return candidates.min { $0.1 < $1.1 }?.0
    }

    private init(campus: String) {
        id = campus
        let root = Self.readJSON("\(campus)-campus")
        let fallbackCenter = campus == "xiyuan" ? (112.3674, 34.6634) : (112.4152, 34.6032)
        let limits = root["bounds"] as? [[Double]] ?? []
        let southwest = limits.first.flatMap(Self.coordinate) ?? (fallbackCenter.0 - 0.01, fallbackCenter.1 - 0.01)
        let northeast = limits.last.flatMap(Self.coordinate) ?? (fallbackCenter.0 + 0.01, fallbackCenter.1 + 0.01)
        bounds = (southwest.lng, southwest.lat, northeast.lng, northeast.lat)
        center = (root["center"] as? [Double]).flatMap(Self.coordinate) ?? fallbackCenter

        func features(_ key: String) -> [[String: Any]] {
            (root[key] as? [String: Any])?["features"] as? [[String: Any]] ?? []
        }

        func polygons(_ key: String) -> [CampusPolygon] {
            features(key).flatMap { feature -> [CampusPolygon] in
                let props = feature["properties"] as? [String: Any] ?? [:]
                guard let geometry = feature["geometry"] as? [String: Any] else { return [] }
                let polygons: [[[[Double]]]]
                switch geometry["type"] as? String {
                case "Polygon":
                    polygons = (geometry["coordinates"] as? [[[Double]]]).map { [$0] } ?? []
                case "MultiPolygon":
                    polygons = geometry["coordinates"] as? [[[[Double]]]] ?? []
                default:
                    return []
                }

                return polygons.compactMap { polygon in
                    let rings = polygon.map { $0.compactMap(Self.coordinate) }.filter { $0.count >= 4 }
                    guard !rings.isEmpty else { return nil }
                    return CampusPolygon(
                        id: props["id"] as? String, rings: rings,
                        category: props["category"] as? String ?? "",
                        kind: props["kind"] as? String ?? "",
                        height: (props["height"] as? Double) ?? 0,
                        base: (props["base"] as? Double) ?? 0,
                        context: props["context"] as? Bool ?? false
                    )
                }
            }
        }

        grounds = polygons("campus")
        buildings = polygons("buildings")
        roofs = polygons("roofs")
        surfaces = polygons("surfaces")
        green = polygons("green")
        water = polygons("water")

        let roadOrder = ["path": 0, "campus": 1, "major": 2]
        roads = features("roads").flatMap { feature -> [CampusRoad] in
            let props = feature["properties"] as? [String: Any] ?? [:]
            guard let geometry = feature["geometry"] as? [String: Any] else { return [] }
            let lines: [[[Double]]]
            if let line = geometry["coordinates"] as? [[Double]] {
                lines = [line]
            } else {
                lines = geometry["coordinates"] as? [[[Double]]] ?? []
            }
            let kind = props["kind"] as? String ?? "campus"
            return lines.compactMap { line in
                let coords = line.compactMap(Self.coordinate)
                return coords.count >= 2 ? CampusRoad(kind: kind, coords: coords) : nil
            }
        }.sorted { roadOrder[$0.kind, default: 0] < roadOrder[$1.kind, default: 0] }

        let poiData = Self.readJSON("campus-pois")[campus] as? [[String: Any]] ?? []
        let buildingData = features("buildings").compactMap { $0["properties"] as? [String: Any] }
        places = (poiData + buildingData).compactMap { props in
            guard let id = props["id"] as? String,
                  let name = props["name"] as? String, !name.isEmpty,
                  let center = (props["center"] as? [Double]).flatMap(Self.coordinate) else { return nil }
            return CampusPlace(id: id, name: name, category: props["category"] as? String ?? "other",
                               lng: center.lng, lat: center.lat, badge: props["badge"] as? String,
                               desc: props["desc"] as? String)
        }
    }

    private static func readJSON(_ name: String) -> [String: Any] {
        guard let url = Bundle.module.url(forResource: name, withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
        return root
    }

    private static func coordinate(_ values: [Double]) -> CampusCoordinate? {
        guard values.count >= 2, values[0].isFinite, values[1].isFinite else { return nil }
        return (values[0], values[1])
    }

    public static func chargerCampus(for row: StationRow) -> String {
        if let detected = CampusGeo.detectCampusFromText(row.rawName) { return detected }
        guard let coordinate = ChargeRules.resolveStationCoord(name: row.name, lng: row.lng, lat: row.lat) else {
            return "kaiyuan"
        }
        return xiyuan.contains(lng: coordinate.lng, lat: coordinate.lat) ? "xiyuan" : "kaiyuan"
    }

    public func chargerPlaces(rows: [StationRow], campus: String,
                              calibrated: [String: CampusCoordinate] = CampusGeo.calibratedChargerCenters) -> [CampusPlace] {
        let data = Self.map(for: campus)
        if rows.isEmpty && campus == "kaiyuan" {
            return Self.areaCenters.filter { ["嘉园", "菁园", "乾园"].contains($0.name) }.map { area in
                CampusPlace(id: "poi-charger-\(area.name)", name: "\(area.name)充电桩区", category: "charger",
                            lng: area.coordinate.lng, lat: area.coordinate.lat, badge: "待同步",
                            desc: "\(area.name)宿舍楼周边电动自行车充电点。", approximate: true)
            }
        }

        var used: [String: Int] = [:]
        return rows.sorted { $0.key < $1.key }.compactMap { row in
            guard Self.chargerCampus(for: row) == campus else { return nil }

            let resolved = calibrated[row.name] ?? ChargeRules.resolveStationCoord(name: row.name, lng: row.lng, lat: row.lat)
            let exact = resolved.flatMap { data.contains(lng: $0.lng, lat: $0.lat) ? $0 : nil }
            let approximate = exact == nil
            let location: CampusCoordinate
            if let exact {
                location = exact
            } else {
                let area = campus == "kaiyuan" ? Self.areaCenters.first { row.name.contains($0.name) } : nil
                let base = area?.coordinate ?? data.center
                let key = area?.name ?? campus
                let index = used[key, default: 0]
                used[key] = index + 1
                // Keep overlapping fallback markers close to their stated area, even for a long list.
                let angle = Double(index) * 2.399963
                let radius = min(0.0012, sqrt(Double(index)) * 0.00015)
                location = (base.lng + cos(angle) * radius, base.lat + sin(angle) * radius)
            }

            return CampusPlace(
                id: "poi-charger-\(row.key)", name: "\(row.name)充电桩", category: "charger",
                lng: location.lng, lat: location.lat, badge: "\(row.freePorts)/\(row.totalPorts)",
                desc: "实时空闲 \(row.freePorts) / 共 \(row.totalPorts) 口（\(row.chargingPorts) 口充电中，\(row.deviceCount) 台设备）。",
                chargerKey: row.key, approximate: approximate
            )
        }
    }
}
