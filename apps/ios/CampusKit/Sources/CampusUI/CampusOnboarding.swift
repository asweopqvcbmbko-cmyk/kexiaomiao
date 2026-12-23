import SwiftUI
import CampusDesign
import CampusCore

struct CampusOnboarding: View {
    enum Outcome { case normal, bind, demo }

    @Environment(\.theme) private var theme
    @AppStorage("campus.theme.mode") private var themeRaw = CampusThemeMode.system.rawValue
    @AppStorage("campus.home.mapCampus") private var campus = "kaiyuan"
    @State private var selected = CampusNoticeController.savedCollegeIDs()
    @State private var query = ""
    @State private var step = 0
    var replay = false
    let onFinish: (Outcome) -> Void

    private let pages = [
        ("你好，科小喵", "河南科技大学校园助手，先选一个外观和常驻校区。"),
        ("校园日常，一屏搞定", "用首页常用卡片和工具快速打开校园服务。"),
        ("订阅你的学院通知", "选择你关注的学院，可在校园通知中修改。"),
        ("开启有条不紊的校园生活", "连接校园账号同步课表和考试，也可以先体验充电桩示例数据。")
    ]

    var body: some View {
        ZStack {
            CampusBackground()
            VStack(spacing: 12) {
                HStack(spacing: 9) {
                    AppIconView().frame(width: 32, height: 32).clipShape(RoundedRectangle(cornerRadius: 8))
                    Text("科小喵").font(.campus(16, .bold)).foregroundStyle(theme.ink)
                    Spacer()
                    Button(replay ? "关闭" : "跳过") { finish(.normal) }
                        .font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                        .frame(minWidth: 44, minHeight: 44)
                }
                ScrollView {
                    VStack(alignment: .leading, spacing: 15) {
                        Text(pages[step].0).font(.campus(31, .bold)).foregroundStyle(theme.ink)
                            .accessibilityAddTraits(.isHeader)
                        Text(pages[step].1).font(.campus(14)).foregroundStyle(theme.grey).lineSpacing(4)
                        switch step {
                        case 0: preferences
                        case 1: features
                        case 2: colleges
                        default: privacy
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 4)
                    .id(step)
                }
                footer
            }
            .frame(maxWidth: 520)
            .padding(.horizontal, 18)
            .padding(.bottom, 8)
        }
    }

    private var preferences: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("外观主题").font(.campus(14, .semibold)).foregroundStyle(theme.ink)
            CampusSegmented(options: CampusThemeMode.allCases.map { ($0.rawValue, $0.label) }, selection: $themeRaw)
            Text("常驻校区").font(.campus(14, .semibold)).foregroundStyle(theme.ink).padding(.top, 8)
            ForEach(["kaiyuan", "xiyuan"], id: \.self) { item in
                Button { campus = item } label: {
                    SurfaceCard(radius: 16, padding: 14) {
                        HStack {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(CampusGeo.campusShortLabel(item) + "校区")
                                    .font(.campus(15, .bold)).foregroundStyle(theme.ink)
                                Text(item == "kaiyuan" ? "公教 / 图书馆 / 乾嘉菁德生活区" : "教学楼 / 天桥操场 / 南北苑")
                                    .font(.campus(12)).foregroundStyle(theme.grey)
                            }
                            Spacer()
                            Image(systemName: campus == item ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(campus == item ? theme.iris : theme.grey)
                        }
                    }
                }
                .buttonStyle(PressScaleButtonStyle())
                .accessibilityAddTraits(campus == item ? .isSelected : [])
            }
        }
    }

    private var features: some View {
        VStack(spacing: 10) {
            feature(.map, "双校区 3D 地图", "查建筑、快递点与澡堂，离线使用。")
            feature(.bolt, "实时充电桩", "查看各站点空闲数和插口明细。")
            feature(.grid, "自定义首页", "上滑打开卡片，长按图标可在常用和工具之间移动。")
            feature(.book, "学习通与河科汇", "学习待办、资料投稿和考前复习。")
            feature(.cap, "成绩和体测", "查询教务成绩、测算期末绩点与体测分数。")
            feature(.bell, "校园通知", "浏览学校公告、教务通知和订阅学院的消息。")
        }
    }

    private var colleges: some View {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let list = CampusNotice.CollegeSource.all.filter {
            search.isEmpty || ($0.shortName + $0.fullName).localizedCaseInsensitiveContains(search)
        }
        return VStack(alignment: .leading, spacing: 8) {
            CampusSearchField(placeholder: "搜索学院名称", text: $query)
            Text("已选 \(selected.count) / 5").font(.campus(12, .semibold)).foregroundStyle(theme.grey)
            LazyVStack(spacing: 6) {
                ForEach(list) { college in
                    Button {
                        if selected.contains(college.id) { selected.remove(college.id) }
                        else if selected.count < 5 { selected.insert(college.id) }
                    } label: {
                        SurfaceCard(radius: 13, padding: 12) {
                            HStack {
                                Text(college.fullName).font(.campus(13.5, .semibold)).foregroundStyle(theme.ink)
                                Spacer()
                                if selected.contains(college.id) {
                                    Image(systemName: "checkmark.circle.fill").foregroundStyle(theme.iris)
                                }
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(selected.count >= 5 && !selected.contains(college.id))
                    .accessibilityAddTraits(selected.contains(college.id) ? .isSelected : [])
                }
            }
        }
    }

    private var privacy: some View {
        VStack(spacing: 11) {
            feature(.shield, "官方网页登录", "在学校统一身份认证页面输入账号，登录状态保存在本机。")
            feature(.calendar, "课表与考试", "登录后可查看个人课表、考试时间和考场信息。")
            feature(.map, "离线地图", "开元与西苑的地图随应用提供。")
        }
    }

    private func feature(_ icon: CampusIconName, _ title: String, _ subtitle: String) -> some View {
        SurfaceCard(radius: 16, padding: 14) {
            HStack(spacing: 10) {
                CampusIcon(icon, size: 18, color: theme.iris)
                    .frame(width: 36, height: 36).background(theme.irisTint, in: RoundedRectangle(cornerRadius: 11))
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.campus(14.5, .bold)).foregroundStyle(theme.ink)
                    Text(subtitle).font(.campus(12)).foregroundStyle(theme.grey)
                }
                Spacer()
            }
        }
    }

    private var footer: some View {
        VStack(spacing: 9) {
            HStack(spacing: 6) {
                ForEach(pages.indices, id: \.self) { index in
                    Capsule().fill(step == index ? theme.iris : theme.hairline)
                        .frame(width: step == index ? 20 : 7, height: 6)
                }
            }
            .accessibilityLabel("第 \(step + 1) 步，共 \(pages.count) 步")
            if step == 3 {
                if replay {
                    button("完成", primary: true) { finish(.normal) }
                } else {
                    button("绑定校园账号", primary: true) { finish(.bind) }
                    button("先用示例数据逛逛", primary: false) { finish(.demo) }
                }
                button("上一步", primary: false) { move(-1) }
            } else {
                HStack(spacing: 8) {
                    if step > 0 { button("上一步", primary: false) { move(-1) } }
                    button("下一步", primary: true) { move(1) }
                }
            }
        }
    }

    private func button(_ title: String, primary: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.campus(14, .semibold))
                .foregroundStyle(primary ? .white : theme.ink)
                .frame(maxWidth: .infinity, minHeight: 43)
                .background(primary ? theme.iris : theme.chip, in: RoundedRectangle(cornerRadius: 13))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private func move(_ delta: Int) {
        Haptics.light()
        withAnimation(Motion.quick) { step += delta }
    }

    private func finish(_ outcome: Outcome) {
        Haptics.light()
        CampusNoticeController.persistCollegeIDs(selected)
        onFinish(outcome)
    }
}
