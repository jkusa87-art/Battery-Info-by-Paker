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

/** Standardowe menu ustawień Paker: wygląd, język i odnośniki programu. Otwiera je jedyna ikona w prawym górnym rogu. lang = język programu. */
internal class PakerSettings(private val a: Activity, private val dark: Boolean, private val lang: String = "") {
    private val d = a.resources.displayMetrics.density
    private fun dp(v: Int) = (v * d).toInt()
    private val bg = if (dark) Color.parseColor("#141414") else Color.WHITE
    private val ink = if (dark) Color.parseColor("#F1F1F1") else Color.parseColor("#1A2233")
    private val soft = if (dark) Color.parseColor("#B8B8B8") else Color.parseColor("#5D6B82")
    private val edge = if (dark) Color.parseColor("#3A3A3A") else Color.parseColor("#D5DAE3")
    private val on = if (dark) Color.parseColor("#1C2B3D") else Color.parseColor("#E3F0FF")
    private val acc = Color.parseColor("#3B9EFF")
    private val dialog = Dialog(a)

    private fun box(fill: Int, line: Int, r: Int) = GradientDrawable().apply { cornerRadius = dp(r).toFloat(); setColor(fill); if (line != 0) setStroke(dp(1), line) }
    private fun label(s: String, size: Float, color: Int, bold: Boolean = false) = TextView(a).apply { text = s; textSize = size; setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD }

    private val acct = Color.parseColor(if (dark) "#7FBEFF" else "#0B5CAD")
    /** Wybór trybu czeka, aż ktoś skończy przełączać: programy po zmianie tworzą ekran od nowa. */
    private val later = android.os.Handler(android.os.Looper.getMainLooper())

    private fun option(icon: android.graphics.Bitmap, name: String, chosen: Boolean, act: () -> Unit) = LinearLayout(a).apply {
        gravity = Gravity.CENTER_VERTICAL
        background = box(if (chosen) on else Color.TRANSPARENT, if (chosen) acc else edge, 8)
        setPadding(dp(8), dp(4), dp(6), dp(4)); isClickable = true; isFocusable = true; isSelected = chosen
        setOnFocusChangeListener { v, f -> v.background = box(if (chosen) on else Color.TRANSPARENT, if (f || chosen) acc else edge, 8) }
        addView(ImageView(a).apply { setImageBitmap(icon) }, LinearLayout.LayoutParams(dp(22), dp(22)))
        addView(label(name, 14f, ink, chosen).apply { isSingleLine = true; ellipsize = android.text.TextUtils.TruncateAt.END; setPadding(dp(8), 0, 0, 0) })
        setOnClickListener { dialog.dismiss(); act() }
    }

