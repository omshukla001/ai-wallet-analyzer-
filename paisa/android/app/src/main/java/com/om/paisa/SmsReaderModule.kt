package com.om.paisa

import android.Manifest
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*

class SmsReaderModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    override fun getName() = "SmsReader"

    @ReactMethod
    fun readSms(maxCount: Int, filterRegex: String, promise: Promise) {
        try {
            val context = reactApplicationContext

            // Check permission
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_SMS)
                != PackageManager.PERMISSION_GRANTED) {
                promise.reject("PERMISSION_DENIED", "READ_SMS permission not granted")
                return
            }

            val smsList = WritableNativeArray()
            val uri = Uri.parse("content://sms/inbox")
            val cursor: Cursor? = context.contentResolver.query(
                uri,
                arrayOf("_id", "address", "body", "date"),
                null,
                null,
                "date DESC"
            )

            cursor?.use {
                var count = 0
                val regex = try { Regex(filterRegex, RegexOption.IGNORE_CASE) } catch (e: Exception) { null }

                while (it.moveToNext() && count < maxCount) {
                    val body = it.getString(it.getColumnIndexOrThrow("body")) ?: continue
                    val address = it.getString(it.getColumnIndexOrThrow("address")) ?: ""
                    val date = it.getLong(it.getColumnIndexOrThrow("date"))

                    // Filter by regex if provided
                    if (regex != null && !regex.containsMatchIn(body)) continue

                    val sms = WritableNativeMap()
                    sms.putString("address", address)
                    sms.putString("body", body)
                    sms.putDouble("date", date.toDouble())
                    smsList.pushMap(sms)
                    count++
                }
            }

            promise.resolve(smsList)
        } catch (e: Exception) {
            promise.reject("SMS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun hasPermission(promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactApplicationContext, Manifest.permission.READ_SMS
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
    }
}
