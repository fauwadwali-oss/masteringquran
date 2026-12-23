import { Navigate, useParams, useSearchParams } from "react-router-dom";
import AppLibrary from "@/app/AppLibrary";
import AppReader from "@/app/AppReader";
import { sectionFrom } from "@/app/route";
import { isVerse } from "@/lib/sittings";
import { getSurah } from "@/lib/surah-list";

/** /quran is the library; /quran/18, /quran/18/46 and /quran?juz=3 open the reader there. */
export default function AppQuran() {
    const { surah, ayah } = useParams();
    const [params] = useSearchParams();

    const linked = /^(\d{1,3}):(\d{1,3})$/.exec(params.get("verse") ?? "");
    if (!surah && linked) return <Navigate to={`/quran/${linked[1]}/${linked[2]}`} replace />;
    if (surah) {
        const number = Number(surah);
        if (!getSurah(number)) return <Navigate to="/quran" replace />;
        const target = { surah: number, ayah: Number(ayah) };
        return <AppReader key={`surah-${number}`} section={{ kind: "surah", number }} target={isVerse(target) ? target : null} />;
    }
    const section = sectionFrom(params);
    return section ? <AppReader key={`${section.kind}-${section.number}`} section={section} /> : <AppLibrary />;
}
