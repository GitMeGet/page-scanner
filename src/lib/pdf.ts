import { jsPDF } from 'jspdf'
import type { PageRecord } from '../types'
import { blobToDataUrl } from './image'
import { orderedPages } from './order'

export type ExportProgress = {
  current: number
  total: number
}

export async function exportPagesToPdf(
  pages: PageRecord[],
  onProgress?: (progress: ExportProgress) => void,
): Promise<void> {
  const ordered = orderedPages(pages)
  if (ordered.length === 0) throw new Error('Add at least one page before exporting.')

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 8
  const fitWidth = pageWidth - margin * 2
  const fitHeight = pageHeight - margin * 2

  for (const [index, page] of ordered.entries()) {
    if (index > 0) pdf.addPage('a4', 'portrait')
    const dataUrl = await blobToDataUrl(page.blob)
    const imageRatio = page.width / page.height
    let drawWidth = fitWidth
    let drawHeight = drawWidth / imageRatio
    if (drawHeight > fitHeight) {
      drawHeight = fitHeight
      drawWidth = drawHeight * imageRatio
    }
    const x = (pageWidth - drawWidth) / 2
    const y = (pageHeight - drawHeight) / 2
    pdf.addImage(dataUrl, 'JPEG', x, y, drawWidth, drawHeight, undefined, 'FAST')
    onProgress?.({ current: index + 1, total: ordered.length })
  }

  pdf.save('page-scanner-export.pdf')
}
