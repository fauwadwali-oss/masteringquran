import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { TRANSLATION_VOICES } from "@/lib/playlists";
import { RECITERS } from "@/lib/reciters";
import { TAFSIRS, TRANSLATIONS } from "@/lib/study-editions";

const link = "font-semibold text-[var(--app-accent)] underline underline-offset-4";

function Out({ href, children }: { href: string; children: ReactNode }) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={link}>{children}</a>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="mt-7 space-y-2">
            <h2 className="text-[1.35rem] font-medium leading-tight">{title}</h2>
            {children}
        </section>
    );
}

function Names({ label, children }: { label: string; children: ReactNode }) {
    return <ul aria-label={label} className="divide-y divide-[var(--app-line)] border-y border-[var(--app-line)]">{children}</ul>;
}
const item = "flex flex-wrap items-baseline justify-between gap-x-3 py-2.5";
const side = "text-[0.9rem] text-[var(--app-muted)]";

/** Everyone whose work the app carries. Lists come from the same data the app uses, so they cannot drift. */
export default function AppCredits() {
    return (
        <div className="mx-auto max-w-xl px-5 pb-10 pt-2 leading-relaxed">
            <p>This app carries the work of many people. May Allah reward them all.</p>

            <Group title="Quran text and recitation">
                <p>The Uthmani text, translations, word-by-word meanings and recitations come from <Out href="https://quran.com">Quran.com</Out>.</p>
                <Names label="Reciters">
                    {RECITERS.map((r) => (
                        <li key={r.id} className={item}>
                            <span>{r.name}</span>
                            <span lang="ar" dir="rtl" className="font-amiri text-[1.05rem] text-[var(--app-muted)]">{r.arabicName.replace(/\s*\(.*\)$/, "")}</span>
                        </li>
                    ))}
                </Names>
            </Group>

            <Group title="Translations">
                <Names label="Translations">
                    {TRANSLATIONS.map((t) => (
                        <li key={t.id} className={item}><span>{t.name}</span><span className={side}>{t.language}</span></li>
                    ))}
                </Names>
            </Group>

            <Group title="Spoken translations">
                <p>Streamed from <Out href="https://alquran.cloud">AlQuran.cloud</Out> and the Islamic Network.</p>
                <Names label="Spoken translations">
                    {TRANSLATION_VOICES.map((v) => (
                        <li key={v.id} className={item}><span>{v.credit}</span><span className={side}>{v.label}</span></li>
                    ))}
                </Names>
            </Group>

            <Group title="Tafsir">
                <p>From the open <Out href="https://github.com/spa5k/tafsir_api">tafsir_api</Out> dataset.</p>
                <Names label="Tafsir editions">
                    {TAFSIRS.map((t) => <li key={t.slug} className={item}>{t.name}</li>)}
                </Names>
            </Group>

            <Group title="Hadith, duas and adhkar">
                <p>Hadith collections come from the open <Out href="https://github.com/fawazahmed0/hadith-api">hadith-api</Out> dataset. Duas and adhkar are quoted from the Quran and these collections, each with its reference.</p>
            </Group>

            <Group title="Words, prayer times and places">
                <p>Word roots and grammar: the <Out href="https://corpus.quran.com">Quranic Arabic Corpus</Out>.</p>
                <p>Prayer times and Qibla: <Out href="https://github.com/batoulapps/adhan-js">adhan</Out>, calculated on your phone.</p>
                <p>City names and locations: <Out href="https://www.geonames.org">GeoNames</Out>, under <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>.</p>
            </Group>

            <Group title="Ask Wali">
                <p>Answers are written by Claude, an AI model from Anthropic, using the sources above. It can make mistakes, so open the references.</p>
            </Group>

            <Group title="Typefaces">
                <p>Amiri, Newsreader and Hanken Grotesk, under the <Out href="https://openfontlicense.org">SIL Open Font License</Out>.</p>
            </Group>

            <Group title="Made by">
                <p>Nusrat Wali Ventures LLC, Houston, Texas. Free, without ads, as a continuing charity. <Link to="/in-loving-memory" className={link}>In loving memory</Link></p>
                <p>See <Link to="/sources" className={link}>Sources</Link> for how each text is used, and to report a mistake.</p>
            </Group>
        </div>
    );
}
