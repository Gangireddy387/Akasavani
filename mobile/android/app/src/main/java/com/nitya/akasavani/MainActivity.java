package com.nitya.akasavani;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERMISSIONS = 1001;
    private static final long SPLASH_MIN_MS = 1700;
    private static final long SPLASH_MAX_MS = 8000;

    private final Handler splashHandler = new Handler(Looper.getMainLooper());
    private View splashOverlay;
    private long splashShownAt;
    private boolean splashHidden;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        fitSystemBars();
        showSplashOverlay();
    }

    /** Splash copy stays clear of the bars. The website handles its own header inset. */
    private void fitSystemBars() {
        View content = findViewById(android.R.id.content);
        if (content == null) return;
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            if (splashOverlay != null) {
                View copy = splashOverlay.findViewById(R.id.splash_copy);
                View credit = splashOverlay.findViewById(R.id.splash_credit);
                if (copy != null) {
                    copy.setPadding(copy.getPaddingLeft(), bars.top + dp(12), copy.getPaddingRight(), bars.bottom + dp(72));
                }
                if (credit != null) {
                    ViewGroup.MarginLayoutParams params = (ViewGroup.MarginLayoutParams) credit.getLayoutParams();
                    params.bottomMargin = bars.bottom + dp(18);
                    credit.setLayoutParams(params);
                }
            }
            return insets;
        });
        ViewCompat.requestApplyInsets(content);
    }

    /** Hold a detailed brand screen until the website has painted. */
    private void showSplashOverlay() {
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        splashOverlay = getLayoutInflater().inflate(R.layout.splash_overlay, decor, false);
        decor.addView(splashOverlay);
        splashShownAt = SystemClock.uptimeMillis();
        splashHandler.post(this::watchSplash);
        ViewCompat.requestApplyInsets(findViewById(android.R.id.content));
    }

    private void watchSplash() {
        if (splashHidden || splashOverlay == null) return;
        long elapsed = SystemClock.uptimeMillis() - splashShownAt;
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        String url = webView != null ? webView.getUrl() : null;
        boolean pageReady = webView != null
            && webView.getProgress() >= 100
            && url != null
            && !url.equals("about:blank");
        if ((pageReady && elapsed >= SPLASH_MIN_MS) || elapsed >= SPLASH_MAX_MS) {
            hideSplashOverlay();
            return;
        }
        splashHandler.postDelayed(this::watchSplash, 180);
    }

    private void hideSplashOverlay() {
        if (splashHidden || splashOverlay == null) return;
        splashHidden = true;
        splashHandler.removeCallbacksAndMessages(null);
        View overlay = splashOverlay;
        overlay.animate().alpha(0f).setDuration(280).withEndAction(() -> {
            ViewGroup parent = (ViewGroup) overlay.getParent();
            if (parent != null) parent.removeView(overlay);
            if (splashOverlay == overlay) splashOverlay = null;
            requestMediaPermissions();
        }).start();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void requestMediaPermissions() {
        boolean camera = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            == PackageManager.PERMISSION_GRANTED;
        boolean mic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
        if (camera && mic) return;
        ActivityCompat.requestPermissions(
            this,
            new String[] { Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO },
            MEDIA_PERMISSIONS
        );
    }

    @Override
    public void onDestroy() {
        splashHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
