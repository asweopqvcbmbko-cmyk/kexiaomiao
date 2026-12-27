/**
 * 河科大官方线上公选课目录（超星 / 智慧树，共 130 门）
 * 纯静态公开课程元数据，不含任何用户隐私或动态执行逻辑。
 */
export type HaustOnlinePlatform = '超星' | '智慧树'
export type HaustOnlineElectiveEntry = {
  code: string
  name: string
  category: string
  platform: HaustOnlinePlatform
  credits: number
}

export const HAUST_ONLINE_ELECTIVES: readonly HaustOnlineElectiveEntry[] = [
  { code: "6111001", name: "带您走进西藏", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111015", name: "逻辑学导论", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111018", name: "影视鉴赏", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111026", name: "声光影的内心感动：电影视听语言", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111039", name: "漫画艺术欣赏与创作", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111041", name: "艺术鉴赏", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111043", name: "情绪管理", category: "心理健康类", platform: "超星", credits: 1 },
  { code: "6111045", name: "幸福心理学", category: "心理健康类", platform: "超星", credits: 1 },
  { code: "6111047", name: "大学生就业指导", category: "就业指导类", platform: "超星", credits: 1 },
  { code: "6111048", name: "职业生涯提升", category: "就业指导类", platform: "超星", credits: 1 },
  { code: "6111052", name: "创新创业大赛赛前特训", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111057", name: "创业人生", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111058", name: "敦煌的艺术", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111059", name: "走进故宫", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111075", name: "中原文化（文学篇）", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111077", name: "孙子兵法中的思维智慧", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111103", name: "音乐鉴赏", category: "艺体教育类", platform: "智慧树", credits: 2 },
  { code: "6111105", name: "“非遗”之首——昆曲经典艺术欣赏", category: "艺体教育类", platform: "智慧树", credits: 2 },
  { code: "6111115", name: "领导力与高效能组织", category: "就业指导类", platform: "智慧树", credits: 2 },
  { code: "6111118", name: "成功求职六步走", category: "就业指导类", platform: "智慧树", credits: 1 },
  { code: "6111124", name: "商业计划书制作与演示", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111140", name: "思辨与创新", category: "创新创业类", platform: "智慧树", credits: 2 },
  { code: "6111154", name: "管理百年", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111166", name: "对话诺奖大师", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111167", name: "园林艺术概论", category: "艺术教育类", platform: "超星", credits: 2 },
  { code: "6111169", name: "宋崇导演教你拍摄微电影", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111170", name: "人工智能与信息社会", category: "自然科学类", platform: "超星", credits: 2 },
  { code: "6111175", name: "无人机设计导论", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111184", name: "人力资源招聘与选拔", category: "就业指导类", platform: "超星", credits: 3 },
  { code: "6111190", name: "实验安全你我他", category: "自然科学类", platform: "智慧树", credits: 1 },
  { code: "6111204", name: "中华水文化", category: "人文社科类", platform: "智慧树", credits: 1.5 },
  { code: "6111218", name: "《道德经》的智慧启示", category: "人文社科类", platform: "智慧树", credits: 2.5 },
  { code: "6111221", name: "品三国，论领导艺术", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111230", name: "批判性思维", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111231", name: "纺织非遗：让世界读懂中国之美", category: "艺术教育类", platform: "智慧树", credits: 2 },
  { code: "6111233", name: "丝绸之路上的民族", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111239", name: "生态文明——撑起美丽中国梦", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111243", name: "华人的心理、行为与文化", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111276", name: "中华传统文化之戏曲瑰宝", category: "艺术教育类", platform: "超星", credits: 1 },
  { code: "6111301", name: "脑洞大开背后的创新思维", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111302", name: "人力资源管理：基于创新创业视角", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111303", name: "创新、发明与专利实务", category: "创新创业类", platform: "超星", credits: 2 },
  { code: "6111338", name: "解码国家安全", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111352", name: "书法鉴赏", category: "艺体教育类", platform: "超星", credits: 2.5 },
  { code: "6111353", name: "戏曲鉴赏", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111354", name: "艺术导论", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111357", name: "魅力科学", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111359", name: "女性学：女性精神在现代社会中的挑战", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111372", name: "文艺复兴:欧洲由衰及盛的转折点", category: "人文社科类", platform: "超星", credits: 1.5 },
  { code: "6111383", name: "机器的征途：空天科技", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111396", name: "中医养生学", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111397", name: "探寻中国茶：一片树叶的传奇之旅", category: "人文社科类", platform: "超星", credits: 1.5 },
  { code: "6111399", name: "突发事件及自救互救", category: "自然科学类", platform: "超星", credits: 1.5 },
  { code: "6111419", name: "法律与社会", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111429", name: "《诗经》导读", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111434", name: "大学美育", category: "艺术教育类", platform: "智慧树", credits: 1 },
  { code: "6111454", name: "美学原理", category: "艺术教育类", platform: "超星", credits: 1.5 },
  { code: "6111456", name: "美术鉴赏", category: "艺体教育类", platform: "智慧树", credits: 2.5 },
  { code: "6111457", name: "戏剧鉴赏", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111458", name: "舞蹈鉴赏", category: "艺体教育类", platform: "超星", credits: 2 },
  { code: "6111469", name: "走进西方音乐", category: "艺体教育类", platform: "超星", credits: 1 },
  { code: "6111482", name: "古埃及文明", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111502", name: "中国戏曲剧种鉴赏", category: "艺术教育类", platform: "智慧树", credits: 2 },
  { code: "6111511", name: "健康与健康能力", category: "艺体教育类", platform: "超星", credits: 1 },
  { code: "6111534", name: "公共治理与非政府组织", category: "人文社科类", platform: "超星", credits: 1.5 },
  { code: "6111545", name: "“性”福好“孕”课堂：妊娠与分娩", category: "自然科学类", platform: "智慧树", credits: 1.5 },
  { code: "6111550", name: "运动康复——守护关节健康", category: "艺体教育类", platform: "智慧树", credits: 1 },
  { code: "6111582", name: "中华文化才艺", category: "艺体教育类", platform: "超星", credits: 1 },
  { code: "6111590", name: "拉美文化", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111597", name: "生命安全与救援", category: "自然科学类", platform: "超星", credits: 1.5 },
  { code: "6111600", name: "恋爱心理学", category: "心理健康类", platform: "超星", credits: 1 },
  { code: "6111602", name: "毒品危害与防范", category: "心理健康类", platform: "超星", credits: 1 },
  { code: "6111623", name: "人工智能与科学之美", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111632", name: "辐射与防护", category: "自然科学类", platform: "超星", credits: 2 },
  { code: "6111648", name: "改革开放与新时代", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111666", name: "说说员工与老板的那些事", category: "就业指导类", platform: "超星", credits: 1 },
  { code: "6111667", name: "精益——大学生创新与创业", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111678", name: "大学生安全文化", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111679", name: "你不知道的毒品真相", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111685", name: "人工智能与国家安全", category: "人文社科类", platform: "智慧树", credits: 1 },
  { code: "6111686", name: "公务员考试理论与实践", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111689", name: "做自己的心理压力调节师", category: "心理健康类", platform: "智慧树", credits: 1 },
  { code: "6111707", name: "网络空间安全概论", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111713", name: "前沿科学与创新", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111716", name: "创新创业：核心技能与行动地图", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111717", name: "初入职场必备技能", category: "就业指导类", platform: "超星", credits: 1 },
  { code: "6111718", name: "大学生创业法律服务", category: "创新创业类", platform: "智慧树", credits: 1 },
  { code: "6111720", name: "心理健康：自我认知与情绪管理", category: "心理健康类", platform: "超星", credits: 1 },
  { code: "6111723", name: "园林花卉文化与鉴赏", category: "艺体教育类", platform: "超星", credits: 1 },
  { code: "6111725", name: "鸿蒙系统应用开发基础知识", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111753", name: "国家安全教育", category: "人文社科类", platform: "超星", credits: 2 },
  { code: "6111759", name: "创新设计梦工场", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111766", name: "我从地球来", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111779", name: "创新创业实战", category: "创新创业类", platform: "超星", credits: 1 },
  { code: "6111780", name: "花儿", category: "艺术教育类", platform: "智慧树", credits: 1 },
  { code: "6111782", name: "大学生朋辈心理辅导", category: "心理健康类", platform: "智慧树", credits: 1 },
  { code: "6111790", name: "无人驾驶车辆", category: "自然科学类", platform: "超星", credits: 1 },
  { code: "6111800", name: "人工智能安全与伦理", category: "人文社科类", platform: "超星", credits: 1 },
  { code: "6111803", name: "跨文化认知与文明互鉴：伊朗", category: "人文社科类", platform: "智慧树", credits: 1 },
  { code: "6111806", name: "化学与中国文明", category: "自然科学类", platform: "超星", credits: 1.5 },
  { code: "6111807", name: "微生物星球", category: "自然科学类", platform: "超星", credits: 0.5 },
  { code: "6111808", name: "AI赋能科研全流程", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111809", name: "毒品与艾滋病预防", category: "自然科学类", platform: "智慧树", credits: 1 },
  { code: "6111810", name: "生态文明通识", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111811", name: "脂肪的秘密——认识肥胖与健康", category: "自然科学类", platform: "智慧树", credits: 2 },
  { code: "6111812", name: "健康中国我行动—传统体育养生篇", category: "艺体教育类", platform: "智慧树", credits: 1.5 },
  { code: "6111813", name: "中华传统文化趣味谈", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111814", name: "国学与国学前沿", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111815", name: "中国非物质文化遗产", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111816", name: "文化遗产保护与研究概论", category: "人文社科类", platform: "智慧树", credits: 1 },
  { code: "6111817", name: "组织行为与领导力", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111818", name: "国际金融风云与智慧投资", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111819", name: "普通话水平测试", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111820", name: "趣读财务报表", category: "人文社科类", platform: "智慧树", credits: 1 },
  { code: "6111821", name: "可持续金融", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111822", name: "解读经济学密码", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111823", name: "金融资产定价", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111824", name: "西方经济学面面观", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111825", name: "客户关系管理", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111826", name: "商业伦理与社会责任", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111827", name: "商业伦理与职业道德", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111828", name: "“戏”说民商法", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111829", name: "经济外交", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111830", name: "低空政策与法规", category: "人文社科类", platform: "智慧树", credits: 1.5 },
  { code: "6111831", name: "乡村旅游与休闲农业", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111832", name: "乡村经营理论与实务", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111833", name: "社会保险", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111834", name: "中国传世名画鉴赏", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111835", name: "中国石窟艺术", category: "人文社科类", platform: "智慧树", credits: 2 },
  { code: "6111836", name: "舞蹈鉴赏——领略西部少数民族舞蹈之美", category: "人文社科类", platform: "智慧树", credits: 1 },
]

function normalizeCode(value?: string): string {
  return (value ?? '').normalize('NFKC').trim().toLowerCase()
}

function normalizeName(value?: string): string {
  return (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s:：—–\-《》“”"'()（）,，。.、；;]/g, '')
}

const BY_CODE = new Map<string, HaustOnlineElectiveEntry>()
const BY_NAME = new Map<string, HaustOnlineElectiveEntry>()
for (const entry of HAUST_ONLINE_ELECTIVES) {
  BY_CODE.set(normalizeCode(entry.code), entry)
  const nKey = normalizeName(entry.name)
  if (nKey && !BY_NAME.has(nKey)) BY_NAME.set(nKey, entry)
}

export function lookupHaustOnlineElective(input: { code?: string; name?: string }): HaustOnlineElectiveEntry | null {
  const codeKey = normalizeCode(input.code)
  if (codeKey) {
    const hit = BY_CODE.get(codeKey)
    if (hit) return hit
  }
  const nameKey = normalizeName(input.name)
  if (nameKey) {
    const hit = BY_NAME.get(nameKey)
    if (hit) return hit
  }
  return null
}
