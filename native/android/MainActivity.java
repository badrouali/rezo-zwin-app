package ma.rezozwin.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WifiSignalPlugin.class);
        super.onCreate(savedInstanceState);
        // L'écran reste allumé pendant qu'on marche dans la maison
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
