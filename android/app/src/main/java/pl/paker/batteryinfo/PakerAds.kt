// Paker – wspólny baner na dole aplikacji. GPL-3.0, (C) 2026 jkusa87-art
// Lista wbudowana w program: nie wymaga dostępu do internetu. Jedna pozycja na uruchomienie.
package pl.paker.batteryinfo

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

object PakerAds {
    private const val SITE = "https://jkusa87-art.github.io/"

    private class Item(val id: String, val title: String, val pl: String, val en: String)

    private val ITEMS = listOf(
        Item("paker", "Paker by Paker", "spakuje wszystko", "packs everything"),
        Item("pdf-reader", "PDF Reader by Paker", "czyta każdy PDF", "reads any PDF"),
        Item("office", "Office by Paker", "napisze, policzy i pokaże", "writes, calculates and presents"),
        Item("pdf-editor", "PDF Editor by Paker", "przerobi każdy PDF", "reworks every PDF"),
        Item("qr", "QR by Paker", "zeskanuje i zrobi każdy kod", "scans and makes every code"),
        Item("wifi-scanner", "WiFi Scanner by Paker", "znajdzie każdą sieć", "finds every network"),
        Item("battery-info", "Battery & Power Info by Paker", "zbada każdą baterię", "checks every battery"),
        Item("hardcheck", "HardCheck by Paker", "sprawdzi sprzęt przed zakupem", "checks hardware before you buy"),
    )

    fun view(context: Context, me: String): View {
        val prefs = context.getSharedPreferences("paker-ads", Context.MODE_PRIVATE)
        val turn = prefs.getInt("turn", 0)
        prefs.edit().putInt("turn", turn + 1).apply()
        val list = ITEMS.filter { it.id != me }
        val item = list[Math.floorMod(turn, list.size)]
        val pl = Locale.getDefault().language == "pl"
        val dark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val ink = if (dark) Color.WHITE else Color.parseColor("#1d1d1f")
        fun dp(v: Int) = (v * context.resources.displayMetrics.density).toInt()
        fun label(value: String, color: Int) = TextView(context).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        return LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(dp(12), dp(4), dp(12), dp(4))
            setBackgroundColor(if (dark) Color.parseColor("#1c1f26") else Color.WHITE)
            addView(label(item.title, ink).apply { typeface = Typeface.DEFAULT_BOLD })
            addView(label(if (pl) item.pl else item.en, ink).apply { alpha = 0.7f; setPadding(dp(8), 0, dp(8), 0) },
                LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            addView(label(if (pl) "Zobacz" else "Open", ink).apply {
                typeface = Typeface.DEFAULT_BOLD
                setPadding(dp(12), dp(4), dp(12), dp(4))
                background = GradientDrawable().apply { cornerRadius = dp(20).toFloat(); setStroke(dp(2), Color.parseColor("#f08a24")) }
            })
            setOnClickListener {
                try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(SITE))) } catch (_: Exception) { }
            }
        }
    }
}
