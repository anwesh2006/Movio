package io.github.anwesh2006.movio;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Offline-first host. Only fixed packaged paths are readable; no JS bridge and no Internet permission. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PICK = 91, SAVE = 92;
    private static final Map<String,String> ASSETS = new HashMap<>();
    static {
        for(String path : new String[]{"/app.mjs","/motion.mjs","/catalog.mjs","/engine.mjs","/importer.mjs","/android-shell.js"}) ASSETS.put(path,"application/javascript");
        ASSETS.put("/index.html","text/html"); ASSETS.put("/style.css","text/css");
        ASSETS.put("/manifest.webmanifest","application/manifest+json"); ASSETS.put("/icon.svg","image/svg+xml");
    }
    private WebView view;
    private ValueCallback<Uri[]> pendingPick;
    private String pendingExport;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();

    private static boolean local(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getEncodedAuthority());
    }
    private static WebResourceResponse response(int code,String type,InputStream stream) {
        Map<String,String> headers = new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Cache-Control","no-store");
        headers.put("Referrer-Policy","no-referrer");
        headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'");
        return new WebResourceResponse(type,"UTF-8",code,code==200?"OK":"Not Found",headers,stream);
    }
    private static InputStream bytes(String s) { return new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)); }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff000000); getWindow().setNavigationBarColor(0xff000000);
        // Inset the *host*, not WebView itself. WebView's virtual accessibility
        // nodes and fixed web navigation must share the same real content rectangle.
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        FrameLayout shell = new FrameLayout(this);
        shell.setBackgroundColor(0xff000000);
        view = new WebView(this);
        view.setBackgroundColor(0xff000000);
        shell.addView(view, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) {
            shell.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(shell);
        shell.requestApplyInsets();
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBlockNetworkLoads(true); s.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(false);
        view.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri uri = r.getUrl(); String path = uri.getEncodedPath();
                if(local(uri) && "GET".equals(r.getMethod()) && path != null) {
                    if("/api/config".equals(path)) return response(200,"application/json",bytes("{\"tmdb\":false}"));
                    String type = ASSETS.get(path);
                    if(type != null) try { return response(200,type,getAssets().open("www"+path)); } catch(IOException ignored) {}
                }
                return response(404,"text/plain",bytes(""));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) {
                Uri u=r.getUrl();
                if(r.isForMainFrame() && local(u) && "/index.html".equals(u.getEncodedPath())) return false;
                if(r.isForMainFrame() && r.hasGesture() && "https://letterboxd.com/user/exportdata/".equals(u.toString())) {
                    try{ startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch(ActivityNotFoundException e){ notice("No browser is available."); }
                }
                return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(pendingPick!=null) pendingPick.onReceiveValue(null);
                pendingPick=cb;
                if(!START.equals(stripFragment(v.getUrl()))){finishPick(null);return true;}
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                // Some DocumentsUI providers label .csv as text/plain and ZIPs as octet-stream.
                // Let the existing parser validate file name, bytes, format and size instead of hiding valid files.
                try{startActivityForResult(pick,PICK);}catch(ActivityNotFoundException ex){finishPick(null);notice("No document picker is available.");}
                return true;
            }
            @Override public boolean onJsPrompt(WebView v,String url,String msg,String value,JsPromptResult result){
                if(!START.equals(stripFragment(url)) || !"movio:save-backup".equals(msg)){result.cancel();return true;}
                if(pendingExport!=null || value==null || value.length()>16*1024*1024){result.cancel();notice("Could not start backup.");return true;}
                pendingExport=value;
                Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                   .setType("application/json").putExtra(Intent.EXTRA_TITLE,"movio-local-data.json");
                try{startActivityForResult(save,SAVE);result.confirm("");}
                catch(ActivityNotFoundException ex){pendingExport=null;result.cancel();notice("No document picker is available.");}
                return true;
            }
        });
        if(Build.VERSION.SDK_INT>=33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        view.loadUrl(START);
    }
    private static String stripFragment(String url){return url==null?"":url.split("#",2)[0];}
    private void finishPick(Uri[] result){if(pendingPick!=null){pendingPick.onReceiveValue(result);pendingPick=null;}}
    private void notice(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    @Override protected void onActivityResult(int req,int result,Intent intent){
        super.onActivityResult(req,result,intent);
        Uri chosen = result==RESULT_OK && intent!=null ? intent.getData() : null;
        if(chosen!=null && !"content".equals(chosen.getScheme())) chosen=null;
        if(req==PICK){finishPick(chosen==null?null:new Uri[]{chosen});return;}
        if(req==SAVE){
            String data=pendingExport; pendingExport=null;
            if(chosen==null) return;
            if(data==null){notice("Export was interrupted. Please try again."); return;}
            final Uri destination=chosen;
            writer.execute(()->{
                String message;
                try(OutputStream out=getContentResolver().openOutputStream(destination,"wt")){
                    if(out==null) throw new IOException();
                    out.write(data.getBytes(StandardCharsets.UTF_8)); out.flush();
                    message="Movio backup saved.";
                }catch(IOException|RuntimeException e){message="Could not save the backup.";}
                final String m=message;runOnUiThread(()->{if(!isDestroyed())notice(m);});
            });
        }
    }
    private void back(){
        view.evaluateJavascript("typeof window.movioBack === 'function' && window.movioBack()",handled->{if(!"true".equals(handled)) finish();});
    }
    @SuppressWarnings("deprecation") @Override public void onBackPressed(){back();}
    @Override protected void onDestroy(){finishPick(null);pendingExport=null;writer.shutdown();view.destroy();super.onDestroy();}
}