    /** Ikona wiersza rysowana kodem: "help", "web", "own". */
    private fun sign(kind: String): android.graphics.Bitmap {
        val n = dp(20); val b = android.graphics.Bitmap.createBitmap(n, n, android.graphics.Bitmap.Config.ARGB_8888); val c = android.graphics.Canvas(b); val k = n / 24f
        val p = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = soft; style = android.graphics.Paint.Style.STROKE; strokeWidth = 1.8f * k; strokeCap = android.graphics.Paint.Cap.ROUND }
        fun line(x: Float, y: Float, u: Float, v: Float) = c.drawLine(x * k, y * k, u * k, v * k, p)
        when (kind) {
            "help" -> { c.drawCircle(12 * k, 12 * k, 9 * k, p); c.drawText("?", 12 * k, 16.4f * k, android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = soft; textSize = 13 * k; textAlign = android.graphics.Paint.Align.CENTER; typeface = Typeface.DEFAULT_BOLD }) }
            "web" -> { line(14f, 4f, 20f, 4f); line(20f, 4f, 20f, 10f); line(20f, 4f, 11f, 13f); line(10f, 6f, 4f, 6f); line(4f, 6f, 4f, 20f); line(4f, 20f, 18f, 20f); line(18f, 20f, 18f, 14f) }
            else -> { line(4f, 7f, 13f, 7f); line(17f, 7f, 20f, 7f); line(4f, 17f, 7f, 17f); line(11f, 17f, 20f, 17f); c.drawCircle(15 * k, 7 * k, 2 * k, p); c.drawCircle(9 * k, 17 * k, 2 * k, p) }
        }
        return b
    }

    private fun row(icon: android.graphics.Bitmap, name: String, value: String, act: (ImageView, TextView) -> Unit) = LinearLayout(a).apply {
        gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(48); setPadding(dp(14), dp(6), dp(14), dp(6)); isClickable = true; isFocusable = true
        fun look(f: Boolean) = android.graphics.drawable.StateListDrawable().apply { addState(intArrayOf(android.R.attr.state_pressed), ColorDrawable(edge)); addState(intArrayOf(), ColorDrawable(if (f) on else Color.TRANSPARENT)) }
        background = look(false); setOnFocusChangeListener { v, f -> v.background = look(f) }
        val i = ImageView(a).apply { setImageBitmap(icon) }; val t = label(value, 15f, acct, true).apply { isSingleLine = true; setPadding(dp(10), 0, 0, 0) }
        addView(i, LinearLayout.LayoutParams(dp(20), dp(20)))
        addView(label(name, 15f, ink).apply { setPadding(dp(12), 0, 0, 0) }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        addView(t); setOnClickListener { act(i, t) }
    }

    /** themes: nazwy w kolejności jak w systemie, jasny, ciemny; language: null = język systemu. Menu wisi pod kołem zębatym w prawym górnym rogu. */
    fun show(title: String, close: String, themes: List<String>, theme: Int, languageTitle: String, system: String, languages: List<Pair<String, String>>, language: String?,
             links: List<Pair<String, () -> Unit>>, onTheme: (Int) -> Unit, onLanguage: (String?) -> Unit) {
        val col = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL; contentDescription = title }
        fun add(v: View) { if (col.childCount > 0) col.addView(View(a).apply { setBackgroundColor(edge) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1))); col.addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)) }
        val modes = listOf("auto", "light", "dark"); val first = theme.coerceIn(0, 2); var now = first
        fun name(i: Int) = if (i == 0) AUTO[code()] ?: "Automatic" else themes[i].replaceFirstChar { it.uppercase() }
        /* Wygląd: jeden przycisk, każde dotknięcie to następny tryb. */
        add(row(PakerIcons.theme(modes[now], dp(20), soft, false), LOOK[code()] ?: "Appearance", name(now)) { i, t ->
            now = (now + 1) % 3; i.setImageBitmap(PakerIcons.theme(modes[now], dp(20), soft, false)); t.text = name(now)
            later.removeCallbacksAndMessages(null); later.postDelayed({ if (now != first) dialog.dismiss() }, 1200)
        })
        /* Język: obecny wybór po prawej, lista dopiero po dotknięciu. */
        val grid = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(10), dp(2), dp(10), dp(6)); visibility = View.GONE }
        fun cell(x: Pair<String?, String>?) = if (x == null) View(a) else option(PakerIcons.flag(x.first ?: "", dp(22), ink), x.second, x.first == language) { onLanguage(x.first) }
        val rows = listOf(listOf<Pair<String?, String>?>(null to system)) + languages.map { it.first to it.second }.chunked(2)
        for (part in rows) grid.addView(LinearLayout(a).apply {
            addView(cell(part[0]), LinearLayout.LayoutParams(0, dp(40), 1f))
            if (part !== rows[0]) addView(cell(part.getOrNull(1)), LinearLayout.LayoutParams(0, dp(40), 1f).apply { marginStart = dp(6) })
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) })
        val current = languages.firstOrNull { it.first == language }?.second ?: SYS[code()] ?: "System"
        add(row(PakerIcons.flag("", dp(20), soft), languageTitle, "$current  ▾") { _, t ->
            val open = grid.visibility != View.VISIBLE; later.removeCallbacksAndMessages(null); grid.visibility = if (open) View.VISIBLE else View.GONE; t.text = "$current  " + if (open) "▴" else "▾"
        })
        col.addView(grid)
        links.forEachIndexed { i, (n, act) -> add(row(sign(if (n in HOW.values) "help" else if (i == links.lastIndex) "web" else "own"), n, "") { _, _ -> dialog.dismiss(); act() }) }
        dialog.setOnDismissListener { later.removeCallbacksAndMessages(null); if (now != first) onTheme(now) }
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        dialog.setContentView(ScrollView(a).apply { background = box(bg, edge, 12); clipToOutline = true; addView(col) })
        dialog.setCanceledOnTouchOutside(true)
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT)); setDimAmount(0.25f); addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setGravity(Gravity.TOP or Gravity.END); attributes = attributes.apply { x = dp(8); y = dp(56) }
            setLayout(minOf(a.resources.displayMetrics.widthPixels - dp(16), dp(320)), ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        dialog.show(); PakerPilot.attach(dialog.window)
    }

    /** Język, w którym program jest teraz pokazany (z ustawień okna), do dwóch wspólnych napisów. */
    private fun code(): String = lang.ifEmpty { a.resources.configuration.locales[0].language }.take(2)

    companion object {
        private val LOOK = mapOf("pl" to "Wygląd", "en" to "Appearance", "de" to "Design", "fr" to "Apparence", "es" to "Apariencia", "it" to "Aspetto", "pt" to "Aspeto", "nl" to "Weergave", "cs" to "Vzhled", "sk" to "Vzhľad", "uk" to "Вигляд", "ru" to "Оформление", "tr" to "Görünüm", "zh" to "外观")
        private val AUTO = mapOf("pl" to "Automatyczny", "en" to "Automatic", "de" to "Automatisch", "fr" to "Automatique", "es" to "Automática", "it" to "Automatico", "pt" to "Automático", "nl" to "Automatisch", "cs" to "Automatický", "sk" to "Automatický", "uk" to "Автоматичний", "ru" to "Автоматическое", "tr" to "Otomatik", "zh" to "自动")
        private val SYS = mapOf("pl" to "Systemu", "en" to "System", "de" to "System", "fr" to "Système", "es" to "Del sistema", "it" to "Di sistema", "pt" to "Do sistema", "nl" to "Systeem", "cs" to "Systému", "sk" to "Systému", "uk" to "Системи", "ru" to "Системы", "tr" to "Sistem", "zh" to "跟随系统")
        private val HOW = mapOf("pl" to "Jak to działa", "en" to "How it works", "de" to "So funktioniert es", "fr" to "Comment ça marche", "es" to "Cómo funciona", "it" to "Come funziona", "pt" to "Como funciona", "nl" to "Zo werkt het", "cs" to "Jak to funguje", "sk" to "Ako to funguje", "uk" to "Як це працює", "ru" to "Как это работает", "tr" to "Nasıl çalışır", "zh" to "使用方法")
        /** Odnośnik „Jak to działa” do listy links: instrukcja programu z pakersoft.com/pomoc, w języku programu. */
        fun guide(a: Activity, id: String, lang: String, dark: Boolean): Pair<String, () -> Unit> = (HOW[lang.take(2)] ?: "How it works") to {
            try { a.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://pakersoft.com/pomoc/?app=$id&lang=${lang.take(2)}&theme=${if (dark) "dark" else "light"}"))) } catch (_: Exception) { /* brak przeglądarki */ }
        }
    }
}
