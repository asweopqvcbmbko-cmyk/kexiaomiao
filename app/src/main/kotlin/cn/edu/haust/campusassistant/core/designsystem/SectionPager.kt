package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.drop

@Composable
internal fun rememberSectionPager(
    count: Int,
    selection: Int,
    onSettled: (Int) -> Unit,
): PagerState {
    val state = rememberPagerState(initialPage = selection) { count }
    val onSelection by rememberUpdatedState(onSettled)
    val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    LaunchedEffect(selection, reduced) {
        if (selection != state.currentPage || state.currentPageOffsetFraction != 0f) {
            if (reduced) state.scrollToPage(selection)
            else state.animateScrollToPage(selection, animationSpec = MiuixNavSpecs.tabPagerSpring)
        }
    }
    LaunchedEffect(state) {
        snapshotFlow { state.settledPage }.drop(1).collect { onSelection(it) }
    }
    return state
}
