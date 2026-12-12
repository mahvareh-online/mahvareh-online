package com.mahvarehonline.app

import android.app.PictureInPictureParams
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.Rational
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.getcapacitor.BridgeActivity
import kotlin.math.roundToInt

/**
 * Single Activity serving both Android Phone/Tablet and Android TV (LEANBACK_LAUNCHER).
 *
 * Architecture:
 *  - Detects Android TV automatically via UiModeManager + FEATURE_LEANBACK and loads
 *    /tv/index.html on TVs or /index.html on phones/tablets.
 *  - Configures edge-to-edge system bars via WindowCompat + WindowInsetsCompat so top
 *    status bar / notch and bottom gesture / 3-button / swipe-up bars never clip content,
 *    and pushes live CSS-px safe-area insets + navMode to the WebView.
 *  - Hides system bars cleanly on Android TV (including AOSP TV boxes) with transient swipe.
 *  - Hosts a hardware-accelerated Media3 PlayerView directly behind the Capacitor
 *    WebView (transparent background when playing) so HTML controls, EPG, and TV D-pad
 *    overlays stay crisp on top of ExoPlayer video.
 *  - Intercepts Android TV D-pad, Back, Channel +/-, Media, and Digit remote keys in
 *    dispatchKeyEvent and forwards them reliably to NativeMediaPlugin -> JS.
 *  - Supports real Android Picture-in-Picture and immersive fullscreen on phones.
 */
@OptIn(UnstableApi::class)
class MainActivity : BridgeActivity() {

    data class SafeInsets(
        val top: Int = 0,
        val bottom: Int = 0,
        val left: Int = 0,
        val right: Int = 0,
        val navMode: String = "none",
        val isFullscreen: Boolean = false,
    )

    private var playerContainer: FrameLayout? = null
    private var playerView: PlayerView? = null
    private var nativePlugin: NativeMediaPlugin? = null

    private var isNativeFullscreen = false
    private var isPlayerVisible = false
    private var isPlayerSessionActive = false
    private var currentSafeInsets = SafeInsets()

    val isAndroidTv: Boolean
        get() = BuildConfig.IS_TV_FLAVOR

