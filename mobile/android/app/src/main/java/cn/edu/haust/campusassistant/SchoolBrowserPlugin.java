package cn.edu.haust.campusassistant;

import android.annotation.SuppressLint;
import android.Manifest;
import android.app.UiModeManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashSet;
import javax.crypto.Cipher;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 安卓上的「看不见的浏览器」。
 *
 * 桌面版靠一个隐藏的 BrowserWindow 抓教务/通知/校园卡（见 lib/engine.js），
 * 安卓没有 BrowserWindow，就用这里的一个 WebView 顶上：
 *   - open()  可见 WebView 覆盖在应用之上，用来完成统一身份认证 / 学习通扫码
 *   - load()  在隐藏 WebView 里打开一个地址
 *   - eval()  在同一个隐藏 WebView 里执行 JS 并把结果带回来
 *   - cookies() 读默认 CookieManager（登录态就靠它，和应用内 WebView 共享）
 *
 * 用 Java 写是为了不给 app 模块再加 Kotlin 插件（少一层构建依赖）。
 */
@CapacitorPlugin(name = "SchoolBrowser", permissions = {
        @Permission(alias = "legacyGallery", strings = {Manifest.permission.WRITE_EXTERNAL_STORAGE})
})
public class SchoolBrowserPlugin extends Plugin {
    private static final Set<String> ALLOWED_LAUNCH_PACKAGES = new HashSet<>(Arrays.asList(
            "com.lantu.MobileCampus.haust", "com.chaoxing.mobile"
    ));

    private static final String UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView hidden;
    private String hiddenUrl = "";
    private String overlayUrl = "";
    private LinearLayout overlay;
    private LinearLayout overlayBar;
    private LinearLayout overlayDlWrap;
    private TextView overlayDlLabel;
    private Button overlayDlOpenBtn;
    private ProgressBar overlayDlBar;
    private Runnable overlayDlHideTask;
    private TextView overlayTitleView;
    private WebView overlayView;
    private Runnable overlayFlusher;
    private boolean overlayClosing = false;
    private boolean authOverlay;
    private boolean overlayVisible;

