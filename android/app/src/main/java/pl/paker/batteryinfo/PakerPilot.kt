package pl.paker.batteryinfo

import android.app.Activity
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.webkit.WebView
import android.widget.AbsListView
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import android.widget.TextView

/** Pilot telewizora – wspólna obsługa dla programów Paker z oknem budowanym w kodzie (odpowiednik PakerPilot.cs i paker-pilot.js).
 *  Rysuje pomarańczową ramkę wokół zaznaczonego elementu i pilnuje, żeby strzałki zawsze miały dokąd przejść. */
object PakerPilot {
    private const val RING = 0x7E50414B
    private val ARROWS = setOf(KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT)

    /** Raz dla okna (Activity.window albo Dialog.window), po ustawieniu zawartości. */
    fun attach(window: Window?) {
        val decor = window?.decorView as? ViewGroup ?: return
        if (decor.getTag(RING) != null) return
        decor.setTag(RING, true)
        val d = decor.resources.displayMetrics.density
        val ring = GradientDrawable().apply { cornerRadius = 12 * d; setColor(Color.TRANSPARENT); setStroke((3 * d).toInt(), Color.parseColor("#F97316")); setBounds(0, 0, 0, 0) }
        val gap = GradientDrawable().apply { cornerRadius = 10 * d; setColor(Color.TRANSPARENT); setStroke((2 * d).toInt(), Color.WHITE); setBounds(0, 0, 0, 0) } // ramkę widać też na pomarańczowym przycisku
        decor.overlay.add(ring); decor.overlay.add(gap)
        val was = Rect()
        decor.viewTreeObserver.addOnPreDrawListener {
            val now = Rect()
            var v = decor.findFocus()
            (v as? AbsListView)?.selectedView?.let { v = it }
            val f = v
            if (f != null && !decor.isInTouchMode && f.isShown && f !is WebView && !whole(decor, f)) {
                f.getDrawingRect(now)
                try { decor.offsetDescendantRectToMyCoords(f, now); now.inset((-3 * d).toInt(), (-3 * d).toInt()) } catch (_: IllegalArgumentException) { now.setEmpty() }
            }
            if (now != was) { was.set(now); ring.bounds = now; gap.bounds = Rect(now).apply { if (!isEmpty) inset((3 * d).toInt(), (3 * d).toInt()) }; decor.invalidate() }
            true
        }
        prepare(decor)
    }

    /** Z Activity.dispatchKeyEvent: true = klawisz obsłużony. */
    fun key(a: Activity, e: KeyEvent, first: View? = null): Boolean {
        if (e.action != KeyEvent.ACTION_DOWN || e.keyCode !in ARROWS) return false
        val decor = a.window?.decorView as? ViewGroup ?: return false
        prepare(decor)
        val v = decor.findFocus()
        if (v is WebView || (v != null && v.isShown && !whole(decor, v))) return false
        val to = first?.takeIf { it.isShown } ?: first(decor) ?: return false
        return to.requestFocus()
    }

    /** Zaznaczone całe tło nie ma sąsiadów, więc strzałki by nie działały. */
    private fun whole(decor: ViewGroup, v: View) = v === decor || (v is ViewGroup && v !is AbsListView && v !is WebView && v.width.toLong() * v.height > decor.width.toLong() * decor.height * 6 / 10)

    private fun first(g: ViewGroup): View? {
        for (i in 0 until g.childCount) {
            val c = g.getChildAt(i) ?: continue
            if (c.visibility != View.VISIBLE) continue
            if (c.isFocusable && c.isEnabled && c !is EditText && c !is ScrollView && c !is HorizontalScrollView && (c !is ViewGroup || c.isClickable || c is AbsListView)) return c
            if (c is ViewGroup) first(c)?.let { return it }
        }
        return null
    }

    /** Każdy przycisk da się zaznaczyć, a klikalna karta nie zasłania przycisków, które ma w środku. */
    private fun prepare(v: View): Boolean {
        var inside = false
        if (v is ViewGroup && v !is AbsListView && v !is WebView) for (i in 0 until v.childCount) if (prepare(v.getChildAt(i))) inside = true
        if (inside) { if (v.isClickable && v.isFocusable) v.isFocusable = false; return true }
        if (v.isClickable && v.isEnabled && !v.isFocusable && v.visibility == View.VISIBLE) v.isFocusable = true
        return v.isFocusable && v.isClickable
    }
}

/** Koperta rysowana dokładnie na środku pola (znak z czcionki leżał za nisko). Kolor bierze z napisu. */
class PakerEnvelope(private val owner: TextView, private val size: Float) : Drawable() {
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeJoin = Paint.Join.ROUND; strokeCap = Paint.Cap.ROUND }
    override fun draw(c: Canvas) {
        val s = size / 24f; val x = bounds.exactCenterX() - size / 2; val y = bounds.exactCenterY() - size / 2
        pen.color = owner.currentTextColor; pen.strokeWidth = 1.8f * s
        c.drawRoundRect(x + 3 * s, y + 5.5f * s, x + 21 * s, y + 18.5f * s, 2 * s, 2 * s, pen)
        c.drawPath(Path().apply { moveTo(x + 3.8f * s, y + 7 * s); lineTo(x + 12 * s, y + 13 * s); lineTo(x + 20.2f * s, y + 7 * s) }, pen)
    }
    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(filter: ColorFilter?) {}
    @Deprecated("Wymagane przez Drawable") override fun getOpacity() = PixelFormat.TRANSLUCENT
}
