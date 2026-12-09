// Shared checks for original and revised files. No document is uploaded.
export const ENGINE_VERSION = "static-1";
export const MIB = 1024 * 1024;
export const LIMITS = Object.freeze({
    fileBytes: 100 * MIB,
    pdfPages: 100,
    docxBytes: 20 * MIB,
    docxEntries: 300,
    docxEntryBytes: 25 * MIB,
    docxExpandedBytes: 80 * MIB,
    textCharacters: 150000,
    findings: 50
});

// null means the teacher has not supplied this requirement. It is not a PASS.
export function normalizeRequirements(input = {}) {
    const max = Number(input.maxFileBytes);
    if (!Number.isFinite(max) || max < 1) {
        throw new Error("Please enter a positive maximum file size.");
    }
    const allowed = input.allowedTypes == null ? null : input.allowedTypes;
    if (allowed !== null && (!Array.isArray(allowed) || !allowed.length ||
        allowed.some(type => !["pdf", "docx"].includes(type)))) {
        throw new Error("Teacher file types must be PDF, DOCX, or both.");
    }
    const pages = input.maxPages == null ? null : Number(input.maxPages);
    if (pages !== null && (!Number.isInteger(pages) || pages < 1)) {
        throw new Error("The teacher page limit must be a positive whole number.");
    }
    const optional = value => value == null ? null : JSON.parse(JSON.stringify(value));
    const requirements = {
        allowedTypes: allowed === null ? null : [...new Set(allowed)].sort(),
        maxFileBytes: Math.floor(max),
        maxPages: pages,
        filenamePattern: optional(input.filenamePattern),
        requiredSections: optional(input.requiredSections),
        formatRules: optional(input.formatRules)
    };
    if (JSON.stringify(requirements).length > 12000) {
        throw new Error("The requirements are too large to save safely.");
    }
    return requirements;
}

// Use the same binary unit as the size checks; never calculate from display text.
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
    // Small demo files should not appear to have a size of 0.00 MiB.
    if (bytes < 1024) return bytes.toLocaleString() + " B";
    if (bytes < MIB) return (bytes / 1024).toFixed(2) + " KiB";
    return (bytes / MIB).toFixed(2) + " MiB";
}

// A completed check carries a stable identity and its original numeric evidence.
function addCheck(report, ruleId, label, status, detail, evidence = {}) {
    report.checks.push({
        id: ruleId, ruleId, fingerprint: ruleId, domain: "validation",
        label, status, severity: status === "fail" ? "high" : "medium",
        detail, evidence, location: { kind: "document" }
    });
    report.coverage[ruleId] = "complete";
}

// Known validation failures get a reason code; unexpected parser errors are sanitised.
function problem(reason, message) {
    return Object.assign(new Error(message), { reason });
}

// Retained from the original checker: a file name alone cannot identify a file.
export async function verifyFileSignature(file, extension) {
    const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (extension === "pdf") {
        return [37, 80, 68, 70, 45].every((byte, index) => bytes[index] === byte);
    }
    return extension === "docx" && bytes[0] === 80 && bytes[1] === 75 &&
        bytes[2] === 3 && bytes[3] === 4;
}

// Count real expanded bytes before Mammoth reads a Word archive.
export async function verifyDocxStructure(file) {
    if (file.size > LIMITS.docxBytes) {
        throw problem("docx_size", "DOCX files are limited to 20 MiB for safe processing.");
    }
    if (!globalThis.JSZip) throw problem("library", "JSZip did not load. Check your internet connection and refresh.");
    const data = await file.arrayBuffer();
    const zip = await globalThis.JSZip.loadAsync(data);
    const entries = Object.values(zip.files);
    if (entries.length > LIMITS.docxEntries) {
        throw problem("archive_entries", "This DOCX contains more than 300 archive entries.");
    }
    if (["[Content_Types].xml", "_rels/.rels", "word/document.xml"].some(name => !zip.file(name))) {
        throw problem("archive_structure", "The Word document is missing required DOCX structure.");
    }
    let totalBytes = 0;
    for (const entry of entries) {
        if (entry.dir) continue;
        let entryBytes = 0;
        await new Promise((resolve, reject) => {
            const stream = entry.internalStream("uint8array");
            stream.on("data", function(chunk) {
                entryBytes += chunk.length;
                totalBytes += chunk.length;
                if (entryBytes > LIMITS.docxEntryBytes || totalBytes > LIMITS.docxExpandedBytes) {
                    this.pause();
                    reject(problem("archive_expansion", "This DOCX expands beyond the 25 MiB per-entry or 80 MiB total safety limit."));
                }
            });
            stream.on("error", reject);
            stream.on("end", resolve);
            stream.resume();
        });
    }
    // Reuse the already-opened archive instead of decompressing it for image counting again.
    return { data, zip };
}

