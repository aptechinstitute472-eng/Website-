export type Language = 'en' | 'ur-roman';

export type ActiveSection = 'speed' | 'isp' | 'router' | 'nearby';

export type TestPhase = 'idle' | 'ping' | 'download' | 'upload' | 'complete' | 'error';

export interface SpeedSample {
  t: number;
  mbps: number;
  phase: 'download' | 'upload';
}

export interface SpeedTestResult {
  id: string;
  timestamp: string;
  pingMs: number;
  medianPingMs: number;
  minPingMs: number;
  p95PingMs: number;
  maxPingMs: number;
  jitterMs: number;
  loadedDownloadPingMs: number;
  loadedUploadPingMs: number;
  packetLossPct: number;
  downloadMbps: number;
  peakDownloadMbps: number;
  uploadMbps: number;
  peakUploadMbps: number;
  bytesTransferred: number;
  bufferbloatGrade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  ispName?: string;
  testEndpointHost?: string;
  clientDohCloudflareMs?: number | null;
  clientDohGoogleMs?: number | null;
}

export interface DnsBenchmarkResult {
  name: string;
  ip: string;
  latencyMs: number | null;
  status: 'fast' | 'moderate' | 'slow' | 'error';
  recommendedFor: string;
}

export interface NetworkInfo {
  ip: string;
  ipVersion: string;
  detectedHeaderIp: string;
  reverseHostname: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  utcOffset: string;
  isp: string;
  org: string;
  asn: string;
  domain: string;
  isProxyOrVpn: boolean;
  isHosting: boolean;
  protocol: string;
  httpVersion: string;
  acceptEncoding: string;
  userAgent: string;
  dnsBenchmarks: DnsBenchmarkResult[];
  inspectedAt: string;
  source: string;
}

export interface ProbeCheck {
  label: string;
  status: number;
  reachable: boolean;
  latencyMs: number | null;
}

export interface BrowserNetworkHints {
  effectiveType: string;
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
  connectionType: string;
  online: boolean;
  cores: number;
}

export interface DetectedIssue {
  id: string;
  severity: 'critical' | 'warning' | 'optimal';
  title: string;
  summary: string;
  fix: string;
  metricBadge: string;
}

export type RouterPlacementId =
  | 'corner'
  | 'floor-tv'
  | 'cabinet'
  | 'kitchen'
  | 'center-elevated'
  | 'window';

export interface NearbyInternetResponse {
  locationLabel: string;
  nearbyPlacesSummary: string;
  mapLinks: Array<{ title: string; uri: string }>;
  ispAndFreeGuide: string;
  webSources: Array<{ title: string; uri: string }>;
  generatedAt: string;
}

export interface AiOptimizePlan {
  verdictTitle: string;
  recommendedMedium: string;
  mediumReason: string;
  routerPlacementFix: string;
  actionSteps: Array<{
    title: string;
    impact: string;
    instruction: string;
  }>;
}
