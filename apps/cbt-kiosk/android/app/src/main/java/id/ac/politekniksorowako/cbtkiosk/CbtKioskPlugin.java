package id.ac.politekniksorowako.cbtkiosk;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Plugin kiosk CBT (Android, BYOD).
 *
 * Tanpa device owner/MDM, startLockTask() hanya menjadi screen pinning yang
 * masih bisa diakhiri peserta lewat gesture. Server tetap menjadi sumber
 * kebenaran (heartbeat, auto-lock, review pengawas).
 */
@CapacitorPlugin(name = "CbtKiosk")
public class CbtKioskPlugin extends Plugin {

    private static final long INJECT_INTERVAL_MS = 3000L;

    private boolean captureDetected = false;
    private Activity.ScreenCaptureCallback captureCallback;
    private final Handler injectHandler = new Handler(Looper.getMainLooper());
    private final Runnable injectRunnable = new Runnable() {
        @Override
        public void run() {
            injectBootstrap(resolveAppVersion());
            injectHandler.postDelayed(this, INJECT_INTERVAL_MS);
        }
    };

    @Override
    public void load() {
        injectHandler.post(injectRunnable);
    }

    @Override
    protected void handleOnDestroy() {
        injectHandler.removeCallbacks(injectRunnable);
        super.handleOnDestroy();
    }

    private String resolveAppVersion() {
        try {
            Context ctx = getBridge() != null ? getBridge().getContext() : null;
            if (ctx == null) return "0.0.0";
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return info.versionName != null ? info.versionName : "0.0.0";
        } catch (Exception e) {
            return "0.0.0";
        }
    }

    private Activity currentActivity() {
        return getBridge() != null ? getBridge().getActivity() : null;
    }

    @PluginMethod
    public void startKiosk(PluginCall call) {
        final Activity activity = currentActivity();
        if (activity == null) {
            call.reject("Activity tidak tersedia");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                ActivityManager am = (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
                if (am != null && am.getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_NONE) {
                    activity.startLockTask();
                }
                registerScreenCaptureCallback(activity);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Gagal memulai mode kiosk", e);
            }
        });
    }

    @PluginMethod
    public void stopKiosk(PluginCall call) {
        final Activity activity = currentActivity();
        if (activity == null) {
            call.reject("Activity tidak tersedia");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                ActivityManager am = (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
                if (am != null && am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE) {
                    activity.stopLockTask();
                }
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                unregisterScreenCaptureCallback(activity);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Gagal menghentikan mode kiosk", e);
            }
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Activity activity = currentActivity();
        ActivityManager am = activity != null
            ? (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE)
            : null;
        String kioskType = "browser";
        if (am != null) {
            int state = am.getLockTaskModeState();
            if (state == ActivityManager.LOCK_TASK_MODE_LOCKED) {
                kioskType = "device_owner";
            } else if (state == ActivityManager.LOCK_TASK_MODE_PINNED) {
                kioskType = "screen_pinning";
            }
        }
        JSObject result = new JSObject();
        result.put("kioskMode", !"browser".equals(kioskType));
        result.put("kioskType", kioskType);
        result.put("captureDetected", captureDetected);
        result.put("platform", "android");
        call.resolve(result);
    }

    /**
     * Mengisi window.__CBT_KIOSK__ agar collectCbtClientInfo() membaca sinyal
     * kiosk secara sinkron. Hanya diisi bila belum ada (konteks JS dapat
     * ter-reset oleh navigasi/SSO).
     */
    public void injectBootstrap(String appVersion) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        String script =
            "(function(){" +
            "if(window.__CBT_KIOSK__)return;" +
            "window.__CBT_KIOSK__={" +
            "appVersion:" + jsString(appVersion) + "," +
            "kioskMode:true," +
            "kioskType:'screen_pinning'," +
            "platform:'android'" +
            "};" +
            "})();";
        getBridge().getWebView().post(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(script, null);
            }
        });
    }

    private void registerScreenCaptureCallback(Activity activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return;
        if (captureCallback != null) return;
        captureCallback = new Activity.ScreenCaptureCallback() {
            @Override
            public void onScreenCaptured() {
                captureDetected = true;
                notifyCapture();
            }
        };
        activity.registerScreenCaptureCallback(activity.getMainExecutor(), captureCallback);
    }

    private void unregisterScreenCaptureCallback(Activity activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return;
        if (captureCallback == null) return;
        activity.unregisterScreenCaptureCallback(captureCallback);
        captureCallback = null;
    }

    private void notifyCapture() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            String script = "window.dispatchEvent(new CustomEvent('cbt:screen-capture'));";
            getBridge().getWebView().post(() -> {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(script, null);
                }
            });
        }
        JSObject payload = new JSObject();
        payload.put("detectedAt", System.currentTimeMillis());
        payload.put("platform", "android");
        notifyListeners("capture", payload);
    }

    private String jsString(String value) {
        return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'";
    }
}
