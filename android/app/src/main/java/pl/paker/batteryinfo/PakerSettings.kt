package pl.paker.batteryinfo

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Standardowe okno ustawień Paker: tryb, język i odnośniki programu. Otwiera je jedyna ikona w prawym górnym rogu. */
internal class PakerSettings(private val a: Activity, private val dark: Boolean) {
    private val d = a.resources.displayMetrics.density
    private fun dp(v: Int) = (v * d).toInt()
    private val bg = if (dark) Color.parseColor("#141414") else Color.WHITE
    private val ink = if (dark) Color.parseColor("#F1F1F1") else Color.parseColor("#1A2233")
    private val soft = if (dark) Color.parseColor("#B8B8B8") else Color.parseColor("#5D6B82")
    private val edge = if (dark) Color.parseColor("#3A3A3A") else Color.parseColor("#D5DAE3")
    private val on = if (dark) Color.parseColor("#1C2B3D") else Color.parseColor("#E3F0FF")
    private val blue = Color.parseColor("#3B9EFF")
    private val dialog = Dialog(a)

    private fun box(fill: Int, line: Int, r: Int) = GradientDrawable().apply { cornerRadius = dp(r).toFloat(); setColor(fill); if (line != 0) setStroke(dp(1), line) }
    private fun label(s: String, size: Float, color: Int, bold: Boolean = false) = TextView(a).apply { text = s; textSize = size; setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD }

    private fun option(icon: android.graphics.Bitmap, name: String, chosen: Boolean, center: Boolean, act: () -> Unit) = LinearLayout(a).apply {
        gravity = if (center) Gravity.CENTER else Gravity.CENTER_VERTICAL
        background = box(if (chosen) on else Color.TRANSPARENT, if (chosen) blue else edge, 8)
        setPadding(dp(9), dp(4), dp(7), dp(4)); isClickable = true; isFocusable = true; isSelected = chosen
        setOnFocusChangeListener { v, f -> v.background = box(if (chosen) on else Color.TRANSPARENT, if (f || chosen) blue else edge, 8) }
        addView(ImageView(a).apply { setImageBitmap(icon) }, LinearLayout.LayoutParams(dp(24), dp(24)))
        addView(label(name, 14f, ink, chosen).apply { isSingleLine = true; ellipsize = android.text.TextUtils.TruncateAt.END; setPadding(dp(8), 0, 0, 0) })
        setOnClickListener { dialog.dismiss(); act() }
    }

    /** themes: nazwy w kolejności jak w systemie, jasny, ciemny; language: null = język systemu. */
    fun show(title: String, close: String, themes: List<String>, theme: Int, languageTitle: String, system: String, languages: List<Pair<String, String>>, language: String?,
             links: List<Pair<String, () -> Unit>>, onTheme: (Int) -> Unit, onLanguage: (String?) -> Unit) {
        val col = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(10), dp(16), dp(14)) }
        col.addView(LinearLayout(a).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(label(title, 19f, ink, true), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(label("✕", 20f, ink).apply { gravity = Gravity.CENTER; contentDescription = close; isFocusable = true; setOnClickListener { dialog.dismiss() } }, LinearLayout.LayoutParams(dp(44), dp(44)))
        })
        val seg = LinearLayout(a)
        listOf("auto", "light", "dark").forEachIndexed { i, m ->
            seg.addView(option(PakerIcons.theme(m, dp(24), ink, false), themes[i], i == theme, true) { onTheme(i) }, LinearLayout.LayoutParams(0, dp(40), 1f).apply { if (i > 0) marginStart = dp(6) })
        }
        col.addView(seg)
        col.addView(label(languageTitle, 15f, soft, true).apply { setPadding(0, dp(14), 0, dp(8)) })
        val all = listOf<Pair<String?, String>>(null to system) + languages.map { it.first to it.second }
        val per = if (a.resources.configuration.screenWidthDp >= 600) 3 else 2
        for (part in all.chunked(per)) {
            val row = LinearLayout(a)
            for (i in 0 until per) {
                val lp = LinearLayout.LayoutParams(0, dp(40), 1f).apply { if (i > 0) marginStart = dp(6) }
                val x = part.getOrNull(i)
                row.addView(if (x == null) View(a) else option(PakerIcons.flag(x.first ?: "", dp(24), ink), x.second, x.first == language, false) { onLanguage(x.first) }, lp)
            }
            col.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) })
        }
        for ((name, act) in links) col.addView(label(name, 15f, blue).apply { gravity = Gravity.CENTER_VERTICAL; minHeight = dp(40); isFocusable = true; setOnClickListener { dialog.dismiss(); act() } })
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        dialog.setContentView(ScrollView(a).apply { background = box(bg, edge, 16); clipToOutline = true; addView(col) })
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT)); setDimAmount(0.55f); addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            val w = a.resources.displayMetrics.widthPixels
            setLayout(minOf(w - dp(24), dp(560)), ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        dialog.show(); PakerPilot.attach(dialog.window)
    }

    companion object {
        private val HOW = mapOf("pl" to "Jak to działa", "en" to "How it works", "de" to "So funktioniert es", "fr" to "Comment ça marche", "es" to "Cómo funciona", "it" to "Come funziona", "pt" to "Como funciona", "nl" to "Zo werkt het", "cs" to "Jak to funguje", "sk" to "Ako to funguje", "uk" to "Як це працює", "ru" to "Как это работает", "tr" to "Nasıl çalışır", "zh" to "使用方法")
        /** Odnośnik „Jak to działa” do listy links: instrukcja programu z pakersoft.com/pomoc, w języku programu. */
        fun guide(a: Activity, id: String, lang: String, dark: Boolean): Pair<String, () -> Unit> = (HOW[lang.take(2)] ?: "How it works") to {
            try { a.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://pakersoft.com/pomoc/?app=$id&lang=${lang.take(2)}&theme=${if (dark) "dark" else "light"}"))) } catch (_: Exception) { /* brak przeglądarki */ }
        }
    }
}
