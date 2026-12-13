package pl.paker.batteryinfo

import android.Manifest
import android.app.Activity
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
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

class MainActivity : Activity() {

    private val teal = Color.parseColor("#00BFA5")
    private val tealDark = Color.parseColor("#00A692")
    private val head = Color.parseColor("#455A64")
    private val bg = Color.parseColor("#F4F4F4")
    private val site = "https://jkusa87-art.github.io/"
    private val pl = Locale("pl", "PL")

    private class Row(val label: String, val fn: ((BatteryData) -> String?)?)

    private lateinit var tvState: TextView
    private lateinit var logo: ImageView
    private var logoFrame = 0
    private val logoFrames = intArrayOf(R.drawable.anim_f0, R.drawable.anim_f1, R.drawable.anim_f2, R.drawable.anim_f3)
    private lateinit var tvCurrent: TextView
    private lateinit var tvPower: TextView
    private lateinit var tvMin: TextView
    private lateinit var tvMax: TextView
    private lateinit var graph: GraphView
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

    private fun n0(v: Double): String = String.format(pl, "%,d", v.roundToLong())
    private fun n1(v: Double): String = String.format(pl, "%,.1f", v)
    private fun n2(v: Double): String = String.format(pl, "%,.2f", v)

    private val rows = listOf(
        Row("PRĄD I MOC", null),
        Row("Prąd chwilowy") { d -> d.currentMa?.let { "${if (it > 0) "+" else ""}${n0(it)} mA" } },
        Row("Prąd średni") { d -> d.avgCurrentMa?.let { "${if (it > 0) "+" else ""}${n0(it)} mA" } },
        Row("Moc") { d -> d.powerW?.let { "${if (it > 0) "+" else ""}${n2(it)} W" } },
        Row("Napięcie") { d -> d.voltageV?.let { String.format(pl, "%.2f V", it) } },
        Row("Pozostały ładunek") { d -> d.chargeNowMah?.let { "${n0(it)} mAh" } },
        Row("Energia") { d -> d.energyWh?.let { "${n2(it)} Wh" } },

        Row("BATERIA", null),
        Row("Status") { d -> d.statusText },
        Row("Poziom") { d -> "${d.levelPct}%" },
        Row("Stan baterii") { d -> d.healthText },
        Row("Stan zdrowia") { d -> d.stateOfHealthPct?.let { "$it%" } },
        Row("Liczba cykli") { d -> d.cycles?.toString() },
        Row("Technologia") { d -> d.technology?.takeIf { it.isNotBlank() } },
        Row("Maks. pojemność") { d -> d.fullMah?.let { "${n0(it)} mAh${if (d.fullIsEstimate) " (szac.)" else ""}" } },
        Row("Pojemność fabryczna") { d -> d.designMah?.let { "${n0(it)} mAh" } },
        Row("Temperatura") { d -> d.tempC?.let { String.format(pl, "%.1f °C", it) } },

        Row("ZASILANIE", null),
        Row("Podłączony") { d -> d.pluggedText },
        Row("Czas do naładowania") { d -> d.timeToFullMin?.let { "${it / 60} h ${it % 60} min" } },

        Row("URZĄDZENIE", null),
        Row("Producent") { _ -> Build.MANUFACTURER.replaceFirstChar { it.uppercase() } },
        Row("Model") { _ -> Build.MODEL },
        Row("Wersja Android") { _ -> "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})" },
        Row("ID kompilacji") { _ -> Build.ID }
    )

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        window.statusBarColor = head
        window.navigationBarColor = bg

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(head)
        }

        // ---- nagłówek ----
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(head)
            setPadding(dp(20), dp(12), dp(20), dp(22))
        }
        val titleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleCol = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titleCol.addView(TextView(this).apply {
            text = "Battery Info by Paker"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.DEFAULT_BOLD
        })
        titleCol.addView(TextView(this).apply {
            text = "zbada każdą baterię"
            setTextColor(Color.parseColor("#B0BEC5"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        })
        logo = ImageView(this).apply {
            setImageResource(R.drawable.anim_f0)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        titleRow.addView(titleCol, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        titleRow.addView(logo, LinearLayout.LayoutParams(dp(84), dp(84)))
        header.addView(titleRow)
        tvState = TextView(this).apply {
            setTextColor(Color.parseColor("#B2DFDB"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, dp(14), 0, 0)
        }
        header.addView(tvState)
        tvCurrent = TextView(this).apply {
            setTextColor(teal)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 60f)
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

        val mm = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(10), 0, 0)
        }
        tvMin = TextView(this).apply {
            setTextColor(teal); setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
        }
        tvMax = TextView(this).apply {
            setTextColor(teal); setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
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
            setPadding(dp(14), dp(14), dp(14), dp(24))
        }
        val scroll = ScrollView(this).apply { setBackgroundColor(bg) }
        scroll.addView(content)
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        content.addView(TextView(this).apply {
            text = "Prąd w czasie (mA)"
            setTextColor(Color.parseColor("#607D8B"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        graph = GraphView(this)
        content.addView(graph, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(120)))

        for (r in rows) {
            if (r.fn == null) {
                content.addView(TextView(this).apply {
                    text = r.label
                    setTextColor(Color.WHITE)
                    setBackgroundColor(tealDark)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                    setPadding(dp(12), dp(5), dp(12), dp(5))
                }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(14)
                })
            } else {
                val line = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    setBackgroundColor(Color.WHITE)
                    setPadding(dp(12), dp(10), dp(12), dp(10))
                }
                line.addView(TextView(this).apply {
                    text = r.label
                    setTextColor(Color.parseColor("#455A64"))
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                val v = TextView(this).apply {
                    setTextColor(tealDark)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                    typeface = Typeface.DEFAULT_BOLD
                    gravity = Gravity.END
                }
                line.addView(v, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                valueViews.add(r to v)
                content.addView(line)
                content.addView(View(this).apply { setBackgroundColor(Color.parseColor("#ECEFF1")) },
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
            }
        }

        addSettings(content)

        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(18), 0, 0)
        }
        val copy = Button(this).apply {
            text = "Kopiuj raport"
            setOnClickListener { copyReport() }
        }
        val www = Button(this).apply {
            text = "Strona programu"
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(site)))
            }
        }
        buttons.addView(copy, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        buttons.addView(www, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        content.addView(buttons)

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
            v.setPadding(0, top, 0, 0)
            content.setPadding(dp(14), dp(14), dp(14), dp(24) + bottom)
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
            text = "ALARMY I DZIENNIK"
            setTextColor(Color.WHITE)
            setBackgroundColor(tealDark)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(12), dp(5), dp(12), dp(5))
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(14)
        })

        content.addView(CheckBox(this).apply {
            text = "Powiadomienia o poziomie baterii"
            isChecked = prefs.alertsEnabled
            setBackgroundColor(Color.WHITE)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnCheckedChangeListener { _, on ->
                prefs.alertsEnabled = on
                if (on) askNotifications()
                applyMonitor()
            }
        })
        content.addView(labeled("Przy ładowaniu od (%)", numField(prefs.highPct) { prefs.highPct = it }))
        content.addView(labeled("Przy rozładowaniu od (%)", numField(prefs.lowPct) { prefs.lowPct = it }))

        content.addView(CheckBox(this).apply {
            text = "Zapisuj dziennik do pliku CSV"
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
        content.addView(labeled("Zapis dziennika co", intervalBtn))

        val logButtons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        logButtons.addView(Button(this).apply {
            text = "Kopiuj dziennik"
            setOnClickListener {
                val t = LogStore.readTail(this@MainActivity)
                if (t == null) {
                    Toast.makeText(this@MainActivity, "Dziennik jest pusty", Toast.LENGTH_SHORT).show()
                } else {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("Dziennik baterii", t))
                    Toast.makeText(this@MainActivity, "Dziennik skopiowany (CSV)", Toast.LENGTH_SHORT).show()
                }
            }
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        logButtons.addView(Button(this).apply {
            text = "Wyczyść dziennik"
            setOnClickListener {
                LogStore.clear(this@MainActivity)
                Toast.makeText(this@MainActivity, "Dziennik wyczyszczony", Toast.LENGTH_SHORT).show()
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

        tvState.text = d.statusText.uppercase(pl)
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
        tvMax.text = "maks: ${maxMa?.let { n0(it) } ?: "—"} mA"

        for ((row, tv) in valueViews) {
            val s = row.fn?.invoke(d)
            tv.text = s ?: "brak danych"
            tv.setTextColor(if (s == null) Color.parseColor("#B0BEC5") else tealDark)
        }
    }

    private fun copyReport() {
        val d = last ?: return
        val sb = StringBuilder("Battery Info by Paker\n")
        for (r in rows) {
            val fn = r.fn ?: continue
            sb.append(r.label).append(": ").append(fn(d) ?: "brak danych").append('\n')
        }
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("Raport baterii", sb.toString()))
        Toast.makeText(this, "Raport skopiowany", Toast.LENGTH_SHORT).show()
    }
}
