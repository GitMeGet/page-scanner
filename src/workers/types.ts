import type { CropCorners } from '../types'

export type CvWorkerRequest = {
  id: string
  type: 'process'
  blob: Blob
  corners?: CropCorners
}

export type CvWorkerResponse = {
  id: string
  ok: boolean
  processedBlob?: Blob
  width?: number
  height?: number
  corners?: CropCorners
  confidence?: number
  message?: string
}
