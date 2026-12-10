package com.chasegrey.mybrain;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.UUID;

/**
 * What the app falls back on when the phone's usual recognizer cannot be reached.
 *
 * First the recognizer that runs on the phone itself, which needs no connection. When that cannot hear either, the
 * microphone is recorded to a file in the app's own folder, and the file is written down later by a recognizer, on
 * the phone first. The sound never leaves the phone from here: it is only ever handed to a recognizer on it.
 */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {
    private static final int RATE = 16000;
    private static final int HEADER = 44;

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private PluginCall listening;

    private volatile boolean recording;
    private Thread recorder;
    private File recordingFile;
    private String recordingId;
    private long recordedBytes;

    private boolean micAllowed() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean onDevice() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
    }

    private File folder() {
        File folder = new File(getContext().getFilesDir(), "voice");
        //noinspection ResultOfMethodCallIgnored
        folder.mkdirs();
        return folder;
    }

    private File fileOf(String id) {
        // The id is one this plugin made; anything else names no file.
        if (id == null || !id.matches("[A-Za-z0-9-]{1,64}")) return null;
        return new File(folder(), id + ".wav");
    }

    /** What this phone can do: hear without a connection, and write down a recording. */
    @PluginMethod
    public void can(PluginCall call) {
        JSObject result = new JSObject();
        result.put("onDevice", onDevice());
        result.put("fromFile", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(result);
    }

    private static String errorName(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_AUDIO: return "audio";
            case SpeechRecognizer.ERROR_CLIENT: return "client";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "permission";
            case SpeechRecognizer.ERROR_NETWORK: return "network";
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "network timeout";
            case SpeechRecognizer.ERROR_NO_MATCH: return "no match";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "busy";
            case SpeechRecognizer.ERROR_SERVER: return "server";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "no speech";
            default: return "error " + code;
        }
    }

    private static String firstOf(Bundle results) {
        if (results == null) return "";
        ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return matches == null || matches.isEmpty() || matches.get(0) == null ? "" : matches.get(0).trim();
    }

    private void release() {
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (RuntimeException e) {
                // Already gone.
            }
            recognizer = null;
        }
    }

    /** One stretch of speech through the recognizer on the phone itself. Resolves with the words; `speech` says talking has started. */
    @PluginMethod
    public void listen(PluginCall call) {
        if (!micAllowed()) {
            call.reject("permission");
            return;
        }
        if (!onDevice()) {
            call.reject("not available");
            return;
        }
        String lang = call.getString("lang", "en-US");
        main.post(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                call.reject("not available");
                return;
            }
            try {
                release();
                listening = call;
                recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new Listener() {
                    @Override
                    public void onBeginningOfSpeech() {
                        notifyListeners("speech", new JSObject());
                    }

                    @Override
                    public void onResults(Bundle results) {
                        JSObject result = new JSObject();
                        result.put("text", firstOf(results));
                        finish(result, null);
                    }

                    @Override
                    public void onError(int error) {
                        finish(null, errorName(error));
                    }

                    private void finish(JSObject result, String error) {
                        if (listening != call) return;
                        listening = null;
                        release();
                        if (result != null) call.resolve(result);
                        else call.reject(error);
                    }
                });
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                recognizer.startListening(intent);
            } catch (RuntimeException e) {
                listening = null;
                release();
                call.reject("not available");
            }
        });
    }

    /** Ends the stretch being heard. What was heard so far still comes back through `listen`. */
    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            try {
                if (recognizer != null) recognizer.stopListening();
            } catch (RuntimeException e) {
                // Nothing was listening.
            }
            call.resolve();
        });
    }

    /** Starts recording the microphone to a file in the app's own folder. Resolves once it is running. */
    @PluginMethod
    public void record(PluginCall call) {
        if (!micAllowed()) {
            call.reject("permission");
            return;
        }
        if (recording) {
            call.reject("busy");
            return;
        }
        int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE);
        final AudioRecord audio;
        try {
            audio = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
            if (audio.getState() != AudioRecord.STATE_INITIALIZED) {
                audio.release();
                call.reject("audio");
                return;
            }
            audio.startRecording();
        } catch (SecurityException e) {
            call.reject("permission");
            return;
        } catch (RuntimeException e) {
            call.reject("audio");
            return;
        }
        recordingId = UUID.randomUUID().toString();
        recordingFile = fileOf(recordingId);
        recordedBytes = 0;
        recording = true;
        final File file = recordingFile;
        recorder = new Thread(() -> {
            byte[] buffer = new byte[size];
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(new byte[HEADER]);
                while (recording) {
                    int read = audio.read(buffer, 0, buffer.length);
                    if (read <= 0) break;
                    out.write(buffer, 0, read);
                    recordedBytes += read;
                }
            } catch (IOException e) {
                // What was written so far is kept.
            } finally {
                recording = false;
                try {
                    audio.stop();
                } catch (RuntimeException e) {
                    // Already stopped.
                }
                audio.release();
                writeHeader(file, recordedBytes);
            }
        }, "voice-recorder");
        recorder.start();
        JSObject result = new JSObject();
        result.put("id", recordingId);
        call.resolve(result);
    }

    /** The first bytes of a wav file, so the recording can be played as it is. */
    private static void writeHeader(File file, long bytes) {
        ByteBuffer header = ByteBuffer.allocate(HEADER).order(ByteOrder.LITTLE_ENDIAN);
        header.put(new byte[] { 'R', 'I', 'F', 'F' }).putInt((int) (36 + bytes));
        header.put(new byte[] { 'W', 'A', 'V', 'E', 'f', 'm', 't', ' ' }).putInt(16);
        header.putShort((short) 1).putShort((short) 1).putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16);
        header.put(new byte[] { 'd', 'a', 't', 'a' }).putInt((int) bytes);
        try (RandomAccessFile out = new RandomAccessFile(file, "rw")) {
            out.seek(0);
            out.write(header.array());
        } catch (IOException e) {
            // The sound is still there for a recognizer, which does not read the header.
        }
    }

    /** Ends the recording. Resolves with its id, its length and where the file is. */
    @PluginMethod
    public void stopRecording(PluginCall call) {
        final Thread thread = recorder;
        final String id = recordingId;
        final File file = recordingFile;
        if (thread == null || id == null || file == null) {
            call.reject("not recording");
            return;
        }
        recording = false;
        recorder = null;
        recordingId = null;
        recordingFile = null;
        new Thread(() -> {
            try {
                thread.join(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            JSObject result = new JSObject();
            result.put("id", id);
            result.put("ms", Math.max(0, file.length() - HEADER) * 1000 / (RATE * 2));
            result.put("path", file.getAbsolutePath());
            call.resolve(result);
        }, "voice-recorder-stop").start();
    }

    /**
     * Writes a recording down: the recognizer on the phone itself first, then the phone's usual one. Resolves with
     * the words, which are empty when nothing was said. Needs android 13, where a recognizer can be handed a file.
     */
    @PluginMethod
    public void transcribe(PluginCall call) {
        File file = fileOf(call.getString("id"));
        if (file == null || !file.exists()) {
            call.reject("no recording");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            call.reject("not available");
            return;
        }
        String lang = call.getString("lang", "en-US");
        long lengthMs = Math.max(0, file.length() - HEADER) * 1000 / (RATE * 2);
        main.post(() -> fromFile(call, file, lang, lengthMs, onDevice()));
    }

    private void fromFile(PluginCall call, File file, String lang, long lengthMs, boolean onPhone) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            call.reject("not available");
            return;
        }
        final ParcelFileDescriptor source;
        try {
            source = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        } catch (IOException e) {
            call.reject("no recording");
            return;
        }
        final StringBuilder heard = new StringBuilder();
        final boolean[] done = { false };
        final Runnable[] timeout = { null };
        final Listener listener = new Listener() {
            private void add(Bundle results) {
                String text = firstOf(results);
                if (text.isEmpty()) return;
                if (heard.length() > 0) heard.append(' ');
                heard.append(text);
            }

            private void end(String error) {
                if (done[0]) return;
                done[0] = true;
                main.removeCallbacks(timeout[0]);
                release();
                try {
                    source.close();
                } catch (IOException e) {
                    // Closed already.
                }
                boolean quiet = "no match".equals(error) || "no speech".equals(error);
                if (error == null || heard.length() > 0 || (quiet && !onPhone)) {
                    JSObject result = new JSObject();
                    result.put("text", heard.toString());
                    result.put("onDevice", onPhone);
                    call.resolve(result);
                } else if (onPhone) {
                    // The phone's own recognizer could not read it; the usual one is asked.
                    main.post(() -> fromFile(call, file, lang, lengthMs, false));
                } else {
                    call.reject(error);
                }
            }

            @Override
            public void onSegmentResults(Bundle results) {
                add(results);
            }

            @Override
            public void onEndOfSegmentedSession() {
                end(null);
            }

            @Override
            public void onResults(Bundle results) {
                add(results);
                end(null);
            }

            @Override
            public void onError(int error) {
                end(errorName(error));
            }
        };
        // A recognizer that never answers is not waited on for ever: the length of the recording and a minute more.
        timeout[0] = () -> {
            try {
                if (recognizer != null) recognizer.cancel();
            } catch (RuntimeException e) {
                // Gone already.
            }
            listener.onError(SpeechRecognizer.ERROR_NETWORK_TIMEOUT);
        };
        try {
            release();
            recognizer = onPhone ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext()) : SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(listener);
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, source);
            intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE);
            // The whole file is one session, given back a stretch at a time, and it ends where the file does.
            intent.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
            recognizer.startListening(intent);
            main.postDelayed(timeout[0], lengthMs + 60000);
        } catch (RuntimeException e) {
            listener.onError(SpeechRecognizer.ERROR_CLIENT);
        }
    }

    /** Deletes a recording's file. */
    @PluginMethod
    public void remove(PluginCall call) {
        File file = fileOf(call.getString("id"));
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        recording = false;
        main.post(this::release);
    }

    /** A listener with nothing in it, so each use writes only the answers it reads. */
    private abstract static class Listener implements RecognitionListener {
        @Override
        public void onReadyForSpeech(Bundle params) {}

        @Override
        public void onBeginningOfSpeech() {}

        @Override
        public void onRmsChanged(float rmsdB) {}

        @Override
        public void onBufferReceived(byte[] buffer) {}

        @Override
        public void onEndOfSpeech() {}

        @Override
        public void onPartialResults(Bundle partialResults) {}

        @Override
        public void onEvent(int eventType, Bundle params) {}
    }
}
