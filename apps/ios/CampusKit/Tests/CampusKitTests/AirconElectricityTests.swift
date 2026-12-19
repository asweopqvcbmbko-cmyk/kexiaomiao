import Foundation
import Testing
@testable import CampusCore

@Suite("Air-conditioning meter")
struct AirconElectricityTests {
    @Test("Each picker stage sends only the matching school and room parameters")
    func pickerRequests() throws {
        let queries: [(AirconElectricity.Query, String, String, String)] = [
            (.buildings, "2", "0", "0"),
            (.levels(building: "X-781"), "3", "X-781", "0"),
            (.rooms(building: "X-781", level: "6"), "4", "X-781", "6")
        ]
        for (query, operation, building, level) in queries {
            let path = try #require(query.path)
            let url = try #require(URLComponents(string: path))
            #expect(url.path == "/CloudPayment/user/getRoom.do")
            let parameters = Dictionary(uniqueKeysWithValues: (url.queryItems ?? []).map { ($0.name, $0.value ?? "") })
            #expect(parameters == [
                "payProId": "4620", "schoolcode": "1007", "businesstype": "2", "areaid": "1",
                "unitid": "0", "optype": operation, "buildid": building, "levelid": level
            ])
        }
        let reading = try #require(AirconElectricity.Query.reading(room: "S-515").path)
        #expect(URLComponents(string: reading)?.path == "/CloudPayment/user/getRoomState.do")
        #expect(URLComponents(string: reading)?.queryItems?.first { $0.name == "roomverify" }?.value == "S-515")
        #expect(AirconElectricity.Query.reading(room: "4&schoolcode=5").path == nil)
        #expect(AirconElectricity.Query.rooms(building: "B", level: "../6").path == nil)
    }

    @Test("Levels and rooms retain stable IDs, order and the first label for duplicates")
    func validOptions() throws {
        let options = try AirconElectricity.options(from: #"""
        {"code":"SUCCESS","roomlist":[
          {"id":4,"name":" 乾园4号楼 "},{"id":"M-1","name":"西苑1栋"},
          {"id":"4","name":"重复名称"},{"id":true,"name":"无效"},{"id":"4?5","name":"无效"},
          {"id":"M-2","name":"  "}
        ]}
        """#)
        #expect(options == [.init(id: "4", name: "乾园4号楼"), .init(id: "M-1", name: "西苑1栋")])
        #expect(try AirconElectricity.options(from: #"{ "code": "SUCCESS", "roomlist": [] }"#).isEmpty)
        #expect(throws: AirconElectricity.ResponseError.badResponse) {
            try AirconElectricity.options(from: #"{ "code": "SUCCESS", "roomlist": [{"id":false,"name":"无效"}] }"#)
        }
    }

    @Test("Zero and debt remain real meter readings", arguments: ["0.00", "-2.35", "87.7"])
    func validReading(value: String) throws {
        let reading = try AirconElectricity.reading(from: """
        {"returncode":100,"quantity":"\(value)","quantityunit":"kWh","description":" 乾园4栋 515 "}
        """)
        #expect(reading.remaining == Double(value))
        #expect(reading.unit == "kWh")
        #expect(reading.roomName == "乾园4栋 515")
    }

    @Test("Empty, nonnumeric, or unexpected units never display as zero")
    func malformedReading() {
        for body in [
            #"{"returncode":100,"quantity":"","quantityunit":"度"}"#,
            #"{"returncode":"100","quantity":"未抄录","quantityunit":"度"}"#,
            #"{"returncode":"100","quantity":5,"quantityunit":"元"}"#,
            #"{"returncode":"100","quantity":false,"quantityunit":"度"}"#
        ] {
            #expect(throws: AirconElectricity.ResponseError.noReading) { try AirconElectricity.reading(from: body) }
        }
        #expect(throws: AirconElectricity.ResponseError.badResponse) {
            try AirconElectricity.reading(from: #"{"returncode":"101","quantity":5,"quantityunit":"度"}"#)
        }
    }

    @Test("Vendor authorization errors remain distinct from meter failures")
    func authorization() {
        #expect(throws: AirconElectricity.ResponseError.authorization) {
            try AirconElectricity.options(from: #"RspBaseVO [code=ERROR,msg=请先登录, subCode=01]"#)
        }
        #expect(throws: AirconElectricity.ResponseError.authorization) {
            try AirconElectricity.reading(from: #"{"code":"ERROR","message":"会话失效"}"#)
        }
    }
}
