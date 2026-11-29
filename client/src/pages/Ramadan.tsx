import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BookOpen, HandHeart, MapPin, Moon, Pencil } from "lucide-react";
import { DUAS } from "@/lib/islamic-data";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import SEO from "@/components/SEO";
import PageHero from "@/components/PageHero";
import LocationPicker from "@/components/LocationPicker";
import FastingChoice from "@/components/FastingChoice";
import { Breadcrumbs, CityDirectory, NearbyCities } from "@/components/CityDirectory";
import {
    countryName,
    defaultSettings,
    fastTimes,
    formatFastLength,
    formatTime,
    loadCities,
    loadPlace,
    loadSettings,
    placeLabel,
    ramadanCityDescription,
    ramadanCityTitle,
    ramadanDates,
    ramadanFacts,
    ramadanHubDescription,
    ramadanHubTitle,
    savePlace,
    saveSettings,
    suhoorWord,
    upcomingRamadanYear,
    ymdInZone,
    type FastingId,
    type Place,
} from "@/lib/prayer";

const RAMADAN_DUAS = ["breaking-fast", "laylat-al-qadr"].map((id) => DUAS.find((d) => d.id === id)!).filter(Boolean);

const fmtDate = ([y, m, d]: [number, number, number], opts: Intl.DateTimeFormatOptions) =>
    new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

