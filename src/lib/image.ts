import type { CropCorners, Point } from '../types'

export const DEFAULT_CORNERS: CropCorners = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
]

export function cloneCorners(corners: CropCorners): CropCorners {
  return corners.map((point) => ({ ...point })) as CropCorners
}

export function clampPoint(point: Point): Point {
  return {
    x: Math.min(0.98, Math.max(0.02, point.x)),
    y: Math.min(0.98, Math.max(0.02, point.y)),
  }
}

export function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = 'image/jpeg',
  quality = 0.86,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Unable to create image blob'))
      },
      type,
      quality,
    )
  })
}

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => {
      URL.revokeObjectURL(image.src)
      reject(new Error('Unable to load image'))
    }
    image.src = URL.createObjectURL(blob)
  })
}
