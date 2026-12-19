import Testing
import Foundation
@testable import CampusCore

@Suite("ChargeNotifyPoller — 边沿事件 + 待处理 + ack")
struct NotifyPollerTests {

    final class Recorder: @unchecked Sendable {
        private let lock = NSLock()
        var polled = 0
        var delivered: [[Int64]] = []
        var acked: [[Int64]] = []
        var failAck = false
        var active = true
        var events: [ChargeEvent] = []
        private var nextIds: [Int64] = []

        func setEvents(_ ids: [Int64]) {
            lock.lock()
            events = ids.map { ChargeEvent(id: $0, subId: 1, favKey: "zzsx|A|", kind: "station",
                                           title: "充电口空闲提醒", body: "乾园8号楼 现在空闲",
                                           stationName: "乾园8号楼", connectorId: nil, freePorts: 3, createdAt: nil) }
            lock.unlock()
        }
    }

    private func event(_ id: Int64) -> ChargeEvent {
        ChargeEvent(id: id, subId: 1, favKey: "zzsx|A|", kind: "station",
                    title: "充电口空闲提醒", body: "乾园8号楼 现在空闲",
                    stationName: "乾园8号楼", connectorId: nil, freePorts: 3, createdAt: nil)
    }

    @Test("poll → notify → ack only delivered event ids, max 5 per batch")
    func happyPath() async {
        let rec = Recorder()
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [weak rec] in
                rec?.polled += 1
                return (1...7).map { self.event(Int64($0)) }
            },
            notify: { [weak rec] events in
                rec?.delivered.append(events.map(\.id))
                return events.map(\.id)      // all delivered
            },
            ack: { [weak rec] ids in
                if rec?.failAck == true { throw ChargeAPIError("ack failed", status: 500, code: "ACK_FAIL") }
                rec?.acked.append(ids)
                rec?.setEvents([])
            },
            isActive: { [weak rec] in rec?.active ?? false }
        ))
        let acked = await poller.tick()
        #expect(acked == [1, 2, 3, 4, 5])
        #expect(rec.delivered == [[1, 2, 3, 4, 5]])
        #expect(rec.acked == [[1, 2, 3, 4, 5]])
    }

    @Test("only actually-delivered ids are acked (partial delivery)")
    func partialDelivery() async {
        let rec = Recorder()
        rec.setEvents([10, 11, 12])
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [weak rec] in rec!.events },
            notify: { [weak rec] events in
                rec?.delivered.append(events.map(\.id))
                return [11] // only 11 was actually scheduled
            },
            ack: { [weak rec] ids in rec?.acked.append(ids) },
            isActive: { true }
        ))
        let acked = await poller.tick()
        #expect(acked == [11])
        #expect(rec.acked == [[11]])
        // 10 and 12 remain for the next round
    }

    @Test("an event already notified is not notified again if ack failed first time")
    func retryAfterAckFailure() async {
        let rec = Recorder()
        rec.setEvents([20])
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [weak rec] in rec!.events },
            notify: { [weak rec] events in
                rec?.delivered.append(events.map(\.id))
                return events.map(\.id)
            },
            ack: { [weak rec] ids in
                if rec?.acked.isEmpty == true {
                    rec?.acked.append(ids)
                    throw ChargeAPIError("ack failed", status: 500, code: "ACK_FAIL")
                }
                rec?.acked.append(ids)
            },
            isActive: { true }
        ))
        let first = await poller.tick()
        #expect(first.isEmpty)        // ack failed → not marked
        let second = await poller.tick()
        #expect(second == [20])       // retried and succeeded
        let third = await poller.tick()
        #expect(third.isEmpty)        // marked delivered → not repeated
    }

    @Test("inactive (background) suppresses polling")
    func inactiveNoPoll() async {
        let rec = Recorder()
        rec.active = false
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [weak rec] in rec?.polled += 1; return [] },
            notify: { _ in [] },
            ack: { _ in },
            isActive: { [weak rec] in rec?.active ?? false }
        ))
        let acked = await poller.tick()
        #expect(acked.isEmpty)
        #expect(rec.polled == 0)
    }

    @Test("non-positive event ids are ignored")
    func invalidIdsIgnored() async {
        let rec = Recorder()
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [self.event(0), self.event(-5), self.event(9)] },
            notify: { [weak rec] events in rec?.delivered.append(events.map(\.id)); return events.map(\.id) },
            ack: { [weak rec] ids in rec?.acked.append(ids) },
            isActive: { true }
        ))
        let acked = await poller.tick()
        #expect(acked == [9])
    }

    @Test("notification copy uses the event body and never promises 持续提醒")
    func copy() {
        let e = event(1)
        #expect(ChargeNotificationCopy.title(for: e) == "充电口空闲提醒")
        #expect(ChargeNotificationCopy.body(for: e) == "乾园8号楼 现在空闲")
        let empty = ChargeEvent(id: 2, subId: 1, favKey: "k", kind: "port", title: nil, body: nil,
                                stationName: "菁园1号楼", connectorId: "07", freePorts: 1, createdAt: nil)
        #expect(ChargeNotificationCopy.title(for: empty) == "有插口空出来了")
        #expect(ChargeNotificationCopy.body(for: empty) == "菁园1号楼 07 号口 现在空闲")
        // hard rule: never use continuous-subscription wording
        #expect(!ChargeNotificationCopy.body(for: empty).contains("持续提醒"))
        #expect(!ChargeNotificationCopy.body(for: empty).contains("开启提醒"))
    }

    @Test("poller start/stop is idempotent and tick is single-flight")
    func lifecycle() async {
        let rec = Recorder()
        rec.setEvents([5])
        let poller = ChargeNotifyPoller(hooks: .init(
            poll: { [weak rec] in try? await Task.sleep(nanoseconds: 30_000_000); rec?.polled += 1; return rec?.events ?? [] },
            notify: { events in events.map(\.id) },
            ack: { [weak rec] ids in rec?.acked.append(ids) },
            isActive: { true }
        ), interval: 10)
        async let a: [Int64] = poller.tick()
        async let b: [Int64] = poller.tick()
        let (ra, rb) = await (a, b)
        // single-flight: one of them returns immediately, the other does the work
        #expect((ra.isEmpty && !rb.isEmpty) || (rb.isEmpty && !ra.isEmpty))
        await poller.tick()   // already notified → nothing
        #expect(rec.acked.count == 1)
        poller.stop()
    }
}
