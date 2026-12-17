const SHADOW_SKIP = [
    ".ceiling-light",
    "#parkour-hall",
    "#window-glass",
    "#window-backdrop",
    "#camera-rig",
    "#hour-hand",
    "#minute-hand",
    "#second-hand",
    "a-text",
    "[text]",
    "[gallery-sign]"
].join(", ");

let shadowFramesLeft = 0;

function requestShadowUpdate(frames = 1) {
    shadowFramesLeft = Math.max(shadowFramesLeft, frames);
}

function castsShadow(material) {
    const materials = Array.isArray(material) ? material : [material];
    return materials.every((m) => m && m.visible !== false && !m.transparent);
}

AFRAME.registerComponent("static-shadows", {
    schema: {
        lights: { type: "selectorAll", default: ".shadow-caster" },
        mapSize: { type: "int", default: 2048 },
        focus: { type: "number", default: 0.75 },
        bias: { type: "number", default: -0.0004 },
        normalBias: { type: "number", default: 0.02 },
        far: { type: "number", default: 14 }
    },
    init: function () {
        this.onObjectSet = (evt) => this.mark(evt.target);
        this.el.addEventListener("object3dset", this.onObjectSet);
        this.el.addEventListener("model-loaded", this.onObjectSet);
        this.el.addEventListener("loaded", () => {
            this.configureLights();
            this.mark(this.el);
        }, { once: true });
    },
    remove: function () {
        this.el.removeEventListener("object3dset", this.onObjectSet);
        this.el.removeEventListener("model-loaded", this.onObjectSet);
    },
    configureLights: function () {
        const d = this.data;
        for (const el of d.lights || []) {
            const component = el.components.light;
            const light = component && component.light;
            if (!light || !light.shadow) continue;
            light.castShadow = true;
            light.shadow.mapSize.set(d.mapSize, d.mapSize);
            light.shadow.bias = d.bias;
            light.shadow.normalBias = d.normalBias;
            light.shadow.focus = d.focus;
            light.shadow.camera.near = 0.1;
            light.shadow.camera.far = d.far;
            light.shadow.camera.updateProjectionMatrix();
        }
        requestShadowUpdate(2);
    },
    mark: function (el) {
        if (!el || !el.object3D || (el.closest && el.closest(SHADOW_SKIP))) return;
        const visit = (object) => {
            if (object !== el.object3D && object.el && object.el !== el && object.el.matches && object.el.matches(SHADOW_SKIP)) return;
            if (object.isMesh) {
                object.castShadow = castsShadow(object.material);
                object.receiveShadow = true;
            }
            for (const child of object.children) visit(child);
        };
        visit(el.object3D);
        requestShadowUpdate(2);
    },
    tick: function () {
        if (shadowFramesLeft <= 0) return;
        shadowFramesLeft--;
        this.el.renderer.shadowMap.needsUpdate = true;
    }
});

AFRAME.registerComponent("light-budget", {
    schema: {
        count: { type: "int", default: 8 }
    },
    init: function () {
        this.lights = [];
        this.cameraPosition = new THREE.Vector3();
        this.lightPosition = new THREE.Vector3();
        this.dirty = true;
        this.markDirty = (evt) => {
            if (evt.detail && evt.detail.type === "light") this.dirty = true;
        };
        this.el.addEventListener("object3dset", this.markDirty);
        this.el.addEventListener("object3dremove", this.markDirty);
    },
    remove: function () {
        this.el.removeEventListener("object3dset", this.markDirty);
        this.el.removeEventListener("object3dremove", this.markDirty);
        for (const entry of this.lights) entry.light.visible = true;
    },
    scan: function () {
        this.dirty = false;
        this.lights = [];
        this.el.object3D.traverse((object) => {
            if (!object.isSpotLight) return;
            if (object.el && object.el.classList.contains("shadow-caster")) return;
            this.lights.push({ light: object, distance: 0 });
        });
    },
    tick: function () {
        if (this.dirty) this.scan();
        const camera = this.el.camera;
        if (!camera || this.lights.length === 0) return;
        camera.getWorldPosition(this.cameraPosition);
        for (const entry of this.lights) {
            entry.light.getWorldPosition(this.lightPosition);
            entry.distance = this.lightPosition.distanceToSquared(this.cameraPosition);
        }
        this.lights.sort((a, b) => a.distance - b.distance);
        this.lights.forEach((entry, index) => {
            entry.light.visible = index < this.data.count;
        });
    }
});
