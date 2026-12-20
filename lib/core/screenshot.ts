type Point = { y: number; price: number }

export function pixelPrice(a: Point, b: Point, y: number) {
  if (![a.y, b.y, y, a.price, b.price].every(Number.isFinite) ||
    a.price <= 0 || b.price <= 0 || a.price === b.price || a.y === b.y) return null
  const price = a.price + (y - a.y) * (b.price - a.price) / (b.y - a.y)
  return price > 0 && Number.isFinite(price) ? price : null
}

// HoughLinesP returns four integers per segment. Cluster the two edges of a stroke.
export function horizontalRows(segments: ArrayLike<number>, width: number) {
  const rows: number[] = []
  for (let i = 0; i + 3 < segments.length; i += 4) {
    if (Math.abs(segments[i] - segments[i + 2]) >= width * .25 &&
      Math.abs(segments[i + 1] - segments[i + 3]) <= 2) {
      rows.push((segments[i + 1] + segments[i + 3]) / 2)
    }
  }
  rows.sort((a, b) => a - b)
  const result: number[] = []
  for (let i = 0; i < rows.length;) {
    const start = rows[i++]
    while (i < rows.length && rows[i] - start <= 4) i++
    result.push((start + rows[i - 1]) / 2)
  }
  return result
}
