package pl.paker.batteryinfo

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/** Baterie urządzeń Bluetooth połączonych z telefonem (słuchawki, zegarek, mysz, klawiatura, pad). */
object DeviceReader {
    class Item(val icon: String, val name: String, val percent: Int)

    fun allowed(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 31 || ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    fun hasBluetooth(ctx: Context): Boolean = ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH)

    @SuppressLint("MissingPermission")
    fun read(ctx: Context): List<Item> {
        if (!allowed(ctx)) return emptyList()
        return try {
            val adapter = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter ?: return emptyList()
            if (!adapter.isEnabled) return emptyList()
            adapter.bondedDevices.orEmpty().mapNotNull { d ->
                // system zna poziom, ale nie ma do niego publicznej funkcji; brak = -1
                val pct = call(d, "getBatteryLevel") as? Int ?: -1
                if (call(d, "isConnected") == false || pct !in 0..100) null
                else Item(icon(d.bluetoothClass), d.name ?: "Bluetooth", pct)
            }.sortedBy { it.name.lowercase() }
        } catch (_: Exception) { emptyList() }
    }

    private fun call(d: BluetoothDevice, name: String): Any? = try { d.javaClass.getMethod(name).invoke(d) } catch (_: Throwable) { null }

    private fun icon(c: BluetoothClass?): String = when (c?.majorDeviceClass) {
        BluetoothClass.Device.Major.AUDIO_VIDEO -> "🎧"
        BluetoothClass.Device.Major.WEARABLE -> "⌚"
        BluetoothClass.Device.Major.PHONE -> "📱"
        BluetoothClass.Device.Major.COMPUTER -> "💻"
        BluetoothClass.Device.Major.PERIPHERAL -> when (c.deviceClass and 0xC0) {
            0x40 -> "⌨️"
            0x80 -> "🖱️"
            else -> "🎮"
        }
        else -> "🔋"
    }
}
