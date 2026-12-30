package in.ac.iitb.ctara.cropview;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Passes the volume buttons to the web app while the capture screen is open. */
@CapacitorPlugin(name = "VolumeKeys")
public class VolumeKeysPlugin extends Plugin {

    private volatile boolean active = false;

    @PluginMethod
    public void setActive(PluginCall call) {
        active = Boolean.TRUE.equals(call.getBoolean("active", false));
        call.resolve();
    }

    boolean isActive() {
        return active;
    }

    void send(String key) {
        JSObject data = new JSObject();
        data.put("key", key);
        notifyListeners("volumeKey", data);
    }
}
