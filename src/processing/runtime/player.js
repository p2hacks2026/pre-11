// Processing.js を動かして、スケッチを canvas に出す（決まり「Processing の取り込み」）。
// 素の JavaScript のまま、文字として HTML に入れる（import と export は書かない）。この仕組み自身は通信しない（画像の読み込みは、中に入れた物だけにする。スケッチが自分で書いた通信は、HTML の版と同じに、止めない）。
// 最初の絵が出た事と、エラーを、枠の外へ知らせる。最初の絵の後のエラーは、画面の上の方に赤い帯で出す。
(function () {
  let KIND = 'pre-11:processing'
  let FRAME = 'pre-11:html-frame'
  let data = JSON.parse(document.getElementById('pdata').textContent)
  let canvas = document.getElementById('pcanvas')
  let band = document.getElementById('perror')
  let shown = false
  let failed = false
  // 何も読めなかった時の、透明な 1 画素
  let BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

  function tell(message) {
    message.kind = KIND
    try {
      parent.postMessage(message, '*')
    } catch {}
  }
  function textOf(error) {
    let text = error && error.message ? error.message : String(error)
    return text.replace(/\s+/g, ' ').trim().slice(0, 300)
  }
  function fail(error) {
    if (shown) {
      band.textContent = textOf(error)
      band.hidden = false
    } else if (!failed) {
      failed = true
      tell({ ok: false, detail: textOf(error) })
    }
  }
  function ready() {
    if (shown || failed) return
    shown = true
    tell({ ok: true })
  }
  addEventListener('unhandledrejection', function (event) {
    fail(event.reason)
    event.preventDefault()
  })
  addEventListener('error', function (event) {
    fail(event.error || event.message)
    event.preventDefault()
  })

  // 画像は、スケッチが名前で頼んだ時に、中に入れた物を渡す。名前の無い物は、透明な 1 画素（外には読みに行かない）
  function keyOf(name) {
    return String(name).replace(/^(\.\/)?(data\/)?/, '')
  }
  let descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set: function (value) {
      let text = String(value)
      if (text.slice(0, 5) !== 'data:') text = Object.prototype.hasOwnProperty.call(data.images, keyOf(text)) ? data.images[keyOf(text)] : BLANK
      descriptor.set.call(this, text)
    },
  })

  // キーを押した事を、外へ知らせる（絵を押した事は、枠に足したスクリプトが知らせる。決まり「触った後」）
  let pressed = false
  addEventListener(
    'keydown',
    function (event) {
      if (pressed || !event.isTrusted) return
      pressed = true
      try {
        parent.postMessage({ kind: FRAME, pressed: true }, '*')
      } catch {}
    },
    true,
  )

  function load(url) {
    return new Promise(function (resolve, reject) {
      let image = new Image()
      image.onload = function () {
        resolve(image)
      }
      image.onerror = function () {
        reject('画像を読めませんでした')
      }
      image.src = url
    })
  }

  function start() {
    const names = Object.keys(data.images)
    Promise.all(
      names.map(function (name) {
        return load(data.images[name])
      }),
    )
      .then(function (images) {
        let sketch = Processing.compile(data.code)
        sketch.options.globalKeyEvents = true
        // setup() の前に、画像を全部読み終えておく
        names.forEach(function (name, i) {
          sketch.imageCache.add(name, images[i])
          sketch.imageCache.add('data/' + name, images[i])
        })
        sketch.onLoad = function (p) {
          if (p.draw) {
            let draw = p.draw
            p.draw = function () {
              let result = draw.apply(this, arguments)
              ready()
              return result
            }
          } else {
            // setup() が終わってから
            setTimeout(ready, 0)
          }
        }
        new Processing(canvas, sketch)
      })
      .catch(fail)
  }
  // ページを読み終えてから動かす（読み終える前は、Processing.js が動き出さない）
  if (document.readyState === 'complete') start()
  else addEventListener('load', start)
})()
