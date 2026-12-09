
// SubmitSafe - 3D Document Mouse Interaction

const stage = document.querySelector(".document-stage");
const tilt = document.querySelector(".document-tilt");

const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
);

if (stage && tilt) {

    stage.addEventListener("pointermove", function(event) {

        // Avoid mouse effects on touch devices
        // and when reduced motion is preferred
        if (event.pointerType !== "mouse" ||
            reducedMotion.matches) {
            return;
        }

        const rect = stage.getBoundingClientRect();

        // Mouse position relative to the center
        const x = ((event.clientX - rect.left)
            / rect.width - 0.5) * 2;

        const y = ((event.clientY - rect.top)
            / rect.height - 0.5) * 2;

        // Convert mouse position into rotation
        const rotateX = -y * 9;
        const rotateY = x * 13;

        tilt.style.setProperty(
            "--tilt-x", rotateX + "deg"
        );

        tilt.style.setProperty(
            "--tilt-y", rotateY + "deg"
        );
    });

    // Reset when the cursor leaves
    stage.addEventListener("pointerleave", function() {

        tilt.style.setProperty("--tilt-x", "8deg");
        tilt.style.setProperty("--tilt-y", "-12deg");

    });
}
