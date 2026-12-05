package com.novachat.companion

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.AlarmClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class BridgePoller(
    private val context: Context,
    private val apiUrl: String,
    private val deviceToken: String
) {
    private val channelId = "novachat_alerts"

    init {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(channelId, "NovaChat Alerts", NotificationManager.IMPORTANCE_HIGH)
            nm.createNotificationChannel(ch)
        }
    }

    suspend fun runLoop() = withContext(Dispatchers.IO) {
        var tick = 0
        while (isActive) {
            try {
                if (tick % 5 == 0) pushTelemetry()
                tick++

                val pollRes = getJson("$apiUrl/api/phone/poll")
                val commands = pollRes.optJSONArray("commands")
                if (commands != null) {
                    for (i in 0 until commands.length()) {
                        val cmd = commands.getJSONObject(i)
                        val id = cmd.getString("id")
                        val action = cmd.getString("action")
                        val params = cmd.getJSONObject("params")
                        val ok = executeCommand(action, params)
                        postJson(
                            "$apiUrl/api/phone/commands/$id/ack",
                            JSONObject().put("status", if (ok) "completed" else "failed")
                                .put("resultMessage", if (ok) "Executed on Android" else "Action failed")
                        )
                    }
                }
            } catch (_: Exception) {
                // Retry silently on transient LAN disconnect
            }
            delay(2500)
        }
    }

    private fun pushTelemetry() {
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val pct = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        val charging = bm.isCharging
        postJson(
            "$apiUrl/api/phone/telemetry",
            JSONObject().put("batteryPct", pct).put("isCharging", charging)
        )
    }

    private fun executeCommand(action: String, params: JSONObject): Boolean {
        return try {
            if (action == "routine") {
                val steps = params.optJSONArray("steps") ?: return false
                for (i in 0 until steps.length()) {
                    val step = steps.getJSONObject(i)
                    executeSingle(step.getString("action"), step.getJSONObject("params"))
                }
                true
            } else {
                executeSingle(action, params)
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun executeSingle(action: String, params: JSONObject): Boolean {
        return when (action) {
            "make_call" -> {
                val num = params.optString("phoneNumber")
                val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$num"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "send_sms" -> {
                val num = params.optString("phoneNumber")
                val msg = params.optString("message")
                val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$num"))
                    .putExtra("sms_body", msg)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "send_whatsapp" -> {
                val num = params.optString("phoneNumber").replace(Regex("[^\\d]"), "")
                val msg = URLEncoder.encode(params.optString("message"), "UTF-8")
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$num?text=$msg"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "open_app" -> {
                val pkg = params.optString("packageName")
                val launch = context.packageManager.getLaunchIntentForPackage(pkg)
                    ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (launch != null) {
                    context.startActivity(launch)
                    true
                } else false
            }
            "set_alarm" -> {
                val intent = Intent(AlarmClock.ACTION_SET_ALARM)
                    .putExtra(AlarmClock.EXTRA_HOUR, params.optInt("hour", 7))
                    .putExtra(AlarmClock.EXTRA_MINUTES, params.optInt("minute", 0))
                    .putExtra(AlarmClock.EXTRA_MESSAGE, params.optString("label", "NovaChat Alarm"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "set_timer" -> {
                val intent = Intent(AlarmClock.ACTION_SET_TIMER)
                    .putExtra(AlarmClock.EXTRA_LENGTH, params.optInt("durationSeconds", 60))
                    .putExtra(AlarmClock.EXTRA_MESSAGE, params.optString("label", "NovaChat Timer"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "open_maps" -> {
                val q = URLEncoder.encode(params.optString("query"), "UTF-8")
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=$q"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            }
            "toggle_setting" -> {
                val setting = params.optString("setting")
                val value = params.optString("value")
                if (setting == "flashlight") {
                    val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                    val camId = cm.cameraIdList.firstOrNull()
                    if (camId != null) cm.setTorchMode(camId, value == "on")
                    true
                } else {
                    val intent = Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(intent)
                    true
                }
            }
            "notify" -> {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val notif = NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(params.optString("title", "NovaChat"))
                    .setContentText(params.optString("content", ""))
                    .setAutoCancel(true)
                    .build()
                nm.notify((System.currentTimeMillis() % 10000).toInt(), notif)
                true
            }
            else -> false
        }
    }

    private fun getJson(urlStr: String): JSONObject {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            setRequestProperty("X-Device-Token", deviceToken)
            connectTimeout = 4000
            readTimeout = 4000
        }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        return JSONObject(text)
    }

    private fun postJson(urlStr: String, body: JSONObject): JSONObject {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("X-Device-Token", deviceToken)
            connectTimeout = 4000
            readTimeout = 4000
        }
        conn.outputStream.use { it.write(body.toString().toByteArray()) }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        return JSONObject(text)
    }
}
