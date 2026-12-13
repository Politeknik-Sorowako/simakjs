package id.ac.politekniksorowako.cbtkiosk

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Plugin kiosk CBT (Android, BYOD).
 *
 * Catatan BYOD: tanpa *device owner*/MDM, `startLockTask()` hanya menjadi
 * **screen pinning** yang masih bisa diakhiri peserta lewat gesture. Itu diterima
 * — server tetap menjadi sumber kebenaran (heartbeat, auto-lock, review pengawas).
 */
@CapacitorPlugin(name = "CbtKiosk")
class CbtKioskPlugin : Plugin() {

    private var captureDetected = false
    private var captureCallback: Activity.ScreenCaptureCallback? = null
    private val injectHandler = Handler(Looper.getMainLooper())
    private val injectRunnable = object : Runnable {
        override fun run() {
            injectBootstrap(resolveAppVersion())
            injectHandler.postDelayed(this, INJECT_INTERVAL_MS)
        }
    }

    override fun load() {
        injectHandler.post(injectRunnable)
    }

    override fun handleOnDestroy() {
        injectHandler.removeCallbacks(injectRunnable)
        super.handleOnDestroy()
    }

    private fun resolveAppVersion(): String {
        return try {
            val info = bridge?.context?.packageManager?.getPackageInfo(bridge.context.packageName, 0)
            info?.versionName ?: "0.0.0"
        } catch (e: Exception) {
            "0.0.0"
        }
    }

    private fun currentActivity(): Activity? = bridge?.activity

    @PluginMethod
    fun startKiosk(call: PluginCall) {
        val activity = currentActivity()
            ?: return call.reject("Activity tidak tersedia")
        activity.runOnUiThread {
            try {
                // FLAG_SECURE memblokir screenshot & screen recording pada Android.
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                if (am.lockTaskModeState == ActivityManager.LOCK_TASK_MODE_NONE) {
                    activity.startLockTask()
                }
                registerScreenCaptureCallback(activity)
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: "Gagal memulai mode kiosk", e)
            }
        }
    }

    @PluginMethod
    fun stopKiosk(call: PluginCall) {
        val activity = currentActivity()
            ?: return call.reject("Activity tidak tersedia")
        activity.runOnUiThread {
            try {
                val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                if (am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE) {
                    activity.stopLockTask()
                }
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                unregisterScreenCaptureCallback(activity)
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: "Gagal menghentikan mode kiosk", e)
            }
        }
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        val activity = currentActivity()
        val am = activity?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val kioskType = when (am?.lockTaskModeState) {
            ActivityManager.LOCK_TASK_MODE_LOCKED -> "device_owner"
            ActivityManager.LOCK_TASK_MODE_PINNED -> "screen_pinning"
            else -> "browser"
        }
        val result = JSObject().apply {
            put("kioskMode", kioskType != "browser")
            put("kioskType", kioskType)
            put("captureDetected", captureDetected)
            put("platform", "android")
        }
        call.resolve(result)
    }

    /**
     * Dijadwalkan shell sebelum halaman dimuat: mengisi `window.__CBT_KIOSK__`
     * agar `collectCbtClientInfo()` dapat membaca sinyal kiosk secara sinkron.
     */
    fun injectBootstrap(appVersion: String) {
        // Hanya diisi bila belum ada; konteks JS bisa ter-reset oleh navigasi/SSO.
        val script = """
            (function () {
              if (window.__CBT_KIOSK__) return;
              window.__CBT_KIOSK__ = {
                appVersion: ${jsString(appVersion)},
                kioskMode: true,
                kioskType: 'screen_pinning',
                platform: 'android'
              };
            })();
        """.trimIndent()
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(script, null)
        }
    }

    private fun registerScreenCaptureCallback(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        if (captureCallback != null) return
        val callback = Activity.ScreenCaptureCallback {
            captureDetected = true
            notifyCapture()
        }
        captureCallback = callback
        activity.registerScreenCaptureCallback(activity.mainExecutor, callback)
    }

    private fun unregisterScreenCaptureCallback(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        captureCallback?.let { activity.unregisterScreenCaptureCallback(it) }
        captureCallback = null
    }

    private fun notifyCapture() {
        val script = "window.dispatchEvent(new CustomEvent('cbt:screen-capture'));"
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(script, null)
        }
        val payload = JSObject().apply {
            put("detectedAt", System.currentTimeMillis())
            put("platform", "android")
        }
        notifyListeners("capture", payload)
    }

    private fun jsString(value: String): String {
        return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"
    }

    companion object {
        private const val INJECT_INTERVAL_MS = 3000L
    }
}
