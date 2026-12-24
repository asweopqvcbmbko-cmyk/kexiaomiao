#if os(iOS)
import ActivityKit
import SwiftUI
import UIKit
import CampusCore
import CampusDesign

@MainActor
public final class CampusClassLiveActivity: ObservableObject {
    public static let shared = CampusClassLiveActivity()
    static let key = "campus.classActivity.enabled"
    static let compactRoomKey = "campus.classActivity.compactRoom"
    static let progressKey = "campus.classActivity.showProgress"
    static let breakKey = "campus.classActivity.breakCountdown"
    static let actionsKey = "campus.classActivity.showActions"
    private static let previewID = "activity-preview"
    private static let planKey = "campus.classActivity.plan"
    private static let stoppedKey = "campus.classActivity.stopped"
    private static let startedKey = "campus.classActivity.started"
    private let defaults = UserDefaults.standard
    private var sessions: [CampusClassSession]
    private var refreshing = false
    @Published private(set) var running = Set<String>()

    private init() {
        sessions = UserDefaults.standard.data(forKey: Self.planKey)
            .flatMap { try? JSONDecoder().decode([CampusClassSession].self, from: $0) } ?? []
    }

    func setSchedule(courses: [AcademicCourse], week: Int, now: Date = .now) {
        guard defaults.bool(forKey: Self.key) else { return }
        let calendar = CampusTeachingClock.calendar
        let weekday = CampusTeachingClock.weekday(at: now)
        let today = calendar.startOfDay(for: now)
        sessions = (0..<7).flatMap { offset -> [CampusClassSession] in
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { return [] }
            return CampusClassSession.sessions(courses: courses, week: week + (weekday - 1 + offset) / 7, day: day)
                .filter { $0.end > now }
        }
        if let data = try? JSONEncoder().encode(sessions) { defaults.set(data, forKey: Self.planKey) }
        if UIApplication.shared.applicationState == .active {
            Task { await refresh(allowStarting: true) }
        }
    }

