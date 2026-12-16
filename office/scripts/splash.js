window.officeSplash = new Promise((resolve) => {
    const splash = document.getElementById("controls-splash");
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
    if (!splash || seen || !requested) {
        if (splash) splash.remove();
        resolve();
        return;
    }
    try {
        sessionStorage.setItem(storageKey, "1");
    } catch (error) {
        console.warn("Could not remember that the controls were shown", error);
    }
    splash.classList.add("shown");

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
        setTimeout(() => splash.remove(), 300);
        resolve();
    };

    splash.addEventListener("click", dismiss);
    window.addEventListener("keydown", dismiss, true);
});
