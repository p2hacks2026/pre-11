// scripts/github-import-check.mjs と、その試しの Worker の両方で使う、試しの HTML。
export const html = (mark, size = 2000) => new TextEncoder().encode(`<!doctype html><meta charset="utf-8"><p>${mark}</p><!--${'あ'.repeat(Math.ceil(size / 3))}-->`)
