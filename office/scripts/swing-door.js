const DOOR_MODEL_SIZE = { width: 0.965713, bottom: -0.00454, height: 2.024881, thickness: 0.087078 };
const FRAME_PALETTE_UV = { u: 0.539377, v: 0.878185 };

AFRAME.registerComponent("swing-door", {
    schema: {
        width: { type: "number", default: 1.98 },
        height: { type: "number", default: 2.938 },
        thickness: { type: "number", default: 0.06 },
        hinge: { type: "string", default: "right", oneOf: ["left", "right"] },
        side: { type: "string", default: "far", oneOf: ["far", "near"] },
        model: { type: "string", default: "obj: #door-obj; mtl: #painting-mtl" },
        handleColor: { type: "color", default: "#3a3d44" },
        handleHeight: { type: "number", default: -0.2 },
        duration: { type: "number", default: 700 },
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 3 }
    },
    init: function () {
        const d = this.data;
        const hingeSign = d.hinge === "right" ? 1 : -1;
        const sideSign = d.side === "far" ? -1 : 1;
        this.openAngle = Math.PI / 2 * hingeSign * sideSign;
        this.angle = 0;
        this.from = 0;
        this.to = 0;
        this.startedAt = 0;
        this.isOpen = false;

        this.pivotEl = document.createElement("a-entity");
        this.pivotEl.setAttribute("position", { x: hingeSign * d.width / 2, y: 0, z: 0 });
        this.panelEl = document.createElement("a-entity");
        const scaleY = d.height / DOOR_MODEL_SIZE.height;
        this.panelEl.setAttribute("obj-model", d.model);
        this.panelEl.setAttribute("scale", {
            x: d.width / DOOR_MODEL_SIZE.width,
            y: scaleY,
            z: d.thickness / DOOR_MODEL_SIZE.thickness
        });
        this.panelEl.setAttribute("position", { x: 0, y: -d.height / 2 - DOOR_MODEL_SIZE.bottom * scaleY, z: 0 });
        this.panelEl.setAttribute("rotation", { x: 0, y: d.hinge === "right" ? 180 : 0, z: 0 });
        this.panelEl.addEventListener("model-loaded", () => this.paintPanel());
        this.pivotEl.appendChild(this.panelEl);
        this.el.appendChild(this.pivotEl);

        this.handles = new THREE.Group();
        const handleMaterial = new THREE.MeshStandardMaterial({ color: d.handleColor, metalness: 0.6, roughness: 0.35 });
        const handleGeometry = new THREE.BoxGeometry(0.16, 0.035, 0.05);
        for (const face of [1, -1]) {
            const handle = new THREE.Mesh(handleGeometry, handleMaterial);
            handle.position.set(-hingeSign * (d.width - 0.18), d.handleHeight, face * (d.thickness / 2 + 0.035));
            this.handles.add(handle);
        }
        this.pivotEl.addEventListener("loaded", () => this.pivotEl.setObject3D("handles", this.handles), { once: true });

        this.box = new THREE.Box3();
        this.collider = { worldBox: () => this.worldBox() };
        COLLIDERS.add(this.collider);

        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
    },
    remove: function () {
        COLLIDERS.delete(this.collider);
        document.removeEventListener("click", this.onClick);
        if (this.pivotEl.parentNode) this.pivotEl.parentNode.removeChild(this.pivotEl);
    },
    paintPanel: function () {
        const mesh = this.panelEl.getObject3D("mesh");
        if (!mesh) return;
        mesh.traverse((child) => {
            const uv = child.geometry && child.geometry.attributes.uv;
            if (!uv) return;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, FRAME_PALETTE_UV.u, FRAME_PALETTE_UV.v);
            uv.needsUpdate = true;
        });
    },
    worldBox: function () {
        if (this.angle !== this.to) return null;
        const mesh = this.panelEl.getObject3D("mesh");
        if (!mesh) return null;
        mesh.updateWorldMatrix(true, false);
        this.box.setFromObject(mesh);
        return this.box.isEmpty() ? null : this.box;
    },
    aimedAt: function () {
        const raycaster = this.data.cursor && this.data.cursor.components.raycaster;
        if (!raycaster) return false;
        const nearest = raycaster.intersections.find((hit) => isShown(hit.object));
        if (!nearest || nearest.distance > this.data.reach) return false;
        let object = nearest.object;
        while (object) {
            if (object === this.panelEl.object3D || object === this.handles) return true;
            object = object.parent;
        }
        return false;
    },
    onClick: function (evt) {
        if (evt.button !== 0 || !document.pointerLockElement || !this.aimedAt()) return;
        this.isOpen = !this.isOpen;
        this.from = this.angle;
        this.to = this.isOpen ? this.openAngle : 0;
        this.startedAt = performance.now();
    },
    tick: function () {
        if (this.angle === this.to) return;
        const span = Math.abs(this.to - this.from) / (Math.PI / 2);
        const t = Math.min(1, (performance.now() - this.startedAt) / (this.data.duration * Math.max(span, 0.01)));
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        this.angle = t >= 1 ? this.to : this.from + (this.to - this.from) * eased;
        this.pivotEl.object3D.rotation.y = this.angle;
        requestShadowUpdate(2);
    }
});

function isShown(object) {
    while (object) {
        if (!object.visible) return false;
        object = object.parent;
    }
    return true;
}
