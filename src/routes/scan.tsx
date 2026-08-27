import { useCallback, useEffect, useRef, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning'
import { Html5Qrcode } from 'html5-qrcode'
import RequireBuyer from '../lib/require-buyer'
import { articleIdFromScan } from '../lib/scan-value'

export const Route = createFileRoute('/scan')({ component: ScanScreen })

/**
 * Article-tag scanner. One screen, two engines chosen by platform:
 *
 * - Native (Capacitor iOS/Android): @capacitor-mlkit/barcode-scanning. The
 *   camera renders behind a transparent WebView; we overlay the viewfinder.
 * - Browser: html5-qrcode, which drives getUserMedia and renders the preview
 *   into a DOM element.
 *
 * Every native call is guarded: if the native module isn't linked (running in
 * a browser, or before the wrapper project runs `cap sync`), we fall back to
 * the web engine instead of crashing. A successful decode navigates to the
 * article via the same path as manual entry.
 */
function ScanScreen() {
  const navigate = useNavigate()
  const back = useCallback(
    () => void navigate({ to: '/catalogue', search: {} }),
    [navigate],
  )

  // Guard against double-navigation: native emits a stream of barcode events.
  const handledRef = useRef(false)
  const onDecode = useCallback(
    (raw: string) => {
      if (handledRef.current) return
      const id = articleIdFromScan(raw)
      if (!id) return
      handledRef.current = true
      void navigate({ to: '/article/$id', params: { id } })
    },
    [navigate],
  )

  // Decide the engine on the client only (avoids SSR/hydration mismatch and
  // reads Capacitor after the native bridge is ready). `useWeb` can also flip
  // true if the native path turns out to be unavailable at runtime.
  const [mounted, setMounted] = useState(false)
  const [useWeb, setUseWeb] = useState(false)
  useEffect(() => {
    setUseWeb(!Capacitor.isNativePlatform())
    setMounted(true)
  }, [])

  return (
    <RequireBuyer>
      {!mounted ? (
        <ScannerChrome onClose={back} onManual={back} transparent={false}>
          <StatusCard title="Preparing camera…" />
        </ScannerChrome>
      ) : useWeb ? (
        <WebScanner onDecode={onDecode} onClose={back} onManual={back} />
      ) : (
        <NativeScanner
          onDecode={onDecode}
          onClose={back}
          onManual={back}
          onUnavailable={() => setUseWeb(true)}
        />
      )}
    </RequireBuyer>
  )
}

/* --------------------------------- Native -------------------------------- */

function NativeScanner({
  onDecode,
  onClose,
  onManual,
  onUnavailable,
}: {
  onDecode: (raw: string) => void
  onClose: () => void
  onManual: () => void
  onUnavailable: () => void
}) {
  const [phase, setPhase] = useState<'starting' | 'scanning' | 'denied'>(
    'starting',
  )

  useEffect(() => {
    let cancelled = false
    let listener: PluginListenerHandle | null = null

    async function begin() {
      try {
        // Is the native module actually present? Throws / returns false when
        // the plugin's native side isn't linked → fall back to the web engine.
        const { supported } = await BarcodeScanner.isSupported()
        if (!supported) {
          onUnavailable()
          return
        }

        let perm = await BarcodeScanner.checkPermissions()
        if (
          perm.camera === 'prompt' ||
          perm.camera === 'prompt-with-rationale'
        ) {
          perm = await BarcodeScanner.requestPermissions()
        }
        if (cancelled) return
        if (perm.camera !== 'granted' && perm.camera !== 'limited') {
          setPhase('denied')
          return
        }

        // Camera lives behind the WebView — make the WebView transparent while
        // scanning so the preview shows through our overlay.
        document.documentElement.classList.add('scanner-active')

        listener = await BarcodeScanner.addListener(
          'barcodesScanned',
          (event) => {
            const first = event.barcodes?.[0]
            const value = first?.rawValue ?? first?.displayValue
            if (value) onDecode(value)
          },
        )
        if (cancelled) return

        await BarcodeScanner.startScan()
        if (cancelled) return
        setPhase('scanning')
      } catch {
        // "not implemented" (module missing) or any start failure → web engine.
        if (!cancelled) onUnavailable()
      }
    }

    void begin()

    return () => {
      cancelled = true
      document.documentElement.classList.remove('scanner-active')
      void (async () => {
        try {
          await listener?.remove()
        } catch {
          /* already gone */
        }
        try {
          await BarcodeScanner.removeAllListeners()
        } catch {
          /* ignore */
        }
        try {
          await BarcodeScanner.stopScan()
        } catch {
          /* already stopped */
        }
      })()
    }
  }, [onDecode, onUnavailable])

  const openSettings = () => {
    void (async () => {
      try {
        await BarcodeScanner.openSettings()
      } catch {
        /* not available — the manual fallback remains */
      }
    })()
  }

  // While scanning the overlay must be transparent so the native preview shows.
  return (
    <ScannerChrome
      onClose={onClose}
      onManual={onManual}
      transparent={phase === 'scanning'}
    >
      {phase === 'starting' && <StatusCard title="Starting camera…" />}
      {phase === 'scanning' && (
        <Hint>Point at the article tag QR</Hint>
      )}
      {phase === 'denied' && (
        <StatusCard
          title="Camera access needed"
          body="Allow camera access to scan article tags, or enter the article number instead."
          actionLabel="Open settings"
          onAction={openSettings}
        />
      )}
    </ScannerChrome>
  )
}

/* ---------------------------------- Web ---------------------------------- */

const WEB_READER_ID = 'brixon-scan-reader'

function WebScanner({
  onDecode,
  onClose,
  onManual,
}: {
  onDecode: (raw: string) => void
  onClose: () => void
  onManual: () => void
}) {
  const [phase, setPhase] = useState<'starting' | 'scanning' | 'error'>(
    'starting',
  )
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    const scanner = new Html5Qrcode(WEB_READER_ID, false)

    const stop = async () => {
      try {
        await scanner.stop()
      } catch {
        /* not running */
      }
      try {
        scanner.clear()
      } catch {
        /* ignore */
      }
    }

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => onDecode(decodedText),
        // Per-frame "no code in view" callbacks — expected noise, never shown.
        () => {},
      )
      .then(() => {
        if (cancelled) {
          void stop()
          return
        }
        setPhase('scanning')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setPhase('error')
        setMessage(friendlyCameraError(err))
      })

    return () => {
      cancelled = true
      void stop()
    }
  }, [onDecode])

  return (
    <ScannerChrome
      onClose={onClose}
      onManual={onManual}
      transparent={false}
      reader={
        // Full-screen wrapper stays out of flow; the inner reader keeps real
        // width/height even after html5-qrcode forces `position: relative` on
        // it (an inline style that would otherwise beat `absolute inset-0` and
        // collapse the div — and the injected <video> — to zero size).
        <div className="absolute inset-0">
          <div id={WEB_READER_ID} className="h-full w-full" />
        </div>
      }
    >
      {phase === 'starting' && <StatusCard title="Starting camera…" />}
      {phase === 'scanning' && <Hint>Point at the article tag QR</Hint>}
      {phase === 'error' && (
        <StatusCard title="Camera unavailable" body={message} />
      )}
    </ScannerChrome>
  )
}

