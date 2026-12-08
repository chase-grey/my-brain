/** For each index of `a`, the index in `b` it pairs with in a longest common subsequence, or -1. */
export function align(a: string[], b: string[]): number[] {
  const pairs = Array.from(a, () => -1)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) {
    pairs[start] = start
    start += 1
  }
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1
    endB -= 1
    pairs[endA] = endB
  }
  const rows = endA - start
  const columns = endB - start
  if (!rows || !columns) return pairs
  const width = columns + 1
  const lengths = new Uint32Array((rows + 1) * width)
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = columns - 1; j >= 0; j -= 1) {
      lengths[i * width + j] = a[start + i] === b[start + j]
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1])
    }
  }
  let i = 0
  let j = 0
  while (i < rows && j < columns) {
    if (a[start + i] === b[start + j]) {
      pairs[start + i] = start + j
      i += 1
      j += 1
    } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) i += 1
    else j += 1
  }
  return pairs
}
