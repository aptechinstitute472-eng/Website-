import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

// Pre-generate an incompressible random payload chunk for download speed tests
const CHUNK_SIZE = 1024 * 1024; // 1 MiB random bytes
const RANDOM_CHUNK = crypto.randomBytes(CHUNK_SIZE);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractClientIp(req: express.Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.trim();
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const raw = req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

interface DnsBenchmarkResult {
  name: string;
  ip: string;
  latencyMs: number | null;
  status: 'fast' | 'moderate' | 'slow' | 'error';
  recommendedFor: string;
}

async function benchmarkDnsResolvers(): Promise<DnsBenchmarkResult[]> {
  const resolvers = [
    { name: 'Cloudflare', ip: '1.1.1.1', recommendedFor: 'Lowest raw latency & privacy' },
    { name: 'Cloudflare Security', ip: '1.1.1.2', recommendedFor: 'Malware protection + speed' },
    { name: 'Google Public DNS', ip: '8.8.8.8', recommendedFor: 'High global CDN compatibility' },
    { name: 'Quad9', ip: '9.9.9.9', recommendedFor: 'Threat-blocking security DNS' },
    { name: 'OpenDNS', ip: '208.67.222.222', recommendedFor: 'Family & content filtering' },
  ];

  const results = await Promise.all(
    resolvers.map(async (entry): Promise<DnsBenchmarkResult> => {
      const resolver = new dns.Resolver();
      resolver.setServers([entry.ip]);

      const runOnce = (host: string) =>
        new Promise<number>((resolve, reject) => {
          const t0 = performance.now();
          resolver.resolve4(host, (err) => {
            // Even NXDOMAIN proves full RTT from the recursive DNS server
            if (err && err.code !== 'ENOTFOUND' && err.code !== 'ENODATA') {
              reject(err);
            } else {
              resolve(performance.now() - t0);
            }
          });
        });

      try {
        // Warmup query + 2 uncached queries using unique labels to bypass resolver cache
        await Promise.race([
          runOnce('cloudflare.com'),
          new Promise<number>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 2000)),
        ]);
        const s1 = await Promise.race([
          runOnce(`netpulse-${Date.now()}-a.com`),
          new Promise<number>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 2000)),
        ]);
        const s2 = await Promise.race([
          runOnce(`netpulse-${Date.now()}-b.com`),
          new Promise<number>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 2000)),
        ]);
        const elapsed = Number(Math.min(s1, s2).toFixed(1));
        const status = elapsed < 25 ? 'fast' : elapsed < 75 ? 'moderate' : 'slow';
        return { ...entry, latencyMs: elapsed, status };
      } catch {
        return { ...entry, latencyMs: null, status: 'error' };
      }
    })
  );

  return results.sort((a, b) => {
    if (a.latencyMs === null) return 1;
    if (b.latencyMs === null) return -1;
    return a.latencyMs - b.latencyMs;
  });
}

