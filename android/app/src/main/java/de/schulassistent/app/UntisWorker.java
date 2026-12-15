package de.schulassistent.app;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** Wird von Android regelmäßig im Hintergrund gestartet (auch wenn die App zu ist). */
public class UntisWorker extends Worker {
    public UntisWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            UntisSync.ausfuehren(getApplicationContext());
            return Result.success();
        } catch (Exception e) {
            // Fehler steht im Status (sieht man in der App). Beim nächsten Termin wird es neu versucht.
            return Result.success();
        }
    }
}
