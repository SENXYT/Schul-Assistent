package de.schulassistent.app;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Eigene Erweiterungen anmelden (müssen VOR super.onCreate stehen)
        registerPlugin(TeilenPlugin.class);
        registerPlugin(UntisPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Zurück-Taste von Android: in der App eine Seite zurück, auf der Startseite die App schließen
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web != null && web.canGoBack()) {
                    web.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }
}
