package pl.paker.batteryinfo

/** Alarm raz na cykl: górny przy ładowaniu (np. 80%), dolny przy rozładowaniu (np. 20%). */
class AlertLogic {
    private var highFired = false
    private var lowFired = false

    /** Zwraca listę (id powiadomienia, tytuł, treść). */
    fun check(d: BatteryData, enabled: Boolean, high: Int, low: Int, t: (String, Int) -> String): List<Triple<Int, String, String>> {
        val out = ArrayList<Triple<Int, String, String>>()
        if (!enabled) {
            highFired = false
            lowFired = false
            return out
        }
        if (d.levelPct == null) return out
        val pluggedIn = d.plugged != null
        if (pluggedIn) {
            if (d.levelPct >= high && !highFired) {
                highFired = true
                out.add(Triple(2, t("hiT", d.levelPct), t("hiB", high)))
            }
            if (d.levelPct < high - 2) highFired = false
            lowFired = false
        } else {
            if (d.levelPct <= low && !lowFired) {
                lowFired = true
                out.add(Triple(3, t("loT", d.levelPct), t("loB", low)))
            }
            if (d.levelPct > low + 3) lowFired = false
            highFired = false
        }
        return out
    }
}
