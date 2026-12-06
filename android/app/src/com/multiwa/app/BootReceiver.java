package com.multiwa.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Al prender el teléfono (o actualizar la app) vuelve a arrancar el servidor, salvo que el usuario lo haya detenido. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!context.getSharedPreferences("app", 0).getBoolean("enabled", true)) return;
        NodeService.start(context);
    }
}
