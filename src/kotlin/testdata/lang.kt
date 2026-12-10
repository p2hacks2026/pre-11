// 言語の機能を一通り試す（main だけ）
interface Shape { fun area(): Double; val name: String get() = "図形" }
data class Rect(val w: Double, val h: Double) : Shape {
    override fun area() = w * h
    override val name = "四角"
}
class Circle(val r: Double) : Shape {
    override fun area() = PI * r * r
}
enum class Color2 { RED, GREEN; fun lower() = name.lowercase() }
sealed class Res { data class Ok(val v: Int) : Res(); object Err : Res() }
object Counter { var n = 0; fun inc() = ++n }
class Box<T>(var item: T) { companion object { fun of(x: Int) = Box(x) } }
fun Int.double() = this * 2
val String.shout: String get() = uppercase() + "!"
infix fun Int.plusTen(x: Int) = this + x + 10
operator fun Rect.plus(o: Rect) = Rect(w + o.w, h + o.h)
fun fib(n: Int): Int = if (n < 2) n else fib(n - 1) + fib(n - 2)
fun describe(x: Any?): String = when (x) {
    null -> "null"
    is Int -> if (x > 0) "正の整数" else "整数"
    is String -> "文字列 ${x.length}"
    in listOf(1.5) -> "1.5"
    else -> "その他"
}
fun sum(vararg xs: Int) = xs.sum()

fun main() {
    val shapes: List<Shape> = listOf(Rect(2.0, 3.0), Circle(1.0))
    for (s in shapes) println("${s.name}: ${"%.2f".format(s.area())}")
    val r = Rect(1.0, 2.0)
    println(r)
    println(r.copy(h = 5.0) == Rect(1.0, 5.0))
    val (w, h) = r
    println("w=$w h=$h")
    println(r + r)
    println(Color2.GREEN.lower() + " " + Color2.values().size + " " + Color2.valueOf("RED").ordinal)
    val res: Res = Res.Ok(3)
    println(when (res) { is Res.Ok -> "ok ${res.v}"; Res.Err -> "err" })
    Counter.inc(); Counter.inc(); println("Counter=${Counter.n}")
    println(Box.of(7).item)
    println(5.double() + 1)
    println("hey".shout)
    println(3 plusTen 4)
    println((1..10).filter { it % 2 == 0 }.map { it * it }.sum())
    println(fib(15))
    println(listOf(3, 1, 2).sortedDescending().joinToString("-"))
    println(mapOf("a" to 1, "b" to 2).map { (k, v) -> "$k$v" })
    val m = mutableMapOf<String, Int>()
    for (word in "a b a c b a".split(" ")) m[word] = (m[word] ?: 0) + 1
    println(m)
    println(describe(5) + "," + describe("abc") + "," + describe(null) + "," + describe(2.5))
    println(sum(1, 2, 3))
    var i = 0
    while (true) { i++; if (i > 5) break; if (i % 2 == 0) continue; print("$i ") }
    println()
    for (j in 10 downTo 0 step 3) print("$j ")
    println()
    val nums = mutableListOf(1, 2, 3)
    nums += 4
    nums.removeAt(0)
    println(nums)
    println(7 / 2)
    println(7 / 2.0)
    println(10 % 3)
    println(1_000_000 * 3)
    val s: String? = null
    println(s?.length ?: -1)
    println(s.isNullOrEmpty())
    try { "x".toInt() } catch (e: NumberFormatException) { println("捕まえた: ${e.message}") } finally { println("finally") }
    val lazyV by lazy { println("計算"); 42 }
    println(lazyV); println(lazyV)
    println(listOf("b", "a").sorted().first().let { it + "!" })
    println(StringBuilder().apply { append("x"); append(1) }.toString())
    println(buildString { append("y"); append(2) })
    println(listOf(1, 2, 3, 4).groupBy { it % 2 })
    println('a'..'e')
    println(('a'..'e').joinToString(""))
    println("Kotlin".reversed())
    println(listOf(1, 2, 3).fold(0) { acc, x -> acc + x })
    println(Pair(1, "a").second)
    println(listOf(1, 2) + listOf(3))
    println(maxOf(3, 9, 4))
    println("a,b,,c".split(",").filter { it.isNotEmpty() }.size)
    println(repeat(2) { print("r") })
}
