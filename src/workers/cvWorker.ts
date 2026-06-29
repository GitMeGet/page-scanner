import type { CropCorners } from '../types'
import { DEFAULT_CORNERS } from '../lib/image'
import type { CvWorkerRequest, CvWorkerResponse } from './types'

type Cv = Record<string, unknown>

function normalizeCorners(corners: number[][], width: number, height: number): CropCorners {
  return corners.map(([x, y]) => ({ x: x / width, y: y / height })) as CropCorners
}

function orderCorners(points: number[][]): number[][] {
  const sorted = [...points].sort((a, b) => a[1] - b[1])
  const top = sorted.slice(0, 2).sort((a, b) => a[0] - b[0])
  const bottom = sorted.slice(2).sort((a, b) => b[0] - a[0])
  return [top[0], top[1], bottom[0], bottom[1]]
}

async function detectWithOpenCv(blob: Blob): Promise<{
  blob: Blob
  width: number
  height: number
  corners: CropCorners
  confidence: number
}> {
  const cvModule = await import('@techstark/opencv-js')
  const cv = (cvModule as unknown as { default?: Cv }).default ?? (cvModule as unknown as Cv)
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Worker canvas is unavailable')
  context.drawImage(bitmap, 0, 0)
  const imageData = context.getImageData(0, 0, bitmap.width, bitmap.height)

  const matFromImageData = cv.matFromImageData as (data: ImageData) => unknown
  const Mat = cv.Mat as { new (): unknown }
  const MatVector = cv.MatVector as { new (): unknown }
  if (!matFromImageData || !Mat || !MatVector) throw new Error('OpenCV did not initialize')

  const src = matFromImageData(imageData) as Record<string, unknown>
  const gray = new Mat() as Record<string, unknown>
  const blurred = new Mat() as Record<string, unknown>
  const edges = new Mat() as Record<string, unknown>
  const contours = new MatVector() as Record<string, unknown>
  const hierarchy = new Mat() as Record<string, unknown>
  const approx = new Mat() as Record<string, unknown>

  try {
    ;(cv.cvtColor as CallableFunction)(src, gray, cv.COLOR_RGBA2GRAY)
    ;(cv.GaussianBlur as CallableFunction)(gray, blurred, { width: 5, height: 5 }, 0)
    ;(cv.Canny as CallableFunction)(blurred, edges, 60, 180)
    ;(cv.findContours as CallableFunction)(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)

    let bestArea = 0
    let bestCorners: number[][] | null = null
    const contourCount = (contours.size as CallableFunction)()
    for (let index = 0; index < contourCount; index += 1) {
      const contour = (contours.get as CallableFunction)(index)
      const perimeter = (cv.arcLength as CallableFunction)(contour, true)
      ;(cv.approxPolyDP as CallableFunction)(contour, approx, 0.03 * perimeter, true)
      const rows = Number(approx.rows)
      const area = Number((cv.contourArea as CallableFunction)(approx))
      if (rows === 4 && area > bestArea) {
        const data = approx.data32S as Int32Array
        bestArea = area
        bestCorners = [
          [data[0], data[1]],
          [data[2], data[3]],
          [data[4], data[5]],
          [data[6], data[7]],
        ]
      }
      ;((contour as Record<string, unknown>).delete as CallableFunction)?.()
    }

    const imageArea = bitmap.width * bitmap.height
    const confidence = bestCorners ? Math.min(0.98, bestArea / imageArea) : 0.35
    const corners = bestCorners
      ? normalizeCorners(orderCorners(bestCorners), bitmap.width, bitmap.height)
      : DEFAULT_CORNERS
    const outputBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
    return { blob: outputBlob, width: bitmap.width, height: bitmap.height, corners, confidence }
  } finally {
    for (const item of [src, gray, blurred, edges, contours, hierarchy, approx]) {
      ;(item.delete as CallableFunction)?.()
    }
    bitmap.close()
  }
}

async function fallbackProcess(blob: Blob): Promise<{
  blob: Blob
  width: number
  height: number
  corners: CropCorners
  confidence: number
}> {
  const bitmap = await createImageBitmap(blob)
  const maxWidth = 1500
  const maxHeight = 2000
  const scale = Math.min(maxWidth / bitmap.width, maxHeight / bitmap.height, 1)
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Worker canvas is unavailable')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return {
    blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 }),
    width,
    height,
    corners: DEFAULT_CORNERS,
    confidence: 0.35,
  }
}

self.onmessage = async (event: MessageEvent<CvWorkerRequest>) => {
  const { id, blob } = event.data
  try {
    const result = 'OffscreenCanvas' in self ? await detectWithOpenCv(blob) : await fallbackProcess(blob)
    const response: CvWorkerResponse = {
      id,
      ok: true,
      processedBlob: result.blob,
      width: result.width,
      height: result.height,
      corners: result.corners,
      confidence: result.confidence,
      message: result.confidence < 0.55 ? 'Manual corner review recommended.' : undefined,
    }
    self.postMessage(response)
  } catch (error) {
    try {
      const result = await fallbackProcess(blob)
      const response: CvWorkerResponse = {
        id,
        ok: true,
        processedBlob: result.blob,
        width: result.width,
        height: result.height,
        corners: result.corners,
        confidence: result.confidence,
        message: error instanceof Error ? error.message : 'OpenCV processing fell back to manual review.',
      }
      self.postMessage(response)
    } catch (fallbackError) {
      const response: CvWorkerResponse = {
        id,
        ok: false,
        message: fallbackError instanceof Error ? fallbackError.message : 'Unable to process image.',
      }
      self.postMessage(response)
    }
  }
}