    func clearSchedule(keepingPreview: Bool = false) async {
        sessions = []
        defaults.removeObject(forKey: Self.planKey)
        defaults.removeObject(forKey: Self.stoppedKey)
        defaults.removeObject(forKey: Self.startedKey)
        CampusClassActivityAttributes.clearStoppedSessions()
        for activity in Self.activities where !keepingPreview || activity.attributes.session.courseID != Self.previewID {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        updateRunning()
    }

    private var lead: Int {
        min(60, max(0, defaults.object(forKey: CampusAcademicReminders.courseLeadKey) as? Int ?? 15))
    }

    private static var activities: [Activity<CampusClassActivityAttributes>] {
        Activity<CampusClassActivityAttributes>.activities.filter { $0.activityState != .ended && $0.activityState != .dismissed }
    }

    private func startTime(_ session: CampusClassSession) -> Date {
        session.start.addingTimeInterval(-Double(lead * 60))
    }

    private func pending(_ activity: Activity<CampusClassActivityAttributes>) -> Bool {
        if #available(iOS 26.0, *) { return activity.activityState == .pending }
        return false
    }

    private func updateRunning() {
        let ids = Set(Self.activities.filter { !pending($0) }.map { $0.attributes.session.id })
        if ids != running { running = ids }
    }

    public func nextCheck(now: Date = .now) -> Date? {
        Self.activities.compactMap { activity in
            let session = activity.attributes.session
            if session.end <= now { return now.addingTimeInterval(60) }
            return session.boundaries(after: now).first
        }.min()
    }

    public func refresh(allowStarting: Bool, now: Date = .now) async {
        guard !refreshing else { return }
        refreshing = true
        defer { refreshing = false; updateRunning() }

        let previous = Set(Self.activities.filter { pending($0) }.map { $0.attributes.session.id })
        let enabled = defaults.bool(forKey: Self.key) && ActivityAuthorizationInfo().areActivitiesEnabled
        let available = Dictionary(sessions.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let stopped = Set(defaults.stringArray(forKey: Self.stoppedKey) ?? []).union(CampusClassActivityAttributes.stoppedSessions)
        for activity in Self.activities {
            guard !Task.isCancelled else { return }
            let session = activity.attributes.session
            if session.courseID == Self.previewID, session.end > now, !stopped.contains(session.id) { continue }
            if !enabled || stopped.contains(session.id) || session.end <= now || available[session.id] != session ||
                (pending(activity) && startTime(session) != activity.attributes.startsAt) {
                await activity.end(content(session, now: max(now, session.end)), dismissalPolicy: .immediate)
            } else if !pending(activity) {
                markStarted(session.id)
                let desired = content(session, now: now)
                if activity.content.state != desired.state { await activity.update(desired) }
            }
        }
        if enabled, allowStarting, !Task.isCancelled, defaults.bool(forKey: Self.key) {
            startUpcoming(now: now, stopped: stopped)
        }
        let scheduled = Set(Self.activities.filter { pending($0) }.map { $0.attributes.session.id })
        if scheduled != previous { CampusAcademicReminders.shared.reschedule() }
    }

    private func startUpcoming(now: Date, stopped: Set<String>) {
        let existing = Self.activities
        let existingIDs = Set(existing.map { $0.attributes.session.id })
        let started = Set(defaults.stringArray(forKey: Self.startedKey) ?? [])
        var selected = existing.map(\.attributes.session)
        // Plan the nearest sessions within the system's concurrent ActivityKit allowance.
        var futureRemaining = max(0, 3 - existing.count)
        let horizon = now.addingTimeInterval(2 * 86400)
        for session in sessions where session.end > now && session.start <= horizon && !existingIDs.contains(session.id) && !stopped.contains(session.id) {
            guard !selected.contains(where: { $0.start < session.end && session.start < $0.end }) else { continue }
            let startsAt = startTime(session)
            let attributes = CampusClassActivityAttributes(session: session, startsAt: startsAt)
            if startsAt <= now {
                guard !started.contains(session.id), !selected.contains(where: { $0.phase(at: now).kind == .lesson }) else { continue }
                let state = content(session, now: now)
                if (try? Activity.request(attributes: attributes, content: state, pushType: nil)) != nil {
                    markStarted(session.id)
                    selected.append(session)
                    futureRemaining -= 1
                }
            } else if #available(iOS 26.0, *), futureRemaining > 0, startsAt.timeIntervalSince(now) >= 15 {
                let alert = AlertConfiguration(title: "上课提醒", body: "点按查看课表", sound: .default)
                let state = content(session, now: startsAt)
                if (try? Activity.request(attributes: attributes, content: state, pushType: nil, style: .standard,
                                          alertConfiguration: alert, start: startsAt)) != nil {
                    selected.append(session)
                    futureRemaining -= 1
                }
            }
        }
    }

    private func markStarted(_ sessionID: String) {
        let ids = defaults.stringArray(forKey: Self.startedKey) ?? []
        if !ids.contains(sessionID) { defaults.set(Array((ids + [sessionID]).suffix(32)), forKey: Self.startedKey) }
    }

    func stop(_ sessionID: String) async {
        let saved = defaults.stringArray(forKey: Self.stoppedKey) ?? []
        defaults.set(Array((saved.filter { $0 != sessionID } + [sessionID]).suffix(32)), forKey: Self.stoppedKey)
        for activity in Self.activities where activity.attributes.session.id == sessionID {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        updateRunning()
        CampusAcademicReminders.shared.reschedule()
    }

    func covers(_ entry: TimetableEntry, on day: Date, trigger: Date) -> Bool {
        Self.activities.contains { activity in
            let session = activity.attributes.session
            return pending(activity) && session.courseID == entry.course.id &&
                CampusTeachingClock.calendar.isDate(session.day, inSameDayAs: day) &&
                session.segments.contains { $0.period == entry.first } && activity.attributes.startsAt <= trigger
        }
    }

    func runningSession(_ entry: TimetableEntry, on day: Date) -> CampusClassSession? {
        sessions.first { session in
            running.contains(session.id) && session.courseID == entry.course.id &&
                CampusTeachingClock.calendar.isDate(session.day, inSameDayAs: day) &&
                session.segments.contains { entry.span.contains($0.period) }
        }
    }

    private func content(_ session: CampusClassSession, now: Date) -> ActivityContent<CampusClassActivityAttributes.ContentState> {
        .init(state: .init(session: session, now: now, leadMinutes: session.courseID == Self.previewID ? 2 : lead,
                           compactRoom: defaults.bool(forKey: Self.compactRoomKey),
                           showProgress: defaults.object(forKey: Self.progressKey) as? Bool ?? true,
                           showBreakCountdown: defaults.object(forKey: Self.breakKey) as? Bool ?? true,
                           showActions: defaults.object(forKey: Self.actionsKey) as? Bool ?? true),
              staleDate: session.boundaries(after: now).first ?? session.end)
    }

    func startPreview() async throws {
        let now = Date()
        let session = CampusClassSession.preview(at: now)
        for activity in Self.activities where activity.attributes.session.courseID == Self.previewID {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        let activity = try Activity.request(attributes: CampusClassActivityAttributes(session: session, startsAt: now),
                                            content: content(session, now: now), pushType: nil)
        Task {
            try? await Task.sleep(for: .seconds(max(0, session.end.timeIntervalSinceNow)))
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}

struct CampusClassLiveControl: View {
    @ObservedObject private var live = CampusClassLiveActivity.shared
    let entry: TimetableEntry
    let day: Date

    var body: some View {
        if let session = live.runningSession(entry, on: day) {
            Button("结束课程实况") { Task { await live.stop(session.id) } }
                .font(.campus(13, .semibold))
        }
    }
}
#endif
