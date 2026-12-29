package com.nitya.akasavani;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.graphics.drawable.ColorDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.DecelerateInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import java.util.Locale;
import org.json.JSONObject;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.community.speechrecognition.SpeechRecognition;
import com.getcapacitor.community.tts.TextToSpeechPlugin;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "Akasavani";
    private static final int MEDIA_PERMISSIONS = 1001;
    private static final long SPLASH_MIN_MS = 1200;
    private static final long SPLASH_MAX_MS = 20000;

    private final Handler splashHandler = new Handler(Looper.getMainLooper());
    private View splashOverlay;
    private long splashShownAt;
    private boolean splashHidden;
    private boolean showingProblem;
    private boolean problemOffline;
    private boolean loadFailed;
    private String loadFailure;
    private int barTop;
    private int barBottom;
    private ConnectivityManager.NetworkCallback networkCallback;
    private android.speech.tts.TextToSpeech deviceTts;
    private volatile boolean deviceTtsReady;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TextToSpeechPlugin.class);
        registerPlugin(SpeechRecognition.class);
        super.onCreate(savedInstanceState);
        installNativeTtsBridge();
        watchPageErrors();
        fitSystemBars();
        showSplashOverlay();
        watchNetwork();
    }

    /** Direct engine for Listen when the WebView has no speechSynthesis and the JS plugin is missing. */
    private void installNativeTtsBridge() {
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        if (webView == null) return;
        deviceTts = new android.speech.tts.TextToSpeech(this, (status) -> {
            deviceTtsReady = status == android.speech.tts.TextToSpeech.SUCCESS;
        });
        webView.addJavascriptInterface(new NativeTtsBridge(), "AkasavaniNativeTts");
    }

    private void notifyNativeTts(String callbackId, boolean ok) {
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        if (webView == null) return;
        String js =
            "window.__akasavaniNativeTtsResult&&window.__akasavaniNativeTtsResult(" +
            JSONObject.quote(callbackId) +
            "," +
            ok +
            ")";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private final class NativeTtsBridge {
        @JavascriptInterface
        public boolean available() {
            return deviceTtsReady && deviceTts != null;
        }

        @JavascriptInterface
        public void speak(String text, String lang, String callbackId) {
            final String spoken = text == null ? "" : text;
            final String requested = lang == null || lang.isEmpty() ? "en-IN" : lang;
            final String id = callbackId == null ? "" : callbackId;
            runOnUiThread(() -> {
                if (deviceTts == null || !deviceTtsReady || spoken.trim().isEmpty()) {
                    notifyNativeTts(id, spoken.trim().isEmpty());
                    return;
                }
                Locale locale = Locale.forLanguageTag(requested);
                int available = deviceTts.isLanguageAvailable(locale);
                if (available < android.speech.tts.TextToSpeech.LANG_AVAILABLE) {
                    locale = Locale.forLanguageTag("en-IN");
                }
                deviceTts.setLanguage(locale);
                deviceTts.setSpeechRate(0.95f);
                deviceTts.setOnUtteranceProgressListener(
                    new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {}

                        @Override
                        public void onDone(String utteranceId) {
                            notifyNativeTts(id, true);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            notifyNativeTts(id, false);
                        }
                    }
                );
                int started = deviceTts.speak(spoken, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, id);
                if (started != android.speech.tts.TextToSpeech.SUCCESS) notifyNativeTts(id, false);
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                if (deviceTts != null) deviceTts.stop();
            });
        }
    }

    /** Main-frame failures (server down, untrusted certificate, 5xx) go to the splash instead of the WebView error page. */
    private void watchPageErrors() {
        if (this.bridge == null) return;
        this.bridge.setWebViewClient(new BridgeWebViewClient(this.bridge) {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) onPageFailed(String.valueOf(error.getDescription()));
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                super.onReceivedHttpError(view, request, response);
                if (request.isForMainFrame() && response.getStatusCode() >= 500) {
                    onPageFailed(getString(R.string.splash_reason_server, response.getStatusCode()));
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                super.onReceivedSslError(view, handler, error);
                if (!splashHidden) onPageFailed(getString(R.string.splash_reason_certificate));
            }
        });
    }

    private void onPageFailed(String reason) {
        loadFailed = true;
        loadFailure = reason;
        if (splashHidden || splashOverlay == null) {
            showSplashOverlay();
            return;
        }
        splashHandler.removeCallbacksAndMessages(null);
        splashHandler.post(this::watchSplash);
    }

    /** Splash copy stays clear of the bars. The website handles its own header inset. */
    private void fitSystemBars() {
        View content = findViewById(android.R.id.content);
        if (content == null) return;
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            barTop = bars.top;
            barBottom = bars.bottom;
            applyCopyPadding();
            return insets;
        });
        ViewCompat.requestApplyInsets(content);
    }

    /** The brand sits above the village art while loading; the problem card needs the full height. */
    private void applyCopyPadding() {
        if (splashOverlay == null) return;
        View copy = splashOverlay.findViewById(R.id.splash_copy);
        if (copy == null) return;
        copy.setPadding(
            copy.getPaddingLeft(),
            barTop + dp(12),
            copy.getPaddingRight(),
            barBottom + dp(showingProblem ? 24 : 140)
        );
    }

    /** Hold the brand screen until the website has painted, or explain a connection problem. */
    private void showSplashOverlay() {
        if (splashOverlay != null) {
            splashOverlay.animate().cancel();
            ViewGroup oldParent = (ViewGroup) splashOverlay.getParent();
            if (oldParent != null) oldParent.removeView(splashOverlay);
        }
        splashHidden = false;
        showingProblem = false;
        problemOffline = false;
        getWindow().setBackgroundDrawable(new ColorDrawable(0xFF0A3540));
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        splashOverlay = getLayoutInflater().inflate(R.layout.splash_overlay, decor, false);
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
        Button settings = splashOverlay.findViewById(R.id.splash_settings);
        if (settings != null) settings.setOnClickListener((view) -> openNetworkSettings());
        applyCopyPadding();
        splashHandler.removeCallbacksAndMessages(null);
        splashHandler.post(this::watchSplash);
        ViewCompat.requestApplyInsets(findViewById(android.R.id.content));
    }

    private void watchSplash() {
        if (splashHidden || splashOverlay == null) return;
        splashOverlay.bringToFront();
        if (!hasNetwork()) {
            showProblem(true, null);
            splashHandler.postDelayed(this::watchSplash, 400);
            return;
        }
        if (showingProblem) {
            if (problemOffline) retryOpen();
            return;
        }
        if (loadFailed) {
            showProblem(false, loadFailure);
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
            showProblem(false, getString(R.string.splash_reason_timeout));
            return;
        }
        splashHandler.postDelayed(this::watchSplash, 180);
    }

    private void showProblem(boolean offline, String reason) {
        if (splashOverlay == null || splashHidden) return;
        boolean wasShowing = showingProblem;
        showingProblem = true;
        problemOffline = offline;
        setVisible(R.id.splash_progress, false);
        setVisible(R.id.splash_status, false);

        ImageView icon = splashOverlay.findViewById(R.id.splash_problem_icon);
        if (icon != null) icon.setImageResource(offline ? R.drawable.ic_splash_wifi_off : R.drawable.ic_splash_cloud_off);
        TextView title = splashOverlay.findViewById(R.id.splash_problem_title);
        if (title != null) title.setText(offline ? R.string.splash_offline_title : R.string.splash_cant_open_title);
        TextView body = splashOverlay.findViewById(R.id.splash_problem_body);
        if (body != null) body.setText(offline ? R.string.splash_offline_body : R.string.splash_cant_open_body);

        // Server address and raw errors stay out of the UI; developers read them with adb logcat.
        if (!offline && reason != null && isDebugBuild()) Log.w(TAG, "Could not open the site: " + reason);
        setVisible(R.id.splash_problem_hint, offline);

        View card = splashOverlay.findViewById(R.id.splash_problem);
        if (card != null && !wasShowing) {
            card.setAlpha(0f);
            card.setTranslationY(dp(18));
            card.setVisibility(View.VISIBLE);
            card.animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(320)
                .setInterpolator(new DecelerateInterpolator())
                .start();
        }
        applyCopyPadding();
    }

    private void retryOpen() {
        if (splashOverlay == null) return;
        if (!hasNetwork()) {
            showProblem(true, null);
            splashHandler.removeCallbacksAndMessages(null);
            splashHandler.postDelayed(this::watchSplash, 400);
            return;
        }
        showingProblem = false;
        problemOffline = false;
        loadFailed = false;
        loadFailure = null;
        splashHidden = false;
        splashShownAt = SystemClock.uptimeMillis();
        setVisible(R.id.splash_problem, false);
        setVisible(R.id.splash_progress, true);
        setVisible(R.id.splash_status, true);
        TextView status = splashOverlay.findViewById(R.id.splash_status);
        if (status != null) status.setText(R.string.splash_retrying);
        applyCopyPadding();
        WebView webView = this.bridge != null ? this.bridge.getWebView() : null;
        if (webView != null) {
            String url = webView.getUrl();
            boolean webUrl = url != null && (url.startsWith("https://") || url.startsWith("http://"));
            webView.loadUrl(webUrl ? url : this.bridge.getAppUrl());
        }
        splashHandler.removeCallbacksAndMessages(null);
        splashHandler.post(this::watchSplash);
    }

    private void openNetworkSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
        } catch (ActivityNotFoundException wifiMissing) {
            try {
                startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS));
            } catch (ActivityNotFoundException ignored) {
                /* no settings screen on this device */
            }
        }
    }

    private boolean isDebugBuild() {
        return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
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
                    if (!splashHidden && !hasNetwork()) showProblem(true, null);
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
        if (deviceTts != null) {
            deviceTts.stop();
            deviceTts.shutdown();
            deviceTts = null;
            deviceTtsReady = false;
        }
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
