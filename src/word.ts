import { WORD_MAX_LENGTH } from '../shared/notices.ts'

// 決まり「一言」。気づきと答えに添える一言は、100文字まで。それより長くは入力できない。一言は、無くてもよい。
// Worker も同じ上限で確かめるので、値は shared/notices.ts にある。
export const wordMaxLength = WORD_MAX_LENGTH
