/* global importScripts */
self.onmessage = async event => {
  const mats = []
  try {
    importScripts('/opencv.js')
    const cv = await self.cv
    const source = cv.matFromImageData(event.data)
    mats.push(source)
    const gray = new cv.Mat()
    mats.push(gray)
    const edges = new cv.Mat()
    mats.push(edges)
    const lines = new cv.Mat()
    mats.push(lines)
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY)
    cv.Canny(gray, edges, 35, 100)
    cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 35, source.cols / 4, 12)
    self.postMessage(lines.data32S.slice())
  } catch {
    self.postMessage(null)
  } finally {
    for (const mat of mats) mat.delete()
  }
}
