package pl.paker.batteryinfo

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View

/** Prosty wykres historii prądu (ostatnie ~2 minuty). */
class GraphView(context: Context) : View(context) {

    private val maxPoints = 120
    private val values = ArrayList<Float>()

    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00BFA5")
        style = Paint.Style.STROKE
        strokeWidth = resources.displayMetrics.density * 2f
        strokeJoin = Paint.Join.ROUND
    }
    private val zero = Paint().apply {
        color = Color.parseColor("#CFD8DC")
        strokeWidth = resources.displayMetrics.density
    }

    fun add(v: Float) {
        values.add(v)
        if (values.size > maxPoints) values.removeAt(0)
        invalidate()
    }

    fun clear() {
        values.clear()
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (values.size < 2) return
        val w = width.toFloat()
        val h = height.toFloat()
        val pad = 8f * resources.displayMetrics.density
        val lo = minOf(0f, values.min())
        val hi = maxOf(0f, values.max())
        val span = if (hi - lo == 0f) 1f else hi - lo
        fun y(v: Float) = h - pad - (v - lo) / span * (h - 2 * pad)

        canvas.drawLine(0f, y(0f), w, y(0f), zero)
        val path = Path()
        values.forEachIndexed { idx, v ->
            val x = idx.toFloat() / (maxPoints - 1) * w
            if (idx == 0) path.moveTo(x, y(v)) else path.lineTo(x, y(v))
        }
        canvas.drawPath(path, line)
    }
}
