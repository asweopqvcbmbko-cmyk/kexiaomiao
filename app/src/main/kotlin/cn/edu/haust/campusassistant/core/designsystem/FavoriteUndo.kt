package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay

@Composable
internal fun rememberFavoriteToggleWithUndo(
    favorites: Set<String>,
    onToggle: (String) -> Unit,
    snackbar: SnackbarHostState,
    removalMessage: String,
): (String) -> Unit {
    var requestedRemoval by remember { mutableStateOf<String?>(null) }
    var offer by remember { mutableStateOf<String?>(null) }
    val latestFavorites by rememberUpdatedState(favorites)
    val latestToggle by rememberUpdatedState(onToggle)

    LaunchedEffect(requestedRemoval) {
        val id = requestedRemoval ?: return@LaunchedEffect
        // A remote toggle can fail. Expire the request without announcing an unconfirmed removal.
        delay(8_000)
        if (requestedRemoval == id) requestedRemoval = null
    }
    LaunchedEffect(favorites, requestedRemoval) {
        val id = requestedRemoval
        if (id != null && id !in favorites) {
            requestedRemoval = null
            offer = id
        }
        if (offer?.let(favorites::contains) == true) offer = null
    }
    LaunchedEffect(offer) {
        val id = offer ?: return@LaunchedEffect
        val result = snackbar.showSnackbar(removalMessage, "撤销", duration = SnackbarDuration.Short)
        if (offer == id) {
            offer = null
            if (result == SnackbarResult.ActionPerformed && id !in latestFavorites) latestToggle(id)
        }
    }
    return { id ->
        offer = null
        requestedRemoval = id.takeIf { it in favorites }
        onToggle(id)
    }
}
