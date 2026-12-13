package id.ac.politekniksorowako.cbtkiosk

import android.os.Bundle
import com.getcapacitor.BridgeActivity

/**
 * Entry point shell kiosk Android.
 *
 * `registerPlugin` wajib dipanggil SEBELUM `super.onCreate` agar bridge mengenali
 * plugin `CbtKiosk`. Injeksi `window.__CBT_KIOSK__` ditangani plugin (berkala),
 * sehingga tetap berlaku setelah redirect login/SSO.
 */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(CbtKioskPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
