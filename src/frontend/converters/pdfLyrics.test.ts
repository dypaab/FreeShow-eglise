import { describe, expect, it } from "vitest"
import { lyricsToSongs, pdfPagesToSongs, type PdfTextItem } from "./pdfLyrics"

const at = (str: string, x: number, y: number, width = str.length * 5): PdfTextItem => ({ str, x, y, width })

describe("pdfPagesToSongs", () => {
    // positions from a real browser-printed PDF: 1.6 line spacing, empty end-of-line markers
    // carrying the next line's y, and a word split by a ligature
    it("keeps stanza lines together even with wide line spacing", () => {
        const page = [at("Plus blanc que neige", 72, 735), at("", 72, 691.5), at("Lave-moi Seigneur", 72, 691.5), at("", 72, 669), at("Puri", 72, 669, 20), at("ﬁ", 92, 669, 5), at("e mon cœur", 97, 669), at("", 72, 646.5), at("Et je serai pur", 72, 646.5), at("Refrain :", 72, 610.5), at("Ô Jésus lave-moi", 72, 588)]

        expect(pdfPagesToSongs([page], "chant")).toEqual([{ name: "chant", text: "Plus blanc que neige\n\nLave-moi Seigneur\nPurifie mon cœur\nEt je serai pur\n\n[Refrain]\nÔ Jésus lave-moi" }])
    })

    // layout of the church song sheets: a full-width title, then a two-column table with several songs
    it("reads a two-column sheet column by column and makes one song per heading", () => {
        const page = [at("Paroles des chants du culte du 05/04/2026", 105, 750, 400), at("Offrandes : Nous entrons dans sa présence", 38, 720), at("Nous entrons dans Sa présence", 38, 696), at("Avec des louanges et des danses", 38, 682), at("Refrain :", 38, 657), at("Alléluia", 38, 643), at("Chant 2 : Tu es élevé", 312, 720), at("Jésus Jésus Jésus", 312, 696), at("Tu es élevé au-dessus de tout", 312, 682), at("Émerveillés par l’éclat", 312, 657), at("De Ta beauté Père", 312, 643)]

        expect(pdfPagesToSongs([page], "feuille")).toEqual([
            { name: "Nous entrons dans sa présence", text: "Nous entrons dans Sa présence\nAvec des louanges et des danses\n\n[Refrain]\nAlléluia" },
            { name: "Tu es élevé", text: "Jésus Jésus Jésus\nTu es élevé au-dessus de tout\n\nÉmerveillés par l’éclat\nDe Ta beauté Père" }
        ])
    })

    it("does not split a single column into two because of long lines", () => {
        const page = [at("Une ligne assez longue qui traverse la page", 72, 700, 400), at("Courte", 72, 686), at("Encore une ligne longue qui traverse", 72, 672, 380), at("Fin", 72, 658)]
        expect(pdfPagesToSongs([page], "chant")[0].text).toBe("Une ligne assez longue qui traverse la page\nCourte\nEncore une ligne longue qui traverse\nFin")
    })

    it("joins pages and composes split accents", () => {
        expect(pdfPagesToSongs([[at("Page un", 72, 700)], [], [at("Gloire à Dieu", 72, 700)]], "chant")[0].text).toBe("Page un\n\nGloire à Dieu")
    })
})

describe("lyricsToSongs", () => {
    it("recognizes a song title wrapped on two lines and drops the sheet title above it", () => {
        const text = "Paroles des chants du culte – EJP Caen\n\nOffrandes : Nous entrons dans sa\nprésence\n\nNous entrons\nAvec des chants\n\nPont\nNul n'est comme toi"
        expect(lyricsToSongs(text, "culte")).toEqual([{ name: "Nous entrons dans sa présence", text: "Nous entrons\nAvec des chants\n\n[Pont]\nNul n'est comme toi" }])
    })

    it("keeps a two-line stanza with a colon as lyrics", () => {
        const text = "Il dit : viens à moi\nSuis-moi\n\nCouplet 2 :\nJe te suivrai"
        expect(lyricsToSongs(text, "chant")).toEqual([{ name: "chant", text: "Il dit : viens à moi\nSuis-moi\n\n[Couplet 2]\nJe te suivrai" }])
    })
})
