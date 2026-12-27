package com.nitya.akasavani;

import android.Manifest;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.graphics.drawable.ColorDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERMISSIONS = 1001;
    private static final long SPLASH_MIN_MS = 1200;
    private static final long SPLASH_MAX_MS = 8000;

    private final Handler splashHandler = new Handler(Looper.getMainLooper());
    private View splashOverlay;
    private long splashShownAt;
    private boolean splashHidden;
    private boolean showingProblem;
    private ConnectivityManager.NetworkCallback networkCallback;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        fitSystemBars();
        showSplashOverlay();
        watchNetwork();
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
                if (copy != null) {
                    copy.setPadding(
                        copy.getPaddingLeft(),
                        bars.top + dp(12),
                        copy.getPaddingRight(),
                        bars.bottom + dp(28)
                    );
                }
            }
            return insets;
        });
        ViewCompat.requestApplyInsets(content);
    }

    /** Hold the brand screen until the website has painted, or explain a connection problem. */
    private void showSplashOverlay() {
        getWindow().setBackgroundDrawable(new ColorDrawable(0xFF0A3540));
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        splashOverlay = getLayoutInflater().inflate(R.layout.splash_overlay, decor, false);
        splashOverlay.setBackgroundColor(0xFF0A3540);
        splashOverlay.setElevation(64f);
        decor.addView(
            splashOverlay,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        splashOverlay.bringToFront();
        WebView bootView = this.bridge != null ? this.bridge.getWebView() : null;
        if (bootView != null) bootView.setBackgroundColor(0xFF0A3540);
        splashShownAt = SystemClock.uptimeMillis();
        Button retry = splashOverlay.findViewById(R.id.splash_retry);
        if (retry != null) retry.setOnClickListener((view) -> retryOpen());
        if (!hasNetwork()) showProblem(true);
        splashHandler.post(this::watchSplash);
        ViewCompat.requestApplyInsets(findViewById(android.R.id.content));
    }

    private void watchSplash() {
        if (splashHidden || splashOverlay == null) return;
        splashOverlay.bringToFront();
        if (!hasNetwork()) {
            showProblem(true);
            splashHandler.postDelayed(this::watchSplash, 400);
            return;
        }
        if (showingProblem) {
            retryOpen();
            return;
        }
        long elapsed = SystemClock.uptimeMillis() - splashShownAt;
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        String url = webView != null ? webView.getUrl() : null;
        boolean pageReady = webView != null
            && webView.getProgress() >= 100
            && url != null
            && !url.equals("about:blank");
        if (pageReady && elapsed >= SPLASH_MIN_MS) {
            hideSplashOverlay();
            return;
        }
        if (elapsed >= SPLASH_MAX_MS) {
            showProblem(false);
            return;
        }
        splashHandler.postDelayed(this::watchSplash, 180);
    }

    private void showProblem(boolean offline) {
        if (splashOverlay == null || splashHidden) return;
        showingProblem = true;
        setVisible(R.id.splash_progress, false);
        setVisible(R.id.splash_status, false);
        TextView title = splashOverlay.findViewById(R.id.splash_offline_title);
        TextView body = splashOverlay.findViewById(R.id.splash_offline_body);
        if (title != null) {
            title.setText(offline ? R.string.splash_offline_title : R.string.splash_cant_open_title);
            title.setVisibility(View.VISIBLE);
        }
        if (body != null) {
            body.setText(offline ? R.string.splash_offline_body : R.string.splash_cant_open_body);
            body.setVisibility(View.VISIBLE);
        }
        setVisible(R.id.splash_retry, true);
    }

    private void retryOpen() {
        if (splashOverlay == null) return;
        if (!hasNetwork()) {
            showProblem(true);
            return;
        }
        showingProblem = false;
        splashHidden = false;
        splashShownAt = SystemClock.uptimeMillis();
        setVisible(R.id.splash_offline_title, false);
        setVisible(R.id.splash_offline_body, false);
        setVisible(R.id.splash_retry, false);
        setVisible(R.id.splash_progress, true);
        setVisible(R.id.splash_status, true);
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        if (webView != null) webView.reload();
        splashHandler.removeCallbacksAndMessages(null);
        splashHandler.post(this::watchSplash);
    }

    private void hideSplashOverlay() {
        if (splashHidden || splashOverlay == null) return;
        splashHidden = true;
        showingProblem = false;
        splashHandler.removeCallbacksAndMessages(null);
        View overlay = splashOverlay;
        overlay.animate().alpha(0f).setDuration(280).withEndAction(() -> {
            getWindow().setNavigationBarColor(ContextCompat.getColor(this, R.color.akasavani_page));
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView())
                .setAppearanceLightNavigationBars(true);
            ViewGroup parent = (ViewGroup) overlay.getParent();
            if (parent != null) parent.removeView(overlay);
            if (splashOverlay == overlay) splashOverlay = null;
            requestMediaPermissions();
        }).start();
    }

    private void watchNetwork() {
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (manager == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                splashHandler.post(() -> {
                    if (showingProblem && hasNetwork()) retryOpen();
                });
            }

            @Override
            public void onLost(Network network) {
                splashHandler.post(() -> {
                    if (!splashHidden && !hasNetwork()) showProblem(true);
                });
            }
        };
        manager.registerDefaultNetworkCallback(networkCallback);
    }

    private boolean hasNetwork() {
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (manager == null) return true;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps = manager.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void setVisible(int id, boolean visible) {
        if (splashOverlay == null) return;
        View view = splashOverlay.findViewById(id);
        if (view != null) view.setVisibility(visible ? View.VISIBLE : View.GONE);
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
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (manager != null && networkCallback != null) {
            try {
                manager.unregisterNetworkCallback(networkCallback);
            } catch (RuntimeException ignored) {
                /* already unregistered */
            }
        }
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
