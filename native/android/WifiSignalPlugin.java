package ma.rezozwin.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.telephony.CellSignalStrength;
import android.telephony.CellSignalStrengthGsm;
import android.telephony.CellSignalStrengthLte;
import android.telephony.CellSignalStrengthNr;
import android.telephony.CellSignalStrengthWcdma;
import android.telephony.SignalStrength;
import android.telephony.SubscriptionManager;
import android.telephony.TelephonyManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Force du signal Wi-Fi et 4G/5G. Ne lit ni la position, ni le nom du réseau. */
@CapacitorPlugin(name = "WifiSignal")
public class WifiSignalPlugin extends Plugin {

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void read(PluginCall call) {
        JSObject result = new JSObject();
        String type = "none";
        Context context = getContext().getApplicationContext();
        try {
            ConnectivityManager manager =
                (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network network = manager.getActiveNetwork();
            NetworkCapabilities caps = network == null ? null : manager.getNetworkCapabilities(network);
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                type = "wifi";
                WifiManager wifi = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
                int dbm = wifi.getConnectionInfo().getRssi();
                if (dbm > -127 && dbm < 0) result.put("dbm", dbm);
            } else if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
                type = "cellular";
            } else if (caps != null) {
                type = "autre";
            }
        } catch (RuntimeException e) {
            // Type de connexion illisible sur cet appareil
        }
        // Lu même quand le téléphone est en Wi-Fi : le signal mobile reste mesuré.
        JSObject cell = readCell(context);
        if (cell != null) result.put("cell", cell);
        result.put("type", type);
        call.resolve(result);
    }

    /** Signal 4G/5G de la SIM utilisée pour les données, ou null. */
    private JSObject readCell(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        try {
            TelephonyManager phone = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
            int sim = SubscriptionManager.getDefaultDataSubscriptionId();
            if (sim != SubscriptionManager.INVALID_SUBSCRIPTION_ID) phone = phone.createForSubscriptionId(sim);
            SignalStrength strength = phone.getSignalStrength();
            if (strength == null) return null;
            JSObject cell = new JSObject();
            cell.put("level", strength.getLevel());
            cell.put("operator", phone.getNetworkOperatorName());
            boolean found = false;
            for (CellSignalStrength s : strength.getCellSignalStrengths()) {
                if (s instanceof CellSignalStrengthNr) {
                    CellSignalStrengthNr nr = (CellSignalStrengthNr) s;
                    if (fill(cell, "5G", nr.getSsRsrp(), nr.getSsSinr())) return cell;
                } else if (s instanceof CellSignalStrengthLte && !found) {
                    CellSignalStrengthLte lte = (CellSignalStrengthLte) s;
                    found = fill(cell, "4G", lte.getRsrp(), lte.getRssnr());
                } else if (s instanceof CellSignalStrengthWcdma && !found) {
                    cell.put("tech", "3G");
                } else if (s instanceof CellSignalStrengthGsm && !found) {
                    cell.put("tech", "2G");
                }
            }
            return cell;
        } catch (RuntimeException e) {
            return null; // l'app se base alors sur le débit et le temps de réponse
        }
    }

    private boolean fill(JSObject cell, String tech, int rsrp, int sinr) {
        if (rsrp < -156 || rsrp > -31) return false; // valeur absente
        cell.put("tech", tech);
        cell.put("rsrp", rsrp);
        if (sinr >= -23 && sinr <= 40) cell.put("sinr", sinr);
        return true;
    }
}
