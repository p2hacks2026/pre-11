// ===== nav.kt: NavHost で、2つの行き先（home と cart）と、引数つきの行き先（detail/{id}）を持つ見本 =====
package com.example.nav

@Composable
fun App() {
    val nav = rememberNavController()
    NavHost(navController = nav, startDestination = "home") {
        composable("home") {
            Column {
                Text("ホーム画面")
                Button(onClick = { nav.navigate("cart") }) { Text("カートへ") }
                Button(onClick = { nav.navigate("detail/3?from=home") }) { Text("商品3へ") }
            }
        }
        composable("cart") {
            Column {
                Text("カート画面")
                Button(onClick = { nav.popBackStack() }) { Text("戻る") }
                Button(onClick = { nav.navigate("cart") }) { Text("もう一度カート") }
            }
        }
        composable("detail/{id}") { entry ->
            Column {
                Text("商品 ${entry.arguments?.getString("id")}")
                Button(onClick = { nav.navigateUp() }) { Text("戻る") }
            }
        }
    }
}
