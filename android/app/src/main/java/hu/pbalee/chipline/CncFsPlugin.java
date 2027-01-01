package hu.pbalee.chipline;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;

/**
 * Fájlkezelés Androidon a Storage Access Framework-kel:
 * belső tár, memóriakártya és USB pendrive (OTG) is elérhető,
 * a megnyitott fájl az eredeti helyén felülírható.
 * NC programok: ISO-8859-1 (bájthű), beállítások: UTF-8.
 */
@CapacitorPlugin(name = "CncFs")
public class CncFsPlugin extends Plugin {

    private static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final String BIN = "application/octet-stream";

    private Charset cs(PluginCall call) {
        String enc = call.getString("enc", "latin1");
        return "utf8".equals(enc) ? StandardCharsets.UTF_8 : StandardCharsets.ISO_8859_1;
    }

    private void persist(Uri uri) {
        ContentResolver cr = getContext().getContentResolver();
        try { cr.takePersistableUriPermission(uri, RW); }
        catch (Exception e) {
            try { cr.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
        }
    }

    private String readText(Uri uri, Charset charset) throws Exception {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new Exception("Nem olvasható: " + uri);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return new String(bo.toByteArray(), charset);
        }
    }

    private void writeText(Uri uri, String text, Charset charset) throws Exception {
        ContentResolver cr = getContext().getContentResolver();
        OutputStream out;
        try { out = cr.openOutputStream(uri, "wt"); }
        catch (Exception e) { out = cr.openOutputStream(uri, "w"); }
        if (out == null) throw new Exception("Nem írható: " + uri);
        try (OutputStream o = out) {
            o.write(text.getBytes(charset));
            o.flush();
        }
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) { }
        String s = uri.getLastPathSegment();
        if (s == null) return "program";
        int i = s.lastIndexOf('/');
        return i >= 0 ? s.substring(i + 1) : s;
    }

    // kilépés a programból (Fájl → Kilépés)
    @PluginMethod
    public void exitApp(PluginCall call) {
        call.resolve();
        Activity a = getActivity();
        if (a != null) a.runOnUiThread(a::finishAndRemoveTask);
    }

    // ---------- nyomtatás ----------

    // a nyomtatás végéig élnie kell, különben üres lap jön ki
    private WebView printView;

    // kész HTML lap a rendszer nyomtatóablakába (nyomtató vagy mentés PDF-ként); a WebView-ban a window.print() nem csinál semmit
    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html", ""), title = call.getString("title", "Beállítólap");
        final boolean wide = Boolean.TRUE.equals(call.getBoolean("landscape", false));
        final Activity a = getActivity();
        if (a == null) { call.reject("A nyomtatás most nem indítható."); return; }
        a.runOnUiThread(() -> {
            try {
                final WebView w = new WebView(a);
                printView = w;
                w.getSettings().setTextZoom(100);
                w.setWebViewClient(new WebViewClient() {
                    private boolean sent = false;
                    @Override
                    public void onPageFinished(WebView v, String url) {
                        if (sent) return;
                        sent = true;
                        try {
                            PrintManager pm = (PrintManager) a.getSystemService(Activity.PRINT_SERVICE);
                            if (pm == null) { call.reject("Ezen a készüléken nincs nyomtatási szolgáltatás."); return; }
                            PrintAttributes.MediaSize m = PrintAttributes.MediaSize.ISO_A4;
                            pm.print(title, v.createPrintDocumentAdapter(title), new PrintAttributes.Builder()
                                .setMediaSize(wide ? m.asLandscape() : m.asPortrait())
                                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
                            call.resolve();
                        } catch (Exception e) { call.reject(e.getMessage()); }
                    }
                });
                w.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) { call.reject(e.getMessage()); }
        });
    }

    // ---------- egyedi fájl ----------

    @PluginMethod
    public void pickFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "pickFileResult");
    }

    @ActivityCallback
    private void pickFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.resolve(new JSObject());
            return;
        }
        Uri uri = result.getData().getData();
        persist(uri);
        try {
            JSObject r = new JSObject();
            r.put("uri", uri.toString());
            r.put("name", displayName(uri));
            r.put("text", readText(uri, StandardCharsets.ISO_8859_1));
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void pickFiles(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        i.addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "pickFilesResult");
    }

    @ActivityCallback
    private void pickFilesResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSArray files = new JSArray();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
            if (data.getClipData() != null) {
                for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
            } else if (data.getData() != null) uris.add(data.getData());
            for (Uri uri : uris) {
                try {
                    persist(uri);
                    JSObject f = new JSObject();
                    f.put("uri", uri.toString());
                    f.put("name", displayName(uri));
                    f.put("text", readText(uri, StandardCharsets.ISO_8859_1));
                    files.put(f);
                } catch (Exception e) { /* kihagyjuk */ }
            }
        }
        JSObject r = new JSObject();
        r.put("files", files);
        call.resolve(r);
    }

    @PluginMethod
    public void readUri(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("text", readText(Uri.parse(call.getString("uri")), cs(call)));
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void writeUri(PluginCall call) {
        try {
            writeText(Uri.parse(call.getString("uri")), call.getString("text", ""), cs(call));
            call.resolve();
        } catch (Exception e) { call.reject("Mentési hiba: " + e.getMessage()); }
    }

    @PluginMethod
    public void createFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(BIN);
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "O0001"));
        startActivityForResult(call, i, "createFileResult");
    }

    @ActivityCallback
    private void createFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.resolve(new JSObject());
            return;
        }
        Uri uri = result.getData().getData();
        persist(uri);
        try {
            writeText(uri, call.getString("text", ""), StandardCharsets.ISO_8859_1);
            JSObject r = new JSObject();
            r.put("uri", uri.toString());
            r.put("name", displayName(uri));
            call.resolve(r);
        } catch (Exception e) { call.reject("Mentési hiba: " + e.getMessage()); }
    }

    // ---------- adatmappa (fa) ----------

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        String initial = call.getString("initial");
        if (initial != null && !initial.isEmpty() && android.os.Build.VERSION.SDK_INT >= 26) {
            try { i.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI, Uri.parse(initial)); } catch (Exception e) { /* */ }
        }
        startActivityForResult(call, i, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.resolve(new JSObject());
            return;
        }
        Uri uri = result.getData().getData();
        persist(uri);
        DocumentFile d = DocumentFile.fromTreeUri(getContext(), uri);
        JSObject r = new JSObject();
        r.put("uri", uri.toString());
        r.put("name", d != null && d.getName() != null ? d.getName() : "");
        call.resolve(r);
    }

    /** Útvonal bejárása a fában; create=true esetén a hiányzó mappákat létrehozza. */
    private DocumentFile walk(String tree, String path, boolean create, boolean lastIsFile) throws Exception {
        DocumentFile cur = DocumentFile.fromTreeUri(getContext(), Uri.parse(tree));
        if (cur == null) throw new Exception("A mappa nem érhető el – válaszd ki újra.");
        if (path == null || path.isEmpty()) return cur;
        if (path.indexOf('\\') >= 0 || path.indexOf('\0') >= 0 || path.length() > 1024) throw new Exception("Érvénytelen útvonal: " + path);
        String[] parts = path.split("/");
        for (int k = 0; k < parts.length; k++) {
            String p = parts[k];
            if (p.isEmpty() || p.equals(".")) continue;
            // a kiválasztott mappából kilépni nem lehet; vezérlőkarakter, túl hosszú név nem megengedett
            if (p.equals("..") || p.length() > 255 || p.chars().anyMatch(ch -> ch < 32)) throw new Exception("Érvénytelen útvonal: " + path);
            boolean last = k == parts.length - 1;
            DocumentFile next = cur.findFile(p);
            if (next == null) {
                if (!create) throw new Exception("Nem található: " + path);
                if (last && lastIsFile) next = cur.createFile(BIN, p);
                else next = cur.createDirectory(p);
                if (next == null) throw new Exception("Nem hozható létre: " + p);
            }
            cur = next;
        }
        return cur;
    }

    @PluginMethod
    public void ensureDir(PluginCall call) {
        try {
            DocumentFile d = walk(call.getString("tree"), call.getString("path", ""), true, false);
            JSObject r = new JSObject();
            r.put("uri", d.getUri().toString());
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    /** A mappa tartalma egyetlen lekérdezéssel (több száz fájlnál is gyors); null, ha a tárhely ezt nem tudja. */
    private JSArray listFast(Uri dir) {
        Uri kids;
        try { kids = DocumentsContract.buildChildDocumentsUriUsingTree(dir, DocumentsContract.getDocumentId(dir)); } catch (Exception e) { return null; }
        String[] cols = { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED };
        try (Cursor c = getContext().getContentResolver().query(kids, cols, null, null, null)) {
            if (c == null) return null;
            JSArray items = new JSArray();
            while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("name", c.getString(1));
                o.put("dir", DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)));
                o.put("uri", DocumentsContract.buildDocumentUriUsingTree(dir, c.getString(0)).toString());
                if (!c.isNull(3)) o.put("size", c.getLong(3));
                if (!c.isNull(4)) o.put("time", c.getLong(4));
                items.put(o);
            }
            return items;
        } catch (Exception e) { return null; }
    }

    @PluginMethod
    public void listDir(PluginCall call) {
        try {
            DocumentFile d = walk(call.getString("tree"), call.getString("path", ""), false, false);
            JSArray items = listFast(d.getUri());
            if (items == null) items = new JSArray(); else { JSObject q = new JSObject(); q.put("items", items); call.resolve(q); return; }
            for (DocumentFile f : d.listFiles()) {
                JSObject o = new JSObject();
                o.put("name", f.getName());
                o.put("dir", f.isDirectory());
                o.put("uri", f.getUri().toString());
                items.put(o);
            }
            JSObject r = new JSObject();
            r.put("items", items);
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void readPath(PluginCall call) {
        try {
            DocumentFile f = walk(call.getString("tree"), call.getString("path"), false, true);
            JSObject r = new JSObject();
            r.put("text", readText(f.getUri(), cs(call)));
            r.put("uri", f.getUri().toString());
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void writePath(PluginCall call) {
        try {
            DocumentFile f = walk(call.getString("tree"), call.getString("path"), true, true);
            writeText(f.getUri(), call.getString("text", ""), cs(call));
            JSObject r = new JSObject();
            r.put("uri", f.getUri().toString());
            call.resolve(r);
        } catch (Exception e) { call.reject("Mentési hiba: " + e.getMessage()); }
    }
}
