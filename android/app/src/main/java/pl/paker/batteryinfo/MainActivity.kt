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
    /** Pilot telewizora i klawiatura: strzałki chodzą po przyciskach. */
    override fun dispatchKeyEvent(e: android.view.KeyEvent) = PakerPilot.key(this, e) || super.dispatchKeyEvent(e)


    // wspólna paleta Paker (STANDARD.md)
    private val acc = Color.parseColor("#F97316")
    private val onAcc = Color.parseColor("#101828")
    private val acct get() = Color.parseColor(if (dark) "#FDBA74" else "#9A3412")
    private var dark = false
    private var openAlarms: () -> Unit = {}
    private val bg get() = Color.parseColor(if (dark) "#0B101B" else "#F6F7FA")
    private val card get() = if (dark) Color.parseColor("#141B2A") else Color.WHITE
    private val edge get() = Color.parseColor(if (dark) "#263147" else "#E1E6EE")
    private val hair get() = Color.parseColor(if (dark) "#1F283A" else "#EEF1F7")
    private val site = "https://pakersoft.com/"
    private lateinit var loc: Locale
    private val saveRequest = 7

    private class Row(val key: String, val fn: (BatteryData) -> String?)

    private var arrange: () -> Unit = {}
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

    private lateinit var devicesBox: LinearLayout
    private lateinit var tvCondition: TextView
    private var devicesAt = 0L
    private var minMa: Double? = null
    private var maxMa: Double? = null
    private var last: BatteryData? = null
    private lateinit var prefs: Prefs
    private val intervals = intArrayOf(10, 30, 60, 300, 900)

    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            update()
            if (android.os.SystemClock.elapsedRealtime() - devicesAt >= 10_000) showDevices()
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
        Row("level") { d -> d.levelPct?.let { "$it%" } },
        Row("cond") { d -> t(d.health) },
        Row("health") { d -> Condition.healthPct(d)?.let { p -> listOfNotNull("${n0(p)}%", Condition.short(d) { t(it) }).joinToString(" · ") } },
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
        dark = when (prefs.theme) { "dark" -> true; "light" -> false; else -> systemDark(resources.configuration) }
        loc = I18n.locale(this)
        window.statusBarColor = if (!dark && Build.VERSION.SDK_INT < 23) Color.parseColor("#4B5870") else card // starszy Android ma tam tylko białe ikony
        window.navigationBarColor = if (!dark && Build.VERSION.SDK_INT < 26) Color.BLACK else bg
        if (!dark) window.decorView.systemUiVisibility = (if (Build.VERSION.SDK_INT >= 23) View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR else 0) or (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(card)
            layoutDirection = if (I18n.isRtl(this@MainActivity)) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        }

        // ---- nagłówek ----
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(card)
            setPadding(dp(12), dp(2), dp(12), dp(2))
        }
        val flowBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(card)
        }
        val titleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(40)
        }
        val titleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titleCol.addView(TextView(this).apply {
            text = PakerIcons.named(x("app"))
            setTextColor(ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
            typeface = Typeface.DEFAULT_BOLD
        })
        titleCol.addView(TextView(this).apply {
            text = x("tagline"); setTextColor(inkSoft); setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
        })
        logo = ImageView(this).apply {
            setImageResource(R.drawable.anim_f0)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        titleRow.addView(logo, LinearLayout.LayoutParams(dp(32), dp(32)).apply { marginEnd = dp(10) })
        titleRow.addView(titleCol, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val icon = dp(36)
        titleRow.addView(corner(PakerIcons.gear(icon, ink), x("settings")) { showSettings() }, LinearLayout.LayoutParams(icon, icon).apply { marginStart = dp(8) })
        header.addView(titleRow)
        tvState = TextView(this).apply {
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, 0)
        }
        flowBox.addView(tvState)
        tvCurrent = TextView(this).apply {
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 40f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        flowBox.addView(tvCurrent)
        tvPower = TextView(this).apply {
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            gravity = Gravity.CENTER
        }
        flowBox.addView(tvPower)
        flow = FlowView(this, ink, edge)
        flowBox.addView(flow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(68)).apply { topMargin = dp(6) })
        tvDir = TextView(this).apply {
            setTextColor(ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
        }
        flowBox.addView(tvDir)

        val mm = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(2), 0, 0)
        }
        tvMin = TextView(this).apply {
            setTextColor(inkSoft); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        }
        tvMax = TextView(this).apply {
            setTextColor(inkSoft); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.END
        }
        val reset = TextView(this).apply {
            text = "✕"
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            setPadding(dp(10), 0, dp(10), 0)
            setOnClickListener {
                minMa = null; maxMa = null; graph.clear(); update()
            }
        }
        mm.addView(tvMin, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        mm.addView(reset)
        mm.addView(tvMax, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        flowBox.addView(mm)
        root.addView(header)
        val body = LinearLayout(this)
        body.addView(flowBox)
        root.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        // ---- treść ----
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(6), dp(10), dp(24))
        }
        val scroll = ScrollView(this).apply { setBackgroundColor(bg) }
        scroll.addView(content)
        body.addView(scroll)
        // urządzenia, wykres, alarmy i raport: na telefonie pod parametrami, na telewizorze w trzeciej kolumnie
        devicesBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(6), dp(8), dp(6), dp(8))
        }
        val more = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        more.addView(devicesBox)
        val moreScroll = ScrollView(this).apply { setBackgroundColor(bg); visibility = View.GONE }
        body.addView(moreScroll)
        // pionowo: wskaźniki nad parametrami; bokiem: cienka belka, po lewej wskaźniki, po prawej parametry;
        // telewizor: trzy kolumny – wskaźniki, parametry, a obok urządzenia, wykres i alarmy
        arrange = {
            val wide = PakerAds.wide(this)
            val side = wide || PakerAds.sideways(this)
            val match = ViewGroup.LayoutParams.MATCH_PARENT
            header.setPadding(dp(if (wide) 28 else 12), dp(if (side) 2 else 6), dp(if (wide) 28 else 12), dp(if (side) 2 else 6)) // telewizory obcinają krawędzie obrazu
            logo.layoutParams = logo.layoutParams.apply { width = dp(if (side) 30 else 32); height = width }
            body.orientation = if (side) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            flowBox.gravity = if (side) Gravity.CENTER_VERTICAL else Gravity.TOP
            flowBox.setPadding(dp(if (wide) 28 else 14), 0, dp(14), dp(if (side) 4 else 8))
            flowBox.layoutParams = if (side) LinearLayout.LayoutParams(0, match, 1f) else LinearLayout.LayoutParams(match, ViewGroup.LayoutParams.WRAP_CONTENT)
            scroll.layoutParams = if (side) LinearLayout.LayoutParams(0, match, if (wide) 1f else 1.15f) else LinearLayout.LayoutParams(match, 0, 1f)
            val place: ViewGroup = if (wide) moreScroll else content
            if (more.parent !== place) { (more.parent as? ViewGroup)?.removeView(more); place.addView(more) }
            moreScroll.visibility = if (wide) View.VISIBLE else View.GONE
            moreScroll.layoutParams = LinearLayout.LayoutParams(0, match, 1f)
            more.setPadding(dp(if (wide) 6 else 0), dp(if (wide) 6 else 0), dp(if (wide) 28 else 0), dp(if (wide) 16 else 0))
        }

        // delikatne ostrzeżenie o zużytej baterii, nad parametrami
        tvCondition = TextView(this).apply {
            setTextColor(ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            visibility = View.GONE
        }
        content.addView(tvCondition, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) })

        // parametry w dwóch kolumnach: mała etykieta, pod nią wartość
        var line: LinearLayout? = null
        for (r in rows) {
            val cell = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(6), dp(2), dp(6), dp(2))
            }
            cell.addView(TextView(this).apply {
                text = label(r.key)
                setTextColor(inkSoft)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                maxLines = 2
            })
            val v = TextView(this).apply {
                setTextColor(ink)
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

        showDevices()

        more.addView(TextView(this).apply {
            text = t("graph")
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        graph = GraphView(this)
        more.addView(graph, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(120)))

        addSettings(more)

        // raport: trzy równe, zaokrąglone przyciski w jednym rzędzie
        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(14), 0, 0)
        }
        buttons.addView(pill(t("copy"), true) { copyReport() }, rowLp(0))
        buttons.addView(pill(t("save"), true) { saveReport() }, rowLp(dp(8)))
        buttons.addView(pill(t("website"), false) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(site)))
        }, rowLp(dp(8)))
        more.addView(buttons)
        arrange()

        val ads = PakerAds.view(this, "battery-info", dark).apply { setBackgroundColor(bg); if (PakerAds.wide(this@MainActivity)) setPadding(dp(16), 0, dp(20), dp(6)) }
        root.addView(ads)
        root.clipToPadding = false

        // Android 15+ rysuje aplikację pod paskami systemowymi – dodajemy marginesy
        root.setOnApplyWindowInsetsListener { v, insets ->
            val top: Int
            val bottom: Int
            var left = insets.systemWindowInsetLeft
            var right = insets.systemWindowInsetRight
            if (Build.VERSION.SDK_INT >= 30) {
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                left = b.left; right = b.right
                top = b.top
                bottom = b.bottom
            } else {
                top = insets.systemWindowInsetTop
                bottom = insets.systemWindowInsetBottom
            }
            v.setPadding(left, top, right, bottom)
            PakerAds.edge(ads, left, right)
            insets
        }

        setContentView(root)

        PakerPilot.attach(window)
        PakerWersja.check(this, "battery-info", I18n.lang(this))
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

    private val ink get() = Color.parseColor(if (dark) "#F3F6FB" else "#101828")
    private val inkSoft get() = Color.parseColor(if (dark) "#B3BFD3" else "#4B5870")

    private fun rounded(fill: Int, stroke: Int = 0, r: Int = 12): android.graphics.drawable.GradientDrawable =
        android.graphics.drawable.GradientDrawable().apply {
            cornerRadius = dp(r).toFloat()
            setColor(fill)
            if (stroke != 0) setStroke(dp(1), stroke)
        }

    private fun rowLp(start: Int) = LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = start }

    /** Zaokrąglony przycisk: wypełniony (pomarańcz Paker) albo obrysowany. */
    private fun pill(label: String, filled: Boolean, onClick: () -> Unit): TextView = TextView(this).apply {
        text = label
        gravity = Gravity.CENTER
        maxLines = 2
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(6), 0, dp(6), 0)
        setTextColor(if (filled) onAcc else acct)
        val shape = if (filled) rounded(acc, r = 24) else rounded(card, acc, 24)
        background = android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(Color.parseColor("#33F97316")), shape, null
        )
        isClickable = true
        setOnClickListener { onClick() }
    }

    private fun numField(value: Int, onChange: (Int) -> Unit): EditText = EditText(this).apply {
        inputType = InputType.TYPE_CLASS_NUMBER
        setText(value.toString())
        setSingleLine()
        gravity = Gravity.CENTER
        setTextColor(ink)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        typeface = Typeface.DEFAULT_BOLD
        background = rounded(hair, r = 10)
        setPadding(dp(8), dp(6), dp(8), dp(6))
        minWidth = dp(64)
        filters = arrayOf(android.text.InputFilter.LengthFilter(3))
        addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                s?.toString()?.toIntOrNull()?.takeIf { it in 1..100 }?.let(onChange)
            }
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
        })
    }

    /** Próg w procentach: na telefonie pole do wpisania, na telewizorze lista do wybrania pilotem, bez klawiatury. */
    private fun percent(value: Int, range: IntRange, onChange: (Int) -> Unit): View {
        if (!PakerAds.wide(this)) return numField(value, onChange)
        var now = value
        return pill("$now%  ▾", false) {}.apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            setOnClickListener {
                val all = (range.step(5).toList() + now).distinct().sorted()
                dialog().setSingleChoiceItems(all.map { "$it%" }.toTypedArray(), all.indexOf(now)) { d, i ->
                    now = all[i]; text = "$now%  ▾"; onChange(now); d.dismiss()
                }.show().listView.setSelection(all.indexOf(now))
            }
        }
    }

    /** Wiersz: tekst po lewej, kontrolka po prawej (ciemny tekst na białym – czytelny w każdym motywie telefonu). */
    private fun line(text: String, field: View, sub: Boolean = false): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(52)
        setPadding(dp(if (sub) 28 else 14), dp(4), dp(14), dp(4))
        addView(TextView(this@MainActivity).apply {
            this.text = text
            setTextColor(if (sub) inkSoft else ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (sub) 14f else 15f)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(10) })
        addView(field)
    }

    private fun toggle(on: Boolean, onChange: (Boolean) -> Unit): android.widget.Switch = android.widget.Switch(this).apply {
        isChecked = on
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        thumbTintList = android.content.res.ColorStateList(states, intArrayOf(acc, Color.parseColor("#FAFAFA")))
        trackTintList = android.content.res.ColorStateList(states, intArrayOf(Color.parseColor("#80F97316"), Color.parseColor("#B0BEC5")))
        setOnCheckedChangeListener { _, v -> onChange(v) }
    }

    private fun divider(): View = View(this).apply { setBackgroundColor(hair) }

    private fun dim(views: List<View>, on: Boolean) = views.forEach { it.alpha = if (on) 1f else 0.4f; setEnabledDeep(it, on) }

    private fun setEnabledDeep(v: View, on: Boolean) {
        v.isEnabled = on
        if (v is ViewGroup) for (i in 0 until v.childCount) setEnabledDeep(v.getChildAt(i), on)
    }

    /** Alarmy i dziennik: zwijana karta, domyślnie zwinięta – na telefonie nie zajmuje miejsca, gdy niepotrzebna. */
    private fun addSettings(content: LinearLayout) {
        val surface = card
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(surface, edge)
            clipToOutline = true
        }
        content.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(14)
        })

        val summary = TextView(this).apply {
            setTextColor(acct)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
        }
        val chevron = TextView(this).apply {
            text = "▾"
            setTextColor(inkSoft)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setPadding(dp(10), 0, 0, 0)
        }
        val headRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            setPadding(dp(14), dp(4), dp(14), dp(4))
            addView(TextView(this@MainActivity).apply {
                text = "🔔  " + t("alarms")
                setTextColor(ink)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
                typeface = Typeface.DEFAULT_BOLD
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(summary)
            addView(chevron)
        }
        card.addView(headRow)

        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
        card.addView(body)

        fun refreshSummary() {
            val parts = ArrayList<String>()
            if (prefs.alertsEnabled) parts.add("${prefs.highPct}% · ${prefs.lowPct}%")
            if (prefs.logEnabled) parts.add("CSV")
            summary.text = parts.joinToString("  ·  ")
        }
        refreshSummary()
        openAlarms = {
            if (body.visibility != View.VISIBLE) headRow.performClick()
            card.post { card.requestRectangleOnScreen(android.graphics.Rect(0, 0, card.width, card.height)) }
        }
        headRow.setOnClickListener {
            val open = body.visibility != View.VISIBLE
            body.visibility = if (open) View.VISIBLE else View.GONE
            chevron.text = if (open) "▴" else "▾"
        }

        // powiadomienia o poziomie baterii
        body.addView(divider(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)))
        val high = line("${t("fromcharge")} (%)", percent(prefs.highPct, 50..100) { prefs.highPct = it; refreshSummary() }, sub = true)
        val low = line("${t("fromdis")} (%)", percent(prefs.lowPct, 5..50) { prefs.lowPct = it; refreshSummary() }, sub = true)
        body.addView(line(t("notif"), toggle(prefs.alertsEnabled) { on ->
            prefs.alertsEnabled = on
            if (on) askNotifications()
            applyMonitor()
            dim(listOf(high, low), on)
            refreshSummary()
        }))
        body.addView(high)
        body.addView(low)
        dim(listOf(high, low), prefs.alertsEnabled)

        // dziennik CSV
        body.addView(divider(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)).apply { topMargin = dp(6) })
        val intervalChip = pill(intervalLabel(prefs.logIntervalSec) + "  ▾", false) {}.apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(dp(16), dp(8), dp(16), dp(8))
        }
        intervalChip.setOnClickListener {
            dialog()
                .setTitle(t("every"))
                .setSingleChoiceItems(intervals.map { intervalLabel(it) }.toTypedArray(), intervals.indexOf(prefs.logIntervalSec)) { d, i ->
                    prefs.logIntervalSec = intervals[i]
                    intervalChip.text = intervalLabel(prefs.logIntervalSec) + "  ▾"
                    d.dismiss()
                }
                .show()
        }
        val every = line(t("every"), intervalChip, sub = true)
        val logButtons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(14), dp(6), dp(14), dp(14))
        }
        logButtons.addView(pill(t("copylog"), false) {
            val log = LogStore.readTail(this@MainActivity)
            if (log == null) {
                Toast.makeText(this@MainActivity, t("logempty"), Toast.LENGTH_SHORT).show()
            } else {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("battery-log", log))
                Toast.makeText(this@MainActivity, t("logcopied"), Toast.LENGTH_SHORT).show()
            }
        }, rowLp(0))
        logButtons.addView(pill(t("clearlog"), false) {
            LogStore.clear(this@MainActivity)
            Toast.makeText(this@MainActivity, t("logcleared"), Toast.LENGTH_SHORT).show()
        }, rowLp(dp(8)))
        body.addView(line(t("logcsv"), toggle(prefs.logEnabled) { on ->
            prefs.logEnabled = on
            if (on) askNotifications()
            applyMonitor()
            dim(listOf(every), on)
            refreshSummary()
        }))
        body.addView(every)
        body.addView(logButtons)
        dim(listOf(every), prefs.logEnabled)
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
            d.levelPct == null -> 0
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
            tv.setTextColor(if (s == null) Color.parseColor(if (dark) "#8290A8" else "#75819A") else if (row.key == "health" && (Condition.bad(d) || Condition.worn(d))) warnColor(d) else ink)
        }
        showCondition(d)
    }

    private fun warnColor(d: BatteryData) = Color.parseColor(if (Condition.bad(d)) (if (dark) "#FF8A80" else "#B3261E") else (if (dark) "#FFB74D" else "#945600"))

    private fun showCondition(d: BatteryData) {
        val text = Condition.text(d) { k, a -> t(k, a) }
        tvCondition.visibility = if (text == null) View.GONE else View.VISIBLE
        if (text == null || tvCondition.text.toString() == text) return
        tvCondition.text = text
        tvCondition.background = rounded(card, warnColor(d), 10)
    }

    /** Podłączone urządzenia Bluetooth; bez zgody zamiast listy jest przycisk, który o nią prosi. */
    private fun showDevices() {
        devicesAt = android.os.SystemClock.elapsedRealtime()
        // lista odświeża się co 10 s; bez przycisku, na którym stoi pilot, ramka uciekałaby w inne miejsce
        if (devicesBox.hasFocus() && !DeviceReader.allowed(this)) return
        devicesBox.removeAllViews()
        if (!DeviceReader.hasBluetooth(this)) return
        devicesBox.addView(TextView(this).apply {
            text = t("dev"); setTextColor(inkSoft); setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        if (!DeviceReader.allowed(this)) {
            devicesBox.addView(pill(t("devperm"), false) {
                if (prefs.askedBluetooth && !shouldShowRequestPermissionRationale(Manifest.permission.BLUETOOTH_CONNECT)) {
                    // odmowa na stałe: system nie pokaże już pytania, więc otwieramy ustawienia programu
                    try { startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } catch (_: Exception) { }
                } else {
                    prefs.askedBluetooth = true
                    requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), 2)
                }
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)).apply { topMargin = dp(6) })
            return
        }
        val list = DeviceReader.read(this)
        if (list.isEmpty()) devicesBox.addView(TextView(this).apply {
            text = t("devnone"); setTextColor(inkSoft); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        })
        for (i in list) devicesBox.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(34)
            addView(TextView(this@MainActivity).apply {
                text = "${i.icon}  ${i.name}"; setTextColor(ink); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                setSingleLine(); ellipsize = android.text.TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(TextView(this@MainActivity).apply {
                text = "${i.percent}%"; typeface = Typeface.DEFAULT_BOLD; setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                setTextColor(if (i.percent <= 20) Color.parseColor(if (dark) "#FF8A80" else "#B3261E") else ink)
            })
        })
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 2) showDevices()
    }

    private fun updateFlow(d: BatteryData) {
        val plugged = d.plugged != null
        val draining = !d.charging && (d.status == "discharging" || (d.currentMa ?: 0.0) < 0)
        val dir = if (d.charging) 1 else if (draining) -1 else 0
        val accent = Color.parseColor(if (d.charging) (if (dark) "#4ADE80" else "#18813F") else if (draining) (if (dark) "#FBBF24" else "#B45309") else (if (dark) "#B3BFD3" else "#4B5870"))
        flow.set(
            plugged, dir, d.levelPct, accent,
            t(if (plugged) "charger" else "disconnected"), t("phone"), "${t("battery")} \u2066${d.levelPct?.let { "$it%" } ?: "—"}\u2069"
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

    // kolejność: pl, en, zh, de, fr, es, it, pt, nl, cs, sk, uk, ru, tr; inne języki dostają angielski
    private val codes = listOf("pl", "en", "zh", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "tr")
    private val extra = mapOf(
        "app" to listOf("Bateria i zasilanie by Paker", "Battery & Power Info by Paker", "电池与电源信息 by Paker", "Akku- & Strominfo by Paker", "Infos batterie et alimentation by Paker", "Información de batería y energía by Paker", "Info batteria e alimentazione by Paker", "Informações de bateria e energia by Paker", "Accu- en stroominfo by Paker", "Info o baterii a napájení by Paker", "Info o batérii a napájaní by Paker", "Інформація про батарею й живлення by Paker", "Информация о батарее и питании by Paker", "Pil ve Güç Bilgisi by Paker"),
        "tagline" to listOf("zbada każdą baterię", "checks every battery", "检查每一块电池", "prüft jeden Akku", "vérifie chaque batterie", "comprueba cualquier batería", "controlla ogni batteria", "verifica qualquer bateria", "controleert elke accu", "prověří každou baterii", "preverí každú batériu", "перевірить будь-яку батарею", "проверит любую батарею", "her pili kontrol eder"),
        "settings" to listOf("Ustawienia", "Settings", "设置", "Einstellungen", "Paramètres", "Ajustes", "Impostazioni", "Definições", "Instellingen", "Nastavení", "Nastavenia", "Налаштування", "Настройки", "Ayarlar"),
        "close" to listOf("Zamknij", "Close", "关闭", "Schließen", "Fermer", "Cerrar", "Chiudi", "Fechar", "Sluiten", "Zavřít", "Zavrieť", "Закрити", "Закрыть", "Kapat"),
        "system" to listOf("Język systemu", "System language", "系统语言", "Systemsprache", "Langue du système", "Idioma del sistema", "Lingua di sistema", "Idioma do sistema", "Systeemtaal", "Jazyk systému", "Jazyk systému", "Мова системи", "Язык системы", "Sistem dili"),
        "auto" to listOf("System", "System", "系统", "System", "Système", "Sistema", "Sistema", "Sistema", "Systeem", "Systém", "Systém", "Система", "Система", "Sistem"),
        "light" to listOf("Jasny", "Light", "浅色", "Hell", "Clair", "Claro", "Chiaro", "Claro", "Licht", "Světlý", "Svetlý", "Світла", "Светлая", "Açık"),
        "dark" to listOf("Ciemny", "Dark", "深色", "Dunkel", "Sombre", "Oscuro", "Scuro", "Escuro", "Donker", "Tmavý", "Tmavý", "Темна", "Тёмная", "Koyu")
    )
    private fun x(key: String): String = extra.getValue(key).let { it[codes.indexOf(I18n.lang(this)).takeIf { i -> i >= 0 } ?: 1] }

    private fun dialog() = AlertDialog.Builder(this, if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert)

    /** Okrągły przycisk 36 dp w prawym górnym rogu, wspólny dla programów Paker. */
    private fun corner(icon: android.graphics.Bitmap, label: String, onClick: () -> Unit) = ImageView(this).apply {
        setImageBitmap(icon); contentDescription = label; isClickable = true; isFocusable = true
        setOnClickListener { onClick() }
    }

    private fun showSettings() {
        val version = try { packageManager.getPackageInfo(packageName, 0).versionName } catch (_: Exception) { "" }
        val modes = listOf("auto", "light", "dark")
        PakerSettings(this, dark, I18n.lang(this)).show(x("settings"), x("close"), modes.map { x(it) }, modes.indexOf(prefs.theme), t("language"), x("system"), I18n.standard(this), prefs.lang.ifEmpty { null },
            listOf<Pair<String, () -> Unit>>(PakerSettings.guide(this, "battery-info", I18n.lang(this), dark), t("alarms") to { openAlarms() }, "${t("website")} · v$version" to { try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(site))) } catch (_: Exception) { } }),
            onTheme = { prefs.theme = modes[it]; recreate() }, onLanguage = { prefs.lang = it ?: ""; applyMonitor(); recreate() })
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        arrange()
        if (prefs.theme == "auto" && systemDark(newConfig) != dark) recreate()
    }
    private fun systemDark(c: android.content.res.Configuration) = c.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES

    private fun reportText(): String? {
        val d = last ?: return null
        val sb = StringBuilder("Battery & Power Info by Paker\n")
        sb.append(t("report")).append(" – ")
            .append(DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, loc).format(Date())).append("\n\n")
        for (r in rows) sb.append(label(r.key)).append(": ").append(r.fn(d) ?: t("nodata")).append('\n')
        Condition.text(d) { k, a -> t(k, a) }?.let { sb.append(it).append('\n') }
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
