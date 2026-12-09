import { LIMITS } from "./document-checker.js";

export const CONTENT_RULES = Object.freeze([
    "content.placeholder", "content.repeated-sentence", "content.repeated-paragraph",
    "content.number-conflict", "content.terminology", "content.empty-section", "content.duplicate-word"
]);

const HEADINGS = /^(?:#{1,6}\s*)?(?:\d+(?:\.\d+)*[.)]?\s+)?(aims?|objectives?|introduction|method(?:ology)?|procedure|results|discussion|conclusion|references)\s*:?\s*$/i;

// Keep the wording together so the inspector, advice and comparison explain a
// finding in the same way. These descriptions also work for already saved reports.
const REVIEW_COPY = {
    "content.placeholder": {
        label: "Unfinished note or placeholder",
        detail: "This looks like a note left while writing the assignment, rather than the finished content.",
        suggestion: "Add the missing content and remove the note. If you used it as an example on purpose, you can leave it."
    },
    "content.duplicate-word": {
        label: "A word appears twice in a row",
        detail: "The highlighted word has been written twice next to itself. This may just be a typing mistake.",
        suggestion: "Read the sentence once and delete the extra word if you did not mean to repeat it."
    },
    "content.repeated-sentence": {
        label: "Repeated sentence",
        detail: "This sentence also appears earlier in your assignment.",
        suggestion: "Check whether you need both copies. If you pasted it twice by mistake, remove one copy.",
        relatedLabel: "Show earlier copy"
    },
    "content.repeated-paragraph": {
        label: "Repeated paragraph or text block",
        detail: "This passage also appears earlier in your assignment. Spaces and capital letters may be slightly different.",
        suggestion: "Keep both copies if the repetition is useful. Otherwise, remove or rewrite the repeated part.",
        relatedLabel: "Show earlier copy"
    },
    "content.number-conflict": {
        label: "Two different numbers for the same total",
        detail: "Two lines in this section give different numbers for the same total. They might describe different groups, so check both lines.",
        suggestion: "Check your notes and correct the number if it is a mistake. If both numbers are right, say which group or condition each one describes.",
        relatedLabel: "Show the other number"
    },
    "content.terminology": {
        label: "Mixed spelling or capitalisation",
        detail: "You have used two spellings or capitalisations of the same term in this assignment.",
        suggestion: "Choose one form and use it throughout your own writing. Keep quotations and names in their original form.",
        relatedLabel: "Show the other spelling"
    },
    "content.empty-section": {
        label: "This section may be empty",
        detail: "We found this heading, but no readable text below it before the next heading or the end of the file.",
        suggestion: "Open this section and check whether you still need to add anything. If it contains only an image, check that image yourself."
    }
};

// Unknown future teacher findings keep the explanation provided by their validator.
// Numeric evidence is optional: older reports still get an understandable fallback.
export function reviewWording(finding) {
    const copy = Object.hasOwn(REVIEW_COPY, finding.ruleId) ? REVIEW_COPY[finding.ruleId] : null;
    if (!copy) return { label: finding.label, detail: finding.detail, suggestion: finding.suggestion };
    const wording = { ...copy };
    const evidence = finding.evidence;
    if (finding.ruleId === "content.number-conflict" && Number.isFinite(evidence?.firstValue) &&
        Number.isFinite(evidence?.secondValue) && typeof evidence.metric === "string") {
        wording.detail = "This section gives " + evidence.firstValue + " and " + evidence.secondValue +
            " for " + evidence.metric.slice(0, 80).toLowerCase() + ". They might describe different groups, so check both lines.";
    }
    return wording;
}
// Normalise matching keys only. Quotes and highlight offsets keep the original text.
const normal = text => text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
const wordCount = text => text.trim() ? text.trim().split(/\s+/u).length : 0;

// A compact deterministic fingerprint is an identifier, not an authorship detector.
// Including length and two hashes reduces accidental matching of unrelated passages.
function fingerprint(value) {
    let first = 2166136261, second = 5381;
    for (let index = 0; index < value.length; index++) {
        first = Math.imul(first ^ value.charCodeAt(index), 16777619);
        second = Math.imul(second, 33) ^ value.charCodeAt(index);
    }
    return value.length + ":" + (first >>> 0).toString(16) + ":" + (second >>> 0).toString(16);
}

// Preserve offsets so a match can be traced back to the same extracted passage.
function linesOf(segment) {
    let offset = 0;
    return segment.text.split("\n").map(text => {
        const line = { segment, text, start: offset, end: offset + text.length };
        offset += text.length + 1;
        return line;
    });
}

// Display only genuine recorded locations; absent page or line values stay absent.
export function locationLabel(location = {}) {
    const parts = [];
    if (Number.isInteger(location.page) && location.page > 0) parts.push("PDF page " + location.page);
    if (Number.isInteger(location.paragraph) && location.paragraph > 0) parts.push("DOCX paragraph " + location.paragraph);
    if (Number.isInteger(location.extractedLine) && location.extractedLine > 0) parts.push("approx. extracted line " + location.extractedLine);
    if (typeof location.section === "string" && location.section && location.section !== "Document") parts.push("Section: " + location.section.slice(0, 100));
    return parts.join(" / ") || "Whole document";
}

// PDF lines are approximate extraction lines. DOCX locations are extracted paragraphs.
function locate(segment, offset, section) {
    const location = { kind: segment.kind, section: section || "Document" };
    if (segment.kind === "pdf") {
        location.page = segment.page;
        if (segment.hasLines) location.extractedLine = segment.text.slice(0, offset).split("\n").length;
    } else location.paragraph = segment.paragraph;
    return location;
}

function excerpt(segment, start, end, section) {
    // Store only a bounded window. Offsets always refer to this exact original text.
    const selectedEnd = Math.min(end, start + 300);
    const left = Math.max(0, start - 180);
    const right = Math.min(segment.text.length, selectedEnd + 180);
    return {
        text: segment.text.slice(left, right),
        highlightStart: start - left,
        highlightEnd: selectedEnd - left,
        location: locate(segment, start, section),
        clipped: end > selectedEnd || left > 0 || right < segment.text.length
    };
}

// Repeated page-edge text is usually a header/footer, not duplicated assignment prose.
function ignoredPDFLines(segments) {
    const seen = new Map();
    for (const segment of segments.filter(item => item.kind === "pdf" && item.hasLines)) {
        const lines = linesOf(segment).filter(line => line.text.trim());
        for (const line of [lines[0], lines.at(-1)].filter(Boolean)) {
            const key = normal(line.text);
            if (key.length > 180) continue;
            if (!seen.has(key)) seen.set(key, new Set());
            seen.get(key).add(segment.page);
        }
    }
    const repeated = new Set([...seen].filter(([, pages]) => pages.size >= 2).map(([key]) => key));
    return line => line.segment.kind === "pdf" &&
        (repeated.has(normal(line.text)) || /^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line.text.trim()));
}