    /** 给 MainActivity 的返回键用：系统返回要先处理可见登录窗，而不是直接退出 App */
    private static SchoolBrowserPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        main.post(() -> {
            closeOverlay();
            if (hidden != null) {
                hidden.stopLoading();
                hidden.setWebViewClient(null);
                ViewGroup parent = (ViewGroup) hidden.getParent();
                if (parent != null) parent.removeView(hidden);
                hidden.removeAllViews();
                hidden.destroy();
                hidden = null;
            }
        });
        super.handleOnDestroy();
    }

    /**
     * 处理原生 Overlay 的返回键：
     * 若 Overlay WebView 可以后退则先网页后退，否则关闭 Overlay。没有打开 Overlay 返回 false。
     */
    public static boolean handleBackPress() {
        final SchoolBrowserPlugin p = instance;
        if (p == null || !p.overlayVisible) return false;
        p.getActivity().runOnUiThread(() -> {
            if (p.overlayView != null && p.overlayView.canGoBack()) {
                p.overlayView.goBack();
            } else {
                p.closeOverlayAnimated(null, null);
            }
        });
        return true;
    }

    /** 兼容旧调用：登录窗开着就关掉并返回 true */
    public static boolean closeOverlayIfOpen() {
        final SchoolBrowserPlugin p = instance;
        if (p == null || !p.overlayVisible) return false;
        p.getActivity().runOnUiThread(p::closeOverlay);
        return true;
    }

    private boolean isHttpOrHttps(WebResourceRequest req) {
        Uri uri = req != null ? req.getUrl() : null;
        String scheme = uri != null ? uri.getScheme() : null;
        return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
    }

    /** 超星登录后常 302 跳转明文 http://i.chaoxing.com/base，自动升级为 https 避免 Android 9+ ERR_CLEARTEXT_NOT_PERMITTED */
    private String upgradeChaoxingHttp(Uri uri) {
        if (uri == null || !"http".equalsIgnoreCase(uri.getScheme())) return null;
        String host = uri.getHost();
        if (host == null) return null;
        String lower = host.toLowerCase();
        if (lower.equals("chaoxing.com") || lower.endsWith(".chaoxing.com")) {
            return "https" + uri.toString().substring(4);
        }
        return null;
    }

    /* ---------------- 可见登录窗 ---------------- */

    private static boolean isValidHttpUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri parsed = Uri.parse(url.trim());
            String scheme = parsed.getScheme();
            String host = parsed.getHost();
            return ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                    && host != null && !host.trim().isEmpty();
        } catch (Exception ignored) {
            return false;
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "登录");
        String downloadSubDir = call.getString("downloadSubDir", "");
        boolean silent = call.getBoolean("silent", false);
        boolean desktopUa = call.getBoolean("desktopUa", false);
        if (!isValidHttpUrl(url)) {
            call.reject("invalid http/https url");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                if (authOverlay) {
                    JSObject ret = new JSObject();
                    ret.put("shown", false);
                    call.resolve(ret);
                    return;
                }
                closeOverlay();
                LinearLayout root = new LinearLayout(getContext());
                root.setOrientation(LinearLayout.VERTICAL);
                root.setBackgroundColor(Color.WHITE);

                LinearLayout bar = new LinearLayout(getContext());
                bar.setOrientation(LinearLayout.HORIZONTAL);
                bar.setGravity(android.view.Gravity.CENTER_VERTICAL);
                bar.setBackgroundColor(Color.parseColor("#151D27"));
                bar.setPadding(dp(14), dp(10), dp(10), dp(10));

                TextView tv = new TextView(getContext());
                tv.setText(title);
                tv.setTextColor(Color.parseColor("#EDF2F7"));
                tv.setTextSize(15);
                tv.setSingleLine(true);
                tv.setEllipsize(android.text.TextUtils.TruncateAt.END);
                tv.setPadding(dp(8), 0, dp(8), 0);
                LinearLayout.LayoutParams tvLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
                tv.setLayoutParams(tvLp);

                Button done = new Button(getContext());
                done.setText(silent ? "取消" : "完成");
                done.setOnClickListener(v -> closeOverlayAnimated(null, null));

                WebView wv = buildWebView();
                if (!silent) {
                    Button back = new Button(getContext());
                    back.setText("‹ 返回");
                    back.setOnClickListener(v -> {
                        if (wv.canGoBack()) wv.goBack();
                        else closeOverlayAnimated(null, null);
                    });
                    bar.addView(back);
                }
                bar.addView(tv);
                Button mode = new Button(getContext());
                mode.setVisibility(View.GONE);
                mode.setText("桌面原版");
                mode.setOnClickListener(v -> {
                    boolean desktop = !mode.isSelected();
                    mode.setSelected(desktop);
                    mode.setText(desktop ? "手机适配" : "桌面原版");
                    wv.getSettings().setUserAgentString(desktop ? UA : null);
                    wv.reload();
                });
                bar.addView(mode);
                bar.addView(done);

                wv.setBackgroundColor(Color.WHITE);
                wv.setFocusable(true);
                wv.setFocusableInTouchMode(true);
                configureOverlayInsets(root, bar, wv);
                // 常规可见登录页用手机 UA 方便操作；学习通静默驱动（含二维码/短信模板）按 desktopUa 使用桌面 UA
                wv.getSettings().setUserAgentString(desktopUa ? UA : null);
                wv.getSettings().setUseWideViewPort(true);
                wv.getSettings().setLoadWithOverviewMode(true);
                wv.getSettings().setSupportZoom(true);
                wv.getSettings().setBuiltInZoomControls(true);
                wv.getSettings().setDisplayZoomControls(false);
                wv.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageStarted(WebView view, String u, Bitmap f) {
                        overlayUrl = u != null ? u : "";
                        mode.setVisibility(View.GONE);
                    }

                    @Override
                    public void onPageFinished(WebView view, String u) {
                        if (u != null && u.equals(view.getUrl()) && !overlayUrl.startsWith("load-error:")) overlayUrl = u;
                        // 仅对非静默阅读窗口（学习通详情、学院师资官网等）注入自适应与精读样式，排除登录/认证/支付页以防干扰表单和验证码
                        if (!silent && view != null) {
                            String host = u == null ? null : android.net.Uri.parse(u).getHost();
                            boolean coursePage = host != null && host.endsWith(".chaoxing.com")
                                    && !host.startsWith("passport") && !u.contains("/login");
                            mode.setVisibility(coursePage ? View.VISIBLE : View.GONE);
                            if (mode.isSelected()) return;
                            String injectJs =
                                "(function(){" +
                                "try{" +
                                "var host=(location.hostname||'').toLowerCase();" +
                                "var path=(location.pathname||'').toLowerCase();" +
                                "var isAuthOrPay=/^(cas|vpn|jwgl|cwpay|i|passport2)[.-]|cas\\.haust\\.edu\\.cn|vpn\\.haust\\.edu\\.cn|cwpay\\.haust\\.edu\\.cn|passport2\\.chaoxing\\.com|authserver/.test(host)||/login|cas\\/|oauth|authorize/.test(path);" +
                                "if(isAuthOrPay)return;" +
                                "if(host.endsWith('.chaoxing.com')){" +
                                "var vp=document.querySelector('meta[name=viewport]')||document.createElement('meta');" +
                                "vp.name='viewport';if(!vp.parentNode)document.head.appendChild(vp);" +
                                "var width=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth,window.innerWidth);" +
                                "vp.content='width='+width+',maximum-scale=5,user-scalable=yes';" +
                                "document.documentElement.style.overflowX='auto';document.body.style.overflowX='auto';return;}" +
                                "var m=document.querySelector('meta[name=viewport]');" +
                                "if(!m){m=document.createElement('meta');m.name='viewport';document.head&&document.head.appendChild(m);}" +
                                "if(m)m.setAttribute('content','width=device-width,initial-scale=1.0,maximum-scale=5.0,user-scalable=yes');" +
                                "var isHaustInfo=host.endsWith('.haust.edu.cn')&&path.indexOf('/info/')>=0;" +
                                "if(isHaustInfo){" +
                                "var art=document.querySelector('#vsb_content,.v_news_content,.vsb_content,.article-content,.news_con');" +
                                "var titleEl=document.querySelector('h1,.article-title,.news_title,.title,form[name=_newscontent_fromname] h2,form[name=_newscontent_fromname] h3');" +
                                "if(art&&!document.getElementById('__haust_reader_root__')){" +
                                "var dark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;" +
                                "var bg=dark?'#0f172a':'#f8fafc';" +
                                "var fg=dark?'#e2e8f0':'#1e293b';" +
                                "var hFg=dark?'#f8fafc':'#0f172a';" +
                                "var linkFg=dark?'#818cf8':'#4f46e5';" +
                                "var cleanTitle=(titleEl?titleEl.innerText:document.title||'').trim();" +
                                "var attachNodes=Array.prototype.slice.call(document.querySelectorAll('a[href*=\"DownloadAttach\"],a[href*=\"download.jsp\"],a[href*=\"/_mediafile/\"]'));" +
                                "var root=document.createElement('div');" +
                                "root.id='__haust_reader_root__';" +
                                "root.style.cssText='max-width:100vw;padding:18px 16px 40px;font-family:-apple-system,BlinkMacSystemFont,PingFang SC,sans-serif;background:'+bg+';color:'+fg+';line-height:1.72;font-size:15px;box-sizing:border-box;word-break:break-word;';" +
                                "if(cleanTitle){var h1=document.createElement('h1');h1.style.cssText='font-size:20px;font-weight:700;margin:0 0 14px;color:'+hFg+';line-height:1.35;';h1.textContent=cleanTitle;root.appendChild(h1);}" +
                                "var bodyWrap=document.createElement('div');bodyWrap.className='__hr_body__';bodyWrap.appendChild(art.cloneNode(true));root.appendChild(bodyWrap);" +
                                "var extraAttach=attachNodes.filter(function(a){return !art.contains(a);});" +
                                "if(extraAttach.length){var box=document.createElement('div');box.className='__hr_attach__';box.style.cssText='margin-top:20px;padding-top:12px;border-top:1px solid '+(dark?'rgba(148,163,184,0.25)':'rgba(15,23,42,0.12)')+';';extraAttach.forEach(function(a){var p=document.createElement('p');p.appendChild(a.cloneNode(true));box.appendChild(p);});root.appendChild(box);}" +
                                "document.body.innerHTML='';document.body.appendChild(root);" +
                                "var rs=document.createElement('style');" +
                                "rs.textContent='html,body{margin:0!important;padding:0!important;background:'+bg+'!important;color:'+fg+'!important;max-width:100vw!important;overflow-x:hidden!important;}'+" +
                                "'.__hr_body__ img{max-width:100%!important;height:auto!important;border-radius:12px!important;display:block!important;margin:10px auto!important;}'+" +
                                "'.__hr_body__ table{width:100%!important;max-width:100%!important;display:block!important;overflow-x:auto!important;border-collapse:collapse!important;}'+" +
                                "'.__hr_body__ p,.__hr_body__ span,.__hr_body__ font,.__hr_body__ div{width:auto!important;max-width:100%!important;color:'+fg+'!important;background:transparent!important;font-size:15px!important;line-height:1.72!important;}'+" +
                                "'.__hr_body__ a,.__hr_attach__ a{color:'+linkFg+'!important;}';" +
                                "document.head&&document.head.appendChild(rs);" +
                                "return;" +
                                "}" +
                                "}" +
                                "var id='__kexiaomiao_reader_css__';" +
                                "if(!document.getElementById(id)&&document.head){" +
                                "var s=document.createElement('style');s.id=id;" +
                                "s.textContent='html,body{max-width:100vw!important;overflow-x:hidden!important;-webkit-text-size-adjust:100%!important;}'+" +
                                "'img,table,iframe,video,svg{max-width:100%!important;height:auto!important;}'+" +
                                "'[class*=\"smartPlan\"],[class*=\"aiPlan\"],[class*=\"floatPlan\"],[class*=\"float-ad\"],[class*=\"ad-banner\"],.ai-assistant-float,.study-plan-float{display:none!important;}';" +
                                "document.head.appendChild(s);" +
                                "}" +
                                "}catch(e){}" +
                                "})();";
                            view.evaluateJavascript(injectJs, null);
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            String upgraded = upgradeChaoxingHttp(request.getUrl());
                            if (upgraded != null) {
                                android.util.Log.i("SchoolBrowser", "upgrading cleartext Chaoxing redirect to HTTPS");
                                overlayUrl = upgraded;
                                view.loadUrl(upgraded);
                                return;
                            }
                            if (silent) {
                                int code = error != null ? error.getErrorCode() : WebViewClient.ERROR_UNKNOWN;
                                android.util.Log.w("SchoolBrowser", "silent mainFrame error code=" + code);
                                // ERROR_UNKNOWN (-1) 常由页面重定向或脚本跳转中断前一个导航触发，不应判为网络故障
                                if (code != WebViewClient.ERROR_UNKNOWN) {
                                    overlayUrl = "load-error:" + code;
                                }
                            }
                        }
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                        if (req != null && req.isForMainFrame()) {
                            String upgraded = upgradeChaoxingHttp(req.getUrl());
                            if (upgraded != null) {
                                overlayUrl = upgraded;
                                view.loadUrl(upgraded);
                                return true;
                            }
                        }
                        // 常规 http/https 交由 WebView 原生继续导航，保留 Referer 与 POST 上下文；
                        // 仅拦截非 http/https 外部协议，避免出现 ERR_UNKNOWN_URL_SCHEME。
                        return !isHttpOrHttps(req);
                    }
                });
                final String subDirForOverlay = downloadSubDir != null ? downloadSubDir : "";
                wv.setDownloadListener((downloadUrl, userAgent, contentDisposition, mimetype, contentLength) -> {
                    if (downloadUrl == null || downloadUrl.trim().isEmpty()) return;
                    String guessed = parseDispositionFileName(contentDisposition);
                    if (guessed.isEmpty()) {
                        guessed = URLUtil.guessFileName(downloadUrl, contentDisposition, mimetype);
                    }
                    final String fileName = sanitizePathSegment(guessed, "download-" + System.currentTimeMillis(), 100);
                    final String refererUrl = overlayUrl != null && !overlayUrl.isEmpty()
                            ? overlayUrl
                            : "https://mooc2-ans.chaoxing.com/";
                    startOverlayFileDownload(downloadUrl, fileName, subDirForOverlay, refererUrl, userAgent, mimetype);
                });
                overlayUrl = url;
                wv.loadUrl(url);

                root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

                LinearLayout dlWrap = new LinearLayout(getContext());
                dlWrap.setOrientation(LinearLayout.VERTICAL);
                dlWrap.setBackgroundColor(Color.parseColor("#EEF2FF"));
                dlWrap.setPadding(dp(14), dp(8), dp(12), dp(8));
                dlWrap.setVisibility(View.GONE);

                LinearLayout dlRow = new LinearLayout(getContext());
                dlRow.setOrientation(LinearLayout.HORIZONTAL);
                dlRow.setGravity(android.view.Gravity.CENTER_VERTICAL);

                TextView dlLabel = new TextView(getContext());
                dlLabel.setTextColor(Color.parseColor("#1E293B"));
                dlLabel.setTextSize(12.5f);
                dlLabel.setSingleLine(true);
                dlLabel.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
                dlRow.addView(dlLabel, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                Button dlOpen = new Button(getContext());
                dlOpen.setText("打开");
                dlOpen.setTextSize(12f);
                dlOpen.setVisibility(View.GONE);
                dlRow.addView(dlOpen, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));

                ProgressBar dlBar = new ProgressBar(getContext(), null, android.R.attr.progressBarStyleHorizontal);
                dlBar.setMax(100);
                dlBar.setProgress(0);
                LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4));
                barLp.topMargin = dp(6);

                dlWrap.addView(dlRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                dlWrap.addView(dlBar, barLp);
                root.addView(dlWrap, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                root.addView(wv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

                root.setAlpha(0f);
                root.setTranslationY(dp(44));
                if (silent) root.setVisibility(View.INVISIBLE);
                getActivity().addContentView(root, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                ViewCompat.requestApplyInsets(root);
                overlay = root;
                overlayBar = bar;
                overlayDlWrap = dlWrap;
                overlayDlLabel = dlLabel;
                overlayDlOpenBtn = dlOpen;
                overlayDlBar = dlBar;
                overlayTitleView = tv;
                overlayView = wv;
                overlayClosing = false;
                authOverlay = silent;
                overlayVisible = !silent;
                if (!silent) animateOverlayIn(root);

                // 登录窗开着的时候定时落盘：用户可能登录完直接把 App 划掉，
                // 这时候 Cookie（CAS 的 TGC / webvpn 的 sid）还在内存里，会丢。
                overlayFlusher = new Runnable() {
                    @Override
                    public void run() {
                        if (overlay == null) return;
                        flushCookies();
                        main.postDelayed(this, 3000);
                    }
                };
                main.postDelayed(overlayFlusher, 3000);

                JSObject ret = new JSObject();
                ret.put("shown", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("open failed: " + e.getMessage());
            }
        });
    }

    private void configureOverlayInsets(LinearLayout root, LinearLayout bar, WebView webView) {
        class OverlayInsets {
            private final int[] location = new int[2];
            private final Rect visibleFrame = new Rect();
            private final int minWebHeight = dp(96);
            private int unobscuredBottom;
            private Insets nav = Insets.NONE;
            private Insets sides = Insets.NONE;
            private int imeBottom;

            void applyPadding() {
                if (root.getHeight() == 0) return;
                View decor = root.getRootView();
                decor.getLocationOnScreen(location);
                int decorBottom = location[1] + decor.getHeight();
                if (imeBottom == 0) unobscuredBottom = decorBottom;

                int bottom = nav.bottom;
                if (imeBottom > 0) {
                    int windowBottom;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        windowBottom = getActivity().getWindowManager().getCurrentWindowMetrics().getBounds().bottom;
                    } else if (unobscuredBottom > 0) {
                        windowBottom = Math.max(unobscuredBottom, decorBottom);
                    } else {
                        root.getWindowVisibleDisplayFrame(visibleFrame);
                        windowBottom = Math.max(decorBottom, visibleFrame.bottom + imeBottom);
                    }

                    root.getLocationOnScreen(location);
                    int overlayBottom = location[1] - Math.round(root.getTranslationY()) + root.getHeight();
                    int alreadyResizedByParent = Math.max(0, windowBottom - overlayBottom);
                    bottom = Math.max(bottom, Math.max(0, imeBottom - alreadyResizedByParent));
                }

                int maxPadding = Math.max(0, root.getHeight() - bar.getMeasuredHeight() - minWebHeight);
                bottom = Math.min(bottom, maxPadding);
                if (root.getPaddingLeft() != sides.left || root.getPaddingRight() != sides.right
                        || root.getPaddingBottom() != bottom) {
                    root.setPadding(sides.left, 0, sides.right, bottom);
                    webView.requestLayout();
                }
            }
        }

        OverlayInsets insets = new OverlayInsets();
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets top = windowInsets.getInsets(
                    WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout());
            insets.nav = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars());
            insets.sides = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            insets.imeBottom = windowInsets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            int topPadding = dp(10) + top.top;
            if (bar.getPaddingTop() != topPadding) {
                bar.setPadding(dp(14), topPadding, dp(10), dp(10));
                webView.requestLayout();
            }
            insets.applyPadding();
            return WindowInsetsCompat.CONSUMED;
        });
        // Insets may arrive before the parent has applied its IME resize.
        root.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> insets.applyPadding());
    }

    private void animateOverlayIn(LinearLayout root) {
        root.animate().alpha(1f).translationY(0f).setDuration(220)
                .setInterpolator(new DecelerateInterpolator()).start();
    }

    @PluginMethod
    public void reveal(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean canReveal = authOverlay && overlay != null && !overlayClosing;
            if (canReveal) {
                overlay.animate().cancel();
                overlayTitleView.setText(call.getString("title", "安全验证（完成后自动返回）"));
                overlay.setVisibility(View.VISIBLE);
                overlayVisible = true;
                animateOverlayIn(overlay);
            }
            JSObject ret = new JSObject();
            ret.put("revealed", canReveal);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void conceal(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            LinearLayout target = overlay;
            boolean canConceal = authOverlay && target != null && !overlayClosing;
            if (canConceal && overlayVisible) {
                target.animate().cancel();
                target.findFocus();
                target.clearFocus();
                android.view.inputmethod.InputMethodManager keyboard =
                        getContext().getSystemService(android.view.inputmethod.InputMethodManager.class);
                if (keyboard != null) keyboard.hideSoftInputFromWindow(target.getWindowToken(), 0);
                target.animate().alpha(0f).translationY(dp(44)).setDuration(180)
                        .setInterpolator(new AccelerateInterpolator()).withEndAction(() -> {
                            if (overlay == target && !overlayClosing) {
                                target.setVisibility(View.INVISIBLE);
                                overlayVisible = false;
                            }
                        }).start();
            }
            JSObject ret = new JSObject();
            ret.put("concealed", canConceal);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        String successMessage = call.getString("successMessage", "");
        getActivity().runOnUiThread(() -> {
            String lastUrl = overlayUrl;
            closeOverlayAnimated(successMessage, () -> {
                JSObject ret = new JSObject();
                ret.put("closed", true);
                ret.put("url", lastUrl);
                call.resolve(ret);
            });
        });
    }

    @PluginMethod
    public void isOpen(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("open", overlay != null && !overlayClosing);
        call.resolve(ret);
    }

    private void closeOverlayAnimated(String successMessage, Runnable onFinished) {
        final LinearLayout target = overlay;
        if (target == null || overlayClosing) {
            if (onFinished != null) onFinished.run();
            return;
        }
        overlayClosing = true;
        if (!overlayVisible) {
            flushCookies();
            closeOverlay();
            if (onFinished != null) onFinished.run();
            return;
        }
        flushCookies();

        Runnable slideOut = () -> {
            if (overlay != target) {
                if (onFinished != null) onFinished.run();
                return;
            }
            target.animate()
                    .alpha(0f)
                    .translationY(dp(56))
                    .setDuration(230)
                    .setInterpolator(new AccelerateInterpolator())
                    .withEndAction(() -> {
                        closeOverlay();
                        if (onFinished != null) onFinished.run();
                    })
                    .start();
        };

        if (successMessage != null && !successMessage.isEmpty()) {
            if (overlayBar != null) overlayBar.setBackgroundColor(Color.parseColor("#15803D"));
            if (overlayTitleView != null) overlayTitleView.setText(successMessage);
            main.postDelayed(slideOut, 450);
        } else {
            slideOut.run();
        }
    }

    private void closeOverlay() {
        if (overlayFlusher != null) {
            main.removeCallbacks(overlayFlusher);
            overlayFlusher = null;
        }
        if (overlayDlHideTask != null) {
            main.removeCallbacks(overlayDlHideTask);
            overlayDlHideTask = null;
        }
        overlayDlWrap = null;
        overlayDlLabel = null;
        overlayDlOpenBtn = null;
        overlayDlBar = null;
        if (overlayView != null) {
            overlayView.stopLoading();
            overlayView.setWebViewClient(null);
        }
        if (overlay != null) {
            overlay.animate().cancel();
            ViewGroup parent = (ViewGroup) overlay.getParent();
            if (parent != null) parent.removeView(overlay);
            overlay = null;
        }
        overlayBar = null;
        overlayTitleView = null;
        overlayClosing = false;
        authOverlay = false;
        overlayVisible = false;
        flushCookies();
        if (overlayView != null) {
            overlayView.removeAllViews();
            overlayView.destroy();
            overlayView = null;
        }
        overlayUrl = "";
    }

    @PluginMethod
    public void saveImageToGallery(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && getPermissionState("legacyGallery") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyGallery", call, "galleryPermissionResult");
            return;
        }
        writeGalleryImage(call);
    }

    @PermissionCallback
    private void galleryPermissionResult(PluginCall call) {
        if (getPermissionState("legacyGallery") == PermissionState.GRANTED) {
            writeGalleryImage(call);
        } else {
            galleryResult(call, false, "未获得相册写入权限");
        }
    }

    private void galleryResult(PluginCall call, boolean saved, String message) {
        JSObject result = new JSObject();
        result.put("saved", saved);
        if (message != null) result.put("message", message);
        call.resolve(result);
    }

    private void writeGalleryImage(PluginCall call) {
        getBridge().execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            Uri image = null;
            try {
                String data = call.getString("dataUrl", "");
                int comma = data.indexOf(',');
                String header = comma < 0 ? "" : data.substring(0, comma);
                boolean png = header.equals("data:image/png;base64");
                if ((!png && !header.equals("data:image/jpeg;base64")) || data.length() > 12_000_000) {
                    galleryResult(call, false, "仅支持 PNG 或 JPEG 图片");
                    return;
                }
                byte[] bytes = Base64.decode(data.substring(comma + 1), Base64.DEFAULT);
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                String mime = png ? "image/png" : "image/jpeg";
                if (!mime.equals(bounds.outMimeType) || bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                    galleryResult(call, false, "图片数据无效");
                    return;
                }
                String name = call.getString("filename", "KeXiaoMiao-" + System.currentTimeMillis())
                        .replaceFirst("(?i)\\.(png|jpe?g)$", "").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
                if (name.isEmpty() || name.startsWith(".")) name = "KeXiaoMiao-" + System.currentTimeMillis();
                name = name.substring(0, Math.min(name.length(), 80)) + (png ? ".png" : ".jpg");
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                boolean scoped = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                if (scoped) {
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/KeXiaoMiao");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                }
                image = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (image == null) throw new IOException("gallery insert failed");
                try (OutputStream output = resolver.openOutputStream(image)) {
                    if (output == null) throw new IOException("gallery stream unavailable");
                    output.write(bytes);
                }
                if (scoped) {
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    if (resolver.update(image, values, null, null) != 1) throw new IOException("gallery publish failed");
                }
                galleryResult(call, true, null);
            } catch (Exception e) {
                if (image != null) {
                    try { resolver.delete(image, null, null); } catch (RuntimeException ignored) {}
                }
                galleryResult(call, false, "无法保存图片到相册");
            }
        });
    }

    @PluginMethod
    public void downloadCourseFile(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && getPermissionState("legacyGallery") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyGallery", call, "courseDownloadPermissionResult");
            return;
        }
        performCourseFileDownload(call);
    }

    @PermissionCallback
    private void courseDownloadPermissionResult(PluginCall call) {
        if (getPermissionState("legacyGallery") == PermissionState.GRANTED) {
            performCourseFileDownload(call);
        } else {
            courseDownloadFail(call, false, "未获得存储写入权限");
        }
    }

    private void courseDownloadFail(PluginCall call, boolean fallbackPreview, String message) {
        JSObject ret = new JSObject();
        ret.put("ok", false);
        ret.put("fallbackPreview", fallbackPreview);
        ret.put("message", message);
        call.resolve(ret);
    }

    private static boolean isAllowedCourseDownloadHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("chaoxing.com") || h.endsWith(".chaoxing.com")
                || h.equals("cldisk.com") || h.endsWith(".cldisk.com")
                || h.equals("haust.edu.cn") || h.endsWith(".haust.edu.cn")
                || h.equals("files.luoyangcampus.cn");
    }

    private static String formatByteSize(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.US, "%.1f KB", bytes / 1024.0);
        return String.format(Locale.US, "%.2f MB", bytes / (1024.0 * 1024.0));
    }

    private void updateOverlayDownloadUi(String text, int percent, boolean indeterminate, boolean done, Uri openUri, String openMime) {
        main.post(() -> {
            if (overlayDlWrap == null || overlayDlLabel == null || overlayDlBar == null || overlayDlOpenBtn == null) return;
            if (overlayDlHideTask != null) {
                main.removeCallbacks(overlayDlHideTask);
                overlayDlHideTask = null;
            }
            boolean isError = done && openUri == null && text != null && (text.contains("失败") || text.contains("异常"));
            overlayDlWrap.setVisibility(View.VISIBLE);
            overlayDlWrap.setBackgroundColor(Color.parseColor(isError ? "#FEF2F2" : done ? "#ECFDF5" : "#EEF2FF"));
            overlayDlLabel.setText(text);
            overlayDlLabel.setTextColor(Color.parseColor(isError ? "#991B1B" : done ? "#065F46" : "#1E293B"));
            if (done) {
                overlayDlBar.setVisibility(View.GONE);
                if (openUri != null) {
                    overlayDlOpenBtn.setVisibility(View.VISIBLE);
                    overlayDlOpenBtn.setOnClickListener(v -> {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW);
                            intent.setDataAndType(openUri, openMime != null ? openMime : "*/*");
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            getActivity().startActivity(Intent.createChooser(intent, "选择应用打开资料"));
                        } catch (Exception e) {
                            showNativeToast("未找到可打开此类型文件的应用");
                        }
                    });
                } else {
                    overlayDlOpenBtn.setVisibility(View.GONE);
                }
                overlayDlHideTask = () -> {
                    if (overlayDlWrap != null) overlayDlWrap.setVisibility(View.GONE);
                };
                main.postDelayed(overlayDlHideTask, 6500);
            } else {
                overlayDlOpenBtn.setVisibility(View.GONE);
                overlayDlBar.setVisibility(View.VISIBLE);
                overlayDlBar.setIndeterminate(indeterminate);
                if (!indeterminate) overlayDlBar.setProgress(Math.max(0, Math.min(100, percent)));
            }
        });
    }

    private void showNativeToast(String message) {
        if (getActivity() == null || message == null || message.isEmpty()) return;
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(), message, Toast.LENGTH_SHORT).show());
    }

    private void startOverlayFileDownload(
            String rawUrl,
            String requestedName,
            String subDir,
            String referer,
            String userAgent,
            String fallbackMime
    ) {
        updateOverlayDownloadUi("准备下载：" + requestedName, 0, true, false, null, null);
        getBridge().execute(() -> {
            HttpURLConnection conn = null;
            Uri insertedUri = null;
            ContentResolver resolver = getContext().getContentResolver();
            try {
                String currentUrl = rawUrl.trim();
                int redirects = 0;
                while (true) {
                    URL u = new URL(currentUrl);
                    String proto = u.getProtocol().toLowerCase(Locale.ROOT);
                    if ((!proto.equals("https") && !proto.equals("http")) || !isAllowedCourseDownloadHost(u.getHost())) {
                        updateOverlayDownloadUi("下载失败：链接不在安全域名内", 0, false, true, null, null);
                        return;
                    }
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent",
                            (userAgent != null && !userAgent.isEmpty()) ? userAgent : UA);
                    String hopReferer = u.getHost().toLowerCase(Locale.ROOT).endsWith("cldisk.com")
                            ? "https://pan-yz.chaoxing.com/"
                            : referer;
                    if (hopReferer != null && !hopReferer.isEmpty()) {
                        conn.setRequestProperty("Referer", hopReferer);
                    }
                    String cookie = CookieManager.getInstance().getCookie(currentUrl);
                    if (cookie != null && !cookie.isEmpty()) {
                        conn.setRequestProperty("Cookie", cookie);
                    }
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (loc == null || loc.isEmpty() || ++redirects > 6) {
                            updateOverlayDownloadUi("下载跳转异常，请重试", 0, false, true, null, null);
                            return;
                        }
                        currentUrl = new URL(u, loc).toString();
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        updateOverlayDownloadUi("下载失败（HTTP " + code + "）", 0, false, true, null, null);
                        return;
                    }
                    break;
                }

                String contentType = conn.getContentType();
                String disposition = conn.getHeaderField("Content-Disposition");
                String serverName = parseDispositionFileName(disposition);
                String finalName = requestedName;
                if (!serverName.isEmpty() && (!finalName.contains(".") || finalName.startsWith("download-") || finalName.endsWith(".bin"))) {
                    finalName = serverName;
                }
                finalName = sanitizePathSegment(finalName, "course-file-" + System.currentTimeMillis(), 100);
                String mime = resolveMimeType(finalName, contentType != null ? contentType : fallbackMime);
                long totalBytes = conn.getContentLengthLong();
                String safeCourseDir = sanitizePathSegment(subDir, "", 48);
                String relPath = safeCourseDir.isEmpty()
                        ? Environment.DIRECTORY_DOWNLOADS + "/科小喵"
                        : Environment.DIRECTORY_DOWNLOADS + "/科小喵/" + safeCourseDir;

                OutputStream out;
                Uri resultUri;
                String displayPath;
                File legacyOutFile = null;
                boolean scoped = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                if (scoped) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, relPath);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (insertedUri == null) throw new IOException("无法创建下载文件");
                    out = resolver.openOutputStream(insertedUri);
                    if (out == null) throw new IOException("无法打开写入流");
                    resultUri = insertedUri;
                    displayPath = relPath + "/" + finalName;
                } else {
                    File baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File dir = safeCourseDir.isEmpty() ? new File(baseDir, "科小喵") : new File(new File(baseDir, "科小喵"), safeCourseDir);
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建下载目录");
                    File outFile = new File(dir, finalName);
                    // 先校验 FileProvider URI 再打开文件输出流，防止异常时泄漏句柄与 0 字节文件
                    resultUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", outFile);
                    out = new FileOutputStream(outFile);
                    legacyOutFile = outFile;
                    displayPath = outFile.getAbsolutePath();
                }

                long downloaded = 0;
                long lastEmit = 0;
                byte[] buf = new byte[16 * 1024];
                try (InputStream in = conn.getInputStream(); OutputStream output = out) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        output.write(buf, 0, n);
                        downloaded += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 150) {
                            lastEmit = now;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(100, Math.round(downloaded * 100.0 / totalBytes));
                                updateOverlayDownloadUi(
                                        "正在下载 " + finalName + " · " + pct + "% (" + formatByteSize(downloaded) + "/" + formatByteSize(totalBytes) + ")",
                                        pct, false, false, null, null);
                            } else {
                                updateOverlayDownloadUi(
                                        "正在下载 " + finalName + " (" + formatByteSize(downloaded) + ")",
                                        0, true, false, null, null);
                            }
                        }
                    }
                    output.flush();
                } catch (Exception writeErr) {
                    if (legacyOutFile != null && legacyOutFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        legacyOutFile.delete();
                    }
                    throw writeErr;
                }

                if (scoped && insertedUri != null) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(insertedUri, done, null, null);
                }

                updateOverlayDownloadUi("✓ 已保存：" + finalName + " (" + formatByteSize(downloaded) + ")", 100, false, true, resultUri, mime);

                JSObject savedEvent = new JSObject();
                savedEvent.put("fileName", finalName);
                savedEvent.put("courseName", safeCourseDir);
                savedEvent.put("size", downloaded);
                savedEvent.put("uri", resultUri.toString());
                savedEvent.put("mimeType", mime);
                savedEvent.put("path", displayPath);
                savedEvent.put("savedAt", System.currentTimeMillis());
                notifyListeners("courseDownloadSaved", savedEvent);
            } catch (Exception e) {
                if (insertedUri != null) {
                    try { resolver.delete(insertedUri, null, null); } catch (RuntimeException ignored) {}
                }
                updateOverlayDownloadUi("下载失败：" + (e.getMessage() != null ? e.getMessage() : "网络异常"), 0, false, true, null, null);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private static String sanitizePathSegment(String raw, String fallback, int maxLen) {
        String s = raw == null ? "" : raw.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        while (s.startsWith(".")) s = s.substring(1).trim();
        if (s.isEmpty()) s = fallback;
        if (s.length() > maxLen) s = s.substring(0, maxLen).trim();
        return s.isEmpty() ? fallback : s;
    }

    private static String parseDispositionFileName(String disposition) {
        if (disposition == null || disposition.isEmpty()) return "";
        try {
            int star = disposition.toLowerCase(Locale.ROOT).indexOf("filename*=");
            if (star >= 0) {
                String part = disposition.substring(star + 10).trim();
                int semi = part.indexOf(';');
                if (semi >= 0) part = part.substring(0, semi).trim();
                part = part.replace("\"", "");
                int q = part.indexOf("''");
                if (q >= 0) part = part.substring(q + 2);
                return URLDecoder.decode(part, "UTF-8").trim();
            }
            int idx = disposition.toLowerCase(Locale.ROOT).indexOf("filename=");
            if (idx >= 0) {
                String part = disposition.substring(idx + 9).trim();
                int semi = part.indexOf(';');
                if (semi >= 0) part = part.substring(0, semi).trim();
                part = part.replace("\"", "").trim();
                if (part.contains("%")) {
                    try { return URLDecoder.decode(part, "UTF-8").trim(); } catch (Exception ignored) {}
                }
                return part;
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String resolveMimeType(String fileName, String headerContentType) {
        String ext = "";
        int dot = fileName.lastIndexOf('.');
        if (dot > 0 && dot < fileName.length() - 1) {
            ext = fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        }
        if (!ext.isEmpty()) {
            String mapped = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (mapped != null && !mapped.isEmpty()) return mapped;
        }
        if (headerContentType != null) {
            String clean = headerContentType.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if (!clean.isEmpty() && !clean.equals("application/octet-stream")) return clean;
        }
        return "application/octet-stream";
    }

    private void emitCourseDownloadProgress(String downloadId, long downloaded, long total) {
        JSObject data = new JSObject();
        data.put("downloadId", downloadId);
        data.put("downloadedBytes", downloaded);
        data.put("totalBytes", total);
        int pct = total > 0 ? (int) Math.min(100, Math.round(downloaded * 100.0 / total)) : -1;
        data.put("percent", pct);
        notifyListeners("courseFileProgress", data);
    }

    private void performCourseFileDownload(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        final String requestedName = call.getString("fileName", "");
        final String subDir = call.getString("subDir", "");
        final String referer = call.getString("referer", "https://mooc2-ans.chaoxing.com/");
        final String downloadId = call.getString("downloadId", String.valueOf(System.currentTimeMillis()));

        getBridge().execute(() -> {
            HttpURLConnection conn = null;
            Uri insertedUri = null;
            ContentResolver resolver = getContext().getContentResolver();
            try {
                String currentUrl = rawUrl == null ? "" : rawUrl.trim();
                if (currentUrl.isEmpty()) {
                    courseDownloadFail(call, true, "缺少下载地址");
                    return;
                }
                int redirects = 0;
                while (true) {
                    URL u = new URL(currentUrl);
                    String proto = u.getProtocol().toLowerCase(Locale.ROOT);
                    if ((!proto.equals("https") && !proto.equals("http")) || !isAllowedCourseDownloadHost(u.getHost())) {
                        courseDownloadFail(call, true, "下载地址不在学习通安全域名内");
                        return;
                    }
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent",
                            "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
                    if (referer != null && !referer.isEmpty()) {
                        conn.setRequestProperty("Referer", referer);
                    }
                    String cookie = CookieManager.getInstance().getCookie(currentUrl);
                    if (cookie != null && !cookie.isEmpty()) {
                        conn.setRequestProperty("Cookie", cookie);
                    }
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (loc == null || loc.isEmpty() || ++redirects > 6) {
                            courseDownloadFail(call, true, "下载跳转异常，请尝试应用内预览");
                            return;
                        }
                        currentUrl = new URL(u, loc).toString();
                        continue;
                    }
                    if (code == 401 || code == 403) {
                        courseDownloadFail(call, true, "该资料限制下载或登录已过期，可点「预览」查看");
                        return;
                    }
                    if (code < 200 || code >= 300) {
                        courseDownloadFail(call, true, "下载失败（HTTP " + code + "）");
                        return;
                    }
                    break;
                }

                String contentType = conn.getContentType();
                String disposition = conn.getHeaderField("Content-Disposition");
                String serverName = parseDispositionFileName(disposition);
                String finalName = requestedName != null && !requestedName.trim().isEmpty() ? requestedName.trim() : serverName;
                if (!finalName.contains(".") && serverName.contains(".")) {
                    finalName = serverName;
                }
                finalName = sanitizePathSegment(finalName, "course-file-" + System.currentTimeMillis(), 100);
                String lowerType = contentType == null ? "" : contentType.toLowerCase(Locale.ROOT);
                if (lowerType.startsWith("text/html") && !finalName.toLowerCase(Locale.ROOT).endsWith(".html")
                        && !finalName.toLowerCase(Locale.ROOT).endsWith(".htm")) {
                    courseDownloadFail(call, true, "该资料暂不支持直链下载，请点「预览」在应用内查看");
                    return;
                }

                String mime = resolveMimeType(finalName, contentType);
                long totalBytes = conn.getContentLengthLong();
                String safeCourseDir = sanitizePathSegment(subDir, "", 48);
                String relPath = safeCourseDir.isEmpty()
                        ? Environment.DIRECTORY_DOWNLOADS + "/科小喵"
                        : Environment.DIRECTORY_DOWNLOADS + "/科小喵/" + safeCourseDir;

                OutputStream out;
                String displayPath;
                Uri resultUri;
                File legacyOutFile = null;
                boolean scoped = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                if (scoped) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, relPath);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (insertedUri == null) throw new IOException("无法创建下载文件");
                    out = resolver.openOutputStream(insertedUri);
                    if (out == null) throw new IOException("无法打开写入流");
                    resultUri = insertedUri;
                    displayPath = relPath + "/" + finalName;
                } else {
                    File baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File dir = safeCourseDir.isEmpty() ? new File(baseDir, "科小喵") : new File(new File(baseDir, "科小喵"), safeCourseDir);
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建下载目录");
                    File outFile = new File(dir, finalName);
                    resultUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", outFile);
                    out = new FileOutputStream(outFile);
                    legacyOutFile = outFile;
                    displayPath = outFile.getAbsolutePath();
                }

                long downloaded = 0;
                long lastEmit = 0;
                byte[] buf = new byte[16 * 1024];
                try (InputStream in = conn.getInputStream(); OutputStream output = out) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        output.write(buf, 0, n);
                        downloaded += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 160) {
                            lastEmit = now;
                            emitCourseDownloadProgress(downloadId, downloaded, totalBytes);
                        }
                    }
                    output.flush();
                } catch (Exception writeErr) {
                    if (legacyOutFile != null && legacyOutFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        legacyOutFile.delete();
                    }
                    throw writeErr;
                }

                if (scoped && insertedUri != null) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(insertedUri, done, null, null);
                }
                emitCourseDownloadProgress(downloadId, downloaded, totalBytes > 0 ? totalBytes : downloaded);

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("uri", resultUri.toString());
                ret.put("fileName", finalName);
                ret.put("size", downloaded);
                ret.put("mimeType", mime);
                ret.put("path", displayPath);
                call.resolve(ret);
            } catch (Exception e) {
                if (insertedUri != null) {
                    try { resolver.delete(insertedUri, null, null); } catch (RuntimeException ignored) {}
                }
                courseDownloadFail(call, true, "下载失败：" + (e.getMessage() != null ? e.getMessage() : "网络异常"));
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void openDownloadedFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String mime = call.getString("mimeType", "*/*");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("message", "文件地址无效");
            call.resolve(ret);
            return;
        }
        final Uri uri = Uri.parse(uriStr.trim());
        final String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        final String authority = uri.getAuthority() == null ? "" : uri.getAuthority().toLowerCase(Locale.ROOT);
        final String uriPath = uri.getPath() == null ? "" : uri.getPath().toLowerCase(Locale.ROOT);
        final String normalizedMime = (mime == null || mime.trim().isEmpty()) ? "*/*" : mime.trim().toLowerCase(Locale.ROOT);
        final String ownFp = (getContext().getPackageName() + ".fileprovider").toLowerCase(Locale.ROOT);
        boolean allowedMedia = "media".equals(authority) || authority.endsWith(".downloads.documents");
        boolean allowedOwnDownload = ownFp.equals(authority) && uriPath.startsWith("/course_downloads/");
        if (!"content".equals(scheme)
                || (!allowedMedia && !allowedOwnDownload)
                || "application/vnd.android.package-archive".equals(normalizedMime)
                || uriPath.endsWith(".apk")) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("message", "仅支持打开已下载的课程学习资料");
            call.resolve(ret);
            return;
        }
        android.app.Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("message", "当前页面不可用");
            call.resolve(ret);
            return;
        }
        activity.runOnUiThread(() -> {
            JSObject ret = new JSObject();
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, (mime == null || mime.isEmpty()) ? "*/*" : mime);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(Intent.createChooser(intent, "选择应用打开资料"));
                ret.put("opened", true);
            } catch (Exception e) {
                ret.put("opened", false);
                ret.put("message", "未找到可打开此类型文件的应用");
            }
            call.resolve(ret);
        });
    }

    /**
     * 在可见登录窗里跑一段 JS。
     * 教务 CAS 回来后经常停在「统一身份认证登录」落地页，要再点一次「登录」才进系统，
     * 桌面版有这一步（autologin 的 landing 点击），安卓这边靠它在登录窗里点。
     */
    @PluginMethod
    public void evalOverlay(PluginCall call) {
        String js = call.getString("js", "true");
        final WebView wv = overlayView;
        if (wv == null) {
            call.reject("overlay not open");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    JSObject ret = new JSObject();
                    ret.put("value", unquote(value));
                    call.resolve(ret);
                });
            } catch (Exception e) {
                call.reject("evalOverlay failed: " + e.getMessage());
            }
        });
    }

    /** 把 Cookie 立刻写盘（WebView 默认只在合适的时机异步刷，进程被杀就没了） */
    private void flushCookies() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            main.post(this::flushCookies);
            return;
        }
        try {
            CookieManager.getInstance().flush();
        } catch (RuntimeException ignored) {
        }
    }

    /* ---------------- 隐藏 WebView ---------------- */

    private boolean isCloudPaymentUrl(String value) {
        Uri uri = Uri.parse(value);
        return "https".equals(uri.getScheme()) && "h5cloud.17wanxiao.com".equals(uri.getHost())
                && uri.getPort() == 18443 && uri.getUserInfo() == null && uri.getPath() != null
                && uri.getPath().startsWith("/CloudPayment/");
    }

    private boolean isWanxiaoAuthAllowedUrl(String value) {
        if (value == null || value.isEmpty()) return false;
        Uri uri = Uri.parse(value);
        if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        return "hub.17wanxiao.com".equals(host)
                || "open.17wanxiao.com".equals(host)
                || ("h5cloud.17wanxiao.com".equals(host) && uri.getPort() == 18443);
    }

    /** CapacitorHttp otherwise reads and writes the default WebView cookie jar automatically. */
    private static final class AirconCookieHandler extends CookieHandler {
        private final CookieHandler delegate;

        AirconCookieHandler(CookieHandler delegate) { this.delegate = delegate; }

        private boolean isCloudPayment(URI uri) {
            return uri != null && "https".equalsIgnoreCase(uri.getScheme())
                    && "h5cloud.17wanxiao.com".equalsIgnoreCase(uri.getHost()) && uri.getPort() == 18443
                    && uri.getPath() != null && uri.getPath().startsWith("/CloudPayment/");
        }

        @Override
        public Map<String, List<String>> get(URI uri, Map<String, List<String>> headers) throws IOException {
            return delegate == null || isCloudPayment(uri) ? Collections.emptyMap() : delegate.get(uri, headers);
        }

        @Override
        public void put(URI uri, Map<String, List<String>> headers) throws IOException {
            if (delegate != null && !isCloudPayment(uri)) delegate.put(uri, headers);
        }
    }

    private void ensureAirconHttpIsolated() {
        synchronized (AirconCookieHandler.class) {
            CookieHandler existing = CookieHandler.getDefault();
            if (!(existing instanceof AirconCookieHandler)) {
                CookieHandler.setDefault(new AirconCookieHandler(existing));
            }
        }
    }

    @PluginMethod
    public void isolateAirconHttp(PluginCall call) {
        ensureAirconHttpIsolated();
        call.resolve();
    }

    /**
     * 专供 17wanxiao 云缴费使用的隔离 HTTP GET：
     * 直接走 HttpURLConnection（禁用自动重定向与系统 CookieJar），原样透传请求头并按列表返回全部 Set-Cookie。
     */
    @PluginMethod
    public void airconHttp(PluginCall call) {
        String urlStr = call.getString("url", "");
        JSObject headersObj = call.getObject("headers", new JSObject());
        if (!isCloudPaymentUrl(urlStr)) {
            call.reject("Unsupported CloudPayment url");
            return;
        }
        ensureAirconHttpIsolated();
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL target = new URL(urlStr);
                conn = (HttpURLConnection) target.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(12_000);
                conn.setReadTimeout(12_000);
                conn.setUseCaches(false);
                if (headersObj != null) {
                    Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        String value = headersObj.optString(key, "");
                        if (key != null && !key.isEmpty() && value != null && !value.isEmpty()) {
                            conn.setRequestProperty(key, value);
                        }
                    }
                }
                int status = conn.getResponseCode();
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String body = "";
                if (stream != null) {
                    try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[4096];
                        int n;
                        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        body = out.toString(StandardCharsets.UTF_8.name());
                    }
                }
                String location = "";
                JSArray setCookies = new JSArray();
                Map<String, List<String>> respHeaders = conn.getHeaderFields();
                if (respHeaders != null) {
                    for (Map.Entry<String, List<String>> entry : respHeaders.entrySet()) {
                        String k = entry.getKey();
                        List<String> vals = entry.getValue();
                        if (k == null || vals == null) continue;
                        if ("set-cookie".equalsIgnoreCase(k)) {
                            for (String v : vals) {
                                if (v != null && !v.isEmpty()) setCookies.put(v);
                            }
                        } else if ("location".equalsIgnoreCase(k) && !vals.isEmpty()) {
                            location = vals.get(0);
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("data", body);
                ret.put("location", location);
                ret.put("setCookies", setCookies);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("airconHttp failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    /** 清理默认 CookieManager 中 h5cloud.17wanxiao.com 域的 Cookie */
    private void clearAirconDomainCookies(CookieManager jar, String cookieUrl) {
        String[] urls = new String[]{cookieUrl, "https://h5cloud.17wanxiao.com:18443/CloudPayment/", "https://h5cloud.17wanxiao.com:18443/"};
        Set<String> names = new LinkedHashSet<>();
        for (String u : urls) {
            String raw = jar.getCookie(u);
            if (raw == null || raw.isEmpty()) continue;
            for (String pair : raw.split(";")) {
                int eq = pair.indexOf('=');
                if (eq <= 0) continue;
                String name = pair.substring(0, eq).trim();
                if (!name.isEmpty()) names.add(name);
            }
        }
        String[] paths = new String[]{"/CloudPayment", "/CloudPayment/", "/"};
        for (String name : names) {
            for (String p : paths) {
                String expired = name + "=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=" + p;
                jar.setCookie("https://h5cloud.17wanxiao.com:18443/", expired);
                jar.setCookie("https://h5cloud.17wanxiao.com:18443/", expired + "; Domain=h5cloud.17wanxiao.com");
            }
        }
        jar.flush();
    }

    /** 恢复默认 CookieManager 中备份的 h5cloud.17wanxiao.com 域 Cookie */
    private void restoreAirconDomainCookies(CookieManager jar, String cookieUrl, String backup) {
        clearAirconDomainCookies(jar, cookieUrl);
        if (backup != null && !backup.isEmpty()) {
            for (String pair : backup.split(";")) {
                String trimmed = pair.trim();
                if (!trimmed.isEmpty() && trimmed.contains("=")) {
                    jar.setCookie(cookieUrl, trimmed + "; Path=/CloudPayment");
                }
            }
        }
        jar.flush();
    }

    @PluginMethod
    @SuppressLint("SetJavaScriptEnabled")
    public void bootstrapAircon(PluginCall call) {
        String project = call.getString("project", "");
        String cookieUrl = call.getString("cookieUrl", "");
        String userAgent = call.getString("userAgent", "");
        if (!isCloudPaymentUrl(project) || !isCloudPaymentUrl(cookieUrl)
                || !"/CloudPayment/bill/selectPayProject.do".equals(Uri.parse(project).getPath())
                || !"/CloudPayment/user/checkRoomCount.do".equals(Uri.parse(cookieUrl).getPath())) {
            call.reject("Unsupported CloudPayment bootstrap");
            return;
        }

        main.post(() -> {
            final boolean multiProfile = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
            WebView view = new WebView(getContext());
            try {
                final CookieManager jar;
                final String backupCookies;
                if (multiProfile) {
                    String profile = "haust-cloudpayment-anonymous";
                    WebViewCompat.setProfile(view, profile);
                    jar = ProfileStore.getInstance().getOrCreateProfile(profile).getCookieManager();
                    backupCookies = null;
                } else {
                    jar = CookieManager.getInstance();
                    jar.setAcceptCookie(true);
                    jar.setAcceptThirdPartyCookies(view, true);
                    backupCookies = jar.getCookie(cookieUrl);
                }
                AtomicBoolean finished = new AtomicBoolean();
                AtomicInteger httpStatus = new AtomicInteger(0);
                java.util.function.BiConsumer<String, String> finish = (cookies, err) -> {
                    if (!finished.compareAndSet(false, true)) return;
                    view.stopLoading();
                    view.setWebViewClient(null);
                    if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                    view.removeAllViews();
                    view.destroy();
                    if (multiProfile) {
                        jar.removeAllCookies(null);
                    } else {
                        restoreAirconDomainCookies(jar, cookieUrl, backupCookies);
                    }
                    JSObject ret = new JSObject();
                    ret.put("cookies", cookies == null ? "" : cookies);
                    ret.put("mode", multiProfile ? "multi-profile" : "default-cookie-backup");
                    if (httpStatus.get() > 0) ret.put("httpStatus", httpStatus.get());
                    if (err != null && !err.isEmpty()) ret.put("error", err);
                    call.resolve(ret);
                };
                view.getSettings().setJavaScriptEnabled(true);
                view.getSettings().setDomStorageEnabled(true);
                view.getSettings().setAllowFileAccess(false);
                view.getSettings().setAllowContentAccess(false);
                view.getSettings().setSaveFormData(false);
                view.getSettings().setUserAgentString(userAgent);
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView wv, WebResourceRequest request) {
                        return request.isForMainFrame() && !isCloudPaymentUrl(request.getUrl().toString());
                    }

                    @Override
                    public void onReceivedHttpError(WebView wv, WebResourceRequest request, WebResourceResponse error) {
                        if (request.isForMainFrame()) {
                            int code = error != null ? error.getStatusCode() : 0;
                            httpStatus.set(code);
                            main.post(() -> finish.accept("", "HTTP " + code));
                        }
                    }

                    @Override
                    public void onReceivedError(WebView wv, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            String desc = error != null && error.getDescription() != null
                                    ? error.getDescription().toString() : "network-error";
                            main.post(() -> finish.accept("", desc));
                        }
                    }

                    @Override
                    public void onPageFinished(WebView wv, String url) {
                        main.postDelayed(() -> {
                            if (finished.get()) return;
                            String current = wv.getUrl();
                            if (url.equals(current) && isCloudPaymentUrl(current)) {
                                finish.accept(jar.getCookie(cookieUrl), "");
                            }
                        }, 800);
                    }
                });
                view.setVisibility(View.INVISIBLE);
                getActivity().addContentView(view, new FrameLayout.LayoutParams(1, 1));
                main.postDelayed(() -> finish.accept("", "timeout"), 12_000);
                if (multiProfile) {
                    jar.removeAllCookies(removed -> {
                        if (!finished.get()) view.loadUrl(project);
                    });
                } else {
                    clearAirconDomainCookies(jar, cookieUrl);
                    if (!finished.get()) view.loadUrl(project);
                }
            } catch (RuntimeException exception) {
                view.stopLoading();
                if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                JSObject ret = new JSObject();
                ret.put("cookies", "");
                ret.put("error", String.valueOf(exception.getMessage()));
                call.resolve(ret);
            }
        });
    }

    /**
     * 空调电费（17wanxiao）隔离 WebView 同源执行兜底：
     * 使用真实 Chromium TLS 栈加载 selectPayProject.do，并在同源上下文顺序执行
     * checkRoomCount.do 与 getRoom.do / getRoomState.do，绕过非浏览器 TLS 握手重置。
     */
    @PluginMethod
    @SuppressLint("SetJavaScriptEnabled")
    public void airconWebViewRequest(PluginCall call) {
        String project = call.getString("project", "");
        String activateUrl = call.getString("activateUrl", "");
        String targetUrl = call.getString("targetUrl", "");
        String userAgent = call.getString("userAgent", "");
        if (!isCloudPaymentUrl(project) || !isCloudPaymentUrl(activateUrl) || !isCloudPaymentUrl(targetUrl)) {
            call.reject("Unsupported CloudPayment webview request");
            return;
        }
        String targetPath = Uri.parse(targetUrl).getPath();
        if (!"/CloudPayment/user/getRoom.do".equals(targetPath)
                && !"/CloudPayment/user/getRoomState.do".equals(targetPath)) {
            call.reject("Unsupported CloudPayment target path");
            return;
        }

        main.post(() -> {
            final boolean multiProfile = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
            WebView view = new WebView(getContext());
            try {
                final CookieManager jar;
                final String backupCookies;
                if (multiProfile) {
                    String profile = "haust-cloudpayment-anonymous";
                    WebViewCompat.setProfile(view, profile);
                    jar = ProfileStore.getInstance().getOrCreateProfile(profile).getCookieManager();
                    backupCookies = null;
                } else {
                    jar = CookieManager.getInstance();
                    jar.setAcceptCookie(true);
                    jar.setAcceptThirdPartyCookies(view, true);
                    backupCookies = jar.getCookie(activateUrl);
                }
                AtomicBoolean finished = new AtomicBoolean();
                AtomicBoolean injected = new AtomicBoolean();
                java.util.function.BiConsumer<Integer, String> finish = (statusCode, payload) -> {
                    if (!finished.compareAndSet(false, true)) return;
                    view.stopLoading();
                    view.setWebViewClient(null);
                    if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                    view.removeAllViews();
                    view.destroy();
                    if (multiProfile) {
                        jar.removeAllCookies(null);
                    } else {
                        restoreAirconDomainCookies(jar, activateUrl, backupCookies);
                    }
                    JSObject ret = new JSObject();
                    ret.put("status", statusCode);
                    ret.put("data", payload == null ? "" : payload);
                    ret.put("mode", multiProfile ? "webview-multi-profile" : "webview-default-backup");
                    call.resolve(ret);
                };

                final String execJs = "(() => {"
                        + "window.__haustAirconResp = null;"
                        + "const req = (u, cb) => {"
                        + "  const x = new XMLHttpRequest();"
                        + "  x.open('GET', u, true);"
                        + "  x.setRequestHeader('X-Requested-With', 'XMLHttpRequest');"
                        + "  x.onreadystatechange = () => {"
                        + "    if (x.readyState === 4) cb(x.status || 0, x.responseText || '');"
                        + "  };"
                        + "  x.onerror = () => cb(0, 'xhr-network-error');"
                        + "  x.send(null);"
                        + "};"
                        + "req(" + org.json.JSONObject.quote(activateUrl) + ", (s1, d1) => {"
                        + "  if (s1 < 200 || s1 >= 300) {"
                        + "    window.__haustAirconResp = JSON.stringify({ status: s1 || 503, data: d1 || 'checkRoomCount failed' });"
                        + "    return;"
                        + "  }"
                        + "  req(" + org.json.JSONObject.quote(targetUrl) + ", (s2, d2) => {"
                        + "    window.__haustAirconResp = JSON.stringify({ status: s2 || 503, data: d2 || '' });"
                        + "  });"
                        + "});"
                        + "return 'ok';"
                        + "})()";

                final Runnable poller = new Runnable() {
                    @Override
                    public void run() {
                        if (finished.get()) return;
                        view.evaluateJavascript("window.__haustAirconResp || ''", val -> {
                            if (finished.get()) return;
                            Object raw = unquote(val);
                            String str = raw == null ? "" : String.valueOf(raw);
                            if (!str.isEmpty()) {
                                try {
                                    org.json.JSONObject obj = new org.json.JSONObject(str);
                                    finish.accept(obj.optInt("status", 503), obj.optString("data", ""));
                                } catch (Exception e) {
                                    finish.accept(503, str);
                                }
                            } else {
                                main.postDelayed(this, 250);
                            }
                        });
                    }
                };

                view.getSettings().setJavaScriptEnabled(true);
                view.getSettings().setDomStorageEnabled(true);
                view.getSettings().setAllowFileAccess(false);
                view.getSettings().setAllowContentAccess(false);
                view.getSettings().setSaveFormData(false);
                view.getSettings().setUserAgentString(userAgent);
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView wv, WebResourceRequest request) {
                        return request.isForMainFrame() && !isCloudPaymentUrl(request.getUrl().toString());
                    }

                    @Override
                    public void onReceivedHttpError(WebView wv, WebResourceRequest request, WebResourceResponse error) {
                        if (request.isForMainFrame()) {
                            int code = error != null ? error.getStatusCode() : 503;
                            main.post(() -> finish.accept(code, "{\"msg\":\"云缴费 WebView 入口返回 HTTP " + code + "\"}"));
                        }
                    }

                    @Override
                    public void onReceivedError(WebView wv, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            String desc = error != null && error.getDescription() != null
                                    ? error.getDescription().toString() : "network-error";
                            main.post(() -> finish.accept(503, "{\"msg\":\"云缴费 WebView 连接失败（" + desc + "）\"}"));
                        }
                    }

                    @Override
                    public void onPageFinished(WebView wv, String url) {
                        if (!isCloudPaymentUrl(url)) return;
                        if (!injected.compareAndSet(false, true)) return;
                        main.postDelayed(() -> {
                            if (finished.get()) return;
                            wv.evaluateJavascript(execJs, v -> main.postDelayed(poller, 250));
                        }, 600);
                    }
                });
                view.setVisibility(View.INVISIBLE);
                getActivity().addContentView(view, new FrameLayout.LayoutParams(1, 1));
                main.postDelayed(() -> finish.accept(504, "{\"msg\":\"云缴费 WebView 查询超时\"}"), 15_000);
                if (multiProfile) {
                    jar.removeAllCookies(removed -> {
                        if (!finished.get()) view.loadUrl(project);
                    });
                } else {
                    clearAirconDomainCookies(jar, activateUrl);
                    if (!finished.get()) view.loadUrl(project);
                }
            } catch (RuntimeException exception) {
                view.stopLoading();
                if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                JSObject ret = new JSObject();
                ret.put("status", 503);
                ret.put("data", "{\"msg\":\"云缴费 WebView 异常：" + String.valueOf(exception.getMessage()) + "\"}");
                call.resolve(ret);
            }
        });
    }

    /**
     * 使用 cas.haust.edu.cn 公开 RSA 公钥 (/cas/jwt/publicKey) 加密密码（__RSA__ + Base64），
     * 调用标准树维 /token/password/passwordLogin 换取 30 天有效的 idToken。
     */
    @PluginMethod
    public void casTokenLogin(PluginCall call) {
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        String deviceId = call.getString("deviceId", "");
        if (username.isEmpty() || password.isEmpty() || deviceId.isEmpty()) {
            call.reject("username, password and deviceId are required");
            return;
        }
        new Thread(() -> {
            HttpURLConnection keyConn = null;
            HttpURLConnection loginConn = null;
            try {
                // 1. 拉取公开 RSA 公钥
                keyConn = (HttpURLConnection) new URL("https://cas.haust.edu.cn/cas/jwt/publicKey").openConnection();
                keyConn.setRequestMethod("GET");
                keyConn.setConnectTimeout(10_000);
                keyConn.setReadTimeout(10_000);
                int keyStatus = keyConn.getResponseCode();
                if (keyStatus < 200 || keyStatus >= 300) {
                    call.reject("publicKey HTTP " + keyStatus);
                    return;
                }
                String pem;
                try (InputStream in = keyConn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[2048];
                    int n;
                    while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                    pem = out.toString(StandardCharsets.UTF_8.name());
                }
                String base64Key = pem
                        .replace("-----BEGIN PUBLIC KEY-----", "")
                        .replace("-----END PUBLIC KEY-----", "")
                        .replaceAll("\\s+", "");
                byte[] keyBytes = android.util.Base64.decode(base64Key, android.util.Base64.DEFAULT);
                PublicKey pubKey = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(keyBytes));
                Cipher cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding");
                cipher.init(Cipher.ENCRYPT_MODE, pubKey);
                byte[] encrypted = cipher.doFinal(password.getBytes(StandardCharsets.UTF_8));
                String encodedPassword = "__RSA__" + android.util.Base64.encodeToString(encrypted, android.util.Base64.NO_WRAP);

                // 2. 提交标准表单换取 idToken
                String form = "username=" + URLEncoder.encode(username, "UTF-8")
                        + "&password=" + URLEncoder.encode(encodedPassword, "UTF-8")
                        + "&appId=" + URLEncoder.encode("com.lantu.MobileCampus.haust", "UTF-8")
                        + "&geo="
                        + "&deviceId=" + URLEncoder.encode(deviceId, "UTF-8")
                        + "&osType=android"
                        + "&clientId=";
                byte[] payload = form.getBytes(StandardCharsets.UTF_8);

                loginConn = (HttpURLConnection) new URL("https://cas.haust.edu.cn/token/password/passwordLogin").openConnection();
                loginConn.setRequestMethod("POST");
                loginConn.setDoOutput(true);
                loginConn.setInstanceFollowRedirects(false);
                loginConn.setConnectTimeout(12_000);
                loginConn.setReadTimeout(12_000);
                loginConn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
                loginConn.setRequestProperty("Accept", "application/json");
                try (OutputStream os = loginConn.getOutputStream()) {
                    os.write(payload);
                    os.flush();
                }
                int status = loginConn.getResponseCode();
                InputStream respStream = status >= 400 ? loginConn.getErrorStream() : loginConn.getInputStream();
                String body = "";
                if (respStream != null) {
                    try (InputStream in = respStream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[4096];
                        int n;
                        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        body = out.toString(StandardCharsets.UTF_8.name());
                    }
                }
                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("data", body);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("casTokenLogin failed: " + e.getMessage());
            } finally {
                if (keyConn != null) keyConn.disconnect();
                if (loginConn != null) loginConn.disconnect();
            }
        }).start();
    }

    /**
     * 使用 cas.haust.edu.cn 签发的 idToken，在隔离 WebView 中完成
     * hub.17wanxiao.com → open.17wanxiao.com → h5cloud.17wanxiao.com:18443/CloudPayment/user/pay.do
     * 认证链，并提取已认证的 SESSION Cookie（支持可选直接同源执行目标查询）。
     */
    /** 纯 HTTP 尝试沿 17wanxiao 302 重定向链换取 CloudPayment SESSION Cookie，失败时无缝回退 WebView */
    private String tryAirconHttpAuthBootstrap(String startUrl, String userAgent) {
        ensureAirconHttpIsolated();
        Map<String, Map<String, String>> hostCookies = new java.util.HashMap<>();
        String current = startUrl;
        for (int hop = 0; hop < 8; hop++) {
            if (!isWanxiaoAuthAllowedUrl(current)) return "";
            HttpURLConnection conn = null;
            try {
                URL url = new URL(current);
                String host = url.getHost() == null ? "" : url.getHost().toLowerCase(Locale.ROOT);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(7_000);
                conn.setReadTimeout(7_000);
                conn.setUseCaches(false);
                if (userAgent != null && !userAgent.isEmpty()) {
                    conn.setRequestProperty("User-Agent", userAgent);
                }
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                conn.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
                Map<String, String> jar = hostCookies.get(host);
                if (jar != null && !jar.isEmpty()) {
                    StringBuilder sb = new StringBuilder();
                    for (Map.Entry<String, String> e : jar.entrySet()) {
                        if (sb.length() > 0) sb.append("; ");
                        sb.append(e.getKey()).append('=').append(e.getValue());
                    }
                    conn.setRequestProperty("Cookie", sb.toString());
                }
                int status = conn.getResponseCode();
                Map<String, List<String>> respHeaders = conn.getHeaderFields();
                String location = "";
                if (respHeaders != null) {
                    for (Map.Entry<String, List<String>> entry : respHeaders.entrySet()) {
                        String k = entry.getKey();
                        List<String> vals = entry.getValue();
                        if (k == null || vals == null) continue;
                        if ("set-cookie".equalsIgnoreCase(k)) {
                            Map<String, String> hostJar = hostCookies.computeIfAbsent(host, h -> new java.util.LinkedHashMap<>());
                            for (String sc : vals) {
                                if (sc == null || sc.isEmpty()) continue;
                                String first = sc.split(";", 2)[0];
                                int eq = first.indexOf('=');
                                if (eq > 0) {
                                    String name = first.substring(0, eq).trim();
                                    String val = first.substring(eq + 1).trim();
                                    if (!name.isEmpty()) {
                                        if (val.isEmpty()) hostJar.remove(name);
                                        else hostJar.put(name, val);
                                    }
                                }
                            }
                        } else if ("location".equalsIgnoreCase(k) && !vals.isEmpty()) {
                            location = vals.get(0);
                        }
                    }
                }
                if (isCloudPaymentUrl(current)) {
                    Map<String, String> cpJar = hostCookies.get("h5cloud.17wanxiao.com");
                    if (cpJar != null && (cpJar.containsKey("SESSION") || cpJar.containsKey("JSESSIONID"))) {
                        StringBuilder sb = new StringBuilder();
                        for (Map.Entry<String, String> e : cpJar.entrySet()) {
                            if (sb.length() > 0) sb.append("; ");
                            sb.append(e.getKey()).append('=').append(e.getValue());
                        }
                        return sb.toString();
                    }
                }
                if (status >= 300 && status < 400 && location != null && !location.isEmpty()) {
                    URL resolved = new URL(url, location);
                    current = resolved.toString();
                    continue;
                }
                break;
            } catch (Exception ignored) {
                return "";
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        Map<String, String> cpJar = hostCookies.get("h5cloud.17wanxiao.com");
        if (cpJar != null && (cpJar.containsKey("SESSION") || cpJar.containsKey("JSESSIONID"))) {
            StringBuilder sb = new StringBuilder();
            for (Map.Entry<String, String> e : cpJar.entrySet()) {
                if (sb.length() > 0) sb.append("; ");
                sb.append(e.getKey()).append('=').append(e.getValue());
            }
            return sb.toString();
        }
        return "";
    }

    @PluginMethod
    @SuppressLint("SetJavaScriptEnabled")
    public void airconAuthBootstrap(PluginCall call) {
        String idToken = call.getString("idToken", "");
        String userAgent = call.getString("userAgent", "");
        String cookieUrl = call.getString("cookieUrl", "https://h5cloud.17wanxiao.com:18443/CloudPayment/user/checkRoomCount.do?schoolCode=1007");
        if (idToken == null || idToken.isEmpty() || !isCloudPaymentUrl(cookieUrl)) {
            call.reject("idToken and valid cookieUrl are required");
            return;
        }
        final String startUrl = "https://hub.17wanxiao.com/bsacs/light.action?flag=supwisdomapp_hnkjdxjf&ecardFunc=index&token="
                + Uri.encode(idToken);

        new Thread(() -> {
            String httpCookies = tryAirconHttpAuthBootstrap(startUrl, userAgent);
            if (httpCookies != null && !httpCookies.isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("cookies", httpCookies);
                ret.put("mode", "auth-http-fast");
                call.resolve(ret);
                return;
            }
            airconAuthBootstrapWebView(call, startUrl, userAgent, cookieUrl);
        }).start();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void airconAuthBootstrapWebView(PluginCall call, String startUrl, String userAgent, String cookieUrl) {
        main.post(() -> {
            final boolean multiProfile = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
            WebView view = new WebView(getContext());
            try {
                final CookieManager jar;
                final String backupCookies;
                if (multiProfile) {
                    String profile = "haust-cloudpayment-anonymous";
                    WebViewCompat.setProfile(view, profile);
                    jar = ProfileStore.getInstance().getOrCreateProfile(profile).getCookieManager();
                    backupCookies = null;
                } else {
                    jar = CookieManager.getInstance();
                    jar.setAcceptCookie(true);
                    jar.setAcceptThirdPartyCookies(view, true);
                    backupCookies = jar.getCookie(cookieUrl);
                }
                AtomicBoolean finished = new AtomicBoolean();
                java.util.function.BiConsumer<String, String> finish = (cookies, err) -> {
                    if (!finished.compareAndSet(false, true)) return;
                    view.stopLoading();
                    view.setWebViewClient(null);
                    if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                    view.removeAllViews();
                    view.destroy();
                    if (multiProfile) {
                        jar.removeAllCookies(null);
                    } else {
                        restoreAirconDomainCookies(jar, cookieUrl, backupCookies);
                    }
                    JSObject ret = new JSObject();
                    ret.put("cookies", cookies == null ? "" : cookies);
                    ret.put("mode", multiProfile ? "auth-multi-profile" : "auth-default-backup");
                    if (err != null && !err.isEmpty()) ret.put("error", err);
                    call.resolve(ret);
                };

                view.getSettings().setJavaScriptEnabled(true);
                view.getSettings().setDomStorageEnabled(true);
                view.getSettings().setAllowFileAccess(false);
                view.getSettings().setAllowContentAccess(false);
                view.getSettings().setSaveFormData(false);
                view.getSettings().setLoadsImagesAutomatically(false);
                view.getSettings().setBlockNetworkImage(true);
                if (userAgent != null && !userAgent.isEmpty()) {
                    view.getSettings().setUserAgentString(userAgent);
                }
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView wv, WebResourceRequest request) {
                        if (request == null || !request.isForMainFrame()) return false;
                        return !isWanxiaoAuthAllowedUrl(request.getUrl().toString());
                    }

                    @Override
                    public void onReceivedError(WebView wv, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame()) {
                            String desc = error != null && error.getDescription() != null
                                    ? error.getDescription().toString() : "network-error";
                            main.post(() -> finish.accept("", desc));
                        }
                    }

                    @Override
                    public void onPageFinished(WebView wv, String url) {
                        if (!isCloudPaymentUrl(url)) return;
                        String immediate = jar.getCookie(cookieUrl);
                        if (immediate != null && (immediate.contains("SESSION=") || immediate.contains("JSESSIONID="))) {
                            finish.accept(immediate, "");
                            return;
                        }
                        main.postDelayed(() -> {
                            if (finished.get()) return;
                            String current = wv.getUrl();
                            if (isCloudPaymentUrl(current)) {
                                String c = jar.getCookie(cookieUrl);
                                if (c != null && (c.contains("SESSION=") || c.contains("JSESSIONID="))) {
                                    finish.accept(c, "");
                                }
                            }
                        }, 250);
                    }
                });
                view.setVisibility(View.INVISIBLE);
                getActivity().addContentView(view, new FrameLayout.LayoutParams(1, 1));
                main.postDelayed(() -> finish.accept("", "auth-bootstrap-timeout"), 18_000);
                if (multiProfile) {
                    jar.removeAllCookies(removed -> {
                        if (!finished.get()) view.loadUrl(startUrl);
                    });
                } else {
                    clearAirconDomainCookies(jar, cookieUrl);
                    if (!finished.get()) view.loadUrl(startUrl);
                }
            } catch (RuntimeException exception) {
                view.stopLoading();
                if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                JSObject ret = new JSObject();
                ret.put("cookies", "");
                ret.put("error", String.valueOf(exception.getMessage()));
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void load(PluginCall call) {
        String url = call.getString("url");
        int timeout = call.getInt("timeoutMs", 45000);
        String referer = call.getString("referer", "");
        String idToken = call.getString("idToken", "");
        if (url == null || url.isEmpty()) {
            call.reject("url required");
            return;
        }
        if (idToken != null && !idToken.isEmpty()) {
            Uri parsed = Uri.parse(url);
            int port = parsed.getPort();
            String path = parsed.getPath();
            boolean validCasLogin = "https".equalsIgnoreCase(parsed.getScheme())
                    && "cas.haust.edu.cn".equalsIgnoreCase(parsed.getHost())
                    && (port == -1 || port == 443)
                    && ("/cas/login".equals(path) || "/cas/login/".equals(path));
            if (!validCasLogin) {
                call.reject("idToken only allowed for https://cas.haust.edu.cn/cas/login");
                return;
            }
            // 在非重定向 HttpURLConnection 中携带 X-Id-Token 换取一次性 ticket，严禁把 X-Id-Token 暴露给 WebView 重定向链
            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(Math.min(12000, Math.max(5000, timeout)));
                    conn.setReadTimeout(Math.min(12000, Math.max(5000, timeout)));
                    conn.setRequestProperty("User-Agent", UA);
                    conn.setRequestProperty("X-Id-Token", idToken);
                    String casCookies = CookieManager.getInstance().getCookie("https://cas.haust.edu.cn/cas/login");
                    if (casCookies != null && !casCookies.isEmpty()) {
                        conn.setRequestProperty("Cookie", casCookies);
                    }
                    int code = conn.getResponseCode();
                    CookieManager cm = CookieManager.getInstance();
                    java.util.List<String> setCookies = conn.getHeaderFields().get("Set-Cookie");
                    if (setCookies == null) setCookies = conn.getHeaderFields().get("set-cookie");
                    if (setCookies != null) {
                        for (String sc : setCookies) {
                            if (sc != null && !sc.isEmpty()) cm.setCookie("https://cas.haust.edu.cn/", sc);
                        }
                        cm.flush();
                    }
                    String location = conn.getHeaderField("Location");
                    if (code >= 300 && code < 400 && location != null && !location.isEmpty()) {
                        Uri locUri = Uri.parse(location);
                        String locHost = locUri.getHost() != null ? locUri.getHost().toLowerCase() : "";
                        int locPort = locUri.getPort();
                        if ("https".equalsIgnoreCase(locUri.getScheme())
                                && (locPort == -1 || locPort == 443)
                                && (locHost.equals("haust.edu.cn") || locHost.endsWith(".haust.edu.cn"))) {
                            loadInHiddenWebView(location, timeout, "", call);
                            return;
                        }
                    }
                    JSObject ret = new JSObject();
                    ret.put("url", location != null ? location : url);
                    ret.put("authRequired", true);
                    call.resolve(ret);
                } catch (Exception e) {
                    JSObject ret = new JSObject();
                    ret.put("url", "load-error:-1:" + e.getMessage());
                    ret.put("error", e.getMessage());
                    call.resolve(ret);
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }).start();
            return;
        }
        loadInHiddenWebView(url, timeout, referer, call);
    }

    private boolean isAuthTransitionUrl(String url) {
        if (url == null || url.isEmpty()) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        return lower.contains("/cas/")
                || lower.contains("vpn.haust.edu.cn")
                || lower.contains("loginext")
                || lower.contains("caslogin")
                || lower.contains("auth.htm")
                || lower.contains("passport");
    }

    private void loadInHiddenWebView(String url, int timeout, String referer, PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                WebView wv = ensureHidden();
                final boolean[] done = {false};
                final Runnable[] pendingSettle = {null};
                wv.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageStarted(WebView view, String u, android.graphics.Bitmap favicon) {
                        if (pendingSettle[0] != null) {
                            main.removeCallbacks(pendingSettle[0]);
                            pendingSettle[0] = null;
                        }
                        if (u != null && !u.isEmpty()) {
                            hiddenUrl = u;
                        }
                    }

                    @Override
                    public void onPageFinished(WebView view, String u) {
                        if (u != null && !u.isEmpty()) {
                            hiddenUrl = u;
                        }
                        // 普通目标页快速稳定（180ms×2），仅在 CAS/WebVPN 跳转中间页保留较长稳定窗口
                        int settleDelay = isAuthTransitionUrl(u) ? 450 : 180;
                        settle(view, done, pendingSettle, call, settleDelay);
                        flushCookies();
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                        if (request == null || !request.isForMainFrame()) return;
                        if (done[0]) return;
                        done[0] = true;
                        if (pendingSettle[0] != null) {
                            main.removeCallbacks(pendingSettle[0]);
                            pendingSettle[0] = null;
                        }
                        int code = error != null ? error.getErrorCode() : -1;
                        String desc = error != null && error.getDescription() != null
                                ? error.getDescription().toString() : "unknown";
                        String errUrl = "load-error:" + code + ":" + desc;
                        hiddenUrl = errUrl;
                        JSObject ret = new JSObject();
                        ret.put("url", errUrl);
                        ret.put("error", desc);
                        ret.put("errorCode", code);
                        call.resolve(ret);
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                        // 常规 http/https 返回 false 保留 Referer 与 POST 上下文；仅拦截非 http/https 协议
                        return !isHttpOrHttps(req);
                    }
                });
                main.postDelayed(() -> {
                    if (done[0]) return;
                    done[0] = true;
                    if (pendingSettle[0] != null) {
                        main.removeCallbacks(pendingSettle[0]);
                        pendingSettle[0] = null;
                    }
                    JSObject ret = new JSObject();
                    ret.put("url", hiddenUrl.isEmpty() ? url : hiddenUrl);
                    ret.put("timeout", true);
                    call.resolve(ret);
                }, Math.max(5000, timeout));
                hiddenUrl = url;
                if (referer != null && !referer.isEmpty()) {
                    java.util.Map<String, String> extraHeaders = new java.util.HashMap<>();
                    extraHeaders.put("Referer", referer);
                    wv.loadUrl(url, extraHeaders);
                } else {
                    wv.loadUrl(url);
                }
            } catch (Exception e) {
                call.reject("load failed: " + e.getMessage());
            }
        });
    }

    /** 轮询等待 URL 稳定（重定向链结束后）再 resolve */
    private void settle(WebView view, final boolean[] done, final Runnable[] pendingSettle, PluginCall call, int delay) {
        if (pendingSettle[0] != null) {
            main.removeCallbacks(pendingSettle[0]);
            pendingSettle[0] = null;
        }
        Runnable firstCheck = () -> {
            if (done[0]) return;
            String a = view.getUrl();
            Runnable secondCheck = () -> {
                if (done[0]) return;
                String b = view.getUrl();
                if (a != null && a.equals(b)) {
                    done[0] = true;
                    pendingSettle[0] = null;
                    hiddenUrl = b;
                    flushCookies();
                    JSObject ret = new JSObject();
                    ret.put("url", b == null ? "" : b);
                    call.resolve(ret);
                } else {
                    settle(view, done, pendingSettle, call, isAuthTransitionUrl(b) ? 450 : 220);
                }
            };
            pendingSettle[0] = secondCheck;
            main.postDelayed(secondCheck, delay);
        };
        pendingSettle[0] = firstCheck;
        main.postDelayed(firstCheck, delay);
    }

    @PluginMethod
    public void eval(PluginCall call) {
        String js = call.getString("js");
        if (js == null) js = "true";
        final String code = js;
        getActivity().runOnUiThread(() -> {
            try {
                WebView wv = ensureHidden();
                wv.evaluateJavascript(code, value -> {
                    JSObject ret = new JSObject();
                    ret.put("value", unquote(value));
                    call.resolve(ret);
                });
            } catch (Exception e) {
                call.reject("eval failed: " + e.getMessage());
            }
        });
    }

    /**
     * 状态栏配色：跟着 App 的浅色/深色走。
     * Android 15（targetSdk 35+）强制 edge-to-edge，状态栏本身就是透明的，
     * 露出来的是「窗口背景」——所以除了 setStatusBarColor，还要把 decor 的底色一起刷，
     * 否则顶部会留一条跟主题不搭的黑边。图标黑白由 AppearanceLight* 控制。
     */
    @PluginMethod
    public void statusBar(PluginCall call) {
        String color = call.getString("color", "#F5F7FB");
        boolean dark = call.getBoolean("dark", false);
        getActivity().runOnUiThread(() -> {
            try {
                android.view.Window w = getActivity().getWindow();
                int c = Color.parseColor(color);
                try {
                    w.setStatusBarColor(c);
                } catch (Exception ignored) {
                }
                w.getDecorView().setBackgroundColor(c);
                androidx.core.view.WindowInsetsControllerCompat ic =
                        androidx.core.view.WindowCompat.getInsetsController(w, w.getDecorView());
                ic.setAppearanceLightStatusBars(!dark);
                ic.setAppearanceLightNavigationBars(!dark);
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setThemeMode(PluginCall call) {
        String mode = call.getString("mode", "");
        if (!"light".equals(mode) && !"dark".equals(mode) && !"system".equals(mode)) {
            call.reject("mode must be light, dark, or system");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getContext().getSharedPreferences(MainActivity.THEME_PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putString(MainActivity.KEY_THEME_MODE, mode).apply();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                UiModeManager manager = getContext().getSystemService(UiModeManager.class);
                if (manager != null) {
                    int applicationMode = "dark".equals(mode) ? UiModeManager.MODE_NIGHT_YES
                            : "light".equals(mode) ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_AUTO;
                    manager.setApplicationNightMode(applicationMode);
                }
            }
            AppCompatDelegate.setDefaultNightMode(MainActivity.nightModeFor(mode));
            call.resolve();
        });
    }

    @PluginMethod
    public void notifyFirstPaint(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).markFirstPaintReady();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void currentUrl(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("url", overlay != null ? overlayUrl : hiddenUrl);
        ret.put("overlayUrl", overlayUrl);
        ret.put("hiddenUrl", hiddenUrl);
        call.resolve(ret);
    }

    @PluginMethod
    public void cookies(PluginCall call) {
        String url = call.getString("url", "https://haust.edu.cn/");
        String c = CookieManager.getInstance().getCookie(url);
        JSObject ret = new JSObject();
        ret.put("cookies", c == null ? "" : c);
        call.resolve(ret);
    }

    /** 清理 WebView 磁盘缓存与残留更新包（不触碰 Cookie 与登录凭据） */
    @PluginMethod
    public void clearWebCache(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().clearCache(true);
                }
                if (hidden != null) {
                    hidden.clearCache(true);
                }
                java.io.File updatesDir = new java.io.File(getContext().getCacheDir(), "updates");
                java.io.File[] files = updatesDir.listFiles();
                if (files != null) {
                    for (java.io.File f : files) {
                        if (f.isFile()) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                call.resolve(ret);
            }
        });
    }

    private static final String[] ALLOWED_EXTERNAL_SCHEMES = new String[] {
            "http://", "https://", "androidamap://", "baidumap://", "geo:",
            "taobao://", "tbopen://", "pinduoduo://", "openjd://", "openapp.jdmobile://",
            "snssdk1128://", "snssdk2329://", "kwai://", "ksnebula://", "dewuapp://"
    };

    private static final String ALIPAY_SCAN_URL = "alipays://platformapi/startapp?appId=10000007";
    private static final String ALIPAY_UJING_URL = "alipays://platformapi/startapp?appId=2021002174638299&page=pages%2Fhome%2Fhome";

    private static boolean isAllowedAlipayUrl(String url) {
        return ALIPAY_SCAN_URL.equals(url) || ALIPAY_UJING_URL.equals(url);
    }

    private static boolean isAllowedExternalUrl(String url) {
        if (url == null || url.isEmpty()) return false;
        if (isAllowedAlipayUrl(url)) return true;
        String lower = url.toLowerCase();
        for (String prefix : ALLOWED_EXTERNAL_SCHEMES) {
            if (lower.startsWith(prefix)) return true;
        }
        return false;
    }

    /** 用系统浏览器或外部 App 打开链接（通知原文、高德/百度地图导航、微信小程序、支付宝扫一扫/U净直达、电商取件快码等） */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        boolean miniProgram = url != null && url.matches("weixin://dl/business/\\?appid=wx[a-zA-Z0-9]{16}");
        boolean alipayAction = isAllowedAlipayUrl(url);
        if (url == null || !(miniProgram || alipayAction || isAllowedExternalUrl(url))) {
            call.reject("bad url");
            return;
        }
        try {
            android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url));
            if (miniProgram) i.setPackage("com.tencent.mm");
            if (alipayAction) i.setPackage("com.eg.android.AlipayGphone");
            i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("open failed: " + e.getMessage());
        }
    }

    /** 按白名单包名唤起已安装的校方 App（如「我i科大」） */
    @PluginMethod
    public void haptic(PluginCall call) {
        String style = call.getString("style", "light");
        getActivity().runOnUiThread(() -> {
            try {
                View target = getBridge() != null ? getBridge().getWebView() : null;
                if (target == null) target = getActivity().getWindow().getDecorView();
                int feedback;
                if ("success".equals(style)) {
                    feedback = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R
                            ? android.view.HapticFeedbackConstants.CONFIRM
                            : android.view.HapticFeedbackConstants.CONTEXT_CLICK;
                } else if ("error".equals(style)) {
                    feedback = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R
                            ? android.view.HapticFeedbackConstants.REJECT
                            : android.view.HapticFeedbackConstants.LONG_PRESS;
                } else if ("medium".equals(style)) {
                    feedback = android.view.HapticFeedbackConstants.CONTEXT_CLICK;
                } else {
                    feedback = android.view.HapticFeedbackConstants.CLOCK_TICK;
                }
                target.performHapticFeedback(feedback, android.view.HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING);
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void launchApp(PluginCall call) {
        String pkg = call.getString("packageName", "");
        if (!ALLOWED_LAUNCH_PACKAGES.contains(pkg)) {
            call.reject("unsupported package");
            return;
        }
        try {
            android.content.Intent intent = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            JSObject ret = new JSObject();
            if (intent == null) {
                ret.put("launched", false);
                ret.put("installed", false);
                call.resolve(ret);
                return;
            }
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            ret.put("launched", true);
            ret.put("installed", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("launch failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearCookies(PluginCall call) {
        main.post(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                cm.removeAllCookies(removed -> {
                    try {
                        cm.flush();
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject("Could not flush cleared cookies");
                    }
                });
            } catch (Exception e) {
                call.reject("Could not clear cookies");
            }
        });
    }

    /** 只清指定学校域名的 WebView Cookie，避免退出学习通影响教务 VPN 登录态。 */
    @PluginMethod
    public void clearCookiesForHosts(PluginCall call) {
        final String hostsArg = call.getString("hosts", "");
        main.post(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                Set<String> hosts = new LinkedHashSet<>();
                for (String host : hostsArg.split(",")) {
                    String normalized = host.trim().toLowerCase();
                    if (normalized.matches("[a-z0-9.-]+") &&
                            (normalized.equals("haust.edu.cn") || normalized.endsWith(".haust.edu.cn") ||
                             normalized.equals("chaoxing.com") || normalized.endsWith(".chaoxing.com"))) {
                        hosts.add(normalized);
                    }
                }
                List<String[]> removals = new ArrayList<>();
                Set<String> seenRemovals = new LinkedHashSet<>();
                String[] haustPaths = {"/", "/xysf/", "/xysf/aAppPage/", "/xysf/api/", "/eams/", "/cas/", "/authserver/"};
                String[] chaoxingPaths = {"/", "/work/", "/exam-ans/", "/v2/", "/widget/", "/mycourse/"};
                for (String host : hosts) {
                    boolean isHaust = host.equals("haust.edu.cn") || host.endsWith(".haust.edu.cn");
                    String root = isHaust ? ".haust.edu.cn" : ".chaoxing.com";
                    String[] probePaths = isHaust ? haustPaths : chaoxingPaths;
                    for (String path : probePaths) {
                        String url = "https://" + host + path;
                        String cookie = cm.getCookie(url);
                        if (cookie == null || cookie.isEmpty()) continue;
                        Set<String> expirePaths = new LinkedHashSet<>();
                        expirePaths.add("/");
                        expirePaths.add(path);
                        if (path.length() > 1 && path.endsWith("/")) {
                            expirePaths.add(path.substring(0, path.length() - 1));
                        }
                        for (String pair : cookie.split(";")) {
                            int eq = pair.indexOf('=');
                            if (eq <= 0) continue;
                            String name = pair.substring(0, eq).trim();
                            if (!name.matches("[A-Za-z0-9._-]+")) continue;
                            for (String ep : expirePaths) {
                                String expired = name + "=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=" + ep;
                                String[] candidates = {
                                        expired,
                                        expired + "; Secure",
                                        expired + "; Domain=" + host,
                                        expired + "; Domain=" + host + "; Secure",
                                        expired + "; Domain=" + root,
                                        expired + "; Domain=" + root + "; Secure"
                                };
                                for (String header : candidates) {
                                    String dedupKey = url + "|" + header;
                                    if (seenRemovals.add(dedupKey)) {
                                        removals.add(new String[]{url, header});
                                    }
                                }
                            }
                        }
                    }
                }
                if (removals.isEmpty()) {
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                    return;
                }
                AtomicInteger remaining = new AtomicInteger(removals.size());
                AtomicBoolean accepted = new AtomicBoolean(true);
                for (String[] removal : removals) {
                    cm.setCookie(removal[0], removal[1], success -> {
                        if (success == null || !success) accepted.set(false);
                        if (remaining.decrementAndGet() == 0) {
                            cm.flush();
                            JSObject ret = new JSObject();
                            ret.put("ok", accepted.get());
                            call.resolve(ret);
                        }
                    });
                }
            } catch (Exception e) {
                call.reject("Could not clear selected cookies");
            }
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView buildWebView() {
        WebView wv = new WebView(getContext());
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSaveFormData(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(UA);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);
        return wv;
    }

    /** 隐藏 WebView：挂在内容视图里但 1dp、不可见，屏蔽图片下载加速 DOM 抓取 */
    private WebView ensureHidden() {
        if (hidden != null) return hidden;
        WebView wv = buildWebView();
        wv.getSettings().setLoadsImagesAutomatically(false);
        wv.getSettings().setBlockNetworkImage(true);
        getActivity().addContentView(wv, new FrameLayout.LayoutParams(1, 1));
        wv.setVisibility(View.INVISIBLE);
        hidden = wv;
        return wv;
    }

    /** evaluateJavascript 返回的是 JSON 字面量：字符串会被引号+转义包住，这里还原 */
    private Object unquote(String v) {
        if (v == null) return null;
        if ("null".equals(v) || "undefined".equals(v)) return null;
        if ("true".equals(v)) return Boolean.TRUE;
        if ("false".equals(v)) return Boolean.FALSE;
        if (v.length() >= 2 && v.startsWith("\"") && v.endsWith("\"")) {
            try {
                return new org.json.JSONTokener(v).nextValue();
            } catch (Exception e) {
                return v.substring(1, v.length() - 1);
            }
        }
        return v;
    }

    private int dp(int v) {
        return (int) (v * getContext().getResources().getDisplayMetrics().density);
    }
}
