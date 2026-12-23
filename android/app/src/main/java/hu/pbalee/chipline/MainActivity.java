package hu.pbalee.chipline;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // saját fájlkezelő bővítmény (SAF: memóriakártya, pendrive)
        registerPlugin(CncFsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // a rendszer betűnagyítása ne fújja fel a felületet (a méret a programban állítható)
        try { if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().getSettings().setTextZoom(100); } catch (Exception e) { /* */ }
    }
}
