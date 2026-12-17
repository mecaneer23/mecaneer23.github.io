const WING_DOOR = { width: 2, wall: 0.1 };
const WING_TRIM_COLOUR = "#7a7e88";
const WING_ROOM = {
    sideX: 4.5,
    minLength: 12,
    minPartition: 6,
    aisleNear: 3.6,
    aisleFar: 2.75,
    cornerMargin: 0.4,
    partitionFace: 0.11,
    partitionEnd: 0.3,
    railInset: 0.02,
    lightRowSpacing: 7,
    lightX: 2.3,
    buildDistance: 16
};
function wingBox(parent, className, position, size, colour, collider = true) {
    const el = document.createElement("a-box");
    if (className) el.className = className;
    el.setAttribute("position", position);
    el.setAttribute("width", size.width);
    el.setAttribute("height", size.height);
    el.setAttribute("depth", size.depth);
    el.setAttribute("material", { color: colour, roughness: 1 });
    if (collider) el.setAttribute("collider", "");
    parent.appendChild(el);
    return el;
}

function wingLight(parent, position) {
    const template = document.querySelector("#resume-room > .ceiling-light");
    if (!template) return null;
    const light = template.cloneNode(true);
    light.setAttribute("position", position);
    parent.appendChild(light);
    return light;
}

function wingDoorWall(parent, position, rotation, left, right, theme, sign) {
    const door = WING_DOOR.width, depth = WING_DOOR.wall;
    const group = document.createElement("a-entity");
    group.setAttribute("position", position);
    group.setAttribute("rotation", { x: 0, y: rotation, z: 0 });
    parent.appendChild(group);
    if (left > 0) wingBox(group, "gallery-wall", { x: -(door + left) / 2, y: 0, z: 0 }, { width: left, height: 4, depth }, theme.background);
    if (right > 0) wingBox(group, "gallery-wall", { x: (door + right) / 2, y: 0, z: 0 }, { width: right, height: 4, depth }, theme.background);
    wingBox(group, "gallery-wall", { x: 0, y: 1.5, z: 0 }, { width: door, height: 1, depth }, theme.background);
    wingBox(group, "gallery-wall", { x: -0.995, y: -0.475, z: 0 }, { width: 0.01, height: 2.95, depth }, theme.background, false);
    wingBox(group, "gallery-wall", { x: 0.995, y: -0.475, z: 0 }, { width: 0.01, height: 2.95, depth }, theme.background, false);
    wingBox(group, "gallery-wall", { x: 0, y: 0.995, z: 0 }, { width: door, height: 0.01, depth }, theme.background, false);
    wingBox(group, "gallery-floor", { x: 0, y: -1.998, z: 0 }, { width: 1.98, height: 0.1, depth: 0.2 }, theme.floor);
    const swing = document.createElement("a-entity");
    swing.setAttribute("swing-door", "hinge: right; side: far");
    swing.setAttribute("position", { x: 0, y: -0.479, z: 0 });
    group.appendChild(swing);
    for (const z of [0.065, -0.065]) {
        const trim = document.createElement("a-entity");
        trim.className = "door-trim";
        trim.setAttribute("position", { x: 0, y: -1.6, z });
        group.appendChild(trim);
        wingBox(trim, "", { x: -1.04, y: 1.125, z: 0 }, { width: 0.08, height: 2.95, depth: 0.03 }, WING_TRIM_COLOUR, false);
        wingBox(trim, "", { x: 1.04, y: 1.125, z: 0 }, { width: 0.08, height: 2.95, depth: 0.03 }, WING_TRIM_COLOUR, false);
        wingBox(trim, "", { x: 0, y: 2.64, z: 0 }, { width: 2.16, height: 0.08, depth: 0.03 }, WING_TRIM_COLOUR, false);
    }
    if (sign) {
        const label = document.createElement("a-entity");
        label.setAttribute("gallery-sign", { text: sign, color: theme.text, height: 0.3 });
        label.setAttribute("position", { x: 0, y: 1.45, z: 0.07 });
        group.appendChild(label);
    }
    return group;
}

function cropToWide(image) {
    const size = imageSize(image);
    const width = size.width;
    const height = Math.round(width * 9 / 16);
    if (height >= size.height) return image;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(image, 0, (size.height - height) / 2, width, height, 0, 0, width, height);
    return canvas;
}

async function fetchPhotoGallery(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("gallery " + response.status);
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    return {
        title: cleanText(page.querySelector("main h2")),
        items: Array.from(page.querySelectorAll("main .gallery img")).map((img) => ({
            image: new URL(img.getAttribute("src"), url).href,
            entries: [{ kind: "body", text: img.getAttribute("alt") || "" }]
        }))
    };
}

