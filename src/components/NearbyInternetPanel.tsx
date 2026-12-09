import React, { useEffect, useState } from 'react';
import { ExternalLink, LocateFixed, MapPin, Search, ShieldCheck, Wifi } from 'lucide-react';
import type { Language, NearbyInternetResponse, NetworkInfo } from '../types/network';
import { t } from '../utils/i18n';

const NEARBY_WORKSPACE_IMG = '/src/assets/images/nearby_wifi_workspace_1796741623220.jpg';

interface NearbyInternetPanelProps {
  lang: Language;
  networkInfo: NetworkInfo | null;
}

export const NearbyInternetPanel: React.FC<NearbyInternetPanelProps> = ({ lang, networkInfo }) => {
  const ur = lang === 'ur-roman';

  const [cityInput, setCityInput] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NearbyInternetResponse | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (networkInfo && !cityInput) {
      const detected = [networkInfo.city, networkInfo.country]
        .filter((v) => v && v !== 'Unknown' && v !== 'Local / Private Network' && v !== 'Detected Locally')
        .join(', ');
      if (detected) setCityInput(detected);
      if (networkInfo.latitude !== null && networkInfo.longitude !== null && !coords) {
        setCoords({ lat: networkInfo.latitude, lng: networkInfo.longitude });
      }
    }
  }, [networkInfo, cityInput, coords]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus(ur ? 'Browser GPS support nahi karta.' : 'Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus(ur ? 'GPS location detect ho rahi hai...' : 'Detecting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        setGpsStatus(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)}) · Resolving area...`);
        try {
          const res = await fetch(`/api/geocode/reverse?lat=${lat}&lon=${lng}`);
          const data = await res.json();
          if (res.ok && data.label) {
            setCityInput(data.label);
            setGpsStatus(`GPS locked: ${data.label}`);
          } else {
            setGpsStatus(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
          }
        } catch {
          setGpsStatus(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        }
      },
      (err) => {
        setGpsStatus(err.message || (ur ? 'GPS permission deny hui.' : 'Location permission denied.'));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchNearby = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/nearby-internet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: coords?.lat ?? networkInfo?.latitude ?? null,
          longitude: coords?.lng ?? networkInfo?.longitude ?? null,
          city: cityInput.trim() || networkInfo?.city || '',
          region: networkInfo?.region || '',
          country: networkInfo?.country || '',
          isp: networkInfo?.isp || '',
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to look up nearby internet options');
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch nearby internet sources');
    } finally {
      setLoading(false);
    }
  };

  const costComparisonRows = [
    {
      source: ur ? 'Public Library / Municipal Wi-Fi' : 'Public Libraries & Municipal Wi-Fi',
      cost: ur ? 'Free (0 Rs / $0)' : 'Free ($0/mo)',
      speed: '20 – 150 Mbps',
      bestFor: ur ? 'Study, downloads, remote work (HTTPS + VPN zaroor use karein)' : 'Study, downloads, remote work (use HTTPS/VPN)',
    },
    {
      source: ur ? 'University / Community / Mall Hotspots' : 'University, Cafe & Mall Hotspots',
      cost: ur ? 'Free ya 1 Coffee (~$2–$5)' : 'Free or 1 beverage ($0–$5)',
      speed: '15 – 100 Mbps',
      bestFor: ur ? 'Fori kaam ya backup internet ke liye' : 'Emergency work sessions & travel backup',
    },
    {
      source: ur ? 'Mobile SIM Free / Zero-Rated Bundles' : 'Carrier Free / Educational / Zero-Rated Plans',
      cost: ur ? 'Free / SIM Balance 0 par bhi basic apps' : 'Free or subsidized ($0–$5/mo)',
      speed: '5 – 40 Mbps',
      bestFor: ur ? 'WhatsApp, Wikipedia, govt/edu portals, aur emergency browsing' : 'Messaging, educational portals, emergency access',
    },
    {
      source: ur ? '4G / 5G Pocket Wi-Fi / Hotspot Device' : '4G / 5G Pocket Router / Mobile Hotspot',
      cost: ur ? 'Device ~$25–$60 · Monthly ~$8–$25' : 'Device $30–$70 · $10–$35/mo',
      speed: '15 – 250 Mbps',
      bestFor: ur ? 'Agar ghar mein fiber available na ho ya travel karte hon' : 'Areas without fiber or portable backup',
    },
    {
      source: ur ? 'Local FTTH Fiber Broadband (Home/Office)' : 'FTTH Fiber Home Broadband',
      cost: ur ? 'Install ~$15–$40 · Monthly ~$12–$45' : 'Install $0–$50 · $15–$60/mo',
      speed: '50 – 1,000 Mbps',
      bestFor: ur ? 'Sab se sasta per-GB aur sab se stable ghar/office internet' : 'Lowest cost per GB, lowest ping, best reliability',
    },
    {
      source: ur ? 'Coworking Space Day Pass' : 'Coworking Space Fiber Access',
      cost: ur ? 'Day Pass ~$4–$12 · Monthly ~$40–$120' : '$6–$18/day · $60–$180/mo',
      speed: '100 – 500 Mbps',
      bestFor: ur ? 'Uninterrupted Zoom calls, backup power aur enterprise fiber' : 'Guaranteed uptime, power backup, enterprise fiber',
    },
  ];

  return (
    <section className="space-y-6" aria-label="Nearby Internet and Pricing Guide">
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl overflow-hidden">
        {/* Split Visual Header */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch border-b border-slate-800">
          <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-5">
            <div>
              <p className="text-xs font-medium text-sky-400">
                {ur ? 'Local Availability, Free Sources & Pricing' : 'Live Location Grounding & Cost Breakdown'}
              </p>
              <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-white mt-1">
                {t(lang, 'nearbyTitle')}
              </h2>
              <p className="text-sm text-slate-300 mt-2 max-w-2xl leading-relaxed">{t(lang, 'nearbySub')}</p>
            </div>

            <form onSubmit={handleSearchNearby} className="space-y-3">
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder={
                    ur
                      ? 'Apna shehar ya ilaqa likhein (e.g. Gulshan-e-Iqbal Karachi, Lahore, Islamabad)'
                      : 'Enter city or neighborhood (e.g., Karachi, Lahore, London, Austin)'
                  }
                  className="w-full pl-10 pr-4 py-2.5 text-sm text-white bg-[#090E17] border border-slate-700 rounded-lg focus:outline-none focus:border-sky-400 placeholder:text-slate-500"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LocateFixed className="w-4 h-4 text-sky-400" />
                  {t(lang, 'detectGps')}
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Search className="w-4 h-4" />
                  {loading
                    ? ur
                      ? 'Talash Jari Hai...'
                      : 'Searching Local Options...'
                    : t(lang, 'searchNearby')}
                </button>
              </div>
              {gpsStatus && <p className="text-xs text-slate-400 font-mono">{gpsStatus}</p>}
            </form>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-800">
            {!imgFailed ? (
              <img
                src={NEARBY_WORKSPACE_IMG}
                alt="High-speed coworking and public library lounge with fiber connectivity"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-400">
                <Wifi className="w-10 h-10 text-sky-400 mb-2" />
                <span className="text-xs">Public Wi-Fi & Fiber Coworking</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090E17] via-[#090E17]/20 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-4 right-4 text-xs text-slate-200">
              {ur
                ? 'Libraries · Coworking Fiber · Telecom Hubs'
                : 'Libraries · Fiber Coworking · Local ISP Nodes'}
            </div>
          </div>
        </div>

        {error && (
          <div className="m-6 p-4 bg-red-950/50 border border-red-800 rounded-lg text-sm text-red-300">
            {error}
          </div>
        )}

        {/* Live Grounded Results */}
        {result && (
          <div className="p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-[#090E17] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-sky-400" />
                <h3 className="text-base font-semibold text-white">
                  {ur ? `Nearby Spots (${result.locationLabel})` : `Nearby Wi-Fi & ISP Hubs (${result.locationLabel})`}
                </h3>
              </div>

              <div className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
                {result.nearbyPlacesSummary}
              </div>

              {result.mapLinks.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    {ur ? 'Google Maps Direct Links:' : 'Verified Map Locations:'}
                  </div>
                  <ul className="space-y-1.5">
                    {result.mapLinks.map((m, idx) => (
                      <li key={idx}>
                        <a
                          href={m.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          {m.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-[#090E17] border border-slate-800 rounded-xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-white">
                {ur
                  ? 'Local ISPs, Monthly Costs aur Free Internet Tareeqay'
                  : 'Local ISPs, Package Costs & Free Access Options'}
              </h3>
              <div className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
                {result.ispAndFreeGuide}
              </div>

              {result.webSources.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-300">
                    {ur ? 'Verified Sources:' : 'Reference Sources:'}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {result.webSources.slice(0, 6).map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {src.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Cost & Free Internet Reference Matrix */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-6 lg:p-8 space-y-6">
        <div>
          <h3 className="text-lg font-bold text-white">
            {ur
              ? 'Internet Hasil Karne Ke Tareeqay: Free vs Paid Cost Guide'
              : 'Where & How to Get Internet: Free & Paid Cost Breakdown'}
          </h3>
          <p className="text-sm text-slate-300 mt-1">
            {ur
              ? 'Har budget ke mutabiq legitimate options — bilkul free tareeqon se le kar saste fiber aur backup plans tak.'
              : 'Compare zero-cost legitimate access methods alongside typical installation and monthly costs.'}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-2.5 pr-4">{ur ? 'Source / Zariya' : 'Access Source'}</th>
                <th className="py-2.5 pr-4">{ur ? 'Qeemat (Cost)' : 'Typical Cost'}</th>
                <th className="py-2.5 pr-4">{ur ? 'Expected Speed' : 'Expected Speed'}</th>
                <th className="py-2.5">{ur ? 'Kis Kaam Ke Liye Behtar' : 'Best Use & Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs sm:text-sm">
              {costComparisonRows.map((row) => (
                <tr key={row.source} className="hover:bg-slate-800/40">
                  <td className="py-3 pr-4 font-semibold text-white">{row.source}</td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-sky-400 font-medium">{row.cost}</td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">{row.speed}</td>
                  <td className="py-3 text-slate-300">{row.bestFor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-white">
              {ur ? 'Free Internet Hasil Karne Ke 5 Jaiz (Legal) Tareeqay' : '5 Legitimate Ways to Get Free Internet'}
            </h4>
            <ul className="text-sm text-slate-300 space-y-1.5 list-disc pl-5">
              <li>
                {ur
                  ? 'Public Libraries aur Government/Smart City Wi-Fi parks (speed tez aur stable hoti hai).'
                  : 'Public libraries, civic centers, and municipal Smart-City Wi-Fi zones.'}
              </li>
              <li>
                {ur
                  ? 'Telecom Apps ke daily free MBs / reward check-ins aur Zero-Rated educational/govt portals.'
                  : 'Mobile carrier loyalty/app free MBs and zero-rated educational or public service portals.'}
              </li>
              <li>
                {ur
                  ? 'University / Campus aur Tech Incubation centers (students & freelancers ke liye free fiber).'
                  : 'University campuses, community tech hubs, and public coworking trial days.'}
              </li>
              <li>
                {ur
                  ? 'Shared Neighbor Fiber Split: Padosi ke saath 1 acha Fiber connection + UTP Cat6 cable share karke cost 50% kam karein.'
                  : 'Verified neighbor/roommate fiber sharing via Cat6 Ethernet or separate guest VLAN (cuts cost 50%).'}
              </li>
              <li>
                {ur
                  ? 'Offline Pre-Caching: Jab free Wi-Fi mile to Google Maps offline areas, YouTube tutorials, aur Kiwix Wikipedia download kar lein.'
                  : 'Pre-cache offline maps, docs, and Kiwix/study media while on free public Wi-Fi.'}
              </li>
            </ul>
          </div>

          <div className="space-y-2 bg-[#090E17] border border-slate-800 rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              {ur ? 'Free Public Wi-Fi Safety Rules' : 'Public & Free Wi-Fi Security Rules'}
            </div>
            <ul className="text-xs sm:text-sm text-slate-300 space-y-1.5 list-disc pl-5">
              <li>
                {ur
                  ? 'Public Wi-Fi par banking apps open karne se pehle trusted VPN ya mobile data use karein.'
                  : 'Use a reputable VPN or switch to mobile data before accessing banking or sensitive logins.'}
              </li>
              <li>
                {ur
                  ? 'Device settings mein "Auto-Join Open Networks" aur "File Sharing" band rakhein.'
                  : 'Disable Auto-Join for open SSIDs and turn off local file/printer sharing.'}
              </li>
              <li>
                {ur
                  ? 'Android par Private DNS (one.one.one.one) ON rakhein taake koi DNS spoof na kar sake.'
                  : 'Enable Private DNS (DoT/DoH) so open hotspots cannot hijack DNS queries.'}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};
