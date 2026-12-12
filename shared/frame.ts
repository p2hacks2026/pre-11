// HTML の版を動かす枠と、外（画面と Worker）とのやり取りで、両方が使う語。

/** やり取りの、印の語 */
export const FRAME_MESSAGE = 'pre-11:html-frame'

/** スクリプトが移った時の、行き先を受ける所（Worker の受け口）。相対の行き先は、この下になる（決まり「リンクで移る」） */
export const FRAME_MOVE_PATH = '/api/frame-move/'

/**
 * 枠の名前の頭。後ろの path から、アプリを開く（Web のアプリの、移った先の画面のタブ。決まり「移った先の画面」）。
 * 枠の名前は、「pre-11:screen:/cart」。続けて「#…」の飛び直しがある時は、間に改行を入れる（下の FRAME_HASH_NAME）
 */
export const FRAME_SCREEN_NAME = 'pre-11:screen:'

/** 読み直す枠の名前の頭。後ろの「#…」まで、枠の中で飛び直す（スクリプトが、同じ画面の中へ移った時） */
export const FRAME_HASH_NAME = 'pre-11:hash:'
