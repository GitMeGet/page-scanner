<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  addPage,
  clearAllData,
  clearSession,
  deletePage,
  getOrCreateActiveSession,
  listPages,
  replacePageOrder,
} from './db/scannerDb'
import { detectFeatures, type FeatureStatus } from './lib/features'
import { canvasToBlob, clampPoint, cloneCorners, createId } from './lib/image'
import { movePageOrder } from './lib/order'
import { ObjectUrlStore } from './lib/objectUrls'
import { exportPagesToPdf, type ExportProgress } from './lib/pdf'
import { processScan } from './lib/workerClient'
import type { AppView, PageRecord, Point, ProcessResult, SessionRecord } from './types'

const videoRef = ref<HTMLVideoElement | null>(null)
const reviewFrameRef = ref<HTMLElement | null>(null)
const stream = ref<MediaStream | null>(null)
const view = ref<AppView>('scan')
const features = ref<FeatureStatus>(detectFeatures())
const session = ref<SessionRecord | null>(null)
const pages = ref<PageRecord[]>([])
const review = ref<ProcessResult | null>(null)
const reviewUrl = ref('')
const status = ref('Everything is processed locally on your device. Nothing is uploaded.')
const error = ref('')
const isCameraReady = ref(false)
const isProcessing = ref(false)
const isExporting = ref(false)
const exportProgress = ref<ExportProgress | null>(null)
const draggingCorner = ref<number | null>(null)
const galleryUrls = reactive(new Map<string, string>())
const urlStore = new ObjectUrlStore()

const pageCount = computed(() => pages.value.length)
const hasRequiredFeatures = computed(() => features.value.missing.length === 0)
const canExport = computed(() => pages.value.length > 0 && !isExporting.value)
const orderedGallery = computed(() => [...pages.value].sort((a, b) => a.order - b.order))

onMounted(async () => {
  await refreshSession()
  await startCamera()
})

onBeforeUnmount(() => {
  stopCamera()
  urlStore.revokeAll()
})

watch(pages, () => {
  for (const [id, url] of galleryUrls) {
    if (!pages.value.some((page) => page.id === id)) {
      urlStore.revoke(url)
      galleryUrls.delete(id)
    }
  }

  for (const page of pages.value) {
    if (!galleryUrls.has(page.id)) galleryUrls.set(page.id, urlStore.create(page.thumbnailBlob ?? page.blob))
  }
})

async function refreshSession(): Promise<void> {
  try {
    session.value = await getOrCreateActiveSession()
    pages.value = await listPages(session.value.id)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to open local storage.'
  }
}

async function startCamera(): Promise<void> {
  features.value = detectFeatures()
  if (!hasRequiredFeatures.value) return
  stopCamera()
  try {
    error.value = ''
    status.value = 'Requesting rear camera access...'
    stream.value = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 2560 },
      },
    })
    await nextTick()
    if (videoRef.value) {
      videoRef.value.srcObject = stream.value
      await videoRef.value.play()
      isCameraReady.value = true
      status.value = 'Frame the page, then tap capture.'
    }
  } catch (caught) {
    isCameraReady.value = false
    error.value = caught instanceof Error ? caught.message : 'Camera permission was denied.'
    status.value = 'Camera is unavailable. Check permission settings, then retry.'
  }
}

function stopCamera(): void {
  stream.value?.getTracks().forEach((track) => track.stop())
  stream.value = null
  isCameraReady.value = false
}

async function capturePage(): Promise<void> {
  if (!videoRef.value || isProcessing.value) return
  const video = videoRef.value
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) {
    error.value = 'Camera is still warming up. Try again in a moment.'
    return
  }

  try {
    isProcessing.value = true
    error.value = ''
    status.value = 'Processing page edges locally...'
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable.')
    context.drawImage(video, 0, 0, width, height)
    const blob = await canvasToBlob(canvas)
    openReview(await processScan(blob))
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to capture this page.'
  } finally {
    isProcessing.value = false
  }
}

