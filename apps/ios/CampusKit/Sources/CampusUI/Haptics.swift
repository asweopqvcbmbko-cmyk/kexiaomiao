import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// 触感反馈 —— 对应 kexiaomiao `haptics.ts`（light / success / selection）。
public enum Haptics {
    public static func light() {
        #if canImport(UIKit)
        let g = UIImpactFeedbackGenerator(style: .light)
        g.prepare()
        g.impactOccurred()
        #endif
    }

    public static func selection() {
        #if canImport(UIKit)
        UISelectionFeedbackGenerator().selectionChanged()
        #endif
    }

    public static func success() {
        #if canImport(UIKit)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
    }
}