async function fetchVideoGallery(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("gallery " + response.status);
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const script = Array.from(page.querySelectorAll("script[src]")).find((el) => /video-gallery/.test(el.getAttribute("src")));
    if (!script) return { title: cleanText(page.querySelector("main h2")), items: [] };
    const source = await (await fetch(new URL(script.getAttribute("src"), url).href)).text();
    const list = source.slice(source.lastIndexOf("buildGallery(["));
    const ids = Array.from(list.matchAll(/["']([\w-]{11})["']/g), (match) => match[1]);
    const items = await Promise.all(ids.map(async (id) => {
        let title = "";
        try {
            const info = await (await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`)).json();
            title = info.title || "";
        } catch (error) {
            title = "";
        }
        const [name, car, event, track, driver] = title.split(" | ");
        const entries = [
            { kind: "title", text: name || "Onboard video" },
            { kind: "sub", text: event, space: 4 },
            { kind: "sub", text: [track, car].filter(Boolean).join(" · ") }
        ];
        if (driver && driver !== "Mecaneer23") entries.push({ kind: "sub", text: "Driver: " + driver });
        return { image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, wide: true, entries, href: `https://www.youtube.com/watch?v=${id}` };
    }));
    return { title: cleanText(page.querySelector("main h2")), items };
}

function splitWingRuns(pieces) {
    const r = WING_ROOM, n = pieces.length;
    const sums = [0];
    for (const piece of pieces) sums.push(sums[sums.length - 1] + piece.width);
    const row = (from, to) => to > from ? sums[to] - sums[from] + ART_PIECE_GAP * (to - from - 1) : 0;
    const least = n >= 4 ? 1 : 0;
    let best = null;
    for (let a = least; a <= n; a++) {
        for (let b = least; a + b <= n; b++) {
            for (let c = least; a + b + c <= n; c++) {
                const d = n - a - b - c;
                if (d < least) continue;
                const outer = Math.max(row(0, a), row(n - d, n)) + 2 * r.cornerMargin;
                const partition = Math.max(r.minPartition, Math.max(row(a, a + b), row(a + b, a + b + c)) + 2 * r.partitionEnd);
                const length = Math.max(r.minLength, outer, partition + r.aisleNear + r.aisleFar);
                const spread = Math.abs(a - d) + Math.abs(b - c);
                if (!best || length < best.length - 1e-6 || (Math.abs(length - best.length) <= 1e-6 && spread < best.spread)) {
                    best = { length, partition, spread, counts: [a, b, c, d] };
                }
            }
        }
    }
    if (!best) return { runs: [[], [], [], []], partition: r.minPartition, length: r.minLength };
    const runs = [];
    let start = 0;
    for (const count of best.counts) {
        runs.push(pieces.slice(start, start + count));
        start += count;
    }
    return { runs, partition: best.partition, length: best.length };
}

AFRAME.registerComponent("gallery-wing", {
    schema: {
        anchor: { type: "selector", default: "#resume-room" }
    },
    init: function () {
        this.theme = galleryTheme();
        this.built = false;
        this.onLayout = (evt) => this.place(evt.detail);
        const anchor = this.data.anchor;
        if (!anchor) return;
        anchor.addEventListener("room-layout", this.onLayout);
        const resume = anchor.components["resume-room"];
        if (resume && resume.bounds) this.place(resume.bounds);
    },
    remove: function () {
        if (this.data.anchor) this.data.anchor.removeEventListener("room-layout", this.onLayout);
    },
    place: function (bounds) {
        if (this.built) return;
        this.built = true;
        const anchor = this.data.anchor;
        const origin = anchor.object3D.position;
        this.el.setAttribute("position", { x: origin.x, y: origin.y, z: origin.z });
        const rooms = {};
        for (const el of this.el.querySelectorAll(":scope > [gallery-room]")) rooms[el.getAttribute("gallery-room").side] = el;
        const { x0, z0, x1, z1, t, doorX } = bounds;
        const half = WING_DOOR.width / 2;
        const cz = (z0 + z1) / 2, outerDepth = z1 - z0 + 2 * t;
        const cover = WING_ROOM.sideX + WING_DOOR.wall - half;
        const west = Math.max(doorX - half - (x0 - t), cover), east = Math.max(x1 + t - doorX - half, cover), across = Math.max(outerDepth / 2 - half, cover);
        const sides = {
            north: { part: "north", position: { x: doorX, y: 0, z: z0 - t / 2 }, rotation: 0, left: west, right: east },
            south: { part: "south", position: { x: doorX, y: 0, z: z1 + t / 2 }, rotation: 180, left: east, right: west },
            east: { part: "far", position: { x: x1 + t / 2, y: 0, z: cz }, rotation: -90, left: across, right: across }
        };
        for (const [name, side] of Object.entries(sides)) {
            const room = rooms[name];
            if (!room) continue;
            const wall = anchor.querySelector(`[data-room-part="${side.part}"]`);
            if (wall) {
                wall.setAttribute("visible", false);
                wall.removeAttribute("collider");
            }
            wingDoorWall(this.el, { ...side.position, y: 1.6 }, side.rotation, side.left, side.right, this.theme, room.getAttribute("gallery-room").label);
            room.setAttribute("position", side.position);
            room.setAttribute("rotation", { x: 0, y: side.rotation, z: 0 });
            room.emit("wing-placed", null, false);
        }
    }
});

AFRAME.registerComponent("gallery-room", {
    ...WALL_LINK_METHODS,
    schema: {
        source: { type: "string", default: "" },
        kind: { type: "string", default: "photos", oneOf: ["photos", "videos"] },
        side: { type: "string", default: "north" },
        label: { type: "string", default: "" },
        player: { type: "selector", default: "#camera-rig" },
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 3 }
    },
    init: function () {
        this.theme = galleryTheme();
        this.initLinks();
        this.placed = false;
        this.started = false;
        this.el.addEventListener("wing-placed", () => { this.placed = true; });
        this.worldPosition = new THREE.Vector3();
    },
    remove: function () {
        this.removeLinks();
    },
    build: async function () {
        const url = new URL(this.data.source, window.location.href).href;
        let gallery;
        try {
            gallery = this.data.kind === "videos" ? await fetchVideoGallery(url) : await fetchPhotoGallery(url);
        } catch (error) {
            return;
        }
        const pieces = (await Promise.all(gallery.items.map(async (item) => {
            const image = await loadGalleryImage(item.image);
            const images = image ? [item.wide ? cropToWide(image) : image] : await galleryImages([]);
            if (!images.length) return null;
            const piece = buildArtPiece(images, item.entries, this.theme);
            piece.href = item.href;
            return piece;
        }))).filter(Boolean);
        this.layout(gallery.title, pieces);
    },
    layout: function (title, pieces) {
        const r = WING_ROOM, t = this.theme, wall = WING_DOOR.wall;
        const { runs, partition, length } = splitWingRuns(pieces);
        const near = -wall / 2;
        const far = near - length;
        const centre = (near + far) / 2;
        const width = 2 * r.sideX;
        wingBox(this.el, "gallery-floor", { x: 0, y: -0.4, z: centre - wall / 2 }, { width: width + 2 * wall, height: 0.1, depth: length + wall }, t.floor);
        wingBox(this.el, "gallery-ceiling", { x: 0, y: 3.65, z: centre - wall / 2 }, { width: width + 2 * wall, height: 0.1, depth: length + wall }, t.ceiling);
        wingBox(this.el, "gallery-wall", { x: -r.sideX - wall / 2, y: 1.6, z: centre }, { width: wall, height: 4, depth: length }, t.background);
        wingBox(this.el, "gallery-wall", { x: r.sideX + wall / 2, y: 1.6, z: centre }, { width: wall, height: 4, depth: length }, t.background);
        wingBox(this.el, "gallery-wall", { x: 0, y: 1.6, z: far - wall / 2 }, { width: width + 2 * wall, height: 4, depth: wall }, t.background);
        const partitionCentre = near - r.aisleNear - partition / 2;
        wingBox(this.el, "gallery-partition", { x: 0, y: 1.1, z: partitionCentre }, { width: 0.2, height: 2.9, depth: partition }, t.background);
        const rows = Math.max(1, Math.ceil(length / r.lightRowSpacing));
        for (let i = 0; i < rows; i++) {
            const z = near - (i + 0.5) * (length / rows);
            wingLight(this.el, { x: -r.lightX, y: 3.6, z });
            wingLight(this.el, { x: r.lightX, y: 3.6, z });
        }
        const rail = (x, z, rotation) => {
            const el = document.createElement("a-entity");
            el.setAttribute("position", { x, y: GALLERY_RAIL_Y, z });
            el.setAttribute("rotation", { x: 0, y: rotation, z: 0 });
            this.el.appendChild(el);
            return el;
        };
        const hang = (el, run) => { if (run.length) this.hangRow(el, [run], () => null); };
        hang(rail(-r.sideX + r.railInset, centre, 90), runs[0]);
        hang(rail(-r.partitionFace, partitionCentre, -90), runs[1]);
        hang(rail(r.partitionFace, partitionCentre, 90), runs[2]);
        hang(rail(r.sideX - r.railInset, centre, -90), runs[3]);
        if (title) this.addHeading(rail(0, far + r.railInset, 0), title, 0, 0);
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(2);
    },
    tick: function () {
        if (!this.started) {
            const player = this.data.player;
            if (!this.placed || !player) return;
            this.el.object3D.getWorldPosition(this.worldPosition);
            if (player.object3D.position.distanceTo(this.worldPosition) > WING_ROOM.buildDistance) return;
            this.started = true;
            this.build();
            return;
        }
        this.tickLinks();
    }
});
