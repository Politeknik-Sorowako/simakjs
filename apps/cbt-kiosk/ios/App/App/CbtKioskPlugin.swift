import AutomaticAssessmentConfiguration
import Capacitor
import Foundation
import UIKit

/**
 * Plugin kiosk CBT (iOS, BYOD).
 *
 * - Kiosk sejati di iOS hanya mungkin lewat **Automatic Assessment Configuration**
 *   (butuh entitlement Apple) atau Guided Access / MDM.
 * - Screenshot **tidak dapat diblokir**; plugin hanya mendeteksi lalu mengirim
 *   sinyal ke web (`SCREEN_CAPTURE`) untuk direview pengawas.
 */
@objc(CbtKioskPlugin)
public class CbtKioskPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CbtKioskPlugin"
    public let jsName = "CbtKiosk"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startKiosk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopKiosk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
    ]

    private var assessmentSession: AEAssessmentSession?
    private var captureDetected = false
    private var observers: [NSObjectProtocol] = []
    private var injectTimer: Timer?

    override public func load() {
        let center = NotificationCenter.default
        observers.append(
            center.addObserver(
                forName: UIApplication.userDidTakeScreenshotNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                self?.markCaptureDetected()
            }
        )
        observers.append(
            center.addObserver(
                forName: UIScreen.capturedDidChangeNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                if UIScreen.main.isCaptured {
                    self?.markCaptureDetected()
                }
            }
        )
        // Konteks JS dapat ter-reset oleh navigasi/SSO; injeksi berkala menjaga
        // sinyal kiosk tetap ada tanpa menambahkan beban berarti.
        injectTimer = Timer.scheduledTimer(withTimeInterval: 3.0, repeats: true) { [weak self] _ in
            self?.injectBootstrap(appVersion: self?.resolveAppVersion() ?? "0.0.0")
        }
        injectBootstrap(appVersion: resolveAppVersion())
    }

    deinit {
        injectTimer?.invalidate()
        let center = NotificationCenter.default
        for observer in observers {
            center.removeObserver(observer)
        }
        assessmentSession?.end()
    }

    private func resolveAppVersion() -> String {
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String
        return version ?? "0.0.0"
    }

    @objc func startKiosk(_ call: CAPPluginCall) {
        if #available(iOS 13.4, *) {
            if assessmentSession == nil {
                let configuration = AEAssessmentConfiguration()
                let session = AEAssessmentSession(configuration: configuration)
                session.delegate = self
                session.begin()
                assessmentSession = session
            }
            call.resolve()
            return
        }
        // Tanpa AAC: panduan Guided Access ditampilkan oleh web.
        call.resolve()
    }

    @objc func stopKiosk(_ call: CAPPluginCall) {
        if #available(iOS 13.4, *) {
            assessmentSession?.end()
            assessmentSession = nil
        }
        call.resolve()
    }

    @objc func getState(_ call: CAPPluginCall) {
        var kioskType = "browser"
        if #available(iOS 13.4, *), assessmentSession != nil {
            kioskType = "aac"
        } else if UIAccessibility.isGuidedAccessEnabled {
            kioskType = "guided_access"
        }
        call.resolve([
            "kioskMode": kioskType != "browser",
            "kioskType": kioskType,
            "captureDetected": captureDetected,
            "platform": "ios",
        ])
    }

    /// Dipanggil shell setiap halaman selesai dimuat (termasuk setelah redirect SSO).
    public func injectBootstrap(appVersion: String) {
        let escaped = appVersion.replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        let script = """
        (function () {
          if (window.__CBT_KIOSK__) return;
          window.__CBT_KIOSK__ = {
            appVersion: '\(escaped)',
            kioskMode: true,
            kioskType: UIAccessibility.isGuidedAccessEnabled ? 'guided_access' : 'aac',
            platform: 'ios'
          };
        })();
        """
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    private func markCaptureDetected() {
        captureDetected = true
        let script = "window.dispatchEvent(new CustomEvent('cbt:screen-capture'));"
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.evaluateJavaScript(script, completionHandler: nil)
        }
        notifyListeners("capture", data: ["detectedAt": Date().timeIntervalSince1970 * 1000, "platform": "ios"])
    }
}

@available(iOS 13.4, *)
extension CbtKioskPlugin: AEAssessmentSessionDelegate {
    public func assessmentSession(_ session: AEAssessmentSession, wasInterruptedWithError error: Error) {
        // Sesi AAC terhenti (mis. pengguna keluar). Catat sebagai sinyal keluar kiosk.
        let script = "window.dispatchEvent(new CustomEvent('cbt:screen-capture'));"
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.webView?.evaluateJavaScript(script, completionHandler: nil)
        }
        notifyListeners("kioskInterrupted", data: ["message": error.localizedDescription])
    }
}
