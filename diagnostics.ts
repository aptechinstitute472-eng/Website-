import type {
  BrowserNetworkHints,
  DetectedIssue,
  Language,
  NetworkInfo,
  SpeedSample,
  SpeedTestResult,
  TestPhase,
} from '../types/network';

export interface SpeedTestProgress {
  phase: TestPhase;
  currentMbps: number;
  pingMs: number;
  jitterMs: number;
  loadedPingMs: number;
  progressPct: number;
  sample?: SpeedSample;
}

function calcGrade(deltaMs: number): SpeedTestResult['bufferbloatGrade'] {
  if (deltaMs <= 5) return 'A+';
  if (deltaMs <= 18) return 'A';
  if (deltaMs <= 45) return 'B';
  if (deltaMs <= 95) return 'C';
  if (deltaMs <= 180) return 'D';
  return 'F';
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx];
}

// RFC 3550 smoothed interarrival jitter / consecutive mean delta
function calcJitter(samples: number[]): number {
  if (samples.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < samples.length; i++) {
    sum += Math.abs(samples[i] - samples[i - 1]);
  }
  return Number((sum / (samples.length - 1)).toFixed(1));
}

async function measureSinglePing(): Promise<number | null> {
  const start = performance.now();
  try {
    const res = await fetch(`/api/speed/ping?t=${Date.now()}-${Math.random()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    await res.json();
    return Number((performance.now() - start).toFixed(1));
  } catch {
    return null;
  }
}

export async function measureClientDirectDohLatency(): Promise<{
  cloudflareMs: number | null;
  googleMs: number | null;
}> {
  const probeUrl = async (url: string): Promise<number | null> => {
    try {
      // Warmup connection first
      await fetch(url, {
        headers: { Accept: 'application/dns-json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(2500),
      });
      const t0 = performance.now();
      const r = await fetch(`${url}&_=${Date.now()}`, {
        headers: { Accept: 'application/dns-json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(2500),
      });
      if (!r.ok) return null;
      await r.json();
      return Number((performance.now() - t0).toFixed(1));
    } catch {
      return null;
    }
  };

  const [cloudflareMs, googleMs] = await Promise.all([
    probeUrl('https://cloudflare-dns.com/dns-query?name=example.com&type=A'),
    probeUrl('https://dns.google/resolve?name=example.com&type=A'),
  ]);

  return { cloudflareMs, googleMs };
}

export async function runRealSpeedTest(
  onProgress: (p: SpeedTestProgress) => void,
  signal?: AbortSignal,
  ispName?: string
): Promise<SpeedTestResult> {
  const testStart = performance.now();

  // Phase 1: 16 Ping probes (probe 0 is connection warmup, 1..15 are measured)
  onProgress({
    phase: 'ping',
    currentMbps: 0,
    pingMs: 0,
    jitterMs: 0,
    loadedPingMs: 0,
    progressPct: 3,
  });

  const pingSamples: number[] = [];
  let failedPings = 0;

  // Kick off direct browser DoH probe in parallel during ping phase
  const dohPromise = measureClientDirectDohLatency();

  for (let i = 0; i < 16; i++) {
    if (signal?.aborted) throw new Error('Test cancelled');
    const ms = await measureSinglePing();
    if (ms === null) {
      if (i > 0) failedPings++;
    } else if (i > 0) {
      pingSamples.push(ms);
    }

    const sortedSoFar = [...pingSamples].sort((a, b) => a - b);
    const med = percentile(sortedSoFar, 50);
    const jit = calcJitter(pingSamples);
    onProgress({
      phase: 'ping',
      currentMbps: 0,
      pingMs: Number(med.toFixed(1)),
      jitterMs: jit,
      loadedPingMs: Number(med.toFixed(1)),
      progressPct: 3 + (i + 1) * 1.1,
    });
  }

  const sortedPings = [...pingSamples].sort((a, b) => a - b);
  const idlePing =
    pingSamples.length > 0
      ? Number((pingSamples.reduce((a, b) => a + b, 0) / pingSamples.length).toFixed(1))
      : 0;
  const medianPingMs = Number(percentile(sortedPings, 50).toFixed(1));
  const minPingMs = sortedPings.length > 0 ? sortedPings[0] : 0;
  const p95PingMs = Number(percentile(sortedPings, 95).toFixed(1));
  const maxPingMs = sortedPings.length > 0 ? sortedPings[sortedPings.length - 1] : 0;
  const jitterMs = calcJitter(pingSamples);

  // Quick 256 KiB pre-probe to calibrate optimal parallel streams and chunk sizes
  let preProbeMbps = 25;
  try {
    const pStart = performance.now();
    const pRes = await fetch(`/api/speed/download?bytes=${262144}&r=${Math.random()}`, {
      cache: 'no-store',
      signal,
    });
    const buf = await pRes.arrayBuffer();
    const pSec = Math.max(0.01, (performance.now() - pStart) / 1000);
    preProbeMbps = (buf.byteLength * 8) / (pSec * 1_000_000);
  } catch {
    // keep default calibration
  }

  const dlStreamCount = preProbeMbps > 60 ? 4 : preProbeMbps > 15 ? 3 : 2;
  const dlChunkBytes =
    preProbeMbps > 100 ? 8 * 1024 * 1024 : preProbeMbps > 20 ? 4 * 1024 * 1024 : 1024 * 1024;

  // Phase 2: Calibrated Multi-Stream Download (5.2s window; exclude initial 650ms TCP slow-start)
  let totalDownloadedBytes = 0;
  let sustainedStartBytes = 0;
  let sustainedStartTime = 0;
  let rampCaptured = false;
  let peakDownloadMbps = 0;

  const dlDurationMs = 5200;
  const dlRampMs = 650;
  const dlStart = performance.now();
  const dlLoadedPings: number[] = [];
  const dlAbort = new AbortController();
  const onParentAbort = () => dlAbort.abort();
  signal?.addEventListener('abort', onParentAbort);

  const dlStream = async () => {
    while (!dlAbort.signal.aborted && performance.now() - dlStart < dlDurationMs) {
      try {
        const res = await fetch(
          `/api/speed/download?bytes=${dlChunkBytes}&r=${Math.random()}`,
          { cache: 'no-store', signal: dlAbort.signal }
        );
        if (!res.body) break;
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalDownloadedBytes += value.byteLength;
          }
          if (performance.now() - dlStart >= dlDurationMs || dlAbort.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      } catch {
        break;
      }
    }
  };

  let lastBytes = 0;
  let lastTick = performance.now();
  let lastPingTick = performance.now();
  const dlInstantRates: number[] = [];

  const dlSampler = window.setInterval(async () => {
    const now = performance.now();
    const elapsed = now - dlStart;
    if (!rampCaptured && elapsed >= dlRampMs) {
      rampCaptured = true;
      sustainedStartBytes = totalDownloadedBytes;
      sustainedStartTime = now;
    }

    const dt = (now - lastTick) / 1000;
    const dBytes = totalDownloadedBytes - lastBytes;
    lastBytes = totalDownloadedBytes;
    lastTick = now;

    if (dt > 0.05) {
      const instantMbps = (dBytes * 8) / (dt * 1_000_000);
      if (elapsed >= dlRampMs && instantMbps > 0) {
        dlInstantRates.push(instantMbps);
        if (instantMbps > peakDownloadMbps) peakDownloadMbps = instantMbps;
      }
      const pct = 20 + Math.min(38, (elapsed / dlDurationMs) * 38);
      const latestLoaded =
        dlLoadedPings.length > 0
          ? dlLoadedPings.reduce((a, b) => a + b, 0) / dlLoadedPings.length
          : medianPingMs;

      onProgress({
        phase: 'download',
        currentMbps: Number(instantMbps.toFixed(2)),
        pingMs: medianPingMs,
        jitterMs,
        loadedPingMs: Number(latestLoaded.toFixed(1)),
        progressPct: pct,
        sample: {
          t: Math.round(now - testStart),
          mbps: Number(instantMbps.toFixed(2)),
          phase: 'download',
        },
      });
    }

    if (now - lastPingTick > 700) {
      lastPingTick = now;
      const lp = await measureSinglePing();
      if (lp !== null) dlLoadedPings.push(lp);
    }
  }, 160);

  await Promise.race([
    Promise.all(Array.from({ length: dlStreamCount }, () => dlStream())),
    new Promise((resolve) => setTimeout(resolve, dlDurationMs + 150)),
  ]);
  dlAbort.abort();
  clearInterval(dlSampler);
  signal?.removeEventListener('abort', onParentAbort);

  const dlEnd = performance.now();
  const sustainedDlBytes = rampCaptured
    ? Math.max(0, totalDownloadedBytes - sustainedStartBytes)
    : totalDownloadedBytes;
  const sustainedDlSec = rampCaptured
    ? Math.max(0.4, (dlEnd - sustainedStartTime) / 1000)
    : Math.max(0.5, (dlEnd - dlStart) / 1000);
  const downloadMbps = Number(((sustainedDlBytes * 8) / (sustainedDlSec * 1_000_000)).toFixed(2));
  const loadedDownloadPingMs =
    dlLoadedPings.length > 0
      ? Number(percentile([...dlLoadedPings].sort((a, b) => a - b), 50).toFixed(1))
      : medianPingMs;

  // Phase 3: Calibrated Multi-Stream Upload via XMLHttpRequest upload.onprogress (exact wire bytes!)
  if (signal?.aborted) throw new Error('Test cancelled');

  const ulStreamCount = downloadMbps > 50 ? 3 : 2;
  const ulChunkSize = downloadMbps > 60 ? 2 * 1024 * 1024 : downloadMbps > 15 ? 1024 * 1024 : 512 * 1024;
  const ulPayload = new Uint8Array(ulChunkSize);
  for (let offset = 0; offset < ulChunkSize; offset += 65536) {
    crypto.getRandomValues(ulPayload.subarray(offset, offset + 65536));
  }

  const streamLoadedBytes = new Array<number>(ulStreamCount).fill(0);
  let completedUlBytes = 0;
  let ulSustainedStartBytes = 0;
  let ulSustainedStartTime = 0;
  let ulRampCaptured = false;
  let peakUploadMbps = 0;

  const ulDurationMs = 4800;
  const ulRampMs = 650;
  const ulStart = performance.now();
  const ulLoadedPings: number[] = [];
  const activeXhrs = new Set<XMLHttpRequest>();
  let ulStopped = false;

  const stopAllUl = () => {
    ulStopped = true;
    activeXhrs.forEach((x) => x.abort());
    activeXhrs.clear();
  };
  signal?.addEventListener('abort', stopAllUl);

  const getTotalUlBytes = () =>
    completedUlBytes + streamLoadedBytes.reduce((sum, v) => sum + v, 0);

  const ulWorker = (workerIdx: number) =>
    new Promise<void>((resolve) => {
      const sendNext = () => {
        if (ulStopped || performance.now() - ulStart >= ulDurationMs) {
          resolve();
          return;
        }
        const xhr = new XMLHttpRequest();
        activeXhrs.add(xhr);
        xhr.open('POST', `/api/speed/upload?w=${workerIdx}&r=${Math.random()}`, true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.upload.onprogress = (ev) => {
          if (ulStopped) return;
          streamLoadedBytes[workerIdx] = ev.loaded;
        };

        xhr.onload = () => {
          activeXhrs.delete(xhr);
          completedUlBytes += streamLoadedBytes[workerIdx] || ulChunkSize;
          streamLoadedBytes[workerIdx] = 0;
          sendNext();
        };

        xhr.onerror = () => {
          activeXhrs.delete(xhr);
          streamLoadedBytes[workerIdx] = 0;
          resolve();
        };

        xhr.onabort = () => {
          activeXhrs.delete(xhr);
          resolve();
        };

        xhr.send(ulPayload);
      };
      sendNext();
    });

  let lastUlBytes = 0;
  let lastUlTick = performance.now();
  let lastUlPingTick = performance.now();

  const ulSampler = window.setInterval(async () => {
    const now = performance.now();
    const elapsed = now - ulStart;
    const totalUlNow = getTotalUlBytes();

    if (!ulRampCaptured && elapsed >= ulRampMs) {
      ulRampCaptured = true;
      ulSustainedStartBytes = totalUlNow;
      ulSustainedStartTime = now;
    }

    const dt = (now - lastUlTick) / 1000;
    const dBytes = Math.max(0, totalUlNow - lastUlBytes);
    lastUlBytes = totalUlNow;
    lastUlTick = now;

    if (dt > 0.05) {
      const instantMbps = (dBytes * 8) / (dt * 1_000_000);
      if (elapsed >= ulRampMs && instantMbps > peakUploadMbps) {
        peakUploadMbps = instantMbps;
      }
      const pct = 60 + Math.min(38, (elapsed / ulDurationMs) * 38);
      const latestLoaded =
        ulLoadedPings.length > 0
          ? ulLoadedPings.reduce((a, b) => a + b, 0) / ulLoadedPings.length
          : loadedDownloadPingMs;

      onProgress({
        phase: 'upload',
        currentMbps: Number(instantMbps.toFixed(2)),
        pingMs: medianPingMs,
        jitterMs,
        loadedPingMs: Number(latestLoaded.toFixed(1)),
        progressPct: pct,
        sample: {
          t: Math.round(now - testStart),
          mbps: Number(instantMbps.toFixed(2)),
          phase: 'upload',
        },
      });
    }

    if (now - lastUlPingTick > 700) {
      lastUlPingTick = now;
      const lp = await measureSinglePing();
      if (lp !== null) ulLoadedPings.push(lp);
    }
  }, 160);

  await Promise.race([
    Promise.all(Array.from({ length: ulStreamCount }, (_, idx) => ulWorker(idx))),
    new Promise((resolve) => setTimeout(resolve, ulDurationMs + 150)),
  ]);
  const totalUploadedBytes = getTotalUlBytes();
  const ulEnd = performance.now();
  stopAllUl();
  clearInterval(ulSampler);
  signal?.removeEventListener('abort', stopAllUl);

  if (signal?.aborted) throw new Error('Test cancelled');

  const sustainedUlBytes = ulRampCaptured
    ? Math.max(0, totalUploadedBytes - ulSustainedStartBytes)
    : totalUploadedBytes;
  const sustainedUlSec = ulRampCaptured
    ? Math.max(0.4, (ulEnd - ulSustainedStartTime) / 1000)
    : Math.max(0.5, (ulEnd - ulStart) / 1000);
  const uploadMbps = Number(((sustainedUlBytes * 8) / (sustainedUlSec * 1_000_000)).toFixed(2));

  const loadedUploadPingMs =
    ulLoadedPings.length > 0
      ? Number(percentile([...ulLoadedPings].sort((a, b) => a - b), 50).toFixed(1))
      : loadedDownloadPingMs;

  const maxLoadedDelta = Math.max(
    loadedDownloadPingMs - medianPingMs,
    loadedUploadPingMs - medianPingMs,
    0
  );

  const dohResults = await dohPromise;

  const finalResult: SpeedTestResult = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    pingMs: medianPingMs || idlePing,
    medianPingMs,
    minPingMs,
    p95PingMs,
    maxPingMs,
    jitterMs,
    loadedDownloadPingMs,
    loadedUploadPingMs,
    packetLossPct: Number(((failedPings / 15) * 100).toFixed(1)),
    downloadMbps,
    peakDownloadMbps: Number(Math.max(peakDownloadMbps, downloadMbps).toFixed(2)),
    uploadMbps,
    peakUploadMbps: Number(Math.max(peakUploadMbps, uploadMbps).toFixed(2)),
    bytesTransferred: totalDownloadedBytes + totalUploadedBytes,
    bufferbloatGrade: calcGrade(maxLoadedDelta),
    ispName,
    testEndpointHost: typeof window !== 'undefined' ? window.location.host : 'localhost',
    clientDohCloudflareMs: dohResults.cloudflareMs,
    clientDohGoogleMs: dohResults.googleMs,
  };

  onProgress({
    phase: 'complete',
    currentMbps: downloadMbps,
    pingMs: medianPingMs || idlePing,
    jitterMs,
    loadedPingMs: Math.max(loadedDownloadPingMs, loadedUploadPingMs),
    progressPct: 100,
  });

  return finalResult;
}

export function getBrowserNetworkHints(): BrowserNetworkHints {
  const nav = navigator as Navigator & {
    connection?: {
      effectiveType?: string;
      downlink?: number;
      rtt?: number;
      saveData?: boolean;
      type?: string;
    };
  };
  const conn = nav.connection;
  return {
    effectiveType: conn?.effectiveType?.toUpperCase() || 'Unknown',
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : null,
    saveData: Boolean(conn?.saveData),
    connectionType: conn?.type || 'Auto-detected via OS',
    online: navigator.onLine,
    cores: navigator.hardwareConcurrency || 4,
  };
}

export function analyzeNetworkIssues(
  speed: SpeedTestResult | null,
  info: NetworkInfo | null,
  hints: BrowserNetworkHints,
  lang: Language
): DetectedIssue[] {
  const issues: DetectedIssue[] = [];
  const ur = lang === 'ur-roman';

  if (!hints.online) {
    issues.push({
      id: 'offline',
      severity: 'critical',
      title: ur ? 'Internet Connection Band Hai' : 'Device Appears Offline',
      summary: ur
        ? 'Browser network adapter offline state dikha raha hai.'
        : 'Browser reports no active network link.',
      fix: ur
        ? 'Wi-Fi ya UTP LAN cable check karein aur router restart karein.'
        : 'Verify Wi-Fi association or UTP Ethernet link light and reboot router.',
      metricBadge: 'Offline',
    });
    return issues;
  }

  if (speed) {
    const bloatDelta = Math.max(
      speed.loadedDownloadPingMs - speed.pingMs,
      speed.loadedUploadPingMs - speed.pingMs
    );

    if (speed.packetLossPct > 0) {
      issues.push({
        id: 'pkt-loss',
        severity: speed.packetLossPct >= 5 ? 'critical' : 'warning',
        title: ur ? 'Packet Loss Detect Hua Hai' : 'Packet Loss Detected During Probes',
        summary: ur
          ? `${speed.packetLossPct}% ping probes fail hue hain. Is se gaming disconnect aur call freeze hoti hai.`
          : `${speed.packetLossPct}% of latency probes timed out or dropped.`,
        fix: ur
          ? '5 GHz Wi-Fi par shift hon, microwave/walls se door hon ya UTP Cat6 cable lagayein.'
          : 'Switch to wired Cat6 Ethernet or relocate closer to the 5 GHz router.',
        metricBadge: `${speed.packetLossPct}% loss`,
      });
    }

    if (bloatDelta > 45) {
      issues.push({
        id: 'bufferbloat',
        severity: bloatDelta > 100 ? 'critical' : 'warning',
        title: ur
          ? 'Bufferbloat Issue (Load Par Ping Spike)'
          : 'Bufferbloat Detected Under Load',
        summary: ur
          ? `Jab upload/download chal rahi hoti hai to median ping ${speed.pingMs}ms se barh kar ${Math.max(speed.loadedDownloadPingMs, speed.loadedUploadPingMs)}ms par chala jata hai.`
          : `Median latency spikes by +${bloatDelta.toFixed(0)} ms under load (Grade ${speed.bufferbloatGrade}).`,
        fix: ur
          ? 'Router settings mein SQM / QoS (Smart Queue Management) ON karein aur upload/download limit 85–90% par set karein.'
          : 'Enable SQM (CAKE / fq_codel) or QoS bandwidth shaping in your router at 85–90% of max speed.',
        metricBadge: `+${bloatDelta.toFixed(0)} ms bloat`,
      });
    }

    if (speed.jitterMs > 12) {
      issues.push({
        id: 'jitter',
        severity: speed.jitterMs > 30 ? 'critical' : 'warning',
        title: ur
          ? 'High Jitter (Signal Mein Utaar Chadhav)'
          : 'Unstable Latency (High Jitter)',
        summary: ur
          ? `Jitter ${speed.jitterMs} ms hai (ideal < 8 ms). Aam tor par yeh 2.4GHz Wi-Fi interference ya deewaron ki wajah se hota hai.`
          : `Jitter measured at ${speed.jitterMs} ms (ideal is under 8 ms), indicating wireless interference or unstable routing.`,
        fix: ur
          ? '5 GHz Wi-Fi par shift hon ya gaming/work PC ke liye Cat6 UTP LAN cable lagayein.'
          : 'Switch from 2.4 GHz to 5 GHz Wi-Fi, lock channel to 1/6/11 (2.4 GHz), or connect via Cat6 Ethernet.',
        metricBadge: `${speed.jitterMs} ms jitter`,
      });
    }

    if (speed.downloadMbps > 0 && speed.downloadMbps < 15) {
      issues.push({
        id: 'low-dl',
        severity: speed.downloadMbps < 5 ? 'critical' : 'warning',
        title: ur ? 'Slow Download Bandwidth' : 'Low Download Throughput',
        summary: ur
          ? `Sustained download speed sirf ${speed.downloadMbps} Mbps aa rahi hai.`
          : `Sustained download throughput is ${speed.downloadMbps} Mbps, which bottlenecks 4K streaming and multi-user households.`,
        fix: ur
          ? 'Check karein ke Ethernet cable Cat5 (100Mbps cap) to nahi, ya Wi-Fi router ko room ke center mein unchi jagah rakhein.'
          : 'Verify directly beside the router via LAN cable to rule out Wi-Fi attenuation.',
        metricBadge: `${speed.downloadMbps} Mbps DL`,
      });
    } else if (speed.downloadMbps >= 85 && speed.downloadMbps <= 99) {
      issues.push({
        id: '100m-cap',
        severity: 'warning',
        title: ur
          ? 'Possible 100 Mbps Cable / Port Cap'
          : 'Possible 100 Mbps Fast Ethernet Cap',
        summary: ur
          ? `Speed ~90-95 Mbps par ruk rahi hai. Purani 4-wire Cat5 cable ya 100M router port Gigabit speed ko cap kar raha ho sakta hai.`
          : `Throughput plateaus near 100 Mbps (${speed.downloadMbps} Mbps). A 4-wire Cat5 cable or 100M port caps Gigabit Fiber plans at ~94 Mbps.`,
        fix: ur
          ? '8-wire Cat5e ya Cat6 UTP cable use karein aur check karein ke router WAN/LAN ports Gigabit (1000 Mbps) hon.'
          : 'Upgrade patch cables to 8-wire Cat5e/Cat6 and verify Gigabit (1000BASE-T) WAN/LAN ports.',
        metricBadge: `${speed.downloadMbps} Mbps plateau`,
      });
    }

    if (speed.uploadMbps > 0 && speed.downloadMbps > 20 && speed.uploadMbps < speed.downloadMbps * 0.15) {
      issues.push({
        id: 'asym-ul',
        severity: 'warning',
        title: ur
          ? 'Asymmetric Upload Bottleneck (ADSL / Coax)'
          : 'Severe Upload Asymmetry',
        summary: ur
          ? `Download ${speed.downloadMbps} Mbps hai lekin Upload sirf ${speed.uploadMbps} Mbps hai.`
          : `Upload (${speed.uploadMbps} Mbps) is under 15% of download (${speed.downloadMbps} Mbps), typical of cable or DSL lines.`,
        fix: ur
          ? 'Agar heavy uploads ya live streaming karte hain to Symmetric Fiber (FTTH) package par shift hona best rahega.'
          : 'Consider symmetric FTTH Fiber if you run video calls, cloud backups, or live streams.',
        metricBadge: `${speed.uploadMbps} Mbps UL`,
      });
    }
  }

  if (info?.dnsBenchmarks && info.dnsBenchmarks.length > 0) {
    const fastest = info.dnsBenchmarks[0];
    if (fastest.latencyMs !== null && fastest.latencyMs > 35) {
      issues.push({
        id: 'dns-slow',
        severity: 'warning',
        title: ur ? 'DNS Resolution Slow Hai' : 'Elevated DNS Lookup Latency',
        summary: ur
          ? `Sab se tez DNS (${fastest.name} ${fastest.ip}) ${fastest.latencyMs} ms le raha hai.`
          : `Fastest tested resolver (${fastest.name}) took ${fastest.latencyMs} ms.`,
        fix: ur
          ? `Router ya device DNS ko ${fastest.ip} par set karein.`
          : `Configure primary DNS to ${fastest.ip} using the optimizer in Router & Cable.`,
        metricBadge: `${fastest.latencyMs} ms DNS`,
      });
    }
  }

  if (info?.isProxyOrVpn) {
    issues.push({
      id: 'vpn-active',
      severity: 'warning',
      title: ur ? 'VPN / Proxy Active Detected' : 'Active VPN or Proxy Tunnel Detected',
      summary: ur
        ? 'Aapki traffic VPN ya proxy server ke zariye ja rahi hai jis se asli speed kam aur ping zyada aa sakta hai.'
        : 'Traffic appears routed through a VPN or proxy exit node, adding encryption and routing overhead.',
      fix: ur
        ? 'Asli ISP speed dekhne ke liye speed test se pehle VPN temporarily band karein.'
        : 'Temporarily pause your VPN to benchmark raw ISP line speed.',
      metricBadge: 'VPN / Proxy',
    });
  }

  if (hints.saveData) {
    issues.push({
      id: 'save-data',
      severity: 'warning',
      title: ur ? 'Data Saver Mode ON Hai' : 'Browser Data Saver Enabled',
      summary: ur
        ? 'Browser ne Save-Data header enable kiya hua hai.'
        : 'Browser Save-Data preference is active, which may compress media.',
      fix: ur
        ? 'Tez browsing ke liye Data Saver off karein.'
        : 'Disable Data Saver mode when on unmetered Wi-Fi/Fiber.',
      metricBadge: 'Save-Data ON',
    });
  }

  if (issues.length === 0) {
    issues.push({
      id: 'healthy',
      severity: 'optimal',
      title: ur ? 'Network Healthy Aur Balanced Hai' : 'No Major Bottlenecks Detected',
      summary: ur
        ? 'Aapki latency, jitter aur throughput balanced lag rahe hain.'
        : 'Measured latency, jitter, packet loss, and throughput look healthy.',
      fix: ur
        ? 'Fastest DNS apply karein aur agar gaming karte hain to UTP Cat6 cable check karein.'
        : 'Apply the fastest benchmarked DNS and use Cat6 Ethernet for latency-sensitive devices.',
      metricBadge: 'Optimal',
    });
  }

  return issues;
}
