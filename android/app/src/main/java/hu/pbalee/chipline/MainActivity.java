package hu.pbalee.chipline;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // saját fájlkezelő bővítmény (SAF: memóriakártya, pendrive)
        registerPlugin(CncFsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Vissza gomb: előbb a nyitott menüt vagy ablakot zárja be (window.cncBack), ha nincs ilyen, az app a háttérbe kerül
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() != null ? getBridge().getWebView() : null;
                if (w == null) { moveTaskToBack(true); return; }
                w.evaluateJavascript("(window.cncBack ? window.cncBack() : false)", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
            }
        });
        // a rendszer betűnagyítása ne fújja fel a felületet (a méret a programban állítható)
        try { if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().getSettings().setTextZoom(100); } catch (Exception e) { /* */ }
    }
}
