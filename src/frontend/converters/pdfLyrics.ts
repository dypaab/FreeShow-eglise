// Turns imported lyrics (pdf.js text items, or plain text from TXT/Word/Markdown) into songs, one per heading.
// PDFs don't store lines, paragraphs or columns, only text pieces with a position,
// so all three are rebuilt from the x/y coordinates.

export type PdfTextItem = { str: string; x: number; y: number; width: number }
export type PdfSong = { name: string; text: string }

const SAME_LINE_TOLERANCE = 2 // pt; pieces of one line (split by ligatures, bold, etc.) share almost the same y
const STANZA_GAP_RATIO = 1.3 // a gap this much bigger than the usual line spacing is an empty line in the source
const COLUMN_ALIGN_TOLERANCE = 5 // pt; lines of a left-aligned column start at (almost) the same x

// "Chant 2 : Tu es élevé", "Offrandes : Nous entrons dans sa présence"
const SONG_HEADING = /^([^:\n]{2,30}?)\s*:\s*(\S.*)$/
// "Refrain : ..." on one line is part of a song, not a new song
const SECTION_LABEL = /^(refrain|couplet|pont|bridge|chorus|verse|intro|outro|coda|fin|final|strophe|tag)\b/i
// "Refrain", "Couplet 2 :" or "Pont" alone on the first line of a stanza names that stanza
const SECTION_LINE = /^(refrain|couplet|pont|bridge|chorus|verse|intro|outro|coda|fin|final|strophe|tag)(\s*\d+)?\s*:?$/i

export function pdfPagesToSongs(pages: PdfTextItem[][], fallbackName: string): PdfSong[] {
    return lyricsToSongs(pdfPagesToText(pages), fallbackName)
}

export function pdfPagesToText(pages: PdfTextItem[][]): string {
    return pages.map(pageToLyrics).filter(Boolean).join("\n\n").normalize("NFKC") // ligatures ("ﬁ") and split accents ("e" + "́") become normal characters
}

export function lyricsToSongs(text: string, fallbackName: string): PdfSong[] {
    const clean = text.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim()
    return splitSongs(clean, fallbackName).map((song) => ({ ...song, text: labelSections(song.text) }))
}

// "Refrain\nLine 1\nLine 2" -> "[Refrain]\nLine 1\nLine 2", so the label names the slide group instead of being shown
function labelSections(text: string): string {
    return text
        .split("\n\n")
        .map((block) => {
            const [first, ...rest] = block.split("\n")
            const label = first.trim()
            return rest.length && SECTION_LINE.test(label) ? `[${label.replace(/\s*:$/, "")}]\n${rest.join("\n")}` : block
        })
        .join("\n\n")
}

function pageToLyrics(items: PdfTextItem[]): string {
    return splitColumns(items).map(columnToLyrics).filter(Boolean).join("\n\n")
}

function columnToLyrics(items: PdfTextItem[]): string {
    const lines: { y: number; text: string }[] = []
    for (const item of items) {
        if (!item.str) continue // pdf.js end-of-line markers are empty and carry the next line's y
        const last = lines[lines.length - 1]
        if (last && Math.abs(last.y - item.y) <= SAME_LINE_TOLERANCE) last.text += item.str
        else lines.push({ y: item.y, text: item.str })
    }

    const textLines = lines.map((line) => ({ ...line, text: line.text.replace(/\s+/g, " ").trim() })).filter((line) => line.text)
    if (!textLines.length) return ""

    const gaps = textLines.slice(1).map((line, i) => Math.abs(textLines[i].y - line.y))
    // a low percentile, not the median: a column of short stanzas has almost as many stanza gaps as line gaps
    const usualGap = percentile(gaps, 0.2)

    return textLines.map((line, i) => (i > 0 && gaps[i - 1] > usualGap * STANZA_GAP_RATIO ? "\n" : "") + line.text).join("\n")
}

// shortcut: detects at most two columns (the usual song sheet table); split recursively if 3-column sheets show up
function splitColumns(items: PdfTextItem[]): PdfTextItem[][] {
    const textItems = items.filter((item) => item.str.trim())
    if (textItems.length < 6) return [items]

    const left = Math.min(...textItems.map((item) => item.x))
    const right = Math.max(...textItems.map((item) => item.x + item.width))

    // the gutter is the x in the middle of the page crossed by the fewest text pieces (only full-width headers cross it)
    let gutter = { x: 0, crossing: Infinity }
    for (let x = left + (right - left) * 0.3; x <= left + (right - left) * 0.7; x += 2) {
        const crossing = textItems.filter((item) => item.x < x && item.x + item.width > x).length
        if (crossing < gutter.crossing) gutter = { x, crossing }
    }
    if (gutter.crossing > textItems.length * 0.1) return [items]

    // a real right column has many lines starting at the same x; pieces of long single-column lines don't
    const rightItems = textItems.filter((item) => item.x >= gutter.x)
    const rightLines = new Set(rightItems.map((item) => Math.round(item.y)))
    const columnX = Math.min(...rightItems.map((item) => item.x))
    const alignedLines = new Set(rightItems.filter((item) => item.x - columnX <= COLUMN_ALIGN_TOLERANCE).map((item) => Math.round(item.y)))
    if (alignedLines.size < 3 || alignedLines.size < rightLines.size * 0.5) return [items]

    return [items.filter((item) => item.x < gutter.x), items.filter((item) => item.x >= gutter.x)]
}

// A song sheet often holds several songs, each starting with a heading block like "Chant 1 : Title".
// In a narrow column the heading can wrap: a second line starting in lower case is the rest of the title.
function splitSongs(text: string, fallbackName: string): PdfSong[] {
    const blocks = text.split("\n\n")
    const songs: PdfSong[] = []
    const preamble: string[] = []

    for (const block of blocks) {
        const lines = block.split("\n")
        const headingText = lines.length === 1 ? lines[0] : lines.length === 2 && /^\p{Ll}/u.test(lines[1]) ? lines.join(" ") : ""
        const heading = headingText.match(SONG_HEADING)
        if (heading && !SECTION_LABEL.test(heading[1])) {
            songs.push({ name: heading[2].trim(), text: "" })
            continue
        }

        const current = songs[songs.length - 1]
        if (current) current.text += (current.text ? "\n\n" : "") + block
        else preamble.push(block)
    }

    // text above the first heading is usually a sheet title ("Paroles des chants du culte..."): drop it,
    // unless it looks like real lyrics (several blocks or lines), which then become their own song
    const preambleIsLyrics = preamble.length > 1 || preamble.some((block) => block.split("\n").length > 2)
    if (!songs.length || preambleIsLyrics) songs.unshift({ name: fallbackName, text: preamble.join("\n\n") })

    return songs.filter((song) => song.text.trim())
}

function percentile(values: number[], ratio: number): number {
    if (!values.length) return 0
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor((sorted.length - 1) * ratio)]
}
