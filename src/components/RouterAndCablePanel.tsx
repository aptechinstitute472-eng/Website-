import React, { useMemo, useState } from 'react';
import {
  Cable,
  Check,
  Copy,
  Download,
  Play,
  Radio,
  Router,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type {
  AiOptimizePlan,
  Language,
  NetworkInfo,
  RouterPlacementId,
  SpeedTestResult,
} from '../types/network';
import { t } from '../utils/i18n';

const ROUTER_ISOMETRIC_IMG = '/src/assets/images/router_placement_isometric_1796741621354.jpg';
const CABLES_MACRO_IMG = '/src/assets/images/cables_fiber_utp_1796741621854.jpg';

interface RouterAndCablePanelProps {
  lang: Language;
  latestSpeed: SpeedTestResult | null;
  networkInfo: NetworkInfo | null;
}

interface PlacementSpot {
  id: RouterPlacementId;
  x: number;
  y: number;
  enLabel: string;
  urLabel: string;
  basePenaltyDb: number;
  enIssue: string;
  urIssue: string;
}

const PLACEMENT_SPOTS: PlacementSpot[] = [
  {
    id: 'corner',
    x: 44,
    y: 44,
    enLabel: 'Outer Corner of Home',
    urLabel: 'Ghar Ke Ek Kone Mein',
    basePenaltyDb: 12,
    enIssue: 'Half of your Wi-Fi energy radiates outside the building, leaving far rooms weak.',
    urIssue: 'Aadha Wi-Fi signal ghar se bahar zaya ho jata hai aur door ke kamron mein signal kamzor rehta hai.',
  },
  {
    id: 'floor-tv',
    x: 92,
    y: 196,
    enLabel: 'On Floor / Behind TV Console',
    urLabel: 'Zameen Par / TV Ke Peeche',
    basePenaltyDb: 16,
    enIssue: 'TV metal shielding and floor absorption attenuate 5 GHz signals severely.',
    urIssue: 'TV ki metal screen aur zameen 5 GHz signal ko rokti hai jis se speed gir jati hai.',
  },
  {
    id: 'cabinet',
    x: 410,
    y: 196,
    enLabel: 'Inside Closed Cabinet / Drawer',
    urLabel: 'Band Almari / Cabinet Ke Andar',
    basePenaltyDb: 20,
    enIssue: 'Wood/metal enclosures trap heat (thermal throttling) and drop throughput by 40–65%.',
    urIssue: 'Band cabinet mein router garam ho kar slow hota hai aur signal 40–65% tak kam ho jata hai.',
  },
  {
    id: 'kitchen',
    x: 395,
    y: 52,
    enLabel: 'Near Kitchen / Microwave',
    urLabel: 'Kitchen / Microwave Ke Paas',
    basePenaltyDb: 18,
    enIssue: 'Microwaves, refrigerators, and plumbing cause severe 2.4 GHz RF interference and packet loss.',
    urIssue: 'Microwave, fridge aur pipes 2.4 GHz signal mein interference aur packet loss paida karte hain.',
  },
  {
    id: 'window',
    x: 235,
    y: 26,
    enLabel: 'Right Against Exterior Window',
    urLabel: 'Bahar Wali Khidki Ke Bilkul Sath',
    basePenaltyDb: 10,
    enIssue: 'Signal leaks outdoors while interior rooms sit behind multiple load-bearing walls.',
    urIssue: 'Signal khidki se bahar nikal jata hai aur andar ke kamron mein deewarein rukawat banti hain.',
  },
  {
    id: 'center-elevated',
    x: 240,
    y: 132,
    enLabel: 'Center Hallway · Elevated 1.4m (Optimal)',
    urLabel: 'Center Hallway · 4–5 Foot Ooncha (Behtareen)',
    basePenaltyDb: 0,
    enIssue: 'Optimal line-of-sight to every room with minimal wall crossings and zero appliance interference.',
    urIssue: 'Har kamre tak seedha aur balanced signal milta hai, deewaron ki rukawat sab se kam hoti hai.',
  },
];

const ROOMS = [
  { name: 'Living Room', x: 96, y: 120 },
  { name: 'Center Hall', x: 240, y: 132 },
  { name: 'Work Desk', x: 110, y: 48 },
  { name: 'Bedroom 1', x: 390, y: 185 },
  { name: 'Kitchen', x: 400, y: 52 },
];

export const RouterAndCablePanel: React.FC<RouterAndCablePanelProps> = ({
  lang,
  latestSpeed,
  networkInfo,
}) => {
  const ur = lang === 'ur-roman';

  const [currentSpot, setCurrentSpot] = useState<RouterPlacementId>('corner');
  const [band, setBand] = useState<'2.4' | '5'>('5');
  const [wallType, setWallType] = useState<'brick' | 'drywall'>('brick');
  const [isoImgFailed, setIsoImgFailed] = useState(false);
  const [cableImgFailed, setCableImgFailed] = useState(false);

  const [spotTesting, setSpotTesting] = useState<'A' | 'B' | null>(null);
  const [spotAResult, setSpotAResult] = useState<{
    medianMs: number;
    jitterMs: number;
    mbps: number;
  } | null>(null);
  const [spotBResult, setSpotBResult] = useState<{
    medianMs: number;
    jitterMs: number;
    mbps: number;
  } | null>(null);

  const [useCase, setUseCase] = useState<'gaming' | 'streaming' | 'office' | 'mobile'>('gaming');
  const [selectedOs, setSelectedOs] = useState<'windows' | 'macos' | 'linux' | 'android' | 'router'>('windows');
  const [copiedScript, setCopiedScript] = useState(false);

  const [burstTesting, setBurstTesting] = useState(false);
  const [burstResult, setBurstResult] = useState<{
    smallMs: number;
    mediumMs: number;
    largeMs: number;
    verdict: string;
  } | null>(null);

  const [completedActions, setCompletedActions] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('netpulse_checklist_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [aiPlan, setAiPlan] = useState<AiOptimizePlan | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const selectedSpotObj =
    PLACEMENT_SPOTS.find((s) => s.id === currentSpot) || PLACEMENT_SPOTS[0];
  const optimalSpotObj = PLACEMENT_SPOTS.find((s) => s.id === 'center-elevated')!;

  // ITU-R P.1238 / Free-Space Path Loss indoor propagation calculation
  const roomSignals = useMemo(() => {
    const freqMhz = band === '5' ? 5180 : 2437;
    const txPowerDbm = 20; // Typical 100 mW consumer router EIRP
    const wallLoss = wallType === 'brick' ? (band === '5' ? 12.5 : 6.5) : band === '5' ? 4.5 : 2.5;
    const pathExpLossPerMeter = band === '5' ? 1.4 : 0.9;

    const computeRssi = (dxPx: number, dyPx: number, penaltyDb: number, wallDivisorPx: number) => {
      const distPx = Math.hypot(dxPx, dyPx);
      const distM = Math.max(1.2, distPx / 26);
      const fspl = 20 * Math.log10(distM) + 20 * Math.log10(freqMhz) - 27.55;
      const estWalls = Math.floor(distPx / wallDivisorPx);
      return Math.round(txPowerDbm - fspl - distM * pathExpLossPerMeter - estWalls * wallLoss - penaltyDb * 0.6);
    };

    return ROOMS.map((room) => {
      const rssi = computeRssi(
        room.x - selectedSpotObj.x,
        room.y - selectedSpotObj.y,
        selectedSpotObj.basePenaltyDb,
        135
      );
      const optRssi = computeRssi(
        room.x - optimalSpotObj.x,
        room.y - optimalSpotObj.y,
        0,
        165
      );

      // Map -30 dBm (100%) down to -88 dBm (10%)
      const retentionPct = Math.max(10, Math.min(100, Math.round(((rssi + 90) / 55) * 100)));
      return {
        room: room.name,
        currentRssi: Math.max(-92, rssi),
        optimalRssi: Math.max(-88, optRssi),
        gainDb: Math.max(0, optRssi - rssi),
        retentionPct,
      };
    });
  }, [band, wallType, selectedSpotObj, optimalSpotObj]);

  const runLiveSpotProbe = async (spot: 'A' | 'B') => {
    setSpotTesting(spot);
    const pings: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      try {
        await fetch(`/api/speed/ping?spot=${spot}-${Date.now()}-${i}`, { cache: 'no-store' });
        if (i > 0) pings.push(performance.now() - start);
      } catch {
        // ignore failed
      }
    }

    // Measure 1 MiB timed transfer to detect real room speed difference
    let measuredMbps = 0;
    try {
      const dlStart = performance.now();
      const res = await fetch(`/api/speed/download?bytes=${1024 * 1024}&spot=${spot}-${Date.now()}`, {
        cache: 'no-store',
      });
      const buf = await res.arrayBuffer();
      const dtSec = Math.max(0.01, (performance.now() - dlStart) / 1000);
      measuredMbps = Number(((buf.byteLength * 8) / (dtSec * 1_000_000)).toFixed(1));
    } catch {
      measuredMbps = 0;
    }

    if (pings.length > 0) {
      const sorted = [...pings].sort((a, b) => a - b);
      const medianMs = Number(sorted[Math.floor(sorted.length / 2)].toFixed(1));
      let diff = 0;
      for (let i = 1; i < pings.length; i++) {
        diff += Math.abs(pings[i] - pings[i - 1]);
      }
      const jitterMs = Number((pings.length > 1 ? diff / (pings.length - 1) : 0).toFixed(1));

      if (spot === 'A') {
        setSpotAResult({ medianMs, jitterMs, mbps: measuredMbps });
      } else {
        setSpotBResult({ medianMs, jitterMs, mbps: measuredMbps });
      }
    }
    setSpotTesting(null);
  };

  const runBurstTest = async () => {
    setBurstTesting(true);
    const measurePayload = async (sizeBytes: number) => {
      const buf = new Uint8Array(sizeBytes);
      const start = performance.now();
      await fetch('/api/speed/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buf,
        cache: 'no-store',
      });
      return Number((performance.now() - start).toFixed(1));
    };

    try {
      const smallMs = await measurePayload(1024);
      const mediumMs = await measurePayload(64 * 1024);
      const largeMs = await measurePayload(512 * 1024);
      const ratio = largeMs / Math.max(1, smallMs);
      const verdict =
        ratio < 4.5
          ? ur
            ? 'Queue handling clean hai (Low fragmentation/bloat).'
            : 'Clean packet pacing and low burst queuing.'
          : ur
          ? 'Bade packets par delay barh raha hai — SQM/QoS aur MTU 1492/1500 check karein.'
          : 'Elevated delay on larger bursts — enable router QoS/SQM and verify MTU (1500/1492).';
      setBurstResult({ smallMs, mediumMs, largeMs, verdict });
    } finally {
      setBurstTesting(false);
    }
  };

  const fastestDns = networkInfo?.dnsBenchmarks?.[0]?.ip || '1.1.1.1';
  const secondaryDns = networkInfo?.dnsBenchmarks?.[1]?.ip || '8.8.8.8';

  const optimizerCommands = useMemo(() => {
    if (selectedOs === 'windows') {
      return `@echo off
:: NetPulse Lab - Windows DNS & TCP Auto-Tuning Optimizer
netsh interface ipv4 set dns name="Wi-Fi" static ${fastestDns}
netsh interface ipv4 add dns name="Wi-Fi" ${secondaryDns} index=2
netsh interface ipv4 set dns name="Ethernet" static ${fastestDns}
netsh interface ipv4 add dns name="Ethernet" ${secondaryDns} index=2
netsh int tcp set global autotuninglevel=normal
netsh int tcp set global rss=enabled
ipconfig /flushdns
echo Applied fastest DNS (${fastestDns} / ${secondaryDns}) and flushed DNS cache.`;
    }
    if (selectedOs === 'macos') {
      return `#!/bin/bash
# NetPulse Lab - macOS DNS & Cache Optimizer
networksetup -setdnsservers "Wi-Fi" ${fastestDns} ${secondaryDns}
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder
echo "Applied DNS ${fastestDns} / ${secondaryDns} and flushed mDNSResponder"`;
    }
    if (selectedOs === 'linux') {
      return `#!/bin/bash
# NetPulse Lab - Linux NetworkManager DNS & BBR Optimizer
ACTIVE_CON=$(nmcli -t -f NAME connection show --active | head -n1)
nmcli con mod "$ACTIVE_CON" ipv4.dns "${fastestDns} ${secondaryDns}"
nmcli con mod "$ACTIVE_CON" ipv4.ignore-auto-dns yes
nmcli con up "$ACTIVE_CON"
sudo sysctl -w net.core.default_qdisc=fq
sudo sysctl -w net.ipv4.tcp_congestion_control=bbr`;
    }
    if (selectedOs === 'android') {
      return `Android Settings -> Network & Internet -> Private DNS
Select: "Private DNS provider hostname"
Enter: one.one.one.one (Cloudflare) OR dns.google (Google)
Tap Save. (Instant encrypted DoT DNS across Wi-Fi & 4G/5G)`;
    }
    return `1. Open Router Admin (usually http://192.168.1.1 or http://192.168.0.1)
2. Go to DHCP / WAN DNS Settings -> Set Primary: ${fastestDns}, Secondary: ${secondaryDns}
3. Enable QoS / Smart Queue Management (SQM) at 85% of your measured speeds
4. Split 2.4 GHz (Channels 1, 6, or 11 @ 20 MHz) and 5 GHz (Channel 36-48 or 149-161 @ 80 MHz)
5. Reboot router once to clear ARP/NAT state tables`;
  }, [selectedOs, fastestDns, secondaryDns]);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(optimizerCommands);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleDownloadScript = () => {
    const ext = selectedOs === 'windows' ? 'bat' : selectedOs === 'macos' || selectedOs === 'linux' ? 'sh' : 'txt';
    const blob = new Blob([optimizerCommands], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netpulse-optimizer-${selectedOs}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleChecklist = (id: string) => {
    const next = completedActions.includes(id)
      ? completedActions.filter((item) => item !== id)
      : [...completedActions, id];
    setCompletedActions(next);
    try {
      localStorage.setItem('netpulse_checklist_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleGenerateAiPlan = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/optimize-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadMbps: latestSpeed?.downloadMbps,
          uploadMbps: latestSpeed?.uploadMbps,
          pingMs: latestSpeed?.pingMs,
          jitterMs: latestSpeed?.jitterMs,
          loadedPingMs: latestSpeed
            ? Math.max(latestSpeed.loadedDownloadPingMs, latestSpeed.loadedUploadPingMs)
            : undefined,
          isp: networkInfo?.isp,
          medium: useCase === 'mobile' ? 'Wi-Fi' : 'Mixed Wi-Fi / LAN',
          routerSpot: selectedSpotObj.enLabel,
          useCase,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate optimization plan');
      }
      setAiPlan(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI plan');
    } finally {
      setAiLoading(false);
    }
  };

  const checklistItems = [
    {
      id: 'dns',
      title: ur ? `DNS ko ${fastestDns} par change karein` : `Switch DNS to ${fastestDns} / ${secondaryDns}`,
      desc: ur ? 'Websites open hone ki speed aur browsing response foran tez hota hai.' : 'Cuts initial lookup delay on every website and app.',
    },
    {
      id: 'elevate',
      title: ur ? 'Router ko ghar ke center mein 4-5 foot ooncha rakhein' : 'Elevate router to 1.4m in central hallway',
      desc: ur ? 'Floor, almari aur microwave se door rakhne par 35–60% behtar signal milta hai.' : 'Eliminates floor/furniture absorption and reduces wall crossings.',
    },
    {
      id: 'cable',
      title: ur ? 'PC/TV ke liye Cat6 UTP LAN cable use karein' : 'Use 8-wire Cat6 UTP cable for PC, TV & Console',
      desc: ur ? 'Purani Cat5 cable speed ko 100 Mbps par lock kar deti hai; Cat6 Gigabit + 0 jitter deti hai.' : 'Replaces 100M Cat5 bottlenecks and eliminates Wi-Fi packet loss.',
    },
    {
      id: 'channel',
      title: ur ? '2.4 GHz ko Channel 1/6/11 (20MHz) aur 5 GHz ko 80MHz par set karein' : 'Lock 2.4 GHz to Ch 1/6/11 (20 MHz) & 5 GHz to 80 MHz',
      desc: ur ? 'Aas paas ke padosiyon ke Wi-Fi interference ko khatam karta hai.' : 'Prevents overlapping channel interference in dense apartments.',
    },
    {
      id: 'sqm',
      title: ur ? 'Router mein QoS / SQM Bandwidth Limiter ON karein' : 'Enable Router QoS / SQM at 85–90% line rate',
      desc: ur ? 'Jab ghar mein koi download kare tab bhi gaming aur video calls lag nahi hoti.' : 'Eliminates bufferbloat spikes during heavy household downloads.',
    },
  ];

  const mediumDecision = (() => {
    if (useCase === 'gaming') {
      return {
        primary: ur ? 'Fiber (ISP Line) + UTP Cat6 LAN Cable (Device)' : 'FTTH Fiber + Cat6 UTP Ethernet Cable',
        why: ur
          ? 'Online gaming ke liye sab se zaroori low ping aur zero jitter hai. Wi-Fi chahe kitna bhi mehnga ho, hawa mein packet collision hota hai. ISP line Fiber (FTTH) honi chahiye aur PC/Console tak UTP Cat6 LAN cable honi chahiye.'
          : 'Competitive gaming demands zero-collision latency. Keep FTTH Fiber for the street link and run a direct Cat6 UTP cable from your router to your PC/Console.',
      };
    }
    if (useCase === 'office') {
      return {
        primary: ur ? 'Symmetric Fiber (FTTH) + Cat6 LAN Cable' : 'Symmetric FTTH Fiber + Cat6 Wired Desk',
        why: ur
          ? 'Video meetings, screen sharing aur cloud uploads mein Cable/DSL ki slow upload speed rukawat dalti hai. Symmetric Fiber aur Cat6 UTP cable se calls freeze nahi hotin.'
          : 'Upload speed and packet consistency matter most for Zoom/Teams and cloud sync. Symmetric Fiber paired with wired Ethernet prevents call drops.',
      };
    }
    if (useCase === 'streaming') {
      return {
        primary: ur ? 'Fiber / High-Speed Cable + 5 GHz Wi-Fi 6 ya Cat6 TV Link' : 'Fiber / Coax + Cat6 for Smart TV (5 GHz for Mobile)',
        why: ur
          ? 'Smart TV ko agar router ke paas hai to UTP Cat5e/Cat6 cable se jodein, aur baqi ghar ke liye 5 GHz Wi-Fi 6 use karein.'
          : 'Connect stationary 4K TVs via Cat5e/Cat6 UTP cable and serve bedrooms with 5 GHz Wi-Fi 6.',
      };
    }
    return {
      primary: ur ? 'Fiber + Wi-Fi 6 Mesh (UTP Wired Backhaul ke sath)' : 'FTTH Fiber + Wi-Fi 6 Mesh (Wired UTP Backhaul)',
      why: ur
        ? 'Phones aur laptops ke liye wireless zaroori hai, lekin agar ghar bara hai to 2 routers ko aapas mein UTP Cat6 cable (Wired Backhaul) se jodein.'
        : 'Wireless is ideal for phones and tablets. For multi-floor homes, link mesh nodes together using Cat6 UTP Ethernet backhaul.',
    };
  })();

  const heatRadius = band === '5' ? 145 : 195;

  return (
    <section className="space-y-6" aria-label="Router Placement and Connection Medium Optimizer">
      {/* PART A: Interactive Router Placement Detector & Isometric + Heatmap Simulator */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <p className="text-xs font-medium text-sky-400">
              {ur ? 'RF Signal Heatmap & Room Coverage Detector' : 'RF Wall Attenuation & Placement Simulator'}
            </p>
            <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-white mt-1">
              {t(lang, 'routerTitle')}
            </h2>
            <p className="text-sm text-slate-300 mt-1 max-w-3xl">{t(lang, 'routerSub')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => runLiveSpotProbe('A')}
              disabled={spotTesting !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Radio className="w-4 h-4 text-emerald-400" />
              {spotTesting === 'A'
                ? 'Measuring...'
                : ur
                ? '1. Router Ke Paas Measure Karein (Spot A)'
                : '1. Measure Near Router (Spot A)'}
            </button>

            <button
              type="button"
              onClick={() => runLiveSpotProbe('B')}
              disabled={spotTesting !== null}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Radio className="w-4 h-4" />
              {spotTesting === 'B'
                ? 'Measuring...'
                : ur
                ? '2. Apne Kamre Mein Measure Karein (Spot B)'
                : '2. Measure Current Room (Spot B)'}
            </button>
          </div>
        </div>

        {/* Live Spot A vs Spot B Comparison Bar */}
        {(spotAResult || spotBResult) && (
          <div className="mt-5 p-4 bg-[#090E17] border border-slate-800 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="text-xs font-mono tabular-nums">
              <div className="text-emerald-400 font-semibold font-sans">
                {ur ? 'Spot A (Router Ke Paas)' : 'Spot A (Near Router)'}
              </div>
              {spotAResult ? (
                <div className="text-slate-200 mt-1">
                  {spotAResult.mbps} Mbps · {spotAResult.medianMs} ms · {spotAResult.jitterMs} ms jitter
                </div>
              ) : (
                <div className="text-slate-500 mt-1">Not measured yet</div>
              )}
            </div>

            <div className="text-xs font-mono tabular-nums">
              <div className="text-sky-400 font-semibold font-sans">
                {ur ? 'Spot B (Aapka Kamra)' : 'Spot B (Current Room)'}
              </div>
              {spotBResult ? (
                <div className="text-slate-200 mt-1">
                  {spotBResult.mbps} Mbps · {spotBResult.medianMs} ms · {spotBResult.jitterMs} ms jitter
                </div>
              ) : (
                <div className="text-slate-500 mt-1">Walk to your room &amp; click Spot B</div>
              )}
            </div>

            <div className="text-xs">
              {spotAResult && spotBResult ? (
                (() => {
                  const speedDropPct =
                    spotAResult.mbps > 0
                      ? Math.round(((spotAResult.mbps - spotBResult.mbps) / spotAResult.mbps) * 100)
                      : 0;
                  const pingDelta = Number((spotBResult.medianMs - spotAResult.medianMs).toFixed(1));
                  return (
                    <div>
                      <span className="font-semibold text-white">
                        {speedDropPct > 25
                          ? ur
                            ? `Deewaron ki wajah se ${speedDropPct}% speed loss ho rahi hai`
                            : `${speedDropPct}% throughput loss across rooms`
                          : ur
                          ? 'Signal loss minimal hai'
                          : 'Minimal signal drop across rooms'}
                      </span>
                      <span className="block text-slate-400 font-mono mt-0.5">
                        Ping delta: {pingDelta >= 0 ? `+${pingDelta}` : pingDelta} ms
                      </span>
                    </div>
                  );
                })()
              ) : (
                <span className="text-slate-400">
                  {ur
                    ? 'Asli room signal loss dekhne ke liye Spot A aur Spot B dono measure karein.'
                    : 'Measure both Spot A and Spot B to calculate real wall signal drop.'}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-6 items-start">
          {/* Controls + Isometric Visual Preview */}
          <div className="lg:col-span-5 space-y-5">
            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#090E17] aspect-[4/3]">
              {!isoImgFailed ? (
                <img
                  src={ROUTER_ISOMETRIC_IMG}
                  alt="Isometric 3D floorplan showing central elevated router radiating concentric Wi-Fi waves"
                  referrerPolicy="no-referrer"
                  onError={() => setIsoImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-6">
                  <Router className="w-10 h-10 text-sky-400 mb-2" />
                  <span className="text-xs">Central Elevated Router Coverage</span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#090E17] via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-3 left-3 right-3 text-xs text-slate-200 flex items-center justify-between">
                <span className="font-semibold">
                  {ur ? 'Ideal Placement Model (1.4m Center)' : 'Target Architecture (1.4m Center)'}
                </span>
                <span className="font-mono text-emerald-400">360° RF</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">
                {ur ? '1. Abhi Aapka Router Kahan Parha Hai? (Click Karein)' : '1. Where is your router currently placed?'}
              </label>
              <div className="space-y-1.5">
                {PLACEMENT_SPOTS.map((spot) => {
                  const active = currentSpot === spot.id;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => setCurrentSpot(spot.id)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors cursor-pointer flex items-center justify-between ${
                        active
                          ? 'bg-sky-500/15 border-sky-400 text-white font-semibold'
                          : 'bg-[#090E17] border-slate-800 text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <span>{ur ? spot.urLabel : spot.enLabel}</span>
                      <span className="font-mono text-xs text-slate-400">
                        {spot.basePenaltyDb === 0 ? '0 dB loss' : `-${spot.basePenaltyDb} dB`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-medium text-slate-400 mb-1.5">Wi-Fi Band</span>
                <div className="flex p-1 bg-[#090E17] border border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setBand('2.4')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      band === '2.4' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    2.4 GHz
                  </button>
                  <button
                    type="button"
                    onClick={() => setBand('5')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      band === '5' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    5 GHz
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-400 mb-1.5">
                  {ur ? 'Deewar Type' : 'Wall Type'}
                </span>
                <div className="flex p-1 bg-[#090E17] border border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setWallType('brick')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      wallType === 'brick' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {ur ? 'Eent/Concrete' : 'Brick/Concrete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWallType('drywall')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      wallType === 'drywall' ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    Drywall
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Dark RF Heatmap Floorplan + Room Table */}
          <div className="lg:col-span-7 space-y-5">
            <div className="border border-slate-800 rounded-xl p-4 bg-[#090E17]">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-3">
                <span className="font-semibold text-white">
                  {ur ? 'Live RF Heatmap Floorplan (Spot par click karein)' : 'Interactive RF Coverage Heatmap'}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Blue: Current · Emerald: Optimal
                </span>
              </div>

              <svg viewBox="0 0 500 240" className="w-full h-auto bg-[#060A12] border border-slate-800 rounded-lg">
                <defs>
                  <radialGradient id="rfHeat" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.48" />
                    <stop offset="45%" stopColor="#38BDF8" stopOpacity="0.24" />
                    <stop offset="78%" stopColor="#F59E0B" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#060A12" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Live RF Heatmap Plume */}
                <circle cx={selectedSpotObj.x} cy={selectedSpotObj.y} r={heatRadius} fill="url(#rfHeat)" />
                <circle
                  cx={selectedSpotObj.x}
                  cy={selectedSpotObj.y}
                  r={band === '5' ? 75 : 105}
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity="0.35"
                  strokeDasharray="4 4"
                />

                {/* Architectural Interior Walls */}
                <rect x="14" y="14" width="472" height="212" fill="none" stroke="#475569" strokeWidth="3" />
                <line x1="185" y1="14" x2="185" y2="95" stroke="#64748B" strokeWidth="2.5" />
                <line x1="185" y1="150" x2="185" y2="226" stroke="#64748B" strokeWidth="2.5" />
                <line x1="310" y1="14" x2="310" y2="105" stroke="#64748B" strokeWidth="2.5" />
                <line x1="310" y1="150" x2="310" y2="226" stroke="#64748B" strokeWidth="2.5" />
                <line x1="310" y1="105" x2="486" y2="105" stroke="#64748B" strokeWidth="2.5" />

                {/* Room Labels */}
                <text x="85" y="54" className="fill-slate-400 text-[11px] font-medium">Work Desk</text>
                <text x="68" y="176" className="fill-slate-400 text-[11px] font-medium">Living Room</text>
                <text x="212" y="114" className="fill-slate-300 text-[11px] font-medium">Center Hall</text>
                <text x="352" y="56" className="fill-amber-400/80 text-[11px] font-medium">Kitchen (RF Noise)</text>
                <text x="360" y="176" className="fill-slate-400 text-[11px] font-medium">Bedroom 1</text>

                {/* Optimal Spot Marker */}
                <g onClick={() => setCurrentSpot('center-elevated')} className="cursor-pointer">
                  <circle
                    cx={optimalSpotObj.x}
                    cy={optimalSpotObj.y}
                    r="12"
                    fill="#10B981"
                    fillOpacity="0.22"
                    stroke="#10B981"
                    strokeWidth="2"
                  />
                  <circle cx={optimalSpotObj.x} cy={optimalSpotObj.y} r="4.5" fill="#10B981" />
                </g>

                {/* Clickable Placement Spots */}
                {PLACEMENT_SPOTS.filter((s) => s.id !== 'center-elevated').map((spot) => {
                  const isSelected = spot.id === currentSpot;
                  return (
                    <g key={spot.id} onClick={() => setCurrentSpot(spot.id)} className="cursor-pointer">
                      <circle
                        cx={spot.x}
                        cy={spot.y}
                        r={isSelected ? 11 : 7}
                        fill={isSelected ? '#38BDF8' : '#64748B'}
                        fillOpacity={isSelected ? 0.3 : 0.25}
                        stroke={isSelected ? '#38BDF8' : '#94A3B8'}
                        strokeWidth={isSelected ? 2.5 : 1.5}
                      />
                      <circle
                        cx={spot.x}
                        cy={spot.y}
                        r="3.5"
                        fill={isSelected ? '#38BDF8' : '#94A3B8'}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Placement Verdict */}
            <div className="p-4 border border-slate-800 rounded-xl bg-[#090E17] space-y-2">
              <div className="text-xs font-semibold text-sky-400">
                {ur ? 'Diagnosis aur Sahi Jagah:' : 'Placement Verdict:'}
              </div>
              <p className="text-sm text-slate-200">{ur ? selectedSpotObj.urIssue : selectedSpotObj.enIssue}</p>
              {currentSpot !== 'center-elevated' && (
                <p className="text-xs text-emerald-400 font-medium pt-1">
                  {ur
                    ? 'Behtareen Hal: Router ko ghar ke center hallway mein 4–5 foot ooncha (table/shelf par) khuli jagah rakhein, antennas seedhe upar (90°) rakhein.'
                    : 'Recommended Fix: Move router to the central hallway at 1.2–1.5m height in open air with antennas upright.'}
                </p>
              )}
            </div>

            {/* Room-by-Room Signal Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                    <th className="py-2 pr-4">{ur ? 'Kamra' : 'Room'}</th>
                    <th className="py-2 pr-4 text-right">{ur ? 'Abhi Signal' : 'Current RSSI'}</th>
                    <th className="py-2 pr-4 text-right">{ur ? 'Optimal Signal' : 'Optimal RSSI'}</th>
                    <th className="py-2 pr-4 text-right">{ur ? 'Improvement' : 'Gain'}</th>
                    <th className="py-2 text-right">{ur ? 'Speed Retention' : 'Est. Throughput'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums text-xs sm:text-sm">
                  {roomSignals.map((r) => (
                    <tr key={r.room} className="hover:bg-slate-800/40">
                      <td className="py-2 pr-4 font-sans font-medium text-white">{r.room}</td>
                      <td
                        className={`py-2 pr-4 text-right font-semibold ${
                          r.currentRssi >= -62
                            ? 'text-emerald-400'
                            : r.currentRssi >= -74
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        {r.currentRssi} dBm
                      </td>
                      <td className="py-2 pr-4 text-right text-slate-300">{r.optimalRssi} dBm</td>
                      <td className="py-2 pr-4 text-right text-emerald-400 font-semibold">
                        {r.gainDb > 0 ? `+${r.gainDb} dB` : 'Optimal'}
                      </td>
                      <td className="py-2 text-right text-slate-200">{r.retentionPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* PART B: UTP LAN Cable vs Fiber vs Wireless + Hardware Visual + Executable Optimizer */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6 lg:p-8 space-y-8">
        <div className="pb-6 border-b border-slate-800">
          <p className="text-xs font-medium text-sky-400">
            {ur ? 'Physical Layer Decision & Optimization' : 'Cable, Fiber & Wireless Architecture'}
          </p>
          <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-white mt-1">
            {t(lang, 'mediumTitle')}
          </h2>
          <p className="text-sm text-slate-300 mt-1 max-w-3xl">{t(lang, 'mediumSub')}</p>
        </div>

        {/* Hardware Macro Visual + RJ45 8-Wire vs 4-Wire Schematic */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-slate-800 bg-[#090E17] min-h-[220px]">
            {!cableImgFailed ? (
              <img
                src={CABLES_MACRO_IMG}
                alt="Blue Cat6 RJ45 UTP Ethernet cable beside yellow duplex LC fiber optic connector"
                referrerPolicy="no-referrer"
                onError={() => setCableImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-400">
                <Cable className="w-10 h-10 text-sky-400 mb-2" />
                <span className="text-xs">Cat6 UTP & Duplex Fiber Optic</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090E17] via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-slate-200 font-mono">
              <span>UTP Cat6 (8-Wire)</span>
              <span className="text-amber-300">LC Duplex Fiber</span>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#090E17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-semibold text-sky-400 mb-2">
                {ur
                  ? 'Cable Pinout Diagnostic: Kyun Speed 94 Mbps Par Ruk Jati Hai?'
                  : 'Hardware Schematic: Why 4-Wire Cat5 Caps Gigabit Plans at 94 Mbps'}
              </div>
              <svg viewBox="0 0 560 112" className="w-full h-auto">
                {/* Cat6 8-Wire Full Duplex */}
                <rect x="10" y="10" width="255" height="92" rx="8" fill="#0F172A" stroke="#1E293B" />
                <text x="24" y="30" className="fill-emerald-400 text-[11px] font-mono font-bold">
                  Cat5e / Cat6 (8 Pins · 1000+ Mbps)
                </text>
                {[
                  '#F97316', '#FB923C', '#22C55E', '#3B82F6',
                  '#60A5FA', '#4ADE80', '#A16207', '#CA8A04',
                ].map((color, idx) => (
                  <g key={idx}>
                    <rect x={24 + idx * 28} y="42" width="18" height="36" rx="3" fill={color} opacity="0.9" />
                    <text x={33 + idx * 28} y="92" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                      P{idx + 1}
                    </text>
                  </g>
                ))}

                {/* Legacy 4-Wire Cap */}
                <rect x="285" y="10" width="265" height="92" rx="8" fill="#0F172A" stroke="#1E293B" />
                <text x="299" y="30" className="fill-amber-400 text-[11px] font-mono font-bold">
                  Legacy / Damaged (4 Pins · 100 Mbps Cap)
                </text>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                  const active = idx === 0 || idx === 1 || idx === 2 || idx === 5;
                  return (
                    <g key={idx}>
                      <rect
                        x={299 + idx * 29}
                        y="42"
                        width="18"
                        height="36"
                        rx="3"
                        fill={active ? '#F59E0B' : '#1E293B'}
                        stroke={active ? 'none' : '#334155'}
                      />
                      <text x={308 + idx * 29} y="92" textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                        {active ? `P${idx + 1}` : 'NC'}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              {ur
                ? 'Agar aapke LAN cable ke 8 mein se sirf 4 pins connected hon to link 100 Mbps se aage nahi jata. Hamesha 8-pin Cat6 cable use karein.'
                : '1000BASE-T Gigabit requires all 4 twisted pairs (8 pins). Missing pins 4, 5, 7, or 8 force a 100 Mbps Fast Ethernet fallback.'}
            </p>
          </div>
        </div>

        {/* Use-case decision engine + Comparison Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="text-xs font-semibold text-slate-300">
              {ur ? 'Aapka Main Use Case Select Karein:' : 'Select Your Primary Use Case:'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'gaming' as const, label: 'Gaming & Low Ping' },
                { id: 'office' as const, label: ur ? 'Office / Video Calls' : 'Remote Work / Uploads' },
                { id: 'streaming' as const, label: ur ? '4K TV & Family' : '4K Streaming & Family' },
                { id: 'mobile' as const, label: ur ? 'Phones / Multi-Floor' : 'Mobile & Multi-Floor' },
              ].map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUseCase(u.id)}
                  className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                    useCase === u.id
                      ? 'bg-sky-400 text-slate-950 border-sky-400 font-semibold'
                      : 'bg-[#090E17] text-slate-300 border-slate-800 hover:bg-slate-800/60'
                  }`}
                >
                  {u.label}
                </button>
              ))}
            </div>

            <div className="p-4 border border-slate-800 rounded-xl bg-[#090E17]">
              <div className="text-xs text-sky-400">{ur ? 'Behtareen Faisla:' : 'Recommended Setup:'}</div>
              <div className="text-base font-bold text-white mt-1">{mediumDecision.primary}</div>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">{mediumDecision.why}</p>
            </div>
          </div>

          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-2.5 pr-4">{ur ? 'Medium / Cable' : 'Connection Medium'}</th>
                  <th className="py-2.5 pr-4">{ur ? 'Asli Speed Limit' : 'Max Throughput'}</th>
                  <th className="py-2.5 pr-4">{ur ? 'Latency & Jitter' : 'Latency / Jitter'}</th>
                  <th className="py-2.5">{ur ? 'Kab Use Karein' : 'Best Role'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs sm:text-sm">
                <tr>
                  <td className="py-3 pr-4 font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <Router className="w-4 h-4 text-sky-400" /> Fiber Optic (FTTH)
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">100 – 10,000 Mbps</td>
                  <td className="py-3 pr-4 text-emerald-400 font-medium">1–5 ms · Symmetric</td>
                  <td className="py-3 text-slate-300">
                    {ur ? 'ISP se ghar tak main internet line (Sab se behtar)' : 'Best incoming ISP line to your router/ONT'}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <Cable className="w-4 h-4 text-emerald-400" /> UTP Cat6 / Cat6a LAN
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">1,000 – 10,000 Mbps</td>
                  <td className="py-3 pr-4 text-emerald-400 font-medium">&lt; 1 ms · Zero Jitter</td>
                  <td className="py-3 text-slate-300">
                    {ur ? 'Router se PC, Gaming Console, Smart TV aur 2nd Router tak' : 'Router to PC, Console, TV, or Mesh Backhaul'}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <Cable className="w-4 h-4 text-amber-400" /> Old UTP Cat5 (4-Wire)
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-amber-400">100 Mbps Max Cap</td>
                  <td className="py-3 pr-4 text-slate-300">1–2 ms</td>
                  <td className="py-3 text-slate-300">
                    {ur ? 'Agar speed 94 Mbps par ruk jaye to ise Cat6 se badlein' : 'Replace with 8-wire Cat5e/Cat6 if capped at ~94 Mbps'}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <Wifi className="w-4 h-4 text-sky-400" /> Wireless (Wi-Fi 6 / 5 GHz)
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">300 – 1,200 Mbps</td>
                  <td className="py-3 pr-4 text-amber-400 font-medium">3–15 ms · Wall Loss</td>
                  <td className="py-3 text-slate-300">
                    {ur ? 'Mobile phones, tablets aur laptops ke liye (1–2 deewar ke andar)' : 'Best for mobile devices within 1–2 rooms of router'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Executable Optimization Actions ("Perform bhi krwae") */}
        <div className="border-t border-slate-800 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {ur
                    ? '1-Click DNS & TCP Optimization Perform Karein'
                    : 'Executable DNS & TCP Performance Optimizer'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {ur
                    ? `Benchmarked Fastest DNS: ${fastestDns} · Secondary: ${secondaryDns}`
                    : `Auto-selected fastest DNS from live benchmark: ${fastestDns} / ${secondaryDns}`}
                </p>
              </div>
              <button
                type="button"
                onClick={runBurstTest}
                disabled={burstTesting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 rounded-md hover:bg-sky-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {burstTesting
                  ? 'Testing...'
                  : ur
                  ? 'MTU / Packet Burst Test Chalayein'
                  : 'Run Live MTU Burst Test'}
              </button>
            </div>

            {burstResult && (
              <div className="p-3.5 bg-[#090E17] border border-slate-800 rounded-lg text-xs space-y-1">
                <div className="font-mono tabular-nums text-slate-200">
                  1 KB: <strong className="text-sky-400">{burstResult.smallMs} ms</strong> · 64 KB:{' '}
                  <strong className="text-sky-400">{burstResult.mediumMs} ms</strong> · 512 KB:{' '}
                  <strong className="text-sky-400">{burstResult.largeMs} ms</strong>
                </div>
                <div className="text-emerald-400 font-medium">{burstResult.verdict}</div>
              </div>
            )}

            <div className="flex flex-wrap gap-1 p-1 bg-[#090E17] border border-slate-800 rounded-lg w-fit">
              {(['windows', 'macos', 'linux', 'android', 'router'] as const).map((os) => (
                <button
                  key={os}
                  type="button"
                  onClick={() => setSelectedOs(os)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedOs === os ? 'bg-sky-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {os === 'macos' ? 'macOS' : os}
                </button>
              ))}
            </div>

            <pre className="p-4 bg-[#060A12] border border-slate-800 text-sky-300 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
              {optimizerCommands}
            </pre>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyScript}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedScript ? (ur ? 'Copy Ho Gaya' : 'Copied') : ur ? 'Commands Copy Karein' : 'Copy Commands'}
              </button>

              <button
                type="button"
                onClick={handleDownloadScript}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {ur ? 'Ready Script Download Karein' : 'Download Executable Script'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-white">
                  {ur ? 'Step-by-Step Performance Checklist' : 'Hands-On Optimization Checklist'}
                </h3>
                <span className="text-xs font-mono tabular-nums text-sky-400">
                  {completedActions.length}/{checklistItems.length}
                </span>
              </div>
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#090E17]">
                {checklistItems.map((item) => {
                  const checked = completedActions.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-start gap-3 p-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleChecklist(item.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-700 bg-slate-900 text-sky-400"
                      />
                      <div>
                        <div
                          className={`text-sm font-medium ${
                            checked ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">{item.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="border border-slate-800 rounded-xl p-4 bg-[#090E17] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">
                  {ur ? 'Aapke Test Ke Mutabiq Custom Fix Plan' : 'Personalized Diagnostic Action Plan'}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateAiPlan}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-md hover:bg-emerald-300 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading
                    ? 'Analyzing...'
                    : ur
                    ? 'Custom Plan Banayein'
                    : 'Generate Plan'}
                </button>
              </div>

              {aiError && <p className="text-xs text-red-400">{aiError}</p>}

              {aiPlan ? (
                <div className="space-y-2.5 text-xs">
                  <div className="font-semibold text-white text-sm">{aiPlan.verdictTitle}</div>
                  <div className="text-slate-300">
                    <strong className="text-sky-400">{aiPlan.recommendedMedium}:</strong> {aiPlan.mediumReason}
                  </div>
                  <div className="text-slate-300">
                    <strong className="text-emerald-400">Router Fix:</strong> {aiPlan.routerPlacementFix}
                  </div>
                  <ul className="space-y-1.5 pt-1">
                    {aiPlan.actionSteps?.map((step, i) => (
                      <li key={i} className="p-2.5 bg-[#0F172A] border border-slate-800 rounded-lg">
                        <div className="font-semibold text-white">
                          {step.title} · <span className="text-sky-400">{step.impact}</span>
                        </div>
                        <div className="text-slate-400 mt-0.5">{step.instruction}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {ur
                    ? 'Speed test aur router spot ke hisaab se tailored step-by-step hal lene ke liye button dabayein.'
                    : 'Generate a tailored action plan using your measured Mbps, ping, ISP, and router spot.'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