function openReview(result: ProcessResult): void {
  if (reviewUrl.value) urlStore.revoke(reviewUrl.value)
  review.value = { ...result, corners: cloneCorners(result.corners) }
  reviewUrl.value = urlStore.create(result.processedBlob)
  view.value = 'review'
  status.value = result.needsManualReview
    ? 'Adjust the corners, then accept the page.'
    : 'Page detected. Review and accept, or adjust corners.'
}

async function acceptReview(mode: 'color' | 'manual' = 'color'): Promise<void> {
  if (!review.value || !session.value) return
  try {
    const page: PageRecord = {
      id: createId('page'),
      sessionId: session.value.id,
      order: pages.value.length,
      createdAt: Date.now(),
      width: review.value.width,
      height: review.value.height,
      mimeType: review.value.processedBlob.type || 'image/jpeg',
      blob: review.value.processedBlob,
      cropCorners: review.value.corners,
      processingMode: mode,
    }
    await addPage(page)
    await refreshSession()
    closeReview()
    view.value = 'scan'
    status.value = `Saved page ${pages.value.length}. Ready for the next capture.`
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to save this page.'
  }
}

function closeReview(): void {
  if (reviewUrl.value) urlStore.revoke(reviewUrl.value)
  reviewUrl.value = ''
  review.value = null
  draggingCorner.value = null
}

function retakeReview(): void {
  closeReview()
  view.value = 'scan'
  status.value = 'Retake when the page is framed.'
}

function cornerStyle(point: Point): Record<string, string> {
  return {
    left: `${point.x * 100}%`,
    top: `${point.y * 100}%`,
  }
}