async function lookupGeoIp(ip: string) {
  const queryTarget = isPrivateOrLocalIp(ip) ? '' : encodeURIComponent(ip);

  // Primary: ipwho.is (HTTPS, no key required, rich ASN + ISP + security flags)
  try {
    const url = queryTarget ? `https://ipwho.is/${queryTarget}` : 'https://ipwho.is/';
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success !== false && data.ip) {
        return {
          ip: data.ip,
          ipVersion: data.type || (data.ip.includes(':') ? 'IPv6' : 'IPv4'),
          city: data.city || 'Unknown',
          region: data.region || 'Unknown',
          country: data.country || 'Unknown',
          countryCode: data.country_code || '',
          latitude: typeof data.latitude === 'number' ? data.latitude : null,
          longitude: typeof data.longitude === 'number' ? data.longitude : null,
          timezone: data.timezone?.id || Intl.DateTimeFormat().resolvedOptions().timeZone,
          utcOffset: data.timezone?.utc || '',
          isp: data.connection?.isp || data.connection?.org || 'Detected Carrier',
          org: data.connection?.org || data.connection?.isp || 'Unknown',
          asn: data.connection?.asn ? `AS${data.connection.asn}` : 'Unknown',
          domain: data.connection?.domain || '',
          isProxyOrVpn: Boolean(data.security?.vpn || data.security?.proxy || data.security?.tor),
          isHosting: Boolean(data.security?.hosting),
          source: 'ipwho.is',
        };
      }
    }
  } catch {
    // fall through to secondary provider
  }

  // Secondary: ipapi.co
  try {
    const url = queryTarget ? `https://ipapi.co/${queryTarget}/json/` : 'https://ipapi.co/json/';
    const res = await fetch(url, {
      headers: { 'User-Agent': 'NetPulseLab/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ip && !data.error) {
        return {
          ip: data.ip,
          ipVersion: data.version || (data.ip.includes(':') ? 'IPv6' : 'IPv4'),
          city: data.city || 'Unknown',
          region: data.region || 'Unknown',
          country: data.country_name || data.country || 'Unknown',
          countryCode: data.country_code || '',
          latitude: typeof data.latitude === 'number' ? data.latitude : null,
          longitude: typeof data.longitude === 'number' ? data.longitude : null,
          timezone: data.timezone || 'UTC',
          utcOffset: data.utc_offset || '',
          isp: data.org || 'Detected Carrier',
          org: data.org || 'Unknown',
          asn: data.asn || 'Unknown',
          domain: '',
          isProxyOrVpn: false,
          isHosting: false,
          source: 'ipapi.co',
        };
      }
    }
  } catch {
    // fall through to minimal fallback
  }

  return {
    ip: ip || 'Unavailable',
    ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
    city: 'Local / Private Network',
    region: 'LAN',
    country: 'Detected Locally',
    countryCode: '',
    latitude: null,
    longitude: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    utcOffset: '',
    isp: 'Local Network Gateway',
    org: 'Private Address Space',
    asn: 'N/A',
    domain: '',
    isProxyOrVpn: false,
    isHosting: false,
    source: 'local-fallback',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Raw binary upload endpoint for accurate upload speed measurement
  app.post(
    '/api/speed/upload',
    express.raw({ type: '*/*', limit: '25mb' }),
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const receivedBytes = Buffer.isBuffer(req.body) ? req.body.length : 0;
      res.json({
        ok: true,
        receivedBytes,
        serverTime: Date.now(),
      });
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // Ultra-lightweight ping endpoint
  app.get('/api/speed/ping', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({ ok: true, serverTime: Date.now() });
  });

  // Incompressible binary stream for download speed measurement
  app.get('/api/speed/download', (req, res) => {
    const requestedBytes = Number(req.query.bytes) || 4 * 1024 * 1024;
    const totalBytes = Math.min(Math.max(requestedBytes, 65536), 16 * 1024 * 1024);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(totalBytes));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');

    let remaining = totalBytes;
    const writeChunk = () => {
      while (remaining > 0) {
        const size = Math.min(remaining, CHUNK_SIZE);
        const slice = size === CHUNK_SIZE ? RANDOM_CHUNK : RANDOM_CHUNK.subarray(0, size);
        remaining -= size;
        const canContinue = res.write(slice);
        if (!canContinue) {
          res.once('drain', writeChunk);
          return;
        }
      }
      res.end();
    };
    writeChunk();
  });

  // Full ISP, GeoIP, Reverse DNS, and DNS Benchmark telemetry
  app.get('/api/network/info', async (req, res) => {
    try {
      const clientIp = extractClientIp(req);
      const [geo, dnsBenchmarks] = await Promise.all([
        lookupGeoIp(clientIp),
        benchmarkDnsResolvers(),
      ]);

      let reverseHostname = '';
      if (geo.ip && !isPrivateOrLocalIp(geo.ip)) {
        try {
          const hosts = await Promise.race([
            dns.promises.reverse(geo.ip),
            new Promise<string[]>((_, reject) =>
              setTimeout(() => reject(new Error('rDNS timeout')), 1500)
            ),
          ]);
          reverseHostname = hosts[0] || '';
        } catch {
          reverseHostname = '';
        }
      }

      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const userAgent = req.headers['user-agent'] || '';

      res.json({
        ...geo,
        detectedHeaderIp: clientIp || 'Unknown',
        reverseHostname: reverseHostname || 'No PTR record',
        protocol: String(protocol).toUpperCase(),
        httpVersion: req.httpVersion,
        acceptEncoding: req.headers['accept-encoding'] || 'identity',
        userAgent,
        dnsBenchmarks,
        inspectedAt: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to inspect network telemetry',
      });
    }
  });

  // Global reachability & HTTP latency probe
  app.get('/api/network/probe', async (_req, res) => {
    const targets = [
      { label: 'Cloudflare Edge', url: 'https://www.cloudflare.com/cdn-cgi/trace', method: 'GET' },
      { label: 'Google Core', url: 'https://www.google.com/generate_204', method: 'HEAD' },
      { label: 'GitHub CDN', url: 'https://api.github.com/zen', method: 'GET' },
      { label: 'Wikipedia Edge', url: 'https://en.wikipedia.org/favicon.ico', method: 'HEAD' },
    ];

    const checks = await Promise.all(
      targets.map(async (target) => {
        const start = performance.now();
        try {
          const r = await fetch(target.url, {
            method: target.method,
            signal: AbortSignal.timeout(3500),
          });
          const latencyMs = Number((performance.now() - start).toFixed(1));
          return {
            label: target.label,
            status: r.status,
            reachable: r.ok || r.status === 204 || r.status === 301 || r.status === 302,
            latencyMs,
          };
        } catch {
          return {
            label: target.label,
            status: 0,
            reachable: false,
            latencyMs: null,
          };
        }
      })
    );

    res.json({ checks, checkedAt: new Date().toISOString() });
  });

  // Reverse geocode GPS coordinates to real city/neighborhood via OpenStreetMap Nominatim
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ error: 'Valid lat and lon are required' });
      return;
    }
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`,
        {
          headers: { 'User-Agent': 'NetPulseLab/1.0', 'Accept-Language': 'en' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!r.ok) throw new Error(`Geocoder returned ${r.status}`);
      const data = await r.json();
      const addr = data.address || {};
      const locality =
        addr.suburb ||
        addr.neighbourhood ||
        addr.city_district ||
        addr.town ||
        addr.city ||
        addr.county ||
        '';
      const city = addr.city || addr.town || addr.state_district || addr.state || '';
      const country = addr.country || '';
      const label = [locality, city !== locality ? city : '', country].filter(Boolean).join(', ');
      res.json({
        label: label || data.display_name || '',
        city,
        country,
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Reverse geocoding failed',
      });
    }
  });

  // Gemini AI: Nearby High-Speed Internet Spots (Maps Grounding) + Local ISP Pricing & Free Methods (Search Grounding)
  app.post('/api/nearby-internet', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets to search live local ISPs and nearby Wi-Fi spots.',
      });
      return;
    }

    const { latitude, longitude, city, region, country, isp, lang } = req.body as {
      latitude?: number | null;
      longitude?: number | null;
      city?: string;
      region?: string;
      country?: string;
      isp?: string;
      lang?: 'en' | 'ur-roman';
    };

    const locationLabel = [city, region, country].filter((v) => v && v !== 'Unknown').join(', ') || 'your local area';
    const isRomanUrdu = lang === 'ur-roman';

    try {
      const mapsPromise = (async () => {
        const hasCoords = typeof latitude === 'number' && typeof longitude === 'number';
        const mapsPrompt = isRomanUrdu
          ? `User ${locationLabel} mein hai${isp ? ` (current ISP: ${isp})` : ''}. Google Maps tool se sirf REAL aur VERIFIED aas paas ki jagah batayein jahan fast internet / Wi-Fi mil sakta hai: public libraries, coworking spaces, cafes with Wi-Fi, university/community hubs, aur local telecom/ISP centers. Kisi bhi jagah ka naam ya address khud se invent na karein.`
          : `Using Google Maps, list ONLY real, verified nearby places around ${locationLabel} where someone can access reliable Wi-Fi or internet: public libraries, coworking spaces, cafes, and local ISP customer centers. Do not fabricate place names or addresses.`;

        const config: Record<string, unknown> = {
          tools: [{ googleMaps: {} }],
        };
        if (hasCoords) {
          config.toolConfig = {
            retrievalConfig: {
              latLng: { latitude, longitude },
            },
          };
        }

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: mapsPrompt,
          config,
        });

        const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const mapLinks = rawChunks
          .map((chunk: { maps?: { uri?: string; title?: string } }) => chunk.maps)
          .filter((m): m is { uri: string; title?: string } => Boolean(m && m.uri))
          .map((m) => ({
            title: m.title || 'View on Google Maps',
            uri: m.uri,
          }));

        return {
          summary: response.text || '',
          mapLinks,
        };
      })();

      const searchPromise = (async () => {
        const searchPrompt = isRomanUrdu
          ? `Location: ${locationLabel}. Google Search tool se verify karke sirf REAL aur authentic maloomat dein:
1. Is shehar/country mein maujood real Fiber, Cable, aur 4G/5G Pocket Wi-Fi ISPs ke naam aur unke current verified packages, monthly cost aur installation charges (local currency mein). Agar kisi ISP ki exact price search mein na mile to guess karne ke bajaye "Verify on official site" likhein.
2. Is mulk/shehar mein legitimate aur legal free internet hasil karne ke real tareeqay (municipal/public Wi-Fi, library Wi-Fi, telecom free/educational bundles, community hotspots) aur safety tips.
Roman Urdu mein clear headings aur bullet points ke sath jawab dein.`
          : `For ${locationLabel}, use Google Search to provide strictly verified, factual details:
1. Real local Fiber (FTTH), Cable, 4G/5G Home Wireless, and Fixed Wireless ISPs operating in this area with verified current package tiers, monthly costs, and installation fees (never fabricate prices; mark unverified fees as "Check provider site").
2. Legitimate free or zero-cost internet options in this region (municipal/public Wi-Fi, public libraries, carrier free/educational bundles) plus security best practices.
Use clean Markdown headings and concise bullet points.`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: searchPrompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const webSources = rawChunks
          .map((chunk: { web?: { uri?: string; title?: string } }) => chunk.web)
          .filter((w): w is { uri: string; title?: string } => Boolean(w && w.uri))
          .map((w) => ({
            title: w.title || w.uri,
            uri: w.uri,
          }));

        return {
          guide: response.text || '',
          webSources,
        };
      })();

      const [mapsResult, searchResult] = await Promise.all([mapsPromise, searchPromise]);

      res.json({
        locationLabel,
        nearbyPlacesSummary: mapsResult.summary,
        mapLinks: mapsResult.mapLinks,
        ispAndFreeGuide: searchResult.guide,
        webSources: searchResult.webSources,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to query nearby internet options',
      });
    }
  });

  // Gemini AI: Personalized Diagnostic & Hardware Optimization Plan
  app.post('/api/ai/optimize-plan', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets to generate a custom optimization plan.',
      });
      return;
    }

    const {
      downloadMbps,
      uploadMbps,
      pingMs,
      jitterMs,
      loadedPingMs,
      isp,
      medium,
      routerSpot,
      useCase,
      lang,
    } = req.body as {
      downloadMbps?: number;
      uploadMbps?: number;
      pingMs?: number;
      jitterMs?: number;
      loadedPingMs?: number;
      isp?: string;
      medium?: string;
      routerSpot?: string;
      useCase?: string;
      lang?: 'en' | 'ur-roman';
    };

    const prompt = `Analyze this real internet connection profile and give concrete optimization steps.