    override fun onCreate(savedInstanceState: Bundle?) {
        // Switch away from AppTheme.NoActionBarLaunch immediately so @drawable/splash
        // never lingers as a background behind the transparent WebView or PlayerView.
        setTheme(R.style.AppTheme_NoActionBar)
        registerPlugin(NativeMediaPlugin::class.java)
        super.onCreate(savedInstanceState)

        configureEdgeToEdgeSystemBars()
        setupNativePlayerLayer()
        observeWindowInsets()

        if (isAndroidTv) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            applySystemUiVisibility(immersive = true)
            // Route Android TV directly to the 10-foot Leanback D-pad UI
            bridge?.webView?.post {
                val base = bridge?.serverUrl?.trimEnd('/') ?: "https://localhost"
                val current = bridge?.webView?.url ?: ""
                if (!current.contains("/tv/")) {
                    bridge?.webView?.loadUrl("$base/tv/index.html")
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (isAndroidTv || isNativeFullscreen) {
            applySystemUiVisibility(immersive = true)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && (isAndroidTv || isNativeFullscreen)) {
            applySystemUiVisibility(immersive = true)
        }
    }

    fun registerNativeMediaPlugin(plugin: NativeMediaPlugin) {
        nativePlugin = plugin
        plugin.emitInsetsChanged(currentSafeInsets)
    }

    fun getCurrentSafeInsets(): SafeInsets = currentSafeInsets

    private fun configureEdgeToEdgeSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
            window.attributes = lp
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            @Suppress("DEPRECATION")
            window.statusBarColor = Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = Color.TRANSPARENT
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }

        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    private fun observeWindowInsets() {
        val root = window.decorView
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, windowInsets ->
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            val barsAndCutout = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val navBars = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars())
            val systemGestures = windowInsets.getInsets(WindowInsetsCompat.Type.systemGestures())
            val navVisible = windowInsets.isVisible(WindowInsetsCompat.Type.navigationBars())

            val immersive = isNativeFullscreen || isAndroidTv
            val rawTop = if (isNativeFullscreen) 0 else barsAndCutout.top
            val rawBottom = if (isNativeFullscreen) 0 else barsAndCutout.bottom
            val rawLeft = if (isNativeFullscreen) 0 else barsAndCutout.left
            val rawRight = if (isNativeFullscreen) 0 else barsAndCutout.right

            val navMode = detectNavMode(
                navVisible = navVisible,
                navBottomPx = navBars.bottom,
                navLeftPx = navBars.left,
                navRightPx = navBars.right,
                gestureLeftPx = systemGestures.left,
                gestureRightPx = systemGestures.right,
                density = density,
                immersive = immersive,
            )

            val next = SafeInsets(
                top = (rawTop / density).roundToInt().coerceAtLeast(0),
                bottom = (rawBottom / density).roundToInt().coerceAtLeast(0),
                left = (rawLeft / density).roundToInt().coerceAtLeast(0),
                right = (rawRight / density).roundToInt().coerceAtLeast(0),
                navMode = navMode,
                isFullscreen = isNativeFullscreen,
            )
            if (next != currentSafeInsets) {
                currentSafeInsets = next
                nativePlugin?.emitInsetsChanged(next)
            }
            ViewCompat.onApplyWindowInsets(view, windowInsets)
        }
        ViewCompat.requestApplyInsets(root)
    }

    private fun detectNavMode(
        navVisible: Boolean,
        navBottomPx: Int,
        navLeftPx: Int,
        navRightPx: Int,
        gestureLeftPx: Int,
        gestureRightPx: Int,
        density: Float,
        immersive: Boolean,
    ): String {
        if (immersive || !navVisible) return "none"
        val bottomDp = navBottomPx / density
        val sideNavDp = maxOf(navLeftPx, navRightPx) / density
        val sideGestureDp = maxOf(gestureLeftPx, gestureRightPx) / density
        // In Android 10+ gesture navigation, left/right back-gesture zones exist while
        // the bottom pill inset is narrow (~16-32dp) and side nav bar inset is 0.
        if (sideNavDp >= 36f) return "three-button"
        if (bottomDp >= 40f && sideGestureDp == 0f) return "three-button"
        if (bottomDp > 0f && (sideGestureDp > 0f || bottomDp < 40f)) return "gesture"
        if (bottomDp >= 40f) return "three-button"
        return "none"
    }

    private fun buildParentLayoutParams(
        parent: ViewGroup,
        width: Int,
        height: Int,
        leftMargin: Int = 0,
        topMargin: Int = 0,
    ): ViewGroup.LayoutParams {
        return when (parent) {
            is CoordinatorLayout -> CoordinatorLayout.LayoutParams(width, height).apply {
                this.gravity = Gravity.TOP or Gravity.LEFT
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
            is FrameLayout -> FrameLayout.LayoutParams(width, height).apply {
                this.gravity = Gravity.TOP or Gravity.LEFT
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
            else -> ViewGroup.MarginLayoutParams(width, height).apply {
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
        }
    }

    private fun setupNativePlayerLayer() {
        val webView = bridge?.webView ?: return
        val appBg = Color.parseColor(if (isAndroidTv) "#0c0d10" else "#140a0a")
        window.setBackgroundDrawable(ColorDrawable(appBg))
        window.decorView.setBackgroundColor(appBg)
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        // Keep CSS pixel scale deterministic so Android TV / system font-size accessibility
        // scaling does not blow up fixed 10-foot UI controls out of frame.
        runCatching { webView.settings.textZoom = 100 }

        val parent = webView.parent as? ViewGroup ?: return
        parent.setBackgroundColor(appBg)
        val webViewIndex = parent.indexOfChild(webView)

        val container = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            layoutParams = buildParentLayoutParams(
                parent = parent,
                width = ViewGroup.LayoutParams.MATCH_PARENT,
                height = ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        // Inflate PlayerView with app:surface_type="texture_view" so hardware-decoded video
        // renders cleanly inside the View hierarchy directly behind the transparent WebView
        // (avoids SurfaceView punch-hole glitches on Emulators, AOSP TV boxes, and PiP).
        val pv = (LayoutInflater.from(this).inflate(
            R.layout.native_player_view,
            container,
            false,
        ) as PlayerView).apply {
            useController = false
            useArtwork = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShutterBackgroundColor(Color.BLACK)
            setBackgroundColor(Color.BLACK)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        container.addView(pv)
        // Insert directly behind the Capacitor WebView so HTML UI / D-pad bar renders above video
        parent.addView(container, webViewIndex)

        playerContainer = container
        playerView = pv
    }

    fun attachPlayer(player: Player) {
        runOnUiThread {
            runCatching {
                val pv = playerView ?: return@runCatching
                if (pv.player !== player) {
                    pv.player = player
                }
            }.onFailure { err ->
                Log.e("MainActivity", "Failed to attach player to PlayerView", err)
            }
        }
    }

    fun setPlayerSurfaceBounds(
        x: Int,
        y: Int,
        width: Int,
        height: Int,
        visible: Boolean,
        fullscreen: Boolean,
    ) {
        runOnUiThread {
            val container = playerContainer ?: return@runOnUiThread
            val parent = container.parent as? ViewGroup ?: return@runOnUiThread
            isPlayerSessionActive = true
            isPlayerVisible = visible
            if (!visible) {
                container.visibility = View.GONE
                return@runOnUiThread
            }
            // Ensure the real ExoPlayer instance is attached whenever the surface becomes visible
            val pv = playerView
            val liveExo = PlaybackService.activePlayer
            if (pv != null && liveExo != null && pv.player !== liveExo) {
                pv.player = liveExo
            }
            val webView = bridge?.webView
            val offsetX = webView?.left ?: 0
            val offsetY = webView?.top ?: 0
            val lp = if (fullscreen || isAndroidTv || width <= 0 || height <= 0) {
                buildParentLayoutParams(
                    parent = parent,
                    width = ViewGroup.LayoutParams.MATCH_PARENT,
                    height = ViewGroup.LayoutParams.MATCH_PARENT,
                )
            } else {
                buildParentLayoutParams(
                    parent = parent,
                    width = width,
                    height = height,
                    leftMargin = offsetX + x,
                    topMargin = offsetY + y,
                )
            }
            container.layoutParams = lp
            container.visibility = View.VISIBLE
            container.requestLayout()
            if (fullscreen || isAndroidTv) {
                applySystemUiVisibility(immersive = true)
            }
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    fun setPlayerSurfaceVisible(visible: Boolean) {
        runOnUiThread {
            isPlayerVisible = visible
            playerContainer?.visibility = if (visible) View.VISIBLE else View.GONE
        }
    }

    fun hidePlayerSurface() {
        runOnUiThread {
            isPlayerSessionActive = false
            isPlayerVisible = false
            playerContainer?.visibility = View.GONE
            if (isNativeFullscreen) {
                setNativeFullscreen(false)
            }
            if (!isAndroidTv) {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    fun setNativeFullscreen(fullscreen: Boolean) {
        isNativeFullscreen = fullscreen
        if (!isAndroidTv) {
            requestedOrientation = if (fullscreen) {
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            } else {
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
        applySystemUiVisibility(fullscreen || isAndroidTv)
        ViewCompat.requestApplyInsets(window.decorView)
        if (fullscreen && isPlayerVisible) {
            setPlayerSurfaceBounds(0, 0, 0, 0, visible = true, fullscreen = true)
        }
    }

    private fun applySystemUiVisibility(immersive: Boolean) {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_FULLSCREEN
                    )
            }
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    )
            }
        }
    }

    fun enterNativePip(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || isAndroidTv) return false
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return false
        return runCatching {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }.getOrDefault(false)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!isAndroidTv && nativePlugin?.isActivelyPlayingVideo() == true) {
            enterNativePip()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration,
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        bridge?.webView?.visibility = if (isInPictureInPictureMode) View.GONE else View.VISIBLE
        if (isInPictureInPictureMode && isPlayerVisible) {
            setPlayerSurfaceBounds(0, 0, 0, 0, visible = true, fullscreen = true)
        }
        nativePlugin?.emitPipChanged(isInPictureInPictureMode)
    }

    /**
     * Intercepts Android TV D-pad, Back, Channel +/-, Media, and Digit remote keys so
     * WebView focus quirks never swallow remote navigation.
     */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            // Exit native phone fullscreen on hardware Back first
            if (event.keyCode == KeyEvent.KEYCODE_BACK && isNativeFullscreen) {
                setNativeFullscreen(false)
                nativePlugin?.emitFullscreenChanged(false)
                return true
            }

            if (isAndroidTv) {
                // While the TV on-screen keyboard (IME) is open for search input, let the
                // system IME receive D-pad and Back keys so the user can type normally.
                val imm = getSystemService(INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
                if (imm?.isAcceptingText == true && !isPlayerSessionActive) {
                    return super.dispatchKeyEvent(event)
                }

                val mappedKey = mapTvKeyCode(event.keyCode)
                if (mappedKey != null) {
                    // When a TV video or radio session is open, BACK closes the player overlay;
                    // at the top-level browse grid, let Android TV Back exit cleanly.
                    if (event.keyCode == KeyEvent.KEYCODE_BACK && !isPlayerSessionActive) {
                        return super.dispatchKeyEvent(event)
                    }
                    nativePlugin?.emitRemoteKey(mappedKey)
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun mapTvKeyCode(keyCode: Int): String? {
        return when (keyCode) {
            KeyEvent.KEYCODE_DPAD_UP -> "DPAD_UP"
            KeyEvent.KEYCODE_DPAD_DOWN -> "DPAD_DOWN"
            KeyEvent.KEYCODE_DPAD_LEFT -> "DPAD_LEFT"
            KeyEvent.KEYCODE_DPAD_RIGHT -> "DPAD_RIGHT"
            KeyEvent.KEYCODE_DPAD_CENTER,
            KeyEvent.KEYCODE_ENTER,
            KeyEvent.KEYCODE_NUMPAD_ENTER -> "DPAD_CENTER"
            KeyEvent.KEYCODE_BACK,
            KeyEvent.KEYCODE_ESCAPE -> "BACK"
            KeyEvent.KEYCODE_CHANNEL_UP -> "CHANNEL_UP"
            KeyEvent.KEYCODE_CHANNEL_DOWN -> "CHANNEL_DOWN"
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "MEDIA_PLAY_PAUSE"
            KeyEvent.KEYCODE_MEDIA_PLAY -> "MEDIA_PLAY"
            KeyEvent.KEYCODE_MEDIA_PAUSE -> "MEDIA_PAUSE"
            KeyEvent.KEYCODE_MEDIA_STOP -> "MEDIA_STOP"
            KeyEvent.KEYCODE_1 -> "1"
            KeyEvent.KEYCODE_2 -> "2"
            KeyEvent.KEYCODE_3 -> "3"
            KeyEvent.KEYCODE_4 -> "4"
            KeyEvent.KEYCODE_5 -> "5"
            KeyEvent.KEYCODE_6 -> "6"
            KeyEvent.KEYCODE_7 -> "7"
            KeyEvent.KEYCODE_8 -> "8"
            KeyEvent.KEYCODE_9 -> "9"
            else -> null
        }
    }

    override fun onDestroy() {
        playerView?.player = null
        super.onDestroy()
    }
}
