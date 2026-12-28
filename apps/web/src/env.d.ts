declare global {
  interface Window {
    haust?: {
      ai?: import('./lib/ai').AIService
      nativeAuth?: (request: import('./types').AuthRequest, options: import('./types').AuthOptions) => Promise<import('./types').AuthResult>
      saveImageToGallery?: (dataUrl: string, filename?: string) => Promise<import('./types').GalleryResult>
      chaoxingLogin?: () => Promise<{ loggedIn: boolean }>
      clearReloginCooldown?: (platform?: 'school' | 'chaoxing') => void
      chaoxingDashboard?: (
        onWorks?: (works: import('./types').ChaoxingWork[]) => void,
        opts?: { bypassCooldown?: boolean }
      ) => Promise<import('./types').ChaoxingDashboard>
      chaoxingActivities?: (ignoredCourses?: string[]) => Promise<import('./types').ChaoxingActivitiesResult>
      chaoxingProgress?: (ignoredCourses?: string[]) => Promise<import('./types').ChaoxingProgressResult>
      chaoxingCourses?: () => Promise<{ loggedIn: boolean; authRequired?: boolean; courses: import('./types').ChaoxingCourse[]; error?: string }>
      chaoxingCourseMaterials?: (
        course: Pick<import('./types').ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'enc'>,
        folderId?: string,
        folderEnc?: string
      ) => Promise<import('./types').ChaoxingCourseMaterialsResult>
      downloadChaoxingMaterial?: (
        course: Pick<import('./types').ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'courseName'>,
        item: Pick<import('./types').ChaoxingCourseMaterialItem, 'dataId' | 'objectId' | 'name' | 'downloadUrl'>,
        onProgress?: (pct: number) => void
      ) => Promise<import('./types').CourseFileDownloadResult>
      openDownloadedFile?: (uri: string, mimeType?: string) => Promise<{ opened: boolean; message?: string }>
      chaoxingCourseCache?: () => {
        activities: import('./types').ChaoxingActivitiesResult | null
        progress: import('./types').ChaoxingProgressResult | null
      }
      airconElectricity?: import('./types').AirconElectricityService
      airconRequest?: (url: string) => Promise<{ status: number; data: unknown }>
      dormElectricity?: import('./types/dorm-electricity').DormElectricityService
      authorizeDormElectricity?: () => Promise<boolean>
      status: () => Promise<import('./types').SessionStatus>
      login: (schoolLogin?: import('./types').SchoolLogin) => Promise<import('./types').SessionStatus>
      refreshCourses: () => Promise<import('./types').CourseTable>
      refreshExams: () => Promise<{ fetchedAt: string; exams: import('./types').Exam[] }>
      electiveProfiles?: (opts?: import('./types/electives').ElectiveFetchOptions) => Promise<import('./types').ElectiveProfilesResult>
      electiveData?: (profileId: string, opts?: import('./types/electives').ElectiveFetchOptions) => Promise<import('./types').ElectiveDataResult>
      electiveOperate?: (profileId: string, lessonId: string, action: import('./types').ElectiveOperateAction) => Promise<import('./types').ElectiveOperateResult>
      openElectivePortal?: (url?: string) => Promise<boolean>
      evaluationForm?: () => Promise<import('./types').EvaluationFormResult>
      evaluationSubmit?: (payload: import('./types').EvaluationSubmitPayload) => Promise<import('./types').EvaluationSubmitResult>
      openEvaluationPortal?: (url?: string) => Promise<boolean>
      refreshGrades?: () => Promise<import('./types').GradesResult>
      syncFitness?: () => Promise<{ ok: boolean; needPortal: boolean; data: import('./types').FitnessResult | null }>
      openFitnessPortal?: (url?: string, title?: string) => Promise<{ ok: boolean; data: import('./types').FitnessResult | null }>
      refreshNotices: () => Promise<{ fetchedAt: string; items: import('./types').NoticeItem[]; stale?: boolean }>
      refreshChargers: (opts?: { poll?: boolean }) => Promise<import('./types').ChargerData>
      /** 充电后端（ADR-006 匿名设备凭证），仅访问 charge.qianze.top */
      chargeStations?: (opts?: { slim?: boolean; onlyFree?: boolean; provider?: string; poll?: boolean }) => Promise<import('./android/lib/charge-core').StationList>
      chargeSiteDetail?: (name: string, provider: string, opts?: { poll?: boolean }) => Promise<import('./android/lib/charge-core').SiteDetail>
      chargeFavorites?: () => Promise<import('./android/lib/charge-backend').ChargeFavorite[]>
      chargeAddFavorite?: (fav: import('./android/lib/charge-backend').ChargeFavorite) => Promise<boolean>
      chargeRemoveFavorite?: (favKey: string) => Promise<boolean>
      chargeNotifySubs?: () => Promise<import('./android/lib/charge-backend').NotifySub[]>
      chargeAddNotifySub?: (sub: import('./android/lib/charge-backend').NotifySubPayload) => Promise<import('./android/lib/charge-backend').NotifySub>
      chargeRemoveNotifySub?: (favKey: string) => Promise<boolean>
      chargePollEvents?: () => Promise<import('./android/lib/charge-backend').ChargeEvent[]>
      chargeAckEvents?: (ids: number[]) => Promise<void>
      chargeRotateDevice?: () => Promise<void>
      chargeRevokeDevice?: () => Promise<void>
      chargeDeviceState?: () => Promise<import('./android/lib/charge-backend').DeviceState>
      chargeAppConfig?: () => Promise<unknown>
      chargeRecordAdVisit?: (visit: import('./android/lib/charge-backend').ChargeAdVisit) => Promise<{ url?: string }>
      chargeAppSponsors?: () => Promise<import('./types').ChargeSponsorEntry[]>
      chargeTrackEvents?: (payload: import('./android/lib/charge-track').ChargeTrackBatchPayload) => Promise<{ ok: boolean; accepted?: number; skipped?: boolean }>
      chargeVisitorId?: () => string
      refreshCard: () => Promise<import('./types').CardInfo>
      classroomMeta?: (campus?: string) => Promise<import('./types').ClassroomMeta>
      classroomFree?: (query: import('./types').ClassroomDayQuery) => Promise<import('./types').ClassroomQueryResult>
      noticeBody: (item: import('./types').NoticeItem) => Promise<import('./types').NoticeBody>
      fetchNoticeImage?: (url: string, referer?: string) => Promise<string | null>
      cached: () => Promise<{
        courses: import('./types').CourseTable | null
        exams: { exams: import('./types').Exam[]; fetchedAt?: string } | null
        grades?: import('./types').GradesResult | null
        notices: { items: import('./types').NoticeItem[]; fetchedAt?: string } | null
        chargers: import('./types').ChargerData | null
        card: import('./types').CardInfo | null
        session: import('./types').SessionStatus | null
      }>
      openExternal: (url: string) => Promise<boolean>
      openInApp?: (url: string, title?: string, downloadSubDir?: string) => Promise<boolean>
      launchApp?: (packageName: string) => Promise<{ launched: boolean; installed: boolean }>
      credStatus: () => Promise<{ saved: boolean; username: string; encryptionAvailable: boolean }>
      credSave?: (username: string, password: string) => Promise<boolean>
      credClear?: () => Promise<boolean>
      /** 安卓状态栏配色（跟主题走）；桌面版没有这个方法，调用方要可选链 */
      statusBar?: (o: { color: string; dark: boolean }) => Promise<boolean>
      clearCred: () => Promise<boolean>
      clearChaoxing?: () => Promise<boolean>
      clearCache: () => Promise<boolean>
      onSession: (cb: (st: import('./types').SessionStatus) => void) => () => void
    }
  }
}

export {}