// The existing matrix calculation estimates the largest image, not handwriting.
export function getImageFootprint(page, operations, pdfjsLib) {
    let matrix = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let largestArea = 0;
    for (let index = 0; index < operations.fnArray.length; index++) {
        const op = operations.fnArray[index];
        if (op === pdfjsLib.OPS.save) stack.push([...matrix]);
        else if (op === pdfjsLib.OPS.restore) matrix = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (op === pdfjsLib.OPS.transform) matrix = pdfjsLib.Util.transform(matrix, operations.argsArray[index]);
        else if (op === pdfjsLib.OPS.paintImageXObject || op === pdfjsLib.OPS.paintInlineImageXObject) {
            largestArea = Math.max(largestArea, Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
        }
    }
    const [x0, y0, x1, y1] = page.view;
    return Math.min(100, Math.round(largestArea / ((x1 - x0) * (y1 - y0)) * 100));
}

let pdfLibrary;
async function loadPDFLibrary() {
    // Load PDF.js only for PDF uploads. Results and DOCX do not need its worker.
    if (!pdfLibrary) {
        pdfLibrary = import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.4.299/pdf.min.mjs")
            .then(library => {
                library.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.4.299/pdf.worker.min.mjs";
                return library;
            }).catch(() => {
                pdfLibrary = null;
                throw problem("library", "The PDF reader did not load. Check your internet connection and refresh the page.");
            });
    }
    return pdfLibrary;
}

// Extract one page at a time, record uncertainty and release parser resources.
async function readPDF(file, report, onProgress) {
    const library = await loadPDFLibrary();
    const task = library.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
    const segments = [];
    try {
        const pdf = await task.promise;
        report.analysis.pageCount = pdf.numPages;
        if (pdf.numPages > LIMITS.pdfPages) {
            throw problem("pdf_pages", "This PDF exceeds SubmitSafe's 100-page processing limit.");
        }
        let remaining = LIMITS.textCharacters;
        for (let number = 1; number <= pdf.numPages; number++) {
            onProgress("Reading PDF page " + number + " of " + pdf.numPages + "...");
            const page = await pdf.getPage(number);
            try {
                const content = await page.getTextContent();
                // hasEOL preserves extracted line boundaries; these are not Word-style page lines.
                let text = "";
                let hasLines = false;
                for (const item of content.items) {
                    if (typeof item.str !== "string") continue;
                    text += item.str + (item.hasEOL ? "\n" : " ");
                    if (item.hasEOL) hasLines = true;
                }
                let hasImages = false, imagePercent = 0, imageAssessmentComplete = true;
                try {
                    const operations = await page.getOperatorList();
                    hasImages = operations.fnArray.some(op => [library.OPS.paintImageXObject,
                        library.OPS.paintInlineImageXObject, library.OPS.paintImageXObjectRepeat].includes(op));
                    imagePercent = getImageFootprint(page, operations, library);
                } catch {
                    imageAssessmentComplete = false;
                }
                const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
                const needsReview = !text.trim() || !imageAssessmentComplete || (imagePercent >= 80 && words < 50);
                const complete = text.length <= remaining;
                const kept = text.slice(0, remaining);
                remaining -= kept.length;
                segments.push({ id: "pdf-" + number, kind: "pdf", page: number, text: kept, hasLines, uncertain: needsReview });
                report.analysis.pages.push({ page: number, characters: text.trim().length, words,
                    hasImages, imagePercent, needsReview, complete, imageAssessmentComplete });
                if (!complete || !imageAssessmentComplete) report.analysis.status = "partial";
                if (!complete || (remaining === 0 && number < pdf.numPages)) {
                    report.analysis.status = "partial";
                    report.analysis.reason = "This file has more text than we can check at once (150,000 characters). The remaining text was not checked.";
                    break;
                }
            } finally { page.cleanup(); }
        }
    } finally { await task.destroy().catch(() => {}); }
    return segments;
}

// Validate the archive before reading raw text; no uploaded HTML is rendered.
async function readDOCX(file, report) {
    const { data, zip } = await verifyDocxStructure(file);
    if (!globalThis.mammoth) throw problem("library", "The Word file reader did not load. Check your internet connection and refresh the page.");
    const output = await globalThis.mammoth.extractRawText({ arrayBuffer: data });
    const text = output.value || "";
    report.analysis.imageCount = Object.values(zip.files).filter(entry => !entry.dir &&
        entry.name.startsWith("word/media/") && /\.(png|jpe?g|gif|bmp|webp|tiff?|svg|emf|wmf)$/i.test(entry.name)).length;
    if (text.length > LIMITS.textCharacters) {
        report.analysis.status = "partial";
        report.analysis.reason = "This file has more text than we can check at once (150,000 characters). The remaining text was not checked.";
    }
    const kept = text.slice(0, LIMITS.textCharacters);
    // These are extracted paragraphs, not invented DOCX pages or visual line numbers.
    return kept.split(/\n\s*\n/u).filter(paragraph => paragraph.trim()).map((paragraph, index) => ({
        id: "docx-" + (index + 1), kind: "docx", paragraph: index + 1,
        text: paragraph, hasLines: false, uncertain: false
    }));
}

// Future teacher validators can add findings without changing Results or comparison.
export function appendTeacherFindings(report, findings, coverage = {}) {
    if (!Array.isArray(findings)) throw new Error("Teacher findings must be an array.");
    const accepted = findings.filter(item => item && typeof item.ruleId === "string" &&
        item.ruleId.startsWith("teacher.") && ["pass", "fail", "review"].includes(item.status) &&
        typeof item.label === "string" && typeof item.detail === "string");
    report.teacher.findings = accepted.slice(0, LIMITS.findings).map(item => ({
        ...item, domain: "teacher", id: item.id || item.ruleId,
        fingerprint: item.fingerprint || item.ruleId,
        location: item.location || { kind: "document" }
    }));
    report.teacher.coverage = { ...coverage };
    report.teacher.status = accepted.length || Object.keys(coverage).length ? "provided" : "not-configured";
    if (accepted.length > LIMITS.findings) {
        Object.keys(report.teacher.coverage).forEach(rule => { report.teacher.coverage[rule] = "partial"; });
    }
    // Formatting is never silently evaluated on uncertain text/image documents.
    for (const finding of report.teacher.findings) {
        if (finding.requiresDigitalText && !report.analysis.formatEligible) {
            finding.status = "review";
            finding.detail = "This formatting rule has not been checked because the file includes images or text we could not reliably assess. Please check it in your original document.";
            report.teacher.coverage[finding.ruleId] = "not-assessed";
        }
    }
}

// Even a rejected selected file gets an honest report and actionable failure reason.
export async function analyzeDocument(file, suppliedRequirements, onProgress = () => {}) {
    const requirements = normalizeRequirements(suppliedRequirements);
    const extension = (file.name.split(".").pop() || "").toLowerCase();
    const report = {
        schemaVersion: 2, engineVersion: ENGINE_VERSION,
        createdAt: new Date().toISOString(),
        file: { name: String(file.name).slice(0, 300), size: file.size, extension },
        requirements, checks: [],
        coverage: { "file.type": "not-assessed", "file.size": "not-assessed",
            "document.processing": "not-assessed", "document.readability": "not-assessed" },
        analysis: { status: "complete", classification: "uncertain", formatEligible: false,
            pages: [], pageCount: null, imageCount: 0, textCharacters: 0, reason: "" },
        inspection: { status: "not-run", findings: [], coverage: {} },
        teacher: { status: "not-configured", findings: [], coverage: {} }
    };
    let segments = [];
    const supported = ["pdf", "docx"].includes(extension);
    const allowed = requirements.allowedTypes || ["pdf", "docx"];
    addCheck(report, "file.type", "File Type", supported && allowed.includes(extension) ? "pass" : "fail",
        supported && allowed.includes(extension) ? extension.toUpperCase() + " is an allowed file type." :
            "This assessment accepts " + allowed.join(" or ").toUpperCase() + ". Please upload one of those file types.",
        { actual: extension, allowedTypes: allowed, supportedTypes: ["pdf", "docx"] });
    const excess = Math.max(0, file.size - requirements.maxFileBytes);
    addCheck(report, "file.size", "File Size", excess ? "fail" : "pass",
        "Uploaded: " + formatBytes(file.size) + ". Entered maximum: " + formatBytes(requirements.maxFileBytes) + ".",
        { actualBytes: file.size, maxBytes: requirements.maxFileBytes, excessBytes: excess,
            reductionPercent: file.size ? excess / file.size * 100 : 0 });
    try {
        if (!supported) throw problem("type", "Only PDF and DOCX documents can be processed.");
        if (!file.size) throw problem("empty", "The uploaded file is empty.");
        if (file.size > LIMITS.fileBytes) throw problem("file_limit", "This file exceeds the 100 MiB application safety limit.");
        if (!await verifyFileSignature(file, extension)) {
            throw problem("signature", "The file's starting bytes do not match its extension. Renaming a file does not convert it.");
        }
        onProgress("Reading your document...");
        segments = extension === "pdf" ? await readPDF(file, report, onProgress) : await readDOCX(file, report);
        const textLength = segments.reduce((total, segment) => total + segment.text.trim().length, 0);
        report.analysis.textCharacters = textLength;
        report.analysis.paragraphCount = extension === "docx" ? segments.length : null;
        const questionablePages = report.analysis.pages.filter(page => page.needsReview).map(page => page.page);
        const uncertain = !textLength || questionablePages.length > 0;
        if (uncertain) report.analysis.status = "partial";
        const withImages = extension === "pdf" ? report.analysis.pages.some(page => page.hasImages) : report.analysis.imageCount > 0;
        report.analysis.classification = !textLength ? "no-readable-text" : uncertain ? "uncertain" : withImages ? "text-with-images" : "text-based";
        report.analysis.formatEligible = report.analysis.status === "complete" && report.analysis.classification === "text-based";
        addCheck(report, "document.processing", extension === "pdf" ? "PDF Processing" : "DOCX Processing",
            report.analysis.reason ? "review" : "pass",
            report.analysis.reason || (extension === "pdf" ? "Opened " + report.analysis.pageCount + " PDF page(s)." :
                "Opened the Word document and extracted " + segments.length + " paragraph(s)."),
            { format: extension, pageCount: report.analysis.pageCount, reason: report.analysis.reason ? "text_limit" : "processed" });
        addCheck(report, "document.readability", extension === "pdf" ? "Page Readability" : "Text Readability",
            uncertain || report.analysis.status === "partial" ? "review" : "pass",
            !textLength ? "No readable text was found. Please open the file and check it yourself. SubmitSafe cannot read writing stored only inside an image." :
                questionablePages.length ? "Please open page(s) " + questionablePages.join(", ") +
                    " and check them yourself. There was very little readable text, or we could not finish checking the page. A picture or diagram on its own is not a mistake." :
                    report.analysis.status === "partial" ? "We could only check part of the text. Please read through the remaining content yourself." :
                        "Readable text was found. Writing inside pictures or handwritten sections has not been checked.",
            { pages: questionablePages, classification: report.analysis.classification,
                characters: textLength, partial: report.analysis.status !== "complete" });
        if (requirements.maxPages !== null) {
            const finding = { ruleId: "teacher.pages", label: "Teacher Page Limit", requiresDigitalText: false,
                status: extension !== "pdf" ? "review" : report.analysis.pageCount > requirements.maxPages ? "fail" : "pass",
                detail: extension !== "pdf" ? "A Word page count depends on the document layout. Please open the file in Word and check its page count." :
                    "PDF pages: " + report.analysis.pageCount + ". Supplied maximum: " + requirements.maxPages + ".",
                evidence: { actualPages: report.analysis.pageCount, maxPages: requirements.maxPages } };
            appendTeacherFindings(report, [finding], { "teacher.pages": extension === "pdf" ? "complete" : "not-assessed" });
        }
    } catch (error) {
        report.analysis.status = "failed";
        report.analysis.formatEligible = false;
        report.analysis.reason = error.reason ? error.message : "The document is corrupt, protected, or could not be read. Try exporting a fresh copy.";
        addCheck(report, "document.processing", "Document Processing", "fail", report.analysis.reason,
            { reason: error.reason || "unreadable", format: extension });
        segments = [];
    }
    return { report, segments };
}
