package pl.paker.batteryinfo

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.os.SystemClock
import android.view.View

/** Schemat przepływu prądu: ładowarka – telefon – bateria, ze strzałkami w kierunku przepływu. */
class FlowView(context: Context) : View(context) {

    private var plugged = false
    private var chargerLabel = ""
    private var deviceLabel = ""
    private var batteryLabel = ""
    private var batteryDir = 0 // 1 = do baterii, -1 = z baterii, 0 = bez przepływu
    private var level: Int? = null
    private var accent = Color.parseColor("#80CBC4")

    private val dp = resources.displayMetrics.density
    private val icon = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.2f * resources.displayMetrics.density
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        textSize = 12f * resources.displayMetrics.scaledDensity
    }

    fun set(plugged: Boolean, batteryDir: Int, level: Int?, accent: Int, charger: String, device: String, battery: String) {
        chargerLabel = charger
        deviceLabel = device
        batteryLabel = battery
        this.plugged = plugged
        this.batteryDir = batteryDir
        this.level = level?.coerceIn(0, 100)
        this.accent = accent
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val cy = 26 * dp
        val xAc = 40 * dp
        val xPhone = w / 2
        val xBat = w - 40 * dp

        // ładowarka (wtyczka)
        icon.color = if (plugged) Color.WHITE else Color.argb(80, 255, 255, 255)
        canvas.drawLine(xAc - 6 * dp, cy - 18 * dp, xAc - 6 * dp, cy - 9 * dp, icon)
        canvas.drawLine(xAc + 6 * dp, cy - 18 * dp, xAc + 6 * dp, cy - 9 * dp, icon)
        val plug = Path().apply {
            moveTo(xAc - 12 * dp, cy - 9 * dp)
            lineTo(xAc + 12 * dp, cy - 9 * dp)
            lineTo(xAc + 12 * dp, cy)
            quadTo(xAc + 10 * dp, cy + 10 * dp, xAc, cy + 11 * dp)
            quadTo(xAc - 10 * dp, cy + 10 * dp, xAc - 12 * dp, cy)
            close()
        }
        canvas.drawPath(plug, icon)
        canvas.drawLine(xAc, cy + 11 * dp, xAc, cy + 18 * dp, icon)
        label(canvas, chargerLabel, xAc, cy, icon.color)

        // telefon
        icon.color = Color.WHITE
        canvas.drawRoundRect(xPhone - 11 * dp, cy - 19 * dp, xPhone + 11 * dp, cy + 19 * dp, 4 * dp, 4 * dp, icon)
        canvas.drawLine(xPhone - 3 * dp, cy + 14 * dp, xPhone + 3 * dp, cy + 14 * dp, icon)
        label(canvas, deviceLabel, xPhone, cy, Color.WHITE)

        // bateria z poziomem
        fill.color = Color.parseColor("#00BFA5")
        level?.let { canvas.drawRect(xBat - 17 * dp, cy - 8 * dp, xBat - 17 * dp + 30 * dp * it / 100f, cy + 8 * dp, fill) }
        canvas.drawRoundRect(xBat - 20 * dp, cy - 11 * dp, xBat + 16 * dp, cy + 11 * dp, 3 * dp, 3 * dp, icon)
        canvas.drawLine(xBat + 20 * dp, cy - 5 * dp, xBat + 20 * dp, cy + 5 * dp, icon)
        label(canvas, batteryLabel, xBat, cy, Color.WHITE)

        link(canvas, xAc + 28 * dp, xPhone - 24 * dp, cy, if (plugged) 1 else 0)
        link(canvas, xPhone + 24 * dp, xBat - 30 * dp, cy, batteryDir)

        if (plugged || batteryDir != 0) postInvalidateDelayed(40)
    }

    private fun label(canvas: Canvas, s: String, x: Float, cy: Float, color: Int) {
        text.color = color
        val size = text.textSize
        val max = width / 3f - 4 * dp
        val w = text.measureText(s)
        if (w > max) text.textSize = size * max / w
        val half = text.measureText(s) / 2
        canvas.drawText(s, x.coerceIn(half, maxOf(half, width - half)), cy + 36 * dp, text)
        text.textSize = size
    }

    private fun link(canvas: Canvas, from: Float, to: Float, y: Float, dir: Int) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 4 * dp
            color = if (dir == 0) Color.argb(40, 255, 255, 255) else accent
        }
        val path = Path().apply { moveTo(from, y); lineTo(to, y) }
        if (dir != 0) {
            val period = 18 * dp
            val shift = (SystemClock.uptimeMillis() % 600) / 600f * period
            p.pathEffect = DashPathEffect(floatArrayOf(10 * dp, 8 * dp), if (dir > 0) period - shift else shift)
        }
        canvas.drawPath(path, p)
        if (dir == 0) return
        val tip = if (dir > 0) to + 8 * dp else from - 8 * dp
        val base = if (dir > 0) to - 2 * dp else from + 2 * dp
        fill.color = accent
        canvas.drawPath(Path().apply {
            moveTo(tip, y); lineTo(base, y - 7 * dp); lineTo(base, y + 7 * dp); close()
        }, fill)
    }
}
