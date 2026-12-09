import { formatBytes } from "./document-checker.js";
import { reportFindings } from "./comparison.js";
import { locationLabel, reviewWording } from "./content-inspector.js";

// Advice comes from recorded evidence. This function never edits the student's file.
export function createRecommendations(report) {
    const recommendations = [];
    for (const finding of reportFindings(report)) {
        const wording = reviewWording(finding);
        let action = wording.suggestion || "Open your document, check this part, and make any changes it needs. Then upload the revised copy.";
        let explanation = wording.detail;
        if (finding.ruleId === "file.type") {
            const allowed = finding.evidence?.allowedTypes || ["pdf", "docx"];
            action = "Export the source document as " + allowed.join(" or ").toUpperCase() +
                ". Changing a filename extension does not convert a file.";
        } else if (finding.ruleId === "file.size") {
            const evidence = finding.evidence;
            if (Number.isFinite(evidence?.excessBytes) && Number.isFinite(evidence?.reductionPercent)) {
                explanation = "Your file is " + evidence.excessBytes.toLocaleString() +
                    " bytes (about " + formatBytes(evidence.excessBytes) + ") over the limit. You need to reduce its current size by at least " +
                    evidence.reductionPercent.toFixed(2) + "%.";
                action = "Try reducing image quality or exporting a compressed copy. Keep the original, and check that the new copy is no larger than " +
                    formatBytes(evidence.maxBytes) + ". SubmitSafe has not compressed or changed it.";
            }
        } else if (finding.ruleId === "document.processing") {
            action = finding.evidence?.reason === "library" ? "Check the internet connection, reload the page, then select the file again." :
                "Try opening the file in Word or your usual PDF reader. Save or export a fresh copy, then upload it again within the displayed limits.";
        } else if (finding.ruleId === "document.readability") {
            action = "Open the pages listed in the report and check that the writing is readable. If it is a photo or scan, export a copy with selectable text, or use OCR to turn the image into text, then upload it again.";
        } else if (finding.ruleId === "teacher.pages") {
            action = "Check the teacher's page limit. Remove any unnecessary material, save a new copy and check it again. For a Word file, confirm the page count in Word.";
        }
        recommendations.push({
            findingId: finding.id, label: wording.label, status: finding.status,
            severity: finding.severity || "medium", location: locationLabel(finding.location),
            explanation, action, canPreview: finding.domain === "content"
        });
    }
    return recommendations;
}
