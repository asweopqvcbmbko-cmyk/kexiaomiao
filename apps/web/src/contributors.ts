import { REWARD_QR_IMAGE } from './sponsors'
import type { SponsorRecipient } from './sponsors-remote'

export type ContributorId = 'kexiaomiao' | 'hekehui' | 'charge'

export type ContributorProfile = {
  id: ContributorId
  sponsorRecipient: SponsorRecipient
  /** 切换标签短名 */
  tabLabel: string
  /** 负责模块名称 */
  moduleName: string
  /** 合作者对外署名（姓名或昵称） */
  authorName: string
  /** GitHub 用户名（可选，仅用于展示或致谢） */
  github?: string
  /** 模块内轻量胶囊的一句话说明 */
  tagline: string
  /** 赞赏页 / 赞赏弹窗里的详细说明 */
  supportNote: string
  /** 微信赞赏码图片（为 null 时自动展示待上传占位态） */
  qrImage: string | null
  /** 保存到系统相册时的文件名前缀 */
  qrFilePrefix: string
  /** 未上传赞赏码时的指引文件名 */
  expectedAssetName?: string
}

/**
 * 自动扫描合作者赞赏码图片（放图即生效，无需改动 import，也不会因缺图导致构建失败）：
 * - 河科汇作者：apps/web/src/assets/reward-qr-hekehui.(jpg|jpeg|png|webp)
 * - 充电桩作者：apps/web/src/assets/reward-qr-charge.(jpg|jpeg|png|webp)
 */
const contributorQrAssets = import.meta.glob<string>(
  './assets/reward-qr-*.{png,jpg,jpeg,webp}',
  { eager: true, import: 'default' }
)

function findContributorQr(slug: string): string | null {
  const prefix = `./assets/reward-qr-${slug}.`
  for (const [path, url] of Object.entries(contributorQrAssets)) {
    if (path.toLowerCase().startsWith(prefix)) {
      return url
    }
  }
  return null
}

/**
 * 科小喵核心作者与共建合作者配置。
 * 合作者如需更新自己的署名与微信赞赏码：
 * 1. 修改下方对应条目的 authorName / tagline / supportNote；
 * 2. 将微信赞赏码图片放到 apps/web/src/assets/reward-qr-<id>.jpg（如 reward-qr-hekehui.jpg）。
 */
export const CONTRIBUTORS: readonly ContributorProfile[] = [
  {
    id: 'kexiaomiao',
    sponsorRecipient: 'shiyun',
    tabLabel: '科小喵',
    moduleName: '科小喵主应用',
    authorName: '诗云',
    github: 'asweopqvcbmbko-cmyk',
    tagline: '科小喵客户端维护与校园适配',
    supportNote:
      '科小喵由 诗云 发起并主维护，负责客户端整体架构、教务课表/考试/空教室/电费适配、开元校区 3D 地图、灵动岛/流体云与桌面小组件等核心功能。应用将继续保持简洁、免费开源和无广告打扰，你的赞赏将用于测试设备、日常维护与后续校园适配，完全自愿。',
    qrImage: REWARD_QR_IMAGE,
    qrFilePrefix: 'KeXiaoMiao-Reward-QR'
  },
  {
    id: 'hekehui',
    sponsorRecipient: 'weiming',
    tabLabel: '河科汇',
    moduleName: '河科汇资料库',
    authorName: '未名',
    github: 'yanm50408-ctrl',
    tagline: '资料整理、西苑 3D 建模与河科汇维护',
    supportNote:
      '河科汇资料库、在线文档预览、绩点计算器与西苑校区 3D 建模由 未名 独立整理与维护。如果这些资料与功能帮到了你，欢迎请作者喝杯奶茶。',
    qrImage: findContributorQr('hekehui'),
    qrFilePrefix: 'Hekehui-Reward-QR',
    expectedAssetName: 'reward-qr-hekehui.jpg'
  },
  {
    id: 'charge',
    sponsorRecipient: 'qianze',
    tabLabel: '充电桩',
    moduleName: '校园充电桩服务',
    authorName: '谴责',
    github: 'QianZe0628',
    tagline: '自建充电后端、楼栋插口实时数据与灵动岛',
    supportNote:
      '校园充电桩实时空闲查询、自建聚合后端、空口提醒与充电灵动岛由 谴责 独立维护并承担服务器开销。如果帮你在高峰期抢到了空口，欢迎支持服务器续费。',
    qrImage: findContributorQr('charge'),
    qrFilePrefix: 'Charge-Reward-QR',
    expectedAssetName: 'reward-qr-charge.jpg'
  }
] as const

export function getContributor(id: ContributorId): ContributorProfile {
  return CONTRIBUTORS.find((c) => c.id === id) ?? CONTRIBUTORS[0]
}
