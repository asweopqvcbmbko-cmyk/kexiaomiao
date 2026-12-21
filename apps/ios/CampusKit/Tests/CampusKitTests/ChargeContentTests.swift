import Foundation
import Testing
@testable import CampusCore

@Test("Distributed stations use only the short-lived grant and preserve requested refresh behavior")
func distributedStations() async throws {
    let address = "https://charge-read-1160.qianze.top/v1/stations"
    let store = InMemoryCredentialStore(DeviceCredential(token: "fixture-device", uid: "u1", userId: 1))
    let origin = MockTransport([{ _ in jsonResponse(200, ["url": address, "ticket": "fixture-grant"]) }])
    let edge = MockTransport([{ _ in jsonResponse(200, ["ageSec": 20, "items": [["stationId": "edge-1"]]]) }])
    let backend = ChargeBackend(store: store, transport: origin, stationReadTransport: edge)

    let list = try await backend.fetchStations(poll: true)
    #expect(list.items.map(\.stationId) == ["edge-1"])
    #expect(origin.calls.map(\.url.path) == ["/api/v1/station-read/route"])
    #expect(origin.calls.first?.headers["Authorization"] == "Bearer fixture-device")
    #expect(origin.calls.first?.headers["X-Poll"] == "1")
    #expect(edge.calls.first?.url.absoluteString == address)
    #expect(edge.calls.first?.headers == ["Accept": "application/json", "X-Station-Read-Grant": "fixture-grant"])
}

@Test("Untrusted or stale station reads fall back to the primary endpoint", arguments: [
    "https://example.test/v1/stations", "https://charge-read-1160.qianze.top/v1/stations"
])
func stationReadFallback(address: String) async throws {
    let store = InMemoryCredentialStore(DeviceCredential(token: "fixture-device", uid: "u1", userId: 1))
    let origin = MockTransport([
        { _ in jsonResponse(200, ["url": address, "ticket": "fixture-grant"]) },
        { _ in jsonResponse(200, ["items": [["stationId": "origin-1"]]]) }
    ])
    let edge = MockTransport([{ _ in jsonResponse(200, ["ageSec": 150, "items": [["stationId": "stale"]]]) }])
    let backend = ChargeBackend(store: store, transport: origin, stationReadTransport: edge)
    let list = try await backend.fetchStations(poll: true)
    #expect(list.items.map(\.stationId) == ["origin-1"])
    #expect(origin.calls.map(\.url.path) == ["/api/v1/station-read/route", "/api/v1/stations"])
    #expect(origin.calls.last?.url.query == "poll=1")
    #expect(edge.calls.count == (address.contains("example.test") ? 0 : 1))
}

@Test("Filtered reads keep their original endpoint and a route rate limit is respected")
func stationReadLimits() async throws {
    let store = InMemoryCredentialStore(DeviceCredential(token: "fixture-device", uid: "u1", userId: 1))
    let origin = MockTransport([
        { _ in jsonResponse(200, ["items": [["stationId": "filtered-1"]]]) },
        { _ in jsonResponse(429, ["code": "DEVICE_RATE_LIMITED"]) }
    ])
    let edge = MockTransport([{ _ in jsonResponse(500, [:]) }])
    let backend = ChargeBackend(store: store, transport: origin, stationReadTransport: edge)
    let list = try await backend.fetchStations(onlyFree: true, provider: "zzsx")
    #expect(list.items.count == 1)
    #expect(origin.calls.first?.url.query == "onlyFree=true&provider=zzsx")
    await #expect(throws: ChargeAPIError.self) { try await backend.fetchStations() }
    #expect(origin.calls.map(\.url.path) == ["/api/v1/stations", "/api/v1/station-read/route"])
    #expect(edge.calls.isEmpty)
}

@Test("Announcement and provider content keep valid images, links, overrides and text fallback")
func chargeContentParsing() {
    let content = ChargeContent([
        "carousel": ["enabled": true, "items": [
            ["title": " 延时提醒 ", "image": "/notice.webp"],
            ["title": "活动", "label": "ad", "link": "https://example.test/activity"],
            ["image": "//example.test/invalid.jpg", "link": "https://example.test"]
        ]],
        "announcement": ["text": "延时提醒"],
        "chargeNotice": ["title": "须知", "text": "通用提示"],
        "chargeNoticeByProvider": ["zzsx": ["image": "/detail.jpg"]],
        "siteBanner": ["title": "站点", "rateDetail": "资费说明"]
    ])
    #expect(content.announcements.map(\.title) == ["延时提醒", "活动"])
    #expect(content.announcements[0].image?.absoluteString == "https://charge.qianze.top/notice.webp")
    #expect(content.announcements[1].label == "广告")
    #expect(content.announcements[1].link?.host == "example.test")
    #expect(content.notice(for: "zzsx")?.image?.path == "/detail.jpg")
    #expect(content.notice(for: "other")?.text == "通用提示")
    #expect(content.banner(for: "zzsx")?.rateDetail == "资费说明")
    #expect(ChargeContent(["announcement": ["text": "独立公告"]]).announcements.count == 1)
    #expect(ChargeContent(["enabled": false, "announcement": ["text": "关闭"]]).announcements.isEmpty)
}
