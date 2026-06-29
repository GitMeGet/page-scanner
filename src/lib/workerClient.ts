import type { ProcessResult } from '../types'
import type { CvWorkerRequest, CvWorkerResponse } from '../workers/types'
import CvWorker from '../workers/cvWorker?worker'

export function processScan(blob: Blob): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const worker = new CvWorker()

    worker.onmessage = (event: MessageEvent<CvWorkerResponse>) => {
      const response = event.data
      if (response.id !== id) return
      worker.terminate()
      if (!response.ok || !response.processedBlob || !response.corners || !response.width || !response.height) {
        reject(new Error(response.message ?? 'Image processing failed.'))
        return
      }
      resolve({
        sourceBlob: blob,
        processedBlob: response.processedBlob,
        width: response.width,
        height: response.height,
        corners: response.corners,
        confidence: response.confidence ?? 0,
        needsManualReview: (response.confidence ?? 0) < 0.55,
        message: response.message,
      })
    }

    worker.onerror = (error) => {
      worker.terminate()
      reject(new Error(error.message))
    }

    const request: CvWorkerRequest = { id, type: 'process', blob }
    worker.postMessage(request)
  })
}
