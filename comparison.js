import { ENGINE_VERSION, normalizeRequirements } from "./document-checker.js";

export const STORAGE_KEY = "submitsafe:assessment:v2";
const STORAGE_LIMIT = 256 * 1024;
const VALID_STATUSES = ["pass", "fail", "review"];

// The display label may change; ruleId and fingerprint identify the actual check.
export function reportFindings(report) {
    return [...(report?.checks || []), ...(report?.inspection?.findings || []), ...(report?.teacher?.findings || [])]
        .filter(item => item && typeof item.ruleId === "string" && typeof item.fingerprint === "string" &&
            VALID_STATUSES.includes(item.status) && item.status !== "pass");
}

export function ruleCoverage(report, finding) {
    if (finding.domain === "content") return report?.inspection?.coverage?.[finding.ruleId] || "not-assessed";
    if (finding.domain === "teacher") return report?.teacher?.coverage?.[finding.ruleId] || "not-assessed";
    return report?.coverage?.[finding.ruleId] || "not-assessed";
}

// Saved browser state is not automatically trusted just because it is local.
function validFinding(item) {
    return item && typeof item === "object" && typeof item.ruleId === "string" && item.ruleId.length <= 120 &&
        typeof item.fingerprint === "string" && item.fingerprint.length <= 500 &&
        typeof item.label === "string" && item.label.length <= 180 &&
        typeof item.detail === "string" && item.detail.length <= 2500 && VALID_STATUSES.includes(item.status);
}

// Reject legacy, malformed and unexpectedly large report structures before rendering.
function validReport(report) {
    if (!report || report.schemaVersion !== 2 || typeof report.engineVersion !== "string" ||
        !report.file || typeof report.file.name !== "string" || report.file.name.length > 300 ||
        !Number.isFinite(report.file.size) || report.file.size < 0 || !report.analysis ||
        !["complete", "partial", "failed"].includes(report.analysis.status) ||
        !Array.isArray(report.checks) || report.checks.length > 50 || !report.checks.every(validFinding) ||
        !report.inspection || !Array.isArray(report.inspection.findings) || report.inspection.findings.length > 50 ||
        !report.inspection.findings.every(validFinding) || !report.teacher ||
        !Array.isArray(report.teacher.findings) || report.teacher.findings.length > 50 ||
        !report.teacher.findings.every(validFinding)) return false;
    try { normalizeRequirements(report.requirements); } catch { return false; }
    return true;
}

// Storage access itself can be blocked, so it belongs inside the error handler.
export function loadAssessment(storage) {
    try {
        const activeStorage = storage || globalThis.sessionStorage;
        const raw = activeStorage.getItem(STORAGE_KEY);
        if (!raw) return { state: null, message: "Check an original assignment to begin." };
        if (raw.length > STORAGE_LIMIT) throw new Error("Saved assessment is too large.");
        const state = JSON.parse(raw);
        if (state.version !== 2 || !validReport(state.baseline) || !validReport(state.current) ||
            typeof state.isRevision !== "boolean") throw new Error("Saved assessment has an unsupported format.");
        return { state, message: "" };
    } catch {
        return { state: null, message: "The saved assessment is unavailable or invalid. Run a new assessment." };
    }
}

// One setItem is atomic: a failed write cannot overwrite just half a comparison.
export function saveAssessment(report, { revision = false, storage } = {}) {
    if (!validReport(report)) throw new Error("The assessment could not be saved because its report is invalid.");
    let baseline = report;
    if (revision) {
        const previous = loadAssessment(storage).state;
        if (!previous) throw new Error("The original report is missing. Start a new assessment first.");
        baseline = previous.baseline;
        if (baseline.engineVersion !== report.engineVersion ||
            JSON.stringify(normalizeRequirements(baseline.requirements)) !== JSON.stringify(normalizeRequirements(report.requirements))) {
            throw new Error("The rules changed. Start a new assessment so both files use the same rules.");
        }
    }
    const state = { version: 2, baseline, current: report, isRevision: revision };
    const json = JSON.stringify(state);
    if (new TextEncoder().encode(json).length > STORAGE_LIMIT) throw new Error("The report is too large to save. The original comparison has been kept.");
    try { (storage || globalThis.sessionStorage).setItem(STORAGE_KEY, json); }
    catch { throw new Error("Browser storage is blocked or full. Results were not saved; your previous original has been kept. Allow session storage and try again."); }
    return state;
}

// The first original is the rule source for every subsequent revision.
export function revisionRequirements(state) {
    if (!state || state.baseline.engineVersion !== ENGINE_VERSION) {
        throw new Error("The original is missing or uses an older checker. Start a new assessment.");
    }
    // Read from the saved snapshot, never from an editable DOM field in revision mode.
    return normalizeRequirements(state.baseline.requirements);
}

// Locations may move between versions; identity is based on the rule and its anchor.
function matchKey(finding) {
    return finding.ruleId + "|" + finding.fingerprint;
}

// Absence means nothing unless that particular rule completed its assessment.
function readableEnough(report, finding) {
    return ruleCoverage(report, finding) === "complete";
}

// Compare occurrences conservatively and keep uncertainty separate from resolution.
export function compareReports(original, revised) {
    const result = { resolved: [], remaining: [], added: [], manual: [], compatible: true };
    if (original.engineVersion !== revised.engineVersion ||
        JSON.stringify(normalizeRequirements(original.requirements)) !== JSON.stringify(normalizeRequirements(revised.requirements))) {
        result.compatible = false;
        result.manual = reportFindings(original).map(finding => ({ finding, source: "original",
            note: "The checking rules changed between these files. Start a new assessment to compare them fairly." }));
        return result;
    }
    const old = reportFindings(original);
    const current = reportFindings(revised);
    const used = new Set();
    const changedFormat = original.file.extension !== revised.file.extension;
    const formatSpecific = finding => ["document.readability", "document.processing", "teacher.pages"].includes(finding.ruleId);
    for (const finding of old) {
        if (changedFormat && formatSpecific(finding)) {
            result.manual.push({ finding, source: "original",
                note: "Your revised file uses a different format. Please check this original file issue yourself." });
            continue;
        }
        // Identical occurrences are matched one at a time, so reducing three TODOs
        // to two does not incorrectly mark all three as resolved.
        const match = current.findIndex((candidate, index) => !used.has(index) && matchKey(candidate) === matchKey(finding));
        if (match !== -1) {
            used.add(match);
            result.remaining.push({ original: finding, finding: current[match], source: "revised",
                note: "This was in your original and is still in the revised copy." });
        } else {
            if (readableEnough(revised, finding)) {
                result.resolved.push({ finding, source: "original",
                    note: "We checked this again and did not find it in your revised copy." });
            } else {
                result.manual.push({ finding, source: "original",
                    note: "We could not fully check this part of the revised file, so we do not know whether it has been fixed." });
            }
        }
    }
    current.forEach((finding, index) => {
        if (used.has(index)) return;
        if (changedFormat && formatSpecific(finding)) {
            result.manual.push({ finding, source: "revised",
                note: "We found this in your revised file, but its format differs from the original. Please check it yourself." });
        } else if (readableEnough(original, finding)) result.added.push({ finding, source: "revised",
            note: "This was not found in your original, but it is in the revised copy." });
        else result.manual.push({ finding, source: "revised",
            note: "We found this now, but could not fully check the original. It may have been there before." });
    });
    // Each occurrence belongs to one group. REVIEW stays on the finding itself;
    // it does not make a second copy in the "could not compare" group.
    return result;
}
