package id.ac.politekniksorowako.cbtkiosk;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/**
 * Entry point shell kiosk Android.
 *
 * registerPlugin wajib dipanggil SEBELUM super.onCreate agar bridge mengenali
 * plugin CbtKiosk. Injeksi window.__CBT_KIOSK__ ditangani plugin (berkala),
 * sehingga tetap berlaku setelah redirect login/SSO.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CbtKioskPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
