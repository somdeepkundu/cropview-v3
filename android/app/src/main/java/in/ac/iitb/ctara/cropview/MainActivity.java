package in.ac.iitb.ctara.cropview;

import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VolumeKeysPlugin.class); // must come before super.onCreate
        super.onCreate(savedInstanceState);
    }

    /** Volume up = capture, volume down = note. Bluetooth shutter remotes send volume up too. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) {
            VolumeKeysPlugin plugin = volumeKeys();
            if (plugin != null && plugin.isActive()) {
                // One press = one action, however long it is held.
                if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                    plugin.send(code == KeyEvent.KEYCODE_VOLUME_UP ? "up" : "down");
                }
                return true; // swallow key-up as well, so the volume does not change
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private VolumeKeysPlugin volumeKeys() {
        if (getBridge() == null) return null;
        PluginHandle handle = getBridge().getPlugin("VolumeKeys");
        return handle == null ? null : (VolumeKeysPlugin) handle.getInstance();
    }
}
