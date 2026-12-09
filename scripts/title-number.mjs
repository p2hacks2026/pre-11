// Issue と PR の題の頭に、Issue の番号を付ける（例: `#14 決まり「場の作り方」`）。
// - Issue の題には、その Issue の番号
// - PR の題には、その PR が閉じる Issue の番号（本文の `Closes #14` から読む）。閉じる Issue が無い PR は、そのまま
// GitHub Actions（.github/workflows/title-number.yml）が、Issue や PR を作った時・直した時に動かす。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 題の頭に付いている番号（`#14 `）を取る。番号が2つ重なっていても、全部取る */
export function stripNumber(title) {
  return title.replace(/^(?:\s*#\d+[\s　:：]*)+/, '').trim();
}

/** 題の頭に、番号を付ける。もう付いている時は、付け直す（2つ重ねない） */
export function numberedTitle(title, number) {
  const rest = stripNumber(title);
  return rest === '' ? `#${number}` : `#${number} ${rest}`;
}

/** PR の本文から、閉じる Issue の番号を読む（`Closes #14` など）。無ければ null */
export function closingIssueOf(body) {
  // ひな形の注（HTML のコメント）と、コードの例（``` で囲んだ所、` で囲んだ所）の中は、読まない
  const text = (body ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1[^\n]*$/gm, '')
    .replace(/`[^`\n]*`/g, '');
  const found = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/i.exec(text);
  return found ? Number(found[1]) : null;
}

/**
 * GitHub のイベントから、どの番号の題を、何に直すかを決める。直さない時は null。
 * Issue と PR は、同じ番号の並びを使う（PR も、Issue の1つとして直せる）
 */
export function planFor(event) {
  if (event.pull_request) {
    const { number, title, body } = event.pull_request;
    const issue = closingIssueOf(body);
    if (issue === null) return null;
    const next = numberedTitle(title, issue);
    return next === title ? null : { number, title: next };
  }
  // PR に付いたコメントなどのイベントでは、issue の中に pull_request が入る。その時は、直さない
  if (event.issue && !event.issue.pull_request) {
    const { number, title } = event.issue;
    const next = numberedTitle(title, number);
    return next === title ? null : { number, title: next };
  }
  return null;
}

/** イベントの中の、Issue か PR の番号と、PR かどうか。どちらでもない時は null */
export function targetOf(event) {
  if (event.pull_request) return { number: event.pull_request.number, isPullRequest: true };
  if (event.issue && !event.issue.pull_request) return { number: event.issue.number, isPullRequest: false };
  return null;
}

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const target = targetOf(event);
  if (!target) {
    console.log('題は、そのまま（Issue でも PR でもない）');
    return;
  }
  const url = `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}/issues/${target.number}`;
  const headers = {
    Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  // イベントが出た後に、人が題を直している事がある。イベントの中の古い題ではなく、今の題と本文を読んで決める
  const read = await fetch(url, { headers });
  if (!read.ok) throw new Error(`今の題を読めませんでした（${read.status}）`);
  const { title, body } = await read.json();
  const now = { number: target.number, title, body };
  const plan = planFor(target.isPullRequest ? { pull_request: now } : { issue: now });
  if (!plan) {
    console.log('題は、そのまま');
    return;
  }
  const response = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify({ title: plan.title }) });
  if (!response.ok) throw new Error(`題を直せませんでした（${response.status}）`);
  console.log(`題を直した: ${plan.title}`);
}

// このファイルを、直接動かした時だけ（テストから読み込んだ時は、動かさない）
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
