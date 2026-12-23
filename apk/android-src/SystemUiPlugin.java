package fr.almeldawy.mushaf;

import android.content.Intent;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Affiche ou masque les barres d'Android (barre d'état en haut, boutons en bas), comme l'appli le demande. */
@CapacitorPlugin(name = "SystemUi")
public class SystemUiPlugin extends Plugin {
    private boolean visible = false;
    private boolean light = true;

    @PluginMethod
    public void setVisible(PluginCall call) {
        visible = Boolean.TRUE.equals(call.getBoolean("visible", true));
        light = Boolean.TRUE.equals(call.getBoolean("light", true));
        getActivity().runOnUiThread(() -> {
            apply();
            JSObject r = new JSObject();
            Window w = getActivity().getWindow();
            WindowInsetsCompat ins = ViewCompat.getRootWindowInsets(w.getDecorView());
            float d = getActivity().getResources().getDisplayMetrics().density;
            if (ins != null) {
                Insets i = ins.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                r.put("top", i.top / d);
                r.put("bottom", i.bottom / d);
            }
            call.resolve(r);
        });
    }

    /** Garder l'écran allumé pendant la lecture (réglage « Garder l'écran allumé »). */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** Feuille de partage d'Android (le WebView ne connaît pas navigator.share). */
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        Intent chooser = Intent.createChooser(send, "Partager le verset");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(chooser);
        call.resolve();
    }

    private void apply() {
        Window w = getActivity().getWindow();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.setAppearanceLightStatusBars(light);
        c.setAppearanceLightNavigationBars(light);
        if (visible) c.show(WindowInsetsCompat.Type.systemBars());
        else c.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        getActivity().runOnUiThread(this::apply);   // au retour dans l'appli, on remet l'état voulu
    }
}
