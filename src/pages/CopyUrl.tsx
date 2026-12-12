import CopyButton from './CopyButton.tsx'
import styles from './copy-url.module.css'

/**
 * 上の帯の、場の URL の隣の「コピー」（決まり「場の URL と合言葉」）。
 * 押すと、url（場の URL だけ。合言葉は渡さない）がクリップボードに入り、結果の文が2秒出る（仕組みは CopyButton）。
 */
export default function CopyUrl({ url }: { url: string }) {
  return <CopyButton text={url} part="place-url-copy" label="場の URL をコピー" buttonClass={styles.button} statusClass={styles.status} />
}
