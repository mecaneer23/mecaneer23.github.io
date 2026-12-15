AFRAME.registerComponent("barrel-roll", {
    schema: {
        targets: { type: "selectorAll", default: "#gabriel-picture, #gabriel-background, #gabriel-frame" },
        cursor: { type: "selector", default: "#crosshair" },
        duration: { type: "number", default: 3000 },
        reset: { type: "number", default: 3500 }
    },
    init: function () {
        this.rolling = false;
        this.onMouseDown = (evt) => {
            if (evt.button !== 2 || this.rolling || !this.aimedAtTarget()) return;
            this.roll();
        };
        this.onContextMenu = (evt) => {
            if (this.aimedAtTarget()) evt.preventDefault();
        };
        document.addEventListener("mousedown", this.onMouseDown);
        document.addEventListener("contextmenu", this.onContextMenu);
    },
    remove: function () {
        document.removeEventListener("mousedown", this.onMouseDown);
        document.removeEventListener("contextmenu", this.onContextMenu);
    },
    aimedAtTarget: function () {
        const raycaster = this.data.cursor && this.data.cursor.components.raycaster;
        if (!raycaster || !this.data.targets) return false;
        const nearest = raycaster.intersections[0];
        if (!nearest) return false;
        let object = nearest.object;
        while (object) {
            if (Array.from(this.data.targets).some((el) => el.object3D === object)) return true;
            object = object.parent;
        }
        return false;
    },
    roll: function () {
        const view = this.el.sceneEl.camera;
        if (!view) return;
        this.rolling = true;
        this.view = view;
        this.startedAt = performance.now();
    },
    setRoll: function (angle) {
        this.view.rotation.z = angle;
        if (this.data.cursor) this.data.cursor.object3D.rotation.z = angle;
    },
    tick: function () {
        if (!this.rolling) return;
        const elapsed = performance.now() - this.startedAt;
        if (elapsed >= this.data.reset) {
            this.rolling = false;
            this.setRoll(0);
            return;
        }
        this.setRoll(Math.PI * 2 * cssEase(Math.min(1, elapsed / this.data.duration)));
    }
});

function cssEase(progress) {
    const bezier = (t, a, b) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
    let t = progress;
    for (let i = 0; i < 8; i++) {
        const slope = (bezier(t + 1e-4, 0.25, 0.25) - bezier(t - 1e-4, 0.25, 0.25)) / 2e-4;
        if (slope === 0) break;
        t = Math.min(1, Math.max(0, t - (bezier(t, 0.25, 0.25) - progress) / slope));
    }
    return bezier(t, 0.1, 1);
}
