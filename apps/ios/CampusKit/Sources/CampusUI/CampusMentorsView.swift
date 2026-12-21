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
    @State private var failed = false
    @State private var query = ""
    @State private var college = ""
    @State private var degree = ""
    @State private var title = ""
    @State private var favoritesOnly = false
    @State private var copiedEmail = ""

    private var favorites: Set<String> { Set(saved.split(separator: "\n").map(String.init)) }

    private var visibleMentors: [CampusMentorDirectory.Mentor] {
        let terms = query.split(whereSeparator: \.isWhitespace)
        let savedIDs = favorites
        let matches = (directory?.mentors ?? []).filter { mentor in
            guard (college.isEmpty || college == mentor.collegeId),
                  (degree.isEmpty || degree == mentor.degreeType),
                  (title.isEmpty || title == mentor.title),
                  (!favoritesOnly || savedIDs.contains(mentor.id)) else { return false }
            let fields = [mentor.name, mentor.collegeName, mentor.title, mentor.degreeType, mentor.email] + mentor.directions
            let searchable = fields.joined(separator: " ")
            return terms.allSatisfy { searchable.localizedStandardContains(String($0)) }
        }
        return matches.filter { savedIDs.contains($0.id) } + matches.filter { !savedIDs.contains($0.id) }
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                if let directory {
                    filters(directory)
                    let results = visibleMentors
                    Text("\(results.count) 位导师").font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                    if results.isEmpty {
                        EmptyCard(title: "没有匹配的导师", sub: "试试其他关键词或筛选条件。", icon: .search)
                    }
                    ForEach(results) { mentor in mentorCard(mentor) }
                } else if failed {
                    EmptyCard(title: "导师名录无法读取", sub: "请关闭此页后重试。", icon: .user)
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 20)
        }
        .scrollDismissesKeyboard(.interactively)
        .campusPinnedHeader {
            CampusHeader(title: "导师查询", onBack: { dismiss() })
        }
        .background(theme.ground.ignoresSafeArea())
        .task {
            directory = await Task.detached(priority: .userInitiated) { try? CampusMentorDirectory.load() }.value
            failed = directory == nil
        }
    }

    private func filters(_ directory: CampusMentorDirectory) -> some View {
        SurfaceCard(radius: Radius.card, padding: 14) {
            VStack(alignment: .leading, spacing: 8) {
                TextField("搜索姓名、学院或研究方向", text: $query)
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                Picker("学院", selection: $college) {
                    Text("全部学院").tag("")
                    ForEach(directory.colleges) { Text($0.name).tag($0.id) }
                }
                Picker("导师类别", selection: $degree) {
                    Text("全部导师类别").tag("")
                    Text("博导").tag("博导")
                    Text("硕导").tag("硕导")
                }
                Picker("职称", selection: $title) {
                    Text("全部职称").tag("")
                    ForEach(Set(directory.mentors.map(\.title)).subtracting([""]).sorted(), id: \.self) {
                        Text($0).tag($0)
                    }
                }
                Toggle("仅看收藏", isOn: $favoritesOnly).tint(theme.iris)
                if let selected = directory.colleges.first(where: { $0.id == college }),
                   isSchoolURL(selected.listUrl) {
                    Link("打开学院导师名录", destination: selected.listUrl)
                }
            }
            .font(.campus(14))
        }
    }

    private func mentorCard(_ mentor: CampusMentorDirectory.Mentor) -> some View {
        let starred = favorites.contains(mentor.id)
        return SurfaceCard(radius: Radius.card, padding: 14) {
            VStack(alignment: .leading, spacing: 7) {
                HStack {
                    Text(mentor.name).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                    Spacer()
                    Button {
                        var ids = favorites
                        if starred { ids.remove(mentor.id) } else { ids.insert(mentor.id) }
                        saved = ids.sorted().joined(separator: "\n")
                    } label: {
                        Image(systemName: starred ? "star.fill" : "star")
                            .foregroundStyle(theme.iris).frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(starred ? "取消收藏" : "收藏导师")
                }
                Text([mentor.collegeName, mentor.title, mentor.degreeType].filter { !$0.isEmpty }.joined(separator: " · "))
                    .foregroundStyle(theme.grey)
                if !mentor.directions.isEmpty { Text(mentor.directions.joined(separator: "、")).foregroundStyle(theme.slate) }
                if !mentor.email.isEmpty {
                    Button(copiedEmail == mentor.email ? "邮箱已复制" : "复制邮箱") {
                        #if os(iOS)
                        UIPasteboard.general.string = mentor.email
                        #else
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(mentor.email, forType: .string)
                        #endif
                        copiedEmail = mentor.email
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(theme.iris)
                }
                if let url = URL(string: mentor.homepageUrl), isSchoolURL(url) {
                    Link("查看官网资料", destination: url).foregroundStyle(theme.iris)
                }
            }
            .font(.campus(13))
        }
    }

    private func isSchoolURL(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased(), ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return false }
        return host == "haust.edu.cn" || host.hasSuffix(".haust.edu.cn")
    }
}
