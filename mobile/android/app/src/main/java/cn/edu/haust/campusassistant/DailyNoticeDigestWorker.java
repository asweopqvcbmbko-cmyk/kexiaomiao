package cn.edu.haust.campusassistant;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * 每日校园通知午报后台 Worker：
 * 替代 BroadcastReceiver.goAsync() 内的长耗时同步网络抓取，避免弱网/离校时触发广播 ANR 与定时链断裂。
 */
public class DailyNoticeDigestWorker extends Worker {
    static final String UNIQUE_ONCE_WORK = "daily_notice_digest_once";

    public DailyNoticeDigestWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    public static void enqueueOneShot(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(DailyNoticeDigestWorker.class)
                .setConstraints(constraints)
                .addTag(UNIQUE_ONCE_WORK)
                .build();
        WorkManager.getInstance(appCtx).enqueueUniqueWork(
                UNIQUE_ONCE_WORK,
                ExistingWorkPolicy.REPLACE,
                request
        );
    }

    @NonNull
    @Override
    public Result doWork() {
        DailyNoticeDigestController.runDigestSync(getApplicationContext(), false);
        return Result.success();
    }
}
