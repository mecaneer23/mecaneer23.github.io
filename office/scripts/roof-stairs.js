const ROOF_STAIRS = {
    floor: -0.35,
    roof: 3.7,
    steps: 16,
    start: 1.6,
    end: 5.94,
    north: -7.4,
    south: -6.04,
    parapet: 1.1,
    rampLead: 0.39,
    stepColour: "#9ba0aa",
    noseColour: "#6f747e"
};

let roofStairsTextures = null;

function roofStairsTexture(kind) {
    if (!roofStairsTextures) {
        roofStairsTextures = {
            wall: makeGridTexture("#abafba", "rgba(0,0,0,0.12)", 12),
            ceiling: makeGridTexture("#abafba", "rgba(0,0,0,0.14)", 10),
            floor: makeGridTexture("#0f0f0f", "rgba(0,0,0,0.18)", 2)
        };
    }
    return roofStairsTextures[kind];
}

function roofStairsBox(parent, min, max, options = {}) {
    const size = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
    const along = options.surface === "wall" && size.z > size.x;
    const el = document.createElement("a-box");
    el.setAttribute("position", { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 });
    if (along) el.setAttribute("rotation", { x: 0, y: -90, z: 0 });
    el.setAttribute("width", along ? size.z : size.x);
    el.setAttribute("height", size.y);
    el.setAttribute("depth", along ? size.x : size.z);
    el.setAttribute("material", { color: options.colour || "#abafba", roughness: 1 });
    if (options.collider) el.setAttribute("collider", "");
    if (options.surface) {
        const paint = () => {
            const horizontal = options.surface !== "wall";
            const scale = options.surface === "wall" ? [1, 1.5] : options.surface === "ceiling" ? [0.5, 1] : [1, 1];
            applyTextureToEntity(el, surfaceTexture(roofStairsTexture(options.surface), el, scale[0], scale[1], horizontal));
        };
        el.addEventListener("loaded", paint, { once: true });
    }
    parent.appendChild(el);
    return el;
}

function roofStairsRamp(parent, min, max, drop, run) {
    const el = document.createElement("a-entity");
    el.setAttribute("position", { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 });
    el.setAttribute("collider", {
        size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
        ramp: "+x",
        rampDrop: drop,
        rampRun: run
    });
    parent.appendChild(el);
    return el;
}

AFRAME.registerComponent("roof-stairs", {
    init: function () {
        const s = ROOF_STAIRS;
        const rise = (s.roof - s.floor) / s.steps;
        const tread = (s.end - s.start) / s.steps;
        const top = s.roof + s.parapet;
        const lane = { north: s.north, south: s.south };
        roofStairsBox(this.el, { x: 1.0, y: -0.45, z: lane.north }, { x: s.start + 0.05, y: s.floor, z: lane.south }, { colour: "#0f0f0f", surface: "floor", collider: true });
        for (let k = 1; k <= s.steps; k++) {
            const x0 = s.start + (k - 1) * tread;
            const height = s.floor + k * rise;
            roofStairsBox(this.el, { x: x0, y: -0.4, z: lane.north }, { x: x0 + tread, y: height, z: lane.south }, { colour: s.stepColour });
            roofStairsBox(this.el, { x: x0 - 0.015, y: height - 0.035, z: lane.north }, { x: x0 + 0.035, y: height + 0.003, z: lane.south }, { colour: s.noseColour });
        }
        const rampEnd = s.end - s.rampLead;
        const rampStart = rampEnd - (s.end - s.start);
        roofStairsRamp(this.el, { x: rampStart, y: s.floor - 0.1, z: lane.north }, { x: s.end, y: s.roof, z: lane.south }, s.roof - s.floor, rampEnd - rampStart);
        roofStairsBox(this.el, { x: 1.1, y: -0.4, z: -7.5 }, { x: 4.0, y: top, z: lane.north }, { surface: "wall", collider: true });
        roofStairsBox(this.el, { x: 1.0, y: 2.7, z: -7.5 }, { x: 1.1, y: top, z: lane.south }, { surface: "wall", collider: true });
        roofStairsBox(this.el, { x: 1.0, y: 3.6, z: -6.04 }, { x: s.end, y: s.roof, z: -6.0 }, { surface: "wall" });
        roofStairsBox(this.el, { x: 1.0, y: s.roof, z: -6.04 }, { x: s.end, y: top, z: -5.9 }, { surface: "wall" });
        roofStairsBox(this.el, { x: -4.0, y: 3.6, z: -9.0 }, { x: 1.0, y: s.roof, z: -6.0 }, { surface: "ceiling", collider: true });
        roofStairsBox(this.el, { x: 1.0, y: 3.6, z: -9.0 }, { x: 3.95, y: s.roof, z: -7.5 }, { surface: "ceiling", collider: true });
        const light = document.createElement("a-entity");
        light.setAttribute("light", { type: "spot", color: "#fff6e6", intensity: 1, distance: 9, decay: 1, angle: 70, penumbra: 0.6 });
        light.setAttribute("position", { x: 3.5, y: 6, z: (lane.north + lane.south) / 2 });
        light.setAttribute("rotation", { x: -90, y: 0, z: 0 });
        this.el.appendChild(light);
    }
});

AFRAME.registerComponent("sliding-wall", {
    schema: {
        triggers: { type: "selectorAll", default: ".secret-wall" },
        cursor: { type: "selector", default: "#crosshair" },
        player: { type: "selector", default: "#camera-rig" },
        drop: { type: "number", default: 2.3 },
        duration: { type: "number", default: 1400 },
        reach: { type: "number", default: 4 }
    },
    init: function () {
        this.baseY = this.el.object3D.position.y;
        this.progress = 0;
        this.target = 0;
        this.from = 0;
        this.startedAt = 0;
        this.doorCentre = new THREE.Vector3();
        this.playerPosition = new THREE.Vector3();
        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
    },
    remove: function () {
        document.removeEventListener("click", this.onClick);
    },
    aimedAt: function () {
        const raycaster = this.data.cursor && this.data.cursor.components.raycaster;
        if (!raycaster) return false;
        const nearest = raycaster.intersections.find((hit) => isShown(hit.object));
        if (!nearest || nearest.distance > this.data.reach) return false;
        const targets = [this.el, ...(this.data.triggers || [])].map((el) => el.object3D);
        let object = nearest.object;
        while (object) {
            if (targets.includes(object)) return true;
            object = object.parent;
        }
        return false;
    },
    playerInDoorway: function () {
        const player = this.data.player;
        if (!player) return false;
        player.object3D.getWorldPosition(this.playerPosition);
        this.el.object3D.getWorldPosition(this.doorCentre);
        const width = Number(this.el.getAttribute("width")) || 1;
        return Math.abs(this.playerPosition.x - this.doorCentre.x) < 0.6 && Math.abs(this.playerPosition.z - this.doorCentre.z) < width / 2 + 0.45;
    },
    onClick: function (evt) {
        if (!isAimedClick(evt) || !this.aimedAt()) return;
        if (this.target === 1 && this.playerInDoorway()) return;
        this.target = this.target ? 0 : 1;
        this.from = this.progress;
        this.startedAt = performance.now();
    },
    tick: function () {
        if (this.progress === this.target) return;
        const t = Math.min(1, (performance.now() - this.startedAt) / this.data.duration);
        this.progress = t === 1 ? this.target : this.from + (this.target - this.from) * t;
        const p = this.progress;
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        this.el.object3D.position.y = this.baseY - this.data.drop * eased;
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(1);
    }
});