function startCornerDrag(index: number, event: PointerEvent): void {
  draggingCorner.value = index
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveCorner(event: PointerEvent): void {
  if (draggingCorner.value === null || !reviewFrameRef.value || !review.value) return
  const rect = reviewFrameRef.value.getBoundingClientRect()
  const corners = cloneCorners(review.value.corners)
  corners[draggingCorner.value] = clampPoint({
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  })
  review.value = { ...review.value, corners }
}

function stopCornerDrag(): void {
  draggingCorner.value = null
}

async function removePage(page: PageRecord): Promise<void> {
  await deletePage(page)
  await refreshSession()
  status.value = 'Page deleted.'
}

async function movePage(fromIndex: number, toIndex: number): Promise<void> {
  const next = movePageOrder(pages.value, fromIndex, toIndex)
  pages.value = next
  await replacePageOrder(next)
}

async function exportPdf(): Promise<void> {
  try {
    isExporting.value = true
    exportProgress.value = { current: 0, total: pages.value.length }
    error.value = ''
    await exportPagesToPdf(pages.value, (progress) => {
      exportProgress.value = progress
    })
    status.value = 'PDF exported. Local session remains available.'
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to export PDF.'
  } finally {
    isExporting.value = false
  }
}

async function clearCurrentSession(): Promise<void> {
  if (!session.value || !confirm('Delete all pages in this scan session?')) return
  await clearSession(session.value.id)
  await refreshSession()
  status.value = 'Session cleared.'
}

async function wipeLocalData(): Promise<void> {
  if (!confirm('Delete all local Page Scanner Web data from this browser?')) return
  await clearAllData()
  await refreshSession()
  status.value = 'All local data deleted.'
}

function switchView(nextView: AppView): void {
  view.value = nextView
  if (nextView === 'scan' && !stream.value) void startCamera()
}
</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <div>
        <p class="eyebrow">Local scanner</p>
        <h1>Page Scanner Web</h1>
      </div>
      <div class="counter" aria-label="Saved pages">
        <strong>{{ pageCount }}</strong>
        <span>pages</span>
      </div>
    </header>

    <section v-if="!hasRequiredFeatures" class="notice error-panel">
      <strong>Unsupported browser</strong>
      <span>Missing {{ features.missing.join(', ') }}.</span>
    </section>

    <section class="notice">{{ status }}</section>
    <section class="privacy-note">Everything is processed locally on your device. Nothing is uploaded.</section>
    <section v-if="error" class="notice error-panel">{{ error }}</section>

    <section v-show="view === 'scan'" class="screen scan-screen" aria-label="Camera scanner">
      <div class="camera-frame">
        <video ref="videoRef" class="camera-preview" autoplay playsinline muted />
        <div class="page-guide" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div v-if="isProcessing" class="busy-overlay">Processing locally...</div>
      </div>

      <div class="primary-actions">
        <button class="secondary-button" type="button" @click="startCamera">Retry</button>
        <button class="capture-button" type="button" :disabled="!isCameraReady || isProcessing" @click="capturePage">
          Capture
        </button>
        <button class="secondary-button" type="button" @click="switchView('gallery')">Gallery</button>
      </div>
    </section>

    <section v-if="view === 'review' && review" class="screen review-screen" aria-label="Review crop">
      <div
        ref="reviewFrameRef"
        class="review-frame"
        @pointermove="moveCorner"
        @pointerup="stopCornerDrag"
        @pointercancel="stopCornerDrag"
      >
        <img :src="reviewUrl" alt="Captured page review" />
        <button
          v-for="(corner, index) in review.corners"
          :key="index"
          type="button"
          class="corner-handle"
          :style="cornerStyle(corner)"
          :aria-label="`Corner ${index + 1}`"
          @pointerdown="startCornerDrag(index, $event)"
        />
      </div>
      <div class="review-meta">
        <strong>Confidence {{ Math.round(review.confidence * 100) }}%</strong>
        <span v-if="review.message">{{ review.message }}</span>
      </div>
      <div class="primary-actions">
        <button class="secondary-button" type="button" @click="retakeReview">Retake</button>
        <button class="secondary-button" type="button" @click="acceptReview('manual')">Adjusted</button>
        <button class="capture-button small" type="button" @click="acceptReview('color')">Accept</button>
      </div>
    </section>

    <section v-show="view === 'gallery'" class="screen gallery-screen" aria-label="Scanned pages">
      <div v-if="orderedGallery.length === 0" class="empty-state">
        No pages saved yet. Capture the first page to start a session.
      </div>
      <ol v-else class="page-grid">
        <li v-for="(page, index) in orderedGallery" :key="page.id" class="page-card">
          <img :src="galleryUrls.get(page.id)" :alt="`Page ${index + 1}`" />
          <div class="page-card-actions">
            <span>Page {{ index + 1 }}</span>
            <button type="button" :disabled="index === 0" @click="movePage(index, index - 1)">Up</button>
            <button type="button" :disabled="index === orderedGallery.length - 1" @click="movePage(index, index + 1)">
              Down
            </button>
            <button type="button" @click="removePage(page)">Delete</button>
          </div>
        </li>
      </ol>
      <div class="primary-actions">
        <button class="secondary-button" type="button" @click="switchView('scan')">Scan</button>
        <button class="capture-button small" type="button" :disabled="!canExport" @click="switchView('export')">
          Export
        </button>
      </div>
    </section>

    <section v-show="view === 'export'" class="screen export-screen" aria-label="Export and storage">
      <div class="settings-panel">
        <h2>Export PDF</h2>
        <p>{{ pageCount }} pages will be fitted onto A4 pages in gallery order.</p>
        <progress v-if="exportProgress" :max="exportProgress.total" :value="exportProgress.current" />
        <button class="capture-button small" type="button" :disabled="!canExport" @click="exportPdf">
          {{ isExporting ? 'Exporting...' : 'Download PDF' }}
        </button>
      </div>
      <div class="settings-panel">
        <h2>Local data</h2>
        <p>Scans live in this browser's IndexedDB storage until you delete them.</p>
        <button class="secondary-button danger" type="button" @click="clearCurrentSession">Clear session</button>
        <button class="secondary-button danger" type="button" @click="wipeLocalData">Delete all local data</button>
      </div>
    </section>

    <nav class="bottom-nav" aria-label="Primary">
      <button type="button" :class="{ active: view === 'scan' }" @click="switchView('scan')">Scan</button>
      <button type="button" :class="{ active: view === 'gallery' }" @click="switchView('gallery')">Gallery</button>
      <button type="button" :class="{ active: view === 'export' }" @click="switchView('export')">Export</button>
    </nav>
  </main>
</template>
