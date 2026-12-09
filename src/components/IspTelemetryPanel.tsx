import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Globe, RefreshCw, ServerCrash } from 'lucide-react';
import type {
  BrowserNetworkHints,
  DetectedIssue,
  Language,
  NetworkInfo,
  ProbeCheck,
} from '../types/network';
import { t } from '../utils/i18n';

interface IspTelemetryPanelProps {
  lang: Language;
  networkInfo: NetworkInfo | null;
  loadingInfo: boolean;
  infoError: string | null;
  browserHints: BrowserNetworkHints;
  probeChecks: ProbeCheck[];
  loadingProbe: boolean;
  issues: DetectedIssue[];
  onRefreshInfo: () => void;
  onRunProbe: () => void;
}

export const IspTelemetryPanel: React.FC<IspTelemetryPanelProps> = ({
  lang,
  networkInfo,
  loadingInfo,
  infoError,
  browserHints,
  probeChecks,
  loadingProbe,
  issues,
  onRefreshInfo,
  onRunProbe,
}) => {
  const [viewMode, setViewMode] = useState<'basic' | 'detailed'>('basic');
  const ur = lang === 'ur-roman';

  const maxDnsLatency = Math.max(
    50,
    ...(networkInfo?.dnsBenchmarks.map((d) => d.latencyMs || 0) || [50])
  );

  return (
    <section className="space-y-6" aria-label="ISP and Network Diagnostics">
      {/* Network Hop Topology Diagram */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6">
        <div className="text-xs font-medium text-sky-400 mb-3">
          {ur ? 'End-to-End Network Route Diagram' : 'Live Network Hop Topology'}
        </div>
        <svg viewBox="0 0 860 112" className="w-full h-auto bg-[#090E17] border border-slate-800 rounded-xl">
          {/* Connecting Lines */}
          <line x1="115" y1="54" x2="290" y2="54" stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 4" />
          <line x1="340" y1="54" x2="515" y2="54" stroke="#10B981" strokeWidth="2" strokeDasharray="5 4" />
          <line x1="565" y1="54" x2="740" y2="54" stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 4" />

          {/* Node 1: Client */}
          <rect x="20" y="22" width="140" height="64" rx="10" fill="#0F172A" stroke="#334155" />
          <text x="90" y="45" textAnchor="middle" className="fill-slate-400 text-[10px]">YOUR DEVICE</text>
          <text x="90" y="66" textAnchor="middle" className="fill-white text-[12px] font-mono font-bold">
            {browserHints.effectiveType} · {browserHints.cores}C
          </text>

          {/* Node 2: Router / NAT */}
          <rect x="245" y="22" width="145" height="64" rx="10" fill="#0F172A" stroke="#0284C7" />
          <text x="317" y="45" textAnchor="middle" className="fill-sky-400 text-[10px]">LOCAL GATEWAY</text>
          <text x="317" y="66" textAnchor="middle" className="fill-white text-[12px] font-mono font-bold">
            {networkInfo?.ipVersion || 'IPv4/6'} NAT
          </text>

          {/* Node 3: ISP Carrier */}
          <rect x="470" y="22" width="155" height="64" rx="10" fill="#0F172A" stroke="#10B981" />
          <text x="547" y="45" textAnchor="middle" className="fill-emerald-400 text-[10px]">
            {networkInfo?.asn || 'ISP NODE'}
          </text>
          <text x="547" y="66" textAnchor="middle" className="fill-white text-[11px] font-semibold">
            {(networkInfo?.isp || 'Detecting ISP').slice(0, 18)}
          </text>

          {/* Node 4: DNS & Global Edge */}
          <rect x="700" y="22" width="140" height="64" rx="10" fill="#0F172A" stroke="#334155" />
          <text x="770" y="45" textAnchor="middle" className="fill-slate-400 text-[10px]">FASTEST DNS</text>
          <text x="770" y="66" textAnchor="middle" className="fill-sky-400 text-[12px] font-mono font-bold">
            {networkInfo?.dnsBenchmarks?.[0]?.ip || '1.1.1.1'} ({networkInfo?.dnsBenchmarks?.[0]?.latencyMs ?? '—'} ms)
          </text>
        </svg>
      </div>

      {/* ISP & Network Information Card */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6 lg:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <p className="text-xs font-medium text-sky-400">
              {networkInfo ? `${networkInfo.ipVersion} · ${networkInfo.asn} · ${networkInfo.source}` : ur ? 'ISP aur IP Detection' : 'ISP & IP Telemetry'}
            </p>
            <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-white mt-1">
              {ur ? 'ISP aur Internet Ki Mukammal Maloomat' : 'ISP & Connection Intelligence'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Control: Basic vs Deep Technical */}
            <div className="inline-flex items-center p-1 bg-slate-900 border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('basic')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'basic'
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t(lang, 'ispBasicTab')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('detailed')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'detailed'
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t(lang, 'ispDetailTab')}
              </button>
            </div>

            <button
              type="button"
              onClick={onRefreshInfo}
              disabled={loadingInfo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingInfo ? 'animate-spin' : ''}`} />
              {t(lang, 'refreshIsp')}
            </button>
          </div>
        </div>

        {infoError && (
          <div className="mt-4 p-3.5 bg-red-950/50 border border-red-800 rounded-lg text-sm text-red-300">
            {infoError}
          </div>
        )}

        {loadingInfo && !networkInfo ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 bg-slate-800/60 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : networkInfo ? (
          viewMode === 'basic' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-6">
              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs text-slate-400">{ur ? 'Internet Provider (ISP)' : 'Internet Service Provider'}</div>
                <div className="text-lg font-bold text-white mt-1">{networkInfo.isp}</div>
                <div className="text-xs text-slate-400 mt-0.5">{networkInfo.org}</div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs text-slate-400">Public IP Address</div>
                <div className="text-lg font-bold font-mono tabular-nums text-sky-400 mt-1 break-all">
                  {networkInfo.ip}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {networkInfo.ipVersion} · {networkInfo.isProxyOrVpn ? 'VPN / Proxy Active' : 'Direct Carrier Route'}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs text-slate-400">{ur ? 'Shehar aur Mulk' : 'City & Country'}</div>
                <div className="text-lg font-bold text-white mt-1">
                  {networkInfo.city}, {networkInfo.countryCode || networkInfo.country}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {networkInfo.region} · {networkInfo.timezone}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs text-slate-400">{ur ? 'Device Connection Hint' : 'Client Link Telemetry'}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-400 mt-1">
                  {browserHints.effectiveType}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {browserHints.downlinkMbps !== null ? `~${browserHints.downlinkMbps} Mbps est.` : browserHints.connectionType}
                  {browserHints.rttMs !== null ? ` · ${browserHints.rttMs} ms RTT` : ''}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              {/* Deep Technical Data Grid */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <tbody className="divide-y divide-slate-800/80">
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-400 w-56">{ur ? 'ASN & Network Organization' : 'ASN & Organization'}</td>
                      <td className="py-2.5 font-mono tabular-nums text-slate-100">
                        {networkInfo.asn} · {networkInfo.org}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-400">{ur ? 'Reverse DNS (PTR Record)' : 'Reverse DNS Hostname'}</td>
                      <td className="py-2.5 font-mono text-slate-100 break-all">{networkInfo.reverseHostname}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-400">{ur ? 'ISP Domain & Geo Coordinates' : 'ISP Domain & Coordinates'}</td>
                      <td className="py-2.5 font-mono tabular-nums text-slate-100">
                        {networkInfo.domain || 'N/A'} ·{' '}
                        {networkInfo.latitude !== null && networkInfo.longitude !== null
                          ? `${networkInfo.latitude.toFixed(4)}, ${networkInfo.longitude.toFixed(4)}`
                          : 'Unavailable'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-400">{ur ? 'Transport & Compression' : 'HTTP Protocol & Encoding'}</td>
                      <td className="py-2.5 font-mono text-slate-100">
                        {networkInfo.protocol} / HTTP-{networkInfo.httpVersion} · {networkInfo.acceptEncoding}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-400">{ur ? 'VPN / Hosting / Data Saver Flags' : 'Security & Client Flags'}</td>
                      <td className="py-2.5 font-mono text-slate-100">
                        VPN/Proxy: {networkInfo.isProxyOrVpn ? 'Yes' : 'No'} · Hosting/DC:{' '}
                        {networkInfo.isHosting ? 'Yes' : 'No'} · Save-Data:{' '}
                        {browserHints.saveData ? 'Enabled' : 'Off'} · CPU Cores: {browserHints.cores}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* DNS Benchmark Visual Bars */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-3">
                  {ur
                    ? 'Live DNS Server Latency Bar Chart (Sab se tez DNS top par)'
                    : 'Live DNS Resolver Latency Comparison'}
                </h3>
                <div className="space-y-3 bg-[#090E17] border border-slate-800 rounded-xl p-4">
                  {networkInfo.dnsBenchmarks.map((dnsRow) => {
                    const ratio =
                      dnsRow.latencyMs !== null
                        ? Math.max(0.08, Math.min(1, dnsRow.latencyMs / maxDnsLatency))
                        : 1;
                    const barColor =
                      dnsRow.status === 'fast'
                        ? 'bg-emerald-400'
                        : dnsRow.status === 'moderate'
                        ? 'bg-amber-400'
                        : 'bg-red-500';
                    return (
                      <div key={dnsRow.ip} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200">
                            {dnsRow.name} <span className="font-mono text-slate-400">({dnsRow.ip})</span>
                            <span className="text-slate-500 ml-2 hidden sm:inline">· {dnsRow.recommendedFor}</span>
                          </span>
                          <span className="font-mono tabular-nums text-white font-semibold">
                            {dnsRow.latencyMs !== null ? `${dnsRow.latencyMs} ms` : 'Timeout'}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${barColor} rounded-full transition-transform duration-300 origin-left`}
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )
        ) : null}
      </div>

      {/* Global Edge Reachability Probe + Detected Issues */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0F172A] border border-slate-800 rounded-2xl p-6">
          <h3 className="text-base font-semibold text-white mb-4">{t(lang, 'issuesTitle')}</h3>
          <div className="divide-y divide-slate-800">
            {issues.map((issue) => (
              <div key={issue.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {issue.severity === 'critical' ? (
                      <ServerCrash className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                    ) : issue.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-white">{issue.title}</div>
                      <p className="text-sm text-slate-300 mt-1 leading-relaxed">{issue.summary}</p>
                      <p className="text-xs text-sky-400 font-medium mt-2">
                        {ur ? 'Hal: ' : 'Action: '}
                        <span className="font-normal text-slate-300">{issue.fix}</span>
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                    {issue.metricBadge}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0F172A] border border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="text-base font-semibold text-white">
              {ur ? 'Global Edge Reachability' : 'Global Routing Probe'}
            </h3>
            <button
              type="button"
              onClick={onRunProbe}
              disabled={loadingProbe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-sky-400 rounded-md hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Globe className="w-3.5 h-3.5" />
              {loadingProbe ? (ur ? 'Checking...' : 'Probing...') : t(lang, 'runProbe')}
            </button>
          </div>
          <p className="text-xs text-slate-400 mb-4">
            {ur
              ? 'Check karta hai ke masla aapke ghar ke Wi-Fi mein hai ya bahar global ISP routing mein.'
              : 'Measures reachability to major global networks to isolate local Wi-Fi vs upstream routing lag.'}
          </p>

          {probeChecks.length === 0 ? (
            <div className="text-sm text-slate-400 py-6 border-t border-slate-800">
              {ur
                ? 'Global routing check karne ke liye button dabayein.'
                : 'Click Run Edge Probe to measure upstream latency to Cloudflare, Google, and GitHub.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {probeChecks.map((chk) => (
                <div key={chk.label} className="py-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-200">{chk.label}</span>
                  <span className="font-mono tabular-nums text-xs">
                    {chk.reachable && chk.latencyMs !== null ? (
                      <span className="text-emerald-400 font-semibold">{chk.latencyMs} ms · OK</span>
                    ) : (
                      <span className="text-red-400 font-semibold">Unreachable</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
