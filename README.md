# SubmitSafe

SubmitSafe checks PDF/DOCX assignments in the browser. The current workflow is:

Upload original → Validate → Inspect extracted text → Smart Fix Center → Upload revised copy → Compare

## Run in VS Code

1. Open this CSI Project folder in VS Code.
2. Use the existing Live Server extension.
3. Right-click index.html and select **Open with Live Server**.
4. Open Submit Assessment, enter the maximum size, and choose your PDF or DOCX.
5. Review Results. Select **Upload revised assignment** to use the first original's frozen requirements.

Keep the same browser tab for a comparison. **Start a new assessment** replaces the
original only after the new assessment saves successfully. The revised size field
is read-only and its value is taken from the saved requirements.

## Reading the review and comparison

Each review note explains what was noticed and gives a short **Next step**.
The highlighted passage is shown once. Expand **Show earlier copy**, **Show the
other number** or **Show the other spelling** to compare it with the related
passage. Section names come from recognised headings; they are not guessed topics.

The comparison uses four separate groups: **No longer found**, **Still found**,
**New in this revision** and **Could not compare**. Each finding appears in one
group. REVIEW remains its status; it does not create a second comparison entry.
The last group is for checks that could not be compared reliably. A missing flag
is only counted as no longer found when the relevant revised check completed.

No application backend, API key or database is used. Internet access is needed to
load the pinned Bootstrap, PDF.js, Mammoth and JSZip assets from their CDNs.
Use a static HTTP server such as Live Server; opening the HTML as file:// can
block browser modules. GitHub configuration and deployment are deferred.

## What is checked

- File type, byte signature, entered maximum size and successful parsing.
- PDF: up to 100 MiB and 100 pages.
- DOCX: up to 20 MiB, 300 archive entries, 25 MiB per expanded entry and 80 MiB total expansion.
- Readability: missing text and image-dominant PDF pages with very little text require REVIEW.
- Supported English text patterns: TODO/TBD, explicit insertion markers, repeated
  sentences/paragraphs, narrowly comparable number statements, a small terminology
  list, empty recognised headings and duplicated short function words.

Text inspection is limited to 150,000 characters and 50 findings. Incomplete
coverage is labelled and cannot prove that earlier content findings disappeared.
A diagram alone does not mean a page is a scan. Highlighting shows extracted
passages with PDF pages or DOCX extracted paragraphs, not a reconstructed document.

PASS/FAIL describe completed file checks. Content observations are REVIEW findings,
not confirmed factual errors. Suggestions do not edit files. No fact verification,
grading, OCR, filename compliance or general formatting verification is claimed.

## Teacher requirements remain extensible

normalizeRequirements() in document-checker.js accepts a separate requirements
object with allowedTypes, maxFileBytes, maxPages, filenamePattern, requiredSections
and formatRules. Only the manually entered size is supplied by the current UI.
The app supports optional file-type/page limits when supplied by a future module.

appendTeacherFindings() accepts teacher.* findings and explicit coverage. Its
output is rendered by Results and Smart Fix Center and is included in comparison.
Findings requiring digital text are changed to unassessed REVIEW when the document
is not eligible. Filename, section and formatting validators are not implemented;
unconfigured rules are never presented as passed.

Application safety caps are independent of teacher requirements. Revisions reuse
the exact original requirement snapshot and engine version.

## Code map

- submit.js: form interaction and original/revision orchestration.
- document-checker.js: signatures, protected DOCX reading, PDF/DOCX extraction and file checks.
- content-inspector.js: conservative patterns, shared plain-language review wording, locations and bounded excerpts.
- smart-fix-center.js: practical recommendations from real findings.
- comparison.js: validated session state and coverage-aware comparison.
- results.js: safe DOM rendering of checks, highlights and comparison.
- home-effects.js / document-effects.js: existing homepage interactions and decorative tilt.

Only metadata, findings and bounded excerpts enter sessionStorage. Full files and
the complete extracted text are not saved. Reports can contain sensitive excerpts;
use non-personal examples for demonstrations and close the tab when done.

## Documentation

See docs/SubmitSafe_Implementation_and_Judges_Guide.md and its PDF edition for the
change register, logic explanations, code examples, testing results and viva notes.
The former optional feature and its restoration instructions are preserved in the
sibling SubmitSafe_AI_Backup folder, outside this live website.
