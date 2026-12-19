import Foundation
import CoreFoundation

public enum AirconElectricity {
    public struct Option: Codable, Equatable, Identifiable, Sendable {
        public let id: String
        public let name: String

        public init(id: String, name: String) {
            self.id = id
            self.name = name
        }
    }

    public struct Room: Codable, Equatable, Sendable {
        public let building: Option
        public let level: Option
        public let room: Option

        public init(building: Option, level: Option, room: Option) {
            self.building = building
            self.level = level
            self.room = room
        }

        public var name: String { "\(building.name) \(room.name)" }
        public var isValid: Bool { [building, level, room].allSatisfy { Self.valid($0) } }

        private static func valid(_ item: Option) -> Bool {
            AirconElectricity.isID(item.id) && !item.name.isEmpty && item.name.count <= 100
        }
    }

    public struct Reading: Codable, Equatable, Sendable {
        public let remaining: Double
        public let unit: String
        public let roomName: String?
    }

    public enum Query: Equatable, Sendable {
        case buildings
        case levels(building: String)
        case rooms(building: String, level: String)
        case reading(room: String)

        public var path: String? {
            var params = [
                URLQueryItem(name: "payProId", value: "4620"),
                URLQueryItem(name: "schoolcode", value: "1007"),
                URLQueryItem(name: "businesstype", value: "2")
            ]
            let endpoint: String
            switch self {
            case .buildings:
                endpoint = "getRoom.do"
                params += Self.options(operation: "2", building: "0", level: "0")
            case .levels(let building):
                guard AirconElectricity.isID(building) else { return nil }
                endpoint = "getRoom.do"
                params += Self.options(operation: "3", building: building, level: "0")
            case .rooms(let building, let level):
                guard AirconElectricity.isID(building), AirconElectricity.isID(level) else { return nil }
                endpoint = "getRoom.do"
                params += Self.options(operation: "4", building: building, level: level)
            case .reading(let room):
                guard AirconElectricity.isID(room) else { return nil }
                endpoint = "getRoomState.do"
                params.append(URLQueryItem(name: "roomverify", value: room))
            }
            var url = URLComponents()
            url.path = "/CloudPayment/user/" + endpoint
            url.queryItems = params
            return url.string
        }

        private static func options(operation: String, building: String, level: String) -> [URLQueryItem] {
            [
                .init(name: "optype", value: operation), .init(name: "areaid", value: "1"),
                .init(name: "buildid", value: building), .init(name: "unitid", value: "0"),
                .init(name: "levelid", value: level)
            ]
        }
    }

    public enum ResponseError: Error, Equatable {
        case authorization, badResponse, noReading
    }

    public static func options(from text: String) throws -> [Option] {
        let response = try payload(text)
        guard field(response["code"]) == "SUCCESS", let rows = response["roomlist"] as? [Any] else {
            throw ResponseError.badResponse
        }
        var used: Set<String> = []
        let options: [Option] = rows.compactMap { row in
            guard let fields = row as? [String: Any] else { return nil }
            let id = field(fields["id"])
            let name = field(fields["name"])
            guard isID(id), !name.isEmpty, name.count <= 100, used.insert(id).inserted else { return nil }
            return Option(id: id, name: name)
        }
        guard rows.isEmpty || !options.isEmpty else { throw ResponseError.badResponse }
        return options
    }

    public static func reading(from text: String) throws -> Reading {
        let response = try payload(text)
        guard field(response["returncode"]) == "100" else { throw ResponseError.badResponse }
        let raw = field(response["quantity"])
        let unit = field(response["quantityunit"])
        guard ["度", "kwh", "千瓦时"].contains(unit.lowercased()),
              raw.range(of: #"^-?\d+(?:\.\d+)?$"#, options: .regularExpression) != nil,
              let value = Double(raw), value.isFinite else { throw ResponseError.noReading }
        let name = field(response["description"])
        return Reading(remaining: value, unit: unit, roomName: !name.isEmpty && name.count <= 100 ? name : nil)
    }

    private static func isID(_ text: String) -> Bool {
        text.range(of: #"^[a-zA-Z0-9-]{1,100}$"#, options: .regularExpression) != nil
    }

    private static func payload(_ text: String) throws -> [String: Any] {
        let data = Data(text.utf8)
        guard data.count <= 512_000 else { throw ResponseError.badResponse }
        if let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            let marker = ["msg", "message", "subMsg", "returnmsg"].map { field(payload[$0]) }.joined(separator: " ")
            if marker.range(of: #"未登录|请.*登录|未授权|会话失效|token|session|unauthorized"#,
                            options: [.regularExpression, .caseInsensitive]) != nil ||
                field(payload["code"]) == "401" || field(payload["returncode"]) == "401" {
                throw ResponseError.authorization
            }
            return payload
        }
        if text.range(of: #"未登录|请.*登录|未授权|会话失效|token|session|unauthorized"#,
                      options: [.regularExpression, .caseInsensitive]) != nil {
            throw ResponseError.authorization
        }
        throw ResponseError.badResponse
    }

    private static func field(_ value: Any?) -> String {
        if let value = value as? String { return value.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let value = value as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID() { return value.stringValue }
        return ""
    }
}
