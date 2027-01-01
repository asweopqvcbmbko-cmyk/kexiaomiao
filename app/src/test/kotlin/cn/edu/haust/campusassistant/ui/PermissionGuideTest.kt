package cn.edu.haust.campusassistant.ui

import android.provider.Settings
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.LaunchGuide
import cn.edu.haust.campusassistant.core.database.launchGuideFor
import cn.edu.haust.campusassistant.core.designsystem.*
import cn.edu.haust.campusassistant.feature.onboarding.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xhdpi")
class PermissionGuideTest {
    @get:Rule val rule = createComposeRule()

    @Test fun firstInstallUpgradeAndReturnAreMutuallyExclusive() {
        assertEquals(LaunchGuide.ONBOARDING, launchGuideFor(false, false))
        assertEquals(LaunchGuide.ONBOARDING, launchGuideFor(false, true))
        assertEquals(LaunchGuide.PERMISSIONS, launchGuideFor(true, false))
        assertEquals(LaunchGuide.DONE, launchGuideFor(true, true))
    }

    @Test fun onlyShowPermissionsAvailableOnDevice() {
        assertEquals(setOf(Access.LOCATION, Access.NOTIFICATIONS, Access.DND, Access.BATTERY,
            Access.PARCEL, Access.INSTALL), availableAccess(26).toSet())
        assertFalse(Access.EXACT in availableAccess(30))
        assertTrue(Access.EXACT in availableAccess(31))
        assertFalse(Access.FULL_SCREEN in availableAccess(33))
        assertTrue(Access.FULL_SCREEN in availableAccess(34))
        assertFalse(Access.LIVE in availableAccess(35))
        assertEquals(Access.entries, availableAccess(36))
    }

    @Test fun specialAccessUsesSystemSettingsAndHasAnAppFallback() {
        val pkg = "example.campus"
        val actions = mapOf(
            Access.PARCEL to Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS,
            Access.DND to Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS,
            Access.INSTALL to Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Access.EXACT to Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
            Access.FULL_SCREEN to Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
            Access.LIVE to Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS,
            Access.NOTIFICATIONS to Settings.ACTION_APP_NOTIFICATION_SETTINGS,
        )
        for (item in Access.entries) {
            val intents = accessSettings(item, pkg, 36)
            actions[item]?.let { assertEquals(it, intents.first().action) }
            assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, intents.last().action)
            assertEquals("package:$pkg", intents.last().dataString)
        }
    }

    @Test fun approvalIsOptionalAndDoesNotStartAutomatically() {
        var closed = false
        rule.setContent {
            TestPage(dark = false, scale = 1f) { PermissionPage(onClose = { closed = true }, firstVisit = true) }
        }
        rule.onNodeWithText("权限管理").assertIsDisplayed()
        rule.onNodeWithText("实时通知").assertDoesNotExist()
        rule.capturePage("permission_guide_light")
        rule.onNodeWithText("安装应用更新").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("完成，进入科小喵").performClick()
        rule.runOnIdle { assertTrue(closed) }
    }

    @Test fun largeTextAllEntriesScrollAndOnlyTappedPermissionIsRequested() {
        val selected = mutableListOf<Access>()
        val states = Access.entries.associateWith {
            if (it == Access.LOCATION) AccessState.APPROXIMATE else AccessState.MISSING
        }
        rule.setContent {
            TestPage(dark = true) {
                Column(Modifier.verticalScroll(rememberScrollState())) { AccessRows(states) { selected.add(it) } }
            }
        }
        rule.onNodeWithText("大致位置").assertIsDisplayed()
        for (item in Access.entries) rule.onNodeWithText(item.title).performScrollTo().assertIsDisplayed()
        rule.capturePage("permission_special_dark")
        rule.runOnIdle { assertTrue(selected.isEmpty()) }
        rule.onNodeWithText("取件码通知访问").performScrollTo().performClick()
        rule.runOnIdle { assertEquals(listOf(Access.PARCEL), selected) }
    }

    @Test fun winterPaletteSelectionKeepsClassicColors() {
        AccentPaletteMode.entries.forEach {
            assertEquals(it, AccentPaletteMode.fromKey(it.key))
            assertEquals(DarkIrisPalette, resolveUiPalette(true, UiStyle.CLASSIC, it))
        }
        assertEquals(LightAppleBluePalette, resolveUiPalette(false, UiStyle.WINTER, AccentPaletteMode.APPLE_BLUE))
        assertEquals(AccentPaletteMode.WINTER_NIGHT, AccentPaletteMode.fromKey("unknown"))
    }
}
