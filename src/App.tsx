import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Wifi } from 'lucide-react';
import type {
  ActiveSection,
  Language,
  NetworkInfo,
  ProbeCheck,
  SpeedSample,
  SpeedTestResult,
  TestPhase,
} from './types/network';
import {
  analyzeNetworkIssues,
  getBrowserNetworkHints,
  runRealSpeedTest,
  type SpeedTestProgress,
} from './utils/diagnostics';
import { t } from './utils/i18n';
import { SpeedTestPanel } from './components/SpeedTestPanel';
import { IspTelemetryPanel } from './components/IspTelemetryPanel';
import { RouterAndCablePanel } from './components/RouterAndCablePanel';
import { NearbyInternetPanel } from './components/NearbyInternetPanel';

const HISTORY_KEY = 'netpulse_speed_history_v1';
const HERO_HARDWARE_IMG = '/src/assets/images/hero_network_hardware_1796741621055.jpg';

export default function App() {
  const lang: Language = 'en';
  const [activeSection, setActiveSection] = useState<ActiveSection>('speed');

  // Speed test state
  const [phase, setPhase] = useState<TestPhase>('idle');
  const [progress, setProgress] = useState<SpeedTestProgress>({
    phase: 'idle',
    currentMbps: 0,
    pingMs: 0,
    jitterMs: 0,
    loadedPingMs: 0,
    progressPct: 0,
  });
  const [samples, setSamples] = useState<SpeedSample[]>([]);
  const [speedError, setSpeedError] = useState<string | null>(null);
  const [history, setHistory] = useState<SpeedTestResult[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [latestResult, setLatestResult] = useState<SpeedTestResult | null>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : null;
    } catch {
      return null;
    }
  });

  const abortRef = useRef<AbortController | null>(null);

  // ISP & network telemetry state
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [probeChecks, setProbeChecks] = useState<ProbeCheck[]>([]);
  const [loadingProbe, setLoadingProbe] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const browserHints = useMemo(() => getBrowserNetworkHints(), []);

  const fetchNetworkInfo = useCallback(async () => {
    setLoadingInfo(true);
    setInfoError(null);
    try {
      const res = await fetch('/api/network/info', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load network info');
      setNetworkInfo(data);
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Unable to fetch ISP telemetry');
    } finally {
      setLoadingInfo(false);
    }
  }, []);

  const runEdgeProbe = useCallback(async () => {
    setLoadingProbe(true);
    try {
      const res = await fetch('/api/network/probe', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.checks)) {
        setProbeChecks(data.checks);
      }
    } finally {
      setLoadingProbe(false);
    }
  }, []);

  useEffect(() => {
    fetchNetworkInfo();
  }, [fetchNetworkInfo]);

  const handleStartTest = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSpeedError(null);
    setSamples([]);
    setPhase('ping');

    try {
      const result = await runRealSpeedTest(
        (p) => {
          setPhase(p.phase);
          setProgress(p);
          if (p.sample) {
            setSamples((prev) => [...prev.slice(-80), p.sample!]);
          }
        },
        controller.signal,
        networkInfo?.isp
      );

      setLatestResult(result);
      setPhase('complete');
      setHistory((prev) => {
        const next = [result, ...prev].slice(0, 20);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
        return next;
      });
    } catch (err) {
      if ((err as Error)?.message === 'Test cancelled') {
        setPhase('idle');
      } else {
        setPhase('error');
        setSpeedError(err instanceof Error ? err.message : 'Speed test failed');
      }
    }
  }, [networkInfo?.isp]);

  const handleCancelTest = useCallback(() => {
    abortRef.current?.abort();
    setPhase('idle');
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setLatestResult(null);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleRunFullAudit = useCallback(async () => {
    setActiveSection('speed');
    await Promise.allSettled([fetchNetworkInfo(), runEdgeProbe(), handleStartTest()]);
  }, [fetchNetworkInfo, runEdgeProbe, handleStartTest]);

  const issues = useMemo(
    () => analyzeNetworkIssues(latestResult, networkInfo, browserHints, lang),
    [latestResult, networkInfo, browserHints, lang]
  );

  const isRunning = phase === 'ping' || phase === 'download' || phase === 'upload';

  const navItems: Array<{ id: ActiveSection; label: string }> = [
    { id: 'speed', label: t(lang, 'navSpeed') },
    { id: 'isp', label: t(lang, 'navIsp') },
    { id: 'router', label: t(lang, 'navRouter') },
    { id: 'nearby', label: t(lang, 'navNearby') },
  ];

  return (
    <div className="min-h-screen bg-[#080D16] telemetry-grid text-slate-100 flex flex-col">
      {/* Top Bar Contract: Strictly 3 zones separated by gap-8 */}
      <header className="bg-[#0B111E]/95 backdrop-blur-md border-b border-slate-800/90 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('speed');
            }}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {t(lang, 'brand')}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeSection === item.id
                    ? 'text-sky-400 border-sky-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRunFullAudit}
              disabled={isRunning}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isRunning ? t(lang, 'runningAudit') : t(lang, 'runAudit')}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
        {/* Hero Split: Hardware Photography + Language Toolbar + Route Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#0F172A] border border-slate-800 rounded-2xl overflow-hidden">
          <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs font-medium text-sky-400 tracking-wide">
                  {t(lang, 'heroKicker')}
                </p>
                <span className="text-xs text-slate-400">
                  By <strong className="text-slate-200 font-medium">aryan Jan BaLocH</strong> ·{' '}
                  <a href="mailto:balocharyanjan@gmail.com" className="text-sky-400 hover:underline">
                    balocharyanjan@gmail.com
                  </a>
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-[2.25rem] font-bold tracking-tight text-white mt-3 leading-[1.15] [text-wrap:balance]">
                {t(lang, 'heroTitle')}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed max-w-2xl">
                {t(lang, 'heroSub')}
              </p>
            </div>

            {/* Live Connection Signal Path SVG Banner */}
            <div className="pt-4 border-t border-slate-800/90">
              <div className="text-xs text-slate-400 mb-2.5">
                Active Connection Signal Path:
              </div>
              <div className="grid grid-cols-4 gap-2 items-center text-xs font-mono">
                <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
                  <div className="text-slate-400 text-[11px]">Client</div>
                  <div className="text-slate-100 font-semibold truncate mt-0.5">
                    {browserHints.effectiveType}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
                  <div className="text-slate-400 text-[11px]">Gateway</div>
                  <div className="text-sky-400 font-semibold truncate mt-0.5">
                    {latestResult ? `${latestResult.pingMs} ms` : 'LAN / Wi-Fi'}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
                  <div className="text-slate-400 text-[11px]">ISP Carrier</div>
                  <div className="text-emerald-400 font-semibold truncate mt-0.5">
                    {networkInfo ? networkInfo.isp : 'Detecting...'}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
                  <div className="text-slate-400 text-[11px]">DNS Best</div>
                  <div className="text-slate-100 font-semibold truncate mt-0.5">
                    {networkInfo?.dnsBenchmarks?.[0]?.ip || '1.1.1.1'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Hardware Visual Panel */}
          <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-full bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-800">
            {!heroImgFailed ? (
              <img
                src={HERO_HARDWARE_IMG}
                alt="Dual-band Wi-Fi 6E router with illuminated fiber optic uplink cable on slate desk"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-6">
                <Wifi className="w-10 h-10 text-sky-400 mb-2" />
                <span className="text-sm text-slate-400">NetPulse Hardware Telemetry</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090E17] via-[#090E17]/30 to-transparent pointer-events-none" />
            <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs font-mono text-slate-200">
              <span>{networkInfo ? `${networkInfo.ip} · ${networkInfo.asn}` : 'Inspecting ISP Node...'}</span>
              <span className="text-sky-400">
                {networkInfo ? `${networkInfo.city}, ${networkInfo.countryCode}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Mobile Section Switcher */}
        <div className="flex md:hidden items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === item.id
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Full-Width 4-Column Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <div>
            <div className="text-xs text-slate-400">ISP · Location</div>
            <div className="text-sm sm:text-base font-bold text-white mt-1 truncate">
              {networkInfo ? networkInfo.isp : loadingInfo ? 'Detecting...' : 'Unknown'}
            </div>
            <div className="text-xs text-slate-400 font-mono truncate">
              {networkInfo ? `${networkInfo.city}, ${networkInfo.countryCode || networkInfo.country}` : '—'}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">{t(lang, 'download')} / {t(lang, 'upload')}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-sky-400 mt-1">
              {latestResult
                ? `${latestResult.downloadMbps.toFixed(1)} / ${latestResult.uploadMbps.toFixed(1)} Mbps`
                : 'Not tested'}
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              {latestResult ? `Bufferbloat Grade ${latestResult.bufferbloatGrade}` : 'Run Speed Test'}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">{t(lang, 'ping')} / {t(lang, 'jitter')}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-400 mt-1">
              {latestResult ? `${latestResult.pingMs.toFixed(1)} ms / ${latestResult.jitterMs.toFixed(1)} ms` : '—'}
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              {networkInfo?.dnsBenchmarks?.[0]
                ? `Fastest DNS: ${networkInfo.dnsBenchmarks[0].ip} (${networkInfo.dnsBenchmarks[0].latencyMs ?? '—'} ms)`
                : 'DNS Check Ready'}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Diagnostic Findings</div>
            <div className="text-sm sm:text-base font-bold text-white mt-1">
              {issues.filter((i) => i.severity !== 'optimal').length === 0
                ? 'All Optimal'
                : `${issues.filter((i) => i.severity !== 'optimal').length} Issues Found`}
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('isp')}
              className="text-xs font-medium text-sky-400 hover:underline cursor-pointer"
            >
              Inspect Issues &amp; Fixes →
            </button>
          </div>
        </div>

        {/* Active Workspace View */}
        {activeSection === 'speed' && (
          <SpeedTestPanel
            lang={lang}
            phase={phase}
            progress={progress}
            samples={samples}
            latestResult={latestResult}
            history={history}
            errorMessage={speedError}
            onStartTest={handleStartTest}
            onCancelTest={handleCancelTest}
            onClearHistory={handleClearHistory}
          />
        )}

        {activeSection === 'isp' && (
          <IspTelemetryPanel
            lang={lang}
            networkInfo={networkInfo}
            loadingInfo={loadingInfo}
            infoError={infoError}
            browserHints={browserHints}
            probeChecks={probeChecks}
            loadingProbe={loadingProbe}
            issues={issues}
            onRefreshInfo={fetchNetworkInfo}
            onRunProbe={runEdgeProbe}
          />
        )}

        {activeSection === 'router' && (
          <RouterAndCablePanel
            lang={lang}
            latestSpeed={latestResult}
            networkInfo={networkInfo}
          />
        )}

        {activeSection === 'nearby' && (
          <NearbyInternetPanel lang={lang} networkInfo={networkInfo} />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-800 bg-[#0B111E] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <span>
            NetPulse Lab · Author: <strong className="text-slate-200 font-medium">aryan Jan BaLocH</strong> ·{' '}
            <a href="mailto:balocharyanjan@gmail.com" className="text-sky-400 hover:underline">
              balocharyanjan@gmail.com
            </a>
          </span>
          <div className="flex items-center gap-5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className="hover:text-white cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
