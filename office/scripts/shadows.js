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
