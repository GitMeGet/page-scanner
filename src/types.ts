export type AppView = 'scan' | 'review' | 'gallery' | 'export'

export type Point = {
  x: number
  y: number
}

export type CropCorners = [Point, Point, Point, Point]

export type ProcessingMode = 'color' | 'manual'

export type SessionRecord = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  pageCount: number
}

export type PageRecord = {
  id: string
  sessionId: string
  order: number
  createdAt: number
  width: number
  height: number
  mimeType: string
  blob: Blob
  thumbnailBlob?: Blob
  cropCorners: CropCorners
  processingMode: ProcessingMode
}

export type ProcessResult = {
  sourceBlob: Blob
  processedBlob: Blob
  width: number
  height: number
  corners: CropCorners
  confidence: number
  needsManualReview: boolean
  message?: string
}
