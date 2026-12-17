const controlsSplash = (() => {
    const splash = document.getElementById("controls-splash");
    let open = false;
    let onClose = null;

    const lockPointer = () => {
        const canvas = document.querySelector("a-scene canvas");
        if (!canvas || !canvas.requestPointerLock) return;
        try {
            const request = canvas.requestPointerLock();
            if (request && request.catch) request.catch(() => {});
        } catch (error) {
            return;
        }
    };

    const releaseMovement = () => {
        const rig = document.getElementById("camera-rig");
        const movement = rig && rig.components && rig.components["player-movement"];
        if (movement) movement.onBlur();
    };

    const dismiss = (evt) => {
        if (evt.type === "keydown" && evt.repeat) return;
        evt.preventDefault();
        evt.stopPropagation();
        splash.removeEventListener("click", dismiss);
        window.removeEventListener("keydown", dismiss, true);
        if (evt.type === "click") lockPointer();
        splash.classList.add("leaving");
        const scene = document.querySelector("a-scene");
        if (scene && scene.focus) scene.focus();
        setTimeout(() => {
            splash.classList.remove("shown", "leaving");
            open = false;
        }, 300);
        const done = onClose;
        onClose = null;
        if (done) done();
    };

    const show = (closed) => {
        if (!splash || open) return false;
        open = true;
        onClose = closed || null;
        splash.classList.remove("leaving");
        splash.classList.add("shown");
        releaseMovement();
        if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
        setTimeout(() => {
            splash.addEventListener("click", dismiss);
            window.addEventListener("keydown", dismiss, true);
        }, 0);
        return true;
    };

    window.addEventListener("keydown", (evt) => {
        if (open || evt.repeat || evt.ctrlKey || evt.metaKey || evt.altKey) return;
        if (evt.key !== "h" && evt.key !== "H" && evt.key !== "?") return;
        const rig = document.getElementById("camera-rig");
        if (rig && rig.is && rig.is("intro")) return;
        if (show()) evt.preventDefault();
    });

    return { show };
})();

window.officeSplash = new Promise((resolve) => {
    const storageKey = "officeControlsShown";
    const requestKey = "officeShowControls";
    let seen = false;
    let requested = false;
    try {
        seen = sessionStorage.getItem(storageKey) === "1";
        requested = sessionStorage.getItem(requestKey) === "1";
        sessionStorage.removeItem(requestKey);
    } catch (error) {
        seen = false;
    }
    if (seen || !requested) {
        resolve();
        return;
    }
    try {
        sessionStorage.setItem(storageKey, "1");
    } catch (error) {
        console.warn("Could not remember that the controls were shown", error);
    }
    if (!controlsSplash.show(resolve)) resolve();
});
