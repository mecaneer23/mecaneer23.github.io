const ZOOM_IN_DURATION = 1000;

function standUpDuringZoom() {
    const camera = document.getElementById("main-camera")?.object3D;
    if (!camera) return;
    const startY = camera.position.y, rise = STANDING_EYE_HEIGHT - startY;
    if (Math.abs(rise) < 0.005) return;
    const start = performance.now();
    const step = (now) => {
        const t = Math.min((now - start) / ZOOM_IN_DURATION, 1);
        camera.position.y = startY + rise * (1 - (1 - t) * (1 - t));
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function returnUrl() {
    return new URLSearchParams(window.location.search).get("return") || "/index.html";
}

function returnToPage() {
    const cameraRig = document.getElementById("camera-rig");
    if (cameraRig) {
        const playerMovement = cameraRig.components["player-movement"];
        if (playerMovement) {
            playerMovement.currentCrouchOffset = 0;
            playerMovement.pause();
        }

        cameraRig.emit("start-zoom-in");
        standUpDuringZoom();
        cameraRig.addEventListener("animationcomplete", () => {
            window.location.href = returnUrl();
        }, { once: true });
    }
}

function setLogoBackgroundColor(color) {
    const logo = document.getElementById("monitor-logo");
    if (logo) logo.setAttribute("color", color);
    const painting = document.getElementById("painting-background");
    if (painting) painting.setAttribute("color", color);
    return 1;
}

const sceneEl = document.querySelector("a-scene");
if (sceneEl) {
    sceneEl.addEventListener("loaded", () => {
        sceneEl.focus && sceneEl.focus();
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        const worldScale = new THREE.Vector3();

        ["wall-back", "wall-left", "wall-right", "wall-front"].forEach((id) => {
            const el = document.getElementById(id);
            if (el && el.object3D) {
                el.object3D.updateMatrixWorld(true);
                el.object3D.matrixWorld.decompose(worldPos, worldQuat, worldScale);
            }
        });

        const cameraRig = document.getElementById("camera-rig");
        if (cameraRig) {
            cameraRig.addState("intro");

            (window.officeSplash || Promise.resolve()).then(() => cameraRig.emit("start-zoom-out"));

            function resumeMovement() {
                cameraRig.removeState("intro");
                cameraRig.removeEventListener("animationcomplete", resumeMovement, { once: true });
            }

            cameraRig.addEventListener("animationcomplete", resumeMovement, { once: true });
        }

        const dataUrl = sessionStorage.getItem("screenshot");

        if (dataUrl) {
            document.getElementById("monitor-screen").setAttribute("material", "src", dataUrl);
        }
    });

    function isReturnTarget(el) {
        for (; el; el = el.parentElement) {
            if (el.classList && el.classList.contains("clickable")) return true;
        }
        return false;
    }

    function onSceneClick(e) {
        const intersected = e.detail?.intersectedEl;
        if (!intersected || !isAimedClick()) return;
        if (isReturnTarget(intersected)) returnToPage();
    }
    sceneEl.addEventListener("click", (e) => {
        sceneEl.focus && sceneEl.focus();
        onSceneClick(e);
    });

    sceneEl.addEventListener("loaded", () => {
        const cam = document.getElementById("main-camera");
        if (cam) cam.addEventListener("click", onSceneClick);
        const crosshair = document.getElementById("crosshair");
        if (crosshair) {
            crosshair.addEventListener("mouseenter", (e) => {
                const target = isReturnTarget(e.detail?.intersectedEl);
                setLinkPreview(returnToPage, target ? new URL(returnUrl(), window.location.href).href : null);
            });
            crosshair.addEventListener("mouseleave", () => setLinkPreview(returnToPage, null));
        }
        setLogoBackgroundColor(localStorage.getItem("backgroundColor") || "#ffffff");
    });
}
