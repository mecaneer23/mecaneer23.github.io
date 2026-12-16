const PARKOUR_ART_FRAMES = [
    { colour: "#1d1d1f", mat: null },
    { colour: "#1d1d1f", mat: "#f4f1ea" },
    { colour: "#b08d57", mat: "#f4f1ea" },
    { colour: "#b08d57", mat: null },
    { colour: "#f2f2f2", mat: null },
    { colour: "#5a3b24", mat: "#ece6da" }
];
const PARKOUR_ART_SHAPES = [
    { width: 1.2, height: 0.9 },
    { width: 0.9, height: 1.2 },
    { width: 1, height: 1 },
    { width: 1.8, height: 1 },
    { width: 0.8, height: 1.4 },
    { width: 2.2, height: 1.2 },
    { width: 0.7, height: 0.7 }
];

function shadedBox(width, height, depth, colour) {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const colours = new Float32Array(geometry.attributes.position.count * 3);
    const base = new THREE.Color(colour);
    const shade = new THREE.Color();
    for (let face = 0; face < 6; face++) {
        shade.copy(base).multiplyScalar(PARKOUR_FACE_SHADES[face]);
        for (let v = face * 4; v < face * 4 + 4; v++) shade.toArray(colours, v * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
}

AFRAME.registerComponent("parkour-art", {
    schema: {
        player: { type: "selector", default: "#camera-rig" },
        spacing: { type: "number", default: 3.2 },
        firstHeight: { type: "number", default: 1.3 },
        ahead: { type: "number", default: 25 },
        behind: { type: "number", default: 15 },
        pixelsPerMetre: { type: "number", default: 320 },
        halfWidth: { type: "number", default: 5 },
        back: { type: "number", default: -10 },
        front: { type: "number", default: -0.05 },
        doorTop: { type: "number", default: 3.6 }
    },
    init: function () {
        this.tiers = new Map();
        this.loader = new THREE.TextureLoader();
        this.loader.setCrossOrigin("anonymous");
        this.local = new THREE.Vector3();
        this.syncedBucket = null;
        this.seed = null;
    },
    remove: function () {
        for (const pieces of this.tiers.values()) for (const piece of pieces) this.hide(piece);
        this.tiers.clear();
    },
    walls: function () {
        const d = this.data;
        return {
            left: { along: "z", min: d.back + 0.5, max: d.front - 0.5, place: (a, y) => ({ x: -d.halfWidth, y, z: a }), rotation: 90 },
            right: { along: "z", min: d.back + 0.5, max: d.front - 0.5, place: (a, y) => ({ x: d.halfWidth, y, z: a }), rotation: -90 },
            back: { along: "x", min: -d.halfWidth + 0.5, max: d.halfWidth - 0.5, place: (a, y) => ({ x: a, y, z: d.back }), rotation: 0 },
            front: { along: "x", min: -d.halfWidth + 0.5, max: d.halfWidth - 0.5, place: (a, y) => ({ x: a, y, z: d.front }), rotation: 180 }
        };
    },
    tier: function (index) {
        if (this.tiers.has(index)) return this.tiers.get(index);
        const d = this.data;
        const random = seededRandom((this.seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
        const pick = (list) => list[Math.floor(random() * list.length)];
        const baseY = d.firstHeight + index * d.spacing;
        const walls = this.walls();
        const names = Object.keys(walls).filter((name) => name !== "front" || baseY > d.doorTop + 1.6);
        for (let i = names.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [names[i], names[j]] = [names[j], names[i]];
        }
        const count = Math.min(names.length, random() < 0.35 ? 3 : 2);
        const pieces = names.slice(0, count).map((name, i) => {
            const wall = walls[name];
            const shape = pick(PARKOUR_ART_SHAPES);
            const scale = 1.1 + random() * 0.6;
            const width = shape.width * scale;
            const height = shape.height * scale;
            const span = wall.max - wall.min - width;
            const along = wall.min + width / 2 + random() * Math.max(0, span);
            const y = Math.max(baseY + (random() - 0.5) * 0.6, 0.05 + height / 2);
            return {
                wall,
                width,
                height,
                position: wall.place(along, y),
                tilt: random() < 0.2 ? (random() - 0.5) * 6 : 0,
                frame: pick(PARKOUR_ART_FRAMES),
                grayscale: random() < 0.25,
                key: `office-${this.seed}-${index}-${i}`,
                el: null
            };
        });
        this.tiers.set(index, pieces);
        return pieces;
    },
    imageUrl: function (piece, imageWidth, imageHeight) {
        const pixels = (metres) => Math.max(64, Math.min(900, Math.round(metres * this.data.pixelsPerMetre)));
        const url = `https://picsum.photos/seed/${piece.key}/${pixels(imageWidth)}/${pixels(imageHeight)}`;
        return piece.grayscale ? `${url}?grayscale` : url;
    },
    show: function (piece) {
        if (piece.el) return;
        const frameWidth = 0.07;
        const matWidth = piece.frame.mat ? Math.min(piece.width, piece.height) * 0.09 : 0;
        const depth = 0.05;
        const imageWidth = piece.width - 2 * (frameWidth + matWidth);
        const imageHeight = piece.height - 2 * (frameWidth + matWidth);

        const group = new THREE.Group();
        const frame = shadedBox(piece.width, piece.height, depth, piece.frame.colour);
        frame.position.z = depth / 2;
        group.add(frame);
        if (piece.frame.mat) {
            const mat = new THREE.Mesh(
                new THREE.PlaneGeometry(piece.width - 2 * frameWidth, piece.height - 2 * frameWidth),
                new THREE.MeshBasicMaterial({ color: piece.frame.mat })
            );
            mat.position.z = depth + 0.002;
            group.add(mat);
        }
        const image = new THREE.Mesh(
            new THREE.PlaneGeometry(imageWidth, imageHeight),
            new THREE.MeshBasicMaterial({ color: "#3a3a3a" })
        );
        image.position.z = depth + 0.004;
        group.add(image);
        this.loader.load(this.imageUrl(piece, imageWidth, imageHeight), (texture) => {
            texture.encoding = THREE.sRGBEncoding;
            texture.anisotropy = 4;
            if (!piece.el) {
                texture.dispose();
                return;
            }
            image.material.map = texture;
            image.material.color.set("#ffffff");
            image.material.needsUpdate = true;
        });

        const el = document.createElement("a-entity");
        el.setAttribute("position", piece.position);
        el.setAttribute("rotation", { x: 0, y: piece.wall.rotation, z: piece.tilt });
        el.classList.add("parkour-art-piece");
        el.addEventListener("loaded", () => el.setObject3D("mesh", group), { once: true });
        this.el.appendChild(el);
        piece.el = el;
        piece.group = group;
    },
    hide: function (piece) {
        if (!piece.el) return;
        piece.group.traverse((child) => {
            if (!child.isMesh) return;
            child.geometry.dispose();
            if (child.material.map) child.material.map.dispose();
            child.material.dispose();
        });
        if (piece.el.parentNode) piece.el.parentNode.removeChild(piece.el);
        piece.el = null;
        piece.group = null;
    },
    sync: function (feet) {
        const d = this.data;
        const low = feet - d.behind;
        const high = feet + d.ahead;
        const first = Math.max(0, Math.floor((low - d.firstHeight) / d.spacing));
        const last = Math.max(0, Math.ceil((high - d.firstHeight) / d.spacing));
        for (const [index, pieces] of this.tiers) {
            if (index >= first && index <= last) continue;
            for (const piece of pieces) this.hide(piece);
        }
        for (let index = first; index <= last; index++) {
            for (const piece of this.tier(index)) this.show(piece);
        }
    },
    tick: function () {
        const player = this.data.player;
        if (!player) return;
        if (this.seed === null) {
            const course = this.el.components["parkour-course"];
            if (!course || !course.ready) return;
            this.seed = course.seed;
        }
        const local = this.local.copy(player.object3D.position);
        this.el.object3D.updateWorldMatrix(true, false);
        this.el.object3D.worldToLocal(local);
        const feet = Math.max(0, local.y);
        const bucket = Math.floor(feet);
        if (bucket === this.syncedBucket) return;
        this.syncedBucket = bucket;
        this.sync(feet);
    }
});