Language: ${lang === 'ur-roman' ? 'Roman Urdu (easy everyday Pakistani/Indian Roman Urdu with technical terms in English)' : 'Clear English'}.
Metrics:
- Download: ${downloadMbps ?? 'Not tested'} Mbps
- Upload: ${uploadMbps ?? 'Not tested'} Mbps
- Idle Ping: ${pingMs ?? 'Not tested'} ms
- Loaded Ping (Bufferbloat): ${loadedPingMs ?? 'Not tested'} ms
- Jitter: ${jitterMs ?? 'Not tested'} ms
- ISP: ${isp || 'Unknown'}
- Current Connection Medium: ${medium || 'Wi-Fi'}
- Current Router Placement: ${routerSpot || 'Unknown'}
- Primary Use Case: ${useCase || 'General / Streaming / Work'}

Provide:
1. Primary verdict on whether they should switch to Fiber, UTP Cat6 LAN Cable, or keep/upgrade Wi-Fi.
2. Exact router placement fix.
3. Top 4 actionable performance steps ordered by highest impact.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdictTitle: { type: Type.STRING },
              recommendedMedium: { type: Type.STRING },
              mediumReason: { type: Type.STRING },
              routerPlacementFix: { type: Type.STRING },
              actionSteps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    impact: { type: Type.STRING },
                    instruction: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to generate AI optimization plan',
      });
    }
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NetPulse Lab server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
