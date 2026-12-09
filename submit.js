import { analyzeDocument, normalizeRequirements, formatBytes, MIB } from "./document-checker.js";
import { inspectContent } from "./content-inspector.js";
import { loadAssessment, saveAssessment, revisionRequirements } from "./comparison.js";

const button = document.getElementById("checkBtn");
const result = document.getElementById("result");
const assignment = document.getElementById("assignment");
const documentInfo = document.getElementById("documentInfo");
const maxFileSizeInput = document.getElementById("maxFileSize");
const notice = document.getElementById("workflowNotice");
const isRevision = new URLSearchParams(window.location.search).get("mode") === "revision";
let isChecking = false;
let revisionReady = true;

// The future teacher module can supply optional fields to the same requirements
// input. No teacher document is interpreted in this release.
function showWorkflow() {
    if (!isRevision) {
        notice.textContent = "Start with your original assignment. It becomes the fixed original for later revisions. A new original replaces the previous comparison only after its results save successfully.";
        return;
    }
    try {
        const state = loadAssessment().state;
        const requirements = revisionRequirements(state);
        maxFileSizeInput.value = String(requirements.maxFileBytes / MIB);
        maxFileSizeInput.readOnly = true;
        button.textContent = "Check revised assignment";
        notice.textContent = "Comparing with " + state.baseline.file.name + ". The original requirements stay fixed: maximum " +
            formatBytes(requirements.maxFileBytes) + ". The first original is kept across further revisions.";
    } catch (error) {
        revisionReady = false;
        button.disabled = true;
        notice.textContent = error.message + " Use Submit Assessment in the navigation to begin again.";
    }
}
showWorkflow();

button.addEventListener("click", async function() {
    if (isChecking || !revisionReady) return;
    if (!assignment.files.length) {
        result.textContent = "Please upload an assignment first.";
        result.className = "alert theme-warning mt-3";
        assignment.focus();
        return;
    }
    const maximumMiB = Number(maxFileSizeInput.value);
    if (!isRevision && (!Number.isFinite(maximumMiB) || maximumMiB <= 0)) {
        result.textContent = "Please enter a valid maximum file size greater than zero.";
        result.className = "alert theme-danger mt-3";
        maxFileSizeInput.focus();
        return;
    }
    isChecking = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const originalText = button.textContent;
    button.textContent = "Checking...";
    documentInfo.textContent = "";
    result.className = "alert theme-warning mt-3";
    try {
        // Read the saved snapshot even if the read-only input was altered in developer tools.
        const requirements = isRevision ? revisionRequirements(loadAssessment().state) :
            normalizeRequirements({ maxFileBytes: maximumMiB * MIB });
        const assessment = await analyzeDocument(assignment.files[0], requirements, message => { result.textContent = message; });
        result.textContent = "Checking supported content patterns...";
        assessment.report.inspection = inspectContent(assessment.segments, assessment.report);
        // Full text and file bytes never enter sessionStorage.
        assessment.segments.length = 0;
        saveAssessment(assessment.report, { revision: isRevision });
        window.location.assign("results.html");
    } catch (error) {
        result.textContent = error.message || "This assessment could not be completed. Please try again.";
        result.className = "alert theme-danger mt-3";
        documentInfo.textContent = "Your previous saved original has not been replaced unless the new report was saved successfully.";
    } finally {
        isChecking = false;
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.textContent = originalText;
    }
});
