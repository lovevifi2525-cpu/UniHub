import jsQR from 'jsqr';

export type ParsedQrKind = 'ticket' | 'event' | 'certificate' | 'unknown';

export interface ParsedQrPayload {
  kind: ParsedQrKind;
  code: string;
  raw: string;
}

export function parseQrInput(rawInput: string): ParsedQrPayload {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return { kind: 'unknown', code: '', raw: '' };
  }

  // Handle URL payloads (e.g. from native phone camera scans)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      const scanParam =
        url.searchParams.get('scan') ||
        url.searchParams.get('qr') ||
        url.searchParams.get('token');
      if (scanParam) {
        return parseQrInput(scanParam);
      }
      const eventParam = url.searchParams.get('event');
      if (eventParam) {
        return { kind: 'event', code: eventParam.trim(), raw };
      }
      const certParam = url.searchParams.get('cert');
      if (certParam) {
        return { kind: 'certificate', code: certParam.trim(), raw };
      }
    } catch {
      // Fall through to token parsing
    }
  }

  // Prefixed event token: UNIEVENT:EVENT:<CODE>
  if (/^UNIEVENT:EVENT:/i.test(raw)) {
    return {
      kind: 'event',
      code: raw.replace(/^UNIEVENT:EVENT:/i, '').trim(),
      raw,
    };
  }

  // Prefixed ticket or certificate tokens
  if (/^UNIEVENT:TICKET:/i.test(raw)) {
    return {
      kind: 'ticket',
      code: raw.replace(/^UNIEVENT:TICKET:/i, '').trim(),
      raw,
    };
  }

  if (/^UNIEVENT:CERT:/i.test(raw)) {
    return {
      kind: 'certificate',
      code: raw.replace(/^UNIEVENT:CERT:/i, '').trim(),
      raw,
    };
  }

  if (/^UNIEVT-/i.test(raw)) {
    return { kind: 'ticket', code: raw, raw };
  }

  if (/^CERT-/i.test(raw)) {
    return { kind: 'certificate', code: raw, raw };
  }

  if (/^EVT-/i.test(raw)) {
    return { kind: 'event', code: raw, raw };
  }

  return { kind: 'unknown', code: raw, raw };
}

export function buildEventQrValue(eventCode: string): string {
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://unievent-hub-491861614183.asia-southeast1.run.app';
  return `${origin}/?event=${encodeURIComponent(eventCode.trim())}`;
}

export function buildCertificateQrValue(certCode: string): string {
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://unievent-hub-491861614183.asia-southeast1.run.app';
  return `${origin}/?cert=${encodeURIComponent(certCode.trim())}`;
}

interface BarcodeDetectorLike {
  detect: (
    source: CanvasImageSource
  ) => Promise<Array<{ rawValue?: string }>>;
}

export async function detectQrInCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): Promise<string | null> {
  // Fast native BarcodeDetector when available
  const DetectorCtor = (
    window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    }
  ).BarcodeDetector;

  if (DetectorCtor) {
    try {
      const detector = new DetectorCtor({ formats: ['qr_code'] });
      const results = await detector.detect(canvas);
      const hit = results.find((r) => r.rawValue && r.rawValue.trim());
      if (hit?.rawValue) {
        return hit.rawValue.trim();
      }
    } catch {
      // Fallback to jsQR
    }
  }

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data ? decoded.data.trim() : null;
}

export async function decodeQrFromImageElement(
  img: HTMLImageElement
): Promise<string | null> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // First try scaled image (up to 1200px) so large phone photos decode quickly & cleanly
  const maxDim = 1200;
  const scale =
    Math.max(img.width, img.height) > maxDim
      ? maxDim / Math.max(img.width, img.height)
      : 1;

  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const scaledHit = await detectQrInCanvas(canvas, ctx);
  if (scaledHit) return scaledHit;

  // Retry at native resolution if scaled attempt missed small QR
  if (scale < 1) {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return detectQrInCanvas(canvas, ctx);
  }

  return null;
}