function friendlyCameraError(err: unknown): string {
  const name =
    typeof err === 'object' && err !== null
      ? (err as { name?: string }).name
      : undefined
  const msg =
    typeof err === 'string'
      ? err
      : typeof err === 'object' && err !== null
        ? ((err as { message?: string }).message ?? '')
        : ''

  if (name === 'NotAllowedError' || /permission|denied|notallowed/i.test(msg)) {
    return 'Camera access was blocked. Allow camera access in your browser settings, then try again — or enter the article number instead.'
  }
  if (name === 'NotFoundError' || /no camera|not ?found|devicesnotfound/i.test(msg)) {
    return 'No camera was found on this device. Enter the article number instead.'
  }
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'The camera needs a secure (HTTPS) connection. Enter the article number instead.'
  }
  return 'Could not start the camera. Enter the article number instead.'
}

/* --------------------------------- Chrome -------------------------------- */

/**
 * Shared branded frame: full-screen viewfinder with corner brackets, a close
 * button, and the manual "enter article number" fallback. `reader` slots the
 * live camera element behind the overlay (web); `transparent` drops the dark
 * backdrop so a behind-the-WebView native preview can show through.
 */
function ScannerChrome({
  children,
  onClose,
  onManual,
  transparent,
  reader,
}: {
  children?: React.ReactNode
  onClose: () => void
  onManual: () => void
  transparent: boolean
  reader?: React.ReactNode
}) {
  return (
    <div
      className={`relative flex min-h-screen flex-col items-center justify-center px-6 text-paper ${
        transparent ? 'bg-transparent' : 'bg-ink'
      }`}
    >
      {reader}

      <button
        type="button"
        onClick={onClose}
        aria-label="Close scanner"
        className="absolute right-5 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-black/30 text-paper/80 transition hover:bg-white/10 hover:text-paper pt-safe"
      >
        <X size={20} />
      </button>

      {/* Viewfinder frame — four corner brackets */}
      <div className="relative z-10 h-64 w-64">
        <Corner className="left-0 top-0 border-l-2 border-t-2" />
        <Corner className="right-0 top-0 border-r-2 border-t-2" />
        <Corner className="bottom-0 left-0 border-b-2 border-l-2" />
        <Corner className="bottom-0 right-0 border-b-2 border-r-2" />
      </div>

      <div className="relative z-10 mt-8 flex min-h-[3rem] max-w-xs flex-col items-center text-center">
        {children}
      </div>

      <button
        type="button"
        onClick={onManual}
        className="relative z-10 mt-10 rounded-lg border border-white/25 bg-black/30 px-5 py-3 font-mono text-xs uppercase tracking-widest text-paper transition hover:bg-white/10 pb-safe"
      >
        Enter article number instead
      </button>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-grotesk text-sm text-paper/80">{children}</p>
  )
}

function StatusCard({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string
  body?: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="font-grotesk text-sm font-medium text-paper">{title}</p>
      {body && <p className="font-grotesk text-sm text-paper/70">{body}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 rounded-lg border border-white/25 px-4 py-2 font-mono text-xs uppercase tracking-widest text-paper transition hover:bg-white/10"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

function Corner({ className }: { className: string }) {
  return (
    <span
      className={`absolute h-8 w-8 rounded-sm border-indigo-wash/80 ${className}`}
    />
  )
}
