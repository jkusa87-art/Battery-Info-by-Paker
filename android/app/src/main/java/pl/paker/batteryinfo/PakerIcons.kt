package pl.paker.batteryinfo

import android.graphics.Typeface
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** Standardowe przyciski Paker w prawym górnym rogu: okrągła flaga, tryb, ustawienia. Rysowane kodem, tak samo jak w innych programach Paker. */
internal object PakerIcons {
    /** Nazwa w górnej belce: „by Paker” obok, mniejszą i jaśniejszą czcionką (wzór: Czytnik PDF by Paker). */
    fun named(full: String): CharSequence {
        val at = full.lastIndexOf(" by Paker"); if (at < 1) return full
        return android.text.SpannableString(full).apply {
            val f = android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
            setSpan(android.text.style.RelativeSizeSpan(0.76f), at, full.length, f)
            setSpan(android.text.style.TypefaceSpan("sans-serif"), at, full.length, f)
            setSpan(object : android.text.style.CharacterStyle() { override fun updateDrawState(p: android.text.TextPaint) { p.isFakeBoldText = false; p.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL); p.alpha = p.alpha * 7 / 10 } }, at, full.length, f)
        }
    }

    private fun fill(color: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.FILL }
    private fun pen(color: Int, w: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = w; strokeCap = Paint.Cap.ROUND }
    private fun hex(s: String) = Color.parseColor(s)
    private fun Canvas.r(c: String, x: Float, y: Float, w: Float, h: Float) = drawRect(x, y, x + w, y + h, fill(hex(c)))
    private fun Canvas.disc(c: String, x: Float, y: Float, r: Float) = drawCircle(x, y, r, fill(hex(c)))
    private fun Canvas.ln(c: String, w: Float, a: Float, b: Float, x: Float, y: Float) = drawLine(a, b, x, y, pen(hex(c), w).apply { strokeCap = Paint.Cap.BUTT })
    private fun Canvas.poly(c: String, vararg p: Float) {
        val path = Path(); path.moveTo(p[0], p[1]); for (i in 2 until p.size step 2) path.lineTo(p[i], p[i + 1]); path.close(); drawPath(path, fill(hex(c)))
    }
    private fun Canvas.star(c: String, cx: Float, cy: Float, r: Float) {
        val p = FloatArray(20)
        for (i in 0 until 10) { val a = -Math.PI / 2 + i * Math.PI / 5; val q = if (i % 2 == 1) r * 0.4 else r.toDouble(); p[2 * i] = (cx + q * cos(a)).toFloat(); p[2 * i + 1] = (cy + q * sin(a)).toFloat() }
        poly(c, *p)
    }
    private fun Canvas.h(a: String, b: String, d: String) { r(a, 0f, 0f, 60f, 14f); r(b, 0f, 13f, 60f, 14f); r(d, 0f, 26f, 60f, 14f) }
    private fun Canvas.v(a: String, b: String, d: String) { r(a, 0f, 0f, 24f, 40f); r(b, 23f, 0f, 14f, 40f); r(d, 36f, 0f, 24f, 40f) }

    /** Flaga na polu 60 × 40; false = nie mamy flagi tego języka. */
    private fun Canvas.flag(code: String): Boolean {
        when (code) {
            "pl" -> { r("#ffffff", 0f, 0f, 60f, 20f); r("#dc143c", 0f, 20f, 60f, 20f) }
            "en" -> {
                r("#012169", 0f, 0f, 60f, 40f)
                ln("#ffffff", 8f, 0f, 0f, 60f, 40f); ln("#ffffff", 8f, 60f, 0f, 0f, 40f); ln("#c8102e", 3f, 0f, 0f, 60f, 40f); ln("#c8102e", 3f, 60f, 0f, 0f, 40f)
                ln("#ffffff", 13f, 30f, 0f, 30f, 40f); ln("#ffffff", 13f, 0f, 20f, 60f, 20f); ln("#c8102e", 7f, 30f, 0f, 30f, 40f); ln("#c8102e", 7f, 0f, 20f, 60f, 20f)
            }
            "de" -> h("#000000", "#dd0000", "#ffce00")
            "fr" -> v("#0055a4", "#ffffff", "#ef4135")
            "es" -> { r("#c60b1e", 0f, 0f, 60f, 40f); r("#ffc400", 0f, 10f, 60f, 20f) }
            "it" -> v("#009246", "#ffffff", "#ce2b37")
            "pt" -> { r("#ff0000", 0f, 0f, 60f, 40f); r("#006600", 0f, 0f, 24f, 40f); disc("#ffd400", 24f, 20f, 7f); disc("#ffffff", 24f, 20f, 4f) }
            "nl" -> h("#ae1c28", "#ffffff", "#21468b")
            "cs" -> { r("#ffffff", 0f, 0f, 60f, 20f); r("#d7141a", 0f, 20f, 60f, 20f); poly("#11457e", 0f, 0f, 34f, 20f, 0f, 40f) }
            "sk" -> {
                h("#ffffff", "#0b4ea2", "#ee1c25")
                poly("#ffffff", 19f, 8f, 33f, 8f, 33f, 22.5f, 26f, 31f, 19f, 22.5f); poly("#ee1c25", 20f, 9f, 32f, 9f, 32f, 22f, 26f, 30f, 20f, 22f)
                ln("#ffffff", 2.2f, 26f, 12f, 26f, 25f); ln("#ffffff", 2.2f, 22f, 17f, 30f, 17f)
            }
            "uk" -> { r("#0057b7", 0f, 0f, 60f, 20f); r("#ffd700", 0f, 20f, 60f, 20f) }
            "ru" -> h("#ffffff", "#0039a6", "#d52b1e")
            "tr" -> { r("#e30a17", 0f, 0f, 60f, 40f); disc("#ffffff", 27f, 20f, 10f); disc("#e30a17", 30f, 20f, 8f); star("#ffffff", 38f, 20f, 5f) }
            "zh" -> { r("#de2910", 0f, 0f, 60f, 40f); star("#ffde00", 22f, 13f, 7f); star("#ffde00", 33f, 5f, 2.2f); star("#ffde00", 37f, 11f, 2.2f); star("#ffde00", 37f, 18f, 2.2f); star("#ffde00", 33f, 24f, 2.2f) }
            else -> return false
        }
        return true
    }

    private fun button(size: Int, ring: Boolean = true, draw: (Canvas, Float) -> Unit): Bitmap {
        val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); val c = Canvas(b); val s = size / 36f
        draw(c, s)
        if (ring) c.drawCircle(size / 2f, size / 2f, 17f * s, pen(Color.argb(150, 127, 127, 127), 2f * s))
        return b
    }

    /** Okrągła flaga; język bez flagi = globus. */
    fun flag(code: String, size: Int, ink: Int): Bitmap = button(size) { c, s ->
        c.save(); c.clipPath(Path().apply { addCircle(18f * s, 18f * s, 17f * s, Path.Direction.CW) }); c.scale(s * 0.85f, s * 0.85f); c.translate(-8.8f, 1.2f)
        val ok = c.flag(code); c.restore()
        if (!ok) { val p = pen(ink, 1.6f * s); c.drawCircle(18f * s, 18f * s, 9f * s, p); c.drawOval(RectF(14f * s, 9f * s, 22f * s, 27f * s), p); c.drawLine(9f * s, 18f * s, 27f * s, 18f * s, p) }
    }

    /** "auto" = pół koła (jak system), "light" = słońce, "dark" = księżyc. */
    fun theme(mode: String, size: Int, ink: Int, ring: Boolean = true): Bitmap = button(size, ring) { c, s ->
        val m = if (ring) 8f else 3f; c.save(); c.translate(m * s, m * s); val k = s * (36f - 2 * m) / 24f; val f = fill(ink); val p = pen(ink, max(1.6f, 2f * k))
        when (mode) {
            "light" -> { c.drawCircle(12 * k, 12 * k, 4.5f * k, f); for (i in 0 until 8) { val a = i * Math.PI / 4; c.drawLine((12 * k + cos(a) * 7.5 * k).toFloat(), (12 * k + sin(a) * 7.5 * k).toFloat(), (12 * k + cos(a) * 10 * k).toFloat(), (12 * k + sin(a) * 10 * k).toFloat(), p) } }
            "dark" -> { val l = c.saveLayer(0f, 0f, 24 * k, 24 * k, null); c.drawCircle(12 * k, 12 * k, 8.5f * k, f); c.drawCircle(16.5f * k, 9 * k, 7.5f * k, Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }); c.restoreToCount(l) }
            else -> { c.drawCircle(12 * k, 12 * k, 9 * k, p); c.drawArc(RectF(3 * k, 3 * k, 21 * k, 21 * k), 90f, 180f, true, f) }
        }
        c.restore()
    }

    fun gear(size: Int, ink: Int): Bitmap = button(size) { c, s ->
        val path = Path().apply { fillType = Path.FillType.EVEN_ODD }; val m = 18f * s; val ro = 9.6f * s; val ri = 7.2f * s
        for (i in 0 until 8) { val t = i * Math.PI / 4; listOf(-0.30 to ri, -0.19 to ro, 0.19 to ro, 0.30 to ri).forEachIndexed { k, (a, r) ->
            val x = (m + r * cos(t + a)).toFloat(); val y = (m + r * sin(t + a)).toFloat(); if (i == 0 && k == 0) path.moveTo(x, y) else path.lineTo(x, y) } }
        path.close(); val p = pen(ink, 1.5f * s).apply { strokeJoin = Paint.Join.ROUND; pathEffect = android.graphics.CornerPathEffect(2.2f * s) }
        c.drawPath(path, p); c.drawCircle(m, m, 2.6f * s, pen(ink, 1.5f * s))
    }
}
