// HTML の版を動かす枠と、外（画面と Worker）とのやり取りで、両方が使う語。

/** やり取りの、印の語 */
export const FRAME_MESSAGE = 'pre-11:html-frame'

/** スクリプトが移った時の、行き先を受ける所（Worker の受け口）。相対の行き先は、この下になる（決まり「リンクで移る」） */
export const FRAME_MOVE_PATH = '/api/frame-move/'
