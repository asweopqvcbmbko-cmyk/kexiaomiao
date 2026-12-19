import Foundation

/// Edge-event notification poller — CONTRACT §8 / kexiaomiao `charge-notify-poller.ts`.
///
/// Semantics:
/// - Server detects a busy→idle edge and creates a pending event.
/// - Client pulls `GET /api/v1/notify/pending`, presents a local notification,
///   and `POST /api/v1/notify/pending/ack` **only** for events it actually delivered.
/// - Polling runs only while the app is in the foreground; on becoming active it
///   performs one immediate tick.
/// - Never claims "持续提醒"; the wording is "空闲了提醒我一次".
public final class ChargeNotifyPoller: @unchecked Sendable {
    public struct Hooks: Sendable {
        public var poll: @Sendable () async throws -> [ChargeEvent]
        public var notify: @Sendable ([ChargeEvent]) async -> [Int64]
        public var ack: @Sendable ([Int64]) async throws -> Void
        public var onError: @Sendable (Error) -> Void
        public var isActive: @Sendable () -> Bool

        public init(poll: @escaping @Sendable () async throws -> [ChargeEvent],
                    notify: @escaping @Sendable ([ChargeEvent]) async -> [Int64],
                    ack: @escaping @Sendable ([Int64]) async throws -> Void,
                    onError: @escaping @Sendable (Error) -> Void = { _ in },
                    isActive: @escaping @Sendable () -> Bool = { true }) {
            self.poll = poll
            self.notify = notify
            self.ack = ack
            self.onError = onError
            self.isActive = isActive
        }
    }

    public static let defaultInterval: TimeInterval = 60
    public static let maxBatch = 5

    private let hooks: Hooks
    private let interval: TimeInterval
    private let lock = NSLock()
    private var task: Task<Void, Never>?
    private var inFlight = false
    private var generation = 0
    private var notifiedIds = Set<Int64>()

    public init(hooks: Hooks, interval: TimeInterval = ChargeNotifyPoller.defaultInterval) {
        self.hooks = hooks
        self.interval = interval
    }

    public func start() {
        lock.lock()
        if task != nil { lock.unlock(); return }
        let gen = generation
        let task = Task { [weak self] in
            guard let self else { return }
            await self.tick()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: UInt64(self.interval * 1_000_000_000))
                if Task.isCancelled { break }
                if self.hooks.isActive() { await self.tick() }
                if Task.isCancelled { break }
            }
        }
        self.task = task
        lock.unlock()
        _ = gen
    }

    public func stop() {
        lock.lock()
        generation += 1
        task?.cancel()
        task = nil
        lock.unlock()
    }

    public func resetDeliveredMemory() {
        lock.lock(); notifiedIds.removeAll(); lock.unlock()
    }

    /// Runs one poll cycle. Returns the event ids that were acknowledged.
    @discardableResult
    public func tick() async -> [Int64] {
        lock.lock()
        if inFlight || !hooks.isActive() { lock.unlock(); return [] }
        inFlight = true
        let gen = generation
        lock.unlock()
        defer { lock.lock(); inFlight = false; lock.unlock() }

        do {
            let events = try await hooks.poll()
            guard gen == currentGeneration() else { return [] }
            let batch = Array(events.filter { $0.id > 0 && !alreadyNotified($0.id) }
                .prefix(Self.maxBatch))
            guard !batch.isEmpty else { return [] }

            let delivered = await hooks.notify(batch)
            let batchIds = Set(batch.map(\.id))
            let ackIds = Array(Set(delivered).intersection(batchIds)).sorted()
            guard !ackIds.isEmpty else { return [] }
            try await hooks.ack(ackIds)
            markNotified(ackIds)
            return ackIds
        } catch {
            hooks.onError(error)
            return []
        }
    }

    private func currentGeneration() -> Int {
        lock.lock(); defer { lock.unlock() }; return generation
    }

    private func alreadyNotified(_ id: Int64) -> Bool {
        lock.lock(); defer { lock.unlock() }; return notifiedIds.contains(id)
    }

    private func markNotified(_ ids: [Int64]) {
        lock.lock()
        ids.forEach { notifiedIds.insert($0) }
        if notifiedIds.count > 500 { notifiedIds.removeAll() }
        lock.unlock()
    }
}

// MARK: - Local notification copy

public enum ChargeNotificationCopy {
    /// Default title from kexiaomiao's native notifier.
    public static let defaultTitle = "有插口空出来了"

    public static func body(for event: ChargeEvent) -> String {
        if let body = event.body, !body.isEmpty { return body }
        let station = event.stationName ?? "充电桩"
        if let cid = event.connectorId, !cid.isEmpty {
            return "\(station) \(cid) 号口 现在空闲"
        }
        return "\(station) 现在空闲"
    }

    public static func title(for event: ChargeEvent) -> String {
        if let t = event.title, !t.isEmpty { return t }
        return defaultTitle
    }
}