// Seven narrow pattern checks produce REVIEW evidence, never automatic corrections.
export function inspectContent(segments, report) {
    const complete = report.analysis.status === "complete";
    const coverage = Object.fromEntries(CONTENT_RULES.map(rule => [rule,
        report.analysis.status === "failed" || !segments.some(segment => segment.text.trim()) ? "not-assessed" : complete ? "complete" : "partial"]));
    const findings = [];
    const used = new Set();
    let truncated = false;
    const ignore = ignoredPDFLines(segments);
    const lines = segments.flatMap(linesOf);
    const sectionAt = new Map();
    let section = "Document";
    for (const line of lines) {
        const heading = line.text.trim().match(HEADINGS);
        if (heading) section = heading[1];
        sectionAt.set(line, section);
    }
    function sectionFor(segment, offset) {
        const candidates = lines.filter(line => line.segment === segment && line.start <= offset);
        return candidates.length ? sectionAt.get(candidates.at(-1)) : "Document";
    }
    function isIgnored(segment, start, end) {
        return lines.some(line => line.segment === segment && start >= line.start && end <= line.end && ignore(line));
    }
    function add(ruleId, severity, segment, start, end, anchor, related = null, evidence = {}) {
        if (ruleId.startsWith("content.repeated-") && isIgnored(segment, start, end)) return;
        const unique = ruleId + "|" + segment.id + "|" + start;
        if (used.has(unique)) return;
        used.add(unique);
        if (findings.length >= LIMITS.findings) { truncated = true; return; }
        const foundSection = sectionFor(segment, start);
        const preview = excerpt(segment, start, end, foundSection);
        const finding = {
            id: "finding-" + (findings.length + 1), ruleId, fingerprint: fingerprint(anchor),
            domain: "content", status: "review", severity, evidence, ...reviewWording({ ruleId, evidence }),
            quote: segment.text.slice(start, Math.min(end, start + 300)),
            location: preview.location, preview
        };
        if (related) {
            finding.relatedPreview = excerpt(related.segment, related.start, related.end,
                sectionFor(related.segment, related.start));
        }
        findings.push(finding);
    }

    for (const segment of segments) {
        const placeholders = /\b(?:TODO|TBD)\b(?:\s*:\s*[^\n.!?]{0,120})?|\b(?:insert|add|paste)\s+(?:your\s+)?(?:screenshot|image|diagram|table|code|answer|text|content|references?|conclusion)\s+here\b|\[(?:your\s+)?(?:name|answer|text|content|title)\s+here\]/giu;
        for (const match of segment.text.matchAll(placeholders)) {
            add("content.placeholder", "high", segment, match.index, match.index + match[0].length,
                /^(TODO|TBD)\b/i.test(match[0]) ? match[0].match(/^(TODO|TBD)/i)[0].toLowerCase() : normal(match[0]));
        }
        for (const match of segment.text.matchAll(/\b(the|and|of|to|in|for|a)\s+\1\b/giu)) {
            add("content.duplicate-word", "low", segment, match.index, match.index + match[0].length, normal(match[0]));
        }
    }

    const sentenceMap = new Map(), paragraphMap = new Map();
    for (const segment of segments) {
        // DOCX paragraphs come from Mammoth. PDF blocks are extracted text blocks,
        // not claims about the author's visual paragraph layout.
        const blockPattern = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/gu;
        for (const match of segment.text.matchAll(blockPattern)) {
            if (wordCount(match[0]) < 20) continue;
            const key = normal(match[0]);
            if (paragraphMap.has(key)) {
                add("content.repeated-paragraph", "medium", segment,
                    match.index, match.index + match[0].length, key, paragraphMap.get(key));
            } else paragraphMap.set(key, { segment, start: match.index, end: match.index + match[0].length });
        }
        const sentences = typeof Intl.Segmenter === "function"
            ? Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(segment.text), part => ({ text: part.segment, index: part.index }))
            : Array.from(segment.text.matchAll(/[^.!?]+[.!?]+/gu), match => ({ text: match[0], index: match.index }));
        for (const sentence of sentences) {
            // Segmenter includes surrounding newlines. Exclude that whitespace
            // when checking whether a sentence is a repeated header/footer.
            const leading = sentence.text.length - sentence.text.trimStart().length;
            const sentenceStart = sentence.index + leading;
            const sentenceEnd = sentenceStart + sentence.text.trim().length;
            if (wordCount(sentence.text) < 12 || isIgnored(segment, sentenceStart, sentenceEnd)) continue;
            const key = normal(sentence.text);
            if (sentenceMap.has(key)) {
                add("content.repeated-sentence", "medium", segment,
                    sentenceStart, sentenceEnd, key, sentenceMap.get(key));
            } else sentenceMap.set(key, { segment, start: sentenceStart, end: sentenceEnd });
        }
    }

    // Only explicit same-metric statements are compared. Dates, arbitrary facts,
    // percentages and different units are not treated as contradictions.
    const metrics = new Map();
    const numberPattern = /^\s*(sample size|total participants|number of participants|total trials|total observations|total samples)\s*(?::|=|is\b|was\b)\s*(\d+(?:\.\d+)?)\s*(participants?|students?|trials?|observations?|samples?)?\s*[.!]?\s*$/i;
    const numericGroups = new Set();
    for (const line of lines) {
        if (ignore(line)) continue;
        const match = line.text.match(numberPattern);
        if (!match || !Number.isFinite(Number(match[2])) || Number(match[2]) > 1e12) continue;
        const metric = /participants/i.test(match[1]) ? "participants" : normal(match[1]);
        const unit = normal(match[3] || "count").replace(/s$/, "");
        const key = metric + "|" + unit + "|" + normal(sectionAt.get(line));
        if (!metrics.has(key)) { metrics.set(key, { line, value: Number(match[2]) }); continue; }
        const previous = metrics.get(key);
        if (previous.value === Number(match[2]) || numericGroups.has(key)) continue;
        numericGroups.add(key);
        add("content.number-conflict", "high", line.segment, line.start, line.end, key,
            { segment: previous.line.segment, start: previous.line.start, end: previous.line.end },
            { firstValue: previous.value, secondValue: Number(match[2]), metric: match[1] });
    }

    const termGroups = [
        { name: "colour/color", expression: /\b(?:colour|color)\b/giu, variant: value => value.toLowerCase() },
        { name: "analyse/analyze", expression: /\b(?:analyse|analyze)\b/giu, variant: value => value.toLowerCase() },
        { name: "JavaScript/Javascript", expression: /\b(?:JavaScript|Javascript)\b/gu, variant: value => value },
        { name: "GitHub/Github", expression: /\b(?:GitHub|Github)\b/gu, variant: value => value }
    ];
    for (const group of termGroups) {
        let first = null, flagged = false;
        for (const segment of segments) {
            for (const match of segment.text.matchAll(group.expression)) {
                if (isIgnored(segment, match.index, match.index + match[0].length)) continue;
                if (!first) { first = { value: group.variant(match[0]), segment, start: match.index, end: match.index + match[0].length }; continue; }
                if (!flagged && first.value !== group.variant(match[0])) {
                    flagged = true;
                    add("content.terminology", "low", segment,
                        match.index, match.index + match[0].length, group.name, first);
                }
            }
        }
    }

    const nonempty = lines.filter(line => line.text.trim() && !ignore(line));
    nonempty.forEach((line, index) => {
        const heading = line.text.trim().match(HEADINGS);
        if (!heading) return;
        const next = nonempty[index + 1];
        if (!next || HEADINGS.test(next.text.trim())) {
            add("content.empty-section", "medium", line.segment, line.start, line.end, normal(heading[1]));
        }
    });
    if (truncated) Object.keys(coverage).forEach(rule => { if (coverage[rule] !== "not-assessed") coverage[rule] = "partial"; });
    return {
        status: Object.values(coverage).every(value => value === "not-assessed") ? "not-assessed" :
            truncated || !complete ? "partial" : "complete",
        findings, coverage, truncated,
        message: truncated ? "We have shown the first 50 things to check. There may be more, so read through the rest of your assignment too." :
            !complete ? "We could only check part of the text. Please review any pages or content we could not read." :
                "We checked the readable text for unfinished notes, repetition and the other supported patterns."
    };
}
