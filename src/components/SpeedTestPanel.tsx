import React from 'react';
import { Activity, ArrowDown, ArrowUp, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import type { Language, SpeedSample, SpeedTestResult, TestPhase } from '../types/network';
import type { SpeedTestProgress } from '../utils/diagnostics';
import { t } from '../utils/i18n';

interface SpeedTestPanelProps {
  lang: Language;
  phase: TestPhase;
  progress: SpeedTestProgress;
  samples: SpeedSample[];
  latestResult: SpeedTestResult | null;
  history: SpeedTestResult[];
  errorMessage: string | null;
  onStartTest: () => void;
  onCancelTest: () => void;
  onClearHistory: () => void;
}

function getGaugeMax(mbps: number): number {
  if (mbps <= 50) return 100;
  if (mbps <= 200) return 250;
  if (mbps <= 500) return 500;
  return 1000;
}

function getReadinessAssessments(result: SpeedTestResult | null, lang: Language) {
  const ur = lang === 'ur-roman';
  if (!result) {
    return [
      {
        label: '4K UHD Streaming',
        status: ur ? 'Test Pending' : 'Pending Test',
        tier: 'neutral' as const,
        note: ur ? 'Kam az kam 25 Mbps zaroori' : 'Requires >= 25 Mbps',
      },
      {
        label: ur ? 'Online Gaming' : 'Competitive Gaming',
        status: ur ? 'Test Pending' : 'Pending Test',
        tier: 'neutral' as const,
        note: ur ? 'Ping < 35ms aur Jitter < 10ms' : 'Requires < 35 ms ping',
      },
      {
        label: ur ? 'Zoom / Video Calls' : 'HD Video Conferencing',
        status: ur ? 'Test Pending' : 'Pending Test',
        tier: 'neutral' as const,
        note: ur ? 'Upload >= 5 Mbps aur Grade A/B' : 'Requires >= 5 Mbps upload',
      },
      {
        label: ur ? 'Large Cloud Backups' : 'Cloud Sync & Backups',
        status: ur ? 'Test Pending' : 'Pending Test',
        tier: 'neutral' as const,
        note: ur ? 'Tez Upload speed behtar' : 'Scales with upload Mbps',
      },
    ];
  }

  const streamOk = result.downloadMbps >= 25;
  const gameOk = result.pingMs <= 45 && result.jitterMs <= 12 && result.bufferbloatGrade !== 'F';
  const callOk = result.uploadMbps >= 5 && result.downloadMbps >= 10 && result.jitterMs <= 20;
  const backupOk = result.uploadMbps >= 20;

  return [
    {
      label: '4K UHD Streaming',
      status: streamOk ? (ur ? 'Behtareen' : 'Ready') : result.downloadMbps >= 8 ? (ur ? '1080p HD Ok' : 'HD Only') : (ur ? 'Slow' : 'Limited'),
      tier: streamOk ? ('good' as const) : result.downloadMbps >= 8 ? ('warn' as const) : ('bad' as const),
      note: `${result.downloadMbps} Mbps DL`,
    },
    {
      label: ur ? 'Online Gaming' : 'Competitive Gaming',
      status: gameOk ? (ur ? 'Smooth' : 'Optimal') : result.pingMs <= 80 ? (ur ? 'Average' : 'Playable') : (ur ? 'Lag Risk' : 'High Lag'),
      tier: gameOk ? ('good' as const) : result.pingMs <= 80 ? ('warn' as const) : ('bad' as const),
      note: `${result.pingMs} ms · Bloat ${result.bufferbloatGrade}`,
    },
    {
      label: ur ? 'Zoom / Video Calls' : 'HD Video Conferencing',
      status: callOk ? (ur ? 'Clear Calls' : 'Stable') : (ur ? 'Freeze Risk' : 'Unstable'),
      tier: callOk ? ('good' as const) : ('warn' as const),
      note: `${result.uploadMbps} Mbps UL · ${result.jitterMs} ms jitter`,
    },
    {
      label: ur ? 'Large Cloud Backups' : 'Cloud Sync & Backups',
      status: backupOk ? (ur ? 'Tez Upload' : 'Fast') : result.uploadMbps >= 5 ? (ur ? 'Munasib' : 'Moderate') : (ur ? 'Sust' : 'Slow'),
      tier: backupOk ? ('good' as const) : result.uploadMbps >= 5 ? ('warn' as const) : ('bad' as const),
      note: `${result.uploadMbps} Mbps UL`,
    },
  ];
}

export const SpeedTestPanel: React.FC<SpeedTestPanelProps> = ({
  lang,
  phase,
  progress,
  samples,
  latestResult,
  history,
  errorMessage,
  onStartTest,
  onCancelTest,
  onClearHistory,
}) => {
  const isRunning = phase === 'ping' || phase === 'download' || phase === 'upload';
  const activeMbps =
    phase === 'download' || phase === 'upload'
      ? progress.currentMbps
      : latestResult?.downloadMbps ?? 0;

  const gaugeMax = getGaugeMax(Math.max(activeMbps, latestResult?.peakDownloadMbps ?? 0));
  const clampedRatio = Math.min(1, Math.max(0, activeMbps / gaugeMax));

  // 240-degree calibrated cockpit arc (from 150° to 390°)
  const cx = 170;
  const cy = 160;
  const radius = 122;
  const startAngleDeg = 150;
  const sweepDeg = 240;
  const endAngleDeg = startAngleDeg + sweepDeg;

  const polarToXY = (deg: number, r: number) => {
    const rad = (deg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (r: number, a1: number, a2: number) => {
    const p1 = polarToXY(a1, r);
    const p2 = polarToXY(a2, r);
    const largeArc = a2 - a1 <= 180 ? '0' : '1';
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const activeEndDeg = startAngleDeg + clampedRatio * sweepDeg;
  const needleTip = polarToXY(activeEndDeg, radius - 22);
  const activeColor = phase === 'upload' ? '#10B981' : '#38BDF8';

  const tickMarks = Array.from({ length: 25 }, (_, i) => {
    const ratio = i / 24;
    const deg = startAngleDeg + ratio * sweepDeg;
    const isMajor = i % 4 === 0;
    const outer = polarToXY(deg, radius + 11);
    const inner = polarToXY(deg, radius + (isMajor ? 1 : 5));
    const labelPos = polarToXY(deg, radius + 24);
    const val = Math.round(ratio * gaugeMax);
    return { outer, inner, labelPos, isMajor, val };
  });

  const phaseLabel = (() => {
    if (phase === 'ping') return t(lang, 'phasePing');
    if (phase === 'download') return t(lang, 'phaseDownload');
    if (phase === 'upload') return t(lang, 'phaseUpload');
    if (phase === 'complete') return t(lang, 'phaseComplete');
    return t(lang, 'phaseIdle');
  })();

  // Build SVG waveform points + area fill for download and upload
  const dlSamples = samples.filter((s) => s.phase === 'download');
  const ulSamples = samples.filter((s) => s.phase === 'upload');
  const maxSampleMbps = Math.max(
    10,
    ...samples.map((s) => s.mbps),
    latestResult?.downloadMbps ?? 0,
    latestResult?.uploadMbps ?? 0
  );

  const buildPath = (list: SpeedSample[], offsetLeftRatio = 0, spanRatio = 1) => {
    if (list.length < 2) return { line: '', area: '' };
    const pts = list.map((s, idx) => {
      const x = (offsetLeftRatio + (idx / Math.max(1, list.length - 1)) * spanRatio) * 560;
      const y = 148 - Math.min(130, (s.mbps / maxSampleMbps) * 124);
      return { x, y };
    });
    const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area = `M ${pts[0].x.toFixed(1)},148 L ${pts
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' L ')} L ${pts[pts.length - 1].x.toFixed(1)},148 Z`;
    return { line, area };
  };

  const dlShape = buildPath(dlSamples, 0, ulSamples.length > 0 ? 0.5 : 1);
  const ulShape = buildPath(ulSamples, 0.52, 0.48);
  const readiness = getReadinessAssessments(latestResult, lang);

  return (
    <section className="space-y-6" aria-label="Speed Test Dashboard">
      {/* Main Telemetry Cockpit */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <p className="text-xs font-medium text-sky-400">
              {phaseLabel}
              {latestResult?.ispName ? ` · ${latestResult.ispName}` : ''}
            </p>
            <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-white mt-1">
              {lang === 'ur-roman' ? 'Asli Multi-Stream Speed & Latency Cockpit' : 'Live Multi-Stream Speed & Bufferbloat Cockpit'}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isRunning ? (
              <button
                type="button"
                onClick={onCancelTest}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-300 bg-red-950/60 border border-red-800/80 rounded-lg hover:bg-red-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                {lang === 'ur-roman' ? 'Test Rokein' : 'Stop Test'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartTest}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                {latestResult ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {latestResult ? t(lang, 'retest') : t(lang, 'startTest')}
              </button>
            )}
          </div>
        </div>

        {errorMessage && (
          <div className="mt-4 p-3.5 bg-red-950/50 border border-red-800 rounded-lg text-sm text-red-300">
            {errorMessage}
          </div>
        )}

        {/* Progress Bar */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 font-mono tabular-nums">
            <span>{phase.toUpperCase()}</span>
            <span>{Math.round(progress.progressPct)}%</span>
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-transform duration-200 origin-left"
              style={{ transform: `scaleX(${Math.max(0.01, progress.progressPct / 100)})` }}
            />
          </div>
        </div>

        {/* Centerpiece Calibrated Speedometer + Gradient Waveform */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mt-8">
          {/* Precision Radial Instrument */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center bg-[#090E17] border border-slate-800 rounded-xl p-4">
            <svg
              viewBox="0 0 340 275"
              className="w-full max-w-[330px]"
              role="img"
              aria-label={`Current throughput ${activeMbps} Mbps`}
            >
              <defs>
                <linearGradient id="dlArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0284C7" />
                  <stop offset="100%" stopColor="#38BDF8" />
                </linearGradient>
                <linearGradient id="ulArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
              </defs>

              {/* Outer Instrument Ring */}
              <circle cx={cx} cy={cy} r={radius + 36} fill="none" stroke="#1E293B" strokeWidth="1" />

              {/* Tick Marks & Calibrated Numbers */}
              {tickMarks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={tick.inner.x}
                    y1={tick.inner.y}
                    x2={tick.outer.x}
                    y2={tick.outer.y}
                    stroke={tick.isMajor ? '#64748B' : '#334155'}
                    strokeWidth={tick.isMajor ? '2' : '1'}
                  />
                  {tick.isMajor && (
                    <text
                      x={tick.labelPos.x}
                      y={tick.labelPos.y + 3}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {tick.val}
                    </text>
                  )}
                </g>
              ))}

              {/* Track Arc */}
              <path
                d={describeArc(radius, startAngleDeg, endAngleDeg)}
                fill="none"
                stroke="#1E293B"
                strokeWidth="14"
                strokeLinecap="round"
              />

              {/* Active Speed Arc */}
              {clampedRatio > 0.005 && (
                <path
                  d={describeArc(radius, startAngleDeg, activeEndDeg)}
                  fill="none"
                  stroke={phase === 'upload' ? 'url(#ulArcGrad)' : 'url(#dlArcGrad)'}
                  strokeWidth="14"
                  strokeLinecap="round"
                />
              )}

              {/* Precision Needle */}
              <line
                x1={cx}
                y1={cy}
                x2={needleTip.x}
                y2={needleTip.y}
                stroke={activeColor}
                strokeWidth="2.5"
                strokeLinecap="round"
                opacity="0.7"
              />
              <circle cx={cx} cy={cy} r="5" fill={activeColor} />

              {/* Center Digital Telemetry Readout */}
              <rect x={cx - 72} y={cy + 26} width="144" height="58" rx="8" fill="#0F172A" stroke="#1E293B" />
              <text
                x={cx}
                y={cy + 56}
                textAnchor="middle"
                className="fill-white font-mono font-bold text-[28px] tabular-nums"
              >
                {activeMbps.toFixed(1)}
              </text>
              <text
                x={cx}
                y={cy + 74}
                textAnchor="middle"
                className="fill-sky-400 font-mono text-[11px] font-medium"
              >
                Mbps · {phase === 'upload' ? t(lang, 'upload') : t(lang, 'download')}
              </text>
            </svg>
          </div>

          {/* Real-Time Gradient Area Waveform + 4 KPI Strip */}
          <div className="lg:col-span-7 space-y-6">
            <div className="border border-slate-800 rounded-xl p-4 bg-[#090E17]">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span className="font-medium text-slate-200">
                  {lang === 'ur-roman' ? 'Live Speed Oscilloscope (Download vs Upload)' : 'Real-Time Throughput Oscilloscope'}
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  0 – {Math.round(maxSampleMbps)} Mbps
                </span>
              </div>
              <svg viewBox="0 0 560 156" className="w-full h-36">
                <defs>
                  <linearGradient id="dlAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="ulAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                <line x1="0" y1="36" x2="560" y2="36" stroke="#1E293B" strokeDasharray="3 3" />
                <line x1="0" y1="92" x2="560" y2="92" stroke="#1E293B" strokeDasharray="3 3" />
                <line x1="0" y1="148" x2="560" y2="148" stroke="#334155" />

                {dlShape.area && <path d={dlShape.area} fill="url(#dlAreaFill)" />}
                {dlShape.line && (
                  <polyline
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={dlShape.line}
                  />
                )}

                {ulShape.area && <path d={ulShape.area} fill="url(#ulAreaFill)" />}
                {ulShape.line && (
                  <polyline
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={ulShape.line}
                  />
                )}

                {samples.length < 2 && (
                  <text
                    x="280"
                    y="80"
                    textAnchor="middle"
                    className="fill-slate-500 text-[12px]"
                  >
                    {lang === 'ur-roman'
                      ? 'Test chalane par live speed waveform yahan chalegi'
                      : 'Start speed test to stream live download & upload waveforms'}
                  </text>
                )}
              </svg>
              <div className="flex items-center gap-6 text-xs text-slate-300 mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-sky-400 inline-block" /> {t(lang, 'download')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> {t(lang, 'upload')}
                </span>
              </div>
            </div>

            {/* 4-Column Metric Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="border-t border-slate-800 pt-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <ArrowDown className="w-3.5 h-3.5 text-sky-400" />
                  <span>{t(lang, 'download')}</span>
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-1">
                  {latestResult ? latestResult.downloadMbps.toFixed(1) : phase === 'download' ? progress.currentMbps.toFixed(1) : '—'}
                  <span className="text-xs font-normal text-slate-400 ml-1">Mbps</span>
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {t(lang, 'peak')}: {latestResult ? `${latestResult.peakDownloadMbps.toFixed(1)} Mbps` : '—'}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <ArrowUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t(lang, 'upload')}</span>
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                  {latestResult ? latestResult.uploadMbps.toFixed(1) : phase === 'upload' ? progress.currentMbps.toFixed(1) : '—'}
                  <span className="text-xs font-normal text-slate-400 ml-1">Mbps</span>
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {t(lang, 'peak')}: {latestResult ? `${latestResult.peakUploadMbps.toFixed(1)} Mbps` : '—'}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Activity className="w-3.5 h-3.5 text-amber-400" />
                  <span>{t(lang, 'ping')}</span>
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                  {latestResult ? latestResult.pingMs.toFixed(1) : progress.pingMs > 0 ? progress.pingMs.toFixed(1) : '—'}
                  <span className="text-xs font-normal text-slate-400 ml-1">ms</span>
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {t(lang, 'jitter')}: {latestResult ? `${latestResult.jitterMs} ms` : progress.jitterMs > 0 ? `${progress.jitterMs} ms` : '—'}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs text-slate-400">{t(lang, 'bufferbloat')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                  {latestResult ? latestResult.bufferbloatGrade : '—'}
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {t(lang, 'loadedPing')}:{' '}
                  {latestResult
                    ? `${Math.max(latestResult.loadedDownloadPingMs, latestResult.loadedUploadPingMs).toFixed(0)} ms`
                    : progress.loadedPingMs > 0
                    ? `${progress.loadedPingMs.toFixed(0)} ms`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Calibrated Telemetry Transparency Strip */}
            {latestResult && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-[#090E17] border border-slate-800 rounded-xl text-xs font-mono tabular-nums">
                <div>
                  <span className="text-slate-400 block">Min / Med / P95 Ping</span>
                  <span className="text-slate-200 font-semibold">
                    {latestResult.minPingMs.toFixed(1)} / {(latestResult.medianPingMs || latestResult.pingMs).toFixed(1)} / {(latestResult.p95PingMs || latestResult.maxPingMs).toFixed(1)} ms
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">{t(lang, 'packetLoss')} · Payload</span>
                  <span className="text-slate-200 font-semibold">
                    {latestResult.packetLossPct}% · {(latestResult.bytesTransferred / (1024 * 1024)).toFixed(1)} MiB
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Client DoH (1.1.1.1 / 8.8.8.8)</span>
                  <span className="text-sky-400 font-semibold">
                    {latestResult.clientDohCloudflareMs !== null && latestResult.clientDohCloudflareMs !== undefined
                      ? `${latestResult.clientDohCloudflareMs} ms`
                      : '—'}{' '}
                    /{' '}
                    {latestResult.clientDohGoogleMs !== null && latestResult.clientDohGoogleMs !== undefined
                      ? `${latestResult.clientDohGoogleMs} ms`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Measured Node</span>
                  <span className="text-slate-300 truncate block">
                    {latestResult.testEndpointHost || 'Direct Server'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Activity Readiness Strip */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6">
        <h3 className="text-base font-semibold text-white mb-4">{t(lang, 'readinessTitle')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {readiness.map((item) => {
            const colorClass =
              item.tier === 'good'
                ? 'text-emerald-400'
                : item.tier === 'warn'
                ? 'text-amber-400'
                : item.tier === 'bad'
                ? 'text-red-400'
                : 'text-slate-400';
            return (
              <div key={item.label} className="bg-[#090E17] border border-slate-800 rounded-xl p-4">
                <div className="text-sm font-medium text-slate-200">{item.label}</div>
                <div className={`text-sm font-semibold mt-1 ${colorClass}`}>{item.status}</div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">{item.note}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Saved Test History Table */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="text-base font-semibold text-white">{t(lang, 'historyTitle')}</h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-red-400 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t(lang, 'clearHistory')}
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">{t(lang, 'noHistory')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-2.5 pr-4">{lang === 'ur-roman' ? 'Waqt' : 'Timestamp'}</th>
                  <th className="py-2.5 pr-4">ISP</th>
                  <th className="py-2.5 pr-4 text-right">{t(lang, 'download')}</th>
                  <th className="py-2.5 pr-4 text-right">{t(lang, 'upload')}</th>
                  <th className="py-2.5 pr-4 text-right">{t(lang, 'ping')}</th>
                  <th className="py-2.5 pr-4 text-right">{t(lang, 'jitter')}</th>
                  <th className="py-2.5 text-right">{t(lang, 'bufferbloat')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums text-xs sm:text-sm">
                {history.slice(0, 8).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pr-4 text-slate-300 font-sans">
                      {new Date(row.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-200 font-sans truncate max-w-[180px]">
                      {row.ispName || 'Detected ISP'}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-semibold text-sky-400">
                      {row.downloadMbps.toFixed(1)} Mbps
                    </td>
                    <td className="py-2.5 pr-4 text-right font-semibold text-emerald-400">
                      {row.uploadMbps.toFixed(1)} Mbps
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-300">{row.pingMs.toFixed(1)} ms</td>
                    <td className="py-2.5 pr-4 text-right text-slate-300">{row.jitterMs.toFixed(1)} ms</td>
                    <td className="py-2.5 text-right font-semibold text-white">
                      {row.bufferbloatGrade}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
