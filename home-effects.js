
// SubmitSafe Homepage Effects

const revealSection =
    document.querySelector(".reveal-section");

const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
);

// Reveal the section when it becomes visible
if (
    revealSection &&
    !reducedMotion.matches &&
    "IntersectionObserver" in window
) {
    revealSection.classList.add("reveal-pending");

    const observer = new IntersectionObserver(
        function(entries) {
            if (entries[0].isIntersecting) {
                revealSection.classList.remove(
                    "reveal-pending"
                );

                observer.disconnect();
            }
        },
        { threshold: 0.15 }
    );

    observer.observe(revealSection);
}


// Section 3 - Reveal the problem examples

const problemSection =
    document.querySelector(".problem-section");

if (
    problemSection &&
    !reducedMotion.matches &&
    "IntersectionObserver" in window
) {
    problemSection.classList.add("problem-pending");

    const problemObserver = new IntersectionObserver(
        function(entries) {
            if (entries[0].isIntersecting) {

                problemSection.classList.remove(
                    "problem-pending"
                );

                problemObserver.disconnect();
            }
        },
        { threshold: 0.1 }
    );

    problemObserver.observe(problemSection);
}


// Sections 4 and 5 - One-time scroll reveal

const storySections = document.querySelectorAll(
    ".vision-section, .workflow-section"
);

if (
    !reducedMotion.matches &&
    "IntersectionObserver" in window
) {
    const storyObserver = new IntersectionObserver(
        function(entries) {
            entries.forEach(function(entry) {
                if (entry.isIntersecting) {

                    entry.target.classList.remove(
                        "enter-pending"
                    );

                    storyObserver.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.12 }
    );

    storySections.forEach(function(section) {
        section.classList.add("enter-pending");
        storyObserver.observe(section);
    });
}


// =================================
// SECTION 6: FEATURE SPOTLIGHT
// =================================

// Information for each feature
const features = {
    formats: {
        number: "01",
        title: "The right file. The right size.",
        description:
            "SubmitSafe supports PDF and DOCX assignments " +
            "and checks whether the file exceeds the " +
            "size limit entered by the student.",
        benefit:
            "Discover common file mistakes before submission.",
        note:
            "Teacher-defined file-type selection " +
            "is planned for integration."
    },

    analysis: {
        number: "02",
        title: "A closer look at your document.",
        description:
            "Analyse PDF pages and examine accessible " +
            "text from PDF and DOCX documents. " +
            "Pages without detected text are flagged " +
            "for manual review.",
        benefit:
            "Know which pages might require your attention.",
        note:
            "Text detection cannot reliably distinguish " +
            "all handwritten and typed documents."
    },

    reports: {
        number: "03",
        title: "Clear results. Useful next steps.",
        description:
            "Understand validation findings using " +
            "PASS, FAIL and REVIEW indicators, " +
            "with explanations written for students.",
        benefit:
            "Spend less time guessing what a warning means.",
        note:
            "SubmitSafe does not grade assignments " +
            "or guarantee teacher acceptance."
    },

    fixes: {
        number: "04",
        title: "Know what to review next.",
        description:
            "Get practical next steps based on your " +
            "file checks and flagged passages, " +
            "including the reduction needed for oversized files.",
        benefit:
            "Make feedback more actionable and easier to use.",
        note:
            "Recommendations explain your findings. " +
            "They do not change your document."
    },

    inspector: {
        number: "05",
        title: "Find text that deserves another look.",
        description:
            "Check extracted text for unfinished markers, " +
            "repetition and a small set of explainable inconsistencies.",
        benefit: "Read highlighted passages with genuine page or paragraph locations.",
        note: "Uncertain findings require review. This is not a fact checker or handwriting reader."
    },

    comparison: {
        number: "06",
        title: "Compare your revised assignment.",
        description:
            "Keep your first original and check revisions " +
            "using the same saved requirements.",
        benefit: "See what is no longer detected, what remains and what is new.",
        note: "Incomplete analysis cannot prove that earlier problems were corrected."
    },

    compression: {
        number: "07",
        title: "Make oversized files easier to fix.",
        description:
            "We're exploring an optional compression " +
            "feature to reduce document size after " +
            "asking the student's permission.",
        benefit:
            "Help students address file-size problems.",
        note:
            "Compression may reduce quality and cannot " +
            "guarantee an exact target size. " +
            "The original file should be preserved."
    }
};

// Find the buttons and spotlight elements
const featureButtons =
    document.querySelectorAll(".feature-choice");

const spotlightNumber =
    document.getElementById("spotlightNumber");

const featureTitle =
    document.getElementById("featureTitle");

const featureDescription =
    document.getElementById("featureDescription");

const featureBenefit =
    document.getElementById("featureBenefit");

const featureNote =
    document.getElementById("featureNote");

// Update the spotlight when a feature is clicked
featureButtons.forEach(function(button) {

    button.addEventListener("click", function() {

        const selectedFeature =
            features[button.dataset.feature];

        if (!selectedFeature) {
            return;
        }

        spotlightNumber.textContent =
            selectedFeature.number;

        featureTitle.textContent =
            selectedFeature.title;

        featureDescription.textContent =
            selectedFeature.description;

        featureBenefit.textContent =
            selectedFeature.benefit;

        featureNote.textContent =
            selectedFeature.note;

        // Highlight only the selected button
        featureButtons.forEach(function(item) {

            const isSelected = item === button;

            item.classList.toggle(
                "is-active", isSelected
            );

            item.setAttribute(
                "aria-pressed", String(isSelected)
            );
        });

    });

});
