package pl.paker.batteryinfo

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.content.pm.PackageManager
import android.text.Editable
import android.text.InputType
import android.text.SpannableStringBuilder
import android.text.TextWatcher
import android.text.Spanned
import android.text.style.RelativeSizeSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

class MainActivity : Activity() {

    private val teal = Color.parseColor("#00BFA5")
    private val tealDark = Color.parseColor("#00A692")
    private val head = Color.parseColor("#455A64")
    private val bg = Color.parseColor("#F4F4F4")
    private val site = "https://jkusa87-art.github.io/"
    private lateinit var loc: Locale
    private val saveRequest = 7

    private class Row(val key: String, val fn: (BatteryData) -> String?)

    private lateinit var tvState: TextView
    private lateinit var logo: ImageView
    private var logoFrame = 0
    private val logoFrames = intArrayOf(R.drawable.anim_f0, R.drawable.anim_f1, R.drawable.anim_f2, R.drawable.anim_f3)
    private lateinit var tvCurrent: TextView
    private lateinit var tvPower: TextView
    private lateinit var tvMin: TextView
    private lateinit var tvMax: TextView
    private lateinit var graph: GraphView
    private lateinit var flow: FlowView
    private lateinit var tvDir: TextView
    private val valueViews = ArrayList<Pair<Row, TextView>>()

