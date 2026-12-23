package com.fait2spee.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackupExport")
public class BackupExportPlugin extends Plugin {

    private String pendingTempFileName;
    private String pendingDisplayName;
    private long pendingExpectedBytes = 0L;

    private String sanitizeFilename(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "fait2spee_sauvegarde.json";
        }
        String cleaned = raw.trim()
            .replaceAll("[^a-zA-Z0-9._-]", "_")
            .replaceAll("_{2,}", "_")
            .replaceAll("^\\.+", "");
        if (cleaned.isEmpty()) {
            return "fait2spee_sauvegarde.json";
        }
        return cleaned.length() > 120 ? cleaned.substring(0, 120) : cleaned;
    }

    private void cleanupPendingTempFile() {
        if (pendingTempFileName == null) {
            return;
        }
        try {
            File tempFile = new File(getContext().getCacheDir(), pendingTempFileName);
            if (tempFile.exists()) {
                tempFile.delete();
            }
        } catch (Exception ignored) {
            // Ignore temp cleanup errors
        } finally {
            pendingTempFileName = null;
            pendingDisplayName = null;
            pendingExpectedBytes = 0L;
        }
    }

    @PluginMethod
    public void saveJsonDocument(PluginCall call) {
        String content = call.getString("content");
        if (content == null || content.trim().isEmpty()) {
            call.reject("Contenu de sauvegarde vide.");
            return;
        }

        String safeFilename = sanitizeFilename(call.getString("filename"));
        String mimeType = call.getString("mimeType", "application/json");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/json";
        }

        cleanupPendingTempFile();

        byte[] utf8Bytes = content.getBytes(StandardCharsets.UTF_8);
        String tempName = "pending_export_" + System.currentTimeMillis() + ".tmp";
        File tempFile = new File(getContext().getCacheDir(), tempName);

        try (FileOutputStream fos = new FileOutputStream(tempFile)) {
            fos.write(utf8Bytes);
            fos.flush();
        } catch (IOException ex) {
            if (tempFile.exists()) {
                tempFile.delete();
            }
            call.reject("Impossible de préparer le fichier de sauvegarde temporaire.", ex);
            return;
        }

        pendingTempFileName = tempName;
        pendingDisplayName = safeFilename;
        pendingExpectedBytes = utf8Bytes.length;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, safeFilename);

        try {
            startActivityForResult(call, intent, "handleCreateDocumentResult");
        } catch (Exception ex) {
            cleanupPendingTempFile();
            call.reject("Sélecteur de fichiers Android indisponible sur cet appareil.", ex);
        }
    }

    @ActivityCallback
    private void handleCreateDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            cleanupPendingTempFile();
            return;
        }

        String tempName = pendingTempFileName;
        String displayName = pendingDisplayName != null ? pendingDisplayName : "fait2spee_sauvegarde.json";
        long expectedBytes = pendingExpectedBytes;

        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            cleanupPendingTempFile();
            JSObject cancelled = new JSObject();
            cancelled.put("status", "cancelled");
            call.resolve(cancelled);
            return;
        }

        Uri targetUri = result.getData().getData();
        if (targetUri == null) {
            cleanupPendingTempFile();
            JSObject cancelled = new JSObject();
            cancelled.put("status", "cancelled");
            call.resolve(cancelled);
            return;
        }

        if (tempName == null) {
            call.reject("Fichier temporaire de sauvegarde introuvable.");
            return;
        }

        File tempFile = new File(getContext().getCacheDir(), tempName);
        if (!tempFile.exists() || tempFile.length() == 0L) {
            cleanupPendingTempFile();
            call.reject("Fichier temporaire de sauvegarde vide ou supprimé.");
            return;
        }

        OutputStream outputStream = null;
        long bytesWritten = 0L;
        try {
            try {
                outputStream = getContext().getContentResolver().openOutputStream(targetUri, "wt");
            } catch (Exception modeEx) {
                outputStream = getContext().getContentResolver().openOutputStream(targetUri, "w");
            }
            if (outputStream == null) {
                throw new IOException("Flux d’écriture Android indisponible.");
            }

            try (InputStream inputStream = new FileInputStream(tempFile)) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = inputStream.read(buffer)) != -1) {
                    outputStream.write(buffer, 0, read);
                    bytesWritten += read;
                }
                outputStream.flush();
            }

            if (bytesWritten <= 0L || (expectedBytes > 0L && bytesWritten != expectedBytes)) {
                throw new IOException("Vérification de taille échouée après écriture.");
            }

            JSObject resolved = new JSObject();
            resolved.put("status", "saved");
            resolved.put("uri", targetUri.toString());
            resolved.put("filename", displayName);
            resolved.put("bytesWritten", bytesWritten);
            call.resolve(resolved);
        } catch (Exception ex) {
            call.reject("Échec d’enregistrement du fichier JSON à l’emplacement choisi.", ex);
        } finally {
            if (outputStream != null) {
                try {
                    outputStream.close();
                } catch (IOException ignored) {
                    // Ignore close error
                }
            }
            cleanupPendingTempFile();
        }
    }
}
