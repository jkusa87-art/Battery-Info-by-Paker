package pl.paker.batteryinfo

import android.content.Context
import java.util.Locale
import org.json.JSONObject

/** Tłumaczenia ze wspólnego pliku i18n.json (ten sam co w wersji na komputer). */
object I18n {
    private var dict: JSONObject? = null

    private fun all(ctx: Context): JSONObject = dict ?: JSONObject(
        ctx.assets.open("i18n.json").bufferedReader().use { it.readText() }
    ).also { dict = it }

    /** Lista (kod, nazwa języka) w kolejności z pliku. */
    fun languages(ctx: Context): List<Pair<String, String>> {
        val a = all(ctx)
        return a.keys().asSequence().map { it to a.getJSONObject(it).getString("name") }.toList()
    }

    /** Języki do wyboru w ustawieniach: 14 standardowych języków Paker, wszędzie w tej samej kolejności. Pozostałe tłumaczenia działają przy „Język systemu”. */
    fun standard(ctx: Context): List<Pair<String, String>> {
        val names = languages(ctx).toMap()
        return listOf("pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "tr", "zh").mapNotNull { c -> names[c]?.let { c to (if (c == "zh") "中文" else it) } }
    }

    /** Wybrany język albo język telefonu; gdy go nie mamy – angielski. */
    fun lang(ctx: Context): String {
        val a = all(ctx)
        val wanted = Prefs(ctx).lang
        if (a.has(wanted)) return wanted
        val sys = Locale.getDefault()
        if (sys.language == "zh" && (sys.script == "Hant" || sys.country in listOf("TW", "HK", "MO"))) return "zh-TW"
        val base = if (sys.language == "in") "id" else sys.language
        return if (a.has(base)) base else "en"
    }

    fun isRtl(ctx: Context): Boolean = lang(ctx).let { it == "ar" || it == "fa" }

    /** Format liczb i dat (dla arabskiego i perskiego cyfry łacińskie). */
    fun locale(ctx: Context): Locale = if (isRtl(ctx)) Locale.US else Locale.forLanguageTag(lang(ctx))

    fun t(ctx: Context, key: String, vararg args: Any): String {
        val a = all(ctx)
        var s = a.getJSONObject(lang(ctx)).optString(key, a.getJSONObject("en").optString(key, key))
        args.forEachIndexed { i, v -> s = s.replace("{$i}", v.toString()) }
        return s
    }
}