    private var minMa: Double? = null
    private var maxMa: Double? = null
    private var last: BatteryData? = null
    private lateinit var prefs: Prefs
    private val intervals = intArrayOf(10, 30, 60, 300, 900)

    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            update()
            handler.postDelayed(this, 1000)
        }
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun n0(v: Double): String = String.format(loc, "%,d", v.roundToLong())
    private fun n1(v: Double): String = String.format(loc, "%,.1f", v)
    private fun n2(v: Double): String = String.format(loc, "%,.2f", v)

    private fun t(key: String, vararg args: Any): String = I18n.t(this, key, *args)

    private fun label(key: String): String = if (key == "Build ID") key else t(key)

    private val rows = listOf(
        Row("current") { d -> d.currentMa?.let { "${if (it > 0) "+" else ""}${n0(it)} mA" } },
        Row("avg") { d -> d.avgCurrentMa?.let { "${if (it > 0) "+" else ""}${n0(it)} mA" } },
        Row("power") { d -> d.powerW?.let { "${if (it > 0) "+" else ""}${n2(it)} W" } },
        Row("voltage") { d -> d.voltageV?.let { String.format(loc, "%.2f V", it) } },
        Row("charge") { d -> d.chargeNowMah?.let { "${n0(it)} mAh" } },
        Row("wh") { d -> d.energyWh?.let { "${n2(it)} Wh" } },

        Row("status") { d -> t(d.status) },
        Row("level") { d -> "${d.levelPct}%" },
        Row("cond") { d -> t(d.health) },
        Row("health") { d -> d.stateOfHealthPct?.let { "$it%" } },
        Row("cycles") { d -> d.cycles?.toString() },
        Row("tech") { d -> d.technology?.takeIf { it.isNotBlank() } },
        Row("full") { d -> d.fullMah?.let { "${if (d.fullIsEstimate) "≈ " else ""}${n0(it)} mAh" } },
        Row("design") { d -> d.designMah?.let { "${n0(it)} mAh" } },
        Row("temp") { d -> d.tempC?.let { String.format(loc, "%.1f °C", it) } },

        Row("charger") { d -> d.plugged?.let { if (it == "USB") it else t(it) } ?: t("disconnected") },
        Row("tfull") { d -> d.timeToFullMin?.let { "${it / 60} h ${it % 60} min" } },

        Row("phone") { _ -> Build.MANUFACTURER.replaceFirstChar { it.uppercase() } },
        Row("model") { _ -> Build.MODEL },
        Row("android") { _ -> "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})" },
        Row("Build ID") { _ -> Build.ID }
    )

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        loc = I18n.locale(this)
        window.statusBarColor = head
        window.navigationBarColor = bg

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(head)
            layoutDirection = if (I18n.isRtl(this@MainActivity)) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        }

        // ---- nagłówek ----
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(head)
            setPadding(dp(14), dp(8), dp(14), dp(8))
        }
        val titleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titleCol.addView(TextView(this).apply {
            text = "Battery & Power Info by Paker"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.DEFAULT_BOLD
        })
        logo = ImageView(this).apply {
            setImageResource(R.drawable.anim_f0)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        titleRow.addView(titleCol, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val langBtn = TextView(this).apply {
            text = "🌐 ${I18n.lang(this@MainActivity).uppercase(Locale.US)}"
            contentDescription = t("language")
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(dp(10), dp(8), dp(10), dp(8))
            setOnClickListener { chooseLanguage() }
        }
        titleRow.addView(langBtn)
        titleRow.addView(logo, LinearLayout.LayoutParams(dp(40), dp(40)))
        header.addView(titleRow)
        tvState = TextView(this).apply {
            setTextColor(Color.parseColor("#B2DFDB"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, 0)
        }
        header.addView(tvState)
        tvCurrent = TextView(this).apply {
            setTextColor(teal)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 40f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        header.addView(tvCurrent)
        tvPower = TextView(this).apply {
            setTextColor(Color.parseColor("#80CBC4"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            gravity = Gravity.CENTER
        }
        header.addView(tvPower)
        flow = FlowView(this)
        header.addView(flow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(68)).apply { topMargin = dp(6) })
        tvDir = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
        }
        header.addView(tvDir)

        val mm = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(2), 0, 0)
        }
        tvMin = TextView(this).apply {
            setTextColor(teal); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        }
        tvMax = TextView(this).apply {
            setTextColor(teal); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.END
        }
        val reset = TextView(this).apply {
            text = "✕"
            setTextColor(teal)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            setPadding(dp(10), 0, dp(10), 0)
            setOnClickListener {
                minMa = null; maxMa = null; graph.clear(); update()
            }
        }
        mm.addView(tvMin, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        mm.addView(reset)
        mm.addView(tvMax, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(mm)
        root.addView(header)

        // ---- treść ----
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(6), dp(10), dp(24))
        }
        val scroll = ScrollView(this).apply { setBackgroundColor(bg) }
        scroll.addView(content)
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        // parametry w dwóch kolumnach: mała etykieta, pod nią wartość
        var line: LinearLayout? = null
        for (r in rows) {
            val cell = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(6), dp(2), dp(6), dp(2))
            }
            cell.addView(TextView(this).apply {
                text = label(r.key)
                setTextColor(Color.parseColor("#607D8B"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                maxLines = 2
            })
            val v = TextView(this).apply {
                setTextColor(tealDark)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                typeface = Typeface.DEFAULT_BOLD
                setSingleLine()
                ellipsize = android.text.TextUtils.TruncateAt.END
            }
            cell.addView(v)
            valueViews.add(r to v)
            val current = line?.takeIf { it.childCount < 2 } ?: LinearLayout(this).also {
                it.orientation = LinearLayout.HORIZONTAL
                content.addView(it)
                line = it
            }
            current.addView(cell, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }

        content.addView(TextView(this).apply {
            text = t("graph")
            setTextColor(Color.parseColor("#607D8B"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        graph = GraphView(this)
        content.addView(graph, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(120)))

        addSettings(content)

        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(18), 0, 0)
        }
        val copy = Button(this).apply {
            text = t("copy")
            setOnClickListener { copyReport() }
        }
        val www = Button(this).apply {
            text = t("website")
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(site)))
            }
        }
        buttons.addView(copy, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        buttons.addView(www, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        content.addView(buttons)
        content.addView(Button(this).apply {
            text = t("save")
            setOnClickListener { saveReport() }
        })

        root.addView(PakerAds.view(this, "battery-info"))

        // Android 15+ rysuje aplikację pod paskami systemowymi – dodajemy marginesy
        root.setOnApplyWindowInsetsListener { v, insets ->
            val top: Int
            val bottom: Int
            if (Build.VERSION.SDK_INT >= 30) {
                val b = insets.getInsets(WindowInsets.Type.systemBars())
                top = b.top
                bottom = b.bottom
            } else {
                top = insets.systemWindowInsetTop
                bottom = insets.systemWindowInsetBottom
            }
            v.setPadding(0, top, 0, bottom)
            insets
        }

        setContentView(root)
    }

    private fun intervalLabel(sec: Int): String = if (sec < 60) "$sec s" else "${sec / 60} min"

    private fun applyMonitor() {
        val i = Intent(this, MonitorService::class.java)
        if (prefs.alertsEnabled || prefs.logEnabled) startForegroundService(i) else stopService(i)
    }

    private fun askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }

    private fun numField(value: Int, onChange: (Int) -> Unit): EditText = EditText(this).apply {
        inputType = InputType.TYPE_CLASS_NUMBER
        setText(value.toString())
        setSingleLine()
        gravity = Gravity.END
        minWidth = dp(70)
        addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                s?.toString()?.toIntOrNull()?.let(onChange)
            }
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
        })
    }

    private fun labeled(text: String, field: View): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(Color.WHITE)
        setPadding(dp(12), dp(4), dp(12), dp(4))
        addView(TextView(this@MainActivity).apply {
            this.text = text
            setTextColor(Color.parseColor("#455A64"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        addView(field)
    }

    private fun addSettings(content: LinearLayout) {
        content.addView(TextView(this).apply {
            text = t("alarms").uppercase(loc)
            setTextColor(Color.WHITE)
            setBackgroundColor(tealDark)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(12), dp(5), dp(12), dp(5))
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(14)
        })

        content.addView(CheckBox(this).apply {
            text = t("notif")
            isChecked = prefs.alertsEnabled
            setBackgroundColor(Color.WHITE)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnCheckedChangeListener { _, on ->
                prefs.alertsEnabled = on
                if (on) askNotifications()
                applyMonitor()
            }
        })
        content.addView(labeled("${t("fromcharge")} (%)", numField(prefs.highPct) { prefs.highPct = it }))
        content.addView(labeled("${t("fromdis")} (%)", numField(prefs.lowPct) { prefs.lowPct = it }))

        content.addView(CheckBox(this).apply {
            text = t("logcsv")
            isChecked = prefs.logEnabled
            setBackgroundColor(Color.WHITE)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnCheckedChangeListener { _, on ->
                prefs.logEnabled = on
                if (on) askNotifications()
                applyMonitor()
            }
        })
        val intervalBtn = Button(this).apply {
            text = intervalLabel(prefs.logIntervalSec)
            setOnClickListener {
                val idx = intervals.indexOf(prefs.logIntervalSec)
                prefs.logIntervalSec = intervals[(idx + 1) % intervals.size]
                text = intervalLabel(prefs.logIntervalSec)
            }
        }
        content.addView(labeled(t("every"), intervalBtn))

        val logButtons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        logButtons.addView(Button(this).apply {
            text = t("copylog")
            setOnClickListener {
                val log = LogStore.readTail(this@MainActivity)
                if (log == null) {
                    Toast.makeText(this@MainActivity, t("logempty"), Toast.LENGTH_SHORT).show()
                } else {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("battery-log", log))
                    Toast.makeText(this@MainActivity, t("logcopied"), Toast.LENGTH_SHORT).show()
                }
            }
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        logButtons.addView(Button(this).apply {
            text = t("clearlog")
            setOnClickListener {
                LogStore.clear(this@MainActivity)
                Toast.makeText(this@MainActivity, t("logcleared"), Toast.LENGTH_SHORT).show()
            }
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        content.addView(logButtons)
    }

    override fun onResume() {
        super.onResume()
        if (prefs.alertsEnabled || prefs.logEnabled) applyMonitor()
        handler.post(ticker)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(ticker)
    }

    private fun update() {
        val d = BatteryReader.read(this) ?: return
        last = d

        tvState.text = t(d.status).uppercase(loc)
        logoFrame = if (d.charging) (logoFrame + 1) % 4 else when {
            d.levelPct < 25 -> 0
            d.levelPct < 50 -> 1
            d.levelPct < 75 -> 2
            else -> 3
        }
        logo.setImageResource(logoFrames[logoFrame])

        val cur = d.currentMa
        if (cur != null) {
            val sign = if (cur < 0) "−" else ""
            val sb = SpannableStringBuilder("$sign${n0(abs(cur))} mA")
            val unitStart = sb.length - 2
            sb.setSpan(RelativeSizeSpan(0.5f), unitStart, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            tvCurrent.text = sb
            minMa = minMa?.let { minOf(it, cur) } ?: cur
            maxMa = maxMa?.let { maxOf(it, cur) } ?: cur
            graph.add(cur.toFloat())
        } else {
            tvCurrent.text = "—"
        }
        tvPower.text = d.powerW?.let { "${n2(abs(it))} W" } ?: ""
        tvMin.text = "min: ${minMa?.let { n0(it) } ?: "—"} mA"
        tvMax.text = "${t("max")}: ${maxMa?.let { n0(it) } ?: "—"} mA"

        updateFlow(d)

        for ((row, tv) in valueViews) {
            val s = row.fn(d)
            tv.text = s ?: "—"
            tv.setTextColor(if (s == null) Color.parseColor("#B0BEC5") else tealDark)
        }
    }

    private fun updateFlow(d: BatteryData) {
        val plugged = d.plugged != null
        val draining = !d.charging && (d.status == "discharging" || (d.currentMa ?: 0.0) < 0)
        val dir = if (d.charging) 1 else if (draining) -1 else 0
        val accent = Color.parseColor(if (d.charging) "#1DE9B6" else if (draining) "#FFA726" else "#80CBC4")
        flow.set(
            plugged, dir, d.levelPct, accent,
            t(if (plugged) "charger" else "disconnected"), t("phone"), "${t("battery")} \u2066${d.levelPct}%\u2069"
        )
        tvState.setTextColor(accent)
        tvCurrent.setTextColor(accent)
        tvDir.text = t(
            when {
                d.charging -> "fCharge"
                draining && plugged -> "fWeak"
                draining -> "fBatt"
                plugged -> "fAc"
                else -> "fUnknown"
            }
        )
    }

    private fun chooseLanguage() {
        val list = I18n.languages(this)
        val current = list.indexOfFirst { it.first == I18n.lang(this) }
        AlertDialog.Builder(this)
            .setTitle(t("language"))
            .setSingleChoiceItems(list.map { it.second }.toTypedArray(), current) { dialog, i ->
                prefs.lang = list[i].first
                dialog.dismiss()
                applyMonitor() // nazwy powiadomień w nowym języku
                recreate()
            }
            .show()
    }

    private fun reportText(): String? {
        val d = last ?: return null
        val sb = StringBuilder("Battery & Power Info by Paker\n")
        sb.append(t("report")).append(" – ")
            .append(DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, loc).format(Date())).append("\n\n")
        for (r in rows) sb.append(label(r.key)).append(": ").append(r.fn(d) ?: t("nodata")).append('\n')
        return sb.toString()
    }

    private fun copyReport() {
        val report = reportText() ?: return
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("battery-report", report))
        Toast.makeText(this, t("copied"), Toast.LENGTH_SHORT).show()
    }

    // zapis do pliku przez systemowe okno wyboru miejsca – bez uprawnień do pamięci
    private fun saveReport() {
        val name = "battery-report-${SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())}.txt"
        val i = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_TITLE, name)
        try { startActivityForResult(i, saveRequest) } catch (e: Exception) { copyReport() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data ?: return
        if (requestCode != saveRequest || resultCode != RESULT_OK) return
        val report = reportText() ?: return
        try {
            contentResolver.openOutputStream(uri, "wt")?.use { it.write(report.toByteArray(Charsets.UTF_8)) }
        } catch (e: Exception) {
            Toast.makeText(this, "✕", Toast.LENGTH_SHORT).show()
        }
    }
}