export default function Ramadan() {
    const { city } = useParams<{ city?: string }>();
    const navigate = useNavigate();
    const [place, setPlace] = useState<Place | null>(() => (city ? null : loadPlace()));
    const [editing, setEditing] = useState(false);
    const today = ymdInZone(new Date(), place?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    const [year, setYear] = useState(() => upcomingRamadanYear(today));

    // City pages (/ramadan/houston-us) show that city without changing the saved one.
    useEffect(() => {
        if (!city) {
            setPlace(loadPlace());
            return;
        }
        let cancelled = false;
        loadCities()
            .then((cities) => !cancelled && setPlace(cities.find((c) => c.slug === city) ?? null))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [city]);
    const settings = loadSettings() ?? defaultSettings(place?.countryCode);
    const [fasting, setFasting] = useState<FastingId | undefined>(() => loadSettings()?.fasting);
    const chooseFasting = (f: FastingId) => {
        saveSettings({ ...settings, fasting: f });
        setFasting(f);
    };

    const days = useMemo(() => ramadanDates(year), [year]);
    const rows = useMemo(
        () => (place ? days.map((d) => ({ ...d, fast: fastTimes(place, settings, d.ymd) })) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [days, place, settings.method, settings.madhab],
    );
    const isToday = (ymd: [number, number, number]) => ymd[0] === today[0] && ymd[1] === today[1] && ymd[2] === today[2];
    const fmt = (d: Date) => formatTime(d, place!.timeZone, settings.hour12);

    const choose = (p: Place) => {
        savePlace(p);
        setEditing(false);
        if (p.hasPage && p.slug) navigate(`/ramadan/${p.slug}`);
        else {
            if (city) navigate("/ramadan");
            setPlace(p);
        }
    };

    const first = days[0];
    const last = days[days.length - 1];
    const facts = useMemo(
        () => (city && place ? ramadanFacts(place, settings, days) : null),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [city, place, days, settings.method, settings.madhab],
    );
    const suhoor = suhoorWord(place);
    // Same BreadcrumbList as the prerendered page, so it follows client-side navigation.
    const breadcrumbLd = useMemo(
        () =>
            city && place
                ? {
                      "@context": "https://schema.org",
                      "@type": "BreadcrumbList",
                      itemListElement: [
                          { "@type": "ListItem", position: 1, name: `Ramadan ${year}`, item: "https://masteringquran.com/ramadan" },
                          { "@type": "ListItem", position: 2, name: place.name, item: `https://masteringquran.com/ramadan/${city}` },
                      ],
                  }
                : undefined,
        [city, place, year],
    );
    // Before a Sunni / Shia choice, show both sets rather than guessing one from the country.
    const both = !fasting;

    return (
        <div className="min-h-screen bg-gradient-to-b from-amber-50/30 via-white to-white dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 font-sans">
            {/* On a city page, keep the prerendered head until the city has loaded. */}
            {(!city || place) && (
                <SEO
                    title={city && place ? ramadanCityTitle(place, year) : ramadanHubTitle(year)}
                    description={city && place ? ramadanCityDescription(place, year) : ramadanHubDescription(year)}
                    canonicalPath={city ? `/ramadan/${city}` : "/ramadan"}
                    jsonLd={breadcrumbLd}
                />
            )}
            <section className="py-12 px-4 md:px-6">
                <div className="max-w-5xl mx-auto space-y-6">
                    <Breadcrumbs
                        items={
                            city && place
                                ? [{ label: "Mastering Quran", to: "/" }, { label: `Ramadan ${year}`, to: "/ramadan" }, { label: place.name }]
                                : [{ label: "Mastering Quran", to: "/" }, { label: `Ramadan ${year}` }]
                        }
                    />
                    <PageHero
                        eyebrow="Blessed month"
                        title={city && place ? `Ramadan ${year} in ${place.name}` : `Ramadan ${year}`}
                        description={
                            first && last
                                ? `Expected ${fmtDate(first.ymd, { weekday: "long", month: "long", day: "numeric" })} to ${fmtDate(last.ymd, { month: "long", day: "numeric", year: "numeric" })}, ${first.hijriYear} AH.`
                                : "Suhoor and Iftar times for every day of Ramadan."
                        }
                        icon={Moon}
                        accent="amber"
                    />

                    {first && last && (() => {
                        const dayMs = 86_400_000;
                        const t = Date.UTC(today[0], today[1] - 1, today[2]);
                        const start = Date.UTC(first.ymd[0], first.ymd[1] - 1, first.ymd[2]);
                        const end = Date.UTC(last.ymd[0], last.ymd[1] - 1, last.ymd[2]);
                        const until = Math.round((start - t) / dayMs);
                        const text =
                            t >= start && t <= end
                                ? `Day ${Math.round((t - start) / dayMs) + 1} of Ramadan`
                                : until > 1
                                  ? `${until} days until Ramadan`
                                  : until === 1
                                    ? "Ramadan is expected to begin tomorrow"
                                    : null;
                        return text ? (
                            <p className="text-center text-lg font-semibold text-amber-800 dark:text-amber-300">{text}</p>
                        ) : null;
                    })()}

                    <div className="grid gap-4 md:grid-cols-3">
                        <Link to="/plans?plan=ramadan" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-white p-5 transition hover:border-amber-400 dark:border-amber-900/40 dark:bg-slate-900">
                            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
                            <span>
                                <span className="block font-semibold text-slate-900 dark:text-white">Read the whole Quran</span>
                                <span className="block text-sm text-slate-600 dark:text-slate-400">One juz a day for the 30 days of Ramadan. Sign in to track your progress.</span>
                            </span>
                        </Link>
                        {RAMADAN_DUAS.map((d) => (
                            <Link key={d.id} to={`/duas?category=${d.category}&dua=${d.id}`} className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-white p-5 transition hover:border-amber-400 dark:border-amber-900/40 dark:bg-slate-900">
                                <HandHeart className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
                                <span className="min-w-0">
                                    <span className="block font-semibold text-slate-900 dark:text-white">{d.title}</span>
                                    <span className="mt-2 block text-lg leading-loose text-slate-800 dark:text-slate-200" style={{ fontFamily: "'Amiri', serif" }} lang="ar" dir="rtl">{d.arabic}</span>
                                    <span className="block text-xs text-slate-500 dark:text-slate-400">{d.reference}</span>
                                </span>
                            </Link>
                        ))}
                    </div>

                    {place && !editing && (
                        <p className="flex items-center justify-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3.5 w-3.5" aria-hidden />
                            {placeLabel(place)}
                            <button type="button" onClick={() => setEditing(true)} className="ml-2 inline-flex items-center gap-1 font-medium text-amber-700 hover:underline dark:text-amber-400">
                                <Pencil className="h-3.5 w-3.5" aria-hidden /> Change
                            </button>
                        </p>
                    )}

                    {(!place || editing) && (
                        <Card className="border border-amber-200 dark:border-amber-900/40">
                            <CardContent className="p-5 md:p-6">
                                {!place && (
                                    <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
                                        Find your city to see Suhoor and Iftar times. They are calculated on your device, and your location is never sent anywhere.
                                    </p>
                                )}
                                <LocationPicker onSelect={choose} accent="amber" autoFocus={editing} />
                            </CardContent>
                        </Card>
                    )}

                    {place && rows.length > 0 && (
                        <Card className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
                                <h2 className="font-semibold text-slate-900 dark:text-white">{suhoor} and Iftar times in {place.name}</h2>
                                <FastingChoice value={fasting} onChange={chooseFasting} />
                            </div>
                            {both && (
                                <p className="px-4 pt-2 text-sm text-slate-600 dark:text-slate-300">Showing Sunni and Shia times. Choose the ones you follow to see only those.</p>
                            )}
                            <div className="mt-3 overflow-x-auto">
                                <table className="w-full text-sm">
                                    <caption className="sr-only">
                                        Ramadan {year} {both ? "Sunni and Shia" : fasting === "sunni" ? "Sunni" : "Shia"} {suhoor} and Iftar times in {place.name}
                                    </caption>
                                    <thead className="bg-slate-50 dark:bg-slate-800/60">
                                        <tr>
                                            <th className="text-left px-2 py-3 sm:px-3 font-semibold text-slate-700 dark:text-slate-300">Ramadan</th>
                                            <th className="text-left px-2 py-3 sm:px-3 font-semibold text-slate-700 dark:text-slate-300">Date</th>
                                            <th className="text-right px-2 py-3 sm:px-3 font-semibold text-slate-700 dark:text-slate-300">{suhoor} ends</th>
                                            <th className="text-right px-2 py-3 sm:px-3 font-semibold text-amber-700 dark:text-amber-400">Iftar</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map((d) => (
                                            <tr
                                                key={d.hijriDay}
                                                className={`border-t border-slate-100 dark:border-slate-800 ${isToday(d.ymd) ? "bg-amber-50 font-semibold dark:bg-amber-950/30" : d.hijriDay >= 20 && d.hijriDay % 2 === 0 ? "bg-amber-50/40 dark:bg-amber-950/10" : ""}`}
                                            >
                                                <td className="px-2 py-3 sm:px-3 font-medium text-slate-900 dark:text-white">
                                                    {d.hijriDay}
                                                    {d.hijriDay >= 20 && d.hijriDay % 2 === 0 && d.hijriDay < 30 && (
                                                        // An Islamic night begins at Maghrib, so night 21 starts at day 20's Iftar.
                                                        <span className="ml-2 block text-[11px] font-normal text-amber-700 dark:text-amber-400 sm:inline">night {d.hijriDay + 1} at Iftar</span>
                                                    )}
                                                </td>
                                                <td className="px-2 py-3 sm:px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                                    <span className="hidden sm:inline">{fmtDate(d.ymd, { weekday: "short" })}, </span>
                                                    {fmtDate(d.ymd, { month: "short", day: "numeric" })}
                                                </td>
                                                {(["suhoorEnds", "iftar"] as const).map((k) => (
                                                    <td
                                                        key={k}
                                                        className={`whitespace-nowrap px-2 py-3 sm:px-3 text-right tabular-nums ${k === "iftar" ? "font-semibold text-amber-700 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"}`}
                                                    >
                                                        {both ? (
                                                            <>
                                                                <span className="block">{fmt(d.fast.sunni[k])} <span className="text-[11px] font-normal text-slate-500">Sunni</span></span>
                                                                <span className="block">{fmt(d.fast.shia[k])} <span className="text-[11px] font-normal text-slate-500">Shia</span></span>
                                                            </>
                                                        ) : (
                                                            fmt(d.fast[fasting!][k])
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Card>
                    )}

                    {facts && place && (
                        <section aria-labelledby="ramadan-facts" className="rounded-3xl border border-amber-200 bg-white p-5 dark:border-amber-900/40 dark:bg-slate-900 md:p-6">
                            <h2 id="ramadan-facts" className="font-semibold text-slate-900 dark:text-white">Ramadan {year} in {place.name} at a glance</h2>
                            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                                {[
                                    ["First fast", `${fmtDate(facts.first.ymd, { weekday: "short", month: "short", day: "numeric" })}: ${formatFastLength(facts.first.sunni)} (Sunni), ${formatFastLength(facts.first.shia)} (Shia)`],
                                    ["Last fast", `${fmtDate(facts.last.ymd, { weekday: "short", month: "short", day: "numeric" })}: ${formatFastLength(facts.last.sunni)} (Sunni), ${formatFastLength(facts.last.shia)} (Shia)`],
                                    ["Shortest and longest fast", `${formatFastLength(facts.shortest.sunni)} on day ${facts.shortest.hijriDay} and ${formatFastLength(facts.longest.sunni)} on day ${facts.longest.hijriDay} (Sunni times)`],
                                    ["Eid al-Fitr", `Expected ${fmtDate(facts.eid, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`],
                                ].map(([k, v]) => (
                                    <div key={k}>
                                        <dt className="font-medium text-slate-900 dark:text-white">{k}</dt>
                                        <dd className="text-slate-600 dark:text-slate-300">{v}</dd>
                                    </div>
                                ))}
                            </dl>
                            {facts.oddNights.length > 0 && (
                                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                                    <span className="font-medium text-slate-900 dark:text-white">Odd nights of the last ten: </span>
                                    {facts.oddNights.map((n) => `night ${n.night} begins at Maghrib on ${fmtDate(n.evening, { weekday: "short", month: "short", day: "numeric" })}`).join("; ")}.
                                </p>
                            )}
                            <p className="mt-3 text-sm">
                                <Link to={`/prayer-times/${place.slug}`} className="font-medium text-amber-700 hover:underline dark:text-amber-400">All five prayer times in {place.name} today</Link>
                            </p>
                        </section>
                    )}

                    {city && place && <NearbyCities base="/ramadan" place={place} heading={`Ramadan ${year} in more cities in ${countryName(place.countryCode)}`} />}

                    <div className="flex items-center justify-center gap-3">
                        <Button variant="outline" size="sm" onClick={() => setYear(year - 1)}>Ramadan {year - 1}</Button>
                        <Button variant="outline" size="sm" onClick={() => setYear(year + 1)}>Ramadan {year + 1}</Button>
                    </div>

                    <p className="text-center pt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-2xl mx-auto">
                        Dates follow the Umm al-Qura calendar. Ramadan begins with the moon sighting, so your community may start a day earlier or later.
                        Sunni times use the calculation method set on the <Link to="/prayer-times" className="underline">prayer times</Link> page: Suhoor ends at Fajr and Iftar is at Maghrib.
                        Shia times use the Jafari method, where Maghrib comes after the redness in the east fades. Your choice is saved on this device, and all times are calculated here.
                        Many people stop eating a few minutes before Fajr; follow your local mosque.
                    </p>

                    {!city && <CityDirectory base="/ramadan" heading={`Ramadan ${year} Suhoor and Iftar times by city`} />}
                </div>
            </section>
        </div>
    );
}
