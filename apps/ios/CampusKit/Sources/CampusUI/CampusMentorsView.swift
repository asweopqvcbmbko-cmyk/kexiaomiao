import SwiftUI
import CampusCore
import CampusDesign
#if os(iOS)
import UIKit
#else
import AppKit
#endif

struct CampusMentorsView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @AppStorage("campus.mentors.favorites") private var saved = ""
    @State private var directory: CampusMentorDirectory?
    @State private var loading = false
    @State private var query = ""
    @State private var college = ""
    @State private var title = ""
    @State private var degree = Degree.all
    @State private var showColleges = false
    @State private var expanded = false
    @State private var copiedEmail = ""

    private enum Degree: String, CaseIterable {
        case all = "全部", doctor = "博导", master = "硕导", favorites = "收藏"
    }

    private var favorites: Set<String> { Set(saved.split(separator: "\n").map(String.init)) }
    private var allColleges: [CampusNotice.CollegeSource] { CampusNotice.CollegeSource.all }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 13) {
                if let directory {
                    HStack(spacing: 7) {
                        mode(false, "导师卡片 (\(directory.mentors.count))", icon: .user)
                        mode(true, "全部学院 (\(allColleges.count))", icon: .grid)
                    }
                    .padding(4).background(theme.chip, in: Capsule())
                    CampusSearchField(placeholder: showColleges ? "搜索学院名称" : "搜姓名、研究方向或学院", text: $query)
                    if showColleges { collegeList(directory) } else { mentorList(directory) }
                } else if loading {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyCard(title: "导师名录无法读取", sub: "请刷新后重试。", icon: .user)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 22)
        }
        .scrollDismissesKeyboard(.interactively)
        .campusPinnedHeader {
            CampusHeader(title: "导师查询", sub: subtitle, onBack: { dismiss() },
                         onRefresh: { Task { await load() } }, refreshing: loading)
        }
        .background { CampusBackground() }
        .task { await load() }
    }

    private var subtitle: String? {
        guard let directory else { return nil }
        let label = "\(directory.colleges.count) 学院 · \(directory.mentors.count) 位师资"
        return directory.updatedAt.map { label + " · 同步于 " + $0 } ?? label
    }

    private func load() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        if let refreshed = await Task.detached(priority: .userInitiated, operation: { try? CampusMentorDirectory.load() }).value,
           !Task.isCancelled {
            directory = refreshed
        }
    }

    private func mode(_ isCollege: Bool, _ title: String, icon: CampusIconName) -> some View {
        let active = isCollege == showColleges
        return Button {
            showColleges = isCollege
            query = ""
        } label: {
            Label {
                Text(title).lineLimit(1).minimumScaleFactor(0.7)
            } icon: {
                CampusIcon(icon, size: 15, color: active ? .white : theme.grey)
            }
            .font(.campus(14, .bold))
            .foregroundStyle(active ? .white : theme.grey)
            .frame(maxWidth: .infinity, minHeight: 41)
            .background(active ? theme.iris : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    @ViewBuilder
    private func mentorList(_ directory: CampusMentorDirectory) -> some View {
        let ids = favorites
        let counts = Dictionary(grouping: directory.mentors, by: \.collegeId).mapValues(\.count)
        let results = directory.mentors.filter { mentor in
            guard college.isEmpty || college == mentor.collegeId,
                  title.isEmpty || title == mentor.title else { return false }
            switch degree {
            case .all: break
            case .favorites: guard ids.contains(mentor.id) else { return false }
            case .doctor, .master: guard mentor.degreeType == degree.rawValue else { return false }
            }
            let fields = [mentor.name, mentor.collegeName, mentor.title, mentor.degreeType, mentor.email] + mentor.directions
            let text = fields.joined(separator: " ")
            return query.split(whereSeparator: \.isWhitespace).allSatisfy { text.localizedStandardContains(String($0)) }
        }
        HStack(spacing: 7) {
            stat(.all, count: directory.mentors.count)
            stat(.doctor, count: directory.mentors.count { $0.degreeType == "博导" })
            stat(.master, count: directory.mentors.count { $0.degreeType == "硕导" })
            stat(.favorites, count: directory.mentors.count { ids.contains($0.id) })
        }
        HStack {
            Text("已覆盖 \(directory.colleges.count) 学院 · 匹配 \(results.count) 位")
                .font(.campus(13)).foregroundStyle(theme.grey)
            Spacer()
            Menu {
                Picker("筛选职称", selection: $title) {
                    Text("全部职称").tag("")
                    ForEach(Set(directory.mentors.map(\.title)).subtracting([""]).sorted(), id: \.self) {
                        Text($0).tag($0)
                    }
                }
            } label: {
                Label(title.isEmpty ? "职称" : title, systemImage: "line.3.horizontal.decrease")
                    .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
            }
            Button(expanded ? "收起学院" : "展开全部") { expanded.toggle() }
                .buttonStyle(.plain).font(.campus(13, .semibold)).foregroundStyle(theme.iris)
        }
        if expanded {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 78), spacing: 7)], alignment: .leading, spacing: 7) {
                collegeFilter("", "全部学院")
                ForEach(directory.colleges) { entry in
                    collegeFilter(entry.id, entry.shortName ?? entry.name, count: counts[entry.id])
                }
            }
        } else {
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    collegeFilter("", "全部学院")
                    ForEach(directory.colleges) { entry in
                        collegeFilter(entry.id, entry.shortName ?? entry.name, count: counts[entry.id])
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
        if results.isEmpty { EmptyCard(title: "没有匹配的导师", sub: "试试其他关键词或筛选条件。", icon: .search) }
        ForEach(results) { mentor in mentorCard(mentor, starred: ids.contains(mentor.id)) }
    }

    @ViewBuilder
    private func collegeList(_ directory: CampusMentorDirectory) -> some View {
        let listed = Dictionary(uniqueKeysWithValues: directory.colleges.map { ($0.id, $0) })
        let counts = Dictionary(grouping: directory.mentors, by: \.collegeId).mapValues(\.count)
        let results = allColleges.filter { query.isEmpty || ($0.fullName + $0.shortName).localizedStandardContains(query) }
        if results.isEmpty { EmptyCard(title: "没有匹配的学院", icon: .search) }
        ForEach(results) { entry in
            let info = listed[entry.id]
            let count = counts[entry.id] ?? 0
            SurfaceCard(padding: 15) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(entry.fullName).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                    Text(count > 0 ? "\(entry.group) · \(count) 位导师" : entry.group)
                        .font(.campus(13)).foregroundStyle(theme.grey)
                    HStack {
                        if count > 0 {
                            Button("查看导师卡片") {
                                college = entry.id
                                degree = .all
                                title = ""
                                query = ""
                                showColleges = false
                            }
                            .buttonStyle(.borderedProminent)
                        }
                        if let url = info?.listUrl ?? URL(string: "https://" + entry.host), isSchoolURL(url) {
                            Link(info == nil ? "学院官网" : "官网导师名录", destination: url).buttonStyle(.bordered)
                        }
                    }
                    .tint(theme.iris).font(.campus(13, .semibold))
                }
            }
        }
    }

    private func stat(_ option: Degree, count: Int) -> some View {
        let active = degree == option
        return Button { degree = option } label: {
            VStack(spacing: 5) {
                Text(count.formatted(.number.grouping(.never))).font(.campus(20, .bold)).monospacedDigit()
                    .foregroundStyle(active ? .white : theme.ink)
                Text(option.rawValue).font(.campus(12)).foregroundStyle(active ? .white.opacity(0.9) : theme.grey)
            }
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(active ? theme.iris : theme.card, in: .rect(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func collegeFilter(_ id: String, _ label: String, count: Int? = nil) -> some View {
        Button { college = id } label: {
            ChipLabel(label, selected: college == id, count: count)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(college == id ? .isSelected : [])
    }

    private func mentorCard(_ mentor: CampusMentorDirectory.Mentor, starred: Bool) -> some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 11) {
                HStack(spacing: 9) {
                    Text(String(mentor.name.suffix(2))).font(.campus(16, .bold)).foregroundStyle(Color(red: 0.05, green: 0.48, blue: 0.70))
                        .frame(width: 44, height: 44)
                        .background(Color.cyan.opacity(0.16), in: .rect(cornerRadius: 13))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 5) {
                            Text(mentor.name).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                            if !mentor.title.isEmpty { badge(mentor.title, tone: theme.slate) }
                            if !mentor.degreeType.isEmpty { badge(mentor.degreeType, tone: theme.statusFault) }
                        }
                        Text(mentor.collegeName).font(.campus(13)).foregroundStyle(theme.grey)
                    }
                    Spacer(minLength: 0)
                    Button {
                        var ids = favorites
                        if starred { ids.remove(mentor.id) } else { ids.insert(mentor.id) }
                        saved = ids.sorted().joined(separator: "\n")
                    } label: {
                        Image(systemName: starred ? "heart.fill" : "heart")
                            .foregroundStyle(starred ? theme.iris : theme.grey).frame(width: 34, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(starred ? "取消收藏" : "收藏导师")
                }
                ForEach(mentor.directions, id: \.self) { badge($0, tone: theme.slate) }
                Divider()
                HStack {
                    if mentor.email.isEmpty {
                        Text("官网未公开邮箱").foregroundStyle(theme.grey)
                    } else {
                        Button {
                            #if os(iOS)
                            UIPasteboard.general.string = mentor.email
                            #else
                            NSPasteboard.general.clearContents()
                            NSPasteboard.general.setString(mentor.email, forType: .string)
                            #endif
                            copiedEmail = mentor.email
                        } label: {
                            Label(copiedEmail == mentor.email ? "邮箱已复制" : mentor.email, systemImage: "doc.on.doc")
                                .lineLimit(1).truncationMode(.middle)
                        }
                        .buttonStyle(.bordered)
                    }
                    Spacer(minLength: 5)
                    if let url = URL(string: mentor.homepageUrl), isSchoolURL(url) {
                        Link(destination: url) { Label("官网主页", systemImage: "arrow.up.right") }
                            .buttonStyle(.bordered).tint(theme.iris)
                    }
                }
                .font(.campus(12, .semibold))
            }
        }
    }

    private func badge(_ value: String, tone: Color) -> some View {
        Text(value).font(.campus(12, .semibold)).foregroundStyle(tone)
            .padding(.horizontal, 7).padding(.vertical, 4)
            .background(tone.opacity(0.10), in: .rect(cornerRadius: 7))
    }

    private func isSchoolURL(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased(), ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return false }
        return host == "haust.edu.cn" || host.hasSuffix(".haust.edu.cn")
    }
}
